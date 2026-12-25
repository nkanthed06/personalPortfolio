import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { layout } from "./layout.js";
import { track } from "./runtime.js";

test("consent gates the client sampler, works without a socket, and can be withdrawn", async () => {
  const { dom, map } = layout(),
    win = dom.window,
    doc = win.document;
  const points = [],
    timers = new Map();
  const { outputFiles } = await build({
    entryPoints: ["src/live/analytics.js"],
    write: false,
    bundle: true,
    format: "iife",
    globalName: "api",
  });
  win.setInterval = (fn, t) => timers.set(t, fn);
  win.fetch = (_, init) => {
    points.push(JSON.parse(init.body));
    return Promise.reject(Error("offline"));
  };
  win.requestAnimationFrame = (fn) => fn();
  Object.defineProperty(doc, "hidden", { value: false });
  const telemetry = win.eval(outputFiles[0].text + ";api").analytics(map);
  assert.equal(points.length, 1);
  assert.equal(doc.querySelector("aside").hidden, false);
  const move = () => {
    const p = track();
    telemetry.move(p, p, p);
    timers.get(1500)();
    timers.get(30000)();
  };
  move();
  doc.querySelector("[data-choice=decline]").click();
  move();
  assert.equal(doc.querySelector("aside").hidden, true);
  assert.equal(win.localStorage.getItem("pond.visitor.v1"), null);
  assert.ok(points.every((m) => !m.visitor && !m.tracks.length));
  doc.querySelector("#privacy-settings").click();
  doc.querySelector("[data-choice=accept]").click();
  move();
  assert.ok(win.localStorage.getItem("pond.visitor.v1"));
  assert.equal(points.at(-1).tracks.length, 1);
  const box = map.get("projects.jobs");
  box.open = true;
  box.dispatchEvent(new win.Event("toggle"));
  doc.querySelector("[data-choice=decline]").click();
  assert.ok(points.at(-1).events.some((e) => e.kind === "open"));
  assert.equal(win.localStorage.getItem("pond.visitor.v1"), null);
  move();
  assert.equal(points.at(-1).tracks.length, 0);
  win.dispatchEvent(new win.Event("pagehide"));
  assert.ok(points.at(-1).end);
  win.close();
});
test("continuous movement is sampled at five points per second in single batches", async () => {
  const { dom, map } = layout(),
    win = dom.window,
    doc = win.document;
  const packets = [];
  win.setInterval = () => 0;
  win.fetch = (_, options) => {
    packets.push(JSON.parse(options.body));
    return Promise.resolve();
  };
  win.requestAnimationFrame = (fn) => fn();
  Object.defineProperty(doc, "hidden", { value: false });
  const { outputFiles } = await build({
    entryPoints: ["src/live/analytics.js"],
    write: false,
    bundle: true,
    format: "iife",
    globalName: "api",
  });
  const telemetry = win.eval(outputFiles[0].text + ";api").analytics(map);
  doc.querySelector("[data-choice=accept]").click();
  const now = Date.now();
  for (let i = 0; i < 2000; i += 10) {
    const { t, anchor, x, y, vx, vy, region, col, row } = track(now + i);
    telemetry.move({ anchor, x, y, t }, { vx, vy }, { region, col, row });
  }
  const writes = packets.filter((b) => b.tracks.length);
  assert.deepEqual(
    writes.map((b) => b.tracks.length),
    [5, 5],
  );
  assert.ok(writes.every((b) => b.tracks.every((s) => s.vy === -1 / win.innerWidth)));
  win.close();
});
