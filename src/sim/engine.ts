/**
 * Motor de la simulación.
 *
 * - Reloj: la hora simulada se calcula a partir de un ancla (hora real ↔ hora
 *   simulada) y de la velocidad. Todas las pestañas calculan la misma hora sin
 *   hablar entre ellas.
 * - Mundo: historial de estancias, eventos de sensores y lo que ya ha pasado.
 *   Solo una pestaña (la «líder», elegida con Web Locks) hace avanzar el mundo;
 *   el resto recibe los cambios por localStorage.
 * - Cada minuto simulado: guion del escenario, rutina de las demás personas,
 *   reglas de la IA, temporizadores de escalado y, si están activados, los
 *   actores automáticos (coordinador y cuidador).
 */
import type { Alert, Person, Resident, RoomId } from "../data/types";
import { BASE, hhmm, setNow } from "../lib/clock";
import { rooms } from "../lib/labels";
import { toast } from "../lib/toast";
import { ACTIVE, etaTo, store } from "../state/store";
import { simFlags } from "./flags";
import { clearGuideMarks } from "./shift";
import { evaluate, timelineFor, type Detection } from "./rules";
import { weatherAt } from "./weather";
import { castOf, memberOf, scenario, scenarios, type Actors, type CastMember, type Scenario, type ScriptAction } from "./scenarios";
import { clone, label, onDay, rhythmFrom, usualTransitions, worldAt, type Move, type SensorEvent } from "./world";

const MIN = 60_000;
const CLOCK_KEY = "ehome:sim:clock:v1";
const WORLD_KEY = "ehome:sim:world:v1";
const CMD_KEY = "ehome:sim:cmd";
export const SYSTEM = "e-Home";

export const SPEEDS = [1, 10, 60, 300] as const;

interface ClockState {
  active: boolean;
  scenarioId?: string;
  /** Hora real (ms) y hora simulada (ms) del último ancla. */
  anchorReal: number;
  anchorSim: number;
  speed: number;
  playing: boolean;
  /** Coordinador y cuidador actúan solos. */
  auto: boolean;
  /** Papel que juega la persona que usa la demo: ese actor deja de ser automático. */
  role?: GuideRole | null;
  /** Cuidador que maneja la persona que usa la demo (rol «cuidador»). */
  me?: string;
  /** Familiar que maneja la persona que usa la demo (rol «familiar»). */
  family?: string;
  /** Persona que se ve en la casa simulada. */
  focus?: string;
}

export type GuideRole = "coordinador" | "cuidador" | "familiar" | "tecnico" | "medico";

interface WorldState {
  history: Record<string, Move[]>;
  events: SensorEvent[];
  scriptIndex: number;
  /** Paso del guion por persona (escenarios con varias protagonistas). */
  scripts?: Record<string, number>;
  fired: string[];
  done: string[];
  /** Sensores que han dejado de comunicar: id → desde cuándo. */
  silent: Record<string, string>;
  /** Último minuto procesado (ISO). */
  last: string;
  seq: number;
}

export type Command =
  | { type: "action"; action: ScriptAction; residentId?: string }
  | { type: "reset-sensors"; residentId?: string }
  | { type: "arrive"; alertId: string };

const readJson = <T>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};
const writeJson = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* sin persistencia */
  }
};

const stopped = (): ClockState => ({ active: false, anchorReal: Date.now(), anchorSim: BASE.getTime(), speed: 60, playing: false, auto: true });

/* ------------------------------------------------------------------ */
/* Turnos y disponibilidad                                              */
/* ------------------------------------------------------------------ */

const shiftOf = (d: Date): "mañana" | "tarde" | "noche" => {
  const h = d.getHours();
  return h >= 8 && h < 15 ? "mañana" : h >= 15 && h < 22 ? "tarde" : "noche";
};

/** Nota de relevo que escribe la coordinación automática con lo que queda pendiente. */
const handoverNote = (): string => {
  const lines: string[] = [];
  const start = simFlags.start ?? "";
  for (const a of store.state.alerts.filter((x) => x.createdAt >= start && x.status === "resuelta" && x.result === "seguimiento")) {
    const c = [...a.log].reverse().find((l) => l.comment)?.comment;
    lines.push(`${store.resident(a.residentId)?.short}: seguimiento${c ? ` (${c.replace(/\.$/, "")})` : ""}.`);
  }
  for (const r of store.state.residents.filter((x) => x.model.state === "aprendiendo" && x.model.day <= 1 && x.usual.length))
    lines.push(`${r.short} empieza la calibración: esta noche solo saltan las alertas críticas.`);
  const pending = store.state.jobs.filter((j) => j.status !== "hecha").length;
  if (pending) lines.push(`${pending} trabajo${pending > 1 ? "s" : ""} técnico${pending > 1 ? "s" : ""} sin terminar.`);
  return lines.join(" ") || "Sin pendientes.";
};

/** Coordinador de turno: Rubén por la mañana, Iria por la tarde y la noche. */
export const coordinatorAt = (d: Date): Person | undefined =>
  store.state.people.find((p) => p.role === "coordinador" && (shiftOf(d) === "mañana" ? p.shift === "mañana" : p.shift === "noche"));

