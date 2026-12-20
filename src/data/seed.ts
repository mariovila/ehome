import { at, BASE, plus, toMin, today } from "../lib/clock";

/** Hora de referencia de los datos de partida (BASE): las 10:32 del domingo. */
const NOW_LABEL = "10:32";
import type {
  Alert,
  AppState,
  AuditEntry,
  AvoidedAlert,
  CompanyPeriod,
  Device,
  Episode,
  Hub,
  Job,
  Note,
  PermRow,
  Person,
  Resident,
  RhythmStep,
  RoomId,
  Sensitivity,
  Visit,
} from "./types";

/* ------------------------------------------------------------------ */
/* Personas de la empresa (ficticia): Coidar · cuidado a domicilio      */
/* ------------------------------------------------------------------ */

const people: Person[] = [
  { id: "u-uxia", name: "Uxía Nogueira", short: "Uxía", role: "admin", title: "Dirección del servicio" },
  { id: "u-ruben", name: "Rubén Otero", short: "Rubén", role: "coordinador", title: "Coordinador SAD · turno de mañana", shift: "mañana", onShift: true },
  { id: "u-iria", name: "Iria Castro", short: "Iria", role: "coordinador", title: "Coordinadora SAD · tarde y noche", shift: "noche" },
  { id: "u-laura", name: "Laura Varela", short: "Laura", role: "cuidador", title: "Cuidadora · mañana", shift: "mañana", zone: "Centro", onShift: true, phone: "+34 600 112 233", pos: [46, 52] },
  { id: "u-nuria", name: "Nuria Piñeiro", short: "Nuria", role: "cuidador", title: "Cuidadora · mañana", shift: "mañana", zone: "Centro", onShift: true, phone: "+34 600 778 899", pos: [47, 36] },
  { id: "u-anton", name: "Antón Lago", short: "Antón", role: "cuidador", title: "Cuidador · mañana", shift: "mañana", zone: "Teis · Bouzas", onShift: true, phone: "+34 600 334 455", pos: [64, 28] },
  { id: "u-teresa", name: "Teresa Paz", short: "Teresa", role: "cuidador", title: "Cuidadora · tarde", shift: "tarde", zone: "Centro" },
  { id: "u-brais", name: "Brais Novoa", short: "Brais", role: "cuidador", title: "Cuidador · noche", shift: "noche", zone: "Teis · Bouzas" },
  { id: "u-ivan", name: "Iván Comesaña", short: "Iván", role: "tecnico", title: "Técnico instalador" },
  { id: "u-gomez", name: "Pablo Gómez", short: "Dr. Gómez", role: "medico", title: "Médico de atención primaria · C. S. Pintor Colmeiro" },
  { id: "u-marta", name: "Marta Domínguez", short: "Marta", role: "familiar", title: "Hija de Carmen" },
  { id: "u-andres", name: "Andrés Rey", short: "Andrés", role: "familiar", title: "Hijo de Pilar" },
  { id: "u-sara", name: "Sara Méndez", short: "Sara", role: "familiar", title: "Nieta de Luisa" },
];

/* ------------------------------------------------------------------ */
/* Ritmos: generamos el día a partir de unos pocos hitos                */
/* ------------------------------------------------------------------ */

interface DayShape {
  /** Sin `wake`: hoy no se ha levantado. */
  wake?: string;
  lunch: string;
  dinner: string;
  bed: string;
  walk?: [string, number];
  nap?: [string, number];
  night?: RhythmStep[];
  evening?: RhythmStep[];
  /** Pasos de esta mañana, después de levantarse. */
  morning?: RhythmStep[];
}

/** Últimas 24 h: de las 10:32 del sábado a las 10:32 del domingo. */
export const day = (s: DayShape, start: RoomId = "salon"): RhythmStep[] => {
  const steps: RhythmStep[] = [[NOW_LABEL, start]];
  // Visitas al baño de 5–8 min: lo que la IA considera habitual (umbral mínimo de 10 min).
  if (s.wake) steps.push([s.wake, "bano"], [plus(s.wake, 8), "cocina"], [plus(s.wake, 40), "salon"]);
  if (s.morning) steps.push(...s.morning);
  if (s.walk) {
    steps.push([s.walk[0], "entrada"], [plus(s.walk[0], 3), "fuera"], [plus(s.walk[0], s.walk[1]), "entrada"], [plus(s.walk[0], s.walk[1] + 2), "salon"]);
  }
  steps.push([plus(s.lunch, -6), "bano"], [s.lunch, "cocina"], [plus(s.lunch, 50), "salon"]);
  if (s.nap) steps.push([s.nap[0], "dormitorio"], [plus(s.nap[0], s.nap[1]), "salon"]);
  if (s.evening) steps.push(...s.evening);
  steps.push([s.dinner, "cocina"], [plus(s.dinner, 45), "salon"], [plus(s.bed, -8), "bano"], [s.bed, "dormitorio"]);
  if (s.night) steps.push(...s.night);
  return steps;
};

const episodes = (busqueda: number[], nocturno: number[]): Episode[] => {
  const weeks = ["12 oct", "19 oct", "26 oct", "2 nov", "9 nov", "16 nov", "23 nov", "30 nov"];
  return weeks.map((week, i) => ({ week, busqueda: busqueda[i] ?? 0, nocturno: nocturno[i] ?? 0 }));
};

const sensitivity = (overrides: Partial<Record<Sensitivity["type"], Partial<Sensitivity>>> = {}): Sensitivity[] =>
  (["salida", "nocturna", "inactividad", "erratico", "rutina", "dispositivo"] as const).map((type) => ({
    type,
    enabled: true,
    level: 3,
    ...overrides[type],
  }));

const learnedStd = (sleep: string, meals: string, bath: string, outings: string) => [
  { icon: "moon", label: "Sueño", value: sleep },
  { icon: "utensils", label: "Comidas", value: meals },
  { icon: "bath", label: "Baño", value: bath },
  { icon: "footprints", label: "Salidas", value: outings },
];

const versions = (current: number, lastNote: string) => [
  { v: current, at: at("05:00"), note: lastNote, examples: 0 },
  { v: current - 1, at: at("05:00", 1), note: "Actualización incremental nocturna", examples: 0 },
  { v: current - 2, at: at("05:00", 2), note: "Actualización incremental nocturna", examples: 0 },
  { v: current - 3, at: at("05:00", 3), note: "Actualización incremental nocturna", examples: 0 },
];

