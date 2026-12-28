// Local preview only. Signs the owner in with a throwaway key made at startup, then
// runs the same Worker, whose own Access checks still apply. Never deployed.
import worker from "../worker/index.js";
export { PondRoom, InsightsHub } from "../worker/index.js";
export default {
  ...worker,
  fetch(request, env, ctx) {
    if (!new URL(request.url).pathname.startsWith("/admin")) return worker.fetch(request, env, ctx);
    const headers = new Headers(request.headers);
    headers.set("Cf-Access-Jwt-Assertion", env.LOCAL_TOKEN);
    return worker.fetch(new Request(request, { headers }), env, ctx);
  },
};
