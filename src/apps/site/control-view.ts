import { html, nothing } from "lit";
import { View } from "../../lib/base";
import { icon } from "../../lib/icon";
import { hhmm } from "../../lib/clock";
import { rooms, severities, statuses } from "../../lib/labels";
import { setNavHook } from "../../lib/router";
import { store } from "../../state/store";
import { caregiverState, sim, simClockLabel, SPEEDS, type GuideRole } from "../../sim/engine";
import { deviceAlerts, fmtMin, guideFor, shiftAlerts, shiftKpis } from "../../sim/shift";
import { logoMark } from "../shell";
import { carApp, mobileApp } from "../../app-root";
import { currentCaregiver, setCaregiver } from "../caregiver/caregiver-app";
import { currentFamily, familyResident, setFamily } from "../family/family-app";
import { carAlert, carScreenFor } from "../car/car-app";
import { eventFeed } from "./house-view";
import type { Alert } from "../../data/types";

type Pane = "panel" | "cuidador" | "familiar" | "tecnico" | "coche";

const ROLES: { id: GuideRole; label: string; who: string }[] = [
  { id: "coordinador", label: "Coordinación · Rubén", who: "Gestionas las alertas desde el panel." },
  { id: "cuidador", label: "Cuidadora · Laura", who: "Usas el móvil y el coche de Laura." },
  { id: "familiar", label: "Familia · Marta", who: "Hija de Carmen." },
  { id: "tecnico", label: "Técnico · Iván", who: "Hoy: una instalación y una avería." },
  { id: "medico", label: "Médico · Dr. Gómez", who: "Avisos del equipo e informes de pacientes." },
];

/**
 * Sala de control y Jornada. La sala enseña a la vez el panel de coordinación,
 * el móvil (o el coche) del cuidador y el móvil de la familia, con la casa
 * simulada y los eventos debajo. La jornada añade el turno completo con varias
 * personas, los indicadores en directo y un recorrido guiado por rol.
 * Con «Seguir la acción», cada pantalla salta sola a la que cuenta lo que pasa.
 */
export class ControlView extends View {
  static properties = { jornada: { type: Boolean } };
  jornada = false;
  private paths: Record<Pane, string[]> = { panel: ["alertas"], cuidador: ["agenda"], familiar: ["inicio"], tecnico: ["hoy"], coche: ["aviso"] };
  private follow = true;
  private seen = "";
  private third: "familiar" | "tecnico" = "familiar";
  private big = false;
  private ro?: ResizeObserver;
  private offSim?: () => void;

  connectedCallback(): void {
    super.connectedCallback();
    setNavHook((path) => this.navigate(path));
    this.offSim = sim.subscribe(() => this.requestUpdate());
    if (this.jornada && sim.scenario?.id !== "jornada") sim.load("jornada");
  }
  /** El panel se escala para que quepa entero en el ancho de su hueco. */
  updated(): void {
    const box = this.querySelector<HTMLElement>(".sala__zoom--panel");
    if (!box || box.dataset.ro) return;
    box.dataset.ro = "1";
    this.ro?.disconnect();
    this.ro = new ResizeObserver(([e]) => {
      const z = Math.max(0.5, Math.min(1, e.contentRect.width / 1200));
      box.style.setProperty("--pz", z.toFixed(3));
    });
    this.ro.observe(box);
  }

  disconnectedCallback(): void {
    this.ro?.disconnect();
    setNavHook(null);
    this.offSim?.();
    super.disconnectedCallback();
  }

  /** Navegación dentro de un panel de la sala; lo demás se abre en otra pestaña. */
  private navigate(path: string): boolean {
    const [first, ...rest] = path.split("/").filter(Boolean);
    if (first === "panel" || first === "cuidador" || first === "familiar" || first === "tecnico" || first === "coche") {
      this.paths = { ...this.paths, [first]: rest.length ? rest : this.paths[first] };
      if (first === "tecnico") this.third = "tecnico";
      if (first === "familiar") this.third = "familiar";
      this.requestUpdate();
      return true;
    }
    if (first) window.open(`#/${path}`, "_blank");
    return true;
  }

