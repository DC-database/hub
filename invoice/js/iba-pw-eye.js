/* js/iba-pw-eye.js - 18.0.0 patch 528 (martin): an eye on every password box (sign in, first setup,
   "Make your own password", Settings) so people can see what they typed and check both boxes match.
   Click = show, click again = hide. Works on boxes added later too (pop-ups). */
(function () {
  'use strict';
  if (window.ibaPwEye) return;
  var css = document.createElement('style');
  var E = 'html body .iba-pw-wrap>button.iba-pw-eye.iba-pw-eye';
  var rules =
    'html body .iba-pw-wrap{position:relative!important;display:block!important;width:100%!important}' +
    'html body .iba-pw-wrap>input{width:100%!important;padding-right:44px!important;box-sizing:border-box!important}' +
    E + '{position:absolute!important;right:6px!important;left:auto!important;top:50%!important;bottom:auto!important;transform:translateY(-50%)!important;width:32px!important;min-width:0!important;height:32px!important;min-height:0!important;' +
    'border:0!important;border-radius:8px!important;background:transparent!important;background-image:none!important;color:#8a97a0!important;cursor:pointer!important;display:grid!important;place-items:center!important;' +
    'padding:0!important;margin:0!important;z-index:2!important;box-shadow:none!important;animation:none!important;font-size:0!important}' +
    E + ':hover{color:#3FB8C8!important;background:rgba(63,184,200,.12)!important}' + E + '.on{color:#3FB8C8!important}' +
    E + ' svg{width:18px!important;height:18px!important;display:block!important}';
  // same rules inside @layer iba-ui too: layered !important (login button styles) beats unlayered !important
  css.textContent = rules + '@layer iba-ui{' + rules + '}';
  (document.head || document.documentElement).appendChild(css);
  var OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var SHUT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.9 17.9A10.4 10.4 0 0 1 12 19c-6.4 0-10-7-10-7a18.5 18.5 0 0 1 5.1-5.9M9.9 5.2A9.6 9.6 0 0 1 12 5c6.4 0 10 7 10 7a18.6 18.6 0 0 1-2.2 3.2M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="M2 2l20 20"/></svg>';
  function add(inp) {
    if (!inp || inp.dataset.ibaEye || !inp.parentNode) return;
    inp.dataset.ibaEye = '1';
    var wrap = document.createElement('span');
    wrap.className = 'iba-pw-wrap';
    var cs = window.getComputedStyle(inp);
    wrap.style.marginTop = cs.marginTop; wrap.style.marginBottom = cs.marginBottom;
    inp.style.marginTop = '0'; inp.style.marginBottom = '0';
    inp.parentNode.insertBefore(wrap, inp);
    wrap.appendChild(inp);
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'iba-pw-eye'; b.tabIndex = -1;
    b.title = 'Show password'; b.setAttribute('aria-label', 'Show password'); b.innerHTML = OPEN;
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    b.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      var show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      b.classList.toggle('on', show);
      b.innerHTML = show ? SHUT : OPEN;
      b.title = show ? 'Hide password' : 'Show password'; b.setAttribute('aria-label', b.title);
      try { inp.focus({ preventScroll: true }); var n = inp.value.length; inp.setSelectionRange(n, n); } catch (_) {}
    });
    wrap.appendChild(b);
  }
  function scan(root) { try { (root || document).querySelectorAll('input[type="password"]:not([data-iba-eye])').forEach(add); } catch (_) {} }
  // hide again when a form is sent, so the next person never sees an open password
  document.addEventListener('submit', function (e) {
    try { e.target.querySelectorAll('input[data-iba-eye]').forEach(function (i) { if (i.type === 'text') { i.type = 'password'; var b = i.parentNode.querySelector('.iba-pw-eye'); if (b) { b.classList.remove('on'); b.innerHTML = OPEN; } } }); } catch (_) {}
  }, true);
  function start() {
    scan();
    var t = 0; // light: one look at most every 300 ms, only when nodes were added
    new MutationObserver(function (ms) { if (t) return; for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) { t = setTimeout(function () { t = 0; scan(); }, 300); return; } })
      .observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  window.ibaPwEye = { scan: scan };
})();
