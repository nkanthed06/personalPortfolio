import type { Interpolation } from "../core/kinematics.ts";
import { indexAt } from "../core/kinematics.ts";
import { label } from "../site.config.ts";
import { api } from "./api.ts";
import { SessionList, latest, legend, loadTrack, nameOf, deviceName, type ViewMount } from "./data.ts";
import { cursor, ripples, trail, vector } from "./draw.ts";
import { SPEED } from "./scales.ts";
import { Stage } from "./stage.ts";
import type { Track } from "./track.ts";
import { button, clock, duration, h, select, slider, when } from "./ui.ts";

export const speedLegend = () => legend(
  SPEED.map((s, i) => ({ color: s.color, text: i === SPEED.length - 1 ? `${s.from}+` : `${s.from}–${SPEED[i + 1]!.from}` })), "Speed, px/s");

/** One moment of one session, drawn the same way in Replay and Live. */
export function moment(stage: Stage, track: Track, t: number, o: { mode: Interpolation; trailMs: number; magnitude: number; name?: string }): boolean {
  const layout = track.layoutAt(t);
  if (!layout) return false;
  const scroll = track.scrollAt(t), view = track.viewportAt(t);
  stage.page({ layout, screen: { scroll, ...view }, open: track.openAt(t), first: track.firstLayout() ?? layout });
  const at = track.cursorAt(t, o.mode);
  if (at) {
    // Positions are kept relative to the page, so a trail scrolls away with it.
    trail(stage, track, t, o.trailMs, (i) => track.samples[i]!, at);
    ripples(stage, track, t, (c) => c);
    vector(stage, track, t, at, o.magnitude);
    cursor(stage, at, o.name);
  } else ripples(stage, track, t, (c) => c);
  stage.done();
  return true;
}
export const facts = (items: Array<[string, string]>) =>
  h("dl", {}, ...items.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));

