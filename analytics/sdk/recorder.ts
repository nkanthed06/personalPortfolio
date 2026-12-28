// Observes a page and turns it into batches. Handlers are passive and only note
// what happened. Reading layout and sending are left to idle time.
import { encode } from "../core/codec.ts";
import { LIMITS } from "../core/validate.ts";
import {
  NAVIGATION_KEYS, VERSION,
  type AnalyticsEvent, type Box, type Device, type GestureKind, type Layout, type NavigationKey, type Sample,
} from "../core/types.ts";
import { closeSession, openSession, tooLong, touch, type Session } from "./session.ts";
import { Transport } from "./transport.ts";

export interface RecorderOptions {
  /** Base URL of the ingestion API. */
  endpoint: string;
  /** Attribute holding each element's stable identifier. */
  anchorAttribute: string;
  /** Anchors that divide the page into sections. */
  sections: readonly string[];
  /** Website version, stored with every layout. */
  build: string;
  /** Further regions to leave out, besides form fields and editable text. */
  privateSelector?: string;
  /** Elements that respond to a click. Clicks elsewhere are reported as dead. */
  interactiveSelector?: string;
}

const EDITABLE = "input,textarea,select,[contenteditable]:not([contenteditable=false])";
const INTERACTIVE = "a,button,summary,label,[role=button]";
const SAMPLE_MS = 33, SCROLL_MS = 100, FLUSH_MS = 1500, IDLE_MS = 15_000, HOVER_MS = 250, BEAT_MS = 20_000, REST_MS = 5 * 60_000;

interface Spot { x: number; y: number; a: string; u: number; v: number }

export class Recorder {
  private readonly o: RecorderOptions;
  private readonly privacy: string;
  private readonly interactive: string;
  private readonly off = new AbortController();
  private readonly transport: Transport;
  private readonly session: Session;
  private readonly load = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");
  private samples: Sample[] = [];
  private events: AnalyticsEvent[] = [];
  private layouts: Array<{ t: number; layout: Layout }> = [];
  private n = 0;
  private clock = 0;
  private last: Sample | null = null;
  private lastSample = -Infinity;
  private trailing: ReturnType<typeof setTimeout> | undefined;
  private latest: PointerEvent | null = null;
  private hover: { a: string; since: number } | null = null;
  private press: { spot: Spot; t: number } | null = null;
  private touches: { spot: Spot; cx: number; cy: number; sy: number; t: number; count: number } | null = null;
  private scroll = { y: 0, t: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined };
  private lastInput = 0;
  private lastSend = 0;
  private idle = false;
  private path = "";
  private section = "";
  private layoutKey = "";
  private layoutTimer: ReturnType<typeof setTimeout> | undefined;
  private flushTimer: ReturnType<typeof setInterval> | undefined;
  private observers: Array<{ disconnect(): void }> = [];

  constructor(options: RecorderOptions) {
    this.o = options;
    this.privacy = [EDITABLE, options.privateSelector].filter(Boolean).join(",");
    this.interactive = [INTERACTIVE, options.interactiveSelector].filter(Boolean).join(",");
    this.session = openSession();
    this.transport = new Transport(options.endpoint + "/batch", () => this.stop(), () => {
      this.layoutKey = ""; // The dropped batch may have held the layout.
      this.watchLayout();
    });
    this.begin();
  }

  /** Milliseconds since the session began. Never runs backwards. */
  private now() {
    return (this.clock = Math.max(this.clock, Date.now() - this.session.start));
  }
  private record(e: AnalyticsEvent) {
    if (this.events.length < 1000) this.events.push(e);
  }

