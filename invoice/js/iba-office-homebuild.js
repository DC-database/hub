/* ==========================================================================
   js/iba-office-homebuild.js - Build house (martin 2026-12-10: "make it build available so I can save it properly,
   add furniture or remove or position it correctly"). Super Admin only, inside his private house (floors 0-2).
   - Tap / click a piece to pick it, drag it to move it (snaps to 5 cm), Turn left / right (R / Shift+R, 15 degrees).
   - Choose a floor before selecting or adding furniture. Desk monitors can move and turn independently.
   - Save keeps the layout online (system_settings/office_home_v1) and on this PC, so PC and phone match. Cancel puts it back.
   The pieces, their walk blockers, seats, TV screens and bed spots live in js/iba-office-real.js (window.ibaOfficeHomeApi).
   ========================================================================== */
(function () {
'use strict';
if (window.ibaHomeBuild) return;
const CSS = `
#iba-hb-open{position:absolute;right:16px;top:120px;z-index:30;min-height:40px;padding:6px 14px;border-radius:10px;border:1px solid #c9a95c;background:#1b1a14e6;color:#f1d993;font:700 13px system-ui;cursor:pointer;box-shadow:0 6px 18px #0006}
#iba-hb-open[hidden]{display:none}
#iba-hb{position:absolute;left:50%;bottom:max(12px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:31;width:min(820px,calc(100% - 24px));max-height:45%;overflow:auto;box-sizing:border-box;padding:12px 16px;border-radius:16px;background:#111d27f5;border:1px solid #56717f;color:#eef4f7;font:500 13px/1.4 system-ui;box-shadow:0 12px 36px #0009}
#iba-hb header{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
#iba-hb header label{margin-inline:auto}
#iba-hb .hb-tools{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0}
#iba-hb .hb-tools button{flex:none}
#iba-hb .hb-tools .hb-del{margin-inline-start:auto}
#iba-hb .hb-catalog{display:flex;gap:6px;flex:1;min-width:180px}
#iba-hb .hb-footer{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#iba-hb small:empty{display:none}
@media(max-width:560px){#iba-hb{padding:9px;max-height:52%}#iba-hb header label{margin-inline:0}#iba-hb .hb-tools .hb-del{margin-inline-start:0}#iba-hb .hb-catalog{flex-basis:100%}}
#iba-hb h3{margin:0 0 4px;font:800 15px system-ui;color:#f1d993}
#iba-hb .hb-sel{min-height:22px;margin:4px 0;font-weight:700;color:#8ee6f0}
#iba-hb label{display:flex;align-items:center;gap:8px}
#iba-hb .hb-row[hidden],#iba-hb select[hidden]{display:none}
#iba-hb .hb-row{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}
#iba-hb button,#iba-hb select{min-height:36px;border:1px solid #456474;border-radius:8px;background:#1a3040;color:inherit;font:inherit;padding:4px 10px;cursor:pointer}
#iba-hb select{flex:1;min-width:0}
#iba-hb button:disabled{opacity:.45;cursor:default}
#iba-hb .hb-save{background:#2c6b56;border-color:#5ec79f;font-weight:700}
#iba-hb .hb-del{border-color:#a5515a;color:#ffb3b9}
#iba-hb small{display:block;margin-top:4px;color:#9fb0bf;min-height:1.2em}
#iba-office.iba-hb-on :is(.iba-off-top,.iba-off-side,.iba-off-cmd,.iba-real-labels,.iba-real-tod,.iba-real-panel-tab,.iba-real-floor-marker,.iba-real-zoom,.iba-real-stick,.iba-real-acts,.iba-oc-bar,.iba-oc-win){display:none!important}
#iba-office.iba-hb-on .iba-off-body{grid-template-columns:minmax(0,1fr)}
`;
let api = null, panel = null, openBtn = null, sel = null, helper = null, snapshot = null, drag = null, fl = 0, clip = null, room = null;
const state = { active: false };
window.ibaHomeBuild = state;
function css() { if (document.getElementById('iba-hb-css')) return; const st = document.createElement('style'); st.id = 'iba-hb-css'; st.textContent = CSS; document.head.append(st); }
function host() { return document.getElementById('iba-office'); }
function status(t) { if (panel) panel.querySelector('small').textContent = t || ''; }
// p537 (martin: "edit base on the department"): Build office > Room. Only that room shows and only its furniture can be picked.
const PROPS = new Set(['deskKeys', 'deskMouse', 'deskComputer', 'deskLight', 'deskPapers', 'deskBin']);
function inRoom(x, z, r = room, m = .3) { return !r || (x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m); }
function roomPieces() { return api.pieces(fl).filter((p) => inRoom(p.item.x, p.item.z)); }
function ray(e) { const r = api.canvas.getBoundingClientRect(), THREE = api.THREE, rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), api.camera); return rc; }
function pieceAt(e) {
  const list = roomPieces();
  const shown = (o) => { for (let x = o; x; x = x.parent) if (x.visible === false) return false; return true; };
  const hits = ray(e).intersectObjects(list.map((p) => p.group), true).filter((h) => h.object.isMesh && h.object.material?.visible !== false && shown(h.object));
  for (const h of hits) { let o = h.object; while (o && !o.userData.homePiece) o = o.parent; if (!o) continue; const p = list.find((q) => q.group === o); if (!p) continue;
    if (p.kids?.length && h.point.y - api.y(p.item.fl) > 1.75) continue; // p437: the cubicle lights / posts over a desk never hide the desk under them
    return p; }
  return null;
}
function floorNames() {
  return api.zone === 'office' ? ['Ground floor', '1st floor (Mezzanine)', 'Rooftop garden'] : ['Ground floor', '1st floor', '2nd floor'];
}
function floorAt(e) { const THREE = api.THREE, pt = new THREE.Vector3(); return ray(e).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(api.y(fl) + (sel?.support?.surface.height || 0))), pt) ? pt : null; }
const NAMES = { deskKeys: 'Keyboard', deskMouse: 'Mouse', deskComputer: 'Desk computer and monitors', deskLight: 'Desk lamp', deskPapers: 'Desk papers', deskBin: 'Trash can', roofBench: 'Rooftop bench', roofPlanter: 'Rooftop planter', rug: 'Rug', lSofa: 'L-sofa', sofa: 'Sofa', armchair: 'Armchair', coffeeTable: 'Coffee table', homeTv: 'TV', homePlant: 'Plant', homeBunk: 'Bunk bed', homeWardrobe: 'Wardrobe', homeBed: 'Bed', homeNight: 'Nightstand', homeDesk: 'Desk', shelf: 'Shelf', dining: 'Dining table',
  loftInfoPod: 'IBA Information pod', workstation: 'Desk + chair (workstation)', desk: 'Desk', officeChair: 'Office chair', guestChair: 'Guest chair', credenza: 'Credenza / drawers', printerBox: 'Printer', waterCooler: 'Water cooler', serverRack: 'Server rack', pantryCounter: 'Pantry counter', roundTable: 'Round table + chairs', loftBeanbag: 'Bean bag', loftCubeBlock: 'Cubicle block (all its desks)', meetingTable: 'Meeting table + chairs', receptionDesk: 'Reception desk', irwinDrawerBox: 'Drawers', deskScreen: 'Desk screen', procScreen: 'Desk screen', whiteboard: 'Whiteboard', floorLamp: 'Floor lamp', tvUnit: 'TV unit', plant: 'Plant', cubeDesk: 'Cubicle L-desk', cubeCapDesk: 'Cubicle L-desk', cubePrinter: 'Printer', cubeCabinet: 'File cabinet' }; // p436, p437
