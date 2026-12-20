/**
 * Indicadores del turno (jornada) y pasos del recorrido guiado por rol.
 * Todo se calcula a partir del store: lo que ha pasado de verdad en la simulación.
 */
import type { Alert } from "../data/types";
import { store, ACTIVE } from "../state/store";
import { simFlags } from "./flags";
import type { GuideRole } from "./engine";

const SYSTEM = "e-Home";
const MIN = 60_000;

/** Alertas de personas (no de dispositivos) que han saltado desde el inicio del escenario. */
export const shiftAlerts = (): Alert[] =>
  store.state.alerts.filter((a) => a.type !== "dispositivo" && (!simFlags.start || a.createdAt >= simFlags.start));

export const deviceAlerts = (): Alert[] =>
  store.state.alerts.filter((a) => a.type === "dispositivo" && (!simFlags.start || a.createdAt >= simFlags.start));

/** Minutos desde que salta una alerta hasta la primera decisión de una persona. */
const responseMin = (a: Alert): number | undefined => {
  const first = a.log.find((l) => l.actor !== SYSTEM);
  return first ? (new Date(first.at).getTime() - new Date(a.createdAt).getTime()) / MIN : undefined;
};

/** Minutos desde que salta hasta que alguien llega al domicilio. */
const arrivalMin = (a: Alert): number | undefined => {
  const l = a.log.find((x) => x.action.startsWith("Llega al domicilio"));
  return l ? (new Date(l.at).getTime() - new Date(a.createdAt).getTime()) / MIN : undefined;
};

const avg = (xs: (number | undefined)[]): number | undefined => {
  const v = xs.filter((x): x is number => x !== undefined);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : undefined;
};

export interface ShiftKpis {
  total: number;
  critical: number;
  medium: number;
  low: number;
  active: number;
  fromCentral: number;
  escalated: number;
  falseAlarms: number;
  autoEscalated: number;
  noAnswer: number;
  response?: number;
  arrival?: number;
  delayed: number;
  devices: number;
  hubsOffline: number;
  familyNotified: number;
}

export const shiftKpis = (): ShiftKpis => {
  const all = shiftAlerts();
  const notify = all.filter((a) => a.severity !== "info");
  return {
    total: all.length,
    critical: all.filter((a) => a.severity === "critica").length,
    medium: all.filter((a) => a.severity === "aviso").length,
    low: all.filter((a) => a.severity === "info").length,
    active: notify.filter((a) => ACTIVE.includes(a.status)).length,
    fromCentral: notify.filter((a) => a.result === "llamada" || a.status === "normal").length,
    escalated: notify.filter((a) => a.log.some((l) => l.action.startsWith("Enviada a"))).length,
    falseAlarms: notify.filter((a) => a.status === "normal").length,
    autoEscalated: notify.filter((a) => a.log.some((l) => l.actor === SYSTEM && l.action.startsWith("Enviada a"))).length,
    noAnswer: notify.filter((a) => a.log.some((l) => l.action.startsWith("Sin respuesta"))).length,
    response: avg(notify.map(responseMin)),
    arrival: avg(notify.map(arrivalMin)),
    delayed: store.delayedVisits().length,
    devices: deviceAlerts().length,
    hubsOffline: store.state.hubs.filter((h) => !h.online).length,
    familyNotified: notify.filter((a) => a.familyNotified).length,
  };
};

