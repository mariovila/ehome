import { html, nothing } from "lit";
import { View } from "../../lib/base";
import { icon } from "../../lib/icon";
import { hhmm, NOW } from "../../lib/clock";
import { results } from "../../lib/labels";
import { STORY_ALERT, store } from "../../state/store";
import { simFlags } from "../../sim/flags";
import { sim } from "../../sim/engine";
import { markGuide } from "../../sim/shift";
import { avatar, baselineChart } from "../../ui/viz";
import { logoMark } from "../shell";
import { toast } from "../../lib/toast";
import type { Alert, Resident } from "../../data/types";

/** Una métrica del informe: serie semanal frente a la línea base calibrada (#24). */
interface Metric {
  id: string;
  icon: string;
  title: string;
  unit: string;
  base: number;
  values: number[];
  decimals?: number;
  note: string;
}

const ME = "u-gomez";
const WEEKS = ["12 oct", "19 oct", "26 oct", "2 nov", "9 nov", "16 nov", "23 nov", "30 nov"];

/** Datos del informe de Carmen (los del Figma). */
const carmen: Metric[] = [
  { id: "sueno", icon: "moon", title: "Horas de sueño", unit: "h / noche", base: 7.8, values: [7.9, 7.8, 7.7, 7.5, 7.1, 6.6, 6.2, 6.0], note: "Se acuesta a su hora, pero duerme menos por los despertares." },
  { id: "despertares", icon: "moon-star", title: "Despertares nocturnos", unit: "por noche", base: 0.4, values: [0.4, 0.5, 0.3, 0.6, 0.9, 1.1, 1.3, 1.3], note: "Con idas y venidas por la casa (cocina, baño, salón)." },
  { id: "bano", icon: "bath", title: "Visitas al baño de noche", unit: "por noche", base: 1.0, values: [1.0, 1.0, 1.1, 1.2, 1.4, 1.6, 1.7, 1.8], note: "De día se mantiene en 6–7 visitas, como siempre." },
  { id: "movilidad", icon: "footprints", title: "Movilidad en casa", unit: "cambios de estancia / día", base: 52, values: [53, 51, 52, 49, 47, 44, 41, 40], decimals: 0, note: "Menos movimiento por la mañana; pasa más tiempo en el dormitorio." },
  { id: "salidas", icon: "door-open", title: "Salidas de casa", unit: "por semana", base: 6, values: [6, 6, 6, 5, 6, 5, 5, 5], decimals: 0, note: "Mantiene el paseo de la mañana, algo más corto (45 → 38 min)." },
  { id: "compania", icon: "users", title: "Días con visitas", unit: "por semana", base: 2, values: [2, 3, 2, 2, 2, 2, 3, 2], decimals: 0, note: "Su hija, dos veces por semana. Sin contar las visitas del SAD." },
];

/** Días de la última semana con visitas que no son del SAD (US-16). */
const visitDays = (r: Resident): number => {
  const until = new Date(NOW);
  until.setHours(0, 0, 0, 0);
  const from = new Date(until.getTime() - 7 * 86_400_000).toISOString();
  return new Set((r.company ?? []).filter((p) => !p.sad && p.from >= from && p.from < until.toISOString()).map((p) => new Date(p.from).toDateString())).size;
};

