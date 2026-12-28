import { boxOf, nearestBox } from "../core/layout.ts";
import { mergeCells, report } from "../core/report.ts";
import { CELLS, type Cells } from "../core/summary.ts";
import type { Layout } from "../core/types.ts";
import { label, site } from "../site.config.ts";
import { api } from "./api.ts";
import { latest, loadSummaries, type ViewMount } from "./data.ts";
import { css, ramp } from "./scales.ts";
import { Stage, caption } from "./stage.ts";
import { count, duration, h, percent, select } from "./ui.ts";

type Kind = "click" | "cursor" | "hover" | "scroll" | "dead" | "repeat" | "section" | "attention";
const KINDS: ReadonlyArray<readonly [Kind, string]> = [
  ["click", "Clicks"], ["cursor", "Cursor time"], ["hover", "Hover time"], ["scroll", "Scroll depth"], ["dead", "Clicks with no effect"],
  ["repeat", "Repeated clicks"], ["section", "Section time"], ["attention", "Attention (inferred)"],
];
const ABOUT: Record<Kind, string> = {
  click: "Measured. Where people clicked.",
  cursor: "Measured. Where the cursor spent time. It does not show where people looked.",
  hover: "Measured. How long the cursor stayed over each element.",
  scroll: "Measured. The share of sessions that reached each depth.",
  dead: "Measured. Clicks on something that does not respond.",
  repeat: "Measured. Three or more quick clicks in one place, often a sign of confusion.",
  section: "Measured. Active time while each section was on screen.",
  attention: "Inferred, not measured. A 0 to 100 score from active time (60%), hovering (25%) and clicks (15%). Use it only to compare sections.",
};
interface Region { box: readonly [number, number, number, number]; v: number; text: string }
type Picture = { image: HTMLCanvasElement } | { regions: Region[] };
type Row = readonly [string, string];

/** Spreads each count over its cell, blurs, and colors by density. */
function density(cells: Cells, layout: Layout): HTMLCanvasElement | null {
  const size = Math.max(6, layout.docW / 220), w = Math.ceil(layout.docW / size), hgt = Math.ceil(layout.docH / size);
  let grid = new Float32Array(w * hgt);
  for (const [key, n] of Object.entries(cells)) {
    const [id, col, row] = key.split("|") as [string, string, string], own = boxOf(layout, id), box = own ?? nearestBox(layout, id);
    if (!box) continue;
    // An anchor hidden in this layout is shown on its visible parent as a whole.
    const cw = own ? box[3] / CELLS : box[3], ch = own ? box[4] / CELLS : box[4];
    const x0 = (box[1] + (own ? Number(col) * cw : 0)) / size, y0 = (box[2] + (own ? Number(row) * ch : 0)) / size;
    const x1 = x0 + Math.max(1, cw / size), y1 = y0 + Math.max(1, ch / size), area = (x1 - x0) * (y1 - y0);
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(hgt, y1); y++)
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(w, x1); x++) {
        const part = (Math.min(x + 1, x1) - Math.max(x, x0)) * (Math.min(y + 1, y1) - Math.max(y, y0));
        grid[y * w + x]! += (n * part) / area;
      }
  }
  // Three box blurs are close to a Gaussian.
  for (let pass = 0; pass < 3; pass++)
    for (const [step, line, length, lines] of [[1, w, w, hgt], [w, 1, hgt, w]] as const) {
      const next = new Float32Array(grid.length), r = 2;
      for (let l = 0; l < lines; l++)
        for (let i = 0; i < length; i++) {
          let sum = 0;
          for (let d = -r; d <= r; d++) if (i + d >= 0 && i + d < length) sum += grid[l * line + (i + d) * step]!;
          next[l * line + i * step] = sum / (2 * r + 1);
        }
      grid = next;
    }
  const peak = grid.reduce((a, b) => Math.max(a, b), 0);
  if (!peak) return null;
  const image = h("canvas", { width: w, height: hgt }), ctx = image.getContext("2d")!, data = ctx.createImageData(w, hgt);
  grid.forEach((n, i) => {
    // The square root keeps quiet places visible next to a very busy one.
    const v = Math.sqrt(n / peak);
    data.data.set([...ramp(v), v < 0.06 ? 0 : 90 + v * 150], i * 4);
  });
  ctx.putImageData(data, 0, 0);
  return image;
}

