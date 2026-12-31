/* Home Karaoke: sound effects (made live with Web Audio, no files) and confetti. */
(function () {
  "use strict";
  let ctx = null, master = null;
  let muted = false;
  try { muted = localStorage.getItem("homeKaraoke.muted") === "1"; } catch (e) {}

  function ac() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function tone(freq, start, dur, opts) {
    const o = Object.assign({ type: "sine", vol: 0.3, attack: 0.005, slideTo: 0 }, opts || {});
    const c = ac();
    const t = c.currentTime + start;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = o.type;
    osc.frequency.setValueAtTime(freq, t);
    if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol, t + o.attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  let noiseBuf = null;
  function noise(start, dur, opts) {
    const o = Object.assign({ vol: 0.3, freq: 1000, q: 0.7, type: "bandpass", attack: 0.005 }, opts || {});
    const c = ac();
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = c.currentTime + start;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = o.type; f.frequency.value = o.freq; f.Q.value = o.q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol, t + o.attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
    return g;
  }

  const DIGIT = [523, 587, 659, 698, 784, 880, 988, 1047, 1175, 1319]; // a scale, one note per digit

  const sfx = {
    key(d) {
      if (muted) return;
      const f = DIGIT[Number(d)] || 700;
      tone(f, 0, 0.12, { type: "square", vol: 0.08 });
      tone(f * 2, 0, 0.06, { type: "sine", vol: 0.06 });
    },
    back() { if (!muted) tone(330, 0, 0.1, { type: "triangle", vol: 0.15, slideTo: 220 }); },
    enter() {
      if (muted) return;
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.07, 0.35, { type: "triangle", vol: 0.18 }));
      noise(0, 0.5, { freq: 6000, q: 0.5, vol: 0.05, type: "highpass" });
    },
    error() {
      if (muted) return;
      tone(160, 0, 0.18, { type: "sawtooth", vol: 0.12 });
      tone(120, 0.2, 0.25, { type: "sawtooth", vol: 0.12 });
    },
    reserve() {
      if (muted) return;
      tone(880, 0, 0.18, { type: "sine", vol: 0.2 });
      tone(1320, 0.12, 0.3, { type: "sine", vol: 0.2 });
    },
    // Snare roll that builds while the score counts up.
    drumroll(seconds) {
      if (muted) return;
      const hits = Math.floor(seconds * 22);
      for (let i = 0; i < hits; i++) {
        const k = i / hits;
        noise(i / 22, 0.06, { freq: 2500, q: 0.8, vol: 0.05 + 0.25 * k });
      }
      tone(60, seconds - 0.05, 0.5, { type: "sine", vol: 0.5, slideTo: 40 }); // kick on the reveal
      noise(seconds - 0.05, 1.4, { freq: 7000, q: 0.3, vol: 0.18, type: "highpass" }); // cymbal crash
    },
    fanfare(score) {
      if (muted) return;
      if (score >= 80) {
        // Big brass fanfare.
        const notes = [[523, 0], [523, 0.12], [523, 0.24], [659, 0.36], [784, 0.6], [659, 0.84], [784, 0.96]];
        notes.forEach(([f, t]) => { tone(f, t, 0.25, { type: "sawtooth", vol: 0.1 }); tone(f / 2, t, 0.25, { type: "square", vol: 0.04 }); });
        [523, 659, 784, 1047].forEach((f) => tone(f, 1.1, 1.4, { type: "sawtooth", vol: 0.07, attack: 0.05 }));
        sfx.cheer(3.2, 0.9);
      } else if (score >= 60) {
        [392, 523, 659, 784].forEach((f, i) => tone(f, i * 0.12, 0.6, { type: "triangle", vol: 0.18 }));
        sfx.cheer(2.2, 0.5);
      } else if (score >= 40) {
        [523, 659, 784].forEach((f, i) => tone(f, i * 0.15, 0.4, { type: "triangle", vol: 0.15 }));
        sfx.clap(1.5, 0.4);
      } else {
        // Sad trombone.
        [[392, 0], [370, 0.35], [349, 0.7]].forEach(([f, t]) => tone(f, t, 0.35, { type: "sawtooth", vol: 0.1 }));
        tone(330, 1.05, 1.0, { type: "sawtooth", vol: 0.1, slideTo: 300 });
      }
    },
    clap(seconds, amount) {
      if (muted) return;
      const n = Math.floor(seconds * 30 * amount);
      for (let i = 0; i < n; i++) {
        const t = Math.random() * seconds;
        noise(0.15 + t, 0.05, { freq: 1200 + Math.random() * 1500, q: 1.2, vol: 0.12 * (1 - t / seconds) + 0.03 });
      }
    },
    cheer(seconds, amount) {
      if (muted) return;
      // Crowd "roar": a few filtered noise layers swelling up and fading out.
      [500, 900, 1600].forEach((f, i) => {
        const g = noise(0.2, seconds, { freq: f, q: 1.5, vol: 0.06 * amount, attack: 0.4 });
        void g; void i;
      });
      sfx.clap(seconds, amount);
      // A couple of "woo" whistles.
      tone(1400, 0.5, 0.45, { type: "sine", vol: 0.05 * amount, slideTo: 2200 });
      tone(1200, 1.2, 0.5, { type: "sine", vol: 0.05 * amount, slideTo: 1900 });
    },
    get muted() { return muted; },
    setMuted(v) {
      muted = !!v;
      try { localStorage.setItem("homeKaraoke.muted", muted ? "1" : "0"); } catch (e) {}
    }
  };

  // ---------- Confetti ----------
  let canvas = null, cctx = null, pieces = [], running = false;
  const COLORS = ["#ffb23e", "#ff5c9d", "#4fe3a8", "#7aa8ff", "#f3eefc", "#c792ff"];

  function ensureCanvas() {
    if (canvas) return;
    canvas = document.createElement("canvas");
    canvas.className = "confetti";
    document.body.appendChild(canvas);
    cctx = canvas.getContext("2d");
    const size = () => { canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio; };
    size(); addEventListener("resize", size);
  }

  function confetti(amount) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    ensureCanvas();
    const W = canvas.width, H = canvas.height, s = devicePixelRatio;
    const n = Math.round(160 * amount);
    for (let i = 0; i < n; i++) {
      const fromLeft = i % 2 === 0;
      pieces.push({
        x: fromLeft ? 0 : W, y: H * (0.55 + Math.random() * 0.3),
        vx: (fromLeft ? 1 : -1) * (6 + Math.random() * 12) * s,
        vy: -(14 + Math.random() * 14) * s,
        w: (6 + Math.random() * 8) * s, h: (8 + Math.random() * 10) * s,
        r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
        color: COLORS[(Math.random() * COLORS.length) | 0], life: 0
      });
    }
    if (!running) { running = true; requestAnimationFrame(draw); }
  }

  function draw() {
    const s = devicePixelRatio;
    cctx.clearRect(0, 0, canvas.width, canvas.height);
    pieces.forEach((p) => {
      p.vy += 0.45 * s; p.vx *= 0.985; p.vy *= 0.985;
      p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life++;
      cctx.save();
      cctx.translate(p.x, p.y); cctx.rotate(p.r);
      cctx.scale(1, Math.cos(p.life * 0.15));
      cctx.fillStyle = p.color;
      cctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      cctx.restore();
    });
    pieces = pieces.filter((p) => p.y < canvas.height + 40 * s && p.life < 400);
    if (pieces.length) requestAnimationFrame(draw);
    else { running = false; cctx.clearRect(0, 0, canvas.width, canvas.height); }
  }

  function stopConfetti() { pieces = []; }

  window.FX = { sfx, confetti, stopConfetti };
})();
