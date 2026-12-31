/* Home Karaoke: microphone listening and the "fun" singing score. Shared by the player and the phone remote. */
(function () {
  "use strict";

  // Simple pitch finder (autocorrelation). Returns Hz or 0.
  function detectPitch(data, rate) {
    const n = data.length;
    const minLag = Math.floor(rate / 1100), maxLag = Math.floor(rate / 80);
    let best = 0, bestLag = 0, energy = 0;
    for (let i = 0; i < n; i++) energy += data[i] * data[i];
    if (energy === 0) return 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let sum = 0;
      for (let i = 0; i < n - lag; i++) sum += data[i] * data[i + lag];
      const c = sum / energy;
      if (c > best) { best = c; bestLag = lag; }
    }
    return best > 0.45 && bestLag ? rate / bestLag : 0;
  }

  function makeScorer(isOn) {
    return {
      running: false, frames: 0, voiced: 0, stable: 0, pairs: 0, powerSum: 0, lastPitch: 0,
      floor: 0.004,
      reset() { Object.assign(this, { running: false, frames: 0, voiced: 0, stable: 0, pairs: 0, powerSum: 0, lastPitch: 0 }); },
      resume() { this.running = true; },
      pause() { this.running = false; },
      add(rms, pitch) {
        // Track background level slowly so steady music/noise isn't counted as singing.
        this.floor = rms < this.floor ? rms : this.floor + (rms - this.floor) * 0.002;
        if (!this.running) return;
        this.frames++;
        const loud = rms > Math.max(0.012, this.floor * 2.2);
        if (loud && pitch) {
          this.voiced++;
          this.powerSum += Math.min(1, (20 * Math.log10(rms / Math.max(this.floor, 1e-4))) / 24);
          if (this.lastPitch) {
            this.pairs++;
            const cents = Math.abs(1200 * Math.log2(pitch / this.lastPitch));
            if (cents < 60) this.stable++;
          }
          this.lastPitch = pitch;
        } else {
          this.lastPitch = 0;
        }
      },
      result() {
        const part = this.frames ? this.voiced / this.frames : 0;
        const steady = this.pairs ? this.stable / this.pairs : 0;
        const power = this.voiced ? this.powerSum / this.voiced : 0;
        const partScore = Math.min(1, part / 0.5); // singing half the song counts as full marks
        const raw = 0.6 * partScore + 0.25 * steady + 0.15 * power;
        let score = part < 0.03 ? Math.round(raw * 40) : Math.round(40 + 60 * raw);
        score = Math.max(0, Math.min(100, score));
        return { hasMic: isOn(), score, part: partScore, steady, power, sampled: this.frames };
      }
    };
  }

  function create(opts) {
    const o = opts || {};
    let ctx = null, analyser = null, state = "off"; // off | asking | on | denied | insecure
    const buf = new Float32Array(2048);
    const scorer = makeScorer(() => state === "on");
    const setState = (s) => { state = s; o.onState && o.onState(s); };

    async function start() {
      if (state === "on" || state === "asking") return;
      if (!window.isSecureContext) { setState("insecure"); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { setState("denied"); return; }
      setState("asking");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false }
        });
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === "suspended") await ctx.resume();
        analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        ctx.createMediaStreamSource(stream).connect(analyser);
        setInterval(tick, 50); // about 20 checks a second, keeps going in the background
        setState("on");
      } catch (e) {
        setState("denied");
      }
    }

    function tick() {
      if (!analyser) return;
      if (ctx.state === "suspended") ctx.resume();
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      const pitch = rms > 0.008 ? detectPitch(buf, ctx.sampleRate) : 0;
      scorer.add(rms, pitch);
      o.onLevel && o.onLevel(Math.min(100, rms * 600));
    }

    return { start, scorer, get state() { return state; } };
  }

  window.Mic = { create };
})();
