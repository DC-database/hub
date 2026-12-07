/* ==========================================================================
   js/iba-office-arcade.js — basement basketball like a real arcade machine (martin 2026-12-07)
   - Real ball physics: the ball bounces off the rim, backboard, side nets, top net and the cage walls,
     drops through the net and rolls down the ramp back to the tray.
   - 4 balls in the tray. You pick one and throw it. When all 4 are still bouncing or rolling back, you wait.
   - Push to shoot: press, push toward the basket and let go. Left / right = aim, how far you push = arc
     (higher shot), how fast you push at the release = power. Mouse and finger work the same.
   - Big digital scoreboard on every machine + in the game window: 60 second game, 2 points a basket,
     3 points in the last 10 seconds. 1 Player = beat your BEST (saved on this PC); 2 Players = take turns.
   Driven by js/iba-office-real.js. Air hockey challenges use Office presence for multiplayer.
   ========================================================================== */
(function () {
'use strict';
if (window.ibaOfficeArcade) return;

const R = .085;                       // ball radius
const G = 9.8;
const GAME_SECONDS = 60, BONUS_SECONDS = 10;
const RIM = { u: -.98, v: 1.757, r: .165, tube: .013 };
const NET_DEPTH = .30, NET_BOTTOM = .094;
const BACK_U = -1.165, FRONT_LIP_U = 1.12, LIP_V = .93;
const SIDE_LOW = .36, SIDE_HIGH = .41, SIDE_LOW_TOP = 1.25, NET_FRONT_U = .42, ROOF_RAISE = .6, TOP_V = 2.46 + ROOF_RAISE; // martin: roof raised so a high arc does not bounce off the top front
const HOLD = { u: .92, v: 1.46 };
const TRAY_U = .96, TRAY_W = [-.09, .09, -.27, .27];
// ramp height (metres above the floor) along the machine, measured from the 3D model every 10 cm
const RAMP = [[-1.165,1.33],[-1.10,1.20],[-1.04,1.18],[-.94,1.14],[-.84,1.12],[-.74,1.09],[-.64,1.05],[-.54,1.03],[-.44,1.01],
  [-.34,.99],[-.24,.98],[-.14,.96],[-.04,.94],[.06,.93],[.16,.91],[.26,.89],[.36,.88],[.46,.85],[.56,.81],[.66,.76],
  [.76,.75],[.86,.74],[.96,.73],[1.06,.72],[1.12,.72]];
function rampAt(u) {
  if (u <= RAMP[0][0]) return RAMP[0][1];
  for (let i = 1; i < RAMP.length; i++) if (u <= RAMP[i][0]) {
    const [u0, h0] = RAMP[i - 1], [u1, h1] = RAMP[i];
    return { h: h0 + (h1 - h0) * (u - u0) / (u1 - u0), s: (h1 - h0) / (u1 - u0) };
  }
  return { h: RAMP[RAMP.length - 1][1], s: 0 };
}
const ramp = (u) => { const r = rampAt(u); return typeof r === 'number' ? { h: r, s: 0 } : r; };

const BEST_KEY = 'iba-arcade-best-v1';
let best = 0;
try { best = +localStorage.getItem(BEST_KEY) || 0; } catch (_) {}

let ctx = null, T = null;
const cabinets = [];
let active = null, dialog = null;

/* ---------------------------------------------------------------- local <-> world (machine frame: u toward the player, v up, w across) */
function toWorld(cab, u, v, w, out) {
  const c = Math.cos(cab.yaw), s = Math.sin(cab.yaw);
  return out.set(cab.origin.x + u * c + w * s, cab.origin.y + v, cab.origin.z - u * s + w * c);
}
function dirToWorld(cab, u, v, w, out) {
  const c = Math.cos(cab.yaw), s = Math.sin(cab.yaw);
  return out.set(u * c + w * s, v, -u * s + w * c);
}

/* ---------------------------------------------------------------- scoreboard (canvas, red / amber LED look) */
function drawBoard(cab) {
  const g = cab.board.ctx, W = 768, H = 256, s = cab.game;
  g.fillStyle = '#07090c'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#2b3440'; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10);
  const two = s.mode === 2;
  const cells = [
    { x: 128, label: two ? 'PLAYER 1' : 'SCORE', val: String(two ? s.scores[0] : s.score).padStart(3, '0'), color: '#ff3b2f', on: !two || s.turn === 0 },
    { x: 384, label: s.state === 'over' ? 'GAME OVER' : s.time <= BONUS_SECONDS && s.state === 'play' ? 'BONUS x3' : 'TIME', val: String(Math.ceil(s.time)).padStart(2, '0'), color: '#ffc23a', on: true },
    { x: 640, label: two ? 'PLAYER 2' : 'BEST', val: String(two ? s.scores[1] : best).padStart(3, '0'), color: two ? '#3fb8ff' : '#36e07a', on: !two || s.turn === 1 }
  ];
  g.textAlign = 'center';
  for (const c of cells) {
    g.font = '700 30px system-ui, sans-serif'; g.fillStyle = c.on ? '#d9e2ea' : '#5d6874'; g.shadowBlur = 0;
    g.fillText(c.label, c.x, 52);
    g.font = '700 128px "Courier New", ui-monospace, monospace';
    g.fillStyle = '#1a1414'; g.fillText(c.val.replace(/./g, '8'), c.x, 196); // dark unlit segments behind
    g.shadowColor = c.color; g.shadowBlur = c.on ? 22 : 6; g.fillStyle = c.on ? c.color : '#5a2a26';
    g.fillText(c.val, c.x, 196);
  }
  g.shadowBlur = 0;
  g.fillStyle = '#2b3440'; g.fillRect(254, 30, 4, 196); g.fillRect(510, 30, 4, 196);
  cab.board.texture.needsUpdate = true;
}
const BOARD_U = -1.12, BOARD_V = 2.62;
// lift the model's roof (net, frame and top rails above 2.3 m) by ROOF_RAISE; the posts stretch. Geometry is shared by all machines: once.
function raiseRoof(cab, display) {
  if (!display) return;
  display.updateWorldMatrix(true, true);
  const inv = new T.Matrix4().copy(cab.room.matrixWorld).invert(), v = new T.Vector3(), top = cab.origin.y + 2.3;
  display.traverse((o) => {
    if (!o.isMesh || o.geometry.userData.roofRaised || !/Netting|MetalFrame|WoodPaint/.test(o.material?.name || '')) return;
    o.geometry.userData.roofRaised = true;
    const m = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld), mi = m.clone().invert(), pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m); if (v.y > top) { v.y += ROOF_RAISE; v.applyMatrix4(mi); pos.setXYZ(i, v.x, v.y, v.z); } }
    pos.needsUpdate = true; o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere();
  });
}
function makeBoard(cab) {
  const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = 256;
  const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace; texture.anisotropy = 4;
  const group = new T.Group();
  const frame = new T.Mesh(new T.BoxGeometry(.06, .34, .84), new T.MeshStandardMaterial({ color: 0x15181d, roughness: .5, metalness: .4 }));
  const face = new T.Mesh(new T.PlaneGeometry(.80, .2667), new T.MeshBasicMaterial({ map: texture, toneMapped: false }));
  face.rotation.y = Math.PI / 2; face.position.x = .032;
  group.add(frame, face);
  // at the back above the backboard, facing the player (martin: not at the front, where high throws hit it)
  group.position.copy(toWorld(cab, BOARD_U, BOARD_V, 0, new T.Vector3()));
  group.rotation.y = cab.yaw;
  cab.room.add(group);
  cab.board = { canvas, ctx: canvas.getContext('2d'), texture, group };
  drawBoard(cab);
}

/* ---------------------------------------------------------------- balls */
let ballMat = null;
function basketballMaterial() {
  if (ballMat) return ballMat;
  // orange leather with pebbles and the black seams of a real basketball (drawn once, shared by all balls)
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256); grad.addColorStop(0, '#a8420e'); grad.addColorStop(.5, '#c9561a'); grad.addColorStop(1, '#a8420e');
  g.fillStyle = grad; g.fillRect(0, 0, 512, 256);
  for (let k = 0; k < 2600; k++) { g.fillStyle = Math.random() < .5 ? '#0000001a' : '#ffffff12'; g.fillRect(Math.random() * 512, Math.random() * 256, 2, 2); }
  g.strokeStyle = '#1b1210'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(0, 128); g.lineTo(512, 128); g.stroke();                       // equator
  for (const x of [128, 384]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); } // meridian
  g.lineWidth = 5;
  for (const cx of [0, 256]) { g.beginPath(); g.ellipse(cx + 128, 128, 70, 128, 0, 0, Math.PI * 2); g.stroke(); }
  const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
  ballMat = new T.MeshStandardMaterial({ map, roughness: .78, metalness: 0 });
  return ballMat;
}
function makeBall(cab, i) {
  const mesh = new T.Mesh(new T.SphereGeometry(R, 32, 20), basketballMaterial());
  mesh.castShadow = true;
  cab.room.add(mesh);
  const b = { cab, mesh, i, state: 'tray', slot: i, p: new T.Vector3(TRAY_U, ramp(TRAY_U).h + R, TRAY_W[i]), vel: new T.Vector3(), spin: new T.Vector3(),
    age: 0, above: false, scored: false, still: 0 };
  placeBall(b);
  return b;
}
const tmpW = new (function () { return function () {}; })();
function placeBall(b) {
  toWorld(b.cab, b.p.x, b.p.y, b.p.z, b.mesh.position);
}
function freeSlot(cab) {
  const used = new Set(cab.balls.filter((b) => b.state === 'tray' || b.state === 'settle').map((b) => b.slot));
  for (let i = 0; i < TRAY_W.length; i++) if (!used.has(i)) return i;
  return 0;
}