export const heatmaps: ViewMount = (root, shell) => {
  let kind: Kind = "click", loaded: Awaited<ReturnType<typeof loadSummaries>> | null = null, layouts: Layout[] = [], layout: Layout | null = null;
  let picture: Picture | null = null;
  const job = latest(), about = h("p", { class: "dim" }), table = h("table"), scale = h("div", { class: "legend" });
  const stage = new Stage(() => {
    if (!layout || !picture) return false;
    stage.page({ layout, screen: null });
    const { ctx } = stage;
    if ("image" in picture) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(picture.image, 0, 0, layout.docW, layout.docH);
    } else {
      for (const { box, v } of picture.regions) {
        ctx.fillStyle = css(v, 0.72);
        ctx.fillRect(...box);
      }
      for (const { box: [x, y, w, hgt], text } of picture.regions) {
        if (w * stage.zoom > 60 && hgt * stage.zoom > 16) caption(stage, text, x + 8 / stage.zoom, y + Math.min(hgt / 2, 14 / stage.zoom));
        stage.marks.push({ x: x + w / 2, y: y + hgt / 2, text });
      }
    }
    stage.done();
    return false;
  });
  function compute() {
    if (!loaded || !layout) return;
    const { summaries } = loaded, r = report(summaries, site), on = layout;
    about.textContent = ABOUT[kind];
    let rows: Row[] = [], head: Row = ["Place", "Count"];
    picture = null;
    const regions = (items: Array<{ id: string; n: number; text: string }>) => {
      const top = Math.max(...items.map((i) => i.n), 0);
      rows = items.map((i) => [label(i.id), i.text] as const);
      if (top) picture = {
        regions: items.flatMap(({ id, n, text }) => {
          const b = boxOf(on, id);
          return b && n ? [{ box: [b[1], b[2], b[3], b[4]] as const, v: n / top, text: `${label(id)}: ${text}` }] : [];
        }),
      };
    };
    if (kind === "click" || kind === "cursor" || kind === "dead" || kind === "repeat") {
      const cells = mergeCells(summaries, kind), image = density(cells, on), totals = new Map<string, number>();
      if (image) picture = { image };
      for (const [k, n] of Object.entries(cells)) {
        const id = k.slice(0, k.indexOf("|"));
        totals.set(id, (totals.get(id) ?? 0) + n);
      }
      if (kind === "cursor") head = ["Place", "Time"];
      rows = [...totals].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([id, n]) => [label(id), kind === "cursor" ? duration(n) : count(n)] as const);
    } else if (kind === "hover") {
      head = ["Element", "Time"];
      const items = r.elements.filter((e) => e.hoverMs && !site.sections.includes(e.id) && e.id !== "page").sort((a, b) => b.hoverMs - a.hoverMs);
      regions(items.map((e) => ({ id: e.id, n: e.hoverMs, text: duration(e.hoverMs) })));
      rows = rows.slice(0, 12);
    } else if (kind === "scroll") {
      head = ["Depth", "Sessions"];
      rows = r.scrollReach.map((n, i) => [`${(i + 1) * 10}%`, percent(n)] as const);
      if (summaries.length) picture = {
        regions: r.scrollReach.map((v, i) => ({ box: [0, (i * on.docH) / 10, on.docW, on.docH / 10] as const, v, text: `${(i + 1) * 10}% down: ${percent(v)}` })),
      };
    } else if (kind === "section") {
      head = ["Section", "Average"];
      regions(r.sections.map((s) => ({ id: s.id, n: s.meanMs, text: duration(s.meanMs) })));
    } else {
      head = ["Section", "Score"];
      regions(r.sections.map((s) => ({ id: s.id, n: s.attention, text: String(Math.round(s.attention * 100)) })));
    }
    stage.message(picture ? null : summaries.length ? "Nothing of this kind was recorded in this period." : "No sessions in this period.");
    table.replaceChildren(h("thead", {}, h("tr", {}, ...head.map((t) => h("th", {}, t)))),
      h("tbody", {}, ...rows.map((r) => h("tr", {}, ...r.map((t) => h("td", {}, t))))));
    const bar = h("i", { class: "ramp" });
    bar.style.background = `linear-gradient(90deg,${[0, 0.25, 0.5, 0.75, 1].map((v) => css(v)).join(",")})`;
    scale.replaceChildren(h("span", {}, "Low"), bar, h("span", {}, "High"));
    stage.invalidate();
  }
  const sizes = h("span");
  root.append(h("div", { class: "title" }, h("div", {}, h("h2", {}, "Heatmaps"), about)),
    h("div", { class: "row" }, select("Show", KINDS, kind, (v) => {
      kind = v;
      compute();
    }), sizes, scale),
    h("div", { class: "beside" }, stage.el, h("div", { class: "card scroll" }, table)));
  stage.message("Loading…");
  const current = job.next();
  Promise.all([loadSummaries(shell.range()), api.layouts()]).then(([data, all]) => {
    if (!current()) return;
    loaded = data;
    // One choice per window width. The tallest has the most entries open, so more has a place.
    const widths = new Map<number, Layout>();
    for (const { layout: l } of all) if ((widths.get(l.w)?.docH ?? 0) < l.docH) widths.set(l.w, l);
    layouts = [...widths.values()].slice(0, 12);
    layout = layouts.find((l) => l.w > 900) ?? layouts[0] ?? null;
    if (!layout) return stage.message("No sessions in this period.");
    sizes.replaceChildren(select("Page width", layouts.map((l) => [String(l.w), `${l.w} px`] as const), String(layout.w), (v) => {
      layout = layouts.find((l) => l.w === Number(v)) ?? null;
      compute();
    }));
    compute();
  }).catch(shell.fail);
  return () => {
    job.cancel();
    stage.destroy();
  };
};
