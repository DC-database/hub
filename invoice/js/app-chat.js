/* =================================================================================================
   IBA WorkDesk — Direct Messages / Chat Module
   Version: 9.0.2
   Cleanup: moved out of app.js in 8.0.0.
   Scope: UI/presence/unread/inbox/message helpers only.
================================================================================================= */

function formatChatTime(ts) {
    try {
        if (!ts) return '';
        const d = new Date(ts);
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch (_) {
        return '';
    }
}

// =================================================================================================
// #region BLOCK 04 — DIRECT MESSAGES / CHAT MODULE
// Purpose: Presence, unread counts, inbox, message modal UI, mobile chat behavior, injected Messages buttons.
// =================================================================================================

// ============================================================================
// DIRECT MESSAGES (DM) — SIMPLE 1:1 IN-APP CHAT + ONLINE STATUS + OFFLINE INBOX
// - Works without Firebase Auth (your rules currently allow reads/writes).
// - If recipient is online (system open) → instant pop-up.
// - If recipient is offline → delivered from inbox once they login.
// - UI entry points added to: WorkDesk + Invoice Management + Inventory.
// ============================================================================

// 18.0.0 patch 162: the chat lives in its own Firebase project (js/iba-chat-db.js). Falls back to the main db.
function dmDb() { return window.ibaChatDb || db; }
const DM_PRESENCE_ROOT = 'presence';
const DM_INBOX_ROOT = 'dm_inbox';
const DM_THREADS_ROOT = 'dm_threads';
const DM_UNREAD_ROOT = 'dm_unread';

let dmState = {
    initialized: false,
    userKey: null,
    userName: '',
    open: false,
    // current thread
    threadId: null,
    toKey: null,
    toName: '',
    // refs/listeners
    presenceRef: null,
    connectedRef: null,
    onConnected: null,
    heartbeatInterval: null,
    inboxRef: null,
    onInbox: null,
    unreadRef: null,
    onUnread: null,
    presenceListRef: null,
    onPresenceList: null,
    onPresenceChild: null,
    onPresenceRemoved: null,
    threadMessagesRef: null,
    onThreadMsg: null,
    // caches
    presenceCache: {},
    unreadCache: {},
    // ui
    mobileScreen: 'list',

    // inbox auto-open safeguards
    inboxBootstrapped: false,
    inboxBootTimer: null,
    lastAutoOpenAt: 0,
};

function dmIsMobile() {
    // Mobile mode should activate when the viewport is too small for split-view,
    // and on tablets/phones (even when "Request Desktop Site" is enabled).
    try {
        const w = window.innerWidth || document.documentElement.clientWidth || 1024;
        const mq = window.matchMedia ? window.matchMedia.bind(window) : null;

        const isVeryNarrow = mq ? mq('(max-width: 760px)').matches : (w <= 760);
        if (isVeryNarrow) return true;

        const isTabletWidth = mq ? mq('(max-width: 1024px)').matches : (w <= 1024);
        const isCoarse = mq ? mq('(pointer: coarse)').matches : false;
        const maxTouch = (typeof navigator !== 'undefined' && navigator && typeof navigator.maxTouchPoints === 'number')
            ? navigator.maxTouchPoints
            : 0;
        const ua = (typeof navigator !== 'undefined' && navigator && navigator.userAgent) ? navigator.userAgent : '';
        const isMobileUA = /Mobi|Android|iPhone|iPad|iPod|IEMobile|Opera Mini/i.test(ua);

        return isTabletWidth && (isCoarse || maxTouch > 0 || isMobileUA);
    } catch (_) {
        return (window.innerWidth || 1024) <= 760;
    }
}

function dmSetMobileScreen(screen) {
    dmState.mobileScreen = (screen === 'chat') ? 'chat' : 'list';
    const card = document.querySelector('#dm-modal .dm-card');
    if (!card) return;

    const isMob = dmIsMobile();
    card.classList.toggle('dm-mobile', isMob);
    card.classList.toggle('dm-mobile-list', isMob && dmState.mobileScreen === 'list');
    card.classList.toggle('dm-mobile-chat', isMob && dmState.mobileScreen === 'chat');

    const backBtn = document.getElementById('dm-back-users');
    if (backBtn) {
        backBtn.style.display = (isMob && dmState.mobileScreen === 'chat') ? 'inline-flex' : 'none';
    }
}

function dmGetThreadId(aKey, bKey) {
    const a = String(aKey || '').trim();
    const b = String(bKey || '').trim();
    if (!a || !b) return '';
    return (a < b) ? `${a}__${b}` : `${b}__${a}`;
}

function dmSafeText(t) {
    return String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 800);
}

