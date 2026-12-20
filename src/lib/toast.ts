let el: HTMLDivElement | null = null;
let timer: number | undefined;

/** Aviso breve. Dentro de un móvil del prototipo aparece en su pantalla. */
export const toast = (message: string, host?: Element | null): void => {
  if (!el) {
    el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
  }
  const target = host ?? document.querySelector(".phone__screen") ?? document.body;
  if (el.parentElement !== target) target.appendChild(el);
  el.textContent = message;
  el.classList.remove("is-on");
  void el.offsetWidth;
  el.classList.add("is-on");
  window.clearTimeout(timer);
  timer = window.setTimeout(() => el?.classList.remove("is-on"), 3200);
};
