import type { AlertStatus, AlertType, Device, Role, RoomId, Severity, VisitResult } from "../data/types";

export const rooms: Record<RoomId, { label: string; icon: string; color: string }> = {
  dormitorio: { label: "Dormitorio", icon: "bed-double", color: "var(--room-dormitorio)" },
  bano: { label: "Baño", icon: "bath", color: "var(--room-bano)" },
  cocina: { label: "Cocina", icon: "cooking-pot", color: "var(--room-cocina)" },
  salon: { label: "Salón", icon: "sofa", color: "var(--room-salon)" },
  pasillo: { label: "Pasillo", icon: "footprints", color: "var(--room-pasillo)" },
  entrada: { label: "Entrada", icon: "door-open", color: "var(--room-entrada)" },
  fuera: { label: "Fuera de casa", icon: "map-pin", color: "var(--room-fuera)" },
};

export const ROOM_ORDER: RoomId[] = ["dormitorio", "bano", "cocina", "salon", "pasillo", "entrada", "fuera"];

export const alertTypes: Record<AlertType, { label: string; icon: string }> = {
  salida: { label: "Salida fuera de rutina", icon: "door-open" },
  nocturna: { label: "Actividad nocturna", icon: "moon-star" },
  inactividad: { label: "Inactividad prolongada", icon: "hourglass" },
  erratico: { label: "Movimiento errático", icon: "route" },
  rutina: { label: "Cambio de rutina", icon: "calendar-clock" },
  dispositivo: { label: "Dispositivo", icon: "battery-low" },
};

export const severities: Record<Severity, { label: string; cls: string }> = {
  critica: { label: "Crítica", cls: "crit" },
  aviso: { label: "Media", cls: "warn" },
  info: { label: "Baja", cls: "info" },
};

export const statuses: Record<AlertStatus, { label: string; cls: string; icon: string }> = {
  nueva: { label: "En central", cls: "new", icon: "headset" },
  escalada: { label: "Enviada", cls: "esc", icon: "arrow-up-right" },
  atendiendo: { label: "En camino", cls: "att", icon: "navigation" },
  resuelta: { label: "Resuelta", cls: "ok", icon: "check" },
  normal: { label: "Era normal", cls: "norm", icon: "sparkles" },
};

export const deviceKinds: Record<Device["kind"], { label: string; icon: string }> = {
  baliza: { label: "Baliza BLE", icon: "bluetooth" },
  pir: { label: "Sensor de presencia", icon: "scan-eye" },
  puerta: { label: "Contacto de puerta", icon: "door-closed" },
  nevera: { label: "Contacto de nevera", icon: "refrigerator" },
  hub: { label: "Hub local", icon: "router" },
  llavero: { label: "Llavero BLE", icon: "key-round" },
};

export const roleLabels: Record<Role, string> = {
  admin: "Administración",
  coordinador: "Coordinación",
  cuidador: "Cuidador/a",
  familiar: "Familiar",
  tecnico: "Técnico",
  medico: "Medicina",
};

/** Cómo se cierra una visita (#18): el primer toque de los dos. */
export const results: Record<VisitResult, { label: string; icon: string; family: string; cls: string }> = {
  estable: { label: "Usuario estable", icon: "heart-pulse", family: "Atendida y bien", cls: "ok" },
  seguimiento: { label: "Requiere seguimiento", icon: "clipboard-list", family: "Atendida · el equipo hará seguimiento", cls: "warn" },
  urgencias: { label: "Derivado a urgencias", icon: "ambulance", family: "Atendida · la acompañan a urgencias", cls: "crit" },
  llamada: { label: "Resuelta por teléfono", icon: "phone", family: "Todo en orden", cls: "ok" },
};

export const initials = (name: string): string =>
  name
    .split(" ")
    .filter((w) => w.length > 2 || /^[A-ZÁÉÍÓÚ]/.test(w))
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

/** Color de avatar estable a partir del nombre. */
export const hue = (name: string): number => {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
};