/* ---------------------------------------------------------------- physics (machine frame) */
function collidePlane(b, nx, ny, nz, depth, bounce, friction) {
  // push the ball out along n by depth, reflect the normal speed, damp the sliding speed
  b.p.x += nx * depth; b.p.y += ny * depth; b.p.z += nz * depth;
  const vn = b.vel.x * nx + b.vel.y * ny + b.vel.z * nz;
  if (vn < 0) {
    if (-vn < .35) { bounce = 0; friction = b.h * .35; } // resting / rolling contact: no bounce, light rolling drag (per second)
    b.vel.x -= (1 + bounce) * vn * nx; b.vel.y -= (1 + bounce) * vn * ny; b.vel.z -= (1 + bounce) * vn * nz;
    const tx = b.vel.x - (b.vel.x * nx + b.vel.y * ny + b.vel.z * nz) * nx;
    const ty = b.vel.y - (b.vel.x * nx + b.vel.y * ny + b.vel.z * nz) * ny;
    const tz = b.vel.z - (b.vel.x * nx + b.vel.y * ny + b.vel.z * nz) * nz;
    b.vel.x -= tx * friction; b.vel.y -= ty * friction; b.vel.z -= tz * friction;
    return -vn;
  }
  return 0;
}
function stepBall(b, dt) {
  const p = b.p, v = b.vel, cab = b.cab;
  b.h = dt;
  const prevV = p.y;
  v.y -= G * dt;
  v.multiplyScalar(1 - .08 * dt); // air
  p.addScaledVector(v, dt);
  let hit = 0;
  // ramp / floor of the machine
  const { h, s } = ramp(p.x);
  if (p.x < FRONT_LIP_U + .2 && Math.abs(p.z) < SIDE_HIGH + .2) {
    const n = 1 / Math.hypot(1, s);
    const gap = (p.y - R - h) * n;
    if (gap < 0) hit = Math.max(hit, collidePlane(b, -s * n, n, 0, -gap, .42, .025));
  }
  // front lip of the tray (keeps returned balls in)
  if (p.y < LIP_V && p.x > FRONT_LIP_U - R && p.x < FRONT_LIP_U + .08) hit = Math.max(hit, collidePlane(b, -1, 0, 0, p.x - (FRONT_LIP_U - R), .3, .1));
  // backboard / back wall
  if (p.x < BACK_U + R) hit = Math.max(hit, collidePlane(b, 1, 0, 0, BACK_U + R - p.x, p.y > 1.7 ? .62 : .45, .08));
  // side walls (wood low, nets higher up at the back)
  const side = p.y < SIDE_LOW_TOP ? SIDE_LOW : p.x < NET_FRONT_U ? SIDE_HIGH : Infinity;
  if (side !== Infinity) {
    const soft = p.y >= SIDE_LOW_TOP;
    if (p.z > side - R) hit = Math.max(hit, collidePlane(b, 0, 0, -1, p.z - (side - R), soft ? .22 : .48, .1));
    if (p.z < -side + R) hit = Math.max(hit, collidePlane(b, 0, 0, 1, -side + R - p.z, soft ? .22 : .48, .1));
  }
  // top net
  if (p.x < NET_FRONT_U && p.y > TOP_V - R) hit = Math.max(hit, collidePlane(b, 0, -1, 0, p.y - (TOP_V - R), .2, .15));
  // the scoreboard (at the back, above the backboard) is solid too
  {
    const bx = Math.max(BOARD_U - .03, Math.min(BOARD_U + .03, p.x)), by = Math.max(BOARD_V - .17, Math.min(BOARD_V + .17, p.y)), bz = Math.max(-.42, Math.min(.42, p.z));
    const ex = p.x - bx, ey = p.y - by, ez = p.z - bz, el = Math.hypot(ex, ey, ez);
    if (el < R && el > 1e-6) hit = Math.max(hit, collidePlane(b, ex / el, ey / el, ez / el, R - el, .45, .1));
  }
  // rim (a torus): nearest point on the ring
  const qu = p.x - RIM.u, qv = p.y - RIM.v, qw = p.z;
  const d = Math.hypot(qu, qw) || 1e-6;
  const ku = qu / d * RIM.r, kw = qw / d * RIM.r;
  const ru = qu - ku, rv = qv, rw = qw - kw, rl = Math.hypot(ru, rv, rw);
  if (rl < R + RIM.tube) hit = Math.max(hit, collidePlane(b, ru / rl, rv / rl, rw / rl, R + RIM.tube - rl, .55, .12));
  // bracket between rim and board
  if (p.y > RIM.v - .04 - R && p.y < RIM.v + .04 + R && p.x < RIM.u - RIM.r + .02 && Math.abs(p.z) < .06 + R) {
    if (p.y > RIM.v) hit = Math.max(hit, collidePlane(b, 0, 1, 0, RIM.v + .04 + R - p.y, .45, .1));
  }
  // net: a soft cone under the rim that slows the ball and keeps it inside
  const depth = RIM.v - p.y;
  if (depth > 0 && depth < NET_DEPTH && d < RIM.r + .02) {
    const coneR = RIM.r - (RIM.r - NET_BOTTOM) * depth / NET_DEPTH;
    const room = Math.max(.004, coneR - R * .9);
    if (d > room) { const k = (d - room) / d; p.x -= qu * k; p.z -= qw * k; v.x *= .55; v.z *= .55; }
    v.y *= 1 - 4.5 * dt; // the net drags the ball
    if (!b.netAt || b.netAt < performance.now() - 400) { b.netAt = performance.now(); swish(cab, .6); }
  }
  // basket: the centre passes down through the rim circle
  if (!b.scored && prevV >= RIM.v && p.y < RIM.v && v.y < 0 && d < RIM.r - R * .35) { b.scored = true; scoreBasket(b); }
  // out of the cage (thrown over the side at the front): the machine gives the ball back
  if (Math.abs(p.z) > .8 || p.x > 1.9 || p.y < -.3) { b.lost = true; }
  if (hit > .6) b.bounceSound = Math.max(b.bounceSound || 0, Math.min(1, hit / 4));
  return hit;
}
function collideBalls(a, b) {
  const dx = b.p.x - a.p.x, dy = b.p.y - a.p.y, dz = b.p.z - a.p.z, dist = Math.hypot(dx, dy, dz);
  if (dist >= 2 * R || dist < 1e-6) return;
  const nx = dx / dist, ny = dy / dist, nz = dz / dist, push = (2 * R - dist) / 2;
  const aMov = a.state === 'live', bMov = b.state === 'live';
  if (aMov) { a.p.x -= nx * push * (bMov ? 1 : 2); a.p.y -= ny * push * (bMov ? 1 : 2); a.p.z -= nz * push * (bMov ? 1 : 2); }
  if (bMov) { b.p.x += nx * push * (aMov ? 1 : 2); b.p.y += ny * push * (aMov ? 1 : 2); b.p.z += nz * push * (aMov ? 1 : 2); }
  const rv = (b.vel.x - a.vel.x) * nx + (b.vel.y - a.vel.y) * ny + (b.vel.z - a.vel.z) * nz;
  if (rv >= 0) return;
  const j = -(1 + .6) * rv / ((aMov ? 1 : 0) + (bMov ? 1 : 0) || 1);
  if (aMov) { a.vel.x -= j * nx; a.vel.y -= j * ny; a.vel.z -= j * nz; }
  if (bMov) { b.vel.x += j * nx; b.vel.y += j * ny; b.vel.z += j * nz; }
}
function tickCabinet(cab, dt) {
  const live = cab.balls.filter((b) => b.state === 'live');
  if (live.length) {
    const steps = Math.min(16, Math.ceil(dt / (1 / 300)));
    const h = dt / steps;
    for (let k = 0; k < steps; k++) {
      for (const b of live) stepBall(b, h);
      for (let i = 0; i < cab.balls.length; i++) for (let j = i + 1; j < cab.balls.length; j++) {
        const a = cab.balls[i], c = cab.balls[j];
        if ((a.state === 'live' || c.state === 'live') && a.state !== 'held' && c.state !== 'held') collideBalls(a, c);
      }
    }
  }
  for (const b of cab.balls) {
    if (b.state === 'live') {
      b.age += dt;
      const speed = b.vel.length();
      // rolling: spin the ball by its travel
      if (speed > .01) { const ax = new T.Vector3(b.vel.z, 0, -b.vel.x).normalize(); dirToWorld(cab, ax.x, 0, ax.z, ax); b.mesh.rotateOnWorldAxis(ax, -speed * dt / R); }
      b.still = speed < .25 ? b.still + dt : 0;
      if ((b.p.x > TRAY_U - .2 && b.p.y < 1.0 && (b.still > .15 || b.p.x > TRAY_U - .05)) || b.age > 9 || (b.lost && (b.lostAt = (b.lostAt || 0) + dt) > .9)) {
        b.state = 'settle'; b.slot = freeSlot(cab); b.from = b.p.clone(); b.k = 0; b.lost = false; b.lostAt = 0;
      }
      if (b.bounceSound) { thud(b.bounceSound); b.bounceSound = 0; }
    } else if (b.state === 'settle') {
      b.k = Math.min(1, b.k + dt * 3.2);
      const to = new T.Vector3(TRAY_U, ramp(TRAY_U).h + R, TRAY_W[b.slot]);
      b.p.lerpVectors(b.from, to, 1 - (1 - b.k) ** 2);
      if (b.k >= 1) { b.state = 'tray'; b.vel.set(0, 0, 0); }
    } else if (b.state === 'held') {
      b.p.lerp(b.holdAt, 1 - Math.exp(-18 * dt));
    }
    placeBall(b);
  }
  // net swish animation
  const f = cab.feedback;
  if (f && cab.swishT > 0) {
    cab.swishT = Math.max(0, cab.swishT - dt);
    const age = .5 - cab.swishT, amp = cab.swishAmp * Math.max(0, 1 - age / .5);
    const w = Math.sin(24 * age) * amp;
    f.net.scale.set(1 + .16 * w, 1 + .28 * Math.abs(w), 1 + .16 * w);
    f.flash.visible = cab.flashT > 0;
  } else if (f) { f.net.scale.setScalar(1); f.flash.visible = cab.flashT > 0; }
  if (cab.flashT > 0) cab.flashT = Math.max(0, cab.flashT - dt);
  // the game clock
  const s = cab.game;
  if (s.state === 'play') {
    const before = Math.ceil(s.time);
    s.time = Math.max(0, s.time - dt);
    if (Math.ceil(s.time) !== before) { drawBoard(cab); if (s.time <= BONUS_SECONDS && s.time > 0) beep(880, .05); hud(); }
    if (s.time <= 0) endGame(cab);
  }
}
function swish(cab, amp) { cab.swishT = .5; cab.swishAmp = amp; }

