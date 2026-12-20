import { LitElement } from "lit";
import { store } from "../state/store";

/** Light DOM + repintado automático cuando cambia el store. */
export class View extends LitElement {
  private off?: () => void;

  createRenderRoot(): HTMLElement {
    return this;
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.off = store.subscribe(() => this.requestUpdate());
  }

  disconnectedCallback(): void {
    this.off?.();
    super.disconnectedCallback();
  }
}
