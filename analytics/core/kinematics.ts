// Motion of one pointer, treated as a point moving in the plane. Derivatives use
// viewport coordinates, so scrolling the page under a still hand is not movement.
import type { Sample } from "./types.ts";

/** Below this speed, in pixels per second, the pointer counts as stationary. */
export const STILL = 12;
/** Longer silences break the path: the pointer left the page or the tab was hidden. */
export const GAP = 60_000;
const TURN = Math.PI / 4;

export interface Motion {
  t: number;
  /** Displacement since the previous sample. */
  dx: number;
  dy: number;
  dt: number;
  vx: number;
  vy: number;
  speed: number;
  /** Rate of change of speed, px/s². Negative while braking. */
  acceleration: number;
  /** Heading in radians: 0 points right and π/2 points down. Null while stationary. */
  heading: number | null;
  /** Radians per second. */
  angularVelocity: number;
  /** Radians per pixel, the reciprocal of the turning radius. */
  curvature: number;
  /** Total path length so far. */
  distance: number;
}

export interface MotionStats {
  samples: number;
  distance: number;
  /** Straight-line distance from first to last position. */
  displacement: number;
  meanSpeed: number;
  peakSpeed: number;
  meanCurvature: number;
  movingMs: number;
  stationaryMs: number;
  directionChanges: number;
  /** Separate movements per minute. */
  movementsPerMinute: number;
}

export interface Pause { t: number; ms: number; x: number; y: number; a: string }

/** Smallest signed angle from a to b. */
export function turn(a: number, b: number): number {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export function kinematics(samples: readonly Sample[]): Motion[] {
  const out: Motion[] = [];
  let heading: number | null = null, distance = 0;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i]!, q = samples[i - 1], before = out[i - 1];
    const ms = q ? p.t - q.t : 0;
    const m: Motion = {
      t: p.t, dx: 0, dy: 0, dt: ms, vx: 0, vy: 0, speed: 0, acceleration: 0, heading: null,
      angularVelocity: 0, curvature: 0, distance,
    };
    if (q && ms > 0 && ms < GAP) {
      const dt = ms / 1000;
      m.dx = p.x - q.x;
      m.dy = p.y - p.sy - (q.y - q.sy);
      const step = Math.hypot(m.dx, m.dy);
      m.vx = m.dx / dt;
      m.vy = m.dy / dt;
      m.speed = step / dt;
      m.distance = distance += step;
      m.acceleration = (m.speed - before!.speed) / dt;
      if (m.speed >= STILL) {
        m.heading = Math.atan2(m.dy, m.dx);
        if (heading !== null) {
          const angle = turn(heading, m.heading);
          m.angularVelocity = angle / dt;
          m.curvature = Math.abs(angle) / step;
        }
        heading = m.heading;
      } else heading = null;
    } else heading = null;
    out.push(m);
  }
  return out;
}

export function motionStats(samples: readonly Sample[], motion = kinematics(samples)): MotionStats {
  let peak = 0, moving = 0, still = 0, turns = 0, curve = 0, curved = 0, movements = 0;
  // A direction change is measured against the heading at the last change, so a
  // slow arc and a sharp corner through the same angle both count once.
  let reference: number | null = null, wasMoving = false;
  for (const m of motion) {
    if (m.dt <= 0 || m.dt >= GAP) {
      reference = null;
      wasMoving = false;
      continue;
    }
    if (m.heading === null) {
      still += m.dt;
      reference = null;
      wasMoving = false;
      continue;
    }
    moving += m.dt;
    if (!wasMoving) movements++;
    wasMoving = true;
    peak = Math.max(peak, m.speed);
    curve += m.curvature;
    curved++;
    if (reference === null) reference = m.heading;
    else if (Math.abs(turn(reference, m.heading)) > TURN) {
      turns++;
      reference = m.heading;
    }
  }
  const first = samples[0], last = samples.at(-1), distance = motion.at(-1)?.distance ?? 0;
  const total = moving + still;
  return {
    samples: samples.length,
    distance,
    displacement: first && last ? Math.hypot(last.x - first.x, last.y - last.sy - (first.y - first.sy)) : 0,
    meanSpeed: moving ? distance / (moving / 1000) : 0,
    peakSpeed: peak,
    meanCurvature: curved ? curve / curved : 0,
    movingMs: moving,
    stationaryMs: still,
    directionChanges: turns,
    movementsPerMinute: total ? movements / (total / 60_000) : 0,
  };
}

/** Places where the pointer rested. Hesitations are pauses of at least minMs. */
export function pauses(samples: readonly Sample[], minMs = 400, motion = kinematics(samples)): Pause[] {
  const found: Pause[] = [];
  let open: Pause | null = null;
  const close = () => {
    if (open && open.ms >= minMs) found.push(open);
    open = null;
  };
  motion.forEach((m, i) => {
    const s = samples[i]!;
    if (m.dt > 0 && m.dt < GAP && m.heading === null) {
      open ??= { t: s.t - m.dt, ms: 0, x: s.x, y: s.y, a: s.a };
      open.ms += m.dt;
    } else close();
  });
  close();
  return found;
}

export type Interpolation = "linear" | "spline";
export interface Position { x: number; y: number; sy: number }

/** Index of the last item at or before t, or -1. */
export function indexAt(items: readonly { t: number }[], t: number): number {
  let lo = 0, hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid]!.t <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** Position at any time. The spline is Catmull–Rom and passes through every sample. */
export function positionAt(samples: readonly Sample[], t: number, mode: Interpolation = "spline"): Position | null {
  const i = indexAt(samples, t);
  if (i < 0) return null;
  const b = samples[i]!, c = samples[i + 1];
  if (!c || c.t - b.t >= GAP || c.t === b.t) return { x: b.x, y: b.y, sy: b.sy };
  const k = (t - b.t) / (c.t - b.t);
  const linear = (p: number, q: number) => p + (q - p) * k;
  // A resting pointer must not drift, and an overshoot across a pause would show.
  if (mode === "linear" || c.t - b.t > 200 || (b.x === c.x && b.y === c.y))
    return { x: linear(b.x, c.x), y: linear(b.y, c.y), sy: linear(b.sy, c.sy) };
  const a = samples[i - 1] ?? b, d = samples[i + 2] ?? c;
  const cubic = (p: number, q: number, r: number, s: number) =>
    q + 0.5 * k * (r - p + k * (2 * p - 5 * q + 4 * r - s + k * (3 * (q - r) + s - p)));
  return { x: cubic(a.x, b.x, c.x, d.x), y: cubic(a.y, b.y, c.y, d.y), sy: linear(b.sy, c.sy) };
}
