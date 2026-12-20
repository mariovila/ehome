import { html, nothing, type TemplateResult } from "lit";
import { View } from "../../lib/base";
import { icon } from "../../lib/icon";
import { store, ACTIVE, COORDINATOR, STORY_ALERT } from "../../state/store";
import { ago, at, elapsed, hhmm, minutesSince, NOW, NOW_LABEL, plus } from "../../lib/clock";
import { alertTypes, results, rooms, severities, statuses } from "../../lib/labels";
import { avatar, clockAt, floorplan, ritmo, roomLegend, segments } from "../../ui/viz";
import type { Alert, Resident, Visit, VisitResult } from "../../data/types";
import { toast } from "../../lib/toast";
import { go } from "../../lib/router";
import { appIcon } from "../shell";
import { weatherAt } from "../../sim/weather";
import { simFlags } from "../../sim/flags";
import { longDate } from "../../lib/clock";

/**
 * Quién tiene el móvil. En el storyboard es Laura. En simulación es el cuidador
 * al que se ha enviado la alerta del escenario (Antón, Brais…), y se queda con
 * el último mientras no se envíe a otro.
 */
let ME = "u-laura";
let ME_NAME = "Laura Varela";
let pinned: string | null = null;

/** Fija el cuidador que se ve (la sala de control lo usa); `null` vuelve al automático. */
export const setCaregiver = (id: string | null): void => {
  pinned = id;
};

const resolveMe = (): void => {
  let id = pinned ?? (simFlags.me || "u-laura");
  if (!pinned && simFlags.active && simFlags.multi && !simFlags.me) {
    // Jornada: el móvil de quien tenga la urgencia más reciente; si no hay, el último que se vio.
    const a = store.state.alerts
      .filter((x) => x.assigneeId && (x.status === "escalada" || x.status === "atendiendo"))
      .sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
    id = a?.assigneeId ?? ME;
  } else if (!pinned && simFlags.active && !simFlags.me) {
    const a = store.focusAlert();
    const sent = a && [...a.log].reverse().find((l) => l.action.startsWith("Enviada a"));
    const byName = sent && store.state.people.find((p) => sent.action.includes(p.name));
    id = a?.assigneeId ?? byName?.id ?? ME;
  }
  const p = store.person(id);
  if (p) {
    ME = p.id;
    ME_NAME = p.name;
  }
};

export const currentCaregiver = (): string => (resolveMe(), ME);

type Sheet = null | "rechazar" | "nota" | "privacidad";

/** Detecta episodios de idas y venidas: ≥5 estancias seguidas de ≤5 min. */
export const erraticEpisodes = (r: Resident) => {
  const segs = segments(r.rhythm);
  const out: { from: number; to: number; changes: number }[] = [];
  let run: typeof segs = [];
  const flush = () => {
    if (run.length >= 5) out.push({ from: run[0].from, to: run[run.length - 1].to, changes: run.length });
    run = [];
  };
  segs.forEach((s) => {
    if (s.to - s.from <= 5 && s.room !== "fuera") run.push(s);
    else flush();
  });
  flush();
  return out;
};

/** Nota que dejó coordinación al enviar la visita (#18). */
/** Quién envió la visita: el coordinador o e-Home (envío automático). */
const sentBy = (a: Alert): string => [...a.log].reverse().find((l) => l.action.startsWith("Enviada a"))?.actor ?? COORDINATOR;

export const coordNote = (a: Alert) => a.log.find((l) => l.action.startsWith("Enviada a"))?.comment;

/** La alerta de Carmen se ve, como mínimo, ya enviada a Laura: es el momento que cuenta esta app. */
const seen = (id: string) => (id === STORY_ALERT ? store.preview(id, "enviada") : store.alert(id));

const visitTag: Record<Visit["status"], { label: string; cls: string }> = {
  urgente: { label: "Urgente", cls: "crit" },
  "en curso": { label: "En curso", cls: "att" },
  programada: { label: "Programada", cls: "line" },
  retrasada: { label: "Retrasada", cls: "warn" },
  adelantada: { label: "Adelantada", cls: "line" },
  hecha: { label: "Hecha", cls: "ok" },
};

export class CaregiverApp extends View {
  static properties = { path: { attribute: false } };
  path: string[] = [];

  private sheet: Sheet = null;
  private comment = "";
  private reason = "";
  private result: VisitResult | "" = "";
  private listFilter: "todas" | "atencion" = "todas";
  private inbox: "activas" | "cerradas" = "activas";
  private histFilter: "todo" | "estancias" | "episodios" | "alertas" | "notas" = "todo";
  private histRange: "24h" | "7d" = "24h";

  private open(s: Sheet) {
    this.sheet = s;
    this.comment = "";
    this.reason = "";
    this.requestUpdate();
  }
  private close = () => {
    this.sheet = null;
    this.requestUpdate();
  };

