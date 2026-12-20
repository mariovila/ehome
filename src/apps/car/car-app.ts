import { html, nothing, svg } from "lit";
import { View } from "../../lib/base";
import { icon } from "../../lib/icon";
import { store, COORDINATOR, STORY_ALERT } from "../../state/store";
import { hhmm, NOW_LABEL, plus } from "../../lib/clock";
import { simFlags } from "../../sim/flags";
import { avatar } from "../../ui/viz";
import { toast } from "../../lib/toast";
import { go } from "../../lib/router";
import { appIcon } from "../shell";
import type { Alert } from "../../data/types";
import { currentCaregiver } from "../caregiver/caregiver-app";
import { caregiverState, sim } from "../../sim/engine";
import { rooms } from "../../lib/labels";

/** La urgencia que ve el coche: en el storyboard, la de Carmen; en simulación, la del cuidador que conduce. */
export const carAlert = (): Alert | undefined => {
  if (!simFlags.active) return store.focusAlert();
  const me = currentCaregiver();
  return store.state.alerts
    .filter((a) => a.assigneeId === me && (a.status === "escalada" || a.status === "atendiendo"))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
};

/** Pantalla del coche que toca según el estado de la urgencia (simulación). */
export const carScreenFor = (a: Alert | undefined): "aviso" | "ruta" | "llegada" => {
  if (!a || a.status === "escalada") return "aviso";
  return a.log.some((l) => l.action.startsWith("Llega al domicilio")) ? "llegada" : "ruta";
};

/** Texto que lee el coche en «Escuchar el contexto»: últimas 12 h y nota de coordinación. */
const contextSpeech = (a: Alert): string => {
  const r = store.resident(a.residentId);
  const note = [...a.log].reverse().find((l) => l.action.startsWith("Enviada a"))?.comment;
  const items = (a.timeline ?? []).slice(-5).map((t) => `${t.at}: ${t.title}. ${t.text}`);
  return [`Visita urgente a ${r?.name}, ${r?.address}.`, `${a.title}. ${a.summary}`, ...items, note ? `Nota de coordinación: ${note}` : ""].filter(Boolean).join(" ");
};

/**
 * Modo coche de la app del cuidador (Android Auto / Apple CarPlay).
 * Reglas: lo mínimo para decidir, botones grandes, nada de texto libre
 * y el contexto se escucha en vez de leerse.
 */
export class CarApp extends View {
  static properties = { path: { attribute: false } };
  path: string[] = [];
  private playing = false;
  private listening = false;

  disconnectedCallback(): void {
    if (this.playing) speechSynthesis?.cancel();
    super.disconnectedCallback();
  }

  render() {
    const live = carAlert();
    // En simulación la pantalla la decide el estado real de la urgencia.
    const [screen = "aviso"] = simFlags.active ? [carScreenFor(live)] : this.path;
    const body = !live
      ? html`<section class="car-card car-card--in"><div class="car-card__who"><div><b>Sin visitas urgentes</b><span>Si te asignan una, aparecerá aquí.</span></div></div></section>`
      : screen === "ruta"
        ? this.route()
        : screen === "llegada"
          ? this.arrival()
          : this.incoming();
    return html`<div class="car">
      <aside class="car__rail">
        <span class="car__clock num">${simFlags.active ? NOW_LABEL : screen === "llegada" ? "10:38" : screen === "ruta" ? "10:34" : "10:33"}</span>
        <span class="car__app">${icon("navigation-2")}</span>
        <span class="car__app">${icon("phone")}</span>
        <span class="car__app car__app--on">${appIcon()}</span>
        <span class="car__app">${icon("music")}</span>
        <span class="car__rail-f">${icon("layout-grid")}</span>
      </aside>
      <div class="car__main">${body}</div>
    </div>`;
  }

  /* ---------------- Visita entrante ---------------- */

