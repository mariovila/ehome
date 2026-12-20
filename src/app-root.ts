import { html, LitElement } from "lit";
import { onRoute, parseRoute, type Route } from "./lib/router";
import { apps, type AppId } from "./data/stories";
import { carScreen, phone, protoBar, stage } from "./apps/shell";
import { NOW_LABEL } from "./lib/clock";
import { simFlags } from "./sim/flags";

/** Pantalla del coche lista para el marco panorámico. */
export const carApp = (segments: string[]) => carScreen(html`<car-app .path=${segments}></car-app>`);

/** Pantalla móvil de una app, lista para meterla en un marco de teléfono. */
export const mobileApp = (app: "cuidador" | "familiar" | "tecnico", segments: string[]) => {
  const first = segments[0];
  const lock = first === "bloqueo";
  const os = app === "tecnico" ? "android" : "ios";
  const content =
    app === "cuidador"
      ? html`<caregiver-app .path=${segments}></caregiver-app>`
      : app === "familiar"
        ? html`<family-app .path=${segments}></family-app>`
        : html`<technician-app .path=${segments}></technician-app>`;
  const dark = lock || (app === "tecnico" && first === "escanear");
  // Cada pantalla del storyboard ocurre a su hora.
  const at: Record<string, string> = { "cuidador/cierre": "11:14", "familiar/aviso": "10:34", "familiar/confirmacion": "11:16" };
  return phone(content, { time: simFlags.active ? NOW_LABEL : (at[`${app}/${first}`] ?? apps[app].time), os, dark, wallpaper: lock });
};

export class AppRoot extends LitElement {
  private route: Route = parseRoute();
  private off?: () => void;

  createRenderRoot(): HTMLElement {
    return this;
  }

  connectedCallback(): void {
    super.connectedCallback();
    if (!window.location.hash) window.history.replaceState(null, "", "#/");
    this.off = onRoute(() => {
      const prevApp = this.route.segments[0];
      this.route = parseRoute();
      this.requestUpdate();
      if (prevApp !== this.route.segments[0]) window.scrollTo(0, 0);
      this.updateComplete.then(() => this.querySelector(".m__scroll")?.scrollTo(0, 0));
    });
  }

  disconnectedCallback(): void {
    this.off?.();
    super.disconnectedCallback();
  }

  render() {
    const [first = "", ...rest] = this.route.segments;
    switch (first) {
      case "cuidador":
      case "familiar":
      case "tecnico": {
        const defaults = { cuidador: "bloqueo", familiar: "bloqueo", tecnico: "hoy" } as const;
        const segs = rest.length ? rest : [defaults[first]];
        return html`${protoBar(first)}${stage(first, [first, ...segs].join("/"), mobileApp(first, segs))}`;
      }
      case "coche": {
        const segs = rest.length ? rest : ["aviso"];
        return html`${protoBar("coche")}${stage("coche", ["coche", ...segs].join("/"), carApp(segs))}`;
      }
      case "panel":
        return html`${protoBar("panel")}<panel-app .path=${rest}></panel-app>`;
      case "medico":
        return html`${protoBar("medico")}<doctor-app .path=${rest}></doctor-app>`;
      case "tablero":
        return html`${protoBar("tablero")}<board-view .app=${(rest[0] as AppId) ?? "panel"}></board-view>`;
      case "historias":
        return html`${protoBar("historias")}<stories-view></stories-view>`;
      case "sistema":
        return html`${protoBar("sistema")}<system-view></system-view>`;
      case "sala":
        return html`${protoBar("sala")}<control-view></control-view>`;
      case "jornada":
        return html`<control-view jornada></control-view>`;
      case "casa":
        return html`${protoBar("casa")}<house-view></house-view>`;
      default:
        return html`${protoBar("")}<home-view></home-view>`;
    }
  }
}

customElements.define("app-root", AppRoot);
