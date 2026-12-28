// A pannable, zoomable canvas over a replica of the page. World units are document
// pixels. The replica is either the site itself in a frame, following the recorded
// scroll position, or an outline drawn from the recorded layout.
import { label, site } from "../site.config.ts";
import type { Layout } from "../core/types.ts";
import { button, h } from "./ui.ts";
import { INK } from "./scales.ts";

export interface Mark { x: number; y: number; text: string }
export interface View {
  layout: Layout;
  /** The part of the page on screen, or null to show the whole page. */
  screen: { scroll: number; w: number; h: number } | null;
  open?: Set<string>;
  /** The recording's first layout, used to tell whether the site still matches it. */
  first?: Layout;
}

export class Stage {
  readonly el: HTMLElement;
  readonly ctx: CanvasRenderingContext2D;
  /** Points of interest from the last frame, used for tooltips. */
  marks: Mark[] = [];
  zoom = 1;
  private readonly canvas = h("canvas", { tabIndex: 0, role: "img", "aria-label": "Visualization. Drag to pan, scroll to zoom, or use the arrow, plus and minus keys." });
  private readonly frame = h("iframe", { class: "replica", title: "Replica of the website", tabIndex: -1, "aria-hidden": "true" });
  private readonly tip = h("div", { class: "tip", hidden: true });
  private readonly empty = h("p", { class: "empty", hidden: true });
  private readonly note = h("p", { class: "stage-note", hidden: true });
  private x = 0;
  private y = 0;
  private w = 0;
  private hgt = 0;
  private fitted = true;
  private fitKey = "";
  private raf = 0;
  private last = 0;
  private view: View | null = null;
  private frameState: "off" | "loading" | "ready" = "off";
  private matched: { key: string; ok: boolean } | null = null;
  private readonly paint: (now: number, dt: number) => boolean;
  private readonly observer: ResizeObserver;

  /** paint draws one frame and returns true while it wants another. */
  constructor(paint: (now: number, dt: number) => boolean) {
    this.paint = paint;
    this.ctx = this.canvas.getContext("2d")!;
    this.el = h("div", { class: "stage" }, this.frame, this.canvas, this.tip, this.empty, this.note,
      h("div", { class: "zoom" },
        button("−", () => this.scaleBy(1 / 1.4), { "aria-label": "Zoom out" }),
        button("Fit", () => this.fit()),
        button("+", () => this.scaleBy(1.4), { "aria-label": "Zoom in" })));
    this.controls();
    this.observer = new ResizeObserver(() => this.invalidate());
    this.observer.observe(this.el);
  }
  destroy() {
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    this.frame.remove();
  }
  message(text: string | null) {
    this.empty.hidden = text === null;
    this.empty.textContent = text ?? "";
    if (text !== null) this.view = null;
    this.invalidate();
  }
  invalidate() {
    if (!this.raf) this.raf = requestAnimationFrame((now) => this.render(now));
  }
  private render(now: number) {
    this.raf = 0;
    const dt = this.last ? Math.min(100, now - this.last) : 0, { clientWidth: w, clientHeight: hgt } = this.el;
    const ratio = devicePixelRatio || 1;
    if (this.canvas.width !== Math.round(w * ratio) || this.canvas.height !== Math.round(hgt * ratio)) {
      this.canvas.width = Math.round(w * ratio);
      this.canvas.height = Math.round(hgt * ratio);
    }
    this.w = w;
    this.hgt = hgt;
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.ctx.clearRect(0, 0, w, hgt);
    this.marks = [];
    const more = this.paint(now, dt);
    if (!this.view) this.frame.hidden = true;
    this.last = more ? now : 0;
    if (more) this.invalidate();
  }

