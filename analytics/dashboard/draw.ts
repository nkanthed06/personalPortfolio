// Drawing primitives for trajectories. Everything is in document coordinates, with
// sizes divided by the zoom so marks keep their size on screen.
import { label } from "../site.config.ts";
import { GAP, indexAt, turn } from "../core/kinematics.ts";
import type { Layout } from "../core/types.ts";
import { ACCELERATION, ACCENT, HALO, INK, SPEED, bucket } from "./scales.ts";
import type { Stage } from "./stage.ts";
import type { Track } from "./track.ts";

export type ColorBy = "speed" | "acceleration";
interface Paths { key: string; paths: Path2D[] }
const cache = new WeakMap<Track, Paths>();
const layoutIds = new WeakMap<Layout, number>();
let nextId = 0;

/** One Path2D per color, so a path of any length costs a handful of draw calls. */
function pathsFor(track: Track, on: Layout, by: ColorBy, from: number, to: number, smooth: boolean): Path2D[] {
  if (!layoutIds.has(on)) layoutIds.set(on, nextId++);
  const key = [layoutIds.get(on), by, from, to, smooth, track.samples.length].join();
  const known = cache.get(track);
  if (known?.key === key) return known.paths;
  const scale = by === "speed" ? SPEED : ACCELERATION, paths = scale.map(() => new Path2D());
  const p = track.points(on), { motion, samples } = track;
  let previous = -1;
  for (let i = Math.max(1, indexAt(samples, from) + 1); i < samples.length && samples[i]!.t <= to; i++) {
    const m = motion[i]!;
    if (m.dt >= GAP || m.dt <= 0) {
      previous = -1;
      continue;
    }
    const b = bucket(scale, by === "speed" ? m.speed : m.acceleration), path = paths[b]!, k = i * 2;
    const x0 = p[k - 2]!, y0 = p[k - 1]!, x1 = p[k]!, y1 = p[k + 1]!;
    if (b !== previous) path.moveTo(x0, y0);
    previous = b;
    if (smooth && i > 1 && i + 1 < samples.length && m.dt <= 200) {
      // The Catmull–Rom segment, written as a Bézier curve.
      const xa = p[k - 4]!, ya = p[k - 3]!, xd = p[k + 2]!, yd = p[k + 3]!;
      path.bezierCurveTo(x0 + (x1 - xa) / 6, y0 + (y1 - ya) / 6, x1 - (xd - x0) / 6, y1 - (yd - y0) / 6, x1, y1);
    } else path.lineTo(x1, y1);
  }
  cache.set(track, { key, paths });
  return paths;
}
export function trajectory(stage: Stage, track: Track, on: Layout, o: { by: ColorBy; from: number; to: number; smooth: boolean; alpha: number }) {
  const { ctx, zoom } = stage, scale = o.by === "speed" ? SPEED : ACCELERATION;
  ctx.save();
  ctx.lineWidth = 2 / zoom;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.globalAlpha = o.alpha;
  pathsFor(track, on, o.by, o.from, o.to, o.smooth).forEach((path, i) => {
    ctx.strokeStyle = scale[i]!.color;
    ctx.stroke(path);
  });
  ctx.restore();
}

