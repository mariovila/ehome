/**
 * Mundo de la simulación: historial de estancias por persona y estado inicial
 * de cada escenario, recortado a su hora de inicio.
 */
import { initialState } from "../data/seed";
import type { AppState, Resident, RhythmStep, RoomId } from "../data/types";
import { BASE, toMin } from "../lib/clock";

export interface Move {
  /** ISO. */
  at: string;
  room: RoomId;
}

/** Lo que pasa en la casa, tal como lo verían los sensores. */
export interface SensorEvent {
  at: string;
  residentId: string;
  kind: "pir" | "puerta" | "nevera" | "llavero" | "dispositivo" | "sistema" | "visita";
  room: RoomId;
  text: string;
}

const MIN = 60_000;
const DAY = 1440;
const SEED_LABEL = "10:32";

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const pad = (n: number) => String(n).padStart(2, "0");
export const label = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Fecha del día de la historia (domingo 6) a una hora «HH:MM»; con `dayOffset`, otros días. */
export const onDay = (hhmm: string, dayOffset = 0): Date => {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(BASE);
  d.setHours(h, m, 0, 0);
  d.setDate(d.getDate() + dayOffset);
  return d;
};

/* ------------------------------------------------------------------ */
/* Historial                                                            */
/* ------------------------------------------------------------------ */

/**
 * El ritmo del seed son pasos «HH:MM» dentro de la ventana de 24 h que acaba en
 * BASE (de las 10:32 del sábado a las 10:32 del domingo). Lo pasamos a fechas.
 */
const seedHistory = (r: Resident): Move[] => {
  const winStart = BASE.getTime() - DAY * MIN;
  return r.rhythm
    .map(([t, room]) => {
      const off = (toMin(t) - toMin(SEED_LABEL) + DAY) % DAY;
      return { at: new Date(winStart + off * MIN).toISOString(), room };
    })
    .sort((a, b) => a.at.localeCompare(b.at));
};

/** Estancia que marca la rutina aprendida a una hora del día. */
export const usualRoomAt = (usual: RhythmStep[], when: Date): RoomId | undefined => {
  if (!usual.length) return undefined;
  const tod = when.getHours() * 60 + when.getMinutes();
  const sorted = [...usual].sort((a, b) => toMin(a[0]) - toMin(b[0]));
  let room = sorted[sorted.length - 1][1];
  for (const [t, rm] of sorted) if (toMin(t) <= tod) room = rm;
  return room;
};

/** Cambios de estancia de la rutina habitual entre dos instantes (excluye `from`, incluye `to`). */
export const usualTransitions = (usual: RhythmStep[], from: Date, to: Date): Move[] => {
  if (!usual.length || to <= from) return [];
  const out: Move[] = [];
  const startDay = new Date(from);
  startDay.setHours(0, 0, 0, 0);
  for (let d = new Date(startDay); d <= to; d.setDate(d.getDate() + 1)) {
    for (const [t, room] of usual) {
      const [h, m] = t.split(":").map(Number);
      const when = new Date(d);
      when.setHours(h, m, 0, 0);
      if (when > from && when <= to) out.push({ at: when.toISOString(), room });
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
};

export const roomAt = (history: Move[], when: Date): RoomId | undefined => {
  const iso = when.toISOString();
  let room: RoomId | undefined;
  for (const m of history) {
    if (m.at <= iso) room = m.room;
    else break;
  }
  return room;
};

/** Ritmo de las últimas 24 h (lo que dibujan las cintas) a partir del historial. */
export const rhythmFrom = (history: Move[], now: Date): RhythmStep[] => {
  if (!history.length) return [];
  const start = new Date(now.getTime() - DAY * MIN);
  const first = roomAt(history, start);
  const startIso = start.toISOString();
  const nowIso = now.toISOString();
  const steps: RhythmStep[] = first ? [[label(start), first]] : [];
  for (const m of history) if (m.at > startIso && m.at <= nowIso) steps.push([label(new Date(m.at)), m.room]);
  // Dos pasos con la misma hora: se queda el último.
  const out: RhythmStep[] = [];
  for (const s of steps) {
    const prev = out[out.length - 1];
    if (prev && prev[0] === s[0]) out[out.length - 1] = s;
    else out.push(s);
  }
  return out;
};

/* ------------------------------------------------------------------ */
/* Estado inicial de un escenario                                       */
/* ------------------------------------------------------------------ */

export interface WorldInit {
  state: AppState;
  history: Record<string, Move[]>;
}

/**
 * Parte de los datos de la demo y los deja como estaban a la hora `start`:
 * quita lo que todavía no ha pasado, recalcula dónde está cada persona y
 * deja fuera las alertas que el escenario va a generar en directo.
 */
export const worldAt = (start: Date, opts: { drop: string[] }): WorldInit => {
  const state = clone(initialState);
  const iso = start.toISOString();
  const winStart = new Date(start.getTime() - DAY * MIN);

  // Alertas: solo las que ya habían saltado, sin lo que pasó después.
  state.alerts = state.alerts
    .filter((a) => !opts.drop.includes(a.id) && a.createdAt <= iso)
    .map((a) => {
      a.log = a.log.filter((l) => l.at <= iso);
      return a;
    });
  const kept = new Set(state.alerts.map((a) => a.id));

  // Visitas: las de esta mañana aún no se han hecho; las urgentes de alertas quitadas desaparecen.
  const hhmm = label(start);
  state.visits = state.visits
    .filter((v) => !v.alertId || kept.has(v.alertId))
    .map((v) => {
      if (!v.alertId && (v.status === "hecha" || v.status === "en curso") && v.time >= hhmm) v.status = "programada";
      return v;
    });

  state.notes = state.notes.filter((n) => n.at <= iso);
  state.audit = state.audit.filter((a) => a.at <= iso);

  // Compañía: solo lo que ya había pasado; los móviles en casa, los de las visitas abiertas.
  for (const r of state.residents) {
    r.company = (r.company ?? [])
      .filter((p) => p.from <= iso)
      .map((p) => (p.to && p.to > iso ? { ...p, to: undefined } : p));
    r.avoided = (r.avoided ?? []).filter((x) => x.at <= iso);
    r.visitors = r.company.filter((p) => !p.to).reduce((n, p) => n + p.phones, 0);
  }

  // Historial de estancias: lo anterior a BASE-24h se completa con la rutina.
  const history: Record<string, Move[]> = {};
  for (const r of state.residents) {
    let h = seedHistory(r);
    if (h.length && r.usual.length && new Date(h[0].at) > winStart) {
      const pre = usualTransitions(r.usual, new Date(winStart.getTime() - MIN), new Date(h[0].at));
      const firstRoom = usualRoomAt(r.usual, winStart);
      h = [...(firstRoom ? [{ at: winStart.toISOString(), room: firstRoom }] : []), ...pre.filter((m) => m.at < h[0].at), ...h];
    }
    h = h.filter((m) => m.at <= iso);
    history[r.id] = h;
    r.rhythm = rhythmFrom(h, start);
    const last = h[h.length - 1];
    if (last) {
      r.room = last.room;
      r.lastActivity = last.at;
    }
  }

  return { state, history };
};