/** Cuidadores de turno libres, del más cercano al más lejano. */
export const nearestCaregivers = (r: Resident, exclude: string[] = []): Person[] => {
  const busy = new Set(store.state.alerts.filter((a) => (a.status === "escalada" || a.status === "atendiendo") && a.residentId !== r.id).map((a) => a.assigneeId));
  return store.state.people
    .filter((p) => p.role === "cuidador" && p.onShift && !busy.has(p.id) && !exclude.includes(p.id))
    .sort((a, b) => etaTo(a, r) - etaTo(b, r));
};

/** Qué está haciendo un cuidador ahora: en una visita, conduciendo hacia una urgencia o entre visitas. */
export type CaregiverState =
  | { kind: "visita"; residentId: string; until: string }
  | { kind: "urgencia"; alertId: string; residentId: string; arrive: string }
  | { kind: "en-casa"; alertId: string; residentId: string }
  | { kind: "ruta" }
  | { kind: "libre" };

export const caregiverState = (id: string, now: Date): CaregiverState => {
  const p = store.person(id);
  if (!p?.onShift) return { kind: "libre" };
  const a = store.state.alerts.find((x) => x.assigneeId === id && x.status === "atendiendo");
  if (a) {
    const acc = [...a.log].reverse().find((l) => l.action.startsWith("Acepta"));
    const arrived = a.log.some((l) => l.action.startsWith("Llega al domicilio"));
    const arrive = new Date(new Date(acc?.at ?? a.createdAt).getTime() + (a.eta ?? 6) * MIN);
    if (!arrived && now < arrive) return { kind: "urgencia", alertId: a.id, residentId: a.residentId, arrive: arrive.toISOString() };
    return { kind: "en-casa", alertId: a.id, residentId: a.residentId };
  }
  const tod = label(now);
  const v = store.state.visits.find((x) => x.caregiverId === id && !x.alertId && x.status === "en curso");
  if (v) return { kind: "visita", residentId: v.residentId, until: label(new Date(onDay(v.time).getTime() + 45 * MIN)) };
  const later = store.state.visits.some((x) => x.caregiverId === id && x.time > tod && x.status !== "hecha");
  return later ? { kind: "ruta" } : { kind: "libre" };
};

/* ------------------------------------------------------------------ */
/* Motor                                                                */
/* ------------------------------------------------------------------ */

class Sim {
  clock: ClockState = readJson<ClockState>(CLOCK_KEY) ?? stopped();
  world: WorldState | null = readJson<WorldState>(WORLD_KEY);
  private leader = false;
  private timer?: number;
  private lastLabel = "";
  private listeners = new Set<() => void>();

  start(): void {
    this.syncFlags();
    this.applyClock();
    // Elección de líder: la primera pestaña que coge el cerrojo lo mantiene.
    const locks = (navigator as Navigator & { locks?: LockManager }).locks;
    if (locks?.request) {
      void locks.request("ehome-sim-leader", () => {
        this.leader = true;
        return new Promise<void>(() => undefined);
      });
    } else this.leader = true;

    window.addEventListener("storage", (e) => {
      if (e.key === CLOCK_KEY) {
        this.clock = readJson<ClockState>(CLOCK_KEY) ?? stopped();
        this.syncFlags();
        this.applyClock();
        this.emit();
        store.notify();
      } else if (e.key === WORLD_KEY) {
        this.world = readJson<WorldState>(WORLD_KEY);
        this.emit();
      } else if (e.key === CMD_KEY && e.newValue && this.leader) {
        const cmd = JSON.parse(e.newValue) as Command & { id: number };
        this.apply(cmd);
      }
    });
    this.timer = window.setInterval(() => this.tick(), 250);
  }

  /* ---------------- lectura ---------------- */

  get active(): boolean {
    return this.clock.active;
  }
  get scenario(): Scenario | undefined {
    return scenario(this.clock.scenarioId);
  }
  /** Persona que enseña la casa simulada. */
  get focusId(): string {
    const sc = this.scenario;
    const f = this.clock.focus;
    return f && store.resident(f) ? f : (sc?.residentId ?? "r-carmen");
  }
  get role(): GuideRole | null {
    return this.clock.role ?? null;
  }
  /** ¿Actúa solo el coordinador? */
  get autoCoordinator(): boolean {
    return this.clock.auto && this.clock.role !== "coordinador";
  }
  /** ¿Actúa solo este cuidador? */
  autoCaregiver(id: string | undefined): boolean {
    return this.clock.auto && !(this.clock.role === "cuidador" && (this.clock.me ?? "u-laura") === id);
  }
  now(): Date {
    if (!this.clock.active) return new Date(BASE);
    const realDelta = this.clock.playing ? Date.now() - this.clock.anchorReal : 0;
    return new Date(this.clock.anchorSim + realDelta * this.clock.speed);
  }
  events(residentId?: string): SensorEvent[] {
    const all = this.world?.events ?? [];
    return residentId ? all.filter((e) => e.residentId === residentId) : all;
  }
  history(residentId: string): Move[] {
    return this.world?.history[residentId] ?? [];
  }
  silent(): Record<string, string> {
    return this.world?.silent ?? {};
  }
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  /* ---------------- controles ---------------- */