  private incoming() {
    const a = simFlags.active ? carAlert()! : store.preview(store.focusAlert()?.id ?? STORY_ALERT, "enviada")!;
    const r = store.resident(a.residentId)!;
    const accepted = a.status !== "escalada";
    const from = [...a.log].reverse().find((l) => l.action.startsWith("Enviada a"))?.actor ?? COORDINATOR;
    return html`${this.map(false)}
      <section class="car-card car-card--in">
        <div class="car-card__k"><span class="car-pill car-pill--warn">${icon("navigation")} Visita urgente</span><span>de ${from === "e-Home" ? "e-Home · envío automático" : `${from.split(" ")[0]} · coordinación`}</span></div>
        <div class="car-card__who">${avatar(r.name, "lg")}<div><b>${r.name}, ${r.age}</b><span>${a.title}${a.log.some((l) => l.action.includes("sin respuesta")) ? " · no contesta al teléfono" : ""}</span></div></div>
        <div class="car-card__meta"><span>${icon("clock")} ≈${a.eta ?? 5} min</span><span>${icon("map-pin")} ${r.address}</span></div>
        <div class="car-card__act">
          ${accepted
            ? html`<a class="car-btn car-btn--go" href="#/coche/ruta">${icon("navigation")} Ir a la ruta</a>`
            : html`<button class="car-btn car-btn--go" @click=${() => this.accept(a)}>${icon("navigation")} Aceptar y navegar</button>
                <button class="car-btn car-btn--ghost" @click=${() => this.decline(a)}>Ahora no</button>`}
        </div>
        ${accepted
          ? nothing
          : html`<button class="car-card__voice${this.listening ? " is-on" : ""}" @click=${() => this.voice(a)}>${icon("mic")} ${this.listening ? "Escuchando… di «Aceptar» o «Ahora no»" : "Di «Aceptar» o «Ahora no» (pulsa para hablar)"}</button>`}
      </section>`;
  }

  private accept(a: Alert) {
    if (simFlags.active) store.act(a.id, "aceptar", { actor: store.person(a.assigneeId)?.name ?? "Cuidador" });
    else store.advance(a.id, "en-camino");
    const fam = store.person(store.resident(a.residentId)?.familyId);
    toast(`Aceptada · ${fam ? `${fam.short} y ` : ""}coordinación informadas`);
    go("coche/ruta");
  }

  private decline(a: Alert) {
    if (simFlags.active) {
      store.act(a.id, "rechazar", { actor: store.person(a.assigneeId)?.name ?? "Cuidador", comment: "Estoy conduciendo hacia otra visita: no puedo ir ahora." });
      toast("Vuelve a coordinación para que elijan a otra persona");
    } else toast("Le diremos a Rubén que no puedes ir");
  }

