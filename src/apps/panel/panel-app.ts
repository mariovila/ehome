import { html, nothing, type TemplateResult } from "lit";
import { View } from "../../lib/base";
import { icon } from "../../lib/icon";
import { store, ACTIVE, etaTo } from "../../state/store";
import { ago, elapsed, hhmm, minutesSince, NOW, NOW_LABEL, plus } from "../../lib/clock";
import { simFlags } from "../../sim/flags";
import { alertTypes, deviceKinds, results, roleLabels, rooms, severities, statuses } from "../../lib/labels";
import { avatar, battery, cityMap, floorplan, ritmo, roomLegend, spark, stackedBars } from "../../ui/viz";
import { toast } from "../../lib/toast";
import { go } from "../../lib/router";
import { logoMark } from "../shell";
import { companyCard, handoverView } from "./company";
import { rainUntil, weatherAt } from "../../sim/weather";
import type { Alert, PermLevel, Resident, Role, Sensitivity } from "../../data/types";

/** Quién está al mando del panel: Rubén en el storyboard; en simulación, el coordinador de turno. */
let ME = "Rubén Otero";
const SHIFT_HOURS = { mañana: "08:00 – 15:00", tarde: "15:00 – 22:00", noche: "22:00 – 08:00" } as const;
const currentShift = (): keyof typeof SHIFT_HOURS => {
  if (!simFlags.active) return "mañana";
  const h = NOW.getHours();
  return h >= 8 && h < 15 ? "mañana" : h >= 15 && h < 22 ? "tarde" : "noche";
};
const ADMIN = "Uxía Nogueira";

const sensLabels: Record<Sensitivity["type"], { label: string; help: string }> = {
  salida: { label: "Salida de casa fuera de rutina", help: "Puerta + ausencia de presencia" },
  nocturna: { label: "Actividad nocturna inusual", help: "Movimiento fuera del dormitorio en horario de sueño" },
  inactividad: { label: "Inactividad prolongada", help: "Umbral según franja horaria y estancia" },
  erratico: { label: "Movimiento errático", help: "Cambios repetidos de estancia sin actividad" },
  rutina: { label: "Cambios bruscos de rutina", help: "Comidas, sueño o salidas muy distintas a lo habitual" },
  dispositivo: { label: "Avisos de dispositivos", help: "Batería y conectividad (van al equipo técnico)" },
};

export class PanelApp extends View {
  static properties = { path: { attribute: false } };
  path: string[] = [];

  private selected = "AL-3107";
  private alertTab: "activas" | "hoy" = "activas";
  private pick = "";
  private note = "";
  private handNote = "";
  private q = "";
  private episodesMode: "semanal" | "mensual" = "semanal";
  private drawer: null | { kind: "alta" } | { kind: "asignar"; id: string } | { kind: "escalar"; id: string } | { kind: "resolver"; id: string } = null;
  private draft = { name: "", age: "", address: "", district: "Centro", conditions: "", contact: "", doctor: "", caregivers: new Set<string>() };

