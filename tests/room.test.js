import { test } from "node:test";
import assert from "node:assert/strict";
import { runtime, socket, inbox, base } from "./runtime.js";
test("Worker and Durable Object enforce origin, project public fields only, join, move, leave", async (t) => {
  const mf = await runtime();
  t.after(() => mf.dispose());
  assert.equal((await socket(mf, "https://other.example")).status, 403);
  assert.equal((await mf.dispatchFetch(base + "/api/live", { headers: { Origin: base } })).status, 426);
  const a = inbox(await socket(mf));
  const wa = await a.read();
  const b = inbox(await socket(mf));
  const wb = await b.read();
  assert.equal(wa.type, "welcome");
  assert.equal(wb.peers[0].id, wa.id);
  assert.deepEqual(await a.read(), { type: "join", id: wb.id, color: wb.color });
  const p = { anchor: "projects.jobs.summary", x: 0.12, y: 0.7, t: Date.now() };
  a.ws.send(
    JSON.stringify({ type: "move", id: wb.id, ip: "private", point: { ...p, visitorId: "private" } }),
  );
  assert.deepEqual(await b.read(), { type: "move", id: wa.id, point: p, reset: false });
  b.ws.close(1000, "bye");
  assert.deepEqual(await a.read(), { type: "leave", id: wb.id });
  for (const bad of [{ ...p, x: -1 }, { ...p, y: 1.4 }, { ...p, anchor: "made-up" }, null]) {
    const z = inbox(await socket(mf));
    await z.read();
    await a.read();
    z.ws.send(bad ? JSON.stringify({ type: "move", point: bad }) : "x".repeat(385));
    assert.equal((await a.read()).type, "leave");
  }
  a.ws.close(1000);
});
test("room limits move rate and evicts a flooding peer", async (t) => {
  const mf = await runtime();
  t.after(() => mf.dispose());
  const a = inbox(await socket(mf)),
    b = inbox(await socket(mf));
  await a.read();
  await a.read();
  await b.read();
  const start = Date.now();
  for (let i = 0; i < 48; i++)
    b.ws.send(JSON.stringify({ type: "move", point: { anchor: "about", x: 0.8, y: 0.1, t: start + i } }));
  let count = 0;
  while ((await a.read()).type === "move") count++;
  assert.ok(count <= 30 && count > 0);
  a.ws.close(1000);
});
test("hidden peers time out server-side even with a suspended tab", async (t) => {
  const mf = await runtime();
  t.after(() => mf.dispose());
  const a = inbox(await socket(mf)),
    b = inbox(await socket(mf));
  await a.read();
  await a.read();
  await b.read();
  b.ws.send('{"type":"hidden"}');
  const left = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("hidden tab remained")), 8000);
    a.ws.addEventListener("message", (e) => {
      clearTimeout(timer);
      resolve(JSON.parse(e.data));
    });
  });
  assert.equal(left.type, "leave");
  a.ws.close(1000);
});
test("full room refuses new peers", async (t) => {
  const mf = await runtime();
  t.after(() => mf.dispose());
  const peers = [];
  for (let i = 0; i < 32; i++) peers.push(inbox(await socket(mf)));
  assert.equal((await socket(mf)).status, 503);
  for (const p of peers) p.ws.close(1000);
});