/* ---------------------------------------------------------------- game */
function newGame(mode) { return { mode: mode || 1, state: 'ready', time: GAME_SECONDS, score: 0, scores: [0, 0], turn: 0, shots: 0, made: 0 }; }
function scoreBasket(b) {
  const cab = b.cab, s = cab.game;
  swish(cab, 1); cab.flashT = .45;
  if (s.state !== 'play') { if (active === cab) say('Nice shot! Throw to start the game.', 'good'); return; }
  const pts = s.time <= BONUS_SECONDS ? 3 : 2;
  s.made++;
  if (s.mode === 2) s.scores[s.turn] += pts; else s.score += pts;
  drawBoard(cab); hud();
  if (active === cab) { say('Basket! +' + pts, 'good'); pop('+' + pts); }
  beep(1320, .09); setTimeout(() => beep(1760, .12), 90);
}
function startGame(cab) {
  const s = cab.game;
  s.state = 'play'; s.time = GAME_SECONDS;
  if (s.mode === 2) s.scores[s.turn] = 0; else s.score = 0;
  s.shots = s.made = 0;
  drawBoard(cab); hud();
  beep(660, .12);
}
function endGame(cab) {
  const s = cab.game;
  s.state = 'over'; s.time = 0;
  let msg;
  if (s.mode === 2) {
    if (s.turn === 0) { s.turn = 1; s.state = 'ready'; s.time = GAME_SECONDS; msg = 'Player 1 scored ' + s.scores[0] + '. Player 2, throw to start.'; }
    else { const [a, c] = s.scores; msg = a === c ? 'Draw! ' + a + ' each.' : (a > c ? 'Player 1' : 'Player 2') + ' wins ' + Math.max(a, c) + ' to ' + Math.min(a, c) + '!'; s.turn = 0; }
  } else if (s.score > best) {
    best = s.score; try { localStorage.setItem(BEST_KEY, String(best)); } catch (_) {}
    msg = 'NEW BEST: ' + best + ' points!';
    for (const c of cabinets) if (c.game.mode === 1) drawBoard(c);
  } else msg = 'Game over: ' + s.score + ' points. Your best is ' + best + '.';
  drawBoard(cab); hud();
  if (active === cab) say(msg, s.state === 'over' ? 'over' : 'good');
  beep(392, .25);
}

/* ---------------------------------------------------------------- sound (tiny WebAudio blips, off when the office is muted) */
let audio = null;
function ac() { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); return audio; } catch (_) { return null; } }
function beep(freq, len) {
  if (!dialog) return; const a = ac(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(); o.type = 'square'; o.frequency.value = freq;
  g.gain.setValueAtTime(.035, a.currentTime); g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + len);
  o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + len);
}
function thud(level) {
  if (!dialog) return; const a = ac(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(150, a.currentTime); o.frequency.exponentialRampToValueAtTime(60, a.currentTime + .12);
  g.gain.setValueAtTime(.06 * level, a.currentTime); g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + .14);
  o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + .15);
}

/* ---------------------------------------------------------------- the game window (full screen, see-through) */
const CSS = `
#iba-office.iba-hockey-on :is(.iba-off-cmd,.iba-real-zoom,#iba-bb-open,#iba-bv-open,#iba-bv-leave){visibility:hidden}
#iba-arcade2{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;color:#e8eef3;overflow:hidden;font:600 14px system-ui,sans-serif}
#iba-arcade2::backdrop{background:transparent}
#iba-arcade2 .a2-board{position:absolute;top:14px;left:76px;display:flex;gap:4px;padding:8px;background:#07090cee;border:3px solid #2b3440;border-radius:12px;box-shadow:0 8px 30px #0008;pointer-events:none}
#iba-arcade2 .a2-cell{min-width:118px;text-align:center;padding:2px 12px}
#iba-arcade2 .a2-cell+.a2-cell{border-left:2px solid #2b3440}
#iba-arcade2 .a2-cell small{display:block;font:700 11px system-ui;letter-spacing:.12em;color:#c9d3dc}
#iba-arcade2 .a2-cell b{display:block;font:700 46px/1.05 "Courier New",ui-monospace,monospace;letter-spacing:.04em}
#iba-arcade2 .a2-cell.off small{color:#5d6874}
#iba-arcade2 .a2-p1 b{color:#ff3b2f;text-shadow:0 0 12px #ff3b2fbb}
#iba-arcade2 .a2-time b{color:#ffc23a;text-shadow:0 0 12px #ffc23abb}
#iba-arcade2 .a2-p2 b{color:#36e07a;text-shadow:0 0 12px #36e07abb}
#iba-arcade2.two .a2-p2 b{color:#3fb8ff;text-shadow:0 0 12px #3fb8ffbb}
#iba-arcade2 .a2-cell.off b{opacity:.35;text-shadow:none}
#iba-arcade2 .a2-play{position:absolute;inset:0;touch-action:none;cursor:grab}
#iba-arcade2 .a2-play.dragging{cursor:grabbing}
#iba-arcade2 .a2-bar{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);display:flex;gap:8px;align-items:center;padding:8px 10px;background:#0d1620dd;border:1px solid #39586a;border-radius:12px}
#iba-arcade2 .a2-bar button{min-height:36px;border:1px solid #456474;border-radius:8px;color:inherit;background:#1a3040;padding:4px 14px;font:inherit;cursor:pointer}
#iba-arcade2 .a2-bar button[aria-pressed=true]{background:#2c6b56;border-color:#5ec79f}
#iba-arcade2 .a2-balls{display:flex;gap:5px;padding:0 6px}
#iba-arcade2 .a2-balls i{width:16px;height:16px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#ffb067,#d4591a 60%,#8a3510);box-shadow:inset 0 0 0 1px #0005}
#iba-arcade2 .a2-balls i.out{background:#26323d;box-shadow:inset 0 0 0 1px #4a5a68}
#iba-arcade2 .a2-msg{position:absolute;left:50%;top:22px;transform:translateX(-50%);padding:6px 16px;border-radius:999px;background:#0d1620cc;font-weight:700;white-space:nowrap;pointer-events:none}
#iba-arcade2 .a2-msg.good{color:#73f5ab}#iba-arcade2 .a2-msg.over{color:#ffc23a}
#iba-arcade2 .a2-pop{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);font:900 64px system-ui;color:#73f5ab;text-shadow:0 4px 18px #000a;pointer-events:none;animation:a2pop .9s ease-out forwards}
@keyframes a2pop{from{opacity:0;transform:translate(-50%,-30%) scale(.6)}20%{opacity:1;transform:translate(-50%,-50%) scale(1.1)}to{opacity:0;transform:translate(-50%,-110%) scale(1)}}
#iba-arcade2 .a2-aim{position:absolute;pointer-events:none;left:0;top:0;width:100%;height:100%}
#iba-arcade2 .a2-meter{position:absolute;left:44px;bottom:150px;width:14px;height:180px;border-radius:8px;background:#0d1620cc;border:1px solid #39586a;overflow:hidden;pointer-events:none;opacity:0;transition:opacity .2s}
#iba-arcade2 .a2-meter i{position:absolute;left:0;right:0;bottom:0;background:linear-gradient(#ff3b2f,#ffc23a,#36e07a)}
#iba-arcade2 .a2-meter.on{opacity:1}
#iba-arcade2 .a2-meter.arc{left:22px}
#iba-arcade2 .a2-meter.arc i{background:linear-gradient(#7fd3ff,#3fb8ff)}
#iba-arcade2 .a2-meter span{position:absolute;bottom:-18px;left:50%;transform:translateX(-50%);font:700 9px system-ui;color:#9fb0bf}
#iba-arcade2 .a2-help{position:absolute;left:18px;bottom:22px;max-width:270px;font:500 12px/1.45 system-ui;color:#c5d1db;background:#0d1620bb;padding:8px 10px;border-radius:10px;pointer-events:none}
#iba-arcade2.hockey .a2-msg:empty{display:none}
#iba-arcade2.hockey .a2-msg{max-width:calc(100% - 32px);white-space:normal;text-align:center}
#iba-arcade2.hockey [hidden]{display:none!important}
#iba-arcade2.hockey .a2-cell b{display:block}
#iba-arcade2.hockey .a2-p1 b{color:#46c8ff;text-shadow:0 0 12px #1fb8ff99}
#iba-arcade2.hockey .a2-p2 b{color:#ff83e8;text-shadow:0 0 12px #ff3fd899}
#iba-arcade2.hockey .a2-pop{font-size:clamp(28px,7vw,64px);width:100%;text-align:center}
#iba-arcade2 .hk-setup{position:absolute;left:50%;top:48%;transform:translate(-50%,-50%);width:min(420px,calc(100% - 32px));padding:20px;box-sizing:border-box;text-align:center;background:#0d1620f5;border:1px solid #49768a;border-radius:14px;box-shadow:0 16px 60px #0009}
#iba-arcade2 .hk-setup h2{margin:0;font-size:23px}
#iba-arcade2 .hk-target{display:flex;justify-content:center;align-items:center;gap:10px;margin:14px 0}
#iba-arcade2 .hk-look{display:flex;justify-content:center;gap:14px;margin:-4px 0 14px}#iba-arcade2 .hk-look label{display:flex;align-items:center;gap:6px}
#iba-arcade2 .hk-demo{position:relative;width:108px;height:126px;margin:12px auto;background:linear-gradient(transparent 49%,#526f82 49% 51%,transparent 51%),#152c3a;border:2px solid #526f82;border-radius:9px}
#iba-arcade2 .hk-demo::before,#iba-arcade2 .hk-demo::after{content:'';position:absolute;left:35%;width:30%;height:3px;background:#ff83e8;box-shadow:0 0 7px #ff83e8}
#iba-arcade2 .hk-demo::before{top:-2px}
#iba-arcade2 .hk-demo::after{bottom:-2px;background:#46c8ff;box-shadow:0 0 7px #46c8ff}
#iba-arcade2 .hk-demo-pad{position:absolute;left:44px;top:90px;width:20px;height:20px;border-radius:50%;background:#46c8ff;box-shadow:inset 0 0 0 5px #1978a3;animation:hk-demo-pad 3.2s ease-in-out infinite}
#iba-arcade2 .hk-demo-pad.opponent{left:66px;top:21px;background:#ff83e8;box-shadow:inset 0 0 0 5px #a4418e;animation:none}
#iba-arcade2 .hk-demo-puck{position:absolute;left:49px;top:74px;width:10px;height:10px;border-radius:50%;background:#ff575a;animation:hk-demo-puck 3.2s linear infinite}
#iba-arcade2 .hk-demo-cursor{position:absolute;left:61px;top:97px;color:#fff;font-size:19px;line-height:1;animation:hk-demo-pad 3.2s ease-in-out infinite}
@keyframes hk-demo-pad{0%,10%,100%{transform:translate(-23px,14px)}30%{transform:translate(0,8px)}42%,70%{transform:translate(0,-7px)}}
@keyframes hk-demo-puck{0%,40%{transform:translateY(0);opacity:1}67%{transform:translateY(-80px);opacity:1}68%,94%{transform:translateY(-80px);opacity:0}95%,100%{transform:translateY(0);opacity:1}}
@media(prefers-reduced-motion:reduce){#iba-arcade2 .hk-demo *{animation:none}}
#iba-arcade2 .hk-setup button,#iba-arcade2 .hk-setup select{min-height:42px;padding:6px 12px;border-radius:8px;border:1px solid #49768a;background:#183548;color:#fff;font:inherit}
#iba-arcade2 .hk-setup button{cursor:pointer}
#iba-arcade2 .hk-setup form{display:grid;gap:7px;margin-top:14px;text-align:left}
#iba-arcade2 .hk-notice{margin:12px 0 0;color:#c5d1db}
#iba-arcade2 .hk-notice:empty{display:none}
@media (max-width:700px){#iba-arcade2 .a2-cell{min-width:78px;padding:2px 6px}#iba-arcade2 .a2-cell b{font-size:32px}#iba-arcade2 .a2-help{display:none}#iba-arcade2 .a2-msg{top:100px}#iba-arcade2 .a2-board{left:50%;transform:translateX(-50%)}}
`;
function css() { if (document.getElementById('iba-arcade2-css')) return; const st = document.createElement('style'); st.id = 'iba-arcade2-css'; st.textContent = CSS; document.head.append(st); }
function say(text, kind) { if (!dialog) return; const m = dialog.querySelector('.a2-msg'); m.textContent = text; m.className = 'a2-msg ' + (kind || ''); }
function pop(text) { if (!dialog) return; const e = document.createElement('div'); e.className = 'a2-pop'; e.textContent = text; e.addEventListener('animationend', () => e.remove()); dialog.append(e); }
function hud() {
  if (!dialog || !active) return;
  const s = active.game, two = s.mode === 2;
  dialog.classList.toggle('two', two);
  const set = (sel, label, val, on) => { const c = dialog.querySelector(sel); c.querySelector('small').textContent = label; c.querySelector('b').textContent = val; c.classList.toggle('off', !on); };
  set('.a2-p1', two ? 'PLAYER 1' : 'SCORE', String(two ? s.scores[0] : s.score).padStart(3, '0'), !two || s.turn === 0);
  set('.a2-time', s.state === 'over' ? 'GAME OVER' : s.state === 'play' && s.time <= BONUS_SECONDS ? 'BONUS x3' : 'TIME', String(Math.ceil(s.time)).padStart(2, '0'), true);
  set('.a2-p2', two ? 'PLAYER 2' : 'BEST', String(two ? s.scores[1] : best).padStart(3, '0'), !two || s.turn === 1);
  const balls = dialog.querySelectorAll('.a2-balls i');
  const ready = active.balls.filter((b) => b.state === 'tray').length;
  balls.forEach((e, i) => e.classList.toggle('out', i >= ready));
  dialog.querySelector('[data-mode="1"]').setAttribute('aria-pressed', String(!two));
  dialog.querySelector('[data-mode="2"]').setAttribute('aria-pressed', String(two));
}
let hudBalls = -1;

