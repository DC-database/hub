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
  if (show) { try { const a = make(); inside = a.inBasement() && !a.busy(); } catch (_) {} }
  if (!openBtn && inside) {
    css();
    openBtn = document.createElement('button'); openBtn.type = 'button'; openBtn.id = 'iba-bb-open';
    openBtn.textContent = '🛠 Build basement'; openBtn.onclick = open;
  }
  if (openBtn) { if (inside && openBtn.parentElement !== office) office.append(openBtn); openBtn.hidden = !inside; }
  if (state.active && office?.hidden) close(false);
}, 600);

window.ibaBasementBuild = Object.assign(state, { open, close });
})();