function dmEnsureInlineStyles() {
    // Minimal fallback styles (full styles also exist in style.css).
    if (document.getElementById('dm-inline-style')) return;
    const style = document.createElement('style');
    style.id = 'dm-inline-style';
    style.textContent = `
.dm-hidden{display:none !important}

/* Toast */
.dm-toast-wrap{position:fixed;right:18px;top:18px;z-index:999999;display:flex;flex-direction:column;gap:10px;max-width:min(420px,calc(100vw - 36px))}
.dm-toast{background:rgba(20,20,24,.88);color:#fff;border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-radius:16px;padding:12px 14px;box-shadow:0 18px 60px rgba(0,0,0,.35)}
.dm-toast b{display:block;margin-bottom:4px}

/* Modal */
.dm-modal{position:fixed;inset:0;z-index:999998;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.34);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
.dm-card{width:min(1040px,calc(100vw - 28px));height:min(720px,calc(100vh - 28px));border-radius:22px;overflow:hidden;
  background:linear-gradient(180deg,rgba(28,28,34,.92),rgba(16,16,18,.82));
  border:1px solid rgba(255,255,255,.14);box-shadow:0 26px 110px rgba(0,0,0,.55);color:#fff;
  font-family:system-ui,-apple-system,Segoe UI,Roboto,Ubuntu,Cantarell,Noto Sans,sans-serif}
.dm-header{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid rgba(255,255,255,.10)}
.dm-header .dm-title{font-weight:850;letter-spacing:.2px;display:flex;align-items:center;gap:10px}
.dm-close{display:inline-flex;align-items:center;justify-content:center;gap:7px;background:transparent;border:0;color:#fff;font-size:22px;cursor:pointer;opacity:.9;min-width:38px;height:38px;border-radius:14px}
.dm-close:hover{opacity:1;background:rgba(255,255,255,.10)}
.dm-close-label{display:none;font-size:13px;font-weight:900;letter-spacing:.2px}
.dm-close-x{line-height:1;font-size:24px;font-weight:900}

.dm-body{display:grid;grid-template-columns:360px 1fr;height:calc(100% - 58px);min-height:0}

/* Users */
.dm-users{border-right:1px solid rgba(255,255,255,.10);display:flex;flex-direction:column;min-height:0}
.dm-search-wrap{display:flex;align-items:center;gap:10px;margin:12px;border-radius:16px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);padding:10px 12px}
.dm-search-wrap i{opacity:.8}
.dm-users input{flex:1;border:0;background:transparent;color:#fff;outline:none;padding:0;margin:0}
.dm-user-list{flex:1;overflow:auto;padding:6px 8px 12px 8px}
.dm-user{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 10px;border-radius:16px;cursor:pointer;user-select:none}
.dm-user:hover{background:rgba(255,255,255,.08)}
.dm-user.active{background:rgba(255,255,255,.12)}
.dm-user .dm-left{display:flex;align-items:center;gap:12px;min-width:0}
.dm-avatar{width:38px;height:38px;border-radius:14px;display:flex;align-items:center;justify-content:center;
  background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.12);font-weight:800;letter-spacing:.4px;flex:0 0 auto;position:relative}
.dm-dot{position:absolute;right:-2px;bottom:-2px;width:12px;height:12px;border-radius:999px;background:rgba(255,255,255,.30);border:2px solid rgba(18,18,20,.95)}
.dm-dot.online{background:#27c46b}
.dm-name{font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dm-meta{font-size:12px;opacity:.80;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dm-badge{background:#e53935;color:#fff;border-radius:999px;min-width:22px;height:22px;display:flex;align-items:center;justify-content:center;font-size:12px;padding:0 7px}

/* Chat */
.dm-chat{display:flex;flex-direction:column;min-width:0;min-height:0}
.dm-chat-top{padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.10);display:flex;align-items:center;justify-content:space-between;gap:12px}
.dm-chat-top-left{display:flex;align-items:center;gap:10px;min-width:0}
.dm-chat-ident{display:flex;align-items:center;gap:10px;min-width:0}
.dm-chat-avatar{width:36px;height:36px;border-radius:14px;display:flex;align-items:center;justify-content:center;
  background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.12);font-weight:850;flex:0 0 auto}
.dm-back{display:none;align-items:center;justify-content:center;gap:7px;width:36px;height:36px;border-radius:14px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;cursor:pointer;font-weight:900}
.iba-voice-panel{background:#111c28;color:#eaf6ff;border:1px solid #6095ac;border-radius:12px;padding:16px;max-width:calc(100% - 36px)}
.iba-voice-panel::backdrop{background:#06101c70}
.iba-voice-panel button{margin:2px 6px 2px 0;padding:7px 12px;border-radius:7px;border:1px solid #6095ac;background:#173b4c;color:#fff;cursor:pointer}
.dm-chat-top .dm-chat-title{font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dm-chat-actions{display:flex;align-items:center;gap:8px}
.dm-action{display:inline-flex;align-items:center;gap:8px;border-radius:14px;border:1px solid rgba(255,255,255,.14);
  background:rgba(255,255,255,.06);color:#fff;padding:9px 12px;cursor:pointer;font-weight:750}
.dm-action span{font-size:13px;opacity:.92}
.dm-back-label{display:none;font-size:13px;font-weight:900}
.dm-action:hover{background:rgba(255,255,255,.09)}

.dm-message-list{flex:1;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:10px;min-height:0}
.dm-empty{margin:auto;max-width:440px;text-align:center;opacity:.86;padding:18px 16px;border-radius:18px;border:1px dashed rgba(255,255,255,.18);background:rgba(255,255,255,.04)}
.dm-empty-title{font-weight:900;margin-bottom:6px}
.dm-empty-sub{font-size:13px;opacity:.85}

.dm-msg{max-width:min(620px,92%);padding:10px 12px;border-radius:18px 18px 18px 8px;border:1px solid rgba(255,255,255,.10);background:rgba(255,255,255,.07);line-height:1.35}
.dm-msg.me{align-self:flex-end;border-radius:18px 18px 8px 18px;background:rgba(90,160,255,.20)}
.dm-msg .dm-ts{font-size:11px;opacity:.72;margin-top:6px;text-align:right}

.dm-compose{display:flex;gap:10px;align-items:center;padding:12px 14px;border-top:1px solid rgba(255,255,255,.10)}
.dm-compose input{flex:1;border-radius:16px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;padding:12px 12px;outline:none}
.dm-compose button{width:44px;height:44px;display:flex;align-items:center;justify-content:center;border-radius:16px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.14);color:#fff;cursor:pointer}
.dm-compose button:hover{background:rgba(255,255,255,.18)}

/* Mobile: WhatsApp-style list <-> chat with Back (touch devices only; controlled by dm-mobile class) */
@media (max-width: 820px){
  .dm-toast-wrap{left:14px;right:14px;top:14px;max-width:none}
  .dm-modal{align-items:stretch;justify-content:stretch;background:rgba(0,0,0,.26)}
  .dm-card.dm-mobile{width:100vw;height:100dvh;min-height:100vh;border-radius:0;display:flex;flex-direction:column}
  .dm-card.dm-mobile .dm-header{position:sticky;top:0;z-index:30;flex:0 0 auto;padding:calc(10px + env(safe-area-inset-top,0px)) 14px 10px;background:linear-gradient(135deg,rgba(18,18,24,.98),rgba(0,58,92,.96));box-shadow:0 8px 22px rgba(0,0,0,.22)}
  .dm-card.dm-mobile .dm-title{font-size:16px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .dm-card.dm-mobile .dm-close{display:inline-flex !important;min-width:82px;width:auto;height:40px;padding:0 12px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.14);box-shadow:0 10px 24px rgba(0,0,0,.22);font-size:14px;opacity:1;flex:0 0 auto}
  .dm-card.dm-mobile .dm-close-label{display:inline}
  .dm-card.dm-mobile .dm-close-x{font-size:20px}
  .dm-card.dm-mobile .dm-body{grid-template-columns:1fr;flex:1;min-height:0;height:auto}
  .dm-card.dm-mobile.dm-mobile-list .dm-chat{display:none}
  .dm-card.dm-mobile.dm-mobile-chat .dm-users{display:none}
  .dm-card.dm-mobile.dm-mobile-chat .dm-back{display:inline-flex !important;width:auto;min-width:76px;padding:0 12px}
  .dm-card.dm-mobile .dm-back-label{display:inline}
  .dm-card.dm-mobile .dm-chat-top{position:sticky;top:0;z-index:20;background:rgba(18,18,24,.96);box-shadow:0 8px 18px rgba(0,0,0,.18)}
  .dm-card.dm-mobile .dm-chat-actions{gap:6px;flex:0 0 auto}
  .dm-card.dm-mobile .dm-action{min-height:38px;padding:8px 10px}
  .dm-card.dm-mobile .dm-action span{font-size:12px}
}
`;
    document.head.appendChild(style);
}


