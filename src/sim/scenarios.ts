/**
 * Escenarios de la simulación. Cada uno parte de los datos de la demo a una hora
 * del domingo 6 de diciembre y define qué hace la persona protagonista (lo que
 * verían los sensores) y, si los actores van en automático, cómo reaccionan el
 * coordinador y el cuidador. Las alertas no están escritas: las genera el motor
 * de reglas a partir de los eventos y de la rutina aprendida.
 */
import type { Device, RoomId, VisitResult } from "../data/types";

export type ScriptAction =
  | { do: "room"; room: RoomId }
  | { do: "salir" }
  | { do: "entrar" }
  | { do: "nevera" }
  | { do: "silencio"; room: RoomId; kind: Device["kind"] }
  | { do: "bateria"; room: RoomId; kind: Device["kind"]; pct: number }
  /** La pasarela del domicilio pierde (o recupera) Internet: los eventos se guardan en casa. */
  | { do: "hub"; online: boolean }
  /** Llegan (positivo) o se van (negativo) móviles de una visita. */
  | { do: "visita"; phones: number };

export interface ScriptStep {
  at: string;
  action: ScriptAction;
}

export interface Actors {
  /** Lo que resulta de la llamada del coordinador (al minuto de saltar la alerta). */
  call?: string;
  /** El coordinador está atendiendo otra llamada: actúa el envío automático de las críticas. */
  coordinatorBusy?: boolean;
  /** Si la llamada lo aclara todo, la marca «Era normal» con este comentario. */
  normal?: string;
  /** Nota del coordinador al enviar a un cuidador. */
  note?: string;
  /** El primer cuidador al que se envía no puede ir, por este motivo. */
  firstRejects?: string;
  /** Cómo cierra la visita el cuidador, unos minutos después de llegar. */
  close?: { result: VisitResult; comment: string; after: number; room?: RoomId };
}

/** Una persona de un escenario con varias protagonistas (la jornada). */
export interface CastMember {
  residentId: string;
  script: ScriptStep[];
  actors: Actors;
  /** Sigue su rutina habitual cuando el guion no dice nada. */
  follow?: boolean;
  /** Sigue su rutina hasta esta hora; después, solo el guion. */
  followUntil?: string;
}

export interface Scenario {
  id: string;
  title: string;
  summary: string;
  /** Qué hay que mirar mientras corre. */
  watch: string;
  residentId: string;
  /** Hora de inicio del domingo 6. */
  start: string;
  /** La persona sigue su rutina habitual cuando el guion no dice nada. */
  follow?: boolean;
  script: ScriptStep[];
  actors: Actors;
  /** Pantalla del móvil que conviene enseñar al empezar. */
  family?: boolean;
  /** Varias personas a la vez: si está, sustituye a residentId/script/actors/follow. */
  cast?: CastMember[];
  /** Cómo actúan coordinador y cuidadores con alertas de personas sin guion. */
  defaultActors?: Actors;
  /** La IA vigila a todas las personas, no solo a las del guion. */
  everyone?: boolean;
  /** Hora de fin orientativa (para el resumen del turno). */
  end?: string;
}

