import { analytics } from "./analytics.js";
import { presence } from "./peers.js";
import { insights } from "./insights.js";
import { palette } from "./schema.js";
import "./live.css";
import { bindAnchors, grid } from "./grid.js";
import { Wakes, localPointer } from "./motion.js";

// Visitors never see each other's cursors. The room in worker/room.js refuses
// connections as well until its SHARE_CURSORS setting is "on".
const SHARE_CURSORS = import.meta.env?.VITE_SHARE_CURSORS === "on";
// The first version of visit logging, replaced by the opt-in recorder in insights.js.
// It shares the notice with it, so only one of the two can run.
const LOG_VISITS = false;

const map = bindAnchors(document),
  wakes = new Wakes();
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let tick = 0;
function invalidate() {
  if (!tick) tick = requestAnimationFrame(paint);
}
function paint(now) {
  tick = 0;
  pointer.motion.at(now);
  const moving = live.draw(now);
  const offset = reduced.matches ? null : wakes.frame(now);
  water.draw(offset);
  if (moving || offset) invalidate();
}
function reset() {
  live.rebase();
  wakes.clear();
  invalidate();
}
let stats;
try {
  if (LOG_VISITS) {
    document.getElementById("privacy-settings").hidden = false;
    stats = analytics(map);
  } else insights();
} catch {
  const note = document.getElementById("privacy-note");
  note.hidden = false;
  note.addEventListener("click", (e) => {
    if (e.target.dataset.choice) note.hidden = true;
  });
  document.getElementById("privacy-settings").addEventListener("click", () => {
    note.hidden = false;
  });
}
const alone = {
  color: palette[1],
  move() {},
  rebase() {},
  draw: () => false,
};
const live = SHARE_CURSORS ? presence(map, wakes, invalidate, reduced) : alone;
const pointer = localPointer(
  map,
  (point, screen, v, dot, now, fresh) => {
    live.move(point, fresh);
    try {
      stats?.move(point, v, dot);
    } catch {}
    if (!reduced.matches) wakes.push("self", screen, v, live.color, now);
    invalidate();
  },
  reset,
);
const water = grid(document.getElementById("water-grid"), map, invalidate, () => pointer.reset());
reduced.addEventListener("change", reset);
invalidate();
