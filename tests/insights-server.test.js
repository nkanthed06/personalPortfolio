import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { D1Store } from "../analytics/server/d1.ts";
import { batches, visit } from "../analytics/testing/synthetic.ts";
import { localAccess } from "../scripts/preview-insights.js";
import { sections } from "../src/live/schema.js";
import { base, database, inbox, runtime } from "./runtime.js";

const { desktop } = JSON.parse(readFileSync("analytics/testing/layouts.json", "utf8"));
const make = (seed, ms = 12000) => batches(visit({ seed, layout: desktop, sections, ms }), desktop, seed);
const DAY = 86400000;
async function site(t, access = true) {
  const mf = await runtime({ ...(access ? await localAccess() : {}), d1Databases: ["DB"] });
  t.after(() => mf.dispose());
  const db = await database(mf);
  const post = (route, body, headers = {}) =>
    mf.dispatchFetch(`${base}/api/insights/${route}`, {
      method: "POST",
      headers: { Origin: base, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.77", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  const admin = (path, init = {}) => mf.dispatchFetch(`${base}/admin/insights/api/${path}`, init);
  const rows = async (sql) => (await db.prepare(sql).all()).results;
  return { mf, db, post, admin, rows };
}

test("ingestion stores a session once, in order, and without any address", async (t) => {
  const { mf, post, admin, rows } = await site(t);
  assert.equal((await mf.dispatchFetch(base + "/api/insights/status")).status, 204);
  const list = make(11);
  assert.ok(list.length > 1);
  for (const b of [...list, list[0], list.at(-1)]) assert.equal((await post("batch", b)).status, 204);
  assert.equal((await rows("SELECT * FROM insight_chunks")).length, list.length);
  const [row] = await rows("SELECT * FROM insight_sessions");
  assert.equal(row.bytes, (await rows("SELECT sum(length(data)) AS n FROM insight_chunks"))[0].n);
  assert.notEqual(row.key_hash, list[0].key);
  const everything = JSON.stringify([row, await rows("SELECT * FROM insight_chunks")]);
  assert.ok(!everything.includes("192.0.2.77") && !everything.includes(list[0].key));
  const stored = await (await admin("session/" + row.sid)).json();
  assert.ok(stored.chunks.every((c, i) => !i || c.t0 >= stored.chunks[i - 1].t0));
  assert.deepEqual(Object.values(stored.layouts), [desktop]);
});

test("ingestion refuses other origins, wrong owners, bad clocks and oversized or invalid bodies", async (t) => {
  const { mf, post } = await site(t);
  const [first, second] = make(12);
  assert.equal((await post("batch", first, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await post("batch", first, { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await post("batch", "{")).status, 400);
  assert.equal((await post("batch", { ...first, v: 2 })).status, 400);
  assert.equal((await post("batch", JSON.stringify({ ...first, pad: "x".repeat(60000) }))).status, 413);
  assert.equal((await mf.dispatchFetch(base + "/api/insights/batch")).status, 405);
  assert.equal((await post("other", first)).status, 404);
  assert.equal((await post("batch", first)).status, 204);
  assert.equal((await post("batch", { ...second, key: make(13)[0].key })).status, 403);
  assert.equal((await post("batch", { ...second, now: second.now + 3600000 })).status, 400);
});

test("a visitor can delete their sessions, and a late batch cannot bring one back", async (t) => {
  const { post, rows } = await site(t);
  const mine = make(14),
    other = make(15);
  for (const b of [mine[0], other[0]]) await post("batch", b);
  const token = ({ sid, key }) => ({ sid, key });
  // The wrong key deletes nothing.
  assert.equal((await post("forget", { sessions: [{ sid: other[0].sid, key: mine[0].key }] })).status, 204);
  assert.equal((await rows("SELECT sid FROM insight_sessions")).length, 2);
  assert.equal((await post("forget", { sessions: [token(mine[0])] })).status, 204);
  assert.deepEqual(await rows("SELECT sid FROM insight_sessions"), [{ sid: other[0].sid }]);
  assert.equal((await rows("SELECT DISTINCT sid FROM insight_chunks")).length, 1);
  assert.equal((await post("batch", mine[1])).status, 410);
  assert.equal((await post("forget", { sessions: "all" })).status, 400);
});

test("the dashboard, its data and its live feed need the owner's sign-in", async (t) => {
  const { mf, post } = await site(t, false);
  await post("batch", make(16)[0]);
  for (const path of ["", "/", "/api/sessions", "/api/summaries", "/api/live", "/api/session/" + make(16)[0].sid]) {
    for (const method of ["GET", "DELETE"]) {
      const res = await mf.dispatchFetch(base + "/admin/insights" + path, { method, headers: { Origin: base } });
      assert.equal(res.status, 403, path);
      assert.equal(await res.text(), "");
    }
  }
});

test("the owner sees live batches, summaries and deletions", async (t) => {
  const { mf, post, admin, rows } = await site(t);
  const page = await mf.dispatchFetch(base + "/admin/insights");
  assert.match(page.headers.get("Content-Security-Policy"), /default-src 'none'; script-src 'nonce-/);
  assert.match(page.headers.get("Cache-Control"), /no-store/);
  assert.equal((await admin("live", { headers: { Upgrade: "websocket", Origin: "https://evil.example" } })).status, 403);
  const box = inbox(await admin("live", { headers: { Upgrade: "websocket", Origin: base } }));
  const list = make(17),
    { sid } = list[0];
  await post("batch", list[0]);
  const update = await box.read();
  assert.equal(update.type, "chunk");
  assert.equal(update.session.sid, sid);
  assert.deepEqual(update.chunk.moves, list[0].moves);
  assert.doesNotMatch(JSON.stringify(update), /key/);
  assert.deepEqual((await (await admin("sessions?live=1")).json()).map((s) => s.sid), [sid]);
  assert.equal((await admin("sessions?from=x")).status, 400);
  assert.equal((await admin("session/" + sid, { method: "DELETE" })).status, 403);
  assert.equal((await admin("session/" + sid, { method: "DELETE", headers: { Origin: base } })).status, 204);
  assert.deepEqual(await box.read(), { type: "deleted", sids: [sid] });
  assert.equal((await rows("SELECT * FROM insight_chunks")).length, 0);
  box.ws.close();
});

test("the hourly job summarizes quiet sessions, then expires paths before totals", async (t) => {
  const { mf, db, admin, rows } = await site(t);
  const store = new D1Store(db),
    now = Date.now();
  const add = async (seed, age) => {
    for (const b of make(seed)) await store.append(b, now - age * DAY + b.now);
  };
  await Promise.all([add(21, 1), add(22, 31), add(23, 91)]);
  const worker = await mf.getWorker();
  await worker.scheduled({ cron: "17 * * * *" });
  const left = await rows("SELECT sid,raw,summary FROM insight_sessions ORDER BY started DESC");
  assert.deepEqual(left.map((s) => s.raw), [1, 0]);
  assert.ok(left.every((s) => JSON.parse(s.summary).motion.distance > 0));
  assert.deepEqual((await rows("SELECT DISTINCT sid FROM insight_chunks")).map((c) => c.sid), [left[0].sid]);
  assert.equal((await (await admin("summaries")).json()).length, 2);
});

test("recording is not offered before the database has its tables", async (t) => {
  const mf = await runtime({ d1Databases: ["DB"] });
  t.after(() => mf.dispose());
  assert.equal((await mf.dispatchFetch(base + "/api/insights/status")).status, 503);
});

test("visitors cannot open the shared-cursor room", async (t) => {
  const mf = await runtime({ bindings: { SHARE_CURSORS: "off" } });
  t.after(() => mf.dispose());
  const res = await mf.dispatchFetch(base + "/api/live", { headers: { Upgrade: "websocket", Origin: base } });
  assert.equal(res.status, 404);
});
