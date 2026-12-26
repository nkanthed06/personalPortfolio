const page = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Visitor privacy · Nirav Kanthed</title>
<style>
html{color-scheme:light;background:#edf6f8;color:#122733;font:1.14rem/1.55 Georgia,serif}
main{max-width:37rem;margin:8vh auto;padding:0 5vw 6vh}a{color:inherit;text-underline-offset:4px}
h1,h2{font-weight:normal;line-height:1.14}h1{font-size:clamp(2.1rem,7vw,3.7rem);letter-spacing:-.05em}
h2{font-style:italic;margin:1.55em 0 .35em;font-size:1.45rem}p{margin:.5em 0}
</style><main><a href="/">← Nirav Kanthed</a>
<h1>Visitor privacy</h1>
<p>This site logs visits with an approximate location. If you accept, it also records cursor movement. It does not save your IP address.</p>
<h2>When you visit</h2>
<p>I use Cloudflare to run this site and understand how it is used. Each visit is listed under a number, such as User 3, with an approximate city, region and country, network, browser and device type, referring site and path, referral tag, visit times, sections viewed, time spent, entries opened and links followed.</p>
<h2>Live cursors</h2>
<p>Other people on this page can see your mouse move with a temporary color. They do not receive your location or private analytics. Touch positions are never shared. Live sharing works independently of recording.</p>
<h2>Your choice</h2>
<p>Accept lets me replay sampled cursor positions and movement and saves a random visitor ID in this browser so repeat visits keep the same user number. Decline skips cursor recording, removes the ID and gives each visit a new number. Your choice stays in this browser. Change it using Privacy settings in the footer.</p>
<h2>Storage and contact</h2>
<p>Like any web host, Cloudflare handles your IP address to deliver the site and limit abuse. I do not store it in my visit records.</p>
<p>Only I can view the private dashboard. Individual records are deleted after 90 days. Summary counts, section times and aggregated dot heatmaps are retained.</p>
<p><a href="mailto:niravkanthed2@gmail.com">niravkanthed2@gmail.com</a></p>
</main></html>`;
export const privacy = () =>
  new Response(page, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
