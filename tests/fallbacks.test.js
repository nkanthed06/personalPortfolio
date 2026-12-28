import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { layout } from "./layout.js";
import { runtime, submit, session, base } from "./runtime.js";

const built = await build({
  entryPoints: ["src/live/main.js"],
  write: false,
  bundle: true,
  format: "iife",
  loader: { ".css": "empty" },
  define: { "import.meta.env": '{"VITE_SHARE_CURSORS":"on"}' },
});
function windowFixture({ offline = false, reduced = false } = {}) {
  const { dom, doc, map, place } = layout(),
    win = dom.window;
  Object.defineProperty(doc, "hidden", { value: false, writable: true });
  Object.defineProperty(doc.documentElement, "clientWidth", { value: 800 });
  place("top", 0, 0, 800, 620);
  place("page", 0, 0, 800, 5000);
  place("top.title", 290, 436, 220, 80);
  const sockets = [],
    posts = [],
    sent = [],
    frames = new Map(),
    timers = new Map();
  let n = 0,
    arcs = [],
    counts = [];
  const ctx = {
    setTransform() {},
    beginPath() {},
    moveTo() {},
    clearRect() {
      arcs = [];
    },
    arc(...args) {
      arcs.push(args);
    },
    fill() {
      counts.push(arcs.length);
    },
  };
  win.HTMLCanvasElement.prototype.getContext = () => ctx;
  win.fetch = (_, opts) => {
    posts.push(JSON.parse(opts.body));
    return Promise.reject(new Error("unavailable"));
  };
  win.requestAnimationFrame = (cb) => {
    frames.set(++n, cb);
    return n;
  };
  win.cancelAnimationFrame = (id) => frames.delete(id);
  win.setTimeout = (cb, time) => {
    timers.set(++n, { cb, time });
    return n;
  };
  win.clearTimeout = (id) => timers.delete(id);
  win.setInterval = () => 0;
  win.ResizeObserver = class {
    observe() {}
  };
  win.matchMedia = () => ({ matches: reduced, addEventListener() {} });
  win.WebSocket = class {
    readyState = 1;
    bufferedAmount = 0;
    constructor() {
      if (offline) throw new Error("no room");
      sockets.push(this);
    }
    send(text) {
      sent.push(JSON.parse(text));
    }
    close() {
      this.readyState = 3;
      this.onclose?.();
    }
  };
  win.eval(built.outputFiles[0].text);
  const tick = (t = win.performance.now()) => {
    const cbs = [...frames.values()];
    frames.clear();
    for (const f of cbs) f(t);
  };
  function move(type, x, y) {
    const e = new win.MouseEvent("pointermove", { clientX: x, clientY: y, bubbles: true });
    Object.assign(e, { isPrimary: true, pointerType: type });
    map.get("top.title").dispatchEvent(e);
  }
  return {
    win,
    doc,
    frames,
    timers,
    sockets,
    posts,
    sent,
    tick,
    move,
    counts,
    get arcs() {
      return arcs;
    },
  };
}

test("touch and pen are not broadcast, and remote pointers work without moving any reduced-motion dots", () => {
  const f = windowFixture({ reduced: true });
  f.tick();
  const dots = JSON.stringify(f.arcs);
  assert.ok(f.arcs.length > 50);
  f.move("touch", 327, 470);
  f.move("pen", 308, 452);
  f.tick();
  assert.equal(f.sent.length, 0);
  const ws = f.sockets[0];
  ws.onmessage({ data: JSON.stringify({ type: "join", id: "other", color: "#165a90" }) });
  ws.onmessage({
    data: JSON.stringify({
      type: "move",
      id: "other",
      point: { anchor: "top.title", x: 0.3, y: 0.5, t: Date.now() },
    }),
  });
  f.tick();
  assert.ok(f.doc.querySelector(".live-peer:not([hidden])"));
  f.move("mouse", 320, 474);
  f.move("mouse", 456, 481);
  f.tick();
  assert.equal(JSON.stringify(f.arcs), dots);
  assert.equal(f.frames.size, 0);
  assert.deepEqual(Object.keys(f.sent[0].point).sort(), ["anchor", "t", "x", "y"]);
  assert.equal(f.sent[0].point.x, 30 / 220);
  f.win.dispatchEvent(new f.win.Event("pagehide"));
  assert.equal(ws.readyState, 3);
  assert.equal(f.doc.querySelector(".live-peer"), null);
  f.win.close();
});
test("offline room and analytics leave local motion, disclosures and navigation working", () => {
  const f = windowFixture({ offline: true });
  f.tick();
  // With no analytics backend, nothing is sent and no notice appears.
  assert.equal(f.posts.length, 0);
  assert.ok(f.doc.getElementById("privacy-note").hidden);
  assert.ok(f.doc.getElementById("privacy-settings").hidden);
  assert.ok(f.arcs.length);
  f.move("mouse", 315, 459);
  const last = f.win.Date.now();
  f.win.Date.now = () => last + 40;
  f.move("mouse", 384, 475);
  f.tick();
  assert.ok(f.arcs.some((dot) => dot[2] > 0.87));
  f.tick(f.win.performance.now() + 500);
  assert.ok(f.arcs.every((dot) => dot[2] === 0.87));
  assert.equal(f.frames.size, 0);
  const entry = f.doc.querySelector("details");
  entry.querySelector("summary").click();
  assert.ok(entry.open);
  assert.equal(f.doc.querySelectorAll("nav a").length, 3);
  assert.equal(f.doc.querySelectorAll('details a[href^="https://"]').length, 11);
  assert.ok([...f.timers.values()].some((t) => t.time >= 400));
  f.win.close();
});
test("socket backoff, reconnect, pending movement and scroll reset", () => {
  const f = windowFixture();
  f.tick();
  f.move("mouse", 335, 476);
  f.move("mouse", 350, 476);
  f.win.dispatchEvent(new f.win.Event("scroll"));
  f.tick();
  assert.equal(f.sent.length, 1);
  f.move("mouse", 350, 476);
  assert.equal(f.sent.length, 1);
  f.sockets[0].close();
  const timer = [...f.timers.values()].find((t) => t.time >= 400);
  assert.ok(timer);
  timer.cb();
  assert.equal(f.sockets.length, 2);
  f.win.close();
});
test("privacy works and telemetry fails separately when the database is missing", async (t) => {
  const mf = await runtime();
  t.after(() => mf.dispose());
  assert.equal((await submit(mf, session())).status, 503);
  assert.match(await (await mf.dispatchFetch(base + "/privacy")).text(), /only if you accept/);
});
