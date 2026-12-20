/**
 * IA simulada (#5 · #9): compara lo que ven los sensores con la rutina aprendida
 * de cada persona y decide si hay una anomalía y de qué gravedad.
 *
 * No es un modelo entrenado: son reglas con umbrales que dependen de la
 * sensibilidad configurada por tipo de alerta y de la tolerancia de la persona,
 * que es exactamente lo que el coordinador puede ajustar en el panel.
 */
import type { AlertSource, AlertType, Device, Resident, RhythmStep, Severity, TimelineItem } from "../data/types";
import { toMin } from "../lib/clock";
import { rooms } from "../lib/labels";
import { label, type Move, type SensorEvent } from "./world";
import { weatherAt } from "./weather";

const MIN = 60_000;

export interface Detection {
  /** Identifica el episodio para no avisar dos veces de lo mismo. */
  key: string;
  at: Date;
  type: AlertType;
  severity: Severity;
  title: string;
  summary: string;
  sources: AlertSource[];
  expected: string;
  observed: string;
  path?: Move["room"][];
  /** Motivo por el que no se envía (visita en casa o tiempo). */
  suppressed?: { reason: string; kind: "visita" | "tiempo" };
}

/* ------------------------------------------------------------------ */
/* Lo que se sabe de la rutina                                          */
/* ------------------------------------------------------------------ */

const sorted = (u: RhythmStep[]) => [...u].sort((a, b) => toMin(a[0]) - toMin(b[0]));

/** Hora habitual de levantarse: primera visita al baño entre las 05:00 y las 11:00. */
export const wakeTime = (r: Resident): string | undefined =>
  sorted(r.usual).find(([t, room]) => room === "bano" && toMin(t) >= 300 && toMin(t) <= 660)?.[0];

/** Hora habitual de acostarse: entrada en el dormitorio a partir de las 21:00. */
export const bedTime = (r: Resident): string | undefined => {
  const late = sorted(r.usual).filter(([t, room]) => room === "dormitorio" && toMin(t) >= 1260);
  return late[late.length - 1]?.[0] ?? sorted(r.usual).find(([t, room]) => room === "dormitorio" && toMin(t) < 180)?.[0];
};

/** Horas a las que suele salir de casa. */
const outings = (r: Resident): number[] => r.usual.filter(([, room]) => room === "fuera").map(([t]) => toMin(t));

const inSleep = (r: Resident, when: Date): boolean => {
  const wake = wakeTime(r);
  const bed = bedTime(r);
  const tod = when.getHours() * 60 + when.getMinutes();
  if (!wake || !bed) return tod < 360;
  const b = toMin(bed);
  const w = toMin(wake);
  return b > w ? tod >= b || tod < w : tod >= b && tod < w;
};

const level = (r: Resident, type: AlertType): number | null => {
  const s = r.sensitivity.find((x) => x.type === type);
  if (s && !s.enabled) return null;
  return s?.level ?? 3;
};

const tolerance = (r: Resident): number => ({ baja: 0.75, media: 1, alta: 1.25 })[r.tolerance ?? "media"];

/** Umbrales en minutos (la tabla que se explica en la casa simulada). */
export const thresholds = (r: Resident) => {
  const inact = level(r, "inactividad");
  const out = level(r, "salida");
  const tol = tolerance(r);
  return {
    /** Minutos sin levantarse a partir de su hora habitual. */
    morning: inact === null ? null : Math.round((60 + 20 * inact) * tol),
    /** Minutos seguidos en el baño. */
    bath: inact === null ? null : Math.round((30 - 4 * inact) * tol),
    /** Minutos fuera de casa a una hora que no es la suya. */
    dayOut: out === null ? null : Math.round((25 - 3 * out) * tol),
    /** Minutos fuera de casa de madrugada: regla fija, también durante la calibración. */
    nightOut: 2,
    /** Cambios de estancia en 20 minutos durante su horario de sueño. */
    erratic: level(r, "erratico") === null ? null : 6,
  };
};

/* ------------------------------------------------------------------ */
/* Evaluación                                                           */
/* ------------------------------------------------------------------ */

/** Desde cuándo está en la estancia actual. */
const currentSince = (h: Move[]): Move | undefined => {
  let i = h.length - 1;
  if (i < 0) return undefined;
  while (i > 0 && h[i - 1].room === h[i].room) i--;
  return h[i];
};

const fmt = (d: Date) => label(d);
const plusMin = (d: Date, m: number) => new Date(d.getTime() + m * MIN);