// 10.0.4: Mobile keyboard safety for Messages.
// Uses visualViewport when available so the compose/input area stays visible above
// the mobile keyboard without changing desktop layout.
function dmUpdateMobileViewportVars() {
    try {
        const root = document.documentElement;
        const vv = window.visualViewport;
        if (!root) return;
        if (vv && dmIsMobile()) {
            const height = Math.max(320, Math.floor(vv.height || window.innerHeight || 0));
            const fullHeight = Math.max(0, Math.floor(window.innerHeight || height));
            const keyboardOffset = Math.max(0, Math.floor(fullHeight - height - (vv.offsetTop || 0)));
            root.style.setProperty('--dm-visual-height', `${height}px`);
            root.style.setProperty('--dm-keyboard-offset', `${keyboardOffset}px`);
        } else {
            root.style.setProperty('--dm-visual-height', '100dvh');
            root.style.setProperty('--dm-keyboard-offset', '0px');
        }
    } catch (_) { /* ignore */ }
}

function dmBindMobileViewportFix() {
    if (window.__dmMobileViewportFixBound) return;
    window.__dmMobileViewportFixBound = true;
    try {
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', dmUpdateMobileViewportVars);
            window.visualViewport.addEventListener('scroll', dmUpdateMobileViewportVars);
        }
        window.addEventListener('resize', dmUpdateMobileViewportVars);
        window.addEventListener('orientationchange', () => setTimeout(dmUpdateMobileViewportVars, 250));
        document.addEventListener('focusin', (event) => {
            if (!dmState.open) return;
            if (!event.target || !event.target.closest || !event.target.closest('#dm-modal')) return;
            setTimeout(() => {
                dmUpdateMobileViewportVars();
                try { event.target.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) { /* ignore */ }
            }, 220);
        });
    } catch (_) { /* ignore */ }
}

function dmEnsureUI() {
    dmEnsureInlineStyles();

    if (!document.getElementById('dm-toast-wrap')) {
        const toastWrap = document.createElement('div');
        toastWrap.id = 'dm-toast-wrap';
        toastWrap.className = 'dm-toast-wrap';
        document.body.appendChild(toastWrap);
    }

    if (document.getElementById('dm-modal')) return;

    const modal = document.createElement('div');
    modal.id = 'dm-modal';
    modal.className = 'dm-modal dm-hidden';
    modal.innerHTML = `
<div class="dm-card" role="dialog" aria-modal="true">
  <div class="dm-header">
    <div class="dm-title"><i class="fa-solid fa-comments"></i> Messages</div>
    <button class="dm-close" id="dm-close" title="Close" aria-label="Close messages"><span class="dm-close-x">&times;</span><span class="dm-close-label">Close</span></button>
  </div>
  <div class="dm-body">
    <aside class="dm-users" aria-label="Users">
      <div class="dm-search-wrap">
        <i class="fa-solid fa-magnifying-glass"></i>
        <input id="dm-user-search" type="text" placeholder="Search..." />
      </div>
      <div class="dm-user-list" id="dm-user-list"></div>
    </aside>
    <section class="dm-chat" aria-label="Chat">
      <div class="dm-chat-top">
        <div class="dm-chat-top-left">
          <button id="dm-back-users" class="dm-back" type="button" aria-label="Back to users">
            <i class="fa-solid fa-arrow-left"></i><span class="dm-back-label">Users</span>
          </button>
          <div class="dm-chat-ident">
            <div class="dm-chat-avatar" id="dm-chat-avatar">?</div>
            <div style="min-width:0;">
              <div class="dm-chat-title" id="dm-chat-title">Select a user</div>
              <div class="dm-meta" id="dm-chat-status"></div>
            </div>
          </div>
        </div>
        <div class="dm-chat-actions">
          <button id="dm-voice-call" class="dm-action" type="button" title="Voice call" disabled>
            <i class="fa-solid fa-phone"></i><span>Call</span>
          </button>
          <button id="dm-users-btn" class="dm-action" type="button" title="Users">
            <i class="fa-solid fa-users"></i><span>Users</span>
          </button>
          <button id="dm-full-chat" class="dm-action" type="button" title="Open full messaging">
            <i class="fa-solid fa-up-right-from-square"></i><span>Full</span>
          </button>
        </div>
      </div>
      <div class="dm-message-list" id="dm-message-list">
        <div class="dm-empty" id="dm-empty-state">
          <div class="dm-empty-title">No conversation selected</div>
          <div class="dm-empty-sub">Pick a user from the list to start chatting.</div>
        </div>
      </div>
      <div class="dm-compose">
        <input id="dm-input" type="text" placeholder="Message..." autocomplete="off" />
        <button id="dm-send" type="button" title="Send">
          <i class="fa-solid fa-paper-plane"></i>
        </button>
      </div>
    </section>
  </div>
</div>
`;

    document.body.appendChild(modal);

    // Close actions
    modal.addEventListener('click', (e) => {
        if (e.target === modal) dmClose();
    });
    document.getElementById('dm-close')?.addEventListener('click', dmClose);
    document.addEventListener('keydown', (e) => {
        if (dmState.open && e.key === 'Escape') dmClose();
    });

    // Mobile safety: Android/iOS browser back closes the Messages overlay first.
    if (!window.__dmMobilePopBound) {
        window.__dmMobilePopBound = true;
        window.addEventListener('popstate', () => {
            if (dmState.open) {
                dmClose();
            }
        });
    }

    // Send
    const input = document.getElementById('dm-input');
    const sendBtn = document.getElementById('dm-send');
    sendBtn?.addEventListener('click', () => dmSendCurrent());
    // 18.0.0 patch 162: "writing..." flag for the other person (one small on/off value, off after 5 s without typing)
    input?.addEventListener('input', () => dmTypingPing(dmState.threadId));
    input?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            dmSendCurrent();
        }
    });

    // Search
    const search = document.getElementById('dm-user-search');
    search?.addEventListener('input', () => dmRenderUserList());

    // Mobile back (WhatsApp-like: Users list ↔ Chat)
    document.getElementById('dm-back-users')?.addEventListener('click', () => {
        dmSetMobileScreen('list');
        try { document.getElementById('dm-user-search')?.focus(); } catch (_) { /* ignore */ }
    });

// Users button (desktop + mobile): always brings you back to the user list.
document.getElementById('dm-users-btn')?.addEventListener('click', () => {
    dmSetMobileScreen('list');
    try { document.getElementById('dm-user-search')?.focus(); } catch (_) { /* ignore */ }
});

// Full messaging (opens the dedicated full chat page in a new tab)
document.getElementById('dm-full-chat')?.addEventListener('click', () => {
    try {
        window.open('https://port.iba.com.qa/Chat', '_blank', 'noopener');
    } catch (_) {
        // Fallback: navigate in the same tab if popups are blocked
        window.location.href = 'https://port.iba.com.qa/Chat';
    }
});


    // Keep layout correct on rotate / resize
    dmBindMobileViewportFix();
    window.addEventListener('resize', () => {
        if (!dmState.open) return;
        dmSetMobileScreen(dmState.mobileScreen);
        dmUpdateMobileViewportVars();
    });
}

