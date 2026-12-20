import { html, nothing, type TemplateResult } from "lit";
import { View } from "../../lib/base";
import { icon } from "../../lib/icon";
import { hhmm } from "../../lib/clock";
import { deviceKinds, rooms, severities, statuses } from "../../lib/labels";
import { store } from "../../state/store";
import { sim } from "../../sim/engine";
import { bedTime, thresholds, wakeTime } from "../../sim/rules";
import type { SensorEvent } from "../../sim/world";
import { battery, floorplan, ritmo, roomLegend } from "../../ui/viz";
import type { RoomId } from "../../data/types";

const evIcon: Record<SensorEvent["kind"], string> = {
  pir: "scan-eye",
  puerta: "door-open",
  nevera: "refrigerator",
  llavero: "key-round",
  dispositivo: "wifi-off",
  sistema: "brain",
  visita: "user-round-check",
};

/** Feed de eventos de sensores (también lo usa la sala de control). */
export const eventFeed = (residentId: string | undefined, limit = 14): TemplateResult => {
  const evs = sim.events(residentId).slice(-limit).reverse();
  return html`<ol class="feed">
    ${evs.length
      ? evs.map(
          (e) => html`<li class="feed__i feed__i--${e.kind}">
            <span class="feed__t num">${hhmm(e.at)}</span>
            <span class="feed__ic">${icon(evIcon[e.kind])}</span>
            <span class="feed__x">${e.text}</span>
          </li>`,
        )
      : html`<li class="feed__empty">Sin eventos.</li>`}
  </ol>`;
};

/**
 * Casa simulada (#1 · #5 · #9): la vivienda de la persona protagonista del
 * escenario. Se puede mover a la persona por las estancias, abrir la puerta o la
 * nevera y estropear sensores, y ver qué espera la IA en cada momento.
 */
export class HouseView extends View {
  static properties = { compact: { type: Boolean } };
  compact = false;
  private offSim?: () => void;

  connectedCallback(): void {
    super.connectedCallback();
    this.offSim = sim.subscribe(() => this.requestUpdate());
  }
  disconnectedCallback(): void {
    this.offSim?.();
    super.disconnectedCallback();
  }