  render() {
    resolveMe();
    const [screen = "agenda", id] = this.path;
    const mine = simFlags.multi ? store.state.alerts.filter((x) => x.assigneeId === ME && x.createdAt >= simFlags.start).sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0] : undefined;
    const focus = mine?.id ?? store.focusAlert()?.id ?? STORY_ALERT;
    switch (screen) {
      case "bloqueo":
        return this.lock();
      case "alerta":
        return this.alertScreen(id ?? focus);
      case "cierre":
        return this.closeScreen(id ?? focus);
      case "persona":
        return this.person(id ?? "r-carmen");
      case "historial":
        return this.history(id ?? "r-carmen");
      case "alertas":
        return this.withTabs("alertas", this.inboxScreen());
      case "usuarios":
        return this.withTabs("usuarios", this.people());
      default:
        return this.withTabs("agenda", this.agenda());
    }
  }

  /* ---------------------------------------------------------------- */

  private withTabs(active: "agenda" | "usuarios" | "alertas", body: TemplateResult) {
    const pending = store
      .previewStore("enviada")
      .alertsOf(ME)
      .filter((a) => a.status === "escalada").length;
    return html`<div class="m">
      <div class="m__scroll">${body}</div>
      <nav class="m-tabbar">
        <a class=${active === "agenda" ? "is-on" : ""} href="#/cuidador/agenda">${icon("calendar-clock")}<span>Hoy</span></a>
        <a class=${active === "usuarios" ? "is-on" : ""} href="#/cuidador/usuarios">${icon("users-round")}<span>Personas</span></a>
        <a class=${active === "alertas" ? "is-on" : ""} href="#/cuidador/alertas"
          >${icon("bell")}${pending ? html`<b class="m-tabbar__badge">${pending}</b>` : nothing}<span>Avisos</span></a
        >
      </nav>
    </div>`;
  }

  private shiftLabel = () => {
    const shift = store.person(ME)?.shift ?? "mañana";
    const hours = { mañana: "08:00 – 15:00", tarde: "15:00 – 22:00", noche: "22:00 – 08:00" }[shift];
    const wx = weatherAt(NOW);
    return html`${icon(shift === "noche" ? "moon" : "sun")} Turno de ${shift} · ${hours} · ${icon(wx.icon)} ${wx.temp} °C`;
  };

  /* ------------------------- Visita urgente (bloqueo) ------------------------- */

  private lock() {
    // En simulación: la última visita urgente que le han enviado, si la hay.
    const a = simFlags.active
      ? store.state.alerts.find((x) => x.assigneeId === ME && (x.status === "escalada" || x.status === "atendiendo"))
      : seen(STORY_ALERT);
    const r = a ? store.resident(a.residentId) : undefined;
    const date = simFlags.active ? longDate().toLowerCase() : "domingo, 6 de diciembre";
    const time = simFlags.active ? NOW_LABEL : "10:33";
    const sender = a && [...a.log].reverse().find((l) => l.action.startsWith("Enviada a"));
    const from = sender?.actor === "e-Home" ? "Coordinación no ha respondido y se te asigna" : `${(sender?.actor ?? COORDINATOR).split(" ")[0]} (coordinación) te envía`;
    if (!a || !r)
      return html`<div class="lock lock--day">
        <div class="lock__date">${date}</div>
        <div class="lock__time">${time}</div>
        <div class="lock__stack">
          <a class="notif notif--older" href="#/cuidador/agenda">
            <div class="notif__head"><span class="notif__app">${appIcon()}</span><span class="notif__name">E-HOME</span><span class="notif__when">ahora</span></div>
            <strong>Sin visitas urgentes</strong>
            <p>Toca para ver tu agenda.</p>
          </a>
        </div>
        <div class="lock__foot">
          <span class="lock__btn">${icon("flashlight")}</span>
          <span class="lock__swipe">Desliza hacia arriba para abrir</span>
          <span class="lock__btn">${icon("camera")}</span>
        </div>
      </div>`;
    return html`<div class="lock lock--day">
      <div class="lock__date">${date}</div>
      <div class="lock__time">${time}</div>
      <div class="lock__stack">
        <a class="notif notif--crit" href="#/cuidador/alerta/${a.id}">
          <div class="notif__head">
            <span class="notif__app">${appIcon()}</span>
            <span class="notif__name">E-HOME</span>
            <span class="notif__flag">${icon("navigation")} Visita urgente</span>
            <span class="notif__when">ahora</span>
          </div>
          <strong>${r.name} · a ${a.eta ?? 5} min</strong>
          <p>${simFlags.active ? `${from} la visita: ${a.title.toLowerCase()}.` : html`Rubén, desde coordinación, te envía la visita: ${a.title.toLowerCase()}. No contesta al teléfono. Toca para ver el contexto.`}</p>
        </a>
        ${simFlags.active ? nothing : html`<div class="notif notif--older">
          <div class="notif__head">
            <span class="notif__app">${appIcon()}</span>
            <span class="notif__name">E-HOME</span>
            <span class="notif__when">09:31</span>
          </div>
          <strong>Visita a Dolores Vila completada</strong>
          <p>Siguiente: Manuel Ferro a las 11:00.</p>
        </div>`}
      </div>
      <div class="lock__foot">
        <span class="lock__btn">${icon("flashlight")}</span>
        <span class="lock__swipe">Desliza hacia arriba para abrir</span>
        <span class="lock__btn">${icon("camera")}</span>
      </div>
    </div>`;
  }

  /* ------------------------- Agenda de hoy (#15) ------------------------- */

  private agenda() {
    const ps = store.previewStore("enviada");
    const list = ps.visitsOf(ME);
    const urgent = list.find((v) => v.status === "urgente");
    const ua = urgent?.alertId ? seen(urgent.alertId) : undefined;
    const rest = list.filter((v) => v !== urgent);
    return html`
      <header class="m-head">
        <div class="m-head__row"><span class="m-head__eyebrow">${this.shiftLabel()}</span>${avatar(ME_NAME, "sm")}</div>
        <h1 class="m-large">Hoy</h1>
      </header>
      ${urgent && ua
        ? html`<a class="vurg" href="#/cuidador/alerta/${ua.id}">
            <div class="vurg__top"><span class="sev sev--${severities[ua.severity].cls}">Visita urgente</span><span class="num">${urgent.time}</span></div>
            <div class="vurg__who">${avatar(store.resident(urgent.residentId)!.name, "md")}<div><b>${store.resident(urgent.residentId)!.name}</b><span>${ua.title} · a ${ua.eta ?? 5} min</span></div></div>
            <p class="vurg__note">${icon("headset")} <span><b>Rubén:</b> ${coordNote(ua) ?? "Revisa el contexto antes de entrar."}</span></p>
            <span class="vurg__go">${ua.status === "escalada" ? "Ver contexto y aceptar" : ua.status === "atendiendo" ? "Ver contexto · en camino" : "Ver resumen"} ${icon("chevron-right")}</span>
          </a>`
        : nothing}
      <h2 class="m-sec">Visitas <span>${rest.filter((v) => v.status !== "hecha").length} pendientes</span></h2>
      <div class="m-group">
        ${rest.map((v) => {
          const r = store.resident(v.residentId)!;
          const t = visitTag[v.status];
          return html`<a class="m-row vrow vrow--${v.status === "hecha" ? "done" : v.status}" href="#/cuidador/persona/${r.id}">
            <span class="vrow__t num">${v.time}</span>
            <span class="m-row__t">${r.name}<small>${v.note ?? v.kind}</small></span>
            <span class="tag tag--${t.cls}">${t.label}</span>
          </a>`;
        })}
      </div>
    `;
  }

  /* ------------------------- Mis personas ------------------------- */

  private statusLine(r: Resident) {
    if (r.privacyUntil) return html`${icon("eye-off")} Modo privacidad hasta las ${hhmm(r.privacyUntil)}`;
    return html`${icon(rooms[r.room].icon)} ${r.room === "fuera" ? "Fuera de casa" : rooms[r.room].label} · ${ago(r.lastActivity)}`;
  }

  private personRow(r: Resident) {
    const ps = store.previewStore("enviada");
    const tone = ps.tone(r);
    const a = ps.activeAlertFor(r.id);
    return html`<a class="m-person" href="#/cuidador/persona/${r.id}">
      ${avatar(r.name, "md", tone === "green" ? undefined : tone)}
      <div class="m-person__main">
        <div class="m-person__top">
          <strong>${r.name}</strong>
          ${a ? html`<span class="tag tag--${statuses[a.status].cls}">${statuses[a.status].label}</span>` : nothing}
        </div>
        <div class="m-person__line">${a ? html`<b class="txt--${severities[a.severity].cls}">${a.title}</b>` : this.statusLine(r)}</div>
        ${a ? html`<div class="m-person__line">${this.statusLine(r)}</div>` : nothing}
        <div class="m-person__tags">
          ${r.model.state === "aprendiendo" ? html`<span class="tag tag--learn">${icon("graduation-cap")} Calibrando · día ${r.model.day}/14</span>` : nothing}
          ${r.visitors ? html`<span class="tag">${icon("users")} Visita · ${r.visitors} móvil${r.visitors > 1 ? "es" : ""}</span>` : nothing}
        </div>
        ${ritmo(r.rhythm, { from: 1440 - 360, size: "sm", ticks: [] })}
      </div>
      ${icon("chevron-right", "m-chev")}
    </a>`;
  }

  private people() {
    const ps = store.previewStore("enviada");
    const mine = ps.caseloadOf(ME).filter((r) => r.id !== "r-pilar");
    const urgent = mine.filter((r) => ps.tone(r) !== "green");
    const calm = mine.filter((r) => ps.tone(r) === "green");
    const shown = this.listFilter === "atencion" ? urgent : mine;
    return html`
      <header class="m-head">
        <div class="m-head__row"><span class="m-head__eyebrow">${this.shiftLabel()}</span>${avatar(ME_NAME, "sm")}</div>
        <h1 class="m-large">Mis personas</h1>
      </header>

      <div class="m-seg" role="tablist">
        <button role="tab" class=${this.listFilter === "todas" ? "is-on" : ""} @click=${() => ((this.listFilter = "todas"), this.requestUpdate())}>
          Todas <em>${mine.length}</em>
        </button>
        <button role="tab" class=${this.listFilter === "atencion" ? "is-on" : ""} @click=${() => ((this.listFilter = "atencion"), this.requestUpdate())}>
          Necesitan atención <em>${urgent.length}</em>
        </button>
      </div>

      ${this.listFilter === "todas" && urgent.length ? html`<h2 class="m-sec">Necesitan atención</h2>` : nothing}
      <div class="m-list">${(this.listFilter === "todas" ? urgent : shown).map((r) => this.personRow(r))}</div>
      ${this.listFilter === "todas"
        ? html`<h2 class="m-sec">Sin novedades <span>Ritmo de las últimas 6 h</span></h2>
            <div class="m-list">${calm.map((r) => this.personRow(r))}</div>`
        : nothing}
    `;
  }

  /* ------------------------- Contexto previo (#18 · #15) ------------------------- */

  private alertScreen(id: string) {
    const a = seen(id);
    if (!a) return html`<div class="m"><p class="m-empty">Alerta no encontrada</p></div>`;
    const r = store.resident(a.residentId)!;
    const sev = severities[a.severity];
    const st = statuses[a.status];
    const family = store.person(r.familyId);
    const note = coordNote(a);
    const accepted = a.log.find((l) => l.action.startsWith("Acepta"));

    return html`<div class="m">
      <div class="m__scroll m__scroll--actions">
        <nav class="m-nav">
          <a class="m-nav__back" href="#/cuidador/agenda">${icon("chevron-left")} Hoy</a>
          <span class="m-nav__title">${a.id}</span>
          <button class="m-nav__icon" @click=${() => toast("Ubicación compartida con coordinación")}>${icon("share")}</button>
        </nav>

        <section class="al-hero al-hero--${sev.cls}">
          <div class="al-hero__tags">
            <span class="sev sev--${sev.cls}">Gravedad ${sev.label.toLowerCase()}</span>
            <span class="tag tag--${st.cls}">${icon(st.icon)} ${st.label}</span>
          </div>
          <a class="al-hero__who" href="#/cuidador/persona/${r.id}">${avatar(r.name, "sm")} ${r.name} · ${r.age} años <span>${r.conditions}</span></a>
          <h1>${a.title}</h1>
          <p>${a.summary}</p>
          <div class="al-hero__time">
            <span>${icon("clock")} ${hhmm(a.createdAt)} · hace ${elapsed(a.createdAt)}</span>
            ${a.weather ? html`<span>${icon("cloud")} ${a.weather}</span>` : nothing}
          </div>
          ${a.status === "atendiendo" && accepted
            ? html`<div class="al-onway">
                ${icon("navigation")}
                <span><b>${a.assigneeId === ME ? "Vas de camino" : `${store.person(a.assigneeId)?.short} va de camino`}</b> · llegada estimada ${plus(hhmm(accepted.at), a.eta ?? 6)}</span>
              </div>`
            : nothing}
        </section>

        ${note
          ? html`<div class="cnote">
              ${avatar(sentBy(a), "sm")}
              <div><b>${sentBy(a) === "e-Home" ? "e-Home · envío automático" : `${sentBy(a).split(" ")[0]} · coordinación`}</b><p>${note}</p></div>
            </div>`
          : nothing}

        <a class="m-card addr" @click=${(e: Event) => (e.preventDefault(), toast("Abriendo la ruta en el navegador…"))} href="#">
          <span class="addr__ic">${icon("navigation-2")}</span>
          <span class="addr__t"><b>${r.address}</b><span>${r.district} · Vigo · ≈${a.eta ?? 5} min en coche</span></span>
          <span class="addr__go">Cómo llegar</span>
        </a>

        ${a.timeline?.length
          ? html`<h2 class="m-sec">Últimas 12 horas <span>Antes de entrar</span></h2>
              <div class="m-card">
                <ol class="ctx">
                  ${a.timeline.map(
                    (t) => html`<li class="ctx__i ${t.tone ? `ctx__i--${t.tone}` : ""}">
                      <span class="ctx__t num">${t.at}</span>
                      <span class="ctx__ic">${icon(t.icon)}</span>
                      <span class="ctx__b"><b>${t.title}</b><span>${t.text}</span></span>
                    </li>`,
                  )}
                </ol>
                <div class="m-card__viz">
                  ${ritmo(r.rhythm, { from: 1440 - 720, usual: r.usual, labels: !!r.usual.length, size: "lg", ticks: [1440 - 720, 1440 - 540, 1440 - 360, 1440 - 180, 1440] })}
                </div>
              </div>`
          : nothing}

        <h2 class="m-sec">Por qué ha saltado <span>${a.sources.length} fuentes coinciden</span></h2>
        <div class="m-card m-card--flush">
          ${a.sources.map(
            (s) => html`<div class="src">
              <span class="src__ic">${icon(s.icon)}</span>
              <span class="src__txt"><b>${s.label}</b><span>${s.detail}</span></span>
              <span class="src__at num">${s.at}</span>
              ${icon("check", "src__ok")}
            </div>`,
          )}
        </div>

        <h2 class="m-sec">Qué esperábamos</h2>
        <div class="m-card">
          <div class="cmp">
            <div><span class="cmp__k">Lo habitual</span><p>${a.expected}</p></div>
            <div><span class="cmp__k cmp__k--now">Lo que ha pasado</span><p>${a.observed}</p></div>
          </div>
        </div>

        ${a.path && !a.timeline
          ? html`<h2 class="m-sec">Recorrido en casa <span>${a.path.length - 1} cambios de estancia</span></h2>
              <div class="m-card m-card--plan">${floorplan(r.room, { path: a.path })}</div>`
          : nothing}

        <h2 class="m-sec">Contactar</h2>
        <div class="m-group">
          <button class="m-row" @click=${() => toast(`Llamando a ${r.short}…`)}>
            <span class="m-row__ic m-row__ic--ink">${icon("phone")}</span>
            <span class="m-row__t">Llamar a ${r.short}<small>Fijo de casa</small></span>
            ${icon("chevron-right", "m-chev")}
          </button>
          ${family
            ? html`<button class="m-row" @click=${() => toast(`Llamando a ${family.short}…`)}>
                <span class="m-row__ic">${icon("phone")}</span>
                <span class="m-row__t">${family.name}<small>${family.title} · ${a.familyNotified ? "ya tiene el aviso" : "sin avisar"}</small></span>
                ${icon("chevron-right", "m-chev")}
              </button>`
            : nothing}
          <button class="m-row" @click=${() => toast("Llamando a coordinación…")}>
            <span class="m-row__ic">${icon("headset")}</span>
            <span class="m-row__t">Coordinación<small>${simFlags.active ? (store.state.people.find((p) => p.role === "coordinador" && p.onShift)?.name ?? COORDINATOR) : COORDINATOR}</small></span>
            ${icon("chevron-right", "m-chev")}
          </button>
        </div>

        <h2 class="m-sec">Registro</h2>
        <ol class="log">
          ${a.log.map(
            (l) => html`<li>
              <span class="log__t num">${hhmm(l.at)}</span>
              <span class="log__b"><b>${l.actor}</b> ${l.action}${l.comment ? html`<q>${l.comment}</q>` : nothing}</span>
            </li>`,
          )}
        </ol>
      </div>

      ${this.alertActions(a)} ${this.sheet === "rechazar" ? this.rejectSheet(a) : nothing}
    </div>`;
  }

  private alertActions(a: Alert) {
    if (a.status === "escalada" && a.assigneeId === ME) {
      return html`<div class="m-actions">
        <button
          class="btn btn--primary btn--xl"
          @click=${() => {
            if (a.id === STORY_ALERT) store.advance(a.id, "en-camino");
            else store.act(a.id, "aceptar", { actor: ME_NAME });
            toast("Aceptada · coordinación y familia informadas");
          }}
        >
          ${icon("navigation")} Aceptar visita
        </button>
        <button class="btn btn--ghost" @click=${() => this.open("rechazar")}>${icon("x")} No puedo ir</button>
      </div>`;
    }
    if (a.status === "atendiendo") {
      return html`<div class="m-actions">
        <button class="btn btn--ok btn--xl" @click=${() => go(`cuidador/cierre/${a.id}`)}>${icon("circle-check")} Cerrar la visita</button>
      </div>`;
    }
    if (a.status === "resuelta" || a.status === "normal") {
      const last = [...a.log].reverse().find((l) => l.actor !== "e-Home");
      return html`<div class="m-actions m-actions--done">
        <span class="tag tag--${statuses[a.status].cls}">${icon(statuses[a.status].icon)} ${a.result ? results[a.result].label : statuses[a.status].label}</span>
        <span>${last ? `${last.actor} · ${hhmm(last.at)}` : ""}</span>
      </div>`;
    }
    return nothing;
  }

  private rejectSheet(a: Alert) {
    const reasons = ["Estoy en otra visita y no puedo dejarla", "No llego a tiempo", "Problema con el coche"];
    return this.sheetFrame(
      "No puedo ir",
      html`<p class="sheet__lead">La visita vuelve a coordinación.</p>
        <div class="choice">
          ${reasons.map(
            (x) => html`<button class="choice__opt${this.reason === x ? " is-on" : ""}" @click=${() => ((this.reason = x), this.requestUpdate())}>
              <span class="choice__radio"></span>${x}
            </button>`,
          )}
        </div>`,
      html`<button
        class="btn btn--primary btn--xl"
        ?disabled=${!this.reason}
        @click=${() => {
          if (a.id === STORY_ALERT) store.advance(a.id, "enviada");
          store.act(a.id, "rechazar", { actor: ME_NAME, comment: this.reason });
          this.close();
          toast("Devuelta a coordinación");
          go("cuidador/agenda");
        }}
      >
        Devolver a coordinación
      </button>`,
    );
  }

  /* ------------------------- Cierre rápido (#18) ------------------------- */

  private closeScreen(id: string) {
    const a = id === STORY_ALERT ? store.preview(id, "en-camino") : store.alert(id);
    if (!a) return html`<div class="m"><p class="m-empty">Alerta no encontrada</p></div>`;
    const r = store.resident(a.residentId)!;
    const done = a.status === "resuelta" || a.status === "normal";
    const quick = ["Tensión baja", "Ha desayunado", "Avisar a su médico", "Desorientada"];
    const choose = (k: VisitResult) => () => ((this.result = k), this.requestUpdate());
    const options: VisitResult[] = ["estable", "seguimiento", "urgencias"];
    return html`<div class="m">
      <div class="m__scroll m__scroll--actions">
        <nav class="m-nav">
          <a class="m-nav__back" href="#/cuidador/alerta/${a.id}">${icon("chevron-left")} Contexto</a>
          <span class="m-nav__title">Cerrar la visita</span><span></span>
        </nav>
        <header class="pp pp--sm">
          ${avatar(r.name, "md")}
          <div><h1>${r.name}</h1><p>${a.title} · llegaste a las ${plus(hhmm(a.log.find((l) => l.action.startsWith("Acepta"))?.at ?? a.createdAt), a.eta ?? 6)}</p></div>
        </header>
        ${done
          ? html`<div class="m-card closed">
              <span class="closed__ic">${icon("circle-check")}</span>
              <b>Visita cerrada · ${a.result ? results[a.result].label : statuses[a.status].label}</b>
              <p>${[...a.log].reverse().find((l) => l.comment)?.comment ?? ""}</p>
              <span class="closed__f">${icon("bell-ring")} Enviado a coordinación y a la familia.</span>
            </div>`
          : html`<h2 class="m-sec"><b><span class="stepn">1</span>¿Cómo está?</b></h2>
              <div class="res">
                ${options.map(
                  (k) => html`<button class="res__o res__o--${results[k].cls}${this.result === k ? " is-on" : ""}" @click=${choose(k)}>
                    <span class="res__ic">${icon(results[k].icon)}</span><b>${results[k].label}</b>${this.result === k ? icon("check", "res__ok") : nothing}
                  </button>`,
                )}
              </div>
              <h2 class="m-sec"><b><span class="stepn">2</span>Comentario</b> <span>Opcional</span></h2>
              <div class="chips chips--wrap">
                ${quick.map(
                  (q) => html`<button
                    class="chip${this.comment.includes(q) ? " is-on" : ""}"
                    @click=${() => {
                      this.comment = this.comment.includes(q) ? this.comment.replace(q, "").replace(/^[.\s]+|[.\s]+$/g, "") : [this.comment, q].filter(Boolean).join(". ");
                      this.requestUpdate();
                    }}
                  >
                    ${q}
                  </button>`,
                )}
              </div>
              <label class="field field--m">
                <textarea
                  rows="3"
                  placeholder="Ej.: Mareada al levantarse, tensión 95/60. Ha desayunado conmigo."
                  .value=${this.comment}
                  @input=${(e: Event) => (this.comment = (e.target as HTMLTextAreaElement).value)}
                ></textarea>
              </label>
              <p class="m-foot m-foot--left">${icon("bell-ring")} Al cerrar se resuelve en el panel y se avisa a ${store.person(r.familyId)?.short ?? "la familia"}.</p>`}
      </div>
      ${done
        ? html`<div class="m-actions"><a class="btn btn--ghost btn--xl" href="#/cuidador/agenda">Volver a la agenda</a></div>`
        : html`<div class="m-actions">
            <button
              class="btn btn--ok btn--xl"
              ?disabled=${!this.result}
              @click=${() => {
                const result = this.result as VisitResult;
                if (a.id === STORY_ALERT) store.advance(a.id, "cerrada", { result, comment: this.comment || undefined });
                else store.act(a.id, "resolver", { actor: ME_NAME, result, comment: this.comment });
                this.result = "";
                this.comment = "";
                toast("Visita cerrada · familia avisada");
              }}
            >
              ${icon("circle-check")} Cerrar visita
            </button>
          </div>`}
    </div>`;
  }

  private sheetFrame(title: string, body: TemplateResult, action: TemplateResult) {
    return html`<div class="sheet-wrap" @click=${(e: Event) => e.target === e.currentTarget && this.close()}>
      <div class="sheet" role="dialog" aria-label=${title}>
        <span class="sheet__grab"></span>
        <div class="sheet__head">
          <h3>${title}</h3>
          <button class="sheet__x" @click=${this.close} aria-label="Cerrar">${icon("x")}</button>
        </div>
        <div class="sheet__body">${body}</div>
        <div class="sheet__foot">${action}</div>
      </div>
    </div>`;
  }

  /* ------------------------- Ficha de persona ------------------------- */

  private person(id: string) {
    const r = store.resident(id);
    if (!r) return html`<div class="m"><p class="m-empty">Persona no encontrada</p></div>`;
    const ps = store.previewStore("enviada");
    const a = ps.activeAlertFor(r.id);
    const tone = ps.tone(r);
    const family = store.person(r.familyId);
    const learning = r.model.state === "aprendiendo";
    const notes = store.notesOf(r.id).slice(0, 2);

    return html`<div class="m">
      <div class="m__scroll">
        <nav class="m-nav">
          <a class="m-nav__back" href="#/cuidador/usuarios">${icon("chevron-left")} Personas</a>
          <span class="m-nav__title"></span>
          <a class="m-nav__icon" href="#/cuidador/historial/${r.id}" aria-label="Historial">${icon("history")}</a>
        </nav>

        <header class="pp">
          ${avatar(r.name, "lg", tone === "green" ? undefined : tone)}
          <div>
            <h1>${r.name}</h1>
            <p>${r.age} años · ${r.address}</p>
          </div>
        </header>

        ${a
          ? html`<a class="m-alertbar m-alertbar--${severities[a.severity].cls}" href="#/cuidador/alerta/${a.id}">
              <span class="m-alertbar__icon">${icon(alertTypes[a.type].icon)}</span>
              <span class="m-alertbar__txt"><b>${a.title}</b><span>${statuses[a.status].label} · ${hhmm(a.createdAt)}</span></span>
              <span class="m-alertbar__go">Abrir</span>
            </a>`
          : nothing}
        ${learning
          ? html`<div class="learn">
              <div class="learn__top">${icon("graduation-cap")}<b>Calibrando su rutina</b><span class="num">Día ${r.model.day} de 14</span></div>
              <div class="learn__bar"><i style="width:${(r.model.day / 14) * 100}%"></i></div>
              <p>Hasta el día 14 solo se generan <b>alertas críticas</b>, como una salida de casa de madrugada.</p>
            </div>`
          : nothing}

        <h2 class="m-sec">Ahora <span>actualizado ${ago(r.lastActivity)}</span></h2>
        <div class="m-card m-card--plan">
          <div class="now">
            <span class="now__room" style="--rc:${rooms[r.room].color}">${icon(rooms[r.room].icon)} ${r.privacyUntil ? "En pausa" : rooms[r.room].label}</span>
            <span class="now__since">desde las ${hhmm(r.lastActivity)}</span>
          </div>
          ${floorplan(r.room, { dim: !!r.privacyUntil })}
        </div>

        <div class="tiles">
          <div class="tile">
            <span class="tile__k">${icon("users")} Visitas</span>
            <b>${r.visitors ? `${r.visitors} móvil${r.visitors > 1 ? "es" : ""}` : "Nadie"}</b>
            <small>${r.visitors ? "Alertas de movimiento ajustadas" : "Sin visitas"}</small>
          </div>
          <div class="tile">
            <span class="tile__k">${icon("brain")} Rutina</span>
            <b>${learning ? `Día ${r.model.day}/14` : `${r.model.day} días`}</b>
            <small>${learning ? "Solo alertas críticas" : "Rutina aprendida"}</small>
          </div>
        </div>

        <h2 class="m-sec">Últimas 24 horas <a href="#/cuidador/historial/${r.id}">Historial</a></h2>
        <div class="m-card">
          ${ritmo(r.rhythm, { usual: r.usual, labels: !!r.usual.length, size: "lg" })}
          ${learning ? html`<p class="m-card__note">Todavía no hay una rutina habitual con la que comparar.</p>` : nothing}
          <div class="m-card__legend">${roomLegend()}</div>
        </div>

        <h2 class="m-sec">Contacto</h2>
        <div class="m-group">
          ${family
            ? html`<button class="m-row" @click=${() => toast(`Llamando a ${family.short}…`)}>
                ${avatar(family.name, "sm")}
                <span class="m-row__t">${family.name}<small>${family.title}</small></span>
                <span class="m-row__ic m-row__ic--ink">${icon("phone")}</span>
              </button>`
            : nothing}
          <button class="m-row" @click=${() => this.open("privacidad")}>
            <span class="m-row__ic">${icon("eye-off")}</span>
            <span class="m-row__t">Modo privacidad<small>${r.privacyUntil ? `Activo hasta las ${hhmm(r.privacyUntil)}` : "Pausa la monitorización durante una visita"}</small></span>
            <span class="switch${r.privacyUntil ? " is-on" : ""}"><i></i></span>
          </button>
        </div>

        ${notes.length
          ? html`<h2 class="m-sec">Notas recientes <a href="#/cuidador/historial/${r.id}">Ver todas</a></h2>
              ${notes.map(
                (n) => html`<div class="note">
                  <div class="note__h">${avatar(n.author, "xs")} <b>${n.author}</b><span>${ago(n.at)}</span></div>
                  <p>${n.text}</p>
                </div>`,
              )}`
          : nothing}
        <div class="m-pad"></div>
      </div>
      ${this.sheet === "privacidad" ? this.privacySheet(r) : nothing}
    </div>`;
  }

  private privacySheet(r: Resident) {
    if (r.privacyUntil) {
      return this.sheetFrame(
        "Modo privacidad activo",
        html`<p class="sheet__lead">La monitorización de ${r.short} está en pausa hasta las <b>${hhmm(r.privacyUntil)}</b>.</p>`,
        html`<button
          class="btn btn--primary btn--xl"
          @click=${() => {
            store.setPrivacy(r.id, null, ME_NAME);
            this.close();
            toast("Monitorización reanudada");
          }}
        >
          Reanudar ahora
        </button>`,
      );
    }
    const opts = [1, 2, 4];
    return this.sheetFrame(
      "Pausar la monitorización",
      html`<p class="sheet__lead">Durante la pausa <b>solo sigue activa la alerta de inactividad prolongada</b>. Se reanuda automáticamente.</p>
        <div class="choice">
          ${opts.map(
            (h) => html`<button class="choice__opt${this.reason === String(h) ? " is-on" : ""}" @click=${() => ((this.reason = String(h)), this.requestUpdate())}>
              <span class="choice__radio"></span>${h} hora${h > 1 ? "s" : ""}<em>hasta las ${plus(NOW_LABEL, h * 60)}</em>
            </button>`,
          )}
        </div>`,
      html`<button
        class="btn btn--primary btn--xl"
        ?disabled=${!this.reason}
        @click=${() => {
          store.setPrivacy(r.id, Number(this.reason), ME_NAME);
          this.close();
          toast("Modo privacidad activado");
        }}
      >
        ${icon("eye-off")} Activar pausa
      </button>`,
    );
  }

  /* ------------------------- Historial ------------------------- */

  private history(id: string) {
    const r = store.resident(id);
    if (!r) return html`<div class="m"><p class="m-empty">Persona no encontrada</p></div>`;
    type Ev = { t: number; kind: "estancias" | "episodios" | "alertas" | "notas"; tpl: TemplateResult };
    const evs: Ev[] = [];
    const offOf = (iso: string) => 1440 - minutesSince(iso);
    const inWindow = (iso: string) => minutesSince(iso) < 1440;

    segments(r.rhythm).forEach((s) => {
      const dur = s.to - s.from;
      if (dur < 6 && s.room !== "fuera") return;
      evs.push({
        t: s.from,
        kind: "estancias",
        tpl: html`<span class="tl__dot" style="background:${rooms[s.room].color}"></span>
          <div class="tl__b">
            <b>${rooms[s.room].label}</b>
            <span>${clockAt(s.from)} – ${s.to >= 1440 ? "ahora" : clockAt(s.to)} · ${dur >= 60 ? `${Math.floor(dur / 60)} h ${dur % 60} min` : `${dur} min`}</span>
          </div>`,
      });
    });
    erraticEpisodes(r).forEach((e) =>
      evs.push({
        t: e.from,
        kind: "episodios",
        tpl: html`<span class="tl__dot tl__dot--ep">${icon("route")}</span>
          <div class="tl__b tl__card tl__card--ep">
            <b>Idas y venidas</b>
            <span>${clockAt(e.from)} – ${clockAt(e.to)} · ${e.changes} cambios de estancia en ${e.to - e.from} min</span>
          </div>`,
      }),
    );
    store
      .alertsFor(r.id)
      .filter((a) => inWindow(a.createdAt))
      .forEach((a) =>
        evs.push({
          t: offOf(a.createdAt),
          kind: "alertas",
          tpl: html`<span class="tl__dot tl__dot--${severities[a.severity].cls}">${icon(alertTypes[a.type].icon)}</span>
            <a class="tl__b tl__card" href="#/cuidador/alerta/${a.id}">
              <b>${a.title}</b>
              <span>${hhmm(a.createdAt)} · Gravedad ${severities[a.severity].label.toLowerCase()} · <span class="txt--${statuses[a.status].cls}">${statuses[a.status].label}</span></span>
            </a>`,
        }),
      );
    store
      .notesOf(r.id)
      .filter((n) => inWindow(n.at))
      .forEach((n) =>
        evs.push({
          t: offOf(n.at),
          kind: "notas",
          tpl: html`<span class="tl__dot tl__dot--note">${icon("notebook-pen")}</span>
            <div class="tl__b tl__card tl__card--note">
              <b>${n.author}</b><span>${hhmm(n.at)}</span>
              <p>${n.text}</p>
            </div>`,
        }),
      );

    const shown = evs.filter((e) => this.histFilter === "todo" || e.kind === this.histFilter).sort((a, b) => b.t - a.t);
    const filters: [typeof this.histFilter, string][] = [
      ["todo", "Todo"],
      ["estancias", "Estancias"],
      ["episodios", "Episodios"],
      ["alertas", "Alertas"],
      ["notas", "Notas"],
    ];
    const days = ["Dom 6", "Sáb 5", "Vie 4", "Jue 3", "Mié 2", "Mar 1", "Lun 30"];

    return html`<div class="m">
      <div class="m__scroll">
        <nav class="m-nav">
          <a class="m-nav__back" href="#/cuidador/persona/${r.id}">${icon("chevron-left")} ${r.short}</a>
          <span class="m-nav__title">Historial</span>
          <button class="m-nav__icon" @click=${() => this.open("nota")} aria-label="Nueva nota">${icon("square-pen")}</button>
        </nav>

        <div class="m-seg m-seg--top">
          <button class=${this.histRange === "24h" ? "is-on" : ""} @click=${() => ((this.histRange = "24h"), this.requestUpdate())}>Últimas 24 h</button>
          <button class=${this.histRange === "7d" ? "is-on" : ""} @click=${() => ((this.histRange = "7d"), this.requestUpdate())}>7 días</button>
        </div>

        ${this.histRange === "7d"
          ? html`<div class="m-card week">
              ${days.map(
                (d, i) => html`<div class="week__row">
                  <span class="week__d">${d}</span>
                  ${ritmo(i === 0 ? r.rhythm : r.usual.length ? r.usual : r.rhythm, { size: "md", ticks: i === days.length - 1 ? undefined : [] })}
                </div>`,
              )}
              <div class="m-card__legend">${roomLegend()}</div>
            </div>
            <p class="m-foot m-foot--left">Cada fila va de las ${NOW_LABEL} a las ${NOW_LABEL} del día siguiente.</p>`
          : html`<div class="m-card">${ritmo(r.rhythm, { size: "lg" })}</div>
              <div class="chips">
                ${filters.map(
                  ([k, l]) => html`<button class="chip${this.histFilter === k ? " is-on" : ""}" @click=${() => ((this.histFilter = k), this.requestUpdate())}>
                    ${l}<em>${k === "todo" ? evs.length : evs.filter((e) => e.kind === k).length}</em>
                  </button>`,
                )}
              </div>
              <ol class="tl">
                ${shown.map((e) => html`<li class="tl__i tl__i--${e.kind}">${e.tpl}</li>`)}
              </ol>`}
        <div class="m-pad"></div>
      </div>
      <button class="fab" @click=${() => this.open("nota")}>${icon("plus")} Nota</button>
      ${this.sheet === "nota"
        ? this.sheetFrame(
            "Nota de visita",
            html`<p class="sheet__lead">La verán los demás cuidadores de ${r.short} y coordinación.</p>
              <label class="field">
                <span>Observaciones</span>
                <textarea
                  rows="5"
                  placeholder="Ej.: Ha comido bien. Comenta que le duele la rodilla."
                  .value=${this.comment}
                  @input=${(e: Event) => (this.comment = (e.target as HTMLTextAreaElement).value)}
                ></textarea>
              </label>`,
            html`<button
              class="btn btn--primary btn--xl"
              @click=${() => {
                store.addNote(r.id, this.comment || "Llamada de control: todo bien.", ME_NAME);
                this.histFilter = "notas";
                this.close();
                toast("Nota guardada");
              }}
            >
              Guardar nota
            </button>`,
          )
        : nothing}
    </div>`;
  }

  /* ------------------------- Avisos ------------------------- */

  private inboxScreen() {
    const all = store.previewStore("enviada").alertsOf(ME);
    const active = all.filter((a) => ACTIVE.includes(a.status));
    const closed = all.filter((a) => !ACTIVE.includes(a.status));
    const list = this.inbox === "activas" ? active : closed;
    return html`
      <header class="m-head">
        <div class="m-head__row"><span class="m-head__eyebrow">${this.shiftLabel()}</span>${avatar(ME_NAME, "sm")}</div>
        <h1 class="m-large">Avisos</h1>
      </header>
      <div class="m-seg">
        <button class=${this.inbox === "activas" ? "is-on" : ""} @click=${() => ((this.inbox = "activas"), this.requestUpdate())}>Activos <em>${active.length}</em></button>
        <button class=${this.inbox === "cerradas" ? "is-on" : ""} @click=${() => ((this.inbox = "cerradas"), this.requestUpdate())}>Cerrados hoy <em>${closed.length}</em></button>
      </div>
      <div class="m-list m-list--cards">
        ${list.length === 0 ? html`<p class="m-empty">${icon("check-check")} Nada pendiente.</p>` : nothing}
        ${list.map((a) => {
          const r = store.resident(a.residentId)!;
          const last = [...a.log].reverse().find((l) => l.actor !== "e-Home");
          return html`<a class="acard acard--${severities[a.severity].cls}" href="#/cuidador/alerta/${a.id}">
            <div class="acard__top">
              <span class="sev sev--${severities[a.severity].cls}">${severities[a.severity].label}</span>
              <span class="acard__t num">${hhmm(a.createdAt)}</span>
            </div>
            <div class="acard__main">
              ${avatar(r.name, "sm")}
              <div>
                <b>${r.name}</b>
                <span>${icon(alertTypes[a.type].icon)} ${a.title}</span>
              </div>
            </div>
            <div class="acard__foot">
              <span class="tag tag--${statuses[a.status].cls}">${icon(statuses[a.status].icon)} ${statuses[a.status].label}</span>
              ${last ? html`<span class="acard__who">${last.actor.split(" ")[0]} · ${hhmm(last.at)}</span>` : nothing}
            </div>
            ${last?.comment ? html`<q class="acard__q">${last.comment}</q>` : nothing}
          </a>`;
        })}
      </div>
    `;
  }
}

customElements.define("caregiver-app", CaregiverApp);

export { at, go };
