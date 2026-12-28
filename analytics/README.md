# Interaction analytics

Records how consenting visitors move through a page, and replays it in a private dashboard. The engine treats each pointer as a point P(t) = [x, y, t] and derives its motion.

| Folder | Contents | Depends on |
| --- | --- | --- |
| `core/` | Types, delta encoding, validation, kinematics, layout projection, summaries, reports | Nothing |
| `sdk/` | Browser recorder and `forget()` | `core/` |
| `server/` | Ingestion and read APIs, the `Store` interface, its D1 version, live hub, background work | `core/`, Cloudflare |
| `dashboard/` | Canvas engine and five views | `core/`, `site.config.ts` |
| `testing/` | Invented visitors for tests, benchmarks and the preview | `core/` |

Everything specific to this site is in `site.config.ts`, `src/live/insights.js` (consent and recorder options) and `worker/insights.js` (origins, rate limit, sign-in). To move the engine elsewhere, copy the folder and rewrite those three. For PostgreSQL or another database, implement `Store` in `server/store.ts`.

## Architecture

```
browser ── POST /api/insights/batch ──> Worker ──> D1
 (after opt-in, every 1.5 s)              │
                                          └─> InsightsHub (Durable Object) ── WebSocket ──> dashboard
hourly schedule ──> InsightsHub summarizes quiet sessions, then expired data is deleted
```

It runs on the site's existing Cloudflare Worker, so there is no server, Redis or object storage to run. The Worker validates and stores. The Durable Object relays stored batches to open dashboards and does heavier work away from visitor requests.

## Data

Tables are in `migrations/0003_insights.sql`.

| Table | One row per | Kept |
| --- | --- | --- |
| `insight_sessions` | Session: device category, start, length, page, window size, summary | 90 days |
| `insight_chunks` | Batch: encoded samples and events. `(sid, load, n)` rejects duplicates | 30 days |
| `insight_layouts` | Distinct page layout: element names and rectangles | About 31 days after last use |
| `insight_deleted` | Deleted session, so a late batch cannot restore it | 1 day |

Set `INSIGHTS_RAW_DAYS` and `INSIGHTS_SUMMARY_DAYS` in `wrangler.jsonc` to change retention. Periods count from the start of the session, and the job runs hourly.

A sample is seven integers: changes in time, x, y and scroll, then the element and the position inside it in thousandths. Absolute positions rebuild the original screen. Element positions carry the same moment to any other screen size. Velocity uses viewport coordinates, so scrolling under a still hand is not movement.

Events: `page`, `viewport`, `scroll`, `click`, `drag`, `hover`, `gesture`, `key`, `visible`, `active`, `section`, `toggle`. `core/types.ts` has their fields.

## API

| Request | Purpose | Responses |
| --- | --- | --- |
| `GET /api/insights/status` | Is recording available | 204, 503 |
| `POST /api/insights/batch` | Store a `Batch`, at most 48 KB | 204, 400 invalid, 403 origin or key, 410 deleted, 413 too large, 429, 503 |
| `POST /api/insights/forget` | Delete `{ sessions: [{ sid, key }] }` | 204, 400, 403, 429, 503 |
| `GET /admin/insights/api/sessions?from&to&live` | List sessions | |
| `GET /admin/insights/api/session/:sid` | One recording with its layouts | |
| `DELETE /admin/insights/api/session/:sid` | Delete a session | |
| `GET /admin/insights/api/summaries?from&to&after` | Summaries, 100 at a time | |
| `GET /admin/insights/api/layouts`, `/layout/:id` | Saved layouts | |
| `GET /admin/insights/api/live` | WebSocket of new batches, closed after an hour | |

Every `/admin` route verifies the Cloudflare Access token for the owner's exact email and answers 403 otherwise.

## Privacy and security

- Nothing pops up. Recording is offered by Privacy settings in the footer, and nothing is recorded or stored before Accept. The recorder is a separate file that is not even downloaded until then.
- Form fields, editable text and `[data-private]` regions are skipped. Keys come from a fixed list of twelve navigation keys. Typed characters have no representation in the schema, so the server would refuse them.
- Session IDs are random and last until the tab closes, 30 idle minutes, or 11 hours. Sessions are not linked to each other on the server.
- Each session has a second random key, stored only as a SHA-256 hash. It is needed to add to a session or delete it.
- The visitor's address is used as a short-lived rate-limit key and is never stored.
- Declining later deletes every session recorded in that browser. If the server cannot be reached, the next visit finishes the job.
- Recordings contain numbers and known element names, never page content. The dashboard writes them as text or canvas drawing under a strict Content Security Policy. Its replica is the current site in a frame, or an outline once the site has changed.
- Traffic uses HTTPS, and Cloudflare encrypts D1 at rest.

**Measured or inferred.** Everything is measured except the attention score, which blends active time (60%), hovering (25%) and clicks (15%) relative to the top section. The weights are a judgment, not a finding.

## Performance

`npm run bench`, on a cloud machine without a GPU:

| Measurement | Result | Target |
| --- | --- | --- |
| Recorder, compressed | 4.55 KB | 15 KB |
| Share of main-thread time during constant movement and scrolling | 0.24% | Minimal |
| 95th percentile frame time without / with recording | 16.8 / 16.7 ms | No change |
| Layout shift without / with recording | 0.0007 / 0.0007 | None added |
| Bytes per sample, plain JSON / encoded | 76 / 21 | |
| Validate the largest batch | 0.06 ms | |
| Summarize a 30-minute session | 8 ms | |
| Replay of 23,218 samples at 10×, draw time | 0.3 ms at the 95th percentile | 16.7 ms |
| Zooming seven paths, 26,866 points, draw time | 2.4 ms at the 95th percentile | 16.7 ms |

Draw times cover the drawing code, not the browser's own painting.

## Deploy

1. Create the database with `npx wrangler d1 create personalportfolio-analytics` and add its `database_id` to the `DB` binding in `wrangler.jsonc`.
2. Apply the tables with `npx wrangler d1 migrations apply DB --remote`.
3. In Cloudflare Access, protect `nkanthed.com/admin` and `nkanthed.com/admin/*` for your email only, on every hostname that serves the site.
4. Set the three values the Worker checks: `npx wrangler secret put ACCESS_TEAM_DOMAIN`, then `ACCESS_AUD` and `ACCESS_OWNER_EMAIL`.
5. Run `npm run check`, then `npm run build` and `npx wrangler deploy`.
6. Open the site, accept under Privacy settings in the footer, and find yourself under Live. Check that a private window without your sign-in cannot open `/admin/insights`.

GitHub Pages serves only static files. There the status check fails, so the footer link stays hidden and nothing is recorded.

## Cost

An active visitor sends about 40 batches a minute, and each writes 3 database rows. On Cloudflare's free plan (100,000 requests, and 100,000 rows written per day) the database is the limit, at roughly 275 three-minute sessions a day of constant activity, and more when people pause. Such a session takes about 50 KB, so 5 GB of storage holds far more than 30 days of them.

Expected cost for a portfolio is $0 a month. Past those limits, recording fails quietly until midnight UTC, and the Workers Paid plan starts at $5 a month. Check current numbers for [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/) and [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/).