export const replay: ViewMount = (root, shell) => {
  let track: Track | null = null, t = 0, playing = false, rate = 1, mode: Interpolation = "spline", trailMs = 1200, magnitude = 0.12;
  let shownAt = -Infinity;
  const job = latest(), info = h("div", { class: "facts" });
  const stage = new Stage((now, dt) => {
    if (!track) return false;
    if (playing) {
      t += dt * rate;
      if (t >= track.end) {
        t = track.end;
        play(false);
      }
    }
    if (!moment(stage, track, t, { mode, trailMs, magnitude })) stage.message("This session closed before its page layout was saved.");
    seek.value = String(t);
    // Text ten times a second is plenty, and keeps the frame budget for drawing.
    if (!playing || now - shownAt > 100) {
      shownAt = now;
      describe();
    }
    return playing;
  });
  const describe = () => {
    if (!track) return;
    time.textContent = `${clock(t)} / ${clock(track.end)}`;
    seek.setAttribute("aria-valuetext", `${clock(t)} of ${clock(track.end)}`);
    const m = track.motion[indexAt(track.samples, t) + 1], section = track.sectionAt(t);
    const near = m && m.t - t < 250;
    info.replaceChildren(facts([
      ["Page", track.pageAt(t)], ["Section", section ? label(section) : "None yet"],
      ["Speed", near && m.heading !== null ? `${Math.round(m.speed)} px/s` : "At rest"],
      ["Distance", `${Math.round(track.motion[indexAt(track.samples, t)]?.distance ?? 0).toLocaleString("en-US")} px`],
      ["Visitor", !track.visibleAt(t) ? "In another tab" : track.activeAt(t) ? "Active" : "Idle"],
    ]));
  };
  const seek = h("input", { type: "range", min: "0", step: "10", class: "seek", "aria-label": "Position", disabled: true, oninput: () => go(Number(seek.value)) });
  const ticks = h("canvas", { class: "ticks", "aria-hidden": "true" });
  const time = h("output", {}, "0:00 / 0:00");
  const playButton = button("Play", () => {
    if (track && !playing && t >= track.end) t = 0;
    play(!playing);
  }, { class: "primary", disabled: true });
  const restart = button("Restart", () => go(0), { disabled: true });
  const remove = button("Delete session", async () => {
    if (!track || !confirm(`Delete ${nameOf(track.session.sid)} for good?`)) return;
    try {
      await api.remove(track.session.sid);
      track = null;
      await refresh();
    } catch (e) {
      shell.fail(e);
    }
  }, { class: "quiet", hidden: true });
  function play(on: boolean) {
    playing = on;
    playButton.textContent = on ? "Pause" : "Play";
    stage.invalidate();
  }
  function go(to: number) {
    t = to;
    stage.invalidate();
  }
  /** Marks clicks and page or section changes above the slider, and shades idle time. */
  function drawTicks() {
    const ctx = ticks.getContext("2d")!, w = (ticks.width = ticks.clientWidth * devicePixelRatio), height = (ticks.height = 14 * devicePixelRatio);
    if (!track) return;
    const x = (at: number) => (at / Math.max(1, track!.end)) * w;
    let since: number | null = null;
    ctx.fillStyle = "#d3e2e7";
    for (const e of track.events) {
      const away = (e.k === "active" || e.k === "visible") && !e.on, back = (e.k === "active" || e.k === "visible") && e.on;
      if (away) since ??= e.t;
      if (back && since !== null) {
        ctx.fillRect(x(since), 0, x(e.t) - x(since), height);
        since = null;
      }
    }
    if (since !== null) ctx.fillRect(x(since), 0, w - x(since), height);
    for (const e of track.events) {
      if (e.k !== "click" && e.k !== "section" && e.k !== "page") continue;
      ctx.fillStyle = e.k === "click" ? "#c94a10" : "#5d7682";
      ctx.fillRect(x(e.t), e.k === "click" ? 0 : height / 2, 2 * devicePixelRatio, e.k === "click" ? height : height / 2);
    }
  }
  const list = new SessionList({ empty: "No recordings in this period.", onChange: (s) => void open([...s][0]!) });
  let rows = new Map<string, Awaited<ReturnType<typeof api.sessions>>[number]>();
  async function open(sid: string) {
    const current = job.next(), row = rows.get(sid);
    play(false);
    if (!row) return;
    list.select([sid]);
    stage.message("Loading the recording…");
    track = null;
    try {
      const loaded = await loadTrack(row);
      if (!current()) return;
      stage.message(null);
      track = loaded;
      seek.max = String(track.end);
      go(0);
      heading.textContent = nameOf(sid);
      sub.textContent = `${deviceName(row)}, ${row.w} × ${row.h}, ${when(row.started)}, ${duration(track.end)}`;
      for (const el of [seek, playButton, restart]) el.disabled = false;
      remove.hidden = false;
      drawTicks();
    } catch (e) {
      if (current()) {
        stage.message("The recording could not be loaded.");
        shell.fail(e);
      }
    }
  }
  async function refresh() {
    const current = job.next();
    try {
      const all = (await api.sessions(shell.range())).filter((s) => s.raw && s.layout);
      if (!current()) return;
      rows = new Map(all.map((s) => [s.sid, s]));
      list.show(all);
      if (all[0]) await open(all[0].sid);
      else {
        heading.textContent = "Session replay";
        sub.textContent = "";
        info.replaceChildren();
        remove.hidden = true;
        for (const el of [seek, playButton, restart]) el.disabled = true;
        stage.message("No recordings in this period.");
      }
    } catch (e) {
      shell.fail(e);
    }
  }
  const heading = h("h2", {}, "Session replay"), sub = h("p", { class: "dim" });
  const controls = h("div", { class: "transport" },
    h("div", { class: "timeline" }, ticks, seek),
    h("div", { class: "row" }, playButton, restart, time,
      select("Speed", (["0.25", "0.5", "1", "2", "5", "10"] as const).map((v) => [v, v + "×"] as const), "1", (v) => (rate = Number(v))),
      select("Motion", [["spline", "Spline"], ["linear", "Linear"]] as const, mode, (v) => {
        mode = v;
        stage.invalidate();
      }),
      slider("Trail", { min: 0, max: 6000, step: 200, value: trailMs, unit: (v) => `${v / 1000}s` }, (v) => {
        trailMs = v;
        stage.invalidate();
      }),
      slider("Vector", { min: 0, max: 0.4, step: 0.02, value: magnitude, unit: (v) => `${v.toFixed(2)}×` }, (v) => {
        magnitude = v;
        stage.invalidate();
      })));
  const resize = new ResizeObserver(drawTicks);
  resize.observe(ticks);
  root.append(h("div", { class: "workspace" }, list.el,
    h("div", { class: "main" }, h("div", { class: "title" }, h("div", {}, heading, sub), remove), stage.el, controls,
      h("div", { class: "under" }, info, h("div", {}, speedLegend(),
        h("p", { class: "dim small" }, "Above the slider, tall marks are clicks, short marks are new sections, and shaded parts are idle time."))))));
  void refresh();
  return () => {
    job.cancel();
    playing = false;
    resize.disconnect();
    stage.destroy();
  };
};