/** Ruido determinista (mismo informe en cada visita). */
const noise = (seed: string, i: number): number => {
  let h = 2166136261;
  for (const c of `${seed}:${i}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000 - 0.5;
};

const hoursBetween = (from: string, to: string): number => {
  const [a, b] = [from, to].map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5)));
  return (((b - a + 1440) % 1440) / 60) | 0 || 8;
};

/**
 * Series sintéticas de 8 semanas a partir de su rutina aprendida. En el producto
 * saldrían de los agregados semanales de la pasarela. Amparo tiene una deriva
 * (más baño de noche y menos movilidad); el resto, estable con ruido.
 */
const metricsFor = (r: Resident): Metric[] => {
  if (r.id === "r-carmen") return carmen;
  const wake = r.usual.find(([, room], i) => i > 0 && room === "bano")?.[0] ?? "08:30";
  const bed = [...r.usual].reverse().find(([, room]) => room === "dormitorio")?.[0] ?? "23:00";
  const sleep = Math.max(6.5, Math.min(9, hoursBetween(bed, wake) - 0.6));
  const moves = Math.max(30, r.usual.length * 3);
  const outs = r.usual.some(([, room]) => room === "fuera") ? 6 : 2;
  const drift = r.id === "r-amparo" ? [0, 0, 0, 0, 0.05, 0.15, 0.24, 0.28] : Array(8).fill(0);
  const series = (base: number, sign: number, amp: number, dec: number) =>
    WEEKS.map((_, i) => Number((base * (1 + sign * drift[i] + noise(r.id + base, i) * amp)).toFixed(dec)));
  return [
    { id: "sueno", icon: "moon", title: "Horas de sueño", unit: "h / noche", base: Number(sleep.toFixed(1)), values: series(sleep, -0.4, 0.06, 1), note: "Desde que se acuesta hasta el primer movimiento fuera del dormitorio." },
    { id: "despertares", icon: "moon-star", title: "Despertares nocturnos", unit: "por noche", base: 0.5, values: series(0.5, 1.6, 0.3, 1), note: "Salidas del dormitorio durante su horario de sueño." },
    { id: "bano", icon: "bath", title: "Visitas al baño de noche", unit: "por noche", base: 1.0, values: series(1.0, 1.2, 0.16, 1), note: "Las visitas de día se mantienen dentro de lo habitual." },
    { id: "movilidad", icon: "footprints", title: "Movilidad en casa", unit: "cambios de estancia / día", base: moves, values: series(moves, -1, 0.12, 0), decimals: 0, note: "Cambios de estancia detectados por los sensores de presencia." },
    { id: "salidas", icon: "door-open", title: "Salidas de casa", unit: "por semana", base: outs, values: series(outs, -0.5, 0.2, 0), decimals: 0, note: "Aperturas de la puerta seguidas de ausencia en casa." },
    {
      id: "compania",
      icon: "users",
      title: "Días con visitas",
      unit: "por semana",
      base: visitDays(r),
      values: WEEKS.map((_, i) => (i === WEEKS.length - 1 ? visitDays(r) : Math.max(0, Math.min(7, Math.round(visitDays(r) + noise(r.id + "c", i) * 1.4))))),
      decimals: 0,
      note: visitDays(r) ? "Sin contar las visitas del SAD. Se cuentan móviles en casa, no quién visita." : "Ninguna visita aparte del SAD en las últimas semanas.",
    },
  ];
};

/**
 * Medidas de hoy con lo que ha pasado en la simulación (historial de sensores).
 * Se combinan con la semana anterior como una media móvil de 7 días.
 */
const todayFromSim = (r: Resident): Partial<Record<string, number>> => {
  if (!sim.active) return {};
  const now = sim.now();
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const seven = new Date(midnight.getTime() + 7 * 3600_000);
  const h = sim.history(r.id).filter((m) => new Date(m.at) >= new Date(midnight.getTime() - 3 * 3600_000));
  const night = h.filter((m) => new Date(m.at) >= midnight && new Date(m.at) < seven);
  const prevNight = (m: { room: string }, i: number) => i > 0 && night[i - 1]?.room === "dormitorio" && m.room !== "dormitorio";
  const bedAt = [...h].reverse().find((m) => m.room === "dormitorio" && new Date(m.at) < midnight)?.at;
  const upAt = h.find((m) => new Date(m.at) >= new Date(midnight.getTime() + 5 * 3600_000) && m.room !== "dormitorio" && m.room !== "bano")?.at;
  // Quedarse en la cama pasada su hora de levantarse no cuenta como sueño (lo cuenta la alerta).
  const usualWake = r.usual.find(([, room], i) => i > 0 && room === "bano")?.[0] ?? "08:30";
  const cap = new Date(midnight.getTime() + (Number(usualWake.slice(0, 2)) * 60 + Number(usualWake.slice(3, 5)) + 30) * 60_000);
  const end = new Date(Math.min((upAt ? new Date(upAt) : now).getTime(), cap.getTime()));
  const sleepH = bedAt ? (end.getTime() - new Date(bedAt).getTime()) / 3600_000 - night.filter(prevNight).length * 0.4 : undefined;
  const day = h.filter((m) => new Date(m.at) >= seven);
  const elapsed = Math.max(1, (now.getTime() - seven.getTime()) / 3600_000);
  return {
    sueno: sleepH,
    despertares: night.filter(prevNight).length,
    bano: night.filter((m) => m.room === "bano").length,
    movilidad: now > seven ? Math.round((day.length * 16) / Math.min(16, elapsed)) : undefined,
    salidas: undefined,
  };
};

/** Cambio relevante: más del 20 % respecto a la base durante al menos 2 semanas seguidas. */
const flagged = (m: Metric) => m.base > 0 && m.values.slice(-2).every((v) => Math.abs(v - m.base) / m.base > 0.2);
const delta = (m: Metric) => (m.base ? Math.round(((m.values[m.values.length - 1] - m.base) / m.base) * 100) : 0);
const fmt = (v: number, d = 1) => v.toLocaleString("es-ES", { maximumFractionDigits: d });

/** Comentario con el que se cerró una alerta (lo que escribió la cuidadora o coordinación). */
const closing = (a: Alert) => [...a.log].reverse().find((l) => l.action.startsWith("Cerró") || l.action.startsWith("Resuelta") || l.action.startsWith("Marcó"));

/** Avisos del equipo de cuidados para el médico: cierres que piden revisar algo con él. */
export const doctorInbox = (): Alert[] =>
  store.state.alerts
    .filter((a) => store.resident(a.residentId)?.doctor === ME && (a.status === "resuelta" || a.status === "normal"))
    .filter((a) => /m[eé]dic/i.test(closing(a)?.comment ?? ""))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

const dayLabel = (iso: string) => new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short" }).replace(".", "");

export class DoctorApp extends View {
  static properties = { path: { attribute: false } };
  path: string[] = [];
  private period: "mensual" | "demanda" = "mensual";

  render() {
    const [screen = "pacientes", id] = this.path;
    return html`<div class="md">
      <header class="md-top">
        <span class="md-top__brand">${logoMark(24)}<b>e-Home</b><span>Informes para profesionales sanitarios</span></span>
        <nav class="md-top__nav"><a class=${screen !== "informe" ? "is-on" : ""} href="#/medico">Mis pacientes con e-Home</a><a @click=${() => toast("Ayuda: escribe a soporte@ehome")}>Ayuda</a></nav>
        <span class="md-top__me">${avatar("Pablo Gómez", "sm")}<span><b>Dr. Pablo Gómez</b><small>C. S. Pintor Colmeiro · Vigo</small></span></span>
      </header>
      ${screen === "informe" ? this.report(id ?? "r-carmen") : this.patients()}
    </div>`;
  }

  /* ---------------- Mis pacientes y avisos del equipo ---------------- */

  private patients() {
    const mine = store.state.residents.filter((r) => r.doctor === ME);
    const inbox = doctorInbox();
    return html`<article class="md-page md-list">
      <header class="md-head">
        <div>
          <span class="md-k">Atención primaria · ${simFlags.active ? NOW.toLocaleDateString("es-ES", { day: "numeric", month: "long" }) : "6 de diciembre"}</span>
          <h1>Mis pacientes con e-Home</h1>
          <p>Pacientes que han autorizado el acceso a sus informes. El informe mensual se genera el día 1; también puede pedirse a fecha de hoy.</p>
        </div>
      </header>

      <section class="md-inbox">
        <h2>${icon("inbox")} Avisos del equipo de cuidados ${inbox.length ? html`<span class="tag tag--warn">${inbox.length}</span>` : nothing}</h2>
        ${inbox.length
          ? html`<ul>
              ${inbox.map((a) => {
                const r = store.resident(a.residentId)!;
                const c = closing(a);
                return html`<li>
                  <a href="#/medico/informe/${r.id}">
                    ${avatar(r.name, "sm")}
                    <div><b>${r.name}</b> · ${a.title}<p>«${c?.comment}»</p><small>${c?.actor} · ${dayLabel(c?.at ?? a.createdAt)} ${hhmm(c?.at ?? a.createdAt)}${a.result ? ` · ${results[a.result].label}` : ""}</small></div>
                    <span class="md-inbox__go">Ver informe ${icon("chevron-right")}</span>
                  </a>
                </li>`;
              })}
            </ul>`
          : html`<p class="md-muted">Sin avisos pendientes.</p>`}
      </section>

      <table class="tbl md-tbl">
        <thead><tr><th>Paciente</th><th>Situación</th><th>Cambios relevantes</th><th>Último informe</th><th></th></tr></thead>
        <tbody>
          ${mine.map((r) => {
            const ch = metricsFor(r).filter(flagged);
            return html`<tr>
              <td><a class="md-pat" href="#/medico/informe/${r.id}">${avatar(r.name, "sm")}<span><b>${r.name}</b><small>${r.age} años · ${r.district}</small></span></a></td>
              <td>${r.conditions}</td>
              <td>${ch.length ? html`<span class="tag tag--warn">${icon("triangle-alert")} ${ch.map((m) => m.title.toLowerCase()).join(", ")}</span>` : html`<span class="tag tag--line">Estable</span>`}</td>
              <td class="num">7 dic 2026</td>
              <td><a class="btn btn--sm btn--ghost" href="#/medico/informe/${r.id}">Abrir</a></td>
            </tr>`;
          })}
        </tbody>
      </table>
    </article>`;
  }

  /* ---------------- Informe de una paciente ---------------- */

  private report(id: string) {
    const r = store.resident(id);
    if (!r || r.doctor !== ME)
      return html`<article class="md-page md-denied">
        <span class="md-denied__ic">${icon("lock")}</span>
        <h1>Sin autorización</h1>
        <p>${r ? `${r.name} no ha autorizado` : "Esta persona no ha autorizado"} que veas sus informes. Lo puede hacer ella o su familia desde la app (Datos y consentimiento), o la coordinación del servicio con su consentimiento firmado.</p>
        <a class="btn btn--sm btn--primary" href="#/medico">${icon("chevron-left")} Mis pacientes</a>
      </article>`;
    const fam = store.person(r.familyId);
    const demand = this.period === "demanda";
    const base = metricsFor(r);
    const today = demand ? todayFromSim(r) : {};
    const labels = demand ? [...WEEKS.slice(1), "hoy"] : WEEKS;
    // A fecha de hoy: media móvil de 7 días con lo medido hoy en la simulación.
    const metrics = demand
      ? base.map((m) => {
          const last = m.values[m.values.length - 1];
          const t = today[m.id];
          const v = t === undefined ? last : Number(((last * 6 + t) / 7).toFixed(m.decimals ?? 1));
          return { ...m, values: [...m.values.slice(1), v] };
        })
      : base;
    const changes = metrics.filter(flagged);
    const incidents = this.incidents(r);
    const now = simFlags.active ? NOW : new Date(2026, 11, 10);
    const told = doctorInbox().filter((a) => a.residentId === r.id);
    return html`<div class="md-bar">
        <a class="md-bar__back" href="#/medico">${icon("chevron-left")} Pacientes</a>
        <div class="tabs tabs--sm">
          <button class=${!demand ? "is-on" : ""} @click=${() => ((this.period = "mensual"), this.requestUpdate())}>Informe mensual</button>
          <button
            class=${demand ? "is-on" : ""}
            @click=${() => {
              this.period = "demanda";
              markGuide("medico-hoy");
              this.requestUpdate();
              toast(simFlags.active ? "Informe a fecha de hoy con los datos de la simulación" : "Informe generado a fecha de hoy");
            }}
          >
            A fecha de hoy
          </button>
        </div>
        <button
          class="btn btn--sm btn--primary"
          @click=${() => {
            markGuide("medico-pdf");
            window.print();
          }}
        >
          ${icon("file-down")} Exportar PDF
        </button>
      </div>

      <article class="md-page">
        <header class="md-head">
          <div>
            <span class="md-k">Informe de rutinas en el domicilio</span>
            <h1>${r.name}</h1>
            <p>${r.age} años · ${r.address}, ${r.district} · ${r.conditions}</p>
          </div>
          <dl class="md-meta">
            <div><dt>Periodo</dt><dd>${demand ? `6 nov – ${dayLabel(now.toISOString())} 2026` : "9 nov – 6 dic 2026"}</dd></div>
            <div><dt>Línea base</dt><dd>Calibrada en 14 días · 96 días de datos</dd></div>
            <div><dt>Generado</dt><dd>${demand ? `${dayLabel(now.toISOString())} 2026 · ${simFlags.active ? `${hhmm(now.toISOString())} · ` : ""}a demanda` : "7 dic 2026 · automático"}</dd></div>
          </dl>
        </header>

        ${told.length
          ? html`<p class="md-told">${icon("hand-heart")} <span><b>Aviso del equipo de cuidados:</b> «${closing(told[0])?.comment}» — ${closing(told[0])?.actor}, ${dayLabel(told[0].createdAt)}.</span></p>`
          : nothing}

        <section class="md-sum">
          <h2>${icon("triangle-alert")} Cambios relevantes <span>más del 20 % respecto a su línea base, sostenidos al menos 2 semanas</span></h2>
          ${changes.length
            ? html`<ul>
                ${changes.map(
                  (m) => html`<li>
                    <span class="md-sum__ic">${icon(m.icon)}</span>
                    <span><b>${m.title}</b> ${delta(m) > 0 ? "+" : ""}${delta(m)} % · ${fmt(m.base)} → ${fmt(m.values[m.values.length - 1])} ${m.unit}</span>
                  </li>`,
                )}
              </ul>`
            : html`<p>Sin cambios relevantes en el periodo: todas las medidas están dentro de su margen habitual.</p>`}
          ${r.id === "r-carmen"
            ? html`<p>Desde mediados de noviembre duerme menos y se despierta más por la noche, con más visitas al baño, y se mueve menos por las mañanas. El 6 de diciembre la cuidadora registró una tensión de 95/60 tras levantarse.</p>`
            : changes.length
              ? html`<p>Cambios graduales desde mediados de noviembre: ${changes.map((m) => m.title.toLowerCase()).join(", ")}. Se recomienda valorarlos en la próxima consulta.</p>`
              : nothing}
          ${demand && simFlags.active ? html`<p class="md-muted">${icon("info")} La última semana incluye lo medido hoy hasta las ${hhmm(now.toISOString())} (media móvil de 7 días).</p>` : nothing}
        </section>

        <section class="md-grid">
          ${metrics.map(
            (m) => html`<div class="md-m ${flagged(m) ? "is-flag" : ""}">
              <div class="md-m__h">
                <span class="md-m__ic">${icon(m.icon)}</span>
                <div><b>${m.title}</b><span>${m.unit}</span></div>
                ${flagged(m) ? html`<span class="tag tag--warn">${delta(m) > 0 ? "+" : ""}${delta(m)} %</span>` : html`<span class="tag tag--line">Estable</span>`}
              </div>
              ${baselineChart(m.values, m.base, labels, { decimals: m.decimals ?? 1 })}
              <p>${m.note}</p>
            </div>`,
          )}
          <div class="md-m md-m--legend">
            <b>Cómo leer las gráficas</b>
            <p><i class="md-sw md-sw--line"></i> Media semanal</p>
            <p><i class="md-sw md-sw--base"></i> Línea base de la paciente</p>
            <p><i class="md-sw md-sw--band"></i> Margen de ±20 %</p>
            <p><i class="md-sw md-sw--out"></i> Semana fuera del margen</p>
          </div>
        </section>

        <section class="md-inc">
          <h2>Incidencias atendidas en el periodo</h2>
          ${incidents.length
            ? html`<ol>
                ${incidents.map((i) => html`<li><span class="num">${i.at}</span><div><b>${i.t}</b><p>${i.d}</p><small>${i.who}</small></div></li>`)}
              </ol>`
            : html`<p class="md-muted">Ninguna incidencia en el periodo.</p>`}
        </section>

        <footer class="md-foot">
          <p>${icon("info")} Datos de sensores de presencia y de apertura del domicilio. No constituyen un diagnóstico.</p>
          <p>${icon("lock")} Acceso autorizado por ${r.name}${fam ? ` y ${fam.name} (${fam.title.replace(/^./, (c) => c.toLowerCase())})` : ""} · solo para el Dr. Pablo Gómez.</p>
        </footer>
      </article>`;
  }

  /** Incidencias: las alertas reales de la persona (con el cierre de quien la atendió). */
  private incidents(r: Resident) {
    const live = store.state.alerts
      .filter((a) => a.residentId === r.id && a.type !== "dispositivo" && a.severity !== "info")
      .map((a) => (a.id === STORY_ALERT && !simFlags.active ? (store.preview(a.id, "cerrada") ?? a) : a))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((a) => {
        const c = closing(a);
        const done = a.status === "resuelta" || a.status === "normal";
        return {
          at: `${dayLabel(a.createdAt)} · ${hhmm(a.createdAt)}`,
          t: a.title,
          d: done ? (c?.comment ?? a.summary) : `${a.summary} (en curso)`,
          who: done ? `${c?.actor ?? "Coidar"}${a.result ? ` · ${results[a.result].label}` : a.status === "normal" ? " · era normal" : ""}` : "Registrada por e-Home",
        };
      });
    const past =
      r.id === "r-carmen"
        ? [
            { at: "6 dic · 03:15", t: "Noche inquieta", d: "26 min de idas y venidas entre estancias; volvió a la cama sola.", who: "Registrada por e-Home" },
            { at: "23 nov · 02:50", t: "Noche inquieta", d: "18 min fuera del dormitorio. Sin intervención.", who: "Registrada por e-Home" },
          ]
        : [];
    return [...live, ...past];
  }
}

customElements.define("doctor-app", DoctorApp);
