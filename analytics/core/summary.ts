// Reduces one recording to the figures the dashboard adds up. A summary holds no
// path, no exact times and no identifier.
import { GAP, kinematics, motionStats, pauses, type MotionStats } from "./kinematics.ts";
import type { AnalyticsEvent, Layout, Recording } from "./types.ts";

/** Each anchor is divided into CELLS by CELLS for the density maps. */
export const CELLS = 6;
const REPEAT = { count: 3, ms: 1200, px: 32 };

/** Counts or milliseconds by "anchor|column|row". */
export type Cells = Record<string, number>;
export interface AnchorUse { clicks: number; hoverMs: number; opens: number }
export interface Summary {
  durationMs: number;
  activeMs: number;
  motion: MotionStats;
  /** Bottom of the deepest screen seen, as a fraction of the page. */
  scrollDepth: number;
  peakScrollSpeed: number;
  clicks: number;
  deadClicks: number;
  repeatedClicks: number;
  drags: number;
  gestures: number;
  keys: number;
  hesitations: number;
  anchors: Record<string, AnchorUse>;
  /** Milliseconds each section was the current one while the visitor was active. */
  sections: Record<string, number>;
  lastSection: string | null;
  /** Cursor and dead or repeated clicks, for the maps. */
  heat: { cursor: Cells; click: Cells; dead: Cells; repeat: Cells };
}

type Click = Extract<AnalyticsEvent, { k: "click" }>;

/** Clicks that belong to a quick burst in one place, often a sign of frustration. */
export function repeatedClicks(events: readonly AnalyticsEvent[]): Click[] {
  const clicks = events.filter((e): e is Click => e.k === "click"), hits = new Set<Click>();
  for (let i = 0; i + REPEAT.count <= clicks.length; i++) {
    const run = clicks.slice(i, i + REPEAT.count), first = run[0]!;
    if (run.at(-1)!.t - first.t <= REPEAT.ms && run.every((c) => Math.hypot(c.x - first.x, c.y - first.y) <= REPEAT.px))
      run.forEach((c) => hits.add(c));
  }
  return [...hits];
}

const cell = (p: { a: string; u: number; v: number }) => {
  const at = (n: number) => Math.min(CELLS - 1, Math.floor(n * CELLS));
  return `${p.a}|${at(p.u)}|${at(p.v)}`;
};
const add = (cells: Cells, key: string, n: number) => {
  cells[key] = (cells[key] ?? 0) + n;
};

/** Spans during which the tab was visible and the visitor was not idle. */
export function activeSpans(events: readonly AnalyticsEvent[], end: number): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  let visible = true, active = true, since: number | null = 0;
  for (const e of events) {
    if (e.k === "visible") visible = e.on;
    else if (e.k === "active") active = e.on;
    else continue;
    const on = visible && active;
    if (on && since === null) since = e.t;
    if (!on && since !== null) {
      if (e.t > since) spans.push([since, e.t]);
      since = null;
    }
  }
  if (since !== null && end > since) spans.push([since, end]);
  return spans;
}

export function summarize(rec: Recording, end: number, layouts: ReadonlyMap<string, Layout> = new Map()): Summary {
  const { samples, events } = rec, motion = kinematics(samples), spans = activeSpans(events, end);
  const anchors: Summary["anchors"] = {}, sections: Summary["sections"] = {};
  const heat: Summary["heat"] = { cursor: {}, click: {}, dead: {}, repeat: {} };
  const use = (a: string) => (anchors[a] ??= { clicks: 0, hoverMs: 0, opens: 0 });
  const activeWithin = (from: number, to: number) =>
    spans.reduce((n, [a, b]) => n + Math.max(0, Math.min(to, b) - Math.max(from, a)), 0);
  const tally = { clicks: 0, deadClicks: 0, drags: 0, gestures: 0, keys: 0 };
  let depth = 0, viewportH = 0, page: Layout | undefined, scroll = 0, peakScroll = 0;
  let section: { a: string; t: number } | null = null;
  const leave = (t: number) => {
    if (section) sections[section.a] = (sections[section.a] ?? 0) + activeWithin(section.t, t);
  };
  for (const e of events) {
    switch (e.k) {
      case "viewport": viewportH = e.h; break;
      case "layout": page = layouts.get(e.id) ?? page; break;
      case "scroll": scroll = e.y; peakScroll = Math.max(peakScroll, Math.abs(e.vel)); break;
      case "section": leave(e.t); section = { a: e.a, t: e.t }; break;
      case "hover": use(e.a).hoverMs += e.ms; break;
      case "toggle": if (e.open) use(e.a).opens++; break;
      case "drag": tally.drags++; break;
      case "gesture": tally.gestures++; break;
      case "key": tally.keys++; break;
      case "click":
        tally.clicks++;
        if (e.a) {
          use(e.a).clicks++;
          add(heat.click, cell(e), 1);
          if (e.dead) add(heat.dead, cell(e), 1);
        }
        if (e.dead) tally.deadClicks++;
    }
    if (page) depth = Math.max(depth, Math.min(1, (scroll + (viewportH || page.h)) / page.docH));
  }
  leave(end);
  // Each sample is weighted by how long the pointer stayed before the next one.
  samples.forEach((s, i) => {
    const next = samples[i + 1], ms = next ? next.t - s.t : 0;
    if (s.a && ms > 0 && ms < GAP) add(heat.cursor, cell(s), Math.min(ms, 5000));
  });
  const repeated = repeatedClicks(events);
  for (const c of repeated) if (c.a) add(heat.repeat, cell(c), 1);
  return {
    durationMs: end,
    activeMs: activeWithin(0, end),
    motion: motionStats(samples, motion),
    scrollDepth: depth,
    peakScrollSpeed: peakScroll,
    ...tally,
    repeatedClicks: repeated.length,
    hesitations: pauses(samples, 400, motion).length,
    anchors,
    sections,
    lastSection: (section as { a: string } | null)?.a ?? null,
    heat,
  };
}
