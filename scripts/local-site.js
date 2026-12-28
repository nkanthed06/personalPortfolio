// The built site and its Worker on this computer, with a temporary database.
import { readFileSync, readdirSync } from "node:fs";
import { extname } from "node:path";
import { runtime, database } from "./local-worker.js";
import { addSamples, localAccess } from "./preview-insights.js";

const types = {
  ".js": "text/javascript; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};
export async function startSite({ port, insights = false, samples = 24 }) {
  const files = new Map();
  for (const file of readdirSync("dist", { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const path = (file.parentPath + "/" + file.name).replaceAll("\\", "/");
    files.set(path.substring("dist".length), path);
  }
  const mf = await runtime({
    ...(insights ? await localAccess() : {}),
    host: "127.0.0.1",
    port,
    d1Databases: ["DB"],
    serviceBindings: {
      ASSETS: async (request) => {
        const pathname = new URL(request.url).pathname;
        const file = files.get(pathname === "/" ? "/index.html" : pathname);
        if (!file) return new Response(null, { status: 404 });
        return new Response(readFileSync(file), {
          headers: {
            "Content-Type": types[extname(file)] || "application/octet-stream",
            "Cache-Control": "no-store",
          },
        });
      },
    },
  });
  const db = await database(mf);
  if (insights) await addSamples(db, samples);
  return { mf, db, address: String(await mf.ready) };
}
