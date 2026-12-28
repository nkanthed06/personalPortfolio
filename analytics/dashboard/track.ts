// A session prepared for drawing: decoded samples, derived motion and page state.
import { assemble } from "../core/codec.ts";
import { indexAt, kinematics, pauses, positionAt, type Interpolation, type Motion, type Pause } from "../core/kinematics.ts";
import { reproject } from "../core/layout.ts";
import type { AnalyticsEvent, Chunk, Layout, Sample } from "../core/types.ts";
import type { SessionRow, StoredSession } from "../server/store.ts";

type Of<K extends AnalyticsEvent["k"]> = Extract<AnalyticsEvent, { k: K }>;

export class Track {
  session: SessionRow;
  samples: Sample[] = [];
  events: AnalyticsEvent[] = [];
  readonly layouts: Map<string, Layout>;
  private byKind = new Map<string, AnalyticsEvent[]>();
  private derived: { motion: Motion[]; pauses: Pause[] } | null = null;
  private projected = new WeakMap<Layout, { n: number; points: Float32Array }>();

  constructor(stored: StoredSession) {
    this.session = stored.session;
    this.layouts = new Map(Object.entries(stored.layouts));
    this.append(stored.chunks);
  }
  append(chunks: readonly Chunk[]) {
    const more = assemble(chunks), add = <T extends { t: number }>(to: T[], items: T[]) => {
      const late = to.length > 0 && items.length > 0 && items[0]!.t < to.at(-1)!.t;
      for (const i of items) to.push(i);
      if (late) to.sort((a, b) => a.t - b.t);
    };
    add(this.samples, more.samples);
    add(this.events, more.events);
    this.byKind.clear();
    this.derived = null;
    this.projected = new WeakMap();
  }
  get end() {
    return Math.max(this.session.clock, this.samples.at(-1)?.t ?? 0);
  }
  private derive() {
    if (!this.derived) {
      const motion = kinematics(this.samples);
      this.derived = { motion, pauses: pauses(this.samples, 400, motion) };
    }
    return this.derived;
  }
  get motion() {
    return this.derive().motion;
  }
  get pauses() {
    return this.derive().pauses;
  }
  of<K extends AnalyticsEvent["k"]>(kind: K): Of<K>[] {
    let list = this.byKind.get(kind);
    if (!list) this.byKind.set(kind, (list = this.events.filter((e) => e.k === kind)));
    return list as Of<K>[];
  }
  private at<K extends AnalyticsEvent["k"]>(kind: K, t: number): Of<K> | undefined {
    const list = this.of(kind);
    return list[indexAt(list, t)];
  }

  layoutAt(t: number): Layout | null {
    const e = this.at("layout", t) ?? this.of("layout")[0];
    return (e && this.layouts.get(e.id)) ?? null;
  }
  firstLayout = () => this.layoutAt(-1);
  /** The tallest layout, which has the most entries open and so the most places to draw. */
  fullLayout(): Layout | null {
    let best: Layout | null = null;
    for (const l of this.layouts.values()) if (!best || l.docH > best.docH) best = l;
    return best;
  }
  scrollAt(t: number): number {
    const list = this.of("scroll"), i = indexAt(list, t), a = list[i], b = list[i + 1];
    if (!a) return 0;
    // Scroll events arrive ten times a second. Ease into the next one if it is close.
    const lead = b ? Math.min(200, b.t - a.t) : 0;
    return b && t > b.t - lead ? a.y + ((b.y - a.y) * (t - (b.t - lead))) / lead : a.y;
  }
  pageAt = (t: number) => this.at("page", t)?.path ?? this.session.page;
  sectionAt = (t: number) => this.at("section", t)?.a ?? null;
  visibleAt = (t: number) => this.at("visible", t)?.on ?? true;
  activeAt = (t: number) => this.at("active", t)?.on ?? true;
  viewportAt(t: number) {
    const v = this.at("viewport", t), l = this.layoutAt(t);
    return { w: l?.w ?? v?.w ?? 1, h: v?.h ?? l?.h ?? 1 };
  }
  openAt(t: number): Set<string> {
    const open = new Set<string>();
    for (const e of this.of("toggle")) {
      if (e.t > t) break;
      if (e.open) open.add(e.a);
      else open.delete(e.a);
    }
    return open;
  }
  /** Cursor in document coordinates, carried along by later scrolling as on a real page. */
  cursorAt(t: number, mode: Interpolation) {
    const p = positionAt(this.samples, t, mode);
    return p && { x: p.x, y: p.y - p.sy + this.scrollAt(t) };
  }
  place(p: { t: number; x: number; y: number; a: string; u: number; v: number }, on: Layout) {
    const from = this.layoutAt(p.t);
    return from === on ? { x: p.x, y: p.y } : reproject(p, from, on);
  }
  /** Every sample as x, y pairs on the given layout. */
  points(on: Layout): Float32Array {
    const known = this.projected.get(on);
    if (known?.n === this.samples.length) return known.points;
    const points = new Float32Array(this.samples.length * 2);
    this.samples.forEach((s, i) => {
      const p = this.place(s, on);
      points[i * 2] = p.x;
      points[i * 2 + 1] = p.y;
    });
    this.projected.set(on, { n: this.samples.length, points });
    return points;
  }
}
