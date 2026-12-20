import { html } from "lit";
import { View } from "../../lib/base";
import { icon } from "../../lib/icon";
import { ROOM_ORDER, rooms, severities, statuses } from "../../lib/labels";
import { avatar, floorplan, ritmo } from "../../ui/viz";
import { store } from "../../state/store";
import { logoMark } from "../shell";

const sw = (name: string, v: string, note = "") => html`<div class="sw"><i style="background:var(${v})"></i><b>${name}</b><code>${v}</code>${note ? html`<span>${note}</span>` : ""}</div>`;

/** Sistema de diseño vivo: tokens y piezas reales del prototipo. */
export class SystemView extends View {
  render() {
    const carmen = store.resident("r-carmen")!;
    return html`<main class="doc">
      <header class="doc__h">
        <span class="stage__eyebrow">Sistema de diseño v0.3</span>
        <h1>e-Home</h1>
        <p>Neutro y cálido. El color se reserva para dos cosas: <b>la gravedad</b> de lo que pasa y <b>la estancia</b> en la que pasa.</p>
      </header>

      <section class="doc__sec">
        <h2>Marca</h2>
        <div class="sys-brand">
          <div class="sys-brand__a">${logoMark(64)}</div>
          <p>Una casa con la luz encendida: hay alguien en casa y todo va bien. El amarillo solo aparece en la marca, nunca en la interfaz.</p>
        </div>
      </section>

      <section class="doc__sec">
        <h2>Color</h2>
        <div class="sys-cols">
          <div><h3>Neutros</h3>${sw("Tinta", "--ink", "texto y acción principal")}${sw("Tinta 2", "--ink-2")}${sw("Tinta 3", "--ink-3", "texto secundario")}${sw("Línea", "--line")}${sw("Fondo", "--bg")}${sw("Superficie", "--surface")}</div>
          <div><h3>Alertas</h3>${sw("Crítica", "--crit")}${sw("Media", "--warn")}${sw("Baja", "--info")}${sw("Cuidador en camino", "--att")}${sw("Resuelta", "--ok")}${sw("Era normal", "--norm", "el modelo aprende")}</div>
          <div><h3>Estancias</h3>${ROOM_ORDER.map((r) => sw(rooms[r].label, `--room-${r}`))}</div>
        </div>
      </section>

      <section class="doc__sec">
        <h2>Tipografía</h2>
        <div class="sys-type">
          <div><span>Título grande · 33/720 · −3,5 %</span><p style="font-size:33px;font-weight:720;letter-spacing:-.035em">Mis personas</p></div>
          <div><span>Título · 24/700 · −3 %</span><p style="font-size:24px;font-weight:700;letter-spacing:-.03em">Salida de casa fuera de rutina</p></div>
          <div><span>Cuerpo · 14,5/400</span><p style="font-size:14.5px">Son las 10:30 y no se ha levantado ni ha desayunado.</p></div>
          <div><span>Etiqueta · 11/650 · mayúsculas</span><p><span class="sev sev--crit">Crítica</span></p></div>
          <div><span>Cifras · tabulares</span><p class="num" style="font-size:24px;font-weight:680">10:30 · 1 min 50 s · 18,7 %</p></div>
        </div>
        <p class="doc__note">Inter (variable) con alternativas de lectura (a de un piso, l con cola). Una sola familia para todo: parece un producto real, no una presentación.</p>
      </section>

      <section class="doc__sec">
        <h2>Gravedad y estado</h2>
        <p class="doc__note">Nunca solo color: siempre icono y texto. Mismo vocabulario en las cuatro experiencias.</p>
        <div class="sys-row">
          ${Object.values(severities).map((s) => html`<span class="sev sev--${s.cls}">${s.label}</span>`)}
        </div>
        <div class="sys-row">
          ${Object.values(statuses).map((s) => html`<span class="tag tag--${s.cls}">${icon(s.icon)} ${s.label}</span>`)}
          <span class="tag tag--learn">${icon("graduation-cap")} Aprendiendo · día 9/14</span>
        </div>
        <div class="sys-row">
          <span class="cell-now"><i class="light light--red"></i>Crítica</span>
          <span class="cell-now"><i class="light light--amber"></i>Aviso</span>
          <span class="cell-now"><i class="light light--green"></i>Sin novedades</span>
          ${avatar("Carmen Domínguez", "md", "red")} ${avatar("Manuel Ferro", "md")} ${avatar("Laura Varela", "sm")} ${avatar("Brais Novoa", "xs")}
        </div>
      </section>

      <section class="doc__sec">
        <h2>Acciones</h2>
        <div class="sys-row">
          <button class="btn btn--primary">${icon("navigation")} Atender · voy para allá</button>
          <button class="btn btn--norm">${icon("sparkles")} Era normal</button>
          <button class="btn btn--ghost">${icon("arrow-up-right")} Escalar</button>
          <button class="btn btn--ok">${icon("circle-check")} Marcar como resuelta</button>
        </div>
        <p class="doc__note">Una sola acción principal (tinta) por pantalla. «Era normal» tiene su color propio porque enseña al modelo.</p>
      </section>

      <section class="doc__sec sys-2">
        <div>
          <h2>Cinta de ritmo</h2>
          <p class="doc__note">La pieza propia de e-Home. Arriba, lo que ha pasado en las últimas 24 h; debajo, lo habitual. Lo «fuera de casa» va rayado.</p>
          <div class="card">${ritmo(carmen.rhythm, { usual: carmen.usual, labels: true, size: "lg" })}</div>
          <div class="card" style="margin-top:12px">${ritmo(carmen.rhythm, { from: 1440 - 360, size: "sm", ticks: [] })}<span class="doc__note">Versión compacta para listas (últimas 6 h).</span></div>
        </div>
        <div>
          <h2>Plano de la vivienda</h2>
          <p class="doc__note">Estancia actual y recorrido. Sustituye a la cámara: se ve dónde está la persona, no qué hace.</p>
          <div class="card">${floorplan("fuera", { path: ["dormitorio", "pasillo", "cocina", "pasillo", "salon", "pasillo", "entrada", "fuera"] })}</div>
        </div>
      </section>
    </main>`;
  }
}
customElements.define("system-view", SystemView);
