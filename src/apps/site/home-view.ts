import { html } from "lit";
import { View } from "../../lib/base";
import { icon } from "../../lib/icon";
import { apps, screens, screensOf, stories, type AppId } from "../../data/stories";
import { mobileApp } from "../../app-root";
import { STORY_ALERT } from "../../state/store";
import { store } from "../../state/store";
import { ritmo, roomLegend } from "../../ui/viz";

/** Las seis viñetas del storyboard, cada una con su pantalla. */
const journey = [
  { n: "01", t: "10:30, Carmen no se ha levantado", d: "Los sensores de presencia y de la nevera detectan que no se ha levantado ni ha desayunado, cuando suele hacerlo a las 08:30.", to: "cuidador/persona/r-carmen", who: "Carmen · sensores" },
  { n: "02", t: "La IA avisa a la central", d: "Compara con su rutina, clasifica la anomalía como media y avisa a Rubén. Marta, su hija, recibe un aviso informativo.", to: "familiar/bloqueo", who: "IA · familia" },
  { n: "03", t: "Rubén decide desde el panel", d: "La llama, no contesta, y adelanta su visita de la tarde enviando a Laura, la cuidadora más cercana.", to: "panel/escalar/AL-3107", who: "Coordinación" },
  { n: "04", t: "Laura llega sabiendo qué ha pasado", d: "Acepta desde el coche, escucha el contexto de camino y al llegar revisa la noche inquieta. Era una bajada de tensión leve.", to: "coche/aviso", who: "Cuidadora" },
  { n: "05", t: "Confirmación a la familia e informe médico", d: "Marta recibe la confirmación. Días después, el Dr. Gómez revisa el informe mensual y ajusta la medicación.", to: "medico/informe/r-carmen", who: "Familia · médico" },
  { n: "06", t: "Caso cerrado", d: "La visita queda en el historial de Carmen y su rutina incorpora la semana. Sigue viviendo sola en su casa.", to: "familiar/confirmacion/AL-3107", who: "Final" },
];

export class HomeView extends View {
  render() {
    const carmen = store.resident("r-carmen")!;
    const covered = new Set(screens.flatMap((s) => s.stories));
    const order: AppId[] = ["panel", "cuidador", "coche", "familiar", "medico", "tecnico"];
    const icons: Record<AppId, string> = { panel: "monitor", cuidador: "smartphone", coche: "car-front", familiar: "heart-handshake", medico: "stethoscope", tecnico: "wrench" };
    return html`<main class="home">
      <section class="hero">
        <div class="hero__txt">
          <span class="hero__k">IoThink e-Home · prototipo de producto</span>
          <h1>Monitorización de rutinas para la ayuda a domicilio</h1>
          <p>
            Sensores de presencia y de apertura en casa de personas mayores que viven solas. e-Home aprende la rutina de cada persona y, cuando algo no cuadra,
            avisa a la central del servicio de ayuda a domicilio. La central llama o envía al cuidador más cercano. No usa cámaras ni micrófonos.
          </p>
          <div class="hero__cta">
            <a class="btn btn--primary" href="#/jornada">${icon("calendar-clock")} Simular una jornada</a>
            <a class="btn btn--ghost" href="#/panel/alertas">${icon("play")} Recorrer el storyboard</a>
            <a class="btn btn--ghost" href="#/tablero/panel">${icon("layout-grid")} Ver todas las pantallas</a>
          </div>
          <dl class="hero__stats">
            <div><dt>Experiencias</dt><dd>${order.length}</dd></div>
            <div><dt>Pantallas</dt><dd>${screens.length}</dd></div>
            <div><dt>Historias cubiertas</dt><dd>${covered.size}/${stories.length}</dd></div>
          </dl>
        </div>
        <div class="hero__vis">
          <div class="hero__phone">${mobileApp("cuidador", ["alerta", STORY_ALERT])}</div>
          <div class="hero__card">
            <div class="hero__card-h"><b>El ritmo de Carmen</b><span>últimas 24 h frente a lo habitual</span></div>
            ${ritmo(carmen.rhythm, { usual: carmen.usual, labels: true, size: "lg" })}
            ${roomLegend(["dormitorio", "bano", "cocina", "salon", "pasillo", "fuera"])}
          </div>
        </div>
      </section>

      <section class="home__sec">
        <div class="home__h">
          <h2>El storyboard, en pantallas</h2>
          <p>Las seis viñetas del storyboard, recorridas en el prototipo. Cada paso abre la pantalla correspondiente.</p>
        </div>
        <ol class="journey">
          ${journey.map(
            (j) => html`<li>
              <a href="#/${j.to}">
                <span class="journey__n">${j.n}</span>
                <b>${j.t}</b>
                <p>${j.d}</p>
                <span class="journey__who">${j.who} ${icon("arrow-right")}</span>
              </a>
            </li>`,
          )}
        </ol>
      </section>

      <section class="home__sec">
        <div class="home__h">
          <h2>Las aplicaciones</h2>
          <p>Una para cada perfil: coordinación, cuidadores, familia, médico y técnicos.</p>
        </div>
        <div class="apps">
          ${order.map((id) => {
            const a = apps[id];
            const list = screensOf(id);
            const us = new Set(list.flatMap((s) => s.stories));
            return html`<a class="appcard" href="#/${list[0].route}">
              <span class="appcard__ic">${icon(icons[id])}</span>
              <b>${a.name}</b>
              <span class="appcard__who">${a.who}</span>
              <span class="appcard__meta">${a.device} · ${list.length} pantallas · ${us.size} historias</span>
              <span class="appcard__go">Abrir ${icon("arrow-right")}</span>
            </a>`;
          })}
        </div>
      </section>

      <section class="home__sec home__principles">
        <div class="home__h"><h2>Decisiones de diseño</h2></div>
        <div class="princ">
          <div>${icon("shield-check")}<b>Cada alerta explica por qué</b><p>Cada alerta muestra las fuentes que la confirman (mínimo dos) y lo que se esperaba según la rutina.</p></div>
          <div>${icon("headset")}<b>Primero, la central</b><p>La alerta llega al coordinador. Si una llamada basta, no se mueve a nadie; si no, va el cuidador más cercano con el contexto.</p></div>
          <div>${icon("palette")}<b>Las estancias tienen color</b><p>La cinta de ritmo compara el día con lo habitual en la app, el panel y el historial.</p></div>
          <div>${icon("eye-off")}<b>Cada rol ve lo que necesita</b><p>La familia recibe un estado sencillo, el cuidador el contexto de su visita y el médico un informe mensual.</p></div>
        </div>
      </section>

      <footer class="home__foot">
        Innovación y Emprendimiento en IoT · Equipo 2 · Curso 2026-27. Todas las personas, direcciones y empresas son ficticias.
        <a href="#/historias">Matriz de historias de usuario ${icon("arrow-right")}</a>
      </footer>
    </main>`;
  }
}
customElements.define("home-view", HomeView);