  private intercept = (e: MouseEvent) => {
    const a = (e.target as Element).closest?.("a[href^='#/']");
    if (!a || (a as HTMLAnchorElement).target === "_blank") return;
    e.preventDefault();
    this.navigate(a.getAttribute("href")!.slice(2));
  };

  /** Con «Seguir la acción», cada pantalla salta a la que cuenta el paso actual. */
  private followAction(a: Alert | undefined) {
    if (!this.follow || !a) return;
    const sig = `${a.id}:${a.status}:${a.log.length}`;
    if (sig === this.seen) return;
    this.seen = sig;
    const p = { ...this.paths };
    p.panel = ["alertas", a.id];
    const familyCase = a.familyNotified;
    switch (a.status) {
      case "nueva":
        p.cuidador = ["agenda"];
        if (familyCase) p.familiar = ["bloqueo"];
        break;
      case "escalada":
        p.cuidador = ["bloqueo"];
        break;
      case "atendiendo":
        p.cuidador = ["alerta", a.id];
        if (familyCase) p.familiar = ["aviso", a.id];
        break;
      case "resuelta":
      case "normal":
        p.cuidador = a.assigneeId ? ["alerta", a.id] : ["agenda"];
        if (familyCase) p.familiar = ["confirmacion", a.id];
        break;
    }
    if (familyCase && this.jornada && this.third === "tecnico" && a.status === "nueva") this.third = "familiar";
    this.paths = p;
  }

  /** ¿Coche o móvil? En automático, el coche mientras conduce hacia una urgencia o la tiene pendiente en ruta. */
  private showCar(): boolean {
    if (!sim.active) return false;
    const st = caregiverState(currentCaregiver(), sim.now());
    if (st.kind === "urgencia") return true;
    if (st.kind === "ruta" && carAlert()?.status === "escalada") return true;
    return false;
  }

  private setRole(role: GuideRole | null) {
    const me = "u-laura";
    const fam = "u-marta";
    sim.setRole(role, { me, family: fam });
    setCaregiver(role === "cuidador" ? me : null);
    setFamily(role === "familiar" ? fam : null);
    if (role === "tecnico") this.third = "tecnico";
    if (role === "familiar") this.third = "familiar";
    if (role === "medico") window.open("#/medico", "_blank");
    this.requestUpdate();
  }

  /** Tercera pantalla: la decide el papel; mirando, la familia o el técnico según lo que pase. */
  private thirdPane(): "familiar" | "tecnico" {
    if (!this.jornada) return this.third;
    if (sim.role === "tecnico") return "tecnico";
    if (sim.role === "familiar") return "familiar";
    const familyNow = shiftAlerts().some((a) => a.familyNotified && (a.status === "nueva" || a.status === "escalada" || a.status === "atendiendo"));
    if (familyNow) return "familiar";
    const techNow = store.state.jobs.some((j) => j.status === "en curso") || deviceAlerts().length > 0 || store.state.hubs.some((h) => !h.online);
    return techNow ? "tecnico" : "familiar";
  }

