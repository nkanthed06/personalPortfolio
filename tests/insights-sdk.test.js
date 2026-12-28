import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { decode } from "../analytics/core/codec.ts";
import { parseBatch } from "../analytics/core/validate.ts";
import { layout } from "./layout.js";

const bundle = async (entry, name) =>
  (await build({ entryPoints: [entry], bundle: true, write: false, format: "iife", globalName: name, minify: true })).outputFiles[0].text;
const site = await bundle("src/live/insights.js", "site");
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** The page with a controllable clock, network and timers. */
function browser({ status = 204, reply = () => 204 } = {}) {
  const { dom, doc, map, place } = layout(),
    win = dom.window,
    posts = [],
    intervals = [];
  let now = Date.now();
  Object.defineProperty(doc, "hidden", { value: false });
  win.Date.now = () => now;
  Object.defineProperty(win.performance, "now", { value: () => now });
  win.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: 900, bottom: 500, width: 900, height: 500 });
  win.matchMedia = () => ({ matches: false });
  win.scrollTo = () => {};
  win.setInterval = (fn) => intervals.push(fn);
  win.AbortController = AbortController;
  // Accept the outer AbortSignal, which jsdom's own listeners do not recognize.
  const add = win.EventTarget.prototype.addEventListener;
  win.EventTarget.prototype.addEventListener = function (type, fn, o) {
    const { signal, ...rest } = typeof o === "object" && o ? o : { capture: !!o };
    add.call(this, type, fn, rest);
    signal?.addEventListener("abort", () => this.removeEventListener(type, fn, rest));
  };
  win.fetch = async (url, o = {}) => {
    if (String(url).endsWith("/status")) return { status, ok: status < 300 };
    const body = JSON.parse(o.body);
    posts.push({ url: String(url), body });
    const code = reply(posts.length);
    if (!code) throw new Error("offline");
    return { status: code, ok: code < 300 };
  };
  win.eval(site + ";window.site=site");
  const move = (el, x, y, ms = 16, type = "mouse") => {
    now += ms;
    const e = new win.MouseEvent("pointermove", { bubbles: true, clientX: x, clientY: y });
    Object.assign(e, { isPrimary: true, pointerType: type });
    el.dispatchEvent(e);
  };
  const flush = async () => {
    now += 1500;
    intervals.at(-1)?.();
    await wait(5);
  };
  const batches = () => posts.filter((p) => p.url.endsWith("/batch")).map((p) => p.body);
  return { win, doc, map, place, posts, move, flush, batches, pass: (ms) => (now += ms) };
}
const accept = async (b) => {
  await b.win.site.insights();
  b.doc.querySelector("[data-choice=accept]").click();
  await wait(5);
};

test("nothing is recorded or stored before the visitor accepts, or after they decline", async () => {
  const b = browser();
  await b.win.site.insights();
  // Nothing pops up. The footer link opens the question.
  assert.ok(b.doc.getElementById("privacy-note").hidden);
  assert.equal(b.doc.getElementById("privacy-settings").hidden, false);
  b.doc.getElementById("privacy-settings").click();
  assert.equal(b.doc.getElementById("privacy-note").hidden, false);
  b.move(b.map.get("top.title"), 50, 50);
  await b.flush();
  assert.equal(b.posts.length, 0);
  assert.equal(b.win.localStorage.length + b.win.sessionStorage.length, 0);
  b.doc.querySelector("[data-choice=decline]").click();
  await wait(5);
  b.move(b.map.get("top.title"), 90, 90);
  await b.flush();
  assert.equal(b.posts.length, 0);
  assert.ok(b.doc.getElementById("privacy-note").hidden);
  assert.equal(b.doc.getElementById("privacy-settings").hidden, false);
  b.win.close();
});

test("without a working backend nobody is asked", async () => {
  const b = browser({ status: 503 });
  await b.win.site.insights();
  assert.ok(b.doc.getElementById("privacy-settings").hidden);
  assert.ok(b.doc.getElementById("privacy-note").hidden);
  b.win.close();
});

test("movement is sampled at 30 Hz at most and still samples are dropped", async () => {
  const b = browser();
  await accept(b);
  const el = b.map.get("top.title");
  for (let i = 0; i < 100; i++) b.move(el, 100 + i * 3, 200, 10); // one second of 100 Hz movement
  for (let i = 0; i < 50; i++) b.move(el, 397, 200, 40); // two seconds at rest
  await b.flush();
  const all = b.batches();
  assert.ok(all.every((x) => parseBatch(x).ok));
  const samples = all.flatMap(decode);
  assert.ok(samples.length >= 20 && samples.length <= 31, String(samples.length));
  assert.ok(samples.every((s) => s.a === "top.title"));
  b.win.close();
});