  private saveClock() {
    writeJson(CLOCK_KEY, this.clock);
    this.syncFlags();
    this.emit();
  }
  private saveWorld() {
    if (this.world) writeJson(WORLD_KEY, this.world);
  }
  private syncFlags() {
    simFlags.active = this.clock.active;
    simFlags.residentId = this.scenario?.residentId ?? "r-carmen";
    simFlags.multi = !!this.scenario?.cast;
    simFlags.me = this.clock.role === "cuidador" ? (this.clock.me ?? "u-laura") : "";
    simFlags.family = this.clock.role === "familiar" ? (this.clock.family ?? "u-marta") : "";
    simFlags.start = this.scenario ? onDay(this.scenario.start).toISOString() : "";
  }
  private reanchor() {
    const now = this.now();
    this.clock.anchorReal = Date.now();
    this.clock.anchorSim = now.getTime();
  }

  /** Carga un escenario desde su hora de inicio. */
  load(id: string): void {
    const sc = scenario(id) ?? scenarios[0];
    const start = onDay(sc.start);
    const { state, history } = worldAt(start, { drop: [] });

    // Personas sin posición en el mapa (los turnos de tarde y noche).
    const pos: Record<string, [number, number]> = { "u-teresa": [40, 60], "u-brais": [58, 62] };
    state.people.forEach((p) => {
      if (!p.pos && pos[p.id]) p.pos = pos[p.id];
    });
    // Los sensores de la protagonista empiezan funcionando (en la jornada se quedan como están:
    // las pilas bajas y el sensor sin comunicar son trabajo para el técnico).
    state.devices
      .filter((d) => !sc.cast && d.residentId === sc.residentId)
      .forEach((d) => {
        d.lastSeenMin = 0;
        d.battery = Math.max(d.battery, 35);
      });

    // Las demás personas siguen su rutina hasta la hora de inicio (el seed acaba en las 10:32
    // y alguna, como Carmen, se quedó «sin levantarse»: eso solo pasa si es la protagonista).
    for (const r of state.residents) {
      const m = memberOf(sc, r.id);
      if ((m && !this.follows(m, start)) || r.model.state !== "activo" || !r.usual.length) continue;
      const h = (history[r.id] ??= []);
      const from = h.length ? new Date(h[h.length - 1].at) : new Date(start.getTime() - 24 * 60 * MIN);
      for (const m of usualTransitions(r.usual, from, start)) if (h.at(-1)?.room !== m.room) h.push(m);
      const last = h.at(-1);
      if (last) {
        r.room = last.room;
        r.lastActivity = last.at;
      }
    }

    clearGuideMarks();
    this.world = { history, events: [], scriptIndex: 0, scripts: {}, fired: [], done: state.jobs.filter((j) => j.status === "hecha").map((j) => `job:${j.id}`), silent: {}, last: start.toISOString(), seq: 0 };
    this.clock = {
      active: true,
      scenarioId: sc.id,
      anchorReal: Date.now(),
      anchorSim: start.getTime(),
      speed: this.clock.speed || 60,
      playing: false,
      auto: this.clock.auto ?? true,
      role: this.clock.role ?? null,
      me: this.clock.me,
      family: this.clock.family,
      focus: sc.residentId,
    };
    this.syncFlags();
    this.applyClock();
    store.replace(state);

    // Pasarelas que el guion tumbará más tarde: empiezan en línea.
    for (const m of castOf(sc))
      if (m.script.some((st) => st.action.do === "hub")) {
        const h = store.state.hubs.find((x) => x.residentId === m.residentId);
        if (h) Object.assign(h, { online: true, buffered: 0 });
        const j = store.state.jobs.find((x) => x.residentId === m.residentId && x.status !== "hecha");
        if (j) j.hubOk = false;
      }

    // Lo que el guion dice que ya había pasado antes de empezar.
    this.runScripts(sc, start);
    this.refreshRhythms(start);
    this.updateShifts(start);
    this.saveWorld();
    store.save();
    this.saveClock();
  }

  /** Vuelve al storyboard con la hora congelada. */
  stop(): void {
    this.clock = { ...stopped(), speed: this.clock.speed, auto: this.clock.auto };
    this.world = null;
    try {
      localStorage.removeItem(WORLD_KEY);
    } catch {
      /* nada */
    }
    this.syncFlags();
    this.applyClock();
    store.reset();
    this.saveClock();
  }

  restart(): void {
    if (this.clock.scenarioId) this.load(this.clock.scenarioId);
  }

  play(on = !this.clock.playing): void {
    this.reanchor();
    this.clock.playing = on;
    this.saveClock();
  }

  setSpeed(speed: number): void {
    this.reanchor();
    this.clock.speed = speed;
    this.saveClock();
  }

