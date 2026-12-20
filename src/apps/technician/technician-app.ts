import { html, nothing } from "lit";
import { View } from "../../lib/base";
import { icon } from "../../lib/icon";
import { store } from "../../state/store";
import { deviceKinds, rooms } from "../../lib/labels";
import { battery } from "../../ui/viz";
import { toast } from "../../lib/toast";
import { go } from "../../lib/router";
import type { Device, Job, RoomId } from "../../data/types";

const ME_NAME = "Iván Comesaña";

export class TechnicianApp extends View {
  static properties = { path: { attribute: false } };
  path: string[] = [];
  private scanned?: string;
  private devFilter: "todos" | "bateria" | "senal" | "hubs" = "todos";
  private smsSent = false;

  render() {
    const [screen = "hoy", id, room, idx] = this.path;
    switch (screen) {
      case "instalacion":
        return this.install(id ?? "J-209");
      case "escanear":
        return this.scan(id ?? "J-209", room as RoomId | undefined, idx ? Number(idx) : undefined);
      case "verificar":
        return this.verify(id ?? "J-209");
      case "dispositivos":
        return this.nav("dispositivos", this.fleet());
      default:
        return this.nav("hoy", this.today());
    }
  }

  private nav(active: "hoy" | "dispositivos", body: unknown) {
    const issues = store.deviceIssues().length + store.state.hubs.filter((h) => !h.online).length;
    return html`<div class="m tec">
      <div class="m__scroll">${body}</div>
      <nav class="a-nav">
        <a class=${active === "hoy" ? "is-on" : ""} href="#/tecnico/hoy"><span class="a-nav__pill">${icon("calendar-check")}</span>Hoy</a>
        <a class=${active === "dispositivos" ? "is-on" : ""} href="#/tecnico/dispositivos"
          ><span class="a-nav__pill">${icon("radio-tower")}${issues ? html`<b>${issues}</b>` : nothing}</span>Dispositivos</a
        >
        <a href="#/tecnico/hoy" @click=${(e: Event) => (e.preventDefault(), toast("Perfil de Iván"))}><span class="a-nav__pill">${icon("circle-user-round")}</span>Perfil</a>
      </nav>
    </div>`;
  }

  /* ---------------- Hoy ---------------- */

  private today() {
    const jobs = store.state.jobs;
    const cur = jobs.find((j) => j.status === "en curso");
    const issues = store.deviceIssues();
    return html`
      <header class="a-top">
        <div class="a-top__row">
          <span class="logo">${icon("house")}</span>
          <span class="a-top__k">Lunes, 7 de diciembre</span>
          <span class="av av--sm" style="--h:30">IC</span>
        </div>
        <h1 class="a-h1">Buenos días, Iván</h1>
        <p class="a-sub">${jobs.length} visitas · ${jobs.filter((j) => j.status === "hecha").length} hechas · ${issues.length} dispositivos con aviso</p>
      </header>

      ${cur ? this.currentJob(cur) : nothing}

      <h2 class="a-sec">Agenda</h2>
      <div class="a-list">
        ${jobs.map((j) => {
          const r = store.resident(j.residentId)!;
          const p = store.jobProgress(j);
          return html`<a class="a-job a-job--${j.status.replace(" ", "-")}" href="#/tecnico/instalacion/${j.id}">
            <span class="a-job__time num">${j.time}</span>
            <span class="a-job__line"></span>
            <div class="a-job__b">
              <b>${j.kind} · ${r.name}</b>
              <span>${r.address}, ${r.district}</span>
              <span class="a-job__meta">
                ${j.status === "hecha" ? html`<span class="tag tag--ok">${icon("check")} Hecha</span>` : nothing}
                ${j.status === "en curso" ? html`<span class="tag tag--att">En curso · ${p.done}/${p.total}</span>` : nothing}
                ${j.status === "pendiente" ? html`<span class="tag tag--line">Pendiente</span>` : nothing}
                ${!j.hubOk ? html`<span class="tag tag--warn">${icon("wifi-off")} Hub sin Internet</span>` : nothing}
              </span>
            </div>
          </a>`;
        })}
      </div>

      <h2 class="a-sec">Requieren atención <a href="#/tecnico/dispositivos">Ver todos</a></h2>
      <div class="a-list">${issues.slice(0, 3).map((d) => this.deviceRow(d))}</div>
    `;
  }

