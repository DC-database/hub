/* ==========================================================================
   js/iba-office-basement.js — Build basement (martin 2026-12-07: "I want to build that basement myself")
   In the basement a "Build basement" button opens build mode:
   - Click a piece to pick it, drag it to move it (it slides on the floor and stays inside the room).
   - Turn left / right (or R / Shift+R), Delete (or the Delete key), Add from the furniture list.
   - Save keeps the layout online (system_settings/office_basement_v1) and on this PC. Cancel puts it back.
   The pieces, their walk blockers and their seats live in js/iba-office-real.js (window.ibaOfficeBasementApi).
   ========================================================================== */
(function () {
'use strict';
if (window.ibaBasementBuild) return;

const CSS = `
#iba-bb-open{position:absolute;right:16px;bottom:110px;z-index:30;min-height:40px;padding:6px 16px;border-radius:10px;border:1px solid #c9a95c;background:#1b1a14e6;color:#f1d993;font:700 13px system-ui;cursor:pointer;box-shadow:0 6px 18px #0006}
#iba-bb-open[hidden]{display:none}
#iba-bb{position:absolute;left:16px;top:70px;z-index:31;width:290px;padding:12px;border-radius:14px;background:#0e1620ee;border:1px solid #3d5b6c;color:#e6eef4;font:500 13px/1.4 system-ui;box-shadow:0 10px 30px #0008}
#iba-bb h3{margin:0 0 6px;font:800 15px system-ui;color:#f1d993}
#iba-bb p{margin:0 0 8px;color:#a9bac7;font-size:12px}
#iba-bb .bb-sel{min-height:22px;margin:6px 0;font-weight:700;color:#8ee6f0}
#iba-bb .bb-row{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}
#iba-bb button,#iba-bb select{min-height:34px;border:1px solid #456474;border-radius:8px;background:#1a3040;color:inherit;font:inherit;padding:4px 10px;cursor:pointer}
#iba-bb select{flex:1;min-width:0}
#iba-bb button:disabled{opacity:.45;cursor:default}
#iba-bb .bb-save{background:#2c6b56;border-color:#5ec79f;font-weight:700}
#iba-bb .bb-del{border-color:#a5515a;color:#ffb3b9}
#iba-bb small{display:block;margin-top:6px;color:#9fb0bf;min-height:1.2em}
`;
let api = null, panel = null, openBtn = null, sel = null, helper = null, snapshot = null, drag = null;
const state = { active: false };
window.ibaBasementBuild = state;

function css() { if (document.getElementById('iba-bb-css')) return; const st = document.createElement('style'); st.id = 'iba-bb-css'; st.textContent = CSS; document.head.append(st); }
function host() { return document.getElementById('iba-office'); }
function status(t) { if (panel) panel.querySelector('small').textContent = t || ''; }
function T() { return api.THREE; }

function ray(e) {
  const r = api.canvas.getBoundingClientRect(), THREE = T();
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), api.camera);
  return rc;
}
function pieceAt(e) {
  const rc = ray(e), groups = api.pieces().map((p) => p.group);
  const hits = rc.intersectObjects(groups, true).filter((h) => h.object.visible !== false && h.object.isMesh && h.object.material?.visible !== false);
  for (const h of hits) { let o = h.object; while (o && !o.userData.basementPiece) o = o.parent; if (o) return api.pieces().find((p) => p.group === o) || null; }
  return null;
}
function floorAt(e) {
  const THREE = T(), pt = new THREE.Vector3();
  return ray(e).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -api.y), pt) ? pt : null;
}
function label(p) { return api.catalog.find((c) => c.type === p.item.type)?.label || p.item.type; }
function select(p) {
  sel = p;
  if (helper) { helper.removeFromParent(); helper = null; }
  if (p) { helper = new (T().BoxHelper)(p.group, 0x6af5ce); api.room.add(helper); }
  panel.querySelector('.bb-sel').textContent = p ? label(p) : 'Nothing picked. Click a piece.';
  panel.querySelectorAll('[data-need-sel]').forEach((b) => { b.disabled = !p; });
}
function moved() { if (sel) { api.place(sel); helper?.update(); } }
function clampInside(item) {
  const b = api.bounds;
  item.x = Math.min(b.right - .35, Math.max(b.left + .35, item.x));
  item.z = Math.min(b.front - .35, Math.max(b.back + .35, item.z));
}

