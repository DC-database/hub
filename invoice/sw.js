/* ==========================================================================
   sw.js — 17.0.2 patch 5, 18.0.0 patch 576
   Lets phones and Chrome install IBA System as an app (full screen, no
   address bar). Pages, index.html, version.json, Firebase and all normal
   app files still come from the server, so uploads to GitHub and the
   version check work as before. Only when the phone has no connection at
   all, a short message is shown instead of the browser's error page.

   18.0.0 patch 576 (martin: "most PCs are slow, keep it on their PC so when
   they go in the office there is no need to download it"): the AI Office's
   heavy files are kept on this PC/phone in the browser's own store
   (Cache Storage "iba-office-files-v1"):
     - office code with a ?v= tag (js/iba-office*.js, css/iba-office.css):
       kept until the next patch changes the tag, then the old copy is dropped
     - three.js and its add-ons from jsDelivr / unpkg (version is in the URL)
     - the 3D models (models/...): with a ?v= tag kept like the code; without
       one, the stored copy opens at once and the server is asked quietly in
       the background (at most once an hour) whether the file changed.
   js/iba-office-layout.js (Build layout, ?t=) is never stored: always fresh.
   ========================================================================== */
const OFFICE_CACHE = 'iba-office-files-v1';
const REVALIDATE_MS = 60 * 60 * 1000;
const checked = new Map(); // unversioned model URL -> last background check (lost when the browser stops this helper; fine)

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
    const keep = new Set([OFFICE_CACHE]);
    for (const k of await caches.keys()) if (/^iba-office-files-/.test(k) && !keep.has(k)) await caches.delete(k);
    await self.clients.claim();
})()));

function base() { return new URL(self.registration.scope).pathname; } // e.g. /invoice/
// 'fixed' = the URL names the exact version (keep until the tag changes); 'check' = keep, but check now and then
function officeKind(req) {
    if (req.method !== 'GET' || req.headers.has('range')) return '';
    let u; try { u = new URL(req.url); } catch (_) { return ''; }
    if (u.origin === 'https://cdn.jsdelivr.net' || u.origin === 'https://unpkg.com') return /^\/(npm\/)?three@\d/.test(u.pathname) ? 'fixed' : '';
    if (u.origin !== self.location.origin) return '';
    const p = u.pathname, b = base();
    if (!p.startsWith(b)) return '';
    const rel = p.slice(b.length);
    if (/^js\/iba-office-layout\.js$/.test(rel)) return ''; // Build layout: always fresh
    if (/^(js\/iba-office[\w-]*\.js|css\/iba-office\.css)$/.test(rel)) return u.searchParams.has('v') ? 'fixed' : '';
    if (/^models\//.test(rel)) return u.searchParams.has('v') ? 'fixed' : 'check';
    return '';
}

async function store(cache, req, res) {
    if (!res || !res.ok || res.type === 'opaque') return;
    try {
        // a new ?v= of the same file replaces the old one, so old patches don't pile up
        const u = new URL(req.url);
        if (u.search) for (const old of await cache.keys()) { const o = new URL(old.url); if (o.origin === u.origin && o.pathname === u.pathname && o.search !== u.search && o.searchParams.has('v') && u.searchParams.has('v')) await cache.delete(old); }
        await cache.put(req, res);
    } catch (e) { console.warn('[IBA app] could not keep', req.url, e); }
}

async function fromNet(cache, req) {
    const res = await fetch(req);
    if (res.ok && res.type !== 'opaque') await store(cache, req, res.clone());
    return res;
}

async function recheck(cache, req, had) {
    const t = checked.get(req.url) || 0;
    if (Date.now() - t < REVALIDATE_MS) return;
    checked.set(req.url, Date.now());
    try {
        const res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
        if (!res.ok) return;
        const a = had.headers.get('etag'), b = res.headers.get('etag'), la = had.headers.get('last-modified'), lb = res.headers.get('last-modified');
        if ((a && b && a === b) || (!a && !b && la && la === lb)) { try { res.body && res.body.cancel(); } catch (_) {} return; } // same file
        await store(cache, req, res);
    } catch (_) {}
}

async function officeFile(e, kind) {
    const req = e.request;
    let cache = null;
    try { cache = await caches.open(OFFICE_CACHE); } catch (_) {}
    if (!cache) return fetch(req);
    const had = await cache.match(req);
    if (had) {
        if (kind === 'check') e.waitUntil(recheck(cache, req, had));
        return had;
    }
    return fromNet(cache, req);
}

self.addEventListener('fetch', (e) => {
    const kind = officeKind(e.request);
    if (kind) { e.respondWith(officeFile(e, kind).catch(() => fetch(e.request))); return; }
    if (e.request.mode !== 'navigate') return; // other files and Firebase: untouched
    e.respondWith(fetch(e.request).catch(() => new Response(
        '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>IBA System</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1724;color:#e6eef5;font:16px Arial,sans-serif;text-align:center">' +
        '<div><b style="color:#5ed6c4;font-size:28px">IBA</b><p>No internet connection.</p><button onclick="location.reload()" style="padding:10px 18px;border:0;border-radius:10px;background:#0d7e85;color:#fff;font-weight:700">Try again</button></div>',
        { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
