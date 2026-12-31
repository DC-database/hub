/* Home Karaoke: animated 3D cartoon worlds, drawn live (no video, no internet needed).
   Each world is a function that fills a scene and returns a function called every frame. */
import * as THREE from "three";

const { sin, cos, PI, random, floor, abs, max, min } = Math;
const rnd = (a, b) => a + random() * (b - a);
const pick = (a) => a[floor(random() * a.length)];

// ---------- Cartoon materials: flat colour in three steps of light ----------
const steps = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
steps.minFilter = steps.magFilter = THREE.NearestFilter; steps.needsUpdate = true;
let mats = new Map();
function toon(color, o) {
  const k = color + JSON.stringify(o || {});
  if (!mats.has(k)) mats.set(k, new THREE.MeshToonMaterial(Object.assign({ color, gradientMap: steps }, o)));
  return mats.get(k);
}
function glow(color, o) {
  const k = "g" + color + JSON.stringify(o || {});
  if (!mats.has(k)) mats.set(k, new THREE.MeshBasicMaterial(Object.assign({ color }, o)));
  return mats.get(k);
}
const INK = 0x2a1a3a;
let inkMat = null;
// Dark cartoon outline: the same shape, slightly bigger, inside out.
function ink(mesh, w = 0.05) {
  if (!inkMat) inkMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  mesh.geometry.computeBoundingSphere();
  const r = mesh.geometry.boundingSphere.radius || 1;
  const o = new THREE.Mesh(mesh.geometry, inkMat);
  o.scale.setScalar(1 + w / r);
  mesh.add(o);
  return mesh;
}

// ---------- Small building blocks ----------
const G = {
  ball: (r, d = 20) => new THREE.SphereGeometry(r, d, floor(d * 0.7)),
  box: (x, y, z) => new THREE.BoxGeometry(x, y, z),
  tube: (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n),
  cone: (r, h, n = 16) => new THREE.ConeGeometry(r, h, n),
  ring: (r, t) => new THREE.TorusGeometry(r, t, 10, 28)
};
function add(parent, geo, mat, x = 0, y = 0, z = 0, outline) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (outline) ink(m, outline);
  parent.add(m);
  return m;
}
const group = (parent, x = 0, y = 0, z = 0, s = 1) => { const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); parent.add(g); return g; };

