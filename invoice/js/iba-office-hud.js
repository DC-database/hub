/* ==========================================================================
   js/iba-office-hud.js — 18.0.0 patch 448 (martin, mock-up D:\IBA OFFICE\sample ai office\new-menu-mockup.png)
   The new AI Office menu (game style) over the realistic / Loft 3D office, on a PC:
     - round mini map, top left (rooms of the floor in view, you = white dot, others = small dots,
       your room orange; it turns with the camera; click a room to look at it when you may move around)
     - view switch, top centre: Overview · My office · Build (each only when this account may use it)
     - top right: time of day, full screen, Close
     - dock, bottom centre: Tasks · IBA Information · IRIS · Reports · Team · Log · Settings
       Tasks and IBA Information are for everyone; the rest follow the account (Super Admin / Skill access:
       "Office: PO / Vendor report" = Reports, "Office: Team button" = Team, IRIS / Build / Bots = Super Admin)
     - the side panel opens from the dock (profile card on top of My tasks), command bar bottom left
   Nothing new is read from Firebase: it only shows what the office already has. Refresh (Settings) waits
   1 minute between presses. Settings > "New menu" off = the old menu (kept in this browser).
   Phones / touch screens keep the current menu.
   ========================================================================== */
(function () {
'use strict';
if (window.ibaOfficeHud) return;
const KEY = 'iba-office-hud-v1';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const root = () => document.getElementById('iba-office');
const A = () => window.ibaOfficeHudApi || null;
const R = () => window.ibaOfficeReal || null;
const can = (w) => { try { return !!A()?.can(w); } catch (_) { return false; } };
const wanted = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch (_) { return true; } };

const CSS = `
#iba-office.iba-hud .iba-real-panel-tab,#iba-office.iba-hud .iba-hud-hide{display:none!important}
#iba-office.iba-hud .hud{position:absolute;z-index:6;font:600 13px Inter,system-ui,sans-serif;color:#eef2fa}
#iba-office.iba-hud .hud-glass{background:rgba(12,21,29,.88);border:1px solid rgba(120,202,207,.34);border-radius:16px;box-shadow:0 8px 26px rgba(0,0,0,.4)}
#iba-office.iba-hud .hud button{font:inherit;color:inherit;cursor:pointer}
#iba-office.iba-hud .hud button:focus-visible{outline:2px solid #7fe3f0;outline-offset:2px}
/* mini map */
#iba-office.iba-hud .hud-map{top:14px;left:16px;width:180px;height:180px;border-radius:50%;overflow:hidden;border:3px solid #3FB8C8;box-shadow:0 0 0 4px rgba(14,22,36,.9),0 8px 26px rgba(0,0,0,.5);background:#141e2b;padding:0}
#iba-office.iba-hud .hud-map canvas{display:block;width:100%;height:100%;cursor:pointer}
#iba-office.iba-hud .hud-map span{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;font-weight:800;padding:2px 8px;border-radius:8px;background:rgba(14,22,36,.82);pointer-events:none}
/* view switch */
#iba-office.iba-hud .hud-seg{top:14px;left:50%;transform:translateX(-50%);display:flex;gap:2px;padding:5px;border-radius:999px}
#iba-office.iba-hud .hud-seg button{border:0;background:none;padding:9px 20px;border-radius:999px;color:#b9c6d8;font-weight:800;white-space:nowrap}
#iba-office.iba-hud .hud-seg button.on{background:#3FB8C8;color:#05201C}
#iba-office.iba-hud .hud-seg button:not(.on):hover{background:rgba(255,255,255,.08)}
/* top right */
#iba-office.iba-hud .hud-corner{top:14px;right:16px;display:flex;gap:8px;padding:6px;align-items:center}
#iba-office.iba-hud .hud-corner>button,#iba-office.iba-hud .hud-corner .iba-real-tod>summary{width:40px;height:40px;border-radius:12px;border:0;background:rgba(255,255,255,.08);display:grid;place-items:center;font-size:17px;list-style:none;cursor:pointer}
#iba-office.iba-hud .hud-corner>button:hover{background:rgba(255,255,255,.16)}
#iba-office.iba-hud .hud-corner .iba-real-tod{position:relative;left:auto;top:auto}
#iba-office.iba-hud .hud-corner .iba-real-tod>summary::-webkit-details-marker{display:none}
#iba-office.iba-hud .hud-corner .iba-real-tod-menu{position:absolute;right:0;top:48px;left:auto}
/* dock */
#iba-office.iba-hud .hud-dock{bottom:14px;left:50%;transform:translateX(-50%);display:flex;gap:4px;padding:7px;border-radius:22px}
#iba-office.iba-hud .hud-dock button{position:relative;border:0;background:none;display:flex;flex-direction:column;align-items:center;gap:3px;min-width:74px;padding:7px 10px;border-radius:14px;color:#c8d4e4;font-size:12px}
#iba-office.iba-hud .hud-dock button i{font-size:20px}
#iba-office.iba-hud .hud-dock button:hover{background:rgba(255,255,255,.07)}
#iba-office.iba-hud .hud-dock button.on{background:rgba(63,184,200,.22);color:#7fe3f0}
#iba-office.iba-hud .hud-dock b{position:absolute;top:2px;right:12px;min-width:18px;padding:0 5px;border-radius:9px;background:#ff7a1a;color:#fff;font-size:11px;line-height:17px}
#iba-office.iba-hud .hud-dock b:empty{display:none}
/* side panel = the office side panel, opened from the dock */
#iba-office.iba-hud.iba-real .iba-off-side{top:68px!important;right:16px;bottom:96px;width:380px}
#iba-office.iba-hud.hud-p-tasks .iba-off-side>section:last-of-type{display:none}
#iba-office.iba-hud.hud-p-log .iba-off-side>:is(.iba-off-bt,.iba-off-cabs){display:none}
#iba-office.iba-hud.hud-p-settings .iba-off-side>:is(.iba-off-cabs,section:last-of-type){display:none}
#iba-office.iba-hud.hud-p-settings .iba-off-side :is(.iba-off-bt-tabs,.iba-off-bt-body){display:none}
#iba-office.iba-hud.hud-p-settings .iba-off-side .iba-off-settings[hidden]{display:block}
#iba-office.iba-hud .hud-switch{display:flex;gap:8px;align-items:center;margin-top:8px;font-weight:700;cursor:pointer}
/* own panel (Team, Reports) */
#iba-office.iba-hud .hud-panel{top:68px;right:16px;bottom:96px;width:380px;padding:14px;display:flex;flex-direction:column;gap:10px;overflow:auto}
#iba-office.iba-hud .hud-panel[hidden]{display:none}
#iba-office.iba-hud .hud-panel h3{margin:0;font-size:17px;display:flex;justify-content:space-between;align-items:center}
#iba-office.iba-hud .hud-panel h3 button{border:0;background:rgba(255,255,255,.08);border-radius:10px;width:32px;height:32px}
#iba-office.iba-hud .hud-panel p{margin:0;color:#b9c6d8;font-weight:500}
#iba-office.iba-hud .hud-row{display:flex;gap:10px;align-items:center;padding:9px 10px;border-radius:12px;background:rgba(255,255,255,.05)}
#iba-office.iba-hud .hud-row i.dot{width:10px;height:10px;border-radius:50%;background:#64748b;flex:none}
#iba-office.iba-hud .hud-row i.dot.on{background:#22c55e}
#iba-office.iba-hud .hud-row div{flex:1;min-width:0}
#iba-office.iba-hud .hud-row small{display:block;color:#9fb3c8;font-weight:500}
#iba-office.iba-hud .hud-row button,#iba-office.iba-hud .hud-act{border:0;border-radius:9px;padding:6px 12px;background:#3FB8C8;color:#05201C;font-weight:800}
#iba-office.iba-hud .hud-tag{font-size:11px;padding:1px 7px;border-radius:7px;background:rgba(255,255,255,.1);margin-left:6px}
/* command bar + the 3D view buttons */
#iba-office.iba-hud.iba-real .iba-off-cmd{left:16px;bottom:14px;width:max(300px,calc(50% - 330px))}
#iba-office.iba-hud .iba-real-zoom{left:16px;top:212px;bottom:auto;flex-direction:column;align-items:flex-start;max-height:calc(100% - 300px);flex-wrap:wrap;align-content:flex-start}
@media (max-width:1250px){
 #iba-office.iba-hud .hud-dock{bottom:76px}
 #iba-office.iba-hud.iba-real .iba-off-cmd{width:calc(100% - 32px)}
 #iba-office.iba-hud.iba-real .iba-off-side,#iba-office.iba-hud .hud-panel{bottom:156px}
 #iba-office.iba-hud .hud-dock button{min-width:60px;padding:6px 6px}
}
#iba-office.iba-hud.iba-real-fold .hud{display:none!important}
@media (prefers-reduced-motion:reduce){#iba-office.iba-hud .hud *{transition:none!important}}
`;

let els = null, panel = '', lastPaint = 0, mapHits = [], refreshAt = 0, teamTimer = 0;

function style() { if (document.getElementById('iba-hud-css')) return; const s = document.createElement('style'); s.id = 'iba-hud-css'; s.textContent = CSS; document.head.appendChild(s); }
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function btn(html, title, on) { const b = el('button', '', html); b.type = 'button'; if (title) { b.title = title; b.setAttribute('aria-label', title); } if (on) b.addEventListener('click', on); return b; }
function click(sel) { const b = root()?.querySelector(sel); if (b) { b.click(); return true; } return false; }
function realBtn(text) { return [...(root()?.querySelectorAll('.iba-real-zoom .iba-real-camera-mode') || [])].find((b) => b.textContent.trim() === text) || null; }

// ---------- dock ----------
const DOCK = [
  ['tasks', 'fa-list-check', 'Tasks', () => true],
  ['info', 'fa-circle-info', 'IBA Info', () => !!window.ibaOfficeInfo],
  ['iris', 'fa-wand-magic-sparkles', 'IRIS', () => can('iris')],
  ['reports', 'fa-chart-column', 'Reports', () => can('reports')],
  ['team', 'fa-users', 'Team', () => true],
  ['log', 'fa-scroll', 'Log', () => true],
  ['settings', 'fa-gear', 'Settings', () => true],
];
function paintDock() {
  const d = els.dock; const want = DOCK.filter((x) => x[3]()).map((x) => x[0]).join(',');
  if (d.dataset.set !== want) {
    d.dataset.set = want; d.replaceChildren();
    for (const [k, icon, label, ok] of DOCK) { if (!ok()) continue;
      const b = btn(`<i class="fa-solid ${icon}" aria-hidden="true"></i>${label}${k === 'tasks' ? '<b></b>' : ''}`, label, () => dockClick(k)); b.dataset.k = k; d.appendChild(b); }
  }
  d.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === panel));
  const n = (() => { try { return A()?.taskCount() || 0; } catch (_) { return 0; } })();
  const badge = d.querySelector('[data-k="tasks"] b'); if (badge) badge.textContent = n ? String(n > 99 ? '99+' : n) : '';
}
function dockClick(k) {
  if (k === 'info') { window.ibaOfficeInfo?.open?.(); return; }
  if (k === 'iris') { window.ibaOfficeOpenIris?.(); return; }
  setPanel(panel === k ? '' : k);
}
function setPanel(k) {
  const r = root(); if (!r) return;
  const wasSettings = panel === 'settings';
  panel = k;
  ['tasks', 'log', 'settings'].forEach((m) => r.classList.toggle('hud-p-' + m, k === m));
  const side = ['tasks', 'log', 'settings'].includes(k);
  r.classList.toggle('iba-real-tuck', !side);
  const sp = r.querySelector('.iba-off-side'); if (sp) sp.inert = !side;
  const settings = r.querySelector('.iba-off-settings'), toggle = r.querySelector('.iba-off-settings-toggle');
  if (k === 'settings' && settings?.hidden) toggle?.click();
  if (wasSettings && k !== 'settings' && settings && !settings.hidden) toggle?.click();
  if (k === 'tasks') r.querySelector('.iba-off-bt-tabs [data-bt-tab="tasks"]')?.click();
  if (k === 'settings') addSwitch();
  els.panel.hidden = !(k === 'team' || k === 'reports');
  clearInterval(teamTimer); teamTimer = 0;
  if (k === 'team') { paintTeam(); teamTimer = setInterval(() => { if (document.activeElement?.matches?.('[data-team-q]')) return; paintTeam(); }, 5000); }
  if (k === 'reports') paintReports();
  paintDock();
}
function addSwitch() {
  const box = root()?.querySelector('.iba-off-settings-actions'); if (!box || box.querySelector('.hud-switch')) return;
  const l = el('label', 'hud-switch', '<input type="checkbox" checked> New menu');
  l.querySelector('input').addEventListener('change', (e) => { try { localStorage.setItem(KEY, e.target.checked ? 'on' : 'off'); } catch (_) {} if (!e.target.checked) unmount(); });
  box.appendChild(l);
}
function panelHead(title) { return `<h3><span>${esc(title)}</span><button type="button" data-hud-x aria-label="Close">✕</button></h3>`; }
function paintTeam() {
  if (panel !== 'team') return;
  let t = { mine: [], online: [] }; try { t = A()?.team() || t; } catch (_) {}
  const room = (() => { try { return A()?.roomName() || ''; } catch (_) { return ''; } })();
  const sort = (a, b) => (b.me - a.me) || (b.online - a.online) || String(a.name).localeCompare(String(b.name));
  const row = (p, where) => `<div class="hud-row"><i class="dot${p.online ? ' on' : ''}" title="${p.online ? 'Online' : 'Offline'}"></i><div><b>${esc(p.name)}</b>${p.me ? '<span class="hud-tag">You</span>' : ''}<small>${esc([p.pos, where].filter(Boolean).join(' · ') || (p.online ? 'Online' : 'Offline'))}</small></div>${p.me ? '' : `<button type="button" data-chat="${esc(p.key)}">Chat</button>`}</div>`;
  const filter = els.panel.querySelector('[data-team-q]')?.value || '', q = filter.trim().toLowerCase();
  const hit = (p) => !q || [p.name, p.pos, p.roomName].some((v) => String(v || '').toLowerCase().includes(q));
  const mine = t.mine.filter(hit).sort(sort), on = t.online.filter(hit).sort(sort);
  els.panel.innerHTML = panelHead('Team') +
    `<input type="search" data-team-q placeholder="Find a person" aria-label="Find a person" value="${esc(filter)}" style="font:500 14px Inter,system-ui,sans-serif;padding:8px 10px;border-radius:10px;border:1px solid rgba(120,202,207,.34);background:rgba(255,255,255,.06);color:#eef2fa">` +
    `<p><b>My room${room ? ' · ' + esc(room) : ''}</b></p>` +
    (mine.length ? mine.map((p) => row(p, p.online ? 'Online' : 'Offline')).join('') : '<p>Nobody else is placed in your room.</p>') +
    `<p><b>Online now · ${on.length}</b></p>` +
    (on.length ? on.map((p) => row(p, p.roomName)).join('') : '<p>Nobody else is online right now.</p>');
  const i = els.panel.querySelector('[data-team-q]'); if (i && filter) { i.focus(); i.setSelectionRange(filter.length, filter.length); }
}
function paintReports() {
  els.panel.innerHTML = panelHead('Reports') +
    '<p>PO and vendor reports (A4: history, totals). Each report reads only the POs asked for.</p>' +
    '<div class="hud-row"><div><b>PO report</b><small>Every invoice of one PO</small></div><button type="button" data-rep="PO report ">Start</button></div>' +
    '<div class="hud-row"><div><b>Vendor report</b><small>Every PO of one vendor</small></div><button type="button" data-rep="Vendor report ">Start</button></div>' +
    '<p>Department reports come next, one department at a time.</p>';
}

