// Local-only development server. No production data, Access bypass or login is needed.
import { readFileSync, readdirSync } from "node:fs";
import { extname } from "node:path";
import { runtime, database } from "./local-worker.js";

const flag = process.argv.indexOf("--port");
const port = Number(flag < 0 ? process.env.PORT || 8787 : process.argv[flag + 1]);
const types = {
  ".js": "text/javascript; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};
const files = new Map();
for (const file of readdirSync("dist", { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  const path = (file.parentPath + "/" + file.name).replaceAll("\\", "/");
  files.set(path.substring("dist".length), path);
}
const mf = await runtime({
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
await database(mf);
console.log("Portfolio preview at " + (await mf.ready) + " · temporary local D1 · admin locked");
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await mf.dispose();
    process.exit(0);
  });
