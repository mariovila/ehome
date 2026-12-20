import { day, initialState } from "../data/seed";
import type {
  Alert,
  AlertStatus,
  AppState,
  Handover,
  AuditEntry,
  Device,
  Job,
  PermLevel,
  Person,
  Resident,
  Role,
  RoomId,
  Sensitivity,
  Visit,
  VisitResult,
} from "../data/types";
import { at, hhmm, nowIso, today } from "../lib/clock";
import { results } from "../lib/labels";
import { simFlags } from "../sim/flags";

export const STORAGE_KEY = "ehome:state:v11";
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const load = (): AppState => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      if (parsed.version === initialState.version) return parsed;
    }
  } catch {
    /* sin persistencia: seguimos en memoria */
  }
  return clone(initialState);
};

const severityRank = { critica: 0, aviso: 1, info: 2 } as const;
const statusRank: Record<AlertStatus, number> = { nueva: 0, escalada: 1, atendiendo: 2, resuelta: 3, normal: 4 };

export const ACTIVE: AlertStatus[] = ["nueva", "escalada", "atendiendo"];

/**
 * Fases del storyboard para la alerta de Carmen. Cada pantalla pide la fase que
 * cuenta; si el estado real va por detrás, se muestra una simulación sin guardarla.
 */
export type Phase = "coordinacion" | "enviada" | "en-camino" | "cerrada";
const PHASES: Phase[] = ["coordinacion", "enviada", "en-camino", "cerrada"];
export const STORY_ALERT = "AL-3107";
export const COORDINATOR = "Rubén Otero";
export const phaseOf = (a: Alert): Phase =>
  a.status === "nueva" ? "coordinacion" : a.status === "escalada" ? "enviada" : a.status === "atendiendo" ? "en-camino" : "cerrada";

/** Tiempo estimado de llegada de un cuidador a un domicilio, en minutos. */
export const etaTo = (p: Person | undefined, r: Resident): number => {
  if (!p?.pos) return 30;
  return Math.max(4, Math.round(Math.hypot(p.pos[0] - r.pos[0], p.pos[1] - r.pos[1]) * 0.9));
};

type ActOpts = { actor: string; comment?: string; to?: string; eta?: number; result?: VisitResult; at?: string };

class Store {
  state: AppState;
  private persist: boolean;
  private listeners = new Set<() => void>();

  constructor(state?: AppState) {
    this.persist = !state;
    this.state = state ?? load();
    // Varias pestañas (por ejemplo, una por experiencia) comparten el mismo estado.
    if (this.persist && typeof window !== "undefined") {
      window.addEventListener("storage", (e) => {
        if (e.key !== STORAGE_KEY || !e.newValue) return;
        try {
          this.state = JSON.parse(e.newValue) as AppState;
          this.notify();
        } catch {
          /* ignore */
        }
      });
    }
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Repinta las vistas sin guardar (por ejemplo, cuando solo avanza el reloj). */
  notify(): void {
    this.listeners.forEach((fn) => fn());
  }

  /** Sustituye todo el estado (lo usa la simulación al cargar un escenario). */
  replace(state: AppState): void {
    this.state = state;
    this.commit();
  }

  /** Guarda y repinta después de que el motor de simulación cambie el estado. */
  save(): void {
    this.commit();
  }

  private commit(): void {
    if (!this.persist) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      /* ignore */
    }
    this.listeners.forEach((fn) => fn());
  }

  reset(): void {
    this.state = clone(initialState);
    this.commit();
  }

  /* ---------------- lecturas ---------------- */

  resident(id: string): Resident | undefined {
    return this.state.residents.find((r) => r.id === id);
  }
  person(id?: string): Person | undefined {
    return id ? this.state.people.find((p) => p.id === id) : undefined;
  }
  alert(id: string): Alert | undefined {
    return this.state.alerts.find((a) => a.id === id);
  }
  job(id: string): Job | undefined {
    return this.state.jobs.find((j) => j.id === id);
  }
  staff(role?: Role): Person[] {
    return this.state.people.filter((p) => (role ? p.role === role : p.role !== "familiar"));
  }

  sortAlerts(list: Alert[]): Alert[] {
    return [...list].sort(
      (a, b) =>
        // #12: las activas antes que las cerradas; dentro, por gravedad y de la más antigua a la más reciente.
        Number(!ACTIVE.includes(a.status)) - Number(!ACTIVE.includes(b.status)) ||
        severityRank[a.severity] - severityRank[b.severity] ||
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
        statusRank[a.status] - statusRank[b.status],
    );
  }