  /** «Aceptar» por voz con el reconocimiento del navegador, si lo hay (Chrome lo tiene). */
  private voice(a: Alert) {
    type Rec = { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void };
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) {
      toast("Este navegador no reconoce la voz: usa los botones");
      return;
    }
    const rec = new Ctor();
    rec.lang = "es-ES";
    rec.interimResults = false;
    rec.onresult = (e) => {
      const said = (e.results[0]?.[0]?.transcript ?? "").toLowerCase();
      if (said.includes("acept")) this.accept(a);
      else if (said.includes("ahora no") || said.includes("no puedo")) this.decline(a);
      else toast(`No te he entendido: «${said}»`);
    };
    rec.onend = rec.onerror = () => ((this.listening = false), this.requestUpdate());
    this.listening = true;
    this.requestUpdate();
    try {
      rec.start();
    } catch {
      this.listening = false;
      toast("No se ha podido usar el micrófono");
    }
  }

  /** Lee el contexto en voz alta (síntesis de voz del navegador). */
  private listen(a: Alert) {
    this.playing = !this.playing;
    const synth = window.speechSynthesis;
    if (synth) {
      synth.cancel();
      if (this.playing) {
        const u = new SpeechSynthesisUtterance(contextSpeech(a));
        u.lang = "es-ES";
        u.onend = () => ((this.playing = false), this.requestUpdate());
        synth.speak(u);
      }
    }
    this.requestUpdate();
  }

  /* ---------------- De camino ---------------- */

  private route() {
    const a = simFlags.active ? carAlert()! : store.preview(store.focusAlert()?.id ?? STORY_ALERT, "en-camino")!;
    const r = store.resident(a.residentId)!;
    const acc = a.log.find((l) => l.action.startsWith("Acepta"));
    const eta = plus(hhmm(acc?.at ?? a.createdAt), a.eta ?? 5);
    // En simulación, la llegada estimada baja con el reloj y el coche avanza por la ruta.
    const st = simFlags.active ? caregiverState(a.assigneeId ?? "", sim.now()) : null;
    const left = st?.kind === "urgencia" ? Math.max(0, Math.ceil((new Date(st.arrive).getTime() - sim.now().getTime()) / 60_000)) : (a.eta ?? 5);
    const progress = simFlags.active ? 1 - left / Math.max(1, a.eta ?? 5) : 0;
    const meters = Math.max(50, Math.round((left * 380) / 50) * 50);
    const turns = ["Gira a la derecha por Rúa Urzaiz", "Continúa recto por Gran Vía", "Gira a la izquierda por Rúa Colón", `Tu destino está en ${r.address.split(",")[0]}`];
    const turn = turns[Math.min(turns.length - 1, Math.floor(progress * turns.length))];
    return html`${this.map(true, progress)}
      <div class="car-turn">
        <span class="car-turn__ic">${icon(progress >= 0.75 ? "map-pin" : "corner-up-right")}</span>
        <div><b>${simFlags.active ? (meters >= 1000 ? `${(meters / 1000).toLocaleString("es-ES", { maximumFractionDigits: 1 })} km` : `${meters} m`) : "300 m"}</b><span>${simFlags.active ? turn : "Gira a la derecha por Rúa Urzaiz"}</span></div>
      </div>
      <section class="car-card car-card--route">
        <div class="car-card__who car-card__who--sm">${avatar(r.name, "md")}<div><b>${r.short} · llegada ${eta}</b><span>${r.address}</span></div><span class="car-eta num">${left} min</span></div>
        <button class="car-listen${this.playing ? " is-on" : ""}" @click=${() => this.listen(a)}>
          <span class="car-listen__ic">${icon(this.playing ? "pause" : "volume-2")}</span>
          <span class="car-listen__t">
            <b>${this.playing ? "Escuchando el contexto" : "Escuchar el contexto"}</b>
            <span>${this.playing ? `«${contextSpeech(a).slice(0, 110)}…»` : `Últimas 12 horas y nota de coordinación · ${Math.max(20, Math.round(contextSpeech(a).length / 14))} s`}</span>
          </span>
          ${this.playing ? html`<span class="car-wave"><i></i><i></i><i></i><i></i><i></i></span>` : nothing}
        </button>
        <div class="car-card__act car-card__act--3">
          <button class="car-btn car-btn--ghost" @click=${() => toast(`Llamando a ${r.short}…`)}>${icon("phone")} ${r.short}</button>
          <button class="car-btn car-btn--ghost" @click=${() => toast("Llamando a coordinación…")}>${icon("headset")} Coordinación</button>
          ${simFlags.active
            ? html`<button class="car-btn car-btn--ghost" @click=${() => sim.command({ type: "arrive", alertId: a.id })}>${icon("flag")} He llegado</button>`
            : html`<a class="car-btn car-btn--ghost" href="#/coche/llegada">${icon("flag")} He llegado</a>`}
        </div>
      </section>`;
  }

  /* ---------------- Llegada ---------------- */

  private arrival() {
    const a = simFlags.active ? carAlert()! : store.preview(store.focusAlert()?.id ?? STORY_ALERT, "en-camino")!;
    const r = store.resident(a.residentId)!;
    const fam = store.person(r.familyId);
    const note = [...a.log].reverse().find((l) => l.action.startsWith("Enviada a"));
    return html`<section class="car-arrive">
      <div class="car-arrive__h">
        <span class="car-pill car-pill--ok">${icon("map-pin-check")} Has llegado</span>
        <h2>${r.name}</h2>
        <p>${r.address} · ${r.district}</p>
      </div>
      <ul class="car-arrive__l">
        ${(a.timeline ?? []).filter((t) => t.tone).map((t) => html`<li>${icon(t.icon)}<span><b>${t.at}</b> ${t.title}</span></li>`)}
        ${simFlags.active
          ? note?.comment
            ? html`<li>${icon("headset")}<span><b>${note.actor.split(" ")[0]}:</b> ${note.comment}</span></li>`
            : html`<li>${icon("map-pin")}<span><b>Ahora</b> ${rooms[r.room]?.label ?? ""}</span></li>`
          : html`<li>${icon("headset")}<span><b>Rubén:</b> revisa cómo se encuentra y la tensión</span></li>`}
      </ul>
      <div class="car-arrive__f">
        <div class="car-arrive__phone">${icon("smartphone")}<span>La ficha completa y el cierre de la visita están en tu móvil.</span></div>
        <div class="car-card__act">
          <a class="car-btn car-btn--go" href="#/cuidador/alerta/${a.id}">${icon("smartphone")} Abrir en el móvil</a>
          ${fam ? html`<button class="car-btn car-btn--ghost" @click=${() => toast(`Llamando a ${fam.short}…`)}>${icon("phone")} ${fam.short}</button>` : nothing}
        </div>
      </div>
    </section>`;
  }

  /* ---------------- Mapa esquemático ---------------- */

  private map(route: boolean, progress = 0) {
    // Posición del coche a lo largo de la ruta (de 250,420 a 560,215).
    const pts: [number, number][] = [[250, 420], [330, 300], [470, 282], [510, 230], [560, 215]];
    const seg = Math.min(pts.length - 2, Math.floor(progress * (pts.length - 1)));
    const f = progress * (pts.length - 1) - seg;
    const me = route ? [pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * f, pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * f] : [330, 300];
    return html`<svg class="car-map${route ? "" : " car-map--dim"}" viewBox="0 0 900 480" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      ${svg`
        <rect width="900" height="480" class="car-map__bg"/>
        <path class="car-map__park" d="M600 300 q60 -30 120 10 q30 60 -40 90 q-70 10 -90 -40z"/>
        <path class="car-map__water" d="M0 0 H900 V60 C760 90 640 70 520 110 C400 150 250 120 120 170 C70 190 30 220 0 240 Z"/>
        <g class="car-map__roads">
          <path d="M40 420 L860 260"/><path d="M120 480 L360 120"/><path d="M420 480 L560 140"/><path d="M700 480 L820 200"/>
          <path d="M0 330 L900 360"/><path d="M220 260 L780 170"/>
        </g>
        <g class="car-map__streets">
          <path d="M60 380 L300 300 M180 460 L420 360 M300 230 L520 200 M520 300 L760 240 M460 420 L700 380"/>
        </g>
        ${route
          ? svg`<polyline class="car-map__route" points="250,420 330,300 470,282 510,230 560,215"/>
            <circle class="car-map__me" cx=${progress ? me[0] : 330} cy=${progress ? me[1] : 300} r="11"/>${progress ? svg`` : svg`<path class="car-map__arrow" d="M330 288 l7 16 -7 -4 -7 4z"/>`}
            <g transform="translate(560 215)"><circle class="car-map__dest" r="14"/><circle r="5" fill="#fff"/></g>`
          : svg`<circle class="car-map__me" cx="330" cy="300" r="11"/>`}
      `}
    </svg>`;
  }
}

customElements.define("car-app", CarApp);