export interface RuleInput {
  r: Resident;
  history: Move[];
  events: SensorEvent[];
  devices: Device[];
  silent: Record<string, string>;
  now: Date;
}

export const evaluate = ({ r, history, events, devices, silent, now }: RuleInput): Detection[] => {
  const out: Detection[] = [];
  if (r.privacyUntil && new Date(r.privacyUntil) > now) return out;
  const learning = r.model.state !== "activo";
  const th = thresholds(r);
  const cur = currentSince(history);
  const nowIso = now.toISOString();
  const day = now.toDateString();

  // Salidas de casa.
  if (cur && cur.room === "fuera") {
    const since = new Date(cur.at);
    if (inSleep(r, since)) {
      const at = plusMin(since, th.nightOut);
      if (at <= now)
        out.push({
          key: `salida:${cur.at}`,
          at,
          type: "salida",
          severity: "critica",
          title: "Salida de casa de madrugada",
          summary: `Salió a las ${fmt(since)} y no ha vuelto. Nadie en la vivienda.`,
          sources: [
            { icon: "door-open", label: "Puerta de entrada abierta", detail: "Contacto de la puerta", at: fmt(since) },
            { icon: "house", label: "Nadie en la vivienda", detail: "Ningún sensor de presencia activo", at: fmt(plusMin(since, 1)) },
            { icon: "moon", label: "En su horario de sueño", detail: `Rutina aprendida · ${bedTime(r) ?? "—"} – ${wakeTime(r) ?? "—"}`, at: fmt(since) },
          ],
          expected: `Durmiendo (${bedTime(r) ?? "—"} – ${wakeTime(r) ?? "—"}).`,
          observed: `Ha salido de casa a las ${fmt(since)}.`,
        });
    } else if (!learning && th.dayOut !== null) {
      const tod = since.getHours() * 60 + since.getMinutes();
      const usual = outings(r).some((o) => Math.abs(o - tod) <= 45);
      const at = plusMin(since, th.dayOut);
      if (!usual && at <= now) {
        const walk = outings(r)[0];
        out.push({
          key: `salida:${cur.at}`,
          at,
          type: "salida",
          severity: "aviso",
          title: "Salida fuera de su rutina",
          summary: `Salió a las ${fmt(since)} y lleva ${th.dayOut} min fuera. ${walk !== undefined ? `Suele salir hacia las ${fmt(new Date(new Date(since).setHours(0, walk, 0, 0)))}.` : "No suele salir."}${weatherAt(since).rain ? ` Está lloviendo (${weatherAt(since).temp} °C).` : ""}`,
          sources: [
            { icon: "door-open", label: "Puerta de entrada abierta", detail: "Contacto de la puerta", at: fmt(since) },
            { icon: "house", label: "Nadie en la vivienda", detail: "Ningún sensor de presencia activo", at: fmt(plusMin(since, 1)) },
          ],
          expected: walk !== undefined ? `Salir hacia las ${fmt(new Date(new Date(since).setHours(0, walk, 0, 0)))}.` : "En casa.",
          observed: `Fuera de casa desde las ${fmt(since)}.`,
        });
      }
    }
  }

  // Baño.
  if (!learning && cur && cur.room === "bano" && th.bath !== null) {
    const since = new Date(cur.at);
    const at = plusMin(since, th.bath);
    if (at <= now)
      out.push({
        key: `bano:${cur.at}`,
        at,
        type: "inactividad",
        severity: "critica",
        title: "Más tiempo del habitual en el baño",
        summary: `Lleva ${Math.round((now.getTime() - since.getTime()) / MIN)} minutos en el baño sin salir. Suele estar 5–8.`,
        sources: [
          { icon: "activity", label: "Sigue en el baño", detail: `Sensor de presencia · desde las ${fmt(since)}`, at: fmt(since) },
          { icon: "door-closed", label: "No hay movimiento en otras estancias", detail: "Resto de sensores sin actividad", at: fmt(at) },
        ],
        expected: `Visitas al baño de 5–8 min (umbral: ${th.bath} min).`,
        observed: `En el baño desde las ${fmt(since)}.`,
      });
  }

  // Inactividad matinal.
  const wake = wakeTime(r);
  if (!learning && wake && th.morning !== null && cur && cur.room === "dormitorio") {
    const w = new Date(now);
    const [h, m] = wake.split(":").map(Number);
    w.setHours(h, m, 0, 0);
    const at = plusMin(w, th.morning);
    if (new Date(cur.at) < w && at <= now && now.getHours() < 15) {
      const fridge = [...events].reverse().find((e) => e.residentId === r.id && e.kind === "nevera" && e.at > cur.at);
      out.push({
        key: `inactividad:${day}`,
        at,
        type: "inactividad",
        severity: "aviso",
        title: "Sin actividad matinal",
        summary: `Son las ${fmt(at)} y no se ha levantado ni ha desayunado. Suele hacerlo hacia las ${wake}.`,
        sources: [
          { icon: "bed-double", label: "Sin movimiento fuera del dormitorio", detail: `Sensores de presencia · desde las ${fmt(new Date(cur.at))}`, at: fmt(at) },
          { icon: "refrigerator", label: fridge ? "La nevera se ha abierto" : "La nevera no se ha abierto", detail: "Contacto de nevera", at: fmt(at) },
          { icon: "door-closed", label: "No ha salido de casa", detail: "Contacto de la puerta de entrada", at: fmt(at) },
        ],
        expected: `Levantarse hacia las ${wake} (rutina aprendida en ${r.model.day} días · tolerancia ${th.morning} min).`,
        observed: `Ninguna actividad fuera del dormitorio desde las ${fmt(new Date(cur.at))}.`,
      });
    }
  }

  // Idas y venidas de noche (gravedad baja: se registra sin avisar).
  if (th.erratic !== null && inSleep(r, now)) {
    const from = plusMin(now, -20).toISOString();
    const recent = history.filter((x) => x.at > from && x.at <= nowIso && x.room !== "fuera");
    if (recent.length >= th.erratic) {
      out.push({
        key: `erratico:${day}`,
        at: new Date(recent[th.erratic - 1].at),
        type: "erratico",
        severity: "info",
        title: "Noche inquieta",
        summary: `${recent.length} cambios de estancia en 20 minutos, en su horario de sueño.`,
        sources: [
          { icon: "route", label: `${recent.length} cambios de estancia`, detail: [...new Set(recent.map((x) => rooms[x.room].label))].join(" · "), at: fmt(new Date(recent[0].at)) },
          { icon: "clock", label: "Dentro de su horario de sueño", detail: "Rutina aprendida", at: fmt(new Date(recent[0].at)) },
        ],
        expected: `Durmiendo (${bedTime(r) ?? "—"} – ${wakeTime(r) ?? "—"}).`,
        observed: `Idas y venidas desde las ${fmt(new Date(recent[0].at))}.`,
        path: recent.map((x) => x.room),
      });
    }
  }

  // Paseo habitual (US-10): si no sale y está lloviendo, no se avisa.
  const walk = outings(r).find((o) => o >= 420 && o <= 1200);
  if (!learning && walk !== undefined && level(r, "rutina") !== null) {
    const w = new Date(now);
    w.setHours(0, walk, 0, 0);
    const at = plusMin(w, 60);
    const wentOut = history.some((x) => x.room === "fuera" && new Date(x.at) >= plusMin(w, -60) && x.at <= nowIso);
    if (at <= now && now.getHours() < 15 && !wentOut) {
      const wx = weatherAt(w);
      out.push({
        key: `paseo:${day}`,
        at,
        type: "rutina",
        severity: "info",
        title: "No ha salido a su paseo habitual",
        summary: `Suele salir hacia las ${fmt(w)} y hoy no ha salido de casa.`,
        sources: [
          { icon: "door-closed", label: "La puerta no se ha abierto", detail: "Contacto de la puerta de entrada", at: fmt(at) },
          { icon: "house", label: "Sigue en casa", detail: "Sensores de presencia", at: fmt(at) },
        ],
        expected: `Paseo hacia las ${fmt(w)}.`,
        observed: "No ha salido.",
        suppressed: wx.rain ? { reason: `${wx.sky === "lluvia" ? "Llueve" : "Hay chubascos"} (${wx.temp} °C)`, kind: "tiempo" } : undefined,
      });
    }
  }

  // Visitas en casa (US-16): las alertas de rutina no se envían. Las críticas, sí.
  const company = r.company ?? [];
  for (const d of out) {
    if (d.suppressed || d.severity === "critica" || d.type === "dispositivo") continue;
    if ((r.visitors ?? 0) > 0) d.suppressed = { reason: `Había ${r.visitors} móvil${r.visitors > 1 ? "es" : ""} en casa`, kind: "visita" };
    else if (d.type === "salida" && cur) {
      const left = new Date(cur.at).getTime();
      const together = company.some((p) => p.to && !p.sad && Math.abs(new Date(p.to).getTime() - left) <= 3 * MIN);
      if (together) d.suppressed = { reason: "Salió acompañada: los móviles de la visita se fueron a la vez", kind: "visita" };
    }
  }

  // Dispositivos.
  for (const d of devices) {
    const s = silent[d.id];
    if (s) {
      const at = plusMin(new Date(s), 30);
      if (at <= now)
        out.push({
          key: `silencio:${d.id}:${s}`,
          at,
          type: "dispositivo",
          severity: "info",
          title: `Sensor ${d.kind === "pir" ? "de presencia" : "de contacto"} sin comunicar`,
          summary: `${rooms[d.room].label}: más de 30 minutos sin datos. Se avisa al equipo técnico.`,
          sources: [{ icon: "wifi-off", label: `${d.id} · ${rooms[d.room].label}`, detail: `Último dato a las ${fmt(new Date(s))}`, at: fmt(at) }],
          expected: "Un dato al menos cada 30 minutos.",
          observed: `Sin datos desde las ${fmt(new Date(s))}.`,
        });
    }
    if (d.battery < 20)
      out.push({
        key: `bateria:${d.id}`,
        at: now,
        type: "dispositivo",
        severity: "info",
        title: `Batería baja en el sensor ${rooms[d.room].label.toLowerCase() === "baño" ? "del baño" : `de ${rooms[d.room].label.toLowerCase()}`}`,
        summary: `${d.battery} % de batería. Se avisa al equipo técnico para cambiar la pila.`,
        sources: [{ icon: "battery-low", label: `${d.id} · ${rooms[d.room].label}`, detail: `${d.battery} % de batería`, at: fmt(now) }],
        expected: "Batería por encima del 20 %.",
        observed: `${d.battery} %.`,
      });
  }

  return out;
};

