/**
 * Tiempo en Vigo (US-10). En producción vendría de la API de MeteoGalicia
 * según la ubicación de cada casa; aquí es una previsión fija para la demo:
 * el domingo 6 de diciembre llueve hasta mediodía.
 */
export interface Weather {
  temp: number;
  sky: "lluvia" | "chubascos" | "nublado" | "despejado";
  /** Llueve lo bastante como para no salir a pasear. */
  rain: boolean;
  icon: string;
  label: string;
}

const SKY = {
  lluvia: { icon: "cloud-rain", rain: true },
  chubascos: { icon: "cloud-drizzle", rain: true },
  nublado: { icon: "cloud", rain: false },
  despejado: { icon: "sun", rain: false },
} as const;

/** Por horas del domingo 6: [desde la hora, cielo, temperatura]. */
const SUNDAY: [number, Weather["sky"], number][] = [
  [0, "nublado", 8],
  [7, "lluvia", 9],
  [12, "chubascos", 11],
  [14, "nublado", 12],
  [18, "nublado", 10],
  [21, "despejado", 8],
];

/** Resto de días: un patrón por día de la semana (0 = domingo). */
const WEEK: Record<number, [Weather["sky"], number]> = {
  1: ["despejado", 13],
  2: ["nublado", 12],
  3: ["lluvia", 11],
  4: ["chubascos", 12],
  5: ["despejado", 14],
  6: ["nublado", 13],
};

const make = (sky: Weather["sky"], temp: number): Weather => ({ sky, temp, ...SKY[sky], label: `${temp} °C · ${sky}` });

export const weatherAt = (d: Date): Weather => {
  if (d.getDay() !== 0) {
    const [sky, t] = WEEK[d.getDay()];
    return make(sky, t);
  }
  const h = d.getHours();
  const row = [...SUNDAY].reverse().find(([from]) => h >= from) ?? SUNDAY[0];
  return make(row[1], row[2]);
};

/** Hasta qué hora sigue lloviendo hoy (para el aviso del panel). */
export const rainUntil = (d: Date): string | null => {
  if (!weatherAt(d).rain) return null;
  const t = new Date(d);
  for (let i = 0; i < 24 && weatherAt(t).rain; i++) t.setHours(t.getHours() + 1, 0, 0, 0);
  return `${String(t.getHours()).padStart(2, "0")}:00`;
};