  setAuto(on: boolean): void {
    this.clock.auto = on;
    this.saveClock();
  }

  /** Papel de la persona que usa la demo (recorrido guiado). */
  setRole(role: GuideRole | null, who?: { me?: string; family?: string }): void {
    this.clock.role = role;
    if (who?.me) this.clock.me = who.me;
    if (who?.family) this.clock.family = who.family;
    this.saveClock();
  }

  /** Persona que se ve en la casa simulada. */
  setFocus(residentId: string): void {
    this.clock.focus = residentId;
    this.saveClock();
  }

  /** Avanza el reloj de golpe (el motor procesa los minutos intermedios en orden). */
  jump(minutes: number): void {
    this.reanchor();
    this.clock.anchorSim += minutes * MIN;
    this.saveClock();
    this.tick();
  }

  /** Acción manual desde la casa simulada (cualquier pestaña). */
  command(cmd: Command): void {
    if (this.leader) this.apply(cmd);
    else writeJson(CMD_KEY, { ...cmd, id: Math.random() });
  }

  private apply(cmd: Command) {
    const sc = this.scenario;
    if (!sc || !this.world) return;
    const now = this.now();
    if (cmd.type === "arrive") {
      this.arrive(cmd.alertId, now);
      this.saveWorld();
      store.save();
      this.emit();
      return;
    }
    const r = store.resident(cmd.residentId ?? this.focusId);
    if (!r) return;
    if (cmd.type === "action") this.doAction(r, cmd.action, now);
    else if (cmd.type === "reset-sensors") {
      store.devicesOf(r.id).forEach((d) => delete this.world!.silent[d.id]);
      store.devicesOf(r.id).forEach((d) => {
        d.lastSeenMin = 0;
        d.battery = Math.max(d.battery, 35);
      });
      this.event(r, now, "dispositivo", r.room, "Sensores revisados: todos comunican");
    }
    this.refreshRhythms(now);
    this.saveWorld();
    store.save();
    this.emit();
  }

  /* ---------------- bucle ---------------- */

  private applyClock() {
    setNow(this.now());
  }

  private tick() {
    this.applyClock();
    if (!this.clock.active) return;
    if (this.leader && this.world) this.step(this.now());
    const l = label(this.now());
    if (l !== this.lastLabel) {
      this.lastLabel = l;
      store.notify();
      this.emit();
    }
  }

  private step(now: Date) {
    const w = this.world!;
    let t = new Date(w.last);
    let changed = false;
    let guard = 0;
    while (t.getTime() + MIN <= now.getTime() && guard++ < 1500) {
      t = new Date(t.getTime() + MIN);
      changed = this.minute(t) || changed;
      w.last = t.toISOString();
    }
    if (changed) {
      this.saveWorld();
      store.save();
      this.emit();
    } else if (guard > 0) this.saveWorld();
  }