function throwBall(cab, b, aim, arc, power) {
  // aim: -1..1 (left..right on screen), arc: 0..1 (flat..high), power: 0..1.4
  const theta = (32 + 24 * arc) * Math.PI / 180;
  const phi = aim * 11 * Math.PI / 180;
  const speed = 2.9 + 3.3 * power;
  if (b.holdAt) b.p.copy(b.holdAt);
  b.state = 'live'; b.age = 0; b.scored = false; b.still = 0; b.lost = false;
  b.vel.set(-Math.cos(theta) * Math.cos(phi) * speed, Math.sin(theta) * speed, -Math.sin(phi) * Math.cos(theta) * speed);
  const s = cab.game;
  if (s.state === 'ready' || s.state === 'over') { if (s.state === 'over' && s.mode === 2) s.turn = 0; startGame(cab); }
  s.shots++;
  hud();
}

function open(cab, c) {
  ctx = c || ctx;
  if (cab?.kind === 'hockey') return openHockey(cab);
  if (dialog) { const d = dialog; const f = d.onclose; d.onclose = null; d.close(); f?.(); }
  css();
  active = cab;
  ctx.leaveWalking();
  const office = ctx.office() || document.body;
  dialog = document.createElement('dialog');
  dialog.id = 'iba-arcade2';
  dialog.setAttribute('aria-label', 'Basketball arcade');
  dialog.innerHTML = '<div class="a2-play" aria-hidden="true"></div><svg class="a2-aim" aria-hidden="true"></svg>' +
    '<div class="a2-board" role="status" aria-live="polite"><div class="a2-cell a2-p1"><small></small><b></b></div><div class="a2-cell a2-time"><small></small><b></b></div><div class="a2-cell a2-p2"><small></small><b></b></div></div>' +
    '<p class="a2-msg"></p><div class="a2-meter arc"><i></i><span>ARC</span></div><div class="a2-meter pow"><i></i><span>POWER</span></div>' +
    '<p class="a2-help">Press on the screen and <b>push toward the basket</b>, then let go. Push left or right to aim. A longer push throws higher, a faster push throws harder. Keyboard: ←/→ aim, ↑/↓ arc, hold Space for power.</p>' +
    '<div class="a2-bar"><span class="a2-balls" title="Balls in the tray"><i></i><i></i><i></i><i></i></span>' +
    '<button type="button" data-mode="1">1 Player</button><button type="button" data-mode="2">2 Players</button><button type="button" data-new>New game</button><button type="button" data-close>Close</button></div>';
  office.append(dialog);
  const play = dialog.querySelector('.a2-play'), svg = dialog.querySelector('.a2-aim');
  const meterArc = dialog.querySelector('.a2-meter.arc'), meterPow = dialog.querySelector('.a2-meter.pow');
  let drag = null, kAim = 0, kArc = .55, kPow = 0, kHold = null;
  const takeBall = () => {
    const ready = cab.balls.filter((b) => b.state === 'tray').sort((a, b) => Math.abs(TRAY_W[a.slot]) - Math.abs(TRAY_W[b.slot]));
    if (!ready.length) { say('Wait for a ball to roll back.', ''); return null; }
    const b = ready[0]; b.state = 'held'; b.holdAt = new T.Vector3(HOLD.u, HOLD.v, 0); b.mesh.rotation.set(0, 0, 0); hud();
    return b;
  };
  const drop = (b) => { if (b && b.state === 'held') { b.state = 'settle'; b.from = b.p.clone(); b.k = 0; b.slot = freeSlot(cab); } hud(); };
  function shape(e) {
    const dx = e.clientX - drag.x0, dy = drag.y0 - e.clientY, H = innerHeight;
    const aim = Math.max(-1, Math.min(1, dx / (H * .22)));
    const arc = Math.max(0, Math.min(1, dy / (H * .38)));
    return { dx, dy, aim, arc };
  }
  function drawAim(e) {
    svg.innerHTML = drag ? `<line x1="${drag.x0}" y1="${drag.y0}" x2="${e.clientX}" y2="${e.clientY}" stroke="#a8ebff" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 8"/><circle cx="${drag.x0}" cy="${drag.y0}" r="16" fill="none" stroke="#ffb067" stroke-width="3"/><circle cx="${e.clientX}" cy="${e.clientY}" r="9" fill="#ffb067"/>` : '';
  }
  play.onpointerdown = (e) => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const b = takeBall(); if (!b) return;
    ac()?.resume?.();
    drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, b, trail: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }] };
    play.setPointerCapture(e.pointerId); play.classList.add('dragging');
    meterArc.classList.add('on'); meterPow.classList.add('on'); drawAim(e);
  };
  play.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const now = e.timeStamp;
    drag.trail.push({ x: e.clientX, y: e.clientY, t: now });
    while (drag.trail.length > 2 && now - drag.trail[0].t > 400) drag.trail.shift();
    const sh = shape(e);
    // the ball follows the hand a little: left/right and up while pushing
    drag.b.holdAt.set(HOLD.u - sh.arc * .12, HOLD.v + sh.arc * .14, -sh.aim * .12);
    meterArc.querySelector('i').style.height = (sh.arc * 100) + '%';
    meterPow.querySelector('i').style.height = (Math.min(1, speedOf(drag) / 1.4) * 100) + '%';
    drawAim(e);
  };
  function speedOf(d) {
    const a = d.trail[0], z = d.trail[d.trail.length - 1], dt = Math.max(16, z.t - a.t) / 1000;
    const up = (a.y - z.y) / dt; // px / s toward the top of the screen
    return Math.max(0, up / (innerHeight * 2.6));
  }
  play.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    const d = drag;
    // power = how fast the hand was moving just before letting go (the last 110 ms of the push)
    const last = d.trail[d.trail.length - 1];
    if (Math.hypot(e.clientX - last.x, e.clientY - last.y) > 2) d.trail.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    const end = d.trail[d.trail.length - 1].t;
    while (d.trail.length > 2 && end - d.trail[0].t > 110) d.trail.shift();
    const sh = shape(e), power = Math.min(1.4, speedOf(d));
    drag = null; play.classList.remove('dragging'); svg.innerHTML = '';
    meterArc.classList.remove('on'); meterPow.classList.remove('on');
    if (sh.dy < 25 || power < .08) { drop(d.b); say('Push the ball toward the basket and let go.', ''); return; }
    throwBall(cab, d.b, sh.aim, sh.arc, power);
    say('', '');
  };
  play.onpointercancel = () => { if (drag) { drop(drag.b); drag = null; play.classList.remove('dragging'); svg.innerHTML = ''; meterArc.classList.remove('on'); meterPow.classList.remove('on'); } };
  dialog.addEventListener('keydown', (e) => {
    if (e.target.closest('button') && (e.key === 'Enter' || e.key === ' ')) return;
    if (e.key === 'ArrowLeft') kAim = Math.max(-1, kAim - .1);
    else if (e.key === 'ArrowRight') kAim = Math.min(1, kAim + .1);
    else if (e.key === 'ArrowUp') kArc = Math.min(1, kArc + .05);
    else if (e.key === 'ArrowDown') kArc = Math.max(0, kArc - .05);
    else if (e.key === ' ' && !kHold && !e.repeat) { const b = takeBall(); if (b) { kHold = { b, t: performance.now() }; meterPow.classList.add('on'); meterArc.classList.add('on'); } }
    else return;
    e.preventDefault();
    meterArc.querySelector('i').style.height = (kArc * 100) + '%';
    if (kHold) kHold.b.holdAt.set(HOLD.u, HOLD.v, -kAim * .12);
    say('Aim ' + (kAim === 0 ? 'centre' : (kAim < 0 ? 'left ' : 'right ') + Math.round(Math.abs(kAim) * 10)) + ' · arc ' + Math.round(kArc * 10), '');
  });
  dialog.addEventListener('keyup', (e) => {
    if (e.key !== ' ' || !kHold) return;
    e.preventDefault();
    const held = (performance.now() - kHold.t) / 1000; kPow = Math.min(1.4, held / .9);
    throwBall(cab, kHold.b, kAim, kArc, kPow); kHold = null; meterPow.classList.remove('on'); meterArc.classList.remove('on');
  });
  const powTick = () => { if (!dialog) return; if (kHold) meterPow.querySelector('i').style.height = Math.min(100, (performance.now() - kHold.t) / 9 / 1.4) + '%'; requestAnimationFrame(powTick); };
  requestAnimationFrame(powTick);
  dialog.querySelectorAll('[data-mode]').forEach((btn) => btn.onclick = () => { cab.game = newGame(+btn.dataset.mode); drawBoard(cab); hud(); say(btn.dataset.mode === '2' ? 'Player 1 first. Throw to start.' : 'Beat your best. Throw to start.', ''); });
  dialog.querySelector('[data-new]').onclick = () => { cab.game = newGame(cab.game.mode); drawBoard(cab); hud(); say('Throw to start.', ''); };
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.onclose = () => {
    if (drag) drop(drag.b);
    if (kHold) drop(kHold.b);
    dialog.remove(); dialog = null; active = null; ctx.hideMe?.(false);
    ctx.camera.fov = cab.savedFov || ctx.camera.fov; ctx.camera.updateProjectionMatrix();
    if (cab.savedMin != null) ctx.controls.minDistance = cab.savedMin;
    ctx.characterView?.();
  };
  // camera: standing at the machine, looking down the ramp at the hoop
  cab.savedFov = ctx.camera.fov;
  cab.savedMin = ctx.controls.minDistance; ctx.controls.minDistance = .3; // the office camera normally stays a few metres away
  ctx.camera.fov = innerWidth < innerHeight ? 72 : 58; ctx.camera.updateProjectionMatrix();
  // eye just in front of your own character's face, so you look over the ball down the ramp at the hoop
  const eye = toWorld(cab, 1.62, 1.80, 0, new T.Vector3()), look = toWorld(cab, -.98, 1.12, 0, new T.Vector3());
  cab.room.updateWorldMatrix(true, false); cab.room.localToWorld(eye); cab.room.localToWorld(look); // the machine can be moved in Build basement
  ctx.flyTo(look, eye); ctx.hideMe?.(true);
  dialog.showModal();
  play.focus?.();
  hud();
  say(cab.game.state === 'play' ? 'Game on!' : cab.game.mode === 2 ? 'Player ' + (cab.game.turn + 1) + ', throw to start.' : 'Throw to start a 60 second game.', '');
}