const yesterdayOk = (sleep: string, walk: string, extra?: string) => [
  { icon: "moon", title: `Durmió ${sleep}`, text: "Una noche tranquila, como de costumbre.", ok: true },
  { icon: "utensils", title: "Comió a sus horas", text: "Desayuno, comida y cena dentro de su horario.", ok: true },
  { icon: "footprints", title: walk, text: "Salió y volvió a casa sin incidencias.", ok: true },
  ...(extra ? [{ icon: "users", title: extra, text: "Detectamos una visita en casa por la tarde.", ok: true }] : []),
];

/* ------------------------------------------------------------------ */
/* Personas usuarias                                                     */
/* ------------------------------------------------------------------ */

/** Noche inquieta de Carmen: 26 min de idas y venidas y vuelta a la cama. */
const carmenNight: RhythmStep[] = [
  ["03:15", "pasillo"],
  ["03:17", "cocina"],
  ["03:20", "salon"],
  ["03:26", "pasillo"],
  ["03:28", "bano"],
  ["03:33", "pasillo"],
  ["03:35", "cocina"],
  ["03:38", "pasillo"],
  ["03:41", "dormitorio"],
];

const residents: Resident[] = [
  {
    id: "r-carmen",
    name: "Carmen Domínguez",
    short: "Carmen",
    familyName: "Mamá",
    age: 82,
    address: "Rosalía de Castro 12, 2.º A",
    district: "Centro",
    pos: [44, 47],
    caregiverIds: ["u-teresa", "u-nuria"],
    familyId: "u-marta",
    room: "dormitorio",
    lastActivity: at("03:41"),
    visitors: 0,
    keyfob: false,
    model: { state: "activo", day: 96, version: 14, examples: 37 },
    consent: { signedAt: at("11:30", 96), by: "Carmen Domínguez y Marta Domínguez (hija)", doc: "CI-2026-0412" },
    rhythm: day({ walk: ["11:00", 38], lunch: "14:05", nap: ["16:10", 50], dinner: "20:35", bed: "23:05", night: carmenNight }),
    usual: day({ wake: "08:10", walk: ["11:00", 45], lunch: "14:00", nap: ["16:00", 55], dinner: "20:30", bed: "23:05", night: [["04:10", "bano"], ["04:16", "dormitorio"]] }),
    learned: learnedStd("23:05 – 08:10", "08:30 · 14:00 · 20:30", "6–7 veces al día · 1 de noche (≈04:10)", "Paseo L–V a las 11:00 (45 min) · mercado los sábados"),
    trends: [
      { id: "t1", label: "Hora de levantarse", from: "07:50", to: "08:10", span: "5 semanas", absorbed: true },
      { id: "t2", label: "Paseo de la mañana", from: "50 min", to: "38 min", span: "4 semanas", absorbed: true },
      { id: "t3", label: "Despertares nocturnos", from: "0,4 / noche", to: "1,3 / noche", span: "6 semanas", absorbed: false },
    ],
    episodes: episodes([3, 4, 3, 5, 5, 6, 7, 8], [1, 1, 0, 1, 2, 2, 3, 3]),
    versions: [
      { v: 14, at: at("05:00"), note: "Actualización incremental · 214 eventos nuevos", examples: 37 },
      { v: 13, at: at("05:00", 1), note: "Caso «Era normal» de Rubén Otero: salida al mercado el sábado a las 09:10", examples: 37 },
      { v: 12, at: at("05:00", 2), note: "Actualización incremental · deriva en la hora de levantarse incorporada", examples: 36 },
      { v: 11, at: at("05:00", 3), note: "Actualización incremental · 198 eventos nuevos", examples: 36 },
    ],
    sensitivity: sensitivity({ nocturna: { level: 4 }, inactividad: { level: 4 } }),
    yesterday: [
      { icon: "moon", title: "Durmió 7 h 50 min", text: "Se acostó a su hora habitual.", ok: true },
      { icon: "utensils", title: "Comió a sus horas", text: "Desayuno, comida y cena dentro de su horario.", ok: true },
      { icon: "footprints", title: "Paseó 38 minutos", text: "Salió por la mañana y volvió a casa sin incidencias.", ok: true },
      { icon: "sofa", title: "Tarde tranquila en casa", text: "Siesta corta y el resto de la tarde en el salón.", ok: true },
    ],
    conditions: "Deterioro cognitivo leve · hipertensión en tratamiento",
  },
  {
    id: "r-manuel",
    name: "Manuel Ferro",
    short: "Manuel",
    familyName: "Papá",
    age: 84,
    address: "Uruguay 8, 3.º B",
    district: "Centro",
    pos: [52, 40],
    caregiverIds: ["u-laura", "u-teresa"],
    room: "salon",
    lastActivity: at("10:24"),
    visitors: 0,
    keyfob: false,
    model: { state: "activo", day: 210, version: 31, examples: 52 },
    consent: { signedAt: at("10:00", 210), by: "Manuel Ferro", doc: "CI-2026-0187" },
    rhythm: day({ wake: "08:40", walk: ["11:15", 60], lunch: "13:45", dinner: "21:00", bed: "00:10", night: [["01:12", "salon"], ["02:30", "dormitorio"]] }),
    usual: day({ wake: "08:30", walk: ["11:15", 60], lunch: "13:45", dinner: "21:00", bed: "00:10", night: [["01:30", "salon"], ["02:10", "dormitorio"]] }),
    learned: learnedStd("00:10 – 08:30 · a veces se levanta a ver la tele", "09:00 · 13:45 · 21:00", "5–6 veces al día", "Paseo diario a las 11:15 (1 h)"),
    trends: [{ id: "t1", label: "Rato de tele nocturno", from: "40 min", to: "1 h 20 min", span: "3 semanas", absorbed: true }],
    episodes: episodes([1, 0, 1, 1, 0, 1, 1, 0], [2, 2, 3, 2, 3, 2, 3, 3]),
    versions: versions(31, "Caso «Era normal» de Iria Castro: tele de madrugada"),
    sensitivity: sensitivity({ nocturna: { level: 2 } }),
    yesterday: yesterdayOk("6 h 50 min", "Paseó una hora"),
    conditions: "Deterioro cognitivo leve",
  },
  {
    id: "r-jose",
    name: "José Ramón Pereira",
    short: "José Ramón",
    familyName: "Papá",
    age: 81,
    address: "Rosalía de Castro 40, 1.º",
    district: "Centro",
    pos: [40, 55],
    caregiverIds: ["u-laura", "u-nuria"],
    room: "salon",
    lastActivity: at("10:20"),
    visitors: 0,
    keyfob: false,
    model: { state: "activo", day: 154, version: 22, examples: 18 },
    consent: { signedAt: at("12:15", 154), by: "José Ramón Pereira", doc: "CI-2026-0255" },
    rhythm: day({ wake: "07:55", walk: ["11:30", 25], lunch: "13:30", nap: ["16:30", 60], dinner: "20:15", bed: "23:30" }),
    usual: day({ wake: "08:00", walk: ["11:30", 25], lunch: "13:30", nap: ["16:30", 60], dinner: "20:15", bed: "23:30" }),
    learned: learnedStd("23:30 – 08:00", "08:20 · 13:30 · 20:15", "5–6 veces al día", "Paseo corto a las 11:30"),
    trends: [],
    episodes: episodes([1, 1, 0, 1, 1, 0, 1, 1], [0, 0, 1, 0, 0, 0, 0, 0]),
    versions: versions(22, "Actualización incremental · 176 eventos nuevos"),
    sensitivity: sensitivity(),
    yesterday: yesterdayOk("7 h 50 min", "Paseó 25 minutos"),
    conditions: "Alzheimer en fase inicial",
  },
  {
    id: "r-ramon",
    name: "Ramón Gil",
    short: "Ramón",
    familyName: "Papá",
    age: 76,
    address: "Álvaro Cunqueiro 3, 4.º C",
    district: "Centro",
    pos: [57, 52],
    caregiverIds: ["u-laura", "u-anton"],
    room: "cocina",
    lastActivity: at("10:28"),
    visitors: 0,
    keyfob: false,
    model: { state: "aprendiendo", day: 9, version: 1, examples: 0 },
    consent: { signedAt: at("09:40", 9), by: "Ramón Gil", doc: "CI-2026-0498" },
    rhythm: day({ wake: "08:10", walk: ["12:00", 50], lunch: "14:20", dinner: "21:10", bed: "00:20", morning: [["10:25", "cocina"]] }),
    usual: [],
    learned: learnedStd("Aprendiendo…", "Aprendiendo…", "Aprendiendo…", "Aprendiendo…"),
    trends: [],
    episodes: episodes([0, 0, 0, 0, 0, 0, 1, 0], [0, 0, 0, 0, 0, 0, 0, 1]),
    versions: [{ v: 1, at: at("05:00"), note: "Calibración · día 9 de 14", examples: 0 }],
    sensitivity: sensitivity(),
    yesterday: yesterdayOk("7 h 30 min", "Paseó 50 minutos"),
    conditions: "Deterioro cognitivo leve · alta reciente",
  },
  {
    id: "r-luisa",
    name: "Luisa Méndez",
    short: "Luisa",
    familyName: "Abuela",
    age: 90,
    address: "Pontevedra 14, 2.º",
    district: "Centro",
    pos: [47, 35],
    caregiverIds: ["u-nuria", "u-teresa"],
    familyId: "u-sara",
    room: "bano",
    lastActivity: at("10:26"),
    visitors: 1,
    keyfob: true,
    model: { state: "activo", day: 340, version: 47, examples: 64 },
    consent: { signedAt: at("10:20", 340), by: "Sara Méndez (tutora legal)", doc: "CI-2025-0931" },
    rhythm: day({ wake: "08:50", lunch: "13:30", dinner: "21:00", bed: "22:45", evening: [["18:30", "entrada"], ["18:32", "salon"]], morning: [["10:22", "bano"]] }),
    usual: day({ wake: "08:50", lunch: "13:30", dinner: "21:00", bed: "22:45" }),
    learned: learnedStd("22:45 – 08:50", "09:10 · 13:30 · 21:00", "7–8 veces al día · 2 de noche", "Sale poco · misa los domingos"),
    trends: [],
    episodes: episodes([1, 2, 1, 1, 2, 1, 1, 2], [1, 1, 2, 1, 1, 1, 2, 1]),
    versions: versions(47, "Actualización incremental · 165 eventos nuevos"),
    sensitivity: sensitivity({ salida: { level: 5 } }),
    yesterday: yesterdayOk("8 h 10 min", "Se quedó en casa", "Tuvo visita"),
    conditions: "Demencia moderada · movilidad reducida",
  },
  {
    id: "r-dolores",
    name: "Dolores Vila",
    short: "Dolores",
    familyName: "Mamá",
    age: 83,
    address: "Colón 22, 1.º",
    district: "Centro",
    pos: [38, 42],
    caregiverIds: ["u-laura", "u-nuria"],
    room: "salon",
    lastActivity: at("10:30"),
    visitors: 0,
    keyfob: false,
    model: { state: "activo", day: 120, version: 18, examples: 22 },
    consent: { signedAt: at("11:00", 120), by: "Dolores Vila", doc: "CI-2026-0301" },
    rhythm: day({ wake: "08:05", walk: ["11:30", 30], lunch: "13:50", dinner: "20:40", bed: "23:50" }),
    usual: day({ wake: "08:00", walk: ["11:30", 30], lunch: "13:50", dinner: "20:40", bed: "23:45" }),
    learned: learnedStd("23:45 – 08:00", "08:30 · 13:50 · 20:40", "6 veces al día", "Paseo a las 11:30 (30 min)"),
    trends: [],
    episodes: episodes([0, 1, 1, 0, 1, 0, 1, 1], [0, 0, 0, 1, 0, 0, 0, 0]),
    versions: versions(18, "Actualización incremental · 181 eventos nuevos"),
    sensitivity: sensitivity(),
    yesterday: yesterdayOk("8 h", "Paseó 30 minutos"),
    conditions: "Deterioro cognitivo leve",
  },
  {
    id: "r-amparo",
    name: "Amparo Souto",
    short: "Amparo",
    familyName: "Mamá",
    age: 88,
    address: "Sanjurjo Badía 120, bajo",
    district: "Teis",
    pos: [70, 24],
    caregiverIds: ["u-anton", "u-brais"],
    room: "bano",
    lastActivity: at("10:09"),
    visitors: 0,
    keyfob: false,
    model: { state: "activo", day: 260, version: 38, examples: 41 },
    consent: { signedAt: at("10:00", 260), by: "Amparo Souto y Rubén Souto (hijo)", doc: "CI-2025-1102" },
    rhythm: day({ wake: "08:20", lunch: "13:15", nap: ["15:30", 90], dinner: "20:15", bed: "22:30", morning: [["10:09", "bano"]] }),
    usual: day({ wake: "08:20", lunch: "13:15", nap: ["15:30", 90], dinner: "20:15", bed: "22:30" }),
    learned: learnedStd("22:30 – 08:20", "08:40 · 13:15 · 20:15", "7 veces al día · 5–8 min cada vez", "Sale con acompañante"),
    trends: [],
    episodes: episodes([1, 1, 2, 1, 1, 2, 1, 1], [1, 1, 1, 1, 1, 1, 1, 1]),
    versions: versions(38, "Actualización incremental · 140 eventos nuevos"),
    sensitivity: sensitivity({ inactividad: { level: 5 } }),
    yesterday: yesterdayOk("8 h 20 min", "Se quedó en casa"),
    conditions: "Demencia moderada · riesgo de caídas",
  },
  {
    id: "r-rosa",
    name: "Rosa Otero",
    short: "Rosa",
    familyName: "Mamá",
    age: 85,
    address: "Areal 18, 1.º",
    district: "Teis",
    pos: [62, 20],
    caregiverIds: ["u-anton", "u-brais"],
    room: "salon",
    lastActivity: at("09:55"),
    visitors: 2,
    keyfob: false,
    privacyUntil: today("12:00"),
    model: { state: "activo", day: 75, version: 11, examples: 9 },
    consent: { signedAt: at("12:00", 75), by: "Rosa Otero", doc: "CI-2026-0610" },
    rhythm: day({ wake: "08:45", walk: ["11:15", 30], lunch: "14:00", dinner: "21:30", bed: "00:30" }),
    usual: day({ wake: "08:45", walk: ["11:15", 30], lunch: "14:00", dinner: "20:45", bed: "23:30" }),
    learned: learnedStd("23:30 – 08:45", "09:00 · 14:00 · 20:45", "6 veces al día", "Paseo a las 11:15 (30 min)"),
    trends: [],
    episodes: episodes([0, 1, 0, 0, 1, 1, 0, 1], [0, 0, 0, 0, 0, 1, 0, 0]),
    versions: versions(11, "Actualización incremental · 120 eventos nuevos"),
    sensitivity: sensitivity(),
    yesterday: yesterdayOk("7 h", "Paseó 30 minutos", "Tuvo visita"),
    conditions: "Deterioro cognitivo leve",
  },
  {
    id: "r-antonio",
    name: "Antonio Barreiro",
    short: "Antonio",
    familyName: "Papá",
    age: 86,
    address: "Praia de Bouzas 4, 3.º",
    district: "Bouzas",
    pos: [22, 72],
    caregiverIds: ["u-anton", "u-brais"],
    room: "salon",
    lastActivity: at("10:05"),
    visitors: 0,
    keyfob: true,
    model: { state: "activo", day: 188, version: 27, examples: 30 },
    consent: { signedAt: at("10:00", 188), by: "Antonio Barreiro", doc: "CI-2026-0220" },
    rhythm: day({ wake: "07:30", walk: ["11:00", 40], lunch: "13:00", dinner: "20:00", bed: "22:30", night: [["01:22", "pasillo"], ["01:24", "cocina"], ["01:27", "salon"], ["01:31", "pasillo"], ["01:33", "cocina"], ["01:38", "salon"], ["01:45", "pasillo"], ["01:48", "dormitorio"]] }),
    usual: day({ wake: "07:30", walk: ["11:00", 40], lunch: "13:00", dinner: "20:00", bed: "22:30" }),
    learned: learnedStd("22:30 – 07:30", "07:50 · 13:00 · 20:00", "6 veces al día", "Paseo por el puerto a las 11:00"),
    trends: [{ id: "t1", label: "Episodios de búsqueda", from: "1 / semana", to: "3 / semana", span: "5 semanas", absorbed: false }],
    episodes: episodes([1, 1, 1, 2, 2, 3, 3, 3], [0, 0, 1, 0, 1, 1, 1, 2]),
    versions: versions(27, "Actualización incremental · 190 eventos nuevos"),
    sensitivity: sensitivity(),
    yesterday: yesterdayOk("8 h", "Paseó 40 minutos"),
    conditions: "Alzheimer en fase inicial",
  },
  {
    id: "r-xose",
    name: "Xosé Lois Carballo",
    short: "Xosé Lois",
    familyName: "Papá",
    age: 80,
    address: "Avda. de Galicia 61, 5.º",
    district: "Teis",
    pos: [76, 34],
    caregiverIds: ["u-anton", "u-brais"],
    room: "salon",
    lastActivity: at("10:22"),
    visitors: 0,
    keyfob: false,
    model: { state: "activo", day: 64, version: 9, examples: 7 },
    consent: { signedAt: at("10:00", 64), by: "Xosé Lois Carballo", doc: "CI-2026-0702" },
    rhythm: day({ wake: "07:00", walk: ["09:30", 50], lunch: "13:00", dinner: "20:00", bed: "23:00", evening: [["20:55", "entrada"], ["20:57", "fuera"], ["21:22", "entrada"], ["21:24", "salon"]] }),
    usual: day({ wake: "07:00", walk: ["09:30", 50], lunch: "13:00", dinner: "20:00", bed: "23:00" }),
    learned: learnedStd("23:00 – 07:00", "07:20 · 13:00 · 20:00", "6 veces al día", "Paseo a las 09:30 (50 min)"),
    trends: [],
    episodes: episodes([0, 0, 1, 0, 0, 1, 0, 1], [0, 0, 0, 0, 1, 0, 0, 0]),
    versions: versions(9, "Actualización incremental · 150 eventos nuevos"),
    sensitivity: sensitivity(),
    yesterday: yesterdayOk("7 h 45 min", "Paseó 50 minutos"),
    conditions: "Deterioro cognitivo leve",
  },
  {
    id: "r-pilar",
    name: "Pilar Rey",
    short: "Pilar",
    familyName: "Mamá",
    age: 79,
    address: "Torrecedeira 88, 2.º D",
    district: "Bouzas",
    pos: [30, 62],
    caregiverIds: ["u-nuria"],
    familyId: "u-andres",
    room: "salon",
    lastActivity: at("21:00", 1),
    visitors: 0,
    keyfob: false,
    model: { state: "aprendiendo", day: 0, version: 0, examples: 0 },
    consent: { signedAt: at("18:10", 1), by: "Pilar Rey y Andrés Rey (hijo)", doc: "CI-2026-0533" },
    rhythm: [],
    usual: [],
    learned: learnedStd("Sin datos", "Sin datos", "Sin datos", "Sin datos"),
    trends: [],
    episodes: episodes([], []),
    versions: [],
    sensitivity: sensitivity(),
    yesterday: [],
    conditions: "Deterioro cognitivo leve · instalación el lunes 7",
  },
];