  /** Todo lo que pasa en un minuto simulado. Devuelve si ha cambiado algo. */
  private minute(t: Date): boolean {
    const w = this.world!;
    const sc = this.scenario;
    if (!sc) return false;
    const prev = new Date(t.getTime() - MIN);
    let changed = false;

    this.updateShifts(t);

    // 1. Guion de las protagonistas.
    changed = this.runScripts(sc, t) || changed;

    // 2. El resto de personas siguen su rutina habitual (y las protagonistas, si el guion lo pide).
    const watched = new Set(castOf(sc).map((m) => m.residentId));
    for (const p of store.state.residents) {
      const m = memberOf(sc, p.id);
      if (m && !this.follows(m, t)) continue;
      if (!p.usual.length || (p.privacyUntil && new Date(p.privacyUntil) > t)) continue;
      if (p.model.state !== "activo" && p.model.day < 1) continue;
      if (store.activeAlertFor(p.id)) continue;
      for (const mv of usualTransitions(p.usual, prev, t)) {
        // Con lluvia no sale a pasear (US-10): se queda en el salón.
        if (mv.room === "fuera" && weatherAt(new Date(mv.at)).rain) {
          if (p.room !== "salon") this.move(p, "salon", new Date(mv.at), watched.has(p.id) || !!sc.everyone);
          changed = true;
          continue;
        }
        if (mv.room === "fuera" && this.history(p.id).at(-1)?.room !== "entrada") this.move(p, "entrada", new Date(mv.at), false);
        this.move(p, mv.room, new Date(mv.at), watched.has(p.id) || !!sc.everyone);
        changed = true;
      }
    }

    // 2a. Trabajos del técnico terminados: sus sensores vuelven a comunicar (o empiezan, si es una instalación).
    for (const j of store.state.jobs) {
      if (j.status !== "hecha" || w.done.includes(`job:${j.id}`)) continue;
      w.done.push(`job:${j.id}`);
      const r = store.resident(j.residentId);
      if (!r) continue;
      for (const d of store.devicesOf(r.id)) delete w.silent[d.id];
      const msg =
        j.kind === "Instalación"
          ? `Instalación terminada: ${store.devicesOf(r.id).length} sensores enviando datos. Empieza la calibración de 14 días`
          : `${j.kind} terminada: todos los sensores comunican`;
      this.event(r, t, "dispositivo", "entrada", msg);
      changed = true;
    }

    // 2a'. Técnico automático (jornada): termina cada trabajo a su hora + 30 min.
    if (sc.cast && this.clock.auto && this.clock.role !== "tecnico") {
      const tech = store.state.people.find((p) => p.role === "tecnico");
      for (const j of store.state.jobs) {
        if (j.status === "hecha" || onDay(j.time).getTime() + 30 * MIN > t.getTime() || !this.once(`tech:${j.id}`)) continue;
        j.rooms.forEach((room) => room.devices.forEach((d, i) => !d.id && store.scan(j.id, room.room, i)));
        store.verify(j.id);
        j.hubOk = true;
        store.finishJob(j.id, tech?.name ?? "Técnico");
        changed = true;
      }
    }

    // 2a''. Coordinación automática (jornada): reprograma las visitas que una urgencia ha retrasado.
    if (sc.cast && this.autoCoordinator) {
      for (const v of store.delayedVisits()) {
        if (!this.once(`move:${v.id}`)) continue;
        const r = store.resident(v.residentId);
        const free = store.state.people
          .filter((p) => p.role === "cuidador" && p.onShift && p.id !== v.caregiverId && !store.state.alerts.some((a) => a.assigneeId === p.id && ACTIVE.includes(a.status)))
          .sort((a, b) => (r ? etaTo(a, r) - etaTo(b, r) : 0))[0];
        if (free) store.moveVisit(v.id, free.id, coordinatorAt(t)?.name ?? "Coordinación");
        changed = true;
      }
    }

    // 2c. Coordinación automática (jornada): entrega el turno a las 14:50.
    if (sc.cast && this.autoCoordinator && label(t) >= "14:50" && this.once("handover")) {
      store.handover(coordinatorAt(t)?.name ?? "Rubén Otero", "Iria Castro", "mañana", handoverNote(), false, t.toISOString());
      changed = true;
    }

    // 2b. Pasarelas sin Internet: los eventos se guardan en casa.
    for (const h of store.state.hubs) if (!h.online) h.buffered += 1;

    // 3. Sensores silenciados: cuentan los minutos sin datos.
    for (const [id, since] of Object.entries(w.silent)) {
      const d = store.state.devices.find((x) => x.id === id);
      if (d) {
        d.lastSeenMin = Math.round((t.getTime() - new Date(since).getTime()) / MIN);
        changed = true;
      }
    }

    // 4. Visitas y ritmos.
    changed = this.updateVisits(t) || changed;
    this.refreshRhythms(t);

    // 5. IA: reglas sobre las protagonistas (en la jornada, sobre todas las personas con sensores).
    const targets = sc.everyone ? store.state.residents.filter((x) => this.history(x.id).length) : castOf(sc).map((m) => store.resident(m.residentId)).filter((x): x is Resident => !!x);
    for (const r of targets) {
      const found = evaluate({ r, history: this.history(r.id), events: w.events, devices: store.devicesOf(r.id), silent: w.silent, now: t });
      for (const d of found) {
        const key = `${r.id}:${d.key}`;
        if (w.fired.includes(key)) continue;
        w.fired.push(key);
        if (d.suppressed) {
          (r.avoided ??= []).push({ at: d.at.toISOString(), title: d.title, reason: d.suppressed.reason, kind: d.suppressed.kind });
          this.event(r, d.at, "sistema", r.room, `Sin alerta · ${d.title}: ${d.suppressed.reason.charAt(0).toLowerCase()}${d.suppressed.reason.slice(1)}`);
          changed = true;
          continue;
        }
        this.raise(r, d);
        changed = true;
      }
      changed = this.autoClose(r, t) || changed;
    }

    // 6. Temporizadores de escalado y actores automáticos.
    changed = this.timers(t) || changed;
    return changed;
  }

  /* ---------------- mundo ---------------- */

  private event(r: Resident, at: Date, kind: SensorEvent["kind"], room: RoomId, text: string) {
    const w = this.world!;
    w.events.push({ at: at.toISOString(), residentId: r.id, kind, room, text });
    if (w.events.length > 400) w.events.splice(0, w.events.length - 400);
  }

  /** Entran o salen móviles de casa (US-16). Solo se cuenta cuántos hay. */
  private phones(r: Resident, delta: number, at: Date, sad = false) {
    const before = r.visitors ?? 0;
    const now = Math.max(0, before + delta);
    r.visitors = now;
    const list = (r.company ??= []);
    const open = list.find((p) => !p.to);
    const iso = at.toISOString();
    if (!open && now > 0) list.push({ from: iso, phones: now, sad });
    else if (open && now === 0) open.to = iso;
    else if (open) {
      open.phones = Math.max(open.phones, now);
      if (!sad) open.sad = false;
    }
    if (!sad) this.event(r, at, "visita", "entrada", delta > 0 ? `Llegan ${delta} móvil${delta > 1 ? "es" : ""} · visita en casa` : `Se van los móviles de la visita${now ? ` (quedan ${now})` : ""}`);
  }

