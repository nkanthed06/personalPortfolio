import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
export const base = "https://nkanthed.com";
export async function runtime(opts = {}) {
  const bundle = await build({
    entryPoints: ["worker/index.js"],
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
      durableObjects: { ROOM: { className: "PondRoom", useSQLite: true } },
      bindings: { SITE_ORIGIN: base },
      ...opts,
    }),
  );
  await mf.ready;
  return mf;
}
export async function database(mf) {
  const db = await mf.getD1Database("DB");
  const { readFileSync } = await import("node:fs");
  const sql = readFileSync("migrations/0001_traffic.sql", "utf8").replace(/^--.*$/gm, "");
  const statements = sql.match(
    /CREATE TRIGGER[\s\S]*?END;|(?:PRAGMA|CREATE (?:TABLE|INDEX))[\s\S]*?;/g,
  );
  for (const stmt of statements) await db.prepare(stmt).run();
  return db;
}
