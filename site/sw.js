// Service worker: makes VAL DROPS installable and lets it open offline with the last data it saw.
//
// - Pages (navigations): network first, so the list is always current when there's a
//   connection; offline, the saved home page. An item address (i/<slug>/) offline goes to
//   ?item=<slug> on the saved home page, as its share page would.
// - Versioned files (app.js?v=…, data/items.js?v=…: the deploy adds a content hash to each
//   link): a given URL never changes, so the saved copy is used. Saving a new version drops
//   the old one.
// - Item images and fonts: saved copy first; they rarely change.
// - Anything else on this site: network first, saved copy offline.
// Other sites (GoatCounter, wiki image fallbacks) aren't touched.
//
// Bump CACHE only to throw away everything saved (a change in what's stored or how).
const CACHE = "valdrops-v1";
const SCOPE = new URL(self.registration.scope);
const HOME = SCOPE.href;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Save the home page and everything it links to, so the app opens offline right after install.
    const res = await fetch(HOME, { cache: "no-cache" });
    if (!res.ok) return;
    const html = await res.clone().text();
    await cache.put(HOME, res);
    const links = [...html.matchAll(/(?:src|href)="([^"#:]+\.(?:js|css|woff2|svg|png|webmanifest)(?:\?v=[\w]+)?)"/g)]
      .map((m) => new URL(m[1], HOME).href);
    await Promise.all([...new Set(links)].map((u) => cache.add(u).catch(() => {})));
  })());
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
  // Pages only: a link to a file (calendar.ics, items.json) is a navigation too.
  if (req.mode === "navigate" && /(\/|\.html)$/.test(url.pathname)) return event.respondWith(page(req, url));
  if (url.searchParams.has("v")) return event.respondWith(versioned(req, url));
  if (/\/(img|assets\/fonts)\//.test(url.pathname)) return event.respondWith(savedFirst(req));
  event.respondWith(networkFirst(req));
});

async function page(req, url) {
  const home = url.pathname === SCOPE.pathname || url.pathname === `${SCOPE.pathname}index.html`;
  try {
    const res = await fetch(req);
    // Safari refuses a redirected response for a page load; send the browser to where it ended up.
    if (res.redirected) return Response.redirect(res.url, 302);
    if (home && res.ok) (await caches.open(CACHE)).put(HOME, res.clone());
    return res;
  } catch (err) {
    const item = url.pathname.slice(SCOPE.pathname.length).match(/^i\/([^/]+)\/?$/);
    if (item) {
      const to = new URL(HOME);
      to.searchParams.set("item", decodeURIComponent(item[1]));
      return Response.redirect(to.href, 302);
    }
    const saved = await caches.match(HOME);
    if (saved) return saved;
    throw err;
  }
}

async function versioned(req, url) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(req);
  if (saved) return saved;
  const res = await fetch(req);
  if (res.ok) {
    // Older versions of the same file are no longer linked from anywhere.
    for (const old of await cache.keys()) {
      const o = new URL(old.url);
      if (o.pathname === url.pathname && o.search !== url.search) cache.delete(old);
    }
    cache.put(req, res.clone());
  }
  return res;
}

async function savedFirst(req) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(req);
  if (saved) return saved;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const saved = await cache.match(req, { ignoreSearch: true });
    if (saved) return saved;
    throw err;
  }
}
