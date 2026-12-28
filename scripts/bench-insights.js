// Measures the analytics engine against its budgets. The browser part needs
// Playwright, which is not a dependency of this project, and is skipped without it.
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { gzipSync } from "node:zlib";
import { assemble, encode } from "../analytics/core/codec.ts";
import { kinematics } from "../analytics/core/kinematics.ts";
import { summarize } from "../analytics/core/summary.ts";
import { parseBatch } from "../analytics/core/validate.ts";
import { D1Store } from "../analytics/server/d1.ts";
import { batches, visit } from "../analytics/testing/synthetic.ts";
import { sections } from "../src/live/schema.js";
import { startSite } from "./local-site.js";

const { desktop } = JSON.parse(readFileSync("analytics/testing/layouts.json", "utf8"));
const out = (name, value) => console.log(name.padEnd(52), value);
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const p95 = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length * 0.95)];
const time = (fn, n = 15) =>
  median(
    Array.from({ length: n }, () => {
      const t = performance.now();
      fn();
      return performance.now() - t;
    }),
  );
const ms = (n) => n.toFixed(2) + " ms";

console.log("Size");
const assets = readdirSync("dist/assets").filter((f) => f.endsWith(".js"));
const sdk = assets.find((f) => readFileSync("dist/assets/" + f, "utf8").includes("insights.session.v1"));
out("Recorder, gzip (budget 15 KB)", (gzipSync(readFileSync("dist/assets/" + sdk)).length / 1024).toFixed(2) + " KB");

console.log("\nProcessing");
const long = visit({ seed: 1, layout: desktop, sections, ms: 30 * 60000 }),
  sent = batches(long, desktop, 1);
const biggest = sent.reduce((a, b) => (b.moves.length > a.moves.length ? b : a)),
  text = JSON.stringify(biggest);
out("Test session", `30 min, ${long.samples.length} samples, ${sent.length} batches`);
out("Bytes per sample, as JSON / delta-encoded",
  `${Math.round(JSON.stringify(long.samples).length / long.samples.length)} / ${Math.round(JSON.stringify(encode(long.samples)).length / long.samples.length)}`);
out("Parse and validate the largest batch", ms(time(() => parseBatch(JSON.parse(text)))));
out("Derive motion for the session", ms(time(() => kinematics(long.samples))));
out("Summarize the session", ms(time(() => summarize(assemble(sent), long.end, new Map([["l", desktop]])))));

const { mf, db, address } = await startSite({ port: 8791, insights: true });
try {
  let written = 0;
  const counted = {
    prepare: (q) => db.prepare(q),
    batch: async (s) => {
      const r = await db.batch(s);
      for (const x of r) written += x.meta?.rows_written ?? 0;
      return r;
    },
  };
  // Rows written by one ordinary batch, from the database's own count.
  const store = new D1Store(counted),
    start = Date.now() - long.end;
  await store.append(sent[0], start + sent[0].now);
  written = 0;
  await store.append(sent[1], start + sent[1].now);
  out("Database rows written per batch", written);
  for (const b of sent.slice(2)) await store.append(b, start + b.now);

  let chromium;
  try {
    ({ chromium } = createRequire(import.meta.url)("playwright"));
  } catch {
    console.log("\nBrowser measurements skipped: Playwright is not installed.");
  }
  if (chromium) await browser(chromium, address);
} finally {
  await mf.dispose();
}

