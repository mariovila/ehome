/** Modelo de dominio de IoThink e-Home. */

export type RoomId = "dormitorio" | "bano" | "cocina" | "salon" | "pasillo" | "entrada" | "fuera";

/** Tramo de ritmo: desde una hora (HH:MM) la persona está en una estancia. */
export type RhythmStep = [time: string, room: RoomId];

export type Severity = "critica" | "aviso" | "info";

export type AlertType =
  | "salida"
  | "nocturna"
  | "inactividad"
  | "erratico"
  | "rutina"
  | "dispositivo";

export type AlertStatus = "nueva" | "atendiendo" | "escalada" | "resuelta" | "normal";

export type Role = "admin" | "coordinador" | "cuidador" | "familiar" | "tecnico" | "medico";

export interface Person {
  id: string;
  name: string;
  short: string;
  role: Role;
  title: string;
  phone?: string;
  shift?: "mañana" | "tarde" | "noche";
  zone?: string;
  onShift?: boolean;
  /** Posición en el mapa del panel (0–100). */
  pos?: [number, number];
}

export interface Episode {
  week: string;
  busqueda: number;
  nocturno: number;
}

export interface Trend {
  id: string;
  label: string;
  from: string;
  to: string;
  span: string;
  /** Deriva incorporada a la rutina (no genera alerta). */
  absorbed: boolean;
}

export interface ModelVersion {
  v: number;
  at: string;
  note: string;
  examples: number;
}

export interface Sensitivity {
  type: AlertType;
  enabled: boolean;
  level: 1 | 2 | 3 | 4 | 5;
}

/** Rato con móviles en casa (US-16): solo se cuenta cuántos, nunca de quién son. */
export interface CompanyPeriod {
  from: string;
  /** Sin `to`: la visita sigue en casa. */
  to?: string;
  phones: number;
  /** Coincide con una visita del SAD de la agenda. */
  sad?: boolean;
}

/** Alerta que no se envió por el contexto (visita en casa o tiempo). */
export interface AvoidedAlert {
  at: string;
  title: string;
  reason: string;
  kind: "visita" | "tiempo";
}

/** Entrega del turno de coordinación. */
export interface Handover {
  at: string;
  shift: "mañana" | "tarde" | "noche";
  from: string;
  to: string;
  note: string;
  open: number;
}

export interface Resident {
  id: string;
  name: string;
  short: string;
  /** Cómo lo llama su familiar en la app de familiares. */
  familyName: string;
  age: number;
  address: string;
  district: string;
  pos: [number, number];
  caregiverIds: string[];
  familyId?: string;
  room: RoomId;
  lastActivity: string;
  visitors: number;
  /** Últimos 7 días de compañía, del más antiguo al más reciente. */
  company?: CompanyPeriod[];
  avoided?: AvoidedAlert[];
  keyfob: boolean;
  privacyUntil?: string;
  /** #5: cuánto puede desviarse de su rutina antes de avisar. */
  tolerance?: "baja" | "media" | "alta";
  /** Contacto de una persona dada de alta sin cuenta de familiar. */
  contact?: string;
  doctor?: string;
  model: {
    state: "aprendiendo" | "activo";
    day: number;
    version: number;
    examples: number;
  };
  consent: { signedAt: string; by: string; doc: string } | null;
  rhythm: RhythmStep[];
  usual: RhythmStep[];
  learned: { label: string; value: string; icon: string }[];
  trends: Trend[];
  episodes: Episode[];
  versions: ModelVersion[];
  sensitivity: Sensitivity[];
  yesterday: { icon: string; title: string; text: string; ok: boolean }[];
  conditions: string;
}

export interface AlertSource {
  icon: string;
  label: string;
  detail: string;
  at: string;
}

/** Hito de las últimas horas que se enseña al cuidador antes de entrar (#18). */
export interface TimelineItem {
  at: string;
  icon: string;
  title: string;
  text: string;
  tone?: "warn" | "crit" | "info";
}

/** Resultado con el que se cierra una visita (#18). */
export type VisitResult = "estable" | "seguimiento" | "urgencias" | "llamada";

export interface AlertLog {
  at: string;
  actor: string;
  action: string;
  comment?: string;
}

export interface Alert {
  id: string;
  residentId: string;
  type: AlertType;
  severity: Severity;
  status: AlertStatus;
  title: string;
  summary: string;
  createdAt: string;
  assigneeId?: string;
  eta?: number;
  sources: AlertSource[];
  expected: string;
  observed: string;
  weather?: string;
  path?: RoomId[];
  /** Cronología de las últimas 12 h para la ficha del cuidador (#18). */
  timeline?: TimelineItem[];
  result?: VisitResult;
  log: AlertLog[];
  familyNotified: boolean;
}

/** Visita de la agenda de un cuidador (#15). */
export interface Visit {
  id: string;
  caregiverId: string;
  residentId: string;
  time: string;
  kind: string;
  status: "hecha" | "en curso" | "programada" | "urgente" | "retrasada" | "adelantada";
  note?: string;
  alertId?: string;
}

export interface Device {
  id: string;
  residentId: string;
  kind: "baliza" | "pir" | "puerta" | "nevera" | "hub" | "llavero";
  room: RoomId;
  battery: number;
  lastSeenMin: number;
}

export interface Hub {
  residentId: string;
  online: boolean;
  buffered: number;
  sms: boolean;
  firmware: string;
}

export interface JobRoom {
  room: RoomId;
  devices: { kind: Device["kind"]; id?: string; verified?: boolean }[];
}

export interface Job {
  id: string;
  residentId: string;
  time: string;
  kind: "Instalación" | "Cambio de pila" | "Revisión";
  status: "pendiente" | "en curso" | "hecha";
  rooms: JobRoom[];
  hubOk: boolean;
  smsOk: boolean;
}

export interface Note {
  id: string;
  residentId: string;
  author: string;
  at: string;
  text: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  text: string;
  scope: "alerta" | "modelo" | "config" | "usuarios" | "roles" | "privacidad";
}

export type PermLevel = "none" | "read" | "write";

export interface PermRow {
  area: string;
  detail: string;
  levels: Record<Exclude<Role, "tecnico" | "medico">, PermLevel>;
}

export interface AppState {
  version: number;
  residents: Resident[];
  people: Person[];
  alerts: Alert[];
  devices: Device[];
  hubs: Hub[];
  jobs: Job[];
  notes: Note[];
  visits: Visit[];
  audit: AuditEntry[];
  perms: PermRow[];
  handovers: Handover[];
}
