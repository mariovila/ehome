import { html, nothing, svg, type TemplateResult } from "lit";
import { apps, screens, screensOf, story, type AppId, type ScreenDef } from "../data/stories";
import { icon } from "../lib/icon";
import { store } from "../state/store";
import { toast } from "../lib/toast";

export const logoMark = (size = 26): TemplateResult => html`<span class="logo__mark" style="width:${size}px;height:${size}px">
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    ${svg`<path d="M4 10.2 12 4l8 6.2V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>
    <rect x="9.6" y="11.6" width="4.8" height="4.8" rx="1" fill="var(--glow)"/>`}
  </svg>
</span>`;

/** Icono de la app tal como aparece en las notificaciones del sistema. */
export const appIcon = (): TemplateResult => html`<span class="appicon"
  ><svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    ${svg`<path d="M4 10.2 12 4l8 6.2V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>
    <rect x="9.6" y="11.6" width="4.8" height="4.8" rx="1" fill="#ffbe3d"/>`}</svg
></span>`;

export const logo = (sub?: string): TemplateResult => html`<span class="logo">
  ${logoMark()}<span>e-Home${sub ? html`<small class="logo__sub">${sub}</small>` : nothing}</span>
</span>`;

export const storyChip = (id: string, withTitle = false): TemplateResult => {
  const s = story(id);
  return html`<span class="story" title=${s ? `${s.id} · ${s.title}` : id}>${id}${withTitle && s ? html`&nbsp;·&nbsp;${s.title}` : nothing}</span>`;
};

/** Pantalla del prototipo que corresponde a la ruta actual. */
export const currentScreen = (path: string): ScreenDef | undefined =>
  screens.find((s) => s.route === path) ??
  screens
    .filter((s) => path.startsWith(s.route.split("/").slice(0, 2).join("/")))
    .sort((a, b) => b.route.length - a.route.length)[0];

const appTabs: [AppId, string, string][] = [
  ["panel", "Coordinación", "panel/alertas"],
  ["cuidador", "Cuidador", "cuidador/bloqueo"],
  ["coche", "Coche", "coche/aviso"],
  ["familiar", "Familiar", "familiar/bloqueo"],
  ["medico", "Médico", "medico"],
  ["tecnico", "Técnico", "tecnico/hoy"],
];

export const protoBar = (active: string): TemplateResult => html`<header class="pbar">
  <a class="pbar__brand" href="#/">${logoMark(22)}<span>IoThink e-Home</span><em>prototipo v0.6</em></a>
  <nav class="pbar__tabs" aria-label="Experiencias">
    ${appTabs.map(([id, label, route]) => html`<a class=${active === id ? "is-on" : ""} href="#/${route}">${label}</a>`)}
  </nav>
  <nav class="pbar__aux">
    <sim-bar compact></sim-bar>
    <a class=${active === "jornada" ? "is-on" : ""} href="#/jornada" title="Jornada completa: turno de mañana con varias personas, indicadores y recorrido guiado">${icon("calendar-clock")} Jornada</a>
    <a class=${active === "sala" ? "is-on" : ""} href="#/sala" title="Sala de control: todas las apps a la vez">${icon("monitor-play")} Sala</a>
    <a class=${active === "casa" ? "is-on" : ""} href="#/casa">${icon("house")} Casa</a>
    <a class=${active === "tablero" ? "is-on" : ""} href="#/tablero/panel">${icon("layout-grid")} Tablero</a>
    <a class=${active === "historias" ? "is-on" : ""} href="#/historias">${icon("list-checks")} Historias</a>
    <a class=${active === "sistema" ? "is-on" : ""} href="#/sistema">${icon("swatch-book")} Sistema</a>
    <button
      type="button"
      title="Volver a los datos iniciales de la demo"
      @click=${() => {
        store.reset();
        toast("Datos de la demo reiniciados", document.body);
      }}
    >
      ${icon("rotate-ccw")}
    </button>
  </nav>
</header>`;

/* ------------------------------------------------------------------ */
/* Marco de teléfono                                                     */
/* ------------------------------------------------------------------ */

