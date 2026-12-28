import { analytics } from "./analytics.js";
import { presence } from "./peers.js";
import "./live.css";
import { bindAnchors, grid } from "./grid.js";
import { Wakes, localPointer } from "./motion.js";

// Visit logging is paused while the site is being finished. Turning it on again
// also needs the privacy notice, which analytics() shows, and the footer button.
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
  }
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
// Keep the bottom navigation and contact links above the notice at any zoom.
const notice = document.getElementById("privacy-note");
function reserveNoticeSpace() {
  document.documentElement.style.setProperty("--notice-space", notice.offsetHeight + "px");
}
reserveNoticeSpace();
new ResizeObserver(reserveNoticeSpace).observe(notice);
const live = presence(map, wakes, invalidate, reduced);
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