function sky(scene, top, bottom, mid) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { a: { value: new THREE.Color(top) }, b: { value: new THREE.Color(bottom) }, m: { value: new THREE.Color(mid || bottom) } },
    vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: "varying vec3 p; uniform vec3 a,b,m; void main(){ float h = normalize(p).y; vec3 c = h < .18 ? mix(b,m,smoothstep(-.05,.18,h)) : mix(m,a,smoothstep(.18,.6,h)); gl_FragColor = vec4(c,1.); \n#include <colorspace_fragment>\n }"
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 16), mat);
  scene.add(s);
  scene.fog = new THREE.Fog(bottom, 45, 150);
}
function lights(scene, skyCol, groundCol, sunCol, power = 2.4, dir = [6, 12, 10]) {
  scene.add(new THREE.HemisphereLight(skyCol, groundCol, 1.5));
  const s = new THREE.DirectionalLight(sunCol, power);
  s.position.set(...dir);
  scene.add(s);
}
function many(scene, geo, mat, n, place) {
  const im = new THREE.InstancedMesh(geo, mat, n), d = new THREE.Object3D();
  for (let i = 0; i < n; i++) { d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1); place(d, i); d.updateMatrix(); im.setMatrixAt(i, d.matrix); }
  im.frustumCulled = false;
  scene.add(im);
  return im;
}
function dots(scene, n, color, size, place, opts) {
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set(place(i), i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial(Object.assign({ color, size, map: softDot(), transparent: true, depthWrite: false, fog: false }, opts)));
  p.frustumCulled = false;
  scene.add(p);
  return p;
}
let dotTex = null;
function softDot() {
  if (dotTex) return dotTex;
  const c = document.createElement("canvas"); c.width = c.height = 32;
  const x = c.getContext("2d"), g = x.createRadialGradient(16, 16, 2, 16, 16, 15);
  g.addColorStop(0, "#fff"); g.addColorStop(0.55, "#fff"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  return (dotTex = new THREE.CanvasTexture(c));
}
function cloud(parent, x, y, z, s, color = 0xffffff) {
  const g = group(parent, x, y, z, s), m = toon(color, { fog: false });
  [[0, 0, 1.3], [1.4, -0.2, 1], [-1.4, -0.2, 1], [0.7, 0.7, 0.9], [-0.6, 0.6, 0.8], [2.4, -0.45, 0.6], [-2.3, -0.45, 0.6]].forEach(([a, b, r]) => add(g, G.ball(r, 14), m, a, b, 0));
  return g;
}
function face(g, y, z, s = 1, blush = 0xff8fa8) {
  for (const k of [-1, 1]) {
    add(g, G.ball(0.13 * s, 12), glow(0x22162e), k * 0.32 * s, y, z);
    add(g, G.ball(0.045 * s, 8), glow(0xffffff), k * 0.32 * s + 0.04 * s, y + 0.06 * s, z + 0.11 * s);
    add(g, G.ball(0.11 * s, 10), glow(blush), k * 0.55 * s, y - 0.2 * s, z - 0.1 * s).scale.z = 0.4;
  }
  // Singing mouth: opens with the microphone.
  const m = add(g, G.ball(0.15 * s, 12), glow(0x8c1f3c), 0, y - 0.27 * s, z + 0.01);
  m.scale.z = 0.4;
  return m;
}

let fadeTex = null;
function fadeUp() {
  if (fadeTex) return fadeTex;
  const c = document.createElement("canvas"); c.width = 4; c.height = 64;
  const x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, "#000"); g.addColorStop(0.7, "#fff"); g.addColorStop(1, "#000");
  x.fillStyle = g; x.fillRect(0, 0, 4, 64);
  return (fadeTex = new THREE.CanvasTexture(c));
}
// A round cartoon animal that dances. kind: bear, bunny, cat, penguin, frog, chick
function critter(parent, kind, color, x, z, s = 1, y = 0) {
  const root = group(parent, x, y, z, s), g = group(root), c = toon(color), belly = toon(kind === "penguin" ? 0xffffff : 0xfff0dc);
  const body = add(g, G.ball(0.95), c, 0, 1.0, 0, 0.05); body.scale.set(1, 1.05, 0.9);
  const tum = add(g, G.ball(0.68), belly, 0, 0.92, 0.36); tum.scale.set(1, 1.1, 0.8);
  const head = group(g, 0, 2.35, 0);
  add(head, G.ball(0.92), c, 0, 0, 0, 0.05);
  if (kind === "bear") for (const k of [-1, 1]) { add(head, G.ball(0.32, 12), c, k * 0.66, 0.72, 0, 0.05); add(head, G.ball(0.18, 10), belly, k * 0.66, 0.72, 0.2); }
  if (kind === "bunny") for (const k of [-1, 1]) { const e = add(head, G.ball(0.26, 12), c, k * 0.36, 1.35, 0, 0.05); e.scale.y = 2.8; e.rotation.z = -k * 0.14; const i = add(head, G.ball(0.13, 10), toon(0xffa9bd), k * 0.36, 1.35, 0.2); i.scale.y = 3.4; i.rotation.z = -k * 0.14; }
  if (kind === "cat") for (const k of [-1, 1]) { const e = add(head, G.cone(0.34, 0.65, 4), c, k * 0.55, 0.88, 0, 0.05); e.rotation.z = -k * 0.35; }
  if (kind === "frog") for (const k of [-1, 1]) add(head, G.ball(0.32, 12), c, k * 0.45, 0.78, 0.2, 0.05);
  if (kind === "penguin" || kind === "chick") { const b = add(head, G.cone(0.2, 0.42, 10), toon(0xffa02e), 0, -0.02, 1.0); b.rotation.x = PI / 2; }
  if (kind === "penguin") { const f = add(head, G.ball(0.72), belly, 0, -0.08, 0.3); f.scale.set(1, 0.9, 0.9); }
  if (kind === "bear" || kind === "cat") { const n = add(head, G.ball(0.34, 12), belly, 0, -0.18, 0.72); n.scale.set(1.1, 0.8, 0.7); add(head, G.ball(0.1, 8), glow(0x3a2030), 0, -0.02, 0.98); }
  const mouth = face(head, 0.12, kind === "penguin" ? 0.96 : 0.86, 1);
  if (kind === "bear" || kind === "cat" || kind === "penguin" || kind === "chick") mouth.position.set(0, -0.36, 0.93);
  const arms = [-1, 1].map((k) => { const p = group(g, k * 0.85, 1.45, 0.05); const a = add(p, G.ball(0.26, 12), c, k * 0.38, 0, 0.05, 0.05); a.scale.set(1.9, 0.95, 0.95); return p; });
  const feet = [-1, 1].map((k) => { const f = add(root, G.ball(0.34, 12), kind === "penguin" || kind === "chick" ? toon(0xffa02e) : c, k * 0.45, 0.18, 0.3, 0.05); f.scale.set(1, 0.6, 1.4); return f; });
  const shade = add(root, new THREE.CircleGeometry(1.15, 24), glow(0x000000, { transparent: true, opacity: 0.22, depthWrite: false }), 0, 0.03, 0); shade.rotation.x = -PI / 2;
  const off = rnd(0, 0.5), style = floor(rnd(0, 3));
  return {
    root, head, arms,
    dance(t, lv) {
      const b = t * 4 + off, hop = abs(sin(b)) * (0.18 + lv * 0.7);
      g.position.y = hop; g.scale.set(1 + (0.1 - hop * 0.12), 1 - (0.08 - hop * 0.14), 1 + (0.1 - hop * 0.12));
      g.rotation.z = sin(b) * 0.1; g.rotation.y = style === 1 ? sin(b * 0.5) * 0.5 : sin(b * 0.5) * 0.18;
      head.rotation.z = sin(b + 0.6) * 0.14;
      arms.forEach((a, i) => { const k = i ? 1 : -1; a.rotation.z = k * (style === 0 ? 0.9 + sin(b * 2) * 0.35 : style === 1 ? sin(b + i * PI) * 0.9 : 0.35 + abs(sin(b)) * 1.0); });
      feet.forEach((f, i) => { f.position.y = 0.18 + max(0, sin(b + i * PI)) * 0.15; });
      const o = 0.35 + lv * 1.6 + abs(sin(b * 2)) * 0.25; mouth.scale.set(0.9 + lv * 0.4, min(1.6, o), 0.4);
    }
  };
}
// The front row along the bottom of the picture.
function crowd(scene, list, y = 0, z = 8.8) {
  const n = list.length;
  const cs = list.map(([k, c], i) => critter(scene, k, c, (i - (n - 1) / 2) * (16.6 / (n - 1)), z + (i % 2) * 0.4, 0.56, y));
  return (t, lv) => cs.forEach((c) => c.dance(t, lv));
}
function palm(parent, x, z, s, lean, y = 0) {
  const g = group(parent, x, y, z, s), tr = toon(0xb9824f);
  let px = 0, py = 0;
  for (let i = 0; i < 9; i++) { const m = add(g, G.tube(0.3 - i * 0.012, 0.38 - i * 0.012, 0.95, 10), tr, px, py + 0.45, 0, 0.04); m.rotation.z = -lean * i * 0.05; px += lean * i * 0.055; py += 0.84; }
  const top = group(g, px, py, 0), leaf = toon(0x35c46a, { side: THREE.DoubleSide }), leaf2 = toon(0x249a55, { side: THREE.DoubleSide });
  for (let i = 0; i < 9; i++) {
    const L = new THREE.PlaneGeometry(3.6, 0.95, 8, 2), p = L.attributes.position;
    for (let j = 0; j < p.count; j++) { const u = (p.getX(j) + 1.8) / 3.6, v = p.getY(j); p.setXYZ(j, u * 3.4, 0.9 * sin(u * 2.2) - u * u * 2.1 - abs(v) * 0.5, v * sin(min(1, u * 1.15 + 0.12) * PI) * 1.35); }
    L.computeVertexNormals();
    const m = add(top, L, i % 2 ? leaf : leaf2); m.rotation.y = (i / 9) * PI * 2;
  }
  for (let i = 0; i < 3; i++) add(top, G.ball(0.3, 12), toon(0x8a5a33), cos(i * 2.1) * 0.35, -0.2, sin(i * 2.1) * 0.35, 0.04);
  return (t) => { top.rotation.z = sin(t * 1.1 + x) * 0.07; top.rotation.x = sin(t * 0.8 + x) * 0.05; };
}
function tree(parent, x, z, s, color = 0x46c266, y = 0) {
  const g = group(parent, x, y, z, s);
  add(g, G.tube(0.25, 0.38, 1.8, 10), toon(0x9a6640), 0, 0.9, 0, 0.05);
  const top = group(g, 0, 2.6, 0);
  [[0, 0.3, 0, 1.3], [0.9, -0.2, 0.1, 0.9], [-0.9, -0.2, 0.1, 0.9], [0, -0.2, 0.8, 0.8]].forEach(([a, b, c, r]) => add(top, G.ball(r, 14), toon(color), a, b, c, 0.05));
  return (t) => { top.rotation.z = sin(t * 1.3 + x) * 0.05; };
}
function pine(parent, x, z, s, color, snow, y = 0) {
  const g = group(parent, x, y, z, s);
  add(g, G.tube(0.25, 0.35, 1, 8), toon(0x7a4c30), 0, 0.5, 0);
  [[1.7, 2.1, 1.7], [1.35, 1.8, 2.9], [0.95, 1.5, 4.0]].forEach(([r, h, yy]) => { add(g, G.cone(r, h, 12), toon(color), 0, yy, 0, 0.05); if (snow) add(g, G.cone(r * 0.62, h * 0.55, 12), toon(0xffffff), 0, yy + h * 0.26, 0); });
}
function hills(scene, color, z, y, n, r, spread = 90) {
  for (let i = 0; i < n; i++) { const m = add(scene, G.ball(1, 28), toon(color), -spread / 2 + (i + 0.5) * (spread / n) + rnd(-3, 3), y, z + rnd(-3, 3)); m.scale.set(r * rnd(1.1, 1.6), r * rnd(0.6, 1), r * 0.7); }
}
function ground(scene, color, y = 0, size = 260) { const m = add(scene, new THREE.CircleGeometry(size, 40), toon(color), 0, y, 0); m.rotation.x = -PI / 2; return m; }

