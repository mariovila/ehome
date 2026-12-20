import { html, nothing } from "lit";
import { View } from "../../lib/base";
import { icon } from "../../lib/icon";
import { store, STORY_ALERT, type Phase } from "../../state/store";
import { results } from "../../lib/labels";
import { ago, at, hhmm, NOW_LABEL, plus } from "../../lib/clock";
import { avatar } from "../../ui/viz";
import { toast } from "../../lib/toast";
import { appIcon } from "../shell";
import type { Alert, Resident } from "../../data/types";
import { simFlags } from "../../sim/flags";
import { longDate } from "../../lib/clock";

/**
 * Quién tiene el móvil de la familia. En el storyboard es Marta (hija de Carmen).
 * En la jornada, el familiar del último aviso (Marta, Sara…), salvo que el
 * recorrido guiado o la sala de control fijen uno.
 */
let pinnedFamily: string | null = null;
export const setFamily = (personId: string | null): void => {
  pinnedFamily = personId;
};
let lastFamily = "u-marta";
export const currentFamily = (): string => {
  let id = pinnedFamily ?? (simFlags.family || "");
  if (!id && simFlags.active && simFlags.multi) {
    const a = store.state.alerts
      .filter((x) => x.familyNotified && store.resident(x.residentId)?.familyId)
      .sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
    id = (a && store.resident(a.residentId)?.familyId) || lastFamily;
  }
  if (!id) id = "u-marta";
  lastFamily = id;
  return id;
};
/** Persona usuaria del familiar que tiene el móvil. */
export const familyResident = (): string => store.state.residents.find((r) => r.familyId === currentFamily())?.id ?? "r-carmen";

/** Coordinador que recibió la alerta, según el registro. */
const coordinatorOf = (a: Alert): string => {
  const m = a.log.map((l) => /a ([A-ZÁÉÍÓÚ][\wáéíóúñ]+) [A-ZÁÉÍÓÚ]/.exec(l.action)).find(Boolean);
  return m?.[1] ?? "Rubén";
};

/** Titular y explicación de un aviso, en lenguaje de familia (#21). */
const headline = (a: Alert, r: Resident): { head: string; line: string } => {
  if (a.title === "Sin actividad matinal") return { head: `${r.familyName} aún no se ha levantado`, line: "Suele desayunar hacia las 08:30." };
  if (a.type === "salida") return { head: `${r.familyName} ha salido de casa`, line: a.severity === "critica" ? "Es de madrugada y no ha vuelto." : "A una hora a la que no suele salir." };
  if (a.title.includes("baño")) return { head: `${r.familyName} lleva un rato en el baño`, line: "Más de lo que suele estar." };
  return { head: `${r.familyName}: ${a.title.toLowerCase()}`, line: a.summary };
};

/** Estado de un aviso contado para la familia, sin tecnicismos (#21). */
const familySteps = (a: Alert) => {
  const cg = store.person(a.assigneeId);
  const sent = a.log.find((l) => l.action.startsWith("Enviada a"));
  const attend = a.log.find((l) => l.action.startsWith("Acepta"));
  const done = a.log.find((l) => l.action.startsWith("Cerró") || l.action.startsWith("Resuelta") || l.action.includes("Era normal"));
  return [
    { label: "La central lo está gestionando", text: `${coordinatorOf(a)}, ${coordinatorOf(a) === "Rubén" ? "el coordinador" : "la coordinadora"} de Coidar, ha recibido el aviso y está llamando a casa.`, at: hhmm(a.createdAt), done: true, current: !sent && !done },
    {
      label: attend ? `${cg?.short} va de camino` : sent ? `${cg?.short} va a ir a casa` : "Si hace falta, irá una cuidadora",
      text: attend ? `Llegada prevista a las ${plus(hhmm(attend.at), a.eta ?? 5)}.` : sent ? "Es la cuidadora más cercana." : "Te avisaremos en cuanto alguien vaya.",
      at: attend ? hhmm(attend.at) : sent ? hhmm(sent.at) : "",
      done: !!attend || !!done,
      current: !!sent && !attend && !done,
    },
    {
      label: done && a.result ? results[a.result].family : "Atendida y bien",
      text: done ? (done.comment ?? "Todo en orden.") : "Te avisaremos en cuanto termine la visita.",
      at: done ? hhmm(done.at) : "",
      done: !!done,
      current: !!attend && !done,
    },
  ];
};