/* ================================================================ AIR HOCKEY (martin 2026-12-07)
   Table-local: x along the table (you at +x, IRIS at -x), z across. Mouse / finger moves your paddle on your half. */
const hockeys = [];
const PUCK_R = .04, PAD_R = .065, GOAL_HALF = .2;
const HOCKEY_TARGETS = [3, 5, 7, 10, 15];
// p366 (martin): pick the table and puck colours; kept on this PC (default: white table, black puck)
const HK_TABLES = { White: ['#e9f3fb', '#c9dbe8'], Black: ['#15171d', '#2b2f3a'], Blue: ['#1d4fa8', '#2f66c6'], Red: ['#a3202e', '#c03444'], Green: ['#1e7448', '#2b8f5d'], Purple: ['#4a2a8a', '#5f3ca8'] };
const HK_PUCKS = { Black: [0x121316, 0x000000, 0x3c4048], Red: [0xff2a2a, 0x550000, 0x801e24], Yellow: [0xffd21f, 0x4a3a00, 0x9a7a10], Green: [0x2ee86e, 0x0a4a20, 0x1a7a40], Blue: [0x2a7dff, 0x0a2a66, 0x1a4a9a], White: [0xf4f6fa, 0x202020, 0x9aa0aa] };
const HK_LOOK_KEY = 'iba-hockey-look-v1';
function hkLook() { let v = {}; try { v = JSON.parse(localStorage.getItem(HK_LOOK_KEY) || '{}') || {}; } catch (_) {} return { table: HK_TABLES[v.table] ? v.table : 'White', puck: HK_PUCKS[v.puck] ? v.puck : 'Black' }; }
function hkApplyLook(h, look = hkLook()) {
  if (h.setTop) h.setTop(...HK_TABLES[look.table]);
  // p367 (martin): the puck must always stand out - a black puck on a dark table (or a puck the same colour as the table) turns glowing white
  const dark = (hex) => { const n = parseInt(hex.slice(1), 16); return (.299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255)) / 255 < .35; };
  const clash = look.puck === look.table || look.puck === 'Black' && dark(HK_TABLES[look.table][0]) || look.puck === 'White' && !dark(HK_TABLES[look.table][0]);
  const puck = clash ? (look.puck === 'White' ? 'Black' : 'White') : look.puck;
  const [c, e0, ring] = HK_PUCKS[puck], e = clash && puck === 'White' ? 0x9fe8ff : e0, m = h.puck?.material;
  if (m) { m.color.setHex(c); m.emissive.setHex(e); m.emissiveIntensity = e ? .6 : 0; m.roughness = puck === 'Black' ? .55 : .35; }
  h.puck?.children[0]?.material?.color.setHex(ring);
}
const DEFAULT_HOCKEY_TARGET = 10;
let hk = null; // the open game
function attachHockey(h, c) {
  ctx = c || ctx; T = ctx.THREE;
  if (h.ready) return; h.ready = true;
  const y = h.origin.y + h.H;
  const mk = (geo, color, emissive) => { const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color, roughness: .35, metalness: .1, emissive: emissive || 0, emissiveIntensity: emissive ? .6 : 0 })); m.castShadow = true; h.room.add(m); return m; };
  const mallet = (color) => { const g = new T.Group(); const base = new T.Mesh(new T.CylinderGeometry(PAD_R, PAD_R, .022, 28), new T.MeshStandardMaterial({ color, roughness: .3, emissive: color, emissiveIntensity: .25 }));
    const knob = new T.Mesh(new T.CylinderGeometry(.025, .031, .061, 20), new T.MeshStandardMaterial({ color, roughness: .3 }));
    const felt = new T.Mesh(new T.CylinderGeometry(PAD_R, PAD_R, .004, 28), new T.MeshStandardMaterial({ color: 0x23374b, roughness: .95 }));
    const rim = new T.Mesh(new T.TorusGeometry(PAD_R - .004, .002, 8, 28), base.material);
    rim.rotation.x = Math.PI / 2; rim.position.y = .022;
    felt.position.y = .002; base.position.y = .013; knob.position.y = .05; g.add(felt, base, rim, knob); h.room.add(g); return g; };
  h.puck = mk(new T.CylinderGeometry(PUCK_R, PUCK_R, .012, 28), 0xff2a2a, 0x550000);
  const puckRing = new T.Mesh(new T.TorusGeometry(PUCK_R - .007, .001, 6, 28), new T.MeshStandardMaterial({ color: 0x801e24, roughness: .76 }));
  puckRing.rotation.x = Math.PI / 2; puckRing.position.y = .006; h.puck.add(puckRing);
  h.me = mallet(0x1fb8ff); h.cpu = mallet(0xff3fd8);
  hkApplyLook(h);
  h.y = y;
  h.s = { px: 0, pz: 0, vx: 0, vz: 0, mx: h.L / 2 - .2, mz: 0, mvx: 0, mvz: 0, cx: -h.L / 2 + .2, cz: 0, cvx: 0, cvz: 0, tx: h.L / 2 - .2, tz: 0, me: 0, iris: 0, state: 'idle', serveAt: 0, wait: 0 };
  // LED score board on a post at the IRIS end
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 160;
  const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace;
  const board = new T.Group();
  const face = new T.Mesh(new T.PlaneGeometry(.75, .234), new T.MeshBasicMaterial({ map: texture, toneMapped: false })); face.rotation.y = Math.PI / 2; face.position.x = .021;
  board.add(new T.Mesh(new T.BoxGeometry(.04, .27, .8), new T.MeshStandardMaterial({ color: 0x15181d, roughness: .5 })), face);
  // martin: on the long side, so two players at the ends see each other's face (not the board)
  board.rotation.y = -Math.PI / 2; board.position.set(0, h.origin.y + 1.45, -h.W / 2 - .3); h.room.add(board);
  const post = new T.Mesh(new T.CylinderGeometry(.02, .02, 1.3, 10), new T.MeshStandardMaterial({ color: 0x15181d })); post.position.set(0, h.origin.y + .65, -h.W / 2 - .3); h.room.add(post);
  h.board = { canvas, ctx: canvas.getContext('2d'), texture };
  drawHockeyBoard(h); placeHockey(h);
  hockeys.push(h);
}
function drawHockeyBoard(h) {
  const g = h.board.ctx, s = h.s;
  g.fillStyle = '#07090c'; g.fillRect(0, 0, 512, 160); g.strokeStyle = '#2b3440'; g.lineWidth = 8; g.strokeRect(4, 4, 504, 152);
  g.textAlign = 'center';
  for (const [x, label, val, col] of [[128, h.p2 ? h.p2 : 'IRIS', s.iris, '#ff3fd8'], [384, 'YOU', s.me, '#1fb8ff']]) {
    g.font = '700 24px system-ui'; g.fillStyle = '#d9e2ea'; g.fillText(label.toUpperCase().slice(0, 10), x, 40);
    g.font = '700 96px "Courier New", monospace'; g.shadowColor = col; g.shadowBlur = 20; g.fillStyle = col; g.fillText(String(val), x, 136); g.shadowBlur = 0;
  }
  g.fillStyle = '#2b3440'; g.fillRect(254, 20, 4, 120);
  h.board.texture.needsUpdate = true;
}
function placeHockey(h) {
  const s = h.s, y = h.y, f = h.flip ? -1 : 1; // the 2-player guest plays from the far end: its game is turned round
  h.puck.position.set(f * s.px, y + .007, f * s.pz);
  h.me.position.set(f * s.mx, y, f * s.mz); h.cpu.position.set(f * s.cx, y, f * s.cz);
  h.me.rotation.y = h.cpu.rotation.y = h.flip ? Math.PI : 0;
}
// camera at my end of the table, and my avatar stands there facing the table (so the other player sees my face)
function hockeyCam(h) {
  const f = h.flip ? -1 : 1;
  const rect = ctx.canvasRect?.() || { top: 0, bottom: innerHeight, width: innerWidth, height: innerHeight };
  // martin: the whole table (both goals) must sit between the score board on top and the Close bar at the bottom,
  // never under them. Search the lowest camera that fits the table into that free band.
  // free band: below the score board, above the Close bar / view buttons, left of the side panel when it covers the view
  const vis = (el) => { const r = el && el.getBoundingClientRect(); return r && r.width && r.height && getComputedStyle(el).visibility !== 'hidden' ? r : null; };
  let botEdge = rect.bottom - 84, rightEdge = rect.right ?? rect.width;
  for (const el of [dialog?.querySelector('.a2-bar'), document.querySelector('#iba-office .iba-real-zoom')]) { const r = vis(el); if (r && r.top > rect.top + rect.height / 2) botEdge = Math.min(botEdge, r.top - 10); }
  const side = vis(document.querySelector('#iba-office .iba-off-side'));
  if (side && side.left > (rect.left ?? 0) + rect.width * .4 && side.left < rightEdge && side.top < rect.top + rect.height / 2) rightEdge = side.left - 10;
  // martin: straight above the table (no sideways slant). The camera stays centred on the table; the picture is
  // moved into the free band with a view offset, and the lowest height that still fits the whole table is used.
  const left = rect.left ?? 0, bandTop = rect.top + 92, bandL = left + 10;
  const bandW = Math.max(200, rightEdge - bandL), bandH = Math.max(200, botEdge - bandTop);
  const cam = new T.PerspectiveCamera(ctx.camera.fov, rect.width / (rect.height || 1), .05, 50);
  const ends = [[h.L / 2 + .07, h.W / 2 + .06], [h.L / 2 + .07, -h.W / 2 - .06], [-h.L / 2 - .07, h.W / 2 + .06], [-h.L / 2 - .07, -h.W / 2 - .06]];
  const q = new T.Vector3(), lim = (n) => n * .96;
  const TILT = .3; // the eye a little toward my end, so my side is nearer the bottom of the screen
  let height = 6;
  for (let ht = 1.4; ht <= 6.01; ht += .05) {
    cam.position.set(f * TILT, h.y + ht, 0); cam.up.set(0, 1, 0); cam.lookAt(0, h.y, 0); cam.updateMatrixWorld(true);
    let lo = 9, hi = -9, ok = true;
    for (const [x, z] of ends) { q.set(f * x, h.y, f * z).project(cam); if (Math.abs(q.x) * rect.width / 2 > lim(bandW / 2)) { ok = false; break; } lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); }
    if (ok && (hi - lo) * rect.height / 2 <= lim(bandH)) { height = ht; break; }
  }
  cam.position.set(f * TILT, h.y + height, 0); cam.lookAt(0, h.y, 0); cam.updateMatrixWorld(true);
  let lo = 9, hi = -9; for (const [x, z] of ends) { q.set(f * x, h.y, f * z).project(cam); lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); }
  const tableMidPx = (1 - (lo + hi) / 2) / 2 * rect.height; // where the table's middle lands without an offset (px from the canvas top)
  const bandMidX = bandL + bandW / 2 - left, bandMidY = bandTop + bandH / 2 - rect.top;
  ctx.camera.setViewOffset(rect.width, rect.height, rect.width / 2 - bandMidX, tableMidPx - bandMidY, rect.width, rect.height);
  ctx.camera.updateProjectionMatrix();
  const eye = new T.Vector3(f * TILT, h.y + height, 0), look = new T.Vector3(0, h.y, 0);
  h.room.updateWorldMatrix(true, false); h.room.localToWorld(eye); h.room.localToWorld(look);
  ctx.flyTo(look, eye);
  if (ctx.standAt) {
    const back = h.room.localToWorld(new T.Vector3(f * (h.L / 2 + 1.1), h.origin.y, 0)), spot = h.room.localToWorld(new T.Vector3(f * (h.L / 2 + .7), h.origin.y, 0));
    ctx.standAt(back.x, back.z); clearTimeout(h.standT); h.standT = setTimeout(() => { if (hk === h) ctx.standAt(spot.x, spot.z); }, 700);
  }
}
function hockeyServe(h, toward) {
  const s = h.s; s.px = toward > 0 ? .25 : -.25; s.pz = 0; s.vx = 0; s.vz = 0; s.state = 'play';
  h.irisSwing = false; h.deadPuckTime = 0;
  if (hk === h) say(toward > 0 ? 'Your serve.' : `${h.p2 || 'Iris'} serves.`, '');
}
function paddleHit(s, px, pz, pvx, pvz) {
  const dx = s.px - px, dz = s.pz - pz, d = Math.hypot(dx, dz), min = PUCK_R + PAD_R;
  if (d >= min) return false;
  const nx = d > 1e-6 ? dx / d : px > 0 ? -1 : 1, nz = d > 1e-6 ? dz / d : 0;
  s.px = px + nx * min; s.pz = pz + nz * min;
  const rvx = s.vx - pvx, rvz = s.vz - pvz, vn = rvx * nx + rvz * nz;
  if (vn >= 0) return false;
  const tangent = (-pvx * nz + pvz * nx) * .12;
  s.vx -= 1.86 * vn * nx + tangent * nz;
  s.vz -= 1.86 * vn * nz - tangent * nx;
  const sp = Math.hypot(s.vx, s.vz); if (sp > 7) { s.vx *= 7 / sp; s.vz *= 7 / sp; }
  return true;
}
function movePaddle(s, key, tx, tz, maxSpeed, dt, xmin, xmax, h) {
  const zmax = h.W / 2 - PAD_R;
  tx = Math.max(xmin, Math.min(xmax, tx)); tz = Math.max(-zmax, Math.min(zmax, tz));
  const x = s[key + 'x'], z = s[key + 'z'], dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz), step = Math.min(d, maxSpeed * dt);
  const nx = d > 1e-6 ? x + dx / d * step : x, nz = d > 1e-6 ? z + dz / d * step : z;
  s[key + 'vx'] = (nx - x) / dt; s[key + 'vz'] = (nz - z) / dt; s[key + 'x'] = nx; s[key + 'z'] = nz;
}
function tickHockey(h, dt) {
  const s = h.s, L2 = h.L / 2, W2 = h.W / 2;
  const guest = h.net?.role === 'guest';
  if (s.state === 'goal' && !guest) { s.wait -= dt; if (s.wait <= 0) hockeyServe(h, s.serveTo); }
  if (!h.net && s.state === 'play') {
    h.deadPuckTime = Math.hypot(s.vx, s.vz) < .12 ? (h.deadPuckTime || 0) + dt : 0;
    if (h.deadPuckTime >= 5) {
      // Restart a stalled solo rally from the center toward the player.
      s.px = 0; s.pz = 0; s.vx = 1.45; s.vz = .32;
      h.deadPuckTime = 0; h.irisSwing = false;
      if (hk === h) say('Puck back in play.', '');
    }
  }
  const steps = Math.max(1, Math.ceil(dt / (1 / 240))), k = dt / steps;
  for (let i = 0; i < steps; i++) {
    // your paddle follows the pointer (fast), IRIS's paddle plays (slower, beatable)
    if (!h.remote) movePaddle(s, 'm', s.tx, s.tz, 9, k, PAD_R + .02, L2 - PAD_R, h);
    if (h.net) movePaddle(s, 'c', h.net.tx, h.net.tz, 5, k, -L2 + PAD_R, -PAD_R - .02, h); // the other person's paddle
    else {
      const defend = s.px > 0 || s.vx > .3;
      let tx = defend ? -L2 + .18 : Math.min(-PAD_R - .02, s.px - .06), tz = defend ? Math.max(-.22, Math.min(.22, s.pz * .6)) : s.pz;
      if (s.state === 'play' && !defend && s.px < 0 && Math.hypot(s.vx, s.vz) < 1.2) {
        // Get behind the puck, then follow through. Near the back rail, play it off the rail.
        const direction = s.px - .12 < -L2 + PAD_R ? -1 : 1;
        const setupX = s.px - direction * .12;
        const setupZ = Math.max(-W2 + PAD_R, Math.min(W2 - PAD_R, s.pz));
        if (Math.hypot(s.cx - setupX, s.cz - setupZ) < .018) h.irisSwing = true;
        tx = h.irisSwing ? s.px + direction * .12 : setupX;
        tz = setupZ;
      } else h.irisSwing = false;
      movePaddle(s, 'c', tx, tz, 2.6, k, -L2 + PAD_R, -PAD_R - .02, h);
    }
    if (s.state !== 'play') continue;
    s.px += s.vx * k; s.pz += s.vz * k;
    s.vx *= 1 - .12 * k; s.vz *= 1 - .12 * k;
    if (s.pz > W2 - PUCK_R) { s.pz = W2 - PUCK_R; s.vz = -Math.abs(s.vz) * .9; tock(.4); }
    if (s.pz < -W2 + PUCK_R) { s.pz = -W2 + PUCK_R; s.vz = Math.abs(s.vz) * .9; tock(.4); }
    for (const side of [1, -1]) {
      if (s.px * side > L2 - PUCK_R) {
        if (Math.abs(s.pz) < GOAL_HALF - PUCK_R) { if (s.px * side > L2 + PUCK_R) { if (guest) { s.vx = s.vz = 0; s.px = side * (L2 + PUCK_R); } else hockeyGoal(h, side > 0 ? 'iris' : 'me'); break; } }
        else { s.px = side * (L2 - PUCK_R); s.vx = -side * Math.abs(s.vx) * .9; tock(.4); }
      }
    }
    if (s.state !== 'play') continue;
    if (paddleHit(s, s.mx, s.mz, s.mvx, s.mvz)) tock(.8);
    if (paddleHit(s, s.cx, s.cz, s.cvx, s.cvz)) { h.irisSwing = false; tock(.8); }
  }
  placeHockey(h);
}
function hockeyGoal(h, who) {
  const s = h.s; if (s.state !== 'play') return;
  s[who]++; s.state = s[who] >= h.winAt ? 'over' : 'goal'; s.wait = 1.2; s.serveTo = who === 'me' ? -1 : 1; s.vx = s.vz = 0;
  drawHockeyBoard(h);
  if (hk === h) hockeyScore(h, who);
}
function hockeyScore(h, who) {
  const s = h.s, player = h.p2 || 'Iris', won = s.state === 'over';
  hockeyHud();
  const score = dialog.querySelector(who === 'me' ? '.a2-p1 b' : '.a2-p2 b');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    score.getAnimations?.().forEach((animation) => animation.cancel());
    score.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.35)', filter: 'brightness(1.8)' }, { transform: 'scale(1)' }], 650);
  }
  say(won ? (s.me > s.iris ? `You win ${s.me}–${s.iris}!` : `${player} wins ${s.iris}–${s.me}.`) : (who === 'me' ? 'You scored!' : `${player} scored!`), won ? 'over' : 'good');
  if (!won && !matchMedia('(prefers-reduced-motion: reduce)').matches) pop(who === 'me' ? 'GOAL!' : 'OPPONENT GOAL');
  beep(who === 'me' ? 1320 : 330, .18);
}
function tock(level) { if (hk) thud(level); }
function hockeyHud() {
  if (!dialog || !hk) return; const s = hk.s;
  dialog.querySelector('.a2-p1 b').textContent = String(s.me).padStart(2, '0');
  dialog.querySelector('.a2-p2 b').textContent = String(s.iris).padStart(2, '0');
  dialog.querySelector('.a2-p2 small').textContent = (hk.p2 || 'IRIS').toUpperCase();
  dialog.querySelector('.a2-time b').textContent = hk.net?.role === 'guest' && !hk.net.ready ? '–' : hk.winAt;
  const next = dialog.querySelector('[data-new]');
  next.hidden = hk.s.state !== 'over';
  next.textContent = hk.net?.role === 'guest' ? 'Request rematch' : 'Rematch';
}
function resetHockey(h) {
  const s = h.s;
  Object.assign(s, { me: 0, iris: 0, state: 'idle', px: 0, pz: 0, vx: 0, vz: 0, mx: h.L / 2 - .2, mz: 0, cx: -h.L / 2 + .2, cz: 0, tx: h.L / 2 - .2, tz: 0 });
  drawHockeyBoard(h); placeHockey(h); hockeyHud();
}
function startHockey(h) { resetHockey(h); hockeyServe(h, 1); }
function pickHockeyOpponent(h, key, grant, role, name) {
  h.net = { key, grant, role, tx: -h.L / 2 + .2, tz: 0, ready: false, rematch: 0 };
  h.p2 = name || 'Player 2'; h.flip = role === 'guest';
  ctx.hideOpponent?.(key); resetHockey(h); if (h.flip) hockeyCam(h);
  dialog.querySelector('.hk-setup').hidden = true;
  say(`Waiting for ${h.p2} to open this table.`, '');
}
function openHockey(h) {
  if (dialog) { const d = dialog; const f = d.onclose; d.onclose = null; d.close(); f?.(); }
  css(); hk = h; ctx.leaveWalking();
  h.winAt = DEFAULT_HOCKEY_TARGET;
  document.getElementById('iba-office')?.classList.add('iba-hockey-on'); // the office command bar must not cover my goal
  const office = ctx.office() || document.body;
  dialog = document.createElement('dialog'); dialog.id = 'iba-arcade2'; dialog.className = 'hockey'; dialog.setAttribute('aria-label', 'Air hockey');
  dialog.innerHTML = '<div class="a2-play" aria-hidden="true" style="cursor:none"></div>' +
    '<div class="a2-board" role="status" aria-live="polite"><div class="a2-cell a2-p1"><small>YOU</small><b>00</b></div><div class="a2-cell a2-time"><small>FIRST TO</small><b></b></div><div class="a2-cell a2-p2"><small>IRIS</small><b>00</b></div></div>' +
    '<p class="a2-msg" role="status"></p>' +
    '<section class="hk-setup" aria-label="Air hockey setup"><h2>Air hockey</h2>' +
    '<div class="hk-demo" role="img" aria-label="Move the blue mallet with your pointer or finger to hit the puck into the far goal."><span class="hk-demo-pad opponent"></span><span class="hk-demo-pad"></span><span class="hk-demo-puck"></span><span class="hk-demo-cursor" aria-hidden="true">↖</span></div>' +
    '<label class="hk-target">Points to win <select>' +
    HOCKEY_TARGETS.map((points) => `<option value="${points}"${points === h.winAt ? ' selected' : ''}>${points}</option>`).join('') +
    '</select></label>' +
    (() => { const look = hkLook(), opts = (list, on) => Object.keys(list).map((k) => `<option${k === on ? ' selected' : ''}>${k}</option>`).join(''); return `<div class="hk-look"><label>Table <select data-hk-table>${opts(HK_TABLES, look.table)}</select></label><label>Puck <select data-hk-puck>${opts(HK_PUCKS, look.puck)}</select></label></div>`; })() +
    '<button type="button" data-iris>Play Iris</button> <button type="button" data-challenge>Challenge a user</button><form hidden><label for="hk-opponent">People online</label><select id="hk-opponent" required></select><button type="submit">Send challenge</button></form><p class="hk-notice" role="status"></p></section>' +
    '<div class="a2-bar"><button type="button" data-new hidden>Rematch</button><button type="button" data-close>Close</button></div>';
  office.append(dialog);
  const play = dialog.querySelector('.a2-play');
  const toTable = (e) => {
    const r = ctx.canvasRect ? ctx.canvasRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    const rc = new T.Raycaster(); rc.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), ctx.camera);
    h.room.updateWorldMatrix(true, false);
    const plane = new T.Plane(new T.Vector3(0, 1, 0), 0).applyMatrix4(h.room.matrixWorld.clone().multiply(new T.Matrix4().makeTranslation(0, h.y, 0)));
    const pt = new T.Vector3(); if (!rc.ray.intersectPlane(plane, pt)) return; h.room.worldToLocal(pt);
    const f = h.flip ? -1 : 1; h.s.tx = f * pt.x; h.s.tz = f * pt.z;
  };
  play.onpointermove = toTable; play.onpointerdown = (e) => { ac()?.resume?.(); play.setPointerCapture?.(e.pointerId); toTable(e); };
  dialog.querySelector('[data-new]').onclick = (event) => {
    if (h.s.state !== 'over') return;
    if (h.net?.role === 'guest') { h.net.rematch++; event.currentTarget.hidden = true; say(`Rematch requested from ${h.p2}.`, ''); return; }
    if (!h.net || h.net.ready) startHockey(h);
  };
  const setup = dialog.querySelector('.hk-setup'), form = setup.querySelector('form'), select = form.querySelector('select'), notice = setup.querySelector('.hk-notice');
  setup.querySelector('.hk-target select').onchange = (event) => { h.winAt = Number(event.target.value); hockeyHud(); };
  const lookChange = () => { const look = { table: setup.querySelector('[data-hk-table]').value, puck: setup.querySelector('[data-hk-puck]').value }; try { localStorage.setItem(HK_LOOK_KEY, JSON.stringify(look)); } catch (_) {} hkApplyLook(h, look); };
  setup.querySelectorAll('[data-hk-table],[data-hk-puck]').forEach((sel) => { sel.onchange = lookChange; });
  setup.querySelector('[data-iris]').onclick = () => { setup.hidden = true; ac()?.resume?.(); startHockey(h); };
  setup.querySelector('[data-challenge]').onclick = () => {
    const net = window.ibaOfficeNet;
    if (!window.ibaBasementVisit?.canChallenge()) { notice.textContent = 'The basement host can send challenges between 8:00 AM and 6:00 PM Qatar time.'; return; }
    // p361 (martin): everyone online in chat, office open or not (people with the office open first)
    const seen = new Set(), users = [];
    for (const [key, r] of Object.entries(net.recs())) if (key !== net.key() && typeof r.x === 'number' && !r.h) { seen.add(key); users.push([key, (r.n || key) + ' · in the office']); }
    for (const p of net.online?.() || []) if (p.key !== net.key() && !seen.has(p.key)) { seen.add(p.key); users.push([p.key, p.name + ' · online']); }
    select.replaceChildren(...users.map(([key, label]) => new Option(label, key)));
    form.hidden = !users.length;
    notice.textContent = users.length ? 'Invited players get basement access until 6:00 PM Qatar time.' : 'Nobody else is online right now.';
    if (users.length) select.focus();
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    const key = select.value, grant = window.ibaBasementVisit?.challenge(key, hockeyTableKey(h));
    if (!grant) { notice.textContent = 'This player is unavailable. Refresh the list with Challenge a user.'; return; }
    ac()?.resume?.(); pickHockeyOpponent(h, key, grant, 'host', select.selectedOptions[0].textContent.replace(/ · .*$/, ''));
  };
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  const resize = () => hockeyCam(h);
  dialog.onclose = () => { document.getElementById('iba-office')?.classList.remove('iba-hockey-on'); window.removeEventListener('resize', resize); clearTimeout(h.standT); netLeave(h); dialog.remove(); dialog = null; hk = null; ctx.hideMe?.(false); ctx.camera.clearViewOffset(); ctx.camera.fov = h.savedFov || ctx.camera.fov; ctx.camera.updateProjectionMatrix(); if (h.savedMin != null) ctx.controls.minDistance = h.savedMin; ctx.characterView?.(); };
  h.savedFov = ctx.camera.fov; h.savedMin = ctx.controls.minDistance; ctx.controls.minDistance = .3;
  ctx.camera.fov = 60; ctx.camera.updateProjectionMatrix();
  h.flip = false; placeHockey(h); hockeyCam(h); ctx.hideMe?.(true); window.addEventListener('resize', resize);
  resetHockey(h); dialog.showModal();
  requestAnimationFrame(() => { if (hk === h) hockeyCam(h); }); // again once the Close bar has its real size
  const guest = window.ibaBasementVisit?.activeGuest();
  if (guest?.match && guest.table === hockeyTableKey(h)) pickHockeyOpponent(h, guest.host, guest, 'guest', guest.name);
}

