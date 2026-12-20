/**
 * Estado mínimo de la simulación que necesitan el store y las vistas sin
 * depender del motor (evita importaciones circulares).
 */
export const simFlags = {
  /** Hay un escenario cargado: el reloj avanza y los datos son los del escenario. */
  active: false,
  /** Persona protagonista del escenario (la de la casa simulada). */
  residentId: "r-carmen",
  /** El escenario tiene varias protagonistas (la jornada). */
  multi: false,
  /** Cuidador y familiar fijados por el recorrido guiado (si los hay). */
  me: "" as string,
  family: "" as string,
  /** Hora de inicio del escenario (ISO), para los indicadores del turno. */
  start: "" as string,
};
