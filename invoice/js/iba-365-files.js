// 18.0.0 patch 268 (martin): PDF preview straight from SharePoint / OneDrive (Microsoft 365), so nobody has to sync the
// shared drive to their PC or pick a DC Files folder. The person signs in once with their IBA Microsoft account
// (same "IBAchat" Microsoft sign-in as IBA Information), the app asks Microsoft Graph for that one PDF and the
// preview panel draws it in the page (no new tab). Microsoft 365 decides who may read which file: nothing new is shared.
// - token: kept for this browser tab only (sessionStorage), about 55 minutes; after that one click signs in again.
// - nothing goes to Firebase; files are read from Microsoft 365 only when a preview is opened.
(function () {
'use strict';
if (window.ibaM365) return;
const GRAPH = 'https://graph.microsoft.com/v1.0';
const TENANT = 'af5224e4-d7cd-4f1c-81b9-f5fd3656dd1a';
const SCOPES = ['Files.Read.All', 'Sites.Read.All'];
const KEY = 'iba-m365-token-v1';
let mem = null, signing = null;
const drives = new Map(); // "host/sitePath" -> driveId

function saved() {
  if (mem && mem.exp > Date.now() + 60000) return mem;
  try { const o = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (o && o.t && o.exp > Date.now() + 60000) return (mem = o); } catch (_) {}
  return null;
}
function has() { return !!saved(); }
function store(t) { mem = { t, exp: Date.now() + 55 * 60000 }; try { sessionStorage.setItem(KEY, JSON.stringify(mem)); } catch (_) {} return mem.t; }
function forget() { mem = null; try { sessionStorage.removeItem(KEY); } catch (_) {} }

// Must run from a click (the Microsoft window is a pop-up).
async function signIn() {
  if (signing) return signing;
  signing = (async () => {
    if (!window.ibaInformationAccess?.connection) throw new Error('Microsoft sign-in is not loaded on this page. Reload and try again.');
    const { auth } = await window.ibaInformationAccess.connection();
    const provider = new firebase.auth.OAuthProvider('microsoft.com');
    provider.setCustomParameters({ tenant: TENANT, prompt: 'select_account' });
    SCOPES.forEach((s) => provider.addScope(s));
    const res = auth.currentUser ? await auth.currentUser.reauthenticateWithPopup(provider) : await auth.signInWithPopup(provider);
    const t = res && res.credential && res.credential.accessToken;
    if (!t) throw new Error('Microsoft did not return file access. Ask the 365 admin to approve "Files.Read.All" and "Sites.Read.All" for the IBA app.');
    return store(t);
  })();
  try { return await signing; } finally { signing = null; }
}
function signInError(e) {
  const f = window.ibaInformationAccess?.signInError;
  const m = String(e?.message || '');
  if (/AADSTS65001|AADSTS90094|consent/i.test(m)) return 'Microsoft 365 needs an admin to approve file access for the IBA app (Files.Read.All, Sites.Read.All).';
  return f ? f(e) : (m || 'Microsoft sign-in failed.');
}

async function graph(path, opt) {
  const s = saved(); if (!s) { const e = new Error('Sign in with Microsoft 365 to view this file.'); e.code = 'signin'; throw e; }
  const res = await fetch(path.startsWith('http') ? path : GRAPH + path, { ...(opt || {}), headers: { Authorization: 'Bearer ' + s.t, ...((opt && opt.headers) || {}) } });
  if (res.status === 401) { forget(); const e = new Error('Your Microsoft 365 sign-in ended. Sign in again.'); e.code = 'signin'; throw e; }
  if (res.status === 404) return null;
  if (res.status === 403) { const e = new Error('Your Microsoft account cannot open this file or folder in SharePoint. Ask for access to it.'); e.code = 'denied'; throw e; }
  if (!res.ok) { let t = ''; try { t = (await res.json()).error?.message || ''; } catch (_) {} throw new Error('Microsoft 365 error ' + res.status + (t ? ': ' + t : '')); }
  return res.json();
}
// https://ibaqatar-my.sharepoint.com/personal/dc_iba_com_qa/Documents/DC%20Files/INVOICE/x.pdf
//   -> site "ibaqatar-my.sharepoint.com:/personal/dc_iba_com_qa", item path "DC Files/INVOICE/x.pdf" in its Documents drive
function split(url) {
  const u = new URL(url); const parts = u.pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p));
  const i = parts.findIndex((p) => /^(personal|sites|teams)$/i.test(p));
  if (i < 0 || parts.length < i + 3) throw new Error('Not a SharePoint file link.');
  return { host: u.host, site: '/' + parts.slice(i, i + 2).join('/'), lib: parts[i + 2], path: parts.slice(i + 3).join('/') };
}
async function driveOf(p) {
  const k = p.host + p.site + '|' + p.lib; if (drives.has(k)) return drives.get(k);
  const site = await graph('/sites/' + p.host + ':' + encodeURI(p.site) + '?$select=id');
  if (!site) throw new Error('The SharePoint site was not found.');
  let id = null;
  if (/^(documents|shared documents)$/i.test(p.lib)) { const d = await graph('/sites/' + site.id + '/drive?$select=id'); id = d && d.id; }
  if (!id) { const list = await graph('/sites/' + site.id + '/drives?$select=id,name,webUrl'); const d = (list?.value || []).find((x) => decodeURIComponent(String(x.webUrl || '').split('/').pop()) === p.lib || x.name === p.lib); id = d && d.id; }
  if (!id) throw new Error('The SharePoint library "' + p.lib + '" was not found.');
  drives.set(k, id); return id;
}
const enc = (path) => path.split('/').map(encodeURIComponent).join('/');
async function download(item) {
  let url = item && item['@microsoft.graph.downloadUrl'];
  if (!url && item && item.id && item.parentReference?.driveId) { const full = await graph('/drives/' + item.parentReference.driveId + '/items/' + item.id); url = full && full['@microsoft.graph.downloadUrl']; }
  if (!url) throw new Error('Microsoft 365 did not give a download link for this file.');
  const res = await fetch(url); if (!res.ok) throw new Error('Could not read the file from Microsoft 365 (' + res.status + ').');
  return new Uint8Array(await res.arrayBuffer());
}
// One file by its SharePoint link (exact name). null = not there.
async function itemByUrl(url) {
  const p = split(url); const d = await driveOf(p);
  const it = await graph('/drives/' + d + '/root:/' + enc(p.path));
  if (it) { it.parentReference = it.parentReference || {}; it.parentReference.driveId ||= d; }
  return it;
}
// Files whose name contains q inside a folder link (all subfolders). Max 200.
async function searchIn(folderUrl, q) {
  const p = split(folderUrl.replace(/\/+$/, '')); const d = await driveOf(p);
  const path = p.path ? ':/' + enc(p.path) + ':' : '';
  const safe = String(q || '').replace(/'/g, "''").slice(0, 120);
  const out = []; let next = '/drives/' + d + '/root' + path + "/search(q='" + encodeURIComponent(safe) + "')?$top=200&$select=id,name,file,parentReference,webUrl,lastModifiedDateTime";
  while (next && out.length < 200) { const r = await graph(next); if (!r) break; (r.value || []).forEach((x) => { if (x.file) { x.parentReference = x.parentReference || {}; x.parentReference.driveId ||= d; out.push(x); } }); next = r['@odata.nextLink'] || ''; }
  return out;
}
// IRIS: SharePoint search (names + text inside files, OCR'd scans too), optionally only under one folder link. Max 100.
async function searchAll(q, folderUrl) {
  q = String(q || '').trim().slice(0, 200); if (!q) return [];
  let qs = q; if (folderUrl) qs += ' path:"' + (() => { try { return decodeURI(String(folderUrl)); } catch (_) { return String(folderUrl); } })().replace(/"/g, '').replace(/\/+$/, '') + '"';
  const out = [];
  for (let from = 0; from < 100; from += 50) {
    const r = await graph('/search/query', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: [{ entityTypes: ['driveItem'], query: { queryString: qs }, from, size: 50 }] }) });
    const box = r && r.value && r.value[0] && r.value[0].hitsContainers && r.value[0].hitsContainers[0];
    (box && box.hits || []).forEach((h) => { const it = h.resource || {}; if (it.name && !it.folder) out.push({ name: it.name, webUrl: it.webUrl || '', size: it.size || 0, id: it.id, parentReference: it.parentReference || {}, summary: h.summary || '' }); });
    if (!box || !box.moreResultsAvailable) break;
  }
  return out;
}
// "…/Shared Documents/01- Active Sites/175 X/Completion/a.pdf" -> "01- Active Sites/175 X/Completion"
function folderOf(webUrl) {
  try { const p = split(webUrl); const parts = p.path.split('/'); parts.pop(); return parts.join('/') || p.lib; } catch (_) { return 'SharePoint'; }
}
window.ibaM365 = { has, signIn, signInError, forget, itemByUrl, searchIn, searchAll, folderOf, download, split };
})();