  render() {
    const sc = sim.scenario;
    const focus = sim.active ? store.focusAlert() : undefined;
    // Solo las alertas que avisan a alguien mueven las pantallas.
    this.followAction(focus && focus.severity !== "info" ? focus : undefined);
    const cg = store.person(currentCaregiver());
    const famP = store.person(currentFamily());
    const famR = store.resident(familyResident());
    const r = store.resident(sim.focusId);
    const multi = !!sc?.cast;
    const car = this.showCar();
    const carPath = [carScreenFor(carAlert())];
    const third = this.thirdPane();
    const cgState = sim.active && cg ? caregiverState(cg.id, sim.now()) : null;
    const cgLabel = cgState
      ? { visita: "en una visita", urgencia: "conduciendo", "en-casa": "en un domicilio", ruta: "entre visitas", libre: "sin visitas" }[cgState.kind]
      : "";
    const open = (href: string) => html`<a class="sala__open" href=${href} target="_blank" title="Abrir en otra pestaña">${icon("arrow-up-right")}</a>`;
    const famLabel = famP?.title ? famP.title.charAt(0).toLowerCase() + famP.title.slice(1) : `hija de ${famR?.short ?? "Carmen"}`;

    return html`<div class="sala${this.jornada ? " sala--jornada" : ""}">
      ${this.jornada ? this.jornadaBar() : html`<sim-bar></sim-bar>`}
      ${sim.active || this.jornada
        ? nothing
        : nothing}
      ${this.jornada || multi ? this.statusLine() : nothing}
      ${this.jornada ? this.task() : nothing}

      <div class="sala__top${car ? " sala__top--car" : ""}${this.big ? " sala__top--big" : ""}" @click=${this.intercept}>
        <section class="sala__pane sala__pane--panel">
          <h3 class="sala__h">Coordinación · ${store.state.people.find((p) => p.role === "coordinador" && p.onShift)?.short ?? "Rubén"}
            <button type="button" class="sala__big" @click=${(e: Event) => (e.stopPropagation(), (this.big = !this.big), this.requestUpdate())}>${icon(this.big ? "minimize-2" : "maximize-2")} ${this.big ? "Reducir" : "Ampliar"}</button>${open("#/panel/alertas")}</h3>
          <div class="sala__zoom sala__zoom--panel"><panel-app .path=${this.paths.panel}></panel-app></div>
        </section>
        <section class="sala__pane">
          <h3 class="sala__h">${cg?.short ?? "Cuidadora"}${cgLabel ? html`<small>${cgLabel}</small>` : nothing}${open(car ? "#/coche" : "#/cuidador/agenda")}</h3>
          ${car
            ? html`<div class="sala__zoom sala__zoom--car">${carApp(carPath)}</div>`
            : html`<div class="sala__zoom sala__zoom--phone">${mobileApp("cuidador", this.paths.cuidador)}</div>`}
        </section>
        <section class="sala__pane">
          ${third === "familiar"
            ? html`<h3 class="sala__h">${famP?.short ?? "Marta"}<small>${famLabel}</small>${open("#/familiar/inicio")}</h3>
                <div class="sala__zoom sala__zoom--phone">${mobileApp("familiar", this.paths.familiar)}</div>`
            : html`<h3 class="sala__h">Iván<small>técnico</small>${open("#/tecnico/hoy")}</h3>
                <div class="sala__zoom sala__zoom--phone">${mobileApp("tecnico", this.paths.tecnico)}</div>`}
        </section>
      </div>

      ${multi ? html`<h3 class="sala__sec">Personas atendidas hoy</h3>${this.residentsStrip()}` : nothing}

      <div class="sala__bottom">
        <section class="card sala__card">${sim.active ? html`<house-view compact></house-view>` : html`<p class="sala__muted">La casa aparece al cargar un escenario.</p>`}</section>
        <section class="card sala__card">
          <h3 class="sala__h">Sensores${multi ? "" : r ? ` · casa de ${r.short}` : ""}</h3>
          ${eventFeed(multi ? undefined : r?.id, 18)}
        </section>
        <section class="card sala__card">${multi ? this.shiftLog() : this.alertLog(focus, r?.short)}</section>
      </div>
    </div>`;
  }

