// Connects the analytics engine in analytics/ to this site: its anchors, its rate
// limiter, its origins and the owner's Cloudflare Access sign-in.
import { anchorNames } from "../src/live/schema.js";
import { D1Store } from "../analytics/server/d1.ts";
import { ingest } from "../analytics/server/ingest.ts";
import { adminApi } from "../analytics/server/admin.ts";
import { authorized, headers } from "./admin.js";
import { sameOrigin } from "./room.js";
import page from "../build/insights.html";

const hub = (env) => env.INSIGHTS.get(env.INSIGHTS.idFromName("insights-v1"));
const origin = (env) => (request) => sameOrigin(request, env);
// A dashboard that misses an update catches up on its next refresh.
const later = (ctx, promise) => ctx.waitUntil(promise.catch(() => {}));

export function insights(request, env, url, ctx) {
  return ingest(request, url.pathname.slice("/api/insights/".length), {
    store: env.DB ? new D1Store(env.DB) : null,
    sameOrigin: origin(env),
    known: (id) => anchorNames.has(id),
    async allow(req) {
      // The address is only a short-lived rate-limit key. It is never stored.
      const key = "insights:" + (req.headers.get("CF-Connecting-IP") || "unknown");
      return !env.TELEMETRY_LIMIT || (await env.TELEMETRY_LIMIT.limit({ key })).success;
    },
    publish: ({ session, chunk }) => later(ctx, hub(env).publish({ ok: true, session, chunk, layouts: {} })),
    deleted: (sids) => later(ctx, hub(env).deleted(sids)),
  });
}

export async function insightsAdmin(request, env, url, ctx) {
  const fail = (status) => new Response(null, { status, headers });
  if (!(await authorized(request, env))) return fail(403);
  const path = url.pathname.slice("/admin/insights".length);
  if (path === "" || path === "/") {
    if (request.method !== "GET") return fail(405);
    const nonce = crypto.randomUUID();
    return new Response(page.replaceAll("__NONCE__", nonce), {
      headers: {
        ...headers,
        "Content-Type": "text/html; charset=UTF-8",
        "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
      },
    });
  }
  if (!path.startsWith("/api/")) return fail(404);
  const route = path.slice("/api/".length);
  try {
    if (route === "live") {
      if (!sameOrigin(request, env)) return fail(403);
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return fail(426);
      return await hub(env).fetch("https://hub.local/", { headers: { Upgrade: "websocket" } });
    }
    const res = await adminApi(request, route, url.searchParams, {
      store: new D1Store(env.DB),
      sameOrigin: origin(env),
      deleted: (sids) => later(ctx, hub(env).deleted(sids)),
    });
    for (const [name, value] of Object.entries(headers)) res.headers.set(name, value);
    return res;
  } catch {
    return fail(503);
  }
}

const days = (value, otherwise) => (/^[1-9]\d{0,3}$/.test(value ?? "") ? Number(value) : otherwise);
export async function maintainInsights(env) {
  // Summaries first, so a session about to lose its trajectory keeps its totals.
  await hub(env).process().catch(() => {});
  await new D1Store(env.DB).expire(Date.now(), {
    rawDays: days(env.INSIGHTS_RAW_DAYS, 30),
    summaryDays: days(env.INSIGHTS_SUMMARY_DAYS, 90),
  });
}
