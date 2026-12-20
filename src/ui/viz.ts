import { html, nothing, svg, type TemplateResult } from "lit";
import type { Person, Resident, RhythmStep, RoomId } from "../data/types";
import { fromMin, NOW_LABEL, toMin } from "../lib/clock";
import { hue, initials, rooms } from "../lib/labels";
import { icon } from "../lib/icon";

/* ------------------------------------------------------------------ */
/* Avatar                                                                */
/* ------------------------------------------------------------------ */

export const avatar = (name: string, size: "xs" | "sm" | "md" | "lg" = "md", ring?: string): TemplateResult => {
  const h = hue(name);
  return html`<i class="av av--${size}${ring ? ` av--ring-${ring}` : ""}" style="--h:${h}" aria-hidden="true">${initials(name)}</i>`;
};

/* ------------------------------------------------------------------ */
/* Ritmo: estancias a lo largo de las últimas 24 h                       */
/* ------------------------------------------------------------------ */

/** La ventana de 24 h acaba en la hora actual (en vivo durante la simulación). */
const windowStart = (): string => NOW_LABEL;
const DAY = 1440;

export interface Segment {
  room: RoomId;
  from: number;
  to: number;
}

const offset = (t: string) => (toMin(t) - toMin(windowStart()) + DAY) % DAY;

export const segments = (steps: RhythmStep[], end = DAY): Segment[] => {
  const sorted = steps.map(([t, room]) => ({ room, from: offset(t) })).sort((a, b) => a.from - b.from);
  const out: Segment[] = [];
  sorted.forEach((s, i) => {
    const to = i < sorted.length - 1 ? sorted[i + 1].from : end;
    if (to > s.from) {
      const prev = out[out.length - 1];
      if (prev && prev.room === s.room) prev.to = to;
      else out.push({ room: s.room, from: s.from, to });
    }
  });
  return out;
};

export const clockAt = (off: number): string => fromMin(toMin(windowStart()) + off);

const band = (segs: Segment[], from: number, to: number, cls = "") => {
  const span = to - from;
  return html`<div class="ritmo__band ${cls}">
    ${segs
      .filter((s) => s.to > from && s.from < to)
      .map((s) => {
        const a = Math.max(s.from, from);
        const b = Math.min(s.to, to);
        return html`<span
          class="ritmo__seg ritmo__seg--${s.room}"
          style="left:${((a - from) / span) * 100}%;width:${((b - a) / span) * 100}%"
          title="${rooms[s.room].label} · ${clockAt(s.from)}–${clockAt(s.to)}"
        ></span>`;
      })}
  </div>`;
};

/**
 * Cinta de ritmo. `from`/`to` en minutos desde el inicio de la ventana (hace 24 h).
 * Con `usual` dibuja debajo la rutina aprendida para compararla.
 */
export const ritmo = (
  steps: RhythmStep[],
  opts: { from?: number; to?: number; usual?: RhythmStep[]; ticks?: number[]; labels?: boolean; now?: boolean; size?: "sm" | "md" | "lg" } = {},
): TemplateResult => {
  const from = opts.from ?? 0;
  const to = opts.to ?? DAY;
  const span = to - from;
  const segs = segments(steps);
  const usualSegs = opts.usual?.length ? segments(opts.usual) : null;
  const ticks = opts.ticks ?? [0, 6, 12, 18].map((h) => (h * 60 - toMin(windowStart()) + DAY) % DAY).filter((o) => o >= from && o <= to);
  const empty = steps.length === 0;

  return html`<div class="ritmo ritmo--${opts.size ?? "md"}${empty ? " ritmo--empty" : ""}">
    ${opts.labels && usualSegs ? html`<span class="ritmo__lab">Hoy</span>` : nothing}
    ${empty ? html`<div class="ritmo__band ritmo__band--empty"><span>Sin datos todavía</span></div>` : band(segs, from, to)}
    ${usualSegs
      ? html`${opts.labels ? html`<span class="ritmo__lab">Habitual</span>` : nothing}${band(usualSegs, from, to, "ritmo__band--usual")}`
      : nothing}
    ${opts.now !== false && to === DAY ? html`<span class="ritmo__now" style="left:100%"></span>` : nothing}
    ${ticks.length
      ? html`<div class="ritmo__ticks">
          ${ticks.map((o) => html`<span style="left:${((o - from) / span) * 100}%">${clockAt(o).slice(0, 2)}h</span>`)}
        </div>`
      : nothing}
  </div>`;
};