  /** Única barra de la jornada: reloj, velocidad, papel y salir. */
  private jornadaBar() {
    const c = sim.clock;
    const { time, day } = simClockLabel();
    const speedLabel: Record<number, string> = { 1: "Tiempo real", 10: "×10", 60: "1 min por segundo", 300: "5 min por segundo" };
    return html`<header class="jbar">
      <a class="jbar__brand" href="#/" title="Volver al inicio">${logoMark(22)}<span>Turno de mañana</span></a>
      <div class="jbar__clock">
        <button type="button" class="jbar__play${c.playing ? " is-on" : ""}" @click=${() => sim.play()} aria-label=${c.playing ? "Pausar" : "Reproducir"}>${icon(c.playing ? "pause" : "play")}</button>
        <b class="num">${time}</b><small>${day}</small>
      </div>
      <label class="jbar__f">
        <span>Velocidad</span>
        <select @change=${(e: Event) => sim.setSpeed(Number((e.target as HTMLSelectElement).value))}>
          ${SPEEDS.map((v) => html`<option value=${v} ?selected=${c.speed === v}>${speedLabel[v]}</option>`)}
        </select>
      </label>
      <button type="button" class="jbar__btn" @click=${() => sim.jump(10)}>+10 min</button>
      <label class="jbar__f jbar__role">
        <span>Tu papel</span>
        <select @change=${(e: Event) => this.setRole(((e.target as HTMLSelectElement).value || null) as GuideRole | null)}>
          <option value="" ?selected=${!sim.role}>Solo observar</option>
          ${ROLES.map((x) => html`<option value=${x.id} ?selected=${sim.role === x.id}>${x.label}</option>`)}
        </select>
      </label>
      <span class="jbar__end">
        <button type="button" class="jbar__btn" @click=${() => sim.restart()} title="Empezar el turno de nuevo">${icon("rotate-ccw")} Reiniciar</button>
        <a class="jbar__btn" href="#/" @click=${() => sim.stop()}>Salir</a>
      </span>
    </header>`;
  }

  /** Indicadores del turno en una línea. */
  private statusLine() {
    const k = shiftKpis();
    const item = (v: string | number, l: string, cls = "") => html`<span class="sline__i ${cls}"><b class="num">${v}</b> ${l}</span>`;
    return html`<div class="sline" aria-label="Indicadores del turno">
      ${item(k.active, k.active === 1 ? "alerta abierta" : "alertas abiertas", k.active ? "is-att" : "")}
      ${item(k.total, `en el turno (${k.critical} crítica${k.critical === 1 ? "" : "s"})`)}
      ${item(fmtMin(k.response), "hasta la primera respuesta")}
      ${item(fmtMin(k.arrival), "hasta llegar al domicilio")}
      ${item(k.fromCentral, "resueltas por teléfono")}
      ${item(k.delayed, k.delayed === 1 ? "visita retrasada" : "visitas retrasadas", k.delayed ? "is-warn" : "")}
      ${item(k.devices, k.devices === 1 ? "aviso técnico" : "avisos técnicos", k.devices ? "is-warn" : "")}
    </div>`;
  }

  /** Lo que te toca hacer ahora según tu papel. Sin papel, una línea de ayuda. */
  private task() {
    const role = sim.role;
    if (!role)
      return nothing;
    const steps = guideFor(role, "u-laura", "u-marta");
    const next = steps.findIndex((s) => !s.done);
    const cur = steps[next];
    const who = ROLES.find((x) => x.id === role)?.who;
    return html`<section class="jtask">
      ${cur
        ? html`<span class="jtask__n">${next + 1}/${steps.length}</span>
            <div class="jtask__t">
              <b>${cur.href ? html`<a href=${cur.href}>${cur.title}</a>` : cur.title}</b>
              <p>${cur.hint}</p>
            </div>`
        : html`<span class="jtask__n jtask__n--ok">${icon("check")}</span><div class="jtask__t"><b>Papel completado</b></div>`}
      <details class="jtask__all">
        <summary>Todos los pasos</summary>
        <p class="jtask__who">${who}</p>
        <ol>
          ${steps.map((s) => html`<li class=${s.done ? "is-done" : ""}>${s.done ? icon("check") : nothing} ${s.title} <small>${s.stories.join(" ")}</small></li>`)}
        </ol>
      </details>
    </section>`;
  }