export const scenarios: Scenario[] = [
  {
    id: "no-se-levanta",
    title: "Carmen no se levanta",
    summary:
      "El caso del storyboard. Después de una noche inquieta, Carmen no sale del dormitorio. Suele levantarse a las 08:10; con su tolerancia, la IA avisa a las 10:30.",
    watch: "La cinta de ritmo de Carmen se queda en el dormitorio mientras la rutina habitual sigue. A las 10:30 salta la alerta media a coordinación y el aviso a Marta.",
    residentId: "r-carmen",
    start: "07:50",
    script: [],
    family: true,
    actors: {
      call: "Llamada a Carmen sin respuesta",
      note: "No contesta al fijo. Adelanto su visita de la tarde. Noche inquieta: revisa cómo se encuentra y la tensión.",
      close: {
        result: "estable",
        after: 25,
        room: "cocina",
        comment:
          "Estaba en la cama, mareada al levantarse: tensión 95/60. Ha desayunado conmigo y bebido agua; ya está bien. Aviso a su médico para revisar la medicación.",
      },
    },
  },
  {
    id: "salida-madrugada",
    title: "Sale de casa de madrugada",
    summary:
      "A las 03:12 Carmen se levanta, va y viene entre el pasillo, la cocina y el salón, y a las 03:27 sale a la calle. La coordinadora de noche está en otra llamada.",
    watch: "Primero se registra una «noche inquieta» sin avisar a nadie. Al salir, alerta crítica; como nadie la atiende en 2 minutos, e-Home la envía sola al cuidador de guardia.",
    residentId: "r-carmen",
    start: "02:55",
    script: [
      { at: "03:12", action: { do: "room", room: "pasillo" } },
      { at: "03:14", action: { do: "room", room: "cocina" } },
      { at: "03:16", action: { do: "room", room: "salon" } },
      { at: "03:19", action: { do: "room", room: "pasillo" } },
      { at: "03:21", action: { do: "room", room: "cocina" } },
      { at: "03:23", action: { do: "room", room: "pasillo" } },
      { at: "03:25", action: { do: "room", room: "entrada" } },
      { at: "03:27", action: { do: "salir" } },
    ],
    family: true,
    actors: {
      coordinatorBusy: true,
      close: {
        result: "seguimiento",
        after: 10,
        room: "dormitorio",
        comment: "La encontré en el portal, desorientada y en zapatillas. Decía que iba a comprar el pan. La acompañé a casa y a la cama. Conviene revisar las noches con su médico.",
      },
    },
  },
  {
    id: "bano",
    title: "Demasiado tiempo en el baño",
    summary:
      "Amparo (88 años, riesgo de caídas) entra en el baño a las 10:08 y no hay más movimiento. Suele estar 5–8 minutos.",
    watch: "Alerta crítica a los 10 minutos. Rubén llama, no contesta y envía a Antón, el cuidador más cercano. Laura no interviene: la app del cuidador es la de Antón.",
    residentId: "r-amparo",
    start: "09:55",
    script: [{ at: "10:08", action: { do: "room", room: "bano" } }],
    actors: {
      call: "Llamada a Amparo sin respuesta",
      note: "No contesta. Riesgo de caídas: entra con cuidado y revisa si se ha hecho daño.",
      close: {
        result: "seguimiento",
        after: 12,
        room: "salon",
        comment: "Se había mareado y estaba sentada en el suelo del baño, consciente y sin golpes. Tensión baja. La acompañé al salón y aviso a su médico.",
      },
    },
  },
  {
    id: "falsa-alarma",
    title: "Falsa alarma: va a misa",
    summary:
      "Carmen se levanta y desayuna con normalidad, pero a las 09:37 sale de casa, cuando su paseo habitual es a las 11:00. Es domingo y ha ido a misa con una vecina.",
    watch: "Alerta media por salida fuera de rutina. Rubén llama a Marta, lo aclara y la marca «Era normal»: el modelo de Carmen sube de versión con el caso nuevo.",
    residentId: "r-carmen",
    start: "08:00",
    script: [
      { at: "08:12", action: { do: "room", room: "bano" } },
      { at: "08:26", action: { do: "room", room: "cocina" } },
      { at: "08:31", action: { do: "nevera" } },
      { at: "08:58", action: { do: "room", room: "salon" } },
      { at: "09:34", action: { do: "room", room: "entrada" } },
      { at: "09:37", action: { do: "salir" } },
      { at: "10:52", action: { do: "entrar" } },
      { at: "10:54", action: { do: "room", room: "salon" } },
    ],
    family: true,
    actors: {
      call: "Llamada a Marta: su madre ha ido a misa con su vecina Maruja",
      normal: "Los domingos va a misa de 10 con su vecina. Está bien.",
    },
  },
  {
    id: "sensor",
    title: "Un sensor deja de funcionar",
    summary:
      "En casa de Xosé Lois, el sensor del pasillo deja de comunicar a las 10:02 y el de la entrada se queda con poca batería. Xosé Lois sigue su rutina con normalidad.",
    watch: "A los 30 minutos sin datos, aviso técnico en el panel y en la app del técnico. No se avisa a la familia ni a los cuidadores.",
    residentId: "r-xose",
    start: "10:00",
    follow: true,
    script: [
      { at: "10:02", action: { do: "silencio", room: "pasillo", kind: "pir" } },
      { at: "10:10", action: { do: "bateria", room: "entrada", kind: "pir", pct: 17 } },
    ],
    actors: {},
  },
  {
    id: "libre",
    title: "Casa libre",
    summary:
      "Carmen se ha levantado y ha desayunado como siempre. No hay guion: tú decides qué hace desde el plano de su casa y ves cómo reacciona el sistema.",
    watch: "Prueba a dejarla mucho rato en el baño, a sacarla de casa fuera de hora o a silenciar un sensor.",
    residentId: "r-carmen",
    start: "09:00",
    script: [
      { at: "08:12", action: { do: "room", room: "bano" } },
      { at: "08:26", action: { do: "room", room: "cocina" } },
      { at: "08:31", action: { do: "nevera" } },
      { at: "08:58", action: { do: "room", room: "salon" } },
    ],
    family: true,
    actors: {
      call: "Llamada a Carmen sin respuesta",
      note: "Revisa cómo se encuentra.",
      close: { result: "estable", after: 15, comment: "Todo bien. Estaba tranquila en casa." },
    },
  },
];

