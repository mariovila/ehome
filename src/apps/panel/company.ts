/**
 * Panel de coordinación: compañía de cada persona (US-16) y relevo de turno.
 */
import { html, nothing } from "lit";
import { icon } from "../../lib/icon";
import { hhmm, NOW } from "../../lib/clock";
import { results, statuses } from "../../lib/labels";
import { avatar } from "../../ui/viz";
import { ACTIVE, store } from "../../state/store";
import { simFlags } from "../../sim/flags";
import type { CompanyPeriod, Resident } from "../../data/types";

const DAY_FROM = 7;
const DAY_TO = 23;
const DOW = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

const dayKey = (d: Date) => d.toDateString();
const dayLabel = (d: Date) => `${DOW[d.getDay()]} ${d.getDate()}`;

/** Los 7 días que acaban hoy, del más antiguo al más reciente. */
const lastDays = (): Date[] =>
  Array.from({ length: 7 }, (_, i) => {
    const d = new Date(NOW);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (6 - i));
    return d;
  });

const periodsOn = (r: Resident, d: Date): CompanyPeriod[] => (r.company ?? []).filter((p) => dayKey(new Date(p.from)) === dayKey(d));

/** Días seguidos, hasta hoy, sin visitas aparte de las del SAD. */
export const daysAlone = (r: Resident): number => {
  let n = 0;
  for (const d of lastDays().reverse()) {
    if (periodsOn(r, d).some((p) => !p.sad)) break;
    n++;
  }
  return n;
};

const span = (p: CompanyPeriod) => {
  const from = new Date(p.from);
  const to = p.to ? new Date(p.to) : NOW;
  const h = (x: Date) => x.getHours() + x.getMinutes() / 60;
  const a = Math.max(DAY_FROM, h(from));
  const b = Math.min(DAY_TO, Math.max(a + 0.25, h(to)));
  return { left: ((a - DAY_FROM) / (DAY_TO - DAY_FROM)) * 100, width: ((b - a) / (DAY_TO - DAY_FROM)) * 100, mins: (to.getTime() - from.getTime()) / 60_000 };
};

const hours = (mins: number) => (mins >= 60 ? `${Math.floor(mins / 60)} h${mins % 60 >= 15 ? ` ${Math.round(mins % 60)} min` : ""}` : `${Math.round(mins)} min`);

export const companyCard = (r: Resident) => {
  if (!r.company?.length && r.model.state !== "activo")
    return html`<section class="card rgrid__wide">
      <div class="card__h"><div><h3>Compañía</h3></div></div>
      <p class="card__note">Sin datos hasta que termine la instalación.</p>
    </section>`;
  const days = lastDays();
  const withVisit = days.filter((d) => periodsOn(r, d).some((p) => !p.sad)).length;
  const alone = daysAlone(r);
  const since = days[0].toISOString();
  const avoided = (r.avoided ?? []).filter((x) => x.at >= since).sort((a, b) => b.at.localeCompare(a.at));
  return html`<section class="card rgrid__wide">
    <div class="card__h">
      <div><h3>Compañía</h3><p>Últimos 7 días. Se cuentan los móviles que hay en casa, no de quién son.</p></div>
      ${r.visitors ? html`<span class="tag tag--norm">${icon("users")} Ahora con visita · ${r.visitors} móvil${r.visitors > 1 ? "es" : ""}</span>` : nothing}
    </div>
    <div class="comp">
      ${days.map((d) => {
        const ps = periodsOn(r, d);
        const visitMins = ps.filter((p) => !p.sad).reduce((s, p) => s + span(p).mins, 0);
        const today = dayKey(d) === dayKey(NOW);
        return html`<div class="comp__row${today ? " is-today" : ""}">
          <span class="comp__d">${today ? "Hoy" : dayLabel(d)}</span>
          <span class="comp__track">
            ${ps.map((p) => {
              const s = span(p);
              return html`<i class="comp__seg${p.sad ? " comp__seg--sad" : ""}${p.to ? "" : " is-open"}" style="left:${s.left}%;width:${s.width}%" title="${hhmm(p.from)}–${p.to ? hhmm(p.to) : "ahora"} · ${p.phones} móvil${p.phones > 1 ? "es" : ""}${p.sad ? " · visita del SAD" : ""}"></i>`;
            })}
          </span>
          <span class="comp__v">${visitMins ? hours(visitMins) : ps.length ? "Solo SAD" : "Nadie"}</span>
        </div>`;
      })}
      <div class="comp__axis"><span>07:00</span><span>11:00</span><span>15:00</span><span>19:00</span><span>23:00</span></div>
    </div>
    <div class="comp__sum">
      <span class="legend__item"><i class="legend__sw comp__sw"></i>Visita</span>
      <span class="legend__item"><i class="legend__sw comp__sw comp__sw--sad"></i>Visita del SAD (agenda)</span>
      <span><b>${withVisit}</b> de 7 días con visita</span>
      ${alone >= 5 ? html`<span class="tag tag--warn">${icon("user-x")} ${alone} días seguidos sin visitas aparte del SAD</span>` : nothing}
    </div>
    <h4 class="card__sub">Alertas que no se enviaron</h4>
    ${avoided.length
      ? html`<ul class="mini comp__av">
          ${avoided.map(
            (x) => html`<li>
              ${icon(x.kind === "visita" ? "users" : "cloud-rain")}
              <span><b>${x.title}</b><small>${dayLabel(new Date(x.at))} · ${hhmm(x.at)} · ${x.reason}</small></span>
            </li>`,
          )}
        </ul>`
      : html`<p class="card__note">Ninguna en los últimos 7 días.</p>`}
  </section>`;
};

