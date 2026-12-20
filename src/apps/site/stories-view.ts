import { html } from "lit";
import { View } from "../../lib/base";
import { epics, screens, stories, apps } from "../../data/stories";
import { criteria } from "../../data/criteria";
import { icon } from "../../lib/icon";

/** Matriz de trazabilidad: historia de usuario → pantallas que la resuelven. */
export class StoriesView extends View {
  render() {
    const byStory = (id: string) => screens.filter((s) => s.stories.includes(id));
    const covered = stories.filter((s) => byStory(s.id).length).length;
    const points = stories.reduce((a, s) => a + s.points, 0);
    return html`<main class="doc">
      <header class="doc__h">
        <span class="stage__eyebrow">Trazabilidad</span>
        <h1>Historias de usuario → pantallas</h1>
        <p>${covered} de ${stories.length} historias del backlog de Taiga (${points} puntos) tienen al menos una pantalla en el prototipo.</p>
      </header>
      ${epics.map((e) => {
        const list = stories.filter((s) => s.epic === e.id);
        return html`<section class="doc__sec">
          <h2>${e.name} <em>${list.reduce((a, s) => a + s.points, 0)} pts</em></h2>
          <table class="tbl trace">
            <thead>
              <tr><th style="width:70px">Taiga</th><th>Historia</th><th style="width:140px">Rol</th><th style="width:90px">MVP</th><th style="width:50px">Pts</th><th>Pantallas</th></tr>
            </thead>
            <tbody>
              ${list.map(
                (s) => html`<tr>
                  <td><span class="story">${s.id}</span></td>
                  <td><b>${s.title}</b></td>
                  <td class="muted">${s.role}</td>
                  <td>${s.mvp ? html`<span class="tag tag--crit">MVP</span>` : html`<span class="tag tag--line">—</span>`}</td>
                  <td class="num">${s.points}</td>
                  <td>
                    <div class="trace__scr">
                      ${byStory(s.id).map((sc) => html`<a href="#/${sc.route}"><em>${apps[sc.app].name.replace("App del ", "").replace("Panel de coordinación", "Coordinación")}</em>${sc.title}</a>`)}
                    </div>
                  </td>
                </tr>`,
              )}
            </tbody>
          </table>
        </section>`;
      })}
      <section class="doc__sec" id="criterios">
        <h2>Criterios de aceptación · dónde se demuestran <em>${Object.values(criteria).flat().filter((c) => c.status === "ok").length} de ${Object.values(criteria).flat().length} demostrables</em></h2>
        <p class="muted">Los enlaces «Demo» cargan el escenario y saltan hasta justo antes del momento clave (velocidad ×60). Los que dicen «sin actores» desactivan a coordinación y cuidadores automáticos para que lo hagas tú.</p>
        <div class="crit">
          ${stories.map(
            (s) => html`<article class="crit__story">
              <h3><span class="story">${s.id}</span> ${s.title}</h3>
              <ol>
                ${(criteria[s.id] ?? []).map(
                  (c) => html`<li class="crit__i crit__i--${c.status}">
                    <span class="crit__ic">${icon(c.status === "ok" ? "circle-check" : "circle-dashed")}</span>
                    <div>
                      <b>${c.text}</b>
                      <small>${c.where}${c.note ? html` · <em>${c.note}</em>` : ""}</small>
                    </div>
                    <a class="btn btn--ghost btn--sm" href=${c.demo}>${icon("play")} Demo${c.demo.includes("auto=0") ? " (sin actores)" : ""}</a>
                  </li>`,
                )}
              </ol>
            </article>`,
          )}
        </div>
      </section>
    </main>`;
  }
}
customElements.define("stories-view", StoriesView);