/* ---------------------------------------------------------------- pointer: pick + drag (capture phase, before the office's own handlers) */
function onDown(e) {
  if (!state.active || e.target !== api.canvas || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const p = pieceAt(e);
  if (!p) return; // empty floor: the camera pans / turns as usual
  e.stopImmediatePropagation(); e.preventDefault();
  select(p);
  const pt = floorAt(e); if (!pt) return;
  drag = { id: e.pointerId, dx: p.item.x - pt.x, dz: p.item.z - pt.z };
  api.controls.enabled = false;
  api.canvas.setPointerCapture?.(e.pointerId);
}
function onMove(e) {
  if (!drag || e.pointerId !== drag.id) return;
  e.stopImmediatePropagation();
  const pt = floorAt(e); if (!pt || !sel) return;
  sel.item.x = Math.round((pt.x + drag.dx) / .05) * .05; sel.item.z = Math.round((pt.z + drag.dz) / .05) * .05;
  clampInside(sel.item); moved();
  status('x ' + sel.item.x.toFixed(2) + ' · z ' + sel.item.z.toFixed(2));
}
function onUp(e) {
  if (!drag || e.pointerId !== drag.id) return;
  e.stopImmediatePropagation();
  drag = null; api.controls.enabled = true;
  status('');
}
function onKey(e) {
  if (!state.active || e.target.closest?.('input,textarea,select')) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(false); return; }
  if (!sel) return;
  if (e.key === 'r' || e.key === 'R') { e.preventDefault(); turn(e.shiftKey ? 1 : -1); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); }
  else if (e.key.startsWith('Arrow')) {
    e.preventDefault(); e.stopImmediatePropagation();
    const step = e.shiftKey ? .5 : .1;
    if (e.key === 'ArrowLeft') sel.item.x -= step; else if (e.key === 'ArrowRight') sel.item.x += step;
    else if (e.key === 'ArrowUp') sel.item.z -= step; else sel.item.z += step;
    clampInside(sel.item); moved();
  }
}
function turn(dir) { if (!sel) return; sel.item.r = ((sel.item.r || 0) + dir * Math.PI / 12) % (Math.PI * 2); moved(); }
function del() { if (!sel) return; const id = sel.item.id; select(null); api.remove(id); status('Deleted. Cancel brings it back.'); }
function add(type) {
  const def = api.catalog.find((c) => c.type === type); if (!def) return;
  if (def.one && api.pieces().some((p) => p.item.type === type)) { status('There is already one ' + def.label.toLowerCase() + '.'); return; }
  const t = api.controls.target, item = { x: t.x, z: t.z };
  clampInside(item);
  const p = api.add(type, Math.round(item.x * 20) / 20, Math.round(item.z * 20) / 20, 0);
  if (p) { select(p); status('Added in the middle of the view. Drag it where you want it.'); }
}