function dmToast(fromName, text) {
    dmEnsureUI();
    const wrap = document.getElementById('dm-toast-wrap');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'dm-toast';
    el.innerHTML = `<b>${escapeHtml(fromName || 'Message')}</b><div>${escapeHtml(text || '')}</div>`;
    wrap.appendChild(el);
    setTimeout(() => {
        el.style.opacity = '0';
        el.style.transition = 'opacity 260ms ease';
        setTimeout(() => el.remove(), 280);
    }, 3800);
}

function dmOpen() {
    dmEnsureUI();
    const modal = document.getElementById('dm-modal');
    if (!modal) return;
    modal.classList.remove('dm-hidden');
    document.body.classList.add('dm-open');
    dmState.open = true;
    dmBindMobileViewportFix();
    dmUpdateMobileViewportVars();
    dmSetMobileScreen('list');
    try {
        if (dmIsMobile() && !window.__dmMobileHistoryOpen) {
            history.pushState({ dmModal: true }, '', location.href);
            window.__dmMobileHistoryOpen = true;
        }
    } catch (_) { /* ignore */ }
    try { dmSubscribePresenceList(); } catch (_) { /* ignore */ }
    // Ensure approver list is loaded so the user picker isn't empty.
    try {
        const cached = getCachedApproversData();
        if (!cached || (typeof cached === 'object' && Object.keys(cached).length === 0)) {
            ensureApproverDataCached(true).then(() => {
                if (dmState.open) dmRenderUserList();
            });
        }
    } catch (_) { /* ignore */ }
    dmRenderUserList();
    setTimeout(() => {
        try {
            if (!dmState.open) return;
            if (dmIsMobile() && dmState.mobileScreen === 'list') {
                document.getElementById('dm-user-search')?.focus();
            }
        } catch (_) { /* ignore */ }
    }, 0);
}

function dmClose() {
    const modal = document.getElementById('dm-modal');
    if (modal) modal.classList.add('dm-hidden');
    document.body.classList.remove('dm-open');
    dmState.open = false;
    try { dmUnsubscribePresenceList(); } catch (_) { /* ignore */ }
    try { window.__dmMobileHistoryOpen = false; } catch (_) { /* ignore */ }
    dmSetMobileScreen('list');
    dmUpdateMobileViewportVars();
}

function dmGetApproversList() {
    const data = getApproversDataSafe();
    if (!data) return [];
    const list = [];
    for (const key of Object.keys(data)) {
        const a = data[key];
        if (!a) continue;
        const name = String(a.Name || '').trim();
        if (!name) continue;
        // Hide self
        if (dmState.userKey && key === dmState.userKey) continue;
        list.push({
            key,
            name,
            position: String(a.Position || ''),
            role: String(a.Role || ''),
            site: String(a.Site || '')
        });
    }
    // Sort by online first then name
    list.sort((x, y) => {
        const xOn = !!(dmState.presenceCache?.[x.key]?.status === 'online');
        const yOn = !!(dmState.presenceCache?.[y.key]?.status === 'online');
        if (xOn !== yOn) return xOn ? -1 : 1;
        return x.name.localeCompare(y.name);
    });
    return list;
}

function dmTotalUnreadCount() {
    let total = 0;
    const u = dmState.unreadCache || {};
    for (const tid of Object.keys(u)) {
        const c = Number(u[tid]?.count || 0);
        if (c > 0) total += c;
    }
    return total;
}

function dmUpdateBadges() {
    const total = dmTotalUnreadCount();
    document.querySelectorAll('.dm-unread-badge').forEach(b => {
        if (!b) return;
        b.textContent = String(total);
        b.style.display = total > 0 ? 'inline-flex' : 'none';
    });
}

function dmInitials(name) {
    const s = String(name || '').trim();
    if (!s) return '?';
    const parts = s.split(/\s+/).filter(Boolean);
    const a = (parts[0] || '').charAt(0);
    const b = (parts[1] || '').charAt(0);
    const out = (a + b).toUpperCase();
    return out || s.charAt(0).toUpperCase();
}

function dmRenderUserList() {
    const listEl = document.getElementById('dm-user-list');
    if (!listEl) return;

    const q = String(document.getElementById('dm-user-search')?.value || '').trim().toLowerCase();
    const users = dmGetApproversList().filter(u => {
        if (String(u.key) === String(dmState.userKey)) return false; // 15.0.0 patch 41: never yourself
        if (!q) return true;
        return u.name.toLowerCase().includes(q) || (u.position || '').toLowerCase().includes(q);
    });

    listEl.innerHTML = '';
    if (!users.length) {
        listEl.innerHTML = `<div style="padding:14px;opacity:.8;">No users found.</div>`;
        return;
    }

    for (const u of users) {
        const pres = dmState.presenceCache?.[u.key] || {};
        const isOnline = pres.status === 'online';
        const threadId = dmGetThreadId(dmState.userKey, u.key);
        const unreadObj = dmState.unreadCache?.[threadId] || {};
        const unread = Number(unreadObj?.count || 0);
        const lastText = dmSafeText(unreadObj?.lastText || '');
        const lastTs = Number(unreadObj?.lastTs || 0);

        const metaText = lastText ? lastText : String((u.position || '').trim() || (u.site ? ('Site ' + u.site) : ''));
        const metaTime = lastTs ? formatChatTime(lastTs) : '';
        const active = dmState.toKey && dmState.toKey === u.key;

        const row = document.createElement('div');
        row.className = `dm-user${active ? ' active' : ''}`;
        row.setAttribute('role', 'button');
        row.setAttribute('tabindex', '0');

        const initials = dmInitials(u.name);

        row.innerHTML = `
          <div class="dm-left">
            <div class="dm-avatar" aria-hidden="true">
              ${escapeHtml(initials)}
              <span class="dm-dot ${isOnline ? 'online' : ''}"></span>
            </div>
            <div style="min-width:0;">
              <div class="dm-name">${escapeHtml(u.name)}</div>
              <div class="dm-meta">${escapeHtml(metaText)}</div>
            </div>
          </div>
          ${unread > 0 ? `<div class="dm-badge">${unread}</div>` : (metaTime ? `<div class="dm-meta">${escapeHtml(metaTime)}</div>` : ``)}
        `;

        const open = () => dmOpenThread(u.key, u.name);
        row.addEventListener('click', open);
        row.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                open();
            }
        });

        listEl.appendChild(row);
    }

    dmUpdateBadges();
}

