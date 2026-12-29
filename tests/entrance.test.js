import { test } from "node:test";
import assert from "node:assert/strict";
import { layout } from "./layout.js";

// Exercise the actual mesh and dithering with a small in-memory texture.
function launch(t, { reduced = false, hash = "", broken = false } = {}) {
  const { dom, doc, map, place } = layout();
  const win = dom.window;
  t.after(() => win.close());
  win.history.replaceState(null, "", "/" + hash);
  const pond = map.get("top.koi"),
    image = pond.querySelector("img"),
    canvas = doc.getElementById("koi");
  const frames = new Map();
  let token = 0,
    texture,
    resolved,
    visibility,
    last;
  let shots = 0;
  place("top", 0, 0, 220, 130);
  place("top.koi", 60, 0, 100, 100);
  Object.defineProperty(doc, "hidden", { value: false, writable: true });
  win.HTMLElement.prototype.scrollIntoView = function () {
    resolved = this.id;
  };
  win.requestAnimationFrame = (cb) => {
    frames.set(++token, cb);
    return token;
  };
  win.cancelAnimationFrame = (id) => frames.delete(id);
  win.matchMedia = () => Object.assign(new win.EventTarget(), { matches: reduced });
  win.ResizeObserver = class {
    observe() {}
  };
  win.IntersectionObserver = class {
    constructor(cb) {
      visibility = (isIntersecting) => cb([{ isIntersecting }]);
    }
    observe() {}
  };
  win.Image = function () {
    texture = doc.createElement("img");
    Object.defineProperty(texture, "naturalWidth", { value: 64 });
    Object.defineProperty(texture, "src", { value: "", writable: true });
    return texture;
  };
  const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
  win.HTMLCanvasElement.prototype.getContext = () => ({
    createImageData: pixels,
    drawImage() {},
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }),
    putImageData(frame) {
      shots++;
      last = Buffer.from(frame.data).toString("base64");
    },
  });
  const scripts = [...doc.querySelectorAll("script:not([src])")];
  win.eval(scripts.map((el) => el.textContent).join("\n"));
  texture.dispatchEvent(new win.Event(broken ? "error" : "load"));
  win.dispatchEvent(new win.Event("load"));
  function tick(time) {
    const callbacks = [...frames.values()];
    frames.clear();
    for (const cb of callbacks) cb(time);
  }
  return {
    pond,
    image,
    canvas,
    frames,
    win,
    doc,
    tick,
    resolved,
    show: (on) => visibility(on),
    shots: () => shots,
    pixels: () => last,
  };
}

test("the koi swim in, keep moving once settled, and clicks never restart the entrance", (t) => {
  const { pond, image, canvas, frames, tick, shots, pixels } = launch(t);
  assert.equal(pond.closest("button,[role=button]"), null);
  assert.ok(image.isConnected);
  assert.equal(canvas.width, 220);
  const entering = pixels();
  for (let now = 0; now <= 12000; now += 40) tick(now);
  const settled = pixels();
  assert.notEqual(settled, entering);
  assert.equal(frames.size, 1);
  image.click();
  pond.click();
  assert.equal(frames.size, 1);
  const before = shots();
  for (let now = 12040; now <= 13000; now += 40) tick(now);
  assert.ok(shots() > before);
  assert.notEqual(pixels(), settled);
});

test("the koi stop drawing while off screen or in a hidden tab", (t) => {
  const { frames, show, win, doc } = launch(t);
  assert.equal(frames.size, 1);
  show(false);
  assert.equal(frames.size, 0);
  show(true);
  assert.equal(frames.size, 1);
  doc.hidden = true;
  doc.dispatchEvent(new win.Event("visibilitychange"));
  assert.equal(frames.size, 0);
  doc.hidden = false;
  doc.dispatchEvent(new win.Event("visibilitychange"));
  assert.equal(frames.size, 1);
});

test("reduced motion draws one settled frame and never animates", (t) => {
  const { pond, frames, shots } = launch(t, { reduced: true });
  assert.ok(shots() > 0);
  pond.click();
  assert.equal(frames.size, 0);
});

test("the still image shows if the texture cannot load", (t) => {
  const { image, frames, doc } = launch(t, { broken: true });
  assert.equal(doc.documentElement.classList.contains("swimming"), false);
  assert.ok(image.isConnected);
  assert.equal(frames.size, 0);
});

test("existing section bookmarks open About and its contact links", (t) => {
  for (const hash of ["#skills", "#education", "#contact"]) {
    const { win, resolved } = launch(t, { hash });
    const doc = win.document;
    assert.equal(win.location.hash, "#about");
    assert.equal(resolved, "about");
    assert.equal(doc.querySelector(".bio,#skills,#education,#contact"), null);
    assert.deepEqual(
      [...doc.querySelectorAll("#about h3")].map((h) => h.textContent),
      ["UC San Diego"],
    );
    assert.equal(doc.querySelectorAll("#about .story").length, 1);
    assert.deepEqual(
      [...doc.querySelectorAll(".rail a")].map((a) => a.hash),
      ["#top", "#experience", "#projects", "#about"],
    );
    assert.equal(doc.querySelectorAll(".rail [aria-current]").length, 1);
    assert.deepEqual(
      [...doc.querySelectorAll("nav a")].map((a) => a.hash),
      ["#experience", "#projects", "#about"],
    );
    assert.deepEqual(
      [...doc.querySelectorAll(".contact-links a")].map((a) => a.textContent),
      ["Email", "GitHub", "LinkedIn"],
    );
    assert.equal(doc.querySelector("footer a.up").hash, "#top");
  }
});
