import { sections, regionOf } from "./schema.js";
const choiceKey = "pond.choice.v1",
  visitorKey = "pond.visitor.v1";
function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {}
}
function randomId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join(
    "-",
  );
}
const notice = () => document.getElementById("privacy-note");
export function analytics(map) {
  const id = randomId(),
    writer = randomId();
  const ref = new URL(location.href).searchParams.get("ref")?.slice(0, 80) || null;
  let referrer = null;
  try {
    const r = new URL(document.referrer);
    referrer = (r.origin + r.pathname).slice(0, 320);
  } catch {}
  let choice = "pending",
    visitor = null,
    seq = 0,
    latest = null,
    lastT = 0,
    lastPost = 0;
  let active = null,
    since = 0,
    pendingFrame = 0,
    ended = false;
  const events = [],
    tracks = [];
  function send(end = false, beacon = false) {
    if (ended) return;
    try {
      const body = JSON.stringify({
        id,
        writer,
        seq: ++seq,
        ref,
        referrer,
        choice,
        visitor,
        end,
        tracks: choice === "accept" ? tracks.splice(0, 16) : [],
        events: events.splice(0, 24),
      });
      lastPost = Date.now();
      if (
        beacon &&
        navigator.sendBeacon?.("/api/analytics", new Blob([body], { type: "application/json" }))
      )
        return;
      fetch("/api/analytics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
        credentials: "same-origin",
      }).catch(() => {});
    } catch {} // Navigation, the grid and the room are independent of telemetry.
  }
  function record(e) {
    events.push({ ...e, t: Date.now() });
    if (events.length >= 20) send();
  }
  function switchSection(to, force = false) {
    if (!force && active === to) return;
    const now = performance.now();
    if (active)
      record({
        kind: "time",
        section: active,
        ms: Math.min(3600000, Math.max(0, Math.round(now - since))),
      });
    if (to && active !== to) record({ kind: "view", section: to });
    active = to;
    since = now;
  }
  function findSection() {
    pendingFrame = 0;
    if (document.hidden || ended) return;
    const line = innerHeight * 0.37;
    let best = null,
      distance = Infinity;
    for (const id of sections) {
      const r = map.get(id)?.getBoundingClientRect();
      if (!r || r.bottom < 0 || r.top > innerHeight) continue;
      const gap = Math.max(r.top - line, line - r.bottom, 0);
      if (gap < distance) {
        distance = gap;
        best = id;
      }
    }
    switchSection(best);
  }
  function schedule() {
    if (!pendingFrame) pendingFrame = requestAnimationFrame(findSection);
  }
  function setChoice(next, persist) {
    tracks.length = 0;
    latest = null;
    visitor = null;
    choice = next === "accept" || next === "decline" ? next : "pending";
    if (choice === "accept") {
      visitor = read(visitorKey);
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(visitor)) {
        visitor = randomId();
        save(visitorKey, visitor);
      }
    } else save(visitorKey, null);
    if (persist) save(choiceKey, choice);
    notice().hidden = choice !== "pending";
    send();
  }
  function sample() {
    if (choice !== "accept" || !latest || latest.t - lastT < 200) return;
    lastT = latest.t;
    tracks.push(latest);
    latest = null;
  }
  const settings = document.getElementById("privacy-settings");
  settings.addEventListener("click", () => {
    notice().hidden = false;
    notice().querySelector("button")?.focus();
  });
  notice().addEventListener("click", (e) => {
    if (!e.target.dataset.choice) return;
    setChoice(e.target.dataset.choice, true);
  });
  addEventListener("storage", (e) => {
    if (e.key === choiceKey || e.key === null) setChoice(read(choiceKey), false);
  });
  document.addEventListener(
    "toggle",
    (e) => {
      if (e.target.matches?.("details[open]")) {
        const target = e.target.dataset.liveAnchor;
        if (target) record({ kind: "open", section: regionOf(target), target });
      }
      schedule();
    },
    true,
  );
  document.addEventListener(
    "click",
    (e) => {
      const target = e.target.closest("a[data-live-anchor]")?.dataset.liveAnchor;
      if (target) record({ kind: "link", section: regionOf(target), target });
    },
    true,
  );
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  document.fonts?.ready.then(schedule);
  function suspend(end) {
    switchSection(null);
    sample();
    send(end, true);
    if (end) ended = true;
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) suspend(false);
    else {
      findSection();
      send();
    }
  });
  addEventListener("pagehide", () => suspend(true));
  addEventListener("pageshow", (e) => {
    if (e.persisted) {
      ended = false;
      findSection();
      setChoice(read(choiceKey), false);
    }
  });
  setInterval(() => {
    if (!document.hidden && !ended && Date.now() - lastPost >= 1500 && (tracks.length || events.length))
      send();
  }, 1500);
  setInterval(() => {
    if (!ended && !document.hidden) {
      switchSection(active, true);
      send();
    }
  }, 30000);
  findSection();
  setChoice(read(choiceKey), false);
  return {
    move(point, vector, dot) {
      if (choice !== "accept" || !dot || document.hidden || ended) return;
      // A common scale preserves heading without transmitting viewport dimensions.
      const scale = Math.max(1, innerWidth);
      const vx = vector.vx / scale,
        vy = vector.vy / scale;
      if (Math.max(Math.abs(vx), Math.abs(vy)) <= 200) {
        latest = { ...point, ...dot, vx, vy };
        sample();
        if (tracks.length >= 5) send();
      }
    },
  };
}