/* ------------------------------------------------------------------ */
/* Alertas de la guardia                                                */
/* ------------------------------------------------------------------ */

const system = "e-Home";

const alerts: Alert[] = [
  {
    id: "AL-3107",
    residentId: "r-carmen",
    type: "inactividad",
    severity: "aviso",
    status: "nueva",
    title: "Sin actividad matinal",
    summary: "Son las 10:30 y no se ha levantado ni ha desayunado. Suele hacerlo hacia las 08:30.",
    createdAt: at("10:30"),
    sources: [
      { icon: "bed-double", label: "Sin movimiento fuera del dormitorio", detail: "Sensores de presencia · desde las 03:41", at: "10:30" },
      { icon: "refrigerator", label: "La nevera no se ha abierto", detail: "Contacto de nevera · suele abrirse ≈08:30", at: "10:30" },
      { icon: "door-closed", label: "No ha salido de casa", detail: "Contacto de la puerta de entrada", at: "10:30" },
    ],
    expected: "Levantarse hacia las 08:10 y desayunar a las 08:30 (rutina aprendida en 96 días).",
    observed: "Ninguna actividad fuera del dormitorio desde las 03:41, después de una noche inquieta.",
    weather: "11 °C · nublado",
    timeline: [
      { at: "23:05", icon: "moon", title: "Se acuesta", text: "A su hora habitual." },
      { at: "03:15", icon: "moon-star", title: "Noche inquieta", text: "26 min yendo y viniendo entre el pasillo, la cocina, el baño y el salón.", tone: "warn" },
      { at: "03:41", icon: "bed-double", title: "Vuelve al dormitorio", text: "Desde entonces, sin movimiento fuera de la habitación." },
      { at: "08:30", icon: "refrigerator", title: "Sin desayuno", text: "La nevera no se abre. Suele desayunar a esta hora.", tone: "warn" },
      { at: "10:30", icon: "bell-ring", title: "Alerta media a coordinación", text: "La IA detecta la falta de actividad matinal.", tone: "crit" },
    ],
    log: [
      { at: at("10:30"), actor: system, action: "Anomalía media · alerta prioritaria a Rubén Otero (coordinación)" },
      { at: at("10:30"), actor: system, action: "Aviso informativo a Marta Domínguez (hija)" },
    ],
    familyNotified: true,
  },
  {
    id: "AL-3106",
    residentId: "r-amparo",
    type: "inactividad",
    severity: "critica",
    status: "atendiendo",
    title: "Más tiempo del habitual en el baño",
    summary: "Lleva 12 minutos en el baño sin movimiento; suele estar 5–8.",
    createdAt: at("10:21"),
    assigneeId: "u-anton",
    eta: 6,
    sources: [
      { icon: "activity", label: "Sin movimiento en el baño", detail: "Sensor de presencia · 12 min sin cambios", at: "10:21" },
      { icon: "door-closed", label: "Puerta del baño cerrada", detail: "Sensor de contacto", at: "10:09" },
    ],
    expected: "Visitas al baño de 5–8 min.",
    observed: "12 min en el baño, sin movimiento desde las 10:09.",
    log: [
      { at: at("10:21"), actor: system, action: "Anomalía crítica · alerta de emergencia a Rubén Otero y aviso a la familia" },
      { at: at("10:22"), actor: "Rubén Otero", action: "Llamada a Amparo sin respuesta" },
      { at: at("10:22"), actor: "Rubén Otero", action: "Enviada a Antón Lago (≈6 min)" },
      { at: at("10:23"), actor: "Antón Lago", action: "Acepta · en camino (6 min)" },
    ],
    familyNotified: true,
  },
  {
    id: "AL-3105",
    residentId: "r-dolores",
    type: "dispositivo",
    severity: "info",
    status: "nueva",
    title: "Batería baja en el sensor del baño",
    summary: "14 % de batería. Se ha programado el cambio de pila.",
    createdAt: at("22:40"),
    sources: [{ icon: "battery-low", label: "Sensor de presencia · baño", detail: "14 % de batería", at: "22:40" }],
    expected: "Batería por encima del 20 %.",
    observed: "14 % · cambio de pila el lunes a las 08:30.",
    log: [{ at: at("22:40"), actor: system, action: "Aviso enviado al equipo técnico" }],
    familyNotified: false,
  },
  {
    id: "AL-3104",
    residentId: "r-manuel",
    type: "nocturna",
    severity: "aviso",
    status: "normal",
    title: "Actividad nocturna en el salón",
    summary: "Se levantó a la 01:12 y siguió en el salón.",
    createdAt: at("01:18"),
    sources: [
      { icon: "activity", label: "Movimiento en el salón", detail: "Sensor de presencia", at: "01:12" },
      { icon: "bed", label: "Dormitorio vacío", detail: "Sensor de presencia", at: "01:13" },
    ],
    expected: "Durmiendo, o tele de madrugada de unos 40 min.",
    observed: "Más de una hora en el salón.",
    log: [
      { at: at("01:18"), actor: system, action: "Anomalía media · alerta a Iria Castro (coordinación)" },
      { at: at("01:24"), actor: "Iria Castro", action: "Llamada a Manuel: está viendo la tele" },
      { at: at("01:26"), actor: "Iria Castro", action: "Marcó «Era normal»", comment: "Cuando no duerme se levanta a ver la tele. Está bien." },
      { at: at("01:26"), actor: system, action: "Caso añadido al modelo de Manuel (v31)" },
    ],
    familyNotified: false,
  },
  {
    id: "AL-3103",
    residentId: "r-antonio",
    type: "erratico",
    severity: "aviso",
    status: "resuelta",
    result: "estable",
    title: "Idas y venidas entre estancias",
    summary: "8 cambios de estancia en 26 min sin actividad asociada.",
    createdAt: at("01:40"),
    assigneeId: "u-brais",
    sources: [
      { icon: "route", label: "8 cambios de estancia", detail: "Pasillo · cocina · salón", at: "01:22" },
      { icon: "clock", label: "Fuera de su horario de sueño", detail: "Rutina aprendida", at: "01:22" },
    ],
    expected: "Durmiendo (22:30 – 07:30).",
    observed: "Movimiento errático de 01:22 a 01:48.",
    path: ["dormitorio", "pasillo", "cocina", "salon", "pasillo", "cocina", "salon", "pasillo", "dormitorio"],
    log: [
      { at: at("01:40"), actor: system, action: "Anomalía media · alerta a Iria Castro (coordinación)" },
      { at: at("01:42"), actor: "Iria Castro", action: "Enviada a Brais Novoa (≈9 min)" },
      { at: at("01:43"), actor: "Brais Novoa", action: "Acepta · en camino (9 min)" },
      { at: at("01:58"), actor: "Brais Novoa", action: "Cerró la visita · Usuario estable", comment: "Buscaba las gafas. Las encontró y volvió a la cama." },
    ],
    familyNotified: false,
  },
  {
    id: "AL-3102",
    residentId: "r-carmen",
    type: "nocturna",
    severity: "info",
    status: "resuelta",
    title: "Noche inquieta",
    summary: "26 min de idas y venidas entre estancias. Volvió al dormitorio a las 03:41.",
    createdAt: at("03:30"),
    sources: [
      { icon: "route", label: "9 cambios de estancia", detail: "Pasillo · cocina · baño · salón", at: "03:15" },
      { icon: "clock", label: "Dentro de su horario de sueño", detail: "Rutina aprendida", at: "03:15" },
    ],
    expected: "Durmiendo (23:05 – 08:10), con una visita al baño hacia las 04:10.",
    observed: "Idas y venidas de 03:15 a 03:41 y vuelta a la cama.",
    path: ["dormitorio", "pasillo", "cocina", "salon", "pasillo", "bano", "pasillo", "cocina", "pasillo", "dormitorio"],
    log: [
      { at: at("03:30"), actor: system, action: "Gravedad baja · registrada en el panel, sin notificación" },
      { at: at("03:41"), actor: system, action: "Vuelve al dormitorio · cerrada automáticamente" },
    ],
    familyNotified: false,
  },
  {
    id: "AL-3101",
    residentId: "r-xose",
    type: "salida",
    severity: "critica",
    status: "resuelta",
    result: "estable",
    title: "Salida de casa fuera de rutina",
    summary: "Salió a las 20:57 y volvió a las 21:22.",
    createdAt: at("20:59"),
    assigneeId: "u-teresa",
    sources: [
      { icon: "door-open", label: "Puerta de entrada abierta", detail: "Sensor de contacto", at: "20:57" },
      { icon: "house", label: "Nadie en la vivienda", detail: "0 de 6 sensores con presencia", at: "20:58" },
    ],
    expected: "En casa cenando (20:00 – 21:00).",
    observed: "Salida de 25 min durante la cena.",
    weather: "9 °C · nublado",
    log: [
      { at: at("20:59"), actor: system, action: "Anomalía crítica · alerta de emergencia a Iria Castro" },
      { at: at("21:00"), actor: "Iria Castro", action: "Llamada a Xosé Lois sin respuesta" },
      { at: at("21:01"), actor: "Iria Castro", action: "Enviada a Teresa Paz (≈8 min)" },
      { at: at("21:01"), actor: "Teresa Paz", action: "Acepta · en camino (8 min)" },
      { at: at("21:22"), actor: "Teresa Paz", action: "Cerró la visita · Usuario estable", comment: "Volvió acompañado por un vecino. Había bajado a tirar la basura y se despistó." },
    ],
    familyNotified: true,
  },
  {
    id: "AL-3099",
    residentId: "r-luisa",
    type: "rutina",
    severity: "info",
    status: "normal",
    title: "Más actividad de la habitual por la tarde",
    summary: "Mucho movimiento en el salón entre las 18:30 y las 21:00.",
    createdAt: at("19:10"),
    sources: [
      { icon: "smartphone", label: "1 móvil desconocido en casa", detail: "Visita detectada por Bluetooth", at: "18:30" },
      { icon: "activity", label: "Movimiento en el salón", detail: "Sensor de presencia", at: "18:31" },
    ],
    expected: "Tarde tranquila en el salón.",
    observed: "Movimiento continuo durante la visita.",
    log: [
      { at: at("19:10"), actor: system, action: "Gravedad baja · registrada en el panel, sin notificación" },
      { at: at("19:20"), actor: "Iria Castro", action: "Marcó «Era normal»", comment: "Su nieta Sara se queda a dormir esta noche." },
    ],
    familyNotified: false,
  },
];