  private pirSilent(r: Resident, room: RoomId): boolean {
    const d = store.state.devices.find((x) => x.residentId === r.id && x.room === room && x.kind === "pir");
    return !!(d && this.world!.silent[d.id]);
  }

  /** La persona pasa a otra estancia (lo detecta el sensor de presencia, si funciona). */
  private move(r: Resident, room: RoomId, at: Date, log = true) {
    const h = (this.world!.history[r.id] ??= []);
    if (h.at(-1)?.room === room) return;
    h.push({ at: at.toISOString(), room });
    r.room = room;
    r.lastActivity = at.toISOString();
    if (log && room !== "fuera") this.event(r, at, "pir", room, this.pirSilent(r, room) ? `${rooms[room].label} · sensor sin comunicar (no se registra)` : `Presencia en ${rooms[room].label.toLowerCase()}`);
  }

  private doAction(r: Resident, a: ScriptAction, at: Date) {
    switch (a.do) {
      case "room":
        this.move(r, a.room, at);
        break;
      case "nevera":
        if (r.room !== "cocina") this.move(r, "cocina", at);
        this.event(r, at, "nevera", "cocina", "Se abre la nevera");
        break;
      case "salir":
        if (r.room !== "entrada") this.move(r, "entrada", new Date(at.getTime() - 30_000));
        this.event(r, at, "puerta", "entrada", "Se abre la puerta de entrada");
        this.move(r, "fuera", new Date(at.getTime() + 30_000), false);
        this.event(r, new Date(at.getTime() + 60_000), "puerta", "fuera", "Puerta cerrada · nadie en casa");
        break;
      case "entrar":
        this.event(r, at, "puerta", "entrada", "Se abre la puerta de entrada");
        this.move(r, "entrada", new Date(at.getTime() + 30_000));
        break;
      case "silencio": {
        const d = store.state.devices.find((x) => x.residentId === r.id && x.room === a.room && x.kind === a.kind);
        if (d && !this.world!.silent[d.id]) {
          this.world!.silent[d.id] = at.toISOString();
          this.event(r, at, "dispositivo", a.room, `${d.id} deja de comunicar`);
        }
        break;
      }
      case "hub": {
        const h = store.state.hubs.find((x) => x.residentId === r.id);
        if (h) {
          h.online = a.online;
          if (a.online) {
            this.event(r, at, "dispositivo", "salon", `Pasarela de nuevo en línea · ${h.buffered} eventos enviados`);
            h.buffered = 0;
          } else this.event(r, at, "dispositivo", "salon", "La pasarela pierde Internet: sigue detectando y guarda los eventos (respaldo por SMS activo)");
        }
        break;
      }
      case "visita":
        this.phones(r, a.phones, at);
        break;
      case "bateria": {
        const d = store.state.devices.find((x) => x.residentId === r.id && x.room === a.room && x.kind === a.kind);
        if (d) {
          d.battery = a.pct;
          this.event(r, at, "dispositivo", a.room, `${d.id} · batería al ${a.pct} %`);
        }
        break;
      }
    }
  }

  /** ¿Sigue esta persona su rutina habitual a esta hora? */
  private follows(m: CastMember, t: Date): boolean {
    return !!m.follow || (!!m.followUntil && label(t) < m.followUntil);
  }

  /** Ejecuta los pasos de guion pendientes hasta `t`. */
  private runScripts(sc: Scenario, t: Date): boolean {
    const w = this.world!;
    w.scripts ??= {};
    let changed = false;
    for (const m of castOf(sc)) {
      const r = store.resident(m.residentId);
      let i = w.scripts[m.residentId] ?? 0;
      while (i < m.script.length && onDay(m.script[i].at) <= t) {
        if (r) this.doAction(r, m.script[i].action, onDay(m.script[i].at));
        i++;
        changed = true;
      }
      w.scripts[m.residentId] = i;
    }
    return changed;
  }

  /** El cuidador llega al domicilio (lo marca el motor a su hora o el cuidador desde el coche). */
  private arrive(alertId: string, at: Date): boolean {
    const a = store.alert(alertId);
    const r = a && store.resident(a.residentId);
    const cg = a && store.person(a.assigneeId);
    if (!a || !r || !cg || a.status !== "atendiendo" || a.log.some((l) => l.action.startsWith("Llega al domicilio"))) return false;
    a.log.push({ at: at.toISOString(), actor: cg.name, action: `Llega al domicilio de ${r.short}` });
    this.event(r, at, "visita", "entrada", `${cg.short} llega a casa (puerta de entrada)`);
    this.phones(r, 1, at, true);
    return true;
  }

  /** Actores de una alerta: los del guion de esa persona o los genéricos del escenario. */
  private actorsFor(sc: Scenario, residentId: string): Actors | undefined {
    return memberOf(sc, residentId)?.actors ?? sc.defaultActors;
  }