// ---------- Worlds ----------
const worlds = {
  island: ["Sunny island", (scene) => {
    sky(scene, 0x2f9df4, 0xffe6b8, 0x8fdcff); lights(scene, 0xdff4ff, 0xffdf9e, 0xfff3d0);
    const seaGeo = new THREE.PlaneGeometry(240, 110, 70, 34), sea = add(scene, seaGeo, toon(0x1fb8d8), 0, -0.9, -52); sea.rotation.x = -PI / 2;
    const base = seaGeo.attributes.position.clone();
    const sand = add(scene, G.ball(1, 40), toon(0xffe0a0), 0, -8.2, 8); sand.scale.set(46, 8.2, 14);
    const foam = add(scene, G.ball(1, 40), toon(0xffffff), 0, -8.45, 7.4); foam.scale.set(47, 8.1, 14.6);
    const isl = [[-34, -48, 9], [30, -60, 13], [6, -75, 9]].map(([x, z, r]) => { const m = add(scene, G.ball(1, 20), toon(0x55c878), x, -1, z); m.scale.set(r, r * 0.55, r * 0.6); return m; }); void isl;
    const sun = group(scene, 21, 19, -60); add(sun, G.ball(5, 28), glow(0xffd84a, { fog: false }));
    const rays = group(sun); for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2, m = add(rays, G.cone(0.9, 2.6, 4), glow(0xffb52e, { fog: false }), cos(a) * 7.2, sin(a) * 7.2, 0); m.rotation.z = a - PI / 2; }
    const sm = face(sun, 0.8, 4.7, 3.4, 0xff9a4a);
    const cl = [[-24, 17, -50, 2.4], [-4, 21, -62, 2], [34, 13, -70, 2.6], [-46, 11, -72, 3]].map((c) => cloud(scene, ...c));
    const ps = [palm(scene, -12.5, 2, 1.05, 1, -0.5), palm(scene, -15.5, -1, 0.85, -0.6, -0.7), palm(scene, 13.4, 1, 1.1, -1, -0.5)];
    const boat = group(scene, -30, 0, -26, 1.5);
    const hull = add(boat, G.tube(2.2, 1.4, 1.2, 14), toon(0xff5c6c), 0, 0, 0, 0.06); hull.scale.z = 0.5;
    add(boat, G.tube(0.09, 0.09, 5, 8), toon(0x8a5a33), 0, 2.8, 0);
    const tri = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(2.6, 0), new THREE.Vector2(0, 4)]), sail = new THREE.ShapeGeometry(tri);
    add(boat, sail, toon(0xffffff, { side: THREE.DoubleSide }), 0.15, 1, 0); const s2 = add(boat, sail, toon(0xffd84a, { side: THREE.DoubleSide }), -0.15, 1, 0); s2.scale.set(-0.7, 0.85, 1);
    const dol = [0, 1, 2].map((i) => { const g = group(scene, 0, 0, -16 - i * 4, 1.2), c = toon(0x5a8fe0), b = add(g, G.ball(0.7), c, 0, 0, 0, 0.05); b.scale.set(2, 0.8, 0.8); const f = add(g, G.cone(0.35, 0.9, 6), c, 0, 0.75, 0); f.rotation.z = 0.4; const n = add(g, G.cone(0.25, 0.9, 8), c, 1.6, -0.1, 0); n.rotation.z = -PI / 2; const tl = add(g, G.cone(0.6, 0.8, 4), c, -1.6, 0.1, 0); tl.rotation.z = -PI / 2; tl.scale.z = 1.6; return g; });
    const um = group(scene, 9.6, -0.4, 4.6, 0.9); add(um, G.tube(0.07, 0.07, 4.4, 8), toon(0xffffff), 0, 2.2, 0);
    for (let i = 0; i < 8; i++) { const m = add(um, new THREE.ConeGeometry(2.3, 1.1, 4, 1, true, i * PI / 4, PI / 4), toon(i % 2 ? 0xffffff : 0xff5c9d, { side: THREE.DoubleSide }), 0, 4.4, 0); void m; } um.rotation.z = -0.15;
    const dance = crowd(scene, [["cat", 0xffb347], ["bunny", 0xf7c9d9], ["bear", 0xc98a55], ["frog", 0x6fd35f], ["penguin", 0x3d4f7c], ["chick", 0xffe14d]], 0);
    return (t, lv) => {
      const p = seaGeo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, sin(base.getX(i) * 0.25 + t * 1.2) * 0.35 + cos(base.getY(i) * 0.4 + t) * 0.3); p.needsUpdate = true;
      foam.scale.z = 14.6 + sin(t * 0.9) * 0.45; rays.rotation.z = t * 0.2; sun.scale.setScalar(1 + lv * 0.12); sm.scale.y = 0.6 + lv * 1.4;
      cl.forEach((c, i) => { c.position.x += 0.008 * (i + 1); if (c.position.x > 60) c.position.x = -60; });
      boat.position.x = -34 + ((t * 1.1) % 72); boat.position.y = -0.2 + sin(t * 1.5) * 0.25; boat.rotation.z = sin(t * 1.2) * 0.08;
      dol.forEach((d, i) => { const a = (t * 0.9 + i * 0.7) % 5, side = i % 2 ? 1 : -1; const u = a / 1.8; d.visible = u < 1; d.position.set(side * (10 + u * 7), -1.5 + sin(u * PI) * 5, -16 - i * 4); d.rotation.set(0, side > 0 ? 0 : PI, (0.5 - u) * 2); });
      ps.forEach((f) => f(t)); dance(t, lv);
    };
  }],

  village: ["Happy village", (scene) => {
    sky(scene, 0x4aa8ff, 0xfff0d8, 0xb4e6ff); lights(scene, 0xe6f6ff, 0xa8e08a, 0xfff2cf);
    ground(scene, 0x8ddc62); hills(scene, 0x6fcb5b, -34, -2, 7, 9); hills(scene, 0x57b663, -58, -3, 7, 17, 130);
    const road = add(scene, G.box(5, 0.05, 90), toon(0xf4d9a4), 0, 0.02, -40); road.rotation.y = 0.12;
    const house = (x, z, s, wall, roof, ry) => { const h = group(scene, x, 0, z, s); h.rotation.y = ry; add(h, G.box(4, 3.2, 3.6), toon(wall), 0, 1.6, 0, 0.07); const r = add(h, G.cone(3.5, 2.6, 4), toon(roof), 0, 4.5, 0, 0.07); r.rotation.y = PI / 4; add(h, G.box(1, 1.9, 0.15), toon(0x9a5c38), 0, 0.95, 1.85, 0.04); for (const k of [-1, 1]) { add(h, G.box(0.85, 0.85, 0.12), glow(0xfff3a6), k * 1.3, 2, 1.84); } add(h, G.box(0.6, 1.4, 0.6), toon(0xc56a4a), 1.1, 5, 0, 0.05); return h; };
    house(-13.2, -3, 1.25, 0xffe9c9, 0xff6f61, 0.5); house(-19, -14, 1.3, 0xd9f0ff, 0x5a7de0, 0.4); house(19, -15, 1.4, 0xffd9e6, 0x9b6be0, -0.5); house(9, -24, 1.2, 0xfff4b8, 0xff9a3c, -0.2); house(-7, -27, 1.2, 0xe2ffd8, 0xe0567f, 0.2);
    const smoke = [0, 1, 2, 3].map(() => add(scene, G.ball(0.5, 12), toon(0xffffff)));
    const mill = group(scene, 14, 0, -4, 1.25); add(mill, G.tube(1.1, 1.8, 6.5, 14), toon(0xfff6e6), 0, 3.2, 0, 0.07); add(mill, G.cone(1.5, 1.6, 14), toon(0xff6f61), 0, 7.2, 0, 0.07); add(mill, G.box(1, 1.8, 0.2), toon(0x9a5c38), 0, 0.9, 1.65);
    const bl = group(mill, 0, 5.8, 1.6); add(bl, G.ball(0.35, 12), toon(0x7a4c30)); for (let i = 0; i < 4; i++) { const b = group(bl); b.rotation.z = (i * PI) / 2; add(b, G.box(0.16, 3.6, 0.1), toon(0x9a6640), 0, 1.8, 0); add(b, G.box(0.9, 2.7, 0.06), toon(0xffffff), 0.5, 2.1, 0, 0.03); }
    const bal = [[-20, 13, -30, 0xff5c6c, 0xffe14d], [17, 15, -34, 0x7a6bf0, 0x7af0d0], [-4, 19, -52, 0xff9a3c, 0xffffff]].map(([x, y, z, a, b]) => { const g = group(scene, x, y, z, 1.3); for (let i = 0; i < 10; i++) { const m = add(g, new THREE.SphereGeometry(2.5, 4, 14, (i * PI) / 5, PI / 5), toon(i % 2 ? a : b)); m.scale.y = 1.15; } add(g, G.box(1.1, 0.9, 1.1), toon(0xb9824f), 0, -4.2, 0, 0.05); for (const k of [-1, 1]) { const l = add(g, G.tube(0.03, 0.03, 1.9, 4), toon(0x7a4c30), k * 0.6, -3, 0); l.rotation.z = k * -0.2; } g.userData.y = y; return g; });
    const tr = [[-9.8, -9, 1], [10, -11, 1.1], [-24, -6, 1.4], [25, -8, 1.4], [16, -24, 1.2], [-16, -25, 1.3]].map((a, i) => tree(scene, a[0], a[1], a[2], i % 3 ? 0x3fbf62 : 0xff9ac0));
    const sh = [[-10, 1.5], [11, 2], [-14, 4]].map(([x, z]) => { const g = group(scene, x, 0, z, 0.8); [[0, 0], [0.5, 0.15], [-0.5, 0.15], [0.2, 0.45], [-0.25, 0.45]].forEach(([a, b]) => add(g, G.ball(0.6, 12), toon(0xffffff), a, 1.1 + b, 0)); add(g, G.ball(0.38, 12), toon(0x55465f), 1.05, 1.45, 0.1, 0.03); for (const k of [-0.4, 0.4]) add(g, G.tube(0.09, 0.09, 0.7, 6), toon(0x55465f), k, 0.35, 0); return g; });
    many(scene, G.ball(0.13, 8), toon(0xffffff), 120, (d) => { d.position.set(rnd(-28, 28), 0.18, rnd(-22, 9)); }); many(scene, G.ball(0.13, 8), toon(0xff7fa8), 90, (d) => { d.position.set(rnd(-28, 28), 0.18, rnd(-22, 9)); });
    const cl = [[-30, 20, -60, 2.6], [12, 24, -70, 2.6], [36, 17, -66, 2.2]].map((c) => cloud(scene, ...c));
    const dance = crowd(scene, [["bunny", 0xffffff], ["bear", 0xb9774a], ["chick", 0xffe14d], ["cat", 0x9aa4b8], ["frog", 0x6fd35f], ["bunny", 0xf7b9cf]]);
    return (t, lv) => { bl.rotation.z = -t * (0.8 + lv * 2); bal.forEach((b, i) => { b.position.y = b.userData.y + sin(t * 0.5 + i * 2) * 1.2; b.position.x += sin(t * 0.13 + i) * 0.006; }); sh.forEach((s, i) => { s.position.y = max(0, sin(t * 3 + i * 2)) * 0.35; }); smoke.forEach((s, i) => { const u = (t * 0.25 + i / 4) % 1; s.position.set(-12.4 + u * 2, 7.6 + u * 5, -3.8); s.scale.setScalar(0.5 + u * 1.6); }); tr.forEach((f) => f(t)); cl.forEach((c, i) => { c.position.x += 0.01 + i * 0.003; if (c.position.x > 60) c.position.x = -60; }); dance(t, lv); };
  }],

  fiesta: ["Pinoy fiesta", (scene) => {
    sky(scene, 0x3a4fc4, 0xffb36b, 0xff8fa3); lights(scene, 0xffd6c4, 0xb88a5a, 0xffd9a0, 2.2, [-8, 9, 10]);
    ground(scene, 0x7fc65a); const plaza = add(scene, new THREE.CircleGeometry(15, 36), toon(0xe9c58d), 0, 0.03, 4); plaza.rotation.x = -PI / 2; plaza.scale.x = 1.7;
    const vol = add(scene, new THREE.LatheGeometry([[34, 0], [20, 6], [10, 14], [4.5, 22], [2.2, 27], [0, 26.4]].map((p) => new THREE.Vector2(...p)), 36), toon(0x6d6ab8), 14, -1, -78); void vol;
    const puffs = [0, 1, 2, 3, 4].map(() => add(scene, G.ball(1.6, 12), toon(0xffe3d8, { fog: false })));
    const sun = add(scene, G.ball(6, 28), glow(0xffe08a, { fog: false }), -24, 9, -85); void sun; hills(scene, 0x4fa65c, -46, -2, 8, 8, 120);
    const kubo = (x, z, s, ry) => { const g = group(scene, x, 0, z, s); g.rotation.y = ry; for (const a of [-1.5, 1.5]) for (const b of [-1.2, 1.2]) add(g, G.tube(0.13, 0.13, 1.6, 8), toon(0x8a5a33), a, 0.8, b); add(g, G.box(4, 2.2, 3.2), toon(0xe0b36a), 0, 2.6, 0, 0.06); for (let i = -3; i < 4; i++) add(g, G.box(0.05, 2.2, 0.06), toon(0xb98545), i * 0.55, 2.6, 1.62); const r = add(g, G.cone(3.9, 2.8, 4), toon(0xc48a45), 0, 5, 0, 0.07); r.rotation.y = PI / 4; add(g, G.box(1, 0.9, 0.1), glow(0xffe9a0), -1, 2.8, 1.66); add(g, G.box(0.9, 1.7, 0.1), toon(0x7a4c30), 0.9, 2.35, 1.66); for (let i = 0; i < 4; i++) add(g, G.box(1, 0.1, 0.35), toon(0x9a6640), 0.9, 0.3 + i * 0.35, 3 - i * 0.35); return g; };
    kubo(-13, -3.5, 1.25, 0.45); kubo(17, -13, 1.3, -0.4); kubo(-20, -18, 1.3, 0.3);
    const ps = [palm(scene, -17.5, -2, 1, 0.8), palm(scene, 14.5, 1, 1.05, -1), palm(scene, 21, -9, 1.2, -0.5), palm(scene, -9, -16, 1, 0.5)];
    // Banderitas: strings of little flags.
    const cols = [0xff5c6c, 0xffd84a, 0x4fd1ff, 0x7ae06a, 0xff8ad0, 0xffffff], flags = [];
    const fg = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.35, 0), new THREE.Vector2(0.35, 0), new THREE.Vector2(0, -0.8)]));
    [[-18, 11.4, 0, 18, 11.4, 0], [-18, 10, -9, 18, 12.5, -9], [-19, 12, 5, -2, 8.9, 9]].slice(0, 2).forEach(([x1, y1, z1, x2, y2, z2]) => { for (let i = 0; i <= 34; i++) { const u = i / 34, m = add(scene, fg, toon(cols[i % 6], { side: THREE.DoubleSide }), x1 + (x2 - x1) * u, y1 + (y2 - y1) * u - sin(u * PI) * 2.2, z1 + (z2 - z1) * u); flags.push(m); } });
    // Jeepney
    const j = group(scene, 0, 0, -5, 1.05); add(j, G.box(6, 1.7, 2.3), toon(0xe8323c), 0, 1.7, 0, 0.07); add(j, G.box(1.7, 1.1, 2.1), toon(0xd9dee8), 3.6, 1.45, 0, 0.07); add(j, G.box(6.4, 0.25, 2.5), toon(0xffd84a), -0.1, 3.75, 0, 0.05); add(j, G.box(6, 0.35, 2.36), toon(0x2f6bff), 0, 1.5, 0); add(j, G.box(6, 0.2, 2.38), toon(0xffd84a), 0, 2.05, 0);
    for (let i = 0; i < 5; i++) for (const k of [-1, 1]) add(j, G.box(0.14, 1.2, 0.14), toon(0xd9dee8), -2.8 + i * 1.4, 3.1, k * 1.1);
    for (const k of [-1, 1]) { add(j, G.ball(0.26, 12), glow(0xfff3a6), 4.5, 1.7, k * 0.7); add(j, G.cone(0.16, 0.5, 8), toon(0xd9dee8), 3.6, 2.25, k * 0.6); }
    const wh = []; for (const x of [-2, 3]) for (const k of [-1, 1]) { const w = add(j, G.tube(0.7, 0.7, 0.4, 16), toon(0x33293f), x, 0.7, k * 1.15, 0.04); w.rotation.x = PI / 2; add(w, G.tube(0.32, 0.32, 0.45, 10), toon(0xd9dee8)); wh.push(w); }
    // Parol (star lanterns)
    const par = [[-9.9, 5.8, 3], [10.6, 5.6, 3]].map(([x, y, z], q) => { const g = group(scene, x, y, z, 1); const pts = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.55 : 1.35, a = (i / 10) * PI * 2 + PI / 2; pts.push(new THREE.Vector2(cos(a) * r, sin(a) * r)); } add(g, new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.3, bevelEnabled: false }), glow(q ? 0xff8ad0 : 0xffd84a), 0, 0, 0, 0.06); add(g, G.ring(1.5, 0.08), glow(q ? 0x7af0d0 : 0xff5c6c), 0, 0, 0.15); for (const k of [-1, 1]) add(g, G.cone(0.2, 1, 6), glow(0xffffff), k * 0.7, -1.7, 0.1); return g; });
    const dance = crowd(scene, [["frog", 0x6fd35f], ["cat", 0xffa64d], ["bear", 0x9a6640], ["chick", 0xffe14d], ["bunny", 0xffffff], ["cat", 0x8f7ad6]]);
    return (t, lv) => { const u = (t * 5) % 70; j.position.x = -35 + u; j.position.y = abs(sin(t * 7)) * 0.1; wh.forEach((w) => { w.rotation.y = -t * 7; }); puffs.forEach((p, i) => { const k = (t * 0.07 + i / 5) % 1; p.position.set(14 + k * 9, 26 + k * 11, -78); p.scale.setScalar(0.7 + k * 2); }); flags.forEach((f, i) => { f.rotation.x = sin(t * 3 + i * 0.6) * 0.45; }); par.forEach((p, i) => { p.rotation.y = sin(t * 1.4 + i) * 0.5; p.scale.setScalar(1 + lv * 0.4 + sin(t * 4) * 0.03); }); ps.forEach((f) => f(t)); dance(t, lv); };
  }],

  city: ["Neon city", (scene) => {
    sky(scene, 0x0c0a35, 0xb23a9a, 0x3c2391); lights(scene, 0x9a8cff, 0x5a2a88, 0xffa8e8, 1.6);
    ground(scene, 0x2a2350);
    const tex = (a, b) => { const c = document.createElement("canvas"); c.width = 64; c.height = 128; const x = c.getContext("2d"); x.fillStyle = a; x.fillRect(0, 0, 64, 128); for (let i = 0; i < 5; i++) for (let k = 0; k < 11; k++) { x.fillStyle = random() < 0.62 ? pick(b) : "#1c1740"; x.fillRect(5 + i * 12, 5 + k * 11, 7, 7); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const bs = [["#3b2f7a", ["#ffe27a", "#fff3c0"]], ["#4a2c78", ["#7af0ff", "#c0f8ff"]], ["#2f3a86", ["#ff9ad8", "#ffe27a"]], ["#5a2a6e", ["#ffe27a", "#8affc0"]]].map(([a, b]) => new THREE.MeshBasicMaterial({ map: tex(a, b) })), blds = [];
    const bld = (x, z, w, h) => { const m = add(scene, G.box(w, h, w), pick(bs), x, h / 2, z); blds.push(m); add(scene, G.box(w + 0.3, 0.35, w + 0.3), glow(pick([0xff5cc8, 0x5ce8ff, 0xffd84a, 0x8affc0])), x, h + 0.1, z); };
    for (let i = 0; i < 16; i++) bld(-60 + i * 8, -42 + rnd(-4, 4), rnd(5, 7), rnd(12, 32)); for (let i = 0; i < 6; i++) { bld(-15 - i * 0.6, 0 - i * 7, 4.6, rnd(9, 17)); bld(15.5 + i * 0.6, 0 - i * 7, 4.6, rnd(9, 17)); }
    const moon = add(scene, G.ball(6, 28), glow(0xfff1c4, { fog: false }), -22, 30, -95); add(moon, G.ball(1.2, 12), glow(0xf0dba0, { fog: false }), 2, 1.5, 5); add(moon, G.ball(0.8, 12), glow(0xf0dba0, { fog: false }), -1.5, -2, 5.4);
    const st = dots(scene, 260, 0xffffff, 0.9, () => { const a = rnd(0, PI * 2), h = rnd(0.12, 1); return [cos(a) * 150, h * 130, -abs(sin(a)) * 150]; });
    for (const y of [-6.5]) { const r = add(scene, G.box(200, 0.05, 7), toon(0x1d1838), 0, 0.03, y); void r; for (let i = -20; i < 20; i++) add(scene, G.box(2, 0.06, 0.25), glow(0xffe27a), i * 5, 0.07, y); }
    const cars = [0, 1, 2, 3, 4, 5].map((i) => { const g = group(scene, 0, 0, i % 2 ? -5 : -8, 0.95), c = pick([0xff5c6c, 0x4fd1ff, 0xffd84a, 0x8affa0, 0xff8ad0]); add(g, G.box(4, 1, 1.9), toon(c), 0, 0.85, 0, 0.06); add(g, G.box(2.2, 0.85, 1.7), toon(0xcdefff), -0.1, 1.7, 0, 0.06); for (const x of [-1.2, 1.2]) for (const k of [-1, 1]) { const w = add(g, G.tube(0.42, 0.42, 0.3, 12), toon(0x15112a), x, 0.42, k * 0.95); w.rotation.x = PI / 2; } add(g, G.ball(0.2, 8), glow(0xfff8c0), 2.02, 0.95, 0.6); g.userData = { d: i % 2 ? 1 : -1, o: i * 13, v: rnd(5, 8) }; if (!(i % 2)) g.rotation.y = PI; return g; });
    const beams = [[-13, 0xff5cc8], [13, 0x5ce8ff], [-26, 0xffe27a], [27, 0x9a8cff]].map(([x, c]) => { const p = group(scene, x, 0, -30); const m = add(p, new THREE.ConeGeometry(4, 60, 20, 1, true), glow(c, { transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), 0, 30, 0); m.rotation.x = PI; return p; });
    // Dance floor
    const tiles = []; for (let x = -6; x <= 6; x++) for (let z = 0; z < 4; z++) tiles.push(add(scene, G.box(1.7, 0.1, 1.7), new THREE.MeshBasicMaterial({ color: 0xff5cc8 }), x * 1.8, 0.04, 4.6 + z * 1.8));
    const dance = crowd(scene, [["cat", 0x5ce8ff], ["bunny", 0xff8ad0], ["bear", 0x9a7bff], ["penguin", 0x3d4f7c], ["frog", 0x8affa0], ["cat", 0xffd84a]], 0.08);
    const col = new THREE.Color();
    return (t, lv) => { cars.forEach((c) => { const q = c.userData; c.position.x = q.d * (((t * q.v + q.o) % 80) - 40); }); beams.forEach((b, i) => { b.rotation.z = sin(t * 0.6 + i * 1.7) * 0.5; }); tiles.forEach((m, i) => { col.setHSL((i * 0.13 + floor(t * 2) * 0.17) % 1, 0.85, 0.42 + lv * 0.2 + 0.06 * sin(t * 8 + i)); m.material.color.copy(col); }); st.material.opacity = 0.75 + sin(t * 2) * 0.25; blds.forEach((b, i) => { b.scale.y = 1 + (abs(sin(t * 4 + i)) * (0.012 + lv * 0.08)); }); dance(t, lv); };
  }],

  snow: ["Snowy mountain", (scene) => {
    sky(scene, 0x141a5c, 0x9fd0ff, 0x4a5fc8); lights(scene, 0xcfe0ff, 0x9ab8ff, 0xffffff, 1.9);
    ground(scene, 0xf2f8ff); hills(scene, 0xdcebff, -26, -2.5, 8, 7);
    [[-34, -70, 24, 30], [-8, -84, 26, 38], [22, -74, 24, 33], [46, -80, 22, 28], [-58, -80, 22, 26]].forEach(([x, z, r, h]) => { add(scene, G.cone(r, h, 7), toon(0x7d8fd0), x, h / 2 - 2, z); add(scene, G.cone(r * 0.42, h * 0.42, 7), toon(0xffffff), x, h * 0.79 - 1.9, z); });
    const auG = [0, 1, 2].map((i) => { const g = new THREE.PlaneGeometry(300, 20, 90, 1), m = add(scene, g, glow([0x5cffc0, 0x7ad0ff, 0xc08aff][i], { alphaMap: fadeUp(), transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), 0, 36 + i * 5, -100 - i * 4); return [g, g.attributes.position.clone(), m]; });
    [[-15.5, 0, 1.3], [-18.5, -5, 1.6], [-11.5, -7, 1.1], [15.5, -4, 1.4], [18.5, -9, 1.7], [11, -14, 1.2], [-8, -18, 1.3], [24, -16, 1.8], [-26, -14, 1.9], [5, -24, 1.4]].forEach(([x, z, s], i) => pine(scene, x, z, s, i % 2 ? 0x2c9a78 : 0x238266, true));
    const cab = group(scene, 13.4, 0, 0, 1.1); cab.rotation.y = -0.45; for (let i = 0; i < 6; i++) { const l = add(cab, G.tube(0.28, 0.28, 4.6, 10), toon(0xa86b42), 0, 0.3 + i * 0.52, 1.7, 0.04); l.rotation.z = PI / 2; } add(cab, G.box(4.3, 3.1, 3.2), toon(0x8c5634), 0, 1.6, 0); add(cab, G.box(1, 1.9, 0.12), toon(0x5c3521), 0.9, 0.95, 2.02); add(cab, G.box(1, 0.9, 0.12), glow(0xffdf7a), -0.9, 1.7, 2.02); for (const k of [-1, 1]) { const r = add(cab, G.box(3.1, 0.35, 4.8), toon(0xffffff), k * 1.2, 4, 0, 0.05); r.rotation.z = -k * 0.72; }
    const sn = group(scene, -10.2, 0, 3.2, 0.95); add(sn, G.ball(1.2), toon(0xffffff), 0, 1.05, 0, 0.05); add(sn, G.ball(0.9), toon(0xffffff), 0, 2.6, 0, 0.05); const sh = group(sn, 0, 3.85, 0); add(sh, G.ball(0.68), toon(0xffffff), 0, 0, 0, 0.05); const nose = add(sh, G.cone(0.13, 0.75, 8), toon(0xff8a2e), 0, -0.02, 0.95); nose.rotation.x = PI / 2; const smo = face(sh, 0.15, 0.62, 0.75); add(sh, G.tube(0.72, 0.72, 0.1, 18), toon(0x33294d), 0, 0.52, 0); add(sh, G.tube(0.46, 0.46, 0.75, 18), toon(0x33294d), 0, 0.9, 0); const sc = add(sn, G.ring(0.68, 0.19), toon(0xff4d63), 0, 3.3, 0); sc.rotation.x = PI / 2; for (let i = 0; i < 3; i++) add(sn, G.ball(0.1, 8), glow(0x33294d), 0, 2.2 + i * 0.35, 0.86);
    const fl = dots(scene, 700, 0xffffff, 0.32, () => [rnd(-32, 32), rnd(0, 26), rnd(-34, 14)]);
    const dance = crowd(scene, [["penguin", 0x35456f], ["bear", 0xf4f7ff], ["penguin", 0x4a3f86], ["bunny", 0xffffff], ["cat", 0xffa64d], ["penguin", 0x35456f]]);
    return (t, lv, dt) => { const p = fl.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * (1.4 + (i % 5) * 0.35); if (y < 0) y = 26; p.setY(i, y); p.setX(i, p.getX(i) + sin(t + i) * 0.006); } p.needsUpdate = true; auG.forEach(([g, b, m], k) => { const q = g.attributes.position; for (let i = 0; i < q.count; i++) { q.setZ(i, sin(b.getX(i) * 0.09 + t * 0.5 + k) * 6); q.setY(i, b.getY(i) + sin(b.getX(i) * 0.06 + t * 0.4 + k * 2) * 4); } q.needsUpdate = true; m.material.opacity = 0.24 + lv * 0.3 + sin(t * 0.7 + k) * 0.06; }); sh.rotation.z = sin(t * 4) * 0.12; sn.rotation.z = sin(t * 2) * 0.05; smo.scale.y = 0.5 + lv * 1.4; dance(t, lv); };
  }],

  sea: ["Under the sea", (scene) => {
    sky(scene, 0x37d3e8, 0x0b3f8c, 0x1787c4); scene.fog = new THREE.Fog(0x1468ac, 24, 95); lights(scene, 0x9af0ff, 0x2a62b8, 0xe8ffff, 2);
    ground(scene, 0xf0d79a); hills(scene, 0x4a74c9, -40, -3, 8, 9);
    const shafts = [-22, -9, 5, 17, 28].map((x, i) => { const m = add(scene, new THREE.ConeGeometry(5, 46, 16, 1, true), glow(0xc8ffff, { transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), x, 20, -22 - i * 3); return m; });
    const weed = []; const wg = (x, z, h, c) => { const g = group(scene, x, 0, z), a = []; let p = g; for (let i = 0; i < h; i++) { p = group(p, 0, i ? 0.75 : 0, 0); const m = add(p, G.ball(0.38 - i * 0.02, 10), toon(c), 0, 0.4, 0); m.scale.y = 1.4; a.push(p); } weed.push(a); };
    [[-15.5, 1, 9], [-14, 2.6, 6], [15.8, 1, 9], [14.5, 3, 6], [-20, -8, 12], [21, -7, 12], [-10.5, 5, 4]].forEach(([x, z, h], i) => wg(x, z, h, i % 2 ? 0x37c98b : 0x7fd84f));
    const coral = (x, z, s, c) => { const g = group(scene, x, 0, z, s); const br = (p, l, d) => { add(p, G.tube(0.16 * d * 0.5, 0.2 * d * 0.5, l, 8), toon(c), 0, l / 2, 0); add(p, G.ball(0.12 * d * 0.6 + 0.05, 8), toon(c), 0, l, 0); if (d > 1) for (const k of [-1, 0, 1]) { const q = group(p, 0, l * 0.85, 0); q.rotation.set(rnd(-0.5, 0.5), 0, k * 0.65); br(q, l * 0.78, d - 1); } }; br(g, 1.5, 4); };
    coral(-12.6, -1, 1.2, 0xff6f91); coral(12.8, -1, 1.2, 0xffa24d); coral(18, -8, 1.8, 0xc77dff); coral(-18.5, -10, 1.8, 0xff5c6c); coral(10.6, 3.6, 0.55, 0xff8ad0);
    const fish = (c, s2) => { const g = group(scene), b = add(g, G.ball(0.8), toon(c), 0, 0, 0, 0.05); b.scale.set(1.3, 1, 0.6); const st = add(g, G.ball(0.82), toon(s2), 0.1, 0, 0); st.scale.set(0.35, 1, 0.61); const tl = add(g, G.cone(0.65, 0.9, 4), toon(s2), -1.35, 0, 0, 0.04); tl.rotation.z = -PI / 2; tl.scale.z = 0.35; for (const k of [-1, 1]) { add(g, G.ball(0.2, 10), glow(0xffffff), 0.65, 0.2, k * 0.36); add(g, G.ball(0.11, 8), glow(0x1c1630), 0.75, 0.2, k * 0.5); } g.userData.t = tl; return g; };
    const fs = Array.from({ length: 16 }, (_, i) => { const f = fish(pick([0xff8a2e, 0xffd84a, 0x5a7dff, 0xff5c9d, 0x7af0a0]), pick([0xffffff, 0x4fd1ff, 0xffe14d])); f.scale.setScalar(rnd(0.7, 1.5)); f.userData.d = i % 2 ? 1 : -1; f.userData.o = rnd(0, 80); f.userData.v = rnd(1.6, 3.6); f.userData.y = rnd(4, 17); f.position.z = rnd(-22, 0); return f; });
    const jl = [[-13.5, 9, -4], [14, 10, -5], [-20, 14, -18], [9, 17, -24]].map(([x, y, z], i) => { const g = group(scene, x, y, z, 1.2), c = [0xff9ae0, 0xb99aff, 0x9af0ff, 0xffd09a][i]; add(g, new THREE.SphereGeometry(1.3, 20, 10, 0, PI * 2, 0, PI / 2), toon(c, { transparent: true, opacity: 0.85, side: THREE.DoubleSide })); const a = []; for (let k = 0; k < 6; k++) { const m = add(g, G.tube(0.07, 0.03, 2.4, 6), toon(c), cos(k * 1.05) * 0.85, -1.2, sin(k * 1.05) * 0.85); a.push(m); } face(g, 0.55, 1.12, 0.8); g.userData = { y, a }; return g; });
    const bub = dots(scene, 220, 0xd8ffff, 0.5, () => [rnd(-26, 26), rnd(0, 24), rnd(-26, 10)], { opacity: 0.7 });
    const dance = crowd(scene, [["frog", 0x6fd35f], ["penguin", 0x35456f], ["cat", 0xff9a5c], ["bear", 0x7ad0ff], ["chick", 0xffe14d], ["bunny", 0xffb3d1]]);
    return (t, lv, dt) => { weed.forEach((a, j) => a.forEach((p, i) => { p.rotation.z = sin(t * 1.3 + i * 0.5 + j) * 0.07; })); fs.forEach((f) => { const q = f.userData, x = ((t * q.v + q.o) % 70) - 35; f.position.x = q.d * x; f.position.y = q.y + sin(t * 1.5 + q.o) * 0.6; f.rotation.y = (q.d > 0 ? 0 : PI) + sin(t * 6 + q.o) * 0.15; q.t.rotation.y = sin(t * 9 + q.o) * 0.5; }); jl.forEach((g, i) => { const q = g.userData, s = sin(t * 2 + i); g.position.y = q.y + s * 0.7; g.scale.set(1.2 + s * 0.08, 1.2 - s * 0.12 + lv * 0.2, 1.2 + s * 0.08); q.a.forEach((m, k) => { m.rotation.z = sin(t * 2 + k) * 0.25; }); }); const p = bub.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) + dt * (1 + (i % 4) * 0.5); if (y > 24) y = 0; p.setY(i, y); } p.needsUpdate = true; shafts.forEach((s, i) => { s.rotation.z = 0.18 + sin(t * 0.3 + i) * 0.08; }); dance(t, lv); };
  }],

  space: ["Outer space", (scene) => {
    sky(scene, 0x0a0630, 0x4a1d8f, 0x1f0f5c); scene.fog = null; lights(scene, 0xb9a8ff, 0x6a3ad0, 0xffffff, 2.2);
    const gr = add(scene, G.ball(1, 48), toon(0xb9a5ff), 0, -30, 0); gr.scale.set(46, 30, 40);
    many(scene, G.ring(1, 0.25), toon(0x9a84e8), 26, (d) => { const x = rnd(-22, 22), z = rnd(-16, 9); d.position.set(x, -30 + 30 * Math.sqrt(max(0, 1 - (x / 46) ** 2 - (z / 40) ** 2)), z); d.rotation.x = -PI / 2; d.scale.setScalar(rnd(0.4, 1.3)); });
    const st = [0, 1].map((k) => dots(scene, 420, k ? 0xffe9a8 : 0xffffff, k ? 1.3 : 0.8, () => { const v = new THREE.Vector3().randomDirection().multiplyScalar(160); v.z = -abs(v.z); return [v.x, abs(v.y), v.z]; }));
    const ps = []; const planet = (x, y, z, r, c, ring, band) => { const g = group(scene, x, y, z); add(g, G.ball(r, 32), toon(c), 0, 0, 0, 0.12); if (band) for (const k of [-0.45, 0, 0.45]) { const b = add(g, G.ring(r * Math.sqrt(1 - k * k) * 0.985, r * 0.09), toon(band), 0, k * r, 0); b.rotation.x = PI / 2; } if (ring) { const q = add(g, new THREE.RingGeometry(r * 1.35, r * 2, 48), toon(ring, { side: THREE.DoubleSide }), 0, 0, 0); q.rotation.x = -1.25; } g.rotation.z = 0.35; g.userData.y = y; ps.push(g); return g; };
    planet(-21, 15, -28, 4.6, 0xffb35c, 0xffe3a8, 0xff9440); planet(22, 17, -34, 5, 0x5cd6c8, null, 0x8af0dc); planet(3, 27, -62, 5.5, 0xff7fb0, 0xffc4de); const earth = planet(17.5, 6.5, -14, 2.4, 0x4a9bff); for (let i = 0; i < 6; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(2.0); const m = add(earth, G.ball(0.9, 12), toon(0x6fd86a), v.x, v.y, v.z); m.scale.setScalar(0.85); }
    const rk = group(scene, 0, 0, 0, 1.2); const bd = add(rk, G.ball(1), toon(0xffffff), 0, 0, 0, 0.06); bd.scale.set(0.95, 2.1, 0.95); const cap = add(rk, G.cone(0.72, 1.2, 16), toon(0xff4d63), 0, 1.9, 0, 0.05); void cap; add(rk, G.ball(0.4, 14), glow(0x7ad8ff), 0, 0.5, 0.72); const wr = add(rk, G.ring(0.42, 0.09), toon(0xff4d63), 0, 0.5, 0.8); void wr; for (let i = 0; i < 3; i++) { const p = group(rk); p.rotation.y = i * 2.1; const f = add(p, G.cone(0.55, 1.5, 4), toon(0xff4d63), 0.95, -1.4, 0, 0.05); f.scale.z = 0.3; } const fire = add(rk, G.cone(0.5, 2, 12), glow(0xffb52e), 0, -2.9, 0); fire.rotation.x = PI;
    const as = group(scene, -13.4, 5, 0, 1.1); add(as, G.ball(0.85), toon(0xffffff), 0, 0, 0, 0.05); const hd = group(as, 0, 1.35, 0); add(hd, G.ball(0.9), toon(0xffffff), 0, 0, 0, 0.05); const vs = add(hd, G.ball(0.72), toon(0xffd9b8), 0, 0, 0.32); vs.scale.set(1, 0.85, 0.9); const am = face(hd, 0.08, 0.95, 0.75); const al = [-1, 1].map((k) => { const p = group(as, k * 0.7, 0.35, 0), m = add(p, G.ball(0.32, 12), toon(0xffffff), k * 0.5, 0, 0, 0.05); m.scale.x = 1.9; return p; }); for (const k of [-1, 1]) { const m = add(as, G.ball(0.34, 12), toon(0xffffff), k * 0.42, -1, 0, 0.05); m.scale.y = 1.6; } add(as, G.box(1.1, 1.3, 0.5), toon(0xb0b8d8), 0, 0.1, -0.8, 0.05);
    const ufo = group(scene, 0, 0, 0, 1.2); const di = add(ufo, G.ball(1.8), toon(0x9aa8d8), 0, 0, 0, 0.06); di.scale.y = 0.35; add(ufo, new THREE.SphereGeometry(0.95, 18, 10, 0, PI * 2, 0, PI / 2), toon(0x9affc8, { transparent: true, opacity: 0.75 }), 0, 0.35, 0); const ul = []; for (let i = 0; i < 8; i++) ul.push(add(ufo, G.ball(0.17, 8), new THREE.MeshBasicMaterial({ color: 0xffd84a }), cos(i * PI / 4) * 1.55, -0.12, sin(i * PI / 4) * 1.55));
    const dance = crowd(scene, [["cat", 0xffa64d], ["frog", 0x8affa0], ["bunny", 0xffffff], ["bear", 0xff8ad0], ["penguin", 0x35456f], ["frog", 0x7ad8ff]], -0.7);
    return (t, lv) => { ps.forEach((p, i) => { p.rotation.y = t * (0.12 + i * 0.04); p.position.y = p.userData.y + sin(t * 0.5 + i) * 0.5; }); const a = t * 0.28; rk.position.set(cos(a) * 26, 14 + sin(a * 2) * 5, -20 + sin(a) * 10); rk.rotation.z = Math.atan2(cos(a * 2) * 10, -sin(a) * 26) - PI / 2; fire.scale.set(1, 0.8 + sin(t * 30) * 0.25 + lv, 1); as.position.y = 5 + sin(t * 0.9) * 0.9; as.rotation.z = sin(t * 0.6) * 0.25; al.forEach((p, i) => { p.rotation.z = (i ? 1 : -1) * (0.5 + sin(t * 4) * 0.5); }); am.scale.y = 0.5 + lv * 1.4; ufo.position.set(14.2 + sin(t * 0.7) * 1.6, 11.5 + sin(t * 1.6) * 0.8, -3); ufo.rotation.z = sin(t * 0.7) * 0.2; ul.forEach((m, i) => m.material.color.setHSL(((i + floor(t * 6)) % 8) / 8, 0.9, 0.6)); st[1].material.opacity = 0.6 + sin(t * 3) * 0.4; dance(t, lv); };
  }],

  forest: ["Magic forest", (scene) => {
    sky(scene, 0x120b45, 0x3fa08f, 0x2c4a9a); scene.fog = new THREE.Fog(0x2f7f86, 26, 90); lights(scene, 0x9ad8ff, 0x3a8a5a, 0xffe0ff, 1.7);
    ground(scene, 0x3f9f63); hills(scene, 0x2f8658, -36, -3, 8, 8);
    const big = (x, z, s) => { const g = group(scene, x, 0, z, s); add(g, G.tube(0.9, 1.5, 15, 12), toon(0x6a4560), 0, 7.5, 0, 0.06); for (let i = 0; i < 4; i++) { const r = add(g, G.ball(0.7, 10), toon(0x6a4560), cos(i * 1.6) * 1.3, 0.2, sin(i * 1.6) * 1.3); r.scale.set(1.5, 0.7, 1.5); } [[0, 15, 4], [3, 13.4, 2.8], [-3, 13.4, 2.8], [0, 13, 3.4]].forEach(([a, b, r]) => add(g, G.ball(r, 16), toon(0x2fae7a), a, b, 0, 0.08)); };
    [[-17, -3, 1], [18, -4, 1.05], [-24, -14, 1.2], [10, -20, 1.2], [-9, -24, 1.1], [27, -17, 1.3], [0, -36, 1.4]].forEach((a) => big(...a));
    const ms = []; const mush = (x, z, s, c, fc) => { const g = group(scene, x, 0, z, s); add(g, G.tube(0.5, 0.7, 1.8, 14), toon(0xfff0dc), 0, 0.9, 0, 0.05); const cp = group(g, 0, 1.75, 0); add(cp, new THREE.SphereGeometry(1.6, 24, 12, 0, PI * 2, 0, PI / 2), toon(c), 0, 0, 0, 0.06); const un = add(cp, new THREE.CircleGeometry(1.6, 24), glow(0xffe9c0, { side: THREE.DoubleSide })); un.rotation.x = PI / 2; for (let i = 0; i < 7; i++) { const a = i * 0.9, h = i ? 0.75 + (i % 2) * 0.45 : 0; const m = add(cp, G.ball(0.28, 10), toon(0xffffff), sin(h) * cos(a) * 1.55, cos(h) * 1.55, sin(h) * sin(a) * 1.55); void m; } const mo = fc ? face(g, 1.05, 0.62, 0.85) : null; ms.push([g, cp, mo]); };
    mush(-12.6, 1.5, 1.7, 0xff5c6c, true); mush(-10, 4.4, 0.8, 0xffa24d, true); mush(12.6, 1, 1.9, 0xa06bff, true); mush(10.2, 4.2, 0.85, 0x4fd1ff, true); mush(-15.5, 4, 0.7, 0xff8ad0); mush(16, 3, 1, 0xffd84a); mush(-14, -10, 2, 0x4fd1ff); mush(15, -13, 2.2, 0xff5c9d);
    const moon = add(scene, G.ball(5, 28), glow(0xfff6d0, { fog: false }), 14, 27, -90); void moon;
    many(scene, G.cone(0.12, 0.7, 5), toon(0x57c878), 420, (d) => { d.position.set(rnd(-26, 26), 0.3, rnd(-24, 10)); d.rotation.set(rnd(-0.3, 0.3), 0, rnd(-0.3, 0.3)); });
    const ff = dots(scene, 130, 0xffef8a, 0.55, () => [rnd(-24, 24), rnd(0.6, 13), rnd(-24, 9)], { blending: THREE.AdditiveBlending }), fb = ff.geometry.attributes.position.clone();
    const wing = new THREE.CircleGeometry(0.55, 14), bt = [0xff8ad0, 0x7ad8ff, 0xffd84a, 0xb99aff, 0x8affa0, 0xff9a5c].map((c, i) => { const g = group(scene, 0, 0, 0, 0.9), w = [-1, 1].map((k) => { const p = group(g); const m = add(p, wing, glow(c, { side: THREE.DoubleSide }), k * 0.5, 0.15, 0); m.scale.y = 1.3; const n = add(p, wing, glow(c, { side: THREE.DoubleSide }), k * 0.38, -0.5, 0); n.scale.setScalar(0.7); return p; }); const b = add(g, G.ball(0.12, 8), toon(INK)); b.scale.y = 4; g.userData = { w, o: i * 1.9, s: i % 2 ? 1 : -1 }; return g; });
    const dance = crowd(scene, [["bunny", 0xd9c2a6], ["frog", 0x6fd35f], ["bear", 0x9a6640], ["cat", 0xff9a5c], ["bunny", 0xffffff], ["chick", 0xffe14d]]);
    return (t, lv) => { ms.forEach(([g, c, m], i) => { const k = abs(sin(t * 4 + i * 0.4)); g.scale.y = g.scale.x * (1 + k * (0.04 + lv * 0.15)); c.rotation.z = sin(t * 2 + i) * 0.08; if (m) m.scale.y = 0.4 + lv * 1.5 + k * 0.2; }); const p = ff.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, fb.getX(i) + sin(t * 0.6 + i) * 1.3, fb.getY(i) + sin(t * 0.9 + i * 1.7) * 0.9, fb.getZ(i)); p.needsUpdate = true; ff.material.opacity = 0.7 + sin(t * 3) * 0.3; bt.forEach((b) => { const q = b.userData; b.position.set(q.s * (12.5 + sin(t * 0.5 + q.o) * 2.5), 7 + sin(t * 0.8 + q.o * 2) * 4, sin(t * 0.6 + q.o) * 3); q.w.forEach((w, i) => { w.rotation.y = (i ? -1 : 1) * abs(sin(t * 9 + q.o)) * 1.1; }); }); dance(t, lv); };
  }]
};

