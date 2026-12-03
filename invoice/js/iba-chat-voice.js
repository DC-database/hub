(function () {
  'use strict';
  const ROOT = 'voice_v1';
  const TENANT = 'af5224e4-d7cd-4f1c-81b9-f5fd3656dd1a';
  const MAX_AGE = 90000;
  if (!window.RTCPeerConnection || !navigator.mediaDevices?.getUserMedia) return;
  let auth, ref;
  async function connect() {
    if (auth) return;
    const session = await window.ibaInformationAccess.connection();
    if (auth) return;
    auth = session.auth;
    ref = session.db.ref(ROOT);
    auth.onAuthStateChanged((user) => {
      if (!user) { stopListening(); finish(null); }
      else listen(user).catch(() => {});
    });
  }
  let inbox, receive, call, panel, members = {}, chatKey, listening;

  function show(message, actions = [], audio) {
    if (panel) panel.remove();
    panel = document.createElement('dialog');
    panel.className = 'iba-voice-panel';
    panel.setAttribute('aria-label', 'IBA voice call');
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = message;
    panel.append(status);
    if (audio) panel.append(audio);
    for (const [label, run] of actions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', run);
      panel.append(button);
    }
    panel.addEventListener('cancel', (event) => {
      if (call) { event.preventDefault(); finish('Call ended.', true); }
      else { panel.remove(); panel = null; }
    });
    document.body.append(panel);
    panel.showModal();
  }

  function notify(session, kind, sdp = '') {
    const uid = auth?.currentUser?.uid;
    if (!uid || !session) return Promise.resolve();
    return ref.child('inbox').child(session.peer).push({
      from: uid, call: session.id, kind, sdp, at: firebase.database.ServerValue.TIMESTAMP
    });
  }

  function finish(message, tell = false) {
    const session = call;
    call = null;
    if (session) {
      clearTimeout(session.timer);
      if (tell) notify(session, 'end').catch(() => {});
      if (session.pc) session.pc.close();
      session.stream?.getTracks().forEach((track) => track.stop());
      if (session.audio) session.audio.srcObject = null;
    }
    if (message) show(message, [['Close', () => { panel.remove(); panel = null; }]]);
    else if (panel) { panel.remove(); panel = null; }
  }

  function start(peer, id, name) {
    const session = { peer, id, name };
    call = session;
    session.timer = setTimeout(() => {
      if (call === session) finish('The call did not connect.', true);
    }, 60000);
    return session;
  }

  async function openPeer(session) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (call !== session) { stream.getTracks().forEach((track) => track.stop()); return null; }
    session.stream = stream;
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    session.pc = pc;
    for (const track of stream.getTracks()) pc.addTrack(track, stream);
    const audio = document.createElement('audio');
    audio.autoplay = true;
    session.audio = audio;
    pc.addEventListener('track', (event) => {
      audio.srcObject = event.streams[0] || new MediaStream([event.track]);
      if (call === session && pc.connectionState === 'connected') showConnected(session);
    });
    pc.addEventListener('connectionstatechange', () => {
      if (call !== session) return;
      if (pc.connectionState === 'connected') {
        clearTimeout(session.timer);
        showConnected(session);
      }
      if (pc.connectionState === 'failed') finish('Could not connect audio on this network.', true);
    });
    return pc;
  }

  function showConnected(session) {
    show('On a call with ' + session.name, [['Enable audio', () => session.audio.play().catch(() => {})],
      ['Hang up', () => finish('Call ended.', true)]], session.audio);
  }

  async function sendDescription(session, kind, description) {
    const pc = session.pc;
    await pc.setLocalDescription(description);
    if (pc.iceGatheringState !== 'complete') {
      await new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          pc.removeEventListener('icegatheringstatechange', changed);
          resolve();
        };
        const changed = () => { if (pc.iceGatheringState === 'complete') done(); };
        const timer = setTimeout(done, 6000);
        pc.addEventListener('icegatheringstatechange', changed);
      });
    }
    if (call === session) await notify(session, kind, pc.localDescription.sdp);
  }

  async function accept(session, offer) {
    show('Connecting to ' + session.name + '…', [['Hang up', () => finish('Call ended.', true)]]);
    try {
      const pc = await openPeer(session);
      if (!pc) return;
      await pc.setRemoteDescription({ type: 'offer', sdp: offer });
      await sendDescription(session, 'answer', await pc.createAnswer());
    } catch (_) {
      if (call === session) finish('Could not start audio. Check microphone access and try again.', true);
    }
  }

  async function onSignal(snapshot) {
    const signal = snapshot.val();
    snapshot.ref.remove().catch(() => {});
    if (!signal || !members[signal.from] || Math.abs(Date.now() - signal.at) > MAX_AGE) return;
    if (signal.kind === 'offer') {
      if (call) { notify({ peer: signal.from, id: signal.call }, 'end').catch(() => {}); return; }
      const session = start(signal.from, signal.call, members[signal.from].name);
      show('Incoming call from ' + session.name, [
        ['Accept', () => accept(session, signal.sdp)], ['Decline', () => finish(null, true)]
      ]);
      return;
    }
    const session = call;
    if (!session || signal.from !== session.peer || signal.call !== session.id) return;
    if (signal.kind === 'end') finish('Call ended.');
    if (signal.kind === 'answer' && session.pc?.signalingState === 'have-local-offer') {
      try { await session.pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp }); }
      catch (_) { if (call === session) finish('Could not connect the call.', true); }
    }
  }

  function stopListening() {
    if (inbox) inbox.off('child_added', receive);
    inbox = null;
    receive = null;
    members = {};
  }

  async function listen(user) {
    if (!chatKey || !user) return false;
    if (inbox) return true;
    if (listening) return listening;
    const key = chatKey;
    listening = connectInbox(user, key).finally(() => { listening = null; });
    return listening;
  }

  async function connectInbox(user, key) {
    stopListening();
    const list = (await ref.child('members').once('value')).val() || {};
    if (auth.currentUser?.uid !== user.uid || chatKey !== key || list[user.uid]?.chatKey !== key) return false;
    members = list;
    inbox = ref.child('inbox').child(user.uid);
    const queue = inbox.orderByChild('at').startAt(Date.now() - MAX_AGE);
    inbox = queue;
    receive = onSignal;
    queue.on('child_added', receive, () => { stopListening(); finish('Voice access is unavailable.'); });
    return true;
  }

  async function placeCall() {
    if (call || !chatKey) return;
    const key = dmState.toKey;
    if (!key || key === dmState.userKey) return;
    try {
      await connect();
      if (!auth.currentUser) {
        const provider = new firebase.auth.OAuthProvider('microsoft.com');
        provider.setCustomParameters({ tenant: TENANT });
        await auth.signInWithPopup(provider);
      }
      if (!inbox && !(await listen(auth.currentUser))) {
        show('Voice access is pending for this account.', [['Close', () => finish(null)]]);
        return;
      }
      const peer = Object.keys(members).find((uid) => members[uid].chatKey === key);
      if (!peer || peer === auth.currentUser.uid) {
        show('Voice is unavailable for this contact.', [['Close', () => finish(null)]]);
        return;
      }
      if (call) return;
      const session = start(peer, crypto.randomUUID(), members[peer].name);
      show('Calling ' + session.name + '…', [['Hang up', () => finish('Call ended.', true)]]);
      try {
        const pc = await openPeer(session);
        if (pc) await sendDescription(session, 'offer', await pc.createOffer());
      } catch (_) {
        if (call === session) finish('Could not start audio. Check microphone access and try again.', true);
      }
    } catch (_) {
      show('Voice sign-in or access is unavailable.', [['Close', () => finish(null)]]);
    }
  }

  window.ibaChatVoice = {
    placeCall,
    startChat(key) {
      chatKey = key;
      connect().then(() => listen(auth.currentUser)).catch(() => {});
    },
    stopChat() {
      chatKey = null;
      finish(null, true);
      stopListening();
      auth?.signOut().catch(() => {});
    }
  };
  if (dmState.initialized) window.ibaChatVoice.startChat(dmState.userKey);
})();