/* ---------------------------------------------------------------- open / close */
function open() {
  const make = window.ibaOfficeBasementApi; if (!make) return;
  api = make();
  if (!api.inBasement() || state.active) return;
  css();
  snapshot = api.layout();
  state.active = true;
  api.overview();
  panel = document.createElement('section');
  panel.id = 'iba-bb'; panel.setAttribute('aria-label', 'Build basement');
  panel.innerHTML = '<h3>Build basement</h3><p>Click a piece to pick it, then drag it to move it. Drag the empty floor to move the camera.</p>' +
    '<div class="bb-sel"></div>' +
    '<div class="bb-row"><button type="button" data-turn="-1" data-need-sel title="R">⟲ Turn left</button><button type="button" data-turn="1" data-need-sel title="Shift+R">⟳ Turn right</button><button type="button" class="bb-del" data-del data-need-sel title="Delete key">Delete</button></div>' +
    '<div class="bb-row"><select aria-label="Furniture to add"></select><button type="button" data-add>Add</button></div>' +
    '<div class="bb-row"><button type="button" class="bb-save" data-save>Save</button><button type="button" data-cancel>Cancel</button><button type="button" data-reset title="The basement as it was built">Original layout</button></div><small></small>';
  const list = panel.querySelector('select');
  for (const c of api.catalog) list.add(new Option(c.label, c.type));
  panel.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.turn) turn(+b.dataset.turn);
    else if (b.hasAttribute('data-del')) del();
    else if (b.hasAttribute('data-add')) add(list.value);
    else if (b.hasAttribute('data-cancel')) close(false);
    else if (b.hasAttribute('data-reset')) { select(null); api.apply(api.defaults()); status('Original layout. Save keeps it, Cancel goes back.'); }
    else if (b.hasAttribute('data-save')) {
      b.disabled = true; status('Saving…');
      const where = await api.save();
      b.disabled = false;
      window.ibaOfficeLog?.(where === 'online' ? 'Basement layout saved.' : 'Basement layout saved on this PC only (no connection).');
      close(true);
    }
  });
  (host() || document.body).append(panel);
  select(null);
  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onUp, true);
  window.addEventListener('keydown', onKey, true);
  if (openBtn) openBtn.hidden = true;
}
function close(saved) {
  if (!state.active) return;
  if (!saved && snapshot) api.apply(snapshot);
  select(null);
  state.active = false; drag = null; api.controls.enabled = true;
  panel?.remove(); panel = null;
  window.removeEventListener('pointerdown', onDown, true);
  window.removeEventListener('pointermove', onMove, true);
  window.removeEventListener('pointerup', onUp, true);
  window.removeEventListener('pointercancel', onUp, true);
  window.removeEventListener('keydown', onKey, true);
}

/* ---------------------------------------------------------------- the button (only in the basement) */
setInterval(() => {
  const office = host(), make = window.ibaOfficeBasementApi;
  const show = !!(office && !office.hidden && make && !state.active);
  let inside = false;
  if (show) { try { const a = make(); inside = a.inBasement() && !a.busy() && (!a.owner || a.owner()); } catch (_) {} }
  if (!openBtn && inside) {
    css();
    openBtn = document.createElement('button'); openBtn.type = 'button'; openBtn.id = 'iba-bb-open';
    openBtn.textContent = '🛠 Build basement'; openBtn.onclick = open;
  }
  if (openBtn) { if (inside && openBtn.parentElement !== office) office.append(openBtn); openBtn.hidden = !inside; }
  if (state.active && office?.hidden) close(false);
}, 600);

window.ibaBasementBuild = Object.assign(state, { open, close });

/* ================================================================ p351 (martin): "it should be invited to come in basement"
   Irwin, in the basement, presses Invite and picks a person who has the office open. They get "Irwin invites you to the
   basement game room. Join / No thanks". Join = the loft view for the visit, they ride the main lift down and both see
   each other live there (air hockey: 2 players, js/iba-office-arcade.js). The private lift and passage stay Irwin's.
   Invites ride on the live record (window.ibaOfficeNet, js/iba-office.js): Irwin's inv = { key: 1 }, the guest's bg = host. */
