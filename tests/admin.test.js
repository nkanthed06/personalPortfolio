import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { JSDOM } from "jsdom";
import { localOwner } from "../scripts/local-worker.js";
import { runtime, database, base, session, submit, track } from "./runtime.js";

const email = localOwner || "owner@example.org";

test("the local owner alone cannot unlock the dashboard or API without Access", async (t) => {
  const mf = await runtime();
  t.after(() => mf.dispose());
  for (const path of ["/admin", "/admin/", "/admin/api/visits", "/admin/api/heat?section=top"]) {
    const res = await mf.dispatchFetch(base + path, {
      headers: { "Cf-Access-Authenticated-User-Email": email },
    });
    assert.equal(res.status, 403);
    assert.equal(await res.text(), "");
  }
});
test("Access issuer, audience, expiry, signature, and exact owner protect visits, replay and heat", async (t) => {
  const issuer = "https://mock-team.cloudflareaccess.com",
    aud = "demo-audience";
  const pair = await generateKeyPair("RS256"),
    foreign = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "local-key", alg: "RS256" };
  const mf = await runtime({
    bindings: {
      SITE_ORIGIN: base,
      ACCESS_TEAM_DOMAIN: new URL(issuer).hostname,
      ACCESS_AUD: aud,
      ACCESS_OWNER_EMAIL: email,
    },
    d1Databases: ["DB"],
    outboundService: async (request) => {
      assert.equal(request.url, issuer + "/cdn-cgi/access/certs");
      return Response.json({ keys: [jwk] });
    },
  });
  t.after(() => mf.dispose());
  const db = await database(mf);
  const sign = (values = {}, key = pair.privateKey) =>
    new SignJWT({
      type: "app",
      iss: issuer,
      aud,
      sub: "1234",
      email,
      exp: Math.floor(Date.now() / 1000) + 60,
      ...values,
    })
      .setProtectedHeader({ alg: "RS256", kid: "local-key" })
      .setIssuedAt()
      .sign(key);
  const authorized = await sign();
  const get = (path, token = authorized) =>
    mf.dispatchFetch(base + "/admin" + path, { headers: { "Cf-Access-Jwt-Assertion": token } });
  for (const token of [
    "invalid",
    await sign({ email: "other-" + email }),
    await sign({ iss: "https://other.example.org" }),
    await sign({ aud: "wrong" }),
    await sign({ exp: 1 }),
    await sign({}, foreign.privateKey),
  ]) {
    for (const path of ["", "/api/visits"]) assert.equal((await get(path, token)).status, 403);
  }
  const res = await get("");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("Cache-Control"), /no-store/);
  const html = await res.text();
  assert.match(html, /Cursor replay/);
  const b = {
    ...session(),
    choice: "accept",
    visitor: crypto.randomUUID(),
    ref: "<em>test</em>",
    tracks: [track(Date.now() - 420), track()],
    events: [{ kind: "view", section: "projects", t: Date.now() }],
  };
  assert.equal((await submit(mf, b)).status, 204);
  const list = await (await get("/api/visits?location=san%20diego")).json();
  assert.equal(list.total, 1);
  const v = list.visits[0];
  assert.equal(v.user_no, 1);
  assert.ok(!("ip" in v) && !("visitor_id" in v));
  assert.equal(v.city, "San Diego");
  assert.equal(v.samples, 2);
  assert.ok(!("writer" in v));
  assert.equal((await (await get("/api/visits?from=2000-01-01&to=2000-01-02")).json()).total, 0);
  assert.equal((await (await get("/api/visits?location=Nowhere")).json()).total, 0);
  assert.equal((await get("/api/visits?to=not-a-day")).status, 400);
  const replay = await (await get("/api/visits/" + v.session_id)).json();
  assert.equal(replay.tracks.length, 2);
  assert.equal(replay.events[0].section, "projects");
  for (const location of ["", "&location=California"]) {
    const heat = await (await get("/api/heat?section=projects" + location)).json();
    assert.equal(heat.cells[0].count, 2);
  }
  // Exercise the actual dashboard against this same authenticated local Worker.
  const dom = new JSDOM(html, { url: base + "/admin", runScripts: "outside-only" });
  const win = dom.window,
    doc = win.document;
  win.fetch = (path) => get(path.slice("/admin".length));
  win.ResizeObserver = class {
    observe() {}
  };
  win.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {} });
  Object.defineProperties(doc.querySelector("canvas"), {
    clientWidth: { value: 440 },
    clientHeight: { value: 280 },
  });
  win.requestAnimationFrame = () => 1;
  win.cancelAnimationFrame = () => {};
  win.eval(doc.querySelector("script").textContent);
  const until = async (condition) => {
    for (let i = 0; i < 100; i++) {
      if (condition()) return;
      await new Promise((r) => setTimeout(r, 15));
    }
    throw Error(doc.querySelector("#error").textContent || "Dashboard timed out");
  };
  await until(() => !doc.querySelector("#play").disabled);
  assert.match(doc.querySelector("#meta").textContent, /User 1/);
  assert.match(doc.querySelector(".visit strong").textContent, /^User 1$/);
  assert.doesNotMatch(doc.body.textContent, /192\.0\.2\.13|IP address/);
  assert.equal(doc.querySelector("#meta em"), null);
  doc.querySelector("#play").click();
  assert.equal(doc.querySelector("#play").textContent, "Pause");
  doc.querySelector("#section").value = "projects";
  doc.querySelector("#heat").click();
  await until(() => doc.querySelector("#elapsed").textContent === "2 samples");
  win.close();
  assert.equal(await db.prepare("SELECT count(*) AS n FROM visits").first("n"), 1);
});