function dmSetChatHeader() {
    const titleEl = document.getElementById('dm-chat-title');
    const statusEl = document.getElementById('dm-chat-status');
    const avatarEl = document.getElementById('dm-chat-avatar');
    if (!titleEl || !statusEl) return;
    // 18.0.0 p268 (martin): Call = a Microsoft Teams call to that person's IBA email (everyone is on 365, it rings
    // even when their IBA page is closed, works on PC and phone). The in-page voice pilot (p267) could not connect.
    const voice = document.getElementById('dm-voice-call');
    if (voice) {
        let email = '';
        try {
            const all = typeof getApproversDataSafe === 'function' ? getApproversDataSafe() : {};
            const rec = (all && dmState.toKey) ? all[dmState.toKey] : null;
            email = String((rec && rec.Email) || '').trim().toLowerCase();
        } catch (_) { email = ''; }
        const ok = /^[^\s@]+@iba\.com\.qa$/i.test(email);
        voice.disabled = !dmState.toKey || dmState.toKey === dmState.userKey || !ok;
        voice.title = ok ? 'Teams call' : (dmState.toKey ? 'No IBA email for this person, so Teams cannot call them' : 'Teams call');
        voice.onclick = () => { if (!ok) return; if (window.ibaTeamsCall) window.ibaTeamsCall(email); else window.location.href = 'msteams:/l/call/0/0?users=' + encodeURIComponent(email); }; // p269: Teams app directly
    }

    if (!dmState.toKey) {
        titleEl.textContent = 'Select a user';
        statusEl.textContent = '';
        if (avatarEl) avatarEl.textContent = '?';
        return;
    }

    titleEl.textContent = dmState.toName || 'Chat';
    if (avatarEl) avatarEl.textContent = dmInitials(dmState.toName || '');

    const pres = dmState.presenceCache?.[dmState.toKey];
    const isOnline = pres && pres.status === 'online';
    if (isOnline) {
        statusEl.textContent = 'Online';
    } else {
        const lastSeen = Number(pres?.lastSeen || 0);
        statusEl.textContent = lastSeen ? (`Offline • last seen ${formatChatTime(lastSeen)}`) : 'Offline';
    }
}

function dmClearThreadListener() {
    try {
        if (dmState.threadMessagesRef && dmState.onThreadMsg) {
            dmState.threadMessagesRef.off('child_added', dmState.onThreadMsg);
        }
    } catch (_) { /* ignore */ }
    dmState.threadMessagesRef = null;
    dmState.onThreadMsg = null;
}

function dmOpenThread(toKey, toName) {
    dmEnsureUI();

    // If the modal is already open, do NOT re-run dmOpen() (it can reset layout & feel "stuck" on desktop).
    if (!dmState.open) dmOpen();

    dmState.toKey = String(toKey || '').trim();
    dmState.toName = String(toName || '').trim();
    dmState.threadId = dmGetThreadId(dmState.userKey, dmState.toKey);

    dmSetChatHeader();
    dmRenderUserList(); // update active highlight

    // Mobile (touch) mode: switch to chat view immediately (WhatsApp-like)
    dmSetMobileScreen('chat');
    dmUpdateMobileViewportVars();
    try {
        const dmInput = document.getElementById('dm-input');
        dmInput?.focus();
        setTimeout(() => {
            dmUpdateMobileViewportVars();
            dmInput?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }, 260);
    } catch (_) { /* ignore */ }

    // mark read
    if (dmState.threadId) {
        dmDb().ref(`${DM_UNREAD_ROOT}/${dmState.userKey}/${dmState.threadId}`).remove().catch(() => {});
    }

    // clear list and subscribe
    const msgList = document.getElementById('dm-message-list');
    if (msgList) {
        msgList.innerHTML = '';
        msgList.scrollTop = msgList.scrollHeight;
    }

    dmClearThreadListener();
    if (!dmState.threadId) return;

    dmState.threadMessagesRef = dmDb().ref(`${DM_THREADS_ROOT}/${dmState.threadId}/messages`).limitToLast(200);
    dmState.onThreadMsg = (snap) => {
        const m = snap.val();
        if (!m) return;
        dmRenderMessage(m);
    };
    dmState.threadMessagesRef.on('child_added', dmState.onThreadMsg);
}

function dmRenderMessage(m) {
    const msgList = document.getElementById('dm-message-list');
    if (!msgList) return;

    const fromKey = String(m.fromKey || '');
    const isMe = (fromKey === dmState.userKey);
    const text = dmSafeText(m.text || '');
    if (!text) return;

    const el = document.createElement('div');
    el.className = `dm-msg ${isMe ? 'me' : ''}`;
    const ts = m.ts && typeof m.ts === 'number' ? m.ts : null;
    el.innerHTML = `
      <div>${escapeHtml(text)}</div>
      <div class="dm-ts">${escapeHtml(formatChatTime(ts))}</div>
    `;
    msgList.appendChild(el);

    // Auto scroll if near bottom
    const nearBottom = (msgList.scrollHeight - msgList.scrollTop - msgList.clientHeight) < 120;
    if (nearBottom) msgList.scrollTop = msgList.scrollHeight;
}

function dmSendCurrent() {
    if (!dmState.toKey || !dmState.threadId) {
        dmToast('Messages', 'Select a user first.');
        return;
    }
    const input = document.getElementById('dm-input');
    const text = dmSafeText(input?.value || '');
    if (!text) return;
    if (input) input.value = '';
    dmSendMessage(dmState.toKey, dmState.toName, text);
}

async function dmSendMessage(toKey, toName, text) {
    const fromKey = dmState.userKey;
    const fromName = dmState.userName;
    const threadId = dmGetThreadId(fromKey, toKey);
    if (!fromKey || !toKey || !threadId) return;
    // 15.0.0 patch 39: no messages to yourself (that chat is never listed, so
    // its unread count could not be cleared)
    if (String(fromKey) === String(toKey)) throw new Error('You cannot send a message to yourself.');

    if (!dmCapOk('p')) { dmToast('Messages', 'Daily message limit reached (' + DM_CAPS.p + '). It resets tomorrow.'); return; }
    dmTypingStop(threadId);
    const msgId = dmDb().ref(`${DM_THREADS_ROOT}/${threadId}/messages`).push().key;
    const msg = {
        fromKey,
        fromName,
        toKey,
        toName: String(toName || '').trim(),
        text: dmSafeText(text),
        ts: firebase.database.ServerValue.TIMESTAMP
    };

    const updates = {};
    updates[`${DM_THREADS_ROOT}/${threadId}/participants/${fromKey}`] = true;
    updates[`${DM_THREADS_ROOT}/${threadId}/participants/${toKey}`] = true;
    updates[`${DM_THREADS_ROOT}/${threadId}/names/${fromKey}`] = fromName;
    updates[`${DM_THREADS_ROOT}/${threadId}/names/${toKey}`] = String(toName || '').trim();
    updates[`${DM_THREADS_ROOT}/${threadId}/messages/${msgId}`] = msg;
    updates[`${DM_INBOX_ROOT}/${toKey}/${msgId}`] = msg;

    try {
        await dmDb().ref().update(updates);
        dmCapCount('p');
        // 18.0.0 patch 162 (quiet update): for 1 day after the switch, also drop the message in the OLD inbox, so a
        // colleague whose page has not reloaded yet still gets the pop-up (they read the old database until then).
        try {
            if (window.ibaChatDb && typeof db !== 'undefined' && db && db.ref && window.ibaChatDb !== db) {
                let first = 0; try { first = Number(localStorage.getItem('iba-chat-switch-v1')) || 0; } catch (_) { /* ignore */ }
                if (first && Date.now() - first < 864e5) db.ref(`${DM_INBOX_ROOT}/${toKey}/${msgId}`).set(Object.assign({}, msg, { ts: Date.now() })).catch(() => {});
            }
        } catch (_) { /* ignore */ }
        
        // --- ADDED: PLAY SENT SOUND ---
        window.playMessageSent();
        // ------------------------------

        // Unread counters for recipient
        const base = dmDb().ref(`${DM_UNREAD_ROOT}/${toKey}/${threadId}`);
        base.child('count').transaction(c => (Number(c) || 0) + 1);
        base.child('lastText').set(msg.text);
        base.child('lastTs').set(firebase.database.ServerValue.TIMESTAMP);
        base.child('fromName').set(fromName);
        base.child('fromKey').set(fromKey);
    } catch (e) {
        console.warn('DM send failed:', e);
        dmToast('Messages', 'Message failed to send (check rules / connection).');
    }
}