  private refreshRhythms(t: Date) {
    for (const r of store.state.residents) {
      const h = this.history(r.id);
      if (h.length) r.rhythm = rhythmFrom(h, t);
    }
  }

  private updateShifts(t: Date) {
    const s = shiftOf(t);
    store.state.people.forEach((p) => {
      if (p.role === "cuidador" || p.role === "coordinador") p.onShift = p.shift === s || (p.role === "coordinador" && s === "tarde" && p.shift === "noche");
    });
  }

  /** Las visitas de la agenda se van haciendo a su hora. */
  private updateVisits(t: Date): boolean {
    const now = label(t);
    let changed = false;
    for (const v of store.state.visits) {
      if (v.alertId || v.status === "retrasada" || v.status === "adelantada") continue;
      const end = label(new Date(onDay(v.time).getTime() + 45 * MIN));
      const status = now >= end ? "hecha" : now >= v.time ? "en curso" : v.status === "hecha" || v.status === "en curso" ? "programada" : v.status;
      if (status !== v.status) {
        const r = store.resident(v.residentId);
        if (r && status === "en curso") this.phones(r, 1, t, true);
        if (r && status === "hecha" && v.status === "en curso") this.phones(r, -1, t, true);
        v.status = status;
        changed = true;
      }
    }
    return changed;
  }

  /* ---------------- alertas ---------------- */

  /** Las alertas que cuentan la historia reutilizan los números del storyboard (así sirven sus enlaces). */
  private nextId(r: Resident, d: Detection): string {
    const w = this.world!;
    const main = d.severity !== "info";
    if (main && r.id === "r-carmen" && !store.alert("AL-3107")) return "AL-3107";
    if (main && r.id === "r-amparo" && !store.alert("AL-3106")) return "AL-3106";
    let id: string;
    do id = `AL-${3108 + w.seq++}`;
    while (store.alert(id));
    return id;
  }

  private raise(r: Resident, d: Detection) {
    const coord = coordinatorAt(d.at);
    const family = store.person(r.familyId);
    const notify = d.severity !== "info";
    const at = d.at.toISOString();
    const log: Alert["log"] = [];
    if (d.type === "dispositivo") log.push({ at, actor: SYSTEM, action: "Aviso enviado al equipo técnico" });
    else if (d.severity === "info") log.push({ at, actor: SYSTEM, action: "Gravedad baja · registrada en el panel, sin notificación" });
    else if (d.severity === "aviso") log.push({ at, actor: SYSTEM, action: `Anomalía media · alerta prioritaria a ${coord?.name ?? "coordinación"} (coordinación)` });
    else log.push({ at, actor: SYSTEM, action: `Anomalía crítica · alerta de emergencia a ${coord?.name ?? "coordinación"}${family || r.contact ? " y aviso a la familia" : ""}` });
    if (d.severity === "aviso" && (family || r.contact)) log.push({ at, actor: SYSTEM, action: `Aviso informativo a ${family?.name ?? r.contact}` });

    const alert: Alert = {
      id: this.nextId(r, d),
      residentId: r.id,
      type: d.type,
      severity: d.severity,
      status: "nueva",
      title: d.title,
      summary: d.summary,
      createdAt: at,
      sources: d.sources,
      expected: d.expected,
      observed: d.observed,
      weather: weatherAt(d.at).label,
      path: d.path,
      timeline: d.type === "dispositivo" ? undefined : timelineFor(r, this.history(r.id), this.world!.events, d.at, d),
      log,
      familyNotified: notify && d.type !== "dispositivo" && !!(family || r.contact),
    };
    store.state.alerts.unshift(alert);
    this.event(r, d.at, "sistema", r.room, `IA · ${d.title} (${d.severity === "critica" ? "crítica" : d.severity === "aviso" ? "media" : "baja"})`);
    if (notify) toast(`${d.severity === "critica" ? "Alerta crítica" : "Alerta"} · ${r.short}: ${d.title}`, document.body);
  }

  /** Las de gravedad baja se cierran solas cuando la situación vuelve a la normalidad. */
  private autoClose(r: Resident, t: Date): boolean {
    let changed = false;
    for (const a of store.state.alerts) {
      if (a.residentId !== r.id || a.status !== "nueva" || a.severity !== "info" || a.type === "dispositivo") continue;
      if (r.room === "dormitorio") {
        a.status = "resuelta";
        a.log.push({ at: t.toISOString(), actor: SYSTEM, action: "Vuelve al dormitorio · cerrada automáticamente" });
        changed = true;
      }
    }
    return changed;
  }

  private once(key: string): boolean {
    const w = this.world!;
    if (w.done.includes(key)) return false;
    w.done.push(key);
    return true;
  }