  activeAlerts(): Alert[] {
    return this.sortAlerts(this.state.alerts.filter((a) => ACTIVE.includes(a.status)));
  }

  residentsOf(caregiverId: string): Resident[] {
    return this.state.residents.filter((r) => r.caregiverIds.includes(caregiverId));
  }

  /** Personas que ve un cuidador: las suyas y las de las visitas urgentes que le han enviado. */
  caseloadOf(caregiverId: string): Resident[] {
    const sent = new Set(this.state.alerts.filter((a) => a.assigneeId === caregiverId && ACTIVE.includes(a.status)).map((a) => a.residentId));
    return this.state.residents.filter((r) => r.caregiverIds.includes(caregiverId) || sent.has(r.id));
  }

  /** Alertas que llegan a un cuidador: solo las que coordinación le ha enviado. */
  alertsOf(caregiverId: string): Alert[] {
    return this.sortAlerts(this.state.alerts.filter((a) => a.assigneeId === caregiverId && a.type !== "dispositivo"));
  }

  visitsOf(caregiverId: string): Visit[] {
    const rank = { urgente: 0, "en curso": 1, programada: 2, retrasada: 2, adelantada: 3, hecha: 4 } as const;
    return this.state.visits
      .filter((v) => v.caregiverId === caregiverId)
      .sort((a, b) => (a.status === "urgente" ? -1 : b.status === "urgente" ? 1 : a.time.localeCompare(b.time) || rank[a.status] - rank[b.status]));
  }

  /** Visitas que el escalado ha dejado colgadas y coordinación tiene que reprogramar (#15). */
  delayedVisits(): Visit[] {
    return this.state.visits.filter((v) => v.status === "retrasada");
  }

  /** La alerta tal como está en una fase del storyboard (sin guardar nada si hay que simularla). */
  preview(alertId: string, phase: Phase): Alert | undefined {
    const live = this.alert(alertId);
    if (!live || alertId !== STORY_ALERT || simFlags.active) return live;
    if (PHASES.indexOf(phaseOf(live)) >= PHASES.indexOf(phase)) return live;
    const tmp = new Store(clone(this.state));
    tmp.advance(alertId, phase);
    return tmp.alert(alertId);
  }

  /** Estado completo en una fase del storyboard (para las pantallas que lo necesitan). */
  previewStore(phase: Phase): Store {
    const live = this.alert(STORY_ALERT);
    if (simFlags.active || !live || PHASES.indexOf(phaseOf(live)) >= PHASES.indexOf(phase)) return this;
    const tmp = new Store(clone(this.state));
    tmp.advance(STORY_ALERT, phase);
    return tmp;
  }

  /** Avanza la alerta de Carmen hasta una fase, con los pasos del storyboard. */
  advance(alertId: string, phase: Phase, overrides: { result?: VisitResult; comment?: string; to?: string } = {}): void {
    const a = this.alert(alertId);
    if (!a || alertId !== STORY_ALERT) return;
    if (simFlags.active) {
      // En simulación no hay guion: cada pantalla hace solo su paso, con la hora real.
      const actor = this.person(a.assigneeId)?.name ?? "Laura Varela";
      if (phase === "en-camino" && a.status === "escalada") this.act(alertId, "aceptar", { actor });
      else if (phase === "cerrada" && ACTIVE.includes(a.status)) this.act(alertId, "resolver", { actor, result: overrides.result ?? "estable", comment: overrides.comment });
      return;
    }
    const target = PHASES.indexOf(phase);
    let cur = PHASES.indexOf(phaseOf(a));
    while (cur < target) {
      const next = PHASES[cur + 1];
      if (next === "enviada") {
        a.log.push({ at: at("10:31"), actor: COORDINATOR, action: "Llamada a Carmen sin respuesta" });
        this.act(alertId, "escalar", {
          actor: COORDINATOR,
          to: overrides.to ?? "u-laura",
          comment: "No contesta al fijo. Adelanto su visita de la tarde. Noche inquieta: revisa cómo se encuentra y la tensión.",
          at: at("10:32"),
        });
      } else if (next === "en-camino") {
        this.act(alertId, "aceptar", { actor: this.person(a.assigneeId)?.name ?? "Laura Varela", at: today("10:33") });
      } else if (next === "cerrada") {
        this.act(alertId, "resolver", {
          actor: this.person(a.assigneeId)?.name ?? "Laura Varela",
          result: overrides.result ?? "estable",
          comment:
            overrides.comment ??
            "Estaba en la cama, mareada al levantarse: tensión 95/60. Ha desayunado conmigo y bebido agua; ya está bien. Aviso a su médico para revisar la medicación.",
          at: today("11:15"),
        });
      }
      cur += 1;
    }
  }