/* ------------------------------------------------------------------ */
/* Agenda de visitas del día (#15)                                       */
/* ------------------------------------------------------------------ */

const visits: Visit[] = [
  { id: "V-01", caregiverId: "u-laura", residentId: "r-jose", time: "08:30", kind: "Aseo y desayuno", status: "hecha" },
  { id: "V-02", caregiverId: "u-laura", residentId: "r-dolores", time: "09:30", kind: "Medicación y compañía", status: "hecha" },
  { id: "V-03", caregiverId: "u-laura", residentId: "r-manuel", time: "11:00", kind: "Compañía y paseo", status: "programada" },
  { id: "V-04", caregiverId: "u-laura", residentId: "r-ramon", time: "12:15", kind: "Comida", status: "programada" },
  { id: "V-05", caregiverId: "u-nuria", residentId: "r-luisa", time: "10:15", kind: "Aseo y desayuno", status: "en curso" },
  { id: "V-06", caregiverId: "u-nuria", residentId: "r-jose", time: "12:30", kind: "Comida", status: "programada" },
  { id: "V-07", caregiverId: "u-anton", residentId: "r-antonio", time: "09:00", kind: "Aseo y desayuno", status: "hecha" },
  { id: "V-08", caregiverId: "u-anton", residentId: "r-amparo", time: "10:22", kind: "Visita urgente", status: "urgente", alertId: "AL-3106" },
  { id: "V-09", caregiverId: "u-anton", residentId: "r-xose", time: "11:30", kind: "Compañía y paseo", status: "programada" },
  { id: "V-10", caregiverId: "u-teresa", residentId: "r-carmen", time: "17:00", kind: "Compañía y merienda", status: "programada" },
  { id: "V-11", caregiverId: "u-teresa", residentId: "r-manuel", time: "18:30", kind: "Cena y medicación", status: "programada" },
];