export const roomLegend = (only?: RoomId[]): TemplateResult => html`<div class="legend">
  ${(only ?? (Object.keys(rooms) as RoomId[])).map(
    (r) => html`<span class="legend__item"><i class="legend__sw ritmo__seg--${r}"></i>${rooms[r].label}</span>`,
  )}
</div>`;

/* ------------------------------------------------------------------ */
/* Plano de la vivienda                                                  */
/* ------------------------------------------------------------------ */

const PLAN: Record<Exclude<RoomId, "fuera">, { x: number; y: number; w: number; h: number; c: [number, number] }> = {
  salon: { x: 70, y: 0, w: 110, h: 104, c: [125, 52] },
  cocina: { x: 180, y: 0, w: 70, h: 104, c: [215, 52] },
  dormitorio: { x: 250, y: 0, w: 100, h: 104, c: [300, 52] },
  pasillo: { x: 70, y: 104, w: 280, h: 34, c: [210, 121] },
  entrada: { x: 0, y: 104, w: 70, h: 76, c: [35, 142] },
  bano: { x: 260, y: 138, w: 90, h: 62, c: [305, 169] },
};
const OUTSIDE: [number, number] = [-28, 170];

export const floorplan = (
  current: RoomId,
  opts: { path?: RoomId[]; dim?: boolean; label?: boolean; onRoom?: (room: RoomId) => void; quiet?: RoomId[] } = {},
): TemplateResult => {
  const path = opts.path ?? [];
  const pts = path.map((r) => (r === "fuera" ? OUTSIDE : PLAN[r].c));
  // Desplazamos ligeramente los puntos repetidos para que el recorrido se lea.
  const seen = new Map<string, number>();
  const jittered = pts.map(([x, y]) => {
    const k = `${x},${y}`;
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    return [x + ((n % 3) - 1) * 9, y + (Math.floor(n / 3) - 0.3) * 9 + (n ? 6 : 0)] as [number, number];
  });

  return html`<svg class="plan${opts.dim ? " plan--dim" : ""}" viewBox="-46 -8 404 216" role="img" aria-label="Plano de la vivienda">
    ${svg`
      <defs>
        <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--line)" stroke-width="2"/>
        </pattern>
      </defs>
      <rect x="70" y="138" width="190" height="62" fill="url(#hatch)" opacity=".6"/>
      ${(Object.entries(PLAN) as [RoomId, (typeof PLAN)["salon"]][]).map(
        ([id, r]) => svg`<g
          class="plan__room${current === id ? " is-here" : ""}${opts.onRoom ? " is-click" : ""}${opts.quiet?.includes(id) ? " is-quiet" : ""}"
          style="--rc:${rooms[id].color}"
          @click=${opts.onRoom ? () => opts.onRoom!(id) : null}
        >
          <rect x=${r.x} y=${r.y} width=${r.w} height=${r.h} rx="2"/>
          ${opts.label !== false ? svg`<text x=${r.x + 8} y=${r.y + 16}>${rooms[id].label}</text>` : null}
        </g>`,
      )}
      <path class="plan__walls" d="M0 104 H70 V0 H350 V200 H260 M260 138 V200 M70 138 H260 M0 104 V180 H70 V138 M180 0 V104 M250 0 V104 M260 138 H350"/>
      <path class="plan__door" d="M0 150 v22" />
      ${jittered.length > 1 ? svg`<polyline class="plan__path" points=${jittered.map((p) => p.join(",")).join(" ")}/>` : null}
      ${jittered.map(
        ([x, y], i) => svg`<circle class="plan__step${i === jittered.length - 1 ? " is-last" : ""}" cx=${x} cy=${y} r=${i === jittered.length - 1 ? 0 : 3}/>`,
      )}
      ${current === "fuera"
        ? svg`<g class="plan__out"><circle cx=${OUTSIDE[0]} cy=${OUTSIDE[1]} r="16" class="plan__pulse"/><circle cx=${OUTSIDE[0]} cy=${OUTSIDE[1]} r="6" class="plan__dot"/></g>`
        : svg`<g><circle cx=${PLAN[current].c[0]} cy=${PLAN[current].c[1]} r="16" class="plan__pulse"/><circle cx=${PLAN[current].c[0]} cy=${PLAN[current].c[1]} r="6" class="plan__dot"/></g>`}
    `}
  </svg>`;
};

