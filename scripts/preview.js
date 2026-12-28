// Local-only development server with no production data. The dashboards stay locked
// unless --insights is given, which signs in a stand-in owner and adds samples.
import { startSite } from "./local-site.js";

const insights = process.argv.includes("--insights");
const flag = process.argv.indexOf("--port");
const port = Number(flag < 0 ? process.env.PORT || 8787 : process.argv[flag + 1]);
const { mf, address } = await startSite({ port, insights });
console.log(
  insights
    ? `Portfolio at ${address}\nDashboard at ${address}admin/insights, with 24 invented sessions`
    : `Portfolio preview at ${address} · temporary local D1 · admin locked`,
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await mf.dispose();
    process.exit(0);
  });