/* ------------------------------------------------------------------ */
/* Dispositivos e instalaciones (#1 · #29)                               */
/* ------------------------------------------------------------------ */

/** Un sensor de presencia por estancia y contactos en la puerta de entrada y la nevera (#1). */
const layout: [RoomId, Device["kind"]][] = [
  ["entrada", "puerta"],
  ["entrada", "pir"],
  ["pasillo", "pir"],
  ["salon", "pir"],
  ["cocina", "pir"],
  ["cocina", "nevera"],
  ["dormitorio", "pir"],
  ["bano", "pir"],
];

const devices: Device[] = [];
let seq = 1;
for (const r of residents.filter((x) => x.id !== "r-pilar")) {
  layout.forEach(([room, kind], i) => {
    devices.push({
      id: `${kind === "pir" ? "PIR" : "MAG"}-${String(4100 + seq++).padStart(4, "0")}`,
      residentId: r.id,
      kind,
      room,
      battery: 42 + ((seq * 37 + i * 11) % 55),
      lastSeenMin: (seq * 7) % 4,
    });
  });
  if (r.keyfob) devices.push({ id: `KEY-${4100 + seq++}`, residentId: r.id, kind: "llavero", room: "salon", battery: 71, lastSeenMin: 0 });
}
const tweak = (residentId: string, room: RoomId, kind: Device["kind"], patch: Partial<Device>) => {
  const d = devices.find((x) => x.residentId === residentId && x.room === room && x.kind === kind);
  if (d) Object.assign(d, patch);
};
tweak("r-dolores", "bano", "pir", { battery: 14 });
tweak("r-antonio", "cocina", "pir", { battery: 19 });
tweak("r-xose", "pasillo", "pir", { lastSeenMin: 47 });

