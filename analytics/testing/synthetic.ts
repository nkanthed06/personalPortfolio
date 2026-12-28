// Invented visitors for tests, benchmarks and the local preview. Movement follows
// minimum-jerk curves with a little tremor, as real hands do.
import { encode } from "../core/codec.ts";
import type { AnalyticsEvent, Batch, Device, Layout, Sample } from "../core/types.ts";
import { LIMITS } from "../core/validate.ts";

export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export interface Visitor { seed: number; layout: Layout; sections: readonly string[]; device?: Device; ms?: number }

export function visit({ seed, layout, sections, device = "desktop", ms = 60_000 }: Visitor): { samples: Sample[]; events: AnalyticsEvent[]; device: Device; end: number } {
  const r = random(seed), samples: Sample[] = [], events: AnalyticsEvent[] = [];
  const boxes = layout.boxes.filter(([id, , , w, h]) => id.split(".").length >= 2 && w > 30 && h > 12);
  const max = Math.max(0, layout.docH - layout.h);
  let t = 0, sy = 0, x = layout.w / 2, y = layout.h / 2, section = "";
  const enter = () => {
    const line = sy + layout.h * 0.4, here = layout.boxes.find(([id, , top, , h]) => sections.includes(id) && line >= top && line < top + h)?.[0];
    if (here && here !== section) events.push({ k: "section", t, a: (section = here) });
  };
  events.push({ k: "page", t: 0, path: "/" }, { k: "viewport", t: 0, w: layout.w, h: layout.h, dpr: 200 }, { k: "scroll", t: 0, y: 0, vel: 0 }, { k: "visible", t: 0, on: true }, { k: "active", t: 0, on: true });
  enter();
  // Some leave early, so later sections see fewer people.
  const depth = Math.ceil(sections.length * (0.35 + r() * 0.75));
  const record = (cx: number, cy: number) => {
    const px = Math.round(cx), py = Math.round(cy + sy);
    let own: Layout["boxes"][number] | undefined;
    for (const b of boxes) if (px >= b[1] && px <= b[1] + b[3] && py >= b[2] && py <= b[2] + b[4] && (!own || b[3] * b[4] < own[3] * own[4])) own = b;
    const at = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 1000) / 1000;
    samples.push({ t, x: px, y: py, sy, a: own?.[0] ?? "", u: own ? at((px - own[1]) / own[3]) : 0, v: own ? at((py - own[2]) / own[4]) : 0 });
  };
  while (t < ms) {
    const visible = boxes.filter(([, , top, , h]) => top + h / 2 > sy + 20 && top + h / 2 < sy + layout.h - 20);
    const goal = visible[Math.floor(r() * visible.length)];
    if (goal && device === "desktop") {
      const gx = goal[1] + goal[3] * (0.15 + r() * 0.6), gy = goal[2] + goal[4] * (0.25 + r() * 0.5) - sy, distance = Math.hypot(gx - x, gy - y);
      const time = 260 + distance * (0.5 + r() * 0.8), steps = Math.max(2, Math.round(time / 33)), bow = (r() - 0.5) * distance * 0.35;
      const [x0, y0] = [x, y], nx = -(gy - y0) / (distance || 1), ny = (gx - x0) / (distance || 1), start = t;
      for (let i = 1; i <= steps; i++) {
        const k = i / steps, e = k ** 3 * (10 - 15 * k + 6 * k * k), side = Math.sin(Math.PI * e) * bow;
        t = Math.round(start + time * k);
        x = Math.max(0, Math.min(layout.w - 1, x0 + (gx - x0) * e + nx * side + (r() - 0.5) * 1.6));
        y = Math.max(0, Math.min(layout.h - 1, y0 + (gy - y0) * e + ny * side + (r() - 0.5) * 1.6));
        record(x, y);
      }
      const rest = Math.round(200 + r() ** 3 * 3800);
      t += rest;
      record(x, y);
      if (rest > 250) events.push({ k: "hover", t, a: goal[0], ms: rest });
      if (r() < 0.32) {
        const s = samples.at(-1)!, entry = goal[0].split(".").slice(0, 2).join(".");
        const opens = goal[0].includes(".summary") || goal[0].includes(".record") || goal[0].endsWith(".type") || goal[0].endsWith(".label");
        const links = /\.(repo|email|github|linkedin|work|projects|about|home)$/.test(goal[0]);
        events.push({ k: "click", t, x: s.x, y: s.y, a: s.a, u: s.u, v: s.v, dead: !opens && !links });
        if (opens) events.push({ k: "toggle", t: t + 5, a: entry, open: true });
      }
    } else {
      t += Math.round(900 + r() * 2500);
      if (goal && device !== "desktop") {
        const p = { x: goal[1] + goal[3] / 2, y: goal[2] + goal[4] / 2, a: goal[0], u: 0.5, v: 0.5 }, tap = r() < 0.3;
        const spot = { ...p, x: Math.round(p.x), y: Math.round(p.y) };
        events.push(tap ? { k: "gesture", t, g: "tap", ...spot, dx: 0, dy: 0, ms: 90 } : { k: "gesture", t, g: "swipe", ...spot, dx: 0, dy: -260, ms: 240 });
        if (tap) events.push({ k: "click", t: t + 90, ...spot, dead: r() < 0.5 });
      }
    }
    const limit = Math.min(max, (max * depth) / sections.length);
    if (r() < 0.38 && sy < limit) {
      const from = sy, to = Math.min(limit, sy + layout.h * (0.4 + r() * 0.7));
      for (let i = 1; i <= 6; i++) {
        const before = sy;
        t += 100;
        sy = Math.round(from + (to - from) * (1 - (1 - i / 6) ** 2));
        events.push({ k: "scroll", t, y: sy, vel: (sy - before) * 10 });
        enter();
      }
    }
  }
  events.sort((a, b) => a.t - b.t);
  return { samples, events, device, end: Math.max(t + 5, events.at(-1)!.t, samples.at(-1)?.t ?? 0) };
}

const hex = (r: () => number, n: number) => Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join("");
export const fakeUuid = (r: () => number) => `${hex(r, 8)}-${hex(r, 4)}-4${hex(r, 3)}-a${hex(r, 3)}-${hex(r, 12)}`;

/** The batches a browser would have sent for the visit. */
export function batches(v: ReturnType<typeof visit>, layout: Layout, seed: number): Batch[] {
  const r = random(seed ^ 0x5bd1e995), sid = fakeUuid(r), key = fakeUuid(r), load = hex(r, 8), out: Batch[] = [];
  let s = 0, e = 0;
  while (s < v.samples.length || e < v.events.length) {
    const from = Math.min(v.samples[s]?.t ?? Infinity, v.events[e]?.t ?? Infinity), until = from + 10_000, s0 = s, e0 = e;
    while (s < v.samples.length && s - s0 < LIMITS.samples && v.samples[s]!.t < until) s++;
    while (e < v.events.length && e - e0 < LIMITS.events && v.events[e]!.t < until) e++;
    const last = s >= v.samples.length && e >= v.events.length;
    out.push({
      v: 1, sid, key, load, n: out.length, now: last ? v.end : Math.max(v.samples[s - 1]?.t ?? 0, v.events[e - 1]?.t ?? 0),
      device: v.device, ...encode(v.samples.slice(s0, s)), events: v.events.slice(e0, e),
      layouts: out.length ? [] : [{ t: 0, layout }], ...(last ? { end: true } : {}),
    });
  }
  return out;
}
