/* Home Karaoke: the background behind the lyrics: a live 3D cartoon world (scenes3d.js) or a muted scenery video. */
(function () {
  "use strict";
  const STORE = "homeKaraoke.scenery2", SCREEN = "homeKaraoke.screen";
  const S3 = window.Scenes3D && window.Scenes3D.supported() ? window.Scenes3D : null;
  const worlds = S3 ? S3.list.map((w) => ({ key: "3d:" + w.id, id: w.id, name: w.name })) : [];
  const idOf = (link) => {
    const s = String(link || "").trim();
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    const m = s.match(/(?:v=|youtu\.be\/|\/embed\/|\/live\/|\/shorts\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  };
  const scenes = (window.SCENERY || []).map((s) => ({ name: s.name, ids: (s.videos || []).map(idOf).filter(Boolean) })).filter((s) => s.ids.length);

  // Choice is "3d-mix" (a different cartoon world every song), "3d:<world>", "off", "mix" (a different scene every song), a scene name, or "own" (a video file you pick).
  const first = S3 ? "3d-mix" : "mix";
  let choice = first, screenMode = "medium";
  try { choice = localStorage.getItem(STORE) || first; screenMode = localStorage.getItem(SCREEN) || "medium"; } catch (e) {}
  if (/^3d/.test(choice) && !(choice === "3d-mix" && S3) && !worlds.some((w) => w.key === choice)) choice = first;
  let world = null, worldIdx = Math.floor(Math.random() * 100);
  let ownUrl = null, ownName = "";
  let yt = null, ytReady = false, pending = null, active = false, idIdx = 0, mixIdx = Math.floor(Math.random() * 100);
  let playingScene = null, badScenes = 0;

  const wrap = () => document.getElementById("playerWrap");
  const local = () => document.getElementById("sceneryLocal");

  function makePlayer() {
    if (yt || !window.YT || !window.YT.Player) return;
    yt = new YT.Player("scenery", {
      width: "100%", height: "100%",
      playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, modestbranding: 1, iv_load_policy: 3, mute: 1, origin: location.origin },
      events: {
        onReady: () => { ytReady = true; yt.mute(); if (pending) { const f = pending; pending = null; f(); } },
        onStateChange: (e) => { if (e.data === 0 && active) yt.seekTo(0); },
        onError: () => { if (!playingScene) return; idIdx++; if (idIdx < playingScene.ids.length) loadScene(playingScene, idIdx); else { const i = scenes.indexOf(playingScene); badScenes++; if (badScenes < scenes.length) loadScene(scenes[(i + 1) % scenes.length], 0); } }
      }
    });
  }

  function loadScene(scene, i) {
    playingScene = scene; idIdx = i || 0;
    const go = () => { yt.mute(); yt.loadVideoById({ videoId: scene.ids[idIdx], startSeconds: 60 + Math.floor(Math.random() * 1500) }); };
    makePlayer();
    if (!yt) return;
    if (ytReady) go(); else pending = go;
  }

  function sceneFor(c) {
    if (c === "mix") return scenes[(mixIdx++) % scenes.length];
    return scenes.find((s) => s.name === c) || null;
  }

  const SCREENS = { medium: "Medium", large: "Large", through: "See-through" };
  function showScreen() {
    const w = wrap();
    Object.keys(SCREENS).forEach((k) => w.classList.toggle("screen-" + k, k === screenMode));
  }
  function nextScreen() {
    const k = Object.keys(SCREENS);
    screenMode = k[(k.indexOf(screenMode) + 1) % k.length];
    try { localStorage.setItem(SCREEN, screenMode); } catch (e) {}
    showScreen();
    return SCREENS[screenMode];
  }
  // Returns true when a 3D world is showing.
  function apply3d() {
    const el = document.getElementById("scenery3d"), w = wrap();
    let on = null;
    if (active && S3 && /^3d/.test(choice)) {
      on = choice === "3d-mix" ? worlds[(worldIdx++) % worlds.length] : worlds.find((x) => x.key === choice);
    }
    el.hidden = !on;
    w.classList.toggle("with-3d", !!on);
    world = on;
    if (on) { w.classList.add("with-scenery"); showScreen(); if (!S3.start(on.id, el)) { el.hidden = true; w.classList.remove("with-3d"); world = null; return false; } }
    else if (S3) S3.stop();
    return !!on;
  }

  function apply() {
    const w = wrap();
    if (apply3d()) {
      try { yt && ytReady && yt.stopVideo(); } catch (e) {}
      playingScene = null; local().pause(); local().hidden = true;
      const f = document.getElementById("scenery"); if (f) f.hidden = true;
      return;
    }
    if (!active || choice === "off" || /^3d/.test(choice) || (choice === "own" && !ownUrl)) {
      w.classList.remove("with-scenery");
      try { yt && ytReady && yt.stopVideo(); } catch (e) {}
      local().pause(); local().hidden = true;
      return;
    }
    w.classList.add("with-scenery");
    if (choice === "own") {
      try { yt && ytReady && yt.stopVideo(); } catch (e) {}
      document.getElementById("scenery").hidden = true;
      const v = local(); v.hidden = false;
      if (v.src !== ownUrl) v.src = ownUrl;
      v.play().catch(() => {});
    } else {
      local().pause(); local().hidden = true;
      const el = document.getElementById("scenery"); if (el) el.hidden = false;
      const sc = sceneFor(choice);
      if (sc) loadScene(sc, 0);
    }
  }

  function label() {
    if (choice === "off") return "Off";
    if (choice === "3d-mix") return world ? `3D: ${world.name}` : "3D mix";
    if (/^3d/.test(choice)) return "3D: " + (worlds.find((x) => x.key === choice) || {}).name;
    if (choice === "own") return ownUrl ? ownName || "My video" : "My video (pick one)";
    if (choice === "mix") return playingScene && active ? `Mix: ${playingScene.name}` : "Mix";
    return choice;
  }

  function options() {
    const three = S3 ? [["3d-mix", "3D cartoon: mix (changes every song)"]].concat(worlds.map((w) => [w.key, "3D: " + w.name])) : [];
    return three.concat([["mix", "Video: mix (changes every song)"]]).concat(scenes.map((s) => [s.name, "Video: " + s.name]), [["own", "My own video file…"], ["off", "Off (lyrics only)"]]);
  }

  function set(c) {
    choice = c;
    try { localStorage.setItem(STORE, c); } catch (e) {}
    if (active) apply();
  }

  function next() {
    // Cycle while singing: mix scenes, then each scene.
    const order = worlds.map((w) => w.key).concat(scenes.map((s) => s.name)).concat(ownUrl ? ["own"] : [], ["off"]);
    const cur = choice === "3d-mix" && world ? world.key : choice === "mix" && playingScene ? playingScene.name : choice;
    const i = order.indexOf(cur);
    set(order[(i + 1) % order.length]);
    return label();
  }

  function setOwnFile(file) {
    if (ownUrl) URL.revokeObjectURL(ownUrl);
    ownUrl = URL.createObjectURL(file);
    ownName = file.name.replace(/\.[^.]+$/, "");
    set("own");
  }

  window.Scenery = {
    start() { active = true; apply(); return label(); },
    stop() { active = false; apply(); },
    level(v) { if (S3 && world) S3.setLevel(v); },
    nextScreen, get screenName() { return SCREENS[screenMode]; }, get is3d() { return !!world; },
    next, set, setOwnFile, options, label,
    get choice() { return choice; },
    get hasOwn() { return !!ownUrl; }
  };
})();