  private currentJob(j: Job) {
    const r = store.resident(j.residentId)!;
    const p = store.jobProgress(j);
    return html`<a class="a-now" href="#/tecnico/instalacion/${j.id}">
      <div class="a-now__k">${icon("wrench")} Ahora · ${j.time}</div>
      <b>${j.kind} completa</b>
      <span>${r.name} · ${r.address}</span>
      <div class="a-prog"><i style="width:${(p.done / p.total) * 100}%"></i></div>
      <div class="a-now__f"><span>${p.done} de ${p.total} dispositivos</span><span>Continuar ${icon("arrow-right")}</span></div>
    </a>`;
  }

  /* ---------------- Instalación por estancias (US-01) ---------------- */

  private install(id: string) {
    const j = store.job(id);
    if (!j) return html`<div class="m"><p class="m-empty">Visita no encontrada</p></div>`;
    const r = store.resident(j.residentId)!;
    const p = store.jobProgress(j);
    const complete = p.done === p.total;
    return html`<div class="m tec">
      <div class="m__scroll m__scroll--actions">
        <nav class="a-bar">
          <a href="#/tecnico/hoy" aria-label="Volver">${icon("arrow-left")}</a>
          <div><b>${r.name}</b><span>${j.kind} · ${j.id}</span></div>
          <button @click=${() => toast("Abriendo navegación…")} aria-label="Cómo llegar">${icon("map")}</button>
        </nav>

        <section class="a-card a-summary">
          <div class="a-ring" style="--p:${(p.done / p.total) * 100}">
            <b class="num">${p.done}/${p.total}</b>
          </div>
          <div>
            <b>${complete ? "Todo instalado" : `Faltan ${p.total - p.done} dispositivos`}</b>
            <span>${r.address}, ${r.district}</span>
            <span class="a-summary__c">${icon("file-check-2")} Consentimiento firmado · ${r.consent?.doc}</span>
          </div>
        </section>

        <section class="a-card a-hub">
          <span class="a-hub__ic">${icon("router")}</span>
          <div>
            <b>Hub local</b>
            <span>${j.hubOk ? "Conectado · procesa los datos en casa" : "Sin Internet · guardando eventos"}</span>
          </div>
          <span class="tag ${j.smsOk ? "tag--ok" : "tag--warn"}">${icon("message-square")} SMS ${j.smsOk ? "probado" : "sin probar"}</span>
        </section>

        <h2 class="a-sec">Estancias</h2>
        <div class="a-rooms">
          ${j.rooms.map(
            (room) => html`<div class="a-room">
              <div class="a-room__h">
                <span class="a-room__sw" style="background:${rooms[room.room].color}"></span>
                <b>${rooms[room.room].label}</b>
                <span>${room.devices.filter((d) => d.id).length}/${room.devices.length}</span>
              </div>
              ${room.devices.map((d, i) =>
                d.id
                  ? html`<div class="a-dev">
                      ${icon(deviceKinds[d.kind].icon)}
                      <span>${deviceKinds[d.kind].label}<small class="num">${d.id}</small></span>
                      ${d.verified ? html`<span class="tag tag--ok">${icon("radio")} Envía datos</span>` : html`<span class="tag tag--line">Sin verificar</span>`}
                    </div>`
                  : html`<a class="a-dev a-dev--todo" href="#/tecnico/escanear/${j.id}/${room.room}/${i}">
                      ${icon(deviceKinds[d.kind].icon)}
                      <span>${deviceKinds[d.kind].label}<small>Pendiente</small></span>
                      <span class="a-dev__scan">${icon("scan-qr-code")} Escanear</span>
                    </a>`,
              )}
            </div>`,
          )}
        </div>
      </div>
      <div class="m-actions">
        ${complete
          ? html`<a class="btn btn--primary btn--xl a-btn" href="#/tecnico/verificar/${j.id}">${icon("radar")} Verificar y finalizar</a>`
          : html`<a class="btn btn--primary btn--xl a-btn" href="#/tecnico/escanear/${j.id}">${icon("scan-qr-code")} Escanear siguiente</a>`}
      </div>
    </div>`;
  }

