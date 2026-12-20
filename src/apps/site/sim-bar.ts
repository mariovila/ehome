import { html, LitElement, nothing } from "lit";
import { icon } from "../../lib/icon";
import { SPEEDS, sim, simClockLabel } from "../../sim/engine";
import { scenarios } from "../../sim/scenarios";

/**
 * Controles de la simulación: escenario, reloj, velocidad, saltos y actores
 * automáticos. `compact` es la versión de la barra superior del prototipo.
 */
export class SimBar extends LitElement {
  static properties = { compact: { type: Boolean } };
  compact = false;
  private off?: () => void;
  private choice = scenarios[0].id;

  createRenderRoot(): HTMLElement {
    return this;
  }
  connectedCallback(): void {
    super.connectedCallback();
    this.off = sim.subscribe(() => this.requestUpdate());
  }
  disconnectedCallback(): void {
    this.off?.();
    super.disconnectedCallback();
  }

  render() {
    const c = sim.clock;
    const sc = sim.scenario;
    const { time, day } = simClockLabel();

    if (this.compact) {
      if (!c.active) return nothing;
      return html`<span class="simmini" title=${sc?.title ?? ""}>
        <button type="button" class="simmini__play" @click=${() => sim.play()} aria-label=${c.playing ? "Pausar" : "Reanudar"}>
          ${icon(c.playing ? "pause" : "play")}
        </button>
        <span class="simmini__t num">${time}</span><em>×${c.speed}</em>
      </span>`;
    }

    if (!c.active)
      return html`<div class="simbar simbar--off">
        <span class="simbar__k">${icon("flask-conical")} Simulación</span>
        <label class="simbar__sel">
          <select .value=${this.choice} @change=${(e: Event) => (this.choice = (e.target as HTMLSelectElement).value)}>
            ${scenarios.map((s) => html`<option value=${s.id} ?selected=${s.id === this.choice}>${s.title} · ${s.start}</option>`)}
          </select>
        </label>
        <button type="button" class="btn btn--primary btn--sm" @click=${() => sim.load(this.choice)}>${icon("play")} Cargar escenario</button>
        <span class="simbar__hint">Ahora ves el storyboard con la hora congelada (10:32).</span>
      </div>`;

    return html`<div class="simbar">
      <span class="simbar__k">${icon("flask-conical")} ${sc?.title ?? "Simulación"}</span>
      <span class="simbar__clock"><b class="num">${time}</b><small>${day}</small></span>
      <button type="button" class="simbar__btn simbar__btn--play${c.playing ? " is-on" : ""}" @click=${() => sim.play()}>
        ${icon(c.playing ? "pause" : "play")} ${c.playing ? "Pausar" : "Reproducir"}
      </button>
      <span class="simbar__group" role="group" aria-label="Velocidad">
        ${SPEEDS.map(
          (v) => html`<button type="button" class="simbar__seg${c.speed === v ? " is-on" : ""}" @click=${() => sim.setSpeed(v)} title=${`1 s real = ${v === 1 ? "1 s" : v < 60 ? `${v} s` : `${v / 60} min`} simulado`}>×${v}</button>`,
        )}
      </span>
      <span class="simbar__group" role="group" aria-label="Saltar">
        <button type="button" class="simbar__seg" @click=${() => sim.jump(1)}>+1 min</button>
        <button type="button" class="simbar__seg" @click=${() => sim.jump(10)}>+10 min</button>
        <button type="button" class="simbar__seg" @click=${() => sim.jump(60)}>+1 h</button>
      </span>
      <label class="simbar__auto" title="El coordinador y el cuidador actúan solos según el escenario. Desactívalo para hacerlo tú desde las apps.">
        <input type="checkbox" .checked=${c.auto} @change=${(e: Event) => sim.setAuto((e.target as HTMLInputElement).checked)} />
        Actores automáticos
      </label>
      <span class="simbar__end">
        <label class="simbar__sel">
          <select @change=${(e: Event) => sim.load((e.target as HTMLSelectElement).value)}>
            ${scenarios.map((s) => html`<option value=${s.id} ?selected=${s.id === sc?.id}>${s.title}</option>`)}
          </select>
        </label>
        <button type="button" class="simbar__btn" @click=${() => sim.restart()} title="Volver al inicio del escenario">${icon("rotate-ccw")}</button>
        <button type="button" class="simbar__btn" @click=${() => sim.stop()} title="Salir de la simulación y volver al storyboard">${icon("square")} Salir</button>
      </span>
    </div>`;
  }
}

customElements.define("sim-bar", SimBar);