/* ------------------------------------------------------------------ */
/* Mapa operativo (Vigo, esquemático)                                   */
/* ------------------------------------------------------------------ */

export interface MapPin {
  resident: Resident;
  tone: "red" | "amber" | "green";
  selected?: boolean;
}

export const cityMap = (pins: MapPin[], staff: Person[], route?: { from: [number, number]; to: [number, number] }[], onPin?: (id: string) => void): TemplateResult => html`<svg
  class="map"
  viewBox="0 0 100 80"
  preserveAspectRatio="xMidYMid slice"
  role="img"
  aria-label="Mapa de Vigo con personas usuarias y equipo"
>
  ${svg`
    <path class="map__sea" d="M0 0 H100 V9 C88 14 80 10 70 13 C60 16 52 22 40 24 C28 26 18 34 10 44 C6 50 3 58 0 62 Z"/>
    <path class="map__park" d="M58 56 c6 -3 12 -1 14 4 c2 6 -4 10 -10 9 c-6 -1 -8 -9 -4 -13z"/>
    <path class="map__park" d="M84 50 c4 -2 9 0 9 4 c0 4 -5 6 -9 4 c-3 -2 -3 -6 0 -8z"/>
    <g class="map__roads">
      <path d="M8 52 C22 44 34 40 48 38 C62 36 76 30 96 22"/>
      <path d="M14 70 C26 62 40 56 54 54 C70 52 84 48 100 46"/>
      <path d="M30 30 L40 80"/>
      <path d="M46 26 C48 40 50 56 52 80"/>
      <path d="M62 20 C64 36 70 52 74 80"/>
      <path d="M80 16 C82 30 86 44 92 60"/>
    </g>
    <g class="map__streets">
      <path d="M20 60 L44 50 M24 66 L50 58 M36 34 L60 30 M40 44 L66 40 M56 46 L84 40 M54 62 L80 58 M68 28 L90 24 M28 74 L60 70"/>
    </g>
    <text class="map__label" x="44" y="45">CENTRO</text>
    <text class="map__label" x="68" y="18">TEIS</text>
    <text class="map__label" x="10" y="78">BOUZAS</text>
    <text class="map__label map__label--sea" x="12" y="14">RÍA DE VIGO</text>
    ${(route ?? []).map((r) => svg`<line class="map__route" x1=${r.from[0]} y1=${r.from[1]} x2=${r.to[0]} y2=${r.to[1]}/>`)}
  `}
  ${pins.map(
    (p) => svg`<g class="map__pin map__pin--${p.tone}${p.selected ? " is-sel" : ""}" transform="translate(${p.resident.pos[0]} ${p.resident.pos[1]})" @click=${() => onPin?.(p.resident.id)}>
      ${p.tone !== "green" ? svg`<circle r="4.2" class="map__halo"/>` : null}
      <circle r=${p.tone === "green" ? 1.3 : 1.9}/>
      ${p.tone !== "green" || p.selected ? svg`<text y="-3.4">${p.resident.short}</text>` : null}
    </g>`,
  )}
  ${staff
    .filter((s) => s.pos)
    .map(
      (s) => svg`<g class="map__staff" transform="translate(${s.pos![0]} ${s.pos![1]})">
        <rect x="-3.2" y="-2.1" width="6.4" height="4.2" rx="2.1"/>
        <text y=".95">${initials(s.name)}</text>
      </g>`,
    )}
</svg>`;

/* ------------------------------------------------------------------ */
/* Gráficos                                                              */
/* ------------------------------------------------------------------ */

