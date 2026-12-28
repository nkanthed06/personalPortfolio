import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { buildDashboard } from "./build-insights.js";
export const base = "https://nkanthed.com";
// Only pass the owner to the temporary preview. It has no trusted Access issuer.
export const localOwner = existsSync(".dev.vars")
  ? parseEnv(readFileSync(".dev.vars", "utf8")).ACCESS_OWNER_EMAIL?.trim() || ""
  : "";

export async function runtime({ entry = "worker/index.js", bindings, ...opts } = {}) {
  await buildDashboard();
  const bundle = await build({
    entryPoints: [entry],
    loader: { ".html": "text" },
    bundle: true,
    write: false,
    format: "esm",
    target: "es2022",
    external: ["cloudflare:workers"],
  });
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      cf: false,
      modules: true,
      script: bundle.outputFiles[0].text,
      compatibilityDate: "2026-10-18",
      durableObjects: {
        ROOM: { className: "PondRoom", useSQLite: true },
        INSIGHTS: { className: "InsightsHub", useSQLite: true },
      },
      bindings: { SITE_ORIGIN: base, ACCESS_OWNER_EMAIL: localOwner, ...bindings },
      ...opts,
    }),
  );
  await mf.ready;
  return mf;
}
export async function database(mf) {
  const db = await mf.getD1Database("DB");
  for (const file of readdirSync("migrations").sort()) {
    const sql = readFileSync("migrations/" + file, "utf8").replace(/^--.*$/gm, "");
    const statements = sql.match(
      /^CREATE TRIGGER[\s\S]*?END;|^(?:PRAGMA|CREATE|ALTER|UPDATE|INSERT)[\s\S]*?;/gm,
    );
    for (const stmt of statements) await db.prepare(stmt).run();
  }
  return db;
}
