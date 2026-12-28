import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assemble, decode, encode, STRIDE } from "../analytics/core/codec.ts";
import { kinematics, motionStats, pauses, positionAt, turn } from "../analytics/core/kinematics.ts";
import { reproject } from "../analytics/core/layout.ts";
import { LIMITS, parseBatch } from "../analytics/core/validate.ts";
import { activeSpans, repeatedClicks, summarize } from "../analytics/core/summary.ts";
import { report } from "../analytics/core/report.ts";
import { batches, visit } from "../analytics/testing/synthetic.ts";
import { label, site } from "../analytics/site.config.ts";
import { anchorNames, sections } from "../src/live/schema.js";

const { desktop, mobile } = JSON.parse(readFileSync("analytics/testing/layouts.json", "utf8"));
const at = (t, x, y, sy = 0) => ({ t, x, y, sy, a: "", u: 0, v: 0 });
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not near ${b}`);

test("delta encoding restores every sample and chunks can arrive in any order", () => {
  const v = visit({ seed: 1, layout: desktop, sections, ms: 40000 });
  const coded = encode(v.samples);
  assert.equal(coded.moves.length, v.samples.length * STRIDE);
  assert.deepEqual(decode(coded), v.samples);
  assert.ok(JSON.stringify(coded).length < JSON.stringify(v.samples).length / 3);
  const chunks = batches(v, desktop, 5);
  assert.deepEqual(assemble([...chunks].reverse()).samples, v.samples);
  assert.ok(chunks.every((b) => parseBatch(b, (id) => anchorNames.has(id)).ok));
});

test("a circle at constant speed has the expected speed, turning rate and curvature", () => {
  const r = 500,
    w = 2; // radians per second
  const circle = Array.from({ length: 100 }, (_, i) => {
    const t = i * 30,
      a = (w * t) / 1000;
    return at(t, r * Math.cos(a), r * Math.sin(a));
  });
  const m = kinematics(circle)[50];
  near(m.speed, r * w, 1);
  near(m.angularVelocity, w, 0.01);
  near(m.curvature, 1 / r, 1e-5);
  near(m.acceleration, 0, 0.01);
  near(kinematics(circle).at(-1).distance, r * w * 0.03 * 99, 1);
  near(turn(3, -3), 2 * Math.PI - 6);
});

test("acceleration, displacement, direction changes and pauses", () => {
  const ramp = [0, 1, 4, 9, 16, 25].map((k, i) => at(i * 100, k * 10, 0)); // x = 1000 t², so a = 2000 px/s²
  near(kinematics(ramp)[4].acceleration, 2000, 1e-6);
  const square = [at(0, 0, 0), at(100, 100, 0), at(200, 100, 100), at(300, 0, 100), at(400, 0, 0)];
  const s = motionStats(square);
  assert.equal(s.directionChanges, 3);
  assert.equal(s.displacement, 0);
  assert.equal(s.distance, 400);
  assert.equal(s.meanSpeed, 1000);
  const rest = [at(0, 0, 0), at(100, 80, 0), at(1100, 81, 0), at(1200, 160, 0)];
  assert.deepEqual(pauses(rest).map((p) => p.ms), [1000]);
  assert.equal(motionStats(rest).stationaryMs, 1000);
});

test("scrolling under a still pointer is not movement", () => {
  const s = motionStats([at(0, 300, 200, 0), at(100, 300, 900, 700), at(200, 300, 1600, 1400)]);
  assert.equal(s.distance, 0);
  assert.equal(s.movingMs, 0);
});

test("interpolation passes through every sample and does not drift at rest", () => {
  const path = [at(0, 0, 0), at(33, 40, 10), at(66, 90, 50), at(99, 90, 50), at(132, 60, 90)];
  for (const mode of ["linear", "spline"]) for (const p of path) near(positionAt(path, p.t, mode).x, p.x, 1e-9);
  near(positionAt(path, 49.5, "linear").x, 65);
  assert.deepEqual(positionAt(path, 80), { x: 90, y: 50, sy: 0 });
  assert.equal(positionAt(path, -1), null);
});

test("positions follow their element to another screen size", () => {
  const box = (l, id) => l.boxes.find((b) => b[0] === id),
    id = "projects.jobs.summary";
  const [, x, y, w, h] = box(desktop, id),
    [, mx, my, mw, mh] = box(mobile, id);
  const p = { x: x + w / 4, y: y + h / 2, a: id, u: 0.25, v: 0.5 };
  assert.deepEqual(reproject(p, desktop, mobile), { x: mx + mw / 4, y: my + mh / 2 });
  const loose = reproject({ x: 720, y: desktop.docH / 2, a: "", u: 0, v: 0 }, desktop, mobile);
  near(loose.x, mobile.docW / 2);
  near(loose.y, mobile.docH / 2);
});

test("validation rebuilds batches and rejects anything outside the schema", () => {
  const known = (id) => anchorNames.has(id),
    good = batches(visit({ seed: 2, layout: desktop, sections, ms: 5000 }), desktop, 3)[0];
  const parse = (change) => {
    const b = structuredClone(good);
    change(b);
    return parseBatch(b, known);
  };
  const extra = parse((b) => {
    b.ip = "192.0.2.1";
    b.events[0].text = "secret";
    b.layouts[0].layout.html = "<script>";
  });
  assert.ok(extra.ok);
  assert.doesNotMatch(JSON.stringify(extra.batch), /secret|script|192\.0/);
  const bad = {
    version: (b) => (b.v = 9),
    sid: (b) => (b.sid = "me"),
    anchor: (b) => b.dict.push("made.up"),
    nan: (b) => (b.moves[0] = null),
    stride: (b) => b.moves.push(1),
    backwards: (b) => (b.moves[7] = -5),
    future: (b) => (b.moves[7] = 9e9),
    index: (b) => (b.moves[4] = 999),
    key: (b) => b.events.push({ k: "key", t: b.now, key: "a" }),
    kind: (b) => b.events.push({ k: "text", t: b.now }),
    layout: (b) => b.events.push({ k: "layout", t: b.now, id: "0".repeat(32) }),
    path: (b) => b.events.push({ k: "page", t: b.now, path: "/x?token=1" }),
    order: (b) => b.events.push({ k: "visible", t: 0, on: true }),
    many: (b) => (b.moves = Array((LIMITS.samples + 1) * STRIDE).fill(0)),
  };
  for (const [name, change] of Object.entries(bad)) assert.equal(parse(change).ok, false, name);
  for (const junk of [null, 4, "x", [], {}]) assert.equal(parseBatch(junk).ok, false);
});

test("summaries count active time, sections, clicks and scroll depth", () => {
  const spot = { x: 10, y: 10, a: "projects.jobs.repo", u: 0.5, v: 0.5 };
  const events = [
    { k: "viewport", t: 0, w: desktop.w, h: desktop.h, dpr: 100 },
    { k: "layout", t: 0, id: "l" },
    { k: "section", t: 0, a: "top" },
    { k: "section", t: 4000, a: "projects" },
    { k: "scroll", t: 4000, y: desktop.docH - desktop.h, vel: 900 },
    { k: "active", t: 6000, on: false },
    { k: "active", t: 9000, on: true },
    ...[9100, 9300, 9500].map((t) => ({ k: "click", t, ...spot, dead: true })),
    { k: "toggle", t: 9600, a: "projects.jobs", open: true },
  ];
  assert.deepEqual(activeSpans(events, 10000), [[0, 6000], [9000, 10000]]);
  assert.equal(repeatedClicks(events).length, 3);
  const s = summarize({ samples: [], events }, 10000, new Map([["l", desktop]]));
  assert.equal(s.activeMs, 7000);
  assert.deepEqual(s.sections, { top: 4000, projects: 3000 });
  assert.equal(s.scrollDepth, 1);
  assert.equal(s.deadClicks, 3);
  assert.equal(s.lastSection, "projects");
  const r = report([s, s], site);
  assert.equal(r.conversions["GitHub clicks"], 6);
  assert.equal(r.conversions["Resume downloads"], null);
  assert.equal(r.projects[0].id, "projects.jobs");
  assert.equal(r.projects[0].opens, 2);
  assert.equal(r.sections.find((x) => x.id === "projects").exitRate, 1);
  assert.equal(r.sections.find((x) => x.id === "about").sessions, 0);
  assert.doesNotThrow(() => report([], site));
});

test("the site configuration names only anchors that exist", () => {
  const ids = [...site.sections, ...site.projects, ...Object.values(site.conversions).flat(), ...Object.keys(site.names)];
  for (const id of ids) assert.ok(anchorNames.has(id), id);
  assert.deepEqual(site.sections, sections);
  assert.equal(label("projects.jobs.repo"), "Job Tracker, repo");
});