// ---------- Runner ----------
let renderer = null, scene = null, camera = null, update = null, raf = 0, last = 0, clock = 0, level = 0, target = 0, quality = 1, slow = 0, frames = 0, canvas = null, current = null;

function supported() {
  try { const c = document.createElement("canvas"); return !!c.getContext("webgl2"); } catch (e) { return false; }
}
function size() {
  if (!renderer || !canvas) return;
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  renderer.setPixelRatio(min(devicePixelRatio || 1, 1.5) * quality);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // Keep the sides of the world in view on narrow screens.
  camera.fov = min(85, 2 * Math.atan(Math.tan(25 * PI / 180) * max(1, 1.6 / camera.aspect)) * 180 / PI);
  camera.updateProjectionMatrix();
}
function clear() {
  if (!scene) return;
  scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); const m = o.material; if (m) { if (m.map && m.map !== dotTex) m.map.dispose(); m.dispose(); } });
  mats.clear(); inkMat = null; scene = null;
}
function draw(dt) {
  clock += dt; level += (target - level) * min(1, dt * 10);
  update(clock, level, dt);
  camera.position.set(sin(clock * 0.16) * 1.8, 5.4 + sin(clock * 0.21) * 0.5, 20.5 + sin(clock * 0.11) * 0.8);
  camera.lookAt(sin(clock * 0.13) * 0.6, 4.6, 0);
  renderer.render(scene, camera);
}
function loop(now) {
  raf = requestAnimationFrame(loop);
  const gap = (now - last) / 1000;
  last = now;
  draw(min(0.1, gap));
  // Slow computer or TV: draw fewer pixels.
  if (++frames > 40 && gap < 1) { slow = slow * 0.95 + gap * 0.05; if (slow > 0.036 && quality > 0.45) { quality *= 0.8; slow = 0.016; frames = 0; size(); } }
}
function start(id, el) {
  if (!worlds[id]) return false;
  if (current === id && raf) return true;
  if (!renderer) {
    try { renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: "high-performance" }); } catch (e) { return false; }
    canvas = el; camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 400);
    addEventListener("resize", size);
  }
  cancelAnimationFrame(raf); clear();
  scene = new THREE.Scene(); update = worlds[id][1](scene); current = id;
  slow = 0.016; frames = 0; size(); last = performance.now(); raf = requestAnimationFrame(loop);
  return true;
}
function stop() { cancelAnimationFrame(raf); raf = 0; clear(); current = null; }

window.Scenes3D = {
  list: Object.keys(worlds).map((id) => ({ id, name: worlds[id][0] })),
  start, stop, supported,
  setLevel(v) { target = max(0, min(1, v)); },
  // For checking pictures: stop the loop and draw one moment.
  still(id, el, t, lv) { start(id, el); cancelAnimationFrame(raf); raf = 0; clock = t; level = target = lv || 0; quality = 1; size(); draw(0.016); }
};