async function browser(chromium, url) {
  const b = await chromium.launch();
  const visitPage = async (choice) => {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } }),
      p = await c.newPage();
    await p.addInitScript((choice) => {
      if (choice) localStorage.setItem("insights.choice.v1", choice);
      window.shift = 0;
      window.frames60 = [];
      new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.shift += e.value))).observe({ type: "layout-shift", buffered: true });
      let last = 0;
      requestAnimationFrame(function f(t) {
        if (last) window.frames60.push(t - last);
        last = t;
        requestAnimationFrame(f);
      });
    }, choice);
    await p.goto(url);
    await p.waitForTimeout(2500);
    return p;
  };
  const drive = async (p, length) => {
    await p.evaluate(() => (window.frames60 = []));
    const until = Date.now() + length;
    for (let a = 0; Date.now() < until; a += 0.15) {
      await p.mouse.move(700 + Math.cos(a) * 400, 450 + Math.sin(a * 1.7) * 250);
      if (Math.round(a / 0.15) % 12 === 0) await p.mouse.wheel(0, Math.sin(a / 5) * 160);
      await p.waitForTimeout(8);
    }
    return p.evaluate(() => window.frames60);
  };
  console.log("\nVisitor's page (software rendering, no GPU)");
  const asked = await visitPage(null);
  await asked.evaluate(() => document.getElementById("privacy-settings").click());
  await asked.waitForTimeout(300);
  out("Layout shift with the notice shown", (await asked.evaluate(() => window.shift)).toFixed(4));
  await asked.context().close();
  // Alternate, so drift on this machine affects both sides alike.
  const pages = { off: await visitPage("decline"), on: await visitPage("accept") },
    frames = { off: [], on: [] };
  const cdp = await pages.on.context().newCDPSession(pages.on);
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
  let own = 0,
    total = 0;
  for (let round = 0; round < 3; round++)
    for (const side of ["off", "on"]) {
      await pages[side].bringToFront();
      if (side === "on") await cdp.send("Profiler.start");
      const got = await drive(pages[side], 4000);
      frames[side].push(...got);
      if (side !== "on") continue;
      const { profile } = await cdp.send("Profiler.stop"),
        nodes = new Map(profile.nodes.map((n) => [n.id, n])),
        inside = new Set();
      const mark = (n, on) => {
        on ||= n.callFrame.url.includes(sdk);
        if (on) inside.add(n.id);
        for (const id of n.children ?? []) mark(nodes.get(id), on);
      };
      mark(profile.nodes[0], false);
      profile.samples.forEach((id, i) => {
        total += profile.timeDeltas[i];
        if (inside.has(id)) own += profile.timeDeltas[i];
      });
    }
  out("Recorder's share of main-thread time while active", ((own / total) * 100).toFixed(2) + "%");
  out("Frame time without / with recording, median", `${ms(median(frames.off))} / ${ms(median(frames.on))}`);
  out("Frame time without / with recording, 95th percentile", `${ms(p95(frames.off))} / ${ms(p95(frames.on))}`);
  const shift = (p) => p.evaluate(() => window.shift.toFixed(4));
  out("Layout shift without / with recording", `${await shift(pages.off)} / ${await shift(pages.on)}`);
  for (const p of Object.values(pages)) await p.context().close();

  console.log("\nDashboard (software rendering, no GPU)");
  const d = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  // Times the drawing callback itself, apart from the replica page behind it.
  await d.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.costs = [];
    window.requestAnimationFrame = (fn) =>
      raf((t) => {
        const a = performance.now();
        fn(t);
        window.costs.push(performance.now() - a);
      });
  });
  d.setDefaultTimeout(8000);
  await d.goto(url + "admin/insights#replay");
  await d.waitForFunction(() => document.querySelector(".primary")?.disabled === false);
  await d.locator(".sessions button", { hasText: "30m" }).first().click();
  await d.waitForTimeout(1500);
  await d.selectOption(".transport select >> nth=0", "10");
  await d.click(".primary");
  await d.waitForTimeout(500);
  await d.evaluate(() => (window.costs = []));
  await d.waitForTimeout(4000);
  const play = await d.evaluate(() => window.costs);
  out(`Replay at 10x, ${long.samples.length} samples, draw time`, `${ms(median(play))} median, ${ms(p95(play))} p95`);
  await d.click("#tab-paths");
  await d.waitForTimeout(500);
  for (let i = 0; i < 6; i++) await d.locator('.sessions button[aria-pressed="false"]').first().click();
  await d.waitForTimeout(1000);
  await d.evaluate(() => (window.costs = []));
  await d.mouse.move(900, 450);
  for (let i = 0; i < 60; i++) {
    await d.mouse.wheel(0, i < 30 ? -40 : 40);
    await d.waitForTimeout(20);
  }
  const zoom = await d.evaluate(() => window.costs);
  const points = await d.locator(".facts dd").first().textContent();
  out(`Zooming 7 paths, ${points} points, draw time`, `${ms(median(zoom))} median, ${ms(p95(zoom))} p95`);
  await b.close();
}
