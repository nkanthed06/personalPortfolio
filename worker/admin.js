import { createRemoteJWKSet, jwtVerify } from "jose";
import { uuid } from "./analytics.js";
import { regions } from "../src/live/schema.js";
import page from "./admin.html";

let keySource, issuer;
export async function authorized(req, env) {
  const token = req.headers.get("Cf-Access-Jwt-Assertion");
  const domain = env.ACCESS_TEAM_DOMAIN,
    owner = env.ACCESS_OWNER_EMAIL?.trim().toLowerCase();
  if (
    !token ||
    token.length > 16384 ||
    !owner ||
    !env.ACCESS_AUD ||
    !domain ||
    !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(domain)
  )
    return false;
  try {
    const iss = "https://" + domain;
    if (!keySource || issuer !== iss) {
      keySource = createRemoteJWKSet(new URL(iss + "/cdn-cgi/access/certs"), { timeoutDuration: 4000 });
      issuer = iss;
    }
    const { payload } = await jwtVerify(token, keySource, {
      issuer: iss,
      audience: env.ACCESS_AUD,
      algorithms: ["RS256"],
      requiredClaims: ["iat", "exp", "email", "sub"],
      clockTolerance: 5,
    });
    return (
      payload.type === "app" &&
      typeof payload.email === "string" &&
      payload.email.toLowerCase() === owner
    );
  } catch {
    return false;
  }
}
export const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Robots-Tag": "noindex, nofollow",
};
const failure = (status) => new Response(null, { status, headers });
const json = (data) => Response.json(data, { headers });
const day = (d) => new Date(d).toISOString().slice(0, 10);
function filters(params) {
  const from = params.get("from") || "1970-01-01",
    to = params.get("to") || day(Date.now());
  for (const d of [from, to])
    if (!/^\d{4}-\d\d-\d\d$/.test(d) || !Number.isFinite(Date.parse(d)) || day(d) !== d) return null;
  if (to < from) return null;
  const q = (params.get("location") || "").trim().slice(0, 80);
  const clause =
    `v.start_ms>=? AND v.start_ms<?` +
    (q
      ? ` AND instr(lower(coalesce(city,'')||' '||coalesce(v.region,'')||' '||coalesce(country,'')),lower(?))>0`
      : "");
  return {
    from,
    to,
    q,
    clause,
    args: [Date.parse(from), Date.parse(to) + 86400000, ...(q ? [q] : [])],
  };
}

const fields =
  "session_id,user_no,city,region,country,network,browser,device,referrer,ref,start_ms,end_ms,last_ms,consent";
async function query(db, path, params) {
  const filter = filters(params);
  if (!filter) return failure(400);
  const { clause, args, q, from, to } = filter;
  const sql = (str, ...values) => db.prepare(str).bind(...values);
  if (path === "/admin/api/visits") {
    const offset = Number(params.get("offset") || 0);
    if (!Number.isSafeInteger(offset) || offset < 0) return failure(400);
    const [list, count] = await db.batch([
      sql(
        `SELECT ${fields},(SELECT count(*) FROM tracks t WHERE t.session_id=v.session_id) AS samples
        FROM visits v WHERE ${clause} ORDER BY v.start_ms DESC,session_id LIMIT 40 OFFSET ?`,
        ...args,
        offset,
      ),
      sql(`SELECT count(*) AS visits FROM visits v WHERE ${clause}`, ...args),
    ]);
    return json({ visits: list.results, total: count.results[0].visits });
  }
  if (path === "/admin/api/heat") {
    const region = params.get("section");
    if (!Object.hasOwn(regions, region)) return failure(400);
    const cells = q
      ? sql(
          `SELECT t.col,t.row,count(*) AS count FROM tracks t JOIN visits v USING(session_id)
        WHERE t.region=? AND ${clause} GROUP BY t.col,t.row`,
          region,
          ...args,
        )
      : sql(
          "SELECT col,row,sum(count) AS count FROM heat WHERE region=? AND day BETWEEN ? AND ? GROUP BY col,row",
          region,
          from,
          to,
        );
    return json({ cells: (await cells.all()).results });
  }
  const id = path.split("/").at(-1);
  if (path === "/admin/api/visits/" + id && uuid(id)) {
    const after = Number(params.get("after") || 0);
    if (!Number.isSafeInteger(after) || after < 0) return failure(400);
    const [points, events] = await db.batch([
      sql(
        `SELECT ts,anchor,x,y,region,col,row,vx,vy,speed,heading FROM tracks
        WHERE session_id=? AND ts>? ORDER BY ts LIMIT 2501`,
        id,
        after,
      ),
      sql(
        "SELECT ts,kind,section,target,duration_ms FROM events WHERE session_id=? AND ?=0 ORDER BY ts LIMIT 500",
        id,
        after,
      ),
    ]);
    return json({
      tracks: points.results.slice(0, 2500),
      more: points.results.length > 2500,
      events: events.results,
    });
  }
  return failure(404);
}
export async function admin(request, env, url) {
  if (!(await authorized(request, env))) return failure(403);
  if (request.method !== "GET") return failure(405);
  if (url.pathname === "/admin" || url.pathname === "/admin/") {
    const nonce = crypto.randomUUID();
    return new Response(
      page.replaceAll("__NONCE__", nonce).replace("__REGIONS__", JSON.stringify(regions)),
      {
        headers: {
          ...headers,
          "Content-Type": "text/html; charset=UTF-8",
          "Content-Security-Policy":
            "default-src 'none'; script-src 'nonce-" +
            nonce +
            "'; style-src 'nonce-" +
            nonce +
            "'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        },
      },
    );
  }
  try {
    return await query(env.DB, url.pathname, url.searchParams);
  } catch {
    return failure(503);
  }
}