const hubs: Hub[] = residents
  .filter((r) => r.id !== "r-pilar")
  .map((r) => ({ residentId: r.id, online: r.id !== "r-antonio", buffered: r.id === "r-antonio" ? 38 : 0, sms: true, firmware: "2.4.1" }));

const jobs: Job[] = [
  {
    id: "J-208",
    residentId: "r-dolores",
    time: "08:30",
    kind: "Cambio de pila",
    status: "hecha",
    rooms: [{ room: "bano", devices: [{ kind: "pir", id: "PIR-4108", verified: true }] }],
    hubOk: true,
    smsOk: true,
  },
  {
    id: "J-209",
    residentId: "r-pilar",
    time: "10:00",
    kind: "Instalación",
    status: "en curso",
    rooms: [
      { room: "entrada", devices: [{ kind: "puerta", id: "MAG-5201", verified: true }, { kind: "pir", id: "PIR-5202", verified: true }] },
      { room: "salon", devices: [{ kind: "pir", id: "PIR-5203", verified: true }] },
      { room: "cocina", devices: [{ kind: "pir", id: "PIR-5204", verified: true }, { kind: "nevera" }] },
      { room: "pasillo", devices: [{ kind: "pir" }] },
      { room: "dormitorio", devices: [{ kind: "pir" }] },
      { room: "bano", devices: [{ kind: "pir" }] },
    ],
    hubOk: true,
    smsOk: false,
  },
  {
    id: "J-210",
    residentId: "r-antonio",
    time: "12:30",
    kind: "Cambio de pila",
    status: "pendiente",
    rooms: [{ room: "cocina", devices: [{ kind: "pir" }] }],
    hubOk: false,
    smsOk: true,
  },
  {
    id: "J-211",
    residentId: "r-xose",
    time: "13:15",
    kind: "Revisión",
    status: "pendiente",
    rooms: [{ room: "pasillo", devices: [{ kind: "pir" }] }],
    hubOk: true,
    smsOk: true,
  },
];