export class FamilyApp extends View {
  static properties = { path: { attribute: false } };
  path: string[] = [];
  private hours = 2;

  render() {
    const [screen = "inicio", id] = this.path;
    const focus = store.focusAlert(familyResident())?.id ?? STORY_ALERT;
    switch (screen) {
      case "bloqueo":
        return this.lock();
      case "aviso":
        return this.alertView(id ?? focus, "en-camino");
      case "confirmacion":
        return this.alertView(id ?? focus, "cerrada");
      case "privacidad":
        return this.tabs("ajustes", this.privacy());
      case "datos":
        return this.tabs("ajustes", this.data());
      default:
        return this.tabs("inicio", this.home());
    }
  }

  private tabs(active: "inicio" | "ajustes", body: unknown) {
    return html`<div class="m fam">
      <div class="m__scroll">${body}</div>
      <nav class="m-tabbar">
        <a class=${active === "inicio" ? "is-on" : ""} href="#/familiar/inicio">${icon("house")}<span>Inicio</span></a>
        <a href="#/familiar/aviso/${store.focusAlert(familyResident())?.id ?? STORY_ALERT}">${icon("bell")}<span>Avisos</span></a>
        <a class=${active === "ajustes" ? "is-on" : ""} href="#/familiar/privacidad">${icon("shield")}<span>Privacidad</span></a>
      </nav>
    </div>`;
  }

  /* ---------------- Aviso preventivo en la pantalla de bloqueo (#21) ---------------- */

  private lock() {
    const date = simFlags.active ? longDate().toLowerCase() : "domingo, 6 de diciembre";
    const time = simFlags.active ? NOW_LABEL : "10:31";
    const a = store.focusAlert(familyResident());
    const foot = html`<div class="lock__foot">
      <span class="lock__btn">${icon("flashlight")}</span>
      <span class="lock__swipe">Desliza hacia arriba para abrir</span>
      <span class="lock__btn">${icon("camera")}</span>
    </div>`;
    if (!a || !a.familyNotified)
      return html`<div class="lock lock--day">
        <div class="lock__date">${date}</div>
        <div class="lock__time">${time}</div>
        <div class="lock__stack"></div>
        ${foot}
      </div>`;
    const r = store.resident(a.residentId)!;
    const cg = store.person(a.assigneeId) ?? store.state.people.find((p) => a.log.some((l) => l.actor === p.name && l.action.startsWith("Cerró")));
    const solved = a.status === "resuelta" || a.status === "normal";
    const hl = headline(a, r);
    return html`<div class="lock lock--day">
      <div class="lock__date">${date}</div>
      <div class="lock__time">${time}</div>
      <div class="lock__stack">
        ${solved
          ? html`<a class="notif" href="#/familiar/confirmacion/${a.id}">
              <div class="notif__head">${appIcon()}<span class="notif__name">E-HOME</span><span class="notif__when">ahora</span></div>
              <strong>${r.familyName}: ${a.result ? results[a.result].family.toLowerCase() : "todo en orden"}</strong>
              <p>${cg?.short ?? "Coidar"} ha terminado. Toca para ver el mensaje que te ha dejado.</p>
            </a>`
          : nothing}
        <a class="notif notif--warn" href="#/familiar/aviso/${a.id}">
          <div class="notif__head">
            ${appIcon()}<span class="notif__name">E-HOME</span>
            <span class="notif__flag">${icon("info")} Aviso preventivo</span><span class="notif__when">${simFlags.active ? ago(a.createdAt) : "hace 1 min"}</span>
          </div>
          <strong>${hl.head}</strong>
          <p>${hl.line} La central de Coidar ya está en ello y te avisará cuando sepa algo.</p>
        </a>
      </div>
      ${foot}
    </div>`;
  }

  /* ---------------- Seguimiento y confirmación (#21) ---------------- */

