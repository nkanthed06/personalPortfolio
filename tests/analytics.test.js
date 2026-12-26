import { test } from "node:test";
import assert from "node:assert/strict";
import { runtime, database, session, submit, track } from "./runtime.js";

test("D1 collects trusted visit data independent of sockets, gates samples, and retains summaries", async (t) => {
  const mf = await runtime({ d1Databases: ["DB"] });
  t.after(() => mf.dispose());
  const db = await database(mf);
  const b = { ...session(), ip: "spoofed", city: "untrusted", network: "fake" };
  const now = Date.now(),
    first = track(now - 1500);
  assert.equal((await submit(mf, b)).status, 204);
  let v = await db.prepare("SELECT * FROM visits").first();
  assert.equal(v.city, "San Diego");
  assert.equal(v.network, "Example ISP");
  assert.equal(v.user_no, 1);
  assert.ok(!JSON.stringify(v).includes("192.0.2.13"));
  assert.ok(!JSON.stringify(v).includes("spoofed"));
  assert.equal(v.visitor_id, null);
  assert.equal(v.referrer, "https://ref.example/start");
  assert.equal(v.device, "Mobile");
  assert.equal(v.browser, "Safari");
  for (const choice of ["pending", "decline"]) {
    assert.equal((await submit(mf, { ...b, choice, tracks: [first] })).status, 400);
  }
  assert.equal((await submit(mf, { ...b, seq: 2, choice: "decline" })).status, 204);
  assert.equal(await db.prepare("SELECT COUNT(*) c FROM tracks").first("c"), 0);
  const accept = {
    ...b,
    seq: 3,
    visitor: crypto.randomUUID(),
    choice: "accept",
    tracks: Array.from({ length: 11 }, (_, i) => track(first.t + 100 * i)),
    events: [
      { kind: "view", section: "projects", t: now },
      { kind: "open", section: "projects", target: "projects.crime", t: now },
      { kind: "time", section: "projects", ms: 2400, t: now },
      { kind: "link", section: "projects", target: "projects.crime.repo", t: now },
    ],
  };
  assert.equal((await submit(mf, accept)).status, 204);
  assert.equal((await submit(mf, accept)).status, 204);
  assert.equal((await submit(mf, { ...b, choice: "decline", seq: 4, end: true })).status, 204);
  await submit(mf, { ...accept, tracks: [track()], writer: crypto.randomUUID(), seq: 5 });
  await submit(mf, { ...accept, tracks: [track()] });
  v = await db.prepare("SELECT * FROM visits").first();
  assert.ok(v.end_ms);
  assert.equal(v.consent, "decline");
  assert.equal(v.visitor_id, null);
  assert.equal(await db.prepare("SELECT COUNT(*) c FROM tracks").first("c"), 6);
  assert.equal(await db.prepare("SELECT heading FROM tracks").first("heading"), -Math.PI / 2);
  assert.equal(await db.prepare("SELECT COUNT(*) c FROM events").first("c"), 4);
  assert.equal(await db.prepare("SELECT sum(count) AS c FROM heat").first("c"), 6);
  await db
    .prepare("UPDATE visits SET start_ms=?")
    .bind(now - 91 * 86400000)
    .run();
  const worker = await mf.getWorker();
  await worker.scheduled({ cron: "17 * * * *" });
  for (const table of ["visits", "tracks", "events"])
    assert.equal(await db.prepare("SELECT COUNT(*) c FROM " + table).first("c"), 0);
  const totals = await db
    .prepare("SELECT sum(visits) AS n,sum(samples) AS s,sum(actions) AS a FROM totals")
    .first();
  assert.deepEqual([totals.n, totals.s, totals.a], [1, 6, 4]);
});

test("visitors are numbered, and only people who accept keep their number", async (t) => {
  const mf = await runtime({ d1Databases: ["DB"] });
  t.after(() => mf.dispose());
  const db = await database(mf);
  const visit = () => ({ ...session(), id: crypto.randomUUID(), writer: crypto.randomUUID(), seq: 1 });
  const number = (b) =>
    db.prepare("SELECT user_no FROM visits WHERE session_id=?").bind(b.id).first("user_no");
  const visitor = crypto.randomUUID();
  const first = visit(),
    second = visit(),
    third = visit(),
    fourth = visit();
  await submit(mf, first);
  await submit(mf, second);
  assert.deepEqual([await number(first), await number(second)], [1, 2]);
  // Accepting keeps the number this visit already has.
  await submit(mf, { ...first, seq: 2, choice: "accept", visitor });
  assert.equal(await number(first), 1);
  // The same browser returns as the same user. Someone who declined gets a new number.
  await submit(mf, { ...third, choice: "accept", visitor });
  await submit(mf, { ...fourth, choice: "decline" });
  assert.deepEqual([await number(third), await number(fourth)], [1, 3]);
  // Withdrawing consent separates the current visit from earlier ones.
  await submit(mf, { ...third, seq: 2, choice: "decline" });
  assert.deepEqual([await number(first), await number(third)], [1, 4]);
  await submit(mf, { ...third, seq: 3, choice: "decline" });
  assert.equal(await number(third), 4);
  // Expired visits never free up a number.
  await db.prepare("DELETE FROM visits").run();
  const later = visit();
  await submit(mf, later);
  assert.equal(await number(later), 5);
  const columns = (await db.prepare("SELECT name FROM pragma_table_info('visits')").all()).results;
  assert.ok(!columns.some((c) => c.name === "ip"));
});