  /** Escalado automático (#9 · #15) y actores automáticos. */
  private timers(t: Date): boolean {
    const sc = this.scenario!;
    const iso = (d: Date) => d.toISOString();
    const minsSince = (s: string) => (t.getTime() - new Date(s).getTime()) / MIN;
    let changed = false;

    for (const a of store.state.alerts.filter((x) => ACTIVE.includes(x.status) && x.type !== "dispositivo" && x.severity !== "info")) {
      const r = store.resident(a.residentId);
      if (!r) continue;
      const humanSince = (since: string) => a.log.some((l) => l.at >= since && l.actor !== SYSTEM && !l.action.startsWith("Acepta") && !l.action.startsWith("Llega"));
      const lastSent = [...a.log].reverse().find((l) => l.action.startsWith("Enviada a"));
      const backAt = [...a.log].reverse().find((l) => l.action.includes("vuelve a coordinación") || l.action.includes("No puede ir"))?.at;
      const pendingSince = backAt && (!lastSent || lastSent.at < backAt) ? backAt : a.createdAt;
      const rejected = a.log.filter((l) => l.action.includes("No puede ir") || l.action.startsWith("Sin respuesta")).map((l) => store.state.people.find((p) => p.name === l.actor || l.comment?.startsWith(p.name))?.id ?? "");

      if (a.status === "nueva") {
        // #9: crítica sin atender en 2 minutos → al cuidador más cercano.
        if (a.severity === "critica" && minsSince(pendingSince) >= 2 && !humanSince(pendingSince) && this.once(`auto-esc:${a.id}:${pendingSince}`)) {
          const to = nearestCaregivers(r, rejected)[0];
          if (to) {
            store.act(a.id, "escalar", { actor: SYSTEM, to: to.id, comment: "Nadie la ha atendido en 2 minutos: envío automático al cuidador más cercano.", at: iso(t) });
            changed = true;
            continue;
          }
        }
        // Coordinador automático.
        const actors = this.actorsFor(sc, a.residentId);
        if (this.autoCoordinator && actors && !actors.coordinatorBusy) {
          if (actors.call && minsSince(pendingSince) >= 1 && this.once(`call:${a.id}:${pendingSince}`)) {
            a.log.push({ at: iso(t), actor: coordinatorAt(t)?.name ?? "Coordinación", action: actors.call });
            changed = true;
          }
          if (minsSince(pendingSince) >= 2 && this.once(`decide:${a.id}:${pendingSince}`)) {
            const who = coordinatorAt(t)?.name ?? "Coordinación";
            if (actors.normal) store.act(a.id, "normal", { actor: who, comment: actors.normal, at: iso(t) });
            else {
              const to = nearestCaregivers(r, rejected)[0];
              if (to) store.act(a.id, "escalar", { actor: who, to: to.id, comment: actors.note, at: iso(t) });
            }
            changed = true;
          }
        }
      } else if (a.status === "escalada" && lastSent) {
        const cg = store.person(a.assigneeId);
        // #15: el cuidador no responde en 3 minutos → vuelve a coordinación.
        if (minsSince(lastSent.at) >= 3 && this.once(`no-resp:${a.id}:${lastSent.at}`)) {
          store.act(a.id, "rechazar", { actor: SYSTEM, comment: `${cg?.name ?? "El cuidador"} no responde en 3 minutos: elige a otra persona.`, at: iso(t) });
          a.log[a.log.length - 1].action = "Sin respuesta · vuelve a coordinación";
          changed = true;
          continue;
        }
        // Cuidador automático.
        const actors = this.actorsFor(sc, a.residentId);
        if (this.autoCaregiver(cg?.id) && cg && minsSince(lastSent.at) >= 1 && this.once(`answer:${a.id}:${lastSent.at}`)) {
          if (actors?.firstRejects && this.once(`reject-first:${a.id}`)) store.act(a.id, "rechazar", { actor: cg.name, comment: actors.firstRejects, at: iso(t) });
          else store.act(a.id, "aceptar", { actor: cg.name, at: iso(t) });
          changed = true;
        }
      } else if (a.status === "atendiendo") {
        const acc = [...a.log].reverse().find((l) => l.action.startsWith("Acepta"));
        const cg = store.person(a.assigneeId);
        if (acc && cg) {
          const arrive = new Date(new Date(acc.at).getTime() + (a.eta ?? 6) * MIN);
          if (t >= arrive && this.once(`arrive:${a.id}`)) changed = this.arrive(a.id, arrive) || changed;
          const arrivedAt = a.log.find((l) => l.action.startsWith("Llega al domicilio"))?.at;
          const close = this.actorsFor(sc, a.residentId)?.close;
          if (this.autoCaregiver(cg.id) && close && arrivedAt && t >= new Date(new Date(arrivedAt).getTime() + close.after * MIN) && this.once(`close:${a.id}`)) {
            store.act(a.id, "resolver", { actor: cg.name, result: close.result, comment: close.comment, at: iso(t) });
            this.phones(r, -1, t, true);
            if (close.room) this.move(r, close.room, t);
            changed = true;
          }
        }
      }
    }
    return changed;
  }
}

export const sim = new Sim();

/** Hora simulada con fecha, para la barra de controles. */
export const simClockLabel = (): { time: string; day: string } => {
  const d = sim.now();
  return { time: hhmm(d.toISOString()), day: new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short" }).format(d) };
};

export { clone };
