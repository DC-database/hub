/* ==========================================================================
   js/iba-office-real.js — 18.0.0 patch 180 (IBA Office = martin's approved realistic sample, Super Admin only)
   The office screen is now the sample itself: its building, furniture, stone / oak / glass, soft shadows (GTAO),
   realistic people, cute round bots, hologram over the info desk, reception video wall, sun through the day.
   It is driven by the real office in js/iba-office.js (people, bots, walking, cabinets, Rina, My Desk, commands):
   nothing about the office's work changed, this file only draws it.
   - Full screen: the top bar, the side panel and the command bar float over the office as see-through panels.
   - Build mode and the Pixel theme still use the classic drawing (js/iba-office-3d.js), so they keep working.
   - If the realistic office cannot start (old PC / no WebGL2), the classic drawing shows instead.
   - Super Admin only; guest offices keep the classic drawing.
   - Office settings switches between realistic and classic; remembered in localStorage iba-office-real-v1.
   No Firebase reads: everything comes from the office state the old drawing already used.
   ========================================================================== */
(function () {
'use strict';
if (!window.THREE || window.ibaOfficeReal) return;
const JSM = () => window.IBA_THREE_JSM || 'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/';
const MODELS_V = '18.0.0-p180';
// three.js add-ons are ES modules that `import ... from 'three'`; the app loads three as window.THREE, so each add-on is
// fetched once and its `'three'` import is pointed at a tiny module that hands out window.THREE.
let SHIM = null; const MODC = new Map();
function shimURL() { if (!SHIM) { const T = window.THREE, keys = Object.keys(T).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k)); SHIM = URL.createObjectURL(new Blob([`const T = window.THREE; export const { ${keys.join(', ')} } = T;`], { type: 'text/javascript' })); } return SHIM; }
function modBlob(url) { if (MODC.has(url)) return MODC.get(url);
  const pr = (async () => {
    const fallback = url.startsWith('https://cdn.jsdelivr.net/npm/three@') ? url.replace('https://cdn.jsdelivr.net/npm/', 'https://unpkg.com/') : '';
    let source = url, response;
    for (const candidate of [url, fallback].filter(Boolean)) {
      try { response = await fetch(candidate); } catch (_) { continue; }
      if (response.ok) { source = candidate; break; }
    }
    if (!response?.ok) throw new Error('Could not load 3D module ' + new URL(url).pathname.split('/').pop());
    let src = await response.text();
    for (const m of [...src.matchAll(/from\s*(['"])(\.{1,2}\/[^'"]+)\1/g)]) { const b = await modBlob(new URL(m[2], source).href); src = src.split(m[1] + m[2] + m[1]).join("'" + b + "'"); }
    src = src.replace(/from\s*(['"])three\1/g, "from '" + shimURL() + "'"); return URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); })();
  MODC.set(url, pr);
  pr.catch(() => { if (MODC.get(url) === pr) MODC.delete(url); });
  return pr; }
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function createScene() {
  const THREE = window.THREE, imp = (p) => modBlob(JSM() + p).then((u) => import(u));
  const [{ OrbitControls }, { GLTFLoader }, { RoomEnvironment }, { RoundedBoxGeometry }, BGU, SkeletonUtils, { EffectComposer }, { RenderPass }, { GTAOPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
    'controls/OrbitControls.js', 'loaders/GLTFLoader.js', 'environments/RoomEnvironment.js', 'geometries/RoundedBoxGeometry.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js',
    'postprocessing/EffectComposer.js', 'postprocessing/RenderPass.js', 'postprocessing/GTAOPass.js', 'postprocessing/UnrealBloomPass.js', 'postprocessing/OutputPass.js'].map(imp));
  const labelsEl = document.createElement('div');
  const LOFT = loftWanted(); // p276: the new two-floor loft office (Office settings > View)
/* ====================================================================== the approved sample (unchanged except where marked p180) */
/* ---------- quality ---------- */

const QUALITY_KEY = 'iba-office-graphics-v2';
let quality = 'performance';
try { const saved = localStorage.getItem(QUALITY_KEY); if (saved === 'high' || saved === 'performance') quality = saved; } catch (_) {}
const PI = Math.PI, TAU = PI * 2, P8 = PI / 8, COS8 = Math.cos(P8);
const rnd = (() => { let s = 1234567; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

/* ---------- renderer ---------- */
const canvas = document.createElement('canvas'); canvas.className = 'iba-real-canvas'; // p180
const TOUCH = !!window.matchMedia?.('(pointer: coarse)').matches; // p428: phone / tablet = game-style controls, bigger tap areas
// p787: Light mode PCs (Settings > Speed) skip the screen's edge smoothing; the office is drawn through the effect passes anyway
const LITE_PC = (() => { try { return !!window.ibaLite?.on() && quality === 'performance'; } catch (_) { return false; } })();
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LITE_PC, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'performance' ? 1 : 2));
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe2e9ee, 70, 190);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.75;

const camera = new THREE.PerspectiveCamera(30, 1, 0.3, 300);
const controls = new OrbitControls(camera, canvas);
controls.mouseButtons.LEFT = THREE.MOUSE.PAN; // p256 (martin): Overview pans with the left mouse by default; a short click still walks / picks.
controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE; // Shift + right-drag pans via OrbitControls.
controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.minDistance = 6; controls.maxDistance = 110;
controls.maxPolarAngle = 1.32; controls.minPolarAngle = 0.12;
controls.screenSpacePanning = false;
controls.zoomToCursor = true;

// Mirror OrbitControls' mouse bindings while a camera gesture is active.
let cameraPointer = null, wheelCursorTimer = 0;
canvas.addEventListener('pointerdown', (event) => {
  if (event.pointerType !== 'mouse' || cameraPointer !== null || !controls.enabled) return;
  const binding = ['LEFT', 'MIDDLE', 'RIGHT'][event.button];
  let action = controls.mouseButtons[binding];
  if (event.ctrlKey || event.metaKey || event.shiftKey) {
    if (action === THREE.MOUSE.ROTATE) action = THREE.MOUSE.PAN;
    else if (action === THREE.MOUSE.PAN) action = THREE.MOUSE.ROTATE;
  }
  if (action === THREE.MOUSE.PAN && controls.enablePan) canvas.dataset.cameraGesture = 'pan';
  else if (action === THREE.MOUSE.ROTATE && controls.enableRotate) canvas.dataset.cameraGesture = 'rotate';
  else if (action === THREE.MOUSE.DOLLY && controls.enableZoom) canvas.dataset.cameraGesture = 'zoom';
  else return;
  clearTimeout(wheelCursorTimer);
  cameraPointer = event.pointerId;
});
function resetCameraCursor(event) {
  if (event.type !== 'blur' && event.pointerId !== cameraPointer) return;
  cameraPointer = null;
  delete canvas.dataset.cameraGesture;
}
['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => canvas.addEventListener(type, resetCameraCursor));
window.addEventListener('blur', resetCameraCursor);
canvas.addEventListener('wheel', (event) => {
  if (!controls.enabled || cameraPointer !== null) return;
  const horizontal = !event.ctrlKey && Math.abs(event.deltaX) > Math.abs(event.deltaY);
  if (horizontal && controls.enableRotate) {
    event.preventDefault();
    event.stopImmediatePropagation();
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientWidth : 1;
    const angle = THREE.MathUtils.clamp(-event.deltaX * units * .0025, -.32, .32);
    camera.position.sub(controls.target).applyAxisAngle(camera.up, angle).add(controls.target);
    controls.update();
    canvas.dataset.cameraGesture = 'rotate';
  } else if (event.deltaY && controls.enableZoom) {
    canvas.dataset.cameraGesture = event.deltaY < 0 ? 'zoom-in' : 'zoom-out';
  } else return;
  clearTimeout(wheelCursorTimer);
  wheelCursorTimer = setTimeout(() => {
    if (cameraPointer === null) delete canvas.dataset.cameraGesture;
  }, 180);
}, { capture: true, passive: false });

/* ---------- procedural textures ---------- */
function cnv(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function tex(c, rep = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep);
  t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
function noise(ctx, w, h, amt, alpha = 1) {
  const d = ctx.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const n = (rnd() - .5) * amt; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; d.data[i + 3] *= alpha; } ctx.putImageData(d, 0, 0);
}
// walnut grain: horizontal along u
function woodCanvas(base, dark, light) {
  return cnv(1024, 1024, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const y = rnd() * h, amp = 4 + rnd() * 14, f = .002 + rnd() * .006, ph = rnd() * 9;
      g.strokeStyle = rnd() < .55 ? dark : light; g.globalAlpha = .08 + rnd() * .22; g.lineWidth = .6 + rnd() * 2.6;
      g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.1 + ph) * amp * .3); g.stroke();
    }
    g.globalAlpha = 1; noise(g, w, h, 14);
  });
}
const walnutC = woodCanvas('#6e4a2e', '#45291a', '#8c6440');
const lightWoodC = woodCanvas('#86603e', '#5a3c24', '#a37a52');
// vertical slats
const slatC = cnv(512, 512, (g, w, h) => {
  g.drawImage(woodCanvas('#7f5a3a', '#523521', '#9c754e'), 0, 0, 1024, 1024, 0, 0, 512, 512);
  g.save(); g.translate(w / 2, h / 2); g.rotate(PI / 2); g.drawImage(g.canvas, -w / 2, -h / 2); g.restore();
  const n = 8; for (let i = 0; i < n; i++) { const x = i * w / n; g.fillStyle = 'rgba(60,40,22,.55)'; g.fillRect(x, 0, w / n * .16, h); g.fillStyle = 'rgba(255,220,170,.07)'; g.fillRect(x + w / n * .16, 0, 3, h); }
});
const slatBump = cnv(256, 16, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); const n = 8; for (let i = 0; i < n; i++) { g.fillStyle = '#000'; g.fillRect(i * w / n, 0, w / n * .16, h); } });
const carpetC = cnv(512, 512, (g, w, h) => { g.fillStyle = '#3b3835'; g.fillRect(0, 0, w, h); noise(g, w, h, 40); for (let i = 0; i < 1600; i++) { g.fillStyle = rnd() < .5 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.05)'; g.fillRect(rnd() * w, rnd() * h, 2, 2); } });
const roomCarpetC = cnv(512, 512, (g, w, h) => { g.fillStyle = '#a7a6a2'; g.fillRect(0, 0, w, h); noise(g, w, h, 34); for (let y = 0; y < h; y += 4) { g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(0, y, w, 1); } });
const stoneC = cnv(1024, 1024, (g, w, h) => {
  g.fillStyle = '#e4e2dd'; g.fillRect(0, 0, w, h); noise(g, w, h, 10);
  for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(160,156,150,.18)'; g.lineWidth = .5 + rnd() * 1.5; g.beginPath(); let x = rnd() * w, y = rnd() * h; g.moveTo(x, y); for (let k = 0; k < 9; k++) { x += (rnd() - .3) * 90; y += (rnd() - .5) * 60; g.lineTo(x, y); } g.stroke(); }
  g.strokeStyle = 'rgba(150,146,140,.55)'; g.lineWidth = 2; for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(i * w / 2, 0); g.lineTo(i * w / 2, h); g.stroke(); g.beginPath(); g.moveTo(0, i * h / 2); g.lineTo(w, i * h / 2); g.stroke(); }
});
const marbleC = cnv(512, 512, (g, w, h) => {
  g.fillStyle = '#3d3934'; g.fillRect(0, 0, w, h); noise(g, w, h, 16);
  for (let i = 0; i < 30; i++) { g.strokeStyle = `rgba(${200 + rnd() * 40},${190 + rnd() * 30},${170},${.12 + rnd() * .25})`; g.lineWidth = .4 + rnd() * 1.4; g.beginPath(); let x = rnd() * w, y = rnd() * h; g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (rnd() - .5) * 120; y += (rnd() - .5) * 120; g.lineTo(x, y); } g.stroke(); }
});
const leafC = cnv(128, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#24481f'); gr.addColorStop(.5, '#3f7a32'); gr.addColorStop(1, '#2a5623');
  g.fillStyle = gr; g.beginPath(); g.moveTo(w / 2, 4); g.bezierCurveTo(w * 1.05, h * .3, w * .92, h * .78, w / 2, h - 4); g.bezierCurveTo(w * .08, h * .78, -w * .05, h * .3, w / 2, 4); g.fill();
  g.strokeStyle = 'rgba(190,230,150,.45)'; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, 8); g.lineTo(w / 2, h - 8); g.stroke();
  g.lineWidth = 1.2; for (let i = 1; i < 8; i++) { const y = h * i / 9; g.beginPath(); g.moveTo(w / 2, y); g.lineTo(w * .18, y - 22); g.moveTo(w / 2, y); g.lineTo(w * .82, y - 22); g.stroke(); }
});
const rugC = cnv(512, 512, (g, w, h) => { g.fillStyle = '#8b7d69'; g.fillRect(0, 0, w, h); g.strokeStyle = '#5f5242'; g.lineWidth = 10; g.strokeRect(20, 20, w - 40, h - 40); g.lineWidth = 2; g.strokeRect(40, 40, w - 80, h - 80); noise(g, w, h, 30); });
function screenCanvas(kind) {
  return cnv(512, 320, (g, w, h) => {
    g.fillStyle = '#0f1722'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1b2a3d'; g.fillRect(0, 0, w, 26); g.fillStyle = '#d7b36d'; g.fillRect(10, 9, 60, 8);
    if (kind === 0) { for (let r = 0; r < 12; r++) { g.fillStyle = r % 2 ? '#132033' : '#17263a'; g.fillRect(10, 36 + r * 22, w - 20, 22); for (let c = 0; c < 5; c++) { g.fillStyle = ['#8fb3d9', '#c8d3df', '#c8d3df', '#7fc59a', '#e7b35a'][c]; g.globalAlpha = .75; g.fillRect(18 + c * 98, 44 + r * 22, 30 + rnd() * 50, 6); g.globalAlpha = 1; } } }
    else if (kind === 1) { g.fillStyle = '#17263a'; g.fillRect(10, 36, w - 20, h - 46); for (let i = 0; i < 9; i++) { const bh = 40 + rnd() * 180; g.fillStyle = i % 3 ? '#4f7fb3' : '#d7b36d'; g.fillRect(30 + i * 52, h - 20 - bh, 30, bh); } }
    else { g.fillStyle = '#e9edf2'; g.fillRect(10, 36, w - 20, h - 46); for (let r = 0; r < 14; r++) { g.fillStyle = '#9aa7b6'; g.fillRect(22, 48 + r * 18, 120 + rnd() * 300, 5); } }
  });
}
function plaqueCanvas(text) {
  return cnv(512, 120, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1e1f21'); gr.addColorStop(1, '#0c0c0d');
    g.fillStyle = gr; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 3; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#ffffff'; g.font = '700 46px Manrope, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 2);
  });
}
const artC = cnv(512, 360, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#c9c3b6'); gr.addColorStop(.55, '#9a958a'); gr.addColorStop(1, '#5d5a52'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#6b6a62'; g.beginPath(); g.moveTo(0, h * .7); for (let x = 0; x <= w; x += 16) g.lineTo(x, h * .62 - Math.sin(x * .013) * 40 - rnd() * 8); g.lineTo(w, h); g.lineTo(0, h); g.fill(); g.fillStyle = '#45443e'; g.beginPath(); g.moveTo(0, h * .85); for (let x = 0; x <= w; x += 16) g.lineTo(x, h * .8 - Math.sin(x * .02 + 2) * 20); g.lineTo(w, h); g.lineTo(0, h); g.fill(); });
const glowC = cnv(128, 128, (g, w, h) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,200,130,.9)'); gr.addColorStop(.35, 'rgba(255,170,90,.35)'); gr.addColorStop(1, 'rgba(255,150,60,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });

// round 3: real surfaces (colour + bump + roughness from the same drawing)
function tileCanvas(base, vein, n = 2) {
  return cnv(1024, 1024, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = (rnd() - .5) * 22; g.fillStyle = v > 0 ? `rgba(255,255,255,${v / 200})` : `rgba(0,0,0,${-v / 200})`; g.fillRect(i * w / n, j * h / n, w / n, h / n); }
    noise(g, w, h, 18);
    for (let i = 0; i < 26; i++) { g.strokeStyle = vein; g.globalAlpha = .08 + rnd() * .22; g.lineWidth = .6 + rnd() * 2; g.beginPath(); let x = rnd() * w, y = rnd() * h; g.moveTo(x, y); for (let k = 0; k < 10; k++) { x += (rnd() - .35) * 80; y += (rnd() - .5) * 50; g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 900; i++) { g.fillStyle = rnd() < .5 ? 'rgba(90,80,70,.18)' : 'rgba(255,255,255,.25)'; const r = .6 + rnd() * 1.6; g.beginPath(); g.arc(rnd() * w, rnd() * h, r, 0, TAU); g.fill(); }
    g.globalAlpha = 1; g.fillStyle = 'rgba(95,90,84,.85)'; for (let i = 0; i <= n; i++) { g.fillRect(i * w / n - 2, 0, 4, h); g.fillRect(0, i * h / n - 2, w, 4); }
  });
}
function bumpOf(src, grout = true, n = 2) { return cnv(src.width, src.height, (g, w, h) => { g.filter = 'grayscale(1) contrast(1.6)'; g.drawImage(src, 0, 0); g.filter = 'none'; if (grout) { g.fillStyle = '#000'; for (let i = 0; i <= n; i++) { g.fillRect(i * w / n - 3, 0, 6, h); g.fillRect(0, i * h / n - 3, w, 6); } } }); }
function roughOf(src, lo, hi) { return cnv(256, 256, (g, w, h) => { const v = Math.round(lo * 255), d = Math.round((hi - lo) * 255); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { const c = v + Math.round(rnd() * d); g.fillStyle = `rgba(${c},${c},${c},.35)`; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 6 + rnd() * 30, 4 + rnd() * 16, rnd() * PI, 0, TAU); g.fill(); } }); }
const hubTileC = tileCanvas('#d3cdc3', '#8a7f72');
const plankC = cnv(1024, 1024, (g, w, h) => {
  const grain = woodCanvas('#7a5435', '#4a2f1c', '#97704a'); const ph = 64;
  for (let y = 0; y < h; y += ph) { let x = -rnd() * 400; while (x < w) { const L = 260 + rnd() * 380; g.save(); g.beginPath(); g.rect(x, y, L, ph); g.clip(); g.drawImage(grain, rnd() * 600, rnd() * 900, 420, 120, x, y, L, ph * 1.4); const t = (rnd() - .5) * .16; g.fillStyle = t > 0 ? `rgba(255,235,200,${t})` : `rgba(40,25,10,${-t})`; g.fillRect(x, y, L, ph); g.restore(); g.fillStyle = 'rgba(45,28,14,.75)'; g.fillRect(x, y, 2, ph); x += L; } g.fillStyle = 'rgba(45,28,14,.7)'; g.fillRect(0, y, w, 2); }
});
const plankBumpC = cnv(1024, 1024, (g, w, h) => { g.filter = 'grayscale(1) contrast(1.3)'; g.drawImage(plankC, 0, 0); g.filter = 'none'; });
const carpetTileC = cnv(512, 512, (g, w, h) => {
  g.fillStyle = '#4c5562'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x0 = i * w / 2, y0 = j * h / 2, vert = (i + j) % 2;
    g.fillStyle = (i + j) % 2 ? '#48515d' : '#515a67'; g.fillRect(x0, y0, w / 2, h / 2);
    for (let k = 0; k < 64; k++) { g.fillStyle = k % 2 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.05)'; if (vert) g.fillRect(x0 + k * 4, y0, 2, h / 2); else g.fillRect(x0, y0 + k * 4, w / 2, 2); } }
  noise(g, w, h, 46); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h / 2 - 1, w, 2); g.fillRect(w / 2 - 1, 0, 2, h);
});
const plasterC = cnv(256, 256, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); noise(g, w, h, 40); });
const botFloorC = cnv(512, 512, (g, w, h) => { g.fillStyle = '#23272e'; g.fillRect(0, 0, w, h); noise(g, w, h, 14); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke(); } });
const towerWinC = cnv(256, 512, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (let y = 6; y < h; y += 12) for (let x = 4; x < w; x += 10) if (rnd() < .45) { g.fillStyle = rnd() < .7 ? '#ffd9a0' : '#cfe6ff'; g.fillRect(x, y, 6, 6); } });

/* ---------- materials ---------- */
const M = {};
const std = (o) => new THREE.MeshStandardMaterial(o);
M.walnut = std({ map: tex(walnutC, .5), roughness: .42, metalness: 0, bumpMap: tex(walnutC, .5, false), bumpScale: .4 });
M.slatWood = std({ map: tex(walnutC, .5), color: 0xd9b28c, roughness: .5, metalness: 0 }); // p459: MD slat wall
M.lightwood = std({ map: tex(lightWoodC, .5), roughness: .5 });
M.slat = std({ map: tex(slatC, .9), roughness: .55, bumpMap: tex(slatBump, .9, false), bumpScale: 2.5 });
M.wallCap = std({ color: 0xf4f3f0, roughness: .6 });
M.white = std({ color: 0xeeece7, roughness: .7, bumpMap: tex(plasterC, 3, false), bumpScale: .35 });
M.paving = std({ color: 0xd8d4cc, roughness: .85 });
M.lawn = std({ color: 0x6f8f55, roughness: 1 });
M.band = std({ color: 0x5f6658, roughness: .35 });
M.concrete = std({ color: 0xa9a7a2, roughness: .8 });
M.darkFloor = std({ map: tex(botFloorC, .5), bumpMap: tex(botFloorC, .5, false), bumpScale: 1, roughness: .35, metalness: .25 });
M.bark = std({ color: 0x5b4636, roughness: 1 });
M.canopy = std({ color: 0x5d8a46, roughness: .9, flatShading: true });
M.tower = std({ color: 0xaebdca, roughness: .15, metalness: .6, emissive: 0xffffff, emissiveMap: tex(towerWinC, 1), emissiveIntensity: 0 });
M.tower2 = std({ color: 0xd3d0c8, roughness: .5, metalness: .1, emissive: 0xffffff, emissiveMap: tex(towerWinC, 1), emissiveIntensity: 0 });
M.rackBlue = std({ color: 0x2f4f8a, roughness: .5, metalness: .4 });
M.rackOrange = std({ color: 0xd2742c, roughness: .5, metalness: .3 });
M.outer = std({ color: 0x3a342e, roughness: .85 });
M.outerIn = std({ map: tex(slatC, .9), roughness: .6, color: 0xb8a89a });
M.hubFloor = std({ map: tex(hubTileC, .42), bumpMap: tex(bumpOf(hubTileC), .42, false), bumpScale: 1.1, roughnessMap: tex(roughOf(hubTileC, .2, .55), .9, false), roughness: 1, envMapIntensity: .9 });
M.roomFloor = std({ map: tex(carpetTileC, 1), bumpMap: tex(carpetTileC, 1, false), bumpScale: 2.2, roughness: .97 });
// p326 (martin): office carpet for the loft's private offices and the cubicles: charcoal loop-pile carpet tiles, 50 cm,
// laid quarter-turned (each tile's pile runs the other way, like real office carpet tiles)
const loftCarpetC = cnv(512, 512, (g, w, h) => {
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x0 = i * w / 2, y0 = j * h / 2, vert = (i + j) % 2;
    g.fillStyle = (i + j) % 2 ? '#3c3f44' : '#404348'; g.fillRect(x0, y0, w / 2, h / 2);
    for (let k = 0; k < 128; k++) { g.fillStyle = k % 2 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.045)'; if (vert) g.fillRect(x0 + k * 2, y0, 1, h / 2); else g.fillRect(x0, y0 + k * 2, w / 2, 1); } }
  noise(g, w, h, 34); for (let n = 0; n < 2600; n++) { g.fillStyle = rnd() < .5 ? 'rgba(0,0,0,.18)' : 'rgba(255,255,255,.06)'; g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5); }
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, h / 2 - 1, w, 1.5); g.fillRect(w / 2 - 1, 0, 1.5, h); g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h);
});
M.loftCarpet = std({ map: tex(loftCarpetC, 1), bumpMap: tex(loftCarpetC, 1, false), bumpScale: 1.6, roughness: .98, envMapIntensity: .35 });
M.oakFloor = std({ map: tex(plankC, .3), bumpMap: tex(plankBumpC, .3, false), bumpScale: 1.6, roughnessMap: tex(roughOf(plankC, .3, .7), .7, false), roughness: 1 });
M.stone = std({ map: tex(stoneC, .42), roughness: .32 });
M.marble = std({ map: tex(marbleC, .8), roughness: .18, metalness: 0 });
M.whiteMarble = std({ color: 0xd9d3c8, map: tex(stoneC, .6), roughness: .2 });
M.metalDark = std({ color: 0x1c1c1e, roughness: .38, metalness: .8 });
M.brass = std({ color: 0xb88c45, roughness: .3, metalness: 1 });
M.chrome = std({ color: 0xcfd3d6, roughness: .18, metalness: 1 });
M.blackPlastic = std({ color: 0x151517, roughness: .55 });
M.mesh = std({ color: 0x1d1e21, roughness: .8 });
M.leather = std({ color: 0x2c3a55, roughness: .7 });
M.leatherDark = std({ color: 0x3b2a1f, roughness: .5 });
M.fabric = std({ color: 0x7d7468, roughness: .95 });
M.fabricBlue = std({ color: 0x2c3a55, roughness: .95 });
// p399 (martin): room glass looked frosted / blurry too: each 2 cm pane was drawn DoubleSide (4 milky layers, strong sky
// reflection), and looking into the office you see through several panes. Now one clear face per pane, soft reflection.
M.glass = new THREE.MeshPhysicalMaterial({ color: 0xd4e6ee, roughness: 0, metalness: 0, transparent: true, opacity: .07, envMapIntensity: .4, specularIntensity: .5, depthWrite: false, side: THREE.FrontSide });
// p396 (martin): the building's outside window walls = clear glass with a light blue-grey tint (was milky: 4 see-through layers + strong sky
// reflection). One face only, soft reflection; a low frosted frit strip hides the floor edge like a real curtain wall. Blinds unchanged.
M.facadeGlass = new THREE.MeshPhysicalMaterial({ color: 0x0a1016, roughness: 0, metalness: 0, transparent: true, opacity: .75, envMapIntensity: 1.2, // p415 (martin, tint chart): 20% film = dark blue-black that DARKENS the view (the p411 grey washed it out like haze), see applyTod
  specularIntensity: .8, depthWrite: false, side: THREE.FrontSide });
M.facadeFrit = new THREE.MeshPhysicalMaterial({ color: 0xe8edef, roughness: .75, metalness: 0, transparent: true, opacity: .9, depthWrite: false, side: THREE.DoubleSide });
// p403 (martin): the low frosted strip is gone, the window walls are clear glass to the floor
M.frame = std({ color: 0x3a3f45, roughness: .35, metalness: .7 });
M.pot = std({ color: 0x2c2b29, roughness: .6 });
M.potWhite = std({ color: 0xd8d3ca, roughness: .4 });
M.soil = std({ color: 0x241a12, roughness: 1 });
M.leaf = std({ map: tex(leafC, 1), alphaTest: .5, side: THREE.DoubleSide, roughness: .65 });
M.stem = std({ color: 0x3b3222, roughness: .9 });
M.paperW = std({ color: 0xeeeae3, roughness: .9 });
M.binderBlack = std({ color: 0x1f2022, roughness: .6 });
M.binderNavy = std({ color: 0x253349, roughness: .6 });
M.binderWhite = std({ color: 0xd9d6cf, roughness: .6 });
M.box = std({ color: 0xb79a72, roughness: .9 });
M.shade = std({ color: 0xf3e1c0, emissive: 0xffc985, emissiveIntensity: 1.4, roughness: .9, side: THREE.DoubleSide });
M.led = new THREE.MeshBasicMaterial({ color: 0xb98c58 }); // p403 (martin): LEDs were too bright on High
M.screenOff = std({ color: 0x0a0b0d, roughness: .2, metalness: .3 });
M.rug = std({ map: tex(rugC, .4), roughness: 1 });
M.ceramic = std({ color: 0x2b2826, roughness: .25 });
M.blossom = std({ color: 0xf3ece4, roughness: .8 });
M.robotWhite = std({ color: 0xe9ebee, roughness: .3, metalness: .1 });
M.robotFace = std({ color: 0x0b0e12, roughness: .1, metalness: .4 });
M.robotEye = new THREE.MeshBasicMaterial({ color: 0x8fe3ff });
M.tv = std({ color: 0x0c0d10, roughness: .15, metalness: .5 });
M.art = std({ map: tex(artC, 1), roughness: .8 });
M.fabricWarm = std({ color: 0x9c8a74, roughness: .95, bumpMap: tex(carpetTileC, 4, false), bumpScale: 1.2 }); M.frosted = new THREE.MeshPhysicalMaterial({ color: 0xf3f6f7, roughness: .55, metalness: 0, transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide });
M.slatBack = std({ color: 0x1c1612, roughness: .8 });
M.batten = std({ map: tex(walnutC, .5), roughness: .5, bumpMap: tex(walnutC, .5, false), bumpScale: .5 });
M.ceramicW = std({ color: 0xf6f6f4, roughness: .15 });
M.exitSign = new THREE.MeshBasicMaterial({ color: 0x1fa45a }); M.cubicle = std({ color: 0x8b8f94, roughness: .5 }); M.pillow = std({ color: 0xc89a52, roughness: .9 }); M.pillow2 = std({ color: 0xe9e3d8, roughness: .95 }); M.bin = std({ color: 0x2b2d30, roughness: .6, side: THREE.DoubleSide });
M.water = std({ color: 0x9fc9e8, roughness: .1, transparent: true, opacity: .6 });
const screenMats = [0, 1, 2].map(k => { const t = tex(screenCanvas(k), 1); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return std({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .75, roughness: .3 }); });
// which materials get world-projected UVs
const worldUV = new Set([M.batten, M.darkFloor, M.walnut, M.lightwood, M.slat, M.outerIn, M.hubFloor, M.roomFloor, M.loftCarpet, M.oakFloor, M.stone, M.marble, M.whiteMarble, M.rug]);

/* ---------- static batching ---------- */
const STATIC = new Map(); // material -> geometries
let geometryBatches = STATIC;
const tmpM = new THREE.Matrix4();
function addG(geo, mat, matrix) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  // p442: compressed models (KHR_mesh_quantization, e.g. the blue L-sofa) keep positions as small whole numbers; moving them
  // into place in that form clipped every point to -1..1 (a crushed sofa) and stopped the batch from merging. Plain floats first.
  for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k]; if (!a || (!a.normalized && !a.isInterleavedBufferAttribute && a.array instanceof Float32Array)) continue;
    const n = a.itemSize, f = new Float32Array(a.count * n), get = [a.getX, a.getY, a.getZ, a.getW];
    for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) f[i * n + c] = get[c].call(a, i);
    g.setAttribute(k, new THREE.BufferAttribute(f, n)); }
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  g.applyMatrix4(matrix);
  if (worldUV.has(mat)) projectUV(g);
  if (!geometryBatches.has(mat)) geometryBatches.set(mat, []);
  geometryBatches.get(mat).push(g);
}
function projectUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i += 3) {
    let nx = 0, ny = 0, nz = 0; for (let k = 0; k < 3; k++) { nx += n.getX(i + k); ny += n.getY(i + k); nz += n.getZ(i + k); }
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    for (let k = 0; k < 3; k++) {
      const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k);
      if (ay >= ax && ay >= az) uv.setXY(i + k, x, z); else if (ax >= az) uv.setXY(i + k, z, y); else uv.setXY(i + k, x, y);
    }
  }
}
function flushStatic(batches = STATIC, host = scene) {
  for (const [mat, list] of batches) {
    const merged = BGU.mergeGeometries(list, false); if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = !(mat === M.glass || mat === M.led || mat === M.rug || mat.transparent);
    mesh.receiveShadow = true; host.add(mesh);
  }
  batches.clear();
}
const REAL_LAYOUT_KEY = 'iba-office-real-hall-layout-v1';
const movable = [];
let realLayout = {};
try { realLayout = JSON.parse(localStorage.getItem(REAL_LAYOUT_KEY) || '{}') || {}; } catch (_) {}
function movableFurniture(id, label, x, z, draw) {
  const batch = new Map(), group = new THREE.Group();
  geometryBatches = batch;
  try { draw(); } finally { geometryBatches = STATIC; }
  flushStatic(batch, group);
  const base = new THREE.Box3().setFromObject(group);
  group.children.forEach((mesh) => mesh.geometry.translate(-x, 0, -z));
  const item = { id, label, x, z, group, base: base.translate(new THREE.Vector3(-x, 0, -z)), pose: [0, 0, 0] };
  const stored = realLayout[id];
  if (Array.isArray(stored) && stored.length === 3 && stored.every(Number.isFinite)) {
    item.pose = [THREE.MathUtils.clamp(stored[0], -3, 3), THREE.MathUtils.clamp(stored[1], -3, 3), stored[2] % TAU];
  }
  movable.push(item); scene.add(group); placeFurniture(item);
}
function placeFurniture(item) {
  const [dx, dz, angle] = item.pose;
  item.group.position.set(item.x + dx, 0, item.z + dz);
  item.group.rotation.y = angle;
  item.group.updateMatrixWorld(true);
  item.bounds = item.base.clone().applyMatrix4(item.group.matrixWorld);
}
const LOUNGE_JUKEBOX = LOFT ? { x: -.46, z: 3.85, width: .58, depth: .40 } : { x: -11.7, z: 9.43, width: .58, depth: .40 };
/* ---------- p251: classic colourful arch jukebox (martin picked it): rainbow neon tubes, a big disc behind the glass,
   bubble tubes. While music plays (window.ibaOfficeMusicOn) the colours run round, the disc spins and the bubbles rise. */
let juke = null;
function makeJukeboxReal(x, z, rotation = 0, y = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotation; g.scale.setScalar(.62); scene.add(g);
  const W = 1.0, D = .62, HB = .95, R = W / 2;
  const wood = new THREE.MeshPhysicalMaterial({ color: 0x5a1f14, roughness: .32, clearcoat: 1, clearcoatRoughness: .08 });
  const cream = new THREE.MeshPhysicalMaterial({ color: 0xf3e6c8, roughness: .35, clearcoat: .6 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: .12 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0b0b10, roughness: .4 });
  const mk = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  const sh = new THREE.Shape(); sh.moveTo(-R, 0); sh.lineTo(R, 0); sh.lineTo(R, HB + .35); sh.absarc(0, HB + .35, R, 0, PI, false); sh.lineTo(-R, 0);
  const body = new THREE.ExtrudeGeometry(sh, { depth: D, bevelEnabled: true, bevelThickness: .02, bevelSize: .02, bevelSegments: 3, curveSegments: 40 }); body.translate(0, 0, -D / 2);
  mk(body, wood, 0, 0, 0);
  const face = new THREE.Shape(); const r2 = R - .1; face.moveTo(-r2, .1); face.lineTo(r2, .1); face.lineTo(r2, HB + .35); face.absarc(0, HB + .35, r2, 0, PI, false); face.lineTo(-r2, .1);
  mk(new THREE.ExtrudeGeometry(face, { depth: .03, bevelEnabled: false, curveSegments: 40 }), cream, 0, 0, D / 2 + .005);
  const tubes = []; const N = 14;
  for (const [rr, zz, th] of [[R + .005, D / 2 + .03, .03], [R - .06, D / 2 + .05, .022]]) for (let i = 0; i < N; i++) {
    const L1 = HB + .35 - .15, Larc = PI * rr, T = 2 * L1 + Larc;
    const P = (t) => { let q = t * T; if (q < L1) return V(rr, .15 + q, 0); q -= L1; if (q < Larc) { const an = q / rr; return V(Math.cos(an) * rr, HB + .35 + Math.sin(an) * rr, 0); } q -= Larc; return V(-rr, HB + .35 - q, 0); };
    const pts = []; for (let k = 0; k <= 8; k++) pts.push(P((i + k / 8) / N));
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(i / N, 1, .55) });
    const t = mk(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, th, 8, false), m, 0, 0, zz); t.castShadow = false; tubes.push({ m, h: i / N });
  }
  const winY = HB + .3;
  mk(new THREE.CircleGeometry(.36, 48), dark, 0, winY, D / 2 + .04);
  const disc = new THREE.Group(); disc.position.set(0, winY, D / 2 + .05); g.add(disc);
  disc.add(new THREE.Mesh(new THREE.RingGeometry(.05, .32, 72), new THREE.MeshPhysicalMaterial({ color: 0xdfe6ee, metalness: 1, roughness: .12, iridescence: 1, iridescenceIOR: 1.6, side: THREE.DoubleSide })));
  const lab = new THREE.Mesh(new THREE.RingGeometry(.05, .11, 48), new THREE.MeshStandardMaterial({ color: 0xd9262e, roughness: .5 })); lab.position.z = .002; disc.add(lab);
  for (let i = 0; i < 3; i++) { const gr = new THREE.Mesh(new THREE.RingGeometry(.16 + i * .05, .162 + i * .05, 72), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .25 })); gr.position.z = .003; disc.add(gr); }
  const glass = new THREE.Mesh(new THREE.CircleGeometry(.37, 48), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .02, transparent: true, opacity: .18, depthWrite: false }));
  glass.position.set(0, winY, D / 2 + .075); g.add(glass);
  mk(new THREE.TorusGeometry(.37, .018, 10, 64), chrome, 0, winY, D / 2 + .07);
  for (let i = 0; i < 10; i++) mk(new THREE.BoxGeometry(.05, .03, .03), new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(i / 10, .7, .6), roughness: .3 }), -.27 + i * .06, HB - .02, D / 2 + .05);
  mk(new THREE.BoxGeometry(.7, .09, .03), chrome, 0, HB - .07, D / 2 + .035);
  mk(new THREE.BoxGeometry(.62, .5, .02), dark, 0, .55, D / 2 + .04);
  for (let i = 0; i < 9; i++) mk(new THREE.BoxGeometry(.6, .014, .02), chrome, 0, .33 + i * .055, D / 2 + .055);
  const bubbles = [];
  for (const sx of [-1, 1]) {
    const tube = mk(new THREE.CylinderGeometry(.035, .035, .8, 14), new THREE.MeshBasicMaterial({ color: sx < 0 ? 0xff7a1a : 0xffc21a, transparent: true, opacity: .85 }), sx * (R - .045), .55, D / 2 + .06); tube.castShadow = false;
    for (let i = 0; i < 6; i++) { const b = mk(new THREE.SphereGeometry(.014, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), sx * (R - .045), .2 + i * .13, D / 2 + .09); b.castShadow = false; bubbles.push({ b, ph: i / 6 + (sx > 0 ? .08 : 0) }); }
  }
  mk(new THREE.BoxGeometry(W + .06, .08, D + .06), chrome, 0, 0, 0);
  juke = { g, tubes, disc, bubbles, spin: 0 };
}
function jukeTick(dt, t) {
  if (!juke) return; const on = !!window.ibaOfficeMusicOn;
  juke.spin += dt * (on ? 3.4 : .25); juke.disc.rotation.z = -juke.spin;
  for (const tb of juke.tubes) tb.m.color.setHSL((tb.h + (on ? t * .12 : t * .02)) % 1, 1, on ? .55 + .08 * Math.sin(t * 8 + tb.h * 20) : .5);
  for (const b of juke.bubbles) b.b.position.y = .17 + ((b.ph + t * (on ? .35 : .12)) % 1) * .76;
}

function blocksRealFurniture(x, z) {
  const j = LOUNGE_JUKEBOX;
  if (Math.abs(x - j.x) < j.width / 2 && Math.abs(z - j.z) < j.depth / 2) return true;
  if (x > -20.18 && x < -18.22 && z > 14.78 && z < 15.72) return true; // Irwin's desk
  if (x > -20.96 && x < -20.04 && z > 9.66 && z < 11.64) return true; // Irwin's sofa
  if (x > -20.58 && x < -18.4 && z > -15.6 && z < -14.66) return true; // MD desk
  if (x > -13.96 && x < -13.34 && z > -16.97 && z < -16.28) return true; // MD WC basin
  if (x > -12.94 && x < -12.4 && z > -16.9 && z < -16.24) return true; // MD WC toilet
  if (x > -18.1 && x < -15.4 && z > -10.42 && z < -9.4) return true; // MD sofa
  if (x > 13.9 && x < 15.05 && z > -4.65 && z < -2.55) return true; // Site plan table
  if (x > 16.85 && x < 19.75 && ((z > -5.68 && z < -4.12) || (z > -2.68 && z < -1.12))) return true;
  if (x > 13.74 && x < 18.94 && z > 6.08 && z < 6.83) return true; // Procurement staff desks
  if (x > 19.03 && x < 19.9 && z > 3.55 && z < 5.22) return true; // Procurement lead's desk
  if (x > 20.37 && x < 20.93 && z > 6.01 && z < 6.83) return true; // Procurement drawer unit
  if (x > -19.92 && x < -19.08 && z > .12 && z < 1.78) return true; // Designer's window desk
  if (x > -18.55 && x < -16.55 && z > -.2 && z < .9) return true; // Designer's worktable
  if (x > -16.48 && x < -14.92 && z > -.46 && z < .45) return true; // Designer's visitor sofa
  if (x > -16 && x < -15.4 && z > .65 && z < 1.25) return true; // Designer's visitor table
  if (x > -20.18 && x < -19.32 && z > 3.02 && z < 4.68) return true; // HR Officer's desk
  if (x > -18.98 && x < -14.92 && z > 5.88 && z < 6.62) return true; // HR staff desk row
  return movable.some(({ bounds }) => x > bounds.min.x && x < bounds.max.x && z > bounds.min.z && z < bounds.max.z);
}
let realBuild = null;
function closeRealBuild(revert) {
  if (!realBuild) return;
  if (revert) movable.forEach((item, index) => { item.pose = realBuild.original[index]; placeFurniture(item); });
  scene.remove(realBuild.marker);
  realBuild.marker.geometry.dispose(); realBuild.marker.material.dispose();
  realBuild.panel.remove(); realBuild = null;
}
function selectRealFurniture(item) {
  if (!realBuild || !item) return;
  realBuild.selected = item;
  realBuild.select.value = item.id;
  realBuild.marker.box.copy(item.bounds);
  realBuild.status.textContent = '';
}
function openRealBuild() {
  const host = canvas.parentElement;
  if (!host || !movable.length) return false;
  if (realBuild) { realBuild.select.focus(); return true; }
  goView('all');
  const panel = document.createElement('section');
  panel.className = 'iba-real-builder'; panel.setAttribute('aria-label', 'Realistic Hall Build');
  panel.innerHTML = '<b>Realistic Build · Shared hall</b><label>Furniture <select></select></label><div class="iba-real-build-actions"><button type="button" data-move="-1,0">←</button><button type="button" data-move="0,-1">↑</button><button type="button" data-move="0,1">↓</button><button type="button" data-move="1,0">→</button><button type="button" data-rotate="-1">Rotate left</button><button type="button" data-rotate="1">Rotate right</button></div><div class="iba-real-build-actions"><button type="button" data-save>Save on this browser</button><button type="button" data-cancel>Cancel</button></div><small role="status"></small>';
  const select = panel.querySelector('select'), status = panel.querySelector('small');
  movable.forEach((item) => select.add(new Option(item.label, item.id)));
  const marker = new THREE.Box3Helper(new THREE.Box3(), 0x75ddd4);
  scene.add(marker); host.appendChild(panel);
  realBuild = { panel, select, status, marker, original: movable.map((item) => item.pose.slice()), selected: null };
  selectRealFurniture(movable[0]);
  select.addEventListener('change', () => selectRealFurniture(movable.find((item) => item.id === select.value)));
  panel.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.stopPropagation(); closeRealBuild(true); } });
  panel.addEventListener('click', (event) => {
    const button = event.target.closest('button'); if (!button || !realBuild) return;
    if (button.hasAttribute('data-cancel')) { closeRealBuild(true); return; }
    if (button.hasAttribute('data-save')) {
      try { localStorage.setItem(REAL_LAYOUT_KEY, JSON.stringify(Object.fromEntries(movable.map((item) => [item.id, item.pose])))); }
      catch (_) { status.textContent = 'Could not save in this browser.'; return; }
      closeRealBuild(false); window.ibaOfficeLog?.('Realistic hall layout saved in this browser.'); return;
    }
    const item = realBuild.selected, before = item.pose.slice();
    if (button.dataset.move) {
      const [x, z] = button.dataset.move.split(',').map(Number);
      item.pose[0] += x * .25; item.pose[1] += z * .25;
    } else if (button.dataset.rotate) item.pose[2] += Number(button.dataset.rotate) * PI / 12;
    else return;
    placeFurniture(item);
    const b = item.bounds;
    const inside = b.min.x > -12.85 && b.max.x < 12.85 && b.min.z > -1 && b.max.z < 8.9;
    const crossesCounter = b.min.x < 2.15 && b.max.x > -2.15 && b.min.z < HZ + 2.15 && b.max.z > HZ - 2.15;
    if (!inside || crossesCounter || Math.abs(item.pose[0]) > 3 || Math.abs(item.pose[1]) > 3) {
      item.pose = before; placeFurniture(item); status.textContent = 'Keep the piece in the shared hall and clear of the Information desk.';
    } else status.textContent = '';
    marker.box.copy(item.bounds);
  });
  select.focus(); return true;
}
// place helper: a transform stack
class Xf {
  constructor(m) { this.m = m ? m.clone() : new THREE.Matrix4(); }
  at(x, y, z, ry = 0) { const c = new Xf(this.m); c.m.multiply(new THREE.Matrix4().makeTranslation(x, y, z)); if (ry) c.m.multiply(new THREE.Matrix4().makeRotationY(ry)); return c; }
  rot(rx, ry, rz) { const c = new Xf(this.m); c.m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))); return c; }
  scl(s) { const c = new Xf(this.m); c.m.multiply(new THREE.Matrix4().makeScale(s, s, s)); return c; }
  box(w, h, d, mat, x = 0, y = 0, z = 0, r = 0) { const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d); addG(g, mat, this.m.clone().multiply(tmpM.makeTranslation(x, y + h / 2, z))); }
  cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 20, open = false) { addG(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), mat, this.m.clone().multiply(tmpM.makeTranslation(x, y + h / 2, z))); }
  geo(g, mat) { addG(g, mat, this.m); }
  world(x = 0, y = 0, z = 0) { return new THREE.Vector3(x, y, z).applyMatrix4(this.m); }
}
const W = new Xf();

/* ---------- octagon helpers ---------- */
// Side s (0..7) is centred at angle s*45deg; x = cos, z = sin. s=2 is the front (south).
const R = (apo) => apo / COS8;
const vtx = (apo, ang) => [R(apo) * Math.cos(ang), R(apo) * Math.sin(ang)];
const nrm = (s) => [Math.cos(s * PI / 4), Math.sin(s * PI / 4)];
const tng = (s) => [-Math.sin(s * PI / 4), Math.cos(s * PI / 4)];
function octPoly(apo) { const p = []; for (let k = 0; k < 8; k++) p.push(vtx(apo, P8 + k * PI / 4)); return p; }
// a point on side s: u along wall (0 = centre), r = distance from centre measured along the side normal
function sp(s, r, u) { const n = nrm(s), t = tng(s); return [n[0] * r + t[0] * u, n[1] * r + t[1] * u]; }
// half length of side at apothem r
const halfLen = (r) => r * Math.tan(P8);

/* Wall piece on side s between apothems a0..a1, from fraction t0..t1 along the side.
   Ends at t=0/1 are mitred to the octagon corner, inner ends are cut square, so every join is clean. */
function sidePiece(s, a0, a1, t0, t1) {
  const pt = (apo, t) => { const h = halfLen(apo); return sp(s, apo, -h + 2 * h * t); };
  const sq = (t) => { const hi = halfLen(a0); return sp(s, a0, -hi + 2 * hi * t); };
  const end = (t) => (t <= 0 || t >= 1) ? [pt(a0, t), pt(a1, t)] : (() => { const p0 = sq(t); const n = nrm(s); return [p0, [p0[0] + n[0] * (a1 - a0), p0[1] + n[1] * (a1 - a0)]]; })();
  const [i0, o0] = end(t0), [i1, o1] = end(t1);
  return [i0, i1, o1, o0];
}
// radial wall at corner between side s and s+1, thickness th, from face apothem aIn to aOut
function radialPiece(s, aIn, aOut, th) {
  const phi = s * PI / 4 + P8, d = [Math.cos(phi), Math.sin(phi)], pr = [-Math.sin(phi), Math.cos(phi)];
  const hit = (off, side, apo) => { const o = [pr[0] * off, pr[1] * off], n = nrm(side); const l = (apo - (o[0] * n[0] + o[1] * n[1])) / (d[0] * n[0] + d[1] * n[1]); return [o[0] + d[0] * l, o[1] + d[1] * l]; };
  const a = hit(-th / 2, s, aIn), b = hit(-th / 2, s, aOut), c = hit(th / 2, s + 1, aOut), e = hit(th / 2, s + 1, aIn);
  return [a, b, c, e];
}
const WALLS = [];
function prism(poly, y0, y1, side, cap = M.wallCap) {
  if (y0 < 1 && y1 - y0 > .3) WALLS.push(poly);
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
  g.rotateX(-PI / 2); g.translate(0, y0, 0);
  // split groups: 0 = caps, 1 = sides
  const ng = g.index ? g.toNonIndexed() : g; ng.clearGroups();
  const caps = new THREE.BufferGeometry(), sides = new THREE.BufferGeometry();
  const pos = ng.attributes.position, nor = ng.attributes.normal;
  const cp = [], cn = [], spos = [], sn = [];
  for (let i = 0; i < pos.count; i += 3) { const up = Math.abs(nor.getY(i)) > .9; const P = up ? cp : spos, N = up ? cn : sn; for (let k = 0; k < 3; k++) { P.push(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)); N.push(nor.getX(i + k), nor.getY(i + k), nor.getZ(i + k)); } }
  caps.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); caps.setAttribute('normal', new THREE.Float32BufferAttribute(cn, 3));
  sides.setAttribute('position', new THREE.Float32BufferAttribute(spos, 3)); sides.setAttribute('normal', new THREE.Float32BufferAttribute(sn, 3));
  addG(caps, cap, new THREE.Matrix4()); addG(sides, side, new THREE.Matrix4());
}
function flatPoly(poly, y, mat) {
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ShapeGeometry(shape); g.rotateX(-PI / 2); g.translate(0, y, 0); addG(g, mat, new THREE.Matrix4());
}
function ringPoly(aOut, aIn, y, mat) {
  const shape = new THREE.Shape(octPoly(aOut).map(([x, z]) => new THREE.Vector2(x, -z)));
  shape.holes.push(new THREE.Path(octPoly(aIn).reverse().map(([x, z]) => new THREE.Vector2(x, -z))));
  const g = new THREE.ShapeGeometry(shape); g.rotateX(-PI / 2); g.translate(0, y, 0); addG(g, mat, new THREE.Matrix4());
}

/* ---------- plan ---------- */
// Rectangular building 42 x 34 m from martin's approved 2D floor plan. Entrance on the south (+z), north is -z.
// Private rooms have frosted glass, team rooms clear glass with cubicle benches, service rooms solid walls.
const BX = 21, BZ = 17, T_OUT = .36, T_IN = .12, H_ROOM = 2.75, H_PARA = .45, HZ = 4;
const ROOMS = LOFT ? loftRooms() : [
  { id: 'md', name: 'Managing Director', x0: -21, z0: -17, x1: -12, z1: -9, type: 'md', floor: 'oak', wall: 'frost', who: 'Managing Director' },
  { id: 'mdwc', name: 'MD WC', x0: -14, z0: -17, x1: -12, z1: -15, type: 'none', floor: 'wcf', wall: 'solid', hide: true, noPlaque: true },
  { id: 'coo', name: 'COO', x0: -12, z0: -17, x1: -6.5, z1: -9, type: 'exec', floor: 'oak', wall: 'frost', who: 'COO', side: -1 },
  { id: 'pd', name: 'Project Director', x0: -6.5, z0: -17, x1: -1, z1: -9, type: 'exec', floor: 'oak', wall: 'frost', who: 'E. Bara', side: 1 },
  { id: 'board', name: 'Boardroom', x0: -1, z0: -17, x1: 9.5, z1: -9, type: 'boardroom', floor: 'oak', wall: 'glass' },
  { id: 'mep', name: 'MEP Manager', x0: 9.5, z0: -17, x1: 15, z1: -9, type: 'exec', floor: 'oak', wall: 'frost', who: 'MEP Manager', side: -1, plan: true },
  { id: 'fin', name: 'Finance', x0: 15, z0: -17, x1: 21, z1: -9, type: 'exec', floor: 'oak', wall: 'frost', who: 'Mustafa', side: 1 },
  { id: 'meet2', name: 'Meeting Room 2', x0: -11, z0: -7, x1: -6, z1: -1, type: 'meeting', floor: 'oak', wall: 'glass' },
  { id: 'bot', name: 'Bot room', x0: -6, z0: -7, x1: -2, z1: -1, type: 'bot', floor: 'dark', wall: 'glass' },
  { id: 'it', name: 'IT room', x0: -2, z0: -7, x1: 2, z1: -1, type: 'server', floor: 'dark', wall: 'solid' },
  { id: 'log', name: 'Logistics', x0: 2, z0: -7, x1: 6, z1: -1, type: 'log', floor: 'carpet', wall: 'glass' },
  { id: 'archive', name: 'Archive', x0: 6, z0: -7, x1: 11, z1: -1, type: 'archive', floor: 'concrete', wall: 'solid' },
  { id: 'acc', name: 'Accounts', x0: -21, z0: -7, x1: -13, z1: -.5, type: 'acc', floor: 'carpet', wall: 'glass' },
  { id: 'spare', name: 'Architect & Designer', x0: -21, z0: -.5, x1: -13, z1: 2.5, type: 'spare', floor: 'carpet', wall: 'glass' },
  { id: 'hr', name: 'HR Office', x0: -21, z0: 2.5, x1: -13, z1: 7, type: 'hr', floor: 'carpet', wall: 'frost' },
  { id: 'site', name: 'Site · DC · QS', x0: 13, z0: -7, x1: 21, z1: 0, type: 'site', floor: 'carpet', wall: 'glass' },
  { id: 'wh', name: 'Warehouse', x0: 13, z0: 0, x1: 21, z1: 3.5, type: 'warehouse', floor: 'concrete', wall: 'solid' },
  { id: 'proc', name: 'Procurement', x0: 13, z0: 3.5, x1: 21, z1: 7, type: 'proc', floor: 'carpet', wall: 'glass' },
  { id: 'irwin', name: 'IRWIN', x0: -21, z0: 9, x1: -17, z1: 17, type: 'irwin', floor: 'oak', wall: 'frost', who: 'IRWIN' },
  { id: 'lounge', name: 'Lounge', x0: -17, z0: 9, x1: -5, z1: 17, type: 'lounge', floor: 'oak', wall: 'glass' },
  { id: 'rec', name: 'Reception', x0: -5, z0: 9, x1: 5, z1: 17, type: 'reception', floor: 'stone', wall: 'glass' },
  { id: 'pantry', name: 'Pantry · Café', x0: 5, z0: 9, x1: 13, z1: 17, type: 'pantry', floor: 'oak', wall: 'glass' },
  { id: 'men', name: 'Men', chip: 'Toilets', x0: 13, z0: 9, x1: 16.2, z1: 17, type: 'men', floor: 'wcf', wall: 'solid' },
  { id: 'lobby', name: 'Toilets', x0: 16.2, z0: 9, x1: 17.8, z1: 14.8, type: 'none', floor: 'wcf', wall: 'solid', hide: true },
  { id: 'accwc', name: 'Accessible', x0: 16.2, z0: 14.8, x1: 17.8, z1: 17, type: 'accwc', floor: 'wcf', wall: 'solid', hide: true },
  { id: 'women', name: 'Women', x0: 17.8, z0: 9, x1: 21, z1: 17, type: 'women', floor: 'wcf', wall: 'solid', hide: true },
];
for (const r of ROOMS) { r.cx = (r.x0 + r.x1) / 2; r.cz = (r.z0 + r.z1) / 2; r.w = r.x1 - r.x0; r.d = r.z1 - r.z0; r.priv = r.wall === 'frost'; }
const roomById = (id) => ROOMS.find(r => r.id === id);
// openings: o 'h' = in a wall along x at z = c, 'v' = in a wall along z at x = c; a..b = the opening; leaf 0 = open pocket, no door
const DOORS = [
  ['h', -9, -12.95, -12.05, 'md'], ['h', -9, -7.55, -6.65, 'coo'], ['h', -9, -6.35, -5.45, 'pd'], ['h', -9, 8.1, 9.3, 'board'], ['h', -9, 9.7, 10.6, 'mep'], ['h', -9, 15.2, 16.1, 'fin'],
  ['h', -1, -7.1, -6.2, 'meet2'], ['h', -1, -3.1, -2.2, 'bot'], ['h', -1, 1, 1.9, 'it'], ['h', -1, 2.2, 3.1, 'log'], ['h', -1, 9.9, 10.8, 'archive'],
  ['v', -13, -1.55, -.65, 'acc'], ['v', -13, 1.4, 2.3, 'spare'], ['v', -13, 2.75, 3.65, 'hr'],
  ['v', 13, -6.6, -5.7, 'site'], ['v', 13, 2.4, 3.3, 'wh'], ['v', 13, 3.75, 4.65, 'proc'],
  ['h', 9, -18.0, -17.1, 'irwin'], ['h', 9, -16.6, -14.2, 'lounge', 0], ['h', 9, -10.6, -6.4, null, 0], ['h', 9, 1.4, 3.4, 'rec', 0], ['h', 9, 5.8, 8.8, 'pantry', 0],
  ['h', 9, 16.2, 17.8, 'lobby', 0], ['v', 16.2, 9.6, 10.5, 'men'], ['v', 17.8, 9.6, 10.5, 'women'], ['h', 14.8, 16.45, 17.45, 'accwc'],
  ['h', -15, -13.94, -13.04, 'mdwc'],
].map(([o, c, a, b, room, leaf = 1]) => ({ o, c, a, b, room, leaf: !!leaf }));
const X = (x, z, ry = 0) => new Xf().at(x, 0, z, ry);
function segPoly(a, b, th) { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, nx = -dz / L * th / 2, nz = dx / L * th / 2; return [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]]; }
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function glassSeg(a, b, gm = M.glass, y0 = 0, y1 = H_ROOM, step = 1.6, th = .12) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .05) return;
  prism(segPoly(a, b, .02), y0 + .05, y1 - .07, gm, gm);
  prism(segPoly(a, b, th), y0, y0 + .05, M.frame, M.frame); prism(segPoly(a, b, th), y1 - .07, y1, M.frame, M.frame);
  const n = Math.max(1, Math.round(L / step)), w = .0175 / L;
  for (let i = 0; i <= n; i++) { const t = i / n; prism(segPoly(lerp2(a, b, Math.max(0, t - w)), lerp2(a, b, Math.min(1, t + w)), th), y0 + .05, y1 - .07, M.frame, M.frame); }
}
function solidWall(a, b, th = .14, h = H_ROOM, mat = M.white) { prism(segPoly(a, b, th), 0, h, mat); }
function rectRing(ox, oz, ix, iz, y, mat) {
  const shape = new THREE.Shape([[ox, oz], [-ox, oz], [-ox, -oz], [ox, -oz]].map(([x, z]) => new THREE.Vector2(x, -z)));
  shape.holes.push(new THREE.Path([[ix, -iz], [-ix, -iz], [-ix, iz], [ix, iz]].map(([x, z]) => new THREE.Vector2(x, -z))));
  const g = new THREE.ShapeGeometry(shape); g.rotateX(-PI / 2); g.translate(0, y, 0); addG(g, mat, new THREE.Matrix4());
}
const rectPoly = (r) => [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];
const plaquesAt = [], plaques = [];
const SEGS = []; // built wall pieces, used to place name plates beside the doors
function buildShell() {
  const ground = new THREE.Mesh(new THREE.CircleGeometry(240, 64), std({ color: 0xcfcac1, roughness: .9 })); ground.rotation.x = -PI / 2; ground.position.y = -.03; ground.receiveShadow = true; scene.add(ground);
  const EX = BX + T_OUT, EZ = BZ + T_OUT;
  rectRing(EX + 2.6, EZ + 2.6, EX, EZ, -.01, M.paving); rectRing(EX + 11, EZ + 11, EX + 2.6, EZ + 2.6, -.015, M.lawn);
  for (let i = 0; i < 44; i++) { const t = i / 44, P = 2 * (EX + EZ) * 2, d = t * P, ox = EX + 6 + (i % 2) * 1.6, oz = EZ + 6 + (i % 2) * 1.6; let p;
    const L1 = 2 * EX, L2 = 2 * EZ; if (d < L1) p = [-EX + d, oz]; else if (d < L1 + L2) p = [ox, EZ - (d - L1)]; else if (d < 2 * L1 + L2) p = [EX - (d - L1 - L2), -oz]; else p = [-ox, -EZ + (d - 2 * L1 - L2)];
    if (p[1] > 0 && Math.abs(p[0]) < 5) continue; tree(new Xf().at(p[0], 0, p[1], rnd() * TAU), 3.2 + rnd() * 1.6); }
  for (let i = 0; i < 46; i++) { const a = rnd() * TAU, r = 100 + rnd() * 70, w = 7 + rnd() * 12, h = 25 + rnd() * 95; const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * (.7 + rnd() * .6)), rnd() < .5 ? M.tower : M.tower2); m.position.set(Math.cos(a) * r, h / 2 - .5, Math.sin(a) * r); m.rotation.y = rnd() * PI; scene.add(m); }
  // floors: stone everywhere (corridors + hall), each room its own floor on top
  flatPoly([[-BX, -BZ], [BX, -BZ], [BX, BZ], [-BX, BZ]], 0, M.hubFloor);
  for (const r of ROOMS) flatPoly(rectPoly(r), .002, { oak: M.oakFloor, stone: M.hubFloor, wcf: M.whiteMarble, concrete: M.concrete, dark: M.darkFloor, carpet: M.roomFloor }[r.floor] || M.roomFloor);
  // outside wall: white parapet + glass curtain wall; entrance in the front, a loading door for the warehouse
  const C = T_OUT / 2;
  const exitBays = [-8, 8].map((z) => [z - .65, z + .65]);
  const sides = [['h', BZ + C, -EX, EX, [[-1.5, 1.5]]], ['h', -BZ - C, -EX, EX, []],
    ['v', BX + C, -BZ, BZ, [[1.0, 2.7], ...exitBays]], ['v', -BX - C, -BZ, BZ, exitBays]];
  for (const [o, c, a, b, gaps] of sides) {
    let parts = [[a, b]]; for (const [g0, g1] of gaps) parts = parts.flatMap(([p, q]) => g1 <= p || g0 >= q ? [[p, q]] : [[p, g0], [g1, q]]);
    for (const [u0, u1] of parts) { const A = o === 'h' ? [u0, c] : [c, u0], B = o === 'h' ? [u1, c] : [c, u1]; prism(segPoly(A, B, T_OUT), 0, H_PARA, M.white); glassSeg(A, B, M.facadeGlass, H_PARA, H_ROOM, 2.2, T_OUT - .14); prism(segPoly(A, B, T_OUT), H_ROOM, H_ROOM + .08, M.frame, M.frame); }
    for (const [g0, g1] of gaps) { const A = o === 'h' ? [g0, c] : [c, g0], B = o === 'h' ? [g1, c] : [c, g1]; prism(segPoly(A, B, T_OUT), H_ROOM - .25, H_ROOM + .08, M.frame, M.frame); }
  }
  for (const [x, z] of [[EX - .2, EZ - .2], [-EX + .2, EZ - .2], [EX - .2, -EZ + .2], [-EX + .2, -EZ + .2]]) new Xf().at(x, 0, z).box(.55, H_ROOM + .08, .55, M.white, 0, 0, 0, .02);
  { const d = X(0, BZ + C); for (const sx of [-1, 1]) { d.box(.7, H_ROOM - .3, .03, M.glass, sx * 1.07, 0, 0); d.box(.03, H_ROOM - .3, .05, M.frame, sx * .72, 0, 0); d.box(.02, .5, .03, M.chrome, sx * .78, .9, .05); }
    X(0, BZ - .9).box(2.4, .012, 1.2, M.blackPlastic, 0, .003, 0); }
  { const l = X(BX + C, 1.85); l.box(.06, 2.4, 1.7, M.metalDark, 0, 0, 0); for (let i = 0; i < 16; i++) l.box(.075, .02, 1.66, M.frame, 0, .1 + i * .145, 0); }
  // Fixed exit doors at the four signed corridor ends. These are scene geometry only.
  const exitLabel = cnv(256, 72, (ctx) => {
    ctx.fillStyle = '#147141'; ctx.fillRect(0, 0, 256, 72);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 43px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', 128, 37);
  });
  const exitSign = new THREE.MeshBasicMaterial({ map: tex(exitLabel, false) });
  for (const side of [-1, 1]) for (const z of [-8, 8]) {
    const door = X(side * (BX + C), z, -side * PI / 2);
    for (const x of [-.61, .61]) door.box(.08, 2.48, .24, M.frame, x);
    door.box(1.22, .31, .24, M.frame, 0, 2.17);
    for (const x of [-.55, .55]) door.box(.045, 2.13, .09, M.frame, x, .04);
    door.box(1.1, .045, .09, M.frame, 0, 2.125);
    door.box(1.1, .08, .09, M.frame, 0, .04);
    door.at(0, 1.12, 0).geo(new THREE.PlaneGeometry(1.06, 2.01), M.glass);
    door.box(.88, .07, .055, M.chrome, 0, 1.04, .065);
    for (const x of [-.39, .39]) door.box(.075, .09, .07, M.frame, x, 1.03, .04);
    door.box(.032, .28, .04, M.chrome, -.39, .95, -.085);
    for (const y of [.97, 1.19]) door.box(.035, .035, .08, M.chrome, -.39, y, -.045);
    door.at(0, 2.34, .135).geo(new THREE.PlaneGeometry(.66, .18), exitSign);
    door.at(0, 2.34, -.135, PI).geo(new THREE.PlaneGeometry(.66, .18), exitSign);
  }
  // strong frosted film on the outside windows of the toilets and the MD's WC
  M.frostStrong = M.frosted.clone(); M.frostStrong.transparent = true; M.frostStrong.opacity = .96; M.frostStrong.transmission = 0; M.frostStrong.roughness = .7;
  for (const [A, B] of [[[13.1, BZ - .1], [BX - .1, BZ - .1]], [[BX - .1, 9.1], [BX - .1, BZ - .1]]]) prism(segPoly(A, B, .02), H_PARA, H_ROOM - .07, M.frostStrong, M.frostStrong);
  const wcWindowWall = segPoly([-14, -BZ + .085], [-12, -BZ + .085], .05);
  prism(wcWindowWall, H_PARA, 1.93, M.white, M.white);
  prism(wcWindowWall, 1.93, 2.05, M.frame, M.frame);
  prism(wcWindowWall, 2.05, H_ROOM - .07, M.frostStrong, M.frostStrong);
  buildWalls();
  // white columns at the hall corners
  for (const [x, z] of [[-11, -1], [11, -1], [-11, 9], [11, 9], [-13, -9], [13, -9], [-13, 9], [13, 9]]) new Xf().at(x, 0, z).box(.3, H_ROOM, .3, M.white, 0, 0, 0, .02);
}
// every room edge becomes one wall; where two rooms meet, the stronger wall wins (solid > frosted > glass); doors cut openings
function buildWalls() {
  const rank = { glass: 1, frost: 2, solid: 3 }, lines = { h: new Map(), v: new Map() };
  const add = (o, c, a, b, t) => { const k = c.toFixed(2); if (!lines[o].has(k)) lines[o].set(k, { c, list: [] }); lines[o].get(k).list.push([a, b, t]); };
  // between two rooms: a solid wall when either side is private or solid, else glass. Facing a corridor: clear glass, private rooms get a frosted band at eye level
  const pick = (cov) => cov.length > 1 ? (cov.some(q => q[2] !== 'glass') ? 'solid' : 'glass') : cov[0][2] === 'frost' ? 'band' : cov[0][2];
  for (const r of ROOMS) { add('h', r.z0, r.x0, r.x1, r.wall); add('h', r.z1, r.x0, r.x1, r.wall); add('v', r.x0, r.z0, r.z1, r.wall); add('v', r.x1, r.z0, r.z1, r.wall); }
  const runs = [];
  for (const o of ['h', 'v']) for (const { c, list } of lines[o].values()) {
    if (Math.abs(Math.abs(c) - (o === 'h' ? BZ : BX)) < .01) continue;
    const xs = [...new Set(list.flatMap(q => [q[0], q[1]]))].sort((p, q) => p - q); let cur = null;
    for (let i = 0; i < xs.length - 1; i++) { const a = xs[i], b = xs[i + 1], m = (a + b) / 2; const cov = list.filter(q => q[0] <= m && q[1] >= m);
      const t = cov.length ? pick(cov) : null;
      if (t && cur && cur.t === t && Math.abs(cur.b - a) < 1e-6) cur.b = b; else { if (cur) runs.push(cur); cur = t ? { o, c, a, b, t } : null; } }
    if (cur) runs.push(cur);
  }
  const P = (o, c, u) => o === 'h' ? [u, c] : [c, u];
  for (const r of runs) {
    let pieces = [[r.a, r.b]];
    for (const d of DOORS) if (d.o === r.o && Math.abs(d.c - r.c) < .01) pieces = pieces.flatMap(([a, b]) => d.b <= a || d.a >= b ? [[a, b]] : [[a, Math.max(a, d.a)], [Math.min(b, d.b), b]].filter(([p, q]) => q - p > .02));
    for (const [a, b] of pieces) { SEGS.push({ o: r.o, c: r.c, a, b, t: r.t }); const A = P(r.o, r.c, a), B = P(r.o, r.c, b); if (r.t === 'solid') solidWall(A, B); else { glassSeg(A, B, M.glass); if (r.t === 'band') prism(segPoly(A, B, .035), 1.0, 1.6, M.frosted, M.frosted); } }
  }
  for (const d of DOORS) {
    const run = runs.find(r => r.o === d.o && Math.abs(r.c - d.c) < .01 && r.a <= d.a + .01 && r.b >= d.b - .01), t = run ? run.t : 'glass';
    const A = P(d.o, d.c, d.a), B = P(d.o, d.c, d.b), room = d.room && roomById(d.room);
    if (t === 'solid') prism(segPoly(A, B, .14), 2.2, H_ROOM, M.white); else prism(segPoly(A, B, .12), H_ROOM - .07, H_ROOM, M.frame, M.frame);
    if (d.leaf && room) { // leaf stands open into the room
      const w = d.b - d.a, dir = Math.sign((d.o === 'h' ? room.cz : room.cx) - d.c) || 1, gm = t === 'solid' ? M.walnut : M.glass;
      if (d.o === 'h') { const l = X(d.a + .03, d.c + dir * w / 2); l.box(.03, H_ROOM - .16, w - .04, gm, 0, .04, 0); l.box(.02, .02, .14, M.chrome, .03, 1.0, dir * (w / 2 - .12)); }
      else { const l = X(d.c + dir * w / 2, d.a + .03); l.box(w - .04, H_ROOM - .16, .03, gm, 0, .04, 0); l.box(.14, .02, .02, M.chrome, dir * (w / 2 - .12), 1.0, .03); }
    }
    if (room && !room.noPlaque) plaquesAt.push({ d, room });
  }
}
const xz = (p) => [p[0], 0, p[1]];

/* ---------- plaques ---------- */
function plaque(text, x, y, z, ry, w = 1.25) {
  const t = tex(plaqueCanvas(text), 1); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, w * 120 / 512, .025), [M.metalDark, M.metalDark, M.metalDark, M.metalDark, std({ map: t, roughness: .3, metalness: .1 }), M.metalDark]);
  m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); plaques.push(m); return m;
}

/* ---------- furniture ---------- */
const loftFurnitureModels = new Map();
const FURNITURE_VERSION = '438-desk-render';
const furnitureFile = (name) => `models/office-furniture/${name}.glb?v=${FURNITURE_VERSION}`;

// p434 (martin): the real 3D furniture and car show in every quality and on the phone too (his Galaxy Z Flip handles it).
// Performance saves on shadows, light effects and resolution instead; High adds the full realistic lighting.
const loftRealFurniture = () => true;
async function loadLoftFurniture() {
  if (!loftRealFurniture()) return;
  const loader = new GLTFLoader();
  const names = ['executive-chair', 'grey-chair', 'visitor-chair', 'blue-sofa', 'sand-sofa',
    'director-desk', 'adjustable-desk', 'upstairs-desk', 'downstairs-desk'];
  const models = new Map();
  let timer;
  try {
    await Promise.race([
      Promise.all(names.map(async (name) => {
        try {
          const furnitureLoader = name === 'blue-sofa'
            ? new GLTFLoader().setMeshoptDecoder((await imp('libs/meshopt_decoder.module.js')).MeshoptDecoder)
            : loader;
          const { scene: model } = await furnitureLoader.loadAsync(furnitureFile(name));
          if (name === 'visitor-chair') {
            const materials = new Set();
            model.traverse((mesh) => {
              if (mesh.isMesh) materials.add(mesh.material);
            });
            for (const material of materials) material.color?.multiplyScalar(.34);
          }
          models.set(name, model);
        } catch (error) {
          console.warn('IBA Office furniture could not load:', name, error);
        }
      })),
      new Promise((resolve) => { timer = setTimeout(resolve, TOUCH ? 9000 : 3500); }) // p434: phones on mobile data get more time
    ]);
    for (const [name, model] of models) loftFurnitureModels.set(name, model);
  } finally {
    clearTimeout(timer);
  }
}

function drawLoftModel(name, xf, width, height, depth, rotation = 0, uniform = false) {
  const source = loftFurnitureModels.get(name);
  if (!source) return false;
  const model = new THREE.Group();
  model.rotation.y = rotation;
  model.add(source.clone(true));
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, uniform || name === 'blue-sofa');
  const size = bounds.getSize(new THREE.Vector3());
  if (Math.min(size.x, size.y, size.z) < .001) return false;
  const center = bounds.getCenter(new THREE.Vector3());
  // uniform 'fit' (p442): one scale for all three sides, the largest that fits inside width x height x depth (true proportions)
  // uniform 'width' (p443): length and depth keep the model's own proportion (sized by width), the height is set on its own
  const yScale = uniform === 'fit' ? Math.min(width / size.x, height / size.y, depth / size.z) : height / size.y;
  const xScale = uniform === 'width' ? width / size.x : uniform ? yScale : width / size.x;
  const zScale = uniform === 'width' ? xScale : uniform ? yScale : depth / size.z;
  const matrix = xf.m.clone()
    .multiply(new THREE.Matrix4().makeScale(xScale, yScale, zScale))
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z));
  model.traverse((mesh) => {
    if (mesh.isMesh && !Array.isArray(mesh.material)) {
      addG(mesh.geometry, mesh.material, matrix.clone().multiply(mesh.matrixWorld));
    }
  });
  return size.multiply(new THREE.Vector3(xScale, yScale, zScale));
}

function desk(xf, w = 1.6, d = .75, exec = false, modelName, uniform = false) {
  if (uniform && modelName) {
    const size = drawLoftModel(modelName, xf, w, .762, d, Math.PI / 2, true);
    if (size) { loftObstacle(xf, size.x, size.z); return; }
    modelName = null;
  }
  loftObstacle(xf, w, d);
  if (modelName === 'director-desk') {
    const returnDesk = xf.at(-w * .28, 0, d / 2 + .25);
    if (drawLoftModel(modelName, xf.at(0, 0, .25), w, .762, d + .5, Math.PI / 2)) {
      loftObstacle(returnDesk, w * .43, .52);
      return;
    }
  } else if (modelName) {
    const sideways = modelName === 'adjustable-desk' || modelName === 'upstairs-desk';
    if (drawLoftModel(modelName, xf, w, .762, d, sideways ? Math.PI / 2 : 0)) return;
  }
  xf.box(w, .045, d, M.walnut, 0, .72, 0, .01);
  if (exec) { xf.box(w - .06, .68, .04, M.walnut, 0, .04, -d / 2 + .12); xf.box(.04, .72, d - .04, M.walnut, -w / 2 + .03, 0, 0); xf.box(.04, .72, d - .04, M.walnut, w / 2 - .03, 0, 0); xf.box(.42, .6, d - .1, M.walnut, w / 2 - .26, .06, 0, .01); }
  else { for (const sx of [-1, 1]) { xf.box(.05, .72, .05, M.metalDark, sx * (w / 2 - .06), 0, d / 2 - .06); xf.box(.05, .72, .05, M.metalDark, sx * (w / 2 - .06), 0, -d / 2 + .06); } xf.box(w - .14, .3, .02, M.metalDark, 0, .38, -d / 2 + .08); xf.box(.42, .55, d - .12, M.lightwood, w / 2 - .3, .1, 0, .01); }
}
const deskMonitorHits = [];
function monitor(xf, k = 0, wide = .56, owner) {
  captureDeskMonitor(xf, () => drawMonitor(xf, k, wide, owner));
}
function drawMonitor(xf, k, wide, owner) {
  let hit;
  if (owner) {
    hit = new THREE.Mesh(new THREE.BoxGeometry(wide, wide * .6, .06), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.copy(xf.world(0, .9 + wide * .3, 0));
    hit.quaternion.setFromRotationMatrix(xf.m);
    hit.userData.monitorOwner = owner;
    hit.userData.monitorPosition = xf.world(0, 0, 0);
    scene.add(hit);
    deskMonitorHits.push(hit);
  }
  xf.box(.22, .015, .16, M.metalDark, 0, .765, 0); xf.box(.04, .2, .03, M.metalDark, 0, .78, -.02);
  xf.box(wide, wide * .6, .025, M.blackPlastic, 0, .9, 0, .006);
  const sc = new THREE.PlaneGeometry(wide - .03, wide * .6 - .03); addG(sc, screenMats[k % 3], xf.m.clone().multiply(tmpM.makeTranslation(0, .9 + wide * .3, .0135)));
  return hit;
}
function keyboard(xf) { xf.box(.42, .018, .14, M.blackPlastic, 0, .765, 0, .004); xf.box(.07, .02, .1, M.blackPlastic, .3, .765, 0, .01); }
function papers(xf, n = 3) { for (let i = 0; i < n; i++) xf.at((rnd() - .5) * .2, 0, (rnd() - .5) * .1, (rnd() - .5) * .4).box(.21, .01 + i * .004, .297, M.paperW, 0, .765, 0); }
const interactionTargets = [];
function registerInteraction(kind, xf, width, height, depth, directSit = false) {
  interactionTargets.push({ kind, xf, width, height, depth, directSit });
}
function officeChair(xf, leather = false, modelName, uniform = false) {
  registerInteraction('seat', xf, .57, .88, .55);
  if (modelName && uniform === 'tall' && drawLoftModel(modelName, xf, .7, 1.22, .7, 0, true)) return; // p451 (martin: his chair was too small for him): true shape, 1.22 m like the executive chair
  if (modelName && drawLoftModel(modelName, xf, .64, modelName === 'executive-chair' ? 1.254 : 1.02, .64, 0, uniform || modelName === 'executive-chair')) return;
  const seatM = leather ? M.leatherDark : M.mesh;
  for (let i = 0; i < 5; i++) { const a = i * TAU / 5; const l = xf.at(0, 0, 0, a); l.box(.04, .035, .32, M.chrome, 0, .07, .16); l.cyl(.025, .025, .05, M.blackPlastic, 0, 0, .31, 10); }
  xf.cyl(.025, .025, .34, M.chrome, 0, .09, 0, 12);
  xf.box(.5, .08, .48, seatM, 0, .43, 0, .03);
  const back = xf.at(0, 0, -.24).rot(-.12, 0, 0); back.box(.46, leather ? .7 : .58, .06, seatM, 0, .5, 0, .03);
  for (const sx of [-1, 1]) { xf.box(.03, .2, .03, M.metalDark, sx * .25, .45, -.02); xf.box(.06, .025, .26, M.blackPlastic, sx * .25, .64, 0, .01); }
}
function guestChair(xf, mat = M.leather, uniform = false) { registerInteraction('seat', xf, .52, .93, .53);
  if (LOFT && drawLoftModel('visitor-chair', xf, .54, .93, .54, PI / 2, uniform)) return; // p432: the model faces -x; turn it to face +z like every chair
  xf.box(.5, .07, .5, mat, 0, .42, 0, .03); xf.at(0, 0, -.23).rot(-.1, 0, 0).box(.48, .5, .06, mat, 0, .45, 0, .03);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) xf.box(.025, .42, .025, M.brass, sx * .21, 0, sz * .21);
}
function armchair(xf, mat = M.leather) { registerInteraction('seat', xf, .82, .92, .78);
  xf.box(.82, .38, .78, mat, 0, .06, 0, .06); xf.box(.62, .14, .62, mat, 0, .42, .06, .05);
  xf.box(.82, .5, .16, mat, 0, .42, -.31, .06); for (const sx of [-1, 1]) xf.box(.14, .3, .78, mat, sx * .34, .42, 0, .05);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) xf.box(.04, .06, .04, M.walnut, sx * .35, 0, sz * .33);
}
function sofa(xf, w = 2.1, mat = M.fabric, modelName) { loftObstacle(xf, w, .9); registerInteraction('seat', xf, w, .94, .9);
  if (modelName && (modelName === 'sand-sofa' ? drawLoftModel(modelName, xf, w, .97, 1.2, PI, 'width') : drawLoftModel(modelName, xf, w, .94, .9, PI))) return; // p442/p443: the sand sofa keeps its own proportions, sized by the width it is given (back up to 82 cm) // p432 (martin): the sofa models face -z; turn them so the seat faces the room (+z)
  xf.box(w, .36, .9, mat, 0, .08, 0, .06); for (let i = 0; i < 3; i++) xf.box(w / 3 - .06, .14, .7, mat, -w / 3 + i * w / 3, .44, .08, .05);
  xf.box(w, .5, .2, mat, 0, .44, -.35, .07); for (const sx of [-1, 1]) xf.box(.18, .28, .9, mat, sx * (w / 2 - .09), .44, 0, .06);
  for (const sx of [-1, 1]) xf.box(.05, .08, .05, M.metalDark, sx * (w / 2 - .1), 0, .3);
}
const SOFA_TURN = PI / 2;
function lSofa(xf, w = 2.6, d = 1.6, mat = M.fabric, side = 1, modelName) {
  if (modelName && drawLoftModel(modelName, xf.at(0, 0, (d - .9) / 2), w, .94, d, modelName === 'blue-sofa' ? -3 * PI / 4 : PI)) { // p432: seats face the room, chaise on the +x side
    loftObstacle(xf, w, .9);
    loftObstacle(xf.at(side * (w / 2 - .45), 0, .45 + (d - .9) / 2), .9, d - .9);
    registerInteraction('seat', xf.at(-side * .37, 0, 0), w - .74, .94, .9);
    return;
  }
  sofa(xf, w, mat);
  { const t = interactionTargets[interactionTargets.length - 1]; if (t?.xf === xf && w > 1.6 && xf.world(0, 0, 0).x > LX1 + 4) { t.xf = xf.at(-side * .45, 0, 0); t.width = w - .9; } } // p426 (martin: legs inside the cushion): you sit on the straight part, not over the chaise
  const cz = .45 + (d - .9) / 2, cx = side * (w / 2 - .45);
  xf.box(.9, .36, d - .9, mat, cx, .08, cz, .06); xf.box(.84, .14, d - .95, mat, cx, .44, cz, .05); xf.box(.18, .28, d - .9, mat, side * (w / 2 - .09), .44, cz, .06);
  xf.box(.05, .08, .05, M.metalDark, cx, 0, d - .5);
  for (const [x, m, a] of [[-w / 2 + .45, M.pillow, .2], [-w / 2 + .85, M.pillow2, -.15], [w / 2 - .5, M.pillow2, .1]]) xf.at(side * x, 0, -.18, a).rot(-.28, 0, 0).box(.42, .4, .12, m, 0, .5, 0, .05);
}
function coffeeTable(xf, round = true, r = .45) { if (round) { xf.cyl(r, r, .04, M.walnut, 0, .44, 0, 32); xf.cyl(.05, .05, .42, M.metalDark, 0, .02, 0); xf.cyl(.25, .27, .02, M.metalDark, 0, 0, 0, 24); } else { xf.box(1.1, .05, .6, M.walnut, 0, .38, 0, .01); xf.box(1.0, .02, .5, M.walnut, 0, .12, 0); for (const sx of [-1, 1]) xf.box(.04, .38, .5, M.metalDark, sx * .5, 0, 0); } }
function shelf(xf, w = 1.2, h = 2.0, d = .38, fill = true) {
  xf.box(w, h, .02, M.walnut, 0, 0, -d / 2 + .01); xf.box(.03, h, d, M.walnut, -w / 2 + .015, 0, 0); xf.box(.03, h, d, M.walnut, w / 2 - .015, 0, 0);
  const n = Math.round(h / .4); for (let i = 0; i <= n; i++) xf.box(w, .03, d, M.walnut, 0, i * (h - .03) / n, 0);
  if (!fill) return;
  for (let i = 0; i < n; i++) {
    const y0 = i * (h - .03) / n + .03; let x = -w / 2 + .05; const mode = rnd();
    if (mode < .2) { xf.box(.36, .26, .3, M.box, -w / 4, y0, .02); xf.box(.36, .26, .3, M.box, w / 4, y0, .02); continue; }
    while (x < w / 2 - .1) { const bw = .055 + rnd() * .02, bh = .28 + rnd() * .04; const mat = [M.binderBlack, M.binderNavy, M.binderWhite][Math.floor(rnd() * 3)]; xf.at(x + bw / 2, 0, .02, 0).box(bw, bh, .28, mat, 0, y0, 0); x += bw + .004; if (rnd() < .08) x += .12; }
  }
}
function credenza(xf, w = 1.8) { xf.box(w, .7, .45, M.walnut, 0, .05, 0, .01); xf.box(w, .05, .45, M.blackPlastic, 0, 0, 0); for (let i = 1; i < 3; i++) xf.box(.008, .6, .002, M.wallCap, -w / 2 + i * w / 3, .1, .226); for (let i = 0; i < 6; i++) xf.at(-w / 2 + .25 + i * .07, 0, 0).box(.06, .3, .26, [M.binderBlack, M.binderWhite][i % 2], 0, .75, 0); }
function plant(xf, h = 1.3, potM = M.pot, potR = .22) {
  registerInteraction('plant', xf, potR * 2, h, potR * 2);
  xf.cyl(potR, potR * .8, potR * 2, potM, 0, 0, 0, 24); xf.cyl(potR * .92, potR * .92, .01, M.soil, 0, potR * 2 - .03, 0, 20);
  const n = Math.round(50 + h * 30), top = potR * 2;
  for (let i = 0; i < 5; i++) { const a = rnd() * TAU, lean = .15 + rnd() * .2; xf.at(0, top, 0, a).rot(lean, 0, 0).cyl(.012, .016, h * .7, M.stem, 0, 0, 0, 6); }
  const leaf = new THREE.PlaneGeometry(.13, .26); leaf.translate(0, .13, 0);
  for (let i = 0; i < n; i++) {
    const y = top + h * (.25 + rnd() * .75), rad = (.12 + rnd() * .3) * (1 - (y - top) / (h * 1.6)) + .05, a = rnd() * TAU;
    const m = xf.m.clone().multiply(tmpM.makeTranslation(Math.cos(a) * rad, y, Math.sin(a) * rad)).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-.4 - rnd() * .9, -a + PI / 2, (rnd() - .5) * .6, 'YXZ')));
    const sc = .8 + rnd() * .6; m.multiply(new THREE.Matrix4().makeScale(sc, sc, sc)); addG(leaf, M.leaf, m);
  }
}
function smallPlant(xf, y = .765) { const p = xf.at(0, y, 0).scl(.35); plant(p, 1.1, M.potWhite, .2); }
function blossomVase(xf) {
  xf.cyl(.12, .16, .9, M.ceramic, 0, 0, 0, 24);
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, l = .7 + rnd() * .4; const b = xf.at(0, .85, 0, a).rot(.28 + rnd() * .2, 0, 0); b.cyl(.006, .01, l, M.stem, 0, 0, 0, 5); for (let k = 0; k < 9; k++) { const t = .3 + rnd() * .7; addG(new THREE.IcosahedronGeometry(.025 + rnd() * .015, 0), M.blossom, b.m.clone().multiply(tmpM.makeTranslation((rnd() - .5) * .1, l * t, (rnd() - .5) * .1))); } }
}
const lampLights = [];
function floorLamp(xf, light = true) {
  xf.cyl(.17, .17, .02, M.brass, 0, 0, 0, 24); xf.cyl(.012, .012, 1.45, M.brass, 0, .02, 0, 8);
  xf.cyl(.2, .24, .3, M.shade, 0, 1.35, 0, 28, true); lampLights.push({ p: xf.world(0, 1.45, 0), big: true, light });
}
function drawDeskLamp(xf) {
  xf.cyl(.07, .07, .015, M.brass, 0, 0, 0, 16);
  xf.cyl(.008, .008, .34, M.brass, 0, 0, 0, 6);
  xf.cyl(.09, .12, .14, M.shade, 0, .3, 0, 20, true);
}
function deskLamp(xf, x, z) {
  const l = xf.at(x, .765, z);
  drawDeskLamp(l);
  lampLights.push({ p: l.world(0, .37, 0), big: false });
}
function wcPan(xf) { registerInteraction('toilet', xf, .43, .65, .65); xf.box(.38, .4, .5, M.ceramicW, 0, 0, .05, .12); xf.box(.4, .05, .48, M.ceramicW, 0, .4, .05, .02); xf.box(.42, .38, .17, M.ceramicW, 0, .4, -.25, .04); }
function basin(xf) { registerInteraction('wash', xf, .55, 1.04, .45); xf.box(.55, .85, .45, M.walnut, 0, 0, 0, .01); xf.cyl(.18, .14, .1, M.ceramicW, 0, .85, 0, 24); xf.box(.5, .7, .02, M.chrome, 0, 1.15, -.22); }
function rug(xf, w, d) { xf.box(w, .008, d, M.rug, 0, LOFT ? .019 : .002, 0); } // p326: in the loft, on top of the tile/carpet
function art(xf, w = 1.0, h = .7) { xf.box(w + .06, h + .06, .03, M.walnut, 0, 0, 0); addG(new THREE.PlaneGeometry(w, h), M.art, xf.m.clone().multiply(tmpM.makeTranslation(0, (h + .06) / 2, .016))); }
function waterCooler(xf) { xf.box(.32, 1.0, .32, M.robotWhite, 0, 0, 0, .02); xf.cyl(.14, .14, .4, M.water, 0, 1.0, 0, 20); }

/* ---------- seats ---------- */
let irwinDrawer = null, irwinPrinter = null;
const SEATS = []; // {xf, who, pose}
function workstationSurface(opts = {}) {
  const d = opts.exec ? .85 : .72;
  // The oak top on the QS desk model ends near its center; the low return extends farther.
  const top = opts.qsTop ? { back: -.49 * d, front: .025 * d } : null;
  return { w: opts.w || (opts.exec ? 1.9 : 1.5), d, height: .765, top };
}
function workstation(xf, who, opts = {}) {
  const upstairs = LOFT && xf.world(0, 0, 0).y >= LMZ - .05;
  const deskModel = LOFT && (who === 'IRWIN' ? 'adjustable-desk' : who === 'Managing Director' ?
    'director-desk' : upstairs ? 'upstairs-desk' : 'downstairs-desk');
  // p529 (martin): every downstairs desk model has the same short oak top as the QS desks (p503), so screen, keyboard
  // and mouse go on that top (HR, Accounts, Designer, IT, Procurement and Build workstations sat on the front edge / off it)
  if (deskModel === 'downstairs-desk') opts.qsTop = true;
  const exec = !!opts.exec, { w, d, top } = workstationSurface(opts);
  desk(xf, w, d, exec, deskModel);
  const screenZ = top ? top.back + .11 : d / 2 - .35;
  const computer = () => {
    monitor(xf.at(opts.two ? -.3 : 0, 0, screenZ), opts.k || 0, .56, who || '*');
    if (opts.two) monitor(xf.at(.32, 0, screenZ, -.25), (opts.k || 0) + 1, .5, who || '*'); // '*' = whoever sits at a spare desk
  };
  const prop = (type, at, draw) => homePiece(type, draw, at);
  if (opts.customComputer) {
    prop('deskComputer', xf, () => {
      // The fallback and the loaded computer occupy the same editable piece.
      homeMonitorStack.push(null);
      try { buildIrwinComputer(xf, intoGroup(computer), true); } finally { homeMonitorStack.pop(); }
    });
  } else computer();
  const keys = xf.at(0, 0, top ? top.front - .10 : d / 2 - .08), mouse = keys.at(.3, 0, 0);
  prop('deskKeys', keys, () => keys.box(.42, .018, .14, M.blackPlastic, 0, .765, 0, .004));
  prop('deskMouse', mouse, () => mouse.box(.07, .02, .1, M.blackPlastic, 0, .765, 0, .01));
  const paperSpot = xf.at(-w / 2 + .3, 0, top ? (top.back + top.front) / 2 : .05);
  prop('deskPapers', paperSpot, () => papers(paperSpot, 3));
  if (opts.lamp) prop('deskLight', xf, () => deskLamp(xf, w / 2 - .18, -d / 2 + .18));
  if (opts.plant) smallPlant(xf.at(-w / 2 + .15, 0, -d / 2 + .15));
  const bin = xf.at(opts.tuckBin ? -w / 2 + .22 : w / 2 + .22, 0, .1);
  prop('deskBin', bin, () => { bin.cyl(.13, .11, .34, M.bin, 0, 0, 0, 18, true); bin.cyl(.105, .105, .012, M.bin, 0, .004, 0, 18); }); // p439: a bottom, so a click into the bin picks it (it was hollow)
  // chair on the user's side (desk local +z is the user side, user faces -z)
  const chair = xf.at(0, 0, d / 2 + .38, PI); officeChair(chair, exec, LOFT ? (upstairs ? 'executive-chair' : 'grey-chair') : null, opts.bigChair ? 'tall' : false);
  SEATS.push({ xf: chair, who, pose: 'type' }); // p180: spare desks are seats too
}
// room frame kept for helpers that still use a side + radius
function roomXf(s, r, u = 0, turn = 0) { const p = sp(s, r, u); const n = nrm(s); return new Xf().at(p[0], 0, p[1], Math.atan2(-n[0], -n[1]) + turn); }
function tree(xf, h = 3.6) {
  xf.cyl(.09, .13, h * .55, M.bark, 0, 0, 0, 10);
  for (let i = 0; i < 4; i++) { const g = new THREE.IcosahedronGeometry(h * (.2 + rnd() * .08), 1); addG(g, M.canopy, xf.m.clone().multiply(tmpM.makeTranslation((rnd() - .5) * h * .3, h * (.62 + rnd() * .22), (rnd() - .5) * h * .3))); }
}
function planter(xf, w = 1.0, d = .45, h = .55, plantH = 1.0) { xf.box(w, h, d, M.white, 0, 0, 0, .02); xf.box(w - .06, .02, d - .06, M.soil, 0, h - .03, 0); for (const x of w > .7 ? [-w / 4, w / 4] : [0]) plant(xf.at(x, h - .3, 0).scl(.9), plantH, M.soil, .0001); }
function whiteboard(xf, w = 1.6) { xf.box(w, 1.0, .03, M.white, 0, .95, 0); xf.box(w + .04, .04, .06, M.chrome, 0, .93, .02); for (let i = 0; i < 5; i++) xf.box(.3 + rnd() * .6, .015, .005, M.binderNavy, -w / 2 + .2 + rnd() * (w - 1), 1.1 + i * .14, .02); for (const sx of [-1, 1]) xf.box(.04, .95, .04, M.chrome, sx * w / 2, 0, 0); }
function planTable(xf) { xf.box(2.0, .04, 1.1, M.walnut, 0, .9, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) xf.box(.05, .9, .05, M.white, sx * .95, 0, sz * .5); for (let i = 0; i < 3; i++) xf.at(-.5 + i * .5, 0, (rnd() - .5) * .3, (rnd() - .5) * .4).box(.84, .004, .59, M.paperW, 0, .94 + i * .002, 0); }
function draftDesk(xf, who) { xf.box(1.4, .04, .9, M.walnut, 0, .74, 0); xf.at(0, .78, -.05).rot(-.5, 0, 0).box(1.2, .02, .8, M.white, 0, 0, 0); for (const sx of [-1, 1]) xf.box(.05, .74, .7, M.white, sx * .66, 0, 0); monitor(xf.at(.45, 0, -.25, -.3), 2, .5); const ch = xf.at(0, 0, .8, PI); officeChair(ch); if (who) SEATS.push({ xf: ch, who, pose: 'type' }); }
function rack(xf, w = 2.4, h = 2.3) { for (const sx of [-1, 1]) for (const sz of [-1, 1]) xf.box(.06, h, .06, M.rackBlue, sx * (w / 2 - .03), 0, sz * .42); for (let i = 0; i < 4; i++) { const y = .15 + i * (h - .2) / 3.2; xf.box(w, .05, .9, M.rackOrange, 0, y, 0); let x = -w / 2 + .1; while (x < w / 2 - .4) { const bw = .35 + rnd() * .3, bh = .25 + rnd() * .3; xf.box(bw, bh, .55 + rnd() * .25, M.box, x + bw / 2, y + .05, 0); x += bw + .05 + rnd() * .15; } } }
function serverRack(xf) { xf.box(.6, 2.0, .8, M.blackPlastic, 0, 0, 0, .02); for (let i = 0; i < 10; i++) xf.box(.5, .02, .01, i % 3 ? M.robotEye : M.led, 0, .3 + i * .16, .405); }
function pantryCounter(xf, w = 3.2) { registerInteraction('wash', xf.at(-w / 4, 0, 0), .55, .98, .60); registerInteraction('fridge', xf.at(w / 2 + .38, 0, 0), .7, 2, .65); xf.box(w, .86, .6, M.white, 0, 0, 0, .01); xf.box(w + .02, .04, .62, M.whiteMarble, 0, .86, 0); xf.box(.5, .02, .4, M.chrome, -w / 4, .9, 0); xf.box(.3, .38, .3, M.blackPlastic, w / 4, .9, -.05, .03); xf.box(.7, 2.0, .65, M.chrome, w / 2 + .38, 0, 0, .02); for (let i = 0; i < 3; i++) xf.cyl(.04, .035, .1, M.potWhite, -.2 + i * .12, .9, .1, 12); }
function stool(xf) { xf.cyl(.18, .18, .05, M.leatherDark, 0, .72, 0, 20); xf.cyl(.02, .02, .7, M.chrome, 0, .02, 0, 8); xf.cyl(.2, .2, .02, M.chrome, 0, 0, 0, 20); }
// name plate beside each door, on the corridor side, at eye level
function plaqueDoor({ d, room }) {
  const run = (u) => SEGS.some(s => s.o === d.o && Math.abs(s.c - d.c) < .01 && u > s.a + .05 && u < s.b - .05);
  const pw = Math.min(1.5, .3 + room.name.length * .085), cand = [d.b + .12 + pw / 2, d.a - .12 - pw / 2];
  // p254 (martin): the tag goes on this room's own wall and never beside a neighbour's door (Procurement's tag sat at the Architect door)
  const lo = d.o === 'h' ? room.x0 : room.z0, hi = d.o === 'h' ? room.x1 : room.z1;
  const others = plaquesAt.map((q) => q.d).filter((x) => x !== d && x.o === d.o && Math.abs(x.c - d.c) < .01);
  const ok = (u) => run(u) && (lo == null || (u - pw / 2 >= lo - .02 && u + pw / 2 <= hi + .02)) && others.every((x) => u + pw / 2 + .08 < x.a || u - pw / 2 - .08 > x.b);
  const u = cand.find(ok); const y = u === undefined ? H_ROOM - .32 : 1.6, uu = u === undefined ? (d.a + d.b) / 2 : u;
  const out = -Math.sign((d.o === 'h' ? room.cz : room.cx) - d.c) || 1, off = .09 * out;
  if (d.o === 'h') plaque(room.name, uu, y, d.c + off, out > 0 ? 0 : PI, pw);
  else plaque(room.name, d.c + off, y, uu, out > 0 ? PI / 2 : -PI / 2, pw);
}
// cubicle bench: desks back to back along x with a centre screen and side screens between the seats
function pod(cx, cz, cols, names, rows = 2) {
  const w = 1.4;
  for (let i = 0; i < cols * rows; i++) { const row = rows === 2 ? (i < cols ? -1 : 1) : 1, x = cx + (i % cols - (cols - 1) / 2) * w;
    workstation(X(x, cz + row * .37, row > 0 ? 0 : PI), names[i] || null, { k: i, w, plant: i === 1, lamp: false }); }
  const sc = X(cx, cz); sc.box(cols * w + .06, .45, .04, M.fabricBlue, 0, .76, 0, .01);
  for (let i = 0; i <= cols; i++) for (const s of rows === 2 ? [-1, 1] : [1]) sc.box(.035, .45, .72, M.fabricBlue, (i - cols / 2) * w, .76, s * .37, .01);
}
function roundTable(x, z, r, n, mat = M.fabricBlue, y = 0) {
  const t = XY(x, y, z); t.cyl(r, r, .04, M.walnut, 0, .72, 0, 32); t.cyl(.05, .05, .72, M.metalDark, 0, 0, 0, 12); t.cyl(.25, .27, .02, M.metalDark, 0, 0, 0, 24);
  for (let i = 0; i < n; i++) { const a = i * TAU / n + PI / 4; guestChair(t.at(Math.sin(a) * (r + .38), 0, Math.cos(a) * (r + .38), a + PI), mat); }
}
function wallTv(xf, w = 2.0) { const h = w * .56; xf.box(w, h, .04, M.tv, 0, 1.05, .02, .01); addG(new THREE.PlaneGeometry(w - .05, h - .05), screenMats[1], xf.m.clone().multiply(tmpM.makeTranslation(0, 1.05 + h / 2, .042))); } // p459: a TV on the wall (put its back against a wall)
function tvUnit(xf, w = 1.7) { xf.box(w + .1, .45, .42, M.walnut, 0, 0, 0, .01); xf.box(w, w * .56, .05, M.tv, 0, 1.0, -.15, .01); addG(new THREE.PlaneGeometry(w - .06, w * .56 - .06), screenMats[1], xf.m.clone().multiply(tmpM.makeTranslation(0, 1.0 + w * .28, -.12))); }
// p436 (martin): office pieces that were drawn inline, now functions so Build office can move them
function meetingTable(t, w, d, baseW, baseD, n, step, cz) { loftObstacle(t, w, d); t.box(w, .06, d, M.walnut, 0, .72, 0, .02); t.box(baseW, .72, baseD, M.metalDark);
  for (let i = 0; i < n; i++) { const dx = -(n - 1) / 2 * step + i * step; officeChair(t.at(dx, 0, -cz, 0), true); officeChair(t.at(dx, 0, cz, PI), true); } }
let receptionXf = null;
function receptionDesk(d) { // the front of the counter faces local -z; Hafiz and Rina sit on the +z side
  receptionXf = d; loftObstacle(d, 3.9, 1.0);
  d.box(3.8, 1.1, .12, M.white, 0, 0, -.38, .02); d.box(3.9, .05, .4, M.whiteMarble, 0, 1.1, -.4); d.box(3.7, .02, .02, M.led, 0, .05, -.45);
  d.box(3.6, .04, .75, M.white, 0, .72, .05, .01); for (const sx of [-1, 1]) { d.box(.06, .72, .75, M.white, sx * 1.8, 0, .05); d.box(.2, .42, .45, M.blackPlastic, sx * 1.4, 0, .1, .01); }
  for (const [sx, k] of [[-.8, 0], [.8, 2]]) { monitor(d.at(sx, 0, -.12), k); keyboard(d.at(sx, 0, .18)); }
  papers(d.at(0, 0, 0), 2);
  const c1 = d.at(.8, 0, .85, PI); officeChair(c1, false, 'grey-chair'); SEATS.push({ xf: c1, who: 'Hafiz', pose: 'type' });
  const c2 = d.at(-.8, 0, .85, PI); officeChair(c2, false, 'grey-chair'); SEATS.push({ xf: c2, who: 'Rina', pose: 'type' });
  const pl = d.world(0, .42, -.45); lplate('Reception', pl.x, pl.y, pl.z, 0, 1.4);
}
function irwinDrawerBox(xf) { xf.box(2.0, .65, .48, M.walnut, 0, 0, 0, .02); for (const y of [.05, .27]) for (const dx of [-.5, .5]) { xf.box(.94, .19, .04, M.batten, dx, y, .245, .01); xf.box(.24, .028, .04, M.chrome, dx, y + .11, .27, .006); } loftObstacle(xf, 2.0, .48); }
function deskScreen(xf, w) { xf.box(w, .35, .03, M.frosted, 0, .76, 0); }
function procScreen(xf) { xf.box(.84, .40, .06, M.slat, 0, .74, 0); xf.box(.84, .25, .035, M.loftFrost, 0, 1.14, 0); for (const y of [.74, 1.13, 1.38]) xf.box(.865, .035, .075, M.loftBlack, 0, y, 0); }
function cubicleDesk(xf, side = -1, returnDepth = 1.12) {
  const backWidth = 1.68, backDepth = .64, returnWidth = .56;
  const edge = side * (backWidth - returnWidth) / 2;
  const arm = xf.at(edge, 0, (backDepth + returnDepth) / 2);
  loftObstacle(xf, backWidth, backDepth);
  loftObstacle(arm, returnWidth, returnDepth);
  xf.box(backWidth, .045, backDepth, M.lightwood, 0, .72, 0);
  arm.box(returnWidth, .045, returnDepth, M.lightwood, 0, .72, 0);
  for (const [x, z] of [[-.77, -.25], [.77, -.25], [-edge, .25], [edge, backDepth / 2 + returnDepth - .07]]) {
    xf.box(.06, .72, .06, M.loftBlack, x, 0, z);
  }
}
function printerBox(xf) { xf.box(.8, .95, .65, M.white, 0, 0, 0, .02); xf.box(.74, .35, .6, M.blackPlastic, 0, .95, 0, .02); xf.box(.4, .01, .3, M.paperW, 0, 1.31, .05); }
function smallTable(xf, w = 1.4, d = .8) { xf.box(w, .04, d, M.walnut, 0, .74, 0); for (const sx of [-1, 1]) xf.box(.04, .74, d - .1, M.white, sx * (w / 2 - .06), 0, 0); }
function stall(x0, x1, zFront, zBack, ryPan) { // toilet cubicle: front panel with door, pan at the back
  const m = (x0 + x1) / 2; X(m, zFront).box(x1 - x0 - .02, 1.9, .04, M.cubicle, 0, .12, 0); X(m, zFront).box(.02, .1, .03, M.chrome, (x1 - x0) / 2 - .18, 1.0, Math.sign(zFront - zBack) * .03);
  wcPan(X(m, zBack + Math.sign(zFront - zBack) * .45, ryPan));
}
// p557 (martin: "toilet has no door inside each seat"): the loft toilets get a front with a closed door on each WC, like the old office
function stallFront(x0, x1, z, out = 1) {
  const w = x1 - x0, m = (x0 + x1) / 2, dw = Math.min(.66, w - .2), side = (w - dw) / 2, f = X(m, z);
  for (const s of [-1, 1]) f.box(side - .01, 1.9, .04, M.cubicle, s * (dw / 2 + side / 2), .12, 0); // fixed panels either side
  f.box(w, .05, .06, M.chrome, 0, 2.02, 0); // top rail
  f.box(dw - .01, 1.78, .035, M.walnut, 0, .16, out * .012); // the door
  f.box(.02, .12, .03, M.chrome, dw / 2 - .1, 1.0, out * .04); // handle
  f.box(.05, .03, .006, M.exitSign, dw / 2 - .1, 1.12, out * .032); // vacant sign
}
function stallWall(x, z0, z1) { X(x, (z0 + z1) / 2).box(.04, 1.9, Math.abs(z1 - z0), M.cubicle, 0, .12, 0); }

function execRoom(r) {
  const s = r.side || -1, cx = r.cx;
  workstation(X(cx, r.z0 + 1.9, PI), r.who, { exec: true, lamp: true, two: r.id === 'fin', k: r.who.length % 3, w: 1.9 });
  for (const sx of [-.5, .5]) guestChair(X(cx + sx, r.z0 + 3.05, PI), M.fabricBlue);
  credenza(X(cx, r.z0 + .35), Math.min(2.2, r.w - 1.8)); smallPlant(X(cx + .8, r.z0 + .35).at(0, -.02, 0));
  for (const x of [r.x0 + .45, r.x1 - .45]) plant(X(x, r.z0 + .45), 1.3 + rnd() * .3, M.potWhite);
  const wx = s < 0 ? r.x0 + .55 : r.x1 - .55, ox = s < 0 ? r.x1 - .25 : r.x0 + .25;
  if (r.plan) { planTable(X(cx, r.z1 - 2.3)); }
  else { sofa(X(wx, r.z1 - 3.0, s < 0 ? PI / 2 : -PI / 2), 2.0, M.fabricWarm); coffeeTable(X(wx - s * 1.05, r.z1 - 3.0, PI / 2), false); floorLamp(X(wx, r.z1 - 1.6), false); }
  shelf(X(ox, r.z0 + 1.7, s < 0 ? -PI / 2 : PI / 2), 1.2, 2.0, .38);
}

function furnishRoom(r) {
  const t = r.type;
  if (t === 'exec') return execRoom(r);
  if (t === 'md') {
    workstation(X(-19.49, -15.13, PI), r.who, { exec: true, lamp: true, two: true, k: 1, w: 2.15 });
    for (const sx of [-.55, .55]) guestChair(X(-19.49 + sx, -13.98, PI), M.fabricBlue);
    credenza(X(-19.55, -16.72), 2.25); shelf(X(-17.13, -16.69), 1.42, 2.0, .38);
    rug(X(-16.75, -10.75), 3.0, 2.45); sofa(X(-16.75, -9.88, PI), 2.6, M.fabricWarm); coffeeTable(X(-16.75, -10.95), false);
    for (const z of [-12.6, -11.2]) armchair(X(-19.5, z, PI / 2), M.fabricBlue);
    roundTable(-17.0, -12.86, .45, 3); floorLamp(X(-20.5, -10.0), false); plant(X(-20.49, -12.83), 1.25, M.potWhite);
    wcPan(X(-12.67, -16.58)); basin(X(-13.66, -16.63)); return;
  }
  if (t === 'boardroom') {
    const tb = X(4.25, -13.2); const top = new THREE.CapsuleGeometry(.8, 5.6, 8, 24); top.rotateZ(PI / 2); top.scale(1, .03 / 1.6, 1); top.translate(0, .74, 0);
    tb.geo(top, M.walnut); tb.box(5.0, .7, .5, M.white, 0, .02, 0, .02);
    const who = ['Site PM', 'Consultant', 'Vendor']; let k = 0;
    for (let i = 0; i < 7; i++) for (const sz of [-1, 1]) { const c = tb.at(-2.85 + i * .95, 0, sz * 1.2, sz > 0 ? PI : 0); officeChair(c, true); if ((i === 1 && sz > 0) || (i === 3 && sz < 0) || (i === 5 && sz > 0)) SEATS.push({ xf: c, who: who[k++], pose: 'sit' }); }
    for (const sx of [-1, 1]) officeChair(tb.at(sx * 3.75, 0, 0, sx > 0 ? -PI / 2 : PI / 2), true);
    for (let i = 0; i < 6; i++) papers(tb.at(-2.4 + i * .95, 0, .45 * (i % 2 ? -1 : 1)), 1); smallPlant(tb.at(-.6, 0, 0), .76); smallPlant(tb.at(.6, 0, 0), .76);
    const tv = X(-.68, -13.2, PI / 2); credenza(tv, 2.6); tv.box(2.4, 1.35, .05, M.tv, 0, .95, 0, .01); addG(new THREE.PlaneGeometry(2.32, 1.27), screenMats[1], tv.m.clone().multiply(tmpM.makeTranslation(0, 1.625, .027)));
    credenza(X(4.25, -16.65), 3.0); for (const x of [-.5, 9.0]) plant(X(x, -16.5), 1.5, M.potWhite); plant(X(9.0, -9.6), 1.3, M.potWhite);
    return;
  }
  if (t === 'meeting') {
    const tb = X(-8.5, -4.3, PI / 2); const top = new THREE.CapsuleGeometry(.6, 2.6, 8, 24); top.rotateZ(PI / 2); top.scale(1, .03 / 1.2, 1); top.translate(0, .74, 0);
    tb.geo(top, M.walnut); tb.box(2.4, .7, .4, M.white, 0, .02, 0, .02);
    for (let i = 0; i < 3; i++) for (const sz of [-1, 1]) officeChair(tb.at(-1.0 + i * 1.0, 0, sz * 1.0, sz > 0 ? PI : 0));
    officeChair(tb.at(-2.15, 0, 0, PI / 2)); papers(tb.at(0, 0, .3), 2);
    const tv = X(-8.5, -6.75); credenza(tv, 2.0); tv.box(1.9, 1.07, .05, M.tv, 0, .95, 0, .01); addG(new THREE.PlaneGeometry(1.84, 1.01), screenMats[1], tv.m.clone().multiply(tmpM.makeTranslation(0, 1.485, .027)));
    plant(X(-10.5, -1.5), 1.2, M.potWhite); whiteboard(X(-10.88, -4.3, PI / 2), 1.6); return;
  }
  if (t === 'bot') {
    for (const [x, n] of [[-5.0, 'Rina'], [-4.0, 'Sami'], [-3.0, '']]) { const c = X(x, -6.0); c.cyl(.35, .35, .02, M.blackPlastic, 0, 0, 0, 28); c.cyl(.3, .3, .021, M.robotEye, 0, 0, 0, 28); }
    shelf(X(-4, -6.78), 3.2, 1.0, .38); workstation(X(-4.2, -2.9, PI), null, { k: 0, two: true }); serverRack(X(-5.55, -3.4, PI / 2)); return;
  }
  if (t === 'server') {
    for (let i = 0; i < 4; i++) serverRack(X(-1.2 + i * .7, -6.35));
    workstation(X(-.6, -2.9, PI), 'IT Support', { k: 0, two: true, lamp: true }); shelf(X(1.75, -4.2, -PI / 2), 1.0, 1.6, .38); return;
  }
  if (t === 'log') { pod(4, -4.4, 2, ['Imran', 'Suhil', null, null]); shelf(X(4, -6.78), 2.2, 1.2, .38); const pb = X(5.4, -2.0, .2); pb.box(.6, .4, .5, M.box); pb.box(.5, .35, .45, M.box, .05, .4, 0); plant(X(2.4, -6.5), 1.1, M.potWhite); return; }
  if (t === 'archive') {
    for (const x of [7.1, 8.55, 10.0]) { const c = X(x, -4.7, PI / 2); shelf(c, 3.4, 2.0, .38); shelf(c.at(0, 0, -.4, PI), 3.4, 2.0, .38); }
    return;
  }
  if (t === 'acc') {
    pod(-17.3, -3.6, 3, ['Aslam', 'Accounts 2', 'Gio', 'Accounts 3', 'Accounts 4', null]);
    for (const z of [-5.4, -3.8, -2.2]) shelf(X(-20.75, z, PI / 2), 1.4, 2.0, .38);
    roundTable(-14.9, -5.9, .5, 3); plant(X(-13.6, -6.5), 1.3, M.potWhite); plant(X(-20.5, -1.0), 1.2); whiteboard(X(-17.3, -6.86), 1.8); return;
  }
  if (t === 'spare') {
    workstation(X(-19.5, .95, -PI / 2), 'Designer', { exec: true, two: true, lamp: true, w: 1.65 });
    planTable(X(-15.85, .14));
    // Alongside the entrance, facing the designer desk across the room.
    sofa(X(-13.6, .37, -PI / 2), 1.55, M.fabricWarm);
    coffeeTable(X(-14.65, .98), true, .26);
    shelf(X(-17.55, -.27), 1.08, 1.2, .38);
    plant(X(-20.45, 2.03), 1.05, M.potWhite); return;
  }
  if (t === 'hr') {
    workstation(X(-19.75, 3.85, -PI / 2), 'HR Officer', { exec: true, lamp: true, w: 1.65 });
    [-18.4, -16.95, -15.5].forEach((x, i) => {
      workstation(X(x, 6.25, PI), i === 0 ? 'HR Assistant' : null, { w: 1.15, k: i });
    });
    roundTable(-14.1, 5.08, .35, 2); // Visitor chairs beside the entrance, clear of its opening at z 2.75-3.65.
    shelf(X(-19.05, 2.73), 1.35, 1.55, .38); shelf(X(-17.2, 2.72), 1.6, 1.0, .38); return;
  }
  if (t === 'site') {
    pod(18.3, -4.9, 2, ['Site DC 1', 'Site DC 2', 'QS', 'Head Draftsman']); pod(18.3, -1.9, 2, [null, null, null, null]);
    planTable(X(14.48, -3.6, PI / 2)); whiteboard(X(20.78, -1.3, -PI / 2), 1.6); plant(X(20.5, -6.5), 1.3); return;
  }
  if (t === 'warehouse') {
    rack(X(18.7, .62), 3.8, 2.2); rack(X(18.7, 2.88), 3.8, 2.2);
    workstation(X(14.2, .5, 0), 'Store keeper', { k: 0, w: 1.2 }); workstation(X(15.45, .5, 0), null, { k: 1, w: 1.2 });
    const pal = X(15.6, 2.7, .15); pal.box(1.2, .14, 1.0, M.box); for (let i = 0; i < 4; i++) pal.box(.5, .4, .45, M.box, (i % 2 - .5) * .55, .14 + Math.floor(i / 2) * .41, (i % 2 ? .2 : -.2)); return;
  }
  if (t === 'proc') {
    [14.35, 15.68, 17.01, 18.34].forEach((x, i) => {
      workstation(X(x, 6.45, PI), i === 0 ? 'Procurement 2' : null, { w: 1.15, k: i });
    });
    workstation(X(19.48, 4.39, PI / 2), 'Procurement Lead', { exec: true, lamp: true, two: true, w: 1.65, k: 2, tuckBin: true });
    shelf(X(16.67, 3.76), 1.25, 1.2, .38);
    const drawers = X(20.65, 6.42, -PI / 2);
    drawers.box(.78, .7, .46, M.walnut, 0, .035, 0, .018);
    drawers.box(.78, .035, .46, M.metalDark);
    for (const y of [.09, .28, .47]) {
      drawers.box(.73, .17, .027, M.lightwood, 0, y, .235, .005);
      drawers.box(.18, .025, .035, M.chrome, 0, y + .074, .258, .004);
    }
    return;
  }
  if (t === 'irwin') {
    workstation(X(-19.2, 15.25, 0), 'IRWIN', { exec: true, two: true, lamp: true, w: 1.9, k: 1 });
    for (const sx of [-.5, .5]) guestChair(X(-19.2 + sx, 14, 0), M.fabricBlue);
    irwinPrinter = X(-17.45, 14.3, -PI / 2);
    printerBox(irwinPrinter);
    const drawers = X(-17.43, 15.4, -PI / 2);
    irwinDrawer = drawers;
    drawers.box(1.28, .65, .48, M.walnut, 0, 0, 0, .02);
    for (const y of [.05, .27]) {
      drawers.box(1.16, .19, .04, M.batten, 0, y, .245, .01);
      drawers.box(.24, .028, .04, M.chrome, 0, y + .11, .27, .006);
    }
    sofa(X(-19.4, 9.63), 1.85, M.fabricWarm);
    plant(X(-17.5, 16.5), 1.4, M.potWhite);
    buildIrwinArmour(X(-20.45, 11.92, PI / 2));
    buildIrwinOfficeRobot(X(-20.45, 10.87, PI / 2));
    return;
  }
  if (t === 'lounge') {
    makeJukeboxReal(LOUNGE_JUKEBOX.x, LOUNGE_JUKEBOX.z); // p251: the colourful jukebox martin picked
    rug(X(-11, 14.4), 4.2, 3.0); sofa(X(-11, 16.35, PI), 3.0, M.fabricBlue); coffeeTable(X(-11, 14.5), false);
    armchair(X(-13.4, 14.5, PI / 2), M.fabric); { const c = X(-8.6, 14.5, -PI / 2); armchair(c, M.fabric); SEATS.push({ xf: c.at(0, 0, .04), who: 'Visitor', pose: 'sit' }); }
    tvUnit(X(-5.3, 13.0, -PI / 2), 1.7);
    sofa(X(-16.5, 12.0, PI / 2), 2.4, M.fabricWarm); coffeeTable(X(-15.4, 12.0), true, .38); armchair(X(-14.2, 12.0, -PI / 2), M.fabricBlue);
    { const f = X(-7.6, 11.0); f.box(1.3, .12, .75, M.walnut, 0, .75, 0, .02); f.box(1.2, .02, .65, M.lawn, 0, .86, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.box(.07, .75, .07, M.metalDark, sx * .58, 0, sz * .3); for (let i = 0; i < 4; i++) f.cyl(.012, .012, 1.5, M.chrome, -.45 + i * .3, .9, 0, 6); }
    for (const [x, z] of [[-15.9, 15.9], [-14.8, 16.3]]) { const g = new THREE.SphereGeometry(.45, 20, 12); g.scale(1, .55, 1); addG(g, M.fabricWarm, new THREE.Matrix4().makeTranslation(x, .24, z)); }
    floorLamp(X(-12.9, 16.4), false); plant(X(-12.6, 9.5), 1.4); plant(X(-5.5, 16.5), 1.5, M.potWhite); shelf(X(-16.78, 14.6, PI / 2), 1.6, 1.2, .38);
    return;
  }
  if (t === 'reception') {
    const d = X(-3.3, 11.7);
    d.box(2.2, 1.02, .7, M.white, 0, 0, 0, .02); d.box(2.3, .05, .8, M.whiteMarble, 0, 1.02, .03); d.box(2.1, .02, .02, M.led, 0, .05, .36);
    d.box(2.0, .03, .5, M.walnut, 0, .72, -.5); for (const sx of [-1, 1]) d.box(.05, .72, .5, M.white, sx * .97, 0, -.5);
    monitor(d.at(-.5, 0, -.55, PI), 0); monitor(d.at(.5, 0, -.55, PI), 2, .5); keyboard(d.at(-.5, 0, -.42, PI)); keyboard(d.at(.5, 0, -.42, PI));
    const ch = d.at(-.5, 0, -1.0, 0); officeChair(ch); SEATS.push({ xf: ch, who: 'Hafiz', pose: 'type' });
    const ch2 = d.at(.5, 0, -1.0, 0); officeChair(ch2); SEATS.push({ xf: ch2, who: 'Rina', pose: 'type' });
    plaque('Reception', -3.3, .6, 11.7 + .37, 0, 1.0);
    // Filing drawers tucked behind Hafiz, alongside the left wall.
    const files = X(-4.55, 9.85);
    files.box(.62, .82, .62, M.walnut, 0, 0, 0, .02);
    files.box(.66, .035, .65, M.whiteMarble, 0, .82, 0, .015);
    for (const y of [.065, .315, .565]) {
      files.box(.55, .22, .045, M.batten, 0, y, .315, .007);
      files.box(.17, .024, .031, M.chrome, 0, y + .16, .349, .005);
    }
    // wood slat wall on the north wall behind Hafiz with the IBA logo
    const fw = X(-3.3, 9.22); fw.box(3.0, 2.5, .06, M.slatBack, 0, 0, 0); for (let x = -1.46; x <= 1.46; x += .068) fw.box(.044, 2.5, .036, M.batten, x, 0, .048, .004); fw.box(3.0, .06, .14, M.white, 0, 2.5, 0);
    plaque('IBA', -3.3, 1.65, 9.3, 0, .9);
    sofa(X(4.45, 13.4, -PI / 2), 2.4, M.fabricBlue); for (const z of [12.8, 14.0]) armchair(X(2.75, z, PI / 2), M.fabricBlue); coffeeTable(X(3.6, 13.4), true, .3);
    plant(X(-1.9, 16.4), 1.5, M.potWhite); plant(X(1.9, 16.4), 1.5, M.potWhite); blossomVase(X(-4.5, 16.5)); plant(X(4.5, 16.5), 1.3, M.potWhite); plant(X(4.55, 9.5), 1.2, M.potWhite);
    return;
  }
  if (t === 'pantry') {
    pantryCounter(X(8.8, 16.62, PI), 4.2);
    { const b = X(9.0, 13.6); b.box(3.0, .92, .8, M.white, 0, 0, 0, .02); b.box(3.1, .04, .9, M.whiteMarble, 0, .92, 0); for (let i = 0; i < 4; i++) stool(X(7.9 + i * .73, 14.4)); }
    for (const x of [6.8, 10.4]) { const tb = X(x, 11.2); smallTable(tb, 1.4, .8); for (const sx of [-.35, .35]) for (const sz of [-1, 1]) guestChair(tb.at(sx, 0, sz * .62, sz > 0 ? PI : 0), M.fabricBlue); }
    waterCooler(X(12.6, 9.6)); plant(X(12.4, 16.4), 1.3, M.potWhite); return;
  }
  if (t === 'men') {
    for (const x of [13.75, 14.55]) basin(X(x, 9.32));
    for (const z of [11.4, 12.2]) X(13.07, z, PI / 2).box(.36, .6, .3, M.ceramicW, 0, .55, .15, .05);
    const xs = [13, 14.07, 15.13, 16.2]; for (let i = 1; i < 3; i++) stallWall(xs[i], 15.4, 17); for (let i = 0; i < 3; i++) stall(xs[i], xs[i + 1], 15.4, 17, PI);
    plant(X(15.8, 13.5), 1.0, M.potWhite); return;
  }
  if (t === 'women') {
    for (const x of [18.5, 19.3, 20.1]) basin(X(x, 9.32));
    X(20.75, 11.6, -PI / 2).box(1.4, .8, .02, M.chrome, 0, 1.2, 0); X(20.6, 11.6, -PI / 2).box(1.4, .75, .4, M.walnut, 0, 0, 0, .01);
    const xs = [17.8, 18.87, 19.93, 21]; for (let i = 1; i < 3; i++) stallWall(xs[i], 15.4, 17); for (let i = 0; i < 3; i++) stall(xs[i], xs[i + 1], 15.4, 17, PI);
    plant(X(18.2, 13.5), 1.0, M.potWhite); return;
  }
  if (t === 'accwc') { wcPan(X(17.0, 16.5, PI)); basin(X(16.45, 15.5, PI / 2)); X(17.6, 16.2).box(.04, .04, .7, M.chrome, 0, .8, 0); return; }
}

function furnish() {
  for (const r of ROOMS) furnishRoom(r);
  for (const p of plaquesAt) plaqueDoor(p);
  plaque('Men', 16.12, 2.35, 10.05, -PI / 2, .6); plaque('Women', 17.88, 2.35, 10.05, PI / 2, .7); plaque('Toilets', 17.0, 2.45, 8.9, 0, .8);
  // Information desk in the middle of the hall: octagon counter with a slatted front, open at the back (north) so Ana walks in and out
  { const a0 = 1.2, a1 = 1.8, sh = (poly) => poly.map(([x, z]) => [x, z + HZ]);
    for (let s = 0; s < 8; s++) { if (s === 6) continue; prism(sh(sidePiece(s, a0, a1, 0, 1)), .06, 1.02, M.slatBack, M.white); { const hl = halfLen(a1), n = nrm(s); for (let u = -hl + .07; u <= hl - .07; u += .068) { const p = sp(s, a1 + .02, u); new Xf().at(p[0], 0, p[1] + HZ, Math.atan2(n[0], n[1])).box(.044, .96, .036, M.batten, 0, .06, 0, .004); } } prism(sh(sidePiece(s, a0 - .04, a1 + .05, 0, 1)), 1.02, 1.07, M.whiteMarble, M.whiteMarble); prism(sh(sidePiece(s, a1 - .02, a1 + .002, .02, .98)), 0, .06, M.led, M.led); }
    for (const s of [1, 2, 3]) prism(sh(sidePiece(s, .55, a0, 0, 1)), .7, .74, M.walnut, M.walnut);
    const c = new Xf().at(0, 0, HZ);
    monitor(c.at(-.32, 0, 1.0, PI).at(0, -.025, 0), 0); monitor(c.at(.42, 0, .97, PI + .3).at(0, -.025, 0), 2, .5); keyboard(c.at(-.32, 0, .66, PI).at(0, -.025, 0));
    smallPlant(c.at(-1.3, 0, .55), 1.07);
    informationChair = c.at(-.32, 0, .12, 0); officeChair(informationChair);
    plaque('Information', 0, .62, R(1.8) * COS8 + .02 + HZ, 0, 1.0);
  }
  // hall seating (west), café tables (east), big planters at the hall edges
  rug(X(-8.1, 6.2), 3.2, 3.0);
  movableFurniture('hall-west-sofa', 'Hall sofa · west', -9.65, 6.2, () => sofa(X(-9.65, 6.2, PI / 2), 2.4, M.fabricBlue));
  movableFurniture('hall-east-sofa', 'Hall sofa · east', -6.55, 6.2, () => sofa(X(-6.55, 6.2, -PI / 2), 2.4, M.fabricBlue));
  movableFurniture('hall-coffee-table', 'Hall coffee table', -8.1, 6.2, () => coffeeTable(X(-8.1, 6.2, PI / 2), false));
  movableFurniture('hall-lamp', 'Hall floor lamp', -9.9, 4.6, () => floorLamp(X(-9.9, 4.6), false));
  [[6, 4.6], [8.4, 4.6], [6, 6.8], [8.4, 6.8]].forEach(([x, z], i) =>
    movableFurniture('cafe-' + i, 'Café table and chairs ' + (i + 1), x, z, () => roundTable(x, z, .42, 3, M.fabricWarm)));
  [[-10.3, 1], [8.75, -.18], [-10.3, 6.4], [10.3, 6.4], [-4.6, -.45], [4.85, .45]].forEach(([x, z], i) =>
    {
      if (i === 1 || i === 5) return;
      movableFurniture('hall-planter-' + i, 'Hall planter ' + (i + 1), x, z,
        () => i < 4 ? planter(X(x, z, PI / 2), .9, .9, .55, 1.4) : planter(X(x, z), 1.4, .45, .55, 1));
    });
}

/* ====================================================================== 18.0.0 patch 276 (martin): the new two-floor LOFT office
   Selected in Office settings or set as the shared AI Office default in Skill access.
   Same furniture, people, bots and materials as the realistic office; only the building and the room plan are new.
   Ground floor: open area with cubicle blocks A (Site, Draftsman) and B (Warehouse, Logistics, DC, Print & Paper),
   rooms on the left (Accounts, Designer, HR, IT, Game room) and at the back (Procurement, Meeting room, Pantry, Toilets,
   IRWIN). Upstairs (mezzanine, L shape): MD suite, COO, lobby, Exclusive meeting, Finance, Project Manager, MEP.
   Step 1: people sit at their desks, nobody walks (walking on two floors = next step). */
const LX0 = -15, LX1 = 15, LZ0 = -10, LZ1 = 10, LHT = 7.4, LMZ = 3.7, LME = -3.5, LLW = -8;
const XU = (x, z, ry = 0) => new Xf().at(x, LMZ, z, ry);
const XY = (x, y, z, ry = 0) => new Xf().at(x, y, z, ry);
const LOFT_PIECES = { groundSlab: null, roof: null, info: null, screen: null, orb: null };
let loftLiftCab = null, loftLiftDoors = [], loftDoorOpen = 0, loftLiftButton;
const loftFacades = [], loftTravelHits = [], loftViewWalls = [], loftViewSlabs = [];
let loftInnerDoors = []; let loftPantryDoor, loftPrivateDoor, loftReceptionDoor, loftEntryDoors = [];
const LOFT_ENTRY_X = -2.5; // p283 (martin): real sliding glass front doors in the facade, in front of Reception
const loftFurniture = { '-1': [], 0: [], 1: [], 2: [] };
const loftProbe = new THREE.Vector3();
function loftObstacle(xf, w, d) {
  if (!LOFT) return;
  const y = xf.m.elements[13];
  const obstacle = { inverse: xf.m.clone().invert(), w: w / 2 + .13, d: d / 2 + .13, y };
  loftFurniture[loftLevelOfY(y)].push(obstacle);
  return obstacle;
}
let loftBlindsDown = false;
try { loftBlindsDown = localStorage.getItem('iba-loft-blinds') === 'down'; } catch (_) {}
const loftWalls = [], loftStairX = LLW + .65, loftStairRun = 5.6;
const loftLiftX = -5.35, loftLiftZ = -2.3;
const loftStops = {
  '-1': { name: 'Basement', button: 'B', y: -3.65, entrance: 1 },
  0: { name: 'Ground floor', button: 'G', y: 0, entrance: 1 },
  1: { name: 'Mezzanine', button: '1', y: LMZ, entrance: -1 },
  2: { name: 'Rooftop garden', button: 'R', y: LHT + .22, entrance: -1 }
};
function loftLevelOfY(y) { return y < -.25 ? -1 : y >= LHT - .1 ? 2 : y >= LMZ - .1 ? 1 : 0; }
function loftOwner() { return isSuper() && !window.ibaTestAs; }
function loftBasementAllowed() {
  // The authenticated owner can enter even while the avatar roster is still loading.
  // p351: a person Irwin invited may visit the game room (main lift only; the private lift + passage stay his).
  return loftOwner() || !!window.ibaBasementVisit?.activeGuest();
}
function loftCanAccess(floor) { return !!loftStops[floor] && (floor !== -1 || (!!basementRoom && loftBasementAllowed())); }
function loftLiftLanding(floor) {
  return [loftLiftX, loftLiftZ + loftStops[floor].entrance * (floor === 1 ? 1.68 : 1.62)];
}
let loftFloorDialog;
const basementBounds = { left: -13, right: 14.9, back: -1.13, front: 7 };
const secretPassage = { left: 11.95, back: -9.75, doorZ: -7.55, open: 0, panel: null };
const mainLiftPocket = { left: loftLiftX - 1.24, right: loftLiftX + 1.24, back: loftLiftZ - 1.18 };
const privateLift = { x: 13.82, z: -8.64, half: .62, platform: null };
let basementRoom = null, basementLiftDoors = null, viewingBasementLastFrame = false;
// p372 (martin): the basement is underground, so no sun, sky or day / night reaches it. While it is on screen the
// daylight is swapped for its own indoor LED lighting (same at any hour), then put back for the rest of the office.
const basementLeds = [], BASEMENT_DARK = new THREE.Color(0x07040f);
const BASEMENT_LED = { hs: new THREE.Color(0x9c8cff), hg: new THREE.Color(0x2a1640), hi: .7, env: .16, exp: 1.0, led: 28, bloom: .42 };
function withBasementLeds(draw) {
  const keep = { si: sun.intensity, fi: fill.intensity, hs: hemi.color.clone(), hg: hemi.groundColor.clone(), hi: hemi.intensity,
    env: scene.environmentIntensity, exp: renderer.toneMappingExposure, bg: scene.background, fog: scene.fog.color.clone(),
    lamps: roomLamps.map(r => r.l.intensity), bloomOn: bloomRef.pass?.enabled, bloom: bloomRef.pass?.strength };
  sun.intensity = 0; fill.intensity = 0;
  hemi.color.copy(BASEMENT_LED.hs); hemi.groundColor.copy(BASEMENT_LED.hg); hemi.intensity = BASEMENT_LED.hi;
  scene.environmentIntensity = BASEMENT_LED.env; renderer.toneMappingExposure = BASEMENT_LED.exp;
  scene.background = BASEMENT_DARK; scene.fog.color.copy(BASEMENT_DARK);
  for (const r of roomLamps) r.l.intensity = 0;
  for (const l of basementLeds) l.intensity = BASEMENT_LED.led;
  if (bloomRef.pass) { bloomRef.pass.enabled = quality === 'high'; bloomRef.pass.strength = BASEMENT_LED.bloom; }
  try { draw(); } finally {
    sun.intensity = keep.si; fill.intensity = keep.fi; hemi.color.copy(keep.hs); hemi.groundColor.copy(keep.hg); hemi.intensity = keep.hi;
    scene.environmentIntensity = keep.env; renderer.toneMappingExposure = keep.exp; scene.background = keep.bg; scene.fog.color.copy(keep.fog);
    roomLamps.forEach((r, i) => { r.l.intensity = keep.lamps[i]; });
    if (bloomRef.pass) { bloomRef.pass.enabled = keep.bloomOn; bloomRef.pass.strength = keep.bloom; }
  }
}
function loftBasementInView() {
  const position = currentLoftPosition();
  return !!basementRoom && loftBasementAllowed() && !!position && position.y < -.3 && !homeArea(position) &&
    (position.floor === -1 || loftTrip?.floor === -1);
}
const basementWalls = [];
// ---------------------------------------------------------------- basement furniture = movable pieces (martin 2026-12-07)
// Every piece is built once at the origin into its own group, then moved by the group. Its walk-blockers (loftObstacle)
// and click / sit targets follow it. Layout: system_settings/office_basement_v1 (online) + localStorage (this PC).
const BASEMENT_KEY = 'iba-basement-layout-v1', BASEMENT_PATH = 'system_settings/office_basement_v1';
const BASEMENT_DEFAULT = [
  { id: 'hoops1', type: 'hoops-red', x: -11.56, z: 3.55, r: 0 }, { id: 'hoops2', type: 'hoops-blue', x: -11.56, z: 5.05, r: 0 },
  { id: 'rug1', type: 'rug', x: 5.1, z: 3.5, r: 0 }, { id: 'sofa1', type: 'sofa-blue', x: 5.1, z: 5.45, r: PI },
  { id: 'sofa2', type: 'sofa-warm', x: 2.55, z: 3.5, r: PI / 2 }, { id: 'tv1', type: 'tv', x: 5.1, z: 1.38, r: 0 },
  { id: 'table1', type: 'coffee-table', x: 5.1, z: 3.5, r: 0 },
  { id: 'bean1', type: 'beanbag-orange', x: 7.4, z: 3.3, r: -.75 }, { id: 'bean2', type: 'beanbag-teal', x: 7.5, z: 4.65, r: -1.3 },
  { id: 'vend1', type: 'vending-drinks', x: 11.95, z: 2.4, r: -PI / 2 }, { id: 'vend2', type: 'vending-snacks', x: 11.95, z: 3.68, r: -PI / 2 },
  { id: 'juke', type: 'jukebox', x: -.46, z: 3.85, r: -PI / 2 },
  // p351 (martin's arcade photos): a row of retro cabinets on the front wall + air hockey in the middle
  { id: 'cab1', type: 'retro-1', x: -9.2, z: 6.45, r: PI }, { id: 'cab2', type: 'retro-2', x: -8.4, z: 6.45, r: PI },
  { id: 'cab3', type: 'retro-3', x: -7.6, z: 6.45, r: PI }, { id: 'cab4', type: 'retro-4', x: -6.8, z: 6.45, r: PI },
  { id: 'cab5', type: 'retro-5', x: -6.0, z: 6.45, r: PI }, { id: 'cab6', type: 'retro-6', x: -5.2, z: 6.45, r: PI },
  { id: 'hockey1', type: 'air-hockey', x: -4.6, z: 3.2, r: 0 }
];
function basementPoolTable(xf) {
  const felt = std({ color: 0x16683f, roughness: .95 });
  loftObstacle(xf, 2.4, 1.4);
  xf.box(2.36, .16, 1.36, M.walnut, 0, .66, 0, .03); xf.box(2.1, .02, 1.1, felt, 0, .815, 0);
  for (const sx of [-1, 1]) { xf.box(2.2, .06, .12, felt, 0, .8, sx * .6); xf.box(.12, .06, .98, felt, sx * 1.08, .8, 0); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) xf.box(.14, .66, .14, M.walnut, sx * 1.02, 0, sz * .54, .02);
  for (const [x, z] of [[-1.07,-.57],[0,-.6],[1.07,-.57],[-1.07,.57],[0,.6],[1.07,.57]]) xf.cyl(.05, .05, .012, M.blackPlastic, x, .823, z, 14);
  const colors = [0xffffff, 0xf2c200, 0x1d4fbf, 0xd62828, 0x5b2a86, 0xf07a1a, 0x1f8a4c, 0x7a1f1f, 0x111111];
  colors.forEach((c, i) => addG(new THREE.SphereGeometry(.028, 14, 10), std({ color: c, roughness: .25 }), xf.at(i ? .45 + (i % 4) * .05 : -.55, .853, i ? ((i % 3) - 1) * .055 + (i > 4 ? .03 : 0) : 0).m));
  xf.box(1.3, .025, .025, M.walnut, -.2, .84, .3);
}
function basementPingPong(xf) {
  const top = std({ color: 0x1f4f8a, roughness: .6 }), white = std({ color: 0xffffff, roughness: .5 });
  loftObstacle(xf, 2.8, 1.6);
  xf.box(2.74, .04, 1.525, top, 0, .72, 0); xf.box(2.74, .006, .02, white, 0, .762, 0); xf.box(.02, .006, 1.525, white, -1.36, .762, 0); xf.box(.02, .006, 1.525, white, 1.36, .762, 0);
  xf.box(.012, .15, 1.68, std({ color: 0x111111, roughness: .8, transparent: true, opacity: .7 }), 0, .76, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) xf.box(.05, .72, .05, M.metalDark, sx * 1.2, 0, sz * .65);
  xf.box(.16, .015, .15, std({ color: 0xc8262c }), -.9, .765, .3); xf.box(.16, .015, .15, std({ color: 0x111111 }), .9, .765, -.3);
}
// p351: retro upright arcade cabinets (our own made-up games, no real brands), lit marquee + glowing screen
const RETRO_GAMES = [
  { name: 'NEON DRIFT', side: 0x1d1a6b, art: '#ff3fd8', sky: '#120a3a', fg: '#3ff0ff' },
  { name: 'STAR PILOT', side: 0x0f1d3d, art: '#ffcf3f', sky: '#050b24', fg: '#ff7a2f' },
  { name: 'ROBO BRAWL', side: 0x5a1010, art: '#ff5a1f', sky: '#1c0a0a', fg: '#ffe066' },
  { name: 'GALAXY RUN', side: 0x103b2a, art: '#5dff9e', sky: '#04140e', fg: '#7fe7ff' },
  { name: 'IRIS QUEST', side: 0x2a0f4a, art: '#c79bff', sky: '#0c0620', fg: '#ff5fd2' },
  { name: 'TURBO KART', side: 0x5c3a06, art: '#ffb020', sky: '#1a1004', fg: '#ff3f6c' }
];
function retroCabinet(xf, k) {
  const g = RETRO_GAMES[k % RETRO_GAMES.length];
  const body = std({ color: g.side, roughness: .55 }), black = M.blackPlastic || std({ color: 0x111111, roughness: .6 });
  const marquee = cnv(512, 128, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#111'); gr.addColorStop(1, '#2a2a2a'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
    c.font = 'italic 900 64px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = g.art; c.shadowBlur = 24; c.fillStyle = g.art; c.fillText(g.name, w / 2, h / 2 + 4); c.shadowBlur = 0; c.lineWidth = 2; c.strokeStyle = '#fff8'; c.strokeText(g.name, w / 2, h / 2 + 4); });
  const screen = cnv(256, 200, (c, w, h) => { c.fillStyle = g.sky; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { c.fillStyle = '#fff'; c.globalAlpha = .3 + (i % 5) / 7; c.fillRect((i * 53) % w, (i * 37) % (h * .6), 2, 2); } c.globalAlpha = 1;
    c.fillStyle = g.fg; for (let i = 0; i < 8; i++) c.fillRect(20 + i * 28, 40 + (i % 3) * 18, 16, 10); // pixel enemies
    c.fillStyle = g.art; c.fillRect(w / 2 - 12, h - 46, 24, 14); c.fillRect(w / 2 - 3, h - 56, 6, 10); // pixel ship
    c.fillStyle = '#fff'; c.font = 'bold 16px monospace'; c.fillText('1UP  0' + (1200 + k * 350), 10, 20); });
  const art = cnv(256, 512, (c, w, h) => { c.fillStyle = '#' + g.side.toString(16).padStart(6, '0'); c.fillRect(0, 0, w, h); c.strokeStyle = g.art; c.lineWidth = 10;
    for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(-20, 120 + i * 70); c.quadraticCurveTo(w / 2, 60 + i * 70, w + 20, 160 + i * 70); c.stroke(); } });
  const mq = new THREE.MeshBasicMaterial({ map: tex(marquee), toneMapped: false }), scr = new THREE.MeshBasicMaterial({ map: tex(screen), toneMapped: false });
  const sideArt = std({ map: tex(art), roughness: .5 });
  loftObstacle(xf, .72, .8);
  // body: base, slanted screen, marquee box; side panels with art
  xf.box(.68, .95, .72, body, 0, 0, -.02);
  xf.box(.68, .9, .46, body, 0, .95, -.15);
  xf.box(.68, .26, .52, body, 0, 1.85, -.1);
  for (const sx of [-1, 1]) xf.at(sx * .345, 0, 0, sx * PI / 2).geo(new THREE.PlaneGeometry(.8, 2.1).translate(0, 1.05, 0), sideArt);
  xf.at(0, 1.98, .165).geo(new THREE.PlaneGeometry(.62, .16), mq);
  xf.at(0, 1.38, .09).rot(-.22, 0, 0).geo(new THREE.PlaneGeometry(.5, .4), scr);
  xf.box(.66, .06, .3, black, 0, .95, .26); // control panel
  xf.cyl(.012, .012, .08, M.chrome || black, -.14, 1.01, .28, 8); addG(new THREE.SphereGeometry(.028, 12, 8), std({ color: 0xd62828, roughness: .3 }), xf.at(-.14, 1.1, .28).m);
  [[.02, 0xffcf3f], [.1, 0x3ff0ff], [.18, 0xff3fd8]].forEach(([x, c]) => xf.cyl(.024, .024, .02, new THREE.MeshBasicMaterial({ color: c, toneMapped: false }), x, 1.01, .29, 12));
  xf.box(.2, .12, .02, black, 0, .45, .35); xf.box(.05, .02, .025, new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false }), -.04, .5, .36); // coin door
}
// p351: air hockey table (static parts here; puck, paddles and the game in js/iba-office-arcade.js)
function airHockeyTable(xf, y, group) {
  const L = 2.2, Wd = 1.2, H = .8;
  loftObstacle(xf, L + .2, Wd + .2);
  const drawTop = (bg = '#e9f3fb', holes = '#c9dbe8') => cnv(1024, 560, (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.fillStyle = holes; for (let x = 12; x < w; x += 22) for (let z = 12; z < h; z += 22) c.fillRect(x, z, 2.5, 2.5); // air holes
    c.strokeStyle = '#d6264a'; c.lineWidth = 8; c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.stroke();
    c.beginPath(); c.arc(w / 2, h / 2, 90, 0, 7); c.stroke();
    c.strokeStyle = '#1f5fd6'; for (const x of [w * .28, w * .72]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    for (const [x, d] of [[0, 1], [w, -1]]) { c.beginPath(); c.arc(x, h / 2, 130, d > 0 ? -PI / 2 : PI / 2, d > 0 ? PI / 2 : PI * 1.5); c.stroke(); } });
  const surf = std({ map: tex(drawTop()), roughness: .25, metalness: .05 });
  const rail = std({ color: 0x15161c, roughness: .4 });
  const neonA = new THREE.MeshBasicMaterial({ color: 0x3ff0ff, toneMapped: false }), neonB = new THREE.MeshBasicMaterial({ color: 0xff3fd8, toneMapped: false });
  xf.box(L + .1, .55, Wd + .1, std({ color: 0x1b1d2a, roughness: .5 }), 0, .2, 0, .02);
  xf.at(0, H, 0).geo(new THREE.PlaneGeometry(L, Wd).rotateX(-PI / 2), surf);
  for (const sz of [-1, 1]) { xf.box(L + .14, .09, .07, rail, 0, H - .02, sz * (Wd / 2 + .035)); xf.box(L + .14, .015, .02, sz < 0 ? neonA : neonB, 0, H + .07, sz * (Wd / 2 + .04)); }
  for (const sx of [-1, 1]) { // end rails with a goal slot in the middle
    for (const sz of [-1, 1]) xf.box(.07, .09, .38, rail, sx * (L / 2 + .035), H - .02, sz * .41);
    xf.box(.05, .02, .3, sx < 0 ? neonA : neonB, sx * (L / 2 + .05), H - .06, 0);
  }
  xf.box(L, .03, .05, neonA, 0, .2, Wd / 2 + .055); xf.box(L, .03, .05, neonB, 0, .2, -Wd / 2 - .055); // under-glow
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) xf.box(.1, .22, .1, rail, sx * (L / 2 - .1), 0, sz * (Wd / 2 - .1));
  // score display on a post at the side
  const hockey = { kind: 'hockey', room: group, origin: V(0, y, 0), L, W: Wd, H,
    setTop(bg, holes) { const old = surf.map; surf.map = tex(drawTop(bg, holes)); surf.needsUpdate = true; old?.dispose?.(); } }; // p366: table colour (Air hockey setup)
  const hit = new THREE.Mesh(new THREE.BoxGeometry(L + .3, 1.1, Wd + .3), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.set(0, y + .55, 0); hit.userData.arcade = hockey; loftArcadeHits.push(hit); scene.add(hit);
  window.ibaOfficeArcade?.attachHockey?.(hockey, arcadeCtx());
}
const BASEMENT_CATALOG = {
  'air-hockey': { label: 'Air hockey', build: (xf, y, g) => airHockeyTable(xf, y, g) },
  'retro-1': { label: 'Arcade cabinet: Neon Drift', build: (xf) => retroCabinet(xf, 0) },
  'retro-2': { label: 'Arcade cabinet: Star Pilot', build: (xf) => retroCabinet(xf, 1) },
  'retro-3': { label: 'Arcade cabinet: Robo Brawl', build: (xf) => retroCabinet(xf, 2) },
  'retro-4': { label: 'Arcade cabinet: Galaxy Run', build: (xf) => retroCabinet(xf, 3) },
  'retro-5': { label: 'Arcade cabinet: IRIS Quest', build: (xf) => retroCabinet(xf, 4) },
  'retro-6': { label: 'Arcade cabinet: Turbo Kart', build: (xf) => retroCabinet(xf, 5) },
  'hoops-red': { label: 'Basketball machine (red)', build: (xf, y, g) => loftHoops(0, 0, 0xc8262c, y, g) },
  'hoops-blue': { label: 'Basketball machine (blue)', build: (xf, y, g) => loftHoops(0, 0, 0x2456b8, y, g) },
  'sofa-blue': { label: 'Sofa, blue (3 seats)', build: (xf) => sofa(xf, 3.2, M.fabricBlue) },
  'sofa-warm': { label: 'Sofa, beige (2 seats)', build: (xf) => sofa(xf, 2.25, M.fabricWarm) },
  'armchair': { label: 'Armchair', build: (xf) => { armchair(xf); loftObstacle(xf, .82, .78); } },
  'beanbag-orange': { label: 'Bean bag, orange', build: (xf, y) => loftBeanbag(0, 0, 0xda852e, 0, y) },
  'beanbag-teal': { label: 'Bean bag, teal', build: (xf, y) => loftBeanbag(0, 0, 0x2a9d8f, 0, y) },
  'beanbag-grey': { label: 'Bean bag, grey', build: (xf, y) => loftBeanbag(0, 0, 0x8d939a, 0, y) },
  'coffee-table': { label: 'Coffee table, round', build: (xf) => { coffeeTable(xf, true, .62); loftObstacle(xf, 1.24, 1.24); } },
  'rug': { label: 'Rug, big', build: (xf) => rug(xf, 6.1, 4.2), flat: true },
  'rug-small': { label: 'Rug, small', build: (xf) => rug(xf, 3.0, 2.0), flat: true },
  'tv': { label: 'TV on a cabinet', build: (xf) => { tvUnit(xf, 2.45); loftObstacle(xf, 2.55, .5); } },
  'vending-drinks': { label: 'Vending machine, drinks', build: (xf, y) => { loftVending(xf); lplate('DRINKS', 0, y + 2.1, .38, 0, .85); } },
  'vending-snacks': { label: 'Vending machine, snacks', build: (xf, y) => { loftVending(xf, true); lplate('SNACKS', 0, y + 2.1, .38, 0, .85); } },
  'jukebox': { label: 'Jukebox', build: (xf, y) => { makeJukeboxReal(0, 0, 0, y); loftObstacle(xf, .58, .40); }, one: true },
  'pool-table': { label: 'Pool table', build: (xf) => basementPoolTable(xf) },
  'ping-pong': { label: 'Table tennis', build: (xf) => basementPingPong(xf) },
  'plant': { label: 'Plant', build: (xf) => { plant(xf, 1.4); loftObstacle(xf, .5, .5); } },
  'shelf': { label: 'Shelf', build: (xf) => { shelf(xf, 1.2, 2.0, .38); loftObstacle(xf, 1.2, .38); } }
};
// p351: space carpet like a real arcade (dark purple nebula, neon planets, rings and stars), glows a little under blacklight
let basementCarpetMat = null;
function basementSpaceCarpet() {
  if (basementCarpetMat) return basementCarpetMat;
  let seed = 7; const rr = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const c = cnv(1024, 1024, (g, w, h) => {
    g.fillStyle = '#0b0820'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { // nebula clouds
      const x = rr() * w, yy = rr() * h, r = 90 + rr() * 170, col = ['#5b2aa8', '#3a1f8f', '#7a2fb5', '#2a3fa8'][i % 4];
      for (const [dx, dy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) { const gr = g.createRadialGradient(x + dx, yy + dy, 0, x + dx, yy + dy, r); gr.addColorStop(0, col + 'cc'); gr.addColorStop(1, col + '00'); g.fillStyle = gr; g.fillRect(x + dx - r, yy + dy - r, r * 2, r * 2); }
    }
    for (let i = 0; i < 2600; i++) { g.fillStyle = ['#ffffff', '#9fd9ff', '#ffd36b', '#c79bff'][i % 4]; g.globalAlpha = .35 + rr() * .6; g.fillRect(rr() * w, rr() * h, 1.6 + rr() * 1.6, 1.6 + rr() * 1.6); }
    g.globalAlpha = 1;
    const star = (x, yy, r, col) => { g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; g.moveTo(x - Math.cos(a) * r, yy - Math.sin(a) * r); g.lineTo(x + Math.cos(a) * r, yy + Math.sin(a) * r); } g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, yy, r / 5, 0, 7); g.fill(); };
    for (let i = 0; i < 34; i++) star(rr() * w, rr() * h, 8 + rr() * 16, ['#ffcf3f', '#ff7a2f', '#7fe7ff', '#ff5fd2'][i % 4]);
    for (let i = 0; i < 30; i++) { // planets
      const x = 40 + rr() * (w - 80), yy = 40 + rr() * (h - 80), r = 10 + rr() * 18, col = ['#ff5a1f', '#ff8a2a', '#ffcf3f', '#ff3f6c'][i % 4];
      const gr = g.createRadialGradient(x - r / 3, yy - r / 3, 1, x, yy, r); gr.addColorStop(0, '#ffe2a8'); gr.addColorStop(.5, col); gr.addColorStop(1, '#8a1f0a');
      g.fillStyle = gr; g.beginPath(); g.arc(x, yy, r, 0, 7); g.fill();
      if (i % 3 === 0) { g.strokeStyle = '#a8c8ff'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, yy, r * 2, r * .55, -.35, 0, 7); g.stroke(); }
    }
  });
  const map = tex(c, 1); map.repeat.set(10, 10); // the floor box is ~28 m wide: one tile every ~2.8 m
  const glow = tex(c, 1); glow.repeat.set(10, 10);
  basementCarpetMat = std({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: .1, roughness: .97, envMapIntensity: .2 });
  return basementCarpetMat;
}
const basementPieces = new Map();
function basementBuild(item) {
  const def = BASEMENT_CATALOG[item.type];
  if (!def || !basementRoom || basementPieces.has(item.id)) return null;
  const y = loftStops[-1].y, before = new Set(scene.children);
  const obs0 = loftFurniture[-1].length, int0 = interactionTargets.length, arc0 = loftArcadeHits.length;
  const group = new THREE.Group(); group.userData.basementPiece = item.id; group.matrixAutoUpdate = true;
  intoGroup(() => def.build(XY(0, y, 0), y, group));
  for (const o of [...scene.children]) if (!before.has(o)) group.add(o);
  const piece = { item: { ...item }, group, def,
    obstacles: loftFurniture[-1].slice(obs0).map((e) => ({ e, local: e.inverse.clone().invert() })),
    targets: interactionTargets.slice(int0).map((t) => ({ t, local: t.xf.m.clone() })), arcade: loftArcadeHits.slice(arc0) };
  if (interactionHits.length) for (const { t } of piece.targets) { // built after start: give the new seats their own click box
    const hit = new THREE.Mesh(new THREE.BoxGeometry(t.width, t.height, t.depth), new THREE.MeshBasicMaterial({ visible: false }));
    hit.matrixAutoUpdate = false; hit.userData.interaction = t; scene.add(hit); interactionHits.push(hit);
  }
  basementRoom.add(group); basementPieces.set(item.id, piece); basementPlace(piece);
  return piece;
}
function basementPlace(piece) {
  const { group, item } = piece;
  group.position.set(item.x, 0, item.z); group.rotation.set(0, item.r || 0, 0); group.updateMatrix(); group.updateMatrixWorld(true);
  const m = group.matrix; // the basement room itself never moves
  for (const o of piece.obstacles) o.e.inverse.multiplyMatrices(m, o.local).invert();
  for (const o of piece.targets) { o.t.xf.m.multiplyMatrices(m, o.local); delete o.t._sid; }
  for (const hit of interactionHits) if (piece.targets.some((o) => o.t === hit.userData.interaction)) {
    const t = hit.userData.interaction; hit.matrix.copy(t.xf.m).multiply(new THREE.Matrix4().makeTranslation(0, t.height / 2, 0)); hit.updateMatrixWorld(true);
  }
  if (item.type === 'jukebox') { LOUNGE_JUKEBOX.x = item.x; LOUNGE_JUKEBOX.z = item.z; }
}
function basementRemove(id) {
  const piece = basementPieces.get(id); if (!piece) return;
  piece.group.removeFromParent();
  const drop = (list, value) => { const i = list.indexOf(value); if (i >= 0) list.splice(i, 1); };
  for (const o of piece.obstacles) drop(loftFurniture[-1], o.e);
  for (const o of piece.targets) { drop(interactionTargets, o.t); for (const hit of interactionHits.filter((h) => h.userData.interaction === o.t)) { hit.removeFromParent(); drop(interactionHits, hit); } }
  for (const hit of piece.arcade) { drop(loftArcadeHits, hit); window.ibaOfficeArcade?.detach?.(hit.userData.arcade); }
  basementPieces.delete(id);
}
function basementApply(list) {
  if (!Array.isArray(list)) return;
  const want = new Map(list.filter((i) => i && BASEMENT_CATALOG[i.type]).map((i) => [String(i.id), i]));
  for (const [id, piece] of [...basementPieces]) { const w = want.get(id); if (!w || w.type !== piece.item.type) basementRemove(id); }
  for (const [id, item] of want) {
    const clean = { id, type: item.type, x: +item.x || 0, z: +item.z || 0, r: +item.r || 0 };
    const piece = basementPieces.get(id);
    if (piece) { Object.assign(piece.item, clean); basementPlace(piece); } else basementBuild(clean);
  }
}
function basementLayout() { return [...basementPieces.values()].map(({ item }) => ({ id: item.id, type: item.type, x: +item.x.toFixed(3), z: +item.z.toFixed(3), r: +(item.r || 0).toFixed(4) })); }
function basementSavedLocal() { try { const v = JSON.parse(localStorage.getItem(BASEMENT_KEY) || 'null'); return Array.isArray(v?.items) ? v.items : null; } catch (_) { return null; } }
function basementDb() { try { return (typeof db !== 'undefined' && db && db.ref) ? db : (window.db?.ref ? window.db : null); } catch (_) { return window.db?.ref ? window.db : null; } }
function basementLoadOnline() {
  const d = basementDb(); if (!d) return;
  d.ref(BASEMENT_PATH).once('value').then((snap) => {
    const v = snap.val(); if (!Array.isArray(v?.items)) return;
    const local = (() => { try { return JSON.parse(localStorage.getItem(BASEMENT_KEY) || 'null'); } catch (_) { return null; } })();
    if (local?.at && v.at && local.at > v.at) return; // this PC saved something newer
    try { localStorage.setItem(BASEMENT_KEY, JSON.stringify(v)); } catch (_) {}
    if (!window.ibaBasementBuild?.active) basementApply(v.items);
  }).catch((e) => console.warn('Basement layout: could not read the online copy', e));
}
async function basementSave() {
  const v = { items: basementLayout(), at: Date.now() };
  try { localStorage.setItem(BASEMENT_KEY, JSON.stringify(v)); } catch (_) {}
  const d = basementDb(); if (!d) return 'local';
  try { await d.ref(BASEMENT_PATH).set(v); return 'online'; } catch (e) { console.warn('Basement layout: not saved online', e); return 'local'; }
}
function basementCanStand(x, z) {
  const { left, right, back, front } = basementBounds;
  return x > left + .2 && x < right - .2 && z > back + .2 && z < front - .2;
}
const loftInfoX = -7.0, loftInfoZ = 5.4, loftInfoRy = PI / 2;
const loftInfoAt = (y = 0) => { const g = LOFT_PIECES?.info, v = V(loftInfoX, 0, loftInfoZ); if (g) g.getWorldPosition(v); v.y = y; return v; }; // p557: where the pod stands now (it can be moved in Build) // p328 (martin): by the left-wing column between the stairs and Reception, facing across to the Warehouse / Logistics cubicles
let loftPosition = null, loftTrip = null, loftWalking = false, loftLiftY = 0;
function loftTravelHit(kind, x, y, z, w, h, d) {
  const hit = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.set(x, y, z);
  hit.userData.loftTravel = kind;
  loftTravelHits.push(hit);
  scene.add(hit);
}
function recordLoftWall(a, b, y) { loftWalls.push({ a, b, level: y >= LMZ - .05 ? 1 : 0 }); }
// a box from its centre-bottom on any floor (y = bottom)
function privateLiftFloorRects(x0, z0, x1, z1) {
  const { x, z, half } = privateLift;
  if (!loftOwner() || x - half <= x0 || x + half >= x1 || z - half <= z0 || z + half >= z1) {
    return [[x0, x1, z0, z1]];
  }
  return [[x0, x - half, z0, z1], [x + half, x1, z0, z1],
    [x - half, x + half, z0, z - half], [x - half, x + half, z + half, z1]];
}
function loftSlabWithLiftOpening(y, depth, mat, rim = 0) {
  const x0 = LX0 - rim, x1 = LX1 + rim, z0 = LZ0 - rim, z1 = LZ1 + rim;
  const left = loftLiftX - 1.09, right = loftLiftX + 1.09, near = loftLiftZ - 1.09, far = loftLiftZ + 1.09;
  for (const [xa,xb,za,zb] of [[x0,left,z0,z1],[right,x1,z0,z1],[left,right,z0,near],[left,right,far,z1]]) {
    const rects = y <= 0 ? privateLiftFloorRects(xa, za, xb, zb) : [[xa, xb, za, zb]];
    for (const [x0, x1, z0, z1] of rects) {
      lbox(x1 - x0, depth, z1 - z0, mat, (x0 + x1) / 2, y, (z0 + z1) / 2);
    }
  }
}
function lbox(w, h, d, mat, x, y, z, ry = 0, r = 0) { XY(x, y, z, ry).box(w, h, d, mat, 0, 0, 0, r); }
// glass partition with black frames, along x (z fixed) or along z (x fixed)
function loftViewWall(a, b, bottom, top, draw) {
  if (geometryBatches !== STATIC) return draw();
  loftViewWalls.push({ a, b, bottom, top, group: intoGroup(draw) });
}
function lglass(a, b, y0, y1, step = 1.25, material = M.glass) {
  if (y0 === 0 || y0 === LMZ) recordLoftWall(a, b, y0);
  loftViewWall(a, b, y0, y1, () => glassSeg(a, b, material, y0, y1, step, .1));
}
function lwall(a, b, y0, h, mat = M.white, th = .14) {
  if (y0 === 0 || y0 === LMZ) recordLoftWall(a, b, y0);
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  loftViewWall(a, b, y0, y0 + h, () =>
    XY((a[0] + b[0]) / 2, y0, (a[1] + b[1]) / 2, -Math.atan2(dz, dx)).box(length, h, th, mat));
}
function loftWallBlocksView(a, b, bottom, top, eye, target) {
  const dx = target.x - eye.x, dz = target.z - eye.z;
  const wx = b[0] - a[0], wz = b[1] - a[1];
  const cross = dx * wz - dz * wx;
  if (Math.abs(cross) < .0001) return false;
  const ax = a[0] - eye.x, az = a[1] - eye.z;
  const t = (ax * wz - az * wx) / cross, u = (ax * dz - az * dx) / cross;
  const y = THREE.MathUtils.lerp(eye.y, target.y, t);
  return t >= 0 && t < .99 && u >= 0 && u <= 1 && y >= bottom && y <= top;
}
function loftDoor(a, b, y0, y1, at = .5, solid = false, glass = M.glass) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const half = Math.min(.58, length * .3) / length;
  const center = Math.max(half + .025, Math.min(1 - half - .025, at));
  const left = lerp2(a, b, center - half), right = lerp2(a, b, center + half);
  const segment = (p, q) => solid ? lwall(p, q, y0, y1 - y0) : lglass(p, q, y0, y1, 1.25, glass);
  segment(a, left); segment(right, b);
  const top = Math.min(y1, y0 + 2.15);
  for (const [x, z] of [left, right]) lbox(.07, top - y0, .07, M.loftBlack, x, y0, z);
  const mid = lerp2(left, right, .5), rotation = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  lbox(length * half * 2 + .07, .07, .09, M.loftBlack, mid[0], top - .07, mid[1], rotation);
  if (y1 - top > .08) lglass(left, right, top, y1, 1.25, glass);
  return { left, right, mid, top };
}
function lplate(text, x, y, z, ry, w = 1.3) { return plaque(text, x, y, z, ry, w); }
// p283 (martin): every room name sits centred over its own door, like the Toilets sign (out = which side faces the walkway)
const loftDoorAt = new Map(); // p362: room name -> its door (camera faces it when the room is clicked)
function doorPlate(text, door, ry, w = 1.1) { loftDoorAt.set(String(text).trim().toLowerCase(), { x: door.mid[0], z: door.mid[1], y: door.top }); const o = .08, dx = Math.sin(ry) * o, dz = Math.cos(ry) * o; return plaque(text, door.mid[0] + dx, door.top + .38, door.mid[1] + dz, ry, w); }
// draw into a separate batch (roof / front facade groups that hide when zoomed in)
function intoGroup(fn) { const prev = geometryBatches, mine = new Map(); geometryBatches = mine; try { fn(); } finally { geometryBatches = prev; } const g = new THREE.Group(); flushStatic(mine, g); scene.add(g); return g; }
// p283 (martin): blinds only where a window belongs to a closed room (offices, meeting rooms, pantry...), never on the
// open office, reception, breakout or the building front by the entrance
const LOFT_BLIND_ROOMS = new Set(['acc', 'spare', 'hr', 'it', 'qs', 'proc', 'board', 'pantry', 'men', 'irwin', 'coo', 'md', 'meet2', 'fin', 'pd', 'mep']);
function loftBlindBay(x, z, normal, upper) {
  const px = x - normal[0] * .6, pz = z - normal[1] * .6, lv = upper ? 1 : 0;
  // p290 (martin): the cubicle corner too: right-side windows from Print up to Warehouse, and the front windows in
  // front of the Warehouse
  if (!upper && normal[0] > .5 && z > -1.9) return true; // (the exit door at z -2.75 stays clear)
  if (!upper && normal[1] > .5 && x > 8.8) return true;
  const r = ROOMS.find((q) => !q.hide && (q.lv || 0) === lv && inRoom(q, px, pz));
  return !!r && LOFT_BLIND_ROOMS.has(r.id);
}
function buildLoftShell() {
  // outside: lawn, paving, a few trees (same sky + towers as the old office come from lights())
  const ground = new THREE.Mesh(new THREE.CircleGeometry(240, 64), std({ color: 0xcfcac1, roughness: .9 })); ground.rotation.x = -PI / 2; ground.position.y = -.03; ground.receiveShadow = true; scene.add(ground);
  rectRing(LX1 + 3.2, LZ1 + 3.2, LX1 + .2, LZ1 + .2, -.01, M.paving); rectRing(LX1 + 12, LZ1 + 12, LX1 + 3.2, LZ1 + 3.2, -.015, M.lawn);
  for (const [x, z] of [[-17.5, 13.8], [-9, 14.2], [2, 14.4], [11, 14.2], [18.5, 13.8], [18.6, -3], [18.4, 6], [-18.4, -6], [-18.6, 4]]) tree(X(x, z), 3.6 + ((x * 7 + z) % 3 + 3) % 3 * .4);
  // floor: big light-grey tiles; upper floor slab with oak underside
  M.loftTile = std({ map: tex(tileCanvas('#c9cbcd', '#a3a7ab', 2), 1 / 2.4), roughness: .22 }); worldUV.add(M.loftTile);
  M.loftWall = std({ color: 0xf3f3f1, roughness: .75 });
  M.loftBlack = std({ color: 0x17191c, roughness: .4, metalness: .5 });
  M.loftDark = new THREE.MeshPhysicalMaterial({ color: 0x2b3036, roughness: .05, transparent: true, opacity: .55, depthWrite: false, side: THREE.DoubleSide });
  M.loftFrost = new THREE.MeshPhysicalMaterial({ color: 0xf2f4f6, roughness: .6, transparent: true, opacity: .55, depthWrite: false, side: THREE.DoubleSide });
  M.loftSteel = std({ color: 0x9aa1a6, metalness: .95, roughness: .25 });
  // p283 (martin): black venetian blinds: 6 cm slats with see-through gaps (texture repeat keeps the slat size while they move)
  { const t = tex(cnv(8, 64, (g, w, h) => { g.clearRect(0, 0, w, h); const gr = g.createLinearGradient(0, 0, 0, 44); gr.addColorStop(0, '#2c2f33'); gr.addColorStop(.5, '#121416'); gr.addColorStop(1, '#060708'); g.fillStyle = gr; g.fillRect(0, 0, w, 44); }));
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 57);
    M.loftSlats = std({ map: t, alphaTest: .5, transparent: false, roughness: .55, metalness: .2, side: THREE.DoubleSide }); }
  LOFT_PIECES.groundSlab = intoGroup(() => {
    loftSlabWithLiftOpening(-.2, .2, M.loftWall, .2);
    loftSlabWithLiftOpening(0, .012, M.loftTile);
  });
  // Each facade is culled independently when it crosses a close camera sightline.
  for (const [start, end, normal] of [
    [[LX0, LZ0], [LX1, LZ0], [0, -1]], [[LX0, LZ1], [LX1, LZ1], [0, 1]],
    [[LX0, LZ0], [LX0, LZ1], [-1, 0]], [[LX1, LZ0], [LX1, LZ1], [1, 0]]
  ]) {
    const segments = Math.ceil(Math.hypot(end[0] - start[0], end[1] - start[1]) / 5);
    let edges = Array.from({ length: segments + 1 }, (_, i) => i / segments);
    const wcSpan = normal[1] === -1 ? [7.5, 10] : normal[0] === -1 ? [-5, -3.4] : null;
    const axis = normal[0] ? 1 : 0;
    if (wcSpan) {
      const [lo, hi] = wcSpan.map(value => (value - start[axis]) / (end[axis] - start[axis]));
      edges = edges.filter(edge => edge < lo || edge > hi).concat(lo, hi).sort((a, b) => a - b);
    }
    for (let i = 0; i < edges.length - 1; i++) {
      const a = lerp2(start, end, edges[i]), b = lerp2(start, end, edges[i + 1]);
      const toiletRear = wcSpan && Math.abs(a[axis] - wcSpan[0]) < .001 && Math.abs(b[axis] - wcSpan[1]) < .001;
      const wcFloor = toiletRear ? (axis === 1 ? LMZ : 0) : null;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const bays = Math.round(length / 1.85), yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      const door = normal[1] === 1 && a[0] < LOFT_ENTRY_X && b[0] > LOFT_ENTRY_X; // p283: the building's front door
      const glass = intoGroup(() => {
        if (door) { // glass either side, steel portal, transom glass over the opening
          const l = [LOFT_ENTRY_X - .85, LZ1], r = [LOFT_ENTRY_X + .85, LZ1];
          glassSeg(a, l, M.facadeGlass, 0, LMZ, 1.85, .13); glassSeg(r, b, M.facadeGlass, 0, LMZ, 1.85, .13); glassSeg(l, r, M.facadeGlass, 2.45, LMZ, 1.85, .13);
          for (const sx of [-1, 1]) lbox(.14, 2.45, .2, M.loftBlack, LOFT_ENTRY_X + sx * .85, 0, LZ1);
          lbox(1.84, .14, .2, M.loftBlack, LOFT_ENTRY_X, 2.38, LZ1); lbox(2.6, .1, 1.5, M.loftBlack, LOFT_ENTRY_X, 2.75, LZ1 + .75); // canopy
          lbox(1.6, .015, 1.2, M.loftBlack, LOFT_ENTRY_X, 0, LZ1 - .7); // mat
        } else if (wcFloor !== 0) { glassSeg(a, b, M.facadeGlass, 0, LMZ, 1.85, .13); }
        if (wcFloor !== LMZ) { glassSeg(a, b, M.facadeGlass, LMZ, LHT, 1.85, .13); }
        if (wcFloor !== null) {
          const left = lerp2(a, b, .5 - .34 / length), right = lerp2(a, b, .5 + .34 / length);
          const ceiling = wcFloor ? LHT : LMZ;
          const sill = ceiling - .88, top = ceiling - .49;
          lwall(a, b, wcFloor, sill - wcFloor);
          lwall(a, left, sill, top - sill);
          lwall(right, b, sill, top - sill);
          lwall(a, b, top, ceiling - top);
          glassSeg(left, right, M.loftFrost, sill, top, .68, .13);
        }
        for (const top of [LMZ - .12, LHT - .12]) for (let i = 0; i < bays; i++) { const [x, z] = lerp2(a, b, (i + .5) / bays); if (wcFloor === (top > LMZ ? LMZ : 0) || !loftBlindBay(x, z, normal, top > LMZ)) continue; lbox(length / bays - .1, .09, .08, M.loftBlack, x - normal[0] * .10, top - .09, z - normal[1] * .10, yaw); } // head-rails
      });
      const blinds = [0, LMZ].map(bottom => {
        const top = bottom ? LHT - .12 : LMZ - .12;
        const group = intoGroup(() => {
          for (let i = 0; i < bays; i++) {
            const [x, z] = lerp2(a, b, (i + .5) / bays);
            if (wcFloor === bottom || !loftBlindBay(x, z, normal, !!bottom)) continue; // p283 (martin): blinds only on windows of closed rooms
            lbox(length / bays - .12, top - bottom - .24, .012, M.loftSlats,
              x - normal[0] * .10, bottom + .15, z - normal[1] * .10, yaw);
            lbox(length / bays - .12, .03, .05, M.loftBlack, x - normal[0] * .10, bottom + .12, z - normal[1] * .10, yaw); // bottom rail
          }
        });
        group.children.forEach(child => { child.position.y -= top; });
        group.position.y = top;
        return group;
      });
      loftFacades.push({ glass, blinds, a, b, normal });
      if (door) for (const sx of [-1, 1]) { const leaf = intoGroup(() => { lbox(.8, 2.3, .03, M.glass, LOFT_ENTRY_X + sx * .41, .04, LZ1 - .14); lbox(.8, .06, .05, M.loftBlack, LOFT_ENTRY_X + sx * .41, 2.3, LZ1 - .14); lbox(.8, .08, .05, M.loftBlack, LOFT_ENTRY_X + sx * .41, .02, LZ1 - .14); lbox(.04, 2.3, .05, M.loftBlack, LOFT_ENTRY_X + sx * .03, .04, LZ1 - .14); }); leaf.userData.side = sx; loftEntryDoors.push(leaf); }
    }
  }
  // mezzanine slab (L): back strip z -10..-3.5 full width, left wing x -15..-8 z -3.5..10
  const slab = (x0, z0, x1, z1) => {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const group = intoGroup(() => {
      lbox(w, .3, d, M.loftWall, cx, LMZ - .3, cz);
      lbox(w, .012, d, M.loftTile, cx, LMZ, cz);
      lbox(w, .012, d, M.oakFloor, cx, LMZ - .312, cz);
    });
    loftViewSlabs.push({
      group, bounds: new THREE.Box3(V(x0, LMZ - .312, z0), V(x1, LMZ + .012, z1))
    });
  };
  slab(LX0, LZ0, LX1, LME); slab(LX0, LME, LLW, LZ1);
  lbox(23, .3, .05, M.loftBlack, (LLW + LX1) / 2, LMZ - .3, LME); lbox(.05, .3, 13.5, M.loftBlack, LLW, LMZ - .3, (LME + LZ1) / 2);
  // dark tinted glass balustrade with a black cap
  const bal = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ry = -Math.atan2(dz, dx), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; XY(x, LMZ, z, ry).box(L, 1.05, .03, M.loftDark); XY(x, LMZ + 1.03, z, ry).box(L, .05, .07, M.loftBlack); };
  bal([-4.1, LME + .05], [LX1, LME + .05]); bal([LLW + .05, LME + 2.3], [LLW + .05, LZ1]);
  for (const x of [.1, 7.5, 10]) lbox(.18, LMZ - .3, .18, M.loftBlack, x, 0, LME); // p284 (martin): columns on the room walls, not in front of the Pantry / IRWIN doors
  lbox(.18, LMZ - .3, .18, M.loftBlack, LLW, 0, 6.2); lbox(.18, LMZ - .3, .18, M.loftBlack, LLW, 0, 9.8);
  // floating oak stairs on two steel stringers (no wall: steel posts and braces only)
  { const NS = 20, RUN = 5.6, ZB = LME + RUN; for (let i = 0; i < NS; i++) lbox(1.25, .09, RUN / NS + .02, M.oakFloor, LLW + .65, (i + 1) * LMZ / NS - .09, ZB - (i + .5) * RUN / NS);
    const ln = Math.hypot(RUN, LMZ), ang = Math.atan2(LMZ, RUN);
    for (const sx of [LLW + .02, LLW + 1.28]) new Xf().at(sx, LMZ / 2 - .12, ZB - RUN / 2).rot(ang, 0, 0).box(.08, .28, ln, M.loftSteel);
    for (const f of [.3, .62]) { const zz = LME + RUN * (1 - f), yy = LMZ * f - .3; for (const xx of [LLW + .02, LLW + 1.28]) lbox(.08, yy, .08, M.loftSteel, xx, 0, zz); lbox(1.26, .08, .08, M.loftSteel, LLW + .65, yy - .04, zz); }
    new Xf().at(LLW + 1.3, LMZ / 2 + .55, ZB - RUN / 2).rot(ang, 0, 0).box(.03, 1.0, ln, M.loftDark); }
  // glass lift beside the stairs
  { const ex = loftLiftX, ez = loftLiftZ, ew = 2.2;
    const base = loftStops[-1].y, top = loftStops[2].y + 2.65;
    for (const [dx, dz] of [[-1,-1],[1,-1],[-1,1],[1,1]]) lbox(.12, top-base, .12, M.loftBlack, ex+dx*ew/2, base, ez+dz*ew/2);
    for (const side of [-1,1]) lbox(.03, top-base, ew, M.glass, ex+side*ew/2, base, ez);
    const stops = [-1,0,1,2];
    for (const [index,floor] of stops.entries()) {
      const stop = loftStops[floor], upper = loftStops[stops[index+1]]?.y ?? top;
      lbox(ew, upper-stop.y, .03, M.glass, ex, stop.y, ez-stop.entrance*ew/2);
      const above = upper - stop.y - 2.64;
      if (above > .02) lbox(ew, above, .03, M.glass, ex, stop.y+2.64, ez+stop.entrance*ew/2);
    }
    lbox(ew+.15,.08,ew+.15,M.loftSteel,ex,top,ez);
    loftLiftCab = new THREE.Group();
    loftLiftCab.position.set(ex, 0, ez);
    scene.add(loftLiftCab);
    const part = (w, h, d, material, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z);
      loftLiftCab.add(mesh);
      return mesh;
    };
    // p283 (martin): a real lift, not all glass: solid steel platform and roof, steel corner posts and frames,
    // brushed-steel sliding doors you can read as doors; glass only on the two side walls
    part(2.0, .22, 2.0, M.loftBlack, 0, -.11, 0); part(1.96, .02, 1.96, M.loftSteel, 0, .01, 0);
    part(2.0, .16, 2.0, M.loftSteel, 0, 2.36, 0); part(1.7, .015, 1.7, M.led, 0, 2.275, 0);
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) part(.08, 2.3, .08, M.loftSteel, cx * .96, 1.15, cz * .96);
    for (const side of [-1, 1]) {
      part(.03, 2.0, 1.84, M.glass, side * .96, 1.27, 0);
      part(.05, .26, 1.86, M.loftSteel, side * .96, .13, 0);
      part(.05, .05, 1.7, M.chrome, side * .9, .95, 0);
      for (const entrance of [-1, 1]) {
        part(.1, .14, .06, M.loftSteel, side * .9, 2.21, entrance * .97);
        const door = part(.9, 2.14, .045, M.loftSteel, side * .45, 1.07, entrance * .95);
        const seam = new THREE.Mesh(new THREE.BoxGeometry(.012, 2.1, .05), M.loftBlack); seam.position.set(-side * .44, 0, 0); door.add(seam);
        loftLiftDoors.push({ door, side, entrance });
      }
    }
    // steel landing frames (jambs + header + floor sill) at both entrances, and steel bands at each floor level
    for (const stop of Object.values(loftStops)) {
      const y0 = stop.y, zf = ez + stop.entrance * ew / 2;
      for (const sx of [-1, 1]) lbox(.16, 2.35, .14, M.loftSteel, ex + sx * 1.0, y0, zf);
      lbox(2.2, .32, .14, M.loftSteel, ex, y0 + 2.35, zf); lbox(2.0, .03, .2, M.loftSteel, ex, y0, zf);
    }
    for (const y of [LMZ - .32, LHT - .45]) { lbox(ew + .14, .12, .14, M.loftSteel, ex, y, ez - ew / 2); lbox(ew + .14, .12, .14, M.loftSteel, ex, y, ez + ew / 2); lbox(.14, .12, ew, M.loftSteel, ex - ew / 2, y, ez); lbox(.14, .12, ew, M.loftSteel, ex + ew / 2, y, ez); }
  }
  loftTravelHit('stairs', loftStairX, 1.2, LME + loftStairRun * .53, 1.15, 2.35, loftStairRun);
  loftTravelHit('stairs', loftStairX, LMZ + .28, LME - .27, 1.15, .56, .65);
  for (const stop of Object.values(loftStops)) loftTravelHit('lift', loftLiftX, stop.y + 1.18, loftLiftZ, 2.06, 2.35, 2.06);
  // roof (only zoomed out) and the ceiling lights
  const roofY = loftStops[2].y;
  LOFT_PIECES.roof = intoGroup(() => {
    loftSlabWithLiftOpening(LHT - .06, .28, M.loftWall, .20);
    for (let z = -7; z <= 7; z += 3.5) lbox(10,.04,.06,M.led,4,LHT-.1,z);
    const grass = std({ color: 0x526b3c, roughness: 1 });
    lbox(12,.045,12,grass,5.8,roofY,0);
    for (const [w,d,x,z] of [[30.1,.07,0,LZ0],[30.1,.07,0,LZ1],[.07,20,LX0,0],[.07,20,LX1,0]]) {
      for (const y of [.07,.49,1.01]) lbox(w,.06,d,M.loftBlack,x,roofY+y,z);
      const isLong = w > d, length = isLong ? w : d, posts = Math.ceil(length/.65);
      for (let i=0;i<=posts;i++) {
        const offset = length*(i/posts-.5);
        lbox(.045,1.06,.045,M.loftBlack,x+(isLong?offset:0),roofY,z+(isLong?0:offset));
      }
    }
    for (const [i, [x, z]] of [[-11,-6],[-11,6],[8,-7],[8,7]].entries()) {
      homePieceMake({ id: 'roof-bench-' + i, type: 'roofBench', fl: 2, zone: 'office', orig: true }, () => {
        const g = XY(x, roofY, z);
        g.box(2.0,.4,.65,M.walnut,0,0,0,.035);
        g.box(2.1,.07,.68,M.lightwood,0,.40,0,.018);
        loftObstacle(g,2.1,.68);
        registerInteraction('seat',g,2.1,.52,.68);
      });
    }
    for (const [i, [x, z]] of [[-12,-7.8],[-12,7.8],[0,7.6],[8,-8.2],[12,6],[12,-6]].entries()) {
      homePieceMake({ id: 'roof-planter-' + i, type: 'roofPlanter', fl: 2, zone: 'office', orig: true }, () => {
        const g = XY(x, roofY, z);
        g.box(1.45,.55,1.45,M.loftWall,0,0,0,.03);
        plant(g.at(0,.44,0),1.35,M.potWhite);
        loftObstacle(g,1.45,1.45);
      });
    }
  });


}
// ---------------------------------------------------------------- cubicle blocks (black frame, walnut slats, frosted top)
const LOFT_CUBICLE_BOTS = ['Rina', 'Sami', 'Rafi', 'Ana'];
// p437 (martin): the cubicle contents are pieces of their own (first argument = where the piece stands, drawn in the block frame g)
function cubeDesk(d, g, dx, sd, k) {
  cubicleDesk(d, -sd);
  monitor(g.at(dx + .2, 0, sd * .2, sd > 0 ? 0 : PI), k, .56); keyboard(g.at(dx + .2, 0, sd * .5, sd > 0 ? 0 : PI));
}
function cubeCapDesk(o, g, x0, sd, zc) {
  cubicleDesk(g.at(x0 - .38, 0, zc, -PI / 2), -sd, 1.04);
  monitor(g.at(x0 - .22, 0, zc, -PI / 2), 1, .56); keyboard(g.at(x0 - .52, 0, zc, -PI / 2));
}
function cubePrinter(pr) { printerBox(pr); registerInteraction('print', pr, .8, 1.3, .65); loftObstacle(pr, .8, .65); }
function cubeCabinet(cab) { cab.box(.47, 1.36, .62, M.metalDark, 0, 0, 0, .01); for (let i = 0; i < 4; i++) cab.box(.43, .3, .01, M.chrome, 0, .04 + i * .33, .315); loftObstacle(cab, .47, .62); }
function underDeskDrawers(xf) {
  const width = .42, height = .59, depth = .50;
  xf.box(width, height - .04, depth, M.metalDark, 0, .04, 0, .012);
  for (const side of [-1, 1]) xf.box(.035, .04, depth - .08, M.blackPlastic, side * .16, 0, 0);
  for (let row = 0; row < 3; row++) {
    const base = .06 + row * .17;
    xf.box(width - .025, .16, .022, M.walnut, 0, base, depth / 2 + .011, .004);
    xf.box(.13, .018, .025, M.chrome, 0, base + .115, depth / 2 + .03, .004);
  }
  loftObstacle(xf, width, depth + .05);
}
function loftCubeBlock(x, z, ry, sections, CW = 1.9, cap = null) {
  const g = XY(x, 0, z, ry), CD = 2.0, cols = sections.reduce((a, s) => a + s[1], 0), W2 = cols * CW;
  // p283 (martin): a section can be one-sided: [name, columns, -1] keeps only the aisle-side cubicles (sd -1)
  const dept = [], only = []; for (const [n, k, sd] of sections) for (let i = 0; i < k; i++) { dept.push(n); only.push(sd || 0); }
  const has = (c, sd) => c >= 0 && c < cols && (!only[c] || only[c] === sd);
  const isP = (c) => dept[c] === 'PRINT & PAPER';
  const panel = (len, px, pz, alongX) => { const p = g.at(px, 0, pz, alongX ? 0 : PI / 2); loftObstacle(p, len, .08); p.box(len, 1.05, .03, M.slat, 0, .1, 0); p.box(len, .33, .02, M.loftFrost, 0, 1.17, 0); for (const yy of [.06, .62, 1.15, 1.48]) p.box(len, .05, .05, M.loftBlack, 0, yy, 0); const n = Math.max(1, Math.round(len / .85)); for (let i = 0; i <= n; i++) p.box(.05, 1.5, .05, M.loftBlack, -len / 2 + i * len / n, .05, 0); };
  for (let c = 0; c < cols; c++) if (!isP(c)) panel(CW, -W2 / 2 + CW / 2 + c * CW, 0, true);
  // p326 (martin): carpet inside every cubicle (the open Print & Paper area keeps the tile floor)
  for (let c = 0; c < cols; c++) if (!isP(c)) for (const sd of [-1, 1]) if (has(c, sd)) g.box(CW, .006, CD, M.loftCarpet, -W2 / 2 + CW / 2 + c * CW, .012, sd * CD / 2);
  for (let c = 0; c <= cols; c++) { const dx = -W2 / 2 + c * CW, openEnd = c === cols && isP(c - 1); for (const sd of [-1, 1]) { if (!has(c - 1, sd) && !has(c, sd)) continue; if (!openEnd) { panel(CD, dx, sd * CD / 2, false); g.box(.12, 1.62, .12, M.loftBlack, dx, 0, sd * CD); } } if (!openEnd) g.box(.12, 1.62, .12, M.loftBlack, dx, 0, 0); }
  const seats = [];
  function endName(dx, sd, name) {
    const ex = dx - CW / 2 + .35; g.box(.7, 1.55, .08, M.loftBlack, ex, 0, sd * CD);
    const vt = cnv(128, 512, (c2, w, h) => { c2.fillStyle = '#141618'; c2.fillRect(0, 0, w, h); c2.save(); c2.translate(64, 256); c2.rotate(-PI / 2); c2.fillStyle = '#c8a464'; let fs = 78; c2.font = `800 ${fs}px Manrope, Inter, sans-serif`; while (c2.measureText(name).width > 470 && fs > 30) { fs -= 4; c2.font = `800 ${fs}px Manrope, Inter, sans-serif`; } c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.fillText(name, 0, 4); c2.restore(); });
    const tp = new THREE.Mesh(new THREE.PlaneGeometry(.5, 1.25), std({ map: tex(vt), roughness: .5 })); tp.applyMatrix4(g.at(ex, .8, sd * (CD + .045), sd < 0 ? PI : 0).m); scene.add(tp);
  }
  for (let c = 0; c < cols; c++) for (const sd of [-1, 1]) {
    if (!has(c, sd)) continue;
    const dx = -W2 / 2 + CW / 2 + c * CW, deptName = dept[c];
    const who = deptName === 'BOTS' ? LOFT_CUBICLE_BOTS[c * 2 + (sd > 0 ? 1 : 0)] : null;
    const name = who || deptName;
    if (isP(c)) { // one open print area: closed both ends, 1 printer, 1 long desk, 1 file cabinet, all facing the open front
      // p288 (martin): no full partition at the two ends, only the slim black name wall saying PRINT
      endName(dx, sd, 'PRINT'); loftObstacle(g.at(dx - CW / 2 + .35, 0, sd * CD), .7, .08);
      if (sd < 0) { const pr = g.at(dx - .6, 0, -1.6, -PI / 2); cubePrinter(pr); LOFT_PIECES.printer = pr; const d = g.at(dx - .62, 0, 0); d.box(.55, .9, 2.1, M.white); d.box(.6, .04, 2.14, M.lightwood, 0, .9, 0); papers(d.at(0, .14, -.4), 4); }
      else { const cab = g.at(dx - .6, 0, 1.68, -PI / 2); cubeCabinet(cab); LOFT_PIECES.files = cab; }
      continue;
    }
    // L desk (bamboo), monitor, chair facing the desk, pedestal behind the end panel
    cubeDesk(g.at(dx, 0, sd * .38, sd > 0 ? 0 : PI), g, dx, sd, (c + (sd > 0 ? 1 : 0)) % 3); // p437: each L desk is its own piece
    const chair = g.at(dx + .3, 0, sd * 1.15, sd > 0 ? PI : 0); officeChair(chair, false, 'grey-chair'); SEATS.push({ xf: chair, who, pose: 'type', dept: deptName });
    seats.push(chair);
    // end panel at the open side hides the pedestal and carries the department name (vertical, gold)
    endName(dx, sd, name);
  }
  // p283 (martin's sketch): a pair of cubicles on the block's end wall (cap): desk along the end wall (his yellow L),
  // dividers coming out from it (his red lines), open to the front, one each side of the spine
  if (cap) { const x0 = -W2 / 2, D = cap.depth || 1.8;
    g.box(D, .006, CD * 2, M.loftCarpet, x0 - D / 2, .012, 0); // p326: carpet in the end pair too
    // p283 (martin): only the middle divider stays; the outer sides are open (more room to walk), the gold name panel
    // stands at each outer front corner
    panel(D, x0 - D / 2, 0, true); g.box(.12, 1.62, .12, M.loftBlack, x0 - D, 0, 0);
    for (const sd of [-1, 1]) { const zc = sd * CD / 2;
      cubeCapDesk(g.at(x0 - .6, 0, zc), g, x0, sd, zc); // p283 (martin): L return along the middle divider; p437: its own piece
      const chair = g.at(x0 - 1.15, 0, zc + sd * .15, PI / 2); officeChair(chair); SEATS.push({ xf: chair, who: null, pose: 'type', dept: cap.name });
      seats.push(chair);
      // tall end panel at the front of the outer divider with the department name (vertical, gold), facing the front
      // p283 (martin): the name panel sits flush on the outer end of the end wall, facing out (no free-standing panel)
      const ex = x0 - .38; g.box(.7, 1.55, .08, M.loftBlack, ex, 0, sd * CD);
      const vt = cnv(128, 512, (c2, w, h) => { c2.fillStyle = '#141618'; c2.fillRect(0, 0, w, h); c2.save(); c2.translate(64, 256); c2.rotate(-PI / 2); c2.fillStyle = '#c8a464'; let fs = 78; c2.font = `800 ${fs}px Manrope, Inter, sans-serif`; while (c2.measureText(cap.name).width > 470 && fs > 30) { fs -= 4; c2.font = `800 ${fs}px Manrope, Inter, sans-serif`; } c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.fillText(cap.name, 0, 4); c2.restore(); });
      const tp = new THREE.Mesh(new THREE.PlaneGeometry(.5, 1.25), std({ map: tex(vt), roughness: .5 })); tp.applyMatrix4(g.at(ex, .8, sd * (CD + .045), sd < 0 ? PI : 0).m); scene.add(tp);
      const gb = new THREE.Mesh(new THREE.SphereGeometry(.17, 16, 12), M.shade); gb.applyMatrix4(g.at(x0 - 1.0, 1.98, zc).m); scene.add(gb); g.cyl(.006, .006, .38, M.loftBlack, x0 - 1.0, 2.12, zc, 4);
    }
    g.box(.06, 1.0, .06, M.loftBlack, x0 - D, 1.5, 0); g.box(1.0, .06, .06, M.loftBlack, x0 - D + .5, 2.5, 0); g.box(.06, .06, 1.3, M.loftBlack, x0 - 1.0, 2.5, 0);
  }
  // T-post with two smoked globe pendants over each desk
  for (let c = 0; c < cols; c++) { if (isP(c)) continue; const dx = -W2 / 2 + CW / 2 + c * CW; g.box(.06, 1.0, .06, M.loftBlack, dx, 1.5, 0); g.box(.06, .06, 1.3, M.loftBlack, dx, 2.5, 0);
    for (const sd of [-1, 1]) { if (!has(c, sd)) continue; g.cyl(.006, .006, .38, M.loftBlack, dx, 2.12, sd * .6, 4); const gb = new THREE.Mesh(new THREE.SphereGeometry(.17, 16, 12), M.shade); gb.applyMatrix4(g.at(dx, 1.98, sd * .6).m); scene.add(gb); } }
  return seats;
}
// ---------------------------------------------------------------- IBA Information: egg AI pod on 3 feet with a big hologram screen
function loftInfoPod(x, z, ry) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; g.scale.setScalar(.72); scene.add(g);
  loftObstacle(X(x, z, ry), 1.05, 1.05);
  const W = new THREE.MeshPhysicalMaterial({ color: 0xeef0f3, roughness: .18, clearcoat: 1, clearcoatRoughness: .06, side: THREE.DoubleSide });
  const K = std({ color: 0x15181c, roughness: .35, metalness: .5, side: THREE.DoubleSide }), cy = new THREE.MeshBasicMaterial({ color: 0x7fe6ff, toneMapped: false });
  const prof = []; for (let i = 0; i <= 24; i++) { const a = -PI / 2 + i / 24 * PI * .62; prof.push(new THREE.Vector2(Math.cos(a) * .62, Math.sin(a) * .82)); }
  const add = (m, px, py, pz) => { m.position.set(px, py, pz); m.castShadow = true; g.add(m); return m; };
  add(new THREE.Mesh(new THREE.LatheGeometry(prof, 64), W), 0, 1.12, 0);
  add(new THREE.Mesh(new THREE.SphereGeometry(.58, 48, 24, 0, TAU, PI * .5, PI * .2), K), 0, 1.12, 0);
  const a1 = -PI / 2 + PI * .62, rimR = Math.cos(a1) * .62, rimY = 1.12 + Math.sin(a1) * .82;
  add(new THREE.Mesh(new THREE.TorusGeometry(rimR, .012, 8, 96), cy), 0, rimY, 0).rotation.x = PI / 2;
  add(new THREE.Mesh(new THREE.TorusGeometry(.6, .008, 8, 96), cy), 0, .95, 0).rotation.x = PI / 2;
  { const c = cnv(512, 160, (q) => { q.fillStyle = '#1f5fbf'; q.beginPath(); q.roundRect(40, 20, 432, 120, 40); q.fill(); q.fillStyle = '#fff'; q.font = '900 96px Manrope, Inter, sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('IBA', 256, 84); });
    add(new THREE.Mesh(new THREE.CylinderGeometry(.605, .6, .22, 32, 1, true, -.42, .84), std({ map: tex(c), transparent: true, roughness: .3 })), 0, .8, 0); }
  for (let k = 0; k < 3; k++) { const f = new THREE.Group(); f.rotation.y = k * TAU / 3; g.add(f); const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(.55, .05, .72, 0); sh.lineTo(.62, .12); sh.quadraticCurveTo(.35, .35, .05, .75); sh.lineTo(0, .75); sh.lineTo(0, 0);
    const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .07, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 3 }), W); fin.position.set(.32, 0, -.035); fin.castShadow = true; f.add(fin);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(.04, 12, 8), cy); tip.position.set(1.02, .03, 0); f.add(tip); }
  // keyboard tray: people can see it is a computer to type and search on
  { const kc = cnv(512, 192, (q) => { q.fillStyle = '#061a24'; q.fillRect(0, 0, 512, 192); for (let r = 0; r < 4; r++) for (let c = 0; c < 12; c++) { q.fillStyle = 'rgba(95,214,255,.85)'; q.fillRect(14 + c * 41 + (r % 2) * 8, 14 + r * 38, 33, 28); } q.fillStyle = '#9ff0ff'; q.fillRect(130, 166, 250, 20); });
    const tray = new THREE.Group(); tray.position.set(0, 1.3, .55); tray.rotation.x = .32; g.add(tray);
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(.82, .05, .4), K); t1.position.y = -.025; tray.add(t1);
    const keys = new THREE.Mesh(new THREE.PlaneGeometry(.74, .3), new THREE.MeshBasicMaterial({ map: tex(kc), toneMapped: false })); keys.rotation.x = -PI / 2; keys.position.y = .03; tray.add(keys); }
  const arm = new THREE.CatmullRomCurve3([V(0, 1.3, -.5), V(0, 1.9, -.62), V(0, 2.3, -.3), V(0, 2.45, -.12)]); add(new THREE.Mesh(new THREE.TubeGeometry(arm, 32, .06, 12), K), 0, 0, 0);
  // big curved hologram screen (live numbers drawn into it by loftScreenTick)
  const sc = cnv(1024, 512, () => {}); const st = tex(sc); st.wrapS = st.wrapT = THREE.ClampToEdgeWrapping;
  const scr = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 1.2, 48, 1, true, -.42, .84), new THREE.MeshBasicMaterial({ map: st, transparent: true, opacity: .92, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  scr.position.set(0, 2.45, -2.25); scr.rotation.x = -.1; g.add(scr);
  LOFT_PIECES.info = g; LOFT_PIECES.screen = { c: sc, t: st, at: -1 };
  const pt = new THREE.PointLight(0x7fe6ff, 5, 4); pt.position.set(0, 2.2, .6); g.add(pt);
  registerInteraction('info', new Xf().at(x, 0, z, ry), .95, 1.15, .95);
}
function loftScreenTick(t) {
  const s = LOFT_PIECES.screen; if (!s || t - s.at < 2) return; s.at = t; const h = s.c.getContext('2d'), W = 1024, H = 512;
  h.clearRect(0, 0, W, H); h.fillStyle = 'rgba(8,52,84,.78)'; h.fillRect(0, 0, W, H); h.strokeStyle = '#8ff0ff'; h.lineWidth = 5; h.strokeRect(6, 6, W - 12, H - 12);
  const gr = h.createRadialGradient(330, 270, 10, 330, 270, 185); gr.addColorStop(0, '#2a9fd0'); gr.addColorStop(1, '#0a3550'); h.fillStyle = gr; h.beginPath(); h.arc(330, 270, 180, 0, TAU); h.fill();
  h.strokeStyle = 'rgba(160,240,255,.6)'; h.lineWidth = 2; const spin = (t * .4) % 1;
  for (let i = -3; i <= 3; i++) { h.beginPath(); h.ellipse(330, 270, 180, Math.abs(i) * 52 + 8, 0, 0, TAU); h.stroke(); const rx = Math.abs(Math.cos((i / 3 + spin) * PI)) * 180; h.beginPath(); h.ellipse(330, 270, Math.max(4, rx), 180, 0, 0, TAU); h.stroke(); }
  h.fillStyle = '#bff6ff'; h.font = '800 44px Manrope, Inter, sans-serif'; h.fillText('IBA INFORMATION', 560, 84); h.font = '500 24px Inter, sans-serif'; h.fillStyle = '#8fe9ff'; h.fillText('Type a PO, invoice, TRF, site or name', 560, 120);
  const n = (G && G.counts) || [], tot = n.reduce((a, b) => a + (+b || 0), 0), cab = (id) => { const i = (G?.cabs || []).findIndex((c) => c.id === id); return i >= 0 ? (+n[i] || 0) : 0; };
  [['In the cabinets', tot], ['For approval', cab('me')], ['With Accounts', cab('acc')], ['CEO approval', cab('md')]].forEach(([k, v], i) => { const x = 560 + (i % 2) * 220, y = 150 + Math.floor(i / 2) * 120; h.strokeStyle = '#7fe6ff'; h.strokeRect(x, y, 200, 100); h.fillStyle = '#bff6ff'; h.font = '700 44px Inter, sans-serif'; h.fillText(String(v), x + 16, y + 52); h.fillStyle = '#8fe9ff'; h.font = '500 20px Inter, sans-serif'; h.fillText(k, x + 16, y + 84); });
  h.fillStyle = '#ffd28a'; h.font = '600 22px Inter, sans-serif'; h.fillText(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), 560, 420);
  s.t.needsUpdate = true;
}
// ---------------------------------------------------------------- arcade basketball (game room)
const loftArcadeHits = [];
let arcadeModel, arcadeDialog, arcadeShot;
function arcadeNet(room, center) {
  const points = [], segments = 12;
  const ring = (i, radius, y) => V(Math.cos(i * 2 * PI / segments) * radius, y, Math.sin(i * 2 * PI / segments) * radius);
  for (let i = 0; i < segments; i++) {
    points.push(ring(i, .17, 0), ring(i + .5, .126, -.15),
      ring(i + 1, .17, 0), ring(i + .5, .126, -.15),
      ring(i + .5, .126, -.15), ring(i, .094, -.3),
      ring(i + .5, .126, -.15), ring(i + 1, .094, -.3));
  }
  const net = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color: 0xf6fafc, toneMapped: false }));
  const flash = new THREE.Mesh(new THREE.TorusGeometry(.175, .011, 8, 32).rotateX(PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x69ffb8, toneMapped: false }));
  flash.visible = false;
  const group = new THREE.Group();
  group.position.copy(center);
  group.add(net, flash);
  room.add(group);
  return { group, net, flash };
}
function loftHoops(x, z, color, y = 0, room = scene) {
  const fallback = intoGroup(() => loftHoopsFallback(x, z, color, y));
  const cabinet = { hoop: V(x - .85, y + 1.75, z), launch: V(x + 1.19, y + 1.28, z), y, score: 0, shots: 0, origin: V(x, y, z), room }; // origin/room: js/iba-office-arcade.js
  cabinet.feedback = arcadeNet(room, cabinet.hoop);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(2.58, 3.22, .90), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.set(x, y + 1.61, z);
  hit.userData.arcade = cabinet;
  loftArcadeHits.push(hit); scene.add(hit);
  loftObstacle(XY(x,y,z), 2.55, .94);
  arcadeModel ||= new GLTFLoader().loadAsync('models/loft-basketball.glb').then(({ scene: model }) => {
    const ball = model.getObjectByName('Object_4');
    const rim = model.getObjectByName('Object_8');
    model.getObjectByName('Object_7')?.removeFromParent(); // the animated net replaces the model's static net
    model.getObjectByName('Object_12')?.removeFromParent(); // image backdrop is outside the cabinet
    const shape = new THREE.Box3().setFromObject(model), center = shape.getCenter(new THREE.Vector3());
    const rimCenter = rim ? new THREE.Box3().setFromObject(rim).getCenter(new THREE.Vector3()) : null;
    const scale = 2.50 / (shape.max.y - shape.min.y);
    model.scale.multiplyScalar(scale);
    model.position.multiplyScalar(scale).addScaledVector(new THREE.Vector3(center.x, shape.min.y, center.z), -scale);
    const hoop = rimCenter?.sub(new THREE.Vector3(center.x, shape.min.y, center.z)).multiplyScalar(scale);
    return { model, hoop, material: ball?.material };
  }).catch(error => { console.warn('Loft basketball model could not load', error); return null; });
  arcadeModel.then(asset => {
    if (!asset) return;
    const display = asset.model.clone(true);
    display.position.add(V(x,y,z));
    room.add(display); fallback.removeFromParent();
    if (asset.hoop) cabinet.hoop.copy(asset.hoop).add(V(x,y,z));
    cabinet.feedback.group.position.copy(cabinet.hoop);
    cabinet.launch.z = cabinet.hoop.z;
    cabinet.material = asset.material;
    window.ibaOfficeArcade?.attach?.(cabinet, display, arcadeCtx()); // real physics, 4 balls, scoreboard
  });
}
function arcadeUpdateHud(cabinet, text) {
  if (arcadeDialog?.cabinet !== cabinet) return;
  arcadeDialog.querySelector('output').textContent = cabinet.score + ' points · ' + cabinet.shots + (cabinet.shots === 1 ? ' shot' : ' shots');
  const result = arcadeDialog.querySelector('[data-arcade-result]');
  result.textContent = text;
  result.classList.toggle('is-basket', text.startsWith('Basket!'));
  arcadeDialog.querySelector('[data-ball]').disabled = !!arcadeShot;
}
function celebrateArcadeBasket(cabinet) {
  if (arcadeDialog?.cabinet !== cabinet || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const board = arcadeDialog.querySelector('[data-arcade-confetti]');
  board.replaceChildren();
  const colors = ['#6af5ce', '#ffcb67', '#84caff', '#f68abe'];
  for (let i = 0; i < 16; i++) {
    const bit = document.createElement('i');
    const angle = i * 2 * PI / 16;
    bit.style.setProperty('--x', Math.round(Math.cos(angle) * (45 + i % 3 * 13)) + 'px');
    bit.style.setProperty('--y', Math.round(Math.sin(angle) * (23 + i % 3 * 6)) + 'px');
    bit.style.background = colors[i % colors.length];
    bit.addEventListener('animationend', () => bit.remove(), { once: true });
    board.append(bit);
  }
}
function shootArcade(cabinet, aim, power) {
  if (arcadeShot) return;
  const from = cabinet.launch.clone(), rim = cabinet.hoop, duration = .85, gravity = 9.8;
  const factor = power / 70;
  const speed = V((rim.x - from.x) / duration * factor,
    ((rim.y - from.y) / duration + gravity * duration / 2) * factor,
    (rim.z - from.z) / duration + Math.tan(aim * PI / 180) * 2.5);
  const material = cabinet.material || M.rackOrange;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.105, 20, 14), material);
  ball.position.copy(from);
  (basementRoom || scene).add(ball);
  arcadeShot = { cabinet, ball, from, speed, gravity, time: 0, startY: from.y, crossed: false, made: false };
  cabinet.shots++;
  arcadeUpdateHud(cabinet, 'Ball in the air');
}
// js/iba-office-arcade.js: real ball physics, 4 balls in the tray, push to shoot, digital scoreboard (old code = fallback)
let arcadeHideMe = false;
let arcadeHiddenOpponent = null;
const arcadePoses = new Map();
function arcadeCtx() {
  return { THREE, camera, controls, cnv, tex,
    flyTo(t, c) { fly = { t0: controls.target.clone(), c0: camera.position.clone(), t1: t.clone(), c1: c.clone(), k: 0 }; },
    leaveWalking() { clearWalkingKeys(); if (walkingView) setWalkingView(false); },
    office: () => document.getElementById('iba-office'),
    canvasRect: () => canvas.getBoundingClientRect(),
    hideMe(on) { arcadeHideMe = !!on; },
    characterView() { if (!LOFT || !currentLoftPosition()) return; clearWalkingKeys(); setWalkingView(true); }, // p366: closing a game (Close or Esc) goes back to your character
    hideOpponent(key) { arcadeHiddenOpponent = key; },
    pose(key, v) { if (v) arcadePoses.set(key, v); else arcadePoses.delete(key); },
    standAt(x, z) { if (loftPosition && loftPosition.floor === -1 && !loftTrip) { interaction = null; loftPosition = { ...loftPosition, x, z }; } },
    inBasement: () => loftBasementAllowed() && currentLoftPosition()?.floor === -1 };
}
// basement build mode (js/iba-office-basement.js)
function basementApi() {
  return { THREE, camera, controls, canvas, room: basementRoom, y: loftStops[-1].y, bounds: basementBounds,
    catalog: Object.entries(BASEMENT_CATALOG).map(([type, d]) => ({ type, label: d.label, one: !!d.one })),
    pieces: () => [...basementPieces.values()], layout: basementLayout, apply: basementApply, place: basementPlace,
    add(type, x, z, r = 0) { const id = type.replace(/[^a-z]/g, '').slice(0, 6) + Date.now().toString(36); return basementBuild({ id, type, x, z, r }); },
    remove: basementRemove, save: basementSave, canStand: basementCanStand,
    defaults: () => BASEMENT_DEFAULT.map((i) => ({ ...i })),
    inBasement: () => loftBasementAllowed() && currentLoftPosition()?.floor === -1 && !loftTrip,
    overview: () => { if (walkingView) setWalkingView(false); goView('basement'); },
    busy: () => !!(arcadeDialog?.open || document.getElementById('iba-arcade2')?.open),
    owner: loftOwner, floor: () => currentLoftPosition()?.floor, travelling: () => !!loftTrip,
    arrive: () => { if (currentLoftPosition()?.floor !== -1 && !loftTrip && loftCanAccess(-1)) startLoftTrip('lift', -1); },
    leave: () => { if (currentLoftPosition()?.floor === -1 && !loftTrip) startLoftTrip('lift', 0); } };
}
function arcadeTick(dt) {
  if (window.ibaOfficeArcade?.tick) window.ibaOfficeArcade.tick(dt);
  if (!arcadeShot) return;
  const shot = arcadeShot, rim = shot.cabinet.hoop;
  const t0 = shot.time;
  shot.time += dt;
  const p = shot.ball.position, t = shot.time;
  p.copy(shot.from).addScaledVector(shot.speed, t);
  p.y -= .5 * shot.gravity * t * t;
  shot.ball.rotation.z -= 8 * dt;
  if (!shot.crossed && shot.startY >= rim.y && p.y < rim.y) {
    shot.crossed = true;
    const cross = THREE.MathUtils.lerp(t0,t,(shot.startY - rim.y)/(shot.startY - p.y));
    const x = shot.from.x + shot.speed.x * cross, z = shot.from.z + shot.speed.z * cross;
    if (Math.hypot(x - rim.x, z - rim.z) < .085) {
      shot.made = true;
      shot.madeAt = cross;
      shot.entry = V(x, rim.y, z);
      shot.cabinet.score += 2;
      arcadeUpdateHud(shot.cabinet, 'Basket! +2 points');
      celebrateArcadeBasket(shot.cabinet);
    }
  }
  const { net, flash } = shot.cabinet.feedback;
  if (shot.made) {
    const age = t - shot.madeAt;
    const fall = THREE.MathUtils.smoothstep(age, 0, .27);
    // Preserve the point where the ball crossed the rim, then drop it through the net.
    p.x = THREE.MathUtils.lerp(shot.entry.x, rim.x, fall);
    p.z = THREE.MathUtils.lerp(shot.entry.z, rim.z, fall);
    const swish = Math.sin(22 * age) * Math.max(0, 1 - age / .48);
    net.scale.set(1 + .18 * swish, 1 + .29 * Math.abs(swish), 1 + .18 * swish);
    flash.visible = age < .4;
  }
  shot.startY = p.y;
  if (p.y > shot.cabinet.y + .22 && t < 2.4) return;
  net.scale.setScalar(1); flash.visible = false;
  shot.ball.removeFromParent(); shot.ball.geometry.dispose();
  arcadeShot = null;
  arcadeUpdateHud(shot.cabinet, shot.made ? 'Basket! +2 points' : 'Missed. Adjust the pull and try again.');
}
function openLoftArcade(cabinet) {
  if (!loftBasementAllowed() || currentLoftPosition()?.floor !== -1 || arcadeDialog?.open) return;
  if (window.ibaOfficeArcade?.ready?.(cabinet)) return window.ibaOfficeArcade.open(cabinet, arcadeCtx());
  clearWalkingKeys();
  const office = document.getElementById('iba-office');
  const dialog = document.createElement('dialog');
  dialog.id = 'iba-loft-arcade';
  dialog.cabinet = cabinet;
  dialog.setAttribute('aria-label', 'Basketball arcade');
  dialog.innerHTML = '<header><span class="iba-arcade-score"><output aria-live="polite"></output><span data-arcade-confetti aria-hidden="true"></span></span><form method="dialog"><button aria-label="Close basketball">×</button></form></header>' +
    '<div class="iba-arcade-pull"><span class="iba-arcade-tether" aria-hidden="true"></span><button type="button" data-ball aria-label="Basketball. Drag back and release to shoot. With a keyboard, use arrows to aim and set power, then press Enter to shoot."></button></div>' +
    '<div class="iba-arcade-actions"><button type="button" data-reset>Reset score</button></div><p data-arcade-result aria-live="polite"></p>';
  const ball = dialog.querySelector('[data-ball]'), pull = ball.parentElement;
  const tether = pull.querySelector('.iba-arcade-tether');
  let drag = null, keyboardAim = 0, keyboardPower = 70;
  const maxPull = 74, minPull = 11;
  function display(x, y) {
    ball.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    tether.style.width = Math.hypot(x,y) + 'px';
    tether.style.transform = 'rotate(' + Math.atan2(y,x) + 'rad)';
  }
  function showKeyboardAim() {
    const x = keyboardAim / .24, length = maxPull * keyboardPower / 100;
    display(x, Math.sqrt(Math.max(0, length * length - x * x)));
  }
  function updatePull(event) {
    const dx = event.clientX - drag.x, dy = Math.max(0,event.clientY - drag.y);
    const length = Math.hypot(dx,dy), scale = length > maxPull ? maxPull / length : 1;
    const x = dx * scale, y = dy * scale;
    const aim = THREE.MathUtils.clamp(x * .24, -15, 15);
    const power = THREE.MathUtils.clamp(length,0,maxPull) / maxPull * 100;
    display(x,y);
    return { length, aim, power };
  }
  ball.onpointerdown = event => {
    if (event.button !== 0 || drag || arcadeShot) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    ball.setPointerCapture(event.pointerId);
    display(0,0);
  };
  ball.onpointermove = event => { if (drag?.id === event.pointerId) updatePull(event); };
  ball.onpointerup = event => {
    if (drag?.id !== event.pointerId) return;
    const shot = updatePull(event);
    drag = null;
    display(0,0);
    if (shot.length >= minPull) shootArcade(cabinet, shot.aim, shot.power);
  };
  ball.onpointercancel = ball.onlostpointercapture = () => {
    if (!drag) return;
    drag = null;
    display(0,0);
  };
  ball.onkeydown = event => {
    if (arcadeShot || drag) return;
    if (event.key === 'ArrowLeft') keyboardAim += 1;
    else if (event.key === 'ArrowRight') keyboardAim -= 1;
    else if (event.key === 'ArrowUp') keyboardPower += 1;
    else if (event.key === 'ArrowDown') keyboardPower -= 1;
    else return;
    event.preventDefault();
    keyboardAim = THREE.MathUtils.clamp(keyboardAim,-15,15);
    keyboardPower = THREE.MathUtils.clamp(keyboardPower,0,100);
    showKeyboardAim();
  };
  ball.onclick = event => {
    if (event.detail !== 0) return;
    display(0,0);
    shootArcade(cabinet,keyboardAim,keyboardPower);
  };
  display(0,0);
  dialog.querySelector('[data-reset]').onclick = () => {
    if (arcadeShot) return;
    cabinet.score = cabinet.shots = 0;
    arcadeUpdateHud(cabinet, 'Score reset');
  };
  dialog.onclose = () => { dialog.remove(); if (arcadeDialog === dialog) arcadeDialog = null; };
  office.append(dialog);
  arcadeDialog = dialog;
  if (walkingView) setWalkingView(false);
  const rim = cabinet.hoop;
  fly = { t0: controls.target.clone(), c0: camera.position.clone(),
    t1: V(rim.x + .4,rim.y - .32,rim.z),
    c1: V(cabinet.launch.x + 2.70,cabinet.y + 1.95,rim.z), k: 0 };
  dialog.showModal();
  ball.focus();
  arcadeUpdateHud(cabinet, 'Pull the ball back and release.');
}
function loftHoopsFallback(x, z, col, y) {
  const g = XY(x, y, z, 0), m = std({ color: col, roughness: .4 }), neon = new THREE.MeshBasicMaterial({ color: 0x40e0ff, toneMapped: false }), score = new THREE.MeshBasicMaterial({ color: 0xff3020, toneMapped: false });
  g.box(2.4, .9, .85, m, 0, 0, 0, .03); g.at(.05, .9, 0).rot(0, 0, .12).box(2.2, .04, .75, M.blackPlastic); g.box(.25, 2.7, .9, m, -1.2, 0, 0, .02); g.box(.05, 1.0, .9, M.white, -1.05, 1.6, 0);
  g.box(.04, .9, .7, M.frosted, -.4, 1.0, .43); g.box(.04, .9, .7, M.frosted, -.4, 1.0, -.43); g.box(.06, .25, .6, score, -1.05, 2.4, 0); g.box(.06, .05, .9, neon, -1.05, 2.72, 0);
  addG(new THREE.TorusGeometry(.17, .015, 8, 24).rotateX(PI / 2), M.rackOrange, g.at(-.85, 1.75, 0).m);
  for (let i = 0; i < 4; i++) addG(new THREE.SphereGeometry(.12, 16, 12), M.rackOrange, g.at(.3 + i * .25, 1.0, (i % 2 - .5) * .3).m);
}
function loftVending(xf, snacks = false) {
  const casing = std({ color: 0x1d2a44, roughness: .4 });
  const shelfLight = std({ color: 0xfff6e0, emissive: 0xffe8b0, emissiveIntensity: .45 });
  loftObstacle(xf, 1, .8);
  registerInteraction(snacks ? 'snacks' : 'vending', xf, 1, 1.95, .8);
  xf.box(1, 1.95, .45, casing, 0, 0, -.16, .025);
  xf.box(.08, 1.7, .35, casing, -.46, .22, .23);
  xf.box(.28, 1.7, .35, casing, .36, .22, .23);
  xf.box(1, .13, .8, casing, 0, 1.86, 0);
  xf.box(1, .27, .8, casing, 0, 0, 0);
  xf.box(.62, 1.62, .025, shelfLight, -.11, .25, .08);
  for (let row = 0; row < 5; row++) {
    const y = .40 + row * .28;
    xf.box(.64, .025, .31, M.loftSteel, -.11, y, .22);
    for (const [col, color] of [0xd62828, 0x2a9d8f, 0xf4a261, 0x457b9d].entries()) {
      const x = -.34 + col * .15;
      const wrapper = std({ color, roughness: .38 });
      if (snacks) {
        xf.box(.11, .145, .065, wrapper, x, y + .025, .275, .012);
        xf.box(.077, .026, .003, M.white, x, y + .09, .313);
      } else {
        xf.cyl(.046, .048, .16, wrapper, x, y + .025, .27, 12);
        xf.cyl(.041, .041, .011, M.loftSteel, x, y + .185, .27, 12);
      }
    }
  }
  xf.box(.64, 1.58, .018, M.glass, -.11, .27, .41);
  xf.box(.16, .13, .03, M.blackPlastic, .35, 1.24, .42);
  xf.box(.11, .028, .035, M.led, .35, 1.3, .44);
  xf.box(.48, .13, .03, M.blackPlastic, -.1, .07, .411);
}
function loftBeanbag(x, z, color, yaw, y = 0) {
  const profile = [[0,0],[.27,0],[.42,.06],[.48,.18],[.44,.30],[.31,.42],[.14,.49],[0,.50]];
  const geometry = new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 28);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i), a = Math.atan2(pz, px);
    const fold = 1 + .045 * Math.cos(a * 5) * Math.sin(py * 8);
    const seatDip = Math.exp(-((pz - .14) ** 2 + px * px) * 17) * .17 * (py / .5) ** 4;
    pos.setXYZ(i, px * fold, py - seatDip - pz * py * .45, pz * 1.08 * fold);
  }
  geometry.computeVertexNormals();
  const seat = XY(x, y, z, yaw);
  addG(geometry, std({ color, roughness: .99 }), seat.m);
  loftObstacle(seat, .86, .92);
  registerInteraction('seat', seat, .86, .50, .92);
}
// p290 (martin): emergency exit doors in the facade (steel frame, push bar, green EXIT sign over the door both sides)
function loftExitDoor(door, swing = false) {
  const lab = cnv(256, 72, (ctx) => { ctx.fillStyle = '#147141'; ctx.fillRect(0, 0, 256, 72); ctx.fillStyle = '#fff'; ctx.font = 'bold 40px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('EXIT', 128, 37); });
  const sign = new THREE.MeshBasicMaterial({ map: tex(lab), toneMapped: false }); // (tex(lab, false) = repeat 0: blank green)
  for (const x of [-.61, .61]) door.box(.08, 2.48, .24, M.loftBlack, x);
  door.box(1.22, .31, .24, M.loftBlack, 0, 2.17);
  // glass leaf (martin: glass type like the facade, not metal) with a thin black frame and a chrome push bar
  const leaf = () => {
    for (const x of [-.55, .55]) door.box(.045, 2.1, .07, M.loftBlack, x, .04);
    door.box(1.1, .045, .07, M.loftBlack, 0, 2.1); door.box(1.1, .08, .07, M.loftBlack, 0, .04);
    door.at(0, 1.12, 0).geo(new THREE.PlaneGeometry(1.06, 2.0), M.glass);
    door.box(.88, .06, .05, M.chrome, 0, 1.04, .06); for (const x of [-.39, .39]) door.box(.06, .08, .06, M.loftBlack, x, 1.03, .035);
  };
  if (!swing) leaf();
  else { // p402: the right EXIT really opens for the owner (the way out to the home)
    const g = intoGroup(leaf), hinge = door.world(-.55, 0, 0), mid = door.world(0, 0, 0);
    g.children.forEach((c) => c.position.sub(hinge)); g.position.copy(hinge);
    homeDoors.push({ leaf: g, x: mid.x, z: mid.z, y: 0, open: 0, exit: true });
  }
  door.at(0, 2.34, .135).geo(new THREE.PlaneGeometry(.66, .18), sign); door.at(0, 2.34, -.135, PI).geo(new THREE.PlaneGeometry(.66, .18), sign);
  door.box(1.2, .012, .9, M.loftBlack, 0, 0, .55);
}
// ---------------------------------------------------------------- rooms + furniture
function furnishLoft() {
  const G0 = 0, GH = LMZ - .3; // ground room partitions are this high (under the mezzanine)
  // p290 (martin): 2 emergency exits: right side in the Print corner next to IRWIN, and the back wall in the walkway
  // between Accounts and Procurement
  loftExitDoor(X(LX1 - .12, -2.75, -PI / 2), LOFT && loftOwner()); loftExitDoor(X(-9, LZ0 + .12, 0), LOFT && loftOwner()); // p416: the back EXIT opens for the owner too
  // ---- left column: Accounts, Designer, HR (manager + 3), IT room, Game room; glass to the corridor at x -10
  const RX = -10; const left = [['Accounts', -10, -6], ['Designer / Architect', -6, -3.5], ['HR', -3.5, 1.5], ['IT room', 1.5, 3.6], ['QS', 3.6, 10]];
  // HR door opens to the shared aisle between the staff desks and lounge seating.
  for (const [n, za, zb] of left) { const door = loftDoor([RX, za], [RX, zb], 0, GH, n === 'QS' ? .18 : n === 'HR' ? .42 : .52); if (za > -10) lwall([LX0, za], [RX, za], 0, GH); doorPlate(n, door, PI / 2, Math.min(1.3, zb - za - .5)); }
  // Accounts: 4 desks (2 x 2) + filing
  // p289 (martin): 2 side by side, facing the other 2 across the desks (the chairs were back to back, people overlapped)
  workstation(X(-13.3, -8.0, PI), 'Accounts 1', { w: 1.4 }); workstation(X(-11.6, -8.0, PI), 'Accounts 2', { w: 1.4, k: 1 });
  workstation(X(-13.3, -7.2, 0), 'Accounts 3', { w: 1.4, k: 2 }); workstation(X(-11.6, -7.2, 0), 'Accounts 4', { w: 1.4 });
  deskScreen(X(-12.45, -7.6), 3.1); shelf(X(-14.75, -8.2, PI / 2), 1.6, 2.0, .38);
  // Designer / Architect: one person + plan table
  // p289 (martin): 2 desks side by side (Designer + Architect)
  workstation(X(-13.5, -4.7, 0), 'Designer', { w: 1.5, two: true, lamp: true }); workstation(X(-11.8, -4.7, 0), 'Architect', { w: 1.5, k: 1, two: true });
  // HR: one shared room, with staff against the north wall and a clear corridor entry.
  [-13.9, -12.43, -10.96].forEach((x, i) => workstation(X(x, -2.91), 'HR ' + (i + 1), { w: 1.22, k: i }));
  workstation(X(-13.42, .62, -PI / 2), 'HR Manager', { exec: true, lamp: true, w: 1.65 });
  for (const z of [.15, 1.02]) {
    const visitor = X(-12.30, z, -PI / 2);
    guestChair(visitor, M.fabricBlue);
    loftObstacle(visitor, .52, .53);
  }
  for (const z of [-1.08, .68]) {
    const drawers = X(-14.70, z, PI / 2);
    credenza(drawers, 1.36);
    loftObstacle(drawers, 1.36, .45);
  }
  sofa(X(-10.48, .77, -PI / 2), 1.27, M.fabricWarm);
  const hrTable = X(-11.33, .77);
  coffeeTable(hrTable, true, .24);
  loftObstacle(hrTable, .48, .48);
  // IT room: 2 racks + IT desk
  serverRack(X(-14.5, 2.0, PI / 2)); serverRack(X(-14.5, 2.75, PI / 2)); workstation(X(-12.2, 2.4, -PI / 2), 'IT', { w: 1.3 });
  homePieceReserve(0, [['tvUnit', 1], ['rug', 1], ['sofa', 1], ['loftBeanbag', 3], ['coffeeTable', 1]]); // the old Lounge pieces
  homePieceTag = '@qs';
  // p469 (martin): the Lounge is now the QS room: Senior QS desk by the window (2 screens, lamp, 2 visitor chairs),
  // 4 QS desks in a pod (2 facing 2, like Accounts) with a glass screen, a plans shelf and a plant
  workstation(X(-12.5, 8.6, 0), 'Senior QS', { exec: true, lamp: true, two: true, w: 1.8, qsTop: true });
  for (const x of [-13.05, -11.95]) { const v = X(x, 7.65, 0); guestChair(v, M.fabricBlue); loftObstacle(v, .52, .53); }
  workstation(X(-13.3, 5.2, PI), 'QS 1', { w: 1.4, qsTop: true }); workstation(X(-11.6, 5.2, PI), 'QS 2', { w: 1.4, k: 1, qsTop: true });
  workstation(X(-13.3, 6.0, 0), 'QS 3', { w: 1.4, k: 2, qsTop: true }); workstation(X(-11.6, 6.0, 0), 'QS 4', { w: 1.4, qsTop: true });
  deskScreen(X(-12.45, 5.6), 3.1); shelf(X(-14.75, 5.6, PI / 2), 1.6, 2.0, .38);
  { const pl = X(-10.55, 9.45); plant(pl, 1.3, M.potWhite); loftObstacle(pl, .5, .5); }
  homePieceTag = '';
  if (loftBasementAllowed()) {
    const before = new Set(scene.children);
    const room = new THREE.Group();
    const y = loftStops[-1].y;
    const { left, right, back, front } = basementBounds;
    const { left: passage, back: rear, doorZ } = secretPassage;
    const wall = std({ color: 0x241338, roughness: .85 }); // p351 (martin's arcade photos): dark purple arcade walls
    const space = basementSpaceCarpet();
    const neonPink = new THREE.MeshBasicMaterial({ color: 0xff3fd8, toneMapped: false }), neonCyan = new THREE.MeshBasicMaterial({ color: 0x3ff0ff, toneMapped: false });
    intoGroup(() => {
      for (const [x0, x1, z0, z1] of [[left,right,back,front], [passage,right,rear,back],
        [mainLiftPocket.left,mainLiftPocket.right,mainLiftPocket.back,back]]) {
        lbox(x1 - x0, .18, z1 - z0, M.loftTile, (x0 + x1) / 2, y - .18, (z0 + z1) / 2);
        lbox(x1 - x0, .006, z1 - z0, space, (x0 + x1) / 2, y + .005, (z0 + z1) / 2);
      }
      for (const [w, d, x, z, facesCamera] of [
        [mainLiftPocket.left-left,.17,(left+mainLiftPocket.left)/2,back,camera => camera.z <= back],
        [passage-mainLiftPocket.right,.17,(mainLiftPocket.right+passage)/2,back,camera => camera.z <= back],
        [mainLiftPocket.right-mainLiftPocket.left,.17,loftLiftX,mainLiftPocket.back,camera => camera.z <= mainLiftPocket.back],
        [right-left,.17,(left+right)/2,front,camera => camera.z >= front],
        [.17,front-back,left,(front+back)/2,camera => camera.x <= left],
        [.17,front-rear,right,(front+rear)/2,camera => camera.x >= right],
        [.17,back-rear,passage,(back+rear)/2,camera => camera.x <= passage],
        [right-passage,.17,(right+passage)/2,rear,camera => camera.z <= rear]
      ]) {
        const group = intoGroup(() => {
          lbox(w, 2.75, d, wall, x, y, z);
          // neon LED strips: pink along the top, cyan along the skirting (both faces, the wall can be seen from either side)
          lbox(w + (w > d ? 0 : .04), .035, d + (d > w ? 0 : .04), neonPink, x, y + 2.55, z);
          lbox(w + (w > d ? 0 : .04), .03, d + (d > w ? 0 : .04), neonCyan, x, y + .09, z);
        });
        basementWalls.push({ group, facesCamera });
      }
      for (const x of [-9, -3, 3, 9]) for (const z of [0, 4]) {
        const light = new THREE.PointLight((x + z) % 2 ? 0xa98bff : 0x8fb4ff, 15, 7.5, 1.6); // blacklight blue-violet
        light.position.set(x, y + 2.65, z);
        scene.add(light);
        basementLeds.push(light);
      }
      // the game-room furniture is built below as movable pieces (basementApply), so Irwin can rearrange it
      lplate('GAME ROOM', -9.2, y + 2.15, back + .1, 0, 2.0);
      const frontOfLift = loftLiftZ + 1.12;
      for (const side of [-1, 1]) {
        lbox(.16, 2.45, 2.18, M.loftBlack, loftLiftX + side * 1.08, y, loftLiftZ);
        lbox(.18, 2.47, .2, M.loftSteel, loftLiftX + side * 1.01, y, frontOfLift);
      }
      lbox(2.34, .29, .22, M.loftBlack, loftLiftX, y + 2.23, frontOfLift);
      lbox(2.24, .035, .38, M.loftSteel, loftLiftX, y + .01, frontOfLift);
      basementLiftDoors = intoGroup(() => {
        for (const side of [-1, 1]) lbox(.96, 2.15, .07, M.loftSteel, loftLiftX + side * .49, y + .05, frontOfLift);
      });
      lplate('MAIN LIFT', loftLiftX, y + 2.38, frontOfLift + .13, 0, 1.5);
      const { x, z, half } = privateLift;
      const passageLight = new THREE.PointLight(0xd8e9ff, 17, 5, 1.6);
      passageLight.position.set(x, y + 2.62, (doorZ + back) / 2);
      scene.add(passageLight);
      const halfDoor = .60;
      lbox(x - halfDoor - passage, 2.75, .13, wall, (passage + x - halfDoor) / 2, y, doorZ);
      lbox(right - x - halfDoor, 2.75, .13, wall, (right + x + halfDoor) / 2, y, doorZ);
      lbox(1.20, .44, .13, wall, x, y + 2.31, doorZ);
      let deadEndSign;
      secretPassage.panel = intoGroup(() => {
        lbox(1.18, 2.27, .10, wall, x, y + .02, doorZ);
        const art = cnv(384, 220, (ctx, width, height) => {
          ctx.fillStyle = '#202b3c'; ctx.fillRect(0, 0, width, height);
          ctx.strokeStyle = '#bb9770'; ctx.lineWidth = 10; ctx.strokeRect(8, 8, width - 16, height - 16);
          ctx.fillStyle = '#f0e7d6'; ctx.font = 'bold 43px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('DEAD END', width / 2, 105);
          ctx.font = '23px sans-serif'; ctx.fillText('Main lift upstairs', width / 2, 151);
        });
        deadEndSign = new THREE.Mesh(new THREE.PlaneGeometry(.82, .47),
          new THREE.MeshBasicMaterial({ map: tex(art), toneMapped: false }));
        deadEndSign.position.set(x, y + 1.55, doorZ + .059);
      });
      secretPassage.panel.add(deadEndSign);
      for (const side of [-1, 1]) {
        lbox(1.29, .025, .055, M.loftSteel, x, y + .012, z + side * half);
        lbox(.055, .025, 1.29, M.loftSteel, x + side * half, y + .012, z);
        lbox(.075, 2.54, .075, M.loftSteel, x + .67, y, z + side * .67);
      }
      lbox(.075, .15, 1.42, M.loftBlack, x + .67, y + 2.4, z);
      lbox(.022, .06, 1.1, M.led, x + .62, y + 2.38, z);
      lplate('PRIVATE LIFT', x + .72, y + 2.03, z, -PI / 2, 1.16);
    });
    for (const object of [...scene.children]) if (!before.has(object)) room.add(object);
    basementRoom = room;
    basementRoom.visible = false;
    scene.add(room);
    basementApply(basementSavedLocal() || BASEMENT_DEFAULT);
    basementLoadOnline();
    window.ibaOfficeBasementApi = basementApi;
  }
  // ---- back strip under the mezzanine: Procurement | Meeting room | Pantry | Toilets | IRWIN
  const BZ0 = LZ0, BZ1 = LME;
  // p283 (martin): Procurement door on its side wall, facing the Designer / Architect door (z -4.7), away from the stairs
  doorPlate('Procurement', loftDoor([-8, BZ0], [-8, BZ1], 0, GH, (-4.7 - BZ0) / (BZ1 - BZ0)), -PI / 2, 1.2); lglass([-8, BZ1], [-3, BZ1], 0, GH, 1.25);
  workstation(X(-5.5, -8.8, PI), 'Procurement Lead', { exec: true, lamp: true, two: true });
  [[-6.35, -6.75, PI], [-4.65, -6.75, PI], [-6.35, -5.95, 0], [-4.65, -5.95, 0]].forEach(([x, z, r], i) => workstation(X(x, z, r), 'Procurement ' + (i + 1), { w: 1.3, k: i }));
  // Each facing pair has one monitor-height screen on the shared desk edge.
  for (const x of [-6.35, -4.65]) procScreen(X(x, -6.35));
  shelf(X(-7.75, -8.6, PI / 2), 1.6, 2.0, .38);
  lglass([-3, BZ0], [-3, BZ1], 0, GH, 1.3); doorPlate('Meeting room', loftDoor([-3, BZ1], [4, BZ1], 0, GH, .25), 0, 1.2);
  meetingTable(X(.5, -6.9), 5.4, 1.4, 3.6, .5, 5, 1.05, 1.0);
  tvUnit(X(.5, -9.6), 2.4);
  const pantryGlass = M.loftFrost.clone();
  pantryGlass.opacity = .94;
  lglass([4, BZ0], [4, BZ1], 0, GH, 1.25, pantryGlass);
  const pantryEntry = loftDoor([4, BZ1], [7.5, BZ1], 0, GH, .46);
  const doorWidth = pantryEntry.right[0] - pantryEntry.left[0] - .04;
  loftPantryDoor = intoGroup(() => {
    const [x, z] = pantryEntry.mid;
    lbox(doorWidth, pantryEntry.top - .1, .045, M.glass, x, .04, z - .08);
    lbox(doorWidth, .05, .065, M.loftBlack, x, .04, z - .08);
    lbox(.045, .28, .09, M.loftSteel, x - doorWidth / 2 + .16, .96, z - .08);
  });
  loftPantryDoor.userData.entry = pantryEntry.mid;
  loftPantryDoor.userData.travel = doorWidth + .04;
  // p289 (martin): the fridge stood inside the toilets wall (x 7.73 > 7.5): shorter counter so the fridge is inside the
  // Pantry, water cooler on the side wall; round dining table with 4 chairs instead of the high table + stools
  pantryCounter(X(5.2, -9.55), 2.4); waterCooler(X(7.22, -8.3, -PI / 2)); doorPlate('Pantry', pantryEntry, 0, 1.0);
  roundTable(5.75, -6.4, .6, 4, M.leather); loftObstacle(X(5.75, -6.4), 1.3, 1.3);
  lglass([7.5, BZ0], [7.5, BZ1], 0, GH, 1.25, pantryGlass); const wcDoor = loftDoor([7.5, BZ1], [10, BZ1], 0, GH, .5, true); lwall([10, BZ0], [10, BZ1], 0, GH); doorPlate('Toilets', wcDoor, 0, .9);
  lwall([8.75, BZ0], [8.75, -6.5], 0, 2.1, M.cubicle, .05); wcPan(X(8.1, -9.4)); wcPan(X(9.4, -9.4)); stallFront(7.5, 8.75, -7.95); stallFront(8.75, 10, -7.95); basin(X(8.1, -4.25, PI)); basin(X(9.4, -4.25, PI));
  // IRWIN (back right, bigger): desk, drawers, printer, sofa, TV, the two robot displays, IRIS beside the desk
  doorPlate('IRWIN', loftDoor([10, BZ1], [15, BZ1], 0, GH, .28), 0, 1.0);
  // p284 (martin's diagram): desk at the back facing the door, Irwin between desk and a long drawer on the back wall,
  // 2 guest chairs in front, plant + printer in the corner by the toilets wall, IRIS in the back window corner,
  // 3-seat sofa along the door wall, the 2 robot displays along the window
  if (loftOwner()) {
    const { x, z } = privateLift;
    privateLift.platform = intoGroup(() => {
      lbox(1.21, .065, 1.21, M.oakFloor, x, -.053, z);
      lbox(1.21, .006, 1.21, M.loftCarpet, x, .012, z);
      for (const side of [-1, 1]) {
        lbox(1.12, .085, .055, M.loftSteel, x, -.04, z + side * .54);
        lbox(.055, .085, 1.12, M.loftSteel, x + side * .54, -.04, z);
        for (const zSide of [-1, 1]) lbox(.06, .62, .06, M.loftSteel, x + side * .51, -.66, z + zSide * .51);
      }
    });
    for (const side of [-1, 1]) {
      lbox(1.32, .028, .056, M.loftBlack, x, -.02, z + side * .62);
      lbox(.056, .028, 1.32, M.loftBlack, x + side * .62, -.02, z);
    }
    loftTravelHit('private lift', x, .15, z, 1.23, .32, 1.23);
  }
  const irwinDesk = X(11.9, -8.0, PI) /* p289 (martin): .4 m forward, chair clear of the drawer */;
  workstation(irwinDesk, 'IRWIN', { exec: true, two: true, lamp: true, w: 2.1, k: 1, customComputer: true, tuckBin: true, bigChair: true });
  loftObstacle(irwinDesk, 2.1, .85);
  for (const gx of [11.3, 12.5]) { guestChair(X(gx, -6.9, PI), M.fabricBlue); loftObstacle(X(gx, -6.9), .55, .55); }
  irwinPrinter = X(10.45, -9.4, PI / 2); printerBox(irwinPrinter); loftObstacle(irwinPrinter, .7, .6);
  irwinDrawer = X(12.1, -9.74, 0); irwinDrawerBox(irwinDrawer);
  plant(X(10.5, -8.25), 1.4, M.potWhite);
  sofa(X(13.5, -4.05, PI), 2.7, M.fabricWarm, 'sand-sofa'); // p451 (martin: still too low to sit): 97 cm high, cushion ~46 cm like a chair. p443 (martin: too low): 2.7 m long = as big as fits between the door and the side wall, back 85 cm
  // p451 (martin: the robot could not be moved): robot and armour are Build pieces now, each with its own walk blocker right after it
  buildIrwinOfficeRobot(X(14.25, -5.45, -PI / 2)); loftObstacle(X(14.25, -5.45), .8, .8);
  buildIrwinArmour(X(14.25, -6.55, -PI / 2)); loftObstacle(X(14.25, -6.55), .8, .8);
  // ---- open floor: cubicle blocks A and B, reception, breakout with the jukebox, bot desks, Information pod
  // p283 (martin): blocks A and B moved apart: the aisle between them was ~0.5 m, now ~1.55 m
  loftCubeBlock(2.9, 1.6, 0, [['BOTS', 2], ['SITE DC', 1], ['DRAFTSMAN', 2]]);
  // p283 (martin's sketch): the 2 extra Warehouse desks p282 put against the window are now 2 cubicles on the block's
  // front end wall (A aisle side, B window side), facing the front. 1.8 m columns, block moved back: walkways both ends.
  loftCubeBlock(11.2, 2.4, PI / 2, [['WAREHOUSE', 1], ['LOGISTICS', 1], ['DOCUMENT CONTROL', 2], ['PRINT & PAPER', 1]], 1.8, { name: 'WAREHOUSE', depth: 1.8 });
  // p284 (martin): a proper reception desk: high counter + marble ledge for visitors, desk-height work top behind it
  // with 2 PCs (screens were sitting at floor level inside the old block), 2 chairs (Hafiz + Rina)
  receptionDesk(X(-3, 7.6, PI));
  // p283 (martin): Reception is open again (p282's glass box removed); the building has a real front door instead
  // breakout lounge at the front + the jukebox
  rug(X(4.2, 7.3), 4.0, 2.6); lSofa(X(4.2, 9.2, PI), 3.0, 1.48, M.fabricBlue, 1, 'blue-sofa');
  for (const z of [6.8, 7.8]) {
    guestChair(X(1.0, z, PI / 2));
    loftObstacle(X(1.0, z), .55, .55);
  }
  sofa(X(7.4, 7.3, -PI / 2), 2.0, M.fabric); coffeeTable(X(4.2, 7.3), true, .55);
  loftInfoPod(loftInfoX, loftInfoZ, loftInfoRy);
  for (const [x, y, z, h] of [[-9.0, 0, 9.3, 1.4], [.6, 0, -2.9, 1.3], [-14.4, 0, 9.3, 1.4], [-10.2, LMZ, 9.3, 1.4], [-3.9, LMZ, -9.4, 1.3], [-7.6, LMZ, -9.4, 1.4]]) plant(XY(x, y, z), h, M.potWhite);
  // ---- UPSTAIRS (mezzanine): COO, MD suite, lobby, Exclusive meeting, Finance, Project Manager, MEP
  const U = LMZ, UH = LHT - LMZ, CX = -9.5, OF = -5.4;
  doorPlate('COO', loftDoor([CX, -10], [CX, -5], U, LHT, .76), PI / 2, .9); lwall([LX0, -5], [CX, -5], U, UH);
  workstation(XU(-12.6, -7.6, -PI / 2), 'COO', { exec: true, lamp: true, two: true }); for (const sz of [-.4, .4]) guestChair(XU(-11.3, -7.6 + sz, -PI / 2), M.leather); credenza(XU(-14.75, -7.6, PI / 2), 1.6);
  doorPlate('Managing Director', loftDoor([CX, -5], [CX, 10], U, LHT, .4), PI / 2, 1.4); // p289 (martin): door one panel along, clear of the lounge
  // p459 (martin's sketch + photo): the private WC runs the full width of the MD office (window to lobby), closed with a
  // solid wall on the lobby side; the wall facing the office is floor-to-ceiling walnut slats with a hidden slatted door
  const WZ = -3.4, DX0 = CX - 1.27, DX1 = CX - .27; // the door: 1 m, near the lobby end
  lwall([CX - .08, -5], [CX - .08, WZ], U, UH, M.concrete, .12);
  lwall([LX0, WZ], [DX0, WZ], U, UH, M.slatBack, .1); lwall([DX1, WZ], [CX - .08, WZ], U, UH, M.slatBack, .1);
  const slats = (g, x0, x1, z, y0, h) => { for (let x = x0 + .025; x < x1 - .02; x += .055) g.box(.032, h, .03, M.slatWood, x, 0, z); };
  slats({ box: (w, h, d, m, x, y, z) => lbox(w, h, d, m, x, U + y, z) }, LX0 + .02, DX0, WZ + .065, U, UH);
  slats({ box: (w, h, d, m, x, y, z) => lbox(w, h, d, m, x, U + y, z) }, DX1, CX - .14, WZ + .065, U, UH);
  lbox(DX1 - DX0, UH - 2.2, .1, M.slatBack, (DX0 + DX1) / 2, U + 2.2, WZ); // over the door
  slats({ box: (w, h, d, m, x, y, z) => lbox(w, h, d, m, x, U + 2.2 + y, z) }, DX0, DX1, WZ + .065, U, UH - 2.2);
  const privatePanel = intoGroup(() => { // the door leaf: slats like the wall, no handle (push door)
    lbox(DX1 - DX0 - .02, 2.18, .06, M.slatBack, -(DX1 - DX0) / 2, 0, .0);
    for (let x = -.035; x > -(DX1 - DX0) + .02; x -= .055) lbox(.032, 2.18, .03, M.slatWood, x, 0, .045);
  });
  loftPrivateDoor = new THREE.Group();
  loftPrivateDoor.position.set(DX1 - .01, U, WZ + .02);
  loftPrivateDoor.add(privatePanel);
  loftPrivateDoor.userData.entry = [(DX0 + DX1) / 2, WZ];
  scene.add(loftPrivateDoor);
  const privateEntry = { left: [DX0, WZ], right: [DX1, WZ], mid: [(DX0 + DX1) / 2, WZ], top: U + 2.2 };
  // p459 (martin's drawing): inside, from the window: WC room with its own door | 2 standing urinals | premium basin with mirror
  const WCX = -13.1, WD0 = -4.36, WD1 = -3.47;
  lwall([WCX, -5], [WCX, WD0], U, UH, M.white, .1);
  lbox(.1, UH - 2.2, WD1 - WD0, M.white, WCX, U + 2.2, (WD0 + WD1) / 2);
  wcPan(XU(-13.6, -4.72, 0)); // p459 (martin's drawing): toilet against the back wall, shower by the window
  { const sx = -14.5, sz = -4.5; // shower: white tray with a chrome drain, clear glass screen, rain head and mixer
    lbox(.92, .06, .92, M.ceramicW, sx, U + .01, sz); lbox(.8, .005, .8, M.white, sx, U + .072, sz); XU(sx, sz + .25, 0).cyl(.05, .05, .005, M.chrome, 0, .078, 0, 16);
    lglass([-14.02, -5], [-14.02, -4.0], U, U + 2.0, 2, M.glass); // open at the front to step in
    lbox(.03, .03, .35, M.chrome, sx, U + 2.1, -4.8); XU(sx, -4.62, 0).cyl(.13, .13, .02, M.chrome, 0, 2.08, 0, 24); lbox(.16, .2, .04, M.chrome, sx, U + 1.0, -4.97); }
  const wcLeaf = intoGroup(() => { lbox(.05, 2.18, WD1 - WD0 - .02, M.white, 0, 0, -(WD1 - WD0) / 2); lbox(.03, .03, .14, M.chrome, .04, 1.0, -(WD1 - WD0) + .12); });
  const mdWcDoor = new THREE.Group(); mdWcDoor.position.set(WCX, U, WD1 - .01); mdWcDoor.add(wcLeaf); mdWcDoor.userData.entry = [WCX, (WD0 + WD1) / 2]; mdWcDoor.userData.open = -PI / 2; scene.add(mdWcDoor);
  loftInnerDoors.push(mdWcDoor);
  for (const x of [-12.7, -11.95]) { const u = XU(x, -5, 0); u.box(.36, .62, .3, M.ceramicW, 0, .42, .17, .1); u.box(.05, .32, .05, M.chrome, 0, 1.04, .05); } // B, A (standing urinals)
  for (const x of [-12.33, -11.58]) lbox(.03, 1.25, .55, M.slatBack, x, U + .3, -4.72); // privacy panels
  { const bx = -10.5, bw = 1.6; // premium basin: floating walnut, white marble top, 2 vessel basins, lit mirror
    lbox(bw, .3, .5, M.walnut, bx, U + .52, -4.73); lbox(bw + .04, .04, .54, M.whiteMarble, bx, U + .82, -4.73);
    for (const dx of [-.4, .4]) { XU(bx + dx, -4.72, 0).cyl(.17, .13, .12, M.ceramicW, 0, .86, 0, 24); lbox(.03, .22, .03, M.chrome, bx + dx, U + .86, -4.92); }
    lbox(bw, .9, .02, M.chrome, bx, U + 1.12, -4.985); lbox(bw + .06, .02, .03, M.led, bx, U + 2.04, -4.97); lbox(bw + .06, .02, .03, M.led, bx, U + 1.1, -4.97);
    registerInteraction('wash', XU(bx, -4.73, 0), bw, 1.04, .5); }
  lbox(CX - .14 - LX0, .006, -3.46 - (-4.94), M.whiteMarble, (LX0 + CX - .14) / 2, U + .013, (-4.94 + -3.46) / 2); // p459: tiles for the whole WC
  meetingTable(XU(-11.9, -1.2), 2.8, 1.2, 1.8, .4, 3, .9, .85); /* p283 (martin): back in the open space between the lounge and the private WC */
  tvUnit(XU(-12.3, WZ + .3, 0), 2.4); // p459 (martin): big TV on the slat wall above a floating cabinet (was by the window)
  rug(XU(-12.3, 2.6), 3.4, 2.6); sofa(XU(-12.2, 4.3, PI), 2.4, M.leather); sofa(XU(-14.3, 2.6, PI / 2), 1.7, M.leather); armchair(XU(-13.6, .95, .68), M.leather); /* p289 (martin): single sofa out of the door way, in the corner by the long sofa, facing the coffee table */ coffeeTable(XU(-12.3, 2.6), false);
  workstation(XU(-12.6, 8.35, -PI / 2), 'Managing Director', { exec: true, lamp: true, two: true, w: 2.0 }); for (const sz of [-.45, .45]) guestChair(XU(-11.2, 8.35 + sz, -PI / 2), M.leather); credenza(XU(-14.75, 8.35, PI / 2), 1.8);
  sofa(XU(-5.8, -9.4, 0), 2.4, M.fabric); coffeeTable(XU(-5.8, -8.4), false); lplate('Executive floor', -5.8, U + 2.0, LZ0 + .02, 0, 1.6);
  doorPlate('Exclusive meeting', loftDoor([-3.5, OF], [2.5, OF], U, LHT, .2), 0, 1.3); lglass([-3.5, LZ0], [-3.5, OF], U, LHT, 1.53); lglass([2.5, LZ0], [2.5, OF], U, LHT, 1.53);
  meetingTable(XU(-.5, -7.6), 4.0, 1.4, 2.6, .5, 4, 1, 1.0); tvUnit(XU(-.5, -9.6), 2.4);
  const OW = 12.5 / 3; [['Finance Manager', 2.5], ['Project Manager', 2.5 + OW], ['MEP Manager', 2.5 + 2 * OW]].map(([n, x]) => [ROOMS.find((r) => (r.lv || 0) === 1 && !r.hide && Math.abs(r.x0 - x) < .05 && r.z0 === -10)?.name || n, x]).forEach(([n, x], i) => { // p401: plate follows a swapped room
    const door = loftDoor([x, OF], [x + OW, OF], U, LHT, .25); if (i < 2) lglass([x + OW, LZ0], [x + OW, OF], U, LHT, 1.53);
    workstation(XU(x + OW / 2, -8.2, PI), n, { exec: true, lamp: true, two: i === 2 }); for (const sx of [-.45, .45]) guestChair(XU(x + OW / 2 + sx, -6.9, PI), M.leather); credenza(XU(x + OW / 2, -9.7, PI), 1.6);
    doorPlate(n, door, 0, 1.3); });
}


// ---------------------------------------------------------------- p416 (martin): MY HOME = 3-floor modern house
// Built from martin's photo + floor plans (30 x 50 ft plot, road in front). Super Admin only, never shared live.
// Walk out of the office's right-side EXIT, along the path to the road, in by the small gate.
// Ground: open space (lawn), drawing room, parking + car, lobby with main door, stairs and a lift, living cum dining,
// puja corner, kitchen, wash area, and the BOTS' bedroom (2 double-deck beds: Rina/Sami, Rafi/Ana) with dressing
// room + attached bathroom. 1st floor: martin's master bedroom at the front (dressing, toilet, balcony over the road),
// family lounge (open to the skylight), store, back guest bedroom. 2nd floor: hall, guest bedroom, open terrace garden
// with pergola. Doors open when you walk up, curtains open / close (Home menu), lift and two stair flights work.
// Plan coordinates are FEET (fx 0..30 left->right, fy 0 = road .. 50 = back); HP() turns them into world metres.
const HOX = 44, HOZ = -2; // house centre in world metres: right of the office, past the lawn
const HK = .381; // metres per plan foot (the plan scaled up 1.25x so the furniture fits)
const homeDoors = [], homeCurtains = [], homeGroups = {}, homeBeds = {};
let homeCurtainsClosed = false, homeBroken = false, homeLiftY = 0, homeLiftCab = null;
try { homeCurtainsClosed = localStorage.getItem('iba-home-curtains') === 'closed'; } catch (_) {}
const HOME_YARD = { x0: -27, x1: 73, z0: -38, z1: 21.5 }; // where you can walk outside (world)
const HFY = [0, LMZ, LHT + .22]; // floor levels of the house (same as the office's Ground / Mezzanine / Rooftop stops)
const HOME_LANES = [{ fx: 26.25, from: 0, to: 1 }, { fx: 28.75, from: 1, to: 2 }]; // stair flights, both rise toward the back (fy 19 -> 34)
const HOME_LIFT = { x0: 20, x1: 24, y0: 28, y1: 32 };
const HPF0 = -12, HPB = 80, HBX0 = -10, HBX1 = 40, HLX1 = 76; // p422: the whole lot fx -10..76 (fenced), back yard from fy 47 // p420 (martin): plot front / back line in feet (bigger front yard + back yard with pool and garden)
const HROAD = HOZ + (25 - HPF0) * HK; // z of the plot's front wall; the road runs just outside it
const HOME_CAR_SPOTS = { home: { x: HOX + 9.8 * HK, z: HOZ + 16.8 * HK }, office: { x: LX1 + 7, z: HROAD + 2.15 - 2.9 } }; // car centres, nose to the road
// p418 (martin): you always start in the office, so the car starts in the office bay (you drove to work); drive it home from there
let homeCarAt = 'office', homeCarHit = null, homeCarG = null, homeCarObs = null, homeCarGate = null, homeCarRy = 0, homeGateOpen = 0;
function HP(fx, fy) { return [HOX + (fx - 15) * HK, HOZ + (25 - fy) * HK]; }
function HPF(x, z) { return [(x - HOX) / HK + 15, 25 - (z - HOZ) / HK]; }
function inHomeBox(b, x, z, pad = 0) { return x >= b.x0 - pad && x <= b.x1 + pad && z >= b.z0 - pad && z <= b.z1 + pad; }
function inFt(r, fx, fy, pad = 0) { return fx > r[0] - pad && fx < r[2] + pad && fy > r[1] - pad && fy < r[3] + pad; }
function homeArea(p) { if (!p || !loftOwner()) return false; const [fx, fy] = HPF(p.x, p.z); return fx > HBX0 - 4 && fx < HLX1 + 4 && fy > HPF0 - 4 && fy < HPB + 3; }
function homeOutside(x, z) { return x < LX0 - .05 || x > LX1 + .05 || z < LZ0 - .05 || z > LZ1 + .05; }
// outside the office: owner only. Ground = the yard (walls decide the rest); upper floors = the house's own floor area
function homeCanWalk(x, z, floor) {
  if (!loftOwner()) return false;
  if (floor === -1) { const [fx, fy] = HPF(x, z); return inFt([0, 17, 30, 47], fx, fy, -.7) && !inFt([HOME_LIFT.x0, HOME_LIFT.y0, HOME_LIFT.x1, HOME_LIFT.y1], fx, fy, .6); } // p422: basement game room
  if (floor === 0) return inHomeBox(HOME_YARD, x, z) && !inFt([HOME_LIFT.x0, HOME_LIFT.y0, HOME_LIFT.x1, HOME_LIFT.y1], ...HPF(x, z), .6);
  const [fx, fy] = HPF(x, z), pad = .8;
  if (!inFt([0, floor === 1 ? -4 : 0, 30, 50], fx, fy, -.6) || inFt([HOME_LIFT.x0, HOME_LIFT.y0, HOME_LIFT.x1, HOME_LIFT.y1], fx, fy, pad)) return false;
  if (floor === 1) return !inFt([25, 19, 27.5, 33.6], fx, fy) && !inFt([27.5, 19, 30, 34], fx, fy, .3); // stair hole (rails on its sides) + under the flight to the 2nd floor
  if (floor === 2) return !inFt([27.5, 20, 30, 33.6], fx, fy) ; // stair hole (p420: no more floor void, martin)
  return false;
}
const HXF = (fx, fy, fl = 0, ry = 0) => { const [x, z] = HP(fx, fy); return new Xf().at(x, HFY[fl], z, ry); };
// furniture against a wall of a room (feet rect [x0,y0,x1,y1]); t = 0..1 along the wall, d = metres off the wall, facing in
function onWall(fl, r, wall, t, d) {
  const [x0, y0, x1, y1] = r, off = d / HK;
  if (wall === 'N') return HXF(x0 + t * (x1 - x0), y1 - off, fl, 0);
  if (wall === 'S') return HXF(x0 + t * (x1 - x0), y0 + off, fl, PI);
  if (wall === 'W') return HXF(x0 + off, y0 + t * (y1 - y0), fl, PI / 2);
  return HXF(x1 - off, y0 + t * (y1 - y0), fl, -PI / 2);
}
// one straight wall between two plan points (feet, axis aligned) on a floor, with doors / openings / windows (at = feet)
// every solid piece at floor level blocks walking
function homeWall(f0, f1, fl, mat, o = {}) {
  const th = o.th || .14, y0 = HFY[fl], h = o.h || (fl === 2 ? 3.1 : HFY[fl + 1] - HFY[fl] - .3), level = fl;
  const alongX = Math.abs(f1[0] - f0[0]) > Math.abs(f1[1] - f0[1]);
  const A = HP(...f0), B = HP(...f1);
  const lo = alongX ? Math.min(A[0], B[0]) : Math.min(A[1], B[1]), hi = alongX ? Math.max(A[0], B[0]) : Math.max(A[1], B[1]), c = alongX ? A[1] : A[0];
  const W = (u) => alongX ? [u, c] : [c, u];
  const piece = (u0, u1, yy, hh, m = mat, block = yy === y0) => {
    if (u1 - u0 < .01 || hh < .01) return;
    const [x0, z0] = W(u0), [x1, z1] = W(u1);
    XY((x0 + x1) / 2, yy, (z0 + z1) / 2, alongX ? 0 : PI / 2).box(u1 - u0, hh, th, m);
    if (block && !o.noBlock) loftWalls.push({ a: [x0, z0], b: [x1, z1], level });
  };
  const ops = (o.doors || []).map((d) => ({ ...d, u: alongX ? HP(d.at, 0)[0] : HP(0, d.at)[1] })).sort((p, q) => p.u - q.u);
  let u = lo;
  for (const d of ops) { piece(u, d.u - d.w / 2, y0, h); u = d.u + d.w / 2; }
  piece(u, hi, y0, h);
  for (const d of ops) {
    const a = d.u - d.w / 2, b = d.u + d.w / 2;
    if (d.win) { // window: wall under the sill (blocks walking) and over the head, clear glass in a black frame
      const sill = d.sill ?? .9, top = d.top ?? 2.3;
      piece(a, b, y0, sill); piece(a, b, y0 + top, h - top, mat, false);
      const [x, z] = W(d.u), f = XY(x, y0 + sill, z, alongX ? 0 : PI / 2);
      f.box(d.w, top - sill, .02, M.glass); f.box(d.w, .05, th + .02, M.loftBlack, 0, 0, 0); f.box(d.w, .05, th + .02, M.loftBlack, 0, top - sill - .05, 0);
      for (const s of [-1, 1]) f.box(.05, top - sill, th + .02, M.loftBlack, s * (d.w / 2 - .025), 0, 0);
      if (d.w > 1.6) f.box(.04, top - sill, th, M.loftBlack, 0, 0, 0);
      if (o.cur) { const [ax, az] = W(d.u - d.w / 2 - .18), [bx, bz] = W(d.u + d.w / 2 + .18); homeCurtain([ax, az], [bx, bz], y0 + .05, Math.min(h - .1, top + .25), o.cur, th / 2 + .035); } // p420: every window gets curtains
      continue;
    }
    const dh = d.h || 2.15; piece(a, b, y0 + dh, h - dh, mat, false);
    if (d.open) continue; // an open archway / sliding door left open
    homeDoor(W(d.u), d.w, dh, y0, alongX, th, d.mat, false, true);
  }
}
function homeSlate() {
  if (M.homeSlate) return M.homeSlate;
  let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const c = cnv(512, 512, (g, w, h) => { g.fillStyle = '#2a2c2e'; g.fillRect(0, 0, w, h); let y = 0; while (y < h) { const rh = 10 + r() * 22; let x = -r() * 60; while (x < w) { const rw = 40 + r() * 110, v = 30 + r() * 40 | 0; g.fillStyle = `rgb(${v},${v + 2},${v + 4})`; g.fillRect(x + 2, y + 2, rw - 3, rh - 3); x += rw; } y += rh; } });
  M.homeSlate = std({ map: tex(c, .5), roughness: .9 }); worldUV.add(M.homeSlate);
  M.homeCeil = std({ map: M.oakFloor.map, color: 0xd9a77a, roughness: .7, emissive: 0x4a2a10, emissiveIntensity: .25 }); worldUV.add(M.homeCeil);
  M.homeWater = new THREE.MeshPhysicalMaterial({ color: 0x0b1714, roughness: .03, clearcoat: 1, envMapIntensity: .6 });
  M.homeRock = std({ color: 0x5b5f62, roughness: .95, flatShading: true });
  M.homeLily = std({ color: 0x5f8f3e, roughness: .7, side: THREE.DoubleSide });
  M.homeLinen = std({ color: 0xf1ede6, roughness: 1 });
  M.homeCurtain = std({ color: 0xd8cdb9, roughness: 1, side: THREE.DoubleSide }); // linen drapes
  M.homeCurtainTie = std({ color: 0x8a6a45, roughness: .8 });
  M.homeStrip = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffc070, emissiveIntensity: .6 }); // p403: softer
  M.homeDeck = std({ map: M.oakFloor.map, color: 0x9a6a43, roughness: .75 }); worldUV.add(M.homeDeck);
  // p416: townhouse materials (stone feature walls, warm wood front, road, flowers)
  M.homeStone = std({ map: M.homeSlate.map, color: 0xc9b9a2, roughness: .9 });
  M.homeWood = std({ map: M.oakFloor.map, color: 0xa8673c, roughness: .6 }); worldUV.add(M.homeWood);
  M.asphalt = std({ color: 0x2b2d30, roughness: .95 });
  M.homeFlower = std({ color: 0xe86a8a, roughness: .8 });
  return M.homeSlate;
}
function homeBed(xf, w, color, pillows = 2) {
  const duvet = std({ color, roughness: 1 });
  loftObstacle(xf.at(0, 0, .1), w + .1, 2.2);
  xf.box(w + .1, .32, 2.15, M.walnut, 0, 0, .05, .02); xf.box(w, .25, 2.0, M.homeLinen, 0, .32, .06, .03);
  xf.box(w + .04, .07, 1.4, duvet, 0, .57, .38, .02); xf.box(w + .04, .26, .08, duvet, 0, .33, 1.05);
  xf.box(w + .3, 1.15, .12, M.fabric, 0, .1, -1.02, .03);
  for (let i = 0; i < pillows; i++) xf.box(.55, .16, .34, M.homeLinen, -w / 2 + (i + .5) * w / pillows, .57, -.72, .05);
}
function homeNight(xf) { xf.box(.48, .5, .42, M.walnut, 0, 0, 0, .01); xf.box(.05, .32, .05, M.metalDark, 0, .5, 0); xf.box(.24, .2, .24, M.homeStrip, 0, .82, 0); }
function homeWardrobe(xf, w) { loftObstacle(xf, w, .6); xf.box(w, 2.25, .6, M.white, 0, 0, 0, .01); for (let i = 1; i < Math.round(w / .6); i++) xf.box(.01, 2.1, .01, M.wallCap, -w / 2 + i * w / Math.round(w / .6), .08, .305); }
function homeDesk(xf) { loftObstacle(xf, 1.3, .7); xf.box(1.3, .04, .65, M.walnut, 0, .73, 0); for (const s of [-1, 1]) xf.box(.04, .73, .6, M.metalDark, s * .6, 0, 0); const screen = xf.at(0, 0, -.2); captureDeskMonitor(screen, () => { screen.box(.55, .34, .03, M.tv, 0, .8, 0); }); officeChair(xf.at(0, 0, .55, PI)); }
const CUR_NU = 28, CUR_NV = 14;
function homeCurtain(a, b, y0, h, side, inset = 0) { // world points on a wall; drapes hang inset metres in front of it (side = +1 toward +z / +x)
  const alongX = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]), grp = new THREE.Group(); let L;
  if (alongX) { L = Math.abs(b[0] - a[0]); grp.position.set(Math.min(a[0], b[0]), y0, a[1] + side * inset); }
  else { L = Math.abs(b[1] - a[1]); grp.position.set(a[0] + side * inset, y0, Math.min(a[1], b[1])); grp.rotation.y = -PI / 2; side = -side; } // p420: side walls too
  const half = L / 2 - .02; scene.add(grp);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(.016, .016, L + .2, 10), M.metalDark); rod.rotation.z = PI / 2; rod.position.set(L / 2, h + .04, 0); grp.add(rod);
  for (const x of [-.1, L + .1]) { const f = new THREE.Mesh(new THREE.SphereGeometry(.035, 12, 8), M.metalDark); f.position.set(x, h + .04, 0); grp.add(f); }
  const panels = [];
  for (const dir of [1, -1]) { // dir 1 = left panel (hangs from the left end), -1 = right panel
    const geo = new THREE.PlaneGeometry(1, 1, CUR_NU, CUR_NV);
    const mesh = new THREE.Mesh(geo, M.homeCurtain); mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.position.x = dir > 0 ? 0 : L; grp.add(mesh);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(.07, .012, 6, 16), M.homeCurtainTie); tie.rotation.x = PI / 2; grp.add(tie);
    panels.push({ mesh, geo, dir, tie });
  }
  const c = { g: grp, panels, half, h, side, k: homeCurtainsClosed ? 0 : 1, drawn: -1, up: y0 >= LMZ - .05 };
  homeCurtainShape(c); homeCurtains.push(c);
}
function homeCurtainShape(c) {
  const t = THREE.MathUtils.smoothstep(c.k, 0, 1), { half, h, side } = c, tieY = h * .4;
  const folds = Math.max(4, Math.round(half / .16));
  for (const p of c.panels) {
    const pos = p.geo.attributes.position;
    for (let j = 0; j <= CUR_NV; j++) {
      const y = h - j / CUR_NV * (h - .03); // row 0 = top
      // open width: full at the top, pinched at the tie, flared hem
      const wOpen = y > tieY ? THREE.MathUtils.lerp(.15, .46, Math.pow((y - tieY) / (h - tieY), .75)) : THREE.MathUtils.lerp(.15, .58, Math.pow((tieY - y) / tieY, 1.3));
      const w = THREE.MathUtils.lerp(half, wOpen, t);
      const amp = THREE.MathUtils.lerp(.035, .05 + .04 * Math.min(1, Math.abs(y - tieY) / .6), t);
      for (let i = 0; i <= CUR_NU; i++) {
        const u = i / CUR_NU, k = j * (CUR_NU + 1) + i;
        pos.setXYZ(k, p.dir * u * w, y, side * (.06 + amp * (.5 + .5 * Math.sin(u * folds * TAU))));
      }
    }
    pos.needsUpdate = true; p.geo.computeVertexNormals(); p.geo.computeBoundingSphere();
    p.tie.visible = t > .6; p.tie.position.set(p.mesh.position.x + p.dir * .07, tieY, side * .08);
  }
  c.drawn = c.k;
}
function homeLamp(x, y, z, k, d = 8) { const l = new THREE.PointLight(0xffc88a, 0, d, 1.6); l.position.set(x, y, z); scene.add(l); roomLamps.push({ l, k }); }
// a door leaf that swings open when you walk up to it (world position on the wall line)
function homeDoor([x, z], w, dh, y0, alongX, th, mat = M.walnut) {
  const ry = alongX ? 0 : PI / 2, f = XY(x, y0, z, ry);
  for (const s of [-1, 1]) f.box(.06, dh, th + .04, M.loftBlack, s * (w / 2 - .03), 0, 0);
  f.box(w, .06, th + .04, M.loftBlack, 0, dh - .06, 0);
  const lw = w - .1, hinge = f.world(-lw / 2, 0, 0);
  const leaf = intoGroup(() => { const g = XY(x, y0, z, ry); g.box(lw, dh - .08, .045, mat, 0, .01, 0); g.box(.03, .03, .16, M.chrome, lw / 2 - .12, 1.0, 0); g.box(.02, .3, .03, M.chrome, lw / 2 - .12, .87, .08); g.box(.02, .3, .03, M.chrome, lw / 2 - .12, .87, -.08); });
  leaf.children.forEach((c) => c.position.sub(hinge)); leaf.position.copy(hinge);
  homeDoors.push({ leaf, x, z, y: y0, open: 0 });
}
// floor slab (feet rects minus holes), white edge, finish on top
function homeSlab(fl, rects, holes, top = M.marble, under = M.white, th = .3) {
  const xs = new Set(), ys = new Set();
  for (const r of [...rects, ...holes]) { xs.add(r[0]); xs.add(r[2]); ys.add(r[1]); ys.add(r[3]); }
  const X1 = [...xs].sort((a, b) => a - b), Y1 = [...ys].sort((a, b) => a - b), y = fl === 'roof' ? HFY[2] + 3.1 + th : HFY[fl];
  for (let i = 0; i < X1.length - 1; i++) for (let j = 0; j < Y1.length - 1; j++) {
    const cx = (X1[i] + X1[i + 1]) / 2, cy = (Y1[j] + Y1[j + 1]) / 2;
    if (!rects.some((r) => inFt(r, cx, cy)) || holes.some((r) => inFt(r, cx, cy))) continue;
    const [x, z] = HP(cx, cy), w = (X1[i + 1] - X1[i]) * HK, d = (Y1[j + 1] - Y1[j]) * HK;
    lbox(w, th, d, under, x, y - th, z); if (top) lbox(w, .012, d, top, x, y, z);
  }
}
function homeRail(f0, f1, fl, mat = M.glass) { const a = HP(...f0), b = HP(...f1), y = HFY[fl]; prism(segPoly(a, b, .03), y, y + 1.05, mat, mat); prism(segPoly(a, b, .06), y + 1.05, y + 1.1, M.loftBlack, M.loftBlack); loftWalls.push({ a, b, level: fl }); }
function homeStairFlight({ fx, from, to }) {
  const y0 = HFY[from], y1 = HFY[to], n = 20;
  for (let i = 0; i < n; i++) { const [x, z] = HP(fx, 19 + (i + .5) * 15 / n); lbox(.95, .06, 15 * HK / n + .02, M.walnut, x, y0 + (i + 1) * (y1 - y0) / n - .06, z); }
  const [x, za] = HP(fx, 19), [, zb] = HP(fx, 34), len = Math.hypot(za - zb, y1 - y0), ang = Math.atan2(y1 - y0, za - zb);
  new Xf().at(x, (y0 + y1) / 2 - .12, (za + zb) / 2).rot(ang, 0, 0).box(.9, .12, len, M.white);
}
function homePlant(xf, h = 1.0) { plant(xf, .9 * h + .2, M.potWhite, .2); } // p465 (martin: house plants looked like Minecraft): the same leafy plant as the office
function homeBunk(fl, r, t, names, col) { // double-deck bed against the N (back) wall; head at the wall
  const xf = onWall(fl, r, 'N', t, 1.08); loftObstacle(xf.at(0, 0, .05), 1.12, 2.2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) xf.box(.06, 1.95, .06, M.walnut, sx * .52, 0, sz * 1.02);
  for (const [k, y] of [[0, .3], [1, 1.45]]) {
    xf.box(1.08, .08, 2.08, M.walnut, 0, y, 0); xf.box(1.0, .16, 1.98, M.homeLinen, 0, y + .08, 0);
    xf.box(1.02, .05, 1.35, std({ color: col[k], roughness: 1 }), 0, y + .24, .3); xf.box(.55, .12, .32, M.homeLinen, 0, y + .24, -.75);
    const w = xf.world(0, 0, .85); homeBeds[names[k]] = { x: w.x, z: w.z, y: HFY[fl] + y + .36, ry: xf.ry || 0 };
  }
  xf.box(1.08, .2, .05, M.walnut, 0, 1.75, 1.0); xf.box(1.08, .2, .05, M.walnut, 0, 1.75, -1.0); // upper guard rails
  for (let i = 0; i < 5; i++) xf.box(.05, .03, .3, M.metalDark, .56, .3 + i * .3, .75); xf.box(.03, 1.6, .03, M.metalDark, .56, .2, .62); xf.box(.03, 1.6, .03, M.metalDark, .56, .2, .88);
}
function homeBathFix(fl, r, wall, tub = false) { // vanity + mirror, WC, shower (or tub) along one wall of a bathroom
  const v = onWall(fl, r, wall, .25, .25); v.box(.9, .85, .45, M.walnut, 0, 0, 0, .01); v.box(.95, .04, .5, M.marble, 0, .85, 0); v.box(.6, .75, .02, M.chrome, 0, 1.2, -.23);
  const wc = onWall(fl, r, wall, .55, .35); wc.box(.4, .42, .6, M.white, 0, 0, 0, .1); wc.box(.42, .5, .16, M.white, 0, 0, -.28, .04);
  const s = onWall(fl, r, wall, .85, tub ? .42 : .5);
  if (tub) { loftObstacle(s, .8, 1.6); s.box(.8, .55, 1.6, M.white, 0, 0, 0, .1); } else { s.box(.9, .03, .9, M.white, 0, 0, 0); s.box(.02, 2.0, .9, M.glass, -.46, 0, 0); s.box(.04, .04, .3, M.chrome, 0, 1.9, -.3); }
}
function homeCar(xf) { // p421 (martin): a low red Italian-style sports car (no badges), nose to +z
  const red = new THREE.MeshPhysicalMaterial({ color: 0xc1100c, roughness: .22, metalness: .55, clearcoat: 1, clearcoatRoughness: .05 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b0f14, roughness: .05, metalness: .3, clearcoat: 1, transparent: true, opacity: .85 });
  const black = std({ color: 0x0d0d0f, roughness: .5 }), rimM = std({ color: 0xcfd2d6, roughness: .25, metalness: .9 });
  const side = (pts, width, mat, y = 0, bevel = .06) => { // a side profile (z, y) extruded across the car's width
    const s = new THREE.Shape(); pts.forEach(([z, yy], k) => s[k ? 'lineTo' : 'moveTo'](z, yy));
    const g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * .8, bevelSegments: 3, curveSegments: 6 });
    g.translate(0, y, -(width - 2 * bevel) / 2); g.rotateY(-PI / 2); xf.geo(g, mat);
  };
  side([[-2.22, .2], [-2.26, .5], [-2.18, .74], [-1.3, .8], [.95, .78], [1.9, .6], [2.24, .44], [2.22, .2]], 1.95, red); // low body
  side([[-1.32, .76], [-.75, 1.04], [.05, 1.08], [.98, .76]], 1.66, glass, 0, .08); // the cabin: tinted glass all round
  side([[-.62, 1.06], [-.55, 1.12], [.05, 1.15], [.12, 1.1]], 1.42, red, 0, .04); // red roof panel
  xf.box(1.98, .1, 4.2, black, 0, .12, 0); // sill / undertray
  for (const s of [-1, 1]) { xf.box(.04, .16, .55, black, s * .98, .45, -.35); xf.box(.12, .05, .14, black, s * .96, .88, .55); } // side intakes + mirrors
  xf.box(1.5, .06, .3, black, 0, .82, -2.1); for (const s of [-.62, .62]) xf.box(.05, .12, .05, black, s, .72, -2.1); // rear wing
  for (const s of [-.62, .62]) { xf.box(.42, .06, .04, M.homeStrip, s, .5, 2.22); xf.cyl(.07, .07, .03, std({ color: 0xc0100c, emissive: 0x800000, emissiveIntensity: 1 }), s, .62, -2.25, 16); }
  for (const s of [-.25, .25]) xf.at(s, .3, -2.27).rot(PI / 2, 0, 0).cyl(.05, .05, .08, M.chrome, 0, 0, 0, 12); // exhausts
  for (const sx of [-1, 1]) for (const sz of [-1.38, 1.4]) {
    const w = xf.at(sx * .9, .34, sz).rot(0, 0, PI / 2);
    w.cyl(.34, .34, .26, black, 0, -.13, 0, 28); w.cyl(.24, .24, .02, rimM, 0, sx > 0 ? -.15 : .13, 0, 24);
    for (let k = 0; k < 5; k++) w.at(0, sx > 0 ? -.165 : .145, 0).rot(0, k * TAU / 5, 0).box(.04, .02, .4, rimM);
    w.box(.1, .03, .12, std({ color: 0xf2c200 }), .12, sx > 0 ? -.12 : .09, .1); // brake caliper
  }
}
function homeGate(f0, f1, h, slide = false) { // black slatted gate / screen (blocks walking)
  const a = HP(...f0), b = HP(...f1), alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const f = XY((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, alongX ? 0 : PI / 2); const n = Math.floor(L / .12);
  for (let i = 0; i <= n; i++) f.box(.05, h, .05, M.loftBlack, -L / 2 + i * L / n, 0, 0);
  f.box(L, .06, .08, M.loftBlack, 0, .1, 0); f.box(L, .06, .08, M.loftBlack, 0, h - .06, 0);
  loftWalls.push({ a, b, level: 0 });
}
function homeSlats(f0, f1, y0, h) { const a = HP(...f0), b = HP(...f1), L = Math.hypot(b[0] - a[0], b[1] - a[1]), f = XY((a[0] + b[0]) / 2, y0, (a[1] + b[1]) / 2, 0), n = Math.floor(L / .16); for (let i = 0; i <= n; i++) f.box(.06, h, .12, M.loftBlack, -L / 2 + i * L / n, 0, 0); }
// ---------------------------------------------------------------- p430 (martin): BUILD HOUSE - move, turn, remove and add the house furniture
// Every piece of furniture in the house is its own group (the furniture helpers are wrapped while the floors are drawn).
// A piece moves with its walk blockers, its seats, its TV screen and its bed spots. Layout: system_settings/office_home_v1 + this PC.
const HOME_LAYOUT_PATH = 'system_settings/office_home_v1', HOME_LAYOUT_KEY = 'iba-office-home-v1';
let furnitureBuildView = null;
const homePieces = new Map(); let homeBuildFl = null, homePieceDepth = 0, homePieceSeq = {};
// p436 (martin): the realistic 3D models (the ones the office uses) in the Add list of Build office AND Build house
const REAL3D_CATALOG = {
  sofaSand: { label: '★ Sofa, sand (3D model)', build: (xf) => {
    const size = drawLoftModel('sand-sofa', xf, 3.15, .85, 1.2, PI, 'width'); // p443: 3.15 m long, back 85 cm (p442 made it 2.2 m and 57 cm = too low)
    if (!size) return sofa(xf, 2.2, M.fabricWarm);
    loftObstacle(xf, size.x, size.z);
    registerInteraction('seat', xf, size.x, size.y, size.z);
  } },
  lsofaBlue: { label: '★ L-sofa, blue (3D model)', build: (xf) => {
    const size = drawLoftModel('blue-sofa', xf, 3, .85, 1.48, -3 * PI / 4, true);
    if (!size) return lSofa(xf, 3, 1.48, M.fabricBlue);
    const seatDepth = Math.min(size.z, .9);
    const back = xf.at(0, 0, (seatDepth - size.z) / 2);
    loftObstacle(back, size.x, seatDepth);
    if (size.z > seatDepth) loftObstacle(xf.at(size.x / 2 - .45, 0, seatDepth / 2), .9, size.z - seatDepth);
    registerInteraction('seat', back.at(-.35, 0, 0), size.x - .7, size.y, seatDepth);
  } },
  chairVisitor: { label: '★ Visitor chair (3D model)', build: (xf) => { guestChair(xf, M.leather, true); loftObstacle(xf, .55, .55); } },
  chairGrey: { label: '★ Office chair, grey (3D model)', build: (xf) => officeChair(xf, false, 'grey-chair', true) },
  chairExec: { label: '★ Brown Executive Office Chair', build: (xf) => officeChair(xf, true, 'executive-chair', true) },
  workstation: { label: '★ Workstation: desk, PC + chair (3D model)', build: (xf) => workstation(xf, null, { w: 1.5 }) },
  workstationExec: { label: '★ Manager desk: 2 screens + lamp (3D model)', build: (xf) => workstation(xf, null, { exec: true, lamp: true, two: true }) },
  deskDirector: { label: '★ Director desk (3D model)', build: (xf) => desk(xf, 2.0, .85, true, 'director-desk', true) },
  deskStanding: { label: '★ Standing desk (3D model)', build: (xf) => desk(xf, 1.6, .75, false, 'adjustable-desk', true) },
  deskCubicle: { label: 'Cubicle L-desk (bare)', build: (xf) => cubicleDesk(xf) }
};
const downloadedFurnitureLoads = new Map();
function drawDownloadedFurniture(xf, name, { meters, axis = 'y', yaw = 0, nodeName, omit, rug }, onSize) {
  const holder = new THREE.Group();
  holder.matrixAutoUpdate = false;
  holder.matrix.copy(xf.m);
  scene.add(holder);

  if (!downloadedFurnitureLoads.has(name)) {
    const load = new GLTFLoader().loadAsync(furnitureFile('downloaded/' + name))
      .catch((error) => { downloadedFurnitureLoads.delete(name); throw error; });
    downloadedFurnitureLoads.set(name, load);
  }
  holder.userData.furnitureReady = downloadedFurnitureLoads.get(name).then(({ scene: source }) => {
    const selected = nodeName ? source.getObjectByName(nodeName) : source;
    if (!selected) throw new Error('Furniture model part missing: ' + nodeName);
    const model = selected.clone(true);
    if (nodeName) model.position.set(0, 0, 0);
    if (omit) model.getObjectByName(omit)?.removeFromParent();
    const oriented = new THREE.Group();
    oriented.rotation.y = yaw;
    oriented.add(model);
    const bounds = new THREE.Box3().setFromObject(oriented, true);
    const dimensions = bounds.getSize(new THREE.Vector3());
    if (dimensions.x <= 0 || dimensions.z <= 0 || dimensions[axis] <= 0) throw new Error('Furniture model has no usable dimensions: ' + name);
    const scale = meters / dimensions[axis];
    const center = bounds.getCenter(new THREE.Vector3());
    const size = dimensions.multiplyScalar(scale);
    const fitted = new THREE.Group();
    fitted.scale.setScalar(scale);
    fitted.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    // p443 (martin: carpets had issues): a rug is 0-6 mm thin and sat at floor level, under the loft's tile / carpet top (1.9 cm),
    // so it was hidden or flickered. It now lies just on top of the floor and always draws over it.
    if (rug) fitted.position.y += LOFT ? .021 : .004;
    model.traverse((object) => {
      if (object.isMesh) { object.castShadow = size.y > .03; object.receiveShadow = true;
        if (rug) { object.material = object.material.clone(); object.material.polygonOffset = true; object.material.polygonOffsetFactor = -2; object.material.polygonOffsetUnits = -2; } }
    });
    fitted.add(oriented);
    onSize?.(size);
    holder.add(fitted);
    holder.updateWorldMatrix(true, true);
    try { reseatAfterLoad(); } catch (_) {} // p443: seats near it are measured on the real model
    return true;
  }).catch((error) => { console.warn('Furniture import could not load:', name, error); return false; });
  return holder;
}
function downloadedPiece(label, file, fit, surface) {
  return { label, imported: true, surface, build: (xf) => {
    // Register the blocker synchronously so moving or removing the piece also moves or removes it.
    const blocker = fit.rug ? null : loftObstacle(xf, 0, 0);
    // Capture the seat with the piece before its GLB loads so saved and new chairs use the same interaction.
    if (fit.seat) registerInteraction('seat', xf, ...fit.seat, true);
    drawDownloadedFurniture(xf, file, fit, (size) => {
      if (blocker) { blocker.w = size.x / 2 + .13; blocker.d = size.z / 2 + .13; }
      if (surface) { surface.w = size.x; surface.d = size.z; }
    });
  } };
}
const DOWNLOADED_FURNITURE = {
  importedBeanbag: downloadedPiece('Velvet bean bag', 'beanbag', { axis: 'x', meters: .9 }),
  importedEllite: downloadedPiece('Ellite chair', 'ellite-chair', { meters: .78, seat: [.79, .78, .76] }),
  importedSofa: downloadedPiece('L-shaped sofa', 'l-shaped-sofa', { axis: 'x', meters: 2.75 }),
  importedManagerDesk: downloadedPiece('Manager desk', 'manager-desk',
    { meters: .765, yaw: PI / 2 }, { w: 1.45, d: .69, height: .765 }),
  importedMesh: downloadedPiece('Mesh input model', 'mesh-input', { meters: .9 }),
  importedBlackChair: downloadedPiece('Normal Black Chair', 'black-chair', { meters: 1.02, seat: [.68, 1.02, .69] }),
  importedRattan: downloadedPiece('Rattan chair', 'rattan-chair', { meters: .85, seat: [.54, .85, .58] }),
  importedTable: downloadedPiece('Table with drawers', 'table', { meters: .75 }),
  importedTv: downloadedPiece('TV', 'tv', { axis: 'x', meters: 1.15, yaw: PI / 2 }),
  importedWhiteChair: downloadedPiece('White C chair', 'white-c-chair', { meters: .92, seat: [.54, .92, .73] }),
  importedCarpet: downloadedPiece('Persian carpet', 'karpet', { axis: 'x', meters: 2, rug: true }),
  ...Object.fromEntries(['rug_01', 'rug_02', 'rug_03', 'rug_04', 'round_rug_01', 'round_rug_02', 'round_rug_03'].map((nodeName, i) => {
    const round = i >= 4;
    return ['importedRug' + (i + 1), downloadedPiece(
      round ? 'Round rug ' + (i - 3) : 'Rug ' + (i + 1), 'rug-set',
      { axis: 'x', meters: round ? 1.65 : 2, nodeName, rug: true }
    )];
  }))
};
const DESK_ACCESSORIES = {
  desktopMonitor: { label: 'Desk monitor', margin: .18, build: (xf) => monitor(xf.at(0, -.765, 0)) },
  importedMonitor: { label: 'Downloaded monitor', imported: true, margin: .2, build: (xf) => {
    captureDeskMonitor(xf, () => drawDownloadedFurniture(xf, 'monitor', { axis: 'x', meters: .52, omit: 'Plane001' }));
  } },
  desktopPC: { label: 'Desktop PC', margin: .16, build: (xf) => xf.box(.16, .33, .26, M.blackPlastic, 0, 0, 0, .012) },
  desktopKeyboard: { label: 'Keyboard', margin: .23, build: (xf) => xf.box(.42, .018, .14, M.blackPlastic, 0, 0, 0, .004) },
  desktopMouse: { label: 'Mouse', margin: .065, build: (xf) => xf.box(.07, .02, .1, M.blackPlastic, 0, 0, 0, .01) },
  desktopLamp: { label: 'Desk lamp', margin: .09, build: (xf) => drawDeskLamp(xf) }
};
const BARE_DESK = { label: 'Desk (bare)', surface: { w: 1.6, d: .75, height: .765 }, build: (xf) => desk(xf, 1.6, .75) };
const HOME_CATALOG = {
  ...REAL3D_CATALOG,
  ...DOWNLOADED_FURNITURE,
  sofa3: { label: 'Sofa (3 seats)', build: (xf) => sofa(xf, 2.4, M.fabric) },
  sofa2: { label: 'Sofa (2 seats), leather', build: (xf) => sofa(xf, 1.8, M.leather) },
  lsofa: { label: 'L-sofa', build: (xf) => lSofa(xf, 3.0, 1.8, M.fabric, 1) },
  armchair: { label: 'Armchair', build: (xf) => armchair(xf, M.leather) },
  coffee: { label: 'Coffee table, round', build: (xf) => coffeeTable(xf, true, .45) },
  coffeelow: { label: 'Coffee table, low', build: (xf) => coffeeTable(xf, false) },
  tv: { label: 'TV on a cabinet', build: (xf) => homeTv(xf, 1.6) },
  tvbig: { label: 'TV, big', build: (xf) => homeTv(xf, 2.2) },
  bedking: { label: 'Bed, king', build: (xf) => homeBed(xf, 2.0, 0x55606a, 3) },
  bed: { label: 'Bed, double', build: (xf) => homeBed(xf, 1.6, 0xb9aa94, 2) },
  night: { label: 'Nightstand', build: (xf) => homeNight(xf) },
  wardrobe: { label: 'Wardrobe', build: (xf) => homeWardrobe(xf, 1.6) },
  desk: { label: 'Desk', build: (xf) => homeDesk(xf) },
  deskBare: BARE_DESK,
  ...DESK_ACCESSORIES,
  dining: { label: 'Dining table (4 chairs)', build: (t) => { loftObstacle(t, 2.0, 1.0); t.box(2.0, .05, 1.0, M.walnut, 0, .72, 0, .01); for (const s of [-1, 1]) t.box(.08, .72, .8, M.metalDark, s * .9, 0, 0); for (const dx of [-.55, .55]) { officeChair(t.at(dx, 0, -.8, 0)); officeChair(t.at(dx, 0, .8, PI)); } } },
  shelf: { label: 'Shelf', build: (xf) => shelf(xf, 1.4, 2.0, .38) },
  plant: { label: 'Plant', build: (xf) => homePlant(xf, 1.2) },
  plantbig: { label: 'Plant, tall', build: (xf) => homePlant(xf, 1.8) },
  rug: { label: 'Rug, big', build: (xf) => rug(xf, 3.2, 2.4) },
  rugsmall: { label: 'Rug, small', build: (xf) => rug(xf, 2.0, 1.4) }
};
// p436 (martin): every office piece moves now (desks, workstations, cubicle blocks, meeting tables, reception, printer...).
// These types became pieces in p436. A piece drawn INSIDE one of them still counts its number, so the ids p435 saved
// (sofas, guest chairs...) stay the same.
const OFFICE_NEW_TYPES = new Set(['workstation', 'desk', 'officeChair', 'credenza', 'printerBox', 'waterCooler', 'serverRack', 'pantryCounter',
  'roundTable', 'loftBeanbag', 'loftCubeBlock', 'cubePrinter', 'meetingTable', 'receptionDesk', 'irwinDrawerBox', 'deskScreen', 'procScreen', 'whiteboard', 'floorLamp']);
const homePieceStack = []; let homeLastPiece = null;
// p469: pieces added later in the middle of furnishLoft get their own id series (tag), so the saved Build ids of every
// piece after them stay the same; pieces taken away keep their numbers reserved (homePieceReserve)
let homePieceTag = '';
function homePieceReserve(fl, list) { if (homeBuildFl !== 'o') return; for (const [type, n] of list) { const k = 'o' + fl + '-' + type; homePieceSeq[k] = (homePieceSeq[k] || 0) + n; } }
// p437 (martin: "inside the cubicle I can't pick each L table, the whole cubicle was picked"): chairs, cubicle desks,
// the print-area printer and cabinet are pieces of their own (kids) inside a desk, table, cubicle block or reception.
// Moving the parent carries its kids along; a kid can still be moved on its own.
const ORIGINAL_DESK_PROPS = { deskComputer: .2, deskLight: .09, deskPapers: .15, deskKeys: .22, deskMouse: .065 };
const OFFICE_KID_TYPES = new Set([...Object.keys(ORIGINAL_DESK_PROPS), 'deskBin', 'officeChair', 'guestChair', 'cubeDesk', 'cubeCapDesk', 'cubePrinter', 'cubeCabinet']);
const OFFICE_KID_PARENTS = new Set(['workstation', 'meetingTable', 'roundTable', 'loftCubeBlock', 'receptionDesk']);
const homeKidStack = [], homeMonitorStack = [], homeClaimed = new WeakSet(); let homeApplying = false;
function homePiece(type, fn, xf, options) {
  if (homeBuildFl == null) return fn();
  let fl = homeBuildFl, zone = 'home';
  if (homeBuildFl === 'o') { const y = xf?.m?.elements?.[13] ?? 0; if (y < -.25) return fn(); fl = loftLevelOfY(y); zone = 'office'; } // p435: office furniture (the basement has its own Build basement)
  const key = (zone === 'office' ? 'o' : '') + fl + '-' + type + homePieceTag;
  const parentT = homePieceStack[homePieceStack.length - 1];
  const kid = homePieceDepth > 0 && zone === 'office' && OFFICE_KID_TYPES.has(type) && OFFICE_KID_PARENTS.has(parentT);
  if (homePieceDepth > 0 && !kid) { if (zone === 'office' && OFFICE_NEW_TYPES.has(parentT)) homePieceSeq[key] = (homePieceSeq[key] || 0) + 1; return fn(); }
  homePieceSeq[key] = (homePieceSeq[key] || 0) + 1;
  const id = key + '-' + homePieceSeq[key], ret = homePieceMake({ id, type, fl, zone, orig: true }, fn), piece = homePieces.get(id);
  if (piece && kid) { homeKidStack[homeKidStack.length - 1]?.push(piece); return ret; }
  if (piece && xf?.world) {
    piece.o = xf.world();
    homeLastPiece = piece;
    const props = piece.kids.filter((k) => Object.hasOwn(ORIGINAL_DESK_PROPS, k.item.type));
    if (props.length) {
      piece.deskParts = [...props, piece.deskBin].filter(Boolean);
      piece.surface = workstationSurface(options);
      for (const part of piece.deskParts) part.desk = piece;
      piece.surfaceFrame = xf.m.clone();
      for (const prop of props) prop.support = piece;
    }
  }
  return ret;
}
// p435 (martin): Build office - the loose office furniture (sofas, armchairs, guest chairs, tables, TVs, shelves, plants, rugs)
const OFFICE_LAYOUT_PATH = 'system_settings/office_loft_layout_v1', OFFICE_LAYOUT_KEY = 'iba-office-loft-layout-v1';
let drawerPortraitMaterial;
function decoratedOfficeDrawers(xf) {
  irwinDrawerBox(xf);
  smallPlant(xf.at(-.62, 0, -.04), .65);
  if (!drawerPortraitMaterial) {
    const portrait = cnv(160, 120, (c, w, h) => {
      const light = c.createLinearGradient(0, 0, 0, h);
      light.addColorStop(0, '#e9c99d');
      light.addColorStop(1, '#9da899');
      c.fillStyle = light;
      c.fillRect(0, 0, w, h);
      for (const [x, y, r, clothes, skin, hair] of [
        [49, 42, 16, '#466073', '#b87859', '#302823'],
        [111, 38, 17, '#ac7964', '#e0aa7a', '#463429'],
        [83, 67, 13, '#d0a853', '#cc936c', '#392b24']
      ]) {
        c.fillStyle = clothes;
        c.beginPath(); c.ellipse(x, h + 1, r * 1.5, h - y - r / 2, 0, 0, TAU); c.fill();
        c.fillStyle = hair;
        c.beginPath(); c.ellipse(x, y - 2, r + 1.5, r + 1, 0, 0, TAU); c.fill();
        c.fillStyle = skin;
        c.beginPath(); c.ellipse(x, y + 3, r * .78, r * .85, 0, 0, TAU); c.fill();
      }
    });
    drawerPortraitMaterial = std({ map: tex(portrait), roughness: .75 });
  }
  const frame = xf.at(.58, .65, .03, -.18);
  frame.box(.21, .026, .072, M.walnut, 0, 0, 0, .004);
  frame.box(.21, .16, .018, M.walnut, 0, .026, 0, .004);
  frame.at(0, .106, .010).geo(new THREE.PlaneGeometry(.182, .132), drawerPortraitMaterial);
}
const OFFICE_CATALOG = {
  ...REAL3D_CATALOG,
  ...DOWNLOADED_FURNITURE,
  meeting6: { label: 'Meeting table (6 chairs)', build: (xf) => meetingTable(xf, 2.8, 1.2, 1.8, .4, 3, .9, .85) },
  meeting10: { label: 'Meeting table, big (10 chairs)', build: (xf) => meetingTable(xf, 5.4, 1.4, 3.6, .5, 5, 1.05, 1.0) },
  round4: { label: 'Round table (4 chairs)', build: (xf) => { const p = xf.world(); roundTable(p.x, p.z, .6, 4, M.leather, p.y); loftObstacle(xf, 1.3, 1.3); } },
  officeDrawerPedestal: { label: 'Under-desk drawers (3 drawers)', storage: true, build: underDeskDrawers },
  officeWideDrawers: { label: 'Wide office drawers (plain top)', storage: true, build: irwinDrawerBox },
  officeDecoratedDrawers: { label: 'Wide office drawers (photo and plant)', storage: true, build: decoratedOfficeDrawers },
  officeFilingCabinet: { label: 'Filing cabinet (4 drawers)', storage: true, build: cubeCabinet },
  credenza: { label: 'Low office cabinet (credenza)', storage: true, build: (xf) => { credenza(xf, 1.6); loftObstacle(xf, 1.6, .45); } },
  printer: { label: 'Printer', build: (xf) => { printerBox(xf); loftObstacle(xf, .8, .65); } },
  cooler: { label: 'Water cooler', build: (xf) => { waterCooler(xf); loftObstacle(xf, .35, .35); } },
  officePlant: { label: 'Office plant (white pot, like the MD office)', build: (xf) => { plant(xf, 1.5, M.potWhite); loftObstacle(xf, .5, .5); } }, // p458 (martin: "the plant in the Managing Director office is the correct plant")
  wallTv: { label: 'Wall TV (hang it on a wall)', build: (xf) => officeTv(xf, 2.0, true) }, // p459 (martin: "a TV that can be wall mounted")
  wallTvBig: { label: 'Wall TV, big 2.6 m', build: (xf) => officeTv(xf, 2.6, true) },
  officePlantSmall: { label: 'Office plant, small (white pot)', build: (xf) => { plant(xf, 1.2, M.potWhite); loftObstacle(xf, .45, .45); } },
  whiteboard: { label: 'Whiteboard', build: (xf) => whiteboard(xf, 1.6) },
  beanbag: { label: 'Bean bag', build: (xf) => { const p = xf.world(); loftBeanbag(p.x, p.z, 0xf07a1a, 0, p.y); } },
  sofa3: HOME_CATALOG_REF('sofa3'), sofa2: HOME_CATALOG_REF('sofa2'), lsofa: HOME_CATALOG_REF('lsofa'), armchair: HOME_CATALOG_REF('armchair'),
  guest: { label: 'Guest chair', build: (xf) => guestChair(xf) },
  coffee: HOME_CATALOG_REF('coffee'), coffeelow: HOME_CATALOG_REF('coffeelow'),
  tv: { label: 'TV on a cabinet', build: (xf) => { officeTv(xf, 1.8); loftObstacle(xf, 1.9, .45); } },
  desk: HOME_CATALOG_REF('desk'), deskBare: BARE_DESK, ...DESK_ACCESSORIES, shelf: HOME_CATALOG_REF('shelf'), plant: HOME_CATALOG_REF('plant'), plantbig: HOME_CATALOG_REF('plantbig'),
  rug: HOME_CATALOG_REF('rug'), rugsmall: HOME_CATALOG_REF('rugsmall')
};
function HOME_CATALOG_REF(k) { return { get label() { return HOME_CATALOG[k].label; }, build: (xf) => HOME_CATALOG[k].build(xf) }; }
function officeFurnitureWrap(fn) { // wrap the furniture helpers while furnishLoft draws the office
  const HW = { rug, lSofa, sofa, armchair, coffeeTable, shelf, tvUnit, guestChair, plant, // p435
    workstation, desk, officeChair, credenza, printerBox, waterCooler, serverRack, pantryCounter, roundTable, loftBeanbag, loftCubeBlock, // p436
    meetingTable, receptionDesk, irwinDrawerBox, deskScreen, procScreen, whiteboard, floorLamp, buildIrwinOfficeRobot, buildIrwinArmour, loftObstacle, loftInfoPod };
  const SET = { rug: (f) => { rug = f; }, lSofa: (f) => { lSofa = f; }, sofa: (f) => { sofa = f; }, armchair: (f) => { armchair = f; }, coffeeTable: (f) => { coffeeTable = f; },
    shelf: (f) => { shelf = f; }, tvUnit: (f) => { tvUnit = f; }, guestChair: (f) => { guestChair = f; }, plant: (f) => { plant = f; },
    workstation: (f) => { workstation = f; }, desk: (f) => { desk = f; }, officeChair: (f) => { officeChair = f; }, credenza: (f) => { credenza = f; }, printerBox: (f) => { printerBox = f; },
    waterCooler: (f) => { waterCooler = f; }, serverRack: (f) => { serverRack = f; }, pantryCounter: (f) => { pantryCounter = f; }, roundTable: (f) => { roundTable = f; },
    loftBeanbag: (f) => { loftBeanbag = f; }, loftCubeBlock: (f) => { loftCubeBlock = f; }, meetingTable: (f) => { meetingTable = f; }, receptionDesk: (f) => { receptionDesk = f; },
    irwinDrawerBox: (f) => { irwinDrawerBox = f; }, deskScreen: (f) => { deskScreen = f; }, procScreen: (f) => { procScreen = f; }, whiteboard: (f) => { whiteboard = f; },
    floorLamp: (f) => { floorLamp = f; }, buildIrwinOfficeRobot: (f) => { buildIrwinOfficeRobot = f; }, buildIrwinArmour: (f) => { buildIrwinArmour = f; }, // p451
    loftObstacle: (f) => { loftObstacle = f; }, loftInfoPod: (f) => { loftInfoPod = f; } }; // p557: IBA Information moves in Build
  // helpers that take x, z instead of a frame: where the piece stands (for its floor and its id)
  const AT = { loftInfoPod: (a) => XY(a[0], 0, a[1], a[2] || 0), roundTable: (a) => XY(a[0], a[5] || 0, a[1]), loftBeanbag: (a) => XY(a[0], a[4] || 0, a[1], a[3] || 0), loftCubeBlock: (a) => XY(a[0], 0, a[1], a[2] || 0) };
  const w = (name) => (...a) => homePiece(name, () => HW[name](...a), AT[name] ? AT[name](a) : a[0], name === 'workstation' ? a[2] : undefined);
  HW.cubeDesk = cubeDesk; HW.cubeCapDesk = cubeCapDesk; HW.cubeCabinet = cubeCabinet; HW.cubePrinter = cubePrinter; // p437 (cubicle kids)
  SET.cubeDesk = (f) => { cubeDesk = f; }; SET.cubeCapDesk = (f) => { cubeCapDesk = f; }; SET.cubeCabinet = (f) => { cubeCabinet = f; }; SET.cubePrinter = (f) => { cubePrinter = f; };
  for (const name of Object.keys(SET)) if (name !== 'loftObstacle') SET[name](w(name));
  // p436: a walk blocker drawn right after a piece, on the same spot (furnishLoft does that a lot), moves with that piece
  loftObstacle = (xf, wd, dp) => {
    HW.loftObstacle(xf, wd, dp); const p = homeLastPiece; if (homePieceDepth > 0 || !LOFT || !p?.o) return;
    const o = xf.world(); if (Math.hypot(o.x - p.o.x, o.z - p.o.z) > .12 || Math.abs(o.y - p.o.y) > .3) return;
    const list = loftFurniture[loftLevelOfY(xf.m.elements[13])], e = list[list.length - 1]; if (e) p.obstacles.push({ e, local: e.inverse.clone().invert() });
  };
  homeBuildFl = 'o'; homeLastPiece = null;
  try { fn(); } finally {
    homeBuildFl = null; homeLastPiece = null;
    for (const name of Object.keys(SET)) SET[name](HW[name]);
  }
  for (const p of homePieces.values()) if (p.item.zone === 'office') { scene.add(p.group); homePiecePlace(p); }
  homeLayoutLoad('office');
}
function captureDeskMonitor(xf, draw) {
  const monitors = homeMonitorStack[homeMonitorStack.length - 1];
  if (!monitors) { draw(); return; }
  let object;
  const group = intoGroup(() => { object = draw(); });
  if (object) group.add(object);
  group.matrixAutoUpdate = false;
  const hit = object?.userData.monitorOwner ? object : undefined;
  monitors.push({ group, pivot: xf.world(), frame: xf.m.clone(), hit });
}
function homePieceMake(item, fn) {
  const before = new Set(scene.children), obs0 = {}; for (const k of [-1, 0, 1, 2]) obs0[k] = loftFurniture[k].length;
  const int0 = interactionTargets.length, tv0 = homeTvs.length, beds0 = JSON.stringify(homeBeds), seats0 = SEATS.length;
  const group = new THREE.Group(); group.userData.homePiece = item.id; group.matrixAutoUpdate = false;
  let ret; const kids = [], monitors = []; homePieceDepth++; homePieceStack.push(item.type); homeKidStack.push(kids); homeMonitorStack.push(monitors);
  try { intoGroup(() => { ret = fn(); }); } finally { homePieceDepth--; homePieceStack.pop(); homeKidStack.pop(); homeMonitorStack.pop(); }
  for (const o of [...scene.children]) if (!before.has(o) && !o.userData.homePiece) group.add(o);
  const box = new THREE.Box3().setFromObject(group);
  // Keep the desk's original pivot for layouts saved before these props were selectable.
  const pivotBox = box.clone();
  for (const k of kids) if (k.item.type === 'deskBin' || Object.hasOwn(ORIGINAL_DESK_PROPS, k.item.type)) pivotBox.union(k.box);
  const c = pivotBox.isEmpty() ? new THREE.Vector3() : pivotBox.getCenter(new THREE.Vector3());
  const was = JSON.parse(beds0), beds = Object.keys(homeBeds).filter((k) => JSON.stringify(homeBeds[k]) !== JSON.stringify(was[k])).map((k) => ({ key: k, o: { ...homeBeds[k] } }));
  const piece = { item: { ...item, x: item.x ?? c.x, z: item.z ?? c.z, r: item.r || 0 }, cx: item.orig ? c.x : 0, cz: item.orig ? c.z : 0, group, box, monitors,
    obstacles: [-1, 0, 1, 2].flatMap((k) => loftFurniture[k].slice(obs0[k]).filter((e) => !homeClaimed.has(e)).map((e) => ({ e, local: e.inverse.clone().invert() }))),
    targets: interactionTargets.slice(int0).filter((t) => !homeClaimed.has(t)).map((t) => ({ t, local: t.xf.m.clone() })),
    tvs: homeTvs.slice(tv0).map((tv) => { tv.group = group; return { tv, corners: tv.corners.map((v) => v.clone()) }; }), beds, follow: new Map() };
  // p480 (martin: "use the new furniture but the program stays"): a chair added in Build is a desk seat too (people sit on it after login)
  if (item.zone === 'office' && !item.orig && /chair|stool/i.test(item.type)) for (const o of piece.targets) if (o.t.kind === 'seat' && !SEATS.some((q) => q.xf === o.t.xf)) SEATS.push({ xf: o.t.xf, who: null, pose: 'type', extra: !/grey|exec|black|office|task/i.test(item.type) }); // p542: a Build visitor chair is taken only when no desk chair is free
  for (const s of SEATS.slice(seats0)) if (!s.built) { const v = new THREE.Vector3().setFromMatrixPosition(s.xf.m); s.built = [v.x, v.y, v.z]; } // where it stood as built (a removed named chair hands its name on)
  // p436: the people's seats (desk chairs) move with their desk; a chair that is also a click target moves through it
  for (const s of SEATS.slice(seats0)) { if (homeClaimed.has(s)) continue; const k = kids.find((q) => q.targets.some((o) => o.t.xf === s.xf)); if (k) { k.seats.push({ s, local: s.xf.m.clone(), shared: true }); homeClaimed.add(s); } } // p437: a chair kid carries its person's seat
  piece.seats = SEATS.slice(seats0).filter((s) => !homeClaimed.has(s)).map((s) => ({ s, local: s.xf.m.clone(), shared: piece.targets.some((o) => o.t.xf === s.xf) }));
  // Workstation chairs retain their own positions when the desk is edited.
  piece.kids = kids.filter((k) => item.type !== 'workstation' || !['officeChair', 'deskBin'].includes(k.item.type));
  piece.deskBin = kids.find((k) => k.item.type === 'deskBin');
  piece.allKids = kids; // p439: a pasted workstation copies its chair and bin too
  for (const o of piece.obstacles) homeClaimed.add(o.e); for (const o of piece.targets) homeClaimed.add(o.t); for (const o of piece.seats) homeClaimed.add(o.s);
  if (!item.orig && SEATP.length) for (const { s } of piece.seats) SEATP.push(seatInfo(s, SEATS.indexOf(s))); // added desk: a free seat for anyone
  const loads = [];
  group.traverse((object) => { if (object.userData.furnitureReady) loads.push(object.userData.furnitureReady); });
  if (loads.length) piece.ready = Promise.all(loads).then((loaded) => loaded.every(Boolean));
  piece.home = { x: piece.item.x, z: piece.item.z };
  homePieces.set(item.id, piece);
  if (item.zone === 'office') { if (!item.orig) scene.add(group); } else if (homeGroups['f' + item.fl]) homeGroups['f' + item.fl].add(group);
  if (!item.orig) { // added later: give its seats a click box now (the original ones get theirs in buildInteractionHits)
    if (interactionHits.length) for (const { t } of piece.targets) { const k = TOUCH ? 1.3 : 1, hit = new THREE.Mesh(new THREE.BoxGeometry(t.width * k, t.height * k, t.depth * k), new THREE.MeshBasicMaterial({ visible: false })); hit.matrixAutoUpdate = false; hit.userData.interaction = t; scene.add(hit); interactionHits.push(hit); }
    homePiecePlace(piece);
  }
  return ret;
}
const _hpM = new THREE.Matrix4(), _hpR = new THREE.Matrix4(), _hpT = new THREE.Matrix4();
function updateFurnitureVisibility({ item, group }) {
  const editFloor = furnitureBuildView?.zone === 'office' ? furnitureBuildView.floor : null;
  group.visible = !item.gone && (item.zone !== 'office' || (editFloor == null
    ? item.fl !== 2 || LOFT_PIECES.roof?.visible !== false : item.fl <= editFloor));
}
function moveDeskMonitor(piece, index, dx, dz) {
  const monitor = piece.monitors[index];
  if (!monitor) return;
  const desk = piece.desk || piece, frame = desk.surfaceFrame || monitor.frame;
  const inverse = frame.clone().invert();
  const offsets = piece.item.monitorOffsets ||= savedMonitorOffsets(piece);
  const [x, z] = offsets[index];
  const anchor = monitor.pivot.clone().applyMatrix4(inverse);
  const point = monitor.pivot.clone().add(new THREE.Vector3(x, 0, z)).applyMatrix4(inverse);
  point.x += dx;
  point.z += dz;
  const clamp = THREE.MathUtils.clamp;
  if (desk.surface) {
    const { w, d, top } = desk.surface;
    const margin = .14; // clears the stand even when the monitor is turned
    point.x = clamp(point.x, -w / 2 + margin, w / 2 - margin);
    point.z = clamp(point.z, (top?.back ?? -d / 2) + margin, (top?.front ?? d / 2) - margin);
  } else {
    point.x = clamp(point.x, anchor.x - .25, anchor.x + .25);
    point.z = clamp(point.z, anchor.z - .25, anchor.z + .25);
  }
  point.applyMatrix4(frame).sub(monitor.pivot);
  offsets[index] = [point.x, point.z];
  homePiecePlace(piece);
}
function homePiecePlace(piece) {
  const { item, group } = piece;
  if (item.gone) _hpM.makeTranslation(1e5, 0, 1e5); // removed: hidden and its blockers / seats sent far away
  else _hpM.makeTranslation(item.x, 0, item.z).multiply(_hpR.makeRotationY(item.r || 0)).multiply(_hpT.makeTranslation(-piece.cx, 0, -piece.cz));
  piece.monitors.forEach(({ group: screen, pivot: { x, z } }, index) => {
    const [dx, dz] = item.monitorOffsets?.[index] || [0, 0];
    screen.matrix.makeTranslation(x + dx, 0, z + dz)
      .multiply(_hpR.makeRotationY(item.monitorAngles?.[index] || 0))
      .multiply(_hpT.makeTranslation(-x, 0, -z));
  });
  group.matrix.copy(_hpM);
  updateFurnitureVisibility(piece);
  group.updateMatrixWorld(true);
  for (const { group: screen, pivot, hit } of piece.monitors) {
    if (hit) hit.userData.monitorPosition.copy(pivot).applyMatrix4(screen.matrixWorld);
  }
  for (const o of piece.obstacles) o.e.inverse.multiplyMatrices(_hpM, o.local).invert();
  for (const o of piece.targets) { o.t.xf.m.multiplyMatrices(_hpM, o.local); delete o.t._sid; delete o.t._slots; }
  for (const hit of interactionHits) if (piece.targets.some((o) => o.t === hit.userData.interaction)) { const t = hit.userData.interaction; hit.matrix.copy(t.xf.m).multiply(new THREE.Matrix4().makeTranslation(0, t.height / 2, 0)); hit.updateMatrixWorld(true); }
  for (const o of piece.tvs) o.tv.corners = o.corners.map((v) => v.clone().applyMatrix4(_hpM));
  for (const b of piece.beds) { const p = new THREE.Vector3(b.o.x, 0, b.o.z).applyMatrix4(_hpM), n = { ...b.o, x: p.x, z: p.z, ry: (b.o.ry || 0) + (item.r || 0) };
    if (b.o.side) { const s = new THREE.Vector3(b.o.side[0], 0, b.o.side[1]).applyMatrix4(_hpM); n.side = [s.x, s.z]; } homeBeds[b.key] = n; }
  if (homeTvOn && piece.tvs.some((o) => o.tv === homeTvOn)) homeTvStop();
  for (const o of piece.seats || []) if (!o.shared) o.s.xf.m.multiplyMatrices(_hpM, o.local);
  if (piece.kids?.length) { // p437: the kids ride along (not while a saved layout is being put back: every piece has its own spot there)
    const now = _hpM.clone();
    if (piece.lastM && !homeApplying) {
      if (item.gone || piece.lastGone) { for (const k of piece.kids) if (!!k.item.gone !== !!item.gone) { k.item.gone = !!item.gone; homePiecePlace(k); } } // removed / put back together
      else { const d = now.clone().multiply(piece.lastM.clone().invert()), dr = (item.r || 0) - (piece.lastR || 0), v = new THREE.Vector3();
        if (!d.equals(new THREE.Matrix4())) for (const k of piece.kids) { if (k.item.gone) continue; v.set(k.item.x, 0, k.item.z).applyMatrix4(d); k.item.x = v.x; k.item.z = v.z; k.item.r = (k.item.r || 0) + dr; homePiecePlace(k); } }
    }
    if (!item.gone) { piece.lastM = now; piece.lastR = item.r || 0; } piece.lastGone = !!item.gone;
    _hpM.copy(now);
  }
  for (const f of piece.follow?.values() || []) f.v.copy(f.local).applyMatrix4(_hpM);
  if (piece.seats?.length) homeSeatsMoved(piece);
  if (item.zone === 'office') homeJobsSoon(); // p480
}
// p436: a desk moved: its seat list entry follows (room, position) and whoever sits there moves along; removed = they find another chair
function homeSeatsMoved(piece) {
  for (const { s } of piece.seats) {
    const e = SEATP.find((q) => q.s === s); if (!e) continue;
    const by = e.by; Object.assign(e, seatInfo(s, e.i), { by }); if (piece.item.gone) e.room = 'gone';
    const a = by && ACT.get(by); if (!a || a.seat !== e) continue;
    try { if (piece.item.gone) { freeSeat(a); takeSeat(by, a); } else seat(a.p, s.xf); } catch (err) { console.warn('IBA Office: could not move a seated person', err); }
  }
}
// p436: things made later (cabinet click boxes, labels) that stand on a piece: the smallest piece (as built) holding that point
function homePieceAt(v, pad = .3) {
  let best = null, bv = Infinity;
  for (const p of homePieces.values()) { if (p.item.zone !== 'office' || !p.item.orig || p.box.isEmpty()) continue;
    const b = p.box.clone().expandByScalar(pad); if (!b.containsPoint(v)) continue; const s = p.box.getSize(new THREE.Vector3()), vol = s.x * s.y * s.z; if (vol < bv) { bv = vol; best = p; } }
  return best;
}
function homeFollow(v, key) { const p = homePieceAt(v); if (!p) return v; const f = { v, local: v.clone() }; p.follow.set(key, f); v.copy(f.local).applyMatrix4(p.group.matrix); return v; }
function homeHitHost(hit) { const p = homePieceAt(hit.position); (p ? p.group : scene).add(hit); hit.updateMatrixWorld(true); return hit; }
// p480 (martin: "when I replace the furniture the program stays"): a removed office piece hands its job (cabinet / drawer /
// printer click box and its number) to the new piece of the same kind in the same room; put the old one back = the job goes back.
const homeKind = (t) => /printer/i.test(t) ? 'printer' : /credenza|drawer|cabinet|filing|locker|shelf|bookcase|storage|sideboard|table/i.test(t) ? 'storage' : /chair|sofa|bench|stool/i.test(t) ? 'seat' : /desk|workstation/i.test(t) ? 'desk' : String(t);
function homeStandIn(piece) {
  const b = piece.box.getCenter(new THREE.Vector3()), kind = homeKind(piece.item.type), lv = b.y > 2 ? 1 : 0;
  const room = typeof ROOMS !== 'undefined' ? ROOMS.find((q) => !q.hide && (!LOFT || (q.lv || 0) === lv) && inRoom(q, b.x, b.z)) : null;
  let best = null, bd = room ? 1e9 : 12.25;
  for (const p of homePieces.values()) {
    if (p === piece || p.item.orig || p.item.gone || p.item.zone !== 'office' || p.item.fl !== piece.item.fl || homeKind(p.item.type) !== kind) continue;
    if (room && !inRoom(room, p.item.x, p.item.z)) continue;
    const d = (p.item.x - b.x) ** 2 + (p.item.z - b.z) ** 2; if (d < bd) { bd = d; best = p; } }
  return best;
}
const homeJobs = new Map(); let homeJobsT = 0;
function homeJobsTrack() { // after buildCabs: every click box that stands on a piece
  for (const j of homeJobs.values()) if (j.cur && j.cur !== j.home) j.cur.follow.delete(j.key);
  homeJobs.clear();
  CABS3.forEach((c, id) => { const home = [...homePieces.values()].find((p) => p.group === c.hit.parent); if (!home) return;
    const key = home.follow.has('cab-' + id) ? 'cab-' + id : home.follow.has(id) ? id : null;
    homeJobs.set(id, { c, home, key: key || 'job-' + id, hitLocal: c.hit.position.clone(), posLocal: key ? home.follow.get(key).local.clone() : c.pos.clone(), cur: home }); });
  homeJobsRehost();
}
function homeJobsSoon() { if (!homeJobs.size || homeJobsT) return; homeJobsT = setTimeout(() => { homeJobsT = 0; try { homeJobsRehost(); } catch (e) { console.warn('IBA Office: furniture job hand-over', e); } }, 0); }
function homeJobsRehost() {
  for (const j of homeJobs.values()) {
    const { c, home } = j, to = home.item.gone ? (homeStandIn(home) || home) : home; if (to === j.cur) continue;
    if (j.cur) j.cur.follow.delete(j.key);
    const hc = home.box.getCenter(new THREE.Vector3()), tc = to === home ? hc : to.box.getCenter(new THREE.Vector3());
    const lift = to === home ? 0 : to.box.min.y - home.box.min.y, shift = (v) => to === home ? v.clone() : new THREE.Vector3(tc.x + v.x - hc.x, v.y + lift, tc.z + v.z - hc.z);
    to.group.add(c.hit); c.hit.position.copy(shift(j.hitLocal)); c.hit.updateMatrixWorld(true);
    const f = { v: c.pos, local: shift(j.posLocal) }; to.follow.set(j.key, f); c.pos.copy(f.local).applyMatrix4(to.group.matrix);
    j.cur = to;
  }
}
function homePieceRemove(id) {
  const piece = homePieces.get(id); if (!piece) return;
  if (piece.item.zone === 'office') homeJobsSoon(); // p480: a job on it goes to another piece (or back)
  if (piece.item.orig) { piece.item.gone = true; homePiecePlace(piece); return; }
  for (const child of piece.kids.slice()) if (child.support === piece) homePieceRemove(child.item.id);
  if (piece.support) piece.support.kids = piece.support.kids.filter((child) => child !== piece);
  piece.group.removeFromParent();
  const drop = (list, v) => { const i = list.indexOf(v); if (i >= 0) list.splice(i, 1); };
  for (const o of piece.obstacles) for (const k of [-1, 0, 1, 2]) drop(loftFurniture[k], o.e);
  for (const o of piece.targets) { drop(interactionTargets, o.t); for (const hit of interactionHits.filter((h) => h.userData.interaction === o.t)) { hit.removeFromParent(); drop(interactionHits, hit); } }
  for (const o of piece.tvs) { if (homeTvOn === o.tv) homeTvStop(); drop(homeTvs, o.tv); drop(loftTravelHits, o.tv.hit); }
  for (const { s } of piece.seats || []) { const e = SEATP.find((q) => q.s === s); if (!e) continue; const a = e.by && ACT.get(e.by); if (a && a.seat === e) { freeSeat(a); try { takeSeat(e.by, a); } catch (_) {} } drop(SEATP, e); }
  for (const hit of deskMonitorHits.filter((h) => { let o = h; while (o && o !== piece.group) o = o.parent; return !!o; })) drop(deskMonitorHits, hit);
  homePieces.delete(id);
}
// p439 (martin: Ctrl+C / Ctrl+V in Build): a piece that is not in the Add list (an original desk, cubicle, reception...) is
// pasted as "copy:<its id>": its meshes, walk blockers, seats and click boxes are cloned from the original as it was built.
function homeCopyDef(srcId) {
  const S = homePieces.get(srcId); if (!S || !S.item.orig) return null;
  return { label: 'Copy', margin: ORIGINAL_DESK_PROPS[S.item.type], build: () => homeCloneInto(S) };
}
function homeCloneInto(S) {
  const shift = new THREE.Matrix4().makeTranslation(-S.cx, 0, -S.cz), tmap = new Map();
  const kidsOf = (p) => (p.allKids || p.kids || []).filter((k) => !k.item.gone).flatMap((k) => [k, ...kidsOf(k)]);
  for (const P of [S, ...kidsOf(S)]) {
    P.group.updateMatrixWorld(true); const inv = P.group.matrixWorld.clone().invert();
    const screens = new Set(P.monitors.map((monitor) => monitor.group));
    const copyMesh = (m) => {
      if (!m.isMesh || !m.geometry || m.material?.visible === false || m.userData.interaction) return;
      const c = new THREE.Mesh(m.geometry, m.material); c.matrixAutoUpdate = false; c.matrix.copy(shift).multiply(inv.clone().multiply(m.matrixWorld));
      c.castShadow = m.castShadow; c.receiveShadow = m.receiveShadow; scene.add(c);
    };
    P.group.traverse((m) => {
      for (let parent = m.parent; parent && parent !== P.group; parent = parent.parent) if (screens.has(parent)) return;
      copyMesh(m);
    });
    for (const { group, frame } of P.monitors) {
      const xf = new Xf(shift.clone().multiply(group.matrix).multiply(frame));
      captureDeskMonitor(xf, () => group.traverse(copyMesh));
    }
    for (const o of P.obstacles) loftObstacle(new Xf(shift.clone().multiply(o.local)), Math.max(0, (o.e.w - .13) * 2), Math.max(0, (o.e.d - .13) * 2));
    for (const o of P.targets) { const xf = new Xf(shift.clone().multiply(o.local)); tmap.set(o.t.xf, xf); registerInteraction(o.t.kind, xf, o.t.width, o.t.height, o.t.depth, o.t.directSit); }
    for (const o of P.seats || []) SEATS.push({ xf: tmap.get(o.s.xf) || new Xf(shift.clone().multiply(o.local)), who: null, pose: o.s.pose || 'type' }); // a pasted desk = a spare seat
  }
}
function homePieceDuplicate(src, dx = .6, dz = .6) {
  if (!src) return null;
  const zone = src.item.zone || 'home', cat = zone === 'office' ? OFFICE_CATALOG : HOME_CATALOG, t = String(src.item.type);
  const type = !src.item.orig && (cat[t] || t.startsWith('copy:')) ? t : 'copy:' + src.item.id;
  if (src.support) { dx = .12; dz = 0; }
  const p = homePieceAdd(type, src.item.fl, src.item.x + dx, src.item.z + dz, src.item.r || 0, undefined, zone, src.support);
  if (p && !type.startsWith('copy:')) {
    p.item.monitorAngles = savedMonitorAngles(p, src.item);
    p.item.monitorOffsets = savedMonitorOffsets(p, src.item);
    homePiecePlace(p);
  }
  if (p?.support) { constrainDeskAccessory(p); homePiecePlace(p); }
  return p;
}
function homePieceAdd(type, fl, x, z, r = 0, id, zone = 'home', support) {
  const office = zone === 'office', def = String(type).startsWith('copy:') ? homeCopyDef(String(type).slice(5)) : (office ? OFFICE_CATALOG : HOME_CATALOG)[type];
  const height = office ? loftStops[fl]?.y : HFY[fl];
  if (!def || height == null || (!office && !homeGroups['f' + fl])) return null;
  if (def.margin != null && (!support?.surface || support.item.fl !== fl || support.item.zone !== zone)) return null;
  id = id || (office ? 'oadd-' : 'add-') + type + '-' + Date.now().toString(36);
  homePieceMake({ id, type, fl, x, z, r, zone, orig: false, deskId: support?.item.id },
    () => def.build(XY(0, height + (support?.surface.height || 0), 0)));
  const piece = homePieces.get(id);
  piece.surface = def.surface; if (def.margin != null && String(type).startsWith('copy:')) piece.margin = def.margin;
  if (support) {
    piece.support = support;
    support.kids.push(piece);
    homePiecePlace(support);
  }
  return piece;
}
function constrainDeskAccessory(piece) {
  if (!piece?.support) return;
  const { item, support } = piece;
  const matrix = support.group.matrix.clone();
  if (support.surfaceFrame) matrix.multiply(support.surfaceFrame);
  const local = new THREE.Vector3(item.x, 0, item.z).applyMatrix4(matrix.clone().invert());
  const margin = piece.margin ?? DESK_ACCESSORIES[item.type]?.margin ?? ORIGINAL_DESK_PROPS[item.type] ?? .1;
  const { w, d, top } = support.surface;
  let depthMargin = margin;
  if (top && item.type === 'deskKeys') {
    const angle = (item.r || 0) - (support.item.r || 0);
    depthMargin = .07 * Math.abs(Math.cos(angle)) + .21 * Math.abs(Math.sin(angle)) + .01;
  }
  const back = top?.back ?? -d / 2, front = top?.front ?? d / 2;
  if (top && depthMargin > (front - back) / 2) {
    if (item.type === 'deskKeys') {
      item.r = support.item.r || 0;
      depthMargin = .08;
    } else {
      depthMargin = (front - back) / 2;
    }
  }
  local.x = THREE.MathUtils.clamp(local.x, -w / 2 + margin, w / 2 - margin);
  local.z = THREE.MathUtils.clamp(local.z, back + depthMargin, front - depthMargin);
  local.applyMatrix4(matrix);
  item.x = local.x; item.z = local.z;
}
// p439 (martin: "copy the setup I made in the MEP Manager office to the rest of the manager offices on the first floor"):
// the three same-size manager offices upstairs (Finance, Project Manager, MEP; names follow Exchange rooms).
function homeManagerRooms() {
  const OW = 12.5 / 3;
  return [0, 1, 2].map((i) => { const x0 = 2.5 + i * OW; return { i, x0, x1: x0 + OW, z0: -10, z1: -5.4, name: ROOMS.find((r) => (r.lv || 0) === 1 && !r.hide && Math.abs(r.x0 - x0) < .05 && r.z0 === -10)?.name || ['Finance Manager', 'Project Manager', 'MEP Manager'][i] }; });
}
function homeCopyRoom(from) {
  const rooms = homeManagerRooms(), src = rooms[from]; if (!src) return 0;
  const office = [...homePieces.values()].filter((p) => p.item.zone === 'office' && p.item.fl === 1);
  const inside = (r, x, z) => x > r.x0 + .02 && x < r.x1 - .02 && z > r.z0 - .3 && z < r.z1 + .02;
  let n = 0; homeApplying = true;
  try {
    for (const dst of rooms) { if (dst === src) continue; const dx = dst.x0 - src.x0, made = new Map();
      for (const p of office) if (!p.item.orig && inside(dst, p.item.x, p.item.z)) homePieceRemove(p.item.id); // the target room becomes the same as the source
      for (const s of office) { if (!s.item.orig || !inside(src, s.home.x, s.home.z)) continue;
        const d = office.find((q) => q.item.orig && q.item.type === s.item.type && Math.abs(q.home.x - s.home.x - dx) < .06 && Math.abs(q.home.z - s.home.z) < .06); if (!d) continue;
        Object.assign(d.item, { x: s.item.x + dx, z: s.item.z, r: s.item.r || 0, gone: !!s.item.gone }); d.item.monitorAngles = savedMonitorAngles(d, s.item); d.item.monitorOffsets = savedMonitorOffsets(d, s.item);
        homePiecePlace(d); made.set(s, d); n++; }
      const adds = office.filter((s) => !s.item.orig && !s.item.gone && inside(src, s.item.x, s.item.z) && homePieces.has(s.item.id));
      for (const s of [...adds.filter((q) => !q.support), ...adds.filter((q) => q.support)]) {
        const sup = s.support ? (made.get(s.support) || s.support) : undefined;
        const c = homePieceAdd(s.item.type, 1, s.item.x + dx, s.item.z, s.item.r || 0, undefined, 'office', sup); if (!c) continue;
        c.item.monitorAngles = savedMonitorAngles(c, s.item); c.item.monitorOffsets = savedMonitorOffsets(c, s.item); homePiecePlace(c); made.set(s, c); n++; }
    }
  } finally { homeApplying = false; }
  return n;
}
function homeLayout(zone = 'home') { return [...homePieces.values()].filter((p) => (p.item.zone || 'home') === zone).filter((p) => !p.item.orig || p.item.gone || Math.abs(p.item.x - p.home.x) > .01 || Math.abs(p.item.z - p.home.z) > .01 || p.item.r || p.item.monitorAngles?.some(Boolean) || p.item.monitorOffsets?.some(([x, z]) => x || z))
  .map(({ item, deskParts }) => ({ id: item.id, type: item.type, fl: item.fl, x: +item.x.toFixed(3), z: +item.z.toFixed(3), r: +(item.r || 0).toFixed(4), ...(item.orig ? { orig: 1 } : {}), ...(item.gone ? { gone: 1 } : {}),
    ...(item.deskId ? { deskId: item.deskId } : {}), ...(deskParts ? { deskParts: 2 } : {}),
    ...(item.monitorAngles?.some(Boolean) ? { monitorAngles: item.monitorAngles.map((angle) => +angle.toFixed(4)) } : {}),
    ...(item.monitorOffsets?.some(([x, z]) => x || z) ? { monitorOffsets: item.monitorOffsets.map(([x, z]) => [+x.toFixed(4), +z.toFixed(4)]) } : {}) })); }
function homeApplyLayout(list, zone = 'home') {
  if (!Array.isArray(list)) return;
  homeApplying = true; try { homeApplyLayout0(list, zone); } finally { homeApplying = false; }
}
function savedMonitorAngles(piece, entry) {
  const angles = entry?.monitorAngles;
  return piece.monitors.map((_, i) => Number.isFinite(angles?.[i]) ? angles[i] : 0);
}
function savedMonitorOffsets(piece, entry) {
  return piece.monitors.map((_, i) => {
    const offset = entry?.monitorOffsets?.[i];
    return [Number.isFinite(offset?.[0]) ? offset[0] : 0, Number.isFinite(offset?.[1]) ? offset[1] : 0];
  });
}
function homeApplyLayout0(list, zone) {
  const want = new Map(list.filter((i) => i && i.id).map((i) => [String(i.id), i]));
  for (const [id, p] of [...homePieces]) { if ((p.item.zone || 'home') !== zone) continue; const w = want.get(id);
    if (p.item.orig) { p.item.monitorAngles = savedMonitorAngles(p, w); p.item.monitorOffsets = savedMonitorOffsets(p, w); Object.assign(p.item, w ? { x: +w.x, z: +w.z, r: +w.r || 0, gone: !!w.gone } : { x: p.home.x, z: p.home.z, r: 0, gone: false }); homePiecePlace(p); }
    else if (!w) homePieceRemove(id); }
  for (const [id, entry] of want) {
    const desk = homePieces.get(id);
    if (entry.deskParts >= 2 || !desk?.deskParts || desk.item.zone !== zone) continue;
    // In older layouts the desk pose also positioned any props that were still built in.
    for (const prop of desk.deskParts) {
      if (want.has(prop.item.id) || (entry.deskParts === 1 && !['deskKeys', 'deskMouse'].includes(prop.item.type))) continue;
      const point = new THREE.Vector3(prop.home.x, 0, prop.home.z).applyMatrix4(desk.group.matrix);
      Object.assign(prop.item, { x: point.x, z: point.z, r: desk.item.r, gone: desk.item.gone });
      homePiecePlace(prop);
    }
  }
  // Repair original QS peripherals saved on the lower return or outside a moved desk.
  for (const desk of homePieces.values()) {
    if (desk.item.zone !== zone || desk.item.gone || !desk.surface?.top) continue;
    for (const prop of desk.deskParts) {
      if (prop.item.gone || !['deskKeys', 'deskMouse'].includes(prop.item.type)) continue;
      if (!want.has(prop.item.id) && want.get(desk.item.id)?.deskParts >= 2) {
        const point = new THREE.Vector3(prop.home.x, 0, prop.home.z).applyMatrix4(desk.group.matrix);
        Object.assign(prop.item, { x: point.x, z: point.z, r: desk.item.r });
      }
      constrainDeskAccessory(prop);
      homePiecePlace(prop);
    }
  }
  const added = [...want].filter(([id, w]) => !w.orig && !homePieces.has(id));
  const onDesk = (w) => !!DESK_ACCESSORIES[w.type] || (!!w.deskId && String(w.type).startsWith('copy:')); // p439: pasted desk props sit on a desk too
  const restoreAdded = ([id, w]) => homePieceAdd(w.type, +w.fl || 0, +w.x || 0, +w.z || 0, +w.r || 0, id, zone,
    onDesk(w) ? homePieces.get(w.deskId) : undefined);
  added.filter(([, w]) => !onDesk(w)).forEach(restoreAdded);
  added.filter(([, w]) => onDesk(w)).forEach(restoreAdded);
  for (const [id, w] of want) { const p = homePieces.get(id); if (p && !p.item.orig) { Object.assign(p.item, { x: +w.x, z: +w.z, r: +w.r || 0, monitorAngles: savedMonitorAngles(p, w), monitorOffsets: savedMonitorOffsets(p, w) }); homePiecePlace(p); } }
}
const layoutWhere = (zone) => zone === 'office' ? [OFFICE_LAYOUT_PATH, OFFICE_LAYOUT_KEY] : [HOME_LAYOUT_PATH, HOME_LAYOUT_KEY];
function homeLayoutLoad(zone = 'home') {
  const [path, key] = layoutWhere(zone);
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); if (Array.isArray(v?.items)) homeApplyLayout(v.items, zone); } catch (_) {}
  const d = basementDb(); if (!d) return;
  d.ref(path).once('value').then((snap) => { const v = snap.val(); if (!Array.isArray(v?.items)) return;
    let local = null; try { local = JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) {}
    if (local?.at && v.at && local.at >= v.at) return;
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (_) {}
    if (!window.ibaHomeBuild?.active) homeApplyLayout(v.items, zone); }).catch((e) => console.warn('Layout: could not read the online copy', zone, e));
}
async function homeLayoutSave(zone = 'home') {
  const [path, key] = layoutWhere(zone), v = { items: homeLayout(zone), at: Date.now() };
  try { localStorage.setItem(key, JSON.stringify(v)); } catch (_) {}
  const d = basementDb(); if (!d) return 'local';
  try { await d.ref(path).set(v); return 'online'; } catch (e) { console.warn('Layout: not saved online', zone, e); return 'local'; }
}
function homeBuildApi(fromSettings = false) {
  function editLocation() {
    if (!LOFT || !loftOwner() || loftTrip || !canvas.parentElement?.querySelector('.iba-real-zoom')) return null;
    const p = currentLoftPosition();
    if (p && (p.floor < 0 || p.floor > 2)) return null;
    if (p && homeArea(p)) return { zone: 'home', floor: p.floor };
    if (p && !homeOutside(p.x, p.z)) return { zone: 'office', floor: p.floor };
    return fromSettings ? { zone: 'office', floor: 0 } : null;
  }
  const where = () => editLocation()?.zone || null;
  const zone = where() || 'home', office = zone === 'office';
  return { THREE, camera, controls, canvas, scene, zone,
    catalog: Object.entries(office ? OFFICE_CATALOG : HOME_CATALOG)
      .filter(([type]) => !['desk', 'workstation', 'workstationExec'].includes(type))
      .map(([type, d]) => ({ type, label: d.label, desktop: d.margin != null, imported: d.imported, storage: d.storage })),
    floor: () => { const location = editLocation(); return location?.zone === zone ? location.floor : null; },
    zoneNow: where,
    y: (fl) => office ? loftStops[fl].y : HFY[fl], pieces: (fl) => [...homePieces.values()].filter((p) => (p.item.zone || 'home') === zone && p.item.fl === fl && !p.item.gone),
    layout: () => homeLayout(zone), apply: (l) => homeApplyLayout(l, zone), place: homePiecePlace, moveMonitor: moveDeskMonitor, constrainDeskAccessory, duplicate: homePieceDuplicate, managerRooms: office ? homeManagerRooms : () => [], copyRoom: homeCopyRoom, add: (type, fl, x, z, r, support) => homePieceAdd(type, fl, x, z, r, undefined, zone, support), remove: homePieceRemove, save: () => homeLayoutSave(zone),
    defaults: () => [],
    bounds: (fl) => { if (office) return { left: LX0, right: LX1, back: LZ0, front: LZ1 }; const [x0, z1] = HP(fl === 0 ? HBX0 : 0, fl === 0 ? HPF0 : fl === 1 ? -4 : 20), [x1, z0] = HP(fl === 0 ? HLX1 : 30, fl === 0 ? HPB : 50); return { left: Math.min(x0, x1), right: Math.max(x0, x1), back: Math.min(z0, z1), front: Math.max(z0, z1) }; },
    overview: (floor) => {
      furnitureBuildView = floor == null ? null : { zone, floor };
      if (office) for (const piece of homePieces.values()) if (piece.item.zone === zone) updateFurnitureVisibility(piece);
      if (floor == null) return;
      if (walkingView) setWalkingView(false);
      const p = currentLoftPosition();
      if (office && (!p || homeOutside(p.x, p.z))) goView('all');
      else focusOnMe(20);
      if (fly) {
        const height = (office ? loftStops[floor].y : HFY[floor]) + 1;
        fly.c1.y += height - fly.t1.y;
        fly.t1.y = height;
      }
    },
    // p537 (martin): Build office by department - the rooms of a floor, and one room picked = camera inside it, the rest cut away
    rooms: (floor) => office ? ROOMS.filter((r) => !r.hide && (r.lv || 0) === floor && r.w > 1 && r.d > 1).map((r) => ({ id: r.id, name: r.name, x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 })) : [],
    room: (id) => {
      const r = id ? ROOMS.find((q) => q.id === id) : null;
      if (!furnitureBuildView) return;
      furnitureBuildView.room = r || null;
      if (!r) return;
      const v = roomView(r);
      controls.minDistance = v.near ? 3 : 6; loftRoomFocus = !!v.near;
      fly = { t0: controls.target.clone(), c0: camera.position.clone(), t1: V(...v.t), c1: V(...v.c), k: 0 };
    },
    home: (p) => p.item.orig && p.home ? { x: p.home.x, z: p.home.z } : null,
    zoom: (step) => {
      fly = null;
      const offset = camera.position.clone().sub(controls.target);
      const distance = THREE.MathUtils.clamp(offset.length() * (step > 0 ? .8 : 1.25), controls.minDistance, controls.maxDistance);
      camera.position.copy(controls.target).add(offset.setLength(distance));
      controls.update();
    },
    busy: () => !!document.querySelector('dialog[open]') };
}
window.ibaOfficeHomeApi = homeBuildApi;
function buildLoftHome() {
  if (!LOFT || !loftOwner()) return;
  homeSlate();
  const H0 = HFY[1] - .3, H1 = HFY[2] - HFY[1] - .3, E = { th: .25 }, I = {};
  // ---------- site: lawn, path from the office, road + sidewalk, plot walls and gates, trees
  homeGroups.site = intoGroup(() => {
    flatPoly([[LX1 + 11.8, -22], [HOX + 30, -22], [HOX + 30, 22], [LX1 + 11.8, 22]], -.012, M.lawn);
    const pave = (x0, z0, x1, z1, m = M.paving, y = 0) => lbox(Math.abs(x1 - x0) || 1.6, .03, Math.abs(z1 - z0) || 1.6, m, (x0 + x1) / 2, y, (z0 + z1) / 2);
    const [gx, gz] = HP(16.5, HPF0), [lx] = HP(-1, 0), [rx] = HP(31, 0);
    pave(LX1 + .2, -2.75, HOX - 11, -2.75); pave(HOX - 11.8, -3.55, HOX - 11.8, gz + 1.6);
    lbox(rx - lx + 22, .02, 1.8, M.paving, (lx + rx) / 2, .005, gz + 1.25); // sidewalk
    lbox(rx - lx + 22, .015, 6.5, M.asphalt, (lx + rx) / 2, .001, gz + 5.4); // road
    for (let i = -3; i <= 3; i++) lbox(1.6, .02, .12, M.white, (lx + rx) / 2 + i * 4, .01, gz + 5.4);
    { const x0 = LX1 + 1, x1 = (lx + rx) / 2 - (rx - lx + 22) / 2; lbox(x1 - x0, .015, 6.5, M.asphalt, (x0 + x1) / 2, .001, gz + 5.4); for (let x = x0 + 2; x < x1 - 1; x += 4) lbox(1.6, .02, .12, M.white, x, .01, gz + 5.4); // p416: the road runs on to the office
      const O = HOME_CAR_SPOTS.office; lbox(3.0, .02, 5.6, M.paving, O.x, .004, O.z - .3); for (const s of [-1, 1]) lbox(.08, .025, 5.2, M.white, O.x + s * 1.45, .006, O.z - .3); } // the car bay beside the office
    for (const x of [lx - 2.5, rx + 2.5]) { lbox(.12, 4.2, .12, M.metalDark, x, 0, gz + 2.05); lbox(.5, .08, .2, M.homeStrip, x, 4.2, gz + 1.85); }
    for (const [x, z] of [[LX1 + 4, -2], [LX1 + 10, -2], [HOX - 12.6, 1], [HOX - 12.6, 5]]) { lbox(.1, .55, .1, M.loftBlack, x, 0, z); lbox(.18, .1, .18, M.homeStrip, x, .55, z); }
    // inside the plot: open-space lawn, front strip, parking pavers, wash-area paving
    flatPoly([HP(0, HPF0), HP(18.5, HPF0), HP(18.5, 3), HP(7.5, 3), HP(7.5, 17), HP(0, 17)], .006, std({ color: 0x5f8a45, roughness: 1 }));
    { const [x, z] = HP(24.25, (HPF0 + 17) / 2); lbox(11.5 * HK, .02, (17 - HPF0) * HK, M.paving, x, .004, z); } // driveway + parking
    { const [x0, z0] = HP(16.5, HPF0 + .4), [x1, z1] = HP(18.5, 3); lbox(1.1, .02, Math.abs(z1 - z0), M.paving, x0, .005, (z0 + z1) / 2); } // stepping path from the small gate
    { const [x, z] = HP(15, 48.5); lbox(30 * HK, .02, 3 * HK, M.paving, x, .004, z); }
    // plot walls: front (white with a stone panel and a planter), small gate, car gate; sides + back
    { const [x, z] = HP(16.5, HPF0); const g = XY(x, 0, z, 0); for (const s of [-1, 1]) g.box(.14, 1.8, .22, M.white, s * .64, 0, 0); }
    homeDoorGate(HP(16.5, HPF0), 1.1, 1.7);
    { const [x0, z0] = HP(15, HPF0), [x1] = HP(15.6, HPF0); loftWalls.push({ a: [x0, z0], b: [x1, z0], level: 0 }); }
    { const [x0, z0] = HP(17.4, HPF0), [x1] = HP(18.5, HPF0); loftWalls.push({ a: [x0, z0], b: [x1, z0], level: 0 }); }
    homeFence([HBX0, HPF0], [15, HPF0]); homeFence([30, HPF0], [HLX1, HPF0]); homeFence([HLX1, HPF0], [HLX1, HPB]); homeFence([HLX1, HPB], [HBX0, HPB]); homeFence([HBX0, HPB], [HBX0, HPF0]); // p422: the private lot fence (martin's sample)
    flatPoly([HP(HBX0, HPF0), HP(0, HPF0), HP(0, HPB), HP(HBX0, HPB)], .004, std({ color: 0x5f8a45, roughness: 1 })); flatPoly([HP(30, HPF0), HP(HLX1, HPF0), HP(HLX1, HPB), HP(30, HPB)], .004, std({ color: 0x5f8a45, roughness: 1 })); // side lawns
    homeCourt(); homeCompound();
    for (const [fx, fy] of [[1.2, HPF0 + 1.2], [1.2, -5], [1.2, 1], [6.5, HPF0 + 1.2], [13.5, HPF0 + 1.2]]) homePlant(HXF(fx, fy), 1.2); // along the walls only (p420: the way stays clear)
    for (const [fx, fy] of [[2, 8], [2, 13], [4, -8]]) tree(HXF(fx, fy), 3.2);
    // p420: BACK YARD: pool with a deck, sun loungers, garden lawn, flower beds and trees
    flatPoly([HP(HBX0, 47), HP(HBX1, 47), HP(HBX1, HPB), HP(HBX0, HPB)], .004, std({ color: 0x5f8a45, roughness: 1 }));
    { const P0 = [5, 54, 21, 63], [cx, cz] = HP((P0[0] + P0[2]) / 2, (P0[1] + P0[3]) / 2), w = (P0[2] - P0[0]) * HK, dd = (P0[3] - P0[1]) * HK;
      lbox(w + 2.4, .03, dd + 2.4, M.homeDeck, cx, .008, cz); // deck
      lbox(w + .5, .1, dd + .5, M.white, cx, 0, cz); lbox(w, .02, dd, std({ color: 0x2f9fc4, roughness: .08, metalness: .1, emissive: 0x06303f, emissiveIntensity: .4 }), cx, .095, cz); // coping + water
      for (const [a, b] of [[[P0[0], P0[1]], [P0[2], P0[1]]], [[P0[2], P0[1]], [P0[2], P0[3]]], [[P0[2], P0[3]], [P0[0], P0[3]]], [[P0[0], P0[3]], [P0[0], P0[1]]]]) loftWalls.push({ a: HP(...a), b: HP(...b), level: 0 }); // no walking on the water
      const [lx0, lz0] = HP(P0[2] + 1.2, P0[1] + 1); lbox(.08, 1.0, .08, M.chrome, lx0, 0, lz0); // pool ladder rail
      for (const fx of [8, 12, 16]) { const sb = HXF(fx, 66.6, 0, 0); loftObstacle(sb, .7, 1.9); sb.box(.7, .3, 1.9, M.white, 0, 0, 0, .04); sb.box(.66, .08, 1.3, M.homeLinen, 0, .3, .25); sb.at(0, .3, -.6).rot(-.6, 0, 0).box(.66, .08, .7, M.homeLinen, 0, 0, 0); }
      homePlant(HXF(4, 52.5), 1.0); }
    for (let i = 0; i < 20; i++) { const fx = HBX0 + 1.5 + i * 2.5; homePlant(HXF(fx, HPB - 1.2).scl(.8), .7); } // flower bed along the back wall
    for (const [fx, fy] of [[26, 56], [27, 64], [2, 68], [24, 69]]) tree(HXF(fx, fy), 3.6);
    { const bn = HXF(26, 60.5, 0, -PI / 2); bn.box(1.5, .45, .5, M.homeWood, 0, 0, 0, .02); }
    // the private grove all round (path, road and the plot stay clear)
    let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const [px0, pz0] = HP(HBX0 - 3, HPB + 4), [px1, pz1] = HP(HLX1 + 3, HPF0 - 2);
    for (let i = 0; i < 170; i++) {
      const x = LX1 + 13 + r() * (HOX + 29 - LX1 - 13), z = -37 + r() * 58;
      if (x > px0 - 1 && x < px1 + 1 && z > pz0 - 1 && z < pz1 + 1) continue; // plot + road
      if (Math.abs(z - (gz + 5.4)) < 4.6 || (Math.abs(x - HOME_CAR_SPOTS.office.x) < 3 && z > 3)) continue; // the road + the office car bay
      if (Math.abs(z + 2.75) < 2.4 && x < HOX - 9) continue; if (Math.abs(x - (HOX - 11.8)) < 2.2 && z > -4 && z < gz + 3) continue;
      tree(X(x, z, r() * TAU), 4.2 + r() * 3.2);
    }
  });
  // ---------- martin's car (drives between the house parking and the bay by the office) + the sliding car gate
  homeCarGate = intoGroup(() => homeGate([18.5, HPF0], [30, HPF0], 1.7));
  homeCarG = intoGroup(() => homeCar(new Xf()));
  const carGroup = homeCarG;
  const carLoader = new GLTFLoader();
  if (loftRealFurniture()) carLoader.loadAsync(furnitureFile('home-car')).then(({ scene }) => { // p433: real car on High quality only
    const aligned = new THREE.Group();
    aligned.add(scene);
    // The supplied Range Rover is angled 150 degrees away from the drive path's forward axis.
    aligned.rotation.y = -2.6193;
    return { scene: aligned, aligned: true };
  }).catch(() => carLoader.loadAsync('models/home-car.glb')).then(({ scene: model, aligned }) => {
    const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3()), k = 4.5 / Math.max(size.x, size.z, .01);
    const turn = !aligned && size.x > size.z;
    if (turn) model.rotation.y = -PI / 2;
    model.scale.setScalar(k);
    model.position.set(turn ? center.z * k : -center.x * k, -box.min.y * k, turn ? -center.x * k : -center.z * k);
    model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    carGroup.clear(); carGroup.add(model);
  }).catch(() => {}); // no file yet: keep the drawn car
  homeCarObs = { inverse: new THREE.Matrix4(), w: .95 + .13, d: 2.3 + .13, y: 0 }; loftFurniture[0].push(homeCarObs);
  loftTravelHit('home car', 0, .8, 0, 2.1, 1.7, 4.7); homeCarHit = loftTravelHits[loftTravelHits.length - 1]; // p419: click the car to drive
  homeCarPark(homeCarAt);
  // ---------- GROUND FLOOR
  // p430: every furniture call on the 3 floors becomes its own movable piece (Build house)
  const HW = { rug, lSofa, sofa, armchair, coffeeTable, homeTv, homePlant, homeBunk, homeWardrobe, homeBed, homeNight, homeDesk, shelf };
  const wrapHW = (name) => (...a) => homePiece(name, () => HW[name](...a));
  rug = wrapHW('rug'); lSofa = wrapHW('lSofa'); sofa = wrapHW('sofa'); armchair = wrapHW('armchair'); coffeeTable = wrapHW('coffeeTable'); homeTv = wrapHW('homeTv'); homePlant = wrapHW('homePlant');
  homeBunk = wrapHW('homeBunk'); homeWardrobe = wrapHW('homeWardrobe'); homeBed = wrapHW('homeBed'); homeNight = wrapHW('homeNight'); homeDesk = wrapHW('homeDesk'); shelf = wrapHW('shelf');
  homePieceSeq = {};
  try {
  homeBuildFl = 0;
  homeGroups.f0 = intoGroup(() => {
    homeSlab(0, [[0, 17, 30, 47], [7.5, 3, 18.5, 17]], [], M.marble, M.white, .02);
    // outside walls
    homeWall([0, 47], [30, 47], 0, M.white, { ...E, doors: [{ at: 5, w: .95 }, { at: 17, w: 1.4, win: true }] });
    homeWall([0, 17], [0, 47], 0, M.white, { ...E, cur: 1, doors: [{ at: 30.5, w: 1.6, win: true }, { at: 41, w: 1.2, win: true }] }); // p420: window clear of the living TV
    homeWall([30, 17], [30, 47], 0, M.white, E);
    homeWall([0, 17], [7.5, 17], 0, M.white, { ...E, cur: -1, doors: [{ at: 5.6, w: 1.3, win: true }] });
    homeWall([7.5, 3], [7.5, 17], 0, M.white, { ...E, cur: 1, doors: [{ at: 10, w: 1.5, win: true }] });
    homeWall([7.5, 3], [18.5, 3], 0, M.homeStone, { ...E, doors: [{ at: 13, w: 2.4, win: true, sill: .6 }] });
    homeWall([18.5, 3], [18.5, 17], 0, M.white, E);
    homeWall([18.5, 17], [30, 17], 0, M.homeWood, { ...E, doors: [{ at: 21.5, w: 1.15, h: 2.4, mat: M.homeWood }] }); // main door from the parking
    // inside walls
    homeWall([7.5, 17], [18.5, 17], 0, M.loftWall, { doors: [{ at: 15.5, w: .95 }] }); // drawing room
    homeWall([0, 35], [23, 35], 0, M.loftWall, { doors: [{ at: 5.5, w: 1.6, open: true }, { at: 15, w: .95 }] }); // kitchen arch, bots' bedroom
    homeWall([11, 35], [11, 47], 0, M.loftWall);
    homeWall([23, 35], [23, 47], 0, M.loftWall, { doors: [{ at: 38.5, w: .95 }, { at: 44.5, w: .95 }] });
    homeWall([23, 42], [30, 42], 0, M.loftWall); homeWall([23, 35], [30, 35], 0, M.loftWall);
    homeWall([27.5, 19], [27.5, 34], 0, M.loftWall); homeWall([27.5, 19], [30, 19], 0, M.loftWall); // store under the stairs
    { const [x, z] = HP(26.25, 26.5); loftFurniture[0].push({ inverse: new THREE.Matrix4().makeTranslation(x, 0, z).invert(), w: .62, d: 7.2 * HK / 2 + .2, y: 0 }); } // under flight 1
    // living cum dining + puja corner
    const LIV = [0, 17, 19, 35];
    rug(HXF(5, 23), 3.2, 2.6); homeTv(onWall(0, LIV, 'W', .33, .25), 1.8); lSofa(HXF(8.2, 23, 0, -PI / 2), 2.8, 1.7, M.fabric, 1); coffeeTable(HXF(5, 23), true, .4); armchair(HXF(4.6, 19.4, 0, PI), M.leather);
    homePiece('dining', () => { const t = HXF(10.5, 30.5); loftObstacle(t, 2.0, 1.0); t.box(2.0, .05, 1.0, M.walnut, 0, .72, 0, .01); for (const s of [-1, 1]) t.box(.08, .72, .8, M.metalDark, s * .9, 0, 0);
      for (const dx of [-.55, .55]) { officeChair(t.at(dx, 0, -.8, 0)); officeChair(t.at(dx, 0, .8, PI)); } t.cyl(.3, .4, .25, M.metalDark, 0, 2.2, 0, 24, true); });
    { const p = onWall(0, LIV, 'S', .08, .25); loftObstacle(p, 1.0, .5); p.box(1.0, .9, .45, M.walnut, 0, 0, 0, .02); p.box(.9, .9, .3, M.homeCeil, 0, .9, -.05); p.box(.12, .2, .12, M.homeStrip, 0, 1.0, .05); for (const s of [-1, 1]) homePlant(p.at(s * .7, 0, .1).scl(.6), .8); }
    homePlant(HXF(17.8, 18.2), 1.3); homePlant(HXF(1, 34), 1.3);
    // kitchen
    const KIT = [0, 35, 11, 47];
    { for (const [t, w] of [[.17, 1.3], [.75, 1.8]]) { const k = onWall(0, KIT, 'N', t, .31); loftObstacle(k, w, .62); k.box(w, .88, .6, M.white, 0, 0, 0, .01); k.box(w + .02, .05, .64, M.marble, 0, .88, 0); k.box(w, .7, .35, M.white, 0, 1.6, -.13); }
      const s = onWall(0, KIT, 'W', .45, .31); loftObstacle(s, 2.6, .62); s.box(2.6, .88, .6, M.white, 0, 0, 0, .01); s.box(2.62, .05, .64, M.marble, 0, .88, 0); s.box(.8, .02, .45, M.chrome, -.5, .9, .02); s.box(.6, .02, .5, M.tv, .7, .91, .02);
      const f = onWall(0, KIT, 'E', .85, .38); loftObstacle(f, .9, .75); f.box(.9, 2.1, .7, M.chrome, 0, 0, 0, .02);
      const i = HXF(6, 40.5); loftObstacle(i, 1.8, .85); i.box(1.8, .88, .8, M.tv, 0, 0, 0, .01); i.box(1.9, .05, .9, M.marble, 0, .88, 0); for (const dx of [-.5, .5]) i.cyl(.15, .12, .2, M.homeStrip, dx, 1.95, 0); }
    // wash area (outside the back door)
    { const w = HXF(3, 48.6, 0, PI); w.box(.62, .85, .6, M.white, 0, 0, 0, .03); w.cyl(.2, .2, .02, M.tv, 0, .5, .31); const w2 = HXF(5.2, 48.6, 0, PI); w2.box(.62, .85, .6, M.white, 0, 0, 0, .03); }
    // BOTS' bedroom: two double-deck beds, TV, 4 charging pads, dressing + attached bathroom
    const BOT = [11, 35, 23, 47];
    homeBunk(0, BOT, .2, ['Rina', 'Sami'], [0xe8a0b4, 0x7fb0e0]); homeBunk(0, BOT, .6, ['Rafi', 'Ana'], [0x9ccf8a, 0xe6c27a]);
    homeTv(onWall(0, BOT, 'W', .35, .25), 1.2); rug(HXF(17, 40), 2.4, 1.6);
    for (let i = 0; i < 4; i++) { const [x, z] = HP(13.6 + i * 2.2, 37.4); X(x, z).cyl(.25, .27, .04, M.homeStrip, 0, 0, 0, 24); }
    homeWardrobe(onWall(0, [23, 35, 30, 42], 'E', .5, .32), 1.8);
    homeBathFix(0, [23, 42, 30, 47], 'E');
    // drawing room
    const DRW = [7.5, 3, 18.5, 17];
    rug(HXF(13, 10), 3, 2.2); sofa(onWall(0, DRW, 'E', .5, .5), 2.2, M.leather); coffeeTable(HXF(13.5, 10), false); armchair(HXF(10.2, 7.2, 0, PI / 2 - .5)); armchair(HXF(10.2, 12.8, 0, PI / 2 + .5)); shelf(onWall(0, DRW, 'N', .25, .2), 1.6, 2.0, .38); homePlant(HXF(8.3, 3.9), 1.3);
    // lift lobby
    homePlant(HXF(19.8, 18.3), 1.0);
    // ground ceiling lights under the 1st floor overhang (parking + open space): wood soffit is on the 1st floor slab
  });
  // ---------- 1ST FLOOR (martin's master bedroom at the front)
  homeBuildFl = 1;
  homeGroups.f1 = intoGroup(() => {
    homeSlab(1, [[0, -4, 30, 50]], [[25, 19, 27.5, 34], [HOME_LIFT.x0, HOME_LIFT.y0, HOME_LIFT.x1, HOME_LIFT.y1]], M.oakFloor, M.white);
    { const [x, z] = HP(15, 6.5); lbox(30 * HK, .02, 21 * HK, M.homeCeil, x, HFY[1] - .32, z); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const [lx, lz] = HP(4 + i * 7.5, 4 + j * 8); lbox(.14, .02, .14, M.homeStrip, lx, HFY[1] - .345, lz); } } // wood soffit + downlights
    { const [x, z] = HP(15, 0); lbox(30 * HK, .02, 8 * HK, M.homeDeck, x, HFY[1] + .005, z); } // p420: one deep balcony, full width
    homeWall([0, 50], [30, 50], 1, M.white, { ...E, doors: [{ at: 6, w: 1.4, win: true }, { at: 17, w: 1.4, win: true }] });
    homeWall([0, 4], [0, 50], 1, M.white, { ...E, cur: 1, doors: [{ at: 28, w: 1.6, win: true }] });
    homeWall([30, 4], [30, 50], 1, M.white, E);
    homeWall([5, 4], [23, 4], 1, M.homeStone, { ...E, doors: [{ at: 9.5, w: 2.2, win: true, sill: .15, top: 2.6 }, { at: 14.5, w: 1.5, h: 2.5, open: true }, { at: 19.5, w: 2.2, win: true, sill: .15, top: 2.6 }] });
    homeWall([23, 4], [30, 4], 1, M.homeWood, E);
    homeWall([0, 4], [5, 4], 1, M.white, { ...E, cur: -1, doors: [{ at: 2.5, w: 1.4, win: true, sill: .4, top: 3.0 }] });
    // balcony: glass rail, plants, white frame (fins + band)
    homeRail([0, -3.7], [30, -3.7], 1); homeRail([.2, -3.7], [.2, 4], 1); homeRail([29.8, -3.7], [29.8, 4], 1);
    for (const fx of [2, 9, 14.5, 20, 28]) homePlant(HXF(fx, -2.8, 1), 1.0); armchair(HXF(24, 0, 1, PI)); armchair(HXF(26.5, 0, 1, PI)); coffeeTable(HXF(25.25, -1.6, 1), true, .3);
    { const [x0, z0] = HP(0, -4), [x1] = HP(30, -4); lbox(x1 - x0 + .5, .55, .35, M.white, (x0 + x1) / 2, HFY[1] - .35, z0 + .05); for (const x of [x0 - .1, x1 + .1]) lbox(.4, HFY[2] - .3, .5, M.white, x, 0, z0 + .1); }
    // master bedroom
    const MB = [5, 4, 23, 17];
    homeWall([5, 4], [5, 17], 1, M.loftWall); homeWall([5, 17], [23, 17], 1, M.loftWall, { doors: [{ at: 20.5, w: .95 }] });
    homeWall([23, 4], [23, 17], 1, M.loftWall, { doors: [{ at: 7, w: .95 }, { at: 13, w: .95 }] }); homeWall([23, 10], [30, 10], 1, M.loftWall); homeWall([23, 16], [30, 16], 1, M.loftWall); // hall behind it leads to the 2nd flight
    rug(HXF(12.5, 11.5, 1), 3.4, 2.8); homeBed(onWall(1, MB, 'N', .42, 1.05), 2.0, 0x55606a, 3);
    { const w = onWall(1, MB, 'N', .42, 1.05).world(0, 0, .85); homeBeds.martin = { x: w.x - .45, z: w.z, y: HFY[1] + .7, ry: 0, side: [w.x + 1.5, w.z - .5] }; } // martin's side of the king bed
    homeNight(onWall(1, MB, 'N', .22, .25)); homeNight(onWall(1, MB, 'N', .62, .25)); homeWardrobe(onWall(1, MB, 'W', .7, .32), 1.8);
    armchair(HXF(8.2, 6.2, 1, -.5)); coffeeTable(HXF(10, 6.4, 1), true, .3); homeTv(onWall(1, MB, 'W', .25, .25), 1.4); homePlant(HXF(22, 5, 1), 1.2); // p420: TV was over the dressing-room door
    homeWardrobe(onWall(1, [23, 10, 30, 16], 'E', .5, .32), 1.8); homeBathFix(1, [23, 4, 30, 10], 'E', true);
    armchair(HXF(2.5, 8, 1, 0)); homePlant(HXF(2.5, 14, 1), 1.1); // passage nook
    // family lounge (open to the skylight), lobby, store, landing
    const LNG = [0, 20, 19, 38];
    rug(HXF(15, 29, 1), 3.4, 2.8); lSofa(HXF(15, 25, 1, PI), 3.0, 1.8, M.fabric, 1); coffeeTable(HXF(15, 29, 1), true, .45); homeTv(onWall(1, LNG, 'N', .79, .25), 2.0); armchair(HXF(3.5, 30, 1, PI / 2)); homePlant(HXF(1.2, 21, 1), 1.3); homePlant(HXF(21, 37, 1), 1.2);
    // p420 (martin): the store box by the lift is gone
    homeRail([25, 19], [27.5, 19], 1); homeRail([25, 19], [25, 34], 1); homeWall([27.5, 19], [27.5, 34], 1, M.loftWall);
    // back guest bedroom + dressing + toilet
    const GB = [0, 38, 23, 50];
    homeWall([0, 38], [23, 38], 1, M.loftWall, { doors: [{ at: 10, w: .95 }] }); homeWall([23, 38], [30, 38], 1, M.loftWall); // p420: store box gone, lounge TV moved off this door
    homeWall([23, 38], [23, 50], 1, M.loftWall, { doors: [{ at: 41, w: .95 }, { at: 47, w: .95 }] }); homeWall([23, 44], [30, 44], 1, M.loftWall);
    rug(HXF(11.5, 44, 1), 3, 2.4); homeBed(onWall(1, GB, 'N', .5, 1.05), 1.6, 0xb9aa94, 2); homeNight(onWall(1, GB, 'N', .3, .25)); homeNight(onWall(1, GB, 'N', .7, .25)); homeWardrobe(onWall(1, GB, 'W', .3, .32), 2.0); homeDesk(onWall(1, GB, 'W', .85, .4));
    homeWardrobe(onWall(1, [23, 38, 30, 44], 'E', .5, .32), 1.6); homeBathFix(1, [23, 44, 30, 50], 'E');
  });
  // ---------- 2ND FLOOR (hall, guest bedroom, terrace garden with pergola)
  homeBuildFl = 2;
  homeGroups.f2 = intoGroup(() => {
    homeSlab(2, [[0, 20, 30, 50]], [[27.5, 20, 30, 34], [HOME_LIFT.x0, HOME_LIFT.y0, HOME_LIFT.x1, HOME_LIFT.y1]], M.oakFloor, M.white);
    homeSlab(2, [[0, 0, 30, 20]], [], M.homeDeck, M.white);
    { const [x, z] = HP(15, 0); lbox(30 * HK + .2, .45, .3, M.white, x, HFY[2] - .3, z); }
    homeWall([0, 50], [30, 50], 2, M.white, { ...E, doors: [{ at: 6, w: 1.4, win: true }, { at: 17, w: 1.4, win: true }] });
    homeWall([0, 20], [0, 50], 2, M.white, E); homeWall([30, 20], [30, 50], 2, M.white, E);
    homeWall([0, 20], [27.5, 20], 2, M.white, { ...E, doors: [{ at: 4, w: 2.2, win: true, sill: .1, top: 2.6 }, { at: 10, w: 1.5, h: 2.5, open: true }, { at: 16, w: 2.2, win: true, sill: .1, top: 2.6 }, { at: 22.5, w: 2.2, win: true, sill: .1, top: 2.6 }] });
    homeWall([27.5, 20], [30, 20], 2, M.white, E);
    // terrace: rails, lawn patch, plants, lounge chairs, pergola with a table
    homeRail([0, .3], [30, .3], 2); homeRail([.2, 0], [.2, 20], 2); homeRail([29.8, 0], [29.8, 20], 2);
    flatPoly([HP(.3, .4), HP(9, .4), HP(11, 5), HP(9, 11), HP(.3, 13)], HFY[2] + .02, std({ color: 0x5f8a45, roughness: 1 }));
    for (const [fx, fy] of [[1.5, 1.5], [4, 1.5], [1.5, 12], [12, 1.2], [16, 1.2], [28.5, 18.5], [.9, 18.5]]) homePlant(HXF(fx, fy, 2), 1.1);
    armchair(HXF(13, 9, 2, PI - .4)); armchair(HXF(16, 9, 2, PI + .4)); coffeeTable(HXF(14.5, 7, 2), true, .35);
    { const pg = HXF(23.5, 9, 2); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const p = pg.at(sx * 1.85, 0, sz * 2.1); loftObstacle(p, .2, .2); p.box(.16, 2.7, .16, M.homeWood, 0, 0, 0); }
      for (const sx of [-1, 1]) pg.box(.12, .22, 4.8, M.homeWood, sx * 1.85, 2.6, 0); for (let i = 0; i < 12; i++) pg.box(4.2, .12, .08, M.homeWood, 0, 2.82, -2.2 + i * .4);
      const t = pg.at(0, 0, 0); loftObstacle(t, 1.6, .9); t.box(1.6, .05, .9, M.walnut, 0, .72, 0, .01); t.box(.1, .72, .1, M.metalDark, 0, 0, 0); for (const dx of [-.5, .5]) { officeChair(t.at(dx, 0, -.75, 0)); officeChair(t.at(dx, 0, .75, PI)); } }
    // hall around the skylight void
    homeRail([27.5, 20], [27.5, 34], 2);
    sofa(HXF(4, 29, 2, PI / 2), 2.2, M.leather); homePlant(HXF(16, 22, 2), 1.3); homePlant(HXF(1.2, 36, 2), 1.2); shelf(HXF(17, 37.4, 2, PI), 1.6, 2.0, .38);
    // guest bedroom + dressing + toilet
    const GB = [0, 38, 23, 50];
    homeWall([0, 38], [23, 38], 2, M.loftWall, { doors: [{ at: 10, w: .95 }] }); homeWall([23, 38], [30, 38], 2, M.loftWall);
    homeWall([23, 38], [23, 50], 2, M.loftWall, { doors: [{ at: 41, w: .95 }, { at: 47, w: .95 }] }); homeWall([23, 44], [30, 44], 2, M.loftWall);
    rug(HXF(11.5, 44, 2), 3, 2.4); homeBed(onWall(2, GB, 'N', .5, 1.05), 1.8, 0x8fa3b5, 2); homeNight(onWall(2, GB, 'N', .28, .25)); homeNight(onWall(2, GB, 'N', .72, .25)); homeWardrobe(onWall(2, GB, 'W', .5, .32), 2.0); armchair(HXF(18, 46.5, 2, -PI / 2 - .4));
    homeWardrobe(onWall(2, [23, 38, 30, 44], 'E', .5, .32), 1.6); homeBathFix(2, [23, 44, 30, 50], 'E');
  });
  // ---------- roof (skylight over the void), lift shaft, stairs
  } finally {
    homeBuildFl = null;
    rug = HW.rug; lSofa = HW.lSofa; sofa = HW.sofa; armchair = HW.armchair; coffeeTable = HW.coffeeTable; homeTv = HW.homeTv; homePlant = HW.homePlant;
    homeBunk = HW.homeBunk; homeWardrobe = HW.homeWardrobe; homeBed = HW.homeBed; homeNight = HW.homeNight; homeDesk = HW.homeDesk; shelf = HW.shelf;
  }
  for (const p of homePieces.values()) if (p.item.zone === 'home') { homeGroups['f' + p.item.fl]?.add(p.group); homePiecePlace(p); } // pieces hide / show with their floor
  { const m = homeBeds.martin, p = m && [...homePieces.values()].find((q) => q.item.type === 'homeBed' && q.item.fl === 1 && q.box.containsPoint(new THREE.Vector3(m.x, q.box.min.y + .01, m.z))); if (p) p.beds.push({ key: 'martin', o: { ...m, side: [...m.side] } }); }
  homeGroups.roof = intoGroup(() => {
    homeSlab('roof', [[0, 20, 30, 50]], [], M.white, M.white); // p423: solid roof (the old skylight opening looked like a hole once the 2nd floor was closed)
    for (const [a, b] of [[[0, 20], [30, 20]], [[0, 50], [30, 50]], [[0, 20], [0, 50]], [[30, 20], [30, 50]]]) { const pa = HP(...a), pb = HP(...b); prism(segPoly(pa, pb, .25), HFY[2] + 3.4, HFY[2] + 3.9, M.white, M.white); }
  });
  HOME_LANES.forEach((lane) => { const g = intoGroup(() => homeStairFlight(lane)); homeGroups['f' + lane.from].add(g); }); // each flight hides with the floor it starts on
  { // lift: glass shaft on all floors + a cab that rides with you
    const L = HOME_LIFT, [cx, cz] = HP((L.x0 + L.x1) / 2, (L.y0 + L.y1) / 2), w = (L.x1 - L.x0) * HK;
    for (let fl = 0; fl < 3; fl++) { const y = HFY[fl], h = fl === 2 ? 3.1 : HFY[fl + 1] - y; for (const [a, b] of [[[L.x0, L.y0], [L.x0, L.y1]], [[L.x1, L.y0], [L.x1, L.y1]], [[L.x0, L.y1], [L.x1, L.y1]]]) { const pa = HP(...a), pb = HP(...b); prism(segPoly(pa, pb, .03), y, y + h, M.glass, M.glass); prism(segPoly(pa, pb, .08), y + h - .08, y + h, M.loftBlack, M.loftBlack); } const [fx0, fz] = HP(L.x0, L.y0), [fx1] = HP(L.x1, L.y0); lbox(.08, h, .08, M.loftBlack, fx0, y, fz); lbox(.08, h, .08, M.loftBlack, fx1, y, fz); lbox(w, .12, .1, M.loftBlack, cx, y + 2.3, fz); }
    homeLiftCab = intoGroup(() => { const c = XY(cx, 0, cz); c.box(w - .1, .08, w - .1, M.loftBlack, 0, -.08, 0); c.box(w - .1, .03, w - .1, M.marble, 0, 0, 0); c.box(w - .1, .06, w - .1, M.homeStrip, 0, 2.3, 0); c.box(.04, 1.0, .5, M.chrome, (w - .1) / 2 - .02, .9, 0); });
    const pos = new THREE.Vector3(cx, 0, cz); homeLiftCab.children.forEach((c) => c.position.sub(pos)); homeLiftCab.position.copy(pos);
  }
  // curtains (front + back windows), per floor
  const cur = (fl, f0, f1, side, inset, h) => homeCurtain(HP(...f0), HP(...f1), HFY[fl] + .05, h, side, inset);
  cur(0, [9.6, 3], [16.4, 3], -1, .16, 2.25); // p429 (martin): the whole drawing-room window, not just the middle
  cur(1, [6, 4], [22.5, 4], -1, .16, 2.55); cur(1, [3, 50], [9, 50], 1, .16, 2.25); cur(1, [14, 50], [20, 50], 1, .16, 2.25);
  cur(2, [1, 20], [26.5, 20], -1, .16, 2.55); cur(2, [3, 50], [9, 50], 1, .16, 2.25); cur(2, [14, 50], [20, 50], 1, .16, 2.25);
  cur(0, [14.5, 47], [19.5, 47], 1, .16, 2.25);
  // doors + curtains hide with their floor (cutaway when you are on a lower floor)
  const G = [homeGroups.f0, homeGroups.f1, homeGroups.f2];
  for (const d of homeDoors) { if (d.exit) continue; const fl = d.y > HFY[2] - .1 ? 2 : d.y > HFY[1] - .1 ? 1 : 0; G[fl].add(d.leaf); }
  for (const c of homeCurtains) { const y = c.g.position.y, fl = y > HFY[2] - .1 ? 2 : y > HFY[1] - .1 ? 1 : 0; G[fl].add(c.g); }
  homeLamp(...(() => { const [x, z] = HP(9, 26); return [x, 2.6, z]; })(), 8, 14); homeLamp(...(() => { const [x, z] = HP(14, 10); return [x, HFY[1] + 2.6, z]; })(), 7, 12);
  for (const lane of HOME_LANES) { const [x, za] = HP(lane.fx, 19), [, zb] = HP(lane.fx, 34); loftTravelHit('home stairs ' + lane.from, x, (HFY[lane.from] + HFY[lane.to]) / 2, (za + zb) / 2, 1.0, HFY[lane.to] - HFY[lane.from] + .4, Math.abs(za - zb)); }
  { const L = HOME_LIFT, [x, z] = HP((L.x0 + L.x1) / 2, (L.y0 + L.y1) / 2); loftTravelHit('home lift', x, (HFY[2] + loftStops[-1].y) / 2 + 1.2, z, (L.x1 - L.x0) * HK, HFY[2] - loftStops[-1].y + 2.5, (L.y1 - L.y0) * HK); }
  homeBasementBuild(); // p422
  homeLayoutLoad(); // p430: martin's own furniture layout
  window.ibaOfficeBotHome?.load?.(); // which bots sleep at home (one small read)
}
// the small front gate: a black slatted leaf that swings open when you walk up
function homeDoorGate([x, z], w, h) {
  const f = XY(x, 0, z, 0), lw = w - .06, hinge = f.world(-lw / 2, 0, 0);
  const leaf = intoGroup(() => { const g = XY(x, 0, z, 0); for (let i = 0; i < 8; i++) g.box(.05, h, .05, M.loftBlack, -lw / 2 + .06 + i * (lw - .12) / 7, 0, 0); g.box(lw, .06, .07, M.loftBlack, 0, .1, 0); g.box(lw, .06, .07, M.loftBlack, 0, h - .06, 0); });
  leaf.children.forEach((c) => c.position.sub(hinge)); leaf.position.copy(hinge);
  homeDoors.push({ leaf, x, z, y: 0, open: 0, exit: true });
}
function homeTick(dt) {
  if (!homeDoors.length && !homeCurtains.length) return;
  homeCarTick(dt); homeSleepTick(); homeTvTick(); try { homeBallsTick(dt); } catch (e) { homeShootUi(false); console.warn('IBA Office: court', e); }
  const me = currentLoftPosition();
  for (const d of homeDoors) {
    const near = !!me && Math.abs((me.y || 0) - d.y) < 1.2 && Math.hypot(me.x - d.x, me.z - d.z) < 1.6;
    d.open = THREE.MathUtils.damp(d.open, near ? 1 : 0, 6, dt);
    d.leaf.rotation.y = -d.open * 1.45;
  }
  for (const c of homeCurtains) { c.k = THREE.MathUtils.damp(c.k, homeCurtainsClosed ? 0 : 1, 3, dt); if (Math.abs(c.k - c.drawn) > .002) homeCurtainShape(c); }
  if (homeLiftCab) { if (loftTrip?.kind === 'home lift' && loftPosition) homeLiftY = loftPosition.y; homeLiftCab.position.y = homeLiftY; }
  if (homeGroups.roof) {
    const distance = camera.position.distanceTo(controls.target), inside = homeArea(me) && !homeOutsidePlot(me), cut = inside && !walkingView && distance < 62; // p425: same distance as the roof, so zoomed in you always see into your floor
    const editFloor = furnitureBuildView?.zone === 'home' ? furnitureBuildView.floor : null;
    homeGroups.roof.visible = editFloor == null && (walkingView || distance > 62);
    if (homeGroups.f1) homeGroups.f1.visible = editFloor == null ? !(cut && me.floor < 1) : editFloor >= 1;
    if (homeGroups.f2) homeGroups.f2.visible = editFloor == null ? !(cut && me.floor < 2) : editFloor >= 2;
  }
}
// p422 (martin): the lot fence, like his photo: white piers + low white wall, black horizontal slats
function homeFence(f0, f1) {
  const a = HP(...f0), b = HP(...f1), L = Math.hypot(b[0] - a[0], b[1] - a[1]), alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
  const n = Math.max(1, Math.round(L / 3)), slat = std({ color: 0x111214, roughness: .55, metalness: .2 });
  for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; lbox(.42, 2.05, .42, M.white, x, 0, z); lbox(.48, .05, .48, M.white, x, 2.05, z); }
  for (let k = 0; k < n; k++) {
    const x = a[0] + (b[0] - a[0]) * (k + .5) / n, z = a[1] + (b[1] - a[1]) * (k + .5) / n, seg = L / n - .42, f = XY(x, 0, z, alongX ? 0 : PI / 2);
    f.box(seg, .6, .28, M.white, 0, 0, 0); for (let s = 0; s < 9; s++) f.box(seg, .1, .05, slat, 0, .66 + s * .14, 0); f.box(.05, 1.3, .07, slat, -seg / 2 + .03, .6, 0); f.box(.05, 1.3, .07, slat, seg / 2 - .03, .6, 0);
  }
  loftWalls.push({ a, b, level: 0 });
}
// p422 (martin): a real half court in the side yard. Stand anywhere on it, hold Shoot (or F) and let go when the bar is green
const HCOURT = [34, 4, 74, 38], HHOOP = { fx: 54, fy: HCOURT[3] - 5.25 }; let homeHoop = null, homeBalls = [], homeShootEl = null, homeShootPow = 0, homeShootHold = 0, homeScore = { pts: 0, shots: 0, made: 0 };
function homeCourt() {
  const C = HCOURT, [cx, cz] = HP((C[0] + C[2]) / 2, (C[1] + C[3]) / 2), cw = (C[2] - C[0]) * HK, cd = (C[3] - C[1]) * HK, ln = std({ color: 0xffffff, roughness: .6 });
  lbox(cw + .8, .03, cd + .8, std({ color: 0x1e5a8a, roughness: .75 }), cx, .006, cz); lbox(16 * HK, .035, 19 * HK, std({ color: 0xb5452b, roughness: .75 }), HP(HHOOP.fx, 0)[0], .007, HP(0, C[3] - 9.5)[1]);
  const line = (p, q) => { const A = HP(...p), B = HP(...q); prism(segPoly(A, B, .06), .012, .042, ln, ln); };
  line([C[0], C[1]], [C[2], C[1]]); line([C[2], C[1]], [C[2], C[3]]); line([C[2], C[3]], [C[0], C[3]]); line([C[0], C[3]], [C[0], C[1]]);
  line([HHOOP.fx - 8, C[3]], [HHOOP.fx - 8, C[3] - 19]); line([HHOOP.fx + 8, C[3]], [HHOOP.fx + 8, C[3] - 19]); line([HHOOP.fx - 8, C[3] - 19], [HHOOP.fx + 8, C[3] - 19]);
  const arc = (ax, ay, r, a0, a1, k = 24) => { for (let i = 0; i < k; i++) { const t0 = a0 + (a1 - a0) * i / k, t1 = a0 + (a1 - a0) * (i + 1) / k; line([ax + r * Math.cos(t0), ay - r * Math.sin(t0)], [ax + r * Math.cos(t1), ay - r * Math.sin(t1)]); } };
  arc(HHOOP.fx, C[3] - 19, 6, 0, PI); arc(HHOOP.fx, C[1], 6, PI, TAU); arc(HHOOP.fx, HHOOP.fy, 19.75, .1, PI - .1, 36);
  const [px, pz] = HP(HHOOP.fx, C[3] + 1.4), pole = XY(px, 0, pz); loftObstacle(pole, .35, .35); pole.cyl(.1, .1, 3.25, M.metalDark, 0, 0, 0, 14); pole.box(.12, .12, Math.abs(HP(0, C[3] - 4)[1] - pz), M.metalDark, 0, 3.1, Math.abs(HP(0, C[3] - 4)[1] - pz) / 2); // p423: arm reaches the board
  const [, bz] = HP(0, C[3] - 4), board = { x: px, z: bz, y0: 2.75, y1: 3.8, w: 1.8 };
  lbox(1.8, 1.05, .05, std({ color: 0xffffff, transparent: true, opacity: .7, roughness: .1 }), px, 2.75, bz); lbox(.6, .45, .055, std({ color: 0xc43b1c }), px, 2.92, bz + .005); lbox(.56, .41, .06, std({ color: 0xffffff, transparent: true, opacity: .7 }), px, 2.94, bz + .006);
  const rim = new THREE.TorusGeometry(.23, .018, 8, 28); rim.rotateX(PI / 2); const rimZ = bz + .3; XY(px, 3.05, rimZ).geo(rim, std({ color: 0xff5a1f, metalness: .4, roughness: .4 }));
  const net = new THREE.CylinderGeometry(.23, .15, .42, 14, 3, true); XY(px, 2.63, rimZ).geo(net.translate(0, .21, 0), std({ color: 0xffffff, wireframe: true, transparent: true, opacity: .8 }));
  homeHoop = { x: px, y: 3.05, z: rimZ, board, threeR: 19.75 * HK };
  loftTravelHit('home hoop', px, 2.4, bz + .2, 2.2, 2.6, 1.2); // p423: click the hoop to play
  { const bx = XY(...(() => { const [x, z] = HP(HHOOP.fx + 3, HHOOP.fy - 15); return [x, 0, z]; })()); bx.cyl(.12, .12, .24, std({ color: 0xd8641e, roughness: .8 }), 0, 0, 0, 16); } // a ball waiting at the line
}
// p422 (martin): one big compound: garden paths join the gate, house, pool, court and garden, trees all over
function homeCompound() {
  const path = (a, b, w = 1.4) => { const A = HP(...a), B = HP(...b); prism(segPoly(A, B, w), .006, .03, M.paving, M.paving); };
  path([31.6, HPF0 + .5], [31.6, 72]); path([-5.5, -2], [-5.5, 72]); path([-5.5, 72], [74, 72]); path([31.6, 44], [74, 44]); path([30, 8], [31.6, 8]);
  path([-5.5, -2], [0, -2]); path([5, 47], [5, 51]); path([74, 44], [74, 72]); path([-5.5, 72], [-5.5, 76]);
  for (const [x, y] of [[31.6, 0], [31.6, 30], [31.6, 60], [-5.5, 20], [-5.5, 50], [50, 72], [10, 72], [52, 44], [74, 58]]) { const [lx, lz] = HP(x, y); lbox(.1, .5, .1, M.loftBlack, lx + .9, 0, lz); lbox(.16, .08, .16, M.homeStrip, lx + .9, .5, lz); } // path lights
  const keep = [[-1, HPF0 - 1, 31, 48], [HCOURT[0] - 2, HCOURT[1] - 2, HCOURT[2] + 2, HCOURT[3] + 4], [2, 50, 24, 70], [30, HPF0 - 1, 33.4, 76], [-7.4, -4, -3.6, 76], [-10, 70, 76, 74], [30, 42, 76, 46], [72, 42, 76, 74]];
  let s = 99; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0, n = 0; i < 400 && n < 34; i++) {
    const fx = HBX0 + 1.5 + r() * (HLX1 - HBX0 - 3), fy = HPF0 + 1.5 + r() * (HPB - HPF0 - 3);
    if (keep.some((k) => fx > k[0] - 1.5 && fx < k[2] + 1.5 && fy > k[1] - 1.5 && fy < k[3] + 1.5)) continue;
    n++; if (n % 3) tree(HXF(fx, fy, 0, r() * TAU), 3.4 + r() * 2.4); else homePlant(HXF(fx, fy).scl(1.2), 1.1);
  }
}
// p422 (martin): basement game room under the house (lift only). A ready shell: ChatGPT / Build mode can add more
let homeBasementG = null, homeBaseLast = false;
function homeBasementInView() { const p = currentLoftPosition(); return !!homeBasementG && !!p && p.y < -.3 && homeArea(p); }
function homeBasementBuild() {
  const y = loftStops[-1].y, base = HFY.slice(); HFY.splice(0, 0); // (floor helpers below take y directly)
  homeBasementG = intoGroup(() => {
    const B = [0, 17, 30, 47], [cx, cz] = HP(15, 32), w = 30 * HK, d = 30 * HK, H = 3.2;
    lbox(w, .1, d, std({ color: 0x1b1626, roughness: .95 }), cx, y - .1, cz); lbox(w - .4, .012, d - .4, std({ color: 0x2b2140, roughness: 1 }), cx, y, cz); // floor + carpet
    for (const [a, b] of [[[0, 17], [30, 17]], [[30, 17], [30, 47]], [[30, 47], [0, 47]], [[0, 47], [0, 17]]]) { const A = HP(...a), Bq = HP(...b); prism(segPoly(A, Bq, .25), y, y + H, std({ color: 0x241d33, roughness: .9 }), M.wallCap); loftWalls.push({ a: A, b: Bq, level: -1 }); }
    for (const fx of [3, 27]) { const [x0, z0] = HP(fx, 17.3), [, z1] = HP(fx, 46.7); lbox(.05, .05, Math.abs(z1 - z0), std({ color: 0x8f6bff, emissive: 0x8f6bff, emissiveIntensity: 2 }), x0, y + H - .2, (z0 + z1) / 2); }
    // lounge: sofa + big TV
    const tvx = new Xf().at(...(() => { const [x, z] = HP(1.2, 24); return [x, y, z]; })(), PI / 2); homeTv(tvx, 2.4);
    { const [x, z] = HP(9, 24); lSofa(new Xf().at(x, y, z, -PI / 2), 3.0, 1.8, M.fabric, 1); coffeeTable(new Xf().at(HP(5.5, 24)[0], y, HP(5.5, 24)[1]), true, .4); }
    // pool table
    { const [x, z] = HP(15, 38); const p = new Xf().at(x, y, z); loftObstacle(p, 1.4, 2.6); p.box(1.4, .78, 2.6, M.walnut, 0, 0, 0, .04); p.box(1.22, .02, 2.42, std({ color: 0x0f6b3a, roughness: .9 }), 0, .78, 0); }
    // bar counter + stools
    { const [x, z] = HP(25, 42); const b = new Xf().at(x, y, z, -PI / 2); loftObstacle(b, 3.2, .7); b.box(3.2, 1.05, .6, M.walnut, 0, 0, 0, .02); b.box(3.3, .05, .7, M.marble, 0, 1.05, 0); for (let i = 0; i < 4; i++) b.cyl(.2, .2, .05, M.leather, -1.2 + i * .8, .75, .65, 16); }
    // two arcade cabinets + bean bags
    for (const fx of [5, 9]) { const [x, z] = HP(fx, 45.8); const a = new Xf().at(x, y, z); loftObstacle(a, .8, .8); a.box(.75, 1.8, .7, std({ color: 0x15121f }), 0, 0, 0, .03); a.box(.6, .45, .03, std({ color: 0x3a8cff, emissive: 0x2050ff, emissiveIntensity: 1.2 }), 0, 1.15, .34); a.box(.7, .12, .3, std({ color: 0xff3d7f }), 0, .9, .3); }
    for (const [fx, fy] of [[19, 22], [21, 24.5]]) { const [x, z] = HP(fx, fy); new Xf().at(x, y, z).box(.8, .45, .8, std({ color: 0xff8a3d, roughness: 1 }), 0, 0, 0, .3); }
    // lift shaft down here
    { const L = HOME_LIFT; for (const [a, b] of [[[L.x0, L.y0], [L.x0, L.y1]], [[L.x1, L.y0], [L.x1, L.y1]], [[L.x0, L.y1], [L.x1, L.y1]]]) prism(segPoly(HP(...a), HP(...b), .03), y, y + 3.65, M.glass, M.glass); }
  });
  homeBasementG.visible = false;
  for (const [fx, fy] of [[8, 25], [20, 40]]) { const [x, z] = HP(fx, fy); const l = new THREE.PointLight(0xb8a0ff, 0, 14, 1.4); l.position.set(x, y + 2.6, z); scene.add(l); basementLeds.push(l); }
}
function homeOnCourt(p) { if (!p || (p.y || 0) > 1 || (p.y || 0) < -.5) return false; const [fx, fy] = HPF(p.x, p.z); return fx > HCOURT[0] - 1 && fx < HCOURT[2] + 1 && fy > HCOURT[1] - 1 && fy < HCOURT[3] + 1; }
function homeShootUi(on) {
  if (!on) { if (homeShootEl) { homeShootEl.remove(); homeShootEl = null; } homeShootHold = 0; if (homeMeterEl) homeMeterEl.hidden = true; return; }
  if (homeShootEl) return;
  const host = document.body; // p423: fixed on top of everything (it was hidden inside the 3D view)
  const el = document.createElement('div'); el.className = 'iba-home-shoot';
  el.innerHTML = '<b>🏀</b><span data-z></span><span data-s></span><small>' + (TOUCH ? 'hold Use to shoot' : 'hold F / Space to shoot') + '</small>'; // p429: small score chip at the top, the meter shows only while you shoot
  host.appendChild(el); homeShootEl = el; homeShootScore();
}
function homeShootScore() { homeShootEl?.querySelector('[data-s]') && (homeShootEl.querySelector('[data-s]').textContent = homeScore.pts + ' pts · ' + homeScore.made + '/' + homeScore.shots); }
// p424 (martin): you SEE and HEAR a basket: big +2 / +3 in the middle of the screen, a swish, and the score on the panel
let homeAudio = null;
function homeSwish(made) {
  try {
    homeAudio ||= new (window.AudioContext || window.webkitAudioContext)(); const a = homeAudio, t = a.currentTime;
    if (made) { const n = a.createBufferSource(), buf = a.createBuffer(1, a.sampleRate * .35, a.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2); n.buffer = buf; const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; const g = a.createGain(); g.gain.value = .5; n.connect(f).connect(g).connect(a.destination); n.start(t);
      for (const [fr, dt] of [[660, .18], [880, .3]]) { const o = a.createOscillator(), og = a.createGain(); o.frequency.value = fr; og.gain.setValueAtTime(.12, t + dt); og.gain.exponentialRampToValueAtTime(.001, t + dt + .25); o.connect(og).connect(a.destination); o.start(t + dt); o.stop(t + dt + .3); } }
    else { const o = a.createOscillator(), og = a.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(70, t + .25); og.gain.setValueAtTime(.18, t); og.gain.exponentialRampToValueAtTime(.001, t + .3); o.connect(og).connect(a.destination); o.start(t); o.stop(t + .32); }
  } catch (_) {}
}
function homeScorePop(pts) {
  homeSwish(pts > 0);
  const el = document.createElement('div'); el.className = 'iba-home-pop' + (pts === 3 ? ' p3' : pts ? ' p2' : ' miss');
  el.innerHTML = pts ? '<b>+' + pts + '</b><span>' + (pts === 3 ? 'THREE POINTER!' : 'BASKET!') + '</span><em>' + homeScore.pts + ' pts</em>' : '<b>MISS</b>';
  document.body.appendChild(el); setTimeout(() => el.remove(), pts ? 1700 : 900);
}
// p429 (martin): shot meter like the basketball games: a vertical arc beside your player, only while you hold the shot
let homeMeterEl = null, homeHandBall = null;
const HM_LEN = 150;
function homeMeterTick(me) {
  if (!homeShootHold || !me) { if (homeMeterEl) homeMeterEl.hidden = true; return; }
  if (!homeMeterEl) { homeMeterEl = document.createElement('div'); homeMeterEl.className = 'iba-home-meter';
    homeMeterEl.innerHTML = '<svg viewBox="0 0 60 160" width="60" height="160"><path class="bg" d="M38 150 Q8 80 38 10"/><path class="ok" d="M38 150 Q8 80 38 10"/><path class="fill" d="M38 150 Q8 80 38 10"/></svg>';
    document.body.appendChild(homeMeterEl);
    const ok = homeMeterEl.querySelector('.ok'); ok.style.strokeDasharray = `0 ${HM_LEN * .42} ${HM_LEN * .16} ${HM_LEN}`; }
  const p = homeShootPow > 1 ? 2 - homeShootPow : homeShootPow, fill = homeMeterEl.querySelector('.fill');
  fill.style.strokeDasharray = `${HM_LEN * p} ${HM_LEN}`; fill.classList.toggle('good', Math.abs(p - .5) < .08);
  const r = canvas.getBoundingClientRect(); _htv.set(me.x, (me.y || 0) + 1.3, me.z).project(camera);
  homeMeterEl.style.left = (r.left + (_htv.x + 1) / 2 * r.width + 34) + 'px'; homeMeterEl.style.top = (r.top + (1 - _htv.y) / 2 * r.height - 110) + 'px'; homeMeterEl.hidden = false;
}
// the ball in your hands on the court: dribbling while you stand or walk, up over your head while you hold the shot
function homeHandBallTick(me) {
  const on = !!homeShootEl && !!me;
  if (!on) { if (homeHandBall) homeHandBall.visible = false; return; }
  if (!homeHandBall) { homeHandBall = new THREE.Mesh(new THREE.SphereGeometry(.12, 18, 12), std({ color: 0xd8641e, roughness: .8 })); scene.add(homeHandBall); }
  const av = ACT.get(myRealAvatar())?.p.root, ry = av ? av.rotation.y : 0, fx = Math.sin(ry), fz = Math.cos(ry), rx = -fz, rz = fx;
  if (homeShootHold) { homeHandBall.position.set(me.x + fx * .25, (me.y || 0) + 2.05, me.z + fz * .25); }
  else { const b = Math.abs(Math.sin(tAcc * 5.5)); homeHandBall.position.set(me.x + fx * .35 + rx * .28, (me.y || 0) + .12 + b * .78, me.z + fz * .35 + rz * .28); }
  homeHandBall.rotation.x += .2; homeHandBall.visible = true;
}
function homeShootStart() { if (!homeShootEl) return false; if (!homeShootHold) { homeShootHold = 1; homeShootPow = 0; } return true; }
window.ibaHomeShootStart = homeShootStart;
function homeShoot() {
  homeShootHold = 0; const me = currentLoftPosition(); if (!me || !homeHoop) return;
  const p = homeShootPow > 1 ? 2 - homeShootPow : homeShootPow, s = .82 + .36 * p, side = (p - .5) * .9 * (Math.random() - .5); // perfect = the middle of the bar
  const dx = homeHoop.x - me.x, dz = homeHoop.z - me.z, dist = Math.hypot(dx, dz), ux = dx / (dist || 1), uz = dz / (dist || 1);
  const from = new THREE.Vector3(me.x + ux * .35, (me.y || 0) + 2.05, me.z + uz * .35), T = .75 + dist * .07, g = 9.8;
  const v = new THREE.Vector3((homeHoop.x - from.x) / T, (homeHoop.y + .05 - from.y) / T + g * T / 2, (homeHoop.z - from.z) / T);
  v.x *= s; v.z *= s; v.y *= Math.sqrt(s); v.x += -uz * side * 2; v.z += ux * side * 2;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.12, 18, 12), std({ color: 0xd8641e, roughness: .8 })); ball.position.copy(from); scene.add(ball);
  homeBalls.push({ ball, v, age: 0, scored: false, pts: Math.hypot(me.x - homeHoop.x, me.z - homeHoop.z) > homeHoop.threeR ? 3 : 2 });
  homeScore.shots++; homeShootScore(); if (homeHandBall) homeHandBall.visible = false;
}
function homeBallsTick(dt) {
  const me = currentLoftPosition(), on = !!homeHoop && homeOnCourt(me) && !loftTrip;
  homeShootUi(on);
  if (homeShootEl && homeShootHold) homeShootPow = (homeShootPow + dt * 1.1) % 2;
  homeMeterTick(me); homeHandBallTick(me);
  for (const b of homeBalls) {
    const P = b.ball.position, h = homeHoop, prevY = P.y; b.age += dt;
    b.v.y -= 9.8 * dt; P.addScaledVector(b.v, dt);
    if (h) {
      const bd = h.board; if (Math.abs(P.x - bd.x) < bd.w / 2 && P.y > bd.y0 && P.y < bd.y1 && Math.abs(P.z - bd.z) < .14 && b.v.z < 0) { b.v.z = -b.v.z * .55; P.z = bd.z + .14; } // backboard
      if (prevY >= h.y && P.y < h.y && b.v.y < 0) { const d = Math.hypot(P.x - h.x, P.z - h.z);
        if (d < .17 && !b.scored) { b.scored = true; b.v.x *= .2; b.v.z *= .2; homeScore.made++; homeScore.pts += b.pts; homeShootScore(); homeScorePop(b.pts); }
        else if (d < .36 && !b.scored) { b.v.y = Math.abs(b.v.y) * .45; const k = (d - .23) / (Math.abs(d - .23) || 1); b.v.x += (P.x - h.x) / d * 1.6 * k; b.v.z += (P.z - h.z) / d * 1.6 * k; } } // off the rim
    }
    if (P.y < .12) { P.y = .12; b.v.y = -b.v.y * .62; b.v.x *= .82; b.v.z *= .82; if (Math.abs(b.v.y) < .4) b.v.y = 0; }
    b.ball.rotation.x += dt * 6;
  }
  for (const b of homeBalls) if (!b.scored && !b.told && (b.age > 2.6 || (b.v.y <= 0 && b.ball.position.y < 1.2 && b.age > .6))) { b.told = true; homeScorePop(0); }
  if (homeShootEl && me && homeHoop) { const z = homeShootEl.querySelector('[data-z]'), three = Math.hypot(me.x - homeHoop.x, me.z - homeHoop.z) > homeHoop.threeR, t = three ? '3-point zone' : '2-point zone'; if (z.textContent !== t) { z.textContent = t; z.className = three ? 'z3' : 'z2'; } }
  for (let i = homeBalls.length - 1; i >= 0; i--) { const b = homeBalls[i]; if (b.age > 6 || (b.v.lengthSq() < .01 && b.ball.position.y <= .13)) { b.ball.removeFromParent(); b.ball.geometry.dispose(); homeBalls.splice(i, 1); } }
}
const homeShootKey = (e) => e.key === 'f' || e.key === 'F' || e.key === ' ';
document.addEventListener('keydown', (e) => { if (homeShootEl && homeShootKey(e) && !e.repeat && !e.target?.closest?.('input,textarea,select,[contenteditable]')) { e.preventDefault(); if (!homeShootHold) { homeShootHold = 1; homeShootPow = 0; } } });
document.addEventListener('keyup', (e) => { if (homeShootEl && homeShootKey(e) && homeShootHold) { e.preventDefault(); homeShoot(); } });
// p423: click the hoop (or the court) = walk to the free-throw line, ball in hand
function homeGoShoot() {
  const from = currentLoftPosition(); if (!from || loftTrip || !homeHoop) return;
  if (!homeArea(from) || (from.y || 0) > 1 || (from.y || 0) < -.5) { window.ibaOfficeLog?.('Go out to the court first (ground floor, east side yard).'); return; }
  const [x, z] = HP(HHOOP.fx, HHOOP.fy - 15), path = routeLoft(from, x, z, 0);
  if (!path) { window.ibaOfficeLog?.('No clear route to the court.'); return; }
  interaction = null; loftPosition = from;
  loftTrip = { steps: path.map(([px, pz]) => ({ x: px, y: 0, z: pz })), floor: 0, kind: 'home court' };
}
function homeOutsidePlot(p) { const [fx, fy] = HPF(p.x, p.z); return !((fx > 0 && fx < 30 && fy > HPF0 && fy < 47) || (fx > HBX0 && fx < HBX1 && fy >= 47 && fy < HPB)); }
function setHomeCurtains(closed) { homeCurtainsClosed = !!closed; try { localStorage.setItem('iba-home-curtains', closed ? 'closed' : 'open'); } catch (_) {} }
// stairs: flight 1 = ground <-> 1st, flight 2 = 1st <-> 2nd; both rise toward the back of the house
function startHomeStairs(from, up) {
  if (from.floor === 0) up = true; else if (from.floor === 2) up = false; else if (up == null) return openHomeStairPicker(from);
  const lane = HOME_LANES[up ? from.floor : from.floor - 1], [fx] = [lane.fx];
  const foot = HP(fx, 17.9), top = HP(fx, 35.3), start = up ? foot : top, end = up ? top : foot;
  const path = routeLoft(from, ...start, from.floor);
  if (!path) { window.ibaOfficeLog?.('No clear route to the stairs.'); return; }
  const steps = path.map(([x, z]) => ({ x, y: from.y, z })), y0 = HFY[lane.from], y1 = HFY[lane.to];
  const treads = Array.from({ length: 20 }, (_, i) => { const [x, z] = HP(fx, 19 + (i + .5) * 15 / 20); return { x, y: y0 + (i + 1) * (y1 - y0) / 20, z }; });
  steps.push(...(up ? treads : treads.reverse()));
  const floor = up ? lane.to : lane.from;
  steps.push({ x: end[0], y: HFY[floor], z: end[1] });
  interaction = null; loftPosition = from; loftTrip = { steps, floor, kind: 'stairs' };
}
// ---- p416 (martin): drive the car office <-> house. Walk to the driver's door, get in, the gate slides open, drive along
// the road, reverse into the bay (nose to the road), get out. You are hidden while you drive.
function homeCarPark(at) {
  const s = HOME_CAR_SPOTS[at]; homeCarAt = at; homeCarRy = 0;
  if (homeCarG) { homeCarG.position.set(s.x, 0, s.z); homeCarG.rotation.y = 0; }
  if (homeCarHit) homeCarHit.position.set(s.x, .8, s.z);
  if (homeCarObs) homeCarObs.inverse.makeTranslation(s.x, 0, s.z).invert();
}
function homeDriving() { return loftTrip?.kind === 'home drive' && !!loftTrip.steps[0]?.drive; }
function homeDrivePath(to) {
  const zr = HROAD + 5.4 - 1.6, H = HOME_CAR_SPOTS.home, O = HOME_CAR_SPOTS.office, d = (x, z, rev) => ({ x, y: 0, z, drive: true, rev: !!rev });
  if (to === 'office') return [d(H.x, HROAD + .6), d(H.x - 2.6, zr), d(LX1 + 2, zr), d(O.x - 1, O.z + 2.6, true), d(O.x, O.z, true)];
  return [d(O.x, O.z + 2.6), d(O.x + 2.6, zr), d(H.x + 4.6, zr), d(H.x + .6, HROAD + .6, true), d(H.x, H.z, true)];
}
function startHomeDrive(to) {
  const from = currentLoftPosition();
  if (!from || loftTrip || !homeCarG || homeCarAt === to) return;
  if (from.floor !== 0) { window.ibaOfficeLog?.('Go down to the ground floor first.'); return; }
  const at = HOME_CAR_SPOTS[homeCarAt], end = HOME_CAR_SPOTS[to], door = [at.x + 1.35, at.z];
  const path = Math.hypot(from.x - door[0], from.z - door[1]) < .3 ? [] : routeLoft(from, ...door, 0);
  if (!path) { window.ibaOfficeLog?.('No clear route to the car.'); return; }
  const steps = [...path.map(([x, z]) => ({ x, y: 0, z })), { x: at.x, y: 0, z: at.z }, ...homeDrivePath(to), { x: end.x + 1.35, y: 0, z: end.z, alight: to }];
  interaction = null; loftPosition = from; loftTrip = { steps, floor: 0, kind: 'home drive' };
  clearWalkingKeys(); if (!walkingView) goView('drive');
}
function homeCarTick(dt) {
  if (!homeCarG) return;
  const trip = loftTrip?.kind === 'home drive' ? loftTrip : null, to = trip?.steps[0];
  if (to?.drive && loftPosition) {
    const dx = to.x - loftPosition.x, dz = to.z - loftPosition.z;
    if (Math.hypot(dx, dz) > .05) { const want = Math.atan2(dx, dz) + (to.rev ? PI : 0), dd = ((want - homeCarRy + PI) % TAU + TAU) % TAU - PI; homeCarRy += dd * Math.min(1, dt * 5); }
    homeCarG.position.set(loftPosition.x, 0, loftPosition.z); homeCarG.rotation.y = homeCarRy; if (homeCarHit) homeCarHit.position.set(loftPosition.x, .8, loftPosition.z);
  } else if (to?.alight && homeCarAt !== to.alight) homeCarPark(to.alight);
  if (homeCarGate) { // slides open while the car is near it
    const gx = HOX + 9.25 * HK, gz = HROAD, near = !!trip && Math.hypot(homeCarG.position.x - gx, homeCarG.position.z - gz) < 7.5;
    homeGateOpen = THREE.MathUtils.damp(homeGateOpen, near ? 1 : 0, 3, dt); homeCarGate.position.x = homeGateOpen * 11 * HK;
  }
}
// ---- p416 (martin): go to bed in the master bedroom (lie down); any step or trip gets you up again
let homeSleep = null, homeBedPending = false;
function homeGoToBed() {
  const from = currentLoftPosition(), b = homeBeds.martin;
  if (!from || !b || loftTrip) return;
  if (!homeArea(from) || from.floor !== 1) { window.ibaOfficeLog?.('Go up to your bedroom first (1st floor of the house: stairs or lift).'); return; }
  const path = routeLoft(from, ...b.side, 1);
  if (!path) { window.ibaOfficeLog?.('No clear route to the bed.'); return; }
  interaction = null; loftPosition = from; homeBedPending = true;
  loftTrip = { steps: path.map(([x, z]) => ({ x, y: from.y, z })), floor: 1, kind: 'home bed' };
}
function homeSleepTick() {
  const b = homeBeds.martin, p = loftPosition;
  if (homeBedPending && !loftTrip) { homeBedPending = false; if (b && p && Math.hypot(p.x - b.side[0], p.z - b.side[1]) < .3) homeSleep = { ...b, sx: p.x, sz: p.z }; }
  if (homeSleep && (loftTrip || !p || Math.hypot(p.x - homeSleep.sx, p.z - homeSleep.sz) > .2)) homeSleep = null;
}
// ---- p416 (martin): the house TVs play his own IrwFlix (https only: a plain http LAN address is blocked inside the https app)
const HOME_TV_SOURCES = [['irwflix.online', 'https://irwflix.online/'], ['Tailscale', 'https://irwflix.tailbc4374.ts.net/']];
const homeTvs = []; let homeTvOn = null, homeTvEl = null;
function registerTv(xf, w, cy, z, office = false, inset = .06) {
  const c = xf.world(0, cy, z);
  loftTravelHit('home tv', c.x, c.y, c.z, w + .1, w * .56 + .1, office ? .22 : w + .1);
  const hit = loftTravelHits[loftTravelHits.length - 1];
  if (office) {
    hit.userData.officeTv = true;
    hit.quaternion.setFromRotationMatrix(xf.m);
  }
  const hw = (w - inset) / 2, hh = (w * .56 - inset) / 2, y = xf.world(0, 0, 0).y;
  homeTvs.push({ hit, office, fl: y > HFY[2] - .1 ? 2 : y > HFY[1] - .1 ? 1 : 0,
    corners: [[-hw, hh], [hw, hh], [hw, -hh], [-hw, -hh]].map(([x, yy]) => xf.world(x, cy + yy, z)) });
}
function homeTv(xf, w) {
  tvUnit(xf, w);
  registerTv(xf, w, 1.0 + w * .28, -.113);
}
function officeTv(xf, w, wallMounted = false) {
  if (wallMounted) wallTv(xf, w);
  else tvUnit(xf, w);
  if (loftOwner()) registerTv(xf, w, (wallMounted ? 1.05 : 1.0) + w * .28, wallMounted ? .048 : -.113, true, wallMounted ? .05 : .06);
}
function privateOfficeTvAt(point) {
  const r = deptRoomOf('irwin');
  return !!(loftOwner() && r && point.y >= 0 && point.y < LMZ &&
    point.x >= r.x0 && point.x <= r.x1 && point.z >= r.z0 && point.z <= r.z1);
}
// p421 (martin): the video plays ON the TV screen (a live page laid exactly over the screen); Big screen only if you want
function homeTvSrc() { let i = 0; try { i = Math.max(0, HOME_TV_SOURCES.findIndex(([n]) => n === localStorage.getItem('iba-home-tv-src'))); } catch (_) {} return i; }
function homeTvPlay(hit) {
  const tv = homeTvs.find((t) => t.hit === hit) || (!hit ? homeTvs.find(t => !t.office) : null);
  if (!tv || (tv.office && (!tv.group?.visible || !privateOfficeTvAt(tv.corners[0].clone().lerp(tv.corners[2], .5))))) return;
  if (homeTvOn === tv) return; homeTvStop();
  const host = canvas.parentElement; if (!host) return;
  const el = document.createElement('div'); el.className = 'iba-home-tvlive';
  el.innerHTML = '<iframe allow="autoplay; encrypted-media" referrerpolicy="no-referrer"></iframe><div class="iba-tvlive-bar"><button type="button" data-k="big">Big screen</button><button type="button" data-k="src"></button><button type="button" data-k="stop">Turn off</button></div>';
  const frame = el.querySelector('iframe'), src = el.querySelector('[data-k="src"]');
  const load = (i) => { frame.src = HOME_TV_SOURCES[i][1]; src.textContent = 'Source: ' + HOME_TV_SOURCES[i][0]; try { if (!tv.office) localStorage.setItem('iba-home-tv-src', HOME_TV_SOURCES[i][0]); } catch (_) {} };
  el.querySelector('[data-k="big"]').onclick = () => { homeTvStop(); openHomeTv(tv.office); };
  el.querySelector('[data-k="stop"]').onclick = () => homeTvStop();
  src.onclick = () => load((homeTvSrc() + 1) % HOME_TV_SOURCES.length);
  if (tv.office) { load(0); src.hidden = true; }
  else load(homeTvSrc());
  host.appendChild(el); homeTvEl = el; homeTvOn = tv;
  const bar = el.querySelector('.iba-tvlive-bar'); bar.className = 'iba-home-tvctl'; bar.insertAdjacentHTML('afterbegin', '<b>TV</b>'); document.body.appendChild(bar); homeTvBar = bar; // p428: controls under the screen, never over the picture
  homeTvTick();
}
let homeTvBar = null;
function homeTvStop() { if (homeTvEl) { const f = homeTvEl.querySelector('iframe'); if (f) f.src = 'about:blank'; homeTvEl.remove(); } homeTvBar?.remove(); homeTvBar = null; homeTvEl = null; homeTvOn = null; }
const HTV_W = 1280, HTV_H = 720, _htv = new THREE.Vector3();
function homeTvTick() {
  if (!homeTvEl || !homeTvOn) return;
  const frame = homeTvEl.firstChild, w = canvas.clientWidth, h = canvas.clientHeight,
    g = homeTvOn.office ? homeTvOn.group : homeGroups['f' + homeTvOn.fl];
  const tvCenter = homeTvOn.corners[0].clone().lerp(homeTvOn.corners[2], .5);
  if (homeTvOn.office && (!g?.visible || !privateOfficeTvAt(tvCenter) ||
      !deptFocusHas(tvCenter.x, tvCenter.z, .2, tvCenter.y) || homeOutside(controls.target.x, controls.target.z))) {
    homeTvStop(); return;
  }
  const q = []; let ok = !g || g.visible;
  for (const c of homeTvOn.corners) { _htv.copy(c).project(camera); if (_htv.z > 1 || _htv.z < -1) ok = false; q.push([(_htv.x + 1) / 2 * w, (1 - _htv.y) / 2 * h]); }
  if (ok) { const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]); if (Math.max(...xs) < 0 || Math.min(...xs) > w || Math.max(...ys) < 0 || Math.min(...ys) > h || Math.max(...xs) - Math.min(...xs) < 24) ok = false; }
  frame.style.visibility = ok ? 'visible' : 'hidden';
  if (homeTvBar) { const me = currentLoftPosition(), c = homeTvOn.corners[0], near = !!me && Math.abs((me.y || 0) - c.y + 1.3) < 2.2 && Math.hypot(me.x - c.x, me.z - c.z) < 8; homeTvBar.hidden = !near; // p428: only when you are near the TV
    const cmd = document.querySelector('#iba-office .iba-off-cmd'), r = cmd?.getBoundingClientRect(); homeTvBar.style.bottom = (r && r.height ? innerHeight - r.top + 8 : 24) + 'px'; }
  if (!ok) return;
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const G = (sx * dy2 - dx2 * sy) / den, H = (dx1 * sy - sx * dy1) / den, a = x1 - x0 + G * x1, b = x3 - x0 + H * x3, d = y1 - y0 + G * y1, e = y3 - y0 + H * y3;
  frame.style.transform = `matrix3d(${a / HTV_W},${d / HTV_W},0,${G / HTV_W},${b / HTV_H},${e / HTV_H},0,${H / HTV_H},0,0,1,0,${x0},${y0},0,1)`; // the page mapped onto the screen corners
  // p428: the TV buttons live in their own bar above the command area (homeTvBar)
}
function openHomeTv(officeTv = false) {
  const office = document.getElementById('iba-office');
  if (!office || !loftOwner() || document.getElementById('iba-home-tv')) return;
  clearWalkingKeys();
  let pick = 0; try { if (!officeTv) pick = Math.max(0, HOME_TV_SOURCES.findIndex(([n]) => n === localStorage.getItem('iba-home-tv-src'))); } catch (_) {}
  const d = document.createElement('dialog'); d.id = 'iba-home-tv'; d.setAttribute('aria-label', 'TV');
  d.innerHTML = '<div class="iba-tv-bar"><b>IrwFlix</b><span class="iba-tv-src"></span><a class="iba-tv-tab" target="_blank" rel="noopener">Open in new tab</a><button type="button" class="iba-tv-x">Close</button></div><iframe allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="no-referrer"></iframe><p class="iba-tv-hint">Blank screen? The site may refuse to show inside another page, or this PC is not on your network / Tailscale. Use Open in new tab.</p>';
  const frame = d.querySelector('iframe'), tab = d.querySelector('.iba-tv-tab'), src = d.querySelector('.iba-tv-src');
  const show = (i) => { pick = i; frame.src = HOME_TV_SOURCES[i][1]; tab.href = HOME_TV_SOURCES[i][1]; try { if (!officeTv) localStorage.setItem('iba-home-tv-src', HOME_TV_SOURCES[i][0]); } catch (_) {} src.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i)); };
  (officeTv ? HOME_TV_SOURCES.slice(0, 1) : HOME_TV_SOURCES).forEach(([n], i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.onclick = () => show(i); src.append(b); });
  d.querySelector('.iba-tv-x').onclick = () => d.close();
  d.onclose = () => { frame.src = 'about:blank'; d.remove(); }; // stops the video
  office.append(d); show(pick); d.showModal();
}
function homePicker(title, items) {
  const office = document.getElementById('iba-office'); if (!office || document.getElementById('iba-home-menu')) return;
  clearWalkingKeys();
  const d = document.createElement('dialog'); d.id = 'iba-home-menu'; d.innerHTML = '<h3>' + esc(title) + '</h3>';
  for (const [label, fn, off] of [...items, ['Cancel', () => {}]]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.disabled = !!off; b.onclick = () => { d.close(); fn(); }; d.append(b); }
  d.onclose = () => d.remove(); office.append(d); d.showModal();
}
function openHomeStairPicker(from) { homePicker('Stairs', [['Up to the 2nd floor', () => startHomeStairs(from, true)], ['Down to the ground floor', () => startHomeStairs(from, false)]]); }
const HOME_FLOOR_NAMES = { '-1': 'Basement · game room', 0: 'Ground floor', 1: '1st floor', 2: '2nd floor' };
const hfy = (fl) => fl === -1 ? loftStops[-1].y : HFY[fl];
function openHomeLift(from) { homePicker('Lift', [2, 1, 0, -1].map((fl) => [HOME_FLOOR_NAMES[fl] + (fl === from.floor ? ' · Here' : ''), () => startHomeLift(from, fl), fl === from.floor])); }
function startHomeLift(from, floor) {
  const L = HOME_LIFT, door = HP((L.x0 + L.x1) / 2, L.y0 - 1.6), cab = HP((L.x0 + L.x1) / 2, (L.y0 + L.y1) / 2);
  const path = routeLoft(from, ...door, from.floor);
  if (!path) { window.ibaOfficeLog?.('No clear route to the lift.'); return; }
  homeLiftY = hfy(from.floor);
  const steps = [...path.map(([x, z]) => ({ x, y: from.y, z })), { x: cab[0], y: hfy(from.floor), z: cab[1] }, { x: cab[0], y: hfy(floor), z: cab[1], homeRide: true }, { x: door[0], y: hfy(floor), z: door[1] }];
  interaction = null; loftPosition = from; loftTrip = { steps, floor, kind: 'home lift' };
}
function homeBotBed(ap) { if (!LOFT || ap.human || !loftOwner() || !window.ibaOfficeBotHome?.has?.(ap.name)) return null; return homeBeds[ap.name] || null; }

// p326 (martin): carpet in the private offices, both floors (meeting rooms, pantry, toilets, lounge and the open
// floor keep the tiles). Rooms are inset a little so the carpet stops under the glass / wall line.
const LOFT_CARPET_ROOMS = ['acc', 'spare', 'hr', 'it', 'qs', 'proc', 'irwin', 'coo', 'md', 'fin', 'pd', 'mep'];
function loftCarpets() {
  const lay = (x0, z0, x1, z1, y) => lbox(x1 - x0, .006, z1 - z0, M.loftCarpet, (x0 + x1) / 2, y + .012, (z0 + z1) / 2);
  for (const id of LOFT_CARPET_ROOMS) {
    const r = ROOMS.find((q) => q.id === id); if (!r) continue;
    const y = r.lv ? LMZ : 0, i = .04, x0 = r.x0 + i, z0 = r.z0 + i, x1 = r.x1 - i, z1 = r.z1 - i;
    if (id === 'md') lay(x0, -3.4 + i, x1, z1, y); // p459: the private WC is the full width now and keeps its tiles
    else if (id === 'irwin') {
      for (const [xa, xb, za, zb] of privateLiftFloorRects(x0, z0, x1, z1)) lay(xa, za, xb, zb, y);
    } else lay(x0, z0, x1, z1, y);
  }
}
// p276: which loft room an app person belongs to (the old Site room is split by job: DC, Draftsman / QS, Site)
const LOFT_ROOMMAP = { md: 'md', coo: 'coo', pd: 'pd', meet: 'board', spA: 'mep', fin: 'fin', meet2: 'meet2', bot: 'bots', it: 'it', log: 'log', archive: 'it',
  acc: 'acc', spB: 'spare', hrd: 'hr', site: 'site', wh: 'wh', hr: 'proc', me: 'irwin', qs: 'qs', break: 'lounge', rec: 'rec', pantry: 'pantry', wc: 'men', wcl: 'men', wca: 'men', wcw: 'men' };
function loftRoomOf(ap) {
  if (!ap.human && LOFT_CUBICLE_BOTS.includes(ap.name)) return 'bots';
  if (ap.dept === 'draft') return 'draft'; // p287: Setup > Draftsman
  if (ap.room === 'site') { const p = String(ap.pos || '').toLowerCase(); return /draft|\bqs\b|quantity/.test(p) ? 'draft' : /\bdc\b|document/.test(p) ? 'dc' : 'site'; }
  return LOFT_ROOMMAP[ap.room] || 'hall';
}
// where someone who is up (not in a chair) stands: inside their own room, a fixed spot per person
function loftStand(ap) {
  const r = roomById(loftRoomOf(ap)) || roomById('hall'); let h = 7; for (const c of String(ap.name || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const fx = ((h & 255) / 255 - .5) * Math.min(1.6, r.w - 1), fz = (((h >> 8) & 255) / 255 - .5) * Math.min(1.6, r.d - 1);
  return [r.sx != null ? r.sx + fx * .5 : r.cx + fx, r.lv ? LMZ : 0, r.sz != null ? r.sz + fz * .5 : r.cz + fz];
}
// cabinets with a red number: their place in the loft [x, floor y, z]
const LOFT_CABS = { rec: [-1.4, 0, 7.6], bot: [-1.5, 0, 3.85], log: [11.0, 0, 4.9], acc: [-14.7, 0, -8.6], rep: [-14.7, 0, -7.6], md: [-14.75, LMZ, 7.6], coo: [-14.75, LMZ, -7.6] };

/* ---------- people ---------- */
const PEOPLE = {
  'IRWIN': { role: 'Super Admin · Invoice Management', room: 'IRWIN', g: 'm', tint: 0x2b3446, open: 14 },
  'Hafiz': { role: 'Reception · New entries', room: 'Reception', g: 'm', tint: 0x3a3a3c, open: 6 },
  'Rina': { role: 'Bot 1 · Reception: collects Hafiz\'s jobs into Under Review', room: 'Reception', g: 'f', bot: 0x1E7E75, open: 6 },
  'Sami': { role: 'Bot 2 · Sorting: For SRV to site DC, Report to Accounts', room: 'Walking', g: 'm', bot: 0x8A6A2E, open: 3 },
  'Rafi': { role: 'Bot 3 · Printing: Ready to Print, ESN stickers', room: 'IRWIN', g: 'm', bot: 0x2F5F9C, open: 2 },
  'Ana': { role: 'Bot 4 · Accounts: finds any invoice, PO or vendor', room: 'Information', g: 'f', bot: 0xA34676, open: 0 },
  'IT Support': { role: 'IT · computers, network and the bots\' server', room: 'IT room', g: 'm', tint: 0x2d3a4a, open: 0 },
  'Gio': { role: 'Reports · IPC', room: 'Accounts', g: 'm', tint: 0x473c33, open: 9 },
  'Aslam': { role: 'Accounts', room: 'Accounts', g: 'm', tint: 0x2a2a2d, open: 5 },
  'Accounts 2': { role: 'Accounts', room: 'Accounts', g: 'f', tint: 0x5b4a3e, open: 11 },
  'Accounts 3': { role: 'Accounts', room: 'Accounts', g: 'm', tint: 0x55504a, open: 4 },
  'Accounts 4': { role: 'Accounts', room: 'Accounts', g: 'f', tint: 0x24262b, open: 8 },
  'Managing Director': { role: 'Managing Director', room: 'Managing Director', g: 'm', hair: 0x8a8580, tint: 0x1f2329, open: 2 },
  'COO': { role: 'COO', room: 'COO', g: 'f', tint: 0x1f2329, open: 2 },
  'E. Bara': { role: 'Project Director', room: 'Project Director', g: 'm', tint: 0x4b4136, open: 1 },
  'MEP Manager': { role: 'MEP Manager', room: 'MEP Manager', g: 'm', tint: 0x30394a, open: 3 },
  'Mustafa': { role: 'Finance', room: 'Finance', g: 'm', tint: 0x2e2e33, open: 6 },
  'HR Officer': { role: 'HR', room: 'HR Office', g: 'f', tint: 0x47505c, open: 0 },
  'HR Assistant': { role: 'HR', room: 'HR Office', g: 'm', tint: 0x3b4252, open: 0 },
  'Procurement Lead': { role: 'Procurement lead', room: 'Procurement', g: 'm', tint: 0x2f3540, open: 4 },
  'Procurement 2': { role: 'Procurement', room: 'Procurement', g: 'f', tint: 0x3d3530, open: 3 },
  'Architect': { role: 'Architect', room: 'Procurement', g: 'm', tint: 0x5a5249, open: 0 },
  'Designer': { role: 'Designer', room: 'Procurement', g: 'f', tint: 0x2c3442, open: 0 },
  'Site DC 1': { role: 'Site document controller', room: 'Site · DC · QS', g: 'm', tint: 0x2f3540, open: 12 },
  'Site DC 2': { role: 'Site document controller', room: 'Site · DC · QS', g: 'f', tint: 0x47505c, open: 9 },
  'QS': { role: 'Site QS', room: 'Site · DC · QS', g: 'm', tint: 0x5a5249, open: 2 },
  'Head Draftsman': { role: 'Head draftsman', room: 'Site · DC · QS', g: 'm', tint: 0x3e4a3f, open: 0 },
  'Store keeper': { role: 'Warehouse store keeper', room: 'Warehouse', g: 'm', tint: 0x3e4a3f, open: 0 },
  'Imran': { role: 'Logistics', room: 'Logistics', g: 'm', tint: 0x3e4a3f, open: 4 },
  'Suhil': { role: 'Logistics', room: 'Logistics', g: 'm', tint: 0x4b4136, open: 5 },
  'Site PM': { role: 'Site project manager', room: 'Boardroom', g: 'm', tint: 0x1f2329, open: 1 },
  'Consultant': { role: 'Visitor · consultant', room: 'Boardroom', g: 'f', tint: 0x2e2e33, open: 0 },
  'Vendor': { role: 'Visitor · vendor', room: 'Boardroom', g: 'm', tint: 0x55504a, open: 0 },
  'Visitor': { role: 'Visitor', room: 'Lounge', g: 'm', tint: 0x30394a, open: 0 },
  'Site DC 3': { role: 'Site document controller', room: 'Walking', g: 'm', tint: 0x2f3540, open: 7 },
  'Courier': { role: 'Visitor · documents', room: 'Walking', g: 'f', tint: 0x3d3530, open: 0 },
};
function P(n) { return n; }
const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'HeadTop_End', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftHandMiddle1', 'RightArm', 'RightForeArm', 'RightHand', 'RightHandMiddle1', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
function boneMap(root) { const m = {}; root.traverse(o => { if (o.isBone) { const k = o.name.replace(/^mixamorig:?/, ''); if (BONES.includes(k)) m[k] = o; } }); return m; }
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _d = new THREE.Vector3();
function aim(b, bone, child, dir, rootQ) {
  const B = b[bone], C = b[child]; if (!B || !C) return;
  B.updateWorldMatrix(true, true);
  B.getWorldPosition(_a); C.getWorldPosition(_b); _b.sub(_a).normalize();
  _d.copy(dir).normalize().applyQuaternion(rootQ);
  _q.setFromUnitVectors(_b, _d); B.getWorldQuaternion(_q2); _q.multiply(_q2);
  B.parent.getWorldQuaternion(_q2).invert(); B.quaternion.copy(_q2.multiply(_q));
  B.updateWorldMatrix(false, true);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function pose(p, kind, t = 0) {
  if (p.cute) return;
  if (p.rb) { if (!p.waving || kind === 'walk') { if (kind === 'walk') p.waving = false; rbSet(p, kind); } return; } // p251
  const b = p.bones, q = p.root.getWorldQuaternion(_rq).clone();
  if (kind === 'walk') {
    const s = Math.sin(t), c = Math.cos(t);
    aim(b, 'Spine', 'Spine1', V(0, 1, .04), q); aim(b, 'Head', 'HeadTop_End', V(0, 1, .05), q);
    for (const [side, sg, ph] of [['Left', 1, 0], ['Right', -1, PI]]) {
      const ss = Math.sin(t + ph), a = .42 * ss, bend = .12 + .7 * Math.max(0, Math.sin(t + ph + 1.4));
      aim(b, side + 'UpLeg', side + 'Leg', V(0, -Math.cos(a), Math.sin(a)), q);
      aim(b, side + 'Leg', side + 'Foot', V(0, -Math.cos(a - bend), Math.sin(a - bend)), q);
      aim(b, side + 'Foot', side + 'ToeBase', V(0, -.45, 1), q);
      const sw = -.34 * ss;
      aim(b, side + 'Arm', side + 'ForeArm', V(sg * .12, -Math.cos(sw), Math.sin(sw)), q);
      aim(b, side + 'ForeArm', side + 'Hand', V(sg * .06, -Math.cos(sw + .35), Math.sin(sw + .35)), q);
      aim(b, side + 'Hand', side + 'HandMiddle1', V(0, -1, .1), q);
    }
    return;
  }
  if (['stand', 'wash', 'fridge', 'plant'].includes(kind)) {
    aim(b, 'Spine', 'Spine1', V(0, 1, .02), q); aim(b, 'Head', 'HeadTop_End', V(Math.sin(t * .5) * .06, 1, .04), q);
    for (const [side, sg] of [['Left', 1], ['Right', -1]]) {
      aim(b, side + 'UpLeg', side + 'Leg', V(sg * .04, -1, .01), q); aim(b, side + 'Leg', side + 'Foot', V(sg * .02, -1, -.02), q); aim(b, side + 'Foot', side + 'ToeBase', V(0, -.45, 1), q);
      aim(b, side + 'Arm', side + 'ForeArm', V(sg * .13, -1, .02), q); aim(b, side + 'ForeArm', side + 'Hand', V(sg * .05, -1, .14), q); aim(b, side + 'Hand', side + 'HandMiddle1', V(0, -1, .08), q);
    }
    if (kind === 'wash' || kind === 'fridge' || kind === 'plant') {
      const washing = kind === 'wash';
      for (const [side, sign] of [['Left', 1], ['Right', -1]]) {
        if (!washing && side === 'Left') continue;
        aim(b, side + 'Arm', side + 'ForeArm', V(sign * .20, -.72, .62), q);
        aim(b, side + 'ForeArm', side + 'Hand',
          V(-sign * .33 + Math.sin(t * 9) * (washing ? .14 : .05), .18, 1), q);
      }
    }
    return;
  }
  const typing = kind === 'type';
  aim(b, 'Spine', 'Spine1', V(0, 1, typing ? .1 : .02), q);
  aim(b, 'Head', 'HeadTop_End', V(Math.sin(t) * .08, 1, typing ? .22 + Math.sin(t * .7) * .05 : .06), q);
  for (const [side, sg] of [['Left', 1], ['Right', -1]]) {
    aim(b, side + 'UpLeg', side + 'Leg', V(sg * .09, -.08, 1), q);
    aim(b, side + 'Leg', side + 'Foot', V(sg * .02, -1, .1), q);
    aim(b, side + 'Foot', side + 'ToeBase', V(0, -.3, 1), q);
    if (typing) {
      aim(b, side + 'Arm', side + 'ForeArm', V(sg * .2, -.9, .3), q);
      aim(b, side + 'ForeArm', side + 'Hand', V(-sg * .25, .02, 1), q);
      aim(b, side + 'Hand', side + 'HandMiddle1', V(-sg * .1, -.25, 1), q);
    } else {
      aim(b, side + 'Arm', side + 'ForeArm', V(sg * .18, -.95, .2), q);
      aim(b, side + 'ForeArm', side + 'Hand', V(-sg * .3, -.15, 1), q);
      aim(b, side + 'Hand', side + 'HandMiddle1', V(-sg * .2, -.3, 1), q);
    }
  }
}
const people = [];
const WORKWEAR = {
  polo: { label: 'Polo with pocket', top: 0x205d61, bottom: 0x334b65 },
  coat: { label: 'Office coat', top: 0x354858, bottom: 0x222a33 },
  suit: { label: 'Office suit', top: 0x292e39, bottom: 0x292e39 },
  thobe: { label: 'Thobe', top: 0xe7e1d6, bottom: 0xe7e1d6 },
  vest: { label: 'Construction vest', top: 0x2e3b45, bottom: 0x38434b }
};
const HAIR_OPTIONS = { default: 'Natural', black: 'Black', brown: 'Brown', grey: 'Grey' };
const HAIR_COLORS = { black: 0x292522, brown: 0x5b3623, grey: 0x8a8580 };
const wearableMaterials = new Map();
function wearable(person, bone, geometry, color, position) {
  if (!wearableMaterials.has(color)) wearableMaterials.set(color, std({ color, roughness: .78 }));
  const piece = new THREE.Mesh(geometry, wearableMaterials.get(color));
  piece.userData.officeWearable = true;
  piece.position.copy(position); piece.castShadow = true;
  person.root.add(piece); piece.updateMatrixWorld(true); bone.attach(piece);
}
function addWorkwearPieces(person, info) {
  const { Hips, Spine2, Head, HeadTop_End, LeftArm, RightArm } = person.bones;
  person.root.updateMatrixWorld(true);
  const position = (bone) => bone.getWorldPosition(new THREE.Vector3());
  if (info.workwear === 'thobe' && Hips) {
    const hip = position(Hips);
    wearable(person, Hips, new THREE.CylinderGeometry(.17, .21, .64, 20, 1, true), 0xe7e1d6, hip.add(new THREE.Vector3(0, -.28, 0)));
  }
  if (info.workwear === 'vest' && Spine2 && LeftArm && RightArm) {
    const chest = position(Spine2); chest.y -= .06;
    const width = THREE.MathUtils.clamp(position(LeftArm).distanceTo(position(RightArm)) * .95, .29, .43);
    for (const side of [-1, 1]) {
      const front = chest.clone().add(new THREE.Vector3(0, 0, .107 * side));
      wearable(person, Spine2, new THREE.BoxGeometry(width, .32, .022), 0xf0a520, front);
      wearable(person, Spine2, new THREE.BoxGeometry(width, .028, .01), 0xe2e5dc, front.clone().add(new THREE.Vector3(0, -.078, .015 * side)));
      for (const x of [-width * .25, width * .25]) wearable(person, Spine2, new THREE.BoxGeometry(.022, .31, .01), 0xe2e5dc, front.clone().add(new THREE.Vector3(x, 0, .015 * side)));
    }
  }
  if (info.helmet && Head && HeadTop_End) {
    const top = position(HeadTop_End), head = position(Head);
    const radius = Math.max(.085, top.distanceTo(head) * .57);
    const center = top.clone().lerp(head, .33);
    const shell = new THREE.SphereGeometry(radius, 20, 12, 0, TAU, 0, PI / 2);
    shell.scale(1, .73, 1.08);
    wearable(person, Head, shell, 0xf2c329, center);
    wearable(person, Head, new THREE.CylinderGeometry(radius * 1.18, radius * 1.18, .015, 24), 0xf2c329, center.clone().add(new THREE.Vector3(0, -.007, .015)));
  }
}
function disposeProfilePieces(person) {
  person.root.traverse((piece) => {
    if (piece.userData.workwearMaterial) piece.material.dispose();
    if (piece.userData.officeWearable || piece === person.hit) piece.geometry.dispose();
  });
  person.hit.material.dispose();
}
// The imported top is a tuxedo mesh. Build a replacement on the same skeleton
// so casual workwear changes its silhouette and still follows the seated/walk poses.
function replaceFormalTop(person, color, style) {
  const shortSleeves = style === 'polo';
  let source = null;
  person.inner.traverse((mesh) => {
    if (!source && mesh.isSkinnedMesh && /Outfit_Top/.test(mesh.material.name)) source = mesh;
  });
  const b = person.bones;
  if (!source || !['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand'].every((name) => b[name] && source.skeleton.bones.includes(b[name]))) return;
  person.root.updateMatrixWorld(true);
  const point = (name) => source.worldToLocal(b[name].getWorldPosition(new THREE.Vector3()));
  const joint = (name) => source.skeleton.bones.indexOf(b[name]);
  const geometrySet = () => ({ positions: [], indices: [], joints: [], weights: [] });
  const cloth = geometrySet(), skin = geometrySet(), collar = geometrySet(), detail = geometrySet();
  function patch(data, points, bone = 'Spine2') {
    const offset = data.positions.length / 3;
    for (const point of points) {
      data.positions.push(...point); data.joints.push(joint(bone), 0, 0, 0); data.weights.push(1, 0, 0, 0);
    }
    for (let i = 1; i < points.length - 1; i++) data.indices.push(offset, offset + i, offset + i + 1);
  }
  function tube(data, rings, u, v) {
    const sides = 28, offset = data.positions.length / 3;
    rings.forEach(({ center, width, depth, bone, next = bone, mix = 0 }, row) => {
      for (let i = 0; i < sides; i++) {
        const angle = i / sides * TAU;
        const p = center.clone().addScaledVector(u, Math.cos(angle) * width).addScaledVector(v, Math.sin(angle) * depth);
        data.positions.push(p.x, p.y, p.z);
        data.joints.push(joint(bone), joint(next), 0, 0);
        data.weights.push(1 - mix, mix, 0, 0);
        if (!row) continue;
        const a = offset + (row - 1) * sides + i, d = offset + (row - 1) * sides + (i + 1) % sides;
        data.indices.push(a, a + sides, d, d, a + sides, d + sides);
      }
    });
  }
  const hip = point('Hips'), neck = point('Neck'), head = point('Head');
  const shoulder = point('LeftArm').lerp(point('RightArm'), .5);
  const width = point('LeftArm').distanceTo(point('RightArm')) * .59;
  const torsoRing = (y, width, depth, bone, next, mix) => ({
    center: new THREE.Vector3(hip.x, y, shoulder.z + .014), width, depth, bone, next, mix
  });
  const side = new THREE.Vector3(1, 0, 0), front = new THREE.Vector3(0, 0, 1);
  // Keep the untucked hem centered on the hips and outside the waistband.
  const hem = (offset, width, depth, next = 'Hips', mix = 0) => ({
    center: new THREE.Vector3(hip.x, hip.y + offset, hip.z + .012),
    width, depth, bone: 'Hips', next, mix
  });
  tube(cloth, [
    ...(style === 'thobe' ? [
      torsoRing(hip.y - .1, width * .80, .101, 'Hips'),
      torsoRing(hip.y + .035, width * .81, .112, 'Hips', 'Spine', .42)
    ] : [
      hem(-.164, .212, .152),
      hem(-.13, .218, .160),
      hem(-.065, .212, .163),
      hem(.025, .204, .165, 'Spine', .30),
      hem(.125, .190, .158, 'Spine', .76)
    ]),
    torsoRing(point('Spine1').y, width * .84, .108, 'Spine1'),
    torsoRing(shoulder.y - .075, width, .114, 'Spine2'),
    torsoRing(shoulder.y - .022, width * .99, .105, 'Spine2'),
    torsoRing(shoulder.y + .008, width * .87, .093, 'Spine2'),
    torsoRing(shoulder.y + (neck.y - shoulder.y) * .65, width * .52, .077, 'Spine2', 'Neck', .2),
    torsoRing(neck.y + .019, .083, .069, 'Neck')
  ], side, front);
  const chestZ = shoulder.z + .014;
  const decoration = (x, y, z) => [hip.x + x, y, chestZ + z];
  if (shortSleeves) {
    // Folded collar points and a raised pocket, both fitted over the front of the shirt.
    for (const sign of [-1, 1]) patch(collar, [
      decoration(sign * .029, neck.y + .01, .071),
      decoration(sign * .075, neck.y - .012, .065),
      decoration(sign * .079, neck.y - .067, .099),
      decoration(sign * .018, neck.y - .044, .109)
    ]);
    patch(collar, [
      decoration(-.011, neck.y - .035, .111), decoration(.011, neck.y - .035, .111),
      decoration(.011, shoulder.y - .054, .12), decoration(-.011, shoulder.y - .054, .12)
    ]);
    const pocketY = shoulder.y - .09, innerPocket = width * .25, outerPocket = width * .59;
    patch(detail, [
      decoration(innerPocket, pocketY, .112), decoration(outerPocket, pocketY, .099),
      decoration(outerPocket, pocketY - .068, .098), decoration((innerPocket + outerPocket) / 2, pocketY - .079, .108),
      decoration(innerPocket, pocketY - .068, .113)
    ]);
  } else if (style === 'suit' || style === 'coat') {
    for (const sign of [-1, 1]) patch(collar, [
      decoration(sign * .051, neck.y - .012, .075), decoration(sign * .089, shoulder.y - .014, .104),
      decoration(sign * .063, shoulder.y - .072, .12), decoration(sign * .015, shoulder.y - .185, .116)
    ]);
  }
  tube(collar, [
    torsoRing(neck.y - .022, .097, .080, 'Spine2', 'Neck', .25),
    torsoRing(neck.y + .014, .088, .073, 'Spine2', 'Neck', .85),
    torsoRing(neck.y + .038, .076, .064, 'Neck'),
    torsoRing(neck.y + .041, .064, .055, 'Neck')
  ], side, front);
  // Blend the neck into the collar and overlap the underside of the head.
  // Both ends follow the skeleton when the avatar looks around or sits.
  const neckRing = (fraction, width, depth, bone, next, mix) => ({
    center: neck.clone().lerp(head, fraction), width, depth, bone, next, mix
  });
  tube(skin, [
    neckRing(-.45, .068, .058, 'Spine2', 'Neck', .65),
    neckRing(.08, .061, .053, 'Neck'),
    neckRing(.42, .049, .044, 'Neck', 'Head', .25),
    neckRing(.72, .048, .045, 'Neck', 'Head', .65),
    neckRing(1.04, .055, .048, 'Head')
  ], side, front);
  for (const arm of ['Left', 'Right']) {
    const upper = arm + 'Arm', fore = arm + 'ForeArm', hand = arm + 'Hand';
    const a = point(upper), f = point(fore), h = point(hand);
    const axis = f.clone().sub(a).normalize(), u = new THREE.Vector3(0, 0, 1);
    const v = u.clone().cross(axis).normalize(); u.copy(axis).cross(v).normalize();
    const ring = (center, radius, bone, next, mix) => ({ center, width: radius, depth: radius, bone, next, mix });
    const start = a.clone().lerp(f, -.25), cuff = a.clone().lerp(f, .49);
    if (shortSleeves) {
      const sleeveRoot = a.clone().lerp(shoulder, .42);
      tube(cloth, [ring(sleeveRoot, .04, 'Spine2'),
        ring(a.clone().lerp(shoulder, .22), .058, 'Spine2', upper, .25),
        ring(a, .066, 'Spine2', upper, .55),
        ring(a.clone().lerp(f, .18), .067, upper),
        ring(a.clone().lerp(f, .35), .063, upper), ring(cuff, .058, upper),
        ring(cuff.clone().lerp(a, .035), .055, upper)], u, v);
      tube(skin, [ring(cuff.clone().lerp(a, .05), .056, upper), ring(f, .048, upper, fore, .5),
        ring(f.clone().lerp(h, .69), .037, fore), ring(h, .031, fore, hand, .35)], u, v);
    } else {
      tube(cloth, [ring(start, .002, 'Spine2', upper, .2), ring(a, .079, 'Spine2', upper, .65), ring(a.clone().lerp(f, .22), .077, upper),
        ring(f, .064, upper, fore, .5), ring(h, .043, fore, hand, .25)], u, v);
    }
  }
  function addSkinMesh(data, tint) {
    if (!data.indices.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(data.joints, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(data.weights, 4));
    geometry.setIndex(data.indices); geometry.computeVertexNormals();
    const mesh = new THREE.SkinnedMesh(geometry, std({ color: tint, roughness: .9, side: THREE.DoubleSide }));
    mesh.position.copy(source.position); mesh.quaternion.copy(source.quaternion); mesh.scale.copy(source.scale);
    source.parent.add(mesh); mesh.bind(source.skeleton, source.bindMatrix);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    mesh.userData.officeWearable = true; mesh.userData.workwearMaterial = true;
  }
  addSkinMesh(cloth, color);
  addSkinMesh(collar, new THREE.Color(color).multiplyScalar(.72));
  addSkinMesh(detail, new THREE.Color(color).multiplyScalar(.87));
  addSkinMesh(skin, 0xc99477);
  source.visible = false;
}
function applyWorkwear(person, style) {
  const wear = WORKWEAR[style] || WORKWEAR.polo;
  const top = person.info.shirtColor || wear.top;
  person.inner.traverse((mesh) => {
    if (!mesh.isMesh || !/Outfit_(Top|Bottom)/.test(mesh.material.name)) return;
    if (!mesh.userData.workwearMaterial) {
      mesh.material = mesh.material.clone();
      mesh.userData.workwearMaterial = true;
      // The original top artwork includes formal details. Use a plain fabric finish.
      mesh.material.map = mesh.material.normalMap = mesh.material.bumpMap = null;
      mesh.material.roughness = .9;
    }
    mesh.material.color.set(/Outfit_Top/.test(mesh.material.name) ? top : wear.bottom);
    mesh.material.needsUpdate = true;
  });
  replaceFormalTop(person, top, style);
}
/* ---------- p251 (martin approved the sample): realistic people = Microsoft Rocketbox avatars (MIT licence) with real
   motion clips (walk, stand, sit, desk, wave). Each look (~2-4 MB) is downloaded only when someone wearing it is in the
   office, then the browser keeps it. Until it arrives the person shows in the older body. Bots keep their own look. */
const RB_V = '18.0.0-p251'; // same as p251 so the 14 older looks are not downloaded again
// p252: 29 looks (was 14) so fewer people match; picked in Characters (saved online per person)
const RB_IRWIN = "Irwin_Custom";
const RB_NAME = { [RB_IRWIN]: "Irwin", Business_Male_01: 'Dark suit', Business_Male_02: 'Navy suit', Business_Male_03: 'Black suit', Business_Male_04: 'Waistcoat', Business_Male_05: 'Check suit',
  Business_Male_06: 'White shirt', Business_Male_07: 'Shirt + tie', Male_Adult_08: 'Blue shirt', Male_Adult_14: 'Smart casual', Male_Adult_02: 'Sweater', Male_Adult_12: 'Denim jacket',
  Male_Adult_04: 'Leather jacket', Male_Adult_05: 'Site jacket', Construction_Male_01: 'Site + helmet', Male_Adult_21: 'Thobe + ghutra', Male_Adult_19: 'Thobe + shemagh', Male_Adult_15: 'Thobe + cap',
  Business_Female_01: 'Trouser suit', Business_Female_02: 'Red blazer', Business_Female_03: 'Skirt suit', Business_Female_04: 'Pinstripe suit', Female_Adult_01: 'Pink blouse',
  Female_Adult_07: 'Brown jacket', Female_Adult_04: 'Leather jacket', Female_Adult_14: 'Wrap cardigan', Female_Adult_13: 'Grey vest', Female_Adult_09: 'Cardigan', Female_Adult_10: 'Abaya', Female_Adult_06: 'Hijab' };
const RB_M = ['Business_Male_01', 'Business_Male_02', 'Business_Male_03', 'Business_Male_04', 'Business_Male_05', 'Business_Male_06', 'Business_Male_07', 'Male_Adult_08', 'Male_Adult_14', 'Male_Adult_02', 'Male_Adult_12', 'Male_Adult_04'];
const RB_F = ['Business_Female_01', 'Business_Female_02', 'Business_Female_03', 'Business_Female_04', 'Female_Adult_01', 'Female_Adult_07', 'Female_Adult_04', 'Female_Adult_14', 'Female_Adult_13', 'Female_Adult_09', 'Female_Adult_10', 'Female_Adult_06'];
// clothes colours anyone can pick; the gold ones are IRWIN's only (with the gold ring and name tag)
const RB_COLS = ['#1E2A44', '#14161B', '#3A3F48', '#6B7280', '#D9DCE1', '#F3F1EC', '#5B3A29', '#8A6A4A', '#C8B79A', '#2E4A3A', '#3F6B52', '#5A2230', '#9B2C2C', '#2B5D8A', '#7FA7D9', '#4B3B6B'];
const RB_OWN_COLS = ['#C9A24A', '#8C6A1E', '#E8D3A0'];
const RB = { avs: {}, clips: { m: null, f: null }, wait: {}, mixers: new Set(), off: false, tints: new Map(), parts: new Map() };
const rbG = (av) => /Female/.test(av) ? 'f' : 'm';
function rbHash(s) { let h = 7; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
const rbHex = (c) => /^#[0-9a-f]{6}$/i.test(c || '') ? c.toUpperCase() : '';
function rbParse(s) { const [av, c1, c2] = String(s || '').split('|'); return { av: RB_NAME[av] ? av : '', c1: rbHex(c1), c2: rbHex(c2) }; }
const rbStr = (o) => o && o.av ? [o.av, o.c1 || '', o.c2 || ''].join('|').replace(/\|+$/, '') : '';
let rbMine = null; const RB_MINE_KEY = 'iba-office-rb-look-v1';
try { const v = rbParse(localStorage.getItem(RB_MINE_KEY)); if (v.av) rbMine = v; } catch (_) {}
window.ibaOfficeMyLook = () => rbStr(rbMine) || rbStr(rbSaved(myRealAvatar() || {})); // sent with my live position, so everyone sees it at once
const rbIsOwner = (ap) => !!ap && ap.human !== false && ap.room === 'me';
function rbIsIrwin(person) {
  if (!person || person.human === false) return false;
  const name = String(person.full || person.name || '').trim();
  const owner = typeof SUPER_ADMIN_NAME === 'undefined' ? 'Irwin' : SUPER_ADMIN_NAME;
  const normalize = typeof imNormalizeSuperAdminName === 'function' ? imNormalizeSuperAdminName :
    (value) => String(value || '').trim().toLowerCase();
  return !!name && normalize(name) === normalize(owner);
}
const rbOwner = () => (G?.people || []).find(rbIsOwner);
function rbSaved(ap) { const lk = lookFor(ap); return { av: RB_NAME[lk.rb] ? lk.rb : '', c1: rbHex(lk.c1), c2: rbHex(lk.c2) }; }
function rbAuto(ap, lk, avoid) {
  const f = lk.g === 'f', h = rbHash(ap.key || ap.full || ap.name);
  if (rbIsIrwin(ap)) return RB_IRWIN;
  if (rbIsOwner(ap) && !f) return 'Business_Male_02';
  let pick = '';
  if (!f && (lk.outfit === 'thobe' || ap.room === 'md' || ap.room === 'coo')) pick = ['Male_Adult_19', 'Male_Adult_21', 'Male_Adult_15'][h % 3];
  else if (lk.outfit === 'site' || ap.room === 'site' || ap.room === 'wh') pick = f ? 'Business_Female_01' : (h & 1 ? 'Male_Adult_05' : 'Construction_Male_01');
  else { const list = f ? RB_F : RB_M; pick = list[h % list.length]; if (pick === avoid) pick = list[(h + 1) % list.length]; }
  return pick === avoid ? (f ? 'Business_Female_03' : 'Business_Male_06') : pick;
}
function rbPick(ap, lk) { // what this person chose: my own browser, then live, then saved online
  let o = { av: '', c1: '', c2: '' };
  if (ap.me && rbMine) o = { ...rbMine }; else if (ap.rbLook) o = rbParse(ap.rbLook);
  if (!o.av) o = rbSaved(ap);
  return o;
}
let rbOwnCache = { t: 0, av: '' };
function rbOwnerLook() { const now = performance.now(); if (now - rbOwnCache.t < 1500) return rbOwnCache.av; const o = rbOwner(); const lk = o ? lookFor(o) : {}; rbOwnCache = { t: now, av: o ? (rbPick(o, lk).av || rbAuto(o, lk, '')) : '' }; return rbOwnCache.av; }
// the full look: model + 2 clothes colours. IRWIN's look and the gold colours are reserved for IRWIN.
function rbSpec(ap, lk) {
  const own = rbIsOwner(ap), mine = own ? '' : rbOwnerLook(), o = rbPick(ap, lk);
  if (o.av === RB_IRWIN && !rbIsIrwin(ap)) o.av = '';
  if (!own) { if (o.av && o.av === mine && !rbIsIrwin(ap)) o.av = ''; if (RB_OWN_COLS.includes(o.c1)) o.c1 = ''; if (RB_OWN_COLS.includes(o.c2)) o.c2 = ''; }
  if (!o.av) o.av = rbAuto(ap, lk, mine);
  return o;
}
function rbLookFor(ap, lk) { return rbSpec(ap, lk).av; }
/* clothes colours: the body texture (clothes + hands) is split once per look into its main colour groups; the biggest
   group is "Main" (suit / jacket / abaya), the next is "Second" (shirt / trousers). Skin is never changed. The fabric's
   own light and shade is kept, only the colour moves. */
function rbRGB2HSL(r, g, b) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; if (mx === mn) return [0, 0, l]; const d = mx - mn, s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h / 6, s, l]; }
function rbHSL2RGB(h, s, l) { if (!s) return [l, l, l]; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)]; }
function rbBodyMap(av) { let m = null; RB.avs[av]?.traverse((o) => { if (m || !o.isMesh) return; [].concat(o.material).forEach((x) => { if (!m && /_body$/.test(x.name) && x.map?.image) m = x.map; }); }); return m; }
function rbParts(av) {
  if (RB.parts.has(av)) return RB.parts.get(av);
  const map = rbBodyMap(av); if (!map) return null;
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(map.image, 0, 0, N, N);
  const px = g.getImageData(0, 0, N, N).data, S = [];
  for (let y = 0; y < N; y += 4) for (let x = 0; x < N; x += 4) { const i = (y * N + x) * 4; if (px[i] + px[i + 1] + px[i + 2] > 14) S.push([px[i], px[i + 1], px[i + 2]]); }
  const K = 5, C = [S[0] || [0, 0, 0]];
  while (C.length < K && S.length) { let best = null, bd = -1; for (let i = 0; i < S.length; i += 3) { let d = 1e9; for (const c of C) d = Math.min(d, (S[i][0] - c[0]) ** 2 + (S[i][1] - c[1]) ** 2 + (S[i][2] - c[2]) ** 2); if (d > bd) { bd = d; best = S[i]; } } C.push(best.slice()); }
  const cnt = new Array(K).fill(0);
  for (let it = 0; it < 10; it++) { const sum = C.map(() => [0, 0, 0]); cnt.fill(0);
    for (const s of S) { let bi = 0, bd = 1e9; for (let k = 0; k < K; k++) { const d = (s[0] - C[k][0]) ** 2 + (s[1] - C[k][1]) ** 2 + (s[2] - C[k][2]) ** 2; if (d < bd) { bd = d; bi = k; } } cnt[bi]++; sum[bi][0] += s[0]; sum[bi][1] += s[1]; sum[bi][2] += s[2]; }
    for (let k = 0; k < K; k++) if (cnt[k]) C[k] = sum[k].map((v) => v / cnt[k]); }
  const skin = C.map((c) => { const [h, s, l] = rbRGB2HSL(c[0] / 255, c[1] / 255, c[2] / 255); return h * 360 > 8 && h * 360 < 42 && s > .22 && s < .8 && l > .38; });
  // one cloth often splits into a lighter and a darker group (folds, stripes, checks): join groups that are close
  const grp = C.map((c, k) => k), find = (k) => (grp[k] === k ? k : (grp[k] = find(grp[k])));
  for (let a = 0; a < K; a++) for (let b = a + 1; b < K; b++) { if (skin[a] || skin[b]) continue; const dd = Math.sqrt((C[a][0] - C[b][0]) ** 2 + (C[a][1] - C[b][1]) ** 2 + (C[a][2] - C[b][2]) ** 2); if (dd < 52) grp[find(b)] = find(a); }
  const gc = {}, gL = {}; for (let k = 0; k < K; k++) { const r = find(k); gc[r] = (gc[r] || 0) + cnt[k]; gL[r] = (gL[r] || 0) + cnt[k] * rbRGB2HSL(C[k][0] / 255, C[k][1] / 255, C[k][2] / 255)[2]; }
  const order = Object.keys(gc).map(Number).filter((r) => !skin[r] && gc[r]).sort((a, b) => gc[b] - gc[a]);
  const res = { N, px, C, grp: C.map((c, k) => find(k)), gL: Object.fromEntries(Object.keys(gL).map((r) => [r, gL[r] / (gc[r] || 1)])), main: order[0] ?? -1, second: order[1] ?? -1 };
  RB.parts.set(av, res); return res;
}
function rbTint(av, c1, c2) {
  if (!c1 && !c2) return null; const key = av + '|' + c1 + '|' + c2; if (RB.tints.has(key)) return RB.tints.get(key);
  let out = null;
  try {
    const P = rbParts(av), map = rbBodyMap(av); if (!P || !map) return null;
    const { N, px, C } = P, tgt = {}; if (c1 && P.main >= 0) tgt[P.main] = c1; if (c2 && P.second >= 0) tgt[P.second] = c2;
    const T = {}, grp = P.grp, mL = C.map((c, k) => P.gL[grp[k]]);
    for (const k in tgt) { const c = new THREE.Color(tgt[k]); T[k] = rbRGB2HSL(c.r, c.g, c.b); }
    const cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d'); const img = g.createImageData(N, N), d = img.data;
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i], gg = px[i + 1], b = px[i + 2]; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
      let b1 = -1, d1 = 1e9, d2 = 1e9; for (let k = 0; k < C.length; k++) { const dd = (r - C[k][0]) ** 2 + (gg - C[k][1]) ** 2 + (b - C[k][2]) ** 2; if (dd < d1) { d2 = d1; d1 = dd; b1 = k; } else if (dd < d2) d2 = dd; }
      const t = T[grp[b1]]; if (!t) continue;
      const w = 1;
      const L = (Math.max(r, gg, b) + Math.min(r, gg, b)) / 510, dl = Math.max(-.22, Math.min(.22, (L - mL[b1]) * .65)), nl = Math.min(.95, Math.max(.04, t[2] + dl));
      const [nr, ng, nb] = rbHSL2RGB(t[0], t[1], nl);
      d[i] = r + (nr * 255 - r) * w; d[i + 1] = gg + (ng * 255 - gg) * w; d[i + 2] = b + (nb * 255 - b) * w;
    }
    g.putImageData(img, 0, 0);
    out = new THREE.CanvasTexture(cv); out.flipY = map.flipY; out.colorSpace = map.colorSpace; out.wrapS = map.wrapS; out.wrapT = map.wrapT; out.anisotropy = 4;
  } catch (e) { console.warn('Office: clothes colour', e); }
  RB.tints.set(key, out); return out;
}
function rbApplyTint(inner, av, c1, c2) {
  const t = rbTint(av, c1, c2); if (!t) return;
  inner.traverse((o) => { if (!o.isMesh) return; const one = !Array.isArray(o.material), mats = [].concat(o.material).map((x) => { if (!/_body$/.test(x.name)) return x; const m = x.clone(); m.map = t; return m; }); o.material = one ? mats[0] : mats; });
}
function rbClipKey(av) { return av === RB_IRWIN ? RB_IRWIN : rbG(av); }
function rbClips(g) {
  if (g === RB_IRWIN) {
    return RB.wait[g] ||= fetch('models/people/Irwin_Custom_clips.json?v=2') // p328: walk re-made upright (hips tucked, chest up)
      .then(r => { if (!r.ok) throw new Error('Irwin animation clips unavailable'); return r.json(); })
      .then(items => (RB.clips[g] = Object.fromEntries(Object.entries(items).map(([name, clip]) => [name, THREE.AnimationClip.parse(clip)]))))
      .catch(error => { delete RB.wait[g]; throw error; });
  }
  if (RB.clips[g]) return Promise.resolve(RB.clips[g]);
  const key = 'clips-' + g; if (RB.wait[key]) return RB.wait[key];
  return (RB.wait[key] = Promise.all(['walk', 'idle', 'sit', 'desk', 'wave'].map((k) => fetch('models/people/' + g + '_' + k + '.json?v=' + RB_V).then((r) => { if (!r.ok) throw new Error('clip ' + k); return r.json(); }).then((j) => { const c = THREE.AnimationClip.parse(j); c.tracks = c.tracks.filter((t) => !/^MotionExtractionHelper/.test(t.name)); if (k === 'walk') rbInPlace(c); return [k, c]; })))
    .then((list) => (RB.clips[g] = Object.fromEntries(list))));
}
// p256 (martin: "walking feels sliding / glitchy"): the walk clip carries the body 1.2-1.5 m forward inside the clip
// (Bip01 root bone) and snaps back every loop, on top of our own movement = slide + jerk. Take that forward travel
// out (walk in place) and remember the clip's own speed, so the steps can follow how fast the person really moves.
function rbInPlace(c) {
  const t = c.tracks.find((x) => x.name === 'Bip01.position'); if (!t || t.times.length < 2) return;
  const v = t.values, n = t.times.length, t0 = t.times[0], span = t.times[n - 1] - t0 || 1, drift = v[(n - 1) * 3 + 2] - v[2];
  for (let i = 0; i < n; i++) v[i * 3 + 2] -= drift * (t.times[i] - t0) / span;
  c.userData = { speed: Math.abs(drift) * .01 / (c.duration || span) }; // cm -> m per second (about 1.0 men, 1.2 women)
}
function rbWalkRate(p, speed) { // feet move as fast as the body: no gliding
  const a = p && p.rb && p.acts.walk; if (!a || !(speed >= 0)) return; const nat = a.getClip().userData?.speed || 1.2;
  const want = Math.min(2.6, Math.max(.7, speed / nat)); p.walkRate = p.walkRate == null ? want : p.walkRate + (want - p.walkRate) * .25; a.timeScale = p.walkRate;
}
function rbEnsure(av) {
  if (RB.off || !RB_NAME[av]) return Promise.reject(new Error('no look'));
  if (RB.avs[av] && RB.clips[rbClipKey(av)]) return Promise.resolve();
  if (RB.wait[av]) return RB.wait[av];
  return (RB.wait[av] = Promise.all([new GLTFLoader().loadAsync('models/people/' + av + '.glb?v=' + RB_V), rbClips(rbClipKey(av))]).then(([gl]) => {
    gl.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
    if (av === RB_IRWIN) {
      const bounds = new THREE.Box3().setFromObject(gl.scene);
      const size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
      if (!(size.y > 0) || !Number.isFinite(size.y)) throw new Error('Invalid Irwin model bounds');
      const group = new THREE.Group(), scale = 1.75 / size.y;
      gl.scene.scale.multiplyScalar(scale);
      gl.scene.position.multiplyScalar(scale).addScaledVector(new THREE.Vector3(center.x, bounds.min.y, center.z), -scale);
      group.add(gl.scene);
      RB.avs[av] = group;
    } else RB.avs[av] = gl.scene;
    if (av === rbMine?.av || (G && av === rbLookFor(myRealAvatar() || {}, lookFor(myRealAvatar() || {})))) setTimeout(() => window.ibaOfficeRefreshProfile?.(), 50);
    ACT.forEach((a, ap) => { if (a.rbWant === av && !a.p.rb) removeRealActor(ap, a); }); // rebuilt next frame in the new body
  }).catch((e) => { console.warn('Office: realistic person look not loaded', av, e); delete RB.wait[av]; throw e; }));
}
const RB_KIND = { type: 'desk', sit: 'sit', toilet: 'sit', walk: 'walk', wave: 'wave' };
function rbSet(p, kind, fade = .3) {
  const k = RB_KIND[kind] || 'idle'; if (p.rbCur === k) return; const a = p.acts[k]; if (!a) return;
  a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.timeScale = k === 'walk' ? (p.walkRate || 2) : 1;
  if (k !== 'walk' && k !== 'wave') a.time = (p.seed * 7.3) % (a.getClip().duration || 1);
  if (k === 'wave') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
  const old = p.rbCur && p.acts[p.rbCur];
  if (old && fade > 0) { a.play(); old.crossFadeTo(a, fade, false); } else { if (old) old.stop(); a.play(); }
  p.rbCur = k;
}
function rbWave(p) { if (!p?.rb || !p.acts.wave || p.rbCur === 'walk' || p.rbCur === 'sit' || p.rbCur === 'desk') return; p.waving = true; rbSet(p, 'wave', .25); }
function makeRBPerson(name, info) {
  const av = info.rb, g = rbG(av), inner = SkeletonUtils.clone(RB.avs[av]), root = new THREE.Group(); root.add(inner);
  if (av !== RB_IRWIN && (info.c1 || info.c2)) rbApplyTint(inner, av, info.c1 || '', info.c2 || ''); // p252: clothes colours
  const mixer = new THREE.AnimationMixer(inner); RB.mixers.add(mixer);
  const acts = {}; for (const [k, clip] of Object.entries(RB.clips[rbClipKey(av)] || {})) acts[k] = mixer.clipAction(clip);
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(.32, .32, 1.7, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = .85; root.add(hit); hit.userData.person = name;
  let pelvis = null, head = null; inner.traverse((o) => { if (o.isBone && (o.name === 'Bip01_Pelvis' || o.name === 'pelvis_09')) pelvis = o; if (o.isBone && (o.name === 'Bip01_Head' || o.name === 'head_0121')) head = o; });
  const top = { getWorldPosition: (v) => (head ? head.getWorldPosition(v) : root.getWorldPosition(v).setY(1.6)).add(V(0, .13, 0)) };
  const p = { name, root, inner, info, hit, mixer, acts, rb: av, g, bones: { Hips: pelvis, Head: head, HeadTop_End: top }, seed: rbHash(name) % 17, acc: 0 };
  mixer.addEventListener('finished', (e) => { if (e.action === acts.wave) { p.waving = false; p.rbCur = 'wave'; rbSet(p, p.pose || 'stand', .4); } });
  rbSet(p, 'stand', 0); mixer.update(0);
  return p;
}
// Fast mode: people far from the camera are animated less often, so a normal PC keeps up
let rbFrame = 0;
function rbTick(dt) {
  rbFrame++; const cam = camera.position, fast = quality === 'performance';
  for (let i = 0; i < people.length; i++) { const p = people[i]; if (!p.rb) continue; p.acc += dt; if (!p.root.visible) continue;
    const d = p.root.position.distanceTo(cam), every = p.rbCur === 'walk' || p.rbCur === 'wave' ? 1 : fast ? (d > 40 ? 6 : d > 22 ? 3 : 2) : (d > 45 ? 2 : 1);
    if ((rbFrame + i) % every) continue; p.mixer.update(p.acc); p.acc = 0; rbSeatLegs(p); }
}
// p251 (martin: "sitting is weird"): every seat is measured once: the cushion top under it (ray down) and the backrest
// behind it (ray back), so the hips sit ON the cushion, against the backrest, whatever the chair, sofa or armchair.
const seatRay = new THREE.Raycaster(); let seatSolids = null;
function seatFit(xf) {
  if (xf._fit) return xf._fit;
  if (!seatSolids || seatSolids.n !== scene.children.length) { seatSolids = []; scene.traverse((o) => { if ((o.isMesh || o.isInstancedMesh || o.isBatchedMesh) && !o.isSkinnedMesh && o.material && o.material.visible !== false && !o.userData.person && !o.userData.cab && !o.userData.interaction && !o.userData.ownRing) { let v = true; for (let q = o; q; q = q.parent) if (!q.visible) { v = false; break; } if (v) seatSolids.push(o); } }); seatSolids.n = scene.children.length; } // p254: every piece of furniture, also inside groups (was: only top level = nothing found)
  const fit = { top: .47, back: null };
  try {
    // p456 (martin: "how I sit should adapt to any sofa or chair"): several rays, not one, so mesh / slatted seats and backs
    // (gaps between the strips) are measured right: the cushion = the middle of the heights found, the back = the nearest hit
    const tops = [];
    for (const sx of [-.12, 0, .12]) for (const sz of [.04, .14]) {
      const o = xf.world(sx, 1.25, sz), down = xf.world(sx, 0, sz).sub(o).normalize(); seatRay.set(o, down); seatRay.far = 1.1;
      const h = seatRay.intersectObjects(seatSolids, false).find((x) => x.point.y > .15 && x.point.y < .85); if (h) tops.push(h.point.y); } // p443: low sofas too (was > .25)
    if (tops.length) { tops.sort((a, b) => a - b); fit.top = tops[Math.floor(tops.length / 2)]; }
    for (const sx of [-.1, 0, .1]) for (const up of [.2, .28, .36]) {
      const b0 = xf.world(sx, fit.top + up, .12), dir = xf.world(sx, fit.top + up, -1).sub(b0).normalize(); seatRay.set(b0, dir); seatRay.far = .75;
      const hb = seatRay.intersectObjects(seatSolids, false)[0]; if (hb) fit.back = Math.max(fit.back ?? -9, .12 - hb.distance); }
    // the cushion's front edge: step forward until the ray down no longer finds the cushion
    fit.front = null;
    for (let z = .04; z <= .9; z += .04) { let on = false;
      for (const sx of [-.12, 0, .12]) { const a = xf.world(sx, fit.top + .2, z); seatRay.set(a, V(0, -1, 0)); seatRay.far = .35;
        const hf = seatRay.intersectObjects(seatSolids, false)[0]; if (hf && Math.abs(hf.point.y - fit.top) < .07) { on = true; break; } }
      if (on) fit.front = z; else if (fit.front != null) break; }
    // p254 (martin: "their legs are inside the sofa"): the solid base under the cushion (sofa, armchair) - the shins must hang in front of it
    const f0 = (fit.front ?? .3) + .32, s0 = xf.world(0, .22, f0), sd = xf.world(0, .22, -1).sub(s0).normalize(); seatRay.set(s0, sd); seatRay.far = f0 + .2;
    const hs = seatRay.intersectObjects(seatSolids, false)[0]; fit.base = hs ? f0 - hs.distance : null;
  } catch (e) { console.warn('Office: seat fit', e); }
  if (fit.back == null && fit.front == null) return fit; // p254: nothing measured yet (furniture still loading) - measure again next time
  return (xf._fit = fit);
}
function makePerson(name, models, infoIn) { // p180: the real office passes the person's look
  const info = infoIn || PEOPLE[name] || { g: 'm' }; const src = models[info.g];
  if (info.bot) return makeCuteBot(name, info);
  if (info.rb && RB.avs[info.rb] && RB.clips[rbClipKey(info.rb)]) return makeRBPerson(name, info); // p251
  const inner = SkeletonUtils.clone(src.scene); const root = new THREE.Group(); root.add(inner);
  inner.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      if (/Headwear|Teeth/i.test(o.material.name) || o.name === 'Mesh' && info.g === 'm') o.visible = false;
      if (/Beard/.test(o.material.name) && rnd() < .5) o.visible = false;
    }
  });
  if (info.bot) botLook(inner, info.bot);
  inner.scale.setScalar(src.scale);
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(.32, .32, 1.7, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = .85; root.add(hit); hit.userData.person = name;
  const p = { name, root, inner, bones: boneMap(inner), info, hit };
  applyWorkwear(p, info.workwear || 'polo');
  if (info.g === 'm') addHair(p, HAIR_COLORS[info.hairChoice] ?? info.hair ?? HAIRS[(name.length * 7 + name.charCodeAt(0)) % HAIRS.length]);
  else if (HAIR_COLORS[info.hairChoice]) inner.traverse((mesh) => {
    if (!mesh.isMesh || !/Wolf3D_Hair/i.test(mesh.material.name)) return;
    mesh.material = mesh.material.clone(); mesh.userData.workwearMaterial = true;
    mesh.material.color.set(HAIR_COLORS[info.hairChoice]).multiplyScalar(2);
  });
  addWorkwearPieces(p, info);
  return p;
}
// bots: the same real body with a white ceramic android finish, their colour on the outfit and a lit antenna
const botShell = new THREE.MeshPhysicalMaterial({ color: 0xeef0f2, roughness: .28, metalness: .05, clearcoat: .8, clearcoatRoughness: .2 });
const botEye = new THREE.MeshBasicMaterial({ color: 0x8fe9ff });
function botLook(inner, col) {
  const acc = new THREE.MeshPhysicalMaterial({ color: col, roughness: .35, metalness: .3, clearcoat: .6 });
  inner.traverse(o => { if (!o.isMesh || !o.visible) return; const n = o.material.name, nm = o.material.normalMap || null;
    if (/Eye/.test(n)) o.material = botEye; else if (/Beard|Glasses/.test(n)) o.visible = false;
    else if (/Outfit_Top|Hair/.test(n)) { const m = acc.clone(); m.normalMap = nm; o.material = m; }
    else if (/Outfit_Bottom|Footwear/.test(n)) { const m = new THREE.MeshPhysicalMaterial({ color: 0x2a2d33, roughness: .4, metalness: .4 }); m.normalMap = nm; o.material = m; }
    else { const m = botShell.clone(); m.normalMap = nm; o.material = m; } });
}
function botAntenna(p, col) {
  const b = p.bones; if (!b.Head || !b.HeadTop_End) return; p.root.updateMatrixWorld(true);
  const top = b.HeadTop_End.getWorldPosition(new THREE.Vector3());
  const g = new THREE.Group(); const stick = new THREE.Mesh(new THREE.CylinderGeometry(.005, .007, .11, 8), M.chrome); stick.position.y = .03; g.add(stick);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.018, 16, 8), new THREE.MeshBasicMaterial({ color: col })); ball.material.color.multiplyScalar(2.4); ball.position.y = .095; g.add(ball);
  g.position.copy(top).add(new THREE.Vector3(.03, -.05, -.01)); g.rotation.z = -.25; p.root.add(g); g.updateMatrixWorld(); b.Head.attach(g);
}
const HAIRS = [0x15110e, 0x231a13, 0x0d0c0b, 0x3a2a1d, 0x1b1714];
const hairTex = tex(cnv(256, 256, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4000; i++) { g.strokeStyle = rnd() < .5 ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.25)'; g.lineWidth = 1; const x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - .5) * 4, y + 6 + rnd() * 8); g.stroke(); } }), 2, false);
const hairMats = {};
function addHair(p, col) {
  const b = p.bones; if (!b.Head || !b.HeadTop_End) return;
  p.root.updateMatrixWorld(true);
  const hb = b.Head.getWorldPosition(new THREE.Vector3()), ht = b.HeadTop_End.getWorldPosition(new THREE.Vector3());
  const up = ht.clone().sub(hb), L = up.length();
  const mat = hairMats[col] ||= std({ color: col, roughness: .82, bumpMap: hairTex, bumpScale: 3 });
  const g = new THREE.SphereGeometry(1, 40, 20, 0, TAU, 0, PI * .62);
  { // shape a hairline: high at the forehead, above the ears, low at the back of the neck
    const pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      let hl = z < -.35 ? -.4 : Math.max(.04, .26 * z, Math.abs(x) > .65 ? .16 : 0);
      if (y < hl) pa.setY(i, hl); }
    g.computeVertexNormals();
  }
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.userData.officeWearable = true;
  const c = hb.clone().addScaledVector(up, .43);
  m.position.copy(c).add(new THREE.Vector3(0, -.02 * L, -.045 * L)); m.scale.set(L * .455, L * .5, L * .53); m.rotation.x = -.14;
  // a second, lower cap covers the back of the head down to the neck line
  const back = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, PI * .15, PI * 1.7, PI * .35, PI * .35), mat);
  back.position.copy(c).add(new THREE.Vector3(0, -.05 * L, -.12 * L)); back.scale.set(L * .46, L * .5, L * .46); back.rotation.y = PI;
  p.root.add(m); m.updateMatrixWorld();
  b.Head.attach(m);
}
// cute bots: round white bodies, a dark glass face with big glowing eyes, floating on a light ring
const cuteBots = [];
const cbWhite = new THREE.MeshPhysicalMaterial({ color: 0xf5f7f9, roughness: .2, metalness: 0, clearcoat: 1, clearcoatRoughness: .1 });
const cbVisor = new THREE.MeshPhysicalMaterial({ color: 0x0a0f17, roughness: .05, metalness: .3, clearcoat: 1, clearcoatRoughness: .05 });
const cbEye = new THREE.MeshBasicMaterial({ color: 0x9ff4ff });
const cbCheek = new THREE.MeshBasicMaterial({ color: 0xff8fb0, transparent: true, opacity: .75 });
function makeCuteBot(name, info) {
  const col = new THREE.Color(info.bot);
  const acc = new THREE.MeshPhysicalMaterial({ color: col, roughness: .3, clearcoat: .8, clearcoatRoughness: .2 });
  const glowM = new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color(0xffffff), .45).multiplyScalar(1.4), transparent: true, opacity: .9 });
  const root = new THREE.Group(), inner = new THREE.Group(), fl = new THREE.Group(); root.add(inner); inner.add(fl);
  const mk = (par, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; m.receiveShadow = true; par.add(m); return m; };
  // body
  mk(fl, new THREE.SphereGeometry(.24, 40, 24), cbWhite, 0, .36, 0, 1, 1.1, .95);
  mk(fl, new THREE.TorusGeometry(.232, .024, 12, 56), acc, 0, .38, 0).rotation.x = PI / 2;
  const chest = mk(fl, new THREE.CircleGeometry(.04, 24), glowM, 0, .47, .205); chest.rotation.x = -.35; chest.castShadow = false;
  mk(fl, new THREE.CylinderGeometry(.09, .13, .1, 28), acc, 0, .12, 0);
  // head
  const head = new THREE.Group(); head.position.y = .84; fl.add(head);
  mk(head, new THREE.SphereGeometry(.3, 48, 28), cbWhite, 0, 0, 0, 1.14, .9, 1);
  mk(head, new THREE.SphereGeometry(.3, 48, 28, PI / 2 - .82, 1.64, PI / 2 - .52, 1.04), cbVisor, 0, -.01, 0, 1.155, .915, 1.015);
  const eyes = [];
  for (const sx of [-1, 1]) {
    const e = mk(head, new THREE.SphereGeometry(.052, 24, 16), cbEye, sx * .1, .02, .275, 1, 1.3, .45); e.castShadow = false; eyes.push(e);
    const hl = mk(head, new THREE.SphereGeometry(.014, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), sx * .1 + .018, .05, .298); hl.castShadow = false; eyes.push(hl);
    const ck = mk(head, new THREE.CircleGeometry(.028, 20), cbCheek, sx * .19, -.075, .245); ck.rotation.y = sx * .62; ck.castShadow = false;
    // ears with a lit ring
    const ear = mk(head, new THREE.CylinderGeometry(.075, .075, .07, 28), acc, sx * .345, 0, 0); ear.rotation.z = PI / 2;
    const er = mk(head, new THREE.CircleGeometry(.045, 24), glowM, sx * .382, 0, 0); er.rotation.y = sx * PI / 2; er.castShadow = false;
  }
  const smile = mk(head, new THREE.TorusGeometry(.04, .009, 8, 24, PI), cbEye, 0, -.065, .282); smile.rotation.z = PI; smile.castShadow = false;
  mk(head, new THREE.CylinderGeometry(.008, .01, .13, 8), M.chrome, 0, .31, 0);
  const tip = mk(head, new THREE.SphereGeometry(.035, 16, 12), glowM, 0, .39, 0); tip.castShadow = false;
  // arms
  const arms = [];
  for (const sx of [-1, 1]) { const a = new THREE.Group(); a.position.set(sx * .255, .5, 0); fl.add(a); mk(a, new THREE.CapsuleGeometry(.042, .13, 6, 16), cbWhite, 0, -.1, 0); mk(a, new THREE.SphereGeometry(.05, 16, 12), acc, 0, -.2, 0); a.rotation.z = sx * .25; arms.push(a); }
  // hover ring + glow under the bot
  const ring = mk(inner, new THREE.TorusGeometry(.15, .014, 8, 48), glowM, 0, .03, 0); ring.rotation.x = PI / 2; ring.castShadow = false;
  // little extras so each bot is easy to tell apart
  if (name === 'Rina') { const hs = mk(head, new THREE.TorusGeometry(.33, .016, 8, 40, PI), acc, 0, .02, 0); hs.rotation.y = PI / 2; const mic = mk(head, new THREE.CapsuleGeometry(.012, .12, 4, 8), M.metalDark, -.25, -.12, .16); mic.rotation.set(0, .5, 1.25); }
  if (name === 'Ana') for (const sx of [-1, 1]) { const g = mk(head, new THREE.TorusGeometry(.065, .008, 8, 28), M.brass, sx * .1, .02, .3); g.castShadow = false; }
  if (name === 'Sami') { const f = mk(fl, new THREE.BoxGeometry(.3, .12, .22), M.box, 0, .5, .28); const pp = mk(fl, new THREE.BoxGeometry(.26, .02, .2), M.paperW, 0, .57, .28); }
  if (name === 'Rafi') { const t = mk(head, new THREE.CylinderGeometry(.13, .15, .06, 28), acc, 0, .25, 0); }
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(.34, .34, 1.3, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = .65; root.add(hit); hit.userData.person = name;
  const p = { name, root, inner, fl, bones: {}, info, hit, cute: true, head, arms, eyes, ring, ph: rnd() * TAU, foot: .16 };
  inner.position.y = .16;
  if (name === 'Sami') { arms[0].rotation.x = arms[1].rotation.x = -1.1; }
  cuteBots.push(p); return p;
}
function cuteTick(t) {
  for (const p of cuteBots) {
    const k = t + p.ph;
    p.fl.position.y = Math.sin(k * 2.2) * .035;
    p.head.rotation.y = Math.sin(k * .7) * .35; p.head.rotation.z = Math.sin(k * .9) * .06;
    const blink = (k % 4.2) < .12 ? .1 : 1; for (let i = 0; i < p.eyes.length; i += 2) p.eyes[i].scale.y = 1.3 * blink;
    if (p.name !== 'Sami') { p.arms[0].rotation.z = -.25 - Math.max(0, Math.sin(k * 1.3)) * .15; p.arms[1].rotation.z = .25 + (p.pose === 'type' ? Math.abs(Math.sin(k * 8)) * .25 : Math.sin(k * 1.1) * .1); if (p.pose === 'type') p.arms[0].rotation.x = p.arms[1].rotation.x = -.9 + Math.sin(k * 9) * .08; }
    p.ring.scale.setScalar(1 + Math.sin(k * 4) * .08); p.ring.material.opacity = .65 + Math.sin(k * 4) * .25;
  }
}
function seat(p, xf) {
  if (p.rb) { // p251: hips on the measured cushion, back against the backrest
    xf.m.decompose(p.root.position, p.root.quaternion, new THREE.Vector3()); scene.add(p.root);
    p.inner.position.set(0, 0, 0); rbSet(p, p.pose === 'type' ? 'type' : 'sit', 0); p.mixer.update(0); rbSeatLegs(p); p.root.updateMatrixWorld(true);
    seatOnCushion(p, xf); return;
  }
  if (p.cute) { xf.m.decompose(p.root.position, p.root.quaternion, new THREE.Vector3()); scene.add(p.root); p.inner.position.set(0, .3, .1); return; }
  xf.m.decompose(p.root.position, p.root.quaternion, new THREE.Vector3()); scene.add(p.root); p.root.updateMatrixWorld(true);
  pose(p, p.pose, 0);
  seatOnCushion(p, xf); pose(p, p.pose, 0); // p443: measured cushion, not a fixed 56 cm hip height
}
// p254 / p443 (martin: "legs eaten by the cushions"): hips on the measured cushion, back against the backrest, knees just past
// the front edge, shins in front of the sofa base, and the thighs never below the cushion top. Same for every chair and sofa.
// p457 (martin: "the way I sit is still weird"): the sit clips hold the thighs sloping down ~20 degrees, which only fits a
// tall stool, so on a normal chair the hips float above the cushion. Level each thigh (and turn the shin back so the foot
// stays where it was) before the hips are put on the cushion, on every chair and sofa.
const RB_CALF = /^(?:Bip01_[LR]_Calf|calf_[lr]_\d+|(?:mixamorig:?)?(?:Left|Right)Leg)$/;
function rbSeatLegs(p) {
  if (!p?.rb || (p.rbCur !== 'sit' && p.rbCur !== 'desk')) return;
  if (!p.calves) { p.calves = []; p.inner.traverse((o) => { if (o.isBone && RB_CALF.test(o.name) && o.parent?.isBone) p.calves.push(o); }); }
  if (!p.calves.length) return;
  p.root.updateMatrixWorld(true);
  const side = new THREE.Vector3(1, 0, 0).transformDirection(p.root.matrixWorld), q = new THREE.Quaternion(), pq = new THREE.Quaternion();
  const turn = (bone, a) => { bone.parent.getWorldQuaternion(pq); const ax = side.clone().applyQuaternion(pq.invert()); bone.quaternion.premultiply(q.setFromAxisAngle(ax, a)); bone.updateMatrixWorld(true); };
  for (const calf of p.calves) {
    const thigh = calf.parent, h = p.root.worldToLocal(thigh.getWorldPosition(new THREE.Vector3())), k = p.root.worldToLocal(calf.getWorldPosition(new THREE.Vector3()));
    const fwd = k.z - h.z, drop = h.y - k.y; if (fwd < .15) continue;
    const a = Math.atan2(drop, fwd) - .06; if (a < .08) continue; // leave a small natural slope; only fix the clearly sloping thigh
    const b = Math.min(a, .45);
    turn(thigh, -b); turn(calf, b);
  }
}
const KNEE_BONE = /^(?:Bip01_L_Calf|calf_l_0293|LeftLeg|mixamorig:?LeftLeg)$/;
function seatOnCushion(p, xf) {
  const fit = seatFit(xf), local = (o) => p.root.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
  const h = local(p.bones.Hips);
  let knee = null; p.inner.traverse((o) => { if (!knee && o.isBone && KNEE_BONE.test(o.name)) knee = o; });
  const k = knee && local(knee), kz = k ? k.z - h.z : .42;
  let wantZ = fit.back != null ? fit.back + .14 : -.02;
  if (fit.front != null) wantZ = Math.max(wantZ, fit.front + .05 - kz); // knees past the front edge
  if (fit.base != null && fit.base > -.1) wantZ = Math.max(wantZ, fit.base + .13 - kz); // shins clear of the base
  if (fit.back != null) wantZ = Math.min(wantZ, fit.back + .24); // p456 (martin: sat on the front edge): never more than 10 cm off the backrest, any seat
  let lift = fit.top + .1 - h.y;
  if (k) { // p457: the thigh stays on top of the cushion where it leaves the front edge (was: the knee joint 9 cm up, even past the edge = hips floating)
    const kz2 = k.z + wantZ - h.z, hz2 = wantZ, ez = fit.front != null ? Math.min(fit.front, kz2) : kz2;
    const ey = kz2 - hz2 > .05 ? h.y + (k.y - h.y) * Math.max(0, Math.min(1, (ez - hz2) / (kz2 - hz2))) : k.y;
    lift = Math.max(lift, fit.top + .065 - ey); }
  p.inner.position.x -= h.x; p.inner.position.y += lift; p.inner.position.z += wantZ - h.z;
  p.root.updateMatrixWorld(true);
}
// p443: a furniture model that finished loading after people sat down: measure every seat again and sit them again
function reseatAfterLoad() {
  seatSolids = null;
  for (const t of interactionTargets) { delete t.xf._fit; (t._slots || []).forEach((x) => { if (x) delete x._fit; }); }
  for (const e of SEATP) if (e.s?.xf) delete e.s.xf._fit;
  for (const [, a] of ACT) { if (a.mode !== 'seat') continue;
    try { const xf = a.interactionSeat ? slotXf(a.interactionSeat, a.slotI || 0) : a.seat?.s?.xf; if (xf) seat(a.p, xf); } catch (_) {} }
}
const walkers = []; let youSeat = null; const youStart = new THREE.Vector3(); let youStartRy = 0;
function makeWalker(p, path, speed, offset = 0) {
  scene.add(p.root); p.pose = 'walk'; const segs = []; let L = 0;
  for (let i = 0; i < path.length; i++) { const a = path[i], b = path[(i + 1) % path.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); segs.push({ a, b, l, s: L }); L += l; }
  walkers.push({ p, segs, L, speed, d: offset * L });
}
function placeWalker(w, dt) {
  w.d = (w.d + w.speed * dt) % w.L; let sg = w.segs[0]; for (const s of w.segs) if (w.d >= s.s && w.d < s.s + s.l) sg = s;
  const t = (w.d - sg.s) / sg.l; const x = sg.a[0] + (sg.b[0] - sg.a[0]) * t, z = sg.a[1] + (sg.b[1] - sg.a[1]) * t;
  const target = Math.atan2(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]); let cur = w.p.root.rotation.y; let dd = ((target - cur + PI) % TAU + TAU) % TAU - PI; w.p.root.rotation.y = cur + dd * Math.min(1, dt * 6);
  const ph = w.d / .72 * PI; w.p.root.position.set(x, 0, z); w.p.inner.position.y = w.foot + Math.abs(Math.cos(ph)) * .025;
  w.p.root.updateMatrixWorld(true); pose(w.p, 'walk', ph); rbWalkRate(w.p, w.speed);
}

/* ---------- roaming Information robot ---------- */
let robot;
function makeRobot() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.22, .5, 8, 24), M.robotWhite); body.position.y = .55; body.castShadow = true; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.2, 32, 16), M.robotWhite); head.scale.set(1.15, .85, 1); head.position.y = 1.07; head.castShadow = true; g.add(head);
  const face = new THREE.Mesh(new THREE.SphereGeometry(.185, 32, 16, -PI / 2.6, PI / 1.3, PI / 3.2, PI / 2.6), M.robotFace); face.scale.set(1.17, .87, 1.03); face.position.y = 1.07; g.add(face);
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.CapsuleGeometry(.018, .03, 4, 8), M.robotEye); e.rotation.z = PI / 2; e.position.set(sx * .07, 1.1, .2); g.add(e); }
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.26, .28, .14, 32), M.metalDark); base.position.y = .1; base.castShadow = true; g.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.225, .012, 8, 48), M.robotEye); ring.rotation.x = PI / 2; ring.position.y = .78; g.add(ring);
  const tray = new THREE.Mesh(new THREE.BoxGeometry(.32, .02, .22), M.metalDark); tray.position.set(0, .72, .2); g.add(tray);
  const doc = new THREE.Mesh(new THREE.BoxGeometry(.21, .03, .15), M.paperW); doc.position.set(0, .745, .2); g.add(doc);
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, 1.3, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = .65; g.add(hit); hit.userData.person = 'Info robot';
  PEOPLE['Info robot'] = { role: 'Information · search records', room: 'Information', open: 0, kiosk: true };
  g.scale.setScalar(1.25); scene.add(g); robot = { g, hit };
  stepInformationRobot(0);
}

// p249 (martin): the robot no longer circles the info desk. It wanders the whole office: picks a free spot,
// finds a route around walls and furniture (same walkRoute as the click-to-walk avatar), walks there, looks
// around for a few seconds, then picks the next spot. If something blocks it, it slides or plans again.
const roam = { x: 2.8, z: HZ, path: null, wait: 1.5, last: 0, heading: 0, tries: 0 };
function roamPickGoal() {
  for (let i = 0; i < 40; i++) {
    const gx = (Math.random() * 2 - 1) * (BX - 1.2), gz = (Math.random() * 2 - 1) * (BZ - 1.2);
    if (Math.hypot(gx - roam.x, gz - roam.z) < 4 || !canWalkReal(gx, gz)) continue;
    const path = walkRoute(roam.x, roam.z, [[gx, gz]]); // one route search per frame at most
    return path && path.length ? path : null;
  }
  return null;
}
function stepInformationRobot(time) {
  const dt = Math.min(.05, Math.max(0, time - (roam.last || time))); roam.last = time;
  if (time > 0 && !canWalkReal(roam.x, roam.z)) { // e.g. furniture moved onto it in Build mode: nudge out a few cm, same side
    let best = null;
    for (let r = .05; r <= .6 && !best; r += .05) for (let a = 0; a < 6.28; a += .4) {
      const fx = roam.x + Math.cos(a) * r, fz = roam.z + Math.sin(a) * r; if (canWalkReal(fx, fz)) { best = [fx, fz]; break; }
    }
    if (best) { roam.x = best[0]; roam.z = best[1]; roam.path = null; }
  }
  let moving = false;
  if (roam.wait > 0) roam.wait -= dt;
  else if (!roam.path || !roam.path.length) { roam.path = roamPickGoal(); if (!roam.path) roam.wait = .8; }
  else {
    const [gx, gz] = roam.path[0], dx = gx - roam.x, dz = gz - roam.z, d = Math.hypot(dx, dz), step = .9 * dt;
    if (d <= step) { roam.x = gx; roam.z = gz; roam.path.shift(); if (!roam.path.length) { roam.path = null; roam.wait = 2.5 + Math.random() * 4; } }
    else {
      const nx = roam.x + dx / d * step, nz = roam.z + dz / d * step;
      if (canWalkReal(nx, nz)) { roam.x = nx; roam.z = nz; } // never steps into a wall or furniture
      else if (canWalkReal(nx, roam.z)) roam.x = nx;
      else if (canWalkReal(roam.x, nz)) roam.z = nz;
      else { roam.path = null; roam.wait = .4; } // bumped: plan a new route next time
      moving = true;
      const want = Math.atan2(dx, dz); let diff = want - roam.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff)); roam.heading += diff * Math.min(1, dt * 6);
    }
  }
  if (!moving && roam.wait > 0) roam.heading += Math.sin(time * .9) * dt * .6; // looks around while it waits
  robot.g.position.set(roam.x, .01 + Math.sin(time * 2) * .01 + (moving ? Math.abs(Math.sin(time * 9)) * .012 : 0), roam.z);
  robot.g.rotation.y = roam.heading;
}

/* ---------- sun through the day ---------- */
// az: compass degrees (90 = east = +x, 180 = south = +z), el: height of the sun above the horizon
const TOD = {
  morning:   { az: 105, el: 14, sun: 0xffa95c, si: 3.8, hs: 0xffd9b0, hg: 0x8d7a66, hi: .5, top: '#7fa6cf', bot: '#f7cfa6', fog: 0xeed6bd, env: .55, exp: 1.0, night: 0 },
  noon:      { az: 178, el: 70, sun: 0xfff7ec, si: 3.6, hs: 0xe6eef7, hg: 0xbdb4a6, hi: .7, top: '#6fa3d6', bot: '#e3edf4', fog: 0xdde7ee, env: .6, exp: 1.0, night: 0 },
  afternoon: { az: 245, el: 34, sun: 0xffd49e, si: 3.5, hs: 0xf0e6d8, hg: 0xa59886, hi: .62, top: '#7ea8d2', bot: '#f2dfc4', fog: 0xeadfce, env: .58, exp: 1.0, night: 0 },
  evening:   { az: 288, el: 8, sun: 0xff6a24, si: 3.6, hs: 0xff9d73, hg: 0x3a2e36, hi: .3, top: '#2f3c6c', bot: '#ff9658', fog: 0xc88a70, env: .22, exp: 1.05, night: .45 },
  night:     { az: 200, el: 42, sun: 0x9db2ff, si: .32, hs: 0x24304e, hg: 0x0b0d13, hi: .3, top: '#040914', bot: '#1b2944', fog: 0x0e1526, env: .07, exp: 1.12, night: 1 },
};
const TOD_KEYS = ['morning', 'noon', 'afternoon', 'evening', 'night'];
const skyCnv = document.createElement('canvas'); skyCnv.width = 16; skyCnv.height = 256;
const skyTex = new THREE.CanvasTexture(skyCnv); skyTex.colorSpace = THREE.SRGBColorSpace;
let hemi, sun, fill, todCur = null, todFrom = null, todTo = null, todK = 1, todKey = 'afternoon';
const roomLamps = [], bloomRef = { pass: null };
const towerMat = [];
function lights() {
  scene.background = skyTex; towerMat.push(M.tower, M.tower2);
  hemi = new THREE.HemisphereLight(0xe8f0f8, 0xc9c1b4, .7); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff4e6, 3.4); sun.castShadow = true;
  const sc = sun.shadow.camera; sc.left = -33; sc.right = 33; sc.top = 33; sc.bottom = -33; sc.near = 1; sc.far = 160;
  sun.shadow.bias = -.0003; sun.shadow.normalBias = .035; sun.shadow.radius = 2;
  scene.add(sun); scene.add(sun.target);
  fill = new THREE.DirectionalLight(0xdfe8ff, .3); fill.position.set(18, 20, -20); scene.add(fill);
  // warm ceiling light in each room and around the hall; off in daylight, on in the evening and at night
  {
    for (const r of ROOMS) { if (r.w * r.d < 6) continue; const l = new THREE.PointLight(0xffd6a0, 0, Math.max(r.w, r.d) + 3, 1.6); l.position.set(r.cx, 2.45, r.cz); scene.add(l); roomLamps.push({ l, k: 14 }); }
    for (const [x, z] of [[-6.5, 1.5], [0, 0.5], [6.5, 1.5], [-6.5, 7], [0, 7.6], [6.5, 7], [-12, -8], [0, -8], [12, -8], [-12, 3], [12, 3]]) { const l = new THREE.PointLight(0xffe2b8, 0, 12, 1.6); l.position.set(x, 2.7, z); scene.add(l); roomLamps.push({ l, k: 12 }); }
  }
  const ambientLamp = new THREE.PointLight(0xffd6a0, 0, 40, 1.2); ambientLamp.position.set(0, 6, 0); scene.add(ambientLamp); roomLamps.push({ l: ambientLamp, k: 60, performance: true });
}
function todBlend(a, b, k) {
  const L = (x, y) => x + (y - x) * k, C = (x, y) => new THREE.Color(x).lerp(new THREE.Color(y), k);
  // turn the sun the short way round
  return { az: L(a.az, b.az), el: L(a.el, b.el), sun: C(a.sun, b.sun), si: L(a.si, b.si), hs: C(a.hs, b.hs), hg: C(a.hg, b.hg), hi: L(a.hi, b.hi),
    top: C(a.top, b.top), bot: C(a.bot, b.bot), fog: C(a.fog, b.fog), env: L(a.env, b.env), exp: L(a.exp, b.exp), night: L(a.night, b.night) };
}
function applyTod(s) {
  const az = s.az * PI / 180, el = s.el * PI / 180, d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  sun.position.copy(d).multiplyScalar(70); sun.target.position.set(0, 0, 0); sun.color.copy(s.sun); sun.intensity = s.si;
  hemi.color.copy(s.hs); hemi.groundColor.copy(s.hg); hemi.intensity = s.hi; fill.intensity = .3 * (1 - s.night);
  scene.environmentIntensity = s.env; renderer.toneMappingExposure = s.exp;
  scene.fog.color.copy(s.fog);
  const g = skyCnv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#' + s.top.getHexString()); gr.addColorStop(.6, '#' + s.bot.getHexString()); gr.addColorStop(1, '#' + s.fog.getHexString()); g.fillStyle = gr; g.fillRect(0, 0, 16, 256); skyTex.needsUpdate = true;
  for (const r of roomLamps) r.l.intensity = r.k * s.night * (r.performance ? 1 : .5); // p411 (martin): High-quality room lights were exaggerated
  M.shade.emissiveIntensity = .25 + .7 * s.night; // p411: softer again (p403 .3 + 1.1, before .4 + 2.4)
  for (const m of towerMat) m.emissiveIntensity = 1.4 * s.night;
  for (const m of screenMats) m.emissiveIntensity = .75 + .4 * s.night;
  if (bloomRef.pass) { bloomRef.pass.enabled = quality === 'high' && s.night > .2; bloomRef.pass.strength = .3 * s.night; } // p403: less glow (was .55)
  M.glass.opacity = .07 + .04 * s.night; 
  // p411 (martin): privacy tint like a real ~15% window film. By day the bright outside reflects on the tinted glass and the
  // inside is hard to see from the road; in the evening the reflection fades and the lit inside shows through.
  M.facadeGlass.opacity = THREE.MathUtils.lerp(.75, .6, s.night); M.facadeGlass.envMapIntensity = THREE.MathUtils.lerp(1.2, .3, s.night);
}
function setTod(key, instant = false) {
  todKey = key;
  todFrom = todCur || TOD[key]; todTo = TOD[key]; todK = instant ? 1 : 0;
  if (instant) { todCur = todTo; applyTod(todBlend(todTo, todTo, 1)); }
}
function todTick(dt) {
  if (todK >= 1) return; todK = Math.min(1, todK + dt / 1.6); const e = todK < .5 ? 2 * todK * todK : 1 - (-2 * todK + 2) ** 2 / 2;
  const s = todBlend(todFrom, todTo, e); applyTod(s); if (todK >= 1) todCur = todTo; else todCur = { ...s, sun: s.sun.getHex(), hs: s.hs.getHex(), hg: s.hg.getHex(), top: '#' + s.top.getHexString(), bot: '#' + s.bot.getHexString(), fog: s.fog.getHex() };
}
function todNow() { const h = new Date().getHours() + new Date().getMinutes() / 60; return h < 5 ? 'night' : h < 9.5 ? 'morning' : h < 13.5 ? 'noon' : h < 16.5 ? 'afternoon' : h < 18.5 ? 'evening' : 'night'; }

/* ---------- wow pieces ---------- */
const fx = { holo: null, pulses: [], wall: null };
function holoPanel(title, value, sub, col) {
  const c = cnv(512, 256, (g, w, h) => {
    g.fillStyle = 'rgba(8,30,44,.72)'; g.fillRect(0, 0, w, h); g.strokeStyle = col; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = col; g.fillRect(3, 3, 120, 10);
    g.font = '700 34px Manrope, Arial'; g.fillStyle = '#bff3ff'; g.fillText(title, 28, 70);
    g.font = '800 104px Manrope, Arial'; g.fillStyle = '#ffffff'; g.fillText(value, 26, 182);
    g.font = '600 28px Manrope, Arial'; g.fillStyle = '#8fdcef'; g.fillText(sub, 28, 230);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(1.3, .65), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: .92, side: THREE.DoubleSide, depthWrite: false }));
}
function buildWow() {
  // 1. hologram over the Information desk: light column, turning rings, live numbers floating round
  const g = new THREE.Group(); g.position.set(0, 0, HZ); scene.add(g);
  const cyan = new THREE.MeshBasicMaterial({ color: 0x59e1ff, transparent: true, opacity: .75, depthWrite: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.05, .5, 1.6, 48, 1, true), new THREE.MeshBasicMaterial({ map: tex(cnv(4, 128, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(120,230,255,0)'); gr.addColorStop(1, 'rgba(120,230,255,.55)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); }), 1), transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  beam.position.y = 2.25; g.add(beam);
  const rings = [];
  for (const [r, y, t] of [[1.2, 3.05, .022], [.95, 3.2, .015], [.66, 3.35, .011]]) { const m = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 96), cyan); m.position.y = y; m.rotation.x = PI / 2; g.add(m); rings.push(m); }
  const dash = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.32, 64, 1, 0, PI * 1.4), cyan); dash.rotation.x = -PI / 2; dash.position.y = 3.03; g.add(dash); rings.push(dash);
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(1.2, .5), new THREE.MeshBasicMaterial({ map: tex(cnv(512, 214, (c, w, h) => { c.font = '800 150px Manrope, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = '#5fe4ff'; c.shadowBlur = 24; c.fillStyle = '#e8fbff'; c.fillText('IBA', w / 2, h / 2 + 6); }), 1), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  logo.position.y = 3.6; g.add(logo);
  const orbit = new THREE.Group(); orbit.position.y = 2.55; g.add(orbit);
  [['OPEN INVOICES', '142', 'across 31 sites', '#59e1ff'], ['SORTED TODAY', '18', 'by Rina and Sami', '#7fe3a8'], ['WAITING FOR YOU', '3', 'on your desk', '#ffd27a']].forEach(([a, b, c, col], i) => { const m = holoPanel(a, b, c, col); const ang = i / 3 * TAU; m.position.set(Math.sin(ang) * 2.15, 0, Math.cos(ang) * 2.15); m.rotation.y = ang; orbit.add(m); });
  fx.holo = { g, rings, logo, orbit, beam };
  // 2. light lines in the floor from the Information desk to every door, with pulses running along them
  const lineM = new THREE.MeshBasicMaterial({ color: 0x5fdcff, transparent: true, opacity: .32, depthWrite: false });
  const pulseG = new THREE.PlaneGeometry(.11, .7); pulseG.rotateX(-PI / 2);
  for (const t of [[2.4, 8.8], [-8.5, 8.8], [7.3, 8.8], [-6.65, -.8], [-2.65, -.8], [1.45, -.8], [2.65, -.8], [10.35, -.8], [-10.8, HZ], [10.8, HZ]]) {
    const b = t, v0 = [b[0], b[1] - HZ], bl = Math.hypot(v0[0], v0[1]), a = [v0[0] / bl * 3.8, v0[1] / bl * 3.8 + HZ]; const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    const ln = new THREE.Mesh(new THREE.PlaneGeometry(.035, L), lineM); ln.rotation.x = -PI / 2; ln.rotation.z = -Math.atan2(dx, dz) + PI; ln.position.set((a[0] + b[0]) / 2, .007, (a[1] + b[1]) / 2);
    ln.rotation.set(-PI / 2, 0, Math.atan2(dx, dz)); scene.add(ln);
    const pm = new THREE.MeshBasicMaterial({ color: 0x9ff0ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const pu = new THREE.Mesh(pulseG, pm); pu.rotation.y = Math.atan2(dx, dz); pu.position.y = .009; scene.add(pu);
    fx.pulses.push({ pu, a, b, t: rnd(), sp: .18 + rnd() * .12 });
  }
  { const ringL = new THREE.Mesh(new THREE.RingGeometry(3.72, 3.78, 96), lineM); ringL.rotation.x = -PI / 2; ringL.position.set(0, .007, HZ); scene.add(ringL); }
  // 3. Reception video wall facing the hall
  const p = [-4.86, 13.6];
  const vc = document.createElement('canvas'); vc.width = 768; vc.height = 384; const vt = new THREE.CanvasTexture(vc); vt.colorSpace = THREE.SRGBColorSpace;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.7, .85), new THREE.MeshBasicMaterial({ map: vt, toneMapped: false }));
  scr.position.set(p[0] + .03, 1.55, p[1]); scr.rotation.y = PI / 2; scene.add(scr);
  const bez = new THREE.Mesh(new THREE.BoxGeometry(1.78, .93, .04), M.tv); bez.position.set(p[0], 1.55, p[1]); bez.rotation.y = scr.rotation.y; scene.add(bez);
  fx.wall = { vc, vt, t: 0, last: -1 };
}
const SLIDES = [
  ['Welcome to IBA', 'Invoices, POs and site work in one office', '#0f2b3d', '#59e1ff'],
  ['Today', '18 invoices sorted · 6 new from Reception', '#14301f', '#7fe3a8'],
  ['Bots on duty', 'Rina · Sami · Rafi · Ana', '#2b1d33', '#e39bff'],
  ['Next run', 'Rina collects reception jobs · Sami sorts For SRV', '#33270f', '#ffd27a'],
];
function drawWall(t) {
  const { vc, vt } = fx.wall, g = vc.getContext('2d'), w = vc.width, h = vc.height;
  const i = Math.floor(t / 5) % SLIDES.length, k = (t % 5) / 5, [a, b, bg, col] = SLIDES[i];
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, bg); gr.addColorStop(1, '#05070b'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.globalAlpha = .18; g.strokeStyle = col; g.lineWidth = 2; for (let x = -h; x < w; x += 38) { g.beginPath(); g.moveTo(x + k * 38, 0); g.lineTo(x + h + k * 38, h); g.stroke(); } g.globalAlpha = 1;
  const fade = Math.min(1, k * 6, (1 - k) * 6); g.globalAlpha = fade;
  g.fillStyle = col; g.fillRect(56, 86, 90, 8);
  g.font = '800 64px Manrope, Arial'; g.fillStyle = '#ffffff'; g.fillText(a, 56, 170);
  g.font = '600 30px Manrope, Arial'; g.fillStyle = '#d9e6ee'; g.fillText(b, 56, 222);
  g.globalAlpha = 1; g.font = '700 24px Manrope, Arial'; g.fillStyle = col; g.fillText('IBA OFFICE', 56, 330);
  const now = new Date(); g.textAlign = 'right'; g.fillStyle = '#ffffff'; g.font = '700 30px Manrope, Arial'; g.fillText(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), w - 48, 330); g.textAlign = 'left';
  g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(56, 350, w - 112, 4); g.fillStyle = col; g.fillRect(56, 350, (w - 112) * k, 4);
  vt.needsUpdate = true;
}
function wowTick(dt, t) {
  if (fx.holo) { const H = fx.holo; H.rings[0].rotation.z = t * .5; H.rings[1].rotation.z = -t * .8; H.rings[2].rotation.z = t * 1.2; H.rings[3].rotation.z = t * .3; H.orbit.rotation.y = t * .18; H.logo.rotation.y = t * .5; H.logo.position.y = 3.6 + Math.sin(t * 1.6) * .05; H.beam.material.opacity = .75 + Math.sin(t * 2.3) * .15; }
  for (const q of fx.pulses) { q.t = (q.t + dt * q.sp) % 1; q.pu.position.x = q.a[0] + (q.b[0] - q.a[0]) * q.t; q.pu.position.z = q.a[1] + (q.b[1] - q.a[1]) * q.t; q.pu.material.opacity = Math.sin(q.t * PI) * .95; }
  if (fx.wall) { fx.wall.t += dt; const f = Math.floor(fx.wall.t * 20); if (f !== fx.wall.last) { fx.wall.last = f; drawWall(fx.wall.t); } }
}
// hall floor: stone inlay medallion round the Information desk + a darker border band of tiles
function buildHallInlay() {
  const c = cnv(2048, 2048, (g, w, h) => {
    const cx = w / 2, R0 = w / 2; g.clearRect(0, 0, w, h);
    const rr = (m) => m / 6.2 * R0; // metres to px (medallion radius 6.2 m)
    // outer dark ring
    g.fillStyle = '#5b5248'; g.beginPath(); g.arc(cx, cx, rr(6.1), 0, TAU); g.arc(cx, cx, rr(5.5), 0, TAU, true); g.fill();
    // star rays in two stones
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, b = a + TAU / 32, L = i % 2 ? rr(4.6) : rr(5.4); g.fillStyle = i % 2 ? '#b9ab97' : '#8c7d6a'; g.beginPath(); g.moveTo(cx + Math.cos(a - .09) * rr(2.75), cx + Math.sin(a - .09) * rr(2.75)); g.lineTo(cx + Math.cos(a) * L, cx + Math.sin(a) * L); g.lineTo(cx + Math.cos(a + .09) * rr(2.75), cx + Math.sin(a + .09) * rr(2.75)); g.fill(); }
    // brass lines
    g.strokeStyle = '#b8924f'; g.lineWidth = 6; for (const m of [6.1, 5.5, 2.75, 2.55]) { g.beginPath(); g.arc(cx, cx, rr(m), 0, TAU); g.stroke(); }
    // inner dark ring under the desk
    g.fillStyle = '#4c443c'; g.beginPath(); g.arc(cx, cx, rr(2.75), 0, TAU); g.arc(cx, cx, rr(2.55), 0, TAU, true); g.fill();
    noise(g, w, h, 16, 1);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.CircleGeometry(3.7, 96), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: .25, bumpMap: t, bumpScale: .6, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.rotation.x = -PI / 2; m.position.set(0, .004, HZ); m.receiveShadow = true; scene.add(m);

}

/* ---------- camera views ---------- */
const VIEWS = { all: { t: [0, 0, 1.5], c: null } };
function roomView(r) { const k = r.cz > 8 ? -1 : 1, D = Math.max(6.5, Math.max(r.w, r.d) * .8); const ox = innerWidth > 1000 ? D * .5 : 0; /* p180: room shows left of the side panel */ const y = r.lv ? LMZ : 0; if (LOFT) { const inside = loftRoomInside(r, y); if (inside) return inside; const kx = r.cx > 6 ? -1 : r.cx < -6 ? 1 : 0, kz = r.cz > 4 ? -1 : 1;
    if (!r.lv && (r.cz < LME || r.cx < LLW)) { const left = r.cx < LLW; return { t: [r.cx, 1.0, r.cz], c: left ? [-8.4, 2.9, r.cz + Math.min(3, r.d / 2 + 1)] : [r.cx + kx * 1.5, 3.0, r.cz + D * 1.5] }; } /* under the mezzanine: look in through the glass */ return { t: [r.cx, y + .6, r.cz], c: [r.cx + kx * D * .6, y + D * 1.25, r.cz + kz * D * .9] }; } return { t: [r.cx + ox, y + .6, r.cz], c: [r.cx + ox, y + D * 1.45, r.cz + k * D] }; }
// p362 (martin): clicking an office shows it from the back, behind the desk, looking at its own front door
function loftRoomInside(r, y) {
  const door = loftDoorAt.get(String(r.name || '').trim().toLowerCase());
  if (!door || !(r.w > 1.5 && r.d > 1.5)) return null;
  // which wall the door is in; the camera stands at the middle of the opposite wall, high, behind the desk
  const gaps = [[Math.abs(door.x - r.x0), 1, 0], [Math.abs(door.x - r.x1), -1, 0], [Math.abs(door.z - r.z0), 0, 1], [Math.abs(door.z - r.z1), 0, -1]].sort((p, q) => p[0] - q[0]);
  const [, nx, nz] = gaps[0]; // from the door wall into the room
  const depth = nx ? r.w : r.d;
  const cx = r.cx + nx * (depth / 2 + 1.3), cz = r.cz + nz * (depth / 2 + 1.3); // just outside the back wall: the cutaway hides it
  const tx = cx - nx * (depth * .55 + 1.3), tz = cz - nz * (depth * .55 + 1.3);
  return { t: [tx, y + .3, tz], c: [cx, y + 3.3, cz], near: true };
}
let fly = null;
let loftRoomFocus = false; // p362: an office view is on, so walls/glass are cut away toward that office, not toward my avatar
// p442 (martin): My department focus view. Only the person's own room is drawn: six clipping planes cut away everything
// outside it (other rooms, lift, stairs, the people there), the ceiling, and the wall nearest the camera so you look
// straight in. Nothing in the scene is removed or saved, so leaving the focus brings the whole office back as it was.
// locked = Office setup has "Can view other offices" unticked for that room: no Overview, no walking out of the room.
const deptPlanes = [0, 1, 2, 3, 4, 5].map(() => new THREE.Plane());
// p465 (martin: "the plain drawer is broken"): the wall facing the camera used to be cut by one plane for everything, so a
// drawer or cabinet standing against that wall lost its back 12 cm and looked hollow. Now that cut is on the materials and only
// above knee height (two planes, clipIntersection): the wall goes, low furniture against it stays whole, like a doll's house.
const deptFrontPlanes = [new THREE.Plane(), new THREE.Plane()];
let deptFrontMats = null;
function deptFrontClip(on) {
  if (on && !deptFrontMats) {
    renderer.localClippingEnabled = true; deptFrontMats = new Set();
    scene.traverse((o) => { if (!o.isMesh || !o.material) return; for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m && !m.clippingPlanes) deptFrontMats.add(m); });
    for (const m of deptFrontMats) { m.clippingPlanes = deptFrontPlanes; m.clipIntersection = true; m.needsUpdate = true; }
  } else if (!on && deptFrontMats) {
    for (const m of deptFrontMats) { m.clippingPlanes = null; m.clipIntersection = false; m.needsUpdate = true; }
    deptFrontMats = null;
  }
}
let deptFocus = null, deptButtonsHidden = [];
function deptRoomOf(setupId) {
  const map = LOFT ? LOFT_ROOMMAP : ROOMMAP, id = String(setupId || '');
  const rid = map[id] || (id === 'draft' && !LOFT ? 'site' : id), r = roomById(rid);
  return r && !r.hide && r.w > 1 && r.d > 1 ? r : null;
}
function deptLeave() { if (!deptFocus || deptFocus.locked) return false; window.ibaOfficeReal?.focusDept?.(null); return true; } // p442: Super Admin back to the whole office
function deptFocusHas(x, z, margin = .2, y) {
  const f = deptFocus; if (!f) return true; const r = f.r;
  if (y != null && (y < f.y - .5 || y > f.y + 3.5)) return false;
  return x >= r.x0 - margin && x <= r.x1 + margin && z >= r.z0 - margin && z <= r.z1 + margin;
}
function deptFocusView() {
  const f = deptFocus; if (!f) return;
  if (walkingView) setWalkingView(false);
  const v = roomView(f.r);
  controls.minDistance = 3; controls.maxDistance = Math.max(14, Math.max(f.r.w, f.r.d) * 2.4); controls.enablePan = true; // p460 (martin: grab and pan did not work in My office): pan on; deptTick keeps the turning point inside the room
  loftRoomFocus = !!v.near; myRoomBack = null;
  fly = { t0: controls.target.clone(), c0: camera.position.clone(), t1: V(...v.t), c1: V(...v.c), k: 0 };
}
function deptTick() {
  const f = deptFocus; if (!f) return; const r = f.r;
  // keep the camera's turning point inside the room (zoom / spin cannot drift it away)
  if (!fly) { controls.target.x = THREE.MathUtils.clamp(controls.target.x, r.x0, r.x1); controls.target.z = THREE.MathUtils.clamp(controls.target.z, r.z0, r.z1); }
  roomClip(r, f.y, deptPlanes);
}
// p537: one room cut out of the office (My department view, and Build office > Room)
function roomClip(r, y, planes) {
  const m = .2, cut = .12;
  // the wall facing the camera is cut just inside its line; the other three stay (a small margin keeps their full thickness)
  const dx = (camera.position.x - r.cx) / (r.w / 2), dz = (camera.position.z - r.cz) / (r.d / 2);
  const front = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'x1' : 'x0') : (dz > 0 ? 'z1' : 'z0');
  const edge = () => m; // p465: every side keeps its wall here; the camera-side wall is cut by deptFrontPlanes (above knee height)
  const at = { x0: [V(1, 0, 0), -(r.x0 + cut)], x1: [V(-1, 0, 0), r.x1 - cut], z0: [V(0, 0, 1), -(r.z0 + cut)], z1: [V(0, 0, -1), r.z1 - cut] }[front];
  deptFrontPlanes[0].set(at[0], at[1]); deptFrontPlanes[1].set(V(0, -1, 0), y + .7); deptFrontClip(true);
  planes[0].set(V(1, 0, 0), -(r.x0 - edge('x0'))); planes[1].set(V(-1, 0, 0), r.x1 + edge('x1'));
  planes[2].set(V(0, 0, 1), -(r.z0 - edge('z0'))); planes[3].set(V(0, 0, -1), r.z1 + edge('z1'));
  planes[4].set(V(0, 1, 0), -(y - .25)); planes[5].set(V(0, -1, 0), y + 2.6); // floor stays, ceiling goes
  if (renderer.clippingPlanes !== planes) renderer.clippingPlanes = planes;
}
const buildRoomPlanes = [0, 1, 2, 3, 4, 5].map(() => new THREE.Plane());
// p442 (martin): Build office / Build house shows ONLY the floor being edited: everything below it and above it is cut away
// (two clipping planes, nothing removed). The floor slab you stand on stays.
const buildPlanes = [new THREE.Plane(), new THREE.Plane()];
function clipTick() {
  const b = furnitureBuildView;
  if (b && b.floor != null) {
    const ys = b.zone === 'office' ? (f) => loftStops[f]?.y : (f) => HFY[f], y = ys(b.floor), up = ys(b.floor + 1);
    if (y != null && b.room) { roomClip(b.room, y, buildRoomPlanes); return; } // p537: Build office > Room shows only that room
    if (deptFrontMats && !deptFocus) deptFrontClip(false);
    if (y != null) {
      buildPlanes[0].set(V(0, 1, 0), -(y - .2)); buildPlanes[1].set(V(0, -1, 0), up != null ? up - .3 : 1e6);
      if (renderer.clippingPlanes !== buildPlanes) renderer.clippingPlanes = buildPlanes;
      return;
    }
  }
  if (deptFocus) { deptTick(); return; }
  if (deptFrontMats) deptFrontClip(false);
  if (renderer.clippingPlanes.length) renderer.clippingPlanes = [];
}
function setDeptFocus(setupId, locked) {
  const r = setupId ? deptRoomOf(setupId) : null;
  if (!r) { // back to the whole office
    if (!deptFocus) return false;
    deptFocus = null; renderer.clippingPlanes = []; deptFrontClip(false); controls.enablePan = true; controls.maxDistance = 110; controls.minDistance = 6; loftRoomFocus = false;
    deptButtonsHidden.forEach((b) => { b.hidden = false; }); deptButtonsHidden = [];
    goView('all'); return false;
  }
  deptFocus = { r, y: r.lv ? LMZ : 0, locked: !!locked, id: setupId };
  deptButtonsHidden.forEach((b) => { b.hidden = false; }); deptButtonsHidden = [];
  if (locked) { // only your own office: Overview, Walking-in, Pan, Stairs and Lift are put away
    const strip = overviewButton?.parentElement;
    deptButtonsHidden = [...(strip?.querySelectorAll('.iba-real-camera-mode') || []), overviewPanButton, strip?.querySelector('[data-z="home"]')].filter((b) => b && !b.hidden);
    deptButtonsHidden.forEach((b) => { b.hidden = true; });
  }
  deptTick(); deptFocusView(); return true;
}
let walkingView = false, snapWalkingView = false, overviewButton = null, walkingButton = null, overviewPanButton = null;
let walkingHeading = null, touchWalkingPad = null;
const walkingTurns = { w: 0, arrowup: 0, a: PI / 2, arrowleft: PI / 2,
  s: PI, arrowdown: PI, d: -PI / 2, arrowright: -PI / 2 };
const walkingKeys = new Set();
let queuedWalkingKey = null;
function clearWalkingKeys() {
  walkingKeys.clear();
  queuedWalkingKey = null;
}
let walkingYaw = 0, walkingPitch = .31, walkingPanX = 0, walkingPanY = 0;
const walkingTarget = new THREE.Vector3(), walkingCamera = new THREE.Vector3();
function resetWalkingCamera() {
  const me = (G?.people || []).find((person) => person.me);
  walkingHeading = me ? ACT.get(me)?.p.root.rotation.y ?? null : null;
  walkingYaw = 0;
  walkingPitch = .31;
  walkingPanX = walkingPanY = 0;
  snapWalkingView = true;
}
function setWalkingView(on) { if (on && deptFocus?.locked) { window.ibaOfficeLog?.('Walking-in is off: your office is set to show only your department.'); return; } if (on) loftRoomFocus = false;
  walkingView = on;
  if (touchWalkingPad) touchWalkingPad.hidden = !on;
  clearWalkingKeys();
  walkingHeading = null;
  walkingYaw = 0; walkingPitch = .31; walkingPanX = 0; walkingPanY = 0;
  canvas.classList.remove('iba-real-walking-look', 'iba-real-walking-pan');
  snapWalkingView = on;
  controls.enabled = !on;
  canvas.classList.toggle('iba-real-following', on);
  if (on) { fly = null; controls.autoRotate = false; }
  overviewButton?.setAttribute('aria-pressed', String(!on));
  walkingButton?.setAttribute('aria-pressed', String(on));
  if (overviewPanButton) overviewPanButton.disabled = on;
  const strip = overviewButton?.parentElement;
  const home = strip?.querySelector('[data-z="home"]');
  if (home) {
    const label = on ? 'Reset third-person view' : 'Whole office';
    home.title = label;
    home.setAttribute('aria-label', label);
    home.textContent = on ? 'Reset view' : '⌂';
  }
  strip?.querySelectorAll('[data-z="in"],[data-z="out"],[data-z="spin"]').forEach((button) => {
    button.disabled = on;
    if (on && button.dataset.z === 'spin') button.setAttribute('aria-pressed', 'false');
  });
}
function goView(key) {
  if (deptFocus?.locked && key !== deptFocus.r.id) { deptFocusView(); return; } // p442: a locked department stays in its own room
  if (walkingView) setWalkingView(false);
  const floor = LOFT ? currentLoftPosition()?.floor : 0;
  if ((floor === -1 && !homeArea(currentLoftPosition())) || loftBasementInView()) key = 'basement';
  else if (floor === -1) key = 'homebase';
  else if (floor === 2) key = homeArea(currentLoftPosition()) ? 'home' : 'rooftop'; // p416: the house's 2nd floor is not the office roof
  let v; if (key === 'basement' && loftBasementAllowed() && (floor === -1 || loftBasementInView())) v = { t: [innerWidth > 1000 ? 6 : 1,-2.6,-1.5], c: [innerWidth > 1000 ? 6 : 1,34,25] };
  else if (key === 'rooftop') v = { t: [0,loftStops[2].y,0], c: [10,loftStops[2].y+25,28] };
  else if (key === 'homebase' && LOFT && loftOwner()) { const [bx, bz] = HP(15, 32); v = { t: [bx, loftStops[-1].y, bz], c: [bx - 5, loftStops[-1].y + 15, bz + 13] }; }
  else if (key === 'drive' && LOFT && loftOwner()) v = { t: [(LX1 + HOX) / 2 + 2, 1, 6], c: [(LX1 + HOX) / 2 - 4, 30, 42] };
  else if (key === 'home' && LOFT && loftOwner()) v = { t: [HOX, 2, HOZ + 1], c: [HOX - 11, 23, HOZ + 27] };
  else if (key === 'all') v = defaultView(); else if (key === 'info') v = LOFT ? (() => { const p = loftInfoAt(); return { t: [p.x, 1.4, p.z], c: [p.x + 4.6, 3.8, p.z + 1.8] }; })() : { t: [0, .6, HZ], c: [0, 8, HZ + 9] }; else v = roomView(roomById(key));
  controls.minDistance = v.near ? 3 : 6; loftRoomFocus = !!v.near; // p362: the inside-the-office view sits closer than the usual zoom limit
  fly = { t0: controls.target.clone(), c0: camera.position.clone(), t1: V(...v.t), c1: V(...v.c), k: 0 };
}
function focusOnMe(far) {
  if (deptFocus) { deptFocusView(); return; } // p442
  const p = currentLoftPosition(); if (!p) return;
  if (walkingView && !far) { snapWalkingView = true; return; }
  const dir = camera.position.clone().sub(controls.target); if (dir.lengthSq() < .01) dir.set(0, 1, 1);
  dir.normalize(); if (dir.y < .5) { dir.y = .5; dir.normalize(); }
  const t = V(p.x, (p.y || 0) + 1, p.z), dist = far || (homeArea(p) ? 16 : 18);
  loftRoomFocus = false; myRoomBack = null; controls.minDistance = 6; // p426: no lastView reset (that made the app fly back to the office)
  fly = { t0: controls.target.clone(), c0: camera.position.clone(), t1: t, c1: t.clone().addScaledVector(dir, dist), k: 0 };
}
document.addEventListener('keydown', (e) => { if ((e.key === 'c' || e.key === 'C') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && !e.target?.closest?.('input,textarea,select,[contenteditable]') && !document.querySelector('dialog[open]') && canvas.isConnected) focusOnMe(); });
function defaultView() { if (LOFT) { const ox = innerWidth > 1000 ? 4 : 0; return innerHeight > innerWidth * 1.1 ? { t: [0, 1, 0], c: [0, 34, 26] } : { t: [ox, 1, 0], c: [ox + 12, 34, 38] }; } const portrait = innerHeight > innerWidth * 1.1; const ox = innerWidth > 1000 ? 7.5 : 0; /* p180: side panel is on the right */ return portrait ? { t: [0, 0, 2], c: [0, 96, 54] } : { t: [ox, 0, 1.6], c: [ox, 62, 54] }; }
function followMyAvatar(dt) {
  const me = (G.people || []).find((person) => person.me);
  const avatar = me && ACT.get(me)?.p.root;
  if (!avatar || !avatar.visible) { goView('all'); return; }
  const { x, y, z } = avatar.position;
  const heading = walkingHeading ?? avatar.rotation.y;
  const forwardX = Math.sin(heading), forwardZ = Math.cos(heading);
  walkingTarget.set(x + forwardX * .85, y + 1.25, z + forwardZ * .85);
  const angle = heading + walkingYaw, distance = 3.65, ring = Math.cos(walkingPitch) * distance;
  walkingTarget.x += Math.cos(angle) * walkingPanX;
  walkingTarget.z -= Math.sin(angle) * walkingPanX;
  walkingTarget.y += walkingPanY;
  walkingCamera.set(walkingTarget.x - Math.sin(angle) * ring,
    walkingTarget.y + Math.sin(walkingPitch) * distance, walkingTarget.z - Math.cos(angle) * ring);
  const blend = snapWalkingView ? 1 : 1 - Math.exp(-8 * dt);
  snapWalkingView = false;
  camera.position.lerp(walkingCamera, blend);
  controls.target.lerp(walkingTarget, blend);
  camera.lookAt(controls.target);
}
// p400 (martin): W/A/S/D also move your character in Overview (camera-relative, camera stays put). Arrows stay
// Walking-in only, so they keep scrolling lists in Overview. Never while typing, in a window or in build mode.
const OVERVIEW_WALK_KEYS = new Set(['w', 'a', 's', 'd']);
function canUseWalkingKeys(target, key) {
  const office = document.getElementById('iba-office');
  if (!walkingView && (realBuild || window.ibaBasementBuild?.active || window.ibaHomeBuild?.active || (key && !OVERVIEW_WALK_KEYS.has(key)))) return false;
  return office && !office.hidden && office.classList.contains('iba-real') &&
    !office.classList.contains('iba-off-monitor-open') && !document.querySelector('dialog[open]') && !office.querySelector('.iba-off-pop:not([hidden])') &&
    !target?.closest?.('input,textarea,select,[contenteditable]');
}
function loftCanWalk(x, z, floor) {
  const inBody = x > LX0 + .2 && x < LX1 - .2 && z > LZ0 + .2 && z < LZ1 - .2;
  if (!inBody) { // p402: outside = the owner's garden + home only, through the right EXIT door
    if (!LOFT || !loftOwner() || (floor !== 0 && floor !== 1 && floor !== 2 && floor !== -1)) return false; // p416: the house has 3 floors
    const exitGap = floor === 0 && ((Math.abs(z + 2.75) < .42 && x >= LX1 - .2 && x <= LX1 + .5) || // right EXIT
      (Math.abs(x - LOFT_ENTRY_X) < .62 && z >= LZ1 - .2 && z <= LZ1 + .5) || (Math.abs(x + 9) < .42 && z <= LZ0 + .2 && z >= LZ0 - .5)); // p416: front doors + back EXIT too
    const away = x < LX0 - .5 || x > LX1 + .5 || z < LZ0 - .5 || z > LZ1 + .5;
    if (!exitGap && !(away && homeCanWalk(x, z, floor))) return false;
  } else if (!loftCanAccess(floor) || (floor === 1 && x > LLW - .2 && z > LME - .2)) return false;
  if (inBody && floor === -1) {
    const { left, right, back, front } = basementBounds;
    const inGameRoom = x >= left + .25 && x <= right - .25 && z >= back + .25 && z <= front - .25;
    const inPassage = loftOwner() && x >= secretPassage.left + .25 && x <= right - .25 &&
      z >= secretPassage.doorZ + .25 && z <= back + .25;
    if (!inGameRoom && !inPassage) return false;
  }
  if (inBody && Math.abs(x - loftLiftX) < 1.18 && Math.abs(z - loftLiftZ) < 1.18) return false;
  for (const { inverse, w, d, y } of loftFurniture[floor]) {
    loftProbe.set(x, y, z).applyMatrix4(inverse);
    if (Math.abs(loftProbe.x) < w && Math.abs(loftProbe.z) < d) return false;
  }
  return !loftWalls.some(({ a, b, level }) => {
    if (level !== floor) return false;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = dx * dx + dz * dz;
    if (!len) return false;
    const t = THREE.MathUtils.clamp(((x - a[0]) * dx + (z - a[1]) * dz) / len, 0, 1);
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < .23;
  });
}
function currentLoftPosition() {
  if (loftPosition) return loftPosition;
  const me = myRealAvatar(), actor = me && ACT.get(me)?.p.root;
  if (!actor?.visible) return null;
  const { x, y, z } = actor.position;
  const floor = loftLevelOfY(y);
  return { x, y: loftStops[floor].y, z, floor };
}
function routeLoft(from, x, z, floor) {
  if (!loftCanWalk(x, z, floor)) return null;
  const ok = (wx, wz) => loftCanWalk(wx, wz, floor);
  const inA = !homeOutside(from.x, from.z), inB = !homeOutside(x, z);
  if (inA && inB) return walkRoute(from.x, from.z, [[x, z]], ok);
  // p402: between the office and the garden / home: always through the right EXIT door
  const box = (a, b) => ({ x0: Math.max(HOME_YARD.x0, Math.min(a[0], b[0]) - 9), x1: Math.min(HOME_YARD.x1, Math.max(a[0], b[0]) + 9), z0: Math.max(HOME_YARD.z0, Math.min(a[1], b[1]) - 14), z1: Math.min(HOME_YARD.z1, Math.max(a[1], b[1]) + 14), side: .35 }); // p416: room to go round to the house's front gate
  const yard = (a, b) => walkRoute(a[0], a[1], [b], ok, box(a, b));
  if (!inA && !inB) return yard([from.x, from.z], [x, z]);
  if (floor !== 0) return null;
  // p416: three ways out for the owner (right EXIT, front glass doors, back EXIT): try the nearest first
  const exits = [
    { IN: [LX1 - .75, -2.75], OUT: [LX1 + 1.0, -2.75], inside: (wx) => wx < LX1 - .3 },
    { IN: [LOFT_ENTRY_X, LZ1 - .9], OUT: [LOFT_ENTRY_X, LZ1 + 1.1], inside: (wx, wz) => wz < LZ1 - .3 },
    { IN: [-9, LZ0 + .8], OUT: [-9, LZ0 - 1.0], inside: (wx, wz) => wz > LZ0 + .3 }
  ], inPt = inA ? [from.x, from.z] : [x, z], outPt = inA ? [x, z] : [from.x, from.z];
  exits.sort((p, q) => (Math.hypot(p.IN[0] - inPt[0], p.IN[1] - inPt[1]) + Math.hypot(p.OUT[0] - outPt[0], p.OUT[1] - outPt[1])) - (Math.hypot(q.IN[0] - inPt[0], q.IN[1] - inPt[1]) + Math.hypot(q.OUT[0] - outPt[0], q.OUT[1] - outPt[1])));
  for (const e of exits) {
    let IN = e.IN; const OUT = e.OUT;
    if (!ok(...IN)) IN = escapeSpot(IN[0], IN[1], (wx, wz) => e.inside(wx, wz) && ok(wx, wz)) || IN; // something stands right inside the door
    if (inA) { const a = walkRoute(from.x, from.z, [IN], ok), b = a && yard(OUT, [x, z]); if (a && b) return [...a, OUT, ...b]; continue; }
    const a = yard([from.x, from.z], OUT), b = a && walkRoute(IN[0], IN[1], [[x, z]], ok);
    if (a && b) return [...a, IN, ...b];
  }
  return null;
}
function openPrivateLift() {
  if (currentLoftPosition()?.floor !== 0 || !loftOwner() || loftTrip) return;
  showFixtureActions(['Take private lift to basement'], () => startLoftTrip('private lift'));
}
function openLoftLift() {
  const from = currentLoftPosition(), office = document.getElementById('iba-office');
  if (!from || loftTrip || !office || loftFloorDialog?.open) return;
  clearWalkingKeys();
  const dialog = document.createElement('dialog');
  dialog.id = 'iba-loft-floor-picker';
  dialog.setAttribute('aria-label', 'Lift destination');
  dialog.innerHTML = '<h3>Lift destination</h3>';
  for (const floor of [2,1,0,-1]) {
    if (!loftCanAccess(floor)) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.loftFloor = floor;
    button.textContent = loftStops[floor].button + ' · ' + loftStops[floor].name + (from.floor === floor ? ' · Here' : '');
    button.disabled = from.floor === floor;
    button.onclick = () => { dialog.close(); startLoftTrip('lift', floor); };
    dialog.append(button);
  }
  const close = document.createElement('button');
  close.type = 'button'; close.textContent = 'Cancel'; close.onclick = () => dialog.close(); dialog.append(close);
  dialog.onclose = () => { dialog.remove(); if (loftFloorDialog === dialog) loftFloorDialog = null; };
  office.append(dialog); loftFloorDialog = dialog; dialog.showModal();
}
// p402 (martin): Home menu (owner only): walk home / back to the office, curtains, which bots are at home
let homeMenu = null;
function openHomeMenu() {
  const office = document.getElementById('iba-office');
  if (!LOFT || !loftOwner() || !office || homeMenu?.open) return;
  clearWalkingKeys();
  const d = document.createElement('dialog'); d.id = 'iba-home-menu'; d.setAttribute('aria-label', 'Home');
  const draw = () => {
    const at = currentLoftPosition(), home = window.ibaOfficeBotHome;
    d.innerHTML = '<h3>My home</h3>';
    const add = (text, fn, extra) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; if (extra) b.className = extra; b.onclick = fn; d.append(b); return b; };
    if (at && homeOutside(at.x, at.z)) add('Walk back to the office', () => { d.close(); walkHomeTo([LX1 - 2.2, -2.75], false); });
    else add('Walk home', () => { d.close(); walkHomeTo(HP(21.5, 19.2), true); });
    add('Look at the house', () => { d.close(); goView('home'); });
    add('Watch TV (IrwFlix)', () => { d.close(); openHomeTv(); });
    if (homeSleep) add('Get up', () => { d.close(); homeSleep = null; if (loftPosition) loftPosition = { ...loftPosition, x: homeBeds.martin.side[0] + .01 }; });
    else add('Go to bed', () => { d.close(); homeGoToBed(); });
    add(homeCarAt === 'home' ? 'Drive to the office' : 'Drive home', () => { d.close(); startHomeDrive(homeCarAt === 'home' ? 'office' : 'home'); });
    add(homeCurtainsClosed ? 'Open the curtains' : 'Close the curtains', () => { setHomeCurtains(!homeCurtainsClosed); draw(); });
    const h = document.createElement('p'); h.className = 'iba-home-note'; h.textContent = 'Bots at home sleep in their room and do no work (no database reads). After work hours (Sat-Wed 6 PM, Thursday 2 PM, all Friday) they go home by themselves.'; d.append(h);
    for (const n of ['Rina', 'Sami', 'Rafi', 'Ana']) {
      const manual = home?.manual ? !!home.manual(n) : !!home?.has?.(n), closed = !!home?.afterHours?.(), on = manual || closed;
      const b = add(n + (manual ? ' · at home, sleeping' : closed ? ' · at home, office closed' : ' · at work'), async (e) => { e.target.disabled = true; try { await home?.set?.(n, !manual); } catch (_) {} draw(); }, on ? 'is-home' : '');
      if (closed && !manual) { b.disabled = true; b.title = 'Bots work Sat-Wed 8 AM-6 PM, Thursday 8 AM-2 PM; Friday off. They come back by themselves.'; }
    }
    add('Close', () => d.close());
  };
  draw(); window.ibaOfficeBotHome?.load?.().then(() => { if (d.open) draw(); });
  d.onclose = () => { d.remove(); if (homeMenu === d) homeMenu = null; };
  office.append(d); homeMenu = d; d.showModal();
}
function walkHomeTo([x, z], toHouse) {
  const from = currentLoftPosition();
  if (!from) { window.ibaOfficeLog?.('Your avatar must be in the office first.'); return; }
  if (from.floor !== 0) { window.ibaOfficeLog?.(homeArea(from) ? 'Take the stairs or the lift down to the ground floor first.' : 'Go down to the ground floor first.'); return; }
  if (loftTrip) return;
  if (!startClickWalk(V(x, 0, z))) return;
  if (!walkingView) goView(toHouse ? 'home' : 'all');
}
function startLoftTrip(kind, destination) {
  const from = currentLoftPosition();
  if (!from || loftTrip) return;
  if (kind === 'lift' && destination == null && !homeArea(from)) return openLoftLift();
  if (kind === 'private lift') {
    if (from.floor !== 0 || !loftOwner() || !privateLift.platform) return;
    const { x, z } = privateLift;
    const path = routeLoft(from, x, z, 0);
    if (!path) { window.ibaOfficeLog?.('No clear route to the private lift.'); return; }
    const y = loftStops[-1].y;
    interaction = null;
    loftPosition = from;
    loftTrip = { floor: -1, kind, steps: [
      ...path.map(([x, z]) => ({ x, y: 0, z })),
      { x, y, z, privateRide: true },
      { x, y, z: secretPassage.doorZ - .44 },
      { x, y, z: secretPassage.doorZ + .75, privateExit: true },
      { x, y, z: basementBounds.back + .7 }
    ] };
    clearWalkingKeys();
    controls.autoRotate = false;
    return;
  }
  if (String(kind).startsWith('home stairs') || (kind === 'stairs' && homeArea(from))) { // p416: two flights in the house
    const lane = kind === 'home stairs 0' ? 0 : kind === 'home stairs 1' ? 1 : -1;
    startHomeStairs(from, lane < 0 ? undefined : from.floor === lane ? true : from.floor === lane + 1 ? false : undefined); return;
  }
  if (kind === 'home lift' || (kind === 'lift' && homeArea(from))) { if (destination == null) openHomeLift(from); else startHomeLift(from, destination); return; }
  if (kind === 'stairs' && from.floor !== 0 && from.floor !== 1) {
    window.ibaOfficeLog?.('Use the lift from this floor.');
    return;
  }
  const upper = from.floor === 1, ground = [loftStairX, LME + loftStairRun + .36], top = [loftStairX, LME - .35];
  const floor = kind === 'lift' ? destination : 1 - from.floor;
  if (floor === from.floor || !loftCanAccess(floor)) return;
  const exit = kind === 'lift' ? loftLiftLanding(floor) : upper ? ground : top;
  const entry = kind === 'lift' ? loftLiftLanding(from.floor) : upper ? top : ground;
  const path = routeLoft(from, ...entry, from.floor);
  if (!path) { window.ibaOfficeLog?.('No clear route to the ' + kind + '.'); return; }
  const y = loftStops[floor].y, steps = path.map(([x, z]) => ({ x, y: from.y, z }));
  if (kind === 'lift') {
    steps.push({ x: loftLiftX, y: from.y, z: loftLiftZ, lift: 'board' }, { x: loftLiftX, y, z: loftLiftZ, lift: 'ride' });
  } else {
    const treads = Array.from({ length: 20 }, (_, i) => ({
      x: loftStairX, y: (i + 1) * LMZ / 20,
      z: LME + loftStairRun - (i + .5) * loftStairRun / 20
    }));
    steps.push(...(upper ? treads.reverse() : treads));
  }
  steps.push({ x: exit[0], y, z: exit[1], lift: kind === 'lift' ? 'exit' : undefined });
  interaction = null;
  loftPosition = from;
  loftTrip = { steps, floor, kind };
}
function stepLoftTrip(dt) {
  if (!loftTrip || !loftPosition) return false;
  const { steps, floor } = loftTrip, to = steps[0], from = loftPosition;
  if (to.lift === 'board' && Math.abs(loftLiftY - from.y) > .005) {
    loftLiftY += Math.sign(from.y - loftLiftY) * Math.min(Math.abs(from.y - loftLiftY), dt * 1.9);
    loftWalking = false;
    return false;
  }
  if (to.lift) {
    const opening = to.lift === 'ride' ? 0 : 1;
    const change = opening - loftDoorOpen;
    loftDoorOpen += Math.sign(change) * Math.min(Math.abs(change), dt * 1.45);
    if (loftDoorOpen !== opening) return false;
  }
  if (to.privateExit && secretPassage.open < 1) {
    secretPassage.open = Math.min(1, secretPassage.open + dt * 1.7);
    loftWalking = false;
    return false;
  }
  const distance = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  let t;
  if (to.privateRide) {
    if (!loftTrip.privateCamera && !walkingView) {
      fly = null;
      loftTrip.privateCamera = { eye: V(0, 0, 0), target: V(0, 0, 0) };
    }
    to.elapsed = (to.elapsed || 0) + dt;
    t = Math.min(1, to.elapsed / 2.5);
    from.y = THREE.MathUtils.lerp(0, to.y, THREE.MathUtils.smoothstep(t, 0, 1));
    privateLift.platform.position.y = from.y;
  } else {
    const speed = to.drive ? (to.rev ? 2.4 : 7) : to.lift === 'ride' || to.homeRide ? 1.9 : Math.abs(to.y - from.y) > .01 ? 1.25 : 2.35;
    t = distance > 0 ? Math.min(1, dt * speed / distance) : 1;
    for (const key of ['x', 'y', 'z']) from[key] += (to[key] - from[key]) * t;
    if (to.lift === 'ride') loftLiftY = from.y;
  }
  loftWalking = to.lift !== 'ride' && !to.privateRide && !to.homeRide && !to.drive;
  if (t === 1) {
    steps.shift();
    if (!steps.length) {
      const prior = from.floor;
      from.floor = floor;
      if (prior !== floor && floor === -1) {
        if (walkingView) {
          resetWalkingCamera();
          walkingHeading = Math.atan2(.5 - from.x, 1.5 - from.z);
        } else {
          controls.autoRotate = false;
          goView('basement');
          if (fly && loftTrip.kind !== 'private lift') fly.k = 1;
        }
      } else if (!walkingView && prior !== floor && !homeArea(from) && (prior === -1 || prior === 2 || floor === 2)) {
        goView(floor === 2 ? 'rooftop' : 'all');
      }
      const { target } = loftTrip, me = myRealAvatar();
      loftTrip = null;
      if (target && me) {
        interaction = { me, target, until: tAcc + 2.5 };
        if (target.action) window.ibaOfficeLog?.(target.action);
      }
    }
  }
  return loftWalking;
}
function canWalkReal(x, z) {
  const radius = .17;
  if (Math.abs(x) >= BX - radius || Math.abs(z) >= BZ - radius) return false;
  for (const wall of SEGS) {
    const along = wall.o === 'h' ? x : z;
    const across = wall.o === 'h' ? z : x;
    const nearest = Math.max(wall.a, Math.min(wall.b, along));
    if (Math.hypot(along - nearest, across - wall.c) < radius + T_IN / 2) return false;
  }
  return !blocksRealFurniture(x, z) &&
    !blocksRealFurniture(x + radius, z) && !blocksRealFurniture(x - radius, z) &&
    !blocksRealFurniture(x, z + radius) && !blocksRealFurniture(x, z - radius);
}
let clickWalk = null, interaction = null;
const interactionHits = [];
const fixtureActions = {
  seat: ['Sit here'], toilet: ['Use toilet'], wash: ['Wash hands'], vending: ['Get a drink'], snacks: ['Get crackers'],
  fridge: ['Get food', 'Get a drink'], plant: ['Water the plant']
};
function showFixtureActions(actions, onSelect) {
  const office = document.getElementById('iba-office');
  if (!office || office.hidden || office.querySelector('#iba-real-actions')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'iba-real-actions';
  dialog.setAttribute('aria-label', 'Object actions');
  const heading = document.createElement('h3');
  heading.textContent = 'What would you like to do?';
  dialog.append(heading);
  for (const label of [...actions, 'Cancel']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => {
      dialog.close();
      if (label !== 'Cancel') onSelect(label);
    });
    dialog.append(button);
  }
  office.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
}
function buildInteractionHits() {
  for (const target of interactionTargets) {
    const k = TOUCH ? 1.3 : 1; // p428: easier to tap furniture on a phone
    const hit = new THREE.Mesh(new THREE.BoxGeometry(target.width * k, target.height * k, target.depth * k),
      new THREE.MeshBasicMaterial({ visible: false }));
    hit.matrixAutoUpdate = false;
    hit.matrix.copy(target.xf.m).multiply(new THREE.Matrix4().makeTranslation(0, target.height / 2, 0));
    hit.userData.interaction = target;
    scene.add(hit);
    interactionHits.push(hit);
  }
}
function walkSegment(ax, az, bx, bz, walkable = canWalkReal) {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / .15));
  for (let i = 1; i <= steps; i++) {
    if (!walkable(ax + (bx - ax) * i / steps, az + (bz - az) * i / steps)) return false;
  }
  return true;
}
// p250 (martin): sitting at a desk puts you inside the desk/chair outline, so every route from there looked blocked and
// people could not stand up. Start the route from the nearest free spot (a short step out of the chair).
function escapeSpot(x, z, walkable = canWalkReal) {
  if (walkable(x, z)) return null;
  for (let r = .2; r <= 1.6; r += .2) for (let a = 0; a < 16; a++) { const px = x + Math.sin(a * PI / 8) * r, pz = z + Math.cos(a * PI / 8) * r; if (walkable(px, pz)) return [px, pz]; }
  return null;
}
function walkRoute(x, z, goals, walkable = canWalkReal, box = null) {
  const out = escapeSpot(x, z, walkable);
  if (out) { const rest = walkRoute(out[0], out[1], goals, walkable, box); return rest ? [out, ...rest] : null; }
  const close = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
  for (const goal of goals) {
    if (walkSegment(x, z, ...goal, walkable)) return [goal];
  }
  // p402: box = another search area (the owner's garden / home), else the building (BX x BZ)
  const side = box?.side || .4, ox = box ? box.x0 : -BX, oz = box ? box.z0 : -BZ;
  const width = Math.ceil((box ? box.x1 - box.x0 : BX * 2) / side), height = Math.ceil((box ? box.z1 - box.z0 : BZ * 2) / side);
  const point = (i, j) => [(i + .5) * side + ox, (j + .5) * side + oz];
  const cell = (wx, wz) => [Math.floor((wx - ox) / side), Math.floor((wz - oz) / side)];
  const key = (i, j) => j * width + i;
  const [sx, sz] = cell(x, z);
  const queue = [], parent = new Map();
  function add(i, j, prev) {
    if (i < 0 || i >= width || j < 0 || j >= height || parent.has(key(i, j))) return;
    const destination = point(i, j);
    if (!walkSegment(...(prev ? point(...prev) : [x, z]), ...destination, walkable)) return;
    const node = [i, j]; parent.set(key(i, j), prev); queue.push(node);
  }
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) add(sx + i, sz + j, null);
  for (let head = 0; head < queue.length; head++) {
    let node = queue[head];
    const [i, j] = node, [wx, wz] = point(i, j);
    const goal = goals.find(([gx, gz]) => close(gx, gz, wx, wz) < .65 && walkSegment(wx, wz, gx, gz, walkable));
    if (goal) {
      const path = [goal];
      while (node) {
        path.push(point(...node));
        node = parent.get(key(...node));
      }
      path.reverse();
      const direct = [];
      let origin = [x, z];
      for (let k = 0; k < path.length;) {
        let end = k;
        while (end + 1 < path.length && walkSegment(...origin, ...path[end + 1], walkable)) end++;
        origin = path[end]; direct.push(origin); k = end + 1;
      }
      return direct;
    }
    add(i + 1, j, node); add(i - 1, j, node); add(i, j + 1, node); add(i, j - 1, node);
  }
  return null;
}
function startClickWalk(point, target) {
  if (deptFocus?.locked) { const p = point || target?.xf.world(0, 0, 0); if (p && !deptFocusHas(p.x, p.z, -.2)) { window.ibaOfficeLog?.('That spot is outside your department.'); return false; } } // p442
  if (LOFT) {
    const from = currentLoftPosition();
    if (!from || (loftTrip && loftTrip.kind !== 'walk') || (!point && !target)) return false;
    const me = myRealAvatar();
    if (target && (target.kind === 'seat' || target.kind === 'toilet')) {
      const occupied = SEATP.find(s => s.s.xf === target.xf)?.by;
      if ((occupied && occupied !== me) || pickSlot(target, me, null, null) < 0) {
        window.ibaOfficeLog?.('This seat is occupied.');
        return false;
      }
    }
    const item = target?.xf.world(0, 0, 0);
    if (item && loftLevelOfY(item.y) !== from.floor) return false;
    const gxf = target && target.slotWant != null ? slotXf(target, target.slotWant) : target?.xf; // p426: walk up to the chosen place
    const goals = target ? [[0, target.depth / 2 + .35], [0, -target.depth / 2 - .35],
      [target.width / 2 + .35, 0], [-target.width / 2 - .35, 0]].map(([x, z]) => (x && target.slotWant != null ? target.xf : gxf).world(x, 0, z)) : [point];
    let path = null;
    for (const goal of goals) { path = routeLoft(from, goal.x, goal.z, from.floor); if (path) break; }
    if (!path) { window.ibaOfficeLog?.('No clear route to that spot.'); return false; }
    interaction = null;
    loftPosition = from;
    loftTrip = { steps: path.map(([x, z]) => ({ x, y: from.y, z })), floor: from.floor, kind: 'walk', target };
    return true;
  }
  const me = myRealAvatar(), actor = me && ACT.get(me);
  if (!actor?.p.root.visible || me.inside === false || me.path?.length) return false;
  const [x, z] = TW(me.x, me.y);
  const goals = target
    ? [[0, target.depth / 2 + .35], [0, -target.depth / 2 - .35],
      [target.width / 2 + .35, 0], [-target.width / 2 - .35, 0]].map(([dx, dz]) => {
        const p = target.xf.world(dx, 0, dz); return [p.x, p.z];
      })
    : [[point.x, point.z]];
  const accessible = goals.filter(([gx, gz]) => canWalkReal(gx, gz));
  const path = accessible.length && walkRoute(x, z, accessible);
  if (!path) {
    window.ibaOfficeLog?.(target ? 'There is no clear route to this item.' : 'There is no clear route to that spot.');
    return false;
  }
  const occupied = target && SEATP.find(seat => seat.s.xf === target.xf)?.by;
  if (occupied && occupied !== me) { window.ibaOfficeLog?.('This seat is occupied.'); return false; }
  freeSeat(actor);
  interaction = null;
  clickWalk = { me, path, target };
  return true;
}
function stepClickWalk(dt) {
  if (!clickWalk) return false;
  const { me, path, target } = clickWalk;
  if (me.hidden || me.inside === false || me.path?.length || myRealAvatar() !== me) {
    clickWalk = null; return false;
  }
  const [x, z] = TW(me.x, me.y), [gx, gz] = path[0];
  const remaining = Math.hypot(gx - x, gz - z);
  if (remaining <= 2.6 * dt) {
    me.x += gx - x; me.y += gz - z;
    path.shift();
    if (!path.length) {
      clickWalk = null;
      if (target) {
        interaction = { me, target, until: tAcc + 2.5 };
        if (target.action) window.ibaOfficeLog?.(target.action);
      }
    }
    return !!path.length;
  }
  const pace = 2.6 * dt / remaining;
  const nx = x + (gx - x) * pace, nz = z + (gz - z) * pace;
  if (!canWalkReal(nx, nz) && canWalkReal(x, z)) { // p250: stepping out of a chair / desk is always allowed
    // p249 (martin): bumped into a wall / furniture. Do not just stop: slide along it, else plan a new route
    // from here to the same goal, else side-step to free space and try again. Gives up only after a few tries.
    if (canWalkReal(nx, z)) { me.x += nx - x; return true; }
    if (canWalkReal(x, nz)) { me.y += nz - z; return true; }
    clickWalk.bumps = (clickWalk.bumps || 0) + 1;
    if (clickWalk.bumps <= 6) {
      const goal = path[path.length - 1];
      const again = walkRoute(x, z, [goal]);
      if (again && again.length && !(again.length === 1 && again[0] === goal && clickWalk.bumps > 1)) { clickWalk.path = again; return true; }
      const head = Math.atan2(gx - x, gz - z);
      for (const turn of [.6, -.6, 1.1, -1.1, 1.6, -1.6, 2.3, -2.3]) {
        const sx = x + Math.sin(head + turn) * .25, sz = z + Math.cos(head + turn) * .25;
        if (canWalkReal(sx, sz)) { me.x += sx - x; me.y += sz - z; return true; }
      }
    }
    clickWalk = null;
    window.ibaOfficeLog?.('I got stuck on the way. Click the spot again or pick a nearer one.');
    return false;
  }
  me.x += nx - x; me.y += nz - z;
  if (clickWalk.bumps && path.length) clickWalk.bumps = Math.max(0, clickWalk.bumps - .02); // free walking again
  return true;
}
const stick = { on: false, x: 0, y: 0 }; // p428: phone joystick (left thumb), -1..1
function stepWalkingKeys(dt) {
  if (!queuedWalkingKey && !walkingKeys.size && !stick.on) return false;
  if (!canUseWalkingKeys(document.activeElement)) { clearWalkingKeys(); return false; }
  if (!walkingView) for (const k of walkingKeys) if (!OVERVIEW_WALK_KEYS.has(k)) walkingKeys.delete(k); // arrows held from Walking-in
  const me = myRealAvatar(), avatar = me && ACT.get(me)?.p.root;
  if (!avatar?.visible || me.hidden || me.inside === false || me.path?.length) return false;
  const keys = new Set(walkingKeys);
  if (queuedWalkingKey) keys.add(queuedWalkingKey);
  queuedWalkingKey = null;
  let forward = Number(keys.has('w') || keys.has('arrowup')) - Number(keys.has('s') || keys.has('arrowdown'));
  let left = Number(keys.has('a') || keys.has('arrowleft')) - Number(keys.has('d') || keys.has('arrowright'));
  if (stick.on && Math.hypot(stick.x, stick.y) > .18) { forward = -stick.y; left = -stick.x; }
  if (!forward && !left) return false;
  clickWalk = null;
  interaction = null;
  let angle;
  if (walkingView) {
    walkingHeading ??= avatar.rotation.y;
    angle = walkingHeading + walkingYaw + Math.atan2(left, forward);
  } else { // Overview: W = away from the camera (up the screen), A/D = screen left/right
    angle = Math.atan2(controls.target.x - camera.position.x, controls.target.z - camera.position.z) + Math.atan2(left, forward);
  }
  const distance = 2.6 * dt * (stick.on ? Math.min(1, Math.max(.35, Math.hypot(stick.x, stick.y))) : 1);
  const dx = Math.sin(angle) * distance, dz = Math.cos(angle) * distance;
  if (LOFT) {
    if (loftTrip && loftTrip.kind !== 'walk') return false;
    const from = currentLoftPosition();
    if (!from) return false;
    loftTrip = null;
    const nx = from.x + dx, nz = from.z + dz;
    if (deptFocus?.locked && !deptFocusHas(nx, nz, -.3) && deptFocusHas(from.x, from.z, -.3)) return false; // p442: stay in your room
    if (!loftCanWalk(nx, nz, from.floor) && loftCanWalk(from.x, from.z, from.floor)) return false;
    loftPosition = { ...from, x: nx, z: nz };
    loftWalking = true;
    return true;
  }
  const [x, z] = TW(me.x, me.y);
  if (deptFocus?.locked && !deptFocusHas(x + dx, z + dz, -.3) && deptFocusHas(x, z, -.3)) return false; // p442: stay in your room
  if (canWalkReal(x + dx, z + dz) || !canWalkReal(x, z)) { // p250: from a chair you can always step out
    me.x += dx;
    me.y += dz;
    return true;
  }
  // Slide along an obstacle if the requested movement has a clear component.
  if (Math.abs(dx) > 1e-5 && canWalkReal(x + dx, z)) { me.x += dx; return true; }
  if (Math.abs(dz) > 1e-5 && canWalkReal(x, z + dz)) { me.y += dz; return true; }
  return false;
}
document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
  const key = event.key.toLowerCase();
  if (!Object.hasOwn(walkingTurns, key) || !canUseWalkingKeys(event.target, key)) return;
  event.preventDefault();
  if (event.repeat) return;
  walkingKeys.add(key);
  queuedWalkingKey = key;
});
document.addEventListener('keyup', (event) => walkingKeys.delete(event.key.toLowerCase()));
window.addEventListener('blur', clearWalkingKeys);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearWalkingKeys(); });

async function loadModels(onP) {
  const loader = new GLTFLoader(); const prog = { m: 0, f: 0 };
  const one = (url, key) => new Promise((res, rej) => loader.load(url, res, e => { if (e.total) { prog[key] = e.loaded / e.total; onP((prog.m + prog.f) / 2); } }, rej));
  const [m, f] = await Promise.all([one('models/man.glb?v=' + MODELS_V, 'm'), one('models/woman.glb?v=' + MODELS_V, 'f')]);
  const norm = (g, H) => { g.scene.updateMatrixWorld(true); const b = boneMap(g.scene); const top = b.HeadTop_End.getWorldPosition(new THREE.Vector3()).y, foot = Math.min(b.LeftToeBase.getWorldPosition(new THREE.Vector3()).y, b.LeftFoot.getWorldPosition(new THREE.Vector3()).y - .08); return { scene: g.scene, scale: H / (top - foot), foot }; };
  return { m: norm(m, 1.76), f: norm(f, 1.66) };
}


/* ====================================================================== glue: the sample scene driven by the real office
   Everything above this line is martin's approved sample (building, furniture, textures, people, bots, sun, hologram).
   Below: the real office's people / bots / cabinets / rooms move it. Office logic stays in js/iba-office.js. */
const ROOMMAP = { md: 'md', coo: 'coo', pd: 'pd', meet: 'board', spA: 'mep', fin: 'fin', meet2: 'meet2', bot: 'bot', it: 'it', log: 'log', archive: 'archive',
  acc: 'acc', spB: 'spare', hrd: 'hr', site: 'site', wh: 'wh', hr: 'proc', me: 'irwin', qs: 'qs', break: 'lounge', rec: 'rec', pantry: 'pantry', wc: 'men', wcl: 'lobby', wca: 'accwc', wcw: 'women' };
const TW = (x, y) => [x + .5 - BX, y + .5 - BZ]; // app tile (centre) -> world metres (same 42 x 34 m building)
const inRoom = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
// the sample's chairs, grouped by room: real people sit in them (nearest free chair to their own seat in the app)
let SEATP = []; const seatList = () => SEATS.map(seatInfo); function seatInfo(s, i) { const p = new THREE.Vector3(); s.xf.m.decompose(p, new THREE.Quaternion(), new THREE.Vector3()); const lv = (q) => !LOFT || (q.lv || 0) === (p.y > 2 ? 1 : 0); const r = ROOMS.find((q) => !q.hide && lv(q) && inRoom(q, p.x, p.z)) || ROOMS.find((q) => lv(q) && inRoom(q, p.x, p.z)); return { i, s, x: p.x, z: p.z, room: LOFT && homeOutside(p.x, p.z) ? 'home' : LOFT && s.dept === 'WAREHOUSE' ? 'wh' : r ? r.id : '', by: null }; } // p436: a desk added in the house is never a seat for staff
const ACT = new Map(); // app person -> { p (sample person), seat, lab, bub, ... }
let MODELS = null, G = null; // G = the app's state (ibaOffice3DState())
let informationChair = null, informationAttendant = null;
function seatInformationAttendant() {
  if (!informationChair) return;
  const attendant = makeCuteBot('Information attendant', { bot: 0xd92e3d });
  attendant.pose = 'type';
  attendant.hit.userData.person = 'Info robot';
  seat(attendant, informationChair);
  informationAttendant = attendant;
}
const SUITS = [0x2b3446, 0x3a3a3c, 0x473c33, 0x2a2a2d, 0x30394a, 0x2f3540, 0x4b4136, 0x24262b];
const BOTCOL = { Rina: 0x1E7E75, Sami: 0x8A6A2E, Rafi: 0x2F5F9C, Ana: 0xA34676 };
function lookFor(ap) { try { return (window.ibaOffice3DLook && window.ibaOffice3DLook(ap)) || {}; } catch (_) { return {}; } }
const myRealAvatar = () => (G?.people || []).find((person) => person.me);
let profileStyle = null, portraitSetup = null;
const portraitCache = new Map();
function profileKey(person) { return 'iba-office-real-workwear:' + encodeURIComponent(person.key || person.full || person.name); }
function outfitFor(person, look = lookFor(person)) {
  if (person.me) {
    if (profileStyle) return profileStyle;
    try {
      const raw = localStorage.getItem(profileKey(person));
      const saved = raw && (Object.hasOwn(WORKWEAR, raw) ? { workwear: raw } : JSON.parse(raw));
      if (saved && Object.hasOwn(WORKWEAR, saved.workwear)) return { workwear: saved.workwear, shirtColor: /^#[0-9a-f]{6}$/i.test(saved.shirtColor || '') ? saved.shirtColor : '', helmet: !!saved.helmet, hairChoice: Object.hasOwn(HAIR_OPTIONS, saved.hairChoice) ? saved.hairChoice : 'default' };
    } catch (_) {}
  }
  const site = look.outfit === 'site' || person.room === 'site';
  return { workwear: site ? 'vest' : look.outfit === 'thobe' ? 'thobe' : 'polo', helmet: site, hairChoice: 'default' };
}
function profilePortrait(style) {
  const me = myRealAvatar();
  if (!MODELS || !me) return '';
  try {
    const look = lookFor(me), g = look.g === 'f' ? 'f' : 'm';
    style = style || outfitFor(me, look);
    const key = g + ':' + JSON.stringify(style);
    if (portraitCache.has(key)) return portraitCache.get(key);
    if (!portraitSetup) {
      const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
      r.setSize(160, 160, false); r.outputColorSpace = THREE.SRGBColorSpace;
      const s = new THREE.Scene();
      s.add(new THREE.HemisphereLight(0xffffff, 0xa6a6a6, 1.9));
      const light = new THREE.DirectionalLight(0xffffff, 1.8); light.position.set(.5, 2.4, 3); s.add(light);
      portraitSetup = { r, s, c: new THREE.PerspectiveCamera(26, 1, .05, 10) };
    }
    const { r, s, c } = portraitSetup;
    const rbl = style.rb || rbLookFor(me, look); // p251: realistic look
    if (RB.avs[rbl] && RB.clips[rbClipKey(rbl)]) {
      const rk = 'rb:' + rbl; if (portraitCache.has(rk)) return portraitCache.get(rk);
      const av = makeRBPerson(me.name || 'Profile', { rb: rbl }); av.root.rotation.y = -.15; s.add(av.root); av.mixer.update(0); av.root.updateMatrixWorld(true);
      const hy = av.bones.HeadTop_End.getWorldPosition(new THREE.Vector3()).y;
      c.position.set(.1, hy - .17, 1.55); c.lookAt(0, hy - .25, 0); r.render(s, c);
      const img = r.domElement.toDataURL('image/png'); s.remove(av.root); av.mixer.stopAllAction(); RB.mixers.delete(av.mixer);
      portraitCache.set(rk, img); return img;
    }
    if (style.rb) { rbEnsure(style.rb).catch(() => {}); return ''; }
    const avatar = makePerson(me.name || 'Profile', MODELS, { g, ...style });
    avatar.inner.position.y = -MODELS[g].foot * MODELS[g].scale;
    avatar.root.rotation.y = -.15;
    s.add(avatar.root); avatar.root.updateMatrixWorld(true);
    const height = avatar.bones.HeadTop_End.getWorldPosition(new THREE.Vector3()).y;
    c.position.set(.1, height - .17, 1.55); c.lookAt(0, height - .25, 0);
    r.render(s, c);
    const image = r.domElement.toDataURL('image/png');
    s.remove(avatar.root);
    disposeProfilePieces(avatar);
    portraitCache.set(key, image); return image;
  } catch (error) { console.warn('Office: realistic portrait unavailable', error); return ''; }
}
// p451 (martin: the character in the corner like Sims): head-to-chest picture of your own 3D character, see-through background
const bustCache = new Map(); let bustSetup = null;
function profileBust() {
  const me = myRealAvatar();
  if (!MODELS || !me) return '';
  try {
    const look = lookFor(me), g = look.g === 'f' ? 'f' : 'm', style = outfitFor(me, look), rbl = style.rb || rbLookFor(me, look);
    const rb = !!(RB.avs[rbl] && RB.clips[rbClipKey(rbl)]);
    if (!rb) { if (rbl) rbEnsure(rbl).catch(() => {}); return ''; } // p536 (martin): never the old polygon face; wait for the real character
    const key = rb ? 'rb:' + rbl : g + ':' + JSON.stringify(style);
    if (bustCache.has(key)) return bustCache.get(key);
    if (!bustSetup) {
      const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
      r.setSize(240, 300, false); r.outputColorSpace = THREE.SRGBColorSpace;
      const s = new THREE.Scene();
      s.add(new THREE.HemisphereLight(0xffffff, 0xa6a6a6, 1.9));
      const light = new THREE.DirectionalLight(0xffffff, 1.8); light.position.set(.6, 2.4, 3); s.add(light);
      bustSetup = { r, s, c: new THREE.PerspectiveCamera(26, 240 / 300, .05, 10) };
    }
    const { r, s, c } = bustSetup;
    let av, done;
    if (rb) { av = makeRBPerson(me.name || 'Profile', { rb: rbl }); av.mixer.update(0); done = () => { av.mixer.stopAllAction(); RB.mixers.delete(av.mixer); }; }
    else { av = makePerson(me.name || 'Profile', MODELS, { g, ...style }); av.inner.position.y = -MODELS[g].foot * MODELS[g].scale; done = () => disposeProfilePieces(av); }
    av.root.rotation.y = -.2; s.add(av.root); av.root.updateMatrixWorld(true);
    const hy = av.bones.HeadTop_End.getWorldPosition(new THREE.Vector3()).y;
    c.position.set(.2, hy - .3, 2.25); c.lookAt(0, hy - .42, 0); r.render(s, c);
    const img = r.domElement.toDataURL('image/png'); s.remove(av.root); done();
    bustCache.set(key, img); return img;
  } catch (error) { console.warn('Office: corner picture unavailable', error); return ''; }
}
// p252 (martin): one Characters window for the realistic office. Only what really works: the look (29, from pictures),
// a Main and a Second clothes colour. Saved online (system_settings/office_look_v1/{key}), so everyone sees it on every PC.
// IRWIN's own look is locked for everyone else, the gold colours are his only, and he gets a gold ring + gold name tag.
let charPrev = null;
function charPreview(spec, name) {
  try {
    if (!RB.avs[spec.av] || !RB.clips[rbClipKey(spec.av)]) return '';
    if (!charPrev) { const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(260, 360, false); r.outputColorSpace = THREE.SRGBColorSpace;
      const s = new THREE.Scene(); s.add(new THREE.HemisphereLight(0xffffff, 0x9a9a9a, 1.8)); const l = new THREE.DirectionalLight(0xffffff, 1.9); l.position.set(.8, 2.6, 3); s.add(l);
      const c = new THREE.PerspectiveCamera(30, 260 / 360, .05, 20); c.position.set(.35, 1.05, 3.9); c.lookAt(0, .9, 0); charPrev = { r, s, c }; }
    const { r, s, c } = charPrev, av = makeRBPerson(name || 'Preview', { rb: spec.av, c1: spec.c1, c2: spec.c2 });
    av.root.rotation.y = -.25; s.add(av.root); av.mixer.update(0); av.root.updateMatrixWorld(true); r.render(s, c);
    const img = r.domElement.toDataURL('image/png'); s.remove(av.root); av.mixer.stopAllAction(); RB.mixers.delete(av.mixer); return img;
  } catch (e) { console.warn('Office: character preview', e); return ''; }
}
function editProfile(who) {
  const office = document.getElementById('iba-office'); if (!office || office.hidden || office.querySelector('.iba-real-chars')) return;
  const sup = isSuper() && !window.ibaTestAs, list = (G?.people || []).filter((p) => p.human && (p.me || sup));
  let person = (who && list.includes(who) ? who : null) || myRealAvatar() || list[0]; if (!person) return;
  const d = document.createElement('dialog'); d.className = 'iba-real-chars'; d.setAttribute('aria-label', 'Characters');
  const sw = (k, own) => `<button type="button" class="ch-sw ch-orig" data-k="${k}" data-v="" title="Original colour" aria-label="Original colour">Original</button>` + RB_COLS.map((c) => `<button type="button" class="ch-sw" data-k="${k}" data-v="${c}" style="background:${c}" title="${c}" aria-label="${k === 'c1' ? 'Main' : 'Second'} colour ${c}"></button>`).join('')
    + `<span class="ch-gold"${own ? '' : ' hidden'}>` + RB_OWN_COLS.map((c) => `<button type="button" class="ch-sw own" data-k="${k}" data-v="${c}" style="background:${c}" title="Gold · only you" aria-label="Gold colour ${c}, only for you"></button>`).join('') + '</span>';
  const grid = (ids, title) => `<div class="ch-h">${title}</div><div class="ch-grid">` + ids.map((id) => `<button type="button" class="ch-look" data-v="${id}">${id === RB_IRWIN ? '<span aria-hidden="true">IR</span>' : `<img src="models/people/thumbs/${id}.jpg?v=${RB_V}" alt="" loading="lazy" width="60" height="80">`}<span>${esc(RB_NAME[id])}</span><b class="ch-lock" hidden>🔒 IRWIN</b></button>`).join('') + '</div>';
  const men = Object.keys(RB_NAME).filter((k) => rbG(k) === 'm'), women = Object.keys(RB_NAME).filter((k) => rbG(k) === 'f');
  d.innerHTML = `<div class="ch-box"><div class="ch-prev"><img alt="Character preview" width="260" height="360"><div class="ch-wait">Loading look…</div><p class="ch-own-note" hidden>★ Only you: nobody else can pick your look or the gold colours. You also get a gold ring and a gold name tag.</p></div>
<div class="ch-side"><h3>Characters</h3>${list.length > 1 ? '<label class="ch-row"><span>Person</span><select class="ch-who">' + list.map((p, i) => `<option value="${i}">${esc(p.full || p.name)}${p.me ? ' (you)' : ''}</option>`).join('') + '</select></label>' : ''}
<div class="ch-row"><span>Look</span><div class="ch-looks">${grid(men, 'Men')}${grid(women, 'Women')}</div></div>
<div class="ch-row"><span>Main colour <small>(suit, jacket, abaya)</small></span><div class="ch-sws">${sw('c1')}</div></div>
<div class="ch-row"><span>Second colour <small>(shirt or trousers)</small></span><div class="ch-sws">${sw('c2')}</div></div>
<p class="ch-msg" aria-live="polite">Saved online: everyone sees it, on every PC.</p>
<div class="ch-foot"><button type="button" class="ch-def">Back to default</button><button type="button" class="ch-close">Cancel</button><button type="button" class="ch-save">Save</button></div></div></div>`;
  const $ = (s) => d.querySelector(s), img = $('.ch-prev img'), wait = $('.ch-wait'), msgEl = $('.ch-msg');
  let cur = null;
  const load = (p) => { person = p; const lk = lookFor(p); cur = rbSpec(p, lk); paint(); };
  const paint = () => {
    const own = rbIsOwner(person), lockAv = own ? '' : rbOwnerLook();
    const customAllowed = person.me && isSuper() && rbIsIrwin(person);
    d.querySelectorAll('.ch-look').forEach((b) => { const v = b.dataset.v, locked = v === lockAv || (v === RB_IRWIN && !customAllowed); b.hidden = v === RB_IRWIN && !customAllowed; b.disabled = locked; b.querySelector('.ch-lock').hidden = !locked; b.setAttribute('aria-pressed', String(v === cur.av)); });
    d.querySelectorAll('.ch-gold').forEach((s) => { s.hidden = !own; }); $('.ch-own-note').hidden = !own;
    d.querySelectorAll('.ch-sw').forEach((b) => b.setAttribute('aria-pressed', String((cur[b.dataset.k] || '') === b.dataset.v)));
    const want = rbStr(cur), src = charPreview(cur, person.name);
    if (src) { img.src = src; img.hidden = false; wait.hidden = true; }
    else { img.hidden = true; wait.hidden = false; rbEnsure(cur.av).then(() => { if (d.isConnected && rbStr(cur) === want) paint(); }).catch(() => { wait.textContent = 'This look could not be loaded.'; }); }
  };
  d.addEventListener('click', (e) => {
    const lb = e.target.closest('.ch-look'); if (lb && !lb.disabled) { cur.av = lb.dataset.v; paint(); return; }
    const sb = e.target.closest('.ch-sw'); if (sb) { cur[sb.dataset.k] = sb.dataset.v; paint(); return; }
    if (e.target.closest('.ch-close') || e.target === d) { d.close(); return; }
    if (e.target.closest('.ch-def')) { const p = person; save(null).then(() => { if (d.isConnected) load(p); }); return; }
    if (e.target.closest('.ch-save')) save(cur).then((ok) => { if (ok) d.close(); });
  });
  $('.ch-who')?.addEventListener('change', (e) => load(list[+e.target.value]));
  d.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
  d.addEventListener('close', () => d.remove());
  const save = (spec) => {
    const p = person;
    if (spec?.av === RB_IRWIN && (!p.me || !isSuper() || !rbIsIrwin(p))) return Promise.resolve(false);
    const fields = spec ? { rb: spec.av, c1: spec.c1 || null, c2: spec.c2 || null } : { rb: null, c1: null, c2: null };
    if (p.me) { rbMine = spec ? { ...spec } : null; try { if (spec) localStorage.setItem(RB_MINE_KEY, rbStr(spec)); else localStorage.removeItem(RB_MINE_KEY); } catch (_) {} }
    rbOwnCache.t = 0; msgEl.textContent = 'Saving…';
    const done = (ok, t) => { msgEl.textContent = t; const a = ACT.get(p); if (a) removeRealActor(p, a); if (p.me) { portraitCache.clear(); window.ibaOfficeRefreshProfile?.(); } return ok; };
    const fn = window.ibaOffice3DSaveLook; if (!fn) return Promise.resolve(done(true, p.me ? 'Saved on this PC only (no database connection).' : 'Could not save: no database connection.'));
    return fn(p, fields).then(() => done(true, spec ? 'Saved. Everyone sees this look.' : 'Back to the default look.'), (e) => done(false, 'Could not save: ' + (e && e.message ? e.message : 'database error')));
  };
  office.appendChild(d); load(person); d.showModal();
  if (list.length > 1) $('.ch-who').value = String(list.indexOf(person));
}
function makeFor(ap) {
  const lk = lookFor(ap), bot = !ap.human;
  const info = bot ? { g: 'm', bot: BOTCOL[ap.name] || new THREE.Color(ap.hair || '#3FD1C1').getHex(), role: ap.role || 'Bot' }
    : { g: lk.g === 'f' ? 'f' : 'm', tint: lk.top && new THREE.Color(lk.top).getHSL({}).l < .3 ? new THREE.Color(lk.top).getHex() : SUITS[[...String(ap.name || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) >>> 0 & 7], /* p180: dark suit colours (light shirt colours glow on this cloth) */ hair: lk.hairC === 'grey' || lk.hairC === 'gray' ? 0x8a8580 : undefined, role: ap.role || '' };
  if (!bot) Object.assign(info, outfitFor(ap, lk));
  const spec = bot ? null : rbSpec(ap, lk), rbWant = spec ? spec.av : ''; if (rbWant) { info.rb = rbWant; info.c1 = spec.c1; info.c2 = spec.c2; if (!RB.avs[rbWant]) rbEnsure(rbWant).catch(() => {}); }
  const owner = !bot && rbIsOwner(ap); // p252: IRWIN stands out: gold ring under him + gold name tag
  const p = makePerson(ap.name, MODELS, info); p.pose = 'stand'; p.foot = p.cute ? .16 : p.rb ? 0 : -MODELS[info.g].foot * MODELS[info.g].scale; p.inner.position.y = p.foot; scene.add(p.root); people.push(p);
  p.hit.userData.person = ap.name; p.hit.userData.app = ap;
  // p256 (martin): no gold circle under my avatar any more, the gold name tag stays
  const lab = document.createElement('div'); lab.className = 'tag' + (bot ? ' bot' : owner ? ' owner' : ap.me ? ' you' : ''); lab.innerHTML = '<i></i>' + esc(ap.me ? (ap.name || 'You') : bot ? ap.name + ' · Bot' : ap.name); labelsEl.appendChild(lab);
  lab.setAttribute('role', 'button');
  lab.tabIndex = 0;
  lab.addEventListener('click', event => selectRealPerson(ap.name, event));
  lab.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); selectRealPerson(ap.name, event); } // p519: Enter only - Space is the work key in My invoice tasks
  });
  const a = { p, lab, seat: null, mode: '', ph: Math.random() * 6, bub: null, bubT: '', rbWant, rbKey: spec ? rbStr(spec) : '', rbChk: 0 }; ACT.set(ap, a); return a;
}
function freeSeat(a) { if (a.seat) { a.seat.by = null; a.seat = null; } }
function seatStandIns() { // p480: removed named chair (sent far away) -> the nearest unnamed chair in the room it stood in
  const m = new Map();
  for (const g of SEATP) { if (!g.s.who || !g.s.built || Math.abs(g.x) < 1e4) continue;
    const [bx, by, bz] = g.s.built, lv = (q) => !LOFT || (q.lv || 0) === (by > 2 ? 1 : 0), r = ROOMS.find((q) => !q.hide && lv(q) && inRoom(q, bx, bz));
    let best = null, bd = r ? 1e9 : 12.25;
    for (const e of SEATP) { if (e === g || e.s.who || m.has(e) || Math.abs(e.x) > 1e4 || (r && e.room !== r.id)) continue; const d = (e.x - bx) ** 2 + (e.z - bz) ** 2; if (d < bd) { bd = d; best = e; } }
    if (best) m.set(best, g.s.who); }
  return m;
}
function takeSeat(ap, a) {
  if (LOFT) { // p276: the loft has its own plan: the first free chair of the person's loft room
    const rid = loftRoomOf(ap);
    if (rid === 'hr') {
      const position = String(ap.pos || '');
      const seniorHr = /\b(manager|head)\b|\b(?:hr|human resources?)\s+specialist\b/i.test(position);
      const desk = SEATP.find(entry => !entry.by && entry.room === rid &&
        (seniorHr ? entry.s.who === 'HR Manager' : /^HR [1-3]$/.test(entry.s.who || '')));
      if (!desk) return false;
      desk.by = ap;
      a.seat = desk;
      a.p.pose = desk.s.pose || 'type';
      seat(a.p, desk.s.xf);
      return true;
    }
    const shared = ['site', 'wh', 'dc'];
    const rooms = shared.includes(rid) ? [rid, ...shared.filter(room => room !== rid)] : [rid];
    const HEAD = rid === 'qs' ? 'Senior QS' : '';
    const senior = rid === 'qs' && !!ap.home && ap.home[0] === 6 && ap.home[1] === 32;
    const stand = seatStandIns(), whoOf = (s) => s.s.who || stand.get(s) || null; // p480: a replaced named chair keeps its name on the new chair
    const free = SEATP.filter(s => !s.by && rooms.includes(s.room) && (!HEAD || whoOf(s) !== HEAD || senior) && (!senior || whoOf(s) === HEAD || !SEATP.some((q) => !q.by && q.room === rid && whoOf(q) === HEAD)));
    // p281: workstations carry a label ('Managing Director', 'Accounts 1', 'IRWIN'), not a person's name, so only taking
    // unlabelled seats left 14 people standing. Own seat first (full or first name), then unlabelled, then any free seat
    // that is not named for someone else in the office.
    const first = (n) => String(n || '').trim().split(/\s+/)[0].toLowerCase(), mine = (w) => w === ap.name || first(w) === first(ap.name);
    const named = new Set((G?.people || []).filter((p) => p !== ap).flatMap((p) => [p.name, first(p.name)]));
    const best = free.find(s => whoOf(s) && mine(whoOf(s))) ||
      rooms.map(room => free.find(s => s.room === room && !whoOf(s) && !s.s.extra)).find(Boolean) || // p542 (martin): desk chairs before Build visitor chairs
      // p556 (martin: "E.Ali sits in the white chair, he has a manager chair"): a desk labelled with a job ('COO', 'Accounts 1') comes before any Build visitor chair
      rooms.map(room => free.find(s => s.room === room && whoOf(s) && !s.s.extra && !named.has(whoOf(s)) && !named.has(first(whoOf(s))))).find(Boolean) ||
      rooms.map(room => free.find(s => s.room === room && !whoOf(s))).find(Boolean) ||
      rooms.map(room => free.find(s => s.room === room && !named.has(whoOf(s)) && !named.has(first(whoOf(s))))).find(Boolean);
    if (!best) return false; best.by = ap; a.seat = best; a.p.pose = a.p.cute ? 'type' : best.s.pose || 'type'; seat(a.p, best.s.xf); return true; }
  const rid = ROOMMAP[ap.room] || '', [tx, tz] = TW(ap.x, ap.y); let best = null, bd = 1e9;
  for (const s of SEATP) { if (s.by || (rid && s.room !== rid)) continue; const d = (s.x - tx) ** 2 + (s.z - tz) ** 2; if (d < bd) { bd = d; best = s; } }
  if (!best || bd > 36) return false; best.by = ap; a.seat = best; a.p.pose = a.p.cute ? 'type' : best.s.pose || 'type'; seat(a.p, best.s.xf); return true;
}
const _w = new THREE.Vector3();
function removeRealActor(ap, actor) {
  freeSeat(actor); scene.remove(actor.p.root);
  actor.lab.remove(); actor.bub?.remove();
  const index = people.indexOf(actor.p); if (index >= 0) people.splice(index, 1);
  if (actor.p.mixer) { actor.p.mixer.stopAllAction(); RB.mixers.delete(actor.p.mixer); }
  if (!actor.p.cute) disposeProfilePieces(actor.p);
  ACT.delete(ap);
}
// p253 (martin): which 3D seat someone sits on, as a short id (its spot in the room), sent with the live position
const seatIdOf = (t) => { const w = t.xf.world(0, 0, 0); return Math.round(w.x * 10) + ',' + Math.round(w.z * 10); };
function seatById(id) { const base = String(id).split('#')[0]; for (const t of interactionTargets) if ((t.kind === 'seat' || t.kind === 'toilet') && (t._sid ||= seatIdOf(t)) === base) return t; return null; }
// p253 (martin: "3 people on one sofa sit on top of each other"): a sofa has one place per ~62 cm, each person takes a free one
const slotCount = (t) => t.kind === 'seat' ? Math.max(1, Math.min(4, Math.floor((t.width || .6) / .62))) : 1;
function slotXf(t, i) { const n = slotCount(t); if (n < 2) return t.xf; t._slots ||= []; return (t._slots[i] ||= t.xf.at((i - (n - 1) / 2) * ((t.width - .2) / n), 0, 0)); }
function slotTakenBy(t, i, me) { for (const [ap, a] of ACT) if (ap !== me && a.interactionSeat === t && (a.slotI || 0) === i && a.mode === 'seat') return ap; return null; }
function pickSlot(t, me, want, near) {
  const n = slotCount(t); if (n < 2) return slotTakenBy(t, 0, me) ? -1 : 0;
  if (want != null && want >= 0 && want < n && !slotTakenBy(t, want, me)) return want;
  let best = -1, bd = 1e9; for (let i = 0; i < n; i++) { if (slotTakenBy(t, i, me)) continue; const w = slotXf(t, i).world(0, 0, 0), d = near ? (w.x - near[0]) ** 2 + (w.z - near[1]) ** 2 : Math.abs(i - (n - 1) / 2); if (d < bd) { bd = d; best = i; } }
  return best;
}
window.ibaOfficeMySeat = () => { try { if (LOFT) return ''; const t = interaction && interaction.target, a = interaction && ACT.get(interaction.me); return t && a && a.mode === 'seat' && (t.kind === 'seat' || t.kind === 'toilet') ? (t._sid ||= seatIdOf(t)) + (slotCount(t) > 1 ? '#' + (a.slotI || 0) : '') : ''; } catch (_) { return ''; } };
function stepPeople(dt, movingByKeyboard) {
  const live = new Set(G.people || []);
  ACT.forEach((a, ap) => { if (!live.has(ap)) removeRealActor(ap, a); });
  for (const ap of G.people || []) {
    let a = ACT.get(ap); if (a && ap.human && tAcc - a.rbChk > 1) { a.rbChk = tAcc; if (rbStr(rbSpec(ap, lookFor(ap))) !== a.rbKey) { removeRealActor(ap, a); a = null; } } // p252: they picked another look or colours
    a = a || makeFor(ap); const p = a.p;
    p.root.visible = !ap.hidden; a.lab.hidden = !!ap.hidden;
    if (ap.hidden) { freeSeat(a); a.mode = 'hidden'; continue; }
    if (interaction?.me === ap && !ap.path?.length && !movingByKeyboard) {
      const { target, until } = interaction;
      if (target.kind === 'seat' || tAcc < until) {
        if (target.kind === 'seat' || target.kind === 'toilet') {
          const multi = slotCount(target) > 1, occupied = multi ? null : SEATP.find(candidate => candidate.s.xf === target.xf);
          if (occupied?.by && occupied.by !== ap) {
            interaction = null; window.ibaOfficeLog?.('This seat is occupied.'); continue;
          }
          if (occupied && a.seat !== occupied) { freeSeat(a); occupied.by = ap; a.seat = occupied; }
          if (a.interactionSeat !== target || a.mode !== 'seat') {
            const [mx, mz] = TW(ap.x, ap.y), slot = pickSlot(target, ap, target.slotWant ?? null, [mx, mz]);
            if (slot < 0) { interaction = null; window.ibaOfficeLog?.('This seat is full.'); continue; }
            p.pose = 'sit';
            a.mode = 'seat';
            a.interactionSeat = target; a.slotI = slot;
            seat(p, slotXf(target, slot));
          }
          continue;
        }
        const item = target.xf.world(0, 0, 0);
        const [x, z] = LOFT && loftPosition ? [loftPosition.x, loftPosition.z] : TW(ap.x, ap.y);
        p.root.position.set(x, LOFT && loftPosition ? loftPosition.y : 0, z);
        p.root.rotation.y = Math.atan2(item.x - x, item.z - z);
        p.root.updateMatrixWorld(true);
        pose(p, target.kind, tAcc);
        continue;
      }
      interaction = null;
    }
    if (!LOFT && !ap.me && ap.liveSeat && !(ap.path && ap.path.length)) { // p253: someone else sits on a sofa / armchair / any 3D seat
      const t = seatById(ap.liveSeat);
      if (t) {
        const multi = slotCount(t) > 1, occ = multi ? null : SEATP.find((c) => c.s.xf === t.xf); if (occ && occ.by && occ.by !== ap) occ.by = null;
        if (occ && a.seat !== occ) { freeSeat(a); occ.by = ap; a.seat = occ; }
        const want = +(String(ap.liveSeat).split('#')[1] || 0);
        if (a.interactionSeat !== t || a.mode !== 'seat' || (a.slotI || 0) !== want && !slotTakenBy(t, want, ap)) {
          const slot = pickSlot(t, ap, want, null);
          if (slot >= 0) { p.pose = 'sit'; a.mode = 'seat'; a.interactionSeat = t; a.slotI = slot; seat(p, slotXf(t, slot)); continue; }
        } else continue;
      }
    }
    const remoteLoft = LOFT && !ap.me && ap.live?.v === 'loft' && [ap.live.lx, ap.live.ly, ap.live.lz].every(Number.isFinite) &&
      Math.abs(ap.live.lx) <= LX1 && Math.abs(ap.live.lz) <= LZ1 && ap.live.ly >= (basementRoom && loftBasementAllowed() ? loftStops[-1].y - .1 : 0) && ap.live.ly <= loftStops[2].y ? ap.live : null;
    const walking = LOFT ? (ap.me ? loftWalking : !!remoteLoft?.lw) : (ap.me && movingByKeyboard) || !!(ap.path && ap.path.length), atRest = (LOFT && !(ap.path && ap.path.length) && !(ap.me && loftPosition)) || !walking && Math.abs(ap.x - Math.round(ap.x)) < .06 && Math.abs(ap.y - Math.round(ap.y)) < .06;
    const chair = LOFT ? !(ap.me && loftPosition) && !remoteLoft : atRest && (G.chairs || []).some((c) => c.x === Math.round(ap.x) && c.y === Math.round(ap.y) && !c.hidden);
    if (ap.me && LOFT && p.inner) p.inner.visible = !homeDriving(); // p416: in the car
    const bed = homeBotBed(ap) || (ap.me && LOFT ? homeSleep : null); // p402: a bot sent home sleeps in its own bed (no work)
    if (bed) {
      if (a.seat) freeSeat(a); a.interactionSeat = null; a.mode = 'bed'; p.pose = 'stand';
      if (!p.cute) p.inner.position.set(0, p.foot, 0);
      p.root.position.set(bed.x, bed.y, bed.z); p.root.rotation.set(-PI / 2, bed.ry || 0, 0, 'YXZ'); // lying on the back, head on the pillow
      p.root.updateMatrixWorld(true); pose(p, 'stand', tAcc); continue;
    }
    if (chair && !ap.carry) {
      if (a.mode !== 'seat' || !a.seat) { freeSeat(a); a.mode = 'seat'; if (!takeSeat(ap, a)) a.mode = 'stand0'; }
      if (a.mode === 'seat') continue;
    } else if (a.mode === 'seat') { a.interactionSeat = null; freeSeat(a); p.inner.position.set(0, p.foot, 0); if (!p.cute) p.inner.position.x = p.inner.position.z = 0; }
    const LS = LOFT ? ap.me && loftPosition ? [loftPosition.x, loftPosition.y, loftPosition.z] : remoteLoft ? [remoteLoft.lx, remoteLoft.ly, remoteLoft.lz] : loftStand(ap) : null;
    // p351: the other air hockey player follows their paddle along their end of the table, facing it
    const arcadePose = LOFT && !ap.me && remoteLoft && ap.liveK ? arcadePoses.get(ap.liveK) : null;
    if (arcadePose) { LS[0] = arcadePose.x; LS[1] = arcadePose.y; LS[2] = arcadePose.z; }
    if (remoteLoft && a.loftRemote && p.root.position.distanceTo(loftProbe.set(...LS)) < 3) {
      const blend = Math.min(1, dt * 7);
      LS[0] = THREE.MathUtils.lerp(p.root.position.x, LS[0], blend);
      LS[1] = THREE.MathUtils.lerp(p.root.position.y, LS[1], blend);
      LS[2] = THREE.MathUtils.lerp(p.root.position.z, LS[2], blend);
    }
    a.loftRemote = !!remoteLoft;
    const [x, z] = LS ? [LS[0], LS[2]] : TW(ap.x, ap.y), dx = x - p.root.position.x, dz = z - p.root.position.z, moved = Math.hypot(dx, dz);
    if (p.cute) p.inner.position.set(0, .16, 0); else { p.inner.position.x = 0; p.inner.position.z = 0; }
    p.root.position.set(x, LS ? LS[1] : 0, z); p.root.quaternion.identity();
    if (arcadePose) a.ry = arcadePose.ry; else if (moved > 1e-3 && moved < 2) a.ry = Math.atan2(dx, dz);
    if (a.ry != null) { const cur = a.rcur ?? a.ry; const dd = ((a.ry - cur + PI) % TAU + TAU) % TAU - PI; a.rcur = cur + dd * Math.min(1, dt * 10); p.root.rotation.y = a.rcur; }
    a.mode = walking ? 'walk' : 'stand'; p.pose = walking ? 'walk' : 'stand';
    if (walking) { if (p.rb && dt > 0 && moved < 2) { a.spd = a.spd == null ? moved / dt : a.spd + (moved / dt - a.spd) * Math.min(1, dt * 8); rbWalkRate(p, a.spd); } a.ph += moved / .72 * PI; if (!p.cute) p.inner.position.y = p.foot + (p.rb ? 0 : Math.abs(Math.cos(a.ph)) * .025); }
    else if (!p.cute) p.inner.position.y = p.foot;
    p.root.updateMatrixWorld(true); pose(p, p.pose, walking ? a.ph : tAcc);
  }
}
// cabinets: a click box + a red number over every records cabinet of the app
const CABS3 = new Map(); const cabHits = [];
function buildCabs() {
  CABS3.forEach((c) => { c.hit.removeFromParent(); c.lab.remove(); }); CABS3.clear(); cabHits.length = 0; // p436: a hit can sit inside a moved piece
  (G.cabs || []).forEach((cab) => {
    if (irwinPrinter && cab.rtp) {
      const hit = new THREE.Mesh(new THREE.BoxGeometry(.8, 1.32, .65), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.copy(irwinPrinter.world(0, .66, 0));
      hit.quaternion.setFromRotationMatrix(irwinPrinter.m);
      hit.userData.cab = cab.id;
      homeHitHost(hit); // p436: rides with the printer piece
      cabHits.push(hit);
      const lab = document.createElement('button');
      lab.type = 'button';
      lab.className = 'cabn';
      lab.hidden = true;
      lab.setAttribute('aria-label', 'Open Ready to Print');
      lab.addEventListener('click', () => window.ibaOffice3DSelectCab?.(cab.id));
      labelsEl.appendChild(lab);
      CABS3.set(cab.id, { hit, lab, pos: homeFollow(irwinPrinter.world(0, 1.43, 0), 'cab-' + cab.id), n: -1 });
      return;
    }
    if (irwinDrawer && (cab.id === 'me' || cab.id === 'tray')) {
      const offset = cab.id === 'me' ? -.32 : .32;
      const hit = new THREE.Mesh(new THREE.BoxGeometry(.62, .65, .48), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.copy(irwinDrawer.world(offset, .325, 0));
      hit.quaternion.setFromRotationMatrix(irwinDrawer.m);
      hit.userData.cab = cab.id;
      homeHitHost(hit);
      cabHits.push(hit);
      const lab = document.createElement('button');
      lab.type = 'button';
      lab.className = 'cabn';
      lab.hidden = true;
      lab.addEventListener('click', () => window.ibaOffice3DSelectCab?.(cab.id));
      labelsEl.appendChild(lab);
      CABS3.set(cab.id, { hit, lab, pos: homeFollow(irwinDrawer.world(offset, .76, .1), 'cab-' + cab.id), n: -1 });
      return;
    }
    if (LOFT) { const L = LOFT_CABS[cab.id]; if (!L) return; const hit = new THREE.Mesh(new THREE.BoxGeometry(1, 2.2, 1), new THREE.MeshBasicMaterial({ visible: false })); hit.position.set(L[0], L[1] + 1.1, L[2]); hit.userData.cab = cab.id; const on = homePieceAt(hit.position); homeHitHost(hit); cabHits.push(hit);
      const pos = new THREE.Vector3(L[0], L[1] + 2.35, L[2]); if (on) { const f = { v: pos, local: pos.clone() }; on.follow.set('cab-' + cab.id, f); pos.applyMatrix4(on.group.matrix); } // p436: the cabinet's number follows its furniture
      const lab = document.createElement('div'); lab.className = 'cabn'; lab.hidden = true; labelsEl.appendChild(lab); CABS3.set(cab.id, { hit, lab, pos, n: -1 }); return; }
    if (!cab.at || cab.at[0] < 0) return; const f = (G.furniture || []).find((o) => Math.floor(o.x) === cab.at[0] && Math.floor(o.y) === cab.at[1]);
    const fx = f ? f.x + f.w / 2 - .5 : cab.at[0], fy = f ? f.y + f.d / 2 - .5 : cab.at[1]; const [x, z] = TW(fx, fy);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(Math.max(1, f ? f.w : 1), 2.2, Math.max(1, f ? f.d : 1)), new THREE.MeshBasicMaterial({ visible: false })); hit.position.set(x, 1.1, z); hit.userData.cab = cab.id; scene.add(hit); cabHits.push(hit);
    const lab = document.createElement('div'); lab.className = 'cabn'; lab.hidden = true; labelsEl.appendChild(lab); CABS3.set(cab.id, { hit, lab, pos: new THREE.Vector3(x, 2.35, z), n: -1 }); });
  const j = LOUNGE_JUKEBOX;
  if (!LOFT || loftBasementAllowed()) {
    const jukebox = new THREE.Mesh(new THREE.BoxGeometry(j.width, 1.15, j.depth), new THREE.MeshBasicMaterial({ visible: false }));
    jukebox.position.set(j.x, (LOFT ? loftStops[-1].y : 0) + .55, j.z);
    jukebox.userData.cab = 'lounge-jukebox';
    scene.add(jukebox); cabHits.push(jukebox);
    const music = document.createElement('button');
    music.type = 'button'; music.className = 'lab iba-real-info'; music.textContent = 'Jukebox';
    music.addEventListener('click', () => { if (!LOFT || (loftBasementAllowed() && currentLoftPosition()?.floor === -1)) window.ibaOffice3DSelectCab?.('lounge-jukebox'); });
    labelsEl.appendChild(music);
    CABS3.set('lounge-jukebox', { hit: jukebox, lab: music, pos: V(j.x, (LOFT ? loftStops[-1].y : 0) + 1.18, j.z), n: 0, always: true });
  }
  if (window.ibaOfficeCanOpenHafizDrawer?.()) {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(.68, .88, .72), new THREE.MeshBasicMaterial({ visible: false }));
    if (LOFT) hit.position.set(-4.6, .44, 7.6); else hit.position.set(-4.55, .44, 9.88);
    hit.userData.cab = 'hafiz-drawer';
    if (LOFT) homeHitHost(hit); else scene.add(hit); cabHits.push(hit);
    const lab = document.createElement('button');
    lab.type = 'button'; lab.className = 'lab iba-real-info'; lab.textContent = 'Hafiz drawer';
    lab.addEventListener('click', () => window.ibaOffice3DSelectCab?.('hafiz-drawer'));
    labelsEl.appendChild(lab);
    CABS3.set('hafiz-drawer', { hit, lab, pos: LOFT ? homeFollow(V(-4.6, 1.1, 7.6), 'hafiz-drawer') : V(-4.55, 1.1, 9.85), n: 0, always: true });
  }
  try { homeJobsTrack(); } catch (e) { console.warn('IBA Office: furniture jobs', e); } // p480
}
function stepCabs() {
  (G.cabs || []).forEach((cab, i) => { const c = CABS3.get(cab.id); if (!c) return; let n = 0; try { n = cab.rtp ? (window.ibaOfficePrint && window.ibaOfficePrint.count ? window.ibaOfficePrint.count() : 0) : (G.counts[i] || 0); } catch (_) {}
    if (n !== c.n) { c.n = n; c.lab.textContent = String(n); c.lab.title = cab.title || ''; } });
}
// room names: the app's names (Setup can rename rooms) on the sample's plates
const ROOMLAB = [];
let irisOrb, irisRotor, irisParticles, irisHit;
const IRIS_POSITION = LOFT ? V(14.1, 1.65, -9.1) : V(-20.15, 1.60, 16.12);
function openIrwinIris() {
  window.ibaOfficeOpenIris?.();
}
let armourHit = null, armourCue = null;
function stopArmourCue() {
  if (!armourCue) return;
  const cue = armourCue;
  armourCue = null;
  cue.pause();
  cue.removeAttribute('src');
  cue.load();
}
window.ibaOfficeStopArmourCue = stopArmourCue;
function toggleArmourCue() {
  if (armourCue) { stopArmourCue(); return; }
  const office = document.getElementById('iba-office');
  if (!office || office.hidden) return;
  const cue = new Audio('video/plantsaman.mp3');
  armourCue = cue;
  function finish() { if (armourCue === cue) stopArmourCue(); }
  function failed() {
    if (armourCue !== cue) return;
    finish();
    window.ibaOfficeLog?.('The suit sound could not be played.');
  }
  cue.addEventListener('ended', finish, { once: true });
  cue.addEventListener('error', failed, { once: true });
  cue.play().catch(failed);
}
function buildIrwinComputer(xf, fallback, separateInputs = false) {
  const fallbackHits = deskMonitorHits.filter(hit => hit.userData.monitorOwner === 'IRWIN');
  new GLTFLoader().load('models/irwin-desk-computer.glb', ({ scene: model }) => {
    // The source includes its own tabletop and legs. Keep the computer equipment on the existing Loft desk.
    for (const name of ['Object_5', 'Object_7', 'Object_9', 'Object_25', 'Object_27']) model.getObjectByName(name)?.removeFromParent();
    const bounds = new THREE.Box3().setFromObject(model), size = bounds.getSize(new THREE.Vector3());
    if (size.x <= 0 || size.y <= 0 || !Number.isFinite(size.x)) return;
    const center = bounds.getCenter(new THREE.Vector3()), scale = 1.56 / size.x;
    // Keep the authoring frame and size of the holograms while replacing the baked-in input devices.
    if (separateInputs) for (const name of ['Object_39', 'Object_42', 'Object_45', 'Object_48', 'Object_51', 'Object_54', 'Object_56']) model.getObjectByName(name)?.removeFromParent();
    const group = new THREE.Group();
    group.matrixAutoUpdate = false; group.matrix.copy(xf.m);
    model.scale.multiplyScalar(scale);
    model.position.multiplyScalar(scale).addScaledVector(new THREE.Vector3(center.x, bounds.min.y, center.z), -scale);
    model.position.y += .766;
    model.traverse(object => { if (object.isMesh) object.castShadow = true; });
    try { deskHoloUpgrade(model, group); } catch (e) { console.warn('IBA Office: desk holograms stay still', e); } // p414
    const hit = new THREE.Mesh(new THREE.BoxGeometry(size.x * scale + .02, size.y * scale, size.z * scale + .04), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(0, .766 + size.y * scale / 2, 0);
    hit.userData.monitorOwner = 'IRWIN';
    hit.userData.monitorPosition = xf.world(0, 0, 0);
    group.add(model, hit);
    (fallback.parent || scene).add(group); // p436: inside Irwin's desk piece, so it moves with the desk in Build office
    fallback.removeFromParent();
    for (const old of fallbackHits) {
      const index = deskMonitorHits.indexOf(old);
      if (index >= 0) deskMonitorHits.splice(index, 1);
      old.removeFromParent();
    }
    deskMonitorHits.push(hit);
  }, undefined, error => console.warn('Irwin desk computer could not load', error));
}
// ---------------------------------------------------------------- p414 (martin): desk hologram screens come alive
// The HUD panels that float over Irwin's desk computer were still pictures. Now they are bigger (about 1.45x, spread
// out round the desk) and they work like a busy PC: a scan line runs down each one, the light flickers a little, a
// short glitch now and then, and a live layer drawn on a small canvas per panel: spinning rings, scrolling graphs,
// bouncing bars, a ticking clock, a bot activity log and the real tray numbers (Under Review, For Approval, With
// Accounts, CEO approval, people and bots in). The numbers come from the office state already loaded (no Firebase
// reads). The live layer is drawn into the panel's own material (no extra draw calls) and only redraws while the
// camera is near the desk: 2 panels a frame, so each one runs at about 10 frames a second.
const DESK_HOLO = { panels: [], T: { value: 0 }, at: null, next: 0 };
const DESK_HOLO_KINDS = ['main', 'rings', 'graph', 'log', 'bars', 'people', 'rings', 'graph', 'sys', 'bars', 'rings'];
function deskHoloUpgrade(model, group) {
  const S = 1.45, anchor = new THREE.Vector3(0, .79, -.1), holo = new THREE.Group();
  model.updateMatrixWorld(true);
  const list = [];
  model.traverse((o) => { if (o.isMesh && o.material && o.material.transparent && o.material.map && o.geometry.attributes.position.count === 4) list.push(o); });
  const size = (o) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()).x;
  // the big ones (wider than 25 cm) are the screens; the small round ones on the desk (the globe) only get the scan / flicker
  const screens = list.filter((o) => size(o) > .25).sort((a, b) => size(b) - size(a));
  list.forEach((o, i) => {
    holo.attach(o); o.position.sub(anchor); o.castShadow = false; // light does not cast shadows
    const img = o.material.map.image, k = screens.indexOf(o), kind = k < 0 ? null : DESK_HOLO_KINDS[k % DESK_HOLO_KINDS.length];
    let c = null, t = null;
    if (kind) { c = document.createElement('canvas'); c.width = 400; c.height = Math.max(120, Math.round(400 * ((img && img.height) || 1) / ((img && img.width) || 2))); t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    const m = o.material = o.material.clone(), seed = { value: i * .37 + .11 }, over = { value: t || o.material.map }, has = { value: t ? 1 : 0 };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uHoloT: DESK_HOLO.T, uHoloSeed: seed, uHoloOver: over, uHoloHas: has });
      sh.fragmentShader = 'uniform float uHoloT; uniform float uHoloSeed; uniform sampler2D uHoloOver; uniform float uHoloHas;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `
          vec2 hUv = vMapUv;
          float hG = step(.965, fract(sin(floor(uHoloT * 7.0) * 12.9898 + uHoloSeed * 78.233) * 43758.5453));
          hUv.x += hG * .012 * sin(hUv.y * 95.0 + uHoloT * 60.0);
          vec4 sampledDiffuseColor = texture2D(map, hUv);
          diffuseColor *= sampledDiffuseColor;
          float hFlick = .9 + .1 * sin(uHoloT * 21.0 + uHoloSeed * 9.0) * sin(uHoloT * 6.3 + uHoloSeed * 3.0);
          float hScan = smoothstep(.03, .0, abs(fract(hUv.y - uHoloT * .16 + uHoloSeed) - .5));
          float hLines = .92 + .08 * sin(hUv.y * 620.0 - uHoloT * 8.0);
          vec4 hOv = uHoloHas > .5 ? texture2D(uHoloOver, vMapUv) : vec4(0.0);
          float hHide = 1.0 - hOv.a * .7; // the live cards dim the picture under them so they read clearly
          diffuseColor.rgb *= hFlick * hLines * hHide;
          diffuseColor.a = clamp(max(diffuseColor.a * (.9 + hScan * .25), hOv.a * .92), 0.0, 1.0);
          vec3 hGlow = sampledDiffuseColor.rgb * .28 * hFlick * hHide + vec3(.30, .92, 1.0) * hScan * .14 + hOv.rgb * hOv.a * 1.25;`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += hGlow;');
    };
    m.customProgramCacheKey = () => 'desk-holo-p414';
    if (c) DESK_HOLO.panels.push({ kind, c, x: c.getContext('2d'), t, seed: i * 1.7, hist: Array.from({ length: 48 }, (_, j) => .5 + .3 * Math.sin(j * .4 + i)), log: [] });
  });
  holo.position.copy(anchor); holo.scale.setScalar(S);
  group.add(holo);
  DESK_HOLO.at = holo;
}
function deskHoloNumbers() {
  let n = [], cabs = [];
  try { n = (G && G.counts) || []; cabs = (G && G.cabs) || []; } catch (_) {}
  const cab = (id) => { const i = cabs.findIndex((c) => c.id === id); return i >= 0 ? (+n[i] || 0) : 0; };
  let ppl = 0, bots = 0; try { (G.people || []).forEach((p) => { if (p.hidden) return; if (p.human) ppl++; else bots++; }); } catch (_) {}
  return { tray: cab('tray'), appr: cab('me'), acc: cab('acc'), md: cab('md'), bot: cab('bot'), rec: cab('rec'), ppl, bots, all: n.reduce((a, b) => a + (+b || 0), 0) };
}
function deskHoloDraw(p, t, N) {
  const { x: h, c } = p, W = c.width, H = c.height, C = '#7ff4ff', D = 'rgba(127,244,255,', s = p.seed;
  h.clearRect(0, 0, W, H); h.lineCap = 'round';
  const card = (x, y, w, hh) => { h.fillStyle = 'rgba(2,14,22,.72)'; h.fillRect(x, y, w, hh); h.strokeStyle = D + '.75)'; h.lineWidth = 1.5; h.strokeRect(x + .5, y + .5, w - 1, hh - 1); h.fillStyle = C; h.fillRect(x, y, 10, 2); h.fillRect(x + w - 10, y + hh - 2, 10, 2); };
  const rings = (cx, cy, r, sp) => {
    for (let k = 0; k < 3; k++) { const rr = r * (1 - k * .24), a0 = t * sp * (k % 2 ? -1.3 : 1) * (1 + k * .4) + s; h.strokeStyle = D + (.95 - k * .2) + ')'; h.lineWidth = 3 - k * .6;
      for (let q = 0; q < 3; q++) { h.beginPath(); h.arc(cx, cy, rr, a0 + q * TAU / 3, a0 + q * TAU / 3 + TAU / 5); h.stroke(); } }
    h.strokeStyle = D + '.35)'; h.lineWidth = 1; h.beginPath(); h.arc(cx, cy, r * 1.08, 0, TAU); h.stroke();
    const sw = t * 2.2 + s, g = h.createConicGradient ? h.createConicGradient(sw - .9, cx, cy) : null;
    if (g) { g.addColorStop(0, D + '0)'); g.addColorStop(.14, D + '.32)'); g.addColorStop(.15, D + '0)'); h.fillStyle = g; h.beginPath(); h.arc(cx, cy, r * .5, 0, TAU); h.fill(); }
    h.fillStyle = C; h.beginPath(); h.arc(cx + Math.cos(sw) * r * .5, cy + Math.sin(sw) * r * .5, 3, 0, TAU); h.fill();
  };
  const tickHist = () => { if (Math.floor(t * 6) !== p.lastStep) { p.lastStep = Math.floor(t * 6); p.hist.shift(); const last = p.hist[p.hist.length - 1]; p.hist.push(Math.max(.08, Math.min(.95, last + (Math.sin(t * 1.3 + s) * .5 + (Math.random() - .5)) * .18))); } };
  const graph = (x, y, w, hh, label) => { card(x, y, w, hh); tickHist(); h.strokeStyle = D + '.18)'; h.lineWidth = 1;
    for (let gx = 0; gx < 8; gx++) { const xx = x + ((gx * w / 8 - (t * 30) % (w / 8)) + w) % w; h.beginPath(); h.moveTo(xx, y + 4); h.lineTo(xx, y + hh - 4); h.stroke(); }
    h.beginPath(); p.hist.forEach((v, j) => { const xx = x + 6 + j * (w - 12) / (p.hist.length - 1), yy = y + hh - 8 - v * (hh - 26); j ? h.lineTo(xx, yy) : h.moveTo(xx, yy); }); h.strokeStyle = C; h.lineWidth = 2.2; h.stroke();
    h.lineTo(x + w - 6, y + hh - 6); h.lineTo(x + 6, y + hh - 6); h.closePath(); h.fillStyle = D + '.16)'; h.fill();
    h.fillStyle = C; h.font = '700 13px Inter, sans-serif'; h.fillText(label, x + 8, y + 16); };
  const bars = (x, y, w, hh) => { card(x, y, w, hh); const nB = 14, bw = (w - 16) / nB;
    for (let b = 0; b < nB; b++) { const v = .2 + .75 * Math.abs(Math.sin(t * (1.6 + b * .23) + b * 1.7 + s)); h.fillStyle = b % 4 === 0 ? 'rgba(255,210,122,.9)' : D + '.85)'; h.fillRect(x + 8 + b * bw, y + hh - 6 - v * (hh - 14), bw * .65, v * (hh - 14)); } };
  const big = (txt, x, y, px, col) => { h.fillStyle = col || '#d8fbff'; h.font = `800 ${px}px Inter, sans-serif`; h.fillText(txt, x, y); };
  const lab = (txt, x, y) => { h.fillStyle = D + '.85)'; h.font = '600 12px Inter, sans-serif'; h.fillText(txt, x, y); };
  const now = new Date(), hh2 = (v) => String(v).padStart(2, '0');
  const clock = `${hh2(now.getHours() % 12 || 12)}:${hh2(now.getMinutes())}:${hh2(now.getSeconds())}`;
  if (p.kind === 'main') {
    card(W - 168, 8, 160, 70); big(clock, W - 158, 46, 30); lab(now.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }).toUpperCase() + (now.getHours() < 12 ? ' · AM' : ' · PM'), W - 158, 68);
    const cells = [['REVIEW', N.tray], ['APPROVAL', N.appr], ['ACCOUNTS', N.acc], ['CEO', N.md]], cw = (W - 24) / 4, y0 = H - 62;
    cells.forEach(([k, v], j) => { card(8 + j * cw, y0, cw - 6, 54); big(String(v), 16 + j * cw, y0 + 32, 24, j === 1 && v ? '#ffd27a' : null); lab(k, 16 + j * cw, y0 + 48); });
    rings(W * .5, (H - 62) * .55, Math.min(W, H) * .2, 1);
  } else if (p.kind === 'rings') { rings(W * .5, H * .5, Math.min(W, H) * .36, .9); big(String(N.all), W * .5 - (String(N.all).length * 8), H * .5 + 9, 26); lab('IN THE CABINETS', W * .5 - 52, H * .5 + 28); }
  else if (p.kind === 'graph') graph(8, H * .42, W - 16, H * .54, 'INVOICE FLOW · LIVE');
  else if (p.kind === 'bars') { bars(8, H * .5, W * .55, H * .46); card(W * .6 + 4, H * .5, W * .4 - 12, H * .46); big(clock.slice(0, 5), W * .6 + 14, H * .5 + 40, 30); lab('DOHA', W * .6 + 14, H * .5 + 58); }
  else if (p.kind === 'people') { card(8, 8, W * .48, H - 16); big(String(N.ppl), 22, 56, 40, '#7fe3a8'); lab('PEOPLE IN', 22, 76); big(String(N.bots), 22, 124, 40, '#ffd27a'); lab('BOTS ON DUTY', 22, 144); rings(W * .75, H * .5, Math.min(W * .22, H * .4), 1.2); }
  else if (p.kind === 'sys') { const pc = (a) => Math.round(30 + 60 * Math.abs(Math.sin(t * a + s))); card(8, 8, W - 16, H - 16);
    [['CPU', pc(.7)], ['NET', pc(1.1)], ['DISK', pc(.35)], ['SYNC', pc(.5)]].forEach(([k, v], j) => { const y = 24 + j * (H - 40) / 4; lab(k, 18, y + 10); h.strokeStyle = D + '.3)'; h.strokeRect(70, y, W - 150, 12); h.fillStyle = C; h.fillRect(71, y + 1, (W - 152) * v / 100, 10); big(v + '%', W - 72, y + 12, 14); }); }
  else if (p.kind === 'log') {
    const step = Math.floor(t / 1.6);
    if (step !== p.logStep) { p.logStep = step; const lines = [`RINA  › reception ${N.rec} new`, `SAMI  › sorting ${N.tray} under review`, `RAFI  › print queue checked`, `ANA   › refresh · ${N.all} records`, `IRIS  › ${N.appr} waiting for approval`, `SYNC  › cabinets up to date`, `ACC   › ${N.acc} with Accounts`];
      p.log.push(`${hh2(now.getHours())}:${hh2(now.getMinutes())}:${hh2(now.getSeconds())}  ${lines[step % lines.length]}`); if (p.log.length > 7) p.log.shift(); }
    card(8, 8, W - 16, H - 16); h.font = '600 13px Consolas, monospace'; const lh = (H - 30) / 7;
    p.log.forEach((ln, j) => { h.fillStyle = j === p.log.length - 1 ? '#d8fbff' : D + (.35 + j * .08) + ')'; h.fillText(ln, 18, 26 + j * lh); });
    if (Math.floor(t * 2) % 2) { h.fillStyle = C; h.fillRect(18, 26 + Math.min(6, p.log.length) * lh - 11, 8, 13); }
  }
  p.t.needsUpdate = true;
}
function deskHoloTick(t, cam) {
  DESK_HOLO.T.value = t;
  const H = DESK_HOLO; if (!H.at || !H.panels.length) return;
  H.at.getWorldPosition(_deskHoloV); if (!H.at.visible || cam.position.distanceTo(_deskHoloV) > 16) return;
  if (!H.N || t > H.nAt) { H.N = deskHoloNumbers(); H.nAt = t + 2; }
  for (let k = 0; k < 2; k++) { const p = H.panels[H.next++ % H.panels.length]; try { deskHoloDraw(p, t, H.N); } catch (e) { H.panels.length = 0; console.warn('IBA Office: desk hologram stopped', e); return; } }
}
const _deskHoloV = new THREE.Vector3();
function buildIrwinOfficeRobot(xf) {
  const targetScene = scene;
  const display = new THREE.Group(); // p451: made now, so Build mode picks it up; the model goes in when it has loaded
  display.matrixAutoUpdate = false;
  display.matrix.copy(xf.m);
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(.34, .38, .08, 32), M.metalDark);
  pedestal.position.y = .04; pedestal.castShadow = pedestal.receiveShadow = true;
  const room = new THREE.Mesh(new THREE.BoxGeometry(.76, 1.65, .76), new THREE.MeshBasicMaterial({ visible: false })); // its size for Build before the model is in
  room.position.y = .83; display.add(pedestal, room);
  targetScene.add(display); display.updateMatrixWorld(true);
  new GLTFLoader().load('models/office-robot-display.glb', ({ scene: model }) => {
    if (scene !== targetScene) return;
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    if (size.y <= 0 || !Number.isFinite(size.y)) return;
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = 1.57 / size.y;
    const pedestalHeight = .08;
    const radius = Math.max(.38, Math.max(size.x, size.z) * scale / 2);
    pedestal.geometry.dispose(); pedestal.geometry = new THREE.CylinderGeometry(radius - .04, radius, pedestalHeight, 32);
    model.scale.multiplyScalar(scale);
    model.position.multiplyScalar(scale).addScaledVector(new THREE.Vector3(center.x, bounds.min.y, center.z), -scale);
    model.position.y += pedestalHeight;
    model.traverse((object) => { if (object.isMesh) object.castShadow = true; });
    display.add(model); display.updateMatrixWorld(true);
  }, undefined, (error) => console.warn('Office robot display could not load', error));
}
function buildIrwinArmour(xf) {
  armourHit = new THREE.Mesh(new THREE.BoxGeometry(.76, 1.65, .59),
    new THREE.MeshBasicMaterial({ visible: false }));
  // p451: the armour, its click box and its pedestal sit in one group made now, so Build mode can move it
  const display = new THREE.Group();
  display.matrixAutoUpdate = false;
  display.matrix.copy(xf.m);
  scene.add(display);
  armourHit.position.set(0, .83, 0);
  armourHit.userData.armour = true;
  display.add(armourHit); display.updateMatrixWorld(true);
  const pedestalHeight = .08;
  xf.cyl(.34, .38, pedestalHeight, M.metalDark);

  // Original sculpture by LLIypuk (CC BY 4.0). The display copy uses simplified geometry.
  const loader = new GLTFLoader();
  loader.load('models/office-mark85-display.glb?v=255', ({ scene: model }) => {
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    if (!Number.isFinite(size.y) || size.y <= 0 || size.x <= 0 || size.z <= 0) {
      window.ibaOfficeLog?.('The Mark 85 display model has invalid dimensions.');
      return;
    }
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = 1.57 / size.y;
    model.scale.multiplyScalar(scale);
    model.position.multiplyScalar(scale).addScaledVector(new THREE.Vector3(center.x, bounds.min.y, center.z), -scale);
    model.position.y += pedestalHeight;
    display.add(model);

    // Keep the sound target aligned with the actual asset instead of the former figure.
    armourHit.position.set(0, pedestalHeight + size.y * scale / 2, 0);
    armourHit.scale.set(Math.max(.76, size.x * scale) / .76, (size.y * scale) / 1.65, Math.max(.59, size.z * scale) / .59);
    display.updateMatrixWorld(true);
  }, undefined, (error) => {
    console.warn('The Mark 85 display could not load', error);
    window.ibaOfficeLog?.('The Mark 85 display could not load.');
  });
}
let irwinScreen;
function buildIrwinDisplays() {
  const surface = cnv(384, 192, () => {});
  const texture = tex(surface);
  const ctx = surface.getContext('2d');
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false });
  for (const [z, y, width, height] of [[11.92, 1.71, 1.18, .59], [13.36, 1.72, 1.05, .53]]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    panel.position.set(-17.13, y, z);
    panel.rotation.y = -PI / 2;
    scene.add(panel);
  }
  irwinScreen = { ctx, texture, tick: -1 };
}
function stepIrwinDisplays(t) {
  const tick = Math.floor(t * 8);
  if (tick === irwinScreen.tick) return;
  irwinScreen.tick = tick;
  const {ctx, texture} = irwinScreen;
  ctx.clearRect(0, 0, 384, 192);
  ctx.fillStyle = 'rgba(6,21,39,.86)';
  ctx.fillRect(0, 0, 384, 192);
  ctx.strokeStyle = '#4bddeb';
  ctx.strokeRect(5, 5, 374, 182);
  ctx.strokeStyle = 'rgba(86,203,245,.28)';
  for (let i = 32; i < 380; i += 32) { ctx.beginPath(); ctx.moveTo(i, 33); ctx.lineTo(i, 177); ctx.stroke(); }
  for (let i = 40; i < 179; i += 23) { ctx.beginPath(); ctx.moveTo(12, i); ctx.lineTo(371, i); ctx.stroke(); }
  ctx.fillStyle = '#b4faff';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('IRIS', 16, 25);
  ctx.strokeStyle = '#53dbf4';
  ctx.beginPath();
  for (let x = 13; x <= 370; x += 3) {
    const y = 105 + Math.sin(x * .046 - t * 3) * (14 + Math.cos(x * .019 + t) * 12);
    if (x === 13) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(124,240,255,.35)';
  ctx.fillRect(15 + (tick * 5) % 350, 36, 2, 140);
  texture.needsUpdate = true;
}
function buildIrwinIris() {
  irisOrb = new THREE.Group();
  irisOrb.position.copy(IRIS_POSITION);
  scene.add(irisOrb);
  irisRotor = new THREE.Group();
  irisOrb.add(irisRotor);
  const backing = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex(cnv(128, 128, (ctx, w) => {
      const center = w / 2;
      const shade = ctx.createRadialGradient(center, center, 0, center, center, center);
      shade.addColorStop(0, 'rgba(26,72,108,.66)');
      shade.addColorStop(.65, 'rgba(60,135,185,.48)');
      shade.addColorStop(1, 'rgba(100,185,230,0)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, w, w);
    })), transparent: true, depthWrite: false, toneMapped: false
  }));
  backing.scale.set(1.65, 1.65, 1);
  backing.renderOrder = 1;
  irisOrb.add(backing);
  const arcs = [], colors = [];
  const warm = new THREE.Color(0xff861b), pale = new THREE.Color(0xffc156);
  const addRing = (radius, height, tilt, offset, shade) => {
    const rotation = new THREE.Euler(tilt, offset, offset * .45);
    for (let i = 0; i < 80; i++) {
      if (i % 13 > 9 || (i + Math.round(offset * 10)) % 23 > 19) continue;
      for (const segment of [i, i + .92]) {
        const angle = segment * TAU / 80;
        const p = V(Math.cos(angle) * radius, height, Math.sin(angle) * radius).applyEuler(rotation);
        arcs.push(p.x, p.y, p.z);
        colors.push(shade.r, shade.g, shade.b);
      }
    }
  };
  for (let i = -3; i <= 3; i++) {
    const height = i * .15;
    addRing(Math.sqrt(.62 ** 2 - height ** 2), height, .24, i * .48, i % 2 ? warm : pale);
  }
  [0.8, 1.26, 1.68, 2.14].forEach((tilt, i) => addRing(.66 - i * .018, 0, tilt, i * .83, i % 2 ? warm : pale));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(arcs, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const rings = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: .96, depthWrite: false, toneMapped: false
  }));
  rings.renderOrder = 3;
  irisRotor.add(rings);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex(cnv(128, 128, (ctx, w) => {
      const center = w / 2;
      const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
      gradient.addColorStop(0, 'rgba(166,226,255,1)');
      gradient.addColorStop(.17, 'rgba(42,160,255,.9)');
      gradient.addColorStop(.44, 'rgba(25,103,228,.48)');
      gradient.addColorStop(1, 'rgba(32,133,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, w);
    })), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  glow.material.blending = THREE.NormalBlending;
  glow.material.toneMapped = false;
  glow.scale.set(1.55, 1.55, 1);
  glow.renderOrder = 2;
  irisOrb.add(glow);
  const dots = [];
  for (let i = 0; i < 44; i++) {
    const y = 1 - 2 * (i + .5) / 44;
    const angle = i * PI * (3 - Math.sqrt(5));
    const radius = .66 + .12 * ((i * 17) % 11) / 10;
    const ring = Math.sqrt(1 - y * y) * radius;
    dots.push(Math.cos(angle) * ring, y * radius, Math.sin(angle) * ring);
  }
  const dotGeometry = new THREE.BufferGeometry();
  dotGeometry.setAttribute('position', new THREE.Float32BufferAttribute(dots, 3));
  const dotTexture = tex(cnv(32, 32, (ctx, w) => {
    const center = w / 2;
    const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
    gradient.addColorStop(0, '#fff');
    gradient.addColorStop(.45, '#fff');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, w);
  }));
  irisParticles = new THREE.Points(dotGeometry, new THREE.PointsMaterial({
    map: dotTexture, color: 0xff303e, size: .042, opacity: .92,
    transparent: true, depthWrite: false, toneMapped: false
  }));
  irisParticles.renderOrder = 4;
  irisOrb.add(irisParticles);
  irisHit = new THREE.Mesh(new THREE.SphereGeometry(.69, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
  irisHit.userData.iris = true;
  irisOrb.add(irisHit);
}
function buildRoomLabels() {
  ROOMLAB.forEach((l) => l.d.remove()); ROOMLAB.length = 0;
  const back = {}; Object.keys(ROOMMAP).forEach((k) => (back[ROOMMAP[k]] = k));
  for (const r of ROOMS) { if (r.hide) continue; const ar = (G.rooms || []).find((q) => q.id === back[r.id]); const d = document.createElement('div'); d.className = 'lab'; d.textContent = LOFT || r.id === 'spare' ? r.name : ar?.name || r.chip || r.name; labelsEl.appendChild(d); ROOMLAB.push({ d, pos: V(r.cx, (r.lv ? LMZ : 0) + 3.1, r.cz), id: back[r.id] }); }
  if (LOFT && privateLift.platform && loftOwner()) {
    const hatch = document.createElement('button');
    hatch.type = 'button';
    hatch.className = 'lab iba-real-info';
    hatch.textContent = 'Private lift';
    hatch.addEventListener('click', openPrivateLift);
    labelsEl.appendChild(hatch);
    ROOMLAB.push({ d: hatch, pos: V(privateLift.x, .16, privateLift.z), privateHatch: true });
  }
  if (LOFT && LOFT_PIECES.printer) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lab iba-real-info';
    button.textContent = 'Print Area';
    button.onclick = () => window.ibaOfficeOpenStaffPrint?.();
    labelsEl.appendChild(button);
    ROOMLAB.push({ d: button, pos: homeFollow(LOFT_PIECES.printer.world(0, 1.65, 0), 'print-area') });
  }
  const irisTarget = document.createElement('button');
  irisTarget.type = 'button'; irisTarget.className = 'iba-real-iris-target';
  irisTarget.setAttribute('aria-label', 'Open IRIS');
  irisTarget.addEventListener('click', e => { e.stopPropagation(); openIrwinIris(); });
  labelsEl.appendChild(irisTarget);
  ROOMLAB.push({ d: irisTarget, pos: IRIS_POSITION.clone() });
  const irisLabel = document.createElement('button');
  irisLabel.type = 'button'; irisLabel.className = 'lab iba-real-info iba-real-iris-label';
  irisLabel.textContent = 'IRIS'; irisLabel.title = 'Open IRIS';
  irisLabel.addEventListener('click', e => { e.stopPropagation(); openIrwinIris(); });
  labelsEl.appendChild(irisLabel);
  ROOMLAB.push({ d: irisLabel, pos: IRIS_POSITION.clone().add(V(0, -.76, .24)) });
  const d = document.createElement('button'); d.type = 'button'; d.className = 'lab zone iba-real-info';
  d.textContent = LOFT ? 'IBA Information' : 'Information'; d.title = 'Search by vendor, invoice, PO or site';
  d.addEventListener('click', () => window.ibaOffice3DSelectKiosk?.());
  labelsEl.appendChild(d); ROOMLAB.push(LOFT ? { d, get pos() { return loftInfoAt(2.15); } } : { d, pos: V(0, 4.1, HZ) });
}
function updateLabs() {
  const w = canvas.clientWidth, h = canvas.clientHeight, dist = camera.position.distanceTo(controls.target);
  const viewingFloor = LOFT ? (loftBasementInView() ? -1 : currentLoftPosition()?.floor) : 0;
  const upOnly = LOFT && controls.target.y > 2; // p276: looking at the upper floor: hide ground floor names (they show through the floor)
  // p787 (martin: office slow): only touch a label when it really moved (whole pixels) or changes shown/hidden. Writing every
  // label every frame made the browser recheck the whole page about 30 times a second, even with the camera standing still.
  const hide = (d) => { if (!d.hidden) d.hidden = true; return false; };
  const put = (d, v) => { if (deptFocus && !deptFocusHas(v.x, v.z, .2, v.y)) return hide(d); if ((LOFT && (viewingFloor === -1 ? v.y >= -.15 : v.y < -.15)) || (viewingFloor === 2 && v.y < LHT) || (upOnly && v.y < LMZ - .4)) return hide(d); v.project(camera); if (v.z > 1 || v.x < -1.2 || v.x > 1.2 || v.y < -1.2 || v.y > 1.2) return hide(d); if (d.hidden) d.hidden = false;
    const x = Math.round((v.x + 1) / 2 * w), y = Math.round((1 - v.y) / 2 * h);
    if (d._lx !== x || !d.style.left) { d._lx = x; d.style.left = x + 'px'; } if (d._ly !== y || !d.style.top) { d._ly = y; d.style.top = y + 'px'; } return true; };
  for (const l of ROOMLAB) {
    const avatar = l.privateHatch && currentLoftPosition();
    if (l.privateHatch && (!loftOwner() || avatar?.floor !== 0 ||
        Math.hypot(avatar.x - privateLift.x, avatar.z - privateLift.z) > 4 || loftTrip)) {
      hide(l.d);
    } else put(l.d, _w.copy(l.pos));
  }
  CABS3.forEach((c) => { if (c.always || c.n > 0) put(c.lab, _w.copy(c.pos)); else hide(c.lab); });
  ACT.forEach((a, ap) => { const p = a.p; if (ap.hidden) { hide(a.lab); if (a.bub) hide(a.bub); return; }
    p.root.getWorldPosition(_w); const sitting = a.mode === 'seat'; _w.y += p.cute ? (sitting ? 1.5 : 1.45) : sitting ? 1.55 : 1.95; const y0 = _w.y;
    if (dist > 40 && !ap.me) hide(a.lab); else put(a.lab, _w);
    const talk = ap.bubble && performance.now() < ap.bubbleT ? String(ap.bubble) : '';
    if (talk !== a.bubT) { a.bubT = talk; if (a.bub) { a.bub.remove(); a.bub = null; } if (talk) { a.bub = document.createElement('div'); a.bub.className = 'bubl' + (ap.chatBubble === 'pub' ? ' pub' : ''); a.bub.textContent = talk.length > 120 ? talk.slice(0, 119) + '…' : talk; labelsEl.appendChild(a.bub); } }
    if (a.bub) { _w.set(0, 0, 0); p.root.getWorldPosition(_w); _w.y = y0 + .45; put(a.bub, _w); } });
}
// camera follows the app's "My office" / "Whole office" (and the room you click)
let lastView = '';
// p366 (martin): the My office button (next to Character actions) is a toggle: in = behind your desk, out = back to the view you had (your character)
let myRoomBack = null;
window.addEventListener('iba-office-focus-me', () => {
  if (deptFocus) { deptFocusView(); return; } // p442: in My department the My office button just looks into your room again
  if (loftRoomFocus && myRoomBack) { const back = myRoomBack; myRoomBack = null; loftRoomFocus = false; controls.minDistance = 6;
    if (back.walking) setWalkingView(true); else fly = { t0: controls.target.clone(), c0: camera.position.clone(), t1: back.t, c1: back.c, k: 0 };
  } else { myRoomBack = { walking: walkingView, c: camera.position.clone(), t: controls.target.clone() }; lastView = ''; }
});
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && loftRoomFocus && myRoomBack && !document.querySelector('dialog[open]') && !document.getElementById('iba-oinfo')?.checkVisibility?.()) window.dispatchEvent(new Event('iba-office-focus-me')); }); // Esc leaves My office too
function followApp() {
  const k = (G.zoom || 0) > .5 ? 'room:' + G.currentRoom : 'all'; if (k === lastView) return; lastView = k;
  if (k === 'all') goView('all'); else { const r = roomById(ROOMMAP[G.currentRoom]); if (r) goView(r.id); }
}
// clicks: a person or bot opens their card in the app, the info robot opens the search window, a cabinet opens its records
const pick = new THREE.Raycaster();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const floorPoint = new THREE.Vector3();
let pdown = null, lastFloorHover = -Infinity, floorMarkerTimer;
const floorMarker = document.createElement('span');
floorMarker.className = 'iba-real-floor-marker';
floorMarker.hidden = true;
floorMarker.innerHTML = '<i class="fa-solid fa-shoe-prints" aria-hidden="true"></i> Move here';
function showFloorMarker(event) {
  const host = canvas.parentElement;
  if (!host) return;
  if (!floorMarker.isConnected) host.append(floorMarker);
  const bounds = host.getBoundingClientRect();
  floorMarker.style.left = (event.clientX - bounds.left) + 'px';
  floorMarker.style.top = (event.clientY - bounds.top) + 'px';
  floorMarker.hidden = false;
  clearTimeout(floorMarkerTimer);
  floorMarkerTimer = setTimeout(() => { floorMarker.hidden = true; }, 850);
}
function hitsAt(e) { const r = canvas.getBoundingClientRect(); pick.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
  const objs = [...people.filter((p) => p.root.visible).map((p) => p.hit), robot && robot.hit, informationAttendant?.hit, irisHit, armourHit, ...loftTravelHits, ...loftArcadeHits, ...deskMonitorHits, ...cabHits].filter(Boolean); const hits = pick.intersectObjects(objs, false).filter(({object, point}) =>
    deptFocusHas(point.x, point.z, .2, point.y) && (!object.userData.officeTv || (object.parent?.visible && privateOfficeTvAt(point)))); // p442: hidden rooms never catch a click
  if (!LOFT) return hits;
  const floor = currentLoftPosition()?.floor || 0;
  return hits.filter(({point}) => (floor === -1 ? point.y < -.16 : point.y >= -.16) && (floor !== 2 || point.y >= LHT));
}
function ownsMonitor(monitor) {
  const me = myRealAvatar();
  if (!me || !monitor.monitorOwner) return false;
  const name = (value) => String(value || '').trim().toLowerCase();
  const owner = name(monitor.monitorOwner);
  if (owner === '*') { const s = ACT.get(me)?.seat?.s; return !!s && s.xf.world(0, 0, 0).distanceTo(monitor.monitorPosition) < 1.6; } // p480: a new / spare desk = the person sitting at it
  if (owner === name(me.name) || owner === name(me.full)) return true;
  if (owner === 'irwin' && me.room === 'me') return true;
  const seat = ACT.get(me)?.seat?.s;
  return !!seat?.drawer && seat.drawer.distanceTo(monitor.monitorPosition) < 1.1;
}
function selectRealPerson(name, event) {
  if (event?.type === 'pointerup' || (event?.type === 'click' && event.detail)) {
    window.ibaOffice3DSelectPerson?.(name, event.clientX, event.clientY);
    return;
  }
  const badge = event?.currentTarget?.getBoundingClientRect();
  window.ibaOffice3DSelectPerson?.(name, badge && badge.left + badge.width / 2, badge && badge.top + badge.height / 2);
}
function fixtureMenu(target) {
  if (target.kind === 'print') { window.ibaOfficeOpenStaffPrint?.(); return; }
  const n = target.kind === 'seat' ? slotCount(target) : 1; // p426 (martin): pick your place on a sofa (left / middle / right)
  const SLOT_LABELS = { 2: ['Sit on the right', 'Sit on the left'], 3: ['Sit on the right', 'Sit in the middle', 'Sit on the left'], 4: ['Sit on the right corner', 'Sit right of the middle', 'Sit left of the middle', 'Sit on the left corner'] };
  showFixtureActions(SLOT_LABELS[n] || fixtureActions[target.kind], label => {
    const want = SLOT_LABELS[n] ? SLOT_LABELS[n].indexOf(label) : -1;
    startClickWalk(null, { ...target, action: SLOT_LABELS[n] ? 'Sit here' : label, slotWant: want >= 0 ? want : null });
  });
}
// p428: Use (phone button): the nearest thing you can use or sit on, within a few steps on your floor
function useNearest() {
  const p = currentLoftPosition(); if (!p) return;
  let best = null, bd = 2.6;
  for (const t of interactionTargets) { const w = t.xf.world(0, 0, 0); if (Math.abs(w.y - (p.y || 0)) > .9) continue; const d = Math.hypot(w.x - p.x, w.z - p.z) - Math.max(t.width, t.depth) / 2; if (d < bd) { bd = d; best = t; } }
  // p429 (martin): Use also opens the TV and puts you to bed when you stand near them
  const extra = [];
  if (LOFT && homeArea(p)) {
    const tv = homeTvs.find((t) => { const c = t.corners[0]; return Math.abs(c.y - 1.3 - (p.y || 0)) < 1.6 && Math.hypot(c.x - p.x, c.z - p.z) < 4.5; });
    if (tv) extra.push([homeTvOn === tv ? 'Turn the TV off' : 'Watch TV', () => (homeTvOn === tv ? homeTvStop() : homeTvPlay(tv.hit))]);
    const bed = homeBeds.martin; if (bed && p.floor === 1 && Math.hypot(bed.x - p.x, bed.z - p.z) < 4) extra.push(['Go to bed', () => homeGoToBed()]);
  }
  if (!extra.length) { if (best) fixtureMenu(best); else window.ibaOfficeLog?.('Nothing to use here. Walk up to a sofa, chair, bed, TV, toilet or fridge first.'); return; }
  const labels = extra.map((e) => e[0]); if (best) labels.push(best.kind === 'seat' ? 'Sit down' : (fixtureActions[best.kind] || ['Use'])[0]);
  showFixtureActions(labels, (l) => { const e = extra.find((x) => x[0] === l); if (e) e[1](); else if (best) fixtureMenu(best); });
}
function onPick(e, wheel = false) {
  const hits = hitsAt(e);
  const ownMonitor = !wheel && hits.find(({ object }) => ownsMonitor(object.userData));
  const h = hits[0]?.object.userData.cab && ownMonitor ? ownMonitor : hits[0];
  if (realBuild) {
    const hit = pick.intersectObjects(movable.map((item) => item.group), true)[0];
    if (hit && !wheel) selectRealFurniture(movable.find((item) => item.group === hit.object.parent));
    return true;
  }
  if (!wheel && h?.object.userData.person === myRealAvatar()?.name && h?.object.userData.person) return false; // p428: a tap on yourself (seated) = walk there, not nothing
  if (!wheel) {
    const fixture = pick.intersectObjects(interactionHits, false).find(({point}) => deptFocusHas(point.x, point.z, .2, point.y));
    const firstHit = !h || (!h.object.userData.monitorOwner && fixture?.distance < h.distance);
    if (fixture && firstHit) {
      const target = fixture.object.userData.interaction;
      if (target.directSit) startClickWalk(null, { ...target, action: 'Sit here' });
      else fixtureMenu(target);
      return true;
    }
  }
  if (!h) return false; const u = h.object.userData;
  if (u.arcade && !wheel) { openLoftArcade(u.arcade); return true; }
  if (u.loftTravel && !wheel) {
    if (u.loftTravel === 'private lift') openPrivateLift();
    else if (u.loftTravel === 'home hoop') homeGoShoot(); // p423
    else if (u.loftTravel === 'home tv') homeTvPlay(h.object); // p421: plays on that TV
    else if (u.loftTravel === 'home car') { if (!loftTrip) { const to = homeCarAt === 'home' ? 'office' : 'home'; showFixtureActions([to === 'home' ? 'Drive home' : 'Drive to the office'], (label) => { if (label !== 'Cancel') startHomeDrive(to); }); } } // p419
    else startLoftTrip(u.loftTravel);
    return true;
  }
  if (u.monitorOwner) {
    if (!wheel && ownsMonitor(u)) {
      clearWalkingKeys();
      window.ibaOfficeOpenInvoiceMonitor?.();
    }
    return true;
  }
  if (u.iris) { openIrwinIris(); return true; }
  if (u.armour) { if (!wheel) void toggleArmourCue(); return true; }
  if (LOFT && u.cab === 'lounge-jukebox' && (!loftBasementAllowed() || currentLoftPosition()?.floor !== -1)) return true;
  if (u.cab) {
    const label = u.cab === 'lounge-jukebox' ? 'Open jukebox' : 'Open records';
    if (!wheel) showFixtureActions([label], () => window.ibaOffice3DSelectCab?.(u.cab));
    return true;
  }
  if (u.person === 'Info robot') { window.ibaOffice3DSelectKiosk && window.ibaOffice3DSelectKiosk(); return true; }
  if (u.person) {
    if (wheel) window.ibaOfficeWheel?.(u.person, e.clientX, e.clientY);
    else selectRealPerson(u.person, e);
    return true;
  }
  return false;
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.button !== 2) return;
  canvas.classList.remove('iba-real-floor-hover');
  if (!e.isPrimary && e.pointerType === 'touch') { pdown = null; return; }
  const look = walkingView && (e.button === 0 || e.button === 2); // p256: Walking-in = left-drag looks around, right-drag pans
  pdown = { id: e.pointerId, button: e.button, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false, look };
  if (look) canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (pdown?.id !== e.pointerId) {
    if (e.pointerType !== 'mouse' || e.buttons || performance.now() - lastFloorHover < 45) return;
    lastFloorHover = performance.now();
    const me = myRealAvatar();
    const floor = !realBuild && me && !me.hidden && me.inside !== false &&
      !hitsAt(e).length && !pick.intersectObjects(interactionHits, false).length &&
      pick.ray.intersectPlane(LOFT ? new THREE.Plane(new THREE.Vector3(0, 1, 0), -loftStops[currentLoftPosition()?.floor || 0].y) : floorPlane, floorPoint) &&
      (LOFT ? loftCanWalk(floorPoint.x, floorPoint.z, currentLoftPosition()?.floor || 0) : canWalkReal(floorPoint.x, floorPoint.z));
    canvas.classList.toggle('iba-real-floor-hover', !!floor);
    return;
  }
  if (Math.hypot(e.clientX - pdown.x, e.clientY - pdown.y) > 6) pdown.moved = true;
  if (pdown.look && pdown.moved && walkingView) {
    const dx = e.clientX - pdown.lastX, dy = e.clientY - pdown.lastY;
    const pan = pdown.button === 2 || e.shiftKey;
    canvas.classList.add('iba-real-walking-look');
    canvas.classList.toggle('iba-real-walking-pan', pan);
    if (pan) {
      walkingPanX = THREE.MathUtils.clamp(walkingPanX - dx * .009, -1.7, 1.7);
      walkingPanY = THREE.MathUtils.clamp(walkingPanY + dy * .009, -1, 1.25);
    } else {
      walkingYaw = (walkingYaw - dx * .007) % TAU;
      walkingPitch = THREE.MathUtils.clamp(walkingPitch + dy * .006, -.08, 1.12);
    }
  }
  pdown.lastX = e.clientX; pdown.lastY = e.clientY;
});
function cancelPick(e) {
  if (pdown?.id !== e.pointerId) return;
  pdown = null;
  canvas.classList.remove('iba-real-walking-look', 'iba-real-walking-pan');
}
canvas.addEventListener('pointercancel', cancelPick);
canvas.addEventListener('lostpointercapture', cancelPick);
canvas.addEventListener('pointerup', (e) => {
  if (pdown?.id !== e.pointerId) return;
  const press = pdown; pdown = null;
  canvas.classList.remove('iba-real-walking-look', 'iba-real-walking-pan');
  if (press.moved || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) return;
  if (window.ibaBasementBuild?.active || window.ibaHomeBuild?.active) return; // basement / house build mode: clicks pick furniture, they do not walk
  if (press.button === 2) { onPick(e, true); return; }
  if (onPick(e)) return;
  // A short tap sets a destination. Room labels and Overview still control the camera.
  const r = canvas.getBoundingClientRect(); pick.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera); const pt = new THREE.Vector3();
  if (pick.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), LOFT ? -loftStops[currentLoftPosition()?.floor || 0].y : 0), pt)) {
    if (((Math.abs(pt.x) < BX && Math.abs(pt.z) < BZ) || (LOFT && loftOwner() && inHomeBox(HOME_YARD, pt.x, pt.z))) && startClickWalk(pt)) { showFloorMarker(e); showDestRing(pt); }
  } });
canvas.addEventListener('pointerleave', () => canvas.classList.remove('iba-real-floor-hover'));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('dblclick', () => goView('all'));
// live numbers on the hologram and the reception screen
const HOLO = [['IN THE CABINETS', 'records today', '#59e1ff'], ['PEOPLE IN', 'in the office now', '#7fe3a8'], ['BOTS ON DUTY', 'Rina · Sami · Rafi · Ana', '#ffd27a']];
let liveAt = 0, liveKey = '';
function liveNumbers(t) {
  if (t < liveAt) return; liveAt = t + 3; let open = 0; CABS3.forEach((c) => (open += Math.max(0, c.n)));
  const ppl = (G.people || []).filter((p) => p.human && !p.hidden).length, bots = (G.people || []).filter((p) => !p.human && !p.hidden).length, vals = [open, ppl, bots];
  const key = vals.join('|'); if (key === liveKey || !fx.holo) return; liveKey = key;
  fx.holo.orbit.children.forEach((m, i) => { if (!HOLO[i]) return; const nm = holoPanel(HOLO[i][0], String(vals[i]), HOLO[i][1], HOLO[i][2]); if (m.material.map) m.material.map.dispose(); m.material.map = nm.material.map; m.material.needsUpdate = true; nm.geometry.dispose(); });
  SLIDES[1][1] = open + ' records in the cabinets · ' + ppl + ' people in'; SLIDES[2][1] = 'Rina · Sami · Rafi · Ana' + (bots < 4 ? ' (' + bots + ' in)' : '');
}
// time of day pill (Morning / Noon / Afternoon / Evening / Night / Now)
function todNowDoha() { let h = 12; try { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Qatar', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()); h = (+p.find((x) => x.type === 'hour').value % 24) + (+p.find((x) => x.type === 'minute').value) / 60; } catch (_) {}
  return h < 5 ? 'night' : h < 9.5 ? 'morning' : h < 13.5 ? 'noon' : h < 16.5 ? 'afternoon' : h < 18.5 ? 'evening' : 'night'; }
let todPick = 'now';
const TOD_OPTIONS = [['morning', '🌅', 'Morning'], ['noon', '☀️', 'Noon'], ['afternoon', '🌤️', 'Afternoon'], ['evening', '🌓', 'Evening'], ['night', '🌙', 'Night'], ['now', '🕒', 'Doha time']];
function todUI() {
  if (!todEl) return;
  const [, icon, label] = TOD_OPTIONS.find(([key]) => key === todPick) || TOD_OPTIONS[5];
  const trigger = todEl.querySelector('summary');
  trigger.textContent = icon; trigger.title = 'Time of day · ' + label;
  trigger.setAttribute('aria-label', trigger.title);
  todEl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === todPick)));
}
let todEl = null;
function buildTod(host) {
  todEl = document.createElement('details'); todEl.className = 'iba-real-tod';
  todEl.innerHTML = '<summary></summary><div class="iba-real-tod-menu">' + TOD_OPTIONS.map(([k, i, t]) => `<button type="button" data-k="${k}"><i aria-hidden="true">${i}</i>${t}</button>`).join('') + '</div>';
  todEl.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (!b) return; todPick = b.dataset.k; try { localStorage.setItem('iba-office-tod-v1', todPick); } catch (_) {} setTod(todPick === 'now' ? todNowDoha() : todPick); todUI(); todEl.open = false; todEl.querySelector('summary').focus(); });
  todEl.addEventListener('keydown', (e) => { if (e.key === 'Escape' && todEl.open) { e.stopPropagation(); todEl.open = false; todEl.querySelector('summary').focus(); } });
  host.appendChild(todEl);
  try { const k = localStorage.getItem('iba-office-tod-v1'); if (k && (k === 'now' || TOD[k])) todPick = k; } catch (_) {}
  setTod(todPick === 'now' ? todNowDoha() : todPick, true); todUI();
}
let nowCheck = 0;
// view buttons (zoom, turn, home) - the sample's
function buildZoom(host) {
  const z = document.createElement('div'); z.className = 'iba-real-zoom';
  z.innerHTML = '<button type="button" data-z="in" title="Zoom in" aria-label="Zoom in">+</button><button type="button" data-z="out" title="Zoom out" aria-label="Zoom out">−</button><button type="button" data-z="spin" title="Turn slowly" aria-label="Turn slowly">⟳</button><button type="button" data-z="home" title="Whole office" aria-label="Whole office">⌂</button>';
  z.addEventListener('click', (e) => { const b = e.target.closest('[data-z]'); if (!b) return; const k = b.dataset.z;
    if (k === 'in' || k === 'out') { const d = camera.position.clone().sub(controls.target); const L = THREE.MathUtils.clamp(d.length() * (k === 'in' ? .72 : 1.38), controls.minDistance, controls.maxDistance); fly = { t0: controls.target.clone(), c0: camera.position.clone(), t1: controls.target.clone(), c1: controls.target.clone().add(d.setLength(L)), k: 0 }; }
    else if (k === 'spin') { controls.autoRotate = !controls.autoRotate; controls.autoRotateSpeed = .6; b.setAttribute('aria-pressed', String(controls.autoRotate)); }
    else if (walkingView) resetWalkingCamera();
    else if (!deptLeave()) goView('all'); });
  overviewButton = document.createElement('button'); overviewButton.type = 'button';
  overviewButton.className = 'iba-real-camera-mode'; overviewButton.textContent = 'Overview';
  overviewButton.setAttribute('aria-pressed', 'true');
  overviewButton.addEventListener('click', () => { if (deptLeave()) return; if (LOFT && currentLoftPosition()) { if (walkingView) setWalkingView(false); focusOnMe(28); } else goView('all'); }); // p428: overview around you, not a fixed area
  walkingButton = document.createElement('button'); walkingButton.type = 'button';
  walkingButton.className = 'iba-real-camera-mode'; walkingButton.textContent = 'Walking-in';
  walkingButton.title = 'Use WASD or the on-screen arrows to walk. Drag the floor to look around.'; walkingButton.setAttribute('aria-pressed', 'false');
  walkingButton.addEventListener('click', () => {
    const me = (G.people || []).find((person) => person.me);
    if (!me || !ACT.get(me)?.p.root.visible) { window.ibaOfficeLog?.('Your avatar must be in the office to use Walking-in.'); return; }
    setWalkingView(true);
    walkingButton.blur();
    window.ibaOfficeLog?.('Walking-in: W/A/S/D or arrow keys to move, left-drag to look around, right-drag to slide the view, or click an open floor spot.');
  });
  overviewPanButton = document.createElement('button');
  overviewPanButton.type = 'button';
  overviewPanButton.title = 'Pan Overview: drag with the left mouse button (on by default). Turn off to keep left-drag still.';
  overviewPanButton.setAttribute('aria-label', 'Toggle Overview pan');
  overviewPanButton.setAttribute('aria-pressed', 'true');
  overviewPanButton.innerHTML = '<i class="fa-solid fa-hand" aria-hidden="true"></i> Pan';
  overviewPanButton.disabled = walkingView;
  overviewPanButton.addEventListener('click', () => {
    const enabled = overviewPanButton.getAttribute('aria-pressed') !== 'true';
    overviewPanButton.setAttribute('aria-pressed', String(enabled));
    controls.mouseButtons.LEFT = enabled ? THREE.MOUSE.PAN : null;
  });
  z.prepend(overviewButton, walkingButton, overviewPanButton);
  if (LOFT) for (const [label, kind] of [['Stairs', 'stairs'], ['Lift', 'lift']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.className = 'iba-real-camera-mode'; // p281: text buttons were squeezed into the 36 px icon size ("Stair", "Lowe blind")
    button.title = kind === 'lift' ? 'Choose a lift destination' : 'Walk between Ground and Mezzanine';
    button.onclick = () => startLoftTrip(kind);
    z.append(button);
    if (kind === 'lift') loftLiftButton = button;
  }
  if (LOFT) {
    const blinds = document.createElement('button');
    blinds.type = 'button';
    blinds.className = 'iba-real-camera-mode';
    const label = () => {
      blinds.textContent = loftBlindsDown ? 'Raise blinds' : 'Lower blinds';
      blinds.setAttribute('aria-pressed', String(loftBlindsDown));
    };
    label();
    blinds.onclick = () => {
      loftBlindsDown = !loftBlindsDown;
      try { localStorage.setItem('iba-loft-blinds', loftBlindsDown ? 'down' : 'up'); } catch (_) {}
      label();
    };
    z.append(blinds);
  }
  if (LOFT && loftOwner()) { // p402: private home (owner only)
    const home = document.createElement('button');
    home.type = 'button'; home.className = 'iba-real-camera-mode'; home.textContent = 'Home';
    home.title = 'My home: walk there, curtains, bots at home';
    home.onclick = () => { home.blur(); openHomeMenu(); };
    z.append(home);
  }
  if (LOFT) { // p425 (martin): Find me (or the C key): camera back to your own character, wherever you are
    const me = document.createElement('button');
    me.type = 'button'; me.className = 'iba-real-camera-mode'; me.textContent = 'Find me';
    me.title = 'Centre the camera on your character (C)';
    me.onclick = () => { me.blur(); focusOnMe(); };
    z.append(me);
  }
  host.appendChild(z);
  touchWalkingPad = document.createElement('div');
  touchWalkingPad.className = 'iba-real-walk-pad';
  touchWalkingPad.hidden = !walkingView;
  touchWalkingPad.setAttribute('role', 'group');
  touchWalkingPad.setAttribute('aria-label', 'Walking controls');
  for (const [key, icon, label] of [['w', '↑', 'Walk forward'], ['a', '←', 'Walk left'], ['s', '↓', 'Walk backward'], ['d', '→', 'Walk right']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = icon;
    button.dataset.direction = key;
    button.setAttribute('aria-label', label);
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      walkingKeys.add(key);
      queuedWalkingKey = key;
    });
    const release = () => walkingKeys.delete(key);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, release);
    button.addEventListener('click', event => { if (event.detail === 0) queuedWalkingKey = key; });
    touchWalkingPad.append(button);
  }
  host.append(touchWalkingPad);
  if (TOUCH) buildPhoneControls(host, z);
}
// p428 (martin): phone = game layout. Joystick under the left thumb, action buttons on the right, the view menu folded
// into one button. Both sit just above the command bar, in portrait and landscape.
function buildPhoneControls(host, zoomBar) {
  host.classList.add('iba-real-touch'); zoomBar.classList.add('iba-real-zoom-folded');
  const st = document.createElement('div'); st.className = 'iba-real-stick'; st.innerHTML = '<i></i>'; st.setAttribute('aria-label', 'Walk (joystick)');
  const knob = st.firstChild; let sid = null;
  const move = (e) => { const r = st.getBoundingClientRect(), R0 = r.width / 2; let x = (e.clientX - r.left - R0) / R0, y = (e.clientY - r.top - R0) / R0; const L = Math.hypot(x, y); if (L > 1) { x /= L; y /= L; } stick.x = x; stick.y = y; knob.style.transform = `translate(${x * R0 * .55}px, ${y * R0 * .55}px)`; };
  st.addEventListener('pointerdown', (e) => { e.preventDefault(); sid = e.pointerId; st.setPointerCapture(e.pointerId); stick.on = true; move(e); });
  st.addEventListener('pointermove', (e) => { if (e.pointerId === sid) move(e); });
  const end = (e) => { if (e.pointerId !== sid) return; sid = null; stick.on = false; stick.x = stick.y = 0; knob.style.transform = ''; };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) st.addEventListener(t, end);
  const acts = document.createElement('div'); acts.className = 'iba-real-acts';
  const add = (label, fn, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (cls) b.className = cls; b.onclick = () => { b.blur(); fn(b); }; acts.append(b); return b; };
  const use = add('Use', () => { if (use.dataset.shot) { delete use.dataset.shot; return; } useNearest(); }, 'big'); // p429: on the court hold Use = shoot
  use.addEventListener('pointerdown', (e) => { if (homeShootStart()) { e.preventDefault(); use.setPointerCapture?.(e.pointerId); use.dataset.shot = '1'; } });
  const rel = () => { if (use.dataset.shot && homeShootHold) homeShoot(); }; use.addEventListener('pointerup', rel); use.addEventListener('pointercancel', rel);
  add('Find me', () => focusOnMe());
  if (LOFT && loftOwner()) add('Home', () => openHomeMenu());
  add('Walk-in', (b) => { const on = walkingView; if (on) { setWalkingView(false); focusOnMe(28); } else { const me = (G.people || []).find((x) => x.me); if (me && ACT.get(me)?.p.root.visible) setWalkingView(true); } b.textContent = on ? 'Walk-in' : 'Overview'; });
  add('☰', () => zoomBar.classList.toggle('open'));
  host.append(st, acts);
  // keep them above the command bar (its height changes with the keyboard and the orientation)
  const place = () => { if (!host.isConnected) return; const cmd = document.querySelector('#iba-office .iba-off-cmd'), hr = host.getBoundingClientRect(), cr = cmd && !cmd.hidden ? cmd.getBoundingClientRect() : null;
    const gap = cr && cr.height && cr.top < hr.bottom ? hr.bottom - cr.top : 0; host.style.setProperty('--iba-cmd-gap', Math.max(0, gap) + 'px'); };
  place(); const timer = setInterval(() => { if (!host.isConnected) clearInterval(timer); else place(); }, 700); addEventListener('resize', place);
}
function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); composer && composer.setSize(w, h); }
let composer = null, gtao = null; let tAcc = 0, last = 0, FPS = 0;
function setQuality(mode) {
  if (mode !== 'high' && mode !== 'performance') return;
  quality = mode;
  try { localStorage.setItem(QUALITY_KEY, mode); } catch (_) {}
  if (!composer || !sun) return;
  const high = mode === 'high';
  const ratio = Math.min(devicePixelRatio, high ? 2 : 1);
  renderer.setPixelRatio(ratio);
  composer.setPixelRatio(ratio);
  const size = high ? 4096 : 1024;
  if (sun.shadow.mapSize.x !== size) {
    sun.shadow.mapSize.set(size, size);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    sun.shadow.needsUpdate = true;
  }
  roomLamps.forEach((r) => { r.l.visible = high !== !!r.performance; });
  if (high && !gtao) {
    gtao = new GTAOPass(scene, camera, 1, 1);
    gtao.updateGtaoMaterial({ radius: .45, distanceExponent: 1.4, thickness: 1.2, scale: 1.1 });
    gtao.blendIntensity = .7;
    composer.insertPass(gtao, 1);
    bloomRef.pass = new UnrealBloomPass(new THREE.Vector2(256, 256), .5, .4, .95);
    composer.insertPass(bloomRef.pass, 2);
  }
  if (gtao) gtao.enabled = high;
  if (bloomRef.pass) bloomRef.pass.enabled = high && (todCur?.night || 0) > .2;
}
async function start(host, state, onP) {
  G = state;
  host.appendChild(canvas); labelsEl.className = 'iba-real-labels'; host.appendChild(labelsEl);
  if (LOFT) await loadLoftFurniture();
  if (LOFT) { buildLoftShell(); officeFurnitureWrap(furnishLoft); loftCarpets(); try { buildLoftHome(); } catch (e) { console.warn('IBA Office: home not built', e); } buildInteractionHits(); buildIrwinIris(); }
  else { buildShell(); furnish(); buildInteractionHits(); makeRobot(); buildIrwinIris(); buildIrwinDisplays(); }
  SEATP = seatList();
  MODELS = await loadModels(onP);
  seatInformationAttendant();
  if (LOFT) { lights(); flushStatic(); } else { lights(); buildHallInlay(); flushStatic(); buildWow(); }
  composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new OutputPass());
  setQuality(quality);
  buildTod(host); buildZoom(host); buildCabs(); buildRoomLabels();
  const v = defaultView(); camera.position.set(...v.c); controls.target.set(...v.t); controls.update();
  new ResizeObserver(resize).observe(canvas); resize();
}
const loftSightRay = new THREE.Ray(), loftSightPoint = new THREE.Vector3(), loftSightTarget = new THREE.Vector3();
function updateLoftCutaway(floor) {
  const position = currentLoftPosition();
  const focus = position && !loftRoomFocus ? loftSightTarget.set(position.x, position.y + 1.25, position.z) : controls.target;
  const eye = camera.position, distance = eye.distanceTo(focus);
  const close = distance < 10 && (floor === 0 || floor === 1);
  loftSightRay.origin.copy(eye);
  loftSightRay.direction.subVectors(focus, eye).normalize();
  for (const { group, bounds } of loftViewSlabs) {
    const hit = close && floor === 0 && loftSightRay.intersectBox(bounds, loftSightPoint);
    const editingGround = furnitureBuildView?.zone === 'office' && furnitureBuildView.floor === 0;
    group.visible = !editingGround && (!hit || eye.distanceTo(hit) >= distance);
  }
  for (const { group, a, b, bottom, top } of loftViewWalls) {
    group.visible = !close || !loftWallBlocksView(a, b, bottom, top, eye, focus);
  }
  for (const { glass, blinds, a, b } of loftFacades) {
    glass.visible = !close || !loftWallBlocksView(a, b, 0, LHT, eye, focus);
    for (const blind of blinds) blind.visible = glass.visible;
  }
}
// p400: in Overview the camera stays still while W/A/S/D walk you, until you reach the screen edge; then it slides along.
const overviewLastMe = new THREE.Vector3(), overviewNdc = new THREE.Vector3(); let overviewHadMe = false;
// p428 (martin): the overview always goes with your character (walking, click-walk, stairs, lift, driving): no fixed area
function overviewKeepMeInView() {
  const avatar = !walkingView && !fly && !loftRoomFocus && ACT.get(myRealAvatar())?.p.root;
  if (!avatar?.visible) { overviewHadMe = false; return; }
  const p = LOFT && loftPosition ? loftPosition : avatar.position;
  if (overviewHadMe) {
    const dx = p.x - overviewLastMe.x, dy = (p.y || 0) - overviewLastMe.y, dz = p.z - overviewLastMe.z;
    if (Math.abs(dx) + Math.abs(dz) < 6 && Math.abs(dy) < 6 && (dx || dz || dy)) { controls.target.x += dx; controls.target.y += dy; controls.target.z += dz; camera.position.x += dx; camera.position.y += dy; camera.position.z += dz; }
  }
  overviewLastMe.set(p.x, p.y || 0, p.z); overviewHadMe = true;
}
let destRing = null;
function showDestRing(pt) {
  if (!destRing) { destRing = new THREE.Mesh(new THREE.RingGeometry(.28, .4, 32), new THREE.MeshBasicMaterial({ color: 0x5ee0ff, transparent: true, opacity: .85, depthWrite: false, side: THREE.DoubleSide })); destRing.rotation.x = -PI / 2; destRing.renderOrder = 5; scene.add(destRing); }
  destRing.position.set(pt.x, (LOFT ? (currentLoftPosition()?.y || 0) : 0) + .03, pt.z); destRing.visible = true; destRing.userData.t = tAcc;
}
function destRingTick() {
  if (!destRing?.visible) return;
  const walking = LOFT ? loftTrip?.kind === 'walk' : !!clickWalk;
  if (!walking && tAcc - destRing.userData.t > .4) { destRing.visible = false; return; }
  const k = 1 + Math.sin(tAcc * 6) * .12; destRing.scale.set(k, k, k);
}
function frame(t, state) {
  if (quality === 'performance' && last && t - last < 30) return;
  FPS = FPS * .9 + (last && t > last ? 1000 / (t - last) : 0) * .1; G = state; const rawDt = last ? Math.min(Math.max(0, (t - last) / 1000), .05) : .016; last = t;
  // p451 (martin): Build mode pauses the office: people, bots and their animations stand still; the camera still moves
  const dt = (realBuild || window.ibaHomeBuild?.active || window.ibaBasementBuild?.active) ? 0 : rawDt; tAcc += dt;
  if (fly) { fly.k = Math.min(1, fly.k + rawDt / 1.1); const e = fly.k < .5 ? 4 * fly.k ** 3 : 1 - (-2 * fly.k + 2) ** 3 / 2; controls.target.lerpVectors(fly.t0, fly.t1, e); camera.position.lerpVectors(fly.c0, fly.c1, e); if (fly.k >= 1) fly = null; }
  followApp(); clipTick(); loftWalking = false;
  const manual = stepWalkingKeys(dt);
  if (LOFT && !manual) stepLoftTrip(dt);
  stepPeople(dt, manual || (!LOFT && stepClickWalk(dt))); stepCabs(); liveNumbers(tAcc);
  if (arcadeHideMe) { const a = ACT.get(myRealAvatar()); if (a) { a.p.root.visible = false; a.lab.hidden = true; } } // p351: your own body would block the game view
  if (arcadeHiddenOpponent) for (const [avatar, actor] of ACT) {
    if (avatar.liveK === arcadeHiddenOpponent) { actor.p.root.visible = false; actor.lab.hidden = true; break; }
  }
  if (todPick === 'now' && tAcc > nowCheck) { nowCheck = tAcc + 60; const k = todNowDoha(); if (k !== todKey) setTod(k); }
  cuteTick(tAcc); wowTick(dt, tAcc); todTick(dt); rbTick(dt); jukeTick(dt, tAcc); arcadeTick(dt);
  irisOrb.position.y = IRIS_POSITION.y + Math.sin(tAcc * 1.2) * .035;
  if (LOFT) {
    const floor = currentLoftPosition()?.floor;
    if (privateLift.platform && floor !== -1 && loftTrip?.kind !== 'private lift') privateLift.platform.position.y = 0;
    if (basementLiftDoors) basementLiftDoors.visible = Math.abs(loftLiftY - loftStops[-1].y) > .025;
    if (secretPassage.panel) {
      if (loftTrip?.kind !== 'private lift') secretPassage.open = Math.max(0, secretPassage.open - dt * 1.7);
      secretPassage.panel.position.x = -1.22 * THREE.MathUtils.smoothstep(secretPassage.open, 0, 1);
    }
    loftScreenTick(tAcc); if (!homeBroken) { try { homeTick(dt); } catch (e) { homeBroken = true; console.warn('IBA Office: home tick stopped', e); } }
    if (loftPantryDoor) {
      const avatar = currentLoftPosition(), [x, z] = loftPantryDoor.userData.entry;
      const near = avatar?.floor === 0 && Math.hypot(x - avatar.x, z - avatar.z) < 2.15;
      loftPantryDoor.position.x = THREE.MathUtils.damp(loftPantryDoor.position.x, near ? loftPantryDoor.userData.travel : 0, 9, dt);
    }
    for (const leaf of loftEntryDoors) {
      const avatar = currentLoftPosition(), near = avatar?.floor === 0 && Math.hypot(avatar.x - LOFT_ENTRY_X, avatar.z - LZ1) < 2.4;
      leaf.position.x = THREE.MathUtils.damp(leaf.position.x, near ? leaf.userData.side * .78 : 0, 7, dt);
    }
    if (loftReceptionDoor) {
      const avatar = currentLoftPosition(), [x, z] = loftReceptionDoor.userData.entry;
      const near = avatar?.floor === 0 && Math.hypot(avatar.x - x, avatar.z - z) < 1.5;
      loftReceptionDoor.position.x = THREE.MathUtils.damp(loftReceptionDoor.position.x, near ? -1.15 : 0, 9, dt);
    }
    if (loftPrivateDoor) {
      const avatar = currentLoftPosition(), [x, z] = loftPrivateDoor.userData.entry;
      const near = avatar?.floor === 1 && Math.abs(avatar.x - x) < .75 && Math.abs(avatar.z - z) < .7;
      loftPrivateDoor.rotation.y = THREE.MathUtils.damp(loftPrivateDoor.rotation.y, near ? PI / 2 : 0, 12, dt);
    }
    for (const d of loftInnerDoors) { // p459: the MD WC's own door
      const avatar = currentLoftPosition(), [x, z] = d.userData.entry;
      const near = avatar?.floor === 1 && Math.abs(avatar.x - x) < .7 && Math.abs(avatar.z - z) < .75;
      d.rotation.y = THREE.MathUtils.damp(d.rotation.y, near ? d.userData.open : 0, 12, dt);
    }
    const distance = camera.position.distanceTo(controls.target);
    const showRoof = furnitureBuildView?.zone === 'office'
      ? furnitureBuildView.floor === 2 : floor === 2 || (!walkingView && distance > 62);
    if (LOFT_PIECES.roof.visible !== showRoof) {
      LOFT_PIECES.roof.visible = showRoof;
      for (const piece of homePieces.values()) if (piece.item.zone === 'office' && piece.item.fl === 2) updateFurnitureVisibility(piece);
    }
    for (const { blinds } of loftFacades) {
      for (const blind of blinds) blind.scale.y = THREE.MathUtils.damp(blind.scale.y, loftBlindsDown ? .62 : .02, 8, dt);
    }
    if (M.loftSlats && loftFacades[0]) M.loftSlats.map.repeat.y = 57 * loftFacades[0].blinds[0].scale.y; // slats keep their 6 cm size
    if (loftLiftCab) {
      if (!loftTrip || loftTrip.kind !== 'lift') loftDoorOpen = Math.max(0, loftDoorOpen - dt * 1.45);
      loftLiftCab.position.y = loftLiftY;
      for (const { door, side, entrance } of loftLiftDoors) {
        const open = Object.values(loftStops).some(stop => stop.entrance === entrance && Math.abs(loftLiftY - stop.y) < .005) ? loftDoorOpen : 0;
        door.position.x = side * (.44 + open * .54);
      }
      if (loftLiftButton) {
        const phase = loftTrip?.kind === 'lift' ? loftTrip.steps[0]?.lift : null;
        const label = phase === 'ride' ? 'Lift moving' : phase === 'board' ? 'Lift arriving' : phase === 'exit' ? 'Lift doors open' : 'Lift';
        if (loftLiftButton.textContent !== label) loftLiftButton.textContent = label;
        loftLiftButton.disabled = !!loftTrip;
      }
    }
  }
  irisRotor.rotation.set(Math.sin(tAcc * .26) * .18, tAcc * .24, .12);
  irisParticles.rotation.set(tAcc * .16, -tAcc * .38, .22);
  if (!LOFT) stepIrwinDisplays(tAcc);
  deskHoloTick(tAcc, camera); // p414
  for (let i = 0; i < people.length; i++) { const p = people[i]; if (p.pose !== 'walk' && p.pose !== 'stand' && p.root.visible && ((Math.floor(tAcc * 10) + i) % 3 === 0)) pose(p, p.pose, tAcc * .6 + i * 1.7); }
  if (robot) stepInformationRobot(tAcc);
  overviewKeepMeInView(); destRingTick();
  if (walkingView) followMyAvatar(dt);
  else if (loftTrip?.privateCamera) {
    const { x, y, z } = loftPosition, { eye, target } = loftTrip.privateCamera;
    const blend = 1 - Math.exp(-5 * dt);
    camera.position.lerp(eye.set(x - 1.4, y + 2.5, z + 2.9), blend);
    controls.target.lerp(target.set(x, y + .8, z + .35), blend);
    camera.lookAt(controls.target);
  } else controls.update();
  if (LOFT) updateLoftCutaway(currentLoftPosition()?.floor);
  const inBasement = LOFT && loftBasementInView();
  if (inBasement && !viewingBasementLastFrame && !walkingView && loftTrip?.kind !== 'private lift') {
    goView('basement');
    if (fly) {
      camera.position.copy(fly.c1);
      controls.target.copy(fly.t1);
      fly = null;
      controls.update();
    }
  }
  viewingBasementLastFrame = inBasement;
  if (basementRoom) basementRoom.visible = inBasement;
  const homeBase = LOFT && !inBasement && homeBasementInView(); // p422: martin's own game room under the house
  if (homeBasementG) homeBasementG.visible = homeBase;
  if (homeBase !== homeBaseLast && !walkingView) goView(homeBase ? 'homebase' : 'home');
  homeBaseLast = homeBase;
  if (homeBase) {
    const avatar = ACT.get(myRealAvatar())?.p.root;
    const obscuring = scene.children.filter(object => object.visible && !object.isLight && object !== avatar && object !== homeBasementG && (object !== homeLiftCab || homeLiftY > -.3));
    obscuring.forEach(object => { object.visible = false; });
    try { withBasementLeds(() => composer.render()); } finally { obscuring.forEach(object => { object.visible = true; }); }
  } else if (inBasement) {
    for (const { group, facesCamera } of basementWalls) group.visible = !facesCamera(camera.position);
    const avatar = ACT.get(myRealAvatar())?.p.root;
    const platform = privateLift.platform?.position.y < -.3 ? privateLift.platform : null;
    const obscuring = scene.children.filter(object => object.visible && !object.isLight &&
      object !== avatar && object !== basementRoom && object !== platform &&
      (object !== loftLiftCab || loftLiftY > -.3));
    obscuring.forEach(object => { object.visible = false; });
    try { withBasementLeds(() => composer.render()); } finally { obscuring.forEach(object => { object.visible = true; }); }
  } else composer.render();
  updateLabs();
}
// p448 (martin): data for the round mini map of the new office menu (rooms of the floor in view, people, camera turn)
function miniMap() {
  const az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
  const meP = LOFT ? currentLoftPosition() : (() => { const r = ACT.get(myRealAvatar())?.p.root; return r?.visible ? { x: r.position.x, z: r.position.z, floor: 0 } : null; })();
  let floor = 0;
  if (LOFT) { floor = furnitureBuildView?.floor != null ? furnitureBuildView.floor : deptFocus ? (deptFocus.r.lv || 0) : loftLevelOfY(controls.target.y); if (floor !== 1) floor = 0; }
  const rooms = ROOMS.filter((r) => !r.hide && (r.x1 - r.x0) > .8 && (r.z1 - r.z0) > .8 && (!LOFT || (r.lv || 0) === floor))
    .map((r) => ({ id: r.id, name: r.name, x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1 }));
  const people = [];
  for (const [person, a] of ACT) { const root = a?.p?.root; if (!root?.visible || person.me) continue;
    if (LOFT && loftLevelOfY(root.position.y) !== floor) continue;
    people.push({ x: root.position.x, z: root.position.z, human: !!person.human }); }
  const me = meP && (!LOFT || meP.floor === floor) ? { x: meP.x, z: meP.z } : null;
  return { loft: LOFT, floor, az, rooms, people, me, focus: deptFocus ? deptFocus.r.id : null, target: { x: controls.target.x, z: controls.target.z } };
}
return { miniMap, roomOf: (id) => deptRoomOf(id)?.id || null, deptFocus: (id, locked) => setDeptFocus(id, locked), deptFocusOn: () => (deptFocus ? deptFocus.id : null), loftLive: () => LOFT && loftPosition && !homeOutside(loftPosition.x, loftPosition.z) && (loftPosition.floor !== -1 && loftTrip?.floor !== -1 || !!window.ibaBasementVisit?.sharing?.()) ? { x: loftPosition.x, y: loftPosition.y, z: loftPosition.z, walking: loftWalking } : null, dispose: () => { homeTvStop(); document.getElementById('iba-home-tv')?.close(); if (arcadeDialog?.open) arcadeDialog.close(); if (loftFloorDialog?.open) loftFloorDialog.close(); for (const hit of loftArcadeHits) window.ibaOfficeArcade?.detach?.(hit.userData.arcade); try { RB.mixers.clear(); renderer.dispose(); renderer.forceContextLoss?.(); } catch (_) {} canvas.remove(); labelsEl.remove(); }, loft: LOFT, sitAt: (x, z) => { const me = myRealAvatar(); let best = null, bd = 1e9; for (const t of interactionTargets) { if (t.kind !== 'seat') continue; const w = t.xf.world(0, 0, 0), d = (w.x - x) ** 2 + (w.z - z) ** 2; if (d < bd) { bd = d; best = t; } } if (!me || !best) return null; const w = best.xf.world(0, 0, .6); me.x = w.x - .5 + BX; me.y = w.z - .5 + BZ; me.path = []; interaction = { me, target: best, until: tAcc + 9999 }; return [w.x, w.z]; }, cam: (t, c) => { fly = null; controls.target.set(...t); camera.position.set(...c); controls.update(); }, rbInfo: () => people.filter((p) => p.rb).map((p) => [p.name, p.rb, p.rbCur, +p.root.position.x.toFixed(2), +p.root.position.z.toFixed(2)]), dbg: () => [...ACT.entries()].slice(0, 40).map(([ap, a]) => [ap.name, ap.room, ap.x, ap.y, a.mode, a.seat && a.seat.room, (G.chairs || []).filter((c) => c.x === Math.round(ap.x) && c.y === Math.round(ap.y)).length, (ap.path || []).length]), start, frame, resize, openRealBuild, closeRealBuild, blocksRealFurniture, profilePortrait, profileBust, editProfile, canvas, labels: labelsEl, goView: (k, now) => { goView(k); if (now && fly) fly.k = .999; }, exitWalkingView: () => { if (walkingView) setWalkingView(false); }, backToDesk: () => { /* p536+ (martin: Back to desk did nothing after walking or driving home): drop the free-walk position so your character goes back to its desk seat */ if (homeDriving && homeDriving()) return false; interaction = null; loftTrip = null; homeSleep = null; homeBedPending = false; loftWalking = false; loftPosition = null; if (walkingView) setWalkingView(false); return true; }, fps: () => FPS, setQuality, quality: () => quality, rebuildNames: () => { buildRoomLabels(); }, setTod: (k) => { todPick = k; setTod(k === 'now' ? todNowDoha() : k, true); todUI(); } };
}

// ---------------------------------------------------------------- switch between the realistic office and the classic drawing
const CSS = `
#iba-office.iba-real{padding:0;gap:0;background:#141210}
#iba-office.iba-real .iba-off-body{display:block;position:relative;flex:1;min-height:0}
#iba-office.iba-real .iba-off-stagewrap{position:absolute;inset:0;display:block}
#iba-office.iba-real .iba-off-stage,#iba-office.iba-real .iba-off-stage.iba-off-3d-ready{position:absolute;inset:0;height:auto!important;min-height:0;border:0;border-radius:0;background:#141210}
#iba-office.iba-real .iba-off-stage>canvas,#iba-office.iba-real .iba-off-3d-canvas,#iba-office.iba-real .iba-off-3d-labs,#iba-office.iba-real .iba-off-3d-btns{display:none!important}
#iba-office.iba-real .iba-off-top{position:absolute;z-index:6;top:12px;left:12px;right:12px;background:rgba(16,18,22,.88);border:1px solid rgba(226,196,140,.18);border-radius:14px;padding:6px 10px;box-shadow:0 8px 24px rgba(0,0,0,.3)}
#iba-office.iba-real .iba-off-top button{padding:6px 11px;font-size:12px;background:rgba(255,255,255,.05);border-color:rgba(226,196,140,.2);color:#efe7da}
#iba-office.iba-real .iba-off-top .iba-off-x{background:#d7b36d;color:#1b140a;border-color:#d7b36d}
#iba-office.iba-real .iba-off-title{color:#efe7da}
#iba-office.iba-real .iba-off-top{display:none}
#iba-office.iba-real .iba-off-side{position:absolute;z-index:5;top:68px;right:12px;bottom:12px;width:340px;max-height:none;overflow:auto;padding:10px;gap:8px;background:rgba(12,21,29,.90);border:1px solid rgba(120,202,207,.36);border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.35);color:#edf4f5;scrollbar-width:thin}
#iba-office.iba-real .iba-off-side section,#iba-office.iba-real .iba-off-side details{background:rgba(255,255,255,.05);border:1px solid rgba(226,196,140,.15);color:#efe7da}
#iba-office.iba-real.iba-real-fold :is(.iba-off-side,.iba-real-labels,.iba-real-tod,.iba-real-zoom,.iba-real-panel-tab,.iba-oc-win,.iba-oc-bar){display:none}
#iba-office.iba-real.iba-real-tuck .iba-off-side{display:none}
#iba-office .iba-real-panel-tab{display:inline-grid;place-items:center;min-width:34px;min-height:34px;padding:0;color:#bceeed;background:rgba(12,21,29,.92);border:1px solid rgba(120,202,207,.4);border-radius:9px;font:700 13px Inter,system-ui,sans-serif;cursor:pointer}
#iba-office .iba-off-bt-tabs .iba-real-panel-tab{flex:0 0 34px;align-self:flex-start;border-radius:9px;padding:0}
#iba-office .iba-real-host>.iba-real-panel-tab{position:absolute;z-index:5;top:12px;right:12px;border-color:#76cbca;box-shadow:0 3px 12px rgba(0,0,0,.28)}
#iba-office .iba-real-panel-tab[aria-expanded="false"] i{transform:rotate(40deg)}
#iba-office .iba-real-panel-tab:focus-visible{outline:2px solid #bceeed;outline-offset:2px}
#iba-office:not(.iba-real) .iba-real-panel-tab{display:none}
#iba-office .iba-real-builder{position:absolute;z-index:6;top:62px;left:12px;display:grid;gap:8px;width:min(310px,calc(100% - 24px));padding:12px;background:#142630;color:#eef7f8;border:1px solid #74babc;border-radius:12px;font:13px system-ui}
#iba-office .iba-real-builder label{display:grid;gap:4px}
#iba-office .iba-real-builder select{width:100%;padding:5px;background:#203845;color:#eef7f8;border:1px solid #74babc;border-radius:6px}
#iba-office .iba-real-build-actions{display:flex;flex-wrap:wrap;gap:5px}
#iba-office.iba-real .iba-off-cmd{position:absolute;z-index:6;left:12px;bottom:14px;width:min(1040px,calc(100% - 385px));background:rgba(12,21,29,.82);border:1px solid rgba(120,202,207,.36);border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,.35)}
#iba-office.iba-real .iba-off-cmd input{flex:1 1 140px}
#iba-office.iba-real.iba-real-fold .iba-off-cmd{width:min(1040px,calc(100% - 24px));background:rgba(10,19,27,.48);border-color:rgba(164,218,222,.32);box-shadow:0 2px 12px rgba(0,0,0,.2)}
#iba-office.iba-real.iba-real-tuck:not(.iba-real-fold) .iba-off-cmd{width:min(1040px,calc(100% - 24px))}
#iba-office.iba-real.iba-real-fold .iba-off-cmd input{background:rgba(10,19,27,.72)}
#iba-office.iba-real.iba-real-fold .iba-off-cmd:has(input:focus){background:rgba(10,19,27,.72)}
#iba-office .iba-off-cmd .iba-real-restore{display:none}
#iba-office.iba-real.iba-real-fold .iba-off-cmd .iba-real-restore{display:block;background:rgba(10,19,27,.7);color:#f1f8fa;border-color:rgba(164,218,222,.52)}
#iba-office.iba-real .iba-off-ctrl [data-act="zin"],#iba-office.iba-real .iba-off-ctrl [data-act="zout"]{display:none}
@media (min-width:1001px){#iba-office.iba-real .iba-off-side{top:12px}}
#iba-office.iba-real .iba-off-load{z-index:7}
#iba-office.iba-real[data-theme]{background:#141210}
#iba-office.iba-real[data-theme] .iba-off-top{background:rgba(16,18,22,.88);border-color:rgba(226,196,140,.18)}
#iba-office.iba-real[data-theme] .iba-off-title{color:#efe7da}
#iba-office.iba-real[data-theme] .iba-off-side section,#iba-office.iba-real[data-theme] .iba-off-cabs,#iba-office.iba-real[data-theme] .iba-off-prof,#iba-office.iba-real[data-theme] .iba-off-ask,#iba-office.iba-real[data-theme] .iba-off-card,#iba-office.iba-real[data-theme] .iba-off-btrow,#iba-office.iba-real[data-theme] .iba-off-me{background:rgba(255,255,255,.05);border-color:rgba(226,196,140,.18);color:#efe7da}
#iba-office.iba-real[data-theme] .iba-off-me{border-color:#a9823f}
#iba-office.iba-real[data-theme] .iba-off-side,#iba-office.iba-real[data-theme] .iba-off-side h3,#iba-office.iba-real[data-theme] .iba-off-side h4,#iba-office.iba-real[data-theme] .iba-off-nm b,#iba-office.iba-real[data-theme] .iba-off-ask p,#iba-office.iba-real[data-theme] .iba-off-cabs summary,#iba-office.iba-real[data-theme] .iba-off-team b,#iba-office.iba-real[data-theme] .iba-off-feed b,#iba-office.iba-real[data-theme] .iba-off-me h4,#iba-office.iba-real[data-theme] .iba-off-feed{color:#efe7da}
#iba-office.iba-real[data-theme] .iba-off-side p,#iba-office.iba-real[data-theme] .iba-off-side li,#iba-office.iba-real[data-theme] .iba-off-side small{color:#cfc5b4}
#iba-office.iba-real[data-theme] .iba-off-side section,#iba-office.iba-real[data-theme] .iba-off-side details,#iba-office.iba-real[data-theme] .iba-off-card,#iba-office.iba-real[data-theme] .iba-off-me{background:rgba(24,40,49,.66);border-color:rgba(120,202,207,.26)}
#iba-office.iba-real .iba-off-settings summary{color:#a9e7e5}
#iba-office.iba-real .iba-off-bt-tabs{gap:6px}
#iba-office.iba-real .iba-off-bt-tabs button.on{border-color:#76cbca;color:#d7f9f5}
.iba-real-host{position:absolute;inset:0;z-index:2;background:#141210}
#iba-office .iba-real-profile{max-width:min(360px,90vw);border:1px solid #709b9f;border-radius:16px;background:#12212c;color:#eef7f8;padding:18px}
#iba-office .iba-real-profile::backdrop{background:rgba(7,13,20,.58)}
#iba-office .iba-real-chars{width:min(920px,94vw);max-height:92vh;border:1px solid #709b9f;border-radius:16px;background:#12212c;color:#eef7f8;padding:0;overflow:auto;font:14px/1.4 Inter,Segoe UI,sans-serif}
#iba-office .iba-real-chars::backdrop{background:rgba(7,13,20,.58)}
#iba-office .iba-real-chars .ch-box{display:grid;grid-template-columns:280px 1fr}
#iba-office .iba-real-chars .ch-prev{background:#1a2d3a;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:14px;gap:8px;position:sticky;top:0;align-self:start;min-height:420px}
#iba-office .iba-real-chars .ch-prev img{width:260px;height:360px;display:block}
#iba-office .iba-real-chars .ch-prev img[hidden],#iba-office .iba-real-chars [hidden]{display:none!important}
#iba-office .iba-real-chars .ch-wait{color:#a9c3c7}
#iba-office .iba-real-chars .ch-own-note{margin:0;font-size:12.5px;color:#e8d3a0;text-align:center}
#iba-office .iba-real-chars .ch-side{padding:16px 18px;display:flex;flex-direction:column;gap:12px;min-width:0}
#iba-office .iba-real-chars h3{margin:0;font-size:18px}
#iba-office .iba-real-chars .ch-row{display:flex;flex-direction:column;gap:6px}
#iba-office .iba-real-chars .ch-row>span{font-size:12px;color:#a9c3c7;text-transform:uppercase;letter-spacing:.06em}
#iba-office .iba-real-chars .ch-row small{text-transform:none;letter-spacing:0}
#iba-office .iba-real-chars select{background:#203440;color:#eef7f8;padding:6px 8px;border:1px solid #709b9f;border-radius:8px;font:inherit}
#iba-office .iba-real-chars .ch-h{font-size:12px;color:#d7b36d;margin:4px 0}
#iba-office .iba-real-chars .ch-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:6px}
#iba-office .iba-real-chars .ch-look{position:relative;background:#1b2f3b;border:1px solid #2f4a57;border-radius:10px;padding:4px;color:#dce9eb;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:2px;font:inherit;font-size:11.5px;line-height:1.2}
#iba-office .iba-real-chars .ch-look img{width:60px;height:80px;border-radius:6px;object-fit:cover;background:#000}
#iba-office .iba-real-chars .ch-look[aria-pressed="true"]{border-color:#d7b36d;box-shadow:0 0 0 2px #d7b36d inset}
#iba-office .iba-real-chars .ch-look:disabled{opacity:.45;cursor:not-allowed}
#iba-office .iba-real-chars .ch-lock{position:absolute;top:6px;left:6px;right:6px;background:rgba(18,33,44,.85);color:#e8d3a0;font-size:10px;border-radius:4px;padding:1px 2px}
#iba-office .iba-real-chars .ch-sws{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#iba-office .iba-real-chars .ch-sw{width:28px;height:28px;border-radius:50%;border:1px solid rgba(255,255,255,.35);cursor:pointer;padding:0}
#iba-office .iba-real-chars .ch-sw.ch-orig{width:auto;border-radius:999px;padding:0 10px;background:#203440;color:#eef7f8;font:inherit;font-size:12px}
#iba-office .iba-real-chars .ch-sw[aria-pressed="true"]{outline:3px solid #d7b36d;outline-offset:2px}
#iba-office .iba-real-chars .ch-sw.own{box-shadow:0 0 0 2px #fff3 inset,0 0 10px #c9a24a}
#iba-office .iba-real-chars .ch-gold{display:inline-flex;gap:6px;padding-left:6px;border-left:1px solid #2f4a57}
#iba-office .iba-real-chars .ch-msg{margin:0;font-size:13px;color:#a9c3c7;min-height:1.2em}
#iba-office .iba-real-chars .ch-foot{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
#iba-office .iba-real-chars .ch-foot button{border-radius:8px;padding:8px 14px;font:inherit;font-weight:600;cursor:pointer;border:1px solid #2f4a57;background:#203440;color:#eef7f8}
#iba-office .iba-real-chars .ch-foot .ch-save{background:#d7b36d;color:#1b140a;border-color:#d7b36d}
@media (max-width:720px){#iba-office .iba-real-chars .ch-box{grid-template-columns:1fr}#iba-office .iba-real-chars .ch-prev{position:static;min-height:0}#iba-office .iba-real-chars .ch-prev img{width:180px;height:250px}}
.iba-real-labels .tag.owner{background:linear-gradient(135deg,#f3dc9a,#c9a24a 55%,#8c6a1e);color:#1b140a;box-shadow:0 0 12px rgba(201,162,74,.75)}.iba-real-labels .tag.owner i{background:#fff6d6}
#iba-office .iba-real-profile img{display:block;margin:0 auto 10px}
#iba-office .iba-real-profile img[hidden]{display:none}
#iba-office .iba-real-profile select{background:#203440;color:#eef7f8;padding:5px;border:1px solid #709b9f;border-radius:6px}
#iba-office .iba-real-profile label{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:8px 0}
.iba-real-host>canvas{display:block;width:100%;height:100%;touch-action:none;outline:none}
#iba-office.iba-real .iba-real-host>canvas:not(.iba-real-following){cursor:grab !important}
#iba-office.iba-real .iba-real-host>canvas.iba-real-floor-hover:not([data-camera-gesture]){cursor:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 26 26'%3E%3Cg fill='%23ffe09e' stroke='%23131c25' stroke-width='1.3'%3E%3Cellipse cx='8' cy='15' rx='3' ry='5' transform='rotate(-18 8 15)'/%3E%3Cellipse cx='6' cy='8' rx='2.5' ry='2.5'/%3E%3Cellipse cx='18' cy='16' rx='3' ry='5' transform='rotate(17 18 16)'/%3E%3Cellipse cx='20' cy='8' rx='2.5' ry='2.5'/%3E%3C/g%3E%3C/svg%3E") 13 13, crosshair !important}
#iba-office .iba-real-floor-marker{position:absolute;z-index:4;transform:translate(-50%,10px);pointer-events:none;white-space:nowrap;padding:5px 9px;border-radius:9px;background:#101d27;color:#ffe09e;border:1px solid #ffe09e;font:700 12px Inter,sans-serif}
#iba-office .iba-real-floor-marker[hidden]{display:none}
#iba-office.iba-real .iba-real-host>canvas.iba-real-walking-look{cursor:move !important}
#iba-office.iba-real .iba-real-host>canvas.iba-real-walking-pan{cursor:grabbing !important}
#iba-office.iba-real .iba-real-host>canvas:not(.iba-real-following)[data-camera-gesture="pan"]{cursor:grabbing !important}
#iba-office.iba-real .iba-real-host>canvas:not(.iba-real-following)[data-camera-gesture="zoom"]{cursor:ns-resize !important}
#iba-office.iba-real .iba-real-host>canvas:not(.iba-real-following)[data-camera-gesture="zoom-in"]{cursor:zoom-in !important}
#iba-office.iba-real .iba-real-host>canvas:not(.iba-real-following)[data-camera-gesture="zoom-out"]{cursor:zoom-out !important}
#iba-office.iba-real .iba-real-host>canvas:not(.iba-real-following)[data-camera-gesture="rotate"]{cursor:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath d='M19 8a8 8 0 1 0 1 7M19 3v5h-5' fill='none' stroke='%23131c25' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'/%3E%3Cpath d='M19 8a8 8 0 1 0 1 7M19 3v5h-5' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") 12 12, move !important}
.iba-real-labels{position:absolute;inset:0;pointer-events:none;z-index:3;overflow:hidden;font-family:Manrope,Inter,"Segoe UI",system-ui,sans-serif}
.iba-real-labels .lab{position:absolute;transform:translate(-50%,-100%);font:800 10.5px Manrope,Inter,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#f6e7c8;background:rgba(20,16,12,.7);border:1px solid rgba(215,179,109,.45);padding:3px 8px;border-radius:6px;white-space:nowrap}
.iba-real-labels .lab.zone{background:rgba(30,110,120,.88);border-color:rgba(143,233,255,.5)}
#iba-office .iba-real-labels .iba-real-info{pointer-events:auto;cursor:pointer}
#iba-office .iba-real-labels .iba-real-iris-target{position:absolute;transform:translate(-50%,-50%);width:56px;height:56px;border:0;border-radius:50%;background:transparent;pointer-events:auto;cursor:pointer}
#iba-office .iba-real-labels .iba-real-iris-label{color:#ffe2a1;border-color:#bc8139}
#iba-office .iba-real-labels .iba-real-info:focus-visible{outline:2px solid #e9ffff;outline-offset:2px}
.iba-real-labels .tag{position:absolute;transform:translate(-50%,-100%);font:700 11px Manrope,Inter,sans-serif;color:#fff;background:rgba(18,15,12,.66);padding:2px 8px;border-radius:999px;white-space:nowrap}
.iba-real-labels .tag i{display:inline-block;width:6px;height:6px;border-radius:50%;background:#7fc59a;margin-right:5px;vertical-align:1px}
.iba-real-labels .tag.you{background:#d7b36d;color:#1b140a}
.iba-real-labels .tag.bot{background:rgba(14,54,58,.85);border:1px solid rgba(143,233,255,.5)}.iba-real-labels .tag.bot i{background:#8fe9ff}
#iba-office .iba-real-labels .cabn{position:absolute;transform:translate(-50%,-100%);min-width:20px;text-align:center;font:800 11px Inter,sans-serif;color:#fff;background:#D63D49;border:1.5px solid #FF8790;border-radius:10px;padding:1px 6px}
.iba-real-labels .bubl{position:absolute;transform:translate(-50%,-100%);max-width:240px;white-space:normal;font:600 12.5px Inter,sans-serif;color:#16132B;background:#fff;border:1.5px solid #9B5CFF;border-radius:12px;padding:5px 10px;box-shadow:0 2px 8px rgba(0,0,0,.25)}
.iba-real-labels .bubl.pub{border-color:#E0A526}
.iba-real-tod{position:absolute;z-index:4;left:12px;top:12px}
.iba-real-tod summary{list-style:none;display:grid;place-items:center;width:40px;height:40px;font-size:19px;cursor:pointer;background:rgba(12,21,29,.78);border:1px solid rgba(120,202,207,.45);border-radius:11px}
.iba-real-tod summary::-webkit-details-marker{display:none}
.iba-real-tod-menu{position:absolute;top:calc(100% + 6px);left:0;display:grid;min-width:140px;padding:4px;background:#13212a;border:1px solid rgba(120,202,207,.45);border-radius:11px;box-shadow:0 6px 20px rgba(0,0,0,.3)}
#iba-office .iba-real-tod button{display:flex;align-items:center;gap:6px;font:700 12px Manrope,Inter,sans-serif;color:#a3967f;background:none;border:0;border-radius:9px;padding:7px 10px;cursor:pointer;white-space:nowrap}
#iba-office .iba-real-tod button[aria-pressed="true"]{background:#3a2f20;color:#fff1d6}
.iba-real-tod button i{font-style:normal;font-size:14px}
.iba-real-zoom{position:absolute;z-index:4;left:12px;bottom:72px;display:flex;gap:6px}
#iba-office .iba-real-zoom button{width:36px;height:36px;padding:0;display:grid;place-items:center;font:700 17px/1 Inter,sans-serif;color:#efe7da;background:rgba(12,21,29,.76);border:1px solid rgba(120,202,207,.42);border-radius:10px}
#iba-office .iba-real-zoom button[aria-pressed="true"]{border-color:#a9823f;background:#33291c}
#iba-office .iba-real-zoom button.iba-real-camera-mode{width:auto;padding:0 9px;font-size:11px;white-space:nowrap}
#iba-office .iba-real-zoom button:disabled{opacity:.45;cursor:default}
.iba-real-zoom{max-width:calc(100% - 24px);flex-wrap:wrap}
#iba-office .iba-real-zoom .iba-real-side{font-size:13px}
.iba-real-msg{position:absolute;inset:0;z-index:8;display:grid;place-items:center;text-align:center;color:#a3967f;font:600 13px Inter,sans-serif;background:#141210}
.iba-real-msg b{display:block;color:#efe7da;font-size:15px;margin-bottom:6px}.iba-real-msg i{display:block;width:220px;height:3px;background:#2b241c;border-radius:3px;overflow:hidden;margin:14px auto 0}.iba-real-msg i::after{content:"";display:block;height:100%;width:var(--p,0%);background:#d7b36d;transition:width .2s}
@media (max-width:1000px){
  #iba-office.iba-real .iba-off-top{left:8px;right:8px;top:8px;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}
  #iba-office.iba-real .iba-off-ctrl{flex-wrap:nowrap}
  #iba-office.iba-real .iba-off-side{top:auto;left:0;right:0;bottom:0;width:auto;max-height:42%;border-radius:16px 16px 0 0}
  #iba-office .iba-real-host>.iba-real-panel-tab{top:8px;right:8px}
  #iba-office.iba-real .iba-off-cmd{left:8px;right:8px;width:auto;bottom:calc(42% + 8px)}
  .iba-real-tod{left:8px;top:8px}
  .iba-real-zoom{left:8px;bottom:calc(42% + 100px)}
  #iba-office.iba-real.iba-real-fold .iba-off-cmd{bottom:12px;width:auto}
  #iba-office.iba-real.iba-real-tuck:not(.iba-real-fold) .iba-off-cmd{bottom:12px;width:auto}
  #iba-office.iba-real.iba-real-tuck .iba-real-zoom{bottom:104px}
}
@media (prefers-reduced-motion:reduce){#iba-office.iba-real .iba-off-side,#iba-office .iba-real-panel-tab{transition:none}}
@media (prefers-reduced-motion:reduce){.iba-real-msg i::after{transition:none}}
`;

// ---------------------------------------------------------------- p276: Office settings > View (Realistic = old office, Loft = new)
const VIEW_KEY = 'iba-office-view-v1';
function loftWanted() {
  if (window.ibaBasementVisit?.activeGuest()) return true;
  if (isSuper() && !window.ibaTestAs) {
    try {
      const view = localStorage.getItem(VIEW_KEY);
      if (view === 'loft' || view === 'realistic') return view === 'loft';
    } catch (_) {}
  }
  return window.ibaSkillAccess?.officeDefaultView?.() === 'loft';
}
// the loft's rooms (world metres, x -15..15, z -10..10; lv 1 = upstairs). ids match the app rooms through LOFT_ROOMMAP.
function loftRooms(raw = false) {
  const R = (id, name, x0, z0, x1, z1, lv = 0, extra = {}) => Object.assign({ id, name, x0, z0, x1, z1, lv, type: 'loft', wall: 'glass' }, extra);
  const list = [
    R('acc', 'Accounts', -15, -10, -10, -6), R('spare', 'Designer / Architect', -15, -6, -10, -3.5), R('hr', 'HR', -15, -3.5, -10, 1.5),
    R('it', 'IT room', -15, 1.5, -10, 3.6), R('qs', 'QS', -15, 3.6, -10, 10),
    R('proc', 'Procurement', -8, -10, -3, -3.5), R('board', 'Meeting room', -3, -10, 4, -3.5), R('pantry', 'Pantry', 4, -10, 7.5, -3.5),
    R('men', 'Toilets', 7.5, -10, 10, -3.5), R('irwin', 'IRWIN', 10, -10, 15, -3.5),
    R('bots', 'Bot cubicles', -1.85, -.4, 1.95, 3.6, 0, { sz: 4.3 }), R('site', 'Site DC', 1.95, -.4, 3.85, 3.6, 0, { sz: 4.3 }), R('draft', 'Draftsman', 3.85, -.4, 7.65, 3.6, 0, { sz: 4.3 }),
    R('wh', 'Warehouse', 9.2, 5.1, 13.2, 8.7, 0, { sx: 10.15 }), R('log', 'Logistics', 9.2, 3.3, 13.2, 5.1, 0, { sx: 10.15 }), R('dc', 'Document Control', 9.2, -.3, 13.2, 3.3, 0, { sx: 10.15 }),
    R('print', 'Print & Paper', 9.2, -2.1, 13.2, -.3, 0, { hide: true }),
    R('rec', 'Reception', -5, 6, -1, 10, 0, { sz: 8.7 }), R('lounge', 'Breakout', .5, 5.5, 8, 10),
    R('coo', 'COO', -15, -10, -9.5, -5, 1), R('md', 'Managing Director', -15, -5, -9.5, 10, 1),
    R('lobby', 'Executive lobby', -9.5, -10, -3.5, -3.5, 1, { hide: true }), R('meet2', 'Exclusive meeting', -3.5, -10, 2.5, -5.4, 1),
    R('fin', 'Finance Manager', 2.5, -10, 6.667, -5.4, 1), R('pd', 'Project Manager', 6.667, -10, 10.833, -5.4, 1), R('mep', 'MEP Manager', 10.833, -10, 15, -5.4, 1),
    R('hall', 'Office', -15, -10, 15, 10, 0, { hide: true, sx: -1.5, sz: 4.6 }),
  ];
  return raw ? list : loftApplySwaps(list);
}
// p401 (martin): exchange two offices of the same size on the same floor (e.g. Finance <-> MEP) from Office setup.
// The rooms trade places: name plate, desk label, carpet and the people move with the room name.
const LOFT_SWAP_KEYS = ['x0', 'z0', 'x1', 'z1', 'sx', 'sz'];
const LOFT_SWAP_ROOMS = ['fin', 'pd', 'mep']; // same size and same furniture (manager offices upstairs)
function loftSameSize(a, b) { return LOFT_SWAP_ROOMS.includes(a.id) && LOFT_SWAP_ROOMS.includes(b.id) && a.id !== b.id && !a.hide && !b.hide && (a.lv || 0) === (b.lv || 0) && Math.abs((a.x1 - a.x0) - (b.x1 - b.x0)) < .3 && Math.abs((a.z1 - a.z0) - (b.z1 - b.z0)) < .3; }
function loftApplySwaps(list) {
  let pairs = []; try { pairs = window.ibaOfficeRoomSwaps?.() || []; } catch (_) {}
  for (const pair of Array.isArray(pairs) ? pairs : []) {
    const a = list.find((r) => r.id === pair?.[0]), b = list.find((r) => r.id === pair?.[1]);
    if (!a || !b || !loftSameSize(a, b)) continue;
    for (const k of LOFT_SWAP_KEYS) { const t = a[k]; a[k] = b[k]; b[k] = t; if (a[k] === undefined) delete a[k]; if (b[k] === undefined) delete b[k]; }
  }
  return list;
}
function loftSwappableRooms() { const list = loftRooms(true); return list.filter((r) => list.some((q) => loftSameSize(r, q))).map((r) => ({ id: r.id, name: r.name, lv: r.lv || 0 })); }
let api = null, loading = null, failed = false, host = null, shown = false, msg = null;
const rootEl = () => document.getElementById('iba-office');
const stageEl = () => document.querySelector('#iba-office .iba-off-stage');
function isSuper() { try { return !!(window.imIsCurrentUserSuperAdmin && window.imIsCurrentUserSuperAdmin()); } catch (_) { return false; } }
function enabled() { try { if (localStorage.getItem('iba-office-real-v1') === 'off') return false; } catch (_) {} return !failed; } // p536 (martin): everyone who gets into the office gets the realistic one (HR signed in before Page access had loaded and got the old polygon people)
function building() { const s = stageEl(); return !!(s && s.classList.contains('iba-off-building')); }
function setShown(on) {
  if (on === shown) return; shown = on; const r = rootEl(); if (r) r.classList.toggle('iba-real', on); if (host) host.hidden = !on;
  const panel = r?.querySelector('.iba-off-side');
  if (panel) panel.inert = on && r.classList.contains('iba-real-tuck');
  if (!on) api?.closeRealBuild(true);
  if (!on) { try { window.dispatchEvent(new Event('resize')); } catch (_) {} } else if (api) setTimeout(() => api.resize(), 0);
}
function say(html, p) { if (!host) return; if (!msg) { msg = document.createElement('div'); msg.className = 'iba-real-msg'; host.appendChild(msg); } msg.innerHTML = html; if (p != null) msg.style.setProperty('--p', Math.round(p * 100) + '%'); }
function begin(state) {
  if (loading || failed || !enabled()) return; const st = stageEl(); if (!st) return;
  if (!document.getElementById('iba-real-css')) { const s = document.createElement('style'); s.id = 'iba-real-css'; s.textContent = CSS; document.head.appendChild(s); }
  host = document.createElement('div'); host.className = 'iba-real-host'; st.appendChild(host); setShown(true);
  if (location.protocol === 'file:' && /\/HR-local-preview\/invoice\//i.test(location.pathname)) {
    failed = true;
    say('<b>Open the local HTTP preview to load AI Office</b><p>Chrome blocks the 3D models when this page opens directly from disk.</p><a href="http://127.0.0.1:8442/invoice/">Open local preview</a>');
    return;
  }
  say('<b>Opening the office…</b>Loading the building and the people (first time only)<i></i>', .05);
  loading = createScene().then((a) => { api = a; return a.start(host, state, (p) => say('<b>Opening the office…</b>Loading the building and the people (first time only)<i></i>', .1 + p * .85)); })
    .then(() => { if (msg) { msg.remove(); msg = null; } addSwitches(); window.ibaOfficeRefreshProfile?.(); })
    .catch(showRealOfficeFailure);
}
function addSwitches() {
  const z = host.querySelector('.iba-real-zoom'); if (!z) return;
  const office = rootEl(), panel = office?.querySelector('.iba-off-side');
  const header = panel?.querySelector('.iba-off-bt-tabs');
  if (panel && header) {
    panel.id = 'iba-office-side-panel';
    const tab = document.createElement('button');
    tab.type = 'button'; tab.className = 'iba-real-panel-tab';
    tab.innerHTML = '<i class="fa-solid fa-thumbtack" aria-hidden="true"></i>';
    tab.setAttribute('aria-controls', panel.id);
    const syncTab = () => {
      const tucked = office.classList.contains('iba-real-tuck');
      panel.inert = tucked;
      tab.title = tucked ? 'Show and pin the side panel' : 'Unpin and tuck the side panel away';
      tab.setAttribute('aria-label', tab.title);
      tab.setAttribute('aria-expanded', String(!tucked));
      const holder = tucked ? host : header;
      if (tab.parentNode !== holder) holder.appendChild(tab);
    };
    tab.addEventListener('click', () => { office.classList.toggle('iba-real-tuck'); syncTab(); tab.focus({ preventScroll: true }); });
    syncTab();
  }
  const exit = document.createElement('button'); exit.type = 'button'; exit.textContent = '×'; exit.title = 'Close office'; exit.setAttribute('aria-label', 'Close office');
  exit.addEventListener('click', () => rootEl()?.querySelector('[data-act="close"]')?.click()); z.appendChild(exit);
  const side = document.createElement('button'); side.type = 'button'; side.className = 'iba-real-side'; side.textContent = '⛶'; side.title = 'Immersive view'; side.setAttribute('aria-label', 'Hide Office controls for immersive view');
  const command = rootEl()?.querySelector('.iba-off-cmd');
  if (!command) return;
  command.querySelector('.iba-real-restore')?.remove();
  const restore = document.createElement('button'); restore.type = 'button'; restore.className = 'iba-real-restore'; restore.textContent = '☰'; restore.title = 'Restore Office controls'; restore.setAttribute('aria-label', restore.title);
  side.addEventListener('click', () => { rootEl()?.classList.add('iba-real-fold'); restore.focus(); });
  restore.addEventListener('click', () => { rootEl()?.classList.remove('iba-real-fold'); side.focus(); });
  z.appendChild(side); command.appendChild(restore);
}
function showRealOfficeFailure(error) {
  failed = true;
  console.error('IBA Office could not load the Realistic view', error);
  const detail = String(error?.message || error || '').slice(0, 240);
  say(`<b>Realistic Office could not load</b>${detail ? `<div style="padding:8px 0;overflow-wrap:anywhere">${esc(detail)}</div>` : ''}<button type="button" data-retry-office>Retry</button>`);
  msg?.querySelector('[data-retry-office]')?.addEventListener('click', () => window.ibaOfficeReal?.on());
}
const oldInit = window.ibaOffice3DInit, oldFrame = window.ibaOffice3DFrame;
window.ibaOffice3DInit = function (state) {
  if (off()) { oldInit?.(state); return; }
  window.ibaOffice3DActive = true;
  if (api && api.loft !== loftWanted()) restart();
  else begin(state);
};
window.ibaOffice3DFrame = function (t, state) {
  if (off() || building()) {
    oldInit?.(state);
    setShown(false);
    oldFrame?.(t, state);
    return;
  }
  if (!host && !failed) begin(state);
  setShown(!!host);
  if (failed || !api || loading_pending()) return;
  try { api.frame(t, state); } catch (error) { showRealOfficeFailure(error); }
};
function off() { return false; } // p276: Classic view removed (the old key is cleared below)
try { localStorage.removeItem('iba-office-real-v1'); } catch (_) {}
// p276: switch Realistic <-> Loft without reloading the page: drop the scene and build the other one
function restart() { try { api?.dispose?.(); } catch (_) {} host?.remove(); host = null; msg = null; shown = false; api = null; loading = null; ready = false; failed = false; const r = rootEl(); r?.classList.remove('iba-real'); r?.querySelectorAll('.iba-real-panel-tab').forEach((t) => t.remove()); const s = window.ibaOffice3DState && window.ibaOffice3DState(); if (s) begin(s); }
let ready = false; function loading_pending() { return !ready; }
const _begin = begin; begin = function (s) { _begin(s); if (loading && !loading.__r) { loading.__r = 1; loading.then(() => { ready = true; deptApply(); }); } };
let deptWant = null; // Apply the requested opening view once the scene is ready.
function deptApply() {
  if (!api?.deptFocus) return;
  try {
    const view = deptWant;
    if (view?.unclipped && !view.locked) {
      if (api.deptFocusOn()) api.deptFocus(null);
      api.goView((view.id && api.roomOf(view.id)) || 'all');
    } else if (view) api.deptFocus(view.id, view.locked);
    else if (api.deptFocusOn()) api.deptFocus(null);
  } catch (e) { console.warn('My department view', e); }
}
window.ibaOfficeReal = { focusDept(id, locked, { unclipped = false } = {}) { deptWant = id || unclipped ? { id, locked: !!locked, unclipped } : null; if (ready) deptApply(); }, deptOn: () => api?.deptFocusOn?.() || null, miniMap: () => (ready && api?.miniMap ? api.miniMap() : null), // p448
 roomOf: (id) => (api?.roomOf ? api.roomOf(id) : null),
 visit() { restart(); }, swappable: () => loftSwappableRooms(), isLoft: () => !!api?.loft, on() { try { localStorage.removeItem('iba-office-real-v1'); } catch (_) {} if (failed) { host?.remove(); host = null; msg = null; shown = false; api = null; loading = null; ready = false; failed = false; } const s = window.ibaOffice3DState && window.ibaOffice3DState(); if (s && !api) begin(s); }, off() { try { localStorage.setItem('iba-office-real-v1', 'off'); } catch (_) {} setShown(false); }, api: () => api, profilePortrait: () => api?.profilePortrait(), profileBust: () => api?.profileBust?.() || '', editProfile: (who) => { if (shown) api?.editProfile(who); }, view: () => (loftWanted() ? 'loft' : 'realistic'), setView(v) { if (!isSuper()) return; try { localStorage.removeItem('iba-office-real-v1'); localStorage.setItem(VIEW_KEY, v === 'loft' ? 'loft' : 'realistic'); } catch (_) {} restart(); }, quality: () => api?.quality(), setQuality(mode) { if (isSuper()) api?.setQuality(mode); } };
})();