/* ------------------------------------------------------------------ */
/* Cronología de las últimas 12 h para el cuidador (#18)                 */
/* ------------------------------------------------------------------ */

export const timelineFor = (r: Resident, history: Move[], events: SensorEvent[], until: Date, detection: Detection): TimelineItem[] => {
  const from = plusMin(until, -12 * 60).toISOString();
  const items: (TimelineItem & { sort: string })[] = [];
  const h = history.filter((m) => m.at > from && m.at <= until.toISOString());
  let lastBed: Move | undefined;
  h.forEach((m, i) => {
    const prev = h[i - 1];
    const t = new Date(m.at);
    if (m.room === "dormitorio" && (t.getHours() >= 20 || t.getHours() < 6) && !lastBed) {
      lastBed = m;
      items.push({ sort: m.at, at: fmt(t), icon: "moon", title: "Se acuesta", text: "Entra en el dormitorio." });
    }
    if (m.room === "bano" && prev?.room === "dormitorio" && t.getHours() >= 5 && t.getHours() < 12)
      items.push({ sort: m.at, at: fmt(t), icon: "sun", title: "Se levanta", text: "Primera visita al baño de la mañana." });
    if (m.room === "fuera") items.push({ sort: m.at, at: fmt(t), icon: "door-open", title: "Sale de casa", text: "Se abre la puerta y no queda nadie dentro.", tone: "warn" });
  });
  const err = h.filter((m) => inSleep(r, new Date(m.at)) && m.room !== "dormitorio" && m.room !== "fuera");
  if (err.length >= 4)
    items.push({ sort: err[0].at, at: fmt(new Date(err[0].at)), icon: "moon-star", title: "Noche inquieta", text: `${err.length} cambios de estancia entre ${[...new Set(err.map((m) => rooms[m.room].label.toLowerCase()))].join(", ")}.`, tone: "warn" });
  events
    .filter((e) => e.residentId === r.id && e.kind === "nevera" && e.at > from && e.at <= until.toISOString())
    .slice(-1)
    .forEach((e) => items.push({ sort: e.at, at: fmt(new Date(e.at)), icon: "refrigerator", title: "Abre la nevera", text: "Desayuno o tentempié." }));
  items.push({
    sort: detection.at.toISOString(),
    at: fmt(detection.at),
    icon: "bell-ring",
    title: detection.severity === "critica" ? "Alerta crítica a coordinación" : "Alerta media a coordinación",
    text: detection.summary,
    tone: "crit",
  });
  return items.sort((a, b) => a.sort.localeCompare(b.sort)).map(({ sort: _s, ...it }) => it);
};