const VCSS = `
#iba-bv-open{position:absolute;right:16px;bottom:160px;z-index:30;min-height:40px;padding:6px 16px;border-radius:10px;border:1px solid #ff3fd8;background:#1d1024e6;color:#ffc2f3;font:700 13px system-ui;cursor:pointer;box-shadow:0 6px 18px #0006}
#iba-bv-open[hidden],#iba-bv-leave[hidden]{display:none}
#iba-bv-leave{position:absolute;right:16px;bottom:110px;z-index:30;min-height:40px;padding:6px 16px;border-radius:10px;border:1px solid #c9a95c;background:#1b1a14e6;color:#f1d993;font:700 13px system-ui;cursor:pointer}
#iba-bv{position:absolute;right:16px;bottom:210px;z-index:31;width:300px;max-height:60vh;overflow:auto;padding:12px;border-radius:14px;background:#140c1cf0;border:1px solid #6b3d7a;color:#f2e8f6;font:500 13px/1.4 system-ui;box-shadow:0 10px 30px #0008}
#iba-bv h3{margin:0 0 4px;font:800 15px system-ui;color:#ffc2f3}
#iba-bv p{margin:0 0 8px;color:#c7b2d0;font-size:12px}
#iba-bv ul{list-style:none;margin:0;padding:0}
#iba-bv li{display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px solid #ffffff14}
#iba-bv li span{flex:1;min-width:0}
#iba-bv li em{display:block;font-style:normal;font-size:11px;color:#a993b3}
#iba-bv button,#iba-bv-ask button{min-height:34px;border:1px solid #7a4a8a;border-radius:8px;background:#2a1636;color:inherit;font:inherit;padding:4px 12px;cursor:pointer}
#iba-bv button.on{background:#5a1f55;border-color:#ff3fd8}
#iba-bv-ask{position:fixed;inset:18% auto auto 50%;margin:0;transform:translateX(-50%);width:min(380px,calc(100vw - 40px));padding:16px;border-radius:16px;background:#140c1cf5;border:1px solid #ff3fd8;color:#f2e8f6;font:500 14px/1.45 system-ui;box-shadow:0 0 0 1px #3ff0ff55,0 18px 40px #000a;text-align:center}
#iba-bv-ask::backdrop{background:#0005}
#iba-bv-ask b{color:#ffc2f3}
#iba-bv-ask div{display:flex;gap:8px;justify-content:center;margin-top:12px}
#iba-bv-ask .yes{background:#2c6b56;border-color:#5ec79f;font-weight:700}
`;
const visit = { invited: {}, guestOf: null, declined: {}, asking: null, pendingTable: null };
const net = () => window.ibaOfficeNet;
function vcss() { if (document.getElementById('iba-bv-css')) return; const st = document.createElement('style'); st.id = 'iba-bv-css'; st.textContent = VCSS; document.head.append(st); }
function first(n) { return String(n || 'Someone').split(/\s+/)[0]; }
function fresh(r) { return r && typeof r.x === 'number'; }
function workEnd(now = Date.now()) {
  const day = Math.floor((now + 3 * 3600000) / 86400000) * 86400000;
  return now >= day + 5 * 3600000 && now < day + 15 * 3600000 ? day + 15 * 3600000 : 0;
}
function validGrant(grant) { return grant === 1 || !!(grant?.match && grant.until && grant.until === workEnd()); }
function activeGuest() {
  const guest = window.ibaBasementGuest;
  return guest && (!guest.match || validGrant(guest)) ? guest : null;
}
window.ibaBasementVisit = {
  // my basement position is sent live only while a visit is on (Irwin with an invite out, or the guest)
  sharing: () => !!visit.guestOf || Object.keys(visit.invited).length > 0,
  state: visit,
  activeGuest,
  canChallenge: () => !!(workEnd() && window.ibaOfficeBasementApi?.()?.owner()),
  challenge(key, table) {
    const record = net()?.recs()[key], until = workEnd();
    // p361 (martin): anyone online in chat can be challenged, not only people with the office open
    const chat = (net()?.online?.() || []).find((x) => x.key === key);
    if (!this.canChallenge() || key === net()?.key() || (!(fresh(record) && !record.h) && !chat)) return null;
    const existing = visit.invited[key];
    if (existing?.table === table && validGrant(existing)) return existing;
    const grant = { match: (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)), until, table };
    visit.invited[key] = grant;
    sendInvites(); drawPanel();
    // office closed on their side: a challenge card through the request system (js/iba-asks.js) opens it
    if (!fresh(record) && chat?.name && window.ibaAsks?.send) window.ibaAsks.send({ to: chat.name, kind: 'now', status: 'Air hockey challenge', note: 'Air hockey in the basement game room' }).catch((e) => console.warn('[basement] challenge card', e));
    return grant;
  }
};
// ---- Irwin's side
function sendInvites() { const keys = Object.keys(visit.invited); net()?.set('inv', keys.length ? Object.fromEntries(keys.map((k) => [k, visit.invited[k]?.match ? visit.invited[k] : 1])) : null); }
let vPanel = null, vBtn = null;
function drawPanel() {
  if (!vPanel) return;
  const recs = net()?.recs() || {}, mine = net()?.key();
  const keys = Object.keys(recs).filter((k) => k !== mine && fresh(recs[k]));
  Object.keys(visit.invited).forEach((k) => { if (!keys.includes(k)) keys.push(k); });
  const sig = keys.map((k) => [k, recs[k]?.n, recs[k]?.bg, (recs[k]?.ly ?? 0) < -.3, !!visit.invited[k]].join('|')).join(';');
  if (sig === vPanel.dataset.sig) return; // redraw only when something changed (a click must not land on a removed button)
  vPanel.dataset.sig = sig;
  const ul = vPanel.querySelector('ul'); ul.textContent = '';
  if (!keys.length) { const li = document.createElement('li'); li.textContent = 'Nobody else has the office open right now.'; ul.append(li); }
  for (const k of keys) {
    const r = recs[k], li = document.createElement('li'), sp = document.createElement('span'), b = document.createElement('button');
    sp.textContent = r?.n || k;
    const em = document.createElement('em');
    em.textContent = !r ? 'Left the office' : r.bg === mine ? (r.ly < -.3 ? 'In the basement' : 'On the way down') : visit.invited[k] ? 'Invited, waiting…' : 'In the office';
    sp.append(em);
    b.type = 'button'; b.textContent = visit.invited[k] ? (r?.bg === mine ? 'End visit' : 'Cancel') : 'Invite';
    b.className = visit.invited[k] ? 'on' : '';
    b.onclick = () => { if (visit.invited[k]) delete visit.invited[k]; else visit.invited[k] = r?.n || k; sendInvites(); drawPanel(); };
    li.append(sp, b); ul.append(li);
  }
}
function togglePanel() {
  if (vPanel) { vPanel.remove(); vPanel = null; return; }
  vcss();
  vPanel = document.createElement('section'); vPanel.id = 'iba-bv'; vPanel.setAttribute('aria-label', 'Invite to the basement');
  vPanel.innerHTML = '<h3>Invite to the game room</h3><p>They get a message and come down by the main lift. Your private lift stays yours. Play air hockey together: both open the table.</p><ul></ul><div style="margin-top:8px;text-align:right"><button type="button" data-x>Close</button></div>';
  vPanel.querySelector('[data-x]').onclick = togglePanel;
  (host() || document.body).append(vPanel); drawPanel();
}
// ---- the guest's side
function ask(hostKey, rec, grant) {
  if (visit.asking) return;
  vcss();
  const d = document.createElement('dialog'); d.id = 'iba-bv-ask'; d.setAttribute('aria-label', 'Basement invitation');
  d.innerHTML = '<div style="font-size:30px;margin:0">🕹️</div><p><b></b> invites you to the basement game room.</p><div><button type="button" class="yes">Join</button><button type="button" class="no">No thanks</button></div>';
  d.querySelector('b').textContent = first(rec.n);
  if (grant.match) d.querySelector('p').lastChild.textContent = ' challenges you to air hockey. The main lift takes you down to the table. Basement access ends at 6:00 PM Qatar time.';
  d.dataset.match = grant.match || '';
  d.querySelector('.yes').onclick = () => {
    d.remove(); visit.asking = null;
    const current = net()?.recs()[hostKey]?.inv?.[net()?.key()];
    if (validGrant(current) && current.match === grant.match) join(hostKey, rec.n, grant);
  };
  d.querySelector('.no').onclick = () => { d.remove(); visit.asking = null; visit.declined[hostKey] = grant.match || 1; };
  d.oncancel = (event) => { event.preventDefault(); d.querySelector('.no').click(); };
  document.body.append(d); visit.asking = d; d.showModal();
  // they pressed Play on the challenge card a moment ago: no second question
  if (grant.match && window.ibaBasementAutoJoin && Date.now() - window.ibaBasementAutoJoin < 5 * 60000) { window.ibaBasementAutoJoin = 0; d.querySelector('.yes').click(); }
}
function join(hostKey, name, grant) {
  visit.guestOf = hostKey;
  visit.pendingTable = grant.match ? grant.table : null;
  window.ibaBasementGuest = { host: hostKey, name: String(name || ''), ...(grant.match ? grant : {}) };
  net()?.set('bg', hostKey);
  window.ibaOfficeReal?.visit?.();
  let tries = 0;
  const go = setInterval(() => {
    const make = window.ibaOfficeBasementApi; tries++;
    if (tries > 120 || !visit.guestOf) { clearInterval(go); return; }
    try { const a = make && make(); if (a && a.room && a.floor() != null) { clearInterval(go); a.arrive(); } } catch (_) {}
  }, 500);
}
function leave(why) {
  if (!visit.guestOf) return;
  const was = visit.guestOf;
  visit.guestOf = null; visit.declined[was] = window.ibaBasementGuest?.match || 1;
  visit.pendingTable = null;
  window.ibaBasementGuest = null;
  net()?.set('bg', null); net()?.set('g', null);
  document.getElementById('iba-arcade2')?.close?.();
  if (why) window.ibaOfficeLog?.(why);
  window.ibaOfficeReal?.visit?.();
}
window.addEventListener('iba-office-live', (e) => {
  const { key, rec } = e.detail || {}, mine = net()?.key(); if (!key || !mine) return;
  const grant = rec?.inv?.[mine], invitesMe = validGrant(grant);
  if (visit.guestOf === key && !invitesMe && (rec || !activeGuest()?.match)) { leave(rec ? first(rec.n) + ' ended the basement visit.' : 'The basement visit ended (the host left the office).'); return; }
  if (!invitesMe) { delete visit.declined[key]; if (visit.asking && visit.asking.dataset.host === key) { visit.asking.remove(); visit.asking = null; } return; }
  if (visit.asking?.dataset.host === key && visit.asking.dataset.match !== (grant.match || '')) { visit.asking.remove(); visit.asking = null; }
  if (!visit.guestOf && visit.declined[key] !== (grant.match || 1) && !window.ibaBasementBuild?.active) { ask(key, rec, grant); if (visit.asking) visit.asking.dataset.host = key; }
  if (vPanel) drawPanel();
});
// a guest whose host's record went quiet (no heartbeat for 70 s) also ends the visit
let vLeaveBtn = null;
setInterval(() => {
  const expired = Object.keys(visit.invited).filter((key) => visit.invited[key]?.match && !validGrant(visit.invited[key]));
  for (const key of expired) delete visit.invited[key];
  if (expired.length) sendInvites();
  if (visit.asking?.dataset.match && !workEnd()) { visit.asking.remove(); visit.asking = null; }
  const office = host(), make = window.ibaOfficeBasementApi;
  let a = null; try { a = office && !office.hidden && make ? make() : null; } catch (_) {}
  const owner = !!(a && a.owner && a.owner()), inside = !!(a && a.inBasement() && !a.busy());
  // Irwin: Invite button in the basement
  if (owner && inside && !state.active) {
    if (!vBtn) { vcss(); vBtn = document.createElement('button'); vBtn.type = 'button'; vBtn.id = 'iba-bv-open'; vBtn.onclick = togglePanel; }
    const n = Object.keys(visit.invited).length; vBtn.textContent = n ? '👋 Invite (' + n + ')' : '👋 Invite';
    if (vBtn.parentElement !== office) office.append(vBtn); vBtn.hidden = false;
  } else { if (vBtn) vBtn.hidden = true; if (vPanel && !(owner && inside)) togglePanel(); }
  if (vPanel) drawPanel();
  // the guest: Leave basement button; also the build button is Irwin's only
  if (openBtn && a && !owner) openBtn.hidden = true;
  if (visit.guestOf) {
    const guest = activeGuest();
    if (!guest) { leave('Your air hockey basement access ended at 6:00 PM Qatar time.'); return; }
    if (inside && visit.pendingTable && window.ibaOfficeArcade?.openChallenge(visit.pendingTable)) visit.pendingTable = null;
    const recs = net()?.recs() || {};
    if (!recs[visit.guestOf] && !guest.match) { leave('The basement visit ended (the host left the office).'); return; }
    if (!vLeaveBtn) { vcss(); vLeaveBtn = document.createElement('button'); vLeaveBtn.type = 'button'; vLeaveBtn.id = 'iba-bv-leave'; vLeaveBtn.textContent = '⬆ Leave basement'; vLeaveBtn.onclick = () => leave('You left the basement.'); }
    if (office && vLeaveBtn.parentElement !== office) office.append(vLeaveBtn); vLeaveBtn.hidden = !office || office.hidden;
  } else if (vLeaveBtn) vLeaveBtn.hidden = true;
}, 700);
})();
