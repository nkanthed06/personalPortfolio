import { admin } from "./admin.js";
import { privacy } from "./privacy.js";
import { collect, expire } from "./analytics.js";
import { upgrade } from "./room.js";
export { PondRoom } from "./room.js";
export default {
  async scheduled(_, env) {
    await expire(env.DB);
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/admin" || url.pathname.startsWith("/admin/"))
      return admin(request, env, url);
    if (url.pathname === "/privacy") return privacy();
    if (url.pathname === "/api/analytics") {
      try {
        return await collect(request, env);
      } catch {
        return new Response(null, { status: 503 });
      }
    }
    if (url.pathname === "/api/live") return upgrade(request, env);
    if (url.pathname.startsWith("/api/")) return new Response(null, { status: 404 });
    return env.ASSETS.fetch(request);
  },
};