// ---------- view switch ----------
function paintSeg() {
  const s = els.seg, locked = (() => { try { return !!A()?.locked(); } catch (_) { return true; } })();
  const mine = (() => { try { return !!A()?.myRoom(); } catch (_) { return false; } })();
  const want = [!locked ? 'over' : '', mine ? 'mine' : '', can('build') ? 'build' : ''].filter(Boolean).join(',');
  if (s.dataset.set !== want) {
    s.dataset.set = want; s.replaceChildren();
    if (!locked) s.appendChild(segBtn('over', 'Overview'));
    if (mine) s.appendChild(segBtn('mine', 'My office'));
    if (can('build')) s.appendChild(segBtn('build', 'Build'));
  }
  s.hidden = !s.children.length;
  const focus = R()?.deptOn?.();
  s.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === (focus ? 'mine' : 'over')));
}
function segBtn(v, label) {
  const b = btn(label, label, () => {
    if (v === 'over') { if (R()?.deptOn?.()) click('[data-act="myroom"]'); else realBtn('Overview')?.click(); }
    else if (v === 'mine') { if (!R()?.deptOn?.()) click('[data-act="myroom"]'); }
    else if (v === 'build') click('[data-office-control="build"]');
    setTimeout(paintSeg, 60);
  });
  b.dataset.v = v; return b;
}