  /* ---------------- Escanear (US-01) ---------------- */

  private scan(id: string, room?: RoomId, idx?: number) {
    const j = store.job(id);
    if (!j) return html`<div class="m"><p class="m-empty">Visita no encontrada</p></div>`;
    let target = room !== undefined && idx !== undefined ? { room, idx } : undefined;
    if (!target) {
      for (const r of j.rooms) {
        const i = r.devices.findIndex((d) => !d.id);
        if (i >= 0) {
          target = { room: r.room, idx: i };
          break;
        }
      }
    }
    const slot = target ? j.rooms.find((r) => r.room === target!.room)?.devices[target.idx] : undefined;
    const kind = slot ? deviceKinds[slot.kind] : undefined;
    const done = slot?.id && slot.id === this.scanned;

    return html`<div class="scan">
      <nav class="a-bar a-bar--dark">
        <a href="#/tecnico/instalacion/${j.id}" aria-label="Cerrar">${icon("x")}</a>
        <div><b>Escanear dispositivo</b><span>${target ? `${rooms[target.room].label} · ${kind?.label}` : "Todo escaneado"}</span></div>
        <button @click=${() => toast("Linterna")} aria-label="Linterna">${icon("flashlight")}</button>
      </nav>
      <div class="scan__view">
        <div class="scan__frame${done ? " is-ok" : ""}">
          <i></i><i></i><i></i><i></i>
          ${done ? html`<span class="scan__ok">${icon("check")}</span>` : html`<span class="scan__laser"></span>`}
          <div class="scan__qr" aria-hidden="true"></div>
        </div>
        <p class="scan__hint">${done ? "Dispositivo detectado" : "Apunta al código QR de la parte trasera"}</p>
        <div class="scan__ble">${icon("bluetooth-searching")} Buscando también por Bluetooth…</div>
      </div>
      <div class="scan__sheet">
        ${!target
          ? html`<b>No quedan dispositivos pendientes</b>
              <a class="btn btn--primary btn--xl a-btn" href="#/tecnico/verificar/${j.id}">Ir a verificación</a>`
          : done
            ? html`<div class="scan__dev">
                  <span class="scan__dev-ic">${icon(kind!.icon)}</span>
                  <div><b>${kind!.label}</b><span class="num">${slot!.id} · señal −58 dBm · batería 100 %</span></div>
                </div>
                <div class="scan__assign">
                  <span>Asignar a</span>
                  <div class="scan__rooms">
                    ${j.rooms.map((r) => html`<span class="scan__room${r.room === target!.room ? " is-on" : ""}">${rooms[r.room].label}</span>`)}
                  </div>
                </div>
                <button
                  class="btn btn--primary btn--xl a-btn"
                  @click=${() => {
                    this.scanned = undefined;
                    toast(`${slot!.id} asignado a ${rooms[target!.room].label.toLowerCase()}`);
                    go(`tecnico/instalacion/${j.id}`);
                  }}
                >
                  Asignar y continuar
                </button>`
            : html`<div class="scan__dev">
                  <span class="scan__dev-ic">${icon(kind!.icon)}</span>
                  <div><b>${kind!.label}</b><span>Para ${rooms[target.room].label.toLowerCase()} · ${store.resident(j.residentId)?.name}</span></div>
                </div>
                <button
                  class="btn btn--ghost btn--xl a-btn"
                  @click=${() => {
                    this.scanned = store.scan(j.id, target!.room, target!.idx);
                    this.requestUpdate();
                  }}
                >
                  ${icon("scan-qr-code")} Simular escaneo
                </button>
                <button class="scan__manual" @click=${() => toast("Introducir el código a mano")}>Introducir código a mano</button>`}
      </div>
    </div>`;
  }