const iosStatus = (time: string, dark: boolean) => html`<div class="sbar${dark ? " sbar--dark" : ""}">
  <span class="sbar__time">${time}</span>
  <span class="sbar__island"></span>
  <span class="sbar__icons">
    <svg viewBox="0 0 18 12" aria-hidden="true">${svg`<rect x="0" y="8" width="3" height="4" rx=".8"/><rect x="5" y="5.5" width="3" height="6.5" rx=".8"/><rect x="10" y="3" width="3" height="9" rx=".8"/><rect x="15" y="0" width="3" height="12" rx=".8"/>`}</svg>
    <svg viewBox="0 0 16 12" aria-hidden="true">${svg`<path d="M8 2.2c2.3 0 4.4.9 6 2.4l1.1-1.2A10.2 10.2 0 0 0 8 .6 10.2 10.2 0 0 0 .9 3.4L2 4.6a8.6 8.6 0 0 1 6-2.4Zm0 3.3c1.4 0 2.7.5 3.7 1.4l1.1-1.2A7 7 0 0 0 8 3.9a7 7 0 0 0-4.8 1.8l1.1 1.2c1-.9 2.3-1.4 3.7-1.4Zm0 3.3c-.6 0-1.2.2-1.6.6L8 11.2l1.6-1.8c-.4-.4-1-.6-1.6-.6Z"/>`}</svg>
    <span class="sbar__batt"><i></i></span>
  </span>
</div>`;

const androidStatus = (time: string, dark: boolean) => html`<div class="sbar sbar--android${dark ? " sbar--dark" : ""}">
  <span class="sbar__time">${time}</span>
  <span class="sbar__punch"></span>
  <span class="sbar__icons">${icon("wifi")}${icon("signal")}${icon("battery-medium")}</span>
</div>`;

export const phone = (
  content: TemplateResult,
  opts: { time: string; os?: "ios" | "android"; dark?: boolean; bare?: boolean; wallpaper?: boolean } = { time: "09:41" },
): TemplateResult => html`<div class="phone phone--${opts.os ?? "ios"}">
  <div class="phone__screen${opts.dark ? " is-dark" : ""}${opts.wallpaper ? " has-wall" : ""}">
    ${opts.os === "android" ? androidStatus(opts.time, !!opts.dark) : iosStatus(opts.time, !!opts.dark)}
    <div class="phone__body">${content}</div>
    <div class="phone__home${opts.dark ? " is-light" : ""}"></div>
  </div>
</div>`;

/** Pantalla del coche (Android Auto / CarPlay): panorámica, oscura y sin texto libre. */
export const carScreen = (content: TemplateResult): TemplateResult => html`<div class="carframe">
  <div class="carframe__screen">${content}</div>
  <span class="carframe__label">${icon("car-front")} Pantalla del coche · Android Auto / Apple CarPlay</span>
</div>`;

/* ------------------------------------------------------------------ */
/* Escenario de una app móvil: lista de pantallas · teléfono · contexto   */
/* ------------------------------------------------------------------ */

export const stage = (app: AppId, path: string, device: TemplateResult): TemplateResult => {
  const list = screensOf(app);
  const cur = currentScreen(path);
  const meta = apps[app];
  return html`<div class="stage${app === "coche" ? " stage--car" : ""}">
    <aside class="stage__flow">
      <div class="stage__eyebrow">${meta.name}</div>
      <p class="stage__who">${meta.who}</p>
      <ol class="flow">
        ${list.map(
          (s, i) => html`<li>
            <a class="flow__item${cur?.id === s.id ? " is-on" : ""}" href="#/${s.route}">
              <span class="flow__n">${String(i + 1).padStart(2, "0")}</span>
              <span class="flow__t">${s.title}</span>
            </a>
          </li>`,
        )}
      </ol>
      <a class="stage__board" href="#/tablero/${app}">${icon("layout-grid")} Ver todas las pantallas</a>
    </aside>

    <main class="stage__device">${device}</main>

    <aside class="stage__info">
      ${cur
        ? html`<div class="stage__eyebrow">Pantalla ${String(list.indexOf(cur) + 1).padStart(2, "0")} de ${String(list.length).padStart(2, "0")}</div>
            <h2 class="stage__title">${cur.title}</h2>
            <p class="stage__desc">${cur.desc}</p>
            <div class="stage__eyebrow">Historias de usuario</div>
            <ul class="stage__stories">
              ${cur.stories.map((id) => {
                const s = story(id);
                return html`<li>${storyChip(id)}<span>${s?.title}</span></li>`;
              })}
            </ul>`
        : nothing}
      <div class="stage__scene">
        <div class="stage__eyebrow">Escenario</div>
        <p>${meta.scenario}</p>
      </div>
    </aside>
  </div>`;
};