  render() {
    if (!sim.active) {
      return html`<div class="house house--off">
        <sim-bar></sim-bar>
        <div class="house__empty">
          ${icon("house")}
          <h2>La casa simulada necesita un escenario</h2>
          <p>Carga uno arriba (por ejemplo, «Casa libre») para mover a la persona por su vivienda y ver cómo reacciona el sistema.</p>
        </div>
      </div>`;
    }
    const sc = sim.scenario!;
    const r = store.resident(sim.focusId);
    if (!r) return nothing;
    const multi = !!sc.cast;
    const picker = multi
      ? html`<select class="house__pick" .value=${r.id} @change=${(e: Event) => sim.setFocus((e.target as HTMLSelectElement).value)} aria-label="Casa que se ve">
          ${store.state.residents
            .filter((x) => store.devicesOf(x.id).length)
            .map((x) => html`<option value=${x.id} ?selected=${x.id === r.id}>Casa de ${x.short}${store.activeAlertFor(x.id) ? " · alerta" : ""}</option>`)}
        </select>`
      : nothing;
    const silent = sim.silent();
    const devs = store.devicesOf(r.id);
    const quiet = devs.filter((d) => silent[d.id] && d.kind === "pir").map((d) => d.room);
    const go = (room: RoomId) => sim.command({ type: "action", residentId: r.id, action: { do: "room", room } });
    const out = r.room === "fuera";
    const th = thresholds(r);
    const alerts = store.alertsFor(r.id).slice(0, this.compact ? 3 : 6);

    const plan = html`<div class="house__plan">
      ${floorplan(r.room, { onRoom: go, quiet })}
      <div class="house__acts">
        ${out
          ? html`<button class="btn btn--primary btn--sm" @click=${() => sim.command({ type: "action", residentId: r.id, action: { do: "entrar" } })}>${icon("door-open")} Volver a casa</button>`
          : html`<button class="btn btn--ghost btn--sm" @click=${() => sim.command({ type: "action", residentId: r.id, action: { do: "salir" } })}>${icon("door-open")} Salir de casa</button>`}
        <button class="btn btn--ghost btn--sm" ?disabled=${out} @click=${() => sim.command({ type: "action", residentId: r.id, action: { do: "nevera" } })}>${icon("refrigerator")} Abrir la nevera</button>
        ${r.company?.some((p) => !p.to && !p.sad)
          ? html`<button class="btn btn--ghost btn--sm" @click=${() => sim.command({ type: "action", residentId: r.id, action: { do: "visita", phones: -(r.company?.find((p) => !p.to)?.phones ?? 1) } })}>${icon("users")} Se va la visita</button>`
          : html`<button class="btn btn--ghost btn--sm" ?disabled=${out} @click=${() => sim.command({ type: "action", residentId: r.id, action: { do: "visita", phones: 2 } })}>${icon("users")} Llega una visita</button>`}
      </div>
      <p class="house__hint">${icon("mouse-pointer-click")}<span>Pulsa una estancia para mover a ${r.short}.</span></p>
    </div>`;

    if (this.compact)
      return html`<div class="house house--compact">
        <div class="house__head">
          <div>${multi ? picker : html`<span class="house__k">Casa de ${r.short}</span>`}<b>${rooms[r.room].label}</b><small>desde las ${hhmm(r.lastActivity)}</small></div>
          <a class="btn btn--ghost btn--sm" href="#/casa">${icon("maximize-2")} Abrir</a>
        </div>
        ${plan}
      </div>`;

    return html`<div class="house">
      <sim-bar></sim-bar>
      <div class="house__grid">
        <section class="house__main card">
          <header class="house__head">
            <div>
              <span class="house__k">Casa simulada · ${sc.title}</span> ${picker}
              <h1>${r.name}, ${r.age}</h1>
              <p>${r.address} · ${r.district} · ${r.conditions}</p>
            </div>
            <div class="house__now">
              <span class="house__k">Ahora</span>
              <b>${icon(rooms[r.room].icon)} ${rooms[r.room].label}</b>
              <small>desde las ${hhmm(r.lastActivity)}</small>
            </div>
          </header>
          ${plan}
          <div class="house__ritmo">
            <div class="house__k">Últimas 24 h frente a su rutina</div>
            ${ritmo(r.rhythm, { usual: r.usual, labels: true, size: "md" })} ${roomLegend()}
          </div>
        </section>

        <section class="card house__side">
          <h2 class="house__h">${icon("brain")} Qué espera la IA</h2>
          <p class="house__p">${sc.summary}</p>
          <p class="house__watch">${icon("eye")}<span>${sc.watch}</span></p>
          <dl class="house__rules">
            <div><dt>Horario de sueño</dt><dd>${bedTime(r) ?? "—"} – ${wakeTime(r) ?? "—"}</dd></div>
            <div><dt>Sin levantarse</dt><dd>${th.morning === null ? "Desactivada" : `aviso a las ${wakeTime(r) ?? "—"} + ${th.morning} min`}</dd></div>
            <div><dt>Tiempo en el baño</dt><dd>${th.bath === null ? "Desactivada" : `crítica a los ${th.bath} min`}</dd></div>
            <div><dt>Salida fuera de hora</dt><dd>${th.dayOut === null ? "Desactivada" : `aviso a los ${th.dayOut} min fuera`}</dd></div>
            <div><dt>Salida de madrugada</dt><dd>crítica a los ${th.nightOut} min (regla fija)</dd></div>
            <div><dt>Sin respuesta</dt><dd>crítica sin atender 2 min → cuidador más cercano · cuidador sin responder 3 min → vuelve a coordinación</dd></div>
          </dl>
          <p class="house__note">${icon("sliders-horizontal")}<span>Los umbrales salen de la sensibilidad por tipo de alerta y de la tolerancia de ${r.short}. Cámbialos en el panel (<a href="#/panel/persona/${r.id}/ajustes">ficha · tolerancia</a>) y se aplican al momento.</span></p>

          <h2 class="house__h">${icon("radio-tower")} Sensores</h2>
          <ul class="house__devs">
            ${devs.map((d) => {
              const off = silent[d.id];
              return html`<li class=${off ? "is-off" : d.battery < 20 ? "is-low" : ""}>
                <span class="house__dev">${icon(deviceKinds[d.kind].icon)} <b>${rooms[d.room].label}</b><small>${deviceKinds[d.kind].label} · ${d.id}</small></span>
                <span class="house__devst">${off ? html`<em>${icon("wifi-off")} ${d.lastSeenMin} min sin datos</em>` : battery(d.battery)}</span>
                <span class="house__devact">
                  <button class="btn btn--ghost btn--sm" ?disabled=${!!off} @click=${() => sim.command({ type: "action", residentId: r.id, action: { do: "silencio", room: d.room, kind: d.kind } })} title="El sensor deja de comunicar">${icon("wifi-off")}</button>
                  <button class="btn btn--ghost btn--sm" ?disabled=${d.battery < 20} @click=${() => sim.command({ type: "action", residentId: r.id, action: { do: "bateria", room: d.room, kind: d.kind, pct: 15 } })} title="Batería al 15 %">${icon("battery-low")}</button>
                </span>
              </li>`;
            })}
          </ul>
          <button class="btn btn--ghost btn--sm" @click=${() => sim.command({ type: "reset-sensors", residentId: r.id })}>${icon("wrench")} El técnico lo arregla todo</button>
        </section>

        <section class="card house__events">
          <h2 class="house__h">${icon("activity")} Eventos de sensores</h2>
          ${eventFeed(r.id, 30)}
        </section>

        <section class="card house__alerts">
          <h2 class="house__h">${icon("bell")} Alertas de ${r.short}</h2>
          ${alerts.length
            ? html`<ul class="house__al">
                ${alerts.map(
                  (a) => html`<li>
                    <a href="#/panel/alertas/${a.id}">
                      <span class="sev sev--${severities[a.severity].cls}">${severities[a.severity].label}</span>
                      <b>${a.title}</b>
                      <span class="tag tag--${statuses[a.status].cls}">${icon(statuses[a.status].icon)} ${statuses[a.status].label}</span>
                      <small class="num">${hhmm(a.createdAt)} · ${a.id}</small>
                    </a>
                  </li>`,
                )}
              </ul>`
            : html`<p class="house__p">Ninguna alerta. Todo dentro de su rutina.</p>`}
          <a class="btn btn--primary btn--sm" href="#/sala">${icon("monitor-play")} Ver la sala de control</a>
        </section>
      </div>
    </div>`;
  }
}

customElements.define("house-view", HouseView);
