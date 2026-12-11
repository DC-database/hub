/* ==========================================================================
   js/iba-office-homebuild.js - Build house (martin 2026-12-10: "make it build available so I can save it properly,
   add furniture or remove or position it correctly"). Super Admin only, inside his private house (floors 0-2).
   - Tap / click a piece to pick it, drag it to move it (snaps to 5 cm), Turn left / right (R / Shift+R, 15 degrees).
   - Remove (Delete key), Add from the furniture list (lands where you look, on your floor).
   - Save keeps the layout online (system_settings/office_home_v1) and on this PC, so PC and phone match. Cancel puts it back.
   The pieces, their walk blockers, seats, TV screens and bed spots live in js/iba-office-real.js (window.ibaOfficeHomeApi).
   ========================================================================== */
(function () {
'use strict';
if (window.ibaHomeBuild) return;
const CSS = `
#iba-hb-open{position:absolute;right:16px;top:120px;z-index:30;min-height:40px;padding:6px 14px;border-radius:10px;border:1px solid #c9a95c;background:#1b1a14e6;color:#f1d993;font:700 13px system-ui;cursor:pointer;box-shadow:0 6px 18px #0006}
#iba-hb-open[hidden]{display:none}
#iba-hb{position:absolute;left:12px;top:64px;z-index:31;width:min(300px,calc(100vw - 24px));padding:12px;border-radius:14px;background:#0e1620ee;border:1px solid #3d5b6c;color:#e6eef4;font:500 13px/1.4 system-ui;box-shadow:0 10px 30px #0008}
#iba-hb h3{margin:0 0 4px;font:800 15px system-ui;color:#f1d993}
#iba-hb p{margin:0 0 6px;color:#a9bac7;font-size:12px}
#iba-hb .hb-sel{min-height:22px;margin:4px 0;font-weight:700;color:#8ee6f0}
#iba-hb .hb-row{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}
#iba-hb button,#iba-hb select{min-height:36px;border:1px solid #456474;border-radius:8px;background:#1a3040;color:inherit;font:inherit;padding:4px 10px;cursor:pointer}
#iba-hb select{flex:1;min-width:0}
#iba-hb button:disabled{opacity:.45;cursor:default}
#iba-hb .hb-save{background:#2c6b56;border-color:#5ec79f;font-weight:700}
#iba-hb .hb-del{border-color:#a5515a;color:#ffb3b9}
#iba-hb small{display:block;margin-top:4px;color:#9fb0bf;min-height:1.2em}
#iba-hb.min .hb-more{display:none}
#iba-office.iba-hb-on .iba-real-labels,#iba-office.iba-hb-on .iba-real-labels *{pointer-events:none!important}
`;
let api = null, panel = null, openBtn = null, sel = null, helper = null, snapshot = null, drag = null, fl = 0;
const state = { active: false };
window.ibaHomeBuild = state;
function css() { if (document.getElementById('iba-hb-css')) return; const st = document.createElement('style'); st.id = 'iba-hb-css'; st.textContent = CSS; document.head.append(st); }
function host() { return document.getElementById('iba-office'); }
function status(t) { if (panel) panel.querySelector('small').textContent = t || ''; }
function ray(e) { const r = api.canvas.getBoundingClientRect(), THREE = api.THREE, rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), api.camera); return rc; }
function pieceAt(e) {
  // p438 (martin: "in the MEP Manager office I can't pick the desk or the chair"): pick on ANY floor you can see, not only
  // the floor you stand on (from the ground floor the mezzanine offices are in view). Hidden floors / pieces never catch a tap.
  const floors = api.zone === 'office' ? [0, 1] : [0, 1, 2], list = floors.flatMap((f) => api.pieces(f));
  const shown = (o) => { for (let x = o; x; x = x.parent) if (x.visible === false) return false; return true; };
  const hits = ray(e).intersectObjects(list.map((p) => p.group), true).filter((h) => h.object.isMesh && h.object.material?.visible !== false && shown(h.object));
  for (const h of hits) { let o = h.object; while (o && !o.userData.homePiece) o = o.parent; if (!o) continue; const p = list.find((q) => q.group === o); if (!p) continue;
    if (p.kids?.length && h.point.y - api.y(p.item.fl) > 1.75) continue; // p437: the cubicle lights / posts over a desk never hide the desk under them
    return p; }
  return null;
}
function title() { return api.zone === 'office' ? 'Build office · ' + ['Ground floor', 'Mezzanine'][fl] : 'Build house · ' + ['Ground floor', '1st floor', '2nd floor'][fl]; }
function floorAt(e) { const THREE = api.THREE, pt = new THREE.Vector3(); return ray(e).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -api.y(fl)), pt) ? pt : null; }
const NAMES = { rug: 'Rug', lSofa: 'L-sofa', sofa: 'Sofa', armchair: 'Armchair', coffeeTable: 'Coffee table', homeTv: 'TV', homePlant: 'Plant', homeBunk: 'Bunk bed', homeWardrobe: 'Wardrobe', homeBed: 'Bed', homeNight: 'Nightstand', homeDesk: 'Desk', shelf: 'Shelf', dining: 'Dining table',
  workstation: 'Desk + chair (workstation)', desk: 'Desk', officeChair: 'Office chair', guestChair: 'Guest chair', credenza: 'Credenza / drawers', printerBox: 'Printer', waterCooler: 'Water cooler', serverRack: 'Server rack', pantryCounter: 'Pantry counter', roundTable: 'Round table + chairs', loftBeanbag: 'Bean bag', loftCubeBlock: 'Cubicle block (all its desks)', meetingTable: 'Meeting table + chairs', receptionDesk: 'Reception desk', irwinDrawerBox: 'Drawers', deskScreen: 'Desk screen', procScreen: 'Desk screen', whiteboard: 'Whiteboard', floorLamp: 'Floor lamp', tvUnit: 'TV unit', plant: 'Plant', cubeDesk: 'Cubicle L-desk', cubeCapDesk: 'Cubicle L-desk', cubePrinter: 'Printer', cubeCabinet: 'File cabinet' }; // p436, p437
