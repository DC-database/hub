/* Keep the saved session until logout or password reset. Check for a reset
   while the app is open and wait for a safe moment before ending the session. */
(function () {
    'use strict';
    if (window.ibaDaily) return;
    var KEY = 'approverKey';
    var NOTE = 'iba-daily-note-v1';
    var TEST = '__IBA_TEST_PREVIEW__';
    function get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
    function del(k) { try { localStorage.removeItem(k); } catch (_) {} }
    function visible(el) { if (!el || !el.getClientRects().length) return false; var cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05; }
    function busy() {
        try { var s = window.ibaSilentUpdate && window.ibaSilentUpdate.state && window.ibaSilentUpdate.state(); if (s && s.busy) return true; } catch (_) {}
        var pops = document.querySelectorAll('.modal-container, .modal:not(.hidden), [role="dialog"]:not(#iba-system-update-notice), .swal2-container, [data-iba-pwd]');
        for (var i = 0; i < pops.length; i++) if (visible(pops[i])) return true;
        var a = document.activeElement;
        if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) && String(a.value || a.textContent || '').trim()) return true;
        return false;
    }
    var clearedNow = '';
    function myKey() { var k = get(KEY); return (k && k !== TEST) ? k : ''; }
    function readStatus() {
        var k = myKey();
        if (!k) return;
        var d = null; try { d = (typeof db !== 'undefined' && db && db.ref) ? db : null; } catch (_) {}
        if (!d) return;
        try {
            d.ref('approvers/' + k + '/PwdStatus').once('value').then(function (s) {
                if (myKey() !== k) return;
                clearedNow = s && s.val() === 'cleared' ? k : '';
                if (clearedNow) kick();
            }).catch(function () {});
        } catch (_) {}
    }
    function kick() {
        if (!clearedNow || myKey() !== clearedNow || busy()) return;
        try { sessionStorage.setItem(NOTE, 'cleared'); } catch (_) {}
        try { if (typeof handleLogout === 'function') { handleLogout(); return; } } catch (_) {}
        del(KEY);
        location.reload();
    }
    setTimeout(readStatus, 20000);
    setInterval(readStatus, 10 * 60000);
    setInterval(kick, 15000); // waits for a safe moment (no pop-up / typed text)

    // 3. a short note on the sign-in screen
    function note() {
        var n = null; try { n = sessionStorage.getItem(NOTE); } catch (_) {}
        if (!n || get(KEY)) return;
        try { sessionStorage.removeItem(NOTE); } catch (_) {}
        if (n !== 'cleared') return;
        var d = document.createElement('div');
        d.id = 'iba-daily-note';
        d.setAttribute('role', 'status');
        d.textContent = 'Your password was cleared. Sign in to set a new password.';
        d.style.cssText = 'position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:2147483600;background:#0C0E11;color:#EBD8A8;border:1px solid rgba(227,201,138,.45);border-radius:12px;padding:10px 18px;font:600 14px/1.3 Inter,Segoe UI,Arial,sans-serif;box-shadow:0 12px 34px rgba(0,0,0,.45);max-width:calc(100vw - 32px);text-align:center';
        document.body.appendChild(d);
        setTimeout(function () { try { d.remove(); } catch (_) {} }, 9000);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(note, 800); });
    else setTimeout(note, 800);

    window.ibaDaily = { readStatus: readStatus };
})();