/* Matches are addressed to the two invited players. The challenger simulates the puck. */
const peers = Object.create(null);
let netSq = 0, netSent = 0;
const r3 = (v) => Math.round(v * 1000) / 1000;
function hockeyTableKey(h) { return String(h.room.userData.basementPiece); }
window.addEventListener('iba-office-live', (e) => {
  const { key, rec } = e.detail || {};
  if (!key) return;
  const g = rec?.g;
  if (g?.t !== 'hk') { delete peers[key]; return; }
  const old = peers[key];
  if (old?.g.sq === g.sq && old.g.match === g.match) return;
  peers[key] = { g, bg: rec.bg, at: performance.now() };
});
function netIn(h, g) {
  const s = h.s, n = h.net;
  if (Array.isArray(g.m) && g.m.length === 2 && g.m.every(Number.isFinite)) {
    n.tx = -g.m[0]; n.tz = -g.m[1];
  }
  if (n.role === 'host') {
    if (n.seenRematch != null && g.rematch !== n.seenRematch && s.state === 'over') say(h.p2 + ' requested a rematch.', 'good');
    n.seenRematch = g.rematch;
    return;
  }
  if (Array.isArray(g.p) && g.p.length === 4 && g.p.every(Number.isFinite)) {
    const ax = -g.p[0] - g.p[2] * .06, az = -g.p[1] - g.p[3] * .06;
    const blend = g.st === 'play' && s.state === 'play' && Math.hypot(ax - s.px, az - s.pz) < .3 ? .5 : 1;
    s.px += (ax - s.px) * blend; s.pz += (az - s.pz) * blend;
    s.vx = -g.p[2]; s.vz = -g.p[3];
  }
  const target = HOCKEY_TARGETS.includes(g.win) ? g.win : DEFAULT_HOCKEY_TARGET;
  if (Array.isArray(g.sc) && g.sc.length === 2 && g.sc.every((score) => Number.isInteger(score) && score >= 0 && score <= target)) {
    const [iris, me] = g.sc;
    const scored = me > s.me ? 'me' : iris > s.iris ? 'iris' : '';
    const changed = me !== s.me || iris !== s.iris || g.st !== s.state || target !== h.winAt;
    const started = g.st === 'play' && s.state !== 'play';
    h.winAt = target; s.me = me; s.iris = iris; s.state = g.st;
    if (changed) { drawHockeyBoard(h); hockeyHud(); }
    if (scored) hockeyScore(h, scored);
    else if (started) say('Puck in play.', '');
  }
}
function netTick(h) {
  const net = window.ibaOfficeNet, n = h.net;
  if (!net || !n) return;
  const now = performance.now(), mine = net.key(), peer = peers[n.key];
  const relationship = n.role === 'host' ? window.ibaBasementVisit?.state.invited[n.key] : window.ibaBasementVisit?.activeGuest();
  if (Date.now() >= n.grant.until || relationship?.match !== n.grant.match) {
    netLeave(h); resetHockey(h); hockeyCam(h);
    dialog.querySelector('.hk-setup').hidden = false;
    dialog.querySelector('.hk-notice').textContent = 'The air hockey challenge has ended.';
    say('', ''); return;
  }
  const connected = !!(peer && now - peer.at < 4500 && peer.g.to === mine && peer.g.match === n.grant.match &&
    peer.g.role === (n.role === 'host' ? 'guest' : 'host') && (n.role !== 'host' || peer.bg === mine));
  if (connected && !n.ready) {
    n.ready = true; n.received = null;
    if (n.role === 'host' && h.s.state === 'idle') startHockey(h);
    else if (h.s.state === 'over') say('Opponent reconnected. A rematch is available.', '');
  } else if (!connected && n.ready) {
    n.ready = false;
    if (h.s.state !== 'over') resetHockey(h);
    say(h.p2 + ' disconnected. Waiting for them to reopen this table.', '');
  }
  if (connected && peer.g.sq !== n.received) {
    n.received = peer.g.sq; netIn(h, peer.g);
  }
  if (now - netSent < 100) return;
  netSent = now;
  const s = h.s;
  const g = { t: 'hk', sq: ++netSq, to: n.key, match: n.grant.match, role: n.role, m: [r3(s.mx), r3(s.mz)] };
  if (n.role === 'host') { g.p = [r3(s.px), r3(s.pz), r3(s.vx), r3(s.vz)]; g.sc = [s.me, s.iris]; g.st = s.state; g.win = h.winAt; }
  else g.rematch = n.rematch;
  net.set('g', g);
}
function netLeave(h) {
  if (h.net) window.ibaOfficeNet?.set('g', null);
  ctx.hideOpponent?.(null);
  h.net = null; h.p2 = null; h.flip = false;
}

