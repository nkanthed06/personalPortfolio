import { indexAt } from "../core/kinematics.ts";
import { label } from "../site.config.ts";
import type { SessionRow } from "../server/store.ts";
import { api, listen } from "./api.ts";
import { SessionList, nameOf, type ViewMount } from "./data.ts";
import { cursor, trail } from "./draw.ts";
import { facts, moment, speedLegend } from "./replay.ts";
import { Stage } from "./stage.ts";
import { Track } from "./track.ts";
import { button, duration, h, slider } from "./ui.ts";

/** Batches arrive about every 1.5 s. Playing this far behind keeps motion smooth. */
const DELAY = 2600, GONE = 60_000;
interface Live { track: Track; t: number; clock: number; heard: number }

export const live: ViewMount = (root, shell) => {
  const sessions = new Map<string, Live>(), loading = new Map<string, Parameters<Track["append"]>[0][number][]>();
  let chosen: string | null = null, trailMs = 2000, magnitude = 0.12, closed = false, shownAt = -Infinity;
  const info = h("div", { class: "facts" }), state = h("span", { class: "state" }, "Connecting…");
  const heading = h("h2", {}, "Live view"), sub = h("p", { class: "dim" });

  const stage = new Stage((now) => {
    if (!sessions.size) return false;
    for (const s of sessions.values())
      s.t = Math.max(s.t, Math.min(s.track.end, s.clock + (now - s.heard) - DELAY));
    const one = chosen ? sessions.get(chosen) : undefined;
    if (one) moment(stage, one.track, one.t, { mode: "spline", trailMs, magnitude });
    else {
      // Everyone together, on the tallest layout in use.
      const all = [...sessions.values()], layouts = all.map((s) => s.track.fullLayout()).filter((l) => l !== null);
      const on = layouts.sort((a, b) => b.w - a.w || b.docH - a.docH)[0];
      if (on) {
        stage.page({ layout: on, screen: null });
        for (const s of all) {
          const pts = s.track.points(on), place = (i: number) => ({ x: pts[i * 2]!, y: pts[i * 2 + 1]! });
          const at = s.track.cursorAt(s.t, "spline"), i = indexAt(s.track.samples, s.t);
          if (!at || i < 0) continue;
          const p = place(i);
          trail(stage, s.track, s.t, trailMs, place, p);
          cursor(stage, p, nameOf(s.track.session.sid));
          stage.marks.push({ ...p, text: nameOf(s.track.session.sid) });
        }
        stage.done();
      }
    }
    if (now - shownAt > 250) {
      shownAt = now;
      describe(one);
    }
    return true;
  });
  const describe = (one: Live | undefined) => {
    heading.textContent = one ? nameOf(one.track.session.sid) : "Live view";
    everyone.hidden = !one;
    if (!one) {
      info.replaceChildren(facts([["Active sessions", String(sessions.size)]]));
      return;
    }
    const { track, t } = one, section = track.sectionAt(t);
    info.replaceChildren(facts([
      ["Page", track.pageAt(t)], ["Section", section ? label(section) : "None yet"], ["Time on site", duration(t)],
      ["Clicks", String(track.of("click").filter((c) => c.t <= t).length)],
      ["Visitor", !track.visibleAt(t) ? "In another tab" : track.activeAt(t) ? "Active" : "Idle"],
    ]));
  };
  const everyone = button("Show everyone", () => pick(null), { hidden: true });
  function pick(sid: string | null) {
    chosen = sid;
    list.select(sid ? [sid] : []);
    stage.invalidate();
  }
  const list = new SessionList({ empty: "Nobody is being recorded right now.", onChange: (s) => pick([...s][0] ?? null) });
  function draw() {
    if (chosen && !sessions.has(chosen)) chosen = null;
    const rows = [...sessions.values()].map((s) => s.track.session).sort((a, b) => b.started - a.started);
    list.show(rows, (s) => `${s.page}, ${duration(s.clock)}`);
    list.select(chosen ? [chosen] : []);
    sub.textContent = `Shown about ${Math.round(DELAY / 1000)} seconds behind. Only visitors who accepted appear here.`;
    stage.message(rows.length ? null : "Nobody is being recorded right now. Open the site in another window and accept recording under Privacy settings in the footer to see yourself.");
    if (!rows.length) describe(undefined);
  }
  async function join(row: SessionRow) {
    if (sessions.has(row.sid) || loading.has(row.sid)) return;
    loading.set(row.sid, []);
    try {
      const stored = await api.session(row.sid), late = loading.get(row.sid) ?? [];
      if (closed) return;
      // Chunks that arrived during the request may already be part of the answer.
      const known = new Set(stored.chunks.map((c) => JSON.stringify(c)));
      stored.chunks.push(...late.filter((c) => !known.has(JSON.stringify(c))));
      const track = new Track(stored), t = Math.max(0, stored.session.clock - DELAY);
      sessions.set(row.sid, { track, t, clock: stored.session.clock, heard: performance.now() });
      draw();
    } catch (e) {
      if (!closed) shell.fail(e);
    } finally {
      loading.delete(row.sid);
    }
  }
  const refresh = async () => {
    try {
      const rows = await api.live();
      if (closed) return;
      const alive = new Set(rows.map((r) => r.sid));
      for (const [sid, s] of sessions) if (!alive.has(sid) && performance.now() - s.heard > 3000) sessions.delete(sid);
      await Promise.all(rows.map(join));
      draw();
    } catch (e) {
      if (!closed) shell.fail(e);
    }
  };
  const hangUp = listen((m) => {
    if (m.type === "deleted") {
      for (const sid of m.sids) sessions.delete(sid);
      return draw();
    }
    const { session, chunk } = m, known = sessions.get(session.sid);
    if (!known) {
      loading.get(session.sid)?.push(chunk);
      return void join(session);
    }
    const add = async () => {
      for (const e of chunk.events)
        if (e.k === "layout" && !known.track.layouts.has(e.id)) known.track.layouts.set(e.id, await api.layout(e.id));
      if (chunk.moves.length || chunk.events.length) known.track.append([chunk]);
      known.track.session = session;
      known.clock = session.clock;
      known.heard = performance.now();
      stage.invalidate();
      if (session.ended) setTimeout(() => {
        // A reload ends one page and continues the session on the next.
        if (sessions.get(session.sid)?.track.session.ended) {
          sessions.delete(session.sid);
          draw();
        }
      }, DELAY + 2000);
    };
    add().catch(shell.fail);
  }, (on) => {
    state.textContent = on ? "Connected" : "Reconnecting…";
    state.classList.toggle("on", on);
    if (on) void refresh();
  });
  const timer = setInterval(() => {
    for (const [sid, s] of sessions) if (performance.now() - s.heard > GONE) sessions.delete(sid);
    draw();
  }, 10_000);
  root.append(h("div", { class: "workspace" }, list.el,
    h("div", { class: "main" }, h("div", { class: "title" }, h("div", {}, heading, sub), everyone, state), stage.el,
      h("div", { class: "row" },
        slider("Trail", { min: 0, max: 8000, step: 200, value: trailMs, unit: (v) => `${v / 1000}s` }, (v) => (trailMs = v)),
        slider("Vector", { min: 0, max: 0.4, step: 0.02, value: magnitude, unit: (v) => `${v.toFixed(2)}×` }, (v) => (magnitude = v)),
        speedLegend()),
      info)));
  draw();
  return () => {
    closed = true;
    clearInterval(timer);
    hangUp();
    stage.destroy();
  };
};