// ---------- mini map ----------
function drawMap(now) {
  if (now - lastPaint < 120) return; lastPaint = now;
  const m = R()?.miniMap?.(); const c = els.canvas; if (!c) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), S = 174; if (c.width !== S * dpr) { c.width = c.height = S * dpr; }
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, S, S);
  g.fillStyle = '#141e2b'; g.fillRect(0, 0, S, S);
  mapHits = [];
  if (!m || !m.rooms.length) { els.mapLabel.textContent = 'Map'; return; }
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  m.rooms.forEach((r) => { x0 = Math.min(x0, r.x0); z0 = Math.min(z0, r.z0); x1 = Math.max(x1, r.x1); z1 = Math.max(z1, r.z1); });
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, k = (S / 2 - 8) / Math.max(1, Math.hypot(x1 - x0, z1 - z0) / 2);
  const mineId = (() => { try { return R()?.roomOf?.(A()?.myRoom()) || null; } catch (_) { return null; } })();
  const rot = m.az, cos = Math.cos(rot), sin = Math.sin(rot);
  const P = (x, z) => { const dx = (x - cx) * k, dz = (z - cz) * k; return [S / 2 + dx * cos - dz * sin, S / 2 + dx * sin + dz * cos]; };
  g.lineWidth = 1;
  for (const r of m.rooms) {
    const pts = [P(r.x0, r.z0), P(r.x1, r.z0), P(r.x1, r.z1), P(r.x0, r.z1)];
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    const mine = r.id === mineId, focus = r.id === m.focus;
    g.fillStyle = mine ? '#ff7a1a' : focus ? '#3FB8C8' : '#34465e'; g.globalAlpha = m.focus && !focus && !mine ? .45 : 1; g.fill();
    g.globalAlpha = 1; g.strokeStyle = 'rgba(14,22,36,.9)'; g.stroke();
    mapHits.push({ id: r.id, name: r.name, pts });
  }
  for (const p of m.people) { const [x, y] = P(p.x, p.z); g.beginPath(); g.arc(x, y, p.human ? 2.6 : 2, 0, 7); g.fillStyle = p.human ? '#bfe9ef' : '#c084fc'; g.fill(); }
  { const [x, y] = P(m.target.x, m.target.z); g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x - 5, y + 4); g.lineTo(x + 5, y + 4); g.closePath(); g.fillStyle = 'rgba(127,227,240,.85)'; g.fill(); }
  if (m.me) { const [x, y] = P(m.me.x, m.me.z); g.beginPath(); g.arc(x, y, 4.6, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#ff7a1a'; g.stroke(); }
  { const r = S / 2 - 12, ax = S / 2 + r * sin, ay = S / 2 - r * cos; // north = world -z, turned with the map
    g.font = '800 11px Inter,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#7fe3f0'; g.fillText('N', ax, ay); }
  const nm = (() => { try { return A()?.roomName() || ''; } catch (_) { return ''; } })();
  els.mapLabel.textContent = (m.loft ? (m.floor === 1 ? 'First floor' : 'Ground') : 'Office') + (nm ? ' · ' + nm : '');
}
function inside(pts, x, y) { let o = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) o = !o; } return o; }
function mapClick(e) {
  if (A()?.locked?.()) return;
  const r = els.canvas.getBoundingClientRect(), x = (e.clientX - r.left) * 174 / r.width, y = (e.clientY - r.top) * 174 / r.height;
  const hit = mapHits.find((h) => inside(h.pts, x, y)); if (!hit) return;
  try { R()?.api?.()?.goView?.(hit.id); A()?.log?.(`Looking at <b>${esc(hit.name)}</b>.`); } catch (_) {}
}