  private alertView(id: string, phase: Phase) {
    const a = id === STORY_ALERT ? store.preview(id, phase) : store.alert(id);
    if (!a)
      return html`<div class="m fam"><div class="m__scroll">
        <nav class="m-nav"><a class="m-nav__back" href="#/familiar/inicio">${icon("chevron-left")} Inicio</a><span class="m-nav__title"></span><span></span></nav>
        <header class="fam-head"><span class="fam-pill fam-pill--ok">${icon("heart")} Sin avisos</span><h1>Todo en orden</h1><p>No hay avisos hoy.</p></header>
      </div></div>`;
    const r = store.resident(a.residentId)!;
    const hl = headline(a, r);
    const cg = store.person(a.assigneeId);
    const steps = familySteps(a);
    const solved = a.status === "resuelta" || a.status === "normal";
    return html`<div class="m fam">
      <div class="m__scroll">
        <nav class="m-nav">
          <a class="m-nav__back" href="#/familiar/inicio">${icon("chevron-left")} Inicio</a>
          <span class="m-nav__title"></span><span></span>
        </nav>
        <header class="fam-head">
          <span class="fam-pill ${solved ? "fam-pill--ok" : "fam-pill--att"}">${icon(solved ? "heart" : "loader")} ${solved ? "Confirmación de atención" : "Aviso en curso"}</span>
          <h1>${solved ? `${r.familyName}: ${a.result ? results[a.result].family.toLowerCase() : "todo en orden"}` : hl.head}</h1>
          <p>${solved ? `${a.status === "normal" ? "Aclarado" : "Visita terminada"} a las ${hhmm(([...a.log].reverse().find((l) => l.actor !== "e-Home") ?? a.log[a.log.length - 1]).at)}.` : `Aviso de las ${hhmm(a.createdAt)}: ${hl.line.charAt(0).toLowerCase()}${hl.line.slice(1)}`}</p>
        </header>

        <ol class="steps">
          ${steps.map(
            (s) => html`<li class="${s.done ? "is-done" : ""} ${s.current ? "is-now" : ""}">
              <span class="steps__dot">${s.done ? icon("check") : nothing}</span>
              <div>
                <div class="steps__h"><b>${s.label}</b><span class="num">${s.at}</span></div>
                <p>${s.text}</p>
              </div>
            </li>`,
          )}
        </ol>

        ${cg
          ? html`<div class="fam-card fam-card--who">
              ${avatar(cg.name, "md")}
              <div><b>${cg.name}</b><span>Cuidadora · Coidar</span></div>
              <button class="fam-round" @click=${() => toast(`Llamando a ${cg.short}…`)} aria-label="Llamar">${icon("phone")}</button>
            </div>`
          : nothing}
        ${solved
          ? html`<a class="btn btn--ghost btn--xl fam-btn" href="#/familiar/inicio">Ver el resumen del día</a>`
          : html`<p class="fam-note">${icon("info")} Te avisamos cuando hay algo fuera de lo normal y cuando se ha resuelto. El resto lo gestiona el equipo de cuidados.</p>`}
      </div>
    </div>`;
  }

  /* ---------------- Inicio: estado de bienestar (#21) ---------------- */

