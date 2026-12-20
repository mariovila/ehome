/** Historias de usuario del backlog en Taiga (practicas/backlog_taiga.md). */
export const epics = [
  { id: "iot", name: "IoT · sensores e instalación" },
  { id: "ia", name: "IA · rutina y alertas" },
  { id: "web", name: "Panel web de coordinación" },
  { id: "cuidador", name: "App del cuidador" },
  { id: "familiar", name: "App del familiar" },
  { id: "clinico", name: "Informe clínico" },
] as const;

export interface Story {
  id: string;
  epic: string;
  title: string;
  role: string;
  mvp: boolean;
  points: number;
}

export const stories: Story[] = [
  { id: "#1", epic: "iot", title: "Sensores de presencia y apertura no intrusivos", role: "Persona mayor", mvp: true, points: 8 },
  { id: "#29", epic: "iot", title: "Instalación y estado de los dispositivos", role: "Técnico instalador", mvp: false, points: 3 },
  { id: "#5", epic: "ia", title: "Aprendizaje de la rutina diaria de cada persona", role: "Coordinador SAD", mvp: true, points: 13 },
  { id: "#9", epic: "ia", title: "Clasificación de anomalías y alerta al coordinador", role: "Coordinador SAD", mvp: true, points: 8 },
  { id: "#27", epic: "ia", title: "Marcar una alerta como falsa alarma", role: "Coordinador SAD", mvp: false, points: 5 },
  { id: "#12", epic: "web", title: "Panel de control y monitorización de alertas", role: "Coordinador SAD", mvp: true, points: 8 },
  { id: "#15", epic: "web", title: "Escalado a cuidador y reasignación de visitas", role: "Coordinador SAD", mvp: true, points: 8 },
  { id: "#28", epic: "web", title: "Alta de personas usuarias y asignación de cuidadores", role: "Coordinador SAD", mvp: false, points: 5 },
  { id: "#18", epic: "cuidador", title: "Contexto previo y cierre rápido de la incidencia", role: "Cuidador", mvp: true, points: 5 },
  { id: "#21", epic: "familiar", title: "Estado de bienestar y confirmación de la atención", role: "Familiar", mvp: true, points: 5 },
  { id: "#24", epic: "clinico", title: "Informe longitudinal de rutinas para el médico", role: "Médico", mvp: false, points: 8 },
];

export const story = (id: string): Story | undefined => stories.find((s) => s.id === id);

export type AppId = "cuidador" | "coche" | "familiar" | "tecnico" | "panel" | "medico";

export interface ScreenDef {
  app: AppId;
  id: string;
  route: string;
  title: string;
  desc: string;
  stories: string[];
}

export const apps: Record<AppId, { name: string; who: string; device: string; scenario: string; time: string }> = {
  panel: {
    name: "Panel de coordinación",
    who: "Rubén Otero · coordinador SAD de turno",
    device: "Web",
    scenario: "Domingo, 10:30. La IA avisa a Rubén de que Carmen no se ha levantado. La llama, no contesta, y envía a la cuidadora más cercana.",
    time: "10:32",
  },
  cuidador: {
    name: "App del cuidador",
    who: "Laura Varela · cuidadora del turno de mañana",
    device: "iPhone",
    scenario: "10:33. Laura recibe la visita urgente de Carmen, la acepta, revisa qué ha pasado en las últimas 12 horas y, al terminar, cierra la visita.",
    time: "10:33",
  },
  coche: {
    name: "Modo coche",
    who: "Laura Varela · conduciendo entre domicilios",
    device: "Android Auto / CarPlay",
    scenario: "Laura va en el coche cuando le llega la visita. La acepta con un toque o con la voz y escucha el contexto de camino, sin mirar el móvil.",
    time: "10:33",
  },
  familiar: {
    name: "App del familiar",
    who: "Marta Domínguez · hija de Carmen",
    device: "iPhone",
    scenario: "Marta está en el trabajo. Recibe un aviso preventivo, ve que Laura va de camino y, al terminar la visita, la confirmación de que su madre está bien.",
    time: "10:31",
  },
  medico: {
    name: "Informe clínico",
    who: "Dr. Pablo Gómez · médico de atención primaria",
    device: "Web",
    scenario: "Unos días después, el Dr. Gómez revisa el informe mensual de Carmen y ajusta su medicación para la tensión.",
    time: "10:15",
  },
  tecnico: {
    name: "App del técnico",
    who: "Iván Comesaña · técnico instalador",
    device: "Android",
    scenario: "Lunes por la mañana. Iván instala los sensores en casa de Pilar Rey, nueva usuaria, y revisa los dispositivos con avisos.",
    time: "10:24",
  },
};