  /* ---------------- Verificar y cerrar (US-01 · US-02) ---------------- */

  private verify(id: string) {
    const j = store.job(id);
    if (!j) return html`<div class="m"><p class="m-empty">Visita no encontrada</p></div>`;
    const r = store.resident(j.residentId)!;
    const all = j.rooms.flatMap((room) => room.devices.map((d) => ({ ...d, room: room.room })));
    const ok = all.every((d) => d.id && d.verified);
    const missing = all.filter((d) => !d.id).length;
    const ready = ok && j.smsOk && j.hubOk;
    return html`<div class="m tec">
      <div class="m__scroll m__scroll--actions">
        <nav class="a-bar">
          <a href="#/tecnico/instalacion/${j.id}" aria-label="Volver">${icon("arrow-left")}</a>
          <div><b>Verificación</b><span>${r.name} · ${j.id}</span></div>
          <span></span>
        </nav>

        <p class="a-lead">La instalación solo se puede cerrar cuando <b>todos los dispositivos envían datos</b> al hub.</p>

        <h2 class="a-sec">Hub y respaldo</h2>
        <div class="a-list">
          <div class="a-check is-ok">${icon("wifi")}<span>Conexión a Internet<small>Fibra del domicilio · 18 ms</small></span>${icon("circle-check")}</div>
          <div class="a-check is-ok">${icon("cpu")}<span>Procesamiento local<small>Si se corta Internet, guarda los eventos y los envía después</small></span>${icon("circle-check")}</div>
          <div class="a-check ${j.smsOk ? "is-ok" : ""}">
            ${icon("message-square")}
            <span>Alertas por SMS<small>${j.smsOk ? "SMS de prueba recibido en la central" : "Módulo 4G instalado · falta la prueba"}</small></span>
            ${j.smsOk
              ? icon("circle-check")
              : html`<button
                  class="btn btn--sm btn--ghost"
                  @click=${() => {
                    this.smsSent = true;
                    j.smsOk = true;
                    store.verify(j.id);
                    toast("SMS de prueba recibido en la central");
                  }}
                >
                  ${this.smsSent ? "Enviado" : "Probar"}
                </button>`}
          </div>
        </div>

        <h2 class="a-sec">Dispositivos <span>${all.filter((d) => d.verified).length}/${all.length} envían datos</span></h2>
        <div class="a-list">
          ${all.map(
            (d) => html`<div class="a-check ${d.verified ? "is-ok" : d.id ? "is-wait" : "is-miss"}">
              ${icon(deviceKinds[d.kind].icon)}
              <span>${rooms[d.room].label} · ${deviceKinds[d.kind].label}<small class="num">${d.id ?? "Sin instalar"}${d.verified ? " · último dato hace 3 s" : ""}</small></span>
              ${d.verified ? icon("circle-check") : d.id ? html`<span class="a-spin"></span>` : icon("circle-dashed")}
            </div>`,
          )}
        </div>
        ${missing ? html`<p class="a-warn">${icon("triangle-alert")} Faltan ${missing} dispositivos por instalar.</p>` : nothing}
      </div>
      <div class="m-actions">
        ${ready
          ? html`<button
              class="btn btn--ok btn--xl a-btn"
              @click=${() => {
                store.finishJob(j.id, ME_NAME);
                toast(`Instalación cerrada. ${r.short} empieza la calibración de 14 días`);
                go("tecnico/hoy");
              }}
            >
              ${icon("badge-check")} Finalizar instalación
            </button>`
          : html`<button
              class="btn btn--primary btn--xl a-btn"
              ?disabled=${missing > 0}
              @click=${() => {
                store.verify(j.id);
                toast("Todos los dispositivos responden");
              }}
            >
              ${icon("radar")} Comprobar dispositivos
            </button>`}
      </div>
    </div>`;
  }

