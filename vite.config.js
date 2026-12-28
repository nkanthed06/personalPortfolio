import { execSync } from "node:child_process";
import { defineConfig } from "vite";

// Recorded with every page layout, so a replay can tell which version it belongs to.
function buildId() {
  if (process.env.VITE_BUILD_ID) return process.env.VITE_BUILD_ID;
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "dev";
  }
}

export default defineConfig({
  // Relative asset paths, so the built site works from any folder
  // (for example a GitHub Pages project URL like /personalPortfolio/).
  base: "./",
  define: { "import.meta.env.VITE_BUILD_ID": JSON.stringify(buildId()) },
  build: {
    outDir: "dist",
    // Keep the logos and icons as separate files instead of inlining them.
    assetsInlineLimit: 0,
  },
});