/* ---------------------------------------------------------------- public */
window.ibaOfficeArcade = {
  attach(cab, display, c) {
    ctx = c; T = c.THREE;
    if (cab.arcade2) return;
    cab.arcade2 = true;
    cab.display = display;
    raiseRoof(cab, display);
    cab.yaw = 0;
    // the model's own 4 balls are replaced by real ones
    display?.traverse?.((o) => { if (o.isMesh && o.material?.name === 'BasketBall') o.visible = false; });
    cab.game = newGame(1);
    cab.balls = [0, 1, 2, 3].map((i) => makeBall(cab, i));
    makeBoard(cab);
    cabinets.push(cab);
  },
  ready(cab) { return (!!cab?.arcade2 || cab?.kind === 'hockey' && cab.ready) && !!T; },
  attachHockey,
  openChallenge(table) {
    const h = hockeys.find((item) => hockeyTableKey(item) === table && item.room.parent);
    if (!h || dialog || !ctx.inBasement()) return false;
    openHockey(h); return true;
  },
  detach(cab) { for (const list of [cabinets, hockeys]) { const i = list.indexOf(cab); if (i >= 0) list.splice(i, 1); } if ((active === cab || hk === cab) && dialog) dialog.close(); },
  open,
  tick(dt) {
    if (!T) return;
    dt = Math.min(dt, 1 / 20);
    for (const cab of cabinets) tickCabinet(cab, dt);
    if (hk) netTick(hk);
    for (const h of hockeys) if (h === hk || h.s.state === 'goal') tickHockey(h, dt);
    if (dialog && active) { const r = active.balls.filter((b) => b.state === 'tray').length; if (r !== hudBalls) { hudBalls = r; hud(); } }
  },
  // test hooks
  _throw(i, aim, arc, power) { const cab = cabinets[i || 0]; const b = cab.balls.find((x) => x.state === 'tray'); if (b) { b.state = 'held'; b.p.set(HOLD.u, HOLD.v, 0); throwBall(cab, b, aim, arc, power); } return !!b; },
  _state(i) { const cab = cabinets[i || 0]; return { game: { ...cab.game }, balls: cab.balls.map((b) => ({ s: b.state, p: b.p.toArray().map((v) => +v.toFixed(3)) })) }; },
  _cabinets: cabinets,
  _hockeys: hockeys,
  _peers: peers
};
})();