  /** Draws the page and leaves the context in document coordinates. */
  page(view: View) {
    this.view = view;
    const { layout, screen } = view, area = screen ?? { scroll: 0, w: layout.docW, h: layout.docH };
    const key = `${area.w}x${area.h}|${!!screen}`;
    if (key !== this.fitKey) {
      this.fitKey = key;
      this.fitted = true;
    }
    if (this.fitted) {
      this.zoom = Math.min((this.w - 32) / area.w, (this.hgt - 32) / area.h);
      this.x = (this.w - area.w * this.zoom) / 2;
      this.y = (this.hgt - area.h * this.zoom) / 2;
    }
    const { ctx, zoom } = this, top = area.scroll;
    if (!screen) this.hideReplica();
    const framed = screen !== null && this.replica(view);
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(zoom, zoom);
    if (!framed) {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, area.w, area.h);
    }
    ctx.lineWidth = 1 / zoom;
    ctx.strokeStyle = "#a9c3cb";
    ctx.strokeRect(0, 0, area.w, area.h);
    if (screen) {
      ctx.beginPath();
      ctx.rect(0, 0, area.w, area.h);
      ctx.clip();
    }
    ctx.translate(0, -top);
    if (!framed) this.outline(layout);
  }
  done() {
    this.ctx.restore();
  }

  private outline(layout: Layout) {
    const { ctx, zoom } = this;
    ctx.textBaseline = "top";
    for (const [id, x, y, w, hgt] of layout.boxes) {
      if (id === "page") continue;
      const section = site.sections.includes(id);
      ctx.fillStyle = section ? "#f4fafb" : "#d9e8ec59";
      ctx.fillRect(x, y, w, hgt);
      ctx.strokeStyle = section ? "#a9c3cb" : "#cadde2";
      ctx.strokeRect(x, y, w, hgt);
    }
    // Names go on top, and only where they fit at a readable size.
    for (const [id, x, y, w, hgt] of layout.boxes) {
      const size = 11 / zoom;
      if (id === "page" || !site.names[id] || hgt < size * 1.5) continue;
      ctx.font = `600 ${size}px system-ui, sans-serif`;
      if (ctx.measureText(label(id)).width > w - 8 / zoom) continue;
      ctx.fillStyle = "#425c68";
      ctx.fillText(label(id), x + 5 / zoom, y + 4 / zoom);
    }
  }

  /** Positions the live site behind the canvas. Returns false when only the outline fits the recording. */
  private replica({ layout, screen, open, first = layout }: View): boolean {
    if (this.frameState === "off") {
      this.frameState = "loading";
      this.frame.addEventListener("load", () => {
        const doc = this.frame.contentDocument;
        if (!doc?.body) return;
        const style = doc.createElement("style");
        style.textContent = "html{scrollbar-width:none!important;scroll-behavior:auto!important}";
        doc.head.append(style);
        this.frameState = "ready";
        void doc.fonts.ready.then(() => {
          this.matched = null;
          this.invalidate();
        });
        this.invalidate();
      });
      this.frame.src = "/";
    }
    const { style } = this.frame, w = `${layout.w}px`, hgt = `${screen!.h}px`;
    if (style.width !== w) style.width = w;
    if (style.height !== hgt) style.height = hgt;
    style.transform = `translate(${this.x}px,${this.y}px) scale(${this.zoom})`;
    let shown = this.frameState === "ready";
    if (shown) {
      const win = this.frame.contentWindow!, doc = win.document;
      const entries = [...doc.querySelectorAll<HTMLDetailsElement>(`details[${site.anchorAttribute}]`)];
      const key = `${first.w}x${first.h}x${first.docH}`;
      if (this.matched?.key !== key && layout.w === first.w && screen!.h === first.h) {
        // An edited site no longer lines up with an old recording. Its own layout does.
        for (const el of entries) el.open = false;
        const height = doc.documentElement.scrollHeight;
        this.matched = { key, ok: Math.abs(height - first.docH) <= Math.max(24, first.docH * 0.02) };
      }
      for (const el of entries) {
        const want = open?.has(el.getAttribute(site.anchorAttribute)!) ?? false;
        if (el.open !== want) el.open = want;
      }
      shown = this.matched?.key !== key || this.matched.ok;
      if (shown) win.scrollTo(0, screen!.scroll);
    }
    const note = this.frameState === "ready" && !shown;
    if (this.note.hidden === note) {
      this.note.hidden = !note;
      this.note.textContent = "The site has changed since this recording, so its saved layout is shown.";
    }
    this.frame.hidden = false;
    style.visibility = shown ? "visible" : "hidden";
    return shown;
  }

  private hideReplica() {
    this.frame.hidden = true;
    this.note.hidden = true;
  }
  fit() {
    this.fitted = true;
    this.invalidate();
  }
  private scaleBy(f: number, cx = this.w / 2, cy = this.hgt / 2) {
    const next = Math.max(0.03, Math.min(12, this.zoom * f)), k = next / this.zoom;
    this.fitted = false;
    this.x = cx - (cx - this.x) * k;
    this.y = cy - (cy - this.y) * k;
    this.zoom = next;
    this.invalidate();
  }
  private pan(dx: number, dy: number) {
    this.fitted = false;
    this.x += dx;
    this.y += dy;
    this.invalidate();
  }
  private controls() {
    let from: { x: number; y: number } | null = null;
    const c = this.canvas;
    c.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.scaleBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016)), e.offsetX, e.offsetY);
    }, { passive: false });
    c.addEventListener("pointerdown", (e) => {
      from = { x: e.clientX, y: e.clientY };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener("pointermove", (e) => {
      if (from) {
        this.pan(e.clientX - from.x, e.clientY - from.y);
        from = { x: e.clientX, y: e.clientY };
        this.tip.hidden = true;
      } else this.hover(e.offsetX, e.offsetY);
    });
    for (const type of ["pointerup", "pointercancel"]) c.addEventListener(type, () => (from = null));
    c.addEventListener("pointerleave", () => (this.tip.hidden = true));
    c.addEventListener("keydown", (e) => {
      const step: Record<string, [number, number]> = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] };
      if (step[e.key]) this.pan(...step[e.key]!);
      else if (e.key === "+" || e.key === "=") this.scaleBy(1.4);
      else if (e.key === "-") this.scaleBy(1 / 1.4);
      else if (e.key === "0") this.fit();
      else return;
      e.preventDefault();
    });
  }
  private hover(px: number, py: number) {
    const top = this.view?.screen?.scroll ?? 0, wx = (px - this.x) / this.zoom, wy = (py - this.y) / this.zoom + top;
    let best: Mark | null = null, near = 14 / this.zoom;
    for (const m of this.marks) {
      const d = Math.hypot(m.x - wx, m.y - wy);
      if (d < near) [best, near] = [m, d];
    }
    this.tip.hidden = !best;
    if (!best) return;
    this.tip.textContent = best.text;
    this.tip.style.left = `${Math.min(px + 12, this.w - 220)}px`;
    this.tip.style.top = `${Math.max(4, py - 34)}px`;
  }
}

/** Text with a white edge, readable over anything. Size is in screen pixels. */
export function caption(stage: Stage, text: string, x: number, y: number, size = 11) {
  const { ctx, zoom } = stage;
  ctx.font = `600 ${size / zoom}px system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 3 / zoom;
  ctx.strokeStyle = "#ffffffe0";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = INK;
  ctx.fillText(text, x, y);
}