// 10.4.6: Public helper for WorkDesk task cards to forward a short task summary
// through the existing Direct Messages module without opening the full chat window.
function dmNormalizeLookupName(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s.]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function dmResolveUserByDisplayName(nameOrAttention) {
    const raw = String(nameOrAttention || '').trim();
    if (!raw) return null;

    const data = (typeof getApproversDataSafe === 'function') ? getApproversDataSafe() : null;
    if (!data) return null;

    const users = Object.keys(data).map(key => ({
        key,
        name: String(data[key]?.Name || '').trim(),
        position: String(data[key]?.Position || '').trim(),
        role: String(data[key]?.Role || '').trim(),
        site: String(data[key]?.Site || '').trim()
    })).filter(u => u.name);

    const chunks = raw.split(/[,;\/|]+/).map(x => x.trim()).filter(Boolean);
    const candidates = chunks.length ? chunks : [raw];

    for (const c of candidates) {
        const cNorm = dmNormalizeLookupName(c);
        if (!cNorm) continue;
        let found = users.find(u => dmNormalizeLookupName(u.name) === cNorm);
        if (found) return found;
        found = users.find(u => {
            const n = dmNormalizeLookupName(u.name);
            return n && (n.includes(cNorm) || cNorm.includes(n));
        });
        if (found) return found;
    }

    return null;
}

// ---------------------------------------------------------------------------------------------
// 18.0.0 patch 162 (martin): keep the chat database small. Daily caps per person (200 private,
// 20 public), a usage counter Super Admin can see (chat_usage/{day}/{userKey}), the "writing..."
// flag, and public office messages shown as a small toast to everyone (deleted after 1 day).
// ---------------------------------------------------------------------------------------------
const DM_CAPS = { p: 200, u: 20 };
function dmDay() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function dmCapGet() { try { const v = JSON.parse(localStorage.getItem('iba-chat-cap-v1') || '{}'); return v.day === dmDay() ? v : { day: dmDay(), p: 0, u: 0 }; } catch (_) { return { day: dmDay(), p: 0, u: 0 }; } }
function dmCapOk(kind) { return (dmCapGet()[kind] || 0) < DM_CAPS[kind]; }
function dmCapLeft(kind) { return Math.max(0, DM_CAPS[kind] - (dmCapGet()[kind] || 0)); }
function dmCapCount(kind) {
    const v = dmCapGet(); v[kind] = (v[kind] || 0) + 1; try { localStorage.setItem('iba-chat-cap-v1', JSON.stringify(v)); } catch (_) { /* ignore */ }
    try { if (!dmState.userKey) return; const r = dmDb().ref(`chat_usage/${dmDay()}/${dmState.userKey}`); r.child(kind).transaction((c) => (Number(c) || 0) + 1); r.child('n').set(dmState.userName || ''); } catch (_) { /* ignore */ }
}
const dmTyping = { tid: '', timer: null };
function dmTypingPing(threadId) {
    if (!threadId || !dmState.userKey) return;
    try {
        if (dmTyping.tid !== threadId) { dmTypingStop(dmTyping.tid); dmTyping.tid = threadId; dmDb().ref(`${DM_THREADS_ROOT}/${threadId}/typing/${dmState.userKey}`).set(true).catch(() => {}); }
        if (dmTyping.timer) clearTimeout(dmTyping.timer); dmTyping.timer = setTimeout(() => dmTypingStop(threadId), 5000);
    } catch (_) { /* ignore */ }
}
function dmTypingStop(threadId) {
    if (!threadId || dmTyping.tid !== threadId) return; dmTyping.tid = '';
    if (dmTyping.timer) { clearTimeout(dmTyping.timer); dmTyping.timer = null; }
    try { dmDb().ref(`${DM_THREADS_ROOT}/${threadId}/typing/${dmState.userKey}`).remove().catch(() => {}); } catch (_) { /* ignore */ }
}
// public office messages: everyone sees the newest one as a toast (only messages from the last 10 minutes)
function dmSubscribePublic() {
    try {
        const since = Date.now() - 10 * 60000;
        dmDb().ref('office_chat').orderByChild('ts').startAt(since).limitToLast(3).on('child_added', (snap) => {
            const m = snap.val() || {}; if (!m.text || String(m.fromKey) === String(dmState.userKey)) return;
            if (window.ibaOfficeChatSeesPublic && window.ibaOfficeChatSeesPublic()) return; // the office shows it over the avatar
            dmToast('📢 ' + (m.fromName || 'Everyone'), dmSafeText(m.text));
        });
    } catch (e) { console.warn('Public messages listener failed', e); }
}
async function dmSendPublic(text) {
    const t = dmSafeText(text).slice(0, 200); if (!t || !dmState.userKey) return false;
    if (!dmCapOk('u')) { dmToast('Messages', 'Daily public limit reached (' + DM_CAPS.u + '). It resets tomorrow.'); return false; }
    await dmDb().ref('office_chat').push({ fromKey: dmState.userKey, fromName: dmState.userName, text: t, ts: firebase.database.ServerValue.TIMESTAMP });
    dmCapCount('u');
    // tidy: public messages older than 1 day are deleted
    try { const old = await dmDb().ref('office_chat').orderByChild('ts').endAt(Date.now() - 864e5).limitToFirst(30).once('value'); old.forEach((c) => { c.ref.remove().catch(() => {}); }); } catch (_) { /* ignore */ }
    return true;
}
window.ibaChat = { db: dmDb, threadId: dmGetThreadId, me: () => ({ key: dmState.userKey, name: dmState.userName }), send: (k, n, t) => dmSendDirectMessage(k, n, t), sendPublic: dmSendPublic,
    typing: dmTypingPing, typingStop: dmTypingStop, capLeft: dmCapLeft, caps: DM_CAPS, day: dmDay, safe: dmSafeText };