function label(p) { return api.catalog.find((c) => c.type === p.item.type)?.label || NAMES[p.item.type] || p.item.type; }
function select(p) {
  sel = p;
  if (p && p.item.fl !== fl) { fl = p.item.fl; const h = panel?.querySelector('h3'); if (h) h.textContent = title(); } // p438: dragging / Add follow the picked piece's floor
  if (helper) { helper.removeFromParent(); helper = null; }
  if (p) { helper = new api.THREE.BoxHelper(p.group, 0x6af5ce); api.scene.add(helper); }
  panel.querySelector('.hb-sel').textContent = p ? label(p) : 'Nothing picked. Tap a piece.';
  panel.querySelectorAll('[data-need-sel]').forEach((b) => { b.disabled = !p; });
}
function moved() { if (sel) { api.place(sel); helper?.update(); } }
function clampInside(item) { const b = api.bounds(fl); item.x = Math.min(b.right - .3, Math.max(b.left + .3, item.x)); item.z = Math.min(b.front - .3, Math.max(b.back + .3, item.z)); }
function onDown(e) {
  if (!state.active || e.target !== api.canvas || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const p = pieceAt(e); if (!p) return; // empty floor: the camera moves as usual
  e.stopImmediatePropagation(); e.preventDefault();
  select(p);
  const pt = floorAt(e); if (!pt) return;
  drag = { id: e.pointerId, dx: p.item.x - pt.x, dz: p.item.z - pt.z };
  api.controls.enabled = false; api.canvas.setPointerCapture?.(e.pointerId);
}
function onMove(e) {
  if (!drag || e.pointerId !== drag.id) return;
  e.stopImmediatePropagation();
  const pt = floorAt(e); if (!pt || !sel) return;
  sel.item.x = Math.round((pt.x + drag.dx) / .05) * .05; sel.item.z = Math.round((pt.z + drag.dz) / .05) * .05;
  clampInside(sel.item); moved();
}
function onUp(e) { if (!drag || e.pointerId !== drag.id) return; e.stopImmediatePropagation(); drag = null; api.controls.enabled = true; }
function onKey(e) {
  if (!state.active || e.target.closest?.('input,textarea,select')) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(false); return; }
  if (!sel) return;
  if (e.key === 'r' || e.key === 'R') { e.preventDefault(); e.stopImmediatePropagation(); turn(e.shiftKey ? 1 : -1); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); }
  else if (e.key.startsWith('Arrow')) { e.preventDefault(); e.stopImmediatePropagation(); const s = e.shiftKey ? .5 : .05;
    if (e.key === 'ArrowLeft') sel.item.x -= s; else if (e.key === 'ArrowRight') sel.item.x += s; else if (e.key === 'ArrowUp') sel.item.z -= s; else sel.item.z += s; clampInside(sel.item); moved(); }
}
function turn(dir) { if (!sel) return; sel.item.r = ((sel.item.r || 0) + dir * Math.PI / 12) % (Math.PI * 2); moved(); }
function del() { if (!sel) return; const id = sel.item.id; select(null); api.remove(id); status('Removed. Cancel brings it back.'); }
function add(type) {
  const t = api.controls.target, item = { x: t.x, z: t.z }; clampInside(item);
  const p = api.add(type, fl, Math.round(item.x * 20) / 20, Math.round(item.z * 20) / 20, 0);
  if (p) { select(p); status('Added where you look. Drag it into place.'); }
}
function open() {
  const make = window.ibaOfficeHomeApi; if (!make || state.active) return;
  api = make(); const f = api.floor(); if (f == null) return;
  fl = f; css(); snapshot = api.layout(); state.active = true; api.overview();
  panel = document.createElement('section'); panel.id = 'iba-hb'; panel.setAttribute('aria-label', 'Build house');
  const office = api.zone === 'office'; // p435: the same Build works in the office; p436: every piece (desks, cubicles, reception, printer too)
  panel.innerHTML = '<h3>' + title() + '</h3><p class="hb-more">Tap a piece to pick it, drag it to move it. Drag the empty floor to move the camera. You can pick pieces on any floor you can see.' + (office ? ' Everything moves: pick a chair, a desk or a table on its own; pick a cubicle wall to move the whole block (its desks and chairs come along). ★ = realistic 3D model. Everyone sees the office as you save it.' : '') + '</p>' +
    '<div class="hb-sel"></div>' +
    '<div class="hb-row"><button type="button" data-turn="-1" data-need-sel title="R">⟲ Turn</button><button type="button" data-turn="1" data-need-sel title="Shift+R">⟳ Turn</button><button type="button" class="hb-del" data-del data-need-sel title="Delete">Remove</button></div>' +
    '<div class="hb-row hb-more"><select aria-label="Furniture to add"></select><button type="button" data-add>Add</button></div>' +
    '<div class="hb-row"><button type="button" class="hb-save" data-save>Save</button><button type="button" data-cancel>Cancel</button><button type="button" class="hb-more" data-reset title="As it was built">Original</button><button type="button" data-min title="Smaller panel">▾</button></div><small></small>';
  const list = panel.querySelector('select'); for (const c of api.catalog) list.add(new Option(c.label, c.type));
  panel.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.turn) turn(+b.dataset.turn);
    else if (b.hasAttribute('data-del')) del();
    else if (b.hasAttribute('data-add')) add(list.value);
    else if (b.hasAttribute('data-cancel')) close(false);
    else if (b.hasAttribute('data-min')) { panel.classList.toggle('min'); b.textContent = panel.classList.contains('min') ? '▴' : '▾'; }
    else if (b.hasAttribute('data-reset')) { select(null); api.apply(api.defaults()); status('Original layout. Save keeps it, Cancel goes back.'); }
    else if (b.hasAttribute('data-save')) { b.disabled = true; status('Saving…'); const where = await api.save(); b.disabled = false;
      const what = api.zone === 'office' ? 'Office' : 'House';
      window.ibaOfficeLog?.(where === 'online' ? what + ' layout saved (PC and phone).' : what + ' layout saved on this device only (no connection).'); close(true); }
  });
  (host() || document.body).append(panel); select(null); host()?.classList.add('iba-hb-on'); // p437: room names / cabinet numbers never cover a piece while building
  window.addEventListener('pointerdown', onDown, true); window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true); window.addEventListener('pointercancel', onUp, true); window.addEventListener('keydown', onKey, true);
  if (openBtn) openBtn.hidden = true;
}
function close(saved) {
  if (!state.active) return;
  if (!saved && snapshot) api.apply(snapshot);
  select(null); state.active = false; drag = null; api.controls.enabled = true;
  panel?.remove(); panel = null; host()?.classList.remove('iba-hb-on');
  window.removeEventListener('pointerdown', onDown, true); window.removeEventListener('pointermove', onMove, true);
  window.removeEventListener('pointerup', onUp, true); window.removeEventListener('pointercancel', onUp, true); window.removeEventListener('keydown', onKey, true);
}
setInterval(() => {
  const office = host(), make = window.ibaOfficeHomeApi;
  let inside = false, zone = 'home';
  if (office && !office.hidden && make && !state.active) { try { const a = make(); inside = a.floor() != null && !a.busy(); zone = a.zone; } catch (_) {} }
  if (!openBtn && inside) { css(); openBtn = document.createElement('button'); openBtn.type = 'button'; openBtn.id = 'iba-hb-open'; openBtn.onclick = open; }
  if (openBtn && inside) openBtn.textContent = zone === 'office' ? '🛠 Build office' : '🛠 Build house';
  if (openBtn) { if (inside && openBtn.parentElement !== office) office.append(openBtn); openBtn.hidden = !inside; }
  if (state.active && (office?.hidden || (api && api.floor() == null && !drag))) close(false);
}, 600);
window.ibaHomeBuild = Object.assign(state, { open, close });
})();