  render() {
    ME = simFlags.active ? (store.state.people.find((p) => p.role === "coordinador" && p.onShift)?.name ?? "Rubén Otero") : "Rubén Otero";
    const [screen = "alertas", id, sub] = this.path;
    let body: TemplateResult;
    let crumbs: TemplateResult;
    switch (screen) {
      case "personas":
        body = this.residents();
        crumbs = html`<span>Personas usuarias</span>`;
        break;
      case "persona": {
        const r = store.resident(id ?? "r-carmen");
        body = r ? this.resident(r, sub === "ajustes" ? "ajustes" : "resumen") : html`<p>No encontrada</p>`;
        crumbs = html`<a href="#/panel/personas">Personas usuarias</a>${icon("chevron-right")}<span>${r?.name}</span>`;
        break;
      }
      case "equipo":
        body = this.team();
        crumbs = html`<span>Equipo, roles y permisos</span>`;
        break;
      case "metricas":
        body = this.metrics();
        crumbs = html`<span>Métricas del servicio</span>`;
        break;
      case "relevo":
        body = handoverView(ME, this.handNote, (v) => (this.handNote = v), () => {
          const next = ME.startsWith("Iria") ? "Rubén Otero" : "Iria Castro";
          store.handover(ME, next, currentShift(), this.handNote || "Sin pendientes.");
          this.handNote = "";
          toast(`Turno entregado a ${next.split(" ")[0]}`);
        });
        crumbs = html`<span>Relevo de turno</span>`;
        break;
      case "dispositivos":
        body = this.devices();
        crumbs = html`<span>Dispositivos</span>`;
        break;
      case "escalar":
      case "resolver":
        this.selected = id ?? this.selected;
        body = this.alerts();
        crumbs = html`<a href="#/panel/alertas">Panel de control</a>${icon("chevron-right")}<span>${screen === "escalar" ? "Escalar a un cuidador" : "Resolver desde la central"}</span>`;
        break;
      default:
        body = this.alerts();
        crumbs = html`<span>Panel de control</span>`;
    }
    const routeDrawer = screen === "escalar" || screen === "resolver" ? { kind: screen, id: id ?? this.selected } : null;
    return html`<div class="pn">
      ${this.sidebar(screen)}
      <div class="pn__main">
        <header class="pn-top">
          <nav class="pn-top__crumbs">${crumbs}</nav>
          <label class="pn-search">
            ${icon("search")}
            <input placeholder="Buscar persona, alerta o dispositivo" .value=${this.q} @input=${(e: Event) => ((this.q = (e.target as HTMLInputElement).value), this.requestUpdate())} />
            <kbd>⌘K</kbd>
          </label>
          ${(() => {
            const wx = weatherAt(NOW);
            const until = rainUntil(NOW);
            return html`<span class="pn-wx" title=${until ? `Lluvia hasta las ${until} · MeteoGalicia` : "MeteoGalicia"}>${icon(wx.icon)} Vigo · ${wx.temp} °C${until ? html` · <b>lluvia hasta las ${until}</b>` : ` · ${wx.sky}`}</span>`;
          })()}
          <span class="pn-live"><i></i> En directo</span>
          <span class="pn-top__clock num">${simFlags.active ? `${new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short" }).format(NOW).replace(/\./g, "")} · ${NOW_LABEL}` : "dom 6 dic · 10:32"}</span>
        </header>
        <div class="pn__body">${body}</div>
      </div>
      ${this.drawerView(routeDrawer as typeof this.drawer)}
    </div>`;
  }

  /* ---------------------------------------------------------------- */

  private sidebar(active: string) {
    const act = store.activeAlerts().filter((a) => a.type !== "dispositivo");
    const unattended = act.filter((a) => a.status === "nueva").length;
    const devIssues = store.deviceIssues().length + store.state.hubs.filter((h) => !h.online).length;
    const item = (id: string, label: string, ic: string, badge?: number, crit?: boolean) =>
      html`<a class="pn-nav__i${active === id || (id === "personas" && active === "persona") ? " is-on" : ""}" href="#/panel/${id}">
        ${icon(ic)}<span>${label}</span>${badge ? html`<b class=${crit ? "is-crit" : ""}>${badge}</b>` : nothing}
      </a>`;
    return html`<aside class="pn-side">
      <div class="pn-org">
        ${logoMark(28)}
        <div><b>Coidar</b><span>Cuidado a domicilio · Vigo</span></div>
        ${icon("chevrons-up-down")}
      </div>
      <nav class="pn-nav">
        <span class="pn-nav__h">Turno</span>
        ${item("alertas", "Panel de control", "siren", unattended || act.length, unattended > 0)}
        ${item("personas", "Personas usuarias", "users-round", store.state.residents.length)}
        ${item("relevo", "Relevo de turno", "clipboard-list")}
        <span class="pn-nav__h">Servicio</span>
        ${item("metricas", "Métricas", "chart-column")}
        ${item("equipo", "Equipo y permisos", "shield-user")}
        ${item("dispositivos", "Dispositivos", "radio-tower", devIssues)}
      </nav>
      <div class="pn-shift">
        <div class="pn-shift__h"><span>Turno de ${currentShift()}</span><span class="num">${SHIFT_HOURS[currentShift()]}</span></div>
        ${store
          .staff("cuidador")
          .filter((p) => p.onShift)
          .map((p) => {
            const st = this.staffState(p.id);
            return html`<div class="pn-shift__p">
              ${avatar(p.name, "xs")}<span>${p.name}</span>
              <em class=${st.busy ? "is-busy" : ""}>${st.label}</em>
            </div>`;
          })}
      </div>
      <div class="pn-me">${avatar(ME, "sm")}<div><b>${ME}</b><span>${ME.startsWith("Iria") ? "Coordinadora" : "Coordinador"} SAD · ${currentShift()}</span></div>${icon("settings")}</div>
    </aside>`;
  }

  /** Qué está haciendo un cuidador ahora (para el turno y para escalar). */
  private staffState(id: string): { label: string; busy: boolean } {
    const urgent = store.state.alerts.find((a) => a.assigneeId === id && (a.status === "atendiendo" || a.status === "escalada"));
    if (urgent) return { label: urgent.status === "escalada" ? "Aviso enviado" : `Urgente · ${store.resident(urgent.residentId)?.short}`, busy: true };
    const now = store.state.visits.find((v) => v.caregiverId === id && v.status === "en curso");
    if (now) return { label: `En visita · ${store.resident(now.residentId)?.short}`, busy: false };
    return { label: "Entre visitas", busy: false };
  }

  /* ====================== Panel de control (#12 · #9 · #15) ====================== */

  private alerts() {
    const all = store.sortAlerts(store.state.alerts.filter((a) => a.type !== "dispositivo"));
    const active = all.filter((a) => ACTIVE.includes(a.status));
    const q = this.q.toLowerCase();
    const list = (this.alertTab === "activas" ? active : all).filter(
      (a) => !q || store.resident(a.residentId)?.name.toLowerCase().includes(q) || a.title.toLowerCase().includes(q) || a.id.toLowerCase().includes(q),
    );
    const sel = store.alert(this.selected) ?? list[0];
    const unatt = active.filter((a) => a.status === "nueva").length;
    const closed = all.filter((a) => !ACTIVE.includes(a.status));
    const pins = store.state.residents
      .filter((r) => r.id !== "r-pilar")
      .map((r) => ({ resident: r, tone: store.tone(r), selected: sel?.residentId === r.id }));
    const staff = store.staff("cuidador").filter((p) => p.onShift);
    const routes = store.state.alerts
      .filter((a) => a.status === "atendiendo" || a.status === "escalada")
      .map((a) => ({ from: store.person(a.assigneeId)?.pos ?? [0, 0], to: store.resident(a.residentId)!.pos }));

    return html`
      <div class="pn-head">
        <div>
          <h1>Panel de control</h1>
        </div>
      </div>

      <div class="kpis">
        <div class="kpi ${unatt ? "kpi--crit" : ""}"><span>Por gestionar</span><b class="num">${unatt}</b><small>${unatt ? "sin asignar" : "ninguna pendiente"}</small></div>
        <div class="kpi"><span>Con cuidador</span><b class="num">${active.filter((a) => a.status === "atendiendo" || a.status === "escalada").length}</b><small>${staff.length} cuidadores de turno</small></div>
        <div class="kpi"><span>Cerradas desde ayer</span><b class="num">${closed.length}</b><small>${closed.filter((a) => a.status === "normal").length} marcadas «Era normal»</small></div>
        <div class="kpi"><span>Respuesta media</span><b class="num">1 min 50 s</b><small class="up">${icon("trending-down")} últimos 7 días</small></div>
      </div>

      <div class="ops">
        <section class="card ops__list">
          <div class="card__h">
            <div class="tabs">
              <button class=${this.alertTab === "activas" ? "is-on" : ""} @click=${() => ((this.alertTab = "activas"), this.requestUpdate())}>Activas <em>${active.length}</em></button>
              <button class=${this.alertTab === "hoy" ? "is-on" : ""} @click=${() => ((this.alertTab = "hoy"), this.requestUpdate())}>Últimas 24 h <em>${all.length}</em></button>
            </div>
            <span class="card__hint">${icon("arrow-down-wide-narrow")} Gravedad y antigüedad</span>
          </div>
          <table class="tbl tbl--click">
            <thead>
              <tr><th>Alerta</th><th>Persona</th><th>Cuidador</th><th>Tiempo</th><th>Estado</th></tr>
            </thead>
            <tbody>
              ${list.map((a) => this.alertRow(a, a.id === sel?.id))}
            </tbody>
          </table>
          ${list.length === 0 ? html`<p class="empty">${icon("check-check")} No hay alertas activas.</p>` : nothing}
        </section>

        <section class="ops__side">
          <div class="card ops__map">
            ${cityMap(pins, staff, routes, (id) => {
              const a = store.activeAlertFor(id) ?? store.alertsFor(id)[0];
              if (a) {
                this.selected = a.id;
                this.requestUpdate();
              }
            })}
            <div class="map__legend">
              <span><i class="light light--red"></i> Crítica</span><span><i class="light light--amber"></i> Media</span><span><i class="light light--green"></i> Sin novedades</span><span><i class="map__chip">LV</i> Cuidador</span>
            </div>
          </div>
          ${sel ? this.alertDetail(sel) : nothing} ${this.delayed()}
        </section>
      </div>
    `;
  }

  private alertRow(a: Alert, on: boolean) {
    const r = store.resident(a.residentId)!;
    const who = store.person(a.assigneeId);
    const sev = severities[a.severity];
    const st = statuses[a.status];
    const mins = minutesSince(a.createdAt);
    const pendingCrit = a.severity === "critica" && a.status === "nueva";
    return html`<tr class=${on ? "is-sel" : ""} @click=${() => ((this.selected = a.id), this.requestUpdate())}>
      <td><span class="cell-a">${icon(alertTypes[a.type].icon)}<span>${a.title}<small><span class="sev sev--${sev.cls}">${sev.label}</span> <span class="num">${a.id} · ${hhmm(a.createdAt)}</span></small></span></span></td>
      <td><span class="cell-p">${avatar(r.name, "xs")}<span>${r.name}<small>${r.district}</small></span></span></td>
      <td>${who ? html`<span class="cell-p">${avatar(who.name, "xs")}<span>${who.name}</span></span>` : html`<span class="muted">${ACTIVE.includes(a.status) ? "En la central" : "—"}</span>`}</td>
      <td>
        ${ACTIVE.includes(a.status)
          ? html`<span class="elapsed ${pendingCrit ? "is-crit" : ""}">
              <span class="num">${elapsed(a.createdAt)}</span>
              ${pendingCrit ? html`<i class="elapsed__bar"><b style="width:${Math.min(100, (mins / 2) * 100)}%"></b></i><small>se envía sola a las ${plus(hhmm(a.createdAt), 2)}</small>` : nothing}
            </span>`
          : html`<span class="muted num">${hhmm(a.createdAt)}</span>`}
      </td>
      <td><span class="tag tag--${st.cls}">${icon(st.icon)} ${st.label}</span></td>
    </tr>`;
  }

  private alertDetail(a: Alert) {
    const r = store.resident(a.residentId)!;
    const sev = severities[a.severity];
    const active = ACTIVE.includes(a.status);
    return html`<div class="card det">
      <div class="det__h">
        <div>
          <span class="sev sev--${sev.cls}">Gravedad ${sev.label.toLowerCase()} · ${alertTypes[a.type].label}</span>
          <h2>${a.title}</h2>
          <a class="det__who" href="#/panel/persona/${r.id}">${avatar(r.name, "xs")} ${r.name}, ${r.age} · ${r.address}</a>
        </div>
        <span class="tag tag--${statuses[a.status].cls}">${icon(statuses[a.status].icon)} ${statuses[a.status].label}</span>
      </div>
      <div class="det__grid">
        <div>
          <h4>Por qué ha saltado</h4>
          <ul class="det__src">
            ${a.sources.map((s) => html`<li>${icon("check")}<span>${s.label}<small>${s.detail} · ${s.at}</small></span></li>`)}
          </ul>
          <h4>Habitual</h4>
          <p>${a.expected}</p>
          <h4>Observado</h4>
          <p>${a.observed}</p>
          ${a.weather || r.visitors ? html`<h4>Contexto</h4>
            <p>${a.weather ? html`${icon("cloud")} ${a.weather}` : nothing}${a.weather && r.visitors ? " · " : ""}${r.visitors ? html`${icon("users")} ahora hay ${r.visitors} móvil${r.visitors > 1 ? "es" : ""} en casa` : nothing}</p>` : nothing}
        </div>
        <div class="det__plan">${floorplan(r.room, { path: a.path, label: false })}<span class="det__now">${icon(rooms[r.room].icon)} Ahora: ${rooms[r.room].label} · desde las ${hhmm(r.lastActivity)}</span></div>
      </div>
      ${active ? this.detailActions(a, r) : a.result ? html`<div class="det__res"><span class="tag tag--${results[a.result].cls}">${icon(results[a.result].icon)} ${results[a.result].label}</span></div>` : nothing}
      <h4>Registro</h4>
      <ol class="det__log">
        ${a.log.map((l) => html`<li><span class="num">${hhmm(l.at)}</span><span><b>${l.actor}</b> ${l.action}${l.comment ? html`<q>${l.comment}</q>` : nothing}</span></li>`)}
      </ol>
    </div>`;
  }

  private detailActions(a: Alert, r: Resident) {
    const who = store.person(a.assigneeId);
    const accepted = a.log.find((l) => l.action.startsWith("Acepta"));
    const crit = a.severity === "critica";
    if (a.status === "nueva") {
      return html`<div class="det__assign">
        <h4>Decide</h4>
        <div class="det__act">
          <button
            class="btn btn--sm btn--ghost"
            @click=${() => {
              store.logCall(a.id, ME, `Llamada a ${r.short} sin respuesta`);
              toast(`Llamando a ${r.short}… no contesta`);
            }}
          >
            ${icon("phone")} Llamar a ${r.short}
          </button>
          <a class="btn btn--sm btn--ghost" href="#/panel/resolver/${a.id}">${icon("check")} Resolver</a>
          <a class="btn btn--sm btn--primary" href="#/panel/escalar/${a.id}">${icon("navigation")} Escalar a cuidador</a>
          ${crit ? html`<button class="btn btn--sm btn--crit" @click=${() => toast("Protocolo de emergencia: llamada al 112")}>${icon("ambulance")} 112</button>` : nothing}
        </div>
      </div>`;
    }
    return html`<div class="det__assign">
      <div class="det__who2">
        ${who ? avatar(who.name, "sm") : nothing}
        <span
          ><b>${a.status === "escalada" ? `Esperando a que ${who?.short} acepte` : `${who?.short} va de camino`}</b
          ><small>${a.status === "escalada" ? `Enviada hace ${elapsed(a.log.find((l) => l.action.startsWith("Enviada"))?.at ?? a.createdAt)} · vuelve a coordinación si no responde en 3 min` : `Llega a las ${plus(hhmm(accepted?.at ?? a.createdAt), a.eta ?? 6)} · cerrará la visita desde su móvil`}</small></span
        >
      </div>
      <div class="det__act">
        <button class="btn btn--sm btn--ghost" @click=${() => toast(`Llamando a ${who?.short}…`)}>${icon("phone")} Llamar a ${who?.short}</button>
        <a class="btn btn--sm btn--ghost" href="#/panel/escalar/${a.id}">${icon("repeat")} Cambiar de cuidador</a>
        ${crit ? html`<button class="btn btn--sm btn--crit" @click=${() => toast("Protocolo de emergencia: llamada al 112")}>${icon("ambulance")} 112</button>` : nothing}
      </div>
    </div>`;
  }

  /** #15: visitas que el escalado ha retrasado y hay que reprogramar. */
  private delayed() {
    const list = store.delayedVisits();
    if (!list.length) return nothing;
    return html`<div class="card dly">
      <div class="card__h"><div><h3>Visitas retrasadas</h3><p>Afectadas por las urgencias de hoy</p></div></div>
      ${list.map((v) => {
        const r = store.resident(v.residentId)!;
        const from = store.person(v.caregiverId)!;
        const others = store
          .staff("cuidador")
          .filter((p) => p.onShift && p.id !== v.caregiverId && !this.staffState(p.id).busy)
          .sort((x, y) => etaTo(x, r) - etaTo(y, r));
        return html`<div class="dly__r">
          <span class="num dly__t">${v.time}</span>
          <span class="cell-p">${avatar(r.name, "xs")}<span>${r.name}<small>${v.kind} · era de ${from.short} · ${v.note ?? ""}</small></span></span>
          ${others[0]
            ? html`<button
                class="btn btn--sm btn--ghost"
                @click=${() => {
                  store.moveVisit(v.id, others[0].id, ME);
                  toast(`Visita de ${r.short} reasignada a ${others[0].short}`);
                }}
              >
                ${icon("repeat")} Pasar a ${others[0].short}
              </button>`
            : nothing}
        </div>`;
      })}
    </div>`;
  }

  /* ====================== Personas (#28) ====================== */

  private residents() {
    const q = this.q.toLowerCase();
    const list = store.state.residents.filter((r) => !q || r.name.toLowerCase().includes(q) || r.district.toLowerCase().includes(q));
    return html`
      <div class="pn-head">
        <div>
          <h1>Personas usuarias</h1>
          <p>${store.state.residents.length} personas · ${store.state.residents.filter((r) => r.model.state === "aprendiendo").length} en calibración</p>
        </div>
        <button class="btn btn--primary btn--sm" @click=${() => ((this.drawer = { kind: "alta" }), this.requestUpdate())}>${icon("user-plus")} Dar de alta</button>
      </div>
      <section class="card">
        <table class="tbl tbl--click">
          <thead>
            <tr><th>Persona</th><th>Ahora</th><th>Últimas 24 h</th><th>Cuidadores</th><th>Rutina</th><th>Familiar</th><th></th></tr>
          </thead>
          <tbody>
            ${list.map((r) => {
              const tone = store.tone(r);
              const a = store.activeAlertFor(r.id);
              return html`<tr @click=${() => go(`panel/persona/${r.id}`)}>
                <td><span class="cell-p">${avatar(r.name, "sm")}<span>${r.name}<small>${r.age} años · ${r.district}</small></span></span></td>
                <td>
                  <span class="cell-now"
                    ><i class="light light--${tone}"></i>${a ? html`<b class="txt--${severities[a.severity].cls}">${a.title}</b>` : r.rhythm.length ? (r.privacyUntil ? "En pausa" : rooms[r.room].label) : html`<span class="muted">Pendiente de instalar</span>`}</span
                  >
                </td>
                <td class="cell-ritmo">${ritmo(r.rhythm, { size: "sm", ticks: [] })}</td>
                <td>
                  <span class="stack">${r.caregiverIds.map((id) => avatar(store.person(id)!.name, "xs"))}</span>
                  <small class="muted">${r.caregiverIds.map((id) => store.person(id)?.short).join(", ")}</small>
                </td>
                <td>
                  ${r.model.state === "aprendiendo"
                    ? html`<span class="tag tag--learn">${r.model.day === 0 ? "Empieza al instalar" : `Calibrando · ${r.model.day}/14`}</span>`
                    : html`<span class="tag tag--line">Activa · v${r.model.version}</span>`}
                </td>
                <td>${r.familyId ? html`<span class="cell-p">${avatar(store.person(r.familyId)!.name, "xs")}<span>${store.person(r.familyId)!.short}<small>${store.person(r.familyId)!.title}</small></span></span>` : html`<span class="muted">${r.contact ?? "—"}</span>`}</td>
                <td>
                  <button
                    class="icon-btn"
                    title="Asignar cuidadores"
                    @click=${(e: Event) => {
                      e.stopPropagation();
                      this.draft.caregivers = new Set(r.caregiverIds);
                      this.drawer = { kind: "asignar", id: r.id };
                      this.requestUpdate();
                    }}
                  >
                    ${icon("user-round-cog")}
                  </button>
                </td>
              </tr>`;
            })}
          </tbody>
        </table>
      </section>
    `;
  }

  private drawerView(route: typeof this.drawer = null) {
    const drawer = route ?? this.drawer;
    if (!drawer) return nothing;
    const close = () => {
      this.drawer = null;
      this.pick = "";
      this.note = "";
      if (route) go("panel/alertas");
      this.requestUpdate();
    };
    if (drawer.kind === "escalar") return this.escalateDrawer(drawer.id, close);
    if (drawer.kind === "resolver") return this.resolveDrawer(drawer.id, close);
    const caregivers = store.staff("cuidador");
    const pick = html`<div class="pick">
      ${caregivers.map(
        (p) => html`<label class="pick__i">
          <input
            type="checkbox"
            .checked=${this.draft.caregivers.has(p.id)}
            @change=${(e: Event) => {
              (e.target as HTMLInputElement).checked ? this.draft.caregivers.add(p.id) : this.draft.caregivers.delete(p.id);
              this.requestUpdate();
            }}
          />
          ${avatar(p.name, "sm")}
          <span><b>${p.name}</b><small>${p.title} · ${p.zone}</small></span>
          <em>${store.residentsOf(p.id).length} personas</em>
        </label>`,
      )}
    </div>`;

    if (drawer.kind === "asignar") {
      const r = store.resident(drawer.id)!;
      return html`<div class="drawer-wrap" @click=${(e: Event) => e.target === e.currentTarget && close()}>
        <aside class="drawer">
          <header class="drawer__h"><div><h2>Cuidadores de ${r.name}</h2><p>Solo verán a las personas que tengan asignadas.</p></div><button class="icon-btn" @click=${close}>${icon("x")}</button></header>
          <div class="drawer__b">${pick}</div>
          <footer class="drawer__f">
            <button class="btn btn--sm btn--ghost" @click=${close}>Cancelar</button>
            <button
              class="btn btn--sm btn--primary"
              ?disabled=${this.draft.caregivers.size === 0}
              @click=${() => {
                store.assign(r.id, [...this.draft.caregivers], ME);
                close();
                toast("Asignación guardada");
              }}
            >
              Guardar
            </button>
          </footer>
        </aside>
      </div>`;
    }

    const d = this.draft;
    const set = (k: keyof typeof d) => (e: Event) => {
      (d as Record<string, unknown>)[k] = (e.target as HTMLInputElement).value;
      this.requestUpdate();
    };
    const valid = d.name.trim() && d.age && d.address.trim() && d.caregivers.size && d.contact.trim();
    return html`<div class="drawer-wrap" @click=${(e: Event) => e.target === e.currentTarget && close()}>
      <aside class="drawer">
        <header class="drawer__h"><div><h2>Nueva persona usuaria</h2><p>Después del alta, el equipo técnico programará la instalación.</p></div><button class="icon-btn" @click=${close}>${icon("x")}</button></header>
        <div class="drawer__b">
          <h3 class="drawer__s"><span>1</span> Persona</h3>
          <div class="form2">
            <label class="field"><span>Nombre y apellidos</span><input .value=${d.name} @input=${set("name")} placeholder="Pilar Rey" /></label>
            <label class="field"><span>Edad</span><input type="number" .value=${d.age} @input=${set("age")} placeholder="79" /></label>
          </div>
          <label class="field"><span>Situación (para el equipo)</span><input .value=${d.conditions} @input=${set("conditions")} placeholder="Deterioro cognitivo leve" /></label>
          <h3 class="drawer__s"><span>2</span> Vivienda</h3>
          <div class="form2">
            <label class="field"><span>Dirección</span><input .value=${d.address} @input=${set("address")} placeholder="Torrecedeira 88, 2.º D" /></label>
            <label class="field"
              ><span>Zona</span
              ><select .value=${d.district} @change=${set("district")}>
                <option>Centro</option>
                <option>Teis</option>
                <option>Bouzas</option>
              </select></label
            >
          </div>
          <h3 class="drawer__s"><span>3</span> Cuidadores asignados</h3>
          ${pick}
          <h3 class="drawer__s"><span>4</span> Contactos</h3>
          <div class="form2">
            <label class="field"><span>Familiar de contacto</span><input .value=${d.contact} @input=${set("contact")} placeholder="Andrés Rey (hijo) · 600 000 000" /></label>
            <label class="field"><span>Médico</span><input .value=${d.doctor} @input=${set("doctor")} placeholder="Dr. Pablo Gómez · C. S. Pintor Colmeiro" /></label>
          </div>
        </div>
        <footer class="drawer__f">
          <button class="btn btn--sm btn--ghost" @click=${close}>Cancelar</button>
          <button
            class="btn btn--sm btn--primary"
            ?disabled=${!valid}
            @click=${() => {
              const id = store.createResident(
                { name: d.name.trim(), age: Number(d.age), address: d.address.trim(), district: d.district, caregiverIds: [...d.caregivers], contact: d.contact.trim(), doctor: d.doctor.trim(), conditions: d.conditions.trim() || "—" },
                ME,
              );
              this.draft = { name: "", age: "", address: "", district: "Centro", conditions: "", contact: "", doctor: "", caregivers: new Set() };
              close();
              toast("Alta creada · instalación pendiente de programar");
              go(`panel/persona/${id}`);
            }}
          >
            Dar de alta
          </button>
        </footer>
      </aside>
    </div>`;
  }

  /* ====================== Escalar y resolver (#15 · #12 · #27) ====================== */

  private escalateDrawer(id: string, close: () => void) {
    const a = store.alert(id);
    if (!a) return nothing;
    const r = store.resident(a.residentId)!;
    const nextOf = (pid: string) =>
      store.state.visits.filter((v) => v.caregiverId === pid && v.status === "programada").sort((x, y) => x.time.localeCompare(y.time))[0];
    const staff = store
      .staff("cuidador")
      .filter((p) => p.onShift)
      .map((p) => ({ p, eta: etaTo(p, r), st: this.staffState(p.id), next: nextOf(p.id) }))
      .sort((x, y) => Number(x.st.busy) - Number(y.st.busy) || x.eta - y.eta);
    const best = staff.find((x) => !x.st.busy)?.p.id ?? "";
    const pick = this.pick || best;
    const sel = staff.find((x) => x.p.id === pick);
    const defNote = a.id === "AL-3107" ? "No contesta al fijo. Adelanto su visita de la tarde. Noche inquieta: revisa cómo se encuentra y la tensión." : "";
    const note = this.note || defNote;
    return html`<div class="drawer-wrap" @click=${(e: Event) => e.target === e.currentTarget && close()}>
      <aside class="drawer">
        <header class="drawer__h">
          <div><h2>Escalar a un cuidador</h2><p>${r.name} · ${a.title} · ${r.address}</p></div>
          <button class="icon-btn" @click=${close}>${icon("x")}</button>
        </header>
        <div class="drawer__b">
          <h3 class="drawer__s"><span>1</span> Cuidador más cercano</h3>
          <div class="pick">
            ${staff.map(
              (x) => html`<label class="pick__i pick__i--radio${x.st.busy ? " is-off" : ""}">
                <input type="radio" name="cg" .checked=${pick === x.p.id} ?disabled=${x.st.busy} @change=${() => ((this.pick = x.p.id), this.requestUpdate())} />
                ${avatar(x.p.name, "sm")}
                <span><b>${x.p.name}</b><small>${x.st.label} · ${x.p.zone}</small></span>
                <em class="eta${x.p.id === best ? " eta--best" : ""}">${x.st.busy ? "Ocupado" : `≈${x.eta} min`}</em>
              </label>`,
            )}
          </div>
          ${sel?.next
            ? html`<div class="banner banner--warn banner--sm">
                ${icon("calendar-clock")}
                <div><b>Se retrasará su visita de las ${sel.next.time}</b><span>${store.resident(sel.next.residentId)?.name} · ${sel.next.kind}. Quedará marcada para reprogramar.</span></div>
              </div>`
            : nothing}
          <h3 class="drawer__s"><span>2</span> Nota para el cuidador</h3>
          <label class="field"><textarea rows="3" .value=${note} @input=${(e: Event) => (this.note = (e.target as HTMLTextAreaElement).value)} placeholder="Qué has comprobado y qué debe revisar"></textarea></label>
          <p class="card__note">${icon("bell-ring")} Recibirá la visita en el móvil con la actividad de las últimas 12 h. ${r.familyId ? `${store.person(r.familyId)?.short} recibirá que va de camino.` : ""}</p>
        </div>
        <footer class="drawer__f">
          <button class="btn btn--sm btn--ghost" @click=${close}>Cancelar</button>
          <button
            class="btn btn--sm btn--primary"
            ?disabled=${!sel || sel.st.busy}
            @click=${() => {
              if (!sel) return;
              store.act(a.id, "escalar", { actor: ME, to: sel.p.id, comment: note });
              toast(`Enviada a ${sel.p.name}`);
              close();
            }}
          >
            ${icon("navigation")} Enviar a ${sel?.p.short ?? "…"}
          </button>
        </footer>
      </aside>
    </div>`;
  }

  private resolveDrawer(id: string, close: () => void) {
    const a = store.alert(id);
    if (!a) return nothing;
    const r = store.resident(a.residentId)!;
    const opts = [
      { k: "llamada", t: "Resuelta por teléfono", d: `He hablado con ${r.short} o con su familia y está bien.`, ic: "phone" },
      { k: "normal", t: "Era normal", d: `Se añade a la rutina de ${r.short} para que no vuelva a saltar por lo mismo.`, ic: "sparkles" },
    ];
    const pick = this.pick === "llamada" || this.pick === "normal" ? this.pick : "";
    return html`<div class="drawer-wrap" @click=${(e: Event) => e.target === e.currentTarget && close()}>
      <aside class="drawer">
        <header class="drawer__h">
          <div><h2>Resolver desde la central</h2><p>${r.name} · ${a.title}</p></div>
          <button class="icon-btn" @click=${close}>${icon("x")}</button>
        </header>
        <div class="drawer__b">
          <h3 class="drawer__s"><span>1</span> Motivo</h3>
          <div class="pick">
            ${opts.map(
              (o) => html`<label class="pick__i pick__i--radio">
                <input type="radio" name="why" .checked=${pick === o.k} @change=${() => ((this.pick = o.k), this.requestUpdate())} />
                <span class="pick__ic">${icon(o.ic)}</span>
                <span><b>${o.t}</b><small>${o.d}</small></span>
              </label>`,
            )}
          </div>
          <h3 class="drawer__s"><span>2</span> Comentario</h3>
          <label class="field"><textarea rows="3" .value=${this.note} @input=${(e: Event) => (this.note = (e.target as HTMLTextAreaElement).value)} placeholder="Ej.: Llamada: está bien, se ha quedado dormida."></textarea></label>
          <p class="card__note">${icon("fingerprint")} Quedará registrado: ${ME} · ${a.id}${a.familyNotified ? " · la familia recibirá «Todo en orden»" : ""}.</p>
        </div>
        <footer class="drawer__f">
          <button class="btn btn--sm btn--ghost" @click=${close}>Cancelar</button>
          <button
            class="btn btn--sm btn--primary"
            ?disabled=${!pick}
            @click=${() => {
              if (pick === "normal") store.act(a.id, "normal", { actor: ME, comment: this.note });
              else store.act(a.id, "resolver", { actor: ME, result: "llamada", comment: this.note });
              toast(pick === "normal" ? `Aprendido · modelo de ${r.short} actualizado` : "Alerta resuelta");
              close();
            }}
          >
            ${icon("check")} Resolver
          </button>
        </footer>
      </aside>
    </div>`;
  }

  /* ====================== Ficha (#5 · #27) ====================== */

  private resident(r: Resident, tab: "resumen" | "ajustes") {
    const tone = store.tone(r);
    const a = store.activeAlertFor(r.id);
    return html`
      <div class="rhead">
        ${avatar(r.name, "lg", tone === "green" ? undefined : tone)}
        <div class="rhead__b">
          <h1>${r.name}</h1>
          <p>${r.age} años · ${r.address}, ${r.district} · ${r.conditions}</p>
          <div class="rhead__tags">
            ${r.model.state === "aprendiendo" ? html`<span class="tag tag--learn">${icon("graduation-cap")} Calibrando · día ${r.model.day}/14</span>` : html`<span class="tag tag--line">${icon("brain")} Rutina aprendida · modelo v${r.model.version}</span>`}
            ${r.familyId ? html`<span class="tag tag--line">${icon("heart-handshake")} ${store.person(r.familyId)?.name}</span>` : nothing}
            ${r.id === "r-carmen" ? html`<a class="tag tag--line" href="#/medico/informe/${r.id}">${icon("stethoscope")} Dr. Pablo Gómez · informe</a>` : nothing}
            ${r.keyfob ? html`<span class="tag tag--line">${icon("key-round")} Llavero BLE</span>` : nothing}
            ${r.privacyUntil ? html`<span class="tag">${icon("eye-off")} Pausa hasta ${hhmm(r.privacyUntil)}</span>` : nothing}
            ${a ? html`<span class="tag tag--${severities[a.severity].cls}">${icon(alertTypes[a.type].icon)} ${a.title}</span>` : nothing}
          </div>
        </div>
        <div class="rhead__team">
          <span class="muted">Cuidadores</span>
          ${r.caregiverIds.map((id) => {
            const p = store.person(id)!;
            return html`<span class="cell-p">${avatar(p.name, "xs")}<span>${p.name}<small>${p.title}</small></span></span>`;
          })}
        </div>
      </div>
      <nav class="ptabs">
        <a class=${tab === "resumen" ? "is-on" : ""} href="#/panel/persona/${r.id}">Resumen y evolución</a>
        <a class=${tab === "ajustes" ? "is-on" : ""} href="#/panel/persona/${r.id}/ajustes">Tolerancia y modelo</a>
      </nav>
      ${tab === "resumen" ? this.summary(r) : this.settings(r)}
    `;
  }

  private summary(r: Resident) {
    const weekly = r.episodes.map((e) => ({ label: e.week, values: [e.busqueda, e.nocturno] }));
    const sum = (xs: typeof r.episodes) => xs.reduce((s, e) => s + e.busqueda + e.nocturno, 0);
    const prev = sum(r.episodes.slice(0, 4));
    const last = sum(r.episodes.slice(4));
    const delta = prev ? Math.round(((last - prev) / prev) * 100) : 0;
    const monthly = (() => {
      const b0 = r.episodes.slice(0, 4).reduce((s, e) => s + e.busqueda, 0);
      const n0 = r.episodes.slice(0, 4).reduce((s, e) => s + e.nocturno, 0);
      const b1 = r.episodes.slice(4).reduce((s, e) => s + e.busqueda, 0);
      const n1 = r.episodes.slice(4).reduce((s, e) => s + e.nocturno, 0);
      return [
        { label: "Jul", values: [Math.round(b0 * 0.55), Math.round(n0 * 0.4)] },
        { label: "Ago", values: [Math.round(b0 * 0.6), Math.round(n0 * 0.5)] },
        { label: "Sep", values: [Math.round(b0 * 0.75), Math.round(n0 * 0.6)] },
        { label: "Oct", values: [b0, n0] },
        { label: "Nov", values: [b1, n1] },
      ];
    })();
    const notes = store.notesOf(r.id).slice(0, 3);
    const alerts = store.alertsFor(r.id).slice(0, 4);
    return html`<div class="rgrid">
      <section class="card rgrid__wide">
        <div class="card__h">
          <div><h3>Evolución de los episodios</h3><p>Búsqueda de objetos (idas y venidas) y episodios nocturnos</p></div>
          <div class="tabs tabs--sm">
            <button class=${this.episodesMode === "semanal" ? "is-on" : ""} @click=${() => ((this.episodesMode = "semanal"), this.requestUpdate())}>Semanal</button>
            <button class=${this.episodesMode === "mensual" ? "is-on" : ""} @click=${() => ((this.episodesMode = "mensual"), this.requestUpdate())}>Mensual</button>
          </div>
        </div>
        ${delta >= 40 && last >= 6
          ? html`<div class="banner banner--warn">
              ${icon("trending-up")}
              <div>
                <b>Aumento sostenido: +${delta} % en las últimas 4 semanas</b>
                <span>${last} episodios frente a ${prev} en las 4 anteriores. Valora reforzar las visitas o revisar el plan de cuidados.</span>
              </div>
              <button
                class="btn btn--sm btn--ghost"
                @click=${() => {
                  store.addNote(r.id, "Coordinación: se refuerzan las llamadas de control nocturnas por aumento de episodios.", ME);
                  toast("Nota añadida al plan de cuidados");
                }}
              >
                Reforzar visitas
              </button>
            </div>`
          : nothing}
        <div class="chart">
          ${stackedBars(this.episodesMode === "semanal" ? weekly : monthly, [{ name: "Búsqueda", cls: "s-busq" }, { name: "Nocturnos", cls: "s-noct" }], { height: 180, highlightFrom: this.episodesMode === "semanal" ? 4 : 4 })}
        </div>
        <div class="chart__foot">
          <span class="legend__item"><i class="legend__sw s-busq"></i>Búsqueda de objetos</span>
          <span class="legend__item"><i class="legend__sw s-noct"></i>Episodios nocturnos</span>
          <span class="chart__disc">${icon("info")} Se incluye en el informe mensual de su médico.</span>
        </div>
      </section>

      <section class="card">
        <div class="card__h"><div><h3>Rutina aprendida</h3><p>${r.model.state === "aprendiendo" ? `Disponible al terminar la calibración (día ${r.model.day} de 14)` : `Perfil aprendido tras la calibración de 14 días · ${r.model.day} días de datos`}</p></div></div>
        <ul class="learned">
          ${r.learned.map((l) => html`<li>${icon(l.icon)}<span>${l.label}</span><b>${l.value}</b></li>`)}
        </ul>
        ${r.usual.length ? html`<div class="learned__viz">${ritmo(r.usual, { size: "md" })}${roomLegend(["dormitorio", "bano", "cocina", "salon", "fuera"])}</div>` : nothing}
      </section>

      <section class="card">
        <div class="card__h"><div><h3>Cambios graduales</h3><p>Últimas 8 semanas</p></div></div>
        ${r.trends.length
          ? html`<ul class="trends">
              ${r.trends.map(
                (t) => html`<li>
                  <div><b>${t.label}</b><span class="num">${t.from} → ${t.to} · ${t.span}</span></div>
                  <span class="tag ${t.absorbed ? "tag--line" : "tag--warn"}">${t.absorbed ? html`${icon("check")} Incorporado a la rutina` : html`${icon("eye")} A vigilar`}</span>
                </li>`,
              )}
            </ul>
            <p class="card__note">Cambios lentos que se incorporan a la rutina sin generar alertas.</p>`
          : html`<p class="card__note">No hay cambios graduales relevantes en las últimas 8 semanas.</p>`}
      </section>

      <section class="card rgrid__wide">
        <div class="card__h"><div><h3>Últimas 24 horas</h3><p>Estancias ocupadas comparadas con su rutina habitual</p></div><a class="lnk" href="#/cuidador/historial/${r.id}">Historial completo ${icon("arrow-up-right")}</a></div>
        ${ritmo(r.rhythm, { usual: r.usual, labels: !!r.usual.length, size: "lg" })}
        <div style="margin-top:12px">${roomLegend()}</div>
      </section>

      ${companyCard(r)}

      <section class="card">
        <div class="card__h"><div><h3>Alertas recientes</h3></div></div>
        <ul class="mini">
          ${alerts.length === 0 ? html`<li class="muted">Sin alertas.</li>` : nothing}
          ${alerts.map(
            (a) => html`<li>
              <span class="sev sev--${severities[a.severity].cls}"></span>
              <span><b>${a.title}</b><small>${ago(a.createdAt)} · ${a.id}</small></span>
              <span class="tag tag--${statuses[a.status].cls}">${statuses[a.status].label}</span>
            </li>`,
          )}
        </ul>
      </section>
      <section class="card">
        <div class="card__h"><div><h3>Notas del equipo</h3></div></div>
        <ul class="mini mini--notes">
          ${notes.length === 0 ? html`<li class="muted">Sin notas.</li>` : nothing}
          ${notes.map((n) => html`<li>${avatar(n.author, "xs")}<span><b>${n.author} <small>${ago(n.at)}</small></b><p>${n.text}</p></span></li>`)}
        </ul>
      </section>
    </div>`;
  }

  private settings(r: Resident) {
    const log = store.state.audit.filter((x) => x.text.includes(r.name) && (x.scope === "config" || x.scope === "modelo" || x.scope === "privacidad")).slice(0, 6);
    const tol = r.tolerance ?? "media";
    const tolHelp = { baja: "Avisa ante desviaciones pequeñas de su rutina.", media: "Recomendada para la mayoría de personas.", alta: "Solo avisa cuando la desviación es grande y sostenida." } as const;
    return html`<div class="rgrid">
      <section class="card rgrid__wide">
        <div class="card__h"><div><h3>Tolerancia</h3><p>Cuánto puede apartarse ${r.short} de su rutina antes de que salte una alerta.</p></div></div>
        <div class="tol">
          ${(["baja", "media", "alta"] as const).map(
            (k) => html`<button
              class="tol__o${tol === k ? " is-on" : ""}"
              @click=${() => {
                store.setTolerance(r.id, k, ME);
                toast(`Tolerancia ${k} para ${r.short}`);
              }}
            >
              <b>${k[0].toUpperCase() + k.slice(1)}</b><span>${tolHelp[k]}</span>
            </button>`,
          )}
        </div>
        <h4 class="card__sub">Por tipo de alerta</h4>
        <p class="card__note">1 = avisa solo en casos muy claros · 5 = avisa ante cambios pequeños.</p>
        <div class="sens">
          ${r.sensitivity.map((s) => {
            const meta = sensLabels[s.type];
            return html`<div class="sens__row ${s.enabled ? "" : "is-off"}">
              <button
                class="tgl ${s.enabled ? "is-on" : ""}"
                role="switch"
                aria-checked=${s.enabled}
                @click=${() => {
                  store.setSensitivity(r.id, s.type, { enabled: !s.enabled }, ME);
                  toast(`${meta.label}: ${s.enabled ? "desactivada" : "activada"}`);
                }}
              >
                <i></i>
              </button>
              <div class="sens__t">${icon(alertTypes[s.type].icon)}<span><b>${meta.label}</b><small>${meta.help}</small></span></div>
              <div class="seg5">
                ${[1, 2, 3, 4, 5].map(
                  (n) => html`<button
                    class=${s.level === n ? "is-on" : n < s.level ? "is-fill" : ""}
                    ?disabled=${!s.enabled}
                    @click=${() => {
                      store.setSensitivity(r.id, s.type, { level: n as Sensitivity["level"] }, ME);
                    }}
                  >
                    ${n}
                  </button>`,
                )}
              </div>
            </div>`;
          })}
        </div>
        <p class="card__note">${icon("shield-check")} Todas las alertas exigen al menos dos fuentes de datos. Durante la calibración solo se avisa de lo crítico.</p>
      </section>

      <section class="card">
        <div class="card__h"><div><h3>Modelo de rutina</h3><p>Se actualiza cada noche con los casos marcados «Era normal».</p></div></div>
        <ul class="versions">
          ${r.versions.length === 0 ? html`<li class="muted">Se creará al terminar la instalación.</li>` : nothing}
          ${r.versions.slice(0, 5).map(
            (v, i) => html`<li>
              <span class="versions__v num">v${v.v}</span>
              <span class="versions__t"><b>${v.note}</b><small>${ago(v.at)} · ${v.examples} casos «Era normal»</small></span>
              ${i === 0
                ? html`<span class="tag tag--ok">Activa</span>`
                : html`<button
                    class="btn btn--sm btn--ghost"
                    @click=${() => {
                      store.restoreVersion(r.id, v.v, ME);
                      toast(`Restaurada la versión ${v.v}`);
                    }}
                  >
                    ${icon("history")} Restaurar
                  </button>`}
            </li>`,
          )}
        </ul>
      </section>

      <section class="card">
        <div class="card__h"><div><h3>Sensores y privacidad</h3></div></div>
        <ul class="facts">
          <li>${icon("scan-eye")} Sensor de presencia en cada estancia</li>
          <li>${icon("door-closed")} Contactos en la puerta de entrada y la nevera</li>
          <li>${icon("video-off")} Sin cámaras ni micrófonos</li>
          <li>${icon("eye-off")} Modo privacidad: ${r.privacyUntil ? `activo hasta las ${hhmm(r.privacyUntil)}` : "no activo"}</li>
        </ul>
        <h4 class="card__sub">Registro de cambios</h4>
        <ul class="audit">
          ${log.length === 0 ? html`<li class="muted">Sin cambios.</li>` : nothing}
          ${log.map((x) => html`<li><span class="num">${ago(x.at)}</span><span><b>${x.actor}</b> ${x.text.replace(`${r.name} · `, "")}</span></li>`)}
        </ul>
        <button
          class="btn btn--sm btn--ghost danger"
          @click=${() => {
            if (confirm(`¿Dar de baja a ${r.name}? Se desactiva la monitorización y se programa la retirada de dispositivos.`)) {
              store.removeResident(r.id, ME);
              go("panel/personas");
              toast("Baja registrada");
            }
          }}
        >
          ${icon("user-x")} Dar de baja
        </button>
      </section>
    </div>`;
  }

  /* ====================== Equipo y permisos (#28) ====================== */

  private team() {
    const people = store.staff();
    const roles: Exclude<Role, "tecnico" | "medico">[] = ["admin", "coordinador", "cuidador", "familiar"];
    const next: Record<PermLevel, PermLevel> = { none: "read", read: "write", write: "none" };
    const lvl: Record<PermLevel, { label: string; ic: string }> = {
      none: { label: "Sin acceso", ic: "minus" },
      read: { label: "Ver", ic: "eye" },
      write: { label: "Ver y editar", ic: "pencil" },
    };
    return html`
      <div class="pn-head">
        <div>
          <h1>Equipo, roles y permisos</h1>
        </div>
        <button class="btn btn--sm btn--ghost" @click=${() => toast("Invitación enviada")}>${icon("user-plus")} Invitar</button>
      </div>
      <div class="team">
        <section class="card">
          <div class="card__h">
            <div><h3>Permisos por rol</h3><p>Los cambios quedan registrados.</p></div>
            <span class="tag tag--line">${icon("lock-keyhole")} Editando como ${ADMIN} · Administración</span>
          </div>
          <table class="perm">
            <thead>
              <tr>
                <th></th>
                ${roles.map((r) => html`<th>${roleLabels[r]}</th>`)}
              </tr>
            </thead>
            <tbody>
              ${store.state.perms.map(
                (row) => html`<tr>
                  <th><b>${row.area}</b><small>${row.detail}</small></th>
                  ${roles.map((role) => {
                    const v = row.levels[role];
                    const locked = row.area === "Roles y permisos" && role === "admin";
                    return html`<td>
                      <button
                        class="perm__c perm__c--${v}"
                        ?disabled=${locked}
                        title=${lvl[v].label}
                        @click=${() => {
                          store.setPerm(row.area, role, next[v], ADMIN);
                        }}
                      >
                        ${icon(lvl[v].ic)}<span>${lvl[v].label}</span>
                      </button>
                    </td>`;
                  })}
                </tr>`,
              )}
            </tbody>
          </table>
          <div class="scope">
            <div>${icon("users-round")}<span><b>Cuidador/a</b> · solo ve a las personas que tiene asignadas.</span></div>
            <div>${icon("heart-handshake")}<span><b>Familiar</b> · solo ve a su familiar, con un resumen sin estancias ni datos de sensores.</span></div>
            <div>${icon("stethoscope")}<span><b>Médico</b> · solo ve el informe mensual de sus pacientes.</span></div>
          </div>
          <h4 class="card__sub">Últimos cambios</h4>
          <ul class="audit">
            ${store.state.audit
              .filter((x) => x.scope === "roles" || x.scope === "usuarios")
              .slice(0, 4)
              .map((x) => html`<li><span class="num">${ago(x.at)}</span><span><b>${x.actor}</b> ${x.text}</span></li>`)}
          </ul>
        </section>
        <section class="card">
          <div class="card__h"><div><h3>Equipo</h3><p>${people.length} personas</p></div></div>
          <table class="tbl">
            <thead><tr><th>Persona</th><th>Rol</th><th>Turno</th><th>Personas asignadas</th></tr></thead>
            <tbody>
              ${people.map(
                (p) => html`<tr>
                  <td><span class="cell-p">${avatar(p.name, "xs")}<span>${p.name}<small>${p.title}</small></span></span></td>
                  <td><span class="tag tag--line">${roleLabels[p.role]}</span></td>
                  <td>${p.shift ? html`<span class="cell-now">${p.onShift ? html`<i class="light light--green"></i>` : nothing}${p.shift}</span>` : html`<span class="muted">—</span>`}</td>
                  <td class="num">${p.role === "cuidador" ? store.residentsOf(p.id).length : html`<span class="muted">${p.role === "tecnico" ? "Instalaciones" : p.role === "medico" ? "Sus pacientes" : "Todas"}</span>`}</td>
                </tr>`,
              )}
            </tbody>
          </table>
        </section>
      </div>
    `;
  }

  /* ====================== Métricas ====================== */

  private metrics() {
    const byType = [
      { t: "salida", n: 38, normal: 6 },
      { t: "nocturna", n: 61, normal: 19 },
      { t: "inactividad", n: 24, normal: 2 },
      { t: "erratico", n: 47, normal: 9 },
      { t: "rutina", n: 44, normal: 4 },
    ] as const;
    const max = Math.max(...byType.map((x) => x.n));
    const people = [
      { id: "u-laura", shift: "Mañana", n: 41, t: "2:31", norm: 22 },
      { id: "u-brais", shift: "Noche", n: 37, t: "2:58", norm: 16 },
      { id: "u-nuria", shift: "Mañana", n: 52, t: "3:20", norm: 19 },
      { id: "u-anton", shift: "Mañana", n: 44, t: "4:05", norm: 14 },
      { id: "u-teresa", shift: "Tarde", n: 40, t: "3:12", norm: 18 },
    ];
    const toSec = (s: string) => Number(s.split(":")[0]) * 60 + Number(s.split(":")[1]);
    const maxT = Math.max(...people.map((p) => toSec(p.t)));
    const shifts = [
      { s: "Mañana", t: "3:41", n: 96 },
      { s: "Tarde", t: "3:12", n: 40 },
      { s: "Noche", t: "2:44", n: 78 },
    ];
    return html`
      <div class="pn-head">
        <div><h1>Métricas del servicio</h1><p>Del 6 de noviembre al 6 de diciembre · 11 personas usuarias</p></div>
        <div class="tabs tabs--sm"><button>7 días</button><button class="is-on">30 días</button><button>Trimestre</button></div>
      </div>
      <div class="kpis kpis--4">
        <div class="kpi"><span>Alertas</span><b class="num">214</b><small class="down">${icon("trending-down")} 12 % menos que el mes anterior</small>${spark([30, 28, 31, 26, 27, 24, 22, 23])}</div>
        <div class="kpi"><span>Marcadas «Era normal»</span><b class="num">18,7 %</b><small class="down">${icon("trending-down")} 31 % hace tres meses</small>${spark([31, 29, 27, 25, 23, 21, 19, 18.7])}</div>
        <div class="kpi"><span>Respuesta media</span><b class="num">3 min 12 s</b><small class="down">${icon("trending-down")} 24 s más rápida</small>${spark([4.1, 3.9, 3.8, 3.6, 3.5, 3.4, 3.3, 3.2])}</div>
        <div class="kpi"><span>Escaladas a coordinación</span><b class="num">4,2 %</b><small>9 de 214 · ninguna sin resolver</small>${spark([6, 5, 5, 4, 5, 4, 4, 4.2])}</div>
      </div>
      <div class="mgrid">
        <section class="card">
          <div class="card__h"><div><h3>Alertas por tipo</h3><p>Y cuántas se marcaron como «Era normal»</p></div></div>
          <div class="hbars">
            ${byType.map(
              (x) => html`<div class="hbars__r">
                <span class="hbars__l">${icon(alertTypes[x.t].icon)} ${alertTypes[x.t].label}</span>
                <span class="hbars__b"><i style="width:${(x.n / max) * 100}%"><em style="width:${(x.normal / x.n) * 100}%"></em></i></span>
                <span class="hbars__n num">${x.n}</span>
                <span class="hbars__p num">${Math.round((x.normal / x.n) * 100)} %</span>
              </div>`,
            )}
          </div>
          <div class="chart__foot"><span class="legend__item"><i class="legend__sw" style="background:var(--ink-2)"></i>Alertas</span><span class="legend__item"><i class="legend__sw" style="background:var(--norm)"></i>«Era normal»</span></div>
        </section>
        <section class="card">
          <div class="card__h"><div><h3>Respuesta por turno</h3><p>Tiempo medio desde que salta hasta que alguien la atiende</p></div></div>
          <div class="shifts">
            ${shifts.map(
              (s) => html`<div class="shifts__c">
                <span>${s.s}</span>
                <b class="num">${s.t.replace(":", " min ")} s</b>
                <small>${s.n} alertas</small>
                <i><b style="height:${(toSec(s.t) / 260) * 100}%"></b></i>
              </div>`,
            )}
          </div>
        </section>
        <section class="card mgrid__wide">
          <div class="card__h"><div><h3>Por cuidador/a</h3><p>Alertas atendidas, tiempo medio de respuesta y tasa de «Era normal»</p></div></div>
          <table class="tbl">
            <thead><tr><th>Cuidador/a</th><th>Turno</th><th>Alertas</th><th style="width:38%">Respuesta media</th><th>«Era normal»</th></tr></thead>
            <tbody>
              ${people.map((p) => {
                const pr = store.person(p.id)!;
                return html`<tr>
                  <td><span class="cell-p">${avatar(pr.name, "xs")}<span>${pr.name}</span></span></td>
                  <td>${p.shift}</td>
                  <td class="num">${p.n}</td>
                  <td><span class="rbar"><i style="width:${(toSec(p.t) / maxT) * 100}%"></i><span class="num">${p.t.replace(":", " min ")} s</span></span></td>
                  <td class="num">${p.norm} %</td>
                </tr>`;
              })}
            </tbody>
          </table>
        </section>
      </div>
    `;
  }

  /* ====================== Dispositivos (#1 · #29) ====================== */

  private devices() {
    const devs = store.state.devices;
    const issues = store.deviceIssues();
    const hubs = store.state.hubs;
    return html`
      <div class="pn-head">
        <div><h1>Dispositivos</h1><p>${devs.length} sensores en ${hubs.length} domicilios</p></div>
      </div>
      <div class="kpis kpis--4">
        <div class="kpi"><span>Comunicando</span><b class="num">${Math.round(((devs.length - devs.filter((d) => d.lastSeenMin > 30).length) / devs.length) * 1000) / 10} %</b><small>${devs.length - devs.filter((d) => d.lastSeenMin > 30).length} de ${devs.length}</small></div>
        <div class="kpi ${issues.length ? "kpi--warn" : ""}"><span>Batería &lt; 20 %</span><b class="num">${devs.filter((d) => d.battery < 20).length}</b><small>Cambio de pila programado</small></div>
        <div class="kpi"><span>Sin comunicar &gt; 30 min</span><b class="num">${devs.filter((d) => d.lastSeenMin > 30).length}</b><small>Revisión hoy a las 13:15</small></div>
        <div class="kpi ${hubs.some((h) => !h.online) ? "kpi--crit" : ""}"><span>Pasarelas sin Internet</span><b class="num">${hubs.filter((h) => !h.online).length}</b><small>Los eventos se guardan y se envían al volver</small></div>
      </div>
      <div class="mgrid">
        <section class="card mgrid__wide">
          <div class="card__h"><div><h3>Viviendas</h3></div></div>
          <table class="tbl">
            <thead><tr><th>Domicilio</th><th>Pasarela</th><th>Respaldo SMS</th><th>Sensores</th><th>Avisos</th></tr></thead>
            <tbody>
              ${hubs.map((h) => {
                const r = store.resident(h.residentId)!;
                const ds = store.devicesOf(r.id);
                const is = ds.filter((d) => d.battery < 20 || d.lastSeenMin > 30);
                return html`<tr>
                  <td><span class="cell-p">${avatar(r.name, "xs")}<span>${r.name}<small>${r.address}</small></span></span></td>
                  <td>${h.online ? html`<span class="cell-now"><i class="light light--green"></i>En línea · ${h.firmware}</span>` : html`<span class="cell-now"><i class="light light--amber"></i><b class="txt--warn">Sin Internet</b>&nbsp;· ${h.buffered} eventos en cola</span>`}</td>
                  <td>${h.sms ? html`<span class="tag tag--ok">${icon("message-square")} Activo</span>` : html`<span class="tag">—</span>`}</td>
                  <td class="num">${ds.length}${r.keyfob ? html` <span class="muted">· llavero</span>` : nothing}</td>
                  <td>
                    ${is.length
                      ? is.map(
                          (d) => html`<span class="dev-issue">${d.battery < 20 ? battery(d.battery) : html`${icon("wifi-off")} ${d.lastSeenMin} min`} <small>${deviceKinds[d.kind].label} · ${rooms[d.room].label}</small></span>`,
                        )
                      : html`<span class="muted">—</span>`}
                  </td>
                </tr>`;
              })}
            </tbody>
          </table>
        </section>
        <section class="card">
          <div class="card__h"><div><h3>Protección de datos</h3><p>RGPD</p></div></div>
          <ul class="facts facts--lg">
            <li>${icon("lock")}<span><b>Cifrado</b> TLS 1.3 entre hub y nube · AES-256 en reposo</span></li>
            <li>${icon("cpu")}<span><b>Procesado en casa</b> a la nube solo suben alertas y resúmenes</span></li>
            <li>${icon("calendar-x")}<span><b>90 días</b> después se borran los datos brutos y se conservan agregados</span></li>
            <li>${icon("video-off")}<span><b>Sin imagen ni audio</b> en ningún dispositivo</span></li>
            <li>${icon("smartphone")}<span><b>Visitas</b> solo se guarda cuántos móviles hay, nunca cuáles</span></li>
          </ul>
        </section>
      </div>
    `;
  }
}

customElements.define("panel-app", PanelApp);