async function dmSendDirectMessage(toKey, toName, text) {
    try {
        if ((!dmState.initialized || !dmState.userKey) && typeof initDirectMessages === 'function') {
            initDirectMessages();
        }
    } catch (_) { /* ignore */ }
    return dmSendMessage(toKey, toName, text);
}

window.dmResolveUserByDisplayName = dmResolveUserByDisplayName;
window.dmSendDirectMessage = dmSendDirectMessage;

function dmInjectMessagesButtons() {
    // We place Messages next to Logout (desktop footer), and also in the mobile bottom bar.
    const targets = [
        // Mobile bottom bars (main nav lists)
        { ul: document.querySelector('#workdesk-nav ul'), id: 'dm-wd-link', liClass: 'wd-nav-messages-mobile' },
        { ul: document.querySelector('#im-nav ul'),       id: 'dm-im-link', liClass: 'im-nav-messages-mobile' },
        { ul: document.querySelector('#inv-nav ul'),      id: 'dm-inv-link', liClass: 'inv-nav-messages-mobile' },

        // Desktop: footer nav next to Logout
        { ul: document.querySelector('#workdesk-view .workdesk-footer-nav ul'),            id: 'dm-wd-link-footer',  liClass: 'dm-footer-link' },
        { ul: document.querySelector('#invoice-management-view .workdesk-footer-nav ul'), id: 'dm-im-link-footer',  liClass: 'dm-footer-link' },
        { ul: document.querySelector('#inventory-view .workdesk-footer-nav ul'),          id: 'dm-inv-link-footer', liClass: 'dm-footer-link' },
    ];

    for (const t of targets) {
        if (!t.ul) continue;

        // --- Cleanup: remove any legacy/duplicate "Messages" entries inside this list ---
        const allMsgAnchors = Array.from(t.ul.querySelectorAll('a')).filter(a => {
            const txt = (a.textContent || '').trim().toLowerCase();
            return a.classList.contains('dm-messages-link') || txt === 'messages';
        });

        const preferred = t.ul.querySelector(`#${t.id}`);
        if (preferred) {
            allMsgAnchors.forEach(a => {
                if (a !== preferred) a.closest('li')?.remove();
            });
        } else if (allMsgAnchors.length > 0) {
            // Re-use the first legacy "Messages" anchor (upgrade-in-place), remove the rest.
            const keep = allMsgAnchors[0];
            allMsgAnchors.slice(1).forEach(a => a.closest('li')?.remove());

            keep.id = t.id;
            keep.classList.add('dm-messages-link');
            keep.innerHTML = `
                <i class="fa-solid fa-comments"></i> Messages
                <span class="notification-badge dm-unread-badge" style="display:none; margin-left:8px;">0</span>
            `;
        }

        // If still missing, inject it
        if (!t.ul.querySelector(`#${t.id}`)) {
            const li = document.createElement('li');
            if (t.liClass) li.className = t.liClass;
            li.innerHTML = `
              <a href="#" id="${t.id}" class="dm-messages-link">
                <i class="fa-solid fa-comments"></i> Messages
                <span class="notification-badge dm-unread-badge" style="display:none; margin-left:8px;">0</span>
              </a>
            `;

            // Insert before logout if possible
            const logoutLi = Array.from(t.ul.children).find(x => (x.textContent || '').toLowerCase().includes('logout'));
            if (logoutLi) t.ul.insertBefore(li, logoutLi);
            else t.ul.appendChild(li);
        }

        // Bind click (ensure it is bound exactly once)
        const a = t.ul.querySelector(`#${t.id}`);
        if (a && !a.dataset.dmBound) {
            a.dataset.dmBound = '1';
            a.addEventListener('click', (e) => {
                e.preventDefault();
                dmOpen();
            });
        }
    }

    dmUpdateBadges();
}

function dmStartPresence() {
    if (!dmState.userKey) return;
    dmState.connectedRef = dmDb().ref('.info/connected');
    dmState.onConnected = (snap) => {
        if (snap.val() !== true) return;
        dmState.presenceRef = dmDb().ref(`${DM_PRESENCE_ROOT}/${dmState.userKey}`);
        const offlinePayload = {
            name: dmState.userName,
            status: 'offline',
            lastSeen: firebase.database.ServerValue.TIMESTAMP
        };
        dmState.presenceRef.onDisconnect().set(offlinePayload);
        dmState.presenceRef.set({
            name: dmState.userName,
            status: 'online',
            lastSeen: firebase.database.ServerValue.TIMESTAMP
        });
    };
    dmState.connectedRef.on('value', dmState.onConnected);

    if (dmState.heartbeatInterval) clearInterval(dmState.heartbeatInterval);
    // Heartbeat keeps your "online" status fresh. Slower interval = less mobile data.
    dmState.heartbeatInterval = setInterval(() => {
        if (dmState.presenceRef) {
            dmState.presenceRef.update({ status: 'online', lastSeen: firebase.database.ServerValue.TIMESTAMP });
        }
    }, 120_000);

    window.addEventListener('beforeunload', () => {
        try {
            dmState.presenceRef?.update({ status: 'offline', lastSeen: firebase.database.ServerValue.TIMESTAMP });
        } catch (_) { /* ignore */ }
    });

    // NOTE: We subscribe to the presence list only while the Messages window is open.
    // This reduces background downloads on mobile.
}

function dmSubscribePresenceList() {
    if (dmState.presenceListRef) return;
    dmState.presenceCache = dmState.presenceCache || {};
    dmState.presenceListRef = dmDb().ref(DM_PRESENCE_ROOT);

    const onChild = (snap) => {
        dmState.presenceCache[snap.key] = snap.val() || {};
        if (dmState.open) dmRenderUserList();
        dmSetChatHeader();
    };
    const onRemoved = (snap) => {
        try { delete dmState.presenceCache[snap.key]; } catch (_) { /* ignore */ }
        if (dmState.open) dmRenderUserList();
        dmSetChatHeader();
    };

    dmState.onPresenceChild = onChild;
    dmState.onPresenceRemoved = onRemoved;

    dmState.presenceListRef.on('child_added', onChild);
    dmState.presenceListRef.on('child_changed', onChild);
    dmState.presenceListRef.on('child_removed', onRemoved);
}

function dmUnsubscribePresenceList() {
    try {
        if (!dmState.presenceListRef) return;
        if (dmState.onPresenceChild) {
            dmState.presenceListRef.off('child_added', dmState.onPresenceChild);
            dmState.presenceListRef.off('child_changed', dmState.onPresenceChild);
        }
        if (dmState.onPresenceRemoved) {
            dmState.presenceListRef.off('child_removed', dmState.onPresenceRemoved);
        }
    } catch (_) { /* ignore */ }
    dmState.presenceListRef = null;
    dmState.onPresenceChild = null;
    dmState.onPresenceRemoved = null;
}