export const fmtMin = (m: number | undefined): string => {
  if (m === undefined) return "—";
  const s = Math.round(m * 60);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""}`;
};

/* ------------------------------------------------------------------ */
/* Recorrido guiado                                                     */
/* ------------------------------------------------------------------ */

/** Marcas de pasos que no dejan rastro en el store (abrir un informe, exportarlo). */
const MARK_KEY = "ehome:guide:marks";
export const markGuide = (key: string): void => {
  try {
    const m = new Set<string>(JSON.parse(localStorage.getItem(MARK_KEY) ?? "[]"));
    if (m.has(key)) return;
    m.add(key);
    localStorage.setItem(MARK_KEY, JSON.stringify([...m]));
  } catch {
    /* sin persistencia */
  }
};
export const guideMarked = (key: string): boolean => {
  try {
    return (JSON.parse(localStorage.getItem(MARK_KEY) ?? "[]") as string[]).includes(key);
  } catch {
    return false;
  }
};
export const clearGuideMarks = (): void => {
  try {
    localStorage.removeItem(MARK_KEY);
  } catch {
    /* nada */
  }
};

export interface GuideStep {
  title: string;
  hint: string;
  /** Pantalla a la que conviene ir. */
  href?: string;
  stories: string[];
  done: boolean;
}

const humanDid = (a: Alert, who?: string) => a.log.some((l) => l.actor !== SYSTEM && (!who || l.actor === who));

export const guideFor = (role: GuideRole, me: string, family: string): GuideStep[] => {
  const all = shiftAlerts().filter((a) => a.severity !== "info");
  const audit = store.state.audit.filter((x) => !simFlags.start || x.at >= simFlags.start);
  const coord = store.state.people.find((p) => p.role === "coordinador" && p.onShift)?.name ?? "Rubén Otero";
  switch (role) {
    case "coordinador": {
      const first = all[all.length - 1];
      return [
        { title: "Espera la primera alerta", hint: "Pulsa reproducir. Las alertas llegan primero a coordinación.", href: "#/panel/alertas", stories: ["#9", "#12"], done: all.length > 0 },
        { title: "Mira por qué ha saltado", hint: "Ábrela en el panel: sensores, lo habitual y lo observado.", href: first ? `#/panel/alertas/${first.id}` : "#/panel/alertas", stories: ["#9", "#12"], done: all.some((a) => humanDid(a, coord)) },
        { title: "Llama o resuelve desde la central", hint: "Si basta con una llamada, ciérrala. Si no era nada, márcala «Era normal».", stories: ["#12", "#27"], done: all.some((a) => (a.status === "resuelta" && a.result === "llamada") || a.status === "normal") },
        { title: "Envía a un cuidador", hint: "Si no contesta, envía al cuidador más cercano.", stories: ["#15"], done: all.some((a) => a.log.some((l) => l.actor === coord && l.action.startsWith("Enviada a"))) },
        { title: "Reprograma la visita retrasada", hint: "Pásala a otro cuidador desde el panel.", href: "#/panel/alertas", stories: ["#15"], done: audit.some((x) => x.text.startsWith("Reasignó la visita")) },
        { title: "Entrega el turno", hint: "En «Relevo de turno», antes de las 15:00.", href: "#/panel/relevo", stories: ["Relevo"], done: (store.state.handovers ?? []).some((h) => !simFlags.start || h.at >= simFlags.start) },
        { title: "Deja que una crítica se envíe sola", hint: "Una crítica sin atender 2 min se asigna sola al cuidador más cercano.", stories: ["#9"], done: all.some((a) => a.log.some((l) => l.actor === SYSTEM && l.action.startsWith("Enviada a"))) },
      ];
    }
    case "cuidador": {
      const mine = all.filter((a) => a.log.some((l) => l.action.startsWith("Enviada a") && l.action.includes(store.person(me)?.name ?? "—")));
      return [
        { title: "Recibe una visita urgente", hint: "Llega al móvil o, si conduces, a la pantalla del coche.", href: "#/cuidador/bloqueo", stories: ["#15"], done: mine.length > 0 },
        { title: "Revisa el contexto y acepta", hint: "Mira el motivo y la nota de coordinación. Acepta o di que no puedes ir.", stories: ["#18", "#15"], done: mine.some((a) => a.log.some((l) => l.action.startsWith("Acepta") || l.action.startsWith("No puede ir"))) },
        { title: "Escucha el contexto de camino", hint: "En el coche, pulsa «Escuchar el contexto».", href: "#/coche", stories: ["#18"], done: mine.some((a) => a.log.some((l) => l.action.startsWith("Llega al domicilio"))) },
        { title: "Cierra la visita", hint: "Indica cómo está y añade un comentario si hace falta.", stories: ["#18", "#21"], done: mine.some((a) => a.status === "resuelta" && a.result && a.result !== "llamada") },
        { title: "Deja una nota para el equipo", hint: "Desde la ficha o el historial.", stories: ["#18"], done: store.state.notes.some((n) => n.author === store.person(me)?.name && (!simFlags.start || n.at >= simFlags.start)) },
      ];
    }
    case "familiar": {
      const r = store.state.residents.find((x) => x.familyId === family);
      const mine = all.filter((a) => a.residentId === r?.id && a.familyNotified);
      return [
        { title: `Recibe el aviso preventivo de ${r?.familyName.toLowerCase() ?? "tu familiar"}`, hint: "Te dice qué pasa y que la central ya está en ello.", href: "#/familiar/bloqueo", stories: ["#21"], done: mine.length > 0 },
        { title: "Sigue quién va y cuándo llega", hint: "Verás quién va y a qué hora llega.", stories: ["#21"], done: mine.some((a) => a.status === "atendiendo" || a.log.some((l) => l.action.startsWith("Acepta"))) },
        { title: "Recibe la confirmación", hint: "Llega cuando se cierra la visita.", stories: ["#21"], done: mine.some((a) => a.status === "resuelta" || a.status === "normal") },
        { title: "Pausa la monitorización durante una visita", hint: "En Privacidad: 1, 2, 4 u 8 horas.", href: "#/familiar/privacidad", stories: ["#21"], done: audit.some((x) => x.scope === "privacidad") },
      ];
    }
    case "tecnico":
      return [
        { title: "Detecta un dispositivo con problemas", hint: "Pilas bajas, sensores sin comunicar o pasarelas sin Internet.", href: "#/tecnico/dispositivos", stories: ["#1", "#29"], done: deviceAlerts().length > 0 || store.state.hubs.some((h) => !h.online) },
        { title: "Termina la instalación de Pilar", hint: "Escanea los sensores que faltan, verifícalos y prueba el SMS.", href: "#/tecnico/instalacion/J-209", stories: ["#29", "#1"], done: store.job("J-209")?.status === "hecha" },
        { title: "Mira a Pilar en calibración", hint: "Aparece como «Calibrando 1/14» en Personas.", href: "#/panel/personas", stories: ["#5"], done: (store.resident("r-pilar")?.model.day ?? 0) >= 1 },
        { title: "Repara la pasarela de Antonio", hint: "Visita de las 12:30.", href: "#/tecnico/hoy", stories: ["#29"], done: store.job("J-210")?.status === "hecha" },
      ];
    case "medico": {
      const told = all.filter((a) => a.status === "resuelta" && /m[eé]dic/i.test(a.log.find((l) => l.action.startsWith("Cerró"))?.comment ?? ""));
      return [
        { title: "Recibe el aviso de una cuidadora", hint: "Aparece en «Avisos del equipo de cuidados».", href: "#/medico", stories: ["#24"], done: told.length > 0 },
        { title: "Abre el informe a fecha de hoy", hint: "Desde el aviso o la lista de pacientes.", href: told[0] ? `#/medico/informe/${told[0].residentId}` : "#/medico", stories: ["#24"], done: guideMarked("medico-hoy") },
        { title: "Exporta el informe a PDF", hint: "Botón «Exportar PDF».", stories: ["#24"], done: guideMarked("medico-pdf") },
      ];
    }
  }
};
