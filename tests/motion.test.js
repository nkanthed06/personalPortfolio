import { test } from "node:test";
import assert from "node:assert/strict";
import { Motion, idle, Wakes } from "../src/live/motion.js";

test("headings in page axes, equal timestamp, idle and jitter", () => {
  for (const [x, y, angle] of [
    [5, 0, 0],
    [0, 5, Math.PI / 2],
    [-5, 0, Math.PI],
    [0, -5, -Math.PI / 2],
    [4, 4, Math.PI / 4],
  ]) {
    const m = new Motion(),
      at = (p) => p;
    m.sample({ x: 0, y: 0, t: 1 }, at, 0);
    const v = m.sample({ x, y, t: 51 }, at, 50);
    assert.equal(v.heading, angle);
    assert.equal(v.speed, Math.hypot(x / 0.05, y / 0.05));
    assert.equal(m.sample({ x: 999, y: 5, t: 51 }, at, 50), v);
    assert.equal(m.at(195), idle);
    m.sample({ x, y, t: 201 }, at, 200);
    assert.equal(m.sample({ x: x + 0.1, y, t: 242 }, at, 241), idle);
  }
});
test("scroll and reflow alone do not create velocity", () => {
  const m = new Motion();
  let offset = 0,
    scale = 10;
  const project = (p) => ({ x: p.x * scale, y: offset });
  m.sample({ x: 1, t: 5 }, project, 0);
  offset = 500;
  scale = 100;
  assert.equal(m.sample({ x: 1, t: 42 }, project, 37), idle);
});
test("trails follow the vector, reach farther at speed, and expire", () => {
  const w = new Wakes();
  for (const speed of [40, 920])
    w.push(speed, { x: speed, y: 90 }, { heading: Math.PI / 2, speed }, "blue", 0);
  assert.ok(w.frame(10)(40, 90).y > 0);
  assert.equal(w.frame(180)(40, 90), null);
  assert.ok(w.frame(180)(920, 90));
  assert.equal(w.frame(400), null);
});
test("fast pointer events leave a trail on 120 Hz displays", () => {
  const wakes = new Wakes();
  for (let t = 0; t <= 160; t += 8)
    wakes.push("self", { x: t, y: 40 }, { heading: 0, speed: 1000 }, "blue", t);
  const offset = wakes.frame(160);
  assert.ok(offset(0, 40)?.x > 0);
  assert.ok(offset(160, 40)?.x > offset(0, 40).x);
  assert.equal(wakes.frame(500), null);
});
