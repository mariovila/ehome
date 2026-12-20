/**
 * Criterios de aceptación de cada historia (practicas/backlog_taiga.md) con dónde
 * se demuestran en el prototipo. `demo` es un enlace directo: carga el escenario,
 * salta hasta justo antes del momento clave y abre la pantalla.
 */
export interface Criterion {
  text: string;
  /** Dónde se ve (texto corto). */
  where: string;
  /** Enlace relativo (con ?escenario=… si hace falta simular). */
  demo: string;
  /** cumplido · parcial (se simula o falta algo) */
  status: "ok" | "parcial";
  note?: string;
}

const sim = (escenario: string, saltar: number, ruta: string, extra = "") => `?escenario=${escenario}&saltar=${saltar}&velocidad=60${extra}#/${ruta}`;

export const criteria: Record<string, Criterion[]> = {
  "#1": [
    { text: "Un PIR por estancia principal; cada evento con estancia y hora.", where: "Casa simulada · eventos de sensores", demo: sim("libre", 0, "casa"), status: "ok" },
    { text: "Contacto en la puerta de entrada y en la nevera (aperturas y cierres).", where: "Casa simulada · «Abrir la nevera», «Salir de casa»", demo: sim("libre", 0, "casa"), status: "ok" },
    { text: "Sin botones, sin dispositivos que llevar, sin cámaras ni micrófonos.", where: "Panel · Dispositivos (protección de datos)", demo: "#/panel/dispositivos", status: "ok", note: "El llavero BLE es opcional y solo en 2 casas." },
    { text: "Pasarela que reenvía cifrado; la plataforma lo recibe en < 10 s.", where: "Técnico · pasarela; Panel · Dispositivos", demo: "#/tecnico/hoy", status: "parcial", note: "Se simula: no hay hardware ni MQTT real." },
    { text: "Sensor > 30 min sin comunicar → aviso técnico en el panel.", where: "Escenario «Sensor sin datos»", demo: sim("sensor", 28, "panel/dispositivos"), status: "ok" },
  ],
  "#5": [
    { text: "Calibración de 14 días; solo alertas críticas por regla fija.", where: "Jornada: el técnico termina la instalación de Pilar", demo: sim("jornada", 155, "panel/personas"), status: "ok" },
    { text: "Perfil aprendido con franjas habituales.", where: "Panel · Ficha de la persona", demo: "#/panel/persona/r-carmen", status: "ok" },
    { text: "Tolerancia baja/media/alta por persona, sin reentrenar.", where: "Panel · Ficha · Tolerancia y modelo", demo: "#/panel/persona/r-carmen/ajustes", status: "ok" },
    { text: "< 1 falsa alarma por persona y semana con rutinas simuladas.", where: "Jornada: indicadores del turno (falsas alarmas)", demo: sim("jornada", 0, "jornada"), status: "parcial", note: "Se mide en un turno simulado, no en una semana real." },
  ],
  "#9": [
    { text: "Clasificación baja / media / crítica (sin levantarse a las 10:30 = media).", where: "Escenario «Carmen no se levanta»", demo: sim("no-se-levanta", 155, "sala"), status: "ok" },
    { text: "Baja: se registra, sin notificar.", where: "Panel · Últimas 24 h (avisos técnicos)", demo: "#/panel/alertas", status: "ok" },
    { text: "Media: alerta prioritaria al coordinador (< 1 min) y aviso informativo al familiar.", where: "Sala: panel + móvil de Marta", demo: sim("no-se-levanta", 155, "sala"), status: "ok" },
    { text: "Crítica: emergencia inmediata; sin atender 2 min → cuidador más cercano.", where: "Escenario «Amparo en el baño» sin actores automáticos", demo: sim("bano", 20, "sala", "&auto=0"), status: "ok" },
    { text: "Cada alerta dice qué sensores la disparan y qué se esperaba.", where: "Panel · detalle de la alerta", demo: "#/panel/alertas/AL-3107", status: "ok" },
  ],
  "#12": [
    { text: "Alerta nueva en el panel en < 5 s sin recargar.", where: "Sala (o panel en otra pestaña)", demo: sim("bano", 20, "sala", "&reproducir=1"), status: "ok" },
    { text: "Orden por gravedad y, dentro, de la más antigua a la más reciente.", where: "Panel · Activas (jornada con varias alertas)", demo: sim("jornada", 152, "panel/alertas", "&auto=0"), status: "ok" },
    { text: "Persona, zona, motivo, hora, tiempo transcurrido y estado.", where: "Panel · tabla de alertas", demo: "#/panel/alertas", status: "ok" },
    { text: "Gravedad por color y también por texto/icono.", where: "Panel · tabla y detalle", demo: "#/panel/alertas", status: "ok" },
    { text: "Resolver con motivo o escalar a un cuidador.", where: "Panel · Resolver / Escalar", demo: "#/panel/resolver/AL-3107", status: "ok" },
  ],
  "#15": [
    { text: "Cuidadores disponibles en mapa y lista por tiempo de llegada.", where: "Panel · Escalar", demo: "#/panel/escalar/AL-3107", status: "ok" },
    { text: "Push al cuidador y visita en su agenda en < 10 s.", where: "Sala: móvil del cuidador (o coche si conduce)", demo: sim("no-se-levanta", 155, "sala"), status: "ok" },
    { text: "Acepta o rechaza; si rechaza o no responde en 3 min, vuelve a coordinación.", where: "Sala sin actores automáticos: escala y espera 3 min", demo: sim("no-se-levanta", 158, "sala", "&auto=0"), status: "ok" },
    { text: "Visitas retrasadas marcadas para reprogramar.", where: "Panel · turno (visita marcada «retrasada»); en la jornada coordinación la reprograma sola", demo: sim("no-se-levanta", 160, "panel/alertas"), status: "ok" },
  ],
  "#18": [
    { text: "Motivo, lo esperado, cronología de 12 h y notas del coordinador.", where: "Cuidador · Contexto previo", demo: "#/cuidador/alerta/AL-3107", status: "ok" },
    { text: "Dirección con acceso al navegador y teléfono del familiar.", where: "Cuidador · Contexto previo; Coche · De camino", demo: "#/cuidador/alerta/AL-3107", status: "ok" },
    { text: "Cierre en 2 toques: resultado + comentario opcional.", where: "Cuidador · Cierre", demo: "#/cuidador/cierre/AL-3107", status: "ok" },
    { text: "Al cerrar: «resuelta» en el panel y aviso al familiar.", where: "Sala", demo: sim("no-se-levanta", 175, "sala"), status: "ok" },
  ],
  "#21": [
    { text: "Un único estado y la hora de la última actividad.", where: "Familiar · Inicio", demo: "#/familiar/inicio", status: "ok" },
    { text: "Push en lenguaje sencillo: la central ya lo gestiona.", where: "Familiar · Bloqueo", demo: sim("no-se-levanta", 158, "familiar/bloqueo"), status: "ok" },
    { text: "Push al cerrar con el resultado.", where: "Familiar · Confirmación", demo: "#/familiar/confirmacion/AL-3107", status: "ok" },
    { text: "Sin estancia en tiempo real ni detalle de sensores.", where: "Familiar · Inicio / Privacidad", demo: "#/familiar/privacidad", status: "ok" },
  ],
  "#24": [
    { text: "Informe mensual y a demanda con sueño, despertares, baño, movilidad y salidas.", where: "Médico · Informe (pestaña «A fecha de hoy»)", demo: sim("jornada", 200, "medico/informe/r-carmen"), status: "ok" },
    { text: "Gráficas frente a la línea base; > 20 % sostenido 2 semanas señalado.", where: "Médico · Informe", demo: "#/medico/informe/r-carmen", status: "ok" },
    { text: "Exportar a PDF con datos, periodo, gráficas y nota de «no es un diagnóstico».", where: "Médico · Exportar PDF", demo: "#/medico/informe/r-carmen", status: "ok" },
    { text: "Solo médicos autorizados por el paciente o su tutor.", where: "Médico · paciente sin autorización", demo: "#/medico/informe/r-jose", status: "ok" },
  ],
  "#27": [
    { text: "«Era normal» con comentario opcional al resolver.", where: "Panel · Resolver desde la central", demo: "#/panel/resolver/AL-3107", status: "ok" },
    { text: "El caso se incorpora como comportamiento normal.", where: "Panel · Ficha · versiones del modelo", demo: sim("falsa-alarma", 100, "sala"), status: "ok" },
    { text: "Queda registrado quién lo marcó y cuándo.", where: "Registro de la alerta y del modelo", demo: "#/panel/persona/r-carmen/ajustes", status: "ok" },
  ],
  "#28": [
    { text: "Crear, editar y dar de baja personas con dirección, familiar y médico.", where: "Panel · Personas usuarias", demo: "#/panel/personas", status: "ok" },
    { text: "Asignar uno o varios cuidadores habituales.", where: "Panel · Personas usuarias", demo: "#/panel/personas", status: "ok" },
    { text: "Cada rol ve solo lo suyo.", where: "Panel · Equipo y permisos; Médico · Mis pacientes", demo: "#/panel/equipo", status: "ok" },
  ],
  "#29": [
    { text: "Alta escaneando el identificador, asociada a domicilio y estancia.", where: "Técnico · Instalación / Escanear", demo: "#/tecnico/instalacion/J-209", status: "ok" },
    { text: "No se cierra hasta que todos los sensores han enviado datos.", where: "Técnico · Verificación", demo: "#/tecnico/verificar/J-209", status: "ok" },
    { text: "Aviso cuando un sensor baja del 20 % de batería.", where: "Jornada · sensor de Xosé Lois", demo: sim("jornada", 112, "panel/dispositivos"), status: "ok" },
  ],
};
