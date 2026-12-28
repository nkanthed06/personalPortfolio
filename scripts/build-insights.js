// Bundles the private dashboard into one HTML file that only the Worker can serve.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

let pending;
export const buildDashboard = () => (pending ??= bundle());
async function bundle() {
  const { outputFiles } = await build({
    entryPoints: ["analytics/dashboard/main.ts"],
    bundle: true,
    minify: true,
    write: false,
    format: "iife",
    target: "es2022",
  });
  const [html, css] = await Promise.all(
    ["index.html", "style.css"].map((f) => readFile("analytics/dashboard/" + f, "utf8")),
  );
  await mkdir("build", { recursive: true });
  await writeFile(
    "build/insights.html",
    html.replace("/*__STYLE__*/", () => css).replace("/*__SCRIPT__*/", () => outputFiles[0].text),
  );
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await buildDashboard();