  private begin() {
    const listen = (target: EventTarget, type: string, fn: (e: never) => void) =>
      target.addEventListener(type, fn as EventListener, { passive: true, capture: true, signal: this.off.signal });
    const t = this.now();
    this.lastInput = t;
    this.lastSend = t;
    this.scroll.y = scrollY;
    this.navigate();
    this.viewport();
    this.record({ k: "scroll", t, y: Math.round(scrollY), vel: 0 });
    this.record({ k: "visible", t, on: !document.hidden });
    this.record({ k: "active", t, on: true });

    listen(document, "pointermove", (e: PointerEvent) => this.move(e));
    listen(document.documentElement, "pointerleave", (e: PointerEvent) => {
      if (e.target === document.documentElement) this.leaveHover();
    });
    listen(document, "pointerdown", (e: PointerEvent) => {
      this.input();
      const spot = e.pointerType !== "touch" && this.spot(e.target, e.clientX, e.clientY);
      this.press = spot ? { spot, t: this.now() } : null;
    });
    listen(document, "pointerup", (e: PointerEvent) => this.release(e));
    listen(document, "click", (e: MouseEvent) => this.click(e));
    listen(document, "touchstart", (e: TouchEvent) => this.touchStart(e));
    listen(document, "touchend", (e: TouchEvent) => this.touchEnd(e));
    listen(document, "touchcancel", () => (this.touches = null));
    listen(document, "keydown", (e: KeyboardEvent) => this.key(e));
    listen(document, "toggle", (e: Event) => this.toggle(e));
    listen(document, "visibilitychange", () => this.visibility());
    listen(window, "scroll", () => this.scrolled());
    listen(window, "resize", () => {
      this.viewport();
      this.watchLayout();
    });
    listen(window, "popstate", () => this.navigate());
    listen(window, "pagehide", () => {
      this.leaveHover();
      this.flush(true);
      this.transport.drain();
    });
    this.watchSections();
    if (globalThis.ResizeObserver) {
      const size = new ResizeObserver(() => this.watchLayout());
      size.observe(document.body);
      this.observers.push(size);
    }
    void document.fonts?.ready.then(() => this.watchLayout());
    this.watchLayout();
    this.flushTimer = setInterval(() => this.tick(), FLUSH_MS);
  }

  stop() {
    this.off.abort();
    this.transport.close();
    this.observers.forEach((o) => o.disconnect());
    clearInterval(this.flushTimer);
    for (const t of [this.trailing, this.layoutTimer, this.scroll.timer]) clearTimeout(t);
    this.samples = [];
    this.events = [];
    this.layouts = [];
  }

  // Positions

