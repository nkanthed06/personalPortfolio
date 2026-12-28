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
<p>This site records how you use it only if you accept. It never records what you type, and I never save your IP address.</p>
<h2>If you accept</h2>
<p>These are saved under a random ID that lasts until you close the tab: cursor movement, clicks, drags, scrolling, touch gestures, time spent on each part of the page, entries opened, window size, whether you are on a computer, tablet or phone, whether the tab is visible, and navigation keys such as Tab, Enter and the arrows.</p>
<p>I use them to see which parts of the site work. They can show me what you did, but not where you looked or who you are.</p>
<h2>What is never recorded</h2>
<p>Letters, numbers or any other text you type, form fields, the clipboard, your location, browser details, or other sites you visit. There is no fingerprinting, and your visits are not linked to each other on the server.</p>
<h2>Your choice</h2>
<p>If you decline, nothing is recorded. You can change your mind at any time with Privacy settings in the footer. Declining later stops recording and deletes every session recorded in this browser. To make that possible, the browser keeps a list of its own session IDs. Clearing your browser data removes that list.</p>
<h2>Other visitors</h2>
<p>Nobody else on the site can see your cursor or anything recorded about you.</p>
<h2>Storage and contact</h2>
<p>The site runs on Cloudflare, which handles your IP address to deliver pages and limit abuse. It is not part of the recordings.</p>
<p>Only I can view the recordings. Cursor paths and events are deleted after 30 days. Per-session totals, such as time and clicks on each part of the page, are deleted after 90 days.</p>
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
