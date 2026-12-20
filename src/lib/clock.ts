/**
 * Reloj del prototipo.
 *
 * La demo cuenta la historia del storyboard: domingo 6 de diciembre de 2026.
 * A las 10:30 Carmen todavía no se ha levantado. En modo storyboard la hora está
 * congelada a las 10:32 (BASE) para que alertas, ritmos y registros digan lo
 * mismo en todas las pantallas.
 *
 * En modo simulación la hora avanza: el motor (src/sim) llama a setNow() y
 * NOW / NOW_LABEL cambian en vivo (son enlaces vivos de módulo ES).
 * Los datos de partida (seed) siempre se calculan respecto a BASE.
 */
export const BASE = new Date(2026, 11, 6, 10, 32, 0);

const pad = (n: number) => String(n).padStart(2, "0");
const label = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export let NOW = new Date(BASE);
export let NOW_LABEL = label(NOW);

/** Mueve el reloj (solo lo usa el motor de simulación). */
export const setNow = (d: Date): void => {
  NOW = d;
  NOW_LABEL = label(d);
};

export const toMin = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export const fromMin = (min: number): string => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

export const plus = (hhmm: string, minutes: number): string => fromMin(toMin(hhmm) + minutes);

/**
 * Convierte «HH:MM» en la fecha más reciente con esa hora respecto a BASE: hasta
 * las 10:32 es el domingo 6; después, el sábado 5. `daysBack` permite fechas
 * anteriores. Es para los datos de partida y el storyboard, no para la hora viva.
 */
export const at = (hhmm: string, daysBack = 0): string => {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(BASE);
  d.setHours(h, m, 0, 0);
  if (h * 60 + m > BASE.getHours() * 60 + BASE.getMinutes()) d.setDate(d.getDate() - 1);
  d.setDate(d.getDate() - daysBack);
  return d.toISOString();
};

export const nowIso = (): string => NOW.toISOString();

/** Hora de hoy (domingo 6), aunque sea posterior a la hora congelada: para escenas futuras del storyboard. */
export const today = (hhmm: string): string => {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(BASE);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

export const hhmm = (iso: string): string => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const minutesSince = (iso: string): number =>
  Math.max(0, Math.round((NOW.getTime() - new Date(iso).getTime()) / 60_000));

export const ago = (iso: string): string => {
  const m = minutesSince(iso);
  if (m < 1) return "ahora";
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "ayer" : `hace ${d} días`;
};

export const elapsed = (iso: string): string => {
  const m = minutesSince(iso);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${pad(m % 60)} min`;
};

export const dayLabel = (iso: string): string => {
  const d = new Date(iso);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const yesterday = new Date(NOW);
  yesterday.setDate(NOW.getDate() - 1);
  if (same(d, NOW)) return "Hoy";
  if (same(d, yesterday)) return "Ayer";
  return new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short" }).format(d);
};

export const longDate = (d: Date = NOW): string => {
  const s = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long" }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
};
