import test from "node:test";
import assert from "node:assert/strict";
import { layout } from "./layout.js";
import { printScreen, renderStudy } from "../src/studies/halftone.js";
import { printAt, tiger } from "../src/studies/tiger.js";
import { breaker, wave } from "../src/studies/wave.js";
import { birdMotion, branchTop, sakura } from "../src/studies/sakura.js";
import { fit, study } from "../src/studies/player.js";

test("each section has its own drawing, described for screen readers", () => {
  const { doc, dom } = layout();
  const found = ["experience", "projects", "about"].map((id) => {
    const boxes = doc.querySelectorAll("#" + id + " [data-study]");
    assert.equal(boxes.length, 1);
    assert.ok(boxes[0].querySelector("canvas[role=img]").getAttribute("aria-label"));
    return boxes[0].dataset.study;
  });
  assert.deepEqual(found, ["tiger", "wave", "sakura"]);
  dom.window.close();
});

test("drawings keep whole pixels and fit their box", () => {
  for (const dpr of [1, 1.25, 1.5, 2, 3])
    for (let width = 90; width < 420; width++) {
      const { w, h, size } = fit(width, dpr);
      assert.ok(Number.isInteger(w) && Number.isInteger(h) && w * size <= width + 0.02);
      assert.ok(Math.abs(size * dpr - Math.round(size * dpr)) < 1e-9);
      assert.ok(size <= 2);
    }
});

function launch(t, reduced = false) {
  const saved = {};
  const frames = new Map(),
    painted = [];
  let id = 0,
    see;
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const motion = Object.assign(new EventTarget(), { matches: reduced });
  const fakes = {
    document: doc,
    devicePixelRatio: 1,
    addEventListener() {},
    matchMedia: () => motion,
    requestAnimationFrame: (f) => (frames.set(++id, f), id),
    cancelAnimationFrame: (n) => frames.delete(n),
    ResizeObserver: class {
      constructor(f) {
        this.f = f;
      }
      observe() {
        this.f();
      }
    },
    IntersectionObserver: class {
      constructor(f) {
        see = (r) => f([{ isIntersecting: r > 0, intersectionRatio: r }]);
      }
      observe() {}
    },
  };
  for (const [k, v] of Object.entries(fakes)) {
    saved[k] = globalThis[k];
    globalThis[k] = v;
  }
  t.after(() => Object.assign(globalThis, saved));
  const canvas = { style: {} };
  study({ clientWidth: 300, querySelector: () => canvas }, (_, s) => painted.push(s), 6.5);
  const tick = (now) => {
    const [[n, f]] = frames;
    frames.delete(n);
    f(now);
  };
  return { frames, painted, tick, doc, motion, see: (r) => see(r) };
}

test("a drawing waits to be seen, then pauses out of view and in hidden tabs", (t) => {
  const { frames, painted, tick, doc, see } = launch(t);
  assert.equal(painted.length + frames.size, 0);
  see(0.1);
  assert.deepEqual(painted, [0]);
  assert.equal(frames.size, 0);
  see(0.5);
  tick(0);
  tick(16);
  tick(33.4);
  assert.deepEqual(painted, [0, 0.0334]);
  see(0);
  assert.equal(frames.size, 0);
  see(0.5);
  tick(90000);
  assert.equal(painted.at(-1), 0.0334);
  doc.hidden = true;
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(frames.size, 0);
});

test("reduced motion shows one still frame", (t) => {
  const { frames, painted, see, motion } = launch(t, true);
  see(1);
  assert.deepEqual(painted, [6.5]);
  assert.equal(frames.size, 0);
  motion.matches = false;
  motion.dispatchEvent(new Event("change"));
  assert.equal(frames.size, 1);
});

test("dithering writes only opaque or empty pixels", () => {
  const data = new Uint8ClampedArray(1024);
  for (let i = 0; i < 1024; i++) data[i] = (i * 67) % 256;
  printScreen({ getImageData: () => ({ data }), putImageData() {} }, 16, 16);
  for (let i = 3; i < 1024; i += 4) assert.ok(data[i] === 0 || data[i] === 255);
});

test("planted feet never slide and each wave rises, breaks and washes out", () => {
  for (const [phase, front, near] of [[0.16, false, true], [0.66, false, false], [0.39, true, true], [0.89, true, false]]) {
    let last = null;
    for (let i = 0; i <= 500; i++) {
      const [x, y, lift] = printAt(i / 250, phase, front, near);
      if (lift < 1e-10 && last) assert.ok(Math.hypot(x - last[0], y - last[1]) < 1e-9);
      last = lift < 1e-10 ? [x, y] : null;
    }
  }
  for (let i = 0; i <= 2400; i++)
    for (const { x, y, lift } of birdMotion(i / 240).feet)
      if (lift === 0) assert.ok(Math.abs(y - branchTop(x)) < 1e-8);
  assert.ok(breaker(0.36, 1).h < breaker(1.98, 1).h);
  assert.ok(breaker(4.22, 1).h < 4);
});

test("every drawing runs through a full cycle", (t) => {
  // Accepts any canvas call, so a missing helper or import fails here.
  const context = () =>
    new Proxy({ globalAlpha: 1, getImageData: () => ({ data: [] }) }, {
      get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {} })),
    });
  const saved = [globalThis.document, globalThis.Path2D];
  t.after(() => ([globalThis.document, globalThis.Path2D] = saved));
  globalThis.document = { createElement: () => ({ getContext: context }) };
  globalThis.Path2D = function () {
    return new Proxy({}, { get: () => () => {} });
  };
  const canvas = { width: 12, height: 10, getContext: context };
  for (const draw of [tiger, wave, sakura])
    for (let s = 0; s < 11; s += 0.1) renderStudy(canvas, draw, s);
});