  private alertLog(focus: Alert | undefined, who?: string) {
    return html`<h3 class="sala__h">${icon("scroll-text")} Registro de la alerta${focus ? ` · ${focus.id}` : ""}</h3>
      ${focus
        ? html`<ol class="feed">
            ${[...focus.log].reverse().map(
              (l) => html`<li class="feed__i">
                <span class="feed__t num">${hhmm(l.at)}</span>
                <span class="feed__x"><b>${l.actor}</b> · ${l.action}${l.comment ? html`<em>«${l.comment}»</em>` : nothing}</span>
              </li>`,
            )}
          </ol>`
        : html`<p class="sala__muted">Sin alertas de ${who ?? "la protagonista"} todavía.</p>`}`;
  }

  /** Todo lo que ha pasado en el turno, de lo más reciente a lo más antiguo. */
  private shiftLog() {
    const lines = shiftAlerts()
      .flatMap((a) => a.log.map((l) => ({ a, l })))
      .sort((x, y) => y.l.at.localeCompare(x.l.at))
      .slice(0, 40);
    return html`<h3 class="sala__h">${icon("scroll-text")} Registro del turno</h3>
      ${lines.length
        ? html`<ol class="feed">
            ${lines.map(
              ({ a, l }) => html`<li class="feed__i">
                <span class="feed__t num">${hhmm(l.at)}</span>
                <span class="feed__x"
                  ><a href="#/panel/alertas/${a.id}" class="sala__aid">${a.id} · ${store.resident(a.residentId)?.short}</a> <b>${l.actor}</b> · ${l.action}${l.comment
                    ? html`<em>«${l.comment}»</em>`
                    : nothing}</span
                >
              </li>`,
            )}
          </ol>`
        : html`<p class="sala__muted">Sin alertas.</p>`}`;
  }

  /** Las personas de la jornada, de un vistazo: dónde están y si tienen alguna alerta. */
  private residentsStrip() {
    const people = store.state.residents;
    return html`<div class="sala__people">
      ${people.map((p) => {
        const a = store.activeAlertFor(p.id);
        const dev = store.deviceIssues().filter((d) => d.residentId === p.id).length;
        const hub = store.state.hubs.find((h) => h.residentId === p.id);
        const learning = p.model.state === "aprendiendo";
        return html`<button class="pchip ${a ? `pchip--${severities[a.severity].cls}` : ""} ${sim.focusId === p.id ? "is-on" : ""}" @click=${() => sim.setFocus(p.id)} title="Ver su casa">
          <b>${p.short}</b>
          <span>${learning && p.model.day < 1 ? "Pendiente de instalar" : html`${icon(rooms[p.room].icon)} ${rooms[p.room].label}`}</span>
          ${a
            ? html`<em class="tag tag--${statuses[a.status].cls}">${statuses[a.status].label}</em>`
            : learning && p.model.day < 1
              ? html`<em class="tag">${icon("wrench")} Instalación ${store.state.jobs.find((j) => j.residentId === p.id && j.kind === "Instalación")?.time ?? ""}</em>`
              : learning
                ? html`<em class="tag">Calibrando ${p.model.day}/14</em>`
              : hub && !hub.online
                ? html`<em class="tag tag--warn">${icon("wifi-off")} Sin Internet · ${hub.buffered}</em>`
                : dev
                  ? html`<em class="tag tag--warn">${icon("battery-low")} ${dev} sensor${dev > 1 ? "es" : ""}</em>`
                  : p.visitors
                    ? html`<em class="tag tag--norm">${icon("users")} Con visita · ${p.visitors}</em>`
                    : p.room === "fuera"
                      ? html`<em class="tag">Fuera de casa</em>`
                      : html`<em class="tag tag--ok">En su rutina</em>`}
        </button>`;
      })}
    </div>`;
  }
}

customElements.define("control-view", ControlView);