  /**
   * La alerta que cuentan las pantallas de la familia y del cuidador: en el
   * storyboard, la de Carmen (AL-3107); en simulación, la más reciente de la
   * persona protagonista, si la hay.
   */
  focusAlert(residentId = simFlags.active ? simFlags.residentId : "r-carmen"): Alert | undefined {
    if (!simFlags.active) return this.alert(STORY_ALERT);
    if (simFlags.multi && arguments.length === 0) {
      // Jornada: la alerta que avisa a alguien y que se ha movido más recientemente.
      const last = (a: Alert) => a.log[a.log.length - 1]?.at ?? a.createdAt;
      return this.state.alerts
        .filter((a) => a.type !== "dispositivo" && a.severity !== "info" && a.createdAt >= simFlags.start)
        .sort((a, b) => last(b).localeCompare(last(a)))[0];
    }
    return this.alertsFor(residentId).find((a) => a.type !== "dispositivo");
  }

  alertsFor(residentId: string): Alert[] {
    return this.state.alerts
      .filter((a) => a.residentId === residentId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  activeAlertFor(residentId: string): Alert | undefined {
    return this.sortAlerts(this.alertsFor(residentId).filter((a) => ACTIVE.includes(a.status) && a.type !== "dispositivo"))[0];
  }

  /** Semáforo: rojo (alerta crítica), ámbar (media), verde. */
  tone(r: Resident): "red" | "amber" | "green" {
    const a = this.activeAlertFor(r.id);
    if (!a) return "green";
    return a.severity === "critica" ? "red" : "amber";
  }

  devicesOf(residentId: string): Device[] {
    return this.state.devices.filter((d) => d.residentId === residentId);
  }

  deviceIssues(): Device[] {
    return this.state.devices.filter((d) => d.battery < 20 || d.lastSeenMin > 30);
  }

  notesOf(residentId: string) {
    return this.state.notes.filter((n) => n.residentId === residentId).sort((a, b) => b.at.localeCompare(a.at));
  }

  /* ---------------- acciones ---------------- */

  private audit(actor: string, text: string, scope: AuditEntry["scope"], when = nowIso()): void {
    this.state.audit.unshift({ id: `a${Date.now()}${Math.random()}`, at: when, actor, text, scope });
  }

  /**
   * Acciones sobre una alerta, siempre registradas (#9 · #12 · #15 · #18 · #27).
   * Flujo: e-Home avisa a coordinación → el coordinador la resuelve desde la
   * central o la envía a un cuidador → el cuidador acepta y cierra la visita.
   */
  act(alertId: string, action: "escalar" | "aceptar" | "rechazar" | "resolver" | "normal", opts: ActOpts): void {
    const a = this.alert(alertId);
    if (!a) return;
    const r = this.resident(a.residentId);
    const t = opts.at ?? nowIso();
    const log = (action: string, comment?: string, actor = opts.actor) => a.log.push({ at: t, actor, action, comment: comment?.trim() || undefined });

    switch (action) {
      case "escalar": {
        const to = this.person(opts.to);
        if (!to || !r) return;
        const eta = etaTo(to, r);
        a.status = "escalada";
        a.assigneeId = to.id;
        a.eta = eta;
        log(`Enviada a ${to.name} (≈${eta} min)`, opts.comment);
        this.audit(opts.actor, `Envió la alerta ${a.id} de ${r.name} a ${to.name}`, "alerta", t);
        // #15: la visita entra en la agenda del cuidador; la suya siguiente se retrasa
        // y la visita habitual de la persona se marca como adelantada.
        const hhmmT = hhmm(t);
        const next = this.state.visits
          .filter((v) => v.caregiverId === to.id && v.status === "programada" && v.time > hhmmT)
          .sort((x, y) => x.time.localeCompare(y.time))[0];
        if (next) {
          next.status = "retrasada";
          next.note = `Por la visita urgente a ${r.short}`;
        }
        this.state.visits
          .filter((v) => v.residentId === r.id && v.status === "programada" && v.caregiverId !== to.id)
          .forEach((v) => {
            v.status = "adelantada";
            v.note = `Adelantada a hoy a las ${hhmmT} con ${to.short}`;
          });
        this.state.visits.push({ id: `V-${a.id}`, caregiverId: to.id, residentId: r.id, time: hhmmT, kind: "Visita urgente", status: "urgente", alertId: a.id, note: opts.comment });
        break;
      }
      case "aceptar": {
        a.status = "atendiendo";
        a.eta = opts.eta ?? a.eta ?? 6;
        log(`Acepta · en camino (${a.eta} min)`);
        if (a.familyNotified) log(`Familia informada: «${opts.actor.split(" ")[0]} va de camino»`, undefined, "e-Home");
        break;
      }
      case "rechazar": {
        const who = this.person(a.assigneeId);
        a.status = "nueva";
        delete a.eta;
        log("No puede ir · vuelve a coordinación", opts.comment);
        this.state.visits = this.state.visits.filter((v) => !(v.alertId === a.id && v.caregiverId === who?.id));
        this.state.visits.filter((v) => v.status === "retrasada" && v.caregiverId === who?.id).forEach((v) => ((v.status = "programada"), delete v.note));
        delete a.assigneeId;
        break;
      }
      case "resolver": {
        const res = opts.result ?? "llamada";
        a.status = "resuelta";
        a.result = res;
        delete a.eta;
        log(res === "llamada" ? "Resuelta desde la central" : `Cerró la visita · ${results[res].label}`, opts.comment);
        if (a.familyNotified) log(`Familia informada: «${results[res].family}»`, undefined, "e-Home");
        // «Avisar a su médico»: llega a los avisos del equipo en su app de informes (#24).
        const doc = r?.doctor && this.person(r.doctor);
        if (doc && /m[eé]dic/i.test(opts.comment ?? "")) log(`Aviso enviado a ${doc.name} (médico) con el informe a fecha de hoy`, undefined, "e-Home");
        this.state.visits.filter((v) => v.alertId === a.id).forEach((v) => (v.status = "hecha"));
        if (r && res !== "llamada") {
          r.room = "cocina";
          r.lastActivity = t;
        }
        if (opts.comment?.trim() && r) this.addNote(r.id, opts.comment, opts.actor, false, t);
        break;
      }
      case "normal": {
        a.status = "normal";
        delete a.eta;
        log("Marcó «Era normal»", opts.comment);
        if (r && r.model.state === "activo") {
          r.model.examples += 1;
          r.model.version += 1;
          log(`Caso añadido al modelo de ${r.short} (v${r.model.version})`, undefined, "e-Home");
          r.versions.unshift({ v: r.model.version, at: t, note: `Caso «Era normal» de ${opts.actor}: ${a.title.toLowerCase()}`, examples: r.model.examples });
        }
        if (a.familyNotified) log("Familia informada: «Todo en orden»", undefined, "e-Home");
        this.audit(opts.actor, `Marcó «Era normal» la alerta ${a.id} de ${r?.name ?? ""}`, "modelo", t);
        break;
      }
    }
    this.commit();
  }

  /** Deja constancia de una llamada desde la central. */
  logCall(alertId: string, actor: string, action: string): void {
    const a = this.alert(alertId);
    if (!a) return;
    a.log.push({ at: nowIso(), actor, action });
    this.commit();
  }

  /** #5: tolerancia general de una persona; se aplica sin reentrenar. */
  setTolerance(residentId: string, tolerance: NonNullable<Resident["tolerance"]>, actor: string): void {
    const r = this.resident(residentId);
    if (!r) return;
    r.tolerance = tolerance;
    this.audit(actor, `${r.name} · tolerancia ${tolerance}`, "config");
    this.commit();
  }

  /** #15: reprogramar una visita retrasada con otro cuidador. */
  moveVisit(visitId: string, to: string, actor: string): void {
    const v = this.state.visits.find((x) => x.id === visitId);
    const p = this.person(to);
    if (!v || !p) return;
    v.caregiverId = to;
    v.status = "programada";
    v.note = `Reasignada por ${actor.split(" ")[0]}`;
    this.audit(actor, `Reasignó la visita de las ${v.time} de ${this.resident(v.residentId)?.name} a ${p.name}`, "usuarios");
    this.commit();
  }

  /** Entrega del turno de coordinación al siguiente (queda registrada). */
  handover(from: string, to: string, shift: Handover["shift"], note: string, commit = true, when = nowIso()): void {
    const open = this.state.alerts.filter((a) => ACTIVE.includes(a.status) && a.type !== "dispositivo").length;
    (this.state.handovers ??= []).unshift({ at: when, shift, from, to, note: note.trim(), open });
    this.audit(from, `Entregó el turno de ${shift} a ${to}${open ? ` con ${open} alerta${open > 1 ? "s" : ""} abierta${open > 1 ? "s" : ""}` : ""}`, "alerta", when);
    if (commit) this.commit();
  }

  addNote(residentId: string, text: string, author: string, commit = true, when = nowIso()): void {
    if (!text.trim()) return;
    this.state.notes.unshift({ id: `n${Date.now()}`, residentId, author, at: when, text: text.trim() });
    if (commit) this.commit();
  }

  /** Pausa de la monitorización con caducidad automática. */
  setPrivacy(residentId: string, hours: number | null, actor: string): void {
    const r = this.resident(residentId);
    if (!r) return;
    if (hours === null) {
      delete r.privacyUntil;
      this.audit(actor, `Reanudó la monitorización de ${r.name}`, "privacidad");
    } else {
      const until = new Date(nowIso());
      until.setMinutes(until.getMinutes() + hours * 60);
      r.privacyUntil = until.toISOString();
      this.audit(actor, `Activó el modo privacidad de ${r.name} hasta las ${hhmm(r.privacyUntil)}`, "privacidad");
    }
    this.commit();
  }

  /** #5: tolerancia por tipo de alerta. */
  setSensitivity(residentId: string, type: Sensitivity["type"], patch: Partial<Sensitivity>, actor: string): void {
    const r = this.resident(residentId);
    const s = r?.sensitivity.find((x) => x.type === type);
    if (!r || !s) return;
    Object.assign(s, patch);
    const what = patch.enabled === undefined ? `sensibilidad ${s.level}` : patch.enabled ? "activada" : "desactivada";
    this.audit(actor, `${r.name} · alerta «${type}»: ${what}`, "config");
    this.commit();
  }

  /** #27: volver a una versión anterior del modelo. */
  restoreVersion(residentId: string, v: number, actor: string): void {
    const r = this.resident(residentId);
    if (!r) return;
    const target = r.versions.find((x) => x.v === v);
    if (!target) return;
    const next = r.model.version + 1;
    r.model.version = next;
    r.versions.unshift({ v: next, at: nowIso(), note: `Restaurada desde v${v}`, examples: target.examples });
    this.audit(actor, `Restauró el modelo de ${r.name} a la versión ${v} (nueva v${next})`, "modelo");
    this.commit();
  }

  /** #28 */
  assign(residentId: string, caregiverIds: string[], actor: string): void {
    const r = this.resident(residentId);
    if (!r) return;
    r.caregiverIds = caregiverIds;
    this.audit(actor, `Asignó a ${caregiverIds.map((id) => this.person(id)?.short).join(", ")} a ${r.name}`, "usuarios");
    this.commit();
  }

  createResident(
    data: { name: string; age: number; address: string; district: string; caregiverIds: string[]; contact: string; doctor: string; conditions: string },
    actor: string,
  ): string {
    const id = `r-${Date.now()}`;
    const short = data.name.split(" ")[0] ?? data.name;
    const base = this.resident("r-pilar")!;
    this.state.residents.push({
      ...clone(base),
      id,
      name: data.name,
      short,
      familyName: short,
      familyId: undefined,
      age: data.age,
      address: data.address,
      district: data.district,
      pos: [30 + Math.random() * 40, 30 + Math.random() * 35],
      caregiverIds: data.caregiverIds,
      consent: null,
      contact: data.contact,
      doctor: data.doctor,
      conditions: data.conditions,
    });
    this.audit(actor, `Dio de alta a ${data.name} y le asignó a ${data.caregiverIds.map((c) => this.person(c)?.short).join(", ")}`, "usuarios");
    this.commit();
    return id;
  }

  removeResident(residentId: string, actor: string): void {
    const r = this.resident(residentId);
    if (!r) return;
    this.state.residents = this.state.residents.filter((x) => x.id !== residentId);
    this.audit(actor, `Dio de baja a ${r.name}`, "usuarios");
    this.commit();
  }

  /** #28: cada rol ve lo que le corresponde. */
  setPerm(area: string, role: Exclude<Role, "tecnico" | "medico">, level: PermLevel, actor: string): void {
    const row = this.state.perms.find((p) => p.area === area);
    if (!row) return;
    row.levels[role] = level;
    const label = { none: "sin acceso", read: "lectura", write: "lectura y escritura" }[level];
    this.audit(actor, `Rol ${role} · «${area}»: ${label}`, "roles");
    this.commit();
  }

  /* ---------------- técnico (#1 · #29) ---------------- */

  scan(jobId: string, room: RoomId, index: number): string | undefined {
    const job = this.job(jobId);
    const slot = job?.rooms.find((r) => r.room === room)?.devices[index];
    if (!job || !slot || slot.id) return undefined;
    const prefix = slot.kind === "pir" ? "PIR" : "MAG";
    slot.id = `${prefix}-${5206 + Math.floor(Math.random() * 80)}`;
    slot.verified = false;
    this.commit();
    return slot.id;
  }

  verify(jobId: string): void {
    const job = this.job(jobId);
    if (!job) return;
    job.rooms.forEach((r) => r.devices.forEach((d) => d.id && (d.verified = true)));
    job.smsOk = true;
    this.commit();
  }

  finishJob(jobId: string, actor: string): void {
    const job = this.job(jobId);
    if (!job) return;
    job.status = "hecha";
    const r = this.resident(job.residentId);
    // Los sensores instalados pasan a ser dispositivos de la casa (empiezan a mandar datos).
    for (const room of job.rooms)
      for (const slot of room.devices) {
        if (!slot.id) continue;
        const d = this.state.devices.find((x) => x.id === slot.id);
        if (d) Object.assign(d, { battery: 100, lastSeenMin: 0 });
        else this.state.devices.push({ id: slot.id, residentId: job.residentId, kind: slot.kind, room: room.room, battery: 100, lastSeenMin: 0 });
      }
    // Una reparación deja bien todos los sensores de la casa y cierra sus avisos técnicos.
    if (job.kind !== "Instalación") {
      this.devicesOf(job.residentId).forEach((d) => {
        if (d.battery < 20) d.battery = 100;
        d.lastSeenMin = 0;
      });
      this.state.alerts
        .filter((a) => a.residentId === job.residentId && a.type === "dispositivo" && ACTIVE.includes(a.status))
        .forEach((a) => {
          a.status = "resuelta";
          a.log.push({ at: nowIso(), actor, action: `Resuelto en el domicilio (${job.kind.toLowerCase()})` });
        });
    }
    // Con la pasarela comprobada, vuelve a estar en línea y envía lo que tenía guardado.
    const hub = this.state.hubs.find((h) => h.residentId === job.residentId);
    if (hub && (job.hubOk || job.kind !== "Instalación")) {
      hub.online = true;
      hub.buffered = 0;
      hub.sms = job.smsOk || hub.sms;
    } else if (!hub && job.hubOk) this.state.hubs.push({ residentId: job.residentId, online: true, buffered: 0, sms: job.smsOk, firmware: "2.4.1" });
    if (r && r.model.state === "aprendiendo" && r.model.day === 0) {
      r.model.day = 1;
      r.model.version = 1;
      r.versions = [{ v: 1, at: nowIso(), note: "Inicio de la calibración (14 días)", examples: 0 }];
      // Mientras aprende, la simulación usa una rutina de partida genérica (la real se aprende en 14 días).
      if (!r.usual.length) r.usual = day({ wake: "08:30", lunch: "13:45", dinner: "20:45", bed: "23:00" });
      r.lastActivity = nowIso();
    }
    this.audit(actor, `Finalizó la ${job.kind.toLowerCase()} de ${r?.name ?? ""}`, "config");
    this.commit();
  }

  jobProgress(job: Job): { done: number; total: number } {
    const all = job.rooms.flatMap((r) => r.devices);
    return { done: all.filter((d) => d.id).length, total: all.length };
  }
}

export type { Store };
export const store = new Store();
export { at };