/** Jornada completa: el turno de mañana con varias personas y varias incidencias a la vez. */
scenarios.unshift({
  id: "jornada",
  title: "Jornada completa · turno de mañana",
  summary:
    "Domingo de 08:00 a 15:00 con las 11 personas usuarias, tres cuidadores en ruta, el técnico y la familia. Carmen no se levanta, Amparo se queda demasiado tiempo en el baño, Luisa sale de casa a una hora rara (falsa alarma), un sensor de Xosé Lois deja de comunicar, la pasarela de Antonio se queda sin Internet y Rosa recibe una visita de su familia. Llueve hasta mediodía, así que nadie sale a pasear.",
  watch:
    "Las alertas llegan al panel ordenadas por gravedad. Coordinación resuelve unas desde la central y envía otras al cuidador más cercano, que la recibe en el móvil o en el coche si está conduciendo. La familia ve el aviso y la confirmación; el técnico, los avisos de dispositivos; el médico, el aviso de la cuidadora en su informe.",
  residentId: "r-carmen",
  start: "08:00",
  end: "15:00",
  script: [],
  actors: {},
  family: true,
  everyone: true,
  cast: [
    {
      residentId: "r-carmen",
      script: [],
      actors: {
        call: "Llamada a Carmen sin respuesta",
        note: "No contesta al fijo. Adelanto su visita de la tarde. Noche inquieta: revisa cómo se encuentra y la tensión.",
        close: {
          result: "estable",
          after: 25,
          room: "cocina",
          comment:
            "Estaba en la cama, mareada al levantarse: tensión 95/60. Ha desayunado conmigo y bebido agua; ya está bien. Aviso a su médico para revisar la medicación.",
        },
      },
    },
    {
      residentId: "r-amparo",
      followUntil: "10:08",
      script: [{ at: "10:08", action: { do: "room", room: "bano" } }],
      actors: {
        call: "Llamada a Amparo sin respuesta",
        note: "No contesta. Riesgo de caídas: entra con cuidado y revisa si se ha hecho daño.",
        close: {
          result: "seguimiento",
          after: 12,
          room: "salon",
          comment: "Se había mareado y estaba sentada en el suelo del baño, consciente y sin golpes. Tensión baja. La acompañé al salón y aviso a su médico.",
        },
      },
    },
    {
      residentId: "r-luisa",
      followUntil: "11:38",
      script: [
        { at: "11:38", action: { do: "room", room: "entrada" } },
        { at: "11:40", action: { do: "salir" } },
        { at: "12:35", action: { do: "entrar" } },
        { at: "12:37", action: { do: "room", room: "cocina" } },
      ],
      actors: {
        call: "Llamada a Sara: su abuela ha bajado con la vecina a comprar el pan y el periódico",
        normal: "Los domingos baja con la vecina a por el pan. Está bien.",
      },
    },
    {
      residentId: "r-xose",
      follow: true,
      script: [
        { at: "09:05", action: { do: "silencio", room: "pasillo", kind: "pir" } },
        { at: "09:50", action: { do: "bateria", room: "entrada", kind: "pir", pct: 17 } },
      ],
      actors: {},
    },
    {
      // Visita de la familia: con móviles en casa no saltan alertas de rutina, y al irse se la llevan a comer.
      residentId: "r-rosa",
      followUntil: "12:19",
      script: [
        { at: "10:40", action: { do: "visita", phones: 2 } },
        { at: "10:41", action: { do: "room", room: "salon" } },
        { at: "12:20", action: { do: "visita", phones: -2 } },
        { at: "12:20", action: { do: "salir" } },
        { at: "13:50", action: { do: "entrar" } },
        { at: "13:52", action: { do: "room", room: "cocina" } },
        { at: "14:20", action: { do: "room", room: "salon" } },
      ],
      actors: {},
    },
    {
      residentId: "r-antonio",
      follow: true,
      script: [
        { at: "08:40", action: { do: "hub", online: false } },
      ],
      actors: {},
    },
  ],
  defaultActors: {
    call: "Llamada sin respuesta",
    note: "No contesta al teléfono: pasa a ver cómo está.",
    close: { result: "estable", after: 15, comment: "Todo bien. Estaba tranquila en casa." },
  },
});

/** Personas con guion de un escenario (las de siempre tienen una sola). */
export const castOf = (sc: Scenario): CastMember[] =>
  sc.cast ?? [{ residentId: sc.residentId, script: sc.script, actors: sc.actors, follow: sc.follow }];

export const memberOf = (sc: Scenario, residentId: string): CastMember | undefined => castOf(sc).find((m) => m.residentId === residentId);

export const scenario = (id: string | undefined): Scenario | undefined => scenarios.find((s) => s.id === id);