  private home() {
    const r = store.resident(familyResident())!;
    const live = store.focusAlert(familyResident());
    // La familia solo ve los avisos que se le han enviado (no los de gravedad baja).
    const act0 = store.activeAlertFor(familyResident());
    const active = act0?.familyNotified ? act0 : undefined;
    const solved = !!live && live.familyNotified && (live.status === "resuelta" || live.status === "normal");
    const state: "normal" | "aviso" | "atendida" = active ? "aviso" : solved ? "atendida" : "normal";
    const head = { normal: "Rutina normal", aviso: "Aviso en curso", atendida: "Atendida y bien" }[state];
    const week = ["L", "M", "X", "J", "V", "S", "D"];
    const items = [
      { icon: "moon", title: "Sueño", text: state === "normal" ? "Ha dormido bien" : "Noche algo inquieta" },
      { icon: "coffee", title: "Desayuno", text: state === "aviso" ? "Todavía no" : solved ? "Ha desayunado con Laura" : "A su hora" },
      { icon: "footprints", title: "Movilidad", text: state === "aviso" ? "Sin actividad esta mañana" : "Como de costumbre" },
    ];
    return html`
      <header class="fam-hello">
        <div class="m-head__row"><span class="m-head__eyebrow">${simFlags.active ? longDate() : "Domingo, 6 de diciembre"}</span>${avatar((store.person(currentFamily())?.name ?? "Marta Domínguez"), "sm")}</div>
        <h1 class="m-large">Hola, ${store.person(currentFamily())?.short ?? "Marta"}</h1>
      </header>

      <section class="fam-hero fam-hero--${state}">
        <div class="fam-hero__top">
          ${avatar(r.name, "lg")}
          <div>
            <span class="fam-hero__k">${r.familyName}</span>
            <h2>${head}</h2>
          </div>
          <span class="fam-hero__ic">${icon(state === "aviso" ? "loader" : "heart")}</span>
        </div>
        ${state === "aviso"
          ? html`<a class="fam-hero__cta" href="#/familiar/aviso/${active!.id}"
              >${active!.status === "atendiendo" ? `${store.person(active!.assigneeId)?.short} va de camino` : "La central lo está gestionando"} · Ver ${icon("chevron-right")}</a
            >`
          : html`<p class="fam-hero__p">Última actividad en casa ${ago(r.lastActivity)}.</p>`}
      </section>

      <h2 class="m-sec">Hoy</h2>
      <div class="fam-list">
        ${items.map(
          (y) => html`<div class="fam-item">
            <span class="fam-item__ic">${icon(y.icon)}</span>
            <div><b>${y.title}</b><p>${y.text}</p></div>
          </div>`,
        )}
      </div>

      <h2 class="m-sec">Esta semana</h2>
      <div class="fam-card fam-week">
        ${week.map(
          (d, i) => html`<div class="fam-week__d">
            <span class="fam-week__dot ${i === 6 ? (state === "aviso" ? "is-att" : "is-ok") : "is-ok"}">${i === 6 && state === "aviso" ? "!" : icon("check")}</span>
            <span>${d}</span>
          </div>`,
        )}
      </div>
      <p class="fam-note">${icon("eye-off")} Por privacidad, no se muestra en qué habitación está ${r.short}.</p>

      <h2 class="m-sec">Contacto</h2>
      <div class="m-group">
        <button class="m-row" @click=${() => toast("Llamando a Coidar…")}>
          <span class="m-row__ic m-row__ic--ink">${icon("phone")}</span>
          <span class="m-row__t">Llamar a la central de Coidar<small>Atención 24 horas · 986 000 000</small></span>
          ${icon("chevron-right", "m-chev")}
        </button>
        <button class="m-row" @click=${() => toast("Mensaje enviado a Teresa")}>
          ${avatar("Teresa Paz", "sm")}
          <span class="m-row__t">Teresa Paz<small>Su cuidadora de las tardes</small></span>
          ${icon("message-circle", "m-chev")}
        </button>
      </div>
    `;
  }

  /* ---------------- Privacidad ---------------- */