function dmSubscribeInbox() {
    if (!dmState.userKey) return;

    // Bootstrap guard:
    // When attaching a child_added listener, Firebase will immediately emit existing
    // pending inbox items (undelivered while offline). We still toast those, but we
    // only auto-open the DM modal for *new* incoming messages while the user is
    // actively using the system.
    try {
        dmState.inboxBootstrapped = false;
        if (dmState.inboxBootTimer) clearTimeout(dmState.inboxBootTimer);
        dmState.inboxBootTimer = setTimeout(() => {
            dmState.inboxBootstrapped = true;
        }, 1200);
    } catch (_) { /* ignore */ }

    dmState.inboxRef = dmDb().ref(`${DM_INBOX_ROOT}/${dmState.userKey}`).limitToLast(50);
    dmState.onInbox = (snap) => {
        const m = snap.val();
        if (!m) return;
        const fromKey = String(m.fromKey || '');
        const fromName = String(m.fromName || m.from || 'Message');
        const text = dmSafeText(m.text || '');
        // 18.0.0 patch 162: the IBA Office mini chat with this person is open -> the office shows it (head bubble), no toast/pop-up
        try { if (window.ibaOfficeChatTake && window.ibaOfficeChatTake(m)) { snap.ref.remove().catch(() => {}); return; } } catch (_) { /* ignore */ }
        
        if (text) {
            dmToast(fromName, text);
            
            // --- ADDED: PLAY POP SOUND (Only for new messages, not old ones loading in) ---
            if (dmState.inboxBootstrapped) {
                window.playMessagePop();
            }
            // ------------------------------------------------------------------------------
        }

        // Auto-open the chat (modal + sender thread) only when:
        // - user is actively using the system (tab is visible)
        // - message arrived after bootstrap
        // - neither AI Office nor the Messages window is already open
        // - basic throttle to prevent spam-opening
        try {
            const now = Date.now();
            const canAutoOpen =
                !!fromKey &&
                fromKey !== dmState.userKey &&
                !dmState.open &&
                !document.body.classList.contains('iba-office-on') &&
                (document.visibilityState === 'visible') &&
                (dmState.inboxBootstrapped === true) &&
                (now - (Number(dmState.lastAutoOpenAt || 0)) > 6000);

            if (canAutoOpen) {
                dmState.lastAutoOpenAt = now;
                dmOpenThread(fromKey, fromName);
            }
        } catch (_) { /* ignore */ }

        // remove from inbox to avoid duplicates
        snap.ref.remove().catch(() => {});
    };
    dmState.inboxRef.on('child_added', dmState.onInbox);
    // 18.0.0 patch 162: for 3 days after the switch to the chat database, also pick up anything a colleague still on
    // the old version sent to the OLD inbox (shown once as usual, then removed there).
    try {
        if (window.ibaChatDb && typeof db !== 'undefined' && db && db.ref && window.ibaChatDb !== db) {
            var KEY = 'iba-chat-switch-v1', first = 0;
            try { first = Number(localStorage.getItem(KEY)) || 0; if (!first) { first = Date.now(); localStorage.setItem(KEY, String(first)); } } catch (_) { first = Date.now(); }
            if (Date.now() - first < 3 * 864e5) db.ref(`${DM_INBOX_ROOT}/${dmState.userKey}`).limitToLast(50).on('child_added', dmState.onInbox);
        }
    } catch (_) { /* ignore */ }
}

function dmSubscribeUnread() {
    if (!dmState.userKey) return;
    dmState.unreadRef = dmDb().ref(`${DM_UNREAD_ROOT}/${dmState.userKey}`);
    dmState.onUnread = (snap) => {
        dmState.unreadCache = snap.val() || {};
        // 15.0.0 patch 39: an old message to yourself left a count that could
        // never be cleared - drop it
        const selfThread = dmGetThreadId(dmState.userKey, dmState.userKey);
        if (selfThread && dmState.unreadCache[selfThread]) {
            delete dmState.unreadCache[selfThread];
            dmDb().ref(`${DM_UNREAD_ROOT}/${dmState.userKey}/${selfThread}`).remove().catch(() => {});
        }
        dmUpdateBadges();
        if (dmState.open) dmRenderUserList();
    };
    dmState.unreadRef.on('value', dmState.onUnread);
}

function initDirectMessages() {
    if (dmState.initialized) return;
    if (!currentApprover || !currentApprover.key) return;

    dmState.userKey = String(currentApprover.key);
    dmState.userName = String(currentApprover.Name || currentApprover.Username || currentApprover.Email || 'User').trim();
    dmState.initialized = true;
    window.ibaChatVoice?.startChat(dmState.userKey);

    // Preload approvers so the user list can render immediately.
    try {
        ensureApproverDataCached(false).then(() => {
            if (dmState.open) dmRenderUserList();
        });
    } catch (_) { /* ignore */ }

    // If an older "Live Chat" bubble exists in the DOM from previous versions,
    // hide it to avoid confusion (DM is the supported chat feature).
    try {
        document.getElementById('live-chat-fab')?.classList.add('hidden');
        document.getElementById('live-chat-panel')?.classList.add('hidden');
    } catch (_) { /* ignore */ }

    try { dmEnsureUI(); } catch (_) {}
    try { dmInjectMessagesButtons(); } catch (_) {}
    try { dmStartPresence(); } catch (e) { console.warn('DM presence init failed:', e); }
    try { dmSubscribeUnread(); } catch (e) { console.warn('DM unread init failed:', e); }
    try { dmSubscribeInbox(); } catch (e) { console.warn('DM inbox init failed:', e); }
    try { dmSubscribePublic(); } catch (_) { /* ignore */ }
}

function shutdownDirectMessages() {
    window.ibaChatVoice?.stopChat();
    try {
        dmClearThreadListener();
        if (dmState.heartbeatInterval) {
            clearInterval(dmState.heartbeatInterval);
            dmState.heartbeatInterval = null;
        }
        if (dmState.presenceRef) {
            dmState.presenceRef.update({ status: 'offline', lastSeen: firebase.database.ServerValue.TIMESTAMP });
        }
        if (dmState.connectedRef && dmState.onConnected) dmState.connectedRef.off('value', dmState.onConnected);
        if (dmState.inboxRef && dmState.onInbox) dmState.inboxRef.off('child_added', dmState.onInbox);
        if (dmState.unreadRef && dmState.onUnread) dmState.unreadRef.off('value', dmState.onUnread);
        dmUnsubscribePresenceList();
    } catch (e) {
        console.warn('DM shutdown warning:', e);
    }
}



// #endregion BLOCK 04 — DIRECT MESSAGES / CHAT MODULE