/* ------------------------------------------------------------------ */
/* Notas, auditoría y permisos                                          */
/* ------------------------------------------------------------------ */

const notes: Note[] = [
  { id: "n1", residentId: "r-carmen", author: "Nuria Piñeiro", at: at("12:40"), text: "Muy animada. Fuimos juntas al mercado. Comenta que algunas noches no encuentra el interruptor del pasillo: valorar una luz nocturna." },
  { id: "n2", residentId: "r-carmen", author: "Teresa Paz", at: at("19:05"), text: "Cena preparada en la nevera. Se tomó la medicación de la tensión. Algo inquieta al despedirme." },
  { id: "n3", residentId: "r-manuel", author: "Iria Castro", at: at("01:27"), text: "Llamada de control: está viendo la tele, dice que no tiene sueño. Todo bien." },
  { id: "n4", residentId: "r-antonio", author: "Brais Novoa", at: at("01:59"), text: "Tercera noche esta semana buscando las gafas. Dejamos un sitio fijo en la mesilla." },
];

const audit: AuditEntry[] = [
  { id: "a1", at: at("01:26"), actor: "Iria Castro", text: "Marcó «Era normal» la alerta AL-3104 de Manuel Ferro", scope: "modelo" },
  { id: "a2", at: at("10:22"), actor: "Rubén Otero", text: "Envió la alerta AL-3106 de Amparo Souto a Antón Lago", scope: "alerta" },
  { id: "a3", at: at("19:20"), actor: "Iria Castro", text: "Marcó «Era normal» la alerta AL-3099 de Luisa Méndez", scope: "modelo" },
  { id: "a4", at: at("09:52"), actor: "Rosa Otero", text: "Activó el modo privacidad hasta las 12:00 (botón físico)", scope: "privacidad" },
  { id: "a5", at: at("18:10", 1), actor: "Rubén Otero", text: "Dio de alta a Pilar Rey y le asignó a Nuria Piñeiro", scope: "usuarios" },
  { id: "a6", at: at("10:15", 2), actor: "Rubén Otero", text: "Subió la tolerancia de «Inactividad prolongada» de Carmen Domínguez a 4", scope: "config" },
];