// ---------- refresh: one press a minute ----------
function guardRefresh(e) {
  const b = e.target.closest?.('[data-act="refresh"],[data-office-control="refresh"]'); if (!b || !root()?.classList.contains('iba-hud')) return;
  const left = 60000 - (Date.now() - refreshAt);
  if (left > 0) { e.preventDefault(); e.stopImmediatePropagation(); A()?.log?.(`Refresh is ready again in ${Math.ceil(left / 1000)} s. The office already updates by itself.`); return; }
  refreshAt = Date.now();
}

// ---------- mount ----------
function mount() {
  const r = root(); if (!r) return;
  style();
  if (!els) {
    els = {};
    els.map = el('div', 'hud hud-map'); els.canvas = el('canvas'); els.canvas.setAttribute('aria-label', 'Mini map: click a room to look at it'); els.mapLabel = el('span');
    els.canvas.addEventListener('click', mapClick); els.map.append(els.canvas, els.mapLabel);
    els.seg = el('div', 'hud hud-glass hud-seg'); els.seg.setAttribute('role', 'group'); els.seg.setAttribute('aria-label', 'View');
    els.corner = el('div', 'hud hud-glass hud-corner');
    els.full = btn('<i class="fa-solid fa-expand" aria-hidden="true"></i>', 'Full screen (hide the menu)', () => click('.iba-real-zoom .iba-real-side'));
    els.close = btn('<i class="fa-solid fa-xmark" aria-hidden="true"></i>', 'Close the AI Office', () => click('[data-act="close"]'));
    els.corner.append(els.full, els.close);
    els.dock = el('nav', 'hud hud-glass hud-dock'); els.dock.setAttribute('aria-label', 'Office menu');
    els.panel = el('section', 'hud hud-glass hud-panel'); els.panel.hidden = true;
    els.panel.addEventListener('click', (e) => {
      if (e.target.closest('[data-hud-x]')) { setPanel(''); return; }
      const chat = e.target.closest('[data-chat]'); if (chat) { A()?.chat?.(chat.dataset.chat); return; }
      const rep = e.target.closest('[data-rep]'); if (rep) { const i = root()?.querySelector('#iba-off-in'); if (i) { i.value = rep.dataset.rep; i.focus(); } }
    });
    els.panel.addEventListener('input', (e) => { if (e.target.matches('[data-team-q]')) paintTeam(); });
    document.addEventListener('click', guardRefresh, true);
  }
  r.append(els.map, els.seg, els.corner, els.dock, els.panel);
  const tod = r.querySelector('.iba-real-tod'); if (tod && tod.parentNode !== els.corner) els.corner.prepend(tod);
  realBtn('Overview')?.classList.add('iba-hud-hide');
  r.querySelectorAll('.iba-real-zoom > button:not(.iba-real-camera-mode)').forEach((b) => { if (b.textContent.trim() === '×' || b.classList.contains('iba-real-side')) b.classList.add('iba-hud-hide'); });
  r.classList.add('iba-hud');
  paintDock(); paintSeg();
  setPanel('tasks');
}
function unmount() {
  const r = root(); if (!r || !r.classList.contains('iba-hud')) return;
  clearInterval(teamTimer); teamTimer = 0;
  const tod = els?.corner?.querySelector('.iba-real-tod'), host = r.querySelector('.iba-real-host'); if (tod && host) host.appendChild(tod);
  r.querySelectorAll('.iba-hud-hide').forEach((b) => b.classList.remove('iba-hud-hide'));
  ['hud-p-tasks', 'hud-p-log', 'hud-p-settings', 'iba-hud', 'iba-real-tuck'].forEach((c) => r.classList.remove(c));
  const sp = r.querySelector('.iba-off-side'); if (sp) sp.inert = false;
  if (els) [els.map, els.seg, els.corner, els.dock, els.panel].forEach((e) => e.remove());
  panel = '';
}
function fits(r) {
  return !!r && !r.hidden && r.classList.contains('iba-real') && !!r.querySelector('.iba-real-zoom') && !r.querySelector('.iba-real-touch')
    && window.innerWidth >= 900 && wanted() && !!A();
}
function tick(now) {
  const r = root();
  if (r && !r.hidden) {
    const on = r.classList.contains('iba-hud');
    if (fits(r)) { if (!on) mount(); else { if (!els.map.isConnected) mount(); drawMap(now); if (!tick.slow || now - tick.slow > 1000) { tick.slow = now; paintDock(); paintSeg(); } } }
    else if (on) unmount();
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
window.ibaOfficeHud = { on: () => { try { localStorage.setItem(KEY, 'on'); } catch (_) {} }, off: () => { try { localStorage.setItem(KEY, 'off'); } catch (_) {} unmount(); }, panel: (k) => setPanel(k) };
})();
