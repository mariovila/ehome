import { html, svg, type TemplateResult } from "lit";

/** Icono del sprite (Lucide, ISC). Genera el sprite con `npm run icons`. */
export const icon = (name: string, cls = ""): TemplateResult =>
  html`<svg class="ic ${cls}" aria-hidden="true">${svg`<use href="#i-${name}"></use>`}</svg>`;