  private privacy() {
    const r = store.resident(familyResident())!;
    const on = !!r.privacyUntil;
    return html`
      <header class="fam-hello"><h1 class="m-large">Privacidad</h1></header>
      <section class="fam-card fam-priv">
        <div class="fam-priv__top">
          <span class="fam-priv__ic ${on ? "is-on" : ""}">${icon(on ? "eye-off" : "eye")}</span>
          <div>
            <b>${on ? "Monitorización en pausa" : "Monitorización activa"}</b>
            <p>${on ? `Se reanudará sola a las ${hhmm(r.privacyUntil!)}.` : "Puedes pausarla mientras estás de visita."}</p>
          </div>
        </div>
        ${on
          ? html`<button
              class="btn btn--ghost btn--xl"
              @click=${() => {
                store.setPrivacy(familyResident(), null, (store.person(currentFamily())?.name ?? "Marta Domínguez"));
                toast("Monitorización reanudada");
              }}
            >
              Reanudar ahora
            </button>`
          : html`<div class="dur">
                ${[1, 2, 4, 8].map(
                  (h) => html`<button class="dur__b ${this.hours === h ? "is-on" : ""}" @click=${() => ((this.hours = h), this.requestUpdate())}>
                    <b>${h} h</b><span>hasta las ${plus(NOW_LABEL, h * 60)}</span>
                  </button>`,
                )}
              </div>
              <button
                class="btn btn--primary btn--xl"
                @click=${() => {
                  store.setPrivacy(familyResident(), this.hours, (store.person(currentFamily())?.name ?? "Marta Domínguez"));
                  toast(`Pausada ${this.hours} h · se reanudará sola`);
                }}
              >
                ${icon("eye-off")} Pausar ${this.hours} horas
              </button>`}
        <ul class="fam-bullets">
          <li>${icon("shield-check")}<span>Aunque esté en pausa, seguiremos avisando si hay <b>mucho tiempo sin ningún movimiento</b>.</span></li>
          <li>${icon("hand")}<span>${r.short} también puede pausarla con el botón del aparato de su casa.</span></li>
          <li>${icon("history")}<span>Cada pausa queda registrada y caduca sola.</span></li>
        </ul>
      </section>
      <div class="m-group" style="margin-top:16px">
        <a class="m-row" href="#/familiar/datos">
          <span class="m-row__ic">${icon("file-lock-2")}</span>
          <span class="m-row__t">Datos y consentimiento<small>Qué recogemos y para qué</small></span>
          ${icon("chevron-right", "m-chev")}
        </a>
      </div>
    `;
  }

  /* ---------------- Datos que se recogen ---------------- */

  private data() {
    const r = store.resident(familyResident())!;
    const yes = [
      ["door-open", "Cuándo se abre la puerta de casa"],
      ["scan-eye", "Si hay movimiento en cada habitación"],
      ["refrigerator", "Cuándo se abre la nevera"],
      ["smartphone", "Cuántos móviles hay en casa (sin saber de quién son)"],
    ];
    const no = [
      ["video-off", "Cámaras ni imágenes"],
      ["mic-off", "Micrófonos ni audio"],
      ["map-pin-off", "Su ubicación cuando sale de casa"],
    ];
    return html`
      <nav class="m-nav">
        <a class="m-nav__back" href="#/familiar/privacidad">${icon("chevron-left")} Privacidad</a>
        <span class="m-nav__title">Datos</span><span></span>
      </nav>
      <header class="fam-head fam-head--tight">
        <h1>Datos que se recogen</h1>
      </header>
      <div class="fam-card">
        <h3 class="fam-h3">Recogemos</h3>
        ${yes.map(([i, t]) => html`<div class="yn">${icon(i)}<span>${t}</span>${icon("check", "yn__y")}</div>`)}
        <h3 class="fam-h3">Nunca recogemos</h3>
        ${no.map(([i, t]) => html`<div class="yn yn--no">${icon(i)}<span>${t}</span>${icon("x", "yn__n")}</div>`)}
      </div>
      <div class="fam-card fam-facts">
        <div>${icon("lock")}<b>Cifrado</b><span>En el envío y guardado</span></div>
        <div>${icon("calendar-x")}<b>90 días</b><span>Luego solo resúmenes</span></div>
        <div>${icon("server")}<b>En la UE</b><span>Cumple el RGPD</span></div>
      </div>
      <h2 class="m-sec">Consentimiento</h2>
      <div class="m-group">
        <button class="m-row" @click=${() => toast("Abriendo documento…")}>
          <span class="m-row__ic">${icon("file-signature")}</span>
          <span class="m-row__t">Firmado el 1 de septiembre<small>${r.consent?.by} · ${r.consent?.doc}</small></span>
          ${icon("download", "m-chev")}
        </button>
        <button class="m-row" @click=${() => toast("Te llamaremos para tramitarlo")}>
          <span class="m-row__ic m-row__ic--warn">${icon("file-x-2")}</span>
          <span class="m-row__t">Retirar el consentimiento<small>Se desactiva el servicio y se borran los datos</small></span>
          ${icon("chevron-right", "m-chev")}
        </button>
      </div>
      <div class="m-pad"></div>
    `;
  }
}

customElements.define("family-app", FamilyApp);
export { at };
