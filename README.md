# Nirav Kanthed · Personal portfolio

The dithered koi, navigation and content live in `index.html`. The koi texture, still image and Shippori Mincho font are in `public/`. Vite bundles the vanilla JavaScript and CSS in `src/live/` and the three motion studies in `src/studies/`. The old wireframe modules are retained for reference and excluded from the build.

## Run locally

Use Node.js 22.19+ or 24 and npm. From the project directory run

```sh
npm ci
npm run dev
```

Open [the local portfolio](http://127.0.0.1:8787). The preview uses a real local Worker, WebSockets, a Durable Object and a temporary D1 database through Miniflare. It uses loopback only and discards data on exit. Restart after editing. Run `npm run dev -- --port 8800` to select a different port.

The preview reads the owner's email from the gitignored `.dev.vars` file. It returns HTTP 403 on `/admin` and all its API routes because it has no trusted Access issuer or audience. The admin tests use a simulated issuer and the configured owner, falling back to a test email in a clean checkout.

| Command | Purpose |
| --- | --- |
| `npm test` | Run layout, movement, WebSocket, consent, database, access and fallback tests |
| `npm run check` | Run tests, build the site and validate the Worker with a local Wrangler dry run |
| `npm run dev:wrangler` | Build, apply local migrations, and run Wrangler locally with persistent development storage |
| `npm run dev:insights` | Run the preview with the analytics dashboard unlocked and 24 invented sessions |
| `npm run bench` | Measure the analytics engine against its budgets |
| `npm run types` | Type-check the TypeScript in `analytics/` |
| `npm run dev:ui` | Run Vite alone for layout work, without Worker endpoints |
| `npm run build` | Write public assets to `dist/` |

## Check the experience

Open the homepage at the top. The two koi swim in, settle into a circle and keep swimming gently in place. Move the mouse over a fish to scatter it into pixels, and click to send out a ripple. On wide windows each scroll moves one screen, and one entry per list is open at a time. Scroll to About, follow Back to top, and check that the entrance does not repeat. A fresh load of the homepage plays it again. Direct links to lower sections skip the entrance, and reduced motion shows one still frame. The animation pauses while the first screen is out of view. Bookmarks for `#skills`, `#education` and `#contact` now land on `#about`.

Each lower section has a drawing beside its heading: the tiger climbing roses in Experience, the wave at Fuji in Projects and the white-eye in blossom in About. Each one starts when it comes into view and pauses when it leaves. The tiger climbs once, then breathes and swishes its tail. The other two loop every ten seconds. Reduced motion shows a still frame. On a wide window each section fills one screen, with the rows sharing its height.

1. Move slowly and quickly in different directions. Dots follow the motion and settle on idle. With reduced motion, dots stay still.
2. Run `npm run dev:insights` and open the site and `/admin/insights` in two windows. Choose Privacy settings in the site's footer, accept recording and watch yourself under Live. Then choose Decline in Privacy settings and check that the session disappears.
3. Review the notice and `/privacy`. Until you accept, the only analytics request is `GET /api/insights/status`.
4. Run `node --test tests/admin.test.js` to exercise the authenticated dashboard with short-lived test credentials and simulated Cloudflare request metadata. Tests also verify that a different identity, wrong audience, expired token, invalid signature and unconfigured application are rejected. Test signing keys exist only in memory.
5. After an authorized release, verify real Access sign-in on the protected hostname and compare an accepted test visit with the dashboard. Check location, referral tag, playback, heatmap and a separate denied identity. Local geolocation fixtures cannot verify edge data.

## Visitor analytics

`analytics/` holds an opt-in recorder, its ingestion API and the private dashboard at `/admin/insights`. See [analytics/README.md](analytics/README.md) for the design, data, API, budgets, deployment and costs.

Visitors never see each other. The shared-cursor code in `src/live/peers.js` and `worker/room.js` is kept but off in both the page and the Worker, which answers 404 on `/api/live`. The earlier visit log (`src/live/analytics.js`, `/api/analytics`, `/admin`) is also kept but nothing calls it.

## How it works

- `src/live/schema.js` defines stable anchor names and fixed grid dimensions for Home, Experience, Projects, About and the surrounding space. Navigation belongs to Home. The contact links and footer belong to About. Keep entry slugs stable when editing the inline role and project arrays. Register new entries and parts in the schema too. The tests compare it with the generated DOM.
- `grid.js` draws only the visible portion of each region on one background canvas. Mobile sampling changes density while keeping the logical row and column numbers. The koi use a separate canvas matched to whole screen pixels and colored with 8 by 8 Bayer dithering. All the drawings switch to larger pixels on a computer that cannot keep up. `public/koi-still.png` is the fallback without JavaScript.
- `src/studies/` holds the drawings. `player.js` sizes each canvas to whole pixels and runs its clock, `halftone.js` applies the 8 by 8 Bayer dithering and the palette of 14 inks and the shades between them, and `tiger.js`, `wave.js` and `sakura.js` contain the motion.
- `motion.js` and `peers.js` remap anchor fractions locally. Mouse updates carry an anchor, two fractions and a millisecond timestamp. Velocity uses local page coordinates and elapsed seconds. A gap or layout change resets the vector. Heading is in radians, with right at zero and down at π/2. Idle heading is null. Trails fade within 330 ms and the drawing loop sleeps once settled.
- When `SHARE_CURSORS` is on, `/api/live` upgrades same-origin requests to the room in `worker/room.js`. Peers receive temporary random colors and identifiers. At most 32 concurrent peers join. Live points are limited to 30 per second per connection and 384 bytes per message. Reconnects use randomized backoff. The room stores only short-lived connection state and never receives the analytics payload.
- `/api/analytics` accepts independent, bounded same-origin POSTs. The Worker uses Cloudflare request metadata for approximate location and network. IP addresses are used only as a short-lived rate-limit key and are never stored. Visits are listed as User 1, User 2 and so on. People who accept keep their number on later visits from the same browser, and every other visit gets a new one. A random, private per-visit writer value guards updates. Browser, device, referrer, referral tag, section views and durations, disclosure opens and link clicks are collected even if recording is declined. Referrer queries and fragments are stripped.
- Only Accept creates a persistent random visitor ID and enables track writes. Decline removes that ID and discards queued points. Live mouse sharing remains active. Stored velocities use viewport widths per second on both axes, preserving angles without sending pixel coordinates. The server derives speed and heading. The end time uses a page-exit beacon where available. The scheduled job closes stale visits using their last known activity time.
- `migrations/0002_user_numbers.sql` removes the IP column and assigns user numbers. `migrations/0001_traffic.sql` keeps daily totals, section counts, time and dot heatmaps separately. An hourly Worker task at minute 17 removes individual visits and cascades to their associated events and tracks after 90 days. An additional timestamp check deletes expired tracks. Aggregates contain no visitor IDs. Location filters use retained visits. Unfiltered heatmaps can include older daily totals.
- `worker/admin.html` is served from the Worker bundle behind authentication. Private routes use no-store responses and validate the Cloudflare Access JWT. The dashboard uses UTC dates, paginates visits and replays sampled dot positions within each section. It does not capture the page, keystrokes, or form contents.

## Cloudflare configuration before release

The existing `personalportfolio` Worker name and `dist/` output are preserved. The project now requires the Worker entry point as well as its static assets. The existing GitHub Pages workflow publishes static files on pushes to `main`. It cannot run the socket or D1 endpoints. Check that workflow and any automatic Cloudflare builds before merging.

| Setting | Required configuration |
| --- | --- |
| D1 | Create or select the portfolio's database, put its actual `database_id` in the `DB` binding in `wrangler.jsonc`, and apply every file in `migrations/` to that database before serving traffic. |
| Durable Object | Retain the `ROOM` binding and first SQLite migration for `PondRoom`. Confirm that the existing Worker has no conflicting migration tag before its first release. |
| Cloudflare Access | Create a self-hosted application covering both `nkanthed.com/admin` and `nkanthed.com/admin/*`, including `/admin/api/*`. Protect equivalent hostnames if enabled. Allow only the owner's exact verified email and use no bypass rule. |
| `ACCESS_TEAM_DOMAIN` | The bare team hostname such as `example.cloudflareaccess.com`. |
| `ACCESS_AUD` | The Application Audience tag from that Access application. |
| `ACCESS_OWNER_EMAIL` | Set this private Worker binding to the single address in the owner's local `.dev.vars` and use that same address in the Access allow policy. The local setting does not configure the hosted Worker. |
| Routes and limits | Verify the allowed origins, hourly schedule, and the dedicated per-IP telemetry rate-limit namespace. Keep the Worker in front of `/admin`, `/admin/*`, `/privacy` and `/api/*`. |

Configure Access values as server-side bindings or secrets. Keep local values in ignored `.dev.vars` for Wrangler. Do not put them in public files or Vite-prefixed variables. Access configuration, remote migrations and deployment are separate from local checks.

[Access token validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) · [Durable Object WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) · [Workers assets](https://developers.cloudflare.com/workers/static-assets/binding/) · [D1 batches](https://developers.cloudflare.com/d1/worker-api/d1-database/)