export const screens: ScreenDef[] = [
  { app: "panel", id: "alertas", route: "panel/alertas", title: "Panel de control y monitorización", desc: "Alertas activas ordenadas por gravedad y antigüedad, con mapa, fuentes que las confirman y lo esperado según la rutina. El coordinador puede llamar, resolverla desde la central o escalarla.", stories: ["#12", "#9"] },
  { app: "panel", id: "escalar", route: "panel/escalar/AL-3107", title: "Escalar a un cuidador", desc: "Cuidadores disponibles ordenados por tiempo de llegada y qué visita se retrasaría. Al confirmar, la visita llega al móvil del cuidador.", stories: ["#15"] },
  { app: "panel", id: "resolver", route: "panel/resolver/AL-3107", title: "Resolver desde la central", desc: "Si una llamada basta, el coordinador cierra la alerta indicando el motivo. «Era normal» enseña al modelo y queda registrado quién lo marcó.", stories: ["#12", "#27"] },
  { app: "panel", id: "persona", route: "panel/persona/r-carmen", title: "Ficha · rutina aprendida", desc: "Perfil aprendido tras los 14 días de calibración, franjas habituales y comparación de las últimas 24 horas con lo habitual.", stories: ["#5"] },
  { app: "panel", id: "ajustes", route: "panel/persona/r-carmen/ajustes", title: "Ficha · tolerancia y modelo", desc: "Tolerancia baja, media o alta por persona, sin reentrenar. Historial del modelo con los casos marcados «Era normal».", stories: ["#5", "#27"] },
  { app: "panel", id: "personas", route: "panel/personas", title: "Personas usuarias", desc: "Alta, edición y baja de personas con su domicilio, familiar y médico, y asignación de uno o varios cuidadores habituales.", stories: ["#28"] },
  { app: "panel", id: "equipo", route: "panel/equipo", title: "Equipo y permisos", desc: "Cada rol solo ve lo que le corresponde: el cuidador, a sus personas; el familiar, a su familiar; el médico, a sus pacientes.", stories: ["#28"] },
  { app: "panel", id: "dispositivos", route: "panel/dispositivos", title: "Dispositivos", desc: "Sensores sin comunicar más de 30 minutos o con batería baja, con domicilio y estancia.", stories: ["#1", "#29"] },

  { app: "cuidador", id: "bloqueo", route: "cuidador/bloqueo", title: "Visita urgente", desc: "La visita llega con notificación push: quién, por qué y quién la envía desde la central.", stories: ["#15"] },
  { app: "cuidador", id: "agenda", route: "cuidador/agenda", title: "Agenda de hoy", desc: "La visita urgente entra en la agenda y la siguiente queda marcada como retrasada para que coordinación la reprograme.", stories: ["#15"] },
  { app: "cuidador", id: "alerta", route: "cuidador/alerta/AL-3107", title: "Contexto previo", desc: "Motivo, lo que se esperaba según su rutina, cronología de las últimas 12 horas, nota del coordinador, dirección y teléfono del familiar. Aceptar o rechazar.", stories: ["#18", "#15"] },
  { app: "cuidador", id: "cierre", route: "cuidador/cierre/AL-3107", title: "Cierre rápido de la visita", desc: "Dos toques: el resultado y un comentario opcional. Al cerrar, la alerta se resuelve en el panel y se avisa a la familia.", stories: ["#18"] },
  { app: "cuidador", id: "persona", route: "cuidador/persona/r-carmen", title: "Ficha de la persona", desc: "Dónde está ahora (sin cámaras) y su ritmo de hoy comparado con lo habitual.", stories: ["#18", "#5"] },
  { app: "cuidador", id: "historial", route: "cuidador/historial/r-carmen", title: "Historial y notas", desc: "Línea temporal con estancias, alertas y notas del equipo.", stories: ["#18"] },

  { app: "coche", id: "aviso", route: "coche/aviso", title: "Visita entrante", desc: "Pantalla del coche: lo mínimo para decidir. Aceptar con un toque o con la voz; nada de texto que leer conduciendo.", stories: ["#15"] },
  { app: "coche", id: "ruta", route: "coche/ruta", title: "De camino", desc: "Navegación al domicilio con la llegada estimada. El contexto previo se escucha, no se lee.", stories: ["#18", "#15"] },
  { app: "coche", id: "llegada", route: "coche/llegada", title: "Llegada", desc: "Al aparcar, un resumen de tres líneas y el aviso de que la ficha completa está en el móvil.", stories: ["#18"] },

  { app: "familiar", id: "bloqueo", route: "familiar/bloqueo", title: "Aviso preventivo", desc: "Notificación en lenguaje sencillo: qué pasa y que la central ya lo está gestionando.", stories: ["#21", "#9"] },
  { app: "familiar", id: "inicio", route: "familiar/inicio", title: "Estado de bienestar", desc: "Un único estado («Rutina normal», «Aviso en curso» o «Atendida y bien») y la hora de la última actividad.", stories: ["#21"] },
  { app: "familiar", id: "aviso", route: "familiar/aviso/AL-3107", title: "Seguimiento del aviso", desc: "Quién lo atiende y cuándo llega, sin estancias ni datos de sensores.", stories: ["#21"] },
  { app: "familiar", id: "confirmacion", route: "familiar/confirmacion/AL-3107", title: "Confirmación de atención", desc: "Al cerrarse la visita, el resultado que ha indicado la cuidadora.", stories: ["#21"] },
  { app: "familiar", id: "privacidad", route: "familiar/privacidad", title: "Privacidad", desc: "Pausar la monitorización durante una visita (1, 2, 4 u 8 horas): caduca sola y queda registrada. Qué datos se ven y quién los ve.", stories: ["#21"] },

  { app: "medico", id: "pacientes", route: "medico", title: "Mis pacientes", desc: "Solo las personas que han autorizado el acceso, con sus cambios relevantes y los avisos del equipo de cuidados («Avisar a su médico»).", stories: ["#24"] },
  { app: "medico", id: "informe", route: "medico/informe/r-carmen", title: "Informe mensual", desc: "Sueño, baño, movilidad y salidas frente a la línea base, con los cambios de más del 20 % sostenidos dos semanas. A fecha de hoy con los datos de la simulación, incidencias reales del periodo y exportable a PDF.", stories: ["#24"] },

  { app: "tecnico", id: "hoy", route: "tecnico/hoy", title: "Trabajo de hoy", desc: "Instalaciones del día y dispositivos que requieren atención antes de que fallen.", stories: ["#29"] },
  { app: "tecnico", id: "instalacion", route: "tecnico/instalacion/J-209", title: "Instalación por estancias", desc: "Sensor de presencia en cada estancia y contactos en la puerta y la nevera, cada uno asociado a su estancia.", stories: ["#29", "#1"] },
  { app: "tecnico", id: "escanear", route: "tecnico/escanear/J-209", title: "Escanear sensor", desc: "Alta del sensor escaneando su código.", stories: ["#29"] },
  { app: "tecnico", id: "verificar", route: "tecnico/verificar/J-209", title: "Verificación y cierre", desc: "La instalación no se cierra hasta que todos los sensores han enviado datos.", stories: ["#29", "#1"] },
  { app: "tecnico", id: "dispositivos", route: "tecnico/dispositivos", title: "Estado de los sensores", desc: "Batería por debajo del 20 % y más de 30 minutos sin comunicar.", stories: ["#29"] },
];

export const screensOf = (app: AppId) => screens.filter((s) => s.app === app);
