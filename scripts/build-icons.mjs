// Genera public/icons.js con los iconos de Lucide (ISC) que usa el código.
// Uso: npm run icons
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const src = join(root, "src");
const iconsDir = join(root, "node_modules/lucide-static/icons");

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const names = new Set();
for (const file of walk(src).filter((f) => f.endsWith(".ts"))) {
  const code = readFileSync(file, "utf8");
  // Cualquier literal que coincida con un icono de Lucide (cubre ternarios y tablas).
  for (const m of code.matchAll(/"([a-z][a-z0-9-]+)"/g)) if (existsSync(join(iconsDir, `${m[1]}.svg`))) names.add(m[1]);
}
const out = {};
const missing = [];
// Comprobamos los nombres usados directamente en icon("…") para avisar de erratas.
for (const file of walk(src).filter((f) => f.endsWith(".ts")))
  for (const m of readFileSync(file, "utf8").matchAll(/icon\(\s*"([a-z0-9-]+)"/g)) if (!existsSync(join(iconsDir, `${m[1]}.svg`))) missing.push(m[1]);
for (const n of [...names].sort()) {
  const p = join(iconsDir, `${n}.svg`);
  const svg = readFileSync(p, "utf8");
  out[n] = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/\s+/g, " ").trim();
}
const js = `// Lucide icons (ISC). Generado por scripts/build-icons.mjs — no editar a mano.
(function () {
  const ICONS = ${JSON.stringify(out)};
  const s = Object.entries(ICONS).map(([k, v]) => '<symbol id="i-' + k + '" viewBox="0 0 24 24">' + v + "</symbol>").join("");
  const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  el.innerHTML = s;
  (document.body || document.documentElement).prepend(el);
})();
`;
writeFileSync(join(root, "public/icons.js"), js);
console.log(`${Object.keys(out).length} iconos escritos en public/icons.js`);
if (missing.length) {
  console.error(`Iconos que no existen en Lucide: ${missing.join(", ")}`);
  process.exitCode = 1;
}
