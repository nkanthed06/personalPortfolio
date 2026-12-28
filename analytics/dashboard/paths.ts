import { indexAt } from "../core/kinematics.ts";
import type { SessionRow } from "../server/store.ts";
import { api } from "./api.ts";
import { SessionList, latest, legend, loadTrack, nameOf, type ViewMount } from "./data.ts";
import { clickMarks, cursor, pauseMarks, trajectory, turnMarks, type ColorBy } from "./draw.ts";
import { ACCELERATION } from "./scales.ts";
import { facts, speedLegend } from "./replay.ts";
import { Stage } from "./stage.ts";
import type { Track } from "./track.ts";
import { compact, h, percent, select, slider, toggle } from "./ui.ts";

const MOST = 8;
export const paths: ViewMount = (root, shell) => {
  let tracks: Track[] = [], by: ColorBy = "speed", smooth = true, from = 0, to = 1;
  const show = { pauses: true, clicks: true, turns: false }, job = latest();
  const stage = new Stage(() => {
    const on = tracks.map((t) => t.fullLayout()).filter((l) => l !== null).sort((a, b) => b.docH - a.docH)[0];
    if (!on) return false;
    stage.page({ layout: on, screen: null });
    const alpha = tracks.length > 1 ? 0.75 : 1;
    for (const t of tracks) {
      // Each session is cut at the same fraction of its own length.
      const a = t.end * from, b = t.end * to;
      trajectory(stage, t, on, { by, from: a, to: b, smooth, alpha });
      if (show.turns) turnMarks(stage, t, on, a, b);
      if (show.pauses) pauseMarks(stage, t, on, a, b);
      if (show.clicks) clickMarks(stage, t, on, a, b);
      if (tracks.length > 1) {
        const i = indexAt(t.samples, b);
        if (i >= 0) cursor(stage, t.place(t.samples[i]!, on), nameOf(t.session.sid));
      }
    }
    stage.done();
    return false;
  });
  const info = h("div", { class: "facts" }), key = h("div", {}, speedLegend());
  const sub = h("p", { class: "dim" });
  let rows = new Map<string, SessionRow>();
  const list = new SessionList({ multiple: true, empty: "No recordings in this period.", onChange: () => void load() });
  async function load() {
    const current = job.next(), chosen = [...list.selected].slice(-MOST);
    if (chosen.length < list.selected.size) list.select(chosen);
    if (!chosen.length) {
      tracks = [];
      info.replaceChildren();
      sub.textContent = "";
      return stage.message(rows.size ? "Choose one or more sessions." : "No recordings in this period.");
    }
    try {
      const loaded = await Promise.all(chosen.map((sid) => loadTrack(rows.get(sid)!)));
      if (!current()) return;
      tracks = loaded.filter((t) => t.samples.length && t.layouts.size);
      stage.message(tracks.length ? null : "These sessions have no cursor movement. Touch devices record gestures instead.");
      const samples = tracks.reduce((n, t) => n + t.samples.length, 0), distance = tracks.reduce((n, t) => n + (t.motion.at(-1)?.distance ?? 0), 0);
      sub.textContent = tracks.length > 1 ? `${tracks.length} sessions together` : tracks[0] ? nameOf(tracks[0].session.sid) : "";
      info.replaceChildren(facts([
        ["Points", samples.toLocaleString("en-US")], ["Distance", `${compact(distance)} px`],
        ["Pauses over 0.4s", String(tracks.reduce((n, t) => n + t.pauses.length, 0))],
        ["Clicks", String(tracks.reduce((n, t) => n + t.of("click").length, 0))],
      ]));
    } catch (e) {
      if (current()) shell.fail(e);
    }
  }
  const redraw = () => stage.invalidate();
  const flip = (k: keyof typeof show) => (on: boolean) => {
    show[k] = on;
    redraw();
  };
  root.append(h("div", { class: "workspace" }, list.el,
    h("div", { class: "main" }, h("div", { class: "title" }, h("div", {}, h("h2", {}, "Cursor paths"), sub)), stage.el,
      h("div", { class: "row" },
        select("Color by", [["speed", "Speed"], ["acceleration", "Acceleration"]] as const, by, (v) => {
          by = v;
          key.replaceChildren(v === "speed" ? speedLegend() : legend(ACCELERATION.map((a) => ({ color: a.color, text: a.name })), "Acceleration"));
          redraw();
        }),
        select("Lines", [["spline", "Spline"], ["linear", "Linear"]] as const, "spline", (v) => {
          smooth = v === "spline";
          redraw();
        }),
        slider("From", { min: 0, max: 1, step: 0.01, value: 0, unit: percent }, (v) => {
          from = v;
          redraw();
        }),
        slider("To", { min: 0, max: 1, step: 0.01, value: 1, unit: percent }, (v) => {
          to = v;
          redraw();
        }),
        toggle("Pauses", true, flip("pauses")), toggle("Clicks", true, flip("clicks")), toggle("Direction changes", false, flip("turns"))),
      h("div", { class: "under" }, info, key))));
  stage.message("Loading…");
  api.sessions(shell.range()).then((all) => {
    const some = all.filter((s) => s.raw && s.layout);
    rows = new Map(some.map((s) => [s.sid, s]));
    list.select(some.filter((s) => s.device === "desktop").slice(0, 1).map((s) => s.sid));
    list.show(some);
    return load();
  }).catch(shell.fail);
  return () => {
    job.cancel();
    stage.destroy();
  };
};
