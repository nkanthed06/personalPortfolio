import { assemble } from "../core/codec.ts";
import { summarize, type Summary } from "../core/summary.ts";
import type { SessionRow } from "../server/store.ts";
import { api, type Range } from "./api.ts";
import { Track } from "./track.ts";
import { duration, h, when } from "./ui.ts";

export interface Shell { range: () => Range; fail: (e: unknown) => void }
/** A view fills its root and returns a function that cleans up. */
export type ViewMount = (root: HTMLElement, shell: Shell) => () => void;

export const nameOf = (sid: string) => "Session " + sid.slice(0, 4).toUpperCase();
const DEVICE = { desktop: "Desktop", tablet: "Tablet", mobile: "Phone" } as const;
export const deviceName = (s: SessionRow) => DEVICE[s.device];

const tracks = new Map<string, Promise<Track>>();
/** Loads a finished session once. The dashboard keeps the last twelve. */
export function loadTrack(s: SessionRow): Promise<Track> {
  const key = `${s.sid}:${s.last}`;
  let track = tracks.get(key);
  if (!track) {
    track = api.session(s.sid).then((stored) => new Track(stored));
    track.catch(() => tracks.delete(key));
    tracks.set(key, track);
    if (tracks.size > 12) tracks.delete(tracks.keys().next().value!);
  }
  return track;
}

/** Summaries for the range. Sessions the server has not processed yet are summarized here. */
export async function loadSummaries(range: Range): Promise<{ summaries: Summary[]; rows: SessionRow[]; pending: number }> {
  const rows = await api.summaries(range), summaries: Summary[] = [];
  const missing = rows.filter((r) => !r.summary && r.session.raw).sort((a, b) => b.session.started - a.session.started);
  const now = missing.slice(0, 40);
  for (const r of rows) if (r.summary) summaries.push(r.summary);
  for (let i = 0; i < now.length; i += 6)
    summaries.push(...await Promise.all(now.slice(i, i + 6).map(async ({ session }) => {
      const s = await api.session(session.sid);
      return summarize(assemble(s.chunks), s.session.clock, new Map(Object.entries(s.layouts)));
    })));
  return { summaries, rows: rows.map((r) => r.session), pending: missing.length - now.length };
}

export interface ListOptions { multiple?: boolean; empty: string; onChange: (sids: Set<string>) => void }
export class SessionList {
  readonly el = h("div", { class: "sessions", role: "group", "aria-label": "Sessions" });
  readonly selected = new Set<string>();
  private readonly o: ListOptions;
  constructor(options: ListOptions) {
    this.o = options;
  }
  show(rows: readonly SessionRow[], detail: (s: SessionRow) => string = (s) => `${when(s.started)}, ${duration(s.clock)}`) {
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.sid;
    this.el.replaceChildren(...(rows.length ? rows.map((s) =>
      h("button", {
        type: "button", "data-sid": s.sid, "aria-pressed": String(this.selected.has(s.sid)), onclick: () => this.toggle(s.sid),
      }, h("b", {}, nameOf(s.sid)), h("span", {}, deviceName(s)), h("small", {}, detail(s)))) : [h("p", { class: "dim" }, this.o.empty)]));
    if (focus) this.el.querySelector<HTMLElement>(`[data-sid="${CSS.escape(focus)}"]`)?.focus();
  }
  select(sids: Iterable<string>) {
    this.selected.clear();
    for (const s of sids) this.selected.add(s);
    this.mark();
  }
  private toggle(sid: string) {
    if (this.o.multiple) {
      if (!this.selected.delete(sid)) this.selected.add(sid);
    } else {
      this.selected.clear();
      this.selected.add(sid);
    }
    this.mark();
    this.o.onChange(this.selected);
  }
  private mark() {
    for (const b of this.el.querySelectorAll<HTMLElement>("[data-sid]"))
      b.setAttribute("aria-pressed", String(this.selected.has(b.dataset.sid!)));
  }
}
export function legend(items: ReadonlyArray<{ color: string; text: string }>, title: string) {
  return h("div", { class: "legend" }, h("span", {}, title),
    ...items.map(({ color, text }) => {
      const swatch = h("i");
      swatch.style.background = color;
      return h("span", {}, swatch, text);
    }));
}
/** Drops results that arrive after the view closed or a newer request began. */
export function latest() {
  let n = 0;
  return { next: () => { const mine = ++n; return () => mine === n; }, cancel: () => void n++ };
}