const perms: PermRow[] = [
  { area: "Estado en tiempo real", detail: "Estancia, última actividad y ficha", levels: { admin: "read", coordinador: "read", cuidador: "read", familiar: "none" } },
  { area: "Gestión de alertas", detail: "Resolver, escalar, «Era normal»", levels: { admin: "write", coordinador: "write", cuidador: "read", familiar: "none" } },
  { area: "Visitas urgentes", detail: "Aceptar, rechazar y cerrar", levels: { admin: "read", coordinador: "write", cuidador: "write", familiar: "none" } },
  { area: "Avisos a la familia", detail: "Estado de la atención, sin detalles", levels: { admin: "read", coordinador: "read", cuidador: "read", familiar: "read" } },
  { area: "Historial de actividad", detail: "Línea temporal y episodios", levels: { admin: "read", coordinador: "read", cuidador: "read", familiar: "none" } },
  { area: "Notas de visita", detail: "Observaciones del equipo", levels: { admin: "read", coordinador: "write", cuidador: "write", familiar: "none" } },
  { area: "Tolerancia y modelo", detail: "Por persona y tipo de alerta", levels: { admin: "write", coordinador: "write", cuidador: "none", familiar: "none" } },
  { area: "Personas y asignaciones", detail: "Altas, bajas y cuidadores", levels: { admin: "write", coordinador: "write", cuidador: "none", familiar: "none" } },
  { area: "Roles y permisos", detail: "Esta matriz", levels: { admin: "write", coordinador: "none", cuidador: "none", familiar: "none" } },
];

// Pacientes que han autorizado (ellos o su familia) que el Dr. Gómez vea sus informes (#24).
for (const r of residents) if (["r-carmen", "r-amparo", "r-manuel", "r-luisa", "r-dolores"].includes(r.id)) r.doctor = "u-gomez";


/* ------------------------------------------------------------------ */
/* Compañía de los últimos 7 días (US-16)                                */
/* ------------------------------------------------------------------ */

/** Visitas de familia y amistades por día de la semana (0 = domingo): [desde, hasta, móviles]. */
const FAMILY_VISITS: Record<string, Record<number, [number, number, number]>> = {
  "r-carmen": { 3: [17, 19, 2], 6: [12, 14, 2] },
  "r-manuel": { 2: [18, 19, 1], 5: [17, 18.5, 1] },
  "r-jose": { 4: [16, 17, 1] },
  "r-ramon": { 1: [11, 12, 1], 4: [11, 12, 1] },
  "r-luisa": { 2: [19, 20, 1], 4: [19, 20, 1], 6: [11, 13, 2] },
  "r-dolores": { 1: [17, 18, 1], 3: [17, 18, 1], 5: [17, 19, 2] },
  "r-amparo": { 6: [16, 18, 3] },
  "r-rosa": { 2: [17, 18, 1], 6: [12, 14, 2] },
  "r-antonio": { 3: [18, 19, 1] },
};

const atDay = (dayOffset: number, hours: number) => {
  const d = new Date(BASE);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(Math.floor(hours), Math.round((hours % 1) * 60), 0, 0);
  return d.toISOString();
};

/** Del lunes 30 de noviembre al sábado 5 de diciembre, más lo que llevamos de hoy. */
const companyFor = (id: string): CompanyPeriod[] => {
  if (id === "r-pilar") return [];
  const sadTimes = visits.filter((v) => v.residentId === id && !v.alertId && v.caregiverId !== "u-teresa").map((v) => toMin(v.time) / 60);
  const out: CompanyPeriod[] = [];
  for (let off = -6; off <= -1; off++) {
    const dow = (7 + off) % 7;
    const rows: CompanyPeriod[] = sadTimes.map((h) => ({ from: atDay(off, h), to: atDay(off, h + 0.75), phones: 1, sad: true }));
    const fam = FAMILY_VISITS[id]?.[dow];
    if (fam) rows.push({ from: atDay(off, fam[0]), to: atDay(off, fam[1]), phones: fam[2] });
    out.push(...rows.sort((a, b) => a.from.localeCompare(b.from)));
  }
  // Hoy, hasta las 10:32 del storyboard.
  for (const h of sadTimes) if (h + 0.75 <= 10.5) out.push({ from: atDay(0, h), to: atDay(0, h + 0.75), phones: 1, sad: true });
  if (id === "r-luisa") out.push({ from: atDay(0, 10.25), phones: 1, sad: true });
  if (id === "r-rosa") out.push({ from: atDay(0, 10.1), phones: 2 });
  return out;
};

/** Alertas que no se enviaron por el contexto en la última semana. */
const AVOIDED: Record<string, AvoidedAlert[]> = {
  "r-carmen": [
    { at: atDay(-4, 11.75), title: "No ha salido a su paseo habitual", reason: "Llovía (11 °C)", kind: "tiempo" },
    { at: atDay(-1, 14.02), title: "Salida fuera de su rutina", reason: "Salió acompañada: los móviles de la visita se fueron a la vez", kind: "visita" },
  ],
  "r-dolores": [{ at: atDay(-1, 18.4), title: "Cambio de rutina por la tarde", reason: "Había 2 móviles en casa", kind: "visita" }],
  "r-xose": [{ at: atDay(-3, 10.5), title: "No ha salido a su paseo habitual", reason: "Chubascos (12 °C)", kind: "tiempo" }],
};

for (const r of residents) {
  r.company = companyFor(r.id);
  r.avoided = AVOIDED[r.id] ?? [];
}

export const initialState: AppState = {
  version: 11,
  residents,
  people,
  alerts,
  devices,
  hubs,
  jobs,
  notes,
  visits,
  audit,
  perms,
  handovers: [],
};