  private isPrivate(el: Element) {
    return el.closest(this.privacy) !== null;
  }
  /** Position relative to the nearest anchor, or null in a private region. */
  private spot(target: EventTarget | null, cx: number, cy: number): Spot | null {
    if (!(target instanceof Element) || this.isPrivate(target)) return null;
    const spot: Spot = { x: Math.round(cx + scrollX), y: Math.round(cy + scrollY), a: "", u: 0, v: 0 };
    const attribute = this.o.anchorAttribute;
    for (let el = target.closest(`[${attribute}]`); el; el = el.parentElement?.closest(`[${attribute}]`) ?? null) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) {
        const thousandth = (n: number) => Math.round(n * 1000) / 1000;
        spot.a = el.getAttribute(attribute)!;
        spot.u = thousandth((cx - r.left) / r.width);
        spot.v = thousandth((cy - r.top) / r.height);
        break;
      }
    }
    return spot;
  }

  private move(e: PointerEvent) {
    this.input();
    if (!e.isPrimary || e.pointerType === "touch") return;
    this.latest = e;
    const wait = SAMPLE_MS - (performance.now() - this.lastSample);
    if (wait <= 0) this.sample();
    // The last position of a movement matters most, so it is never dropped.
    else this.trailing ??= setTimeout(() => this.sample(), wait);
  }
  private sample() {
    clearTimeout(this.trailing);
    this.trailing = undefined;
    const e = this.latest;
    this.latest = null;
    if (!e || document.hidden) return;
    this.lastSample = performance.now();
    const spot = this.spot(e.target, e.clientX, e.clientY);
    if (!spot) {
      this.leaveHover();
      return;
    }
    const t = this.now(), s: Sample = { t, ...spot, sy: Math.round(scrollY) }, last = this.last;
    if (spot.a !== this.hover?.a) {
      this.leaveHover();
      if (spot.a) this.hover = { a: spot.a, since: t };
    }
    if (last && Math.abs(s.x - last.x) < 2 && Math.abs(s.y - s.sy - (last.y - last.sy)) < 2) return;
    if (this.samples.length >= 2000) return;
    // Mark the end of a rest, so the pause is not mistaken for one slow movement.
    if (last && t - last.t > 4 * SAMPLE_MS) this.samples.push({ ...last, t: t - SAMPLE_MS });
    this.samples.push((this.last = s));
  }

  private leaveHover() {
    if (!this.hover) return;
    const t = this.now(), ms = t - this.hover.since;
    if (ms >= HOVER_MS) this.record({ k: "hover", t, a: this.hover.a, ms });
    this.hover = null;
  }

  // Discrete input

  private input() {
    this.lastInput = this.now();
    if (!this.idle) return;
    this.idle = false;
    this.record({ k: "active", t: this.lastInput, on: true });
  }
  private release(e: PointerEvent) {
    const from = this.press;
    this.press = null;
    if (!from) return;
    const to = this.spot(e.target, e.clientX, e.clientY);
    if (!to || Math.hypot(to.x - from.spot.x, to.y - from.spot.y) < 8) return;
    this.record({ k: "drag", t: from.t, ...from.spot, x1: to.x, y1: to.y, ms: this.now() - from.t });
  }
  private click(e: MouseEvent) {
    const target = e.target;
    if (!(target instanceof Element)) return;
    let x = e.clientX, y = e.clientY;
    if (e.detail === 0) { // Activated from the keyboard, which has no position.
      const r = target.getBoundingClientRect();
      x = r.left + r.width / 2;
      y = r.top + r.height / 2;
    }
    const spot = this.spot(target, x, y);
    if (spot) this.record({ k: "click", t: this.now(), ...spot, dead: !target.closest(this.interactive) });
    setTimeout(() => this.navigate());
  }
  private touchStart(e: TouchEvent) {
    this.input();
    const p = e.touches[0]!, spot = this.spot(e.target, p.clientX, p.clientY);
    if (!spot) this.touches = null;
    else if (this.touches && e.touches.length > 1) this.touches.count = e.touches.length;
    else this.touches = { spot, cx: p.clientX, cy: p.clientY, sy: scrollY, t: this.now(), count: e.touches.length };
  }
  private touchEnd(e: TouchEvent) {
    const from = this.touches, p = e.changedTouches[0];
    if (!from || !p || e.touches.length) return;
    this.touches = null;
    const ms = this.now() - from.t;
    // Screen distance, because the page usually scrolls along with a swipe.
    const dx = Math.round(p.clientX - from.cx), dy = Math.round(p.clientY - from.cy);
    const g: GestureKind = from.count > 1 ? "pinch" : Math.hypot(dx, dy) > 10 || Math.abs(scrollY - from.sy) > 10 ? "swipe" : ms > 500 ? "press" : "tap";
    this.record({ k: "gesture", t: from.t, ...from.spot, g, dx, dy, ms });
  }
  /** Only the names on a fixed list, never while typing and never with a modifier. */
  private key(e: KeyboardEvent) {
    this.input();
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!(e.target instanceof Element) || this.isPrivate(e.target)) return;
    const key = (e.key === " " ? "Space" : e.key) as NavigationKey;
    if (NAVIGATION_KEYS.includes(key)) this.record({ k: "key", t: this.now(), key });
  }
  private toggle(e: Event) {
    this.watchLayout();
    if (!(e.target instanceof HTMLDetailsElement) || this.isPrivate(e.target)) return;
    const a = e.target.getAttribute(this.o.anchorAttribute);
    if (a) this.record({ k: "toggle", t: this.now(), a, open: e.target.open });
  }

  // Page state

  private navigate() {
    const path = /^\/[\w./-]{0,120}$/.test(location.pathname) ? location.pathname : "/";
    if (path === this.path) return;
    this.path = path;
    this.record({ k: "page", t: this.now(), path });
    this.watchLayout();
  }
  private viewport() {
    this.record({
      k: "viewport", t: this.now(), w: Math.max(1, innerWidth), h: Math.max(1, innerHeight),
      dpr: Math.min(1000, Math.max(10, Math.round((devicePixelRatio || 1) * 100))),
    });
  }
  private scrolled() {
    this.input();
    this.scroll.timer ??= setTimeout(() => {
      this.scroll.timer = undefined;
      const t = this.now(), y = Math.round(scrollY), dt = Math.min(1000, Math.max(SCROLL_MS, t - this.scroll.t));
      if (y === this.scroll.y) return;
      const vel = Math.max(-LIMITS.coordinate, Math.min(LIMITS.coordinate, Math.round(((y - this.scroll.y) / dt) * 1000)));
      this.record({ k: "scroll", t, y, vel });
      this.scroll.y = y;
      this.scroll.t = t;
    }, SCROLL_MS);
  }
  private visibility() {
    const t = this.now();
    this.record({ k: "visible", t, on: !document.hidden });
    if (!document.hidden) return this.input();
    this.leaveHover();
    this.last = null;
    this.flush();
    this.transport.drain();
  }
  private watchSections() {
    if (!globalThis.IntersectionObserver) return;
    // A thin line a little above the middle of the screen. The browser reports
    // crossings by itself, so scrolling needs no layout reads.
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const a = e.target.getAttribute(this.o.anchorAttribute);
        if (!e.isIntersecting || !a || a === this.section) continue;
        this.section = a;
        this.record({ k: "section", t: this.now(), a });
      }
    }, { rootMargin: "-40% 0px -59% 0px" });
    for (const id of this.o.sections) {
      const el = document.querySelector(`[${this.o.anchorAttribute}="${id}"]`);
      if (el) io.observe(el);
    }
    this.observers.push(io);
  }
  private watchLayout() {
    clearTimeout(this.layoutTimer);
    this.layoutTimer = setTimeout(() => {
      const run = () => !this.off.signal.aborted && this.measure();
      if ("requestIdleCallback" in globalThis) requestIdleCallback(run, { timeout: 1000 });
      else run();
    }, 250);
  }
  private measure() {
    const root = document.documentElement, boxes: Box[] = [];
    for (const el of document.querySelectorAll(`[${this.o.anchorAttribute}]`)) {
      if (boxes.length >= LIMITS.boxes || this.isPrivate(el)) continue;
      const closed = el.closest("details:not([open])");
      if (closed && closed !== el && !el.closest("summary")) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      boxes.push([el.getAttribute(this.o.anchorAttribute)!, ...([r.left + scrollX, r.top + scrollY, r.width, r.height].map(Math.round) as [number, number, number, number])]);
    }
    const layout: Layout = {
      build: this.o.build, w: Math.max(1, root.clientWidth), h: Math.max(1, innerHeight),
      docW: Math.max(1, root.scrollWidth), docH: Math.max(1, root.scrollHeight), boxes,
    };
    const key = JSON.stringify(layout);
    if (key === this.layoutKey) return;
    this.layoutKey = key;
    this.layouts.push({ t: this.now(), layout });
    if (this.layouts.length > LIMITS.layouts) this.layouts.shift();
  }

  // Sending

  private tick() {
    const t = this.now();
    if (!this.idle && t - this.lastInput >= IDLE_MS) {
      this.idle = true;
      this.record({ k: "active", t: this.lastInput + IDLE_MS, on: false });
    }
    if (document.hidden) return;
    if (tooLong(this.session)) {
      this.flush(true);
      this.transport.drain();
      closeSession();
      return this.stop();
    }
    const waiting = this.samples.length || this.events.length || this.layouts.length;
    if (waiting || (t - this.lastSend >= BEAT_MS && t - this.lastInput < REST_MS)) this.flush();
  }
  private flush(end = false) {
    this.sample();
    const now = this.now();
    this.lastSend = now;
    touch(this.session);
    this.events.sort((a, b) => a.t - b.t);
    do {
      const samples = this.samples.splice(0, LIMITS.samples), events = this.events.splice(0, LIMITS.events);
      this.transport.push({
        v: VERSION, sid: this.session.sid, key: this.session.key, load: this.load, n: this.n++, now,
        device: device(), ...encode(samples), events, layouts: this.layouts.splice(0),
        ...(end ? { end } : {}),
      });
    } while (this.samples.length || this.events.length);
  }
}

/** A broad category from the input type and window size, not from the user agent. */
function device(): Device {
  const small = Math.min(innerWidth, innerHeight) < 600;
  if (!matchMedia("(pointer: coarse)").matches && !(small && navigator.maxTouchPoints > 0)) return "desktop";
  return small ? "mobile" : "tablet";
}