function label(p) { const t = String(p.item.type); if (t.startsWith('copy:')) { const src = api.pieces(p.item.fl).find((q) => q.item.id === t.slice(5)); return (src ? label(src) : 'Furniture') + ' (copy)'; } return api.catalog.find((c) => c.type === p.item.type)?.label || NAMES[p.item.type] || p.item.type; }
function select(p) {
  sel = p;
  if (helper) { helper.removeFromParent(); helper.geometry.dispose(); helper.material.dispose(); helper = null; }
  if (p) { helper = new api.THREE.BoxHelper(p.group, 0x6af5ce); api.scene.add(helper); }
  panel.querySelector('.hb-sel').textContent = p ? label(p) : 'Nothing picked. Tap a piece.';
  panel.querySelectorAll('[data-need-sel]').forEach((b) => { b.disabled = !p; });
  const screens = panel.querySelector('[data-screens]');
  const picker = screens.querySelector('select');
  picker.replaceChildren(...(p?.monitors || []).map((_, i) => new Option('Monitor ' + (i + 1), i)));
  picker.hidden = picker.options.length < 2;
  screens.hidden = !picker.options.length;
  const accessories = panel.querySelector('[data-desk-accessories]');
  const parts = accessories.querySelector('select');
  const desk = p?.desk || p;
  const choices = desk?.deskParts?.filter((part) => !part.item.gone) || [];
  accessories.hidden = !choices.length;
  parts.replaceChildren(...[desk, ...choices].filter(Boolean).map((piece) => new Option(label(piece), piece.item.id)));
  if (p) parts.value = p.item.id;
  if (room) fillRoomPieces();
}
function moved() { if (sel) { api.constrainDeskAccessory(sel); api.place(sel); helper?.update(); } }
function clampInside(item) { const b = room ? { left: room.x0 + .05, right: room.x1 - .05, back: room.z0 + .05, front: room.z1 - .05 } : api.bounds(fl); item.x = Math.min(b.right - .3, Math.max(b.left + .3, item.x)); item.z = Math.min(b.front - .3, Math.max(b.back + .3, item.z)); }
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
  if (!state.active) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(false); return; }
  if (e.target.closest?.('input,textarea,select')) return;
  const k = (e.key || '').toLowerCase();
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === 'v' || ((k === 'c' || k === 'd') && sel))) { // p439: Ctrl+C / Ctrl+V (and Ctrl+D) duplicate furniture
    e.preventDefault(); e.stopImmediatePropagation();
    if (k === 'c') { if (sel) { clip = sel.item.id; status(label(sel) + ' copied. Ctrl+V pastes a copy.'); } }
    else if (k === 'd') duplicate(sel);
    else duplicate(api.pieces(fl).find((p) => p.item.id === clip) || null);
    return;
  }
  if (!sel) return;
  if (e.key === 'r' || e.key === 'R') { e.preventDefault(); e.stopImmediatePropagation(); turn(e.shiftKey ? 1 : -1); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); }
  else if (e.key.startsWith('Arrow')) { e.preventDefault(); e.stopImmediatePropagation(); const s = e.shiftKey ? .5 : .05;
    const [dx, dz] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    nudge(dx * s, dz * s); }
}
function nudge(dx, dz) {
  if (!sel) return;
  sel.item.x += dx;
  sel.item.z += dz;
  if (!sel.support) clampInside(sel.item);
  moved();
}
function turned(angle, dir) {
  const next = ((angle || 0) + dir * Math.PI / 12) % (Math.PI * 2);
  return Math.abs(next) < 1e-8 || Math.abs(next) > Math.PI * 2 - 1e-8 ? 0 : next;
}
function turn(dir) { if (!sel) return; sel.item.r = turned(sel.item.r, dir); moved(); }
function turnMonitor(dir) {
  if (!sel?.monitors?.length) return;
  const i = +panel.querySelector('[data-screens] select').value;
  const angles = sel.item.monitorAngles ||= sel.monitors.map(() => 0);
  angles[i] = turned(angles[i], dir);
  moved();
}
function nudgeMonitor(dx, dz) {
  if (!sel?.monitors?.length) return;
  const i = Number(panel.querySelector('[data-screens] select').value);
  api.moveMonitor(sel, i, dx, dz);
  helper?.update();
}
function duplicate(src) {
  if (!src) { status('Pick a piece first, then Ctrl+C.'); return; }
  if (src.item.gone) { status('That piece was removed.'); return; }
  const p = api.duplicate?.(src);
  if (!p) { status('This piece cannot be copied.'); return; }
  clip = p.item.id; // the next Ctrl+V copies the copy, a little further on
  select(p);
  const done = () => { helper?.update(); status('Copy added next to it. Drag it into place.'); };
  if (p.ready) { status('Loading copy…'); p.ready.then(() => { if (state.active && sel === p) done(); }); } else done();
}
function copyRoom(from) {
  const rooms = api.managerRooms?.() || [], src = rooms[from]; if (!src) return;
  const to = rooms.filter((r) => r !== src).map((r) => r.name).join(' and ');
  select(null);
  const n = api.copyRoom(from);
  status(n ? 'Copied ' + src.name + ' to ' + to + ' (' + n + ' pieces). Save keeps it, Cancel goes back.' : 'Nothing to copy.');
}
function del() { if (!sel) return; const id = sel.item.id; select(null); api.remove(id); status('Removed. Cancel brings it back.'); }
function add(type) {
  const def = api.catalog.find((entry) => entry.type === type);
  const support = def?.desktop ? sel?.support || sel : null;
  if (def?.desktop && !support?.surface) { status('Select a bare desk or manager desk first.'); return; }
  const { x, z, r } = support?.item || api.controls.target;
  const item = { x, z };
  if (!support) clampInside(item);
  const p = api.add(type, fl, support ? x : Math.round(item.x * 20) / 20,
    support ? z : Math.round(item.z * 20) / 20, r || 0, support);
  if (!p) return;
  select(p);
  const added = support ? 'Added to the desk. Drag it into place.' : 'Added where you look. Drag it into place.';
  if (!p.ready) { status(added); return; }
  status('Loading ' + def.label + '…');
  p.ready.then((loaded) => {
    if (!state.active || sel !== p) return;
    if (loaded) { helper?.update(); status(added); }
    else { api.remove(p.item.id); select(null); status('Could not load ' + def.label + '.'); }
  });
}
function fillRoomPieces() {
  const box = panel.querySelector('[data-room-pieces]'); if (!box) return;
  box.hidden = !room;
  if (!room) return;
  const seen = {}, list = roomPieces().filter((p) => !PROPS.has(p.item.type) && !p.support);
  const named = list.map((p) => { const n = label(p); seen[n] = (seen[n] || 0) + 1; return [p, n, seen[n]]; });
  box.replaceChildren(new Option('Pieces in ' + room.name + ' (' + list.length + ')', ''),
    ...named.map(([p, n, i]) => new Option(seen[n] > 1 ? n + ' ' + i : n, p.item.id)));
  box.value = sel && list.includes(sel) ? sel.item.id : '';
}
function setRoom(id) {
  if (drag) { drag = null; api.controls.enabled = true; }
  room = (api.rooms?.(fl) || []).find((r) => r.id === id) || null;
  select(null);
  if (room) api.room?.(room.id); else api.overview(fl); // Whole floor: the normal Build view of that floor
  panel.querySelector('[data-room-reset]').hidden = !room;
  fillRoomPieces();
  status(room ? room.name + ': only this room shows. Pick, move, add or remove its furniture.' : '');
}
function fillRooms() {
  const row = panel.querySelector('[data-room-row]'), pick = row.querySelector('select'), rooms = api.rooms?.(fl) || [];
  pick.replaceChildren(new Option('Whole floor', ''), ...rooms.map((r) => new Option(r.name, r.id)));
  row.hidden = !rooms.length;
}
function roomOriginal() {
  if (!room) return;
  const ids = new Set(api.pieces(fl).filter((p) => { const h = api.home(p); return inRoom(p.item.x, p.item.z) || (h && inRoom(h.x, h.z)); }).map((p) => p.item.id));
  const layout = api.layout().filter((e) => !ids.has(String(e.id)));
  select(null); api.apply(layout); fillRoomPieces();
  status(room.name + ' is back to its original layout. Save keeps it, Cancel goes back.');
}
function open(fromSettings) {
  const make = window.ibaOfficeHomeApi; if (!make || state.active) return;
  api = make(fromSettings === true); const f = api.floor(); if (f == null) return;
  fl = f; css(); snapshot = api.layout(); state.active = true; api.overview(fl);
  panel = document.createElement('section'); panel.id = 'iba-hb';
  const office = api.zone === 'office'; // p435: the same Build works in the office; p436: every piece (desks, cubicles, reception, printer too)
  const title = office ? 'Build office' : 'Build house';
  panel.setAttribute('aria-label', title);
  panel.innerHTML = '<header><h3>' + title + '</h3><label>Editing floor <select data-edit-floor></select></label>' +
    '<button type="button" data-zoom="-1" aria-label="Zoom out">−</button><button type="button" data-zoom="1" aria-label="Zoom in">+</button></header>' +
    '<div class="hb-row" data-room-row hidden><label>Room <select data-room></select></label><select data-room-pieces aria-label="Pieces in this room" hidden></select>' +
    '<button type="button" data-room-reset hidden title="Puts back only this room as it was built">Original for this room</button></div>' +
    '<div class="hb-sel" aria-live="polite"></div>' +
    '<div class="hb-tools" role="group" aria-label="Move and rotate selected furniture">' +
    '<button type="button" data-move="-1,0" data-need-sel aria-label="Move left">←</button><button type="button" data-move="0,-1" data-need-sel aria-label="Move up">↑</button>' +
    '<button type="button" data-move="0,1" data-need-sel aria-label="Move down">↓</button><button type="button" data-move="1,0" data-need-sel aria-label="Move right">→</button>' +
    '<button type="button" data-turn="-1" data-need-sel title="R">Rotate left</button><button type="button" data-turn="1" data-need-sel title="Shift+R">Rotate right</button>' +
    '<button type="button" data-dup data-need-sel title="Ctrl+C then Ctrl+V">⧉ Duplicate</button>' +
    '<button type="button" class="hb-del" data-del data-need-sel title="Delete">Remove</button></div>' +
    '<div class="hb-row" data-copy-room hidden><label>Copy room <select></select></label><button type="button" data-copy-room-go title="Makes the other manager offices the same as this one">Copy to other managers</button></div>' +
    '<div class="hb-row" data-desk-accessories hidden><label>Desk accessories <select></select></label></div>' +
    '<div class="hb-row" data-screens hidden role="group" aria-label="Move and rotate monitor"><select aria-label="Monitor to adjust"></select>' +
    '<button type="button" data-monitor-move="-1,0" aria-label="Move monitor left" title="Move monitor left">←</button>' +
    '<button type="button" data-monitor-move="0,-1" aria-label="Move monitor back" title="Move monitor back">↑</button>' +
    '<button type="button" data-monitor-move="0,1" aria-label="Move monitor forward" title="Move monitor forward">↓</button>' +
    '<button type="button" data-monitor-move="1,0" aria-label="Move monitor right" title="Move monitor right">→</button>' +
    '<button type="button" data-monitor-turn="-1">Turn monitor left</button><button type="button" data-monitor-turn="1">Turn monitor right</button></div>' +
    '<div class="hb-footer"><div class="hb-catalog"><select aria-label="Furniture to add"></select><button type="button" data-add>Add</button></div>' +
    '<button type="button" data-reset title="Restore the original layout">Original</button><button type="button" data-cancel>Cancel</button><button type="button" class="hb-save" data-save>Save</button></div><small role="status"></small>';
  const floorPicker = panel.querySelector('[data-edit-floor]');
  floorNames().forEach((name, i) => floorPicker.add(new Option(name, i)));
  floorPicker.value = fl;
  floorPicker.addEventListener('change', () => {
    if (drag) { drag = null; api.controls.enabled = true; }
    fl = +floorPicker.value;
    room = null;
    select(null);
    status('');
    fillRooms(); setRoom('');
  });
  panel.querySelector('[data-room]').addEventListener('change', (e) => setRoom(e.target.value));
  panel.querySelector('[data-room-pieces]').addEventListener('change', (e) => {
    const p = api.pieces(fl).find((q) => q.item.id === e.target.value);
    if (p) select(p);
  });
  panel.querySelector('[data-desk-accessories] select').addEventListener('change', (e) => {
    const part = api.pieces(fl).find((piece) => piece.item.id === e.target.value);
    if (part) select(part);
  });
  const list = panel.querySelector('[aria-label="Furniture to add"]');
  const imports = document.createElement('optgroup');
  imports.label = 'Downloaded furniture';
  const storage = document.createElement('optgroup');
  storage.label = 'Office storage';
  for (const c of api.catalog) {
    const option = new Option(c.label, c.type);
    if (c.storage) storage.append(option);
    else if (c.imported) imports.append(option);
    else list.add(option);
  }
  const rooms = office ? api.managerRooms?.() || [] : [], roomRow = panel.querySelector('[data-copy-room]');
  rooms.forEach((r) => roomRow.querySelector('select').add(new Option(r.name, r.i)));
  if (rooms.length) roomRow.querySelector('select').value = rooms.find((r) => /mep/i.test(r.name))?.i ?? rooms.length - 1;
  const showRooms = () => { roomRow.hidden = !rooms.length || fl !== 1; };
  showRooms(); floorPicker.addEventListener('change', showRooms);
  if (storage.children.length) list.append(storage);
  if (imports.children.length) list.append(imports);
  panel.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.turn) turn(+b.dataset.turn);
    else if (b.dataset.monitorTurn) turnMonitor(+b.dataset.monitorTurn);
    else if (b.dataset.monitorMove) nudgeMonitor(...b.dataset.monitorMove.split(',').map((n) => n * .05));
    else if (b.dataset.move) nudge(...b.dataset.move.split(',').map((n) => n * .05));
    else if (b.dataset.zoom) api.zoom(+b.dataset.zoom);
    else if (b.hasAttribute('data-room-reset')) roomOriginal();
    else if (b.hasAttribute('data-del')) del();
    else if (b.hasAttribute('data-dup')) duplicate(sel);
    else if (b.hasAttribute('data-copy-room-go')) copyRoom(+panel.querySelector('[data-copy-room] select').value);
    else if (b.hasAttribute('data-add')) add(list.value);
    else if (b.hasAttribute('data-cancel')) close(false);
    else if (b.hasAttribute('data-reset')) { select(null); api.apply(api.defaults()); fillRoomPieces(); status('Original layout. Save keeps it, Cancel goes back.'); }
    else if (b.hasAttribute('data-save')) { b.disabled = true; status('Saving…'); const where = await api.save(); b.disabled = false;
      const what = api.zone === 'office' ? 'Office' : 'House';
      window.ibaOfficeLog?.(where === 'online' ? what + ' layout saved (PC and phone).' : what + ' layout saved on this device only (no connection).'); close(true); }
  });
  (host() || document.body).append(panel);
  room = null; fillRooms();
  select(null);
  host()?.classList.add('iba-hb-on');
  floorPicker.focus({ preventScroll: true });
  window.addEventListener('pointerdown', onDown, true); window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true); window.addEventListener('pointercancel', onUp, true); window.addEventListener('keydown', onKey, true);
  if (openBtn) openBtn.hidden = true;
  return true;
}
function close(saved) {
  if (!state.active) return;
  if (!saved && snapshot) api.apply(snapshot);
  select(null); room = null; state.active = false; drag = null; api.controls.enabled = true; api.overview(null);
  panel?.remove(); panel = null; host()?.classList.remove('iba-hb-on');
  if (openBtn?.isConnected && !host()?.hidden) { openBtn.hidden = false; openBtn.focus({ preventScroll: true }); }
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
