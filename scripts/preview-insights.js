// Local dashboard preview: the real site and Worker, a temporary database, sample
// sessions, and an owner sign-in that exists only in this process.
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { readFileSync } from "node:fs";
import { D1Store } from "../analytics/server/d1.ts";
import { batches, random, visit } from "../analytics/testing/synthetic.ts";
import { sections } from "../src/live/schema.js";
import { base } from "./local-worker.js";

const team = "local-preview.cloudflareaccess.com",
  owner = "owner@example.org",
  aud = "local-preview";
export async function localAccess() {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "local", alg: "RS256" };
  const token = await new SignJWT({ type: "app", email: owner })
    .setProtectedHeader({ alg: "RS256", kid: "local" })
    .setIssuer("https://" + team)
    .setAudience(aud)
    .setSubject("local")
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(privateKey);
  return {
    entry: "scripts/local-admin.js",
    bindings: {
      SITE_ORIGIN: base,
      ACCESS_TEAM_DOMAIN: team,
      ACCESS_AUD: aud,
      ACCESS_OWNER_EMAIL: owner,
      LOCAL_TOKEN: token,
    },
    outboundService: () => Response.json({ keys: [jwk] }),
  };
}

export async function addSamples(db, count = 24) {
  const layouts = JSON.parse(readFileSync("analytics/testing/layouts.json", "utf8"));
  const store = new D1Store(db),
    r = random(7);
  for (let i = 0; i < count; i++) {
    const phone = i % 5 === 4,
      layout = phone ? layouts.mobile : layouts.desktop;
    const v = visit({ seed: 100 + i, layout, sections, device: phone ? "mobile" : "desktop", ms: 20000 + r() * 130000 });
    const started = Date.now() - v.end - 600000 - (i / count) * 6 * 86400000;
    for (const b of batches(v, layout, 900 + i)) await store.append(b, started + b.now);
  }
}