/* ------------------------------------------------------------------ */
/* Relevo de turno                                                      */
/* ------------------------------------------------------------------ */

const shiftStart = (): string => {
  if (simFlags.active && simFlags.start) return simFlags.start;
  const d = new Date(NOW);
  d.setHours(8, 0, 0, 0);
  return d.toISOString();
};

export const handoverView = (me: string, note: string, setNote: (v: string) => void, deliver: () => void) => {
  const since = shiftStart();
  const next = me.startsWith("Iria") ? "Rubén Otero" : "Iria Castro";
  const done = (store.state.handovers ?? []).filter((h) => h.at >= since);
  const shift = store.state.alerts.filter((a) => a.createdAt >= since && a.type !== "dispositivo" && a.severity !== "info");
  const open = store.state.alerts.filter((a) => ACTIVE.includes(a.status) && a.type !== "dispositivo");
  const closed = shift.filter((a) => !ACTIVE.includes(a.status));
  const follow = closed.filter((a) => a.result === "seguimiento" || a.result === "urgencias");
  const comment = (id: string) => [...(store.alert(id)?.log ?? [])].reverse().find((l) => l.comment)?.comment;
  const moved = store.state.visits.filter((v) => v.note?.startsWith("Reasignada") || v.status === "retrasada");
  const jobs = store.state.jobs.filter((j) => j.status !== "hecha");
  const devs = store.deviceIssues();
  const hubs = store.state.hubs.filter((h) => !h.online);
  const watch = store.state.residents
    .map((r) => {
      const why: string[] = [];
      if (follow.some((a) => a.residentId === r.id)) why.push("seguimiento tras la visita de hoy");
      if (r.model.state === "aprendiendo" && r.usual.length) why.push(`calibrando (día ${r.model.day} de 14): solo alertas críticas`);
      if (r.privacyUntil && new Date(r.privacyUntil) > NOW) why.push(`privacidad hasta las ${hhmm(r.privacyUntil)}`);
      if (daysAlone(r) >= 5 && r.company?.length) why.push(`${daysAlone(r)} días sin visitas aparte del SAD`);
      return { r, why };
    })
    .filter((x) => x.why.length);

  return html`<div>
    <div class="pn-head">
      <div>
        <h1>Relevo de turno</h1>
        <p>${done.length ? `Entregado por ${done[0].from} a ${done[0].to} a las ${hhmm(done[0].at)}` : `Entrega ${me} a ${next}`}</p>
      </div>
    </div>
    <div class="ho">
      <section class="card">
        <div class="card__h"><div><h3>Alertas abiertas</h3><p>${open.length ? `${open.length} sin cerrar` : "Ninguna"}</p></div></div>
        <ul class="mini">
          ${open.map(
            (a) => html`<li>
              <span class="sev sev--${a.severity === "critica" ? "crit" : "warn"}"></span>
              <span><b>${store.resident(a.residentId)?.short} · ${a.title}</b><small>${a.id} · ${hhmm(a.createdAt)}${a.assigneeId ? ` · ${store.person(a.assigneeId)?.short}` : ""}</small></span>
              <span class="tag tag--${statuses[a.status].cls}">${statuses[a.status].label}</span>
            </li>`,
          )}
        </ul>
      </section>
      <section class="card">
        <div class="card__h"><div><h3>Cerradas en el turno</h3><p>${closed.length} de ${shift.length} alertas</p></div></div>
        <ul class="mini">
          ${closed.map(
            (a) => html`<li>
              <span class="sev sev--${a.severity === "critica" ? "crit" : "warn"}"></span>
              <span><b>${store.resident(a.residentId)?.short} · ${a.title}</b><small>${a.result ? results[a.result].label : statuses[a.status].label}${comment(a.id) ? ` · «${comment(a.id)}»` : ""}</small></span>
            </li>`,
          )}
          ${closed.length ? nothing : html`<li class="muted">Ninguna.</li>`}
        </ul>
      </section>
      <section class="card">
        <div class="card__h"><div><h3>A vigilar en el siguiente turno</h3></div></div>
        <ul class="mini">
          ${watch.map(({ r, why }) => html`<li>${avatar(r.name, "xs")}<span><b>${r.name}</b><small>${why.join(" · ")}</small></span></li>`)}
          ${watch.length ? nothing : html`<li class="muted">Nadie en especial.</li>`}
        </ul>
      </section>
      <section class="card">
        <div class="card__h"><div><h3>Visitas y equipo técnico</h3></div></div>
        <ul class="mini">
          ${moved.map((v) => html`<li>${icon("calendar-clock")}<span><b>${v.time} · ${store.resident(v.residentId)?.short}</b><small>${v.kind} · ${v.note ?? "retrasada"} · ${store.person(v.caregiverId)?.short}</small></span></li>`)}
          ${jobs.map((j) => html`<li>${icon("wrench")}<span><b>${j.time} · ${j.kind}</b><small>${store.resident(j.residentId)?.name} · ${j.status}</small></span></li>`)}
          ${hubs.map((h) => html`<li>${icon("wifi-off")}<span><b>Pasarela sin Internet</b><small>${store.resident(h.residentId)?.name} · ${h.buffered} eventos guardados</small></span></li>`)}
          ${devs.length ? html`<li>${icon("battery-low")}<span><b>${devs.length} sensor${devs.length > 1 ? "es" : ""} con aviso</b><small>Batería baja o sin comunicar</small></span></li>` : nothing}
          ${moved.length || jobs.length || hubs.length || devs.length ? nothing : html`<li class="muted">Nada pendiente.</li>`}
        </ul>
      </section>
      <section class="card ho__note">
        <div class="card__h"><div><h3>Nota para ${(done[0]?.to ?? next).split(" ")[0]}</h3></div></div>
        ${done.length
          ? done.map(
              (h) => html`<div class="ho__done">
                ${icon("check-check")}
                <div><b>Turno entregado a las ${hhmm(h.at)}</b><small>${h.from} → ${h.to}${h.open ? ` · ${h.open} alerta${h.open > 1 ? "s" : ""} abierta${h.open > 1 ? "s" : ""}` : ""}</small><p>${h.note}</p></div>
              </div>`,
            )
          : html`<label class="field"><textarea rows="4" .value=${note} @input=${(e: Event) => setNote((e.target as HTMLTextAreaElement).value)} placeholder="Lo que tiene que saber el siguiente turno"></textarea></label>
              <div class="ho__act"><button class="btn btn--primary btn--sm" @click=${deliver}>${icon("check")} Entregar turno</button></div>`}
      </section>
    </div>
  </div>`;
};