  /* ---------------- Flota (US-03 · US-02) ---------------- */

  private deviceRow(d: Device) {
    const r = store.resident(d.residentId)!;
    const low = d.battery < 20;
    return html`<div class="a-issue">
      <span class="a-issue__ic ${low ? "is-batt" : "is-sig"}">${icon(low ? "battery-low" : "wifi-off")}</span>
      <div>
        <b>${low ? `Batería al ${d.battery} %` : `Sin comunicar hace ${d.lastSeenMin} min`}</b>
        <span>${r.name} · ${rooms[d.room].label}</span>
        <span class="num">${deviceKinds[d.kind].label} · ${d.id}</span>
      </div>
      ${low ? battery(d.battery) : nothing}
    </div>`;
  }

  private fleet() {
    const issues = store.deviceIssues();
    const offline = store.state.hubs.filter((h) => !h.online);
    const total = store.state.devices.length;
    const list =
      this.devFilter === "bateria"
        ? issues.filter((d) => d.battery < 20)
        : this.devFilter === "senal"
          ? issues.filter((d) => d.lastSeenMin > 30)
          : this.devFilter === "hubs"
            ? []
            : issues;
    const chips: [typeof this.devFilter, string, number][] = [
      ["todos", "Todos", issues.length + offline.length],
      ["bateria", "Batería < 20 %", issues.filter((d) => d.battery < 20).length],
      ["senal", "Sin comunicar", issues.filter((d) => d.lastSeenMin > 30).length],
      ["hubs", "Hubs", offline.length],
    ];
    return html`
      <header class="a-top">
        <h1 class="a-h1">Dispositivos</h1>
        <p class="a-sub">${total} dispositivos en ${store.state.hubs.length} viviendas</p>
      </header>
      <div class="a-stats">
        <div><b class="num">${total - issues.length}</b><span>Funcionan bien</span></div>
        <div class="is-warn"><b class="num">${issues.length}</b><span>Con aviso</span></div>
        <div class="is-crit"><b class="num">${offline.length}</b><span>Hub sin Internet</span></div>
      </div>
      <div class="chips">
        ${chips.map(
          ([k, l, n]) => html`<button class="chip${this.devFilter === k ? " is-on" : ""}" @click=${() => ((this.devFilter = k), this.requestUpdate())}>
            ${l}<em>${n}</em>
          </button>`,
        )}
      </div>
      ${this.devFilter === "todos" || this.devFilter === "hubs"
        ? offline.map((h) => {
            const r = store.resident(h.residentId)!;
            return html`<div class="a-card a-hubwarn">
              <div class="a-hubwarn__h">${icon("router")}<b>Hub sin Internet</b><span class="tag tag--warn">desde 02:10</span></div>
              <p>${r.name} · ${r.address}</p>
              <div class="a-hubwarn__g">
                <div><b class="num">${h.buffered}</b><span>eventos guardados en el hub</span></div>
                <div><b>${h.sms ? "Activo" : "—"}</b><span>respaldo de alertas por SMS</span></div>
              </div>
              <p class="a-hubwarn__n">Las alertas críticas salen por SMS. Revisar el router en la visita de las 12:30.</p>
            </div>`;
          })
        : nothing}
      <div class="a-list" style="margin-top:10px">${list.map((d) => this.deviceRow(d))}</div>
    `;
  }
}

customElements.define("technician-app", TechnicianApp);