/**
 * Serie semanal frente a su línea base (#24): banda de ±20 % alrededor de la base
 * y puntos marcados cuando se salen de ella.
 */
export const baselineChart = (
  values: number[],
  base: number,
  labels: string[],
  opts: { unit?: string; decimals?: number; min?: number; max?: number } = {},
): TemplateResult => {
  const w = 320;
  const h = 120;
  const pad = { l: 34, r: 18, t: 10, b: 20 };
  const lo = opts.min ?? Math.min(...values, base * 0.7);
  const hi = opts.max ?? Math.max(...values, base * 1.3);
  const x = (i: number) => pad.l + (i / (values.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo || 1)) * (h - pad.t - pad.b);
  const fmt = (v: number) => v.toLocaleString("es-ES", { maximumFractionDigits: opts.decimals ?? 1 });
  const out = (v: number) => Math.abs(v - base) / base > 0.2;
  const pts = values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  return html`<svg class="bl" viewBox="0 0 ${w} ${h}" role="img" aria-label="Evolución semanal frente a la línea base">
    ${svg`
      <rect class="bl__band" x=${pad.l} y=${y(base * 1.2)} width=${w - pad.l - pad.r} height=${y(base * 0.8) - y(base * 1.2)}/>
      <line class="bl__base" x1=${pad.l} x2=${w - pad.r} y1=${y(base)} y2=${y(base)}/>
      <text class="bl__lab" x=${pad.l - 6} y=${y(base) + 3} text-anchor="end">${fmt(base)}</text>
      <polyline class="bl__line" points=${pts}/>
      ${values.map((v, i) => svg`<circle class="bl__pt${out(v) ? " is-out" : ""}" cx=${x(i)} cy=${y(v)} r=${out(v) ? 3.6 : 2.6}/>`)}
      ${labels.map((l, i) => (i % 2 === 0 || i === labels.length - 1 ? svg`<text class="bl__x" x=${x(i)} y=${h - 4} text-anchor="middle">${l}</text>` : null))}
    `}
  </svg>`;
};

/** Barras apiladas por periodo. */
export const stackedBars = (
  data: { label: string; values: number[] }[],
  series: { name: string; cls: string }[],
  opts: { height?: number; highlightFrom?: number } = {},
): TemplateResult => {
  const max = Math.max(1, ...data.map((d) => d.values.reduce((a, b) => a + b, 0)));
  const top = Math.ceil(max / 4) * 4 || 4;
  const h = opts.height ?? 180;
  return html`<div class="bars" style="--h:${h}px">
    <div class="bars__grid">
      ${[top, top * 0.75, top / 2, top / 4, 0].map((v) => html`<span><em>${Math.round(v)}</em></span>`)}
    </div>
    <div class="bars__cols">
      ${data.map((d, i) => {
        const total = d.values.reduce((a, b) => a + b, 0);
        return html`<div class="bars__col${opts.highlightFrom !== undefined && i >= opts.highlightFrom ? " is-recent" : ""}">
          <div class="bars__stack" style="height:${(total / top) * 100}%" title="${d.label}: ${total}">
            ${d.values.map((v, j) =>
              v ? html`<span class="bars__part ${series[j].cls}" style="flex:${v}"><i>${v}</i></span>` : nothing,
            )}
          </div>
          <span class="bars__x">${d.label}</span>
        </div>`;
      })}
    </div>
  </div>`;
};

export const spark = (values: number[], cls = ""): TemplateResult => {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const w = 100;
  const h = 28;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - ((v - min) / (max - min || 1)) * (h - 4) - 2}`).join(" ");
  return html`<svg class="spark ${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    ${svg`<polyline points=${pts}/>`}
  </svg>`;
};

/** Medidor de batería pequeño. */
export const battery = (pct: number): TemplateResult => html`<span class="batt${pct < 20 ? " is-low" : ""}"
  ><i style="width:${pct}%"></i></span
  ><span class="batt__n">${pct}%</span>`;

export const roomIcon = (room: RoomId): TemplateResult => icon(rooms[room].icon);