test("form fields, editable text, private regions and typed characters are never recorded", async () => {
  const b = browser();
  await accept(b);
  await b.flush();
  const before = b.batches().length;
  const box = b.doc.createElement("div");
  box.innerHTML = '<input><textarea></textarea><p contenteditable="true"><b>text</b></p><div data-private><a>x</a></div>';
  b.map.get("about").append(box);
  const type = (el, key, extra) => el.dispatchEvent(new b.win.KeyboardEvent("keydown", { key, bubbles: true, ...extra }));
  for (const el of box.querySelectorAll("input,textarea,b,a")) {
    b.move(el, 40, 40, 50);
    el.dispatchEvent(new b.win.MouseEvent("click", { bubbles: true, detail: 1, clientX: 40, clientY: 40 }));
    for (const key of ["Tab", "Enter", "p"]) type(el, key);
  }
  for (const key of ["p", "4", "é", "Dead", "Shift", "Unidentified"]) type(b.doc.body, key);
  type(b.doc.body, "Tab", { ctrlKey: true });
  await b.flush();
  assert.equal(b.batches().length, before);
  type(b.doc.body, "ArrowDown");
  await b.flush();
  assert.deepEqual(b.batches().at(-1).events.map((e) => e.key), ["ArrowDown"]);
  b.win.close();
});

test("clicks, dead clicks, disclosures and idle time are recorded", async () => {
  const b = browser();
  await accept(b);
  const click = (el) => el.dispatchEvent(new b.win.MouseEvent("click", { bubbles: true, detail: 1, clientX: 90, clientY: 250 }));
  click(b.map.get("about.title"));
  click(b.map.get("projects.jobs.summary"));
  const entry = b.map.get("projects.jobs");
  entry.open = true;
  entry.dispatchEvent(new b.win.Event("toggle"));
  await b.flush();
  b.pass(20000);
  await b.flush();
  const events = b.batches().flatMap((x) => x.events);
  const clicks = events.filter((e) => e.k === "click");
  assert.deepEqual(clicks.map((c) => [c.a, c.dead, c.u, c.v]), [
    ["about.title", true, 0.1, 0.5],
    ["projects.jobs.summary", false, 0.1, 0.5],
  ]);
  assert.ok(events.some((e) => e.k === "toggle" && e.a === "projects.jobs" && e.open));
  assert.ok(events.some((e) => e.k === "active" && !e.on));
  b.win.close();
});

test("withdrawing consent stops recording and deletes this browser's sessions", async () => {
  const b = browser();
  await accept(b);
  await b.flush();
  const { sid, key } = b.batches()[0];
  b.doc.getElementById("privacy-settings").click();
  assert.equal(b.doc.getElementById("privacy-note").hidden, false);
  b.doc.querySelector("[data-choice=decline]").click();
  await wait(10);
  assert.deepEqual(b.posts.at(-1), { url: "/api/insights/forget", body: { sessions: [{ sid, key }] } });
  assert.match(b.doc.querySelector("#privacy-note span").textContent, /were deleted/);
  assert.equal(b.win.localStorage.getItem("insights.recorded.v1"), null);
  assert.equal(b.win.sessionStorage.length, 0);
  const n = b.posts.length;
  b.move(b.map.get("top.title"), 300, 60, 100);
  await b.flush();
  assert.equal(b.posts.length, n);
  b.win.close();
});

test("a dead backend is retried a limited number of times and leaves the page alone", async () => {
  const b = browser({ reply: () => 0 });
  const delays = [];
  b.win.setTimeout = (fn, ms = 0) => (ms > 900 ? (delays.push(ms), setTimeout(fn)) : setTimeout(fn, Math.min(ms, 1)));
  await accept(b);
  for (let i = 0; i < 20; i++) {
    b.move(b.map.get("top.title"), 100 + i * 9, 60, 60);
    await b.flush();
  }
  assert.equal(b.posts.length, 6);
  assert.ok(delays.length === 5 && delays.at(-1) > delays[0]);
  assert.equal(new Set(b.batches().map((x) => x.n)).size, 1);
  b.win.close();
});

test("the recorder stays under 15 KB compressed", async () => {
  const size = gzipSync(await bundle("analytics/sdk/index.ts", "sdk")).length;
  assert.ok(size < 15 * 1024, `${size} bytes`);
});