/** The last trailMs of movement, fading out, in the page coordinates of that moment. */
export function trail(stage: Stage, track: Track, t: number, trailMs: number, place: (i: number) => { x: number; y: number }, head: { x: number; y: number }) {
  const { ctx, zoom } = stage, { samples, motion } = track, end = indexAt(samples, t);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = 2.5 / zoom;
  let next = head;
  for (let i = end; i >= 0 && t - samples[i]!.t < trailMs; i--) {
    const p = place(i), m = motion[Math.min(i + 1, motion.length - 1)]!;
    if (m.dt < GAP || i === end) {
      ctx.globalAlpha = Math.max(0, 1 - (t - samples[i]!.t) / trailMs) ** 0.7;
      ctx.strokeStyle = SPEED[bucket(SPEED, m.speed)]!.color;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(next.x, next.y);
      ctx.stroke();
    }
    next = p;
  }
  ctx.restore();
}
export function cursor(stage: Stage, p: { x: number; y: number }, name?: string, strong = true) {
  const { ctx, zoom } = stage;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(1 / zoom, 1 / zoom);
  ctx.beginPath();
  for (const [x, y] of [[0, 0], [13.5, 10], [7.4, 11], [4, 16.6]] as const) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  ctx.strokeStyle = HALO;
  ctx.stroke();
  ctx.fillStyle = strong ? INK : "#5d7682";
  ctx.fill();
  if (name) {
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    ctx.strokeText(name, 16, 18);
    ctx.fillStyle = INK;
    ctx.fillText(name, 16, 18);
  }
  ctx.restore();
}
export function vector(stage: Stage, track: Track, t: number, at: { x: number; y: number }, magnitude: number) {
  const m = track.motion[indexAt(track.samples, t) + 1] ?? track.motion.at(-1);
  if (!m || m.heading === null || Math.abs(m.t - t) > 250) return;
  const { ctx, zoom } = stage, length = Math.min(m.speed * magnitude, 600), x = at.x + Math.cos(m.heading) * length, y = at.y + Math.sin(m.heading) * length;
  if (length * zoom < 6) return;
  ctx.save();
  ctx.lineCap = "round";
  for (const [width, color] of [[5, HALO], [2.5, ACCENT]] as const) {
    ctx.lineWidth = width / zoom;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(at.x, at.y);
    ctx.lineTo(x, y);
    for (const side of [-2.6, 2.6]) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.cos(m.heading + side) * 9) / zoom, y + (Math.sin(m.heading + side) * 9) / zoom);
    }
    ctx.stroke();
  }
  ctx.restore();
}
/** Marks shrink when the whole page is in view, so they do not cover each other. */
const markScale = (zoom: number) => Math.max(0.5, Math.min(1, zoom * 2));
function ring(stage: Stage, x: number, y: number, r: number, color: string, fill?: string) {
  const { ctx, zoom } = stage, k = markScale(zoom);
  ctx.beginPath();
  ctx.arc(x, y, (r * k) / zoom, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.lineWidth = (2 * k) / zoom;
  ctx.strokeStyle = color;
  ctx.stroke();
}
/** Pauses as circles whose area grows with their length. */
export function pauseMarks(stage: Stage, track: Track, on: Layout, from: number, to: number) {
  const { samples } = track;
  for (const p of track.pauses) {
    if (p.t < from || p.t > to) continue;
    const at = track.place(samples[Math.max(0, indexAt(samples, p.t))]!, on);
    ring(stage, at.x, at.y, Math.min(26, 3 + Math.sqrt(p.ms) / 9), ACCENT, "#f4723026");
    stage.marks.push({ ...at, text: `Paused ${(p.ms / 1000).toFixed(1)}s${p.a ? " on " + label(p.a) : ""}` });
  }
}
export function clickMarks(stage: Stage, track: Track, on: Layout, from: number, to: number) {
  for (const c of track.of("click")) {
    if (c.t < from || c.t > to) continue;
    const at = track.place(c, on);
    ring(stage, at.x, at.y, 4, HALO, INK);
    stage.marks.push({ ...at, text: `${c.dead ? "Click with no effect" : "Click"}${c.a ? " on " + label(c.a) : ""}` });
  }
}
/** Diamonds where the heading has turned more than 45° since the last one. */
export function turnMarks(stage: Stage, track: Track, on: Layout, from: number, to: number) {
  const { ctx, zoom } = stage, points = track.points(on), r = 4 / zoom;
  let reference: number | null = null;
  ctx.beginPath();
  track.motion.forEach((m, i) => {
    if (m.heading === null) reference = null;
    else if (reference === null) reference = m.heading;
    else {
      const angle = turn(reference, m.heading);
      if (Math.abs(angle) <= Math.PI / 4) return;
      reference = m.heading;
      if (m.t < from || m.t > to) return;
      const x = points[i * 2 - 2]!, y = points[i * 2 - 1]!;
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
      stage.marks.push({ x, y, text: `Turned ${Math.round((Math.abs(angle) * 180) / Math.PI)}°` });
    }
  });
  ctx.fillStyle = HALO;
  ctx.fill();
  ctx.lineWidth = 1.5 / zoom;
  ctx.strokeStyle = INK;
  ctx.stroke();
}
/** Clicks spread and fade for 700 ms after they happen. */
export function ripples(stage: Stage, track: Track, t: number, place: (c: { x: number; y: number }) => { x: number; y: number }) {
  for (const c of track.of("click")) {
    if (c.t > t) break;
    const age = (t - c.t) / 700;
    if (age > 1) continue;
    stage.ctx.globalAlpha = 1 - age;
    const p = place(c);
    ring(stage, p.x, p.y, 6 + age * 22, ACCENT);
    stage.ctx.globalAlpha = 1;
  }
}
