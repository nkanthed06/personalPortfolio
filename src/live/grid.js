import { regions, parts, entries, entryParts, constrain, regionOf } from "./schema.js";

export function bindAnchors(doc) {
  const map = new Map();
  function bind(id, el) {
    if (!el) return;
    el.dataset.liveAnchor = id;
    map.set(id, el);
  }
  function children(id, el, selectors) {
    for (const [part, sel] of Object.entries(selectors)) bind(id + "." + part, el.querySelector(sel));
  }
  bind("page", doc.body);
  for (const [id, spec] of Object.entries(parts)) {
    const el = doc.querySelector({ bio: ".bio", nav: "nav", footer: "footer" }[id] || "#" + id);
    if (!el) continue;
    bind(id, el);
    children(id, el, spec);
    for (const key of entries[id] || []) {
      const entry = el.querySelector('details[data-entry="' + key + '"]');
      if (!entry) continue;
      bind(id + "." + key, entry);
      children(id + "." + key, entry, entryParts(id, key));
    }
  }
  return map;
}
export function rectFor(el) {
  if (!el?.isConnected) return null;
  const closed = el.closest("details:not([open])");
  if (closed && el !== closed && !el.closest("summary")) return null;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? rect : null;
}
export function capture(target, x, y, t) {
  for (
    let el = target?.closest?.("[data-live-anchor]");
    el;
    el = el.parentElement?.closest("[data-live-anchor]")
  ) {
    const r = rectFor(el);
    if (r && x >= r.left && y >= r.top && x <= r.right && y <= r.bottom)
      return { anchor: el.dataset.liveAnchor, x: (x - r.left) / r.width, y: (y - r.top) / r.height, t };
  }
  return null;
}
export function project(map, point) {
  const r = rectFor(map.get(point.anchor));
  return r ? { x: r.left + point.x * r.width, y: r.top + point.y * r.height } : null;
}
export function nearest(region, r, p) {
  const [cols, rows] = regions[region];
  return {
    region,
    col: Math.round(constrain((p.x - r.left) / r.width) * (cols - 1)),
    row: Math.round(constrain((p.y - r.top) / r.height) * (rows - 1)),
  };
}
export function pointDot(map, point, p) {
  const region = regionOf(point.anchor),
    r = rectFor(map.get(region));
  return r && p ? nearest(region, r, p) : null;
}
export const strideFor = (w) => (w <= 480 ? 3 : w <= 840 ? 2 : 1);
export function grid(canvas, map, invalidate, layoutChanged) {
  const ctx = canvas.getContext("2d");
  let dirty = true,
    boxes = [],
    w = 0,
    h = 0,
    step = 1;
  function measure() {
    dirty = false;
    w = document.documentElement.clientWidth;
    h = innerHeight;
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    step = strideFor(w);
    boxes = [];
    for (const [id, [cols, rows]] of Object.entries(regions)) {
      const rect = rectFor(map.get(id));
      if (!rect) continue;
      boxes.push({
        id,
        left: rect.left + scrollX,
        top: rect.top + scrollY,
        width: rect.width,
        height: rect.height,
        dx: rect.width / (cols - 1),
        dy: rect.height / (rows - 1),
        cols,
        rows,
      });
    }
  }
  function reset() {
    dirty = true;
    layoutChanged();
    invalidate();
  }
  const ro = new ResizeObserver(reset);
  for (const id of Object.keys(regions)) if (map.has(id)) ro.observe(map.get(id));
  document.fonts?.ready.then(reset);
  document.fonts?.addEventListener("loadingdone", reset);
  document.addEventListener("toggle", reset, true);
  addEventListener("resize", reset);
  addEventListener("scroll", invalidate, { passive: true });

  function draw(offset) {
    if (dirty) measure();
    ctx.clearRect(0, 0, w, h);
    const sx = scrollX,
      sy = scrollY;
    const nav = boxes.find((b) => b.id === "nav");
    if (nav) nav.top = map.get("nav").getBoundingClientRect().top + sy;
    const visible = boxes.filter((b) => b.top < sy + h && b.top + b.height > sy);
    const areas = visible.filter((b) => b.id !== "page");
    const bright = [];
    ctx.fillStyle = "rgba(48, 102, 125, .18)";
    ctx.beginPath();
    for (const b of visible) {
      const x0 = b.left - sx,
        y0 = b.top - sy;
      const rowStep = b.dy > 24 ? 1 : step;
      const start = Math.max(0, Math.ceil(-y0 / b.dy / rowStep) * rowStep);
      for (let row = start; row < b.rows; row += rowStep) {
        const y = y0 + row * b.dy;
        if (y > h + 4) break;
        for (let col = 0; col < b.cols; col += step) {
          const x = x0 + col * b.dx;
          // The page lattice only fills the gutters and the space between sections.
          if (
            b.id === "page" &&
            areas.some(
              (a) =>
                x + sx >= a.left - 8 &&
                x + sx <= a.left + a.width + 8 &&
                y + sy >= a.top - 8 &&
                y + sy <= a.top + a.height + 8,
            )
          )
            continue;
          const d = offset?.(x, y);
          if (d) {
            bright.push([x + d.x, y + d.y, d]);
            continue;
          }
          ctx.moveTo(x + 0.87, y);
          ctx.arc(x, y, 0.87, 0, Math.PI * 2);
        }
      }
    }
    ctx.fill();
    for (const [x, y, d] of bright) {
      ctx.fillStyle = d.color;
      ctx.globalAlpha = 0.18 + d.energy * 0.43;
      ctx.beginPath();
      ctx.arc(x, y, 0.87 + d.energy * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  return { draw, reset };
}
