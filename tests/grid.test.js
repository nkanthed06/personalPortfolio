import test from "node:test";
import assert from "node:assert/strict";
import { anchorNames } from "../src/live/schema.js";
import { capture, nearest, project, strideFor } from "../src/live/grid.js";
import { layout } from "./layout.js";

test("every anchor is unique, reachable, and recognized by the protocol", () => {
  const { map, doc } = layout();
  assert.deepEqual(new Set(map.keys()), anchorNames);
  assert.equal(doc.querySelectorAll("details").length, 10);
  for (const el of doc.querySelectorAll("details,section,h1,h2,h3,p,summary,main a,footer a"))
    assert.ok(el.dataset.liveAnchor, el.outerHTML.slice(0, 80));
  assert.equal(doc.querySelectorAll("[data-live-anchor]").length, anchorNames.size);
});
test("grid addresses are stable across sizes and density changes", () => {
  for (const [w, step] of [
    [390, 3],
    [690, 2],
    [1340, 1],
  ]) {
    assert.equal(strideFor(w), step);
    assert.deepEqual(
      nearest(
        "experience",
        { left: 4, top: -80, width: w, height: w * 2 },
        { x: 4 + w * 0.25, y: -80 + w },
      ),
      { region: "experience", col: 10, row: 12 },
    );
  }
});
test("the narrowest element follows its receiver and hides inside a collapsed entry", () => {
  const { place, map } = layout(),
    id = "experience.amazon.first",
    el = map.get(id);
  place(id, 300, 150, 500, 40);
  el.closest("details").open = true;
  const p = capture(el, 425, 170, 1);
  assert.deepEqual(p, { anchor: id, x: 0.25, y: 0.5, t: 1 });
  place(id, 20, 460, 280, 120);
  assert.deepEqual(project(map, p), { x: 90, y: 520 });
  el.closest("details").open = false;
  assert.equal(project(map, p), null);
  assert.equal(project(map, { ...p, anchor: "missing" }), null);
});
test("consent controls have no shared anchors or recorded links", () => {
  const { doc } = layout();
  assert.equal(doc.querySelectorAll("[data-private] [data-live-anchor]").length, 0);
  assert.equal(doc.querySelectorAll("#privacy-note [data-choice]").length, 2);
});
