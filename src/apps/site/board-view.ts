import { html, nothing } from "lit";
import { View } from "../../lib/base";
import { icon } from "../../lib/icon";
import { apps, screensOf, story, type AppId } from "../../data/stories";
import { carApp, mobileApp } from "../../app-root";
import { storyChip } from "../shell";

/** Tablero tipo Figma: todas las pantallas de una experiencia a la vez (útil para exportar a PDF). */
export class BoardView extends View {
  static properties = { app: {} };
  app: AppId = "panel";

  render() {
    const list = screensOf(this.app);
    const meta = apps[this.app];
    const tabs: [AppId, string][] = [
      ["panel", "Coordinación"],
      ["cuidador", "Cuidador"],
      ["coche", "Coche"],
      ["familiar", "Familiar"],
      ["medico", "Médico"],
      ["tecnico", "Técnico"],
    ];
    const web = this.app === "panel" || this.app === "medico";
    return html`<main class="board">
      <header class="board__h">
        <div>
          <span class="stage__eyebrow">Tablero de pantallas</span>
          <h1>${meta.name}</h1>
          <p>${meta.who} · ${meta.scenario}</p>
        </div>
        <nav class="tabs">${tabs.map(([id, l]) => html`<a class="tabs__a ${id === this.app ? "is-on" : ""}" href="#/tablero/${id}">${l}</a>`)}</nav>
      </header>
      <div class="board__grid ${web ? "board__grid--web" : this.app === "coche" ? "board__grid--car" : ""}">
        ${list.map(
          (s, i) => html`<figure class="board__item">
            <div class="board__frame">
              ${web
                ? html`<div class="browser">
                    <div class="browser__bar"><i></i><i></i><i></i><span>app.ehome.es/${s.route}</span></div>
                    <div class="browser__vp">${this.app === "panel" ? html`<panel-app .path=${s.route.split("/").slice(1)}></panel-app>` : html`<doctor-app .path=${s.route.split("/").slice(1)}></doctor-app>`}</div>
                  </div>`
                : this.app === "coche"
                  ? carApp(s.route.split("/").slice(1))
                  : mobileApp(this.app as "cuidador" | "familiar" | "tecnico", s.route.split("/").slice(1))}
            </div>
            <figcaption>
              <a href="#/${s.route}"><span class="num">${String(i + 1).padStart(2, "0")}</span> ${s.title} ${icon("arrow-up-right")}</a>
              <p>${s.desc}</p>
              <div class="board__us">${s.stories.map((id) => (story(id) ? storyChip(id) : nothing))}</div>
            </figcaption>
          </figure>`,
        )}
      </div>
    </main>`;
  }
}
customElements.define("board-view", BoardView);
