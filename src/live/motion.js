import { capture, project, pointDot } from "./grid.js";
export const idle = Object.freeze({ vx: 0, vy: 0, speed: 0, heading: null });
const stopAfter = 140;
export class Motion {
  history = [];
  lastTime = -Infinity;
  vector = idle;
  reset() {
    this.history.length = 0;
    this.vector = idle;
    this.lastTime = -Infinity;
  }
  sample(point, position, now) {
    if (now - this.lastTime > stopAfter) this.reset();
    const prev = this.history.at(-1);
    if (prev && point.t <= prev.t) return this.vector;
    // Reproject both ends in the same layout and scroll frame.
    const a = prev && position(prev),
      b = position(point);
    const dt = prev ? (point.t - prev.t) / 1000 : 0;
    if (!a || !b || dt <= 0 || dt > 0.22) this.vector = idle;
    else {
      const k = this.vector === idle ? 1 : 1 - Math.exp(-dt / 0.038);
      const vx = this.vector.vx * (1 - k) + (k * (b.x - a.x)) / dt;
      const vy = this.vector.vy * (1 - k) + (k * (b.y - a.y)) / dt;
      const speed = Math.hypot(vx, vy);
      this.vector = speed < 12 ? idle : { vx, vy, speed, heading: Math.atan2(vy, vx) };
    }
    this.history.push(point);
    if (this.history.length > 6) this.history.shift();
    this.lastTime = now;
    return this.vector;
  }
  at(now) {
    if (now - this.lastTime >= stopAfter) this.reset();
    return this.vector;
  }
}

// At most 14 trail samples per cursor. A stationary mouse cannot keep the RAF alive.
export class Wakes {
  paths = new Map();
  clear(id) {
    if (id === undefined) this.paths.clear();
    else this.paths.delete(id);
  }
  push(id, position, v, color, now) {
    if (v.heading === null || !position) return;
    let path = this.paths.get(id);
    if (!path) this.paths.set(id, (path = []));
    // Coalesce within fixed windows. A rolling interval would keep replacing
    // the same point forever on displays with frames less than 15 ms apart.
    if (path.length && Math.floor(now / 15) === Math.floor(path.at(-1).time / 15)) path.pop();
    const power = Math.min(1, v.speed / 900);
    path.push({
      ...position,
      dx: Math.cos(v.heading),
      dy: Math.sin(v.heading),
      time: now,
      ttl: 95 + power * 235,
      color,
      power,
    });
    if (path.length > 14) path.shift();
  }
  frame(now) {
    // Spatial buckets keep the dot loop independent of distant peers.
    const buckets = new Map(),
      cell = 92;
    for (const [id, path] of this.paths) {
      for (let i = path.length - 1; i >= 0; i--) {
        const p = path[i],
          f = Math.min(1, 1 - (now - p.time) / p.ttl);
        if (f <= 0) {
          path.splice(i, 1);
          continue;
        }
        const sample = { ...p, weight: f * f * (0.45 + 0.55 * p.power) };
        const bx = Math.floor(p.x / cell),
          by = Math.floor(p.y / cell);
        for (let j = by - 1; j <= by + 1; j++)
          for (let k = bx - 1; k <= bx + 1; k++) {
            const key = j * 65536 + k;
            let bucket = buckets.get(key);
            if (!bucket) buckets.set(key, (bucket = []));
            bucket.push(sample);
          }
      }
      if (!path.length) this.paths.delete(id);
    }
    if (!buckets.size) return null;
    return (x, y) => {
      const bucket = buckets.get(Math.floor(y / cell) * 65536 + Math.floor(x / cell));
      if (!bucket) return null;
      let best = null,
        energy = 0.009;
      for (const p of bucket) {
        const falloff = 1 - ((x - p.x) ** 2 + (y - p.y) ** 2) / (cell * cell);
        if (falloff <= 0) continue;
        const e = falloff * falloff * p.weight;
        if (e > energy) {
          best = p;
          energy = e;
        }
      }
      return best
        ? { x: 7 * energy * best.dx, y: 7 * energy * best.dy, energy, color: best.color }
        : null;
    };
  }
}

export function localPointer(map, onMove, onReset) {
  const motion = new Motion();
  let lastX,
    lastY,
    fresh = true;
  function reset() {
    motion.reset();
    fresh = true;
    onReset();
  }
  function move(e) {
    if (e.pointerType !== "mouse" || !e.isPrimary || document.hidden) return;
    if (e.clientX === lastX && e.clientY === lastY) return;
    lastX = e.clientX;
    lastY = e.clientY;
    if (e.target.closest?.("[data-private]")) {
      reset();
      return;
    }
    const point = capture(e.target, lastX, lastY, Date.now());
    if (!point) {
      reset();
      return;
    }
    const now = performance.now(),
      screen = { x: lastX, y: lastY };
    const v = motion.sample(
      point,
      (p) => {
        const loc = project(map, p);
        return loc && { x: loc.x + scrollX, y: loc.y + scrollY };
      },
      now,
    );
    onMove(point, screen, v, pointDot(map, point, screen), now, fresh);
    fresh = false;
  }
  document.addEventListener("pointermove", move, { passive: true });
  addEventListener("scroll", reset, { passive: true });
  document.addEventListener("visibilitychange", reset);
  return { reset, motion };
}
