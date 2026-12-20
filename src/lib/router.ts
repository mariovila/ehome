export interface Route {
  segments: string[];
  path: string;
}

export const parseRoute = (): Route => {
  // ?r=ruta permite abrir una pantalla cuando el hash lo usa otra herramienta (captura a Figma).
  const h = window.location.hash;
  const fromQuery = new URLSearchParams(window.location.search).get("r") ?? "";
  const raw = h.startsWith("#/") ? h.slice(2).split("?")[0] : fromQuery;
  const segments = raw.split("/").filter(Boolean).map(decodeURIComponent);
  return { segments, path: segments.join("/") };
};

/**
 * Si una vista contiene varias apps a la vez (la sala de control), intercepta la
 * navegación para mover solo el panel correspondiente. Devuelve true si la ha
 * gestionado.
 */
let hook: ((path: string) => boolean) | null = null;
export const setNavHook = (fn: ((path: string) => boolean) | null): void => {
  hook = fn;
};

export const go = (path: string): void => {
  const clean = path.replace(/^#?\/?/, "");
  if (hook?.(clean)) return;
  if (parseRoute().path === clean) return;
  window.location.hash = `#/${clean}`;
};

export const onRoute = (fn: () => void): (() => void) => {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
};
