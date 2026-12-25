import { test } from "node:test";
import assert from "node:assert/strict";
import { layout } from "./layout.js";

// Exercise the actual mesh and canvas fallback with a small in-memory texture.
function launch(t, { reduced = false, hash = "" } = {}) {
  const { dom, doc, map, place } = layout();
  const win = dom.window;
  t.after(() => win.close());
  win.history.replaceState(null, "", "/" + hash);
  const pond = map.get("top.koi");
  const image = pond.querySelector("img");
  const frames = new Map();
  let token = 0,
    shots = 0,
    resolved;
  place("top.koi", 60, 0, 100, 100);
  Object.defineProperty(doc.documentElement, "clientWidth", { value: 220 });
  Object.defineProperty(image, "naturalWidth", { value: 1254 });
  Object.defineProperty(image, "complete", { value: false });
  win.HTMLElement.prototype.scrollIntoView = function () {
    resolved = this.id;
  };
  win.requestAnimationFrame = (cb) => {
    frames.set(++token, cb);
    return token;
  };
  win.cancelAnimationFrame = (id) => frames.delete(id);
  win.matchMedia = () => Object.assign(new win.EventTarget(), { matches: reduced });
  win.ResizeObserver = win.IntersectionObserver = class {
    observe() {}
    disconnect() {}
  };
  const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
  win.HTMLCanvasElement.prototype.getContext = (kind) =>
    kind === "2d"
      ? {
          createImageData: pixels,
          drawImage() {},
          getImageData: (_x, _y, w, h) => pixels(w, h),
          putImageData() {
            shots++;
          },
        }
      : null;
  const scripts = [...doc.querySelectorAll("script:not([src])")];
  win.eval(scripts.map((el) => el.textContent).join("\n"));
  image.dispatchEvent(new win.Event("load"));
  win.dispatchEvent(new win.Event("load"));
  function tick(time) {
    const callbacks = [...frames.values()];
    frames.clear();
    for (const cb of callbacks) cb(time);
  }
  return { pond, image, frames, win, tick, resolved, shots: () => shots };
}

test("a fresh launch swims once and clicks never skip or restart the entrance", (t) => {
  const { pond, image, frames, win, tick, shots } = launch(t);
  assert.equal(pond.closest("button,[role=button]"), null);
  const layer = pond.querySelector("canvas");
  assert.ok(layer);
  assert.equal(layer.width, 220);
  tick(0);
  image.click();
  pond.click();
  tick(2100);
  assert.equal(pond.querySelector("canvas"), layer);
  assert.equal(shots(), 3);
  tick(5200);
  assert.equal(pond.querySelector("canvas"), null);
  assert.ok(image.isConnected);
  image.dispatchEvent(new win.Event("load"));
  image.click();
  pond.click();
  win.history.replaceState(null, "", "/#top");
  for (const type of ["scroll", "hashchange", "resize", "pageshow"])
    win.dispatchEvent(new win.Event(type));
  assert.equal(frames.size, 0);
  assert.equal(shots(), 3);
  assert.equal(pond.querySelector("canvas"), null);
});

test("reduced motion and restored sections keep the still image", (t) => {
  for (const options of [{ reduced: true }, { hash: "#projects" }, { hash: "#about" }]) {
    const { pond, image, frames } = launch(t, options);
    assert.ok(image.isConnected);
    pond.click();
    assert.equal(pond.querySelector("canvas"), null);
    assert.equal(frames.size, 0);
  }
});

test("existing section bookmarks open the one About paragraph and contact links", (t) => {
  for (const hash of ["#skills", "#education", "#contact"]) {
    const { win, resolved, frames } = launch(t, { hash });
    const doc = win.document;
    assert.equal(win.location.hash, "#about");
    assert.equal(resolved, "about");
    assert.equal(frames.size, 0);
    assert.equal(doc.querySelector(".bio,#skills,#education,#contact"), null);
    assert.equal(doc.querySelectorAll("#about p").length, 1);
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
