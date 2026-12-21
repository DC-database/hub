/* ==========================================================================
   js/iba-office-hud.js — 18.0.0 patch 451 (martin: the p448 menu was congested; sample "AI Office: clean menu sample",
   Sims-like: you know where to look, everything else hidden until clicked). The AI Office menu on a PC in the 3D office:
     - bottom left: your own 3D character standing in front of a glass panel (head above it), name, room, three tiles
       (Tasks · Printing · Bots busy for the Super Admin; Tasks · Online · My room for others), Find me · Walk · Home.
       Click the character = My panel (the office side panel: My work, Tasks, Bots, Prints) just above it.
     - bottom centre: Overview · My office, zoom out / in, "…" (every other view button: Walking-in, Pan, Turn, Stairs,
       Lift, Blinds, mini map) and the time of day
     - top right: small icons IRIS · Build · IBA Information · Reports · Team · Log · Settings | Full screen · Close;
       office log lines pop up under them as small cards that fade away
     - top centre: the command bar, and under it one line saying what a bot is doing now
     - Build (hammer) opens Build mode: the menu hides and the office pauses (people and bots stand still)
     - mini map hidden until asked for ("…" > Mini map)
   Nothing new is read from Firebase. Settings > "New menu" off = the old menu (kept in this browser).
   Phones / touch screens keep the current menu.
   ========================================================================== */
(function () {
'use strict';
if (window.ibaOfficeHud) return;
// p555 (martin): full screen hid every menu and the way back; ☰ Menu next to the search box or Esc brings them back
document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; const r = document.getElementById('iba-office'); if (r && !r.hidden && r.classList.contains('iba-real-fold')) { r.classList.remove('iba-real-fold'); e.stopPropagation(); } }, true);
const KEY = 'iba-office-hud-v1';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const root = () => document.getElementById('iba-office');
const A = () => window.ibaOfficeHudApi || null;
const R = () => window.ibaOfficeReal || null;
const can = (w) => { try { return !!A()?.can(w); } catch (_) { return false; } };
const wanted = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch (_) { return true; } };

const CSS = `
#iba-office.iba-hud :is(.iba-real-panel-tab,.iba-hud-hide,.iba-real-zoom,#iba-hb-open){display:none!important}
#iba-office.iba-hud.iba-hb-on .hud{display:none!important}
#iba-office.iba-hud .hud{position:absolute;z-index:6;font:600 13px Inter,system-ui,sans-serif;color:#eef2fa}
#iba-office.iba-hud .hud[hidden]{display:none!important}
#iba-office.iba-hud .hud-glass{background:rgba(12,21,29,.9);border:1px solid rgba(120,202,207,.34);border-radius:16px;box-shadow:0 6px 18px rgba(0,0,0,.35)}
#iba-office.iba-hud .hud button{font:inherit;color:inherit;cursor:pointer}
#iba-office.iba-hud .hud button:focus-visible{outline:2px solid #7fe3f0;outline-offset:2px}
#iba-office.iba-hud .hud-ib{position:relative;width:40px;height:40px;border-radius:12px;border:0;background:rgba(255,255,255,.07);display:grid;place-items:center;font-size:16px;padding:0}
#iba-office.iba-hud .hud-ib:hover{background:rgba(255,255,255,.15)}
#iba-office.iba-hud .hud-ib.on{background:#3FB8C8;color:#05201C}
#iba-office.iba-hud .hud-ib b{position:absolute;top:-4px;right:-4px;min-width:17px;padding:0 4px;border-radius:9px;background:#ff7a1a;color:#fff;font-size:10px;line-height:17px}
#iba-office.iba-hud .hud-ib b:empty{display:none}
#iba-office.iba-hud .hud-ib.iris{background:radial-gradient(circle at 35% 35%,#9ff4ff,#3FB8C8 55%,#1a6d7a);color:#05201C}
/* top right tools */
#iba-office.iba-hud .hud-tools{top:12px;right:12px;display:flex;gap:6px;padding:6px;align-items:center}
#iba-office.iba-hud .hud-tools i.sep{width:1px;height:26px;background:rgba(120,202,207,.34);margin:0 2px}
/* notification cards */
#iba-office.iba-hud .hud-toasts{top:70px;right:12px;width:300px;display:flex;flex-direction:column;gap:6px;pointer-events:none}
#iba-office.iba-hud .hud-toast{pointer-events:auto;display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:12px;font-weight:500;animation:hudIn .35s ease}
#iba-office.iba-hud .hud-toast i.fa-solid{width:30px;height:30px;border-radius:50%;flex:none;display:grid;place-items:center;background:#22313f;color:#7fe3f0}
#iba-office.iba-hud .hud-toast span{flex:1;min-width:0}
#iba-office.iba-hud .hud-toast button{border:0;background:none;color:#9fb3c8;padding:2px 4px}
@keyframes hudIn{from{opacity:0;transform:translateX(18px)}}
/* top centre: command bar + what a bot is doing */
/* p452: the command bar sits in the character panel, with a › drawer of commands (F2 = all my commands) */
#iba-office.iba-hud.iba-real .iba-off-cmd{left:176px;right:auto;top:auto;bottom:14px;transform:none;width:256px!important;min-width:0;padding:0;background:none;border:0;box-shadow:none;flex-wrap:nowrap;z-index:7}
#iba-office.iba-hud.iba-real .iba-off-cmd>:not(input){display:none!important}
#iba-office.iba-hud.iba-real.iba-real-fold .iba-off-cmd>.iba-real-restore{display:flex!important;align-items:center;justify-content:center;flex:0 0 auto;min-width:86px;height:36px;margin-left:6px;padding:0 12px;border-radius:10px;border:1px solid rgba(63,184,200,.6);background:rgba(10,19,27,.78);color:#EAF4F7;font:600 13px Inter,system-ui,sans-serif;cursor:pointer}
#iba-office.iba-hud.iba-real.iba-real-fold .iba-off-cmd>.iba-real-restore::after{content:' Menu'}
#iba-office.iba-hud.iba-real.iba-real-fold .iba-off-cmd{width:350px!important}
#iba-office.iba-hud.iba-real .iba-off-cmd input{flex:1 1 auto;font:500 14px Inter,system-ui,sans-serif;padding:8px 10px;border-radius:10px;border:1px solid rgba(120,202,207,.34);background:rgba(255,255,255,.06);color:#eef2fa}
#iba-office.iba-hud .hud-slide{left:440px;bottom:14px;width:36px;height:37px;border-radius:10px;border:0;background:rgba(255,255,255,.1);font-size:16px;z-index:7}
#iba-office.iba-hud .hud-slide.on{background:#3FB8C8;color:#05201C}
#iba-office.iba-hud .hud-drawer{left:480px;bottom:0;width:290px;height:132px;padding:10px;border-radius:0 18px 0 0;border-left:0;border-bottom:0;display:flex;flex-direction:column;gap:4px;overflow:auto;transform-origin:left;animation:hudSlide .25s ease}
#iba-office.iba-hud .hud-drawer button{border:0;text-align:left;padding:7px 10px;border-radius:9px;background:rgba(255,255,255,.05);display:flex;justify-content:space-between;gap:8px;font-weight:600}
#iba-office.iba-hud .hud-drawer button:hover{background:rgba(255,255,255,.13)}
#iba-office.iba-hud .hud-drawer kbd{font:700 11px Inter,sans-serif;color:#9fb3c8}
@keyframes hudSlide{from{transform:scaleX(.2);opacity:0}}
/* p452: the side panel has no profile header (name, picture and buttons live in the corner); its own title instead */
#iba-office.iba-hud .iba-off-side :is(.iba-off-panel-profile,.iba-off-bt-tabs){display:none!important}
#iba-office.iba-hud .iba-off-side .hud-side-h{display:flex;justify-content:space-between;align-items:center;margin:0 0 4px;font:800 16px Inter,system-ui,sans-serif;color:#eef2fa}
#iba-office.iba-hud .iba-off-side .hud-side-h button{border:0;background:rgba(255,255,255,.08);border-radius:10px;width:32px;height:32px;color:inherit;cursor:pointer}
#iba-office.iba-hud .iba-off-settings-actions :is([data-office-control="me"],[data-office-control="mydesk"],[data-office-control="all"],[data-office-control="iris"],[data-office-control="build"]){display:none!important}
#iba-office.iba-hud .hud-act{top:12px;left:50%;transform:translateX(-50%);display:flex;gap:8px;align-items:center;padding:5px 14px 5px 6px;border-radius:999px;max-width:440px;font-weight:600}
#iba-office.iba-hud .hud-act i.fa-solid{width:26px;height:26px;border-radius:50%;background:#22313f;color:#7fe3f0;display:grid;place-items:center;font-size:12px;flex:none}
#iba-office.iba-hud .hud-act span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* right panels: Team, Reports (own) and Log, Settings (office side panel) */
#iba-office.iba-hud .hud-panel{top:70px;right:12px;bottom:84px;width:360px;padding:14px;display:flex;flex-direction:column;gap:10px;overflow:auto}
#iba-office.iba-hud .hud-panel h3{margin:0;font-size:16px;display:flex;justify-content:space-between;align-items:center}
#iba-office.iba-hud .hud-panel h3 button{border:0;background:rgba(255,255,255,.08);border-radius:10px;width:32px;height:32px}
#iba-office.iba-hud .hud-panel p{margin:0;color:#b9c6d8;font-weight:500}
#iba-office.iba-hud .hud-row{display:flex;gap:10px;align-items:center;padding:9px 10px;border-radius:12px;background:rgba(255,255,255,.05)}
#iba-office.iba-hud .hud-row i.dot{width:10px;height:10px;border-radius:50%;background:#64748b;flex:none}
#iba-office.iba-hud .hud-row i.dot.on{background:#22c55e}
#iba-office.iba-hud .hud-row div{flex:1;min-width:0}
#iba-office.iba-hud .hud-row small{display:block;color:#9fb3c8;font-weight:500}
#iba-office.iba-hud .hud-row button{border:0;border-radius:9px;padding:6px 12px;background:#3FB8C8;color:#05201C;font-weight:800}
#iba-office.iba-hud .hud-tag{font-size:11px;padding:1px 7px;border-radius:7px;background:rgba(255,255,255,.1);margin-left:6px}
#iba-office.iba-hud.iba-real .iba-off-side{top:70px!important;right:12px!important;left:auto!important;bottom:84px!important;width:360px!important;max-height:none!important}
#iba-office.iba-hud.iba-real.hud-p-tasks .iba-off-side{top:70px!important;left:12px!important;right:auto!important;bottom:262px!important}
#iba-office.iba-hud.iba-real.hud-p-settings .iba-off-side{bottom:auto!important;max-height:calc(100% - 160px)!important}
#iba-office.iba-hud.hud-p-tasks .iba-off-side>section:last-of-type{display:none}
#iba-office.iba-hud.hud-p-log .iba-off-side>:is(.iba-off-bt,.iba-off-cabs,.iba-off-profile){display:none}
#iba-office.iba-hud.hud-p-settings .iba-off-side>:is(.iba-off-cabs,section:last-of-type,.iba-off-profile){display:none}
#iba-office.iba-hud.hud-p-settings .iba-off-side :is(.iba-off-bt-tabs,.iba-off-bt-body){display:none}
#iba-office.iba-hud.hud-p-settings .iba-off-side .iba-off-settings[hidden]{display:block}
#iba-office.iba-hud .hud-switch{display:flex;gap:8px;align-items:center;margin-top:8px;font-weight:700;cursor:pointer}
/* bottom left: your character */
#iba-office.iba-hud .hud-me{left:0;bottom:0;width:480px;height:226px;pointer-events:none}
#iba-office.iba-hud .hud-me>*{pointer-events:auto}
#iba-office.iba-hud .hud-me .pl{position:absolute;left:0;bottom:0;width:480px;height:132px;border-radius:0 22px 0 0;border-left:0;border-bottom:0}
#iba-office.iba-hud .hud-me .vt{position:absolute;left:7px;bottom:14px;writing-mode:vertical-rl;transform:rotate(180deg);font-size:10px;font-weight:800;letter-spacing:.04em;color:#7fe3f0;pointer-events:none}
#iba-office.iba-hud .hud-me .look{position:absolute;left:44px;bottom:122px;z-index:3;width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(20,26,32,.88);color:#3FB8C8;font-size:13px;display:grid;place-items:center;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.35)}
#iba-office.iba-hud .hud-me .look:hover{background:#3FB8C8;color:#06151a}
#iba-office.iba-hud .hud-me .arr{position:absolute;left:44px;bottom:82px;z-index:3;width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(20,26,32,.88);color:#3FB8C8;font-size:13px;display:grid;place-items:center;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.35)}
#iba-office.iba-hud .hud-me .arr:hover,#iba-office.iba-hud .hud-me.arranging .arr{background:#3FB8C8;color:#06151a}
#iba-office.iba-hud .hud-me.arranging .thought::before{content:"";position:absolute;left:-45px;bottom:35px;width:350px;height:250px;border-radius:18px;background:rgba(6,16,32,.35) radial-gradient(circle,rgba(255,255,255,.45) 2px,transparent 3px) 0 0/50px 50px;border:1px dashed rgba(63,184,200,.5);pointer-events:none}
#iba-office.iba-hud .hud-me.arranging .thought button{cursor:grab;animation:hudWig .5s ease-in-out infinite alternate}
#iba-office.iba-hud .hud-me.arranging .thought button.drag{cursor:grabbing;animation:none;z-index:5;box-shadow:0 8px 20px rgba(0,0,0,.45)}
@keyframes hudWig{from{rotate:-4deg}to{rotate:4deg}}
#iba-office.iba-hud .hud-me .arrp{position:absolute;left:420px;bottom:150px;z-index:4;width:270px;padding:14px;border-radius:16px;color:#EAF4F7;font-size:13px;pointer-events:auto}
#iba-office.iba-hud .hud-me .arrp b{display:block;font-size:15px}
#iba-office.iba-hud .hud-me .arrp small{display:block;color:#9FB3C2;margin:2px 0 10px;white-space:normal;overflow:visible}
#iba-office.iba-hud .hud-me .arrp .q span{display:block;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#8FA3B3;margin-bottom:6px}
#iba-office.iba-hud .hud-me .arrp label{display:flex;align-items:center;gap:8px;padding:4px 0;cursor:pointer;color:#EAF4F7;-webkit-text-fill-color:#EAF4F7;font-size:13px;opacity:1}
#iba-office.iba-hud .hud-me .arrp label i{width:18px;color:#3FB8C8;text-align:center}
#iba-office.iba-hud .hud-me .arrp p{display:flex;gap:8px;justify-content:flex-end;margin:12px 0 0}
#iba-office.iba-hud .hud-me .arrp p button{height:34px;padding:0 14px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:none;color:#EAF4F7;font-weight:700;cursor:pointer}
#iba-office.iba-hud .hud-me .arrp p button.ok{background:#3FB8C8;border-color:#3FB8C8;color:#06151a}
#iba-office.iba-hud .hud-me .who{position:absolute;left:22px;bottom:0;width:150px;height:200px;border:0;padding:0;background:none;display:flex;align-items:flex-end;justify-content:center}
#iba-office.iba-hud .hud-me .who img{width:150px;height:188px;object-fit:cover;object-position:top;filter:drop-shadow(0 6px 10px rgba(0,0,0,.45));transition:transform .2s}
#iba-office.iba-hud .hud-me .who:hover img{transform:translateY(-3px)}
#iba-office.iba-hud .hud-me .who .ini{width:96px;height:96px;margin-bottom:22px;border-radius:50%;background:#2a4256;border:3px solid #3FB8C8;display:grid;place-items:center;font-size:36px;font-weight:800}
#iba-office.iba-hud .hud-me .info{position:absolute;left:176px;right:14px;bottom:62px;display:flex;flex-direction:column;gap:2px}
#iba-office.iba-hud .hud-me .nm{font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:150px}
#iba-office.iba-hud .hud-me small{color:#9fb3c8;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:150px}
#iba-office.iba-hud .hud-me .tiles{display:none;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:8px;max-width:290px}
#iba-office.iba-hud .hud-me .tiles button{border:0;padding:5px 4px;border-radius:10px;background:rgba(255,255,255,.07);font-size:11px;font-weight:500;color:#9fb3c8;line-height:1.2;text-align:center}
#iba-office.iba-hud .hud-me .tiles button b{display:block;font-size:16px;color:#eef2fa}
#iba-office.iba-hud .hud-me .tiles button.hot{background:#ff7a1a;color:#fff}
#iba-office.iba-hud .hud-me .tiles button.hot b{color:#fff}
#iba-office.iba-hud .hud-me .acts{position:absolute;left:328px;bottom:68px;display:flex;gap:6px}
#iba-office.iba-hud .hud-me .acts .hud-ib{width:30px;height:30px;border-radius:50%;font-size:13px}
#iba-office.iba-hud .hud-me .thought{position:absolute;left:97px;bottom:151px;width:0;height:0;z-index:2;pointer-events:none}
#iba-office.iba-hud .hud-me .thought button{position:absolute;left:calc(var(--arc-x) - 21px);bottom:calc(var(--arc-y) - 21px);width:42px;height:42px;border:0;border-radius:50%;background:#f4f7fb;color:#24384b;display:grid;place-items:center;font-size:16px;box-shadow:0 3px 8px rgba(0,0,0,.4);padding:0;pointer-events:auto}
@media (max-height:440px){#iba-office.iba-hud .hud-me .thought{scale:.8;transform-origin:0 0}}
#iba-office.iba-hud .hud-me .thought button:hover{background:#fff}
#iba-office.iba-hud .hud-me .thought button.on{background:#3FB8C8;color:#05201C}
#iba-office.iba-hud .hud-me .thought button b{position:absolute;top:-5px;right:-5px;min-width:18px;padding:0 4px;border-radius:9px;background:#ff7a1a;color:#fff;font-size:10px;line-height:18px}
#iba-office.iba-hud .hud-me .thought button b:empty{display:none}
/* bottom centre: view controls */
#iba-office.iba-hud .hud-ctl{bottom:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:999px}
#iba-office.iba-hud .hud-seg{display:flex;gap:2px}
#iba-office.iba-hud .hud-seg button{border:0;background:none;padding:8px 16px;border-radius:999px;color:#b9c6d8;font-weight:800;white-space:nowrap}
#iba-office.iba-hud .hud-seg button.on{background:#3FB8C8;color:#05201C}
#iba-office.iba-hud .hud-seg button:not(.on):hover{background:rgba(255,255,255,.08)}
#iba-office.iba-hud .hud-ctl .hud-ib{width:34px;height:34px;border-radius:50%}
#iba-office.iba-hud .hud-ctl .iba-real-tod{position:relative;left:auto;top:auto}
#iba-office.iba-hud .hud-ctl .iba-real-tod>summary{list-style:none;cursor:pointer;width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.07);display:grid;place-items:center}
#iba-office.iba-hud .hud-ctl .iba-real-tod>summary::-webkit-details-marker{display:none}
#iba-office.iba-hud .hud-ctl .iba-real-tod-menu{top:auto;bottom:46px;left:auto;right:0}
#iba-office.iba-hud .hud-more{bottom:66px;left:50%;transform:translateX(-50%);padding:6px;display:flex;gap:4px;flex-wrap:wrap;justify-content:center;max-width:560px}
#iba-office.iba-hud .hud-more button{border:0;padding:8px 12px;border-radius:10px;background:rgba(255,255,255,.07);white-space:nowrap}
#iba-office.iba-hud .hud-more button:hover{background:rgba(255,255,255,.15)}
#iba-office.iba-hud .hud-more button[aria-pressed="true"]{background:#3FB8C8;color:#05201C}
/* mini map (hidden until asked for) */
#iba-office.iba-hud .hud-map{top:70px;left:12px;width:170px;height:170px;border-radius:50%;overflow:hidden;border:2px solid rgba(63,184,200,.7);background:transparent;padding:0} /* p455 (martin): see-through like a game mini map */
#iba-office.iba-hud .hud-map canvas{display:block;width:100%;height:100%;cursor:pointer}
#iba-office.iba-hud .hud-map span{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;font-weight:800;padding:2px 8px;border-radius:8px;background:rgba(14,22,36,.82);pointer-events:none}
#iba-office.iba-hud.hud-p-tasks .hud-map{display:none}
@media (max-width:1300px){
 #iba-office.iba-hud .hud-act{top:70px;left:auto;right:330px;transform:none}
 #iba-office.iba-hud .hud-ctl,#iba-office.iba-hud .hud-more{left:auto;right:12px;transform:none}
 #iba-office.iba-hud .hud-seg button{padding:8px 11px}
}
#iba-office.iba-hud.iba-real-fold .hud{display:none!important}
/* p457 (martin: "like Sims, no need for too much details"): icon slide, icon "…" menu, Sims ring for character actions, short panels */
#iba-office.iba-hud .hud-drawer{display:grid;grid-template-columns:repeat(4,1fr);grid-auto-rows:1fr;gap:6px;width:300px}
#iba-office.iba-hud .hud-drawer button{flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;padding:4px;font-size:10.5px;color:#cdd8e6;border-radius:12px}
#iba-office.iba-hud .hud-drawer button i{font-size:17px;color:#7fe3f0}
#iba-office.iba-hud .hud-more{border-radius:999px;gap:6px}
#iba-office.iba-hud .hud-more button{width:38px;height:38px;padding:0;border-radius:50%;display:grid;place-items:center;font-size:15px}
@media (min-width:1301px){#iba-office.iba-hud.hud-drawer-on :is(.hud-ctl,.hud-more){left:max(50%,1000px)}}
#iba-office.iba-hud .hud-me .thought button.inv{background:#ffe7a8;color:#5a3d00}
#iba-office.iba-hud .hud-me .thought button.inv:hover{background:#ffd978}
#iba-office.iba-hud .hud-me .thought button.newinv{background:#2f9e6b;color:#fff}
#iba-office.iba-hud .hud-me .thought button.newinv:hover{background:#38b77c}
#iba-office.iba-hud .hud-me .thought button.direct{background:#3FB8C8;color:#06151a}
#iba-office.iba-hud .hud-me .thought button.direct:hover{background:#5fcad7}
#iba-office.iba-hud .hud-me .thought button.hr{background:#F7A531;color:#2a1800}
#iba-office.iba-hud .hud-me .thought button.dnaok{background:#76D1A0;color:#0b2a1a}
#iba-office.iba-hud .hud-me .thought button.dnarej{background:#E57373;color:#2a0b0b}
#iba-office.iba-hud .hud-me .thought button.hr:hover{background:#f9b858}
#iba-office.iba-hud .hud-me .addmenu{position:absolute;left:clamp(12px,calc(100vw - 255px),304px);bottom:194px;display:flex;flex-direction:column;gap:2px;padding:6px;border-radius:14px;min-width:220px;animation:hudAddIn .2s ease;z-index:3}
@keyframes hudAddIn{from{opacity:0;transform:translateY(8px)}}
#iba-office.iba-hud .hud-me .addmenu button{display:flex;align-items:center;gap:10px;border:0;background:none;color:#eef2fa;font:600 13px Inter,system-ui,sans-serif;text-align:left;padding:8px 10px;border-radius:9px;cursor:pointer}
#iba-office.iba-hud .hud-me .addmenu button i{width:18px;text-align:center;color:#3FB8C8}
#iba-office.iba-hud .hud-me .addmenu button:hover{background:rgba(63,184,200,.16)}
#iba-office.iba-hud .hud-me .addmenu .del{padding:6px 10px 4px;border-top:1px solid rgba(255,255,255,.08);margin-top:2px}
#iba-office.iba-hud .hud-me .addmenu .del span{display:flex;align-items:center;gap:10px;color:#eef2fa;font:600 13px Inter,system-ui,sans-serif}
#iba-office.iba-hud .hud-me .addmenu .del span i{width:18px;text-align:center;color:#F7A531}
#iba-office.iba-hud .hud-me .addmenu .del p{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0 0 28px}
#iba-office.iba-hud .hud-me .addmenu .del p button{padding:4px 9px;border-radius:999px;border:1px solid rgba(247,165,49,.45);background:rgba(247,165,49,.1);color:#F7A531;font-size:12px}
#iba-office.iba-hud .hud-me .addmenu .del p button:hover{background:rgba(247,165,49,.22)}
@layer iba-ui{html body.iba-off-jobup:not(#iba-no1):not(#iba-no2) #transfer-job-modal#transfer-job-modal{z-index:2147481400!important}
html body.iba-off-jobup:not(#iba-no1):not(#iba-no2) #iba-ig-host#iba-ig-host{z-index:2147481400!important}
html body.iba-off-jobup:not(#iba-no1):not(#iba-no2) #iba-ig-pill#iba-ig-pill{z-index:2147481450!important}}
@layer iba-ui{html body.iba-shell-on.iba-add-job-page.iba-off-jobup:not(#iba-no1):not(#iba-no2) #standard-job-modal#standard-job-modal{top:0!important;left:0!important;right:0!important;bottom:0!important;z-index:2147481400!important;background:rgba(4,10,16,.45)!important;padding:4vh 24px!important;align-items:flex-start!important}
html body.iba-shell-on.iba-add-job-page.iba-off-jobup:not(#iba-no1):not(#iba-no2) #standard-job-modal#standard-job-modal>.modal-container{background-color:rgb(13,15,18)!important;background-image:linear-gradient(rgb(16,18,21) 0%,rgb(11,13,16) 100%)!important;box-shadow:0 20px 60px rgba(0,0,0,.55)!important}}
#iba-office.iba-hud .hud-me .thought button{transition:transform .2s,opacity .2s}
#iba-office.iba-hud:is(.hud-p-tasks,.hud-p-log,.hud-p-settings,.hud-drawer-on) .thought,
#iba-office.iba-hud:has(.iba-off-pop:not([hidden])) .thought,
#iba-office.iba-hud .hud-me:is(.ringon,:has(.addmenu)) .thought,
body.iba-off-jobup #iba-office.iba-hud .thought,
body:has(#iba-office-invoice-tasks[open],#iba-office-newentry[open],#iba-dir-dim:not([hidden])) #iba-office.iba-hud .thought{display:none}
#iba-office.iba-hud .hud-me .ring{position:absolute;left:128px;bottom:176px;width:0;height:0}
#iba-office.iba-hud .hud-me .ring button{position:absolute;width:48px;height:48px;margin:-24px;border:0;padding:0;border-radius:50%;background:rgba(244,247,251,.96);color:#24384b;display:grid;place-items:center;font-size:18px;box-shadow:0 4px 10px rgba(0,0,0,.45);opacity:0;transform:scale(.3);transition:transform .28s cubic-bezier(.2,1.4,.4,1),opacity .2s}
#iba-office.iba-hud .hud-me .ring.open button{opacity:1;transform:translate(var(--x),var(--y)) scale(1)}
#iba-office.iba-hud .hud-me .ring button:hover,#iba-office.iba-hud .hud-me .ring button:focus-visible{background:#fff;box-shadow:0 0 0 3px #3FB8C8,0 4px 10px rgba(0,0,0,.45)}
#iba-office.iba-hud .hud-me .ring button.on{background:#22c55e;color:#04220f}
#iba-office.iba-hud .hud-me .ring button.back{background:#3FB8C8;color:#05201C}
#iba-office.iba-hud .hud-me .ringname{position:absolute;left:150px;bottom:300px;transform:translateX(-50%);background:rgba(0,0,0,.8);padding:4px 10px;border-radius:8px;font-size:12px;white-space:nowrap;opacity:0;transition:opacity .15s;pointer-events:none}
#iba-office.iba-hud .hud-me .ringname.show{opacity:1}
#iba-office.iba-hud.hud-ring .iba-off-pop{display:none!important}
#iba-office.iba-hud .iba-off-side .iba-off-invoice-launch{display:none!important}
#iba-office.iba-hud .iba-off-side .iba-off-ask{border-radius:12px;border:0;border-left:0;background:rgba(255,255,255,.05);padding:8px 10px;gap:5px}
#iba-office.iba-hud .iba-off-side .iba-off-ask p{font-size:12.5px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
#iba-office.iba-hud .iba-off-side .iba-off-ask .iba-off-room{display:none}
#iba-office.iba-hud .iba-off-side .iba-off-who2 .iba-off-av,#iba-office.iba-hud .iba-off-side .iba-off-who2 img{width:24px;height:24px}
#iba-office.iba-hud .iba-off-side .iba-off-attention h3,#iba-office.iba-hud .iba-off-side .iba-off-panel-tools h3{font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#9fb3c8;margin:4px 2px}
#iba-office.iba-hud .iba-off-side :is(.iba-off-btsub>span,.iba-off-nm small,.iba-off-btrow .st:empty){display:none}
#iba-office.iba-hud .iba-off-side .iba-off-btrow{border:0;border-radius:12px;background:rgba(255,255,255,.05)}
#iba-office.iba-hud .iba-off-side .iba-off-card{border:0;background:none;padding:0}
#iba-office.iba-hud.hud-p-log .iba-off-feed{max-height:none;gap:2px}
#iba-office.iba-hud.hud-p-log .iba-off-feed li{grid-template-columns:minmax(0,1fr) auto;padding:6px 4px 6px 14px;margin-left:8px;border-left:2px solid rgba(120,202,207,.25);position:relative;color:#dfe8f2}
#iba-office.iba-hud.hud-p-log .iba-off-feed li::before{content:"";position:absolute;left:-6px;top:10px;width:10px;height:10px;border-radius:50%;background:#3FB8C8}
#iba-office.iba-hud.hud-p-log .iba-off-feed li time{order:2}
/* p461 (martin: "where is the welcome, IRIS welcomes me"; the old menu and polygon people showed while the office loaded):
   a full-screen IRIS welcome covers the office until the realistic office and the new menu are ready */
#iba-office .hud-welcome{position:absolute;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:radial-gradient(ellipse at 50% 40%,#12303a 0,#0a141c 55%,#05090d 100%);color:#eef2fa;font:600 14px Inter,system-ui,sans-serif;transition:opacity .6s ease}
#iba-office .hud-welcome.out{opacity:0;pointer-events:none}
#iba-office .hud-welcome .orb{position:relative;width:340px;height:340px;margin:-50px 0 -50px;transition:transform .7s cubic-bezier(.5,0,.2,1),opacity .7s}
#iba-office .hud-welcome .orb canvas{position:absolute;inset:0;width:100%;height:100%}
#iba-office .hud-welcome .orb i{position:absolute;border-radius:50%;pointer-events:none}
#iba-office .hud-welcome .orb .r1{inset:14px;border:1px dashed rgba(95,225,242,.45);animation:hudSpin 18s linear infinite}
#iba-office .hud-welcome .orb .r2{inset:2px;border:2px solid transparent;border-top-color:rgba(95,225,242,.85);border-bottom-color:rgba(95,225,242,.35);animation:hudSpin 3.2s linear infinite reverse}
#iba-office .hud-welcome .orb .r3{inset:-14px;border:1px solid rgba(95,225,242,.18);border-left-color:rgba(95,225,242,.7);animation:hudSpin 7s linear infinite}
#iba-office .hud-welcome .orb .r4{inset:-30px;background:repeating-conic-gradient(rgba(95,225,242,.55) 0 1deg,transparent 1deg 6deg);-webkit-mask:radial-gradient(circle,transparent 66%,#000 67%,#000 69%,transparent 70%);mask:radial-gradient(circle,transparent 66%,#000 67%,#000 69%,transparent 70%);animation:hudSpin 40s linear infinite reverse}
#iba-office .hud-welcome .orb .r5{inset:40px;border:1px solid rgba(95,225,242,.25);box-shadow:0 0 30px rgba(95,225,242,.25) inset;animation:hudPulse 2.4s ease-in-out infinite}
#iba-office .hud-welcome.ready .orb .r2{animation-duration:9s}
#iba-office .hud-welcome.out .orb{transform:translate(calc(50vw - 120px),calc(-50vh + 60px)) scale(.2);opacity:.2}
#iba-office .hud-welcome h2{color:#eef6ff!important;opacity:1;text-shadow:0 0 18px rgba(95,225,242,.45)}
@keyframes hudSpin{to{transform:rotate(360deg)}}
@keyframes hudPulse{50%{transform:scale(1.04);opacity:.6}}
@keyframes hudOrb{to{transform:scale(1.06);box-shadow:0 0 80px rgba(63,184,200,.75),0 0 170px rgba(63,184,200,.35)}}
#iba-office .hud-welcome h2{margin:6px 0 0;font:800 30px Inter,system-ui,sans-serif;letter-spacing:.01em}
#iba-office .hud-welcome p{margin:0;color:#9fb3c8;font-weight:500;min-height:20px}
#iba-office .hud-welcome .bar{width:220px;height:4px;border-radius:2px;background:rgba(255,255,255,.1);overflow:hidden}
#iba-office .hud-welcome .bar i{display:block;height:100%;width:40%;background:#3FB8C8;animation:hudLoad 1.2s ease-in-out infinite}
@keyframes hudLoad{from{transform:translateX(-100%)}to{transform:translateX(260%)}}
#iba-office .hud-welcome .go{display:flex;gap:12px;margin-top:6px}
#iba-office .hud-welcome .go button{border:0;border-radius:999px;padding:12px 22px;font:800 14px Inter,system-ui,sans-serif;cursor:pointer;background:rgba(255,255,255,.1);color:#eef2fa}
#iba-office .hud-welcome .go button.main{background:#3FB8C8;color:#05201C}
#iba-office .hud-welcome .go button:disabled{opacity:.35;cursor:default}
#iba-office .hud-welcome kbd{font:700 11px Inter,sans-serif;opacity:.7;margin-left:6px}
@media (prefers-reduced-motion:reduce){#iba-office .hud-welcome,#iba-office .hud-welcome *{animation:none!important;transition:none!important}}
@media (prefers-reduced-motion:reduce){#iba-office.iba-hud .hud *{transition:none!important;animation:none!important}}
/* p482 (martin: game sample 3, office colours): Bots tab = podium of the 4 bots (picked one bigger, teal ring, orange task count) */
#iba-office.iba-hud .iba-off-side :is(.iba-off-bt,.iba-off-bt-body>section){background:none!important;border:0!important;box-shadow:none!important}
#iba-office.iba-hud .iba-off-side .iba-off-bt{padding:0!important}
#iba-office.iba-hud .iba-off-side .iba-off-bot-picker{display:flex!important;justify-content:space-around;align-items:flex-end;gap:4px;margin:4px 0 12px}
#iba-office.iba-hud .iba-off-side .iba-off-bot-picker button{position:relative;display:flex!important;flex-direction:column;align-items:center;gap:3px;border:0!important;background:none!important;box-shadow:none!important;padding:6px 2px 2px!important;width:78px;min-width:0;text-align:center!important;cursor:pointer}
#iba-office.iba-hud .iba-off-side .iba-off-bot-picker .iba-off-av{width:54px!important;height:54px!important;border-radius:18px!important;font:900 20px Inter,sans-serif;display:grid;place-items:center;color:#0c151d;box-shadow:0 0 0 2px #181f25,0 0 0 4px rgba(120,202,207,.25);opacity:.85;transition:width .2s,height .2s,box-shadow .2s;overflow:hidden}
#iba-office.iba-hud .iba-off-side .iba-off-bot-picker button[aria-pressed="true"] .iba-off-av{width:70px!important;height:70px!important;opacity:1;box-shadow:0 0 0 3px #181f25,0 0 0 6px #3FB8C8,0 0 22px rgba(63,184,200,.5)}
#iba-office.iba-hud .iba-off-side .iba-off-bot-picker span{display:flex;flex-direction:column;align-items:center}
#iba-office.iba-hud .iba-off-side .iba-off-bot-picker span b{font:900 12.5px Inter,sans-serif;color:#eef2fa}
#iba-office.iba-hud .iba-off-side .iba-off-bot-picker span small{font:600 10px Inter,sans-serif;color:#9fb3c8;line-height:1.2}
#iba-office.iba-hud .iba-off-side .iba-off-cnt{position:absolute;top:0;right:6px;min-width:20px;height:20px;border-radius:50%;background:#F7A531;color:#2a1600;font:900 11px/20px Inter,sans-serif;font-style:normal;text-align:center;box-shadow:0 2px 0 #9a5d07}
#iba-office.iba-hud .iba-off-side .iba-off-prof{display:block!important;padding:0 2px!important;border-radius:0!important;background:none!important;border:0!important;box-shadow:none!important}
#iba-office.iba-hud .iba-off-side .iba-off-prof>div{display:flex;flex-wrap:wrap;align-items:center;gap:4px 5px}
#iba-office.iba-hud .iba-off-side .iba-off-prof h4{margin:0}
#iba-office.iba-hud .iba-off-side .iba-off-prof h4 small,#iba-office.iba-hud .iba-off-side .iba-off-prof .iba-off-role{font:800 11px Inter,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#9fb3c8}
#iba-office.iba-hud .iba-off-side .iba-off-prof .iba-off-live{font-size:10px;padding:1px 7px}
#iba-office.iba-hud .iba-off-side .iba-off-prof .iba-off-port{display:none}
#iba-office.iba-hud .iba-off-side .iba-off-prof h4{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#9fb3c8}
#iba-office.iba-hud .iba-off-side .iba-off-prof .iba-off-acts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:8px;width:100%}
#iba-office.iba-hud .iba-off-side .iba-off-prof .iba-off-acts button{border-radius:11px!important;padding:8px 4px!important;font:800 11px Inter,sans-serif!important;background:linear-gradient(#2a3b4c,#1e2b38)!important;border:1px solid rgba(120,202,207,.4)!important;color:#eef2fa!important;box-shadow:0 4px 0 #0a1118!important;white-space:normal;line-height:1.2;margin:0!important}
#iba-office.iba-hud .iba-off-side .iba-off-prof .iba-off-acts button:active{transform:translateY(2px)}
#iba-office.iba-hud .iba-off-side .iba-off-mine{margin-top:12px}
#iba-office.iba-hud .iba-off-side .iba-off-mine>h3{display:none}

/* p482: Team chat docked left of the Team list; the person you chat with is marked */
#iba-office.iba-hud .hud-row.on{box-shadow:0 0 0 1.5px #3FB8C8}
#iba-office.iba-hud .iba-off-side .iba-off-attention h3 span{background:none!important;padding:0!important;margin:0!important;color:inherit!important;border-radius:0!important}
#iba-office.iba-hud .iba-off-side .iba-off-prof h4 small,#iba-office.iba-hud .iba-off-side .iba-off-prof .iba-off-role{display:none}
#iba-office.iba-hud .iba-off-side .iba-off-prof h4,#iba-office.iba-hud .iba-off-side .iba-off-prof h4 .iba-off-link{font:800 11px Inter,sans-serif!important;letter-spacing:.08em;text-transform:uppercase;color:#9fb3c8!important;background:none!important;border:0!important;padding:0!important}
#iba-office.iba-hud .iba-off-side .iba-off-prof .iba-off-live{font-size:0!important;border:0!important;padding:0!important;background:none!important}
#iba-office.iba-hud .iba-off-side .iba-off-prof .iba-off-live i{display:none}
#iba-office.iba-hud .iba-off-side .iba-off-prof .iba-off-live span{font:800 11px Inter,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#9fb3c8}
#iba-office.iba-hud .iba-off-side .iba-off-prof .iba-off-live span{margin-left:-3px}
#iba-office.iba-hud .iba-off-side .iba-off-prof .iba-off-live span::before{content:'· '}
#iba-office.iba-hud .iba-off-side .iba-off-tile-bt button.is-go{text-transform:uppercase;letter-spacing:.03em}
#iba-office.iba-hud .iba-off-side .iba-off-mine .iba-off-tile-who{display:none}
#iba-office.iba-hud .iba-off-side .iba-off-hint{margin:8px 2px 0;font:600 11px Inter,sans-serif;color:#9fb3c8}
/* p486: In the cabinets moved from the Bots panel into the › slide */
#iba-office.iba-hud .iba-off-side>.iba-off-cabs{display:none!important}
#iba-office.iba-hud .hud-drawer.cabs:not([hidden]){display:flex!important;flex-direction:column;height:auto!important;max-height:60vh;gap:5px}
#iba-office.iba-hud .hud-drawer.cabs button{flex-direction:row!important;justify-content:space-between!important;align-items:center;text-align:left;padding:7px 10px!important;font-size:12px!important;border-radius:10px}
#iba-office.iba-hud .hud-drawer.cabs button.cab-back{justify-content:flex-start!important;gap:8px;font-weight:800;color:#eef2fa}
#iba-office.iba-hud .hud-drawer.cabs button.cab-back i{font-size:12px}
#iba-office.iba-hud .hud-drawer.cabs button b{font:800 12px Inter,sans-serif;color:#F7A531}
#iba-office.iba-hud .hud-drawer.cabs button em{font-style:normal;color:#ff7a7a;font-size:10.5px;font-weight:700;margin-left:4px}
`;

let els = null, panel = '', lastPaint = 0, mapHits = [], refreshAt = 0, teamTimer = 0, feedSeen = null, feedObs = null, mapOn = false;
try { mapOn = localStorage.getItem(KEY + '-map') === 'on'; } catch (_) {}

function style() { if (document.getElementById('iba-hud-css')) return; const s = document.createElement('style'); s.id = 'iba-hud-css'; s.textContent = CSS; document.head.appendChild(s); }
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function btn(html, title, on, cls) { const b = el('button', cls || '', html); b.type = 'button'; if (title) { b.title = title; b.setAttribute('aria-label', title); } if (on) b.addEventListener('click', on); return b; }
function ib(icon, title, on, cls) { return btn(`<i class="fa-solid ${icon}" aria-hidden="true"></i>`, title, on, 'hud-ib' + (cls ? ' ' + cls : '')); }
function click(sel) { const b = root()?.querySelector(sel); if (b) { b.click(); return true; } return false; }
function realBtn(text) { return [...(root()?.querySelectorAll('.iba-real-zoom .iba-real-camera-mode') || [])].find((b) => b.textContent.trim() === text) || null; }
const safe = (f, d) => { try { const v = f(); return v == null ? d : v; } catch (_) { return d; } };

// ---------- top right tools ----------
const TOOLS = [
  ['iris', 'fa-wand-magic-sparkles', 'Ask IRIS', () => can('iris') || !!(window.ibaOfficeInfo && (!window.ibaOfficeInfo.allowed || window.ibaOfficeInfo.allowed())), 'iris'], // p454: without IRIS the wand opens IBA Information
  ['build', 'fa-hammer', 'Build (the office pauses)', () => can('build')],
  ['info', 'fa-circle-info', 'IBA Information', () => !!window.ibaOfficeInfo && can('iris') && (!window.ibaOfficeInfo.allowed || window.ibaOfficeInfo.allowed())],
  // p542 (martin): HR people open their requests and the month schedule from the AI Office tool bar (the orange bubble only shows when something waits)
  ['hrreq', 'fa-people-arrows', 'Manpower transfers (HR requests)', () => !!(window.ibaHr && window.ibaHr.ready() && window.ibaHr.canList && window.ibaHr.canList())],
  ['hrsch', 'fa-calendar-days', 'Manpower schedule (HR)', () => !!(window.ibaHr && window.ibaHr.ready() && window.ibaHr.canSchedule && window.ibaHr.canSchedule())],
  ['reports', 'fa-chart-column', 'Reports', () => can('reports')],
  ['team', 'fa-users', 'Team', () => true],
  ['log', 'fa-bell', 'Office log', () => true],
  ['settings', 'fa-gear', 'Settings', () => true],
];
let logUnread = 0;
function paintTools() {
  const t = els.tools, want = TOOLS.filter((x) => x[3]()).map((x) => x[0]).join(',') + (can('iris') ? '+iris' : '');
  if (t.dataset.set !== want) {
    t.dataset.set = want; t.replaceChildren();
    for (const [k, icon, label0, ok, cls] of TOOLS) { if (!ok()) continue; const label = k === 'iris' && !can('iris') ? 'IBA Information' : label0; const b = ib(icon, label, () => toolClick(k), cls); b.dataset.k = k; if (k === 'log') b.appendChild(el('b')); t.appendChild(b); if (k === 'iris') t.appendChild(el('i', 'sep')); }
    t.appendChild(el('i', 'sep'));
    t.append(els.full, els.close);
  }
  t.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', b.dataset.k === panel));
  const badge = t.querySelector('[data-k="log"] b'); if (badge) badge.textContent = logUnread ? String(logUnread > 9 ? '9+' : logUnread) : '';
}
function toolClick(k) {
  if (k === 'hrreq') { setPanel(''); window.ibaHr?.openList?.(); return; }
  if (k === 'hrsch') { setPanel(''); window.ibaHr?.openSchedule?.(); return; }
  if (k === 'info') { window.ibaOfficeInfo?.open?.(); return; }
  if (k === 'iris') { if (can('iris')) window.ibaOfficeOpenIris?.(); else window.ibaOfficeInfo?.open?.(); return; }
  if (k === 'build') { setPanel(''); try { window.ibaHomeBuild?.open?.(); } catch (_) {} if (!window.ibaHomeBuild?.active) click('[data-office-control="build"]'); return; }
  setPanel(panel === k ? '' : k);
}
function setPanel(k) {
  const r = root(); if (!r) return;
  const wasSettings = panel === 'settings';
  panel = k;
  ['tasks', 'log', 'settings'].forEach((m) => r.classList.toggle('hud-p-' + m, k === m));
  const side = ['tasks', 'log', 'settings'].includes(k);
  r.classList.toggle('iba-real-tuck', !side);
  const sp = r.querySelector('.iba-off-side'); if (sp) sp.inert = !side;
  const settings = r.querySelector('.iba-off-settings'), toggle = r.querySelector('.iba-off-settings-toggle');
  if (k === 'settings' && settings?.hidden) toggle?.click();
  if (wasSettings && k !== 'settings' && settings && !settings.hidden) toggle?.click();
  if (k === 'settings') addSwitch();
  if (k === 'log') logUnread = 0;
  if (k && k !== 'tasks') els.toasts.replaceChildren();
  els.panel.hidden = !(k === 'team' || k === 'reports');
  clearInterval(teamTimer); teamTimer = 0;
  if (k === 'team') { paintTeam(); teamTimer = setInterval(() => { if (document.activeElement?.matches?.('[data-team-q]')) return; paintTeam(); }, 5000); }
  if (k === 'reports') paintReports();
  els.who?.setAttribute('aria-expanded', String(k === 'tasks'));
  if (side) paintSideHead();
  if (els.thought) { delete els.thought.dataset.k; paintMe(); }
  paintTools();
}
function addSwitch() {
  const box = root()?.querySelector('.iba-off-settings-actions'); if (!box || box.querySelector('.hud-switch')) return;
  const l = el('label', 'hud-switch', '<input type="checkbox" checked> New menu');
  l.querySelector('input').addEventListener('change', (e) => { try { localStorage.setItem(KEY, e.target.checked ? 'on' : 'off'); } catch (_) {} if (!e.target.checked) unmount(); });
  box.appendChild(l);
}
function panelHead(title) { return `<h3><span>${esc(title)}</span><button type="button" data-hud-x aria-label="Close">✕</button></h3>`; }
function paintTeam() {
  if (panel !== 'team') return;
  let t = { mine: [], online: [] }; try { t = A()?.team() || t; } catch (_) {}
  const room = (() => { try { return A()?.roomName() || ''; } catch (_) { return ''; } })();
  const sort = (a, b) => (b.me - a.me) || (b.online - a.online) || String(a.name).localeCompare(String(b.name));
  const ck = (() => { try { return A()?.chatKey?.() || ''; } catch (_) { return ''; } })(); // p482: the person you chat with
  const row = (p, where) => `<div class="hud-row${!p.me && ck && String(p.key) === ck ? ' on' : ''}"><i class="dot${p.online ? ' on' : ''}" title="${p.online ? 'Online' : 'Offline'}"></i><div><b>${esc(p.name)}</b>${p.me ? '<span class="hud-tag">You</span>' : ''}<small>${esc([p.pos, where].filter(Boolean).join(' · ') || (p.online ? 'Online' : 'Offline'))}</small></div>${p.me ? '' : `<button type="button" data-chat="${esc(p.key)}">Chat</button>`}</div>`;
  const filter = els.panel.querySelector('[data-team-q]')?.value || '', q = filter.trim().toLowerCase();
  const hit = (p) => !q || [p.name, p.pos, p.roomName].some((v) => String(v || '').toLowerCase().includes(q));
  const mine = t.mine.filter(hit).sort(sort), on = t.online.filter(hit).sort(sort);
  els.panel.innerHTML = panelHead('Team') +
    `<input type="search" data-team-q placeholder="Find a person" aria-label="Find a person" value="${esc(filter)}" style="font:500 14px Inter,system-ui,sans-serif;padding:8px 10px;border-radius:10px;border:1px solid rgba(120,202,207,.34);background:rgba(255,255,255,.06);color:#eef2fa">` +
    `<p><b>My room${room ? ' · ' + esc(room) : ''}</b></p>` +
    (mine.length ? mine.map((p) => row(p, p.online ? 'Online' : 'Offline')).join('') : '<p>Nobody else is placed in your room.</p>') +
    `<p><b>Online now · ${on.length}</b></p>` +
    (on.length ? on.map((p) => row(p, p.roomName)).join('') : '<p>Nobody else is online right now.</p>');
  const i = els.panel.querySelector('[data-team-q]'); if (i && filter) { i.focus(); i.setSelectionRange(filter.length, filter.length); }
}
function paintReports() {
  els.panel.innerHTML = panelHead('Reports') +
    '<p>PO and vendor reports (A4: history, totals). Each report reads only the POs asked for.</p>' +
    (window.ibaReportsBot?.allowed?.() ? '<div class="hud-row"><div><b>Reports bot</b><small>Purchase Order, Committed cost, Material list ...</small></div><button type="button" data-repbot="1">Open</button></div>' : '') + // p633
    '<div class="hud-row"><div><b>PO report</b><small>Every invoice of one PO</small></div><button type="button" data-rep="PO report ">Start</button></div>' +
    '<div class="hud-row"><div><b>Vendor report</b><small>Every PO of one vendor</small></div><button type="button" data-rep="Vendor report ">Start</button></div>' +
    '<p>Department reports come next, one department at a time.</p>';
}

// ---------- bottom centre: view switch, zoom, "…" ----------
function paintSeg() {
  const s = els.seg, locked = safe(() => !!A()?.locked(), true), mine = safe(() => !!A()?.myRoom(), false);
  const want = [!locked ? 'over' : '', mine ? 'mine' : ''].filter(Boolean).join(',');
  if (s.dataset.set !== want) {
    s.dataset.set = want; s.replaceChildren();
    if (!locked) s.appendChild(segBtn('over', 'Overview'));
    if (mine) s.appendChild(segBtn('mine', 'My office'));
  }
  s.hidden = !s.children.length;
  const focus = R()?.deptOn?.();
  s.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === (focus ? 'mine' : 'over')));
}
function segBtn(v, label) {
  const b = btn(label, label, () => {
    if (v === 'over') showWholeOffice();
    else if (v === 'mine') click('[data-act="myroom"]');
    setTimeout(paintSeg, 60);
  });
  b.dataset.v = v; return b;
}
// "…": every other view button of the 3D office (Walking-in, Pan, Turn, Stairs, Lift, Blinds...), mirrored, plus the mini map
const MORE_SKIP = new Set(['Overview', 'Find me', 'Home']);
function realViewButtons() {
  return [...(root()?.querySelectorAll('.iba-real-zoom > button') || [])].filter((b) => {
    if (b.hidden || b.classList.contains('iba-real-side') || b.textContent.trim() === '×') return false;
    const z = b.dataset.z; if (z === 'in' || z === 'out') return false;
    return !MORE_SKIP.has(b.textContent.trim());
  });
}
function paintMore() {
  const m = els.more; m.replaceChildren();
  for (const real of realViewButtons()) {
    const label = real.textContent.trim() || real.getAttribute('aria-label') || real.title || '';
    if (!label) continue;
    const b = btn(`<i class="fa-solid ${moreIcon(label + ' ' + (real.getAttribute('aria-label') || '') + ' ' + (real.title || ''))}" aria-hidden="true"></i>`, real.title || label, () => { real.click(); setTimeout(paintMore, 80); }); // p457: icons only, name on hover
    if (real.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', real.getAttribute('aria-pressed'));
    if (real.disabled) b.disabled = true;
    m.appendChild(b);
  }
  const map = btn('<i class="fa-solid fa-map" aria-hidden="true"></i>', 'Mini map', () => { setMap(!mapOn); paintMore(); });
  map.setAttribute('aria-pressed', String(mapOn)); m.appendChild(map);
}
function moreIcon(label) {
  const l = String(label).toLowerCase();
  return /reset/.test(l) ? 'fa-arrows-to-dot' : /walk/.test(l) ? 'fa-person-walking' : /pan/.test(l) ? 'fa-hand' : /turn|rotat/.test(l) ? 'fa-rotate' : /stair/.test(l) ? 'fa-stairs' : /lift|elevator/.test(l) ? 'fa-elevator'
    : /blind/.test(l) ? 'fa-table-columns' : /floor|mezz|upstairs|ground/.test(l) ? 'fa-layer-group' : /office/.test(l) ? 'fa-building' : /room|dept|depart/.test(l) ? 'fa-door-open'
    : /home|house/.test(l) ? 'fa-house' : /camera|view/.test(l) ? 'fa-video' : /light|night|day/.test(l) ? 'fa-sun' : 'fa-circle-dot';
}
function toggleMore(open) {
  const on = open == null ? els.more.hidden : open;
  if (on) paintMore();
  els.more.hidden = !on; els.moreBtn.classList.toggle('on', on); els.moreBtn.setAttribute('aria-expanded', String(on));
}
function setMap(on) { mapOn = on; els.map.hidden = !on; try { localStorage.setItem(KEY + '-map', on ? 'on' : 'off'); } catch (_) {} }

// ---------- bottom left: your character ----------
function idle(st) { return /^(All clear|Idle|Ready)\b/i.test(String(st || '')); }
function paintMe() {
  const me = safe(() => A()?.me(), {}) || {}, sup = safe(() => !!A()?.isSuper(), false);
  const pic = safe(() => R()?.profileBust?.(), '') || '';
  const who = els.who;
  if (who.dataset.pic !== pic || (!pic && who.dataset.nm !== me.name)) {
    who.dataset.pic = pic; who.dataset.nm = me.name || '';
    who.innerHTML = pic ? `<img src="${pic}" alt="">` : `<span class="ini">${esc(String(me.name || '?').trim().charAt(0).toUpperCase())}</span>`;
  }
  const room = safe(() => A()?.roomName(), '') || '';
  els.nm.textContent = me.name || 'You';
  const live = root()?.querySelector('.iba-off-profile-slot .iba-off-live')?.textContent?.trim() || ''; // "At your desk · room", "Not in yet", away...
  els.where.textContent = live || [room, me.pos].filter(Boolean).join(' · ') || 'In the office';
  const tasks = safe(() => A()?.taskCount(), 0) || 0;
  let tiles;
  if (sup) {
    const bots = safe(() => A()?.bots(), []) || [], busy = bots.filter((b) => !b.home && !idle(b.status));
    tiles = [['tasks', tasks, 'Tasks', tasks > 0], ['prints', safe(() => A()?.printing(), 0) || 0, 'Printing'], ['bots', busy.length, 'Bots busy']];
    const first = busy[0];
    els.act.hidden = !first || panel === 'settings';
    if (first) els.actT.textContent = first.name + ' · ' + first.status;
  } else {
    const t = safe(() => A()?.team(), { mine: [], online: [] }) || { mine: [], online: [] };
    tiles = [['tasks', tasks, 'Tasks', tasks > 0], ['team', t.online.length, 'Online'], ['team', t.mine.filter((p) => p.online && !p.me).length, 'In my room']];
    els.act.hidden = true;
  }
  const key = JSON.stringify(tiles);
  if (els.tiles.dataset.k !== key) {
    els.tiles.dataset.k = key;
    els.tiles.innerHTML = tiles.map(([k, n, label, hot]) => `<button type="button" data-tile="${k}" class="${hot ? 'hot' : ''}"><b>${esc(n > 99 ? '99+' : n)}</b>${esc(label)}</button>`).join('');
  }
  paintBubbles(tasks, sup ? tiles[1][1] : 0, sup ? tiles[2][1] : 0);
  els.walk.hidden = !realBtn('Walking-in'); els.home.hidden = !realBtn('Home'); els.find.hidden = !realBtn('Find me');
  els.walk.classList.toggle('on', realBtn('Walking-in')?.getAttribute('aria-pressed') === 'true');
}
// p452 (martin): the panel tabs (My work / Tasks / Bots / Prints) are bubbles above your head, with Character actions
const TAB_ICON = { mw: 'fa-briefcase', tasks: 'fa-list-check', bots: 'fa-robot', me: 'fa-print' };
function tabButtons() { return [...(root()?.querySelectorAll('.iba-off-bt-tabs [data-bt-tab]') || [])]; }
function curTab() { return root()?.querySelector('.iba-off-bt-tabs [data-bt-tab].on')?.dataset.btTab || ''; }
function openTab(t) {
  if (panel === 'tasks' && curTab() === t) { setPanel(''); return; }
  root()?.querySelector(`.iba-off-bt-tabs [data-bt-tab="${t}"]`)?.click();
  if (panel !== 'tasks') setPanel('tasks'); else { paintSideHead(); paintMe(); }
}
// p516 (martin 14-Dec): the WorkDesk "add" items above your head, by the same access as the side menu; they open on top of the office
function navBtn(sel) {
  const b = document.querySelector('#iba-app-shell ' + sel);
  if (!b) return null;
  for (let e = b; e && e !== document.body; e = e.parentElement) { if (e.hidden || (e.style && e.style.display === 'none')) return null; }
  return b;
}
function addItems() {
  const out = [], DX = window.ibaDirect;
  // p530 (martin): Page access decides; a form whose page is not ticked is not offered here either
  const pa = (id) => safe(() => (window.ibaPageAccess && window.ibaPageAccess.can ? window.ibaPageAccess.can(id) : null), null);
  const ok = (id, fallback) => { const v = pa(id); return v === null ? fallback : v; };
  if (ok('wd-add-job', !!navBtn('[data-iba-nav="wd-add-job"]:not([data-iba-newinv]):not([data-iba-newreq])'))) out.push(['job', 'Add New Job', 'fa-briefcase']);
  if (ok('wd-newinv', !!navBtn('[data-iba-newinv]'))) out.push(['inv', 'New Invoice', 'fa-file-invoice']);
  if (ok('wd-newreq', !!navBtn('[data-iba-newreq]'))) out.push(['req', 'New Requisition', 'fa-cart-shopping']);
  if (pa('wd-direct') !== false && DX && safe(() => DX.ready() && DX.canEnter(), false)) out.push(['dir', 'Direct approval', 'fa-stamp']);
  // p517 (martin): New delivery = the Inventory Transfer / Restock / Return / Usage form, for the people on Skill access "New delivery"
  if (pa('inv-active-job') !== false && deliveryOk()) out.push(['del', 'New delivery', 'fa-truck-fast']);
  // p524 (martin): HR staff make Manpower Transfer Requests from the AI Office
  const hr = window.ibaHr;
  if (safe(() => !!hr?.ready(), false)) {
    if (hr.canEnter()) out.push(['hr', 'Manpower transfer request', 'fa-people-arrows']);
    if (hr.canUseHrForm?.('extension')) out.push(['hext', 'Manpower extension request', 'fa-calendar-plus']);
    if (hr.canUseHrForm?.('contract')) out.push(['hcontract', 'Contractual deployment request', 'fa-id-card']);
  }
  if (pa('im-invoice-entry') !== false && safe(() => !!A()?.invoiceTasksOk?.(), false) && A()?.newEntry) out.push(['ie', 'Invoice entry (Invoice Management)', 'fa-file-circle-plus']);
  if (safe(() => window.ibaHr?.isHrStaff(), false)) {
    const order = ['hr', 'hext', 'hcontract', 'job', 'dir', 'del', 'req', 'inv', 'ie'];
    out.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  }
  return out;
}
function deliveryOk() {
  if (typeof window.openTransferModal !== 'function' || typeof window.ibaOpenShellPage !== 'function') return false;
  let d = null; try { d = window.ibaSkillAccess && window.ibaSkillAccess.decide ? window.ibaSkillAccess.decide('new_delivery') : null; } catch (_) {}
  if (d === true || d === false) return d;
  return !!navBtn('[data-iba-nav="inv-active-job"]'); // no rule yet: whoever has Inventory in the side menu
}
async function deliveryOpen(type, options) {
  safe(() => setPanel('')); jobFormUp('del');
  try { await window.ibaOpenShellPage('inv-active-job'); await window.openTransferModal(type || 'Transfer', options); } catch (e) { console.warn('[office] new delivery', e); }
}
let jobUp = 0;
function jobFormUp(kind) {
  document.body.classList.add('iba-off-jobup');
  clearInterval(jobUp);
  const t0 = Date.now();
  jobUp = setInterval(() => {
    const m = document.getElementById('standard-job-modal'), off = root();
    const vis = (id) => { const e = document.getElementById(id); return !!(e && !e.classList.contains('hidden') && getComputedStyle(e).display !== 'none'); };
    const open = kind === 'del' ? (vis('iba-ig-host') || vis('transfer-job-modal') || vis('iba-ig-pill')) : (m && !m.classList.contains('hidden') && document.body.classList.contains('iba-add-job-page'));
    if (kind === 'del') { const pb = document.getElementById('ms-photo-browser-modal'); if (pb) pb.style.setProperty('z-index', '2147481700', 'important'); }
    if ((!open && Date.now() - t0 > 1500) || !off || off.hidden) { document.body.classList.remove('iba-off-jobup'); clearInterval(jobUp); }
  }, 400);
}
function addOpen(k, sub) {
  addMenu(false);
  if (k === 'del') { deliveryOpen(sub); return; }
  if (k === 'dir') { window.ibaDirect?.openEntry(); return; }
  if (k === 'hr') { safe(() => setPanel('')); window.ibaHr?.openEntry(); return; }
  if (k === 'hext') { safe(() => setPanel('')); window.ibaHr?.openExtension(); return; }
  if (k === 'hcontract') { safe(() => setPanel('')); window.ibaHr?.openContractual(); return; }
  if (k === 'ie') { safe(() => setPanel('')); A()?.newEntry?.({}); return; }
  const sel = k === 'inv' ? '[data-iba-newinv]' : k === 'req' ? '[data-iba-newreq]' : '[data-iba-nav="wd-add-job"]:not([data-iba-newinv]):not([data-iba-newreq])';
  const b = navBtn(sel); if (!b) return;
  safe(() => setPanel('')); jobFormUp(); b.click();
}
function addMenu(force) {
  let m = els?.me?.querySelector('.addmenu');
  const show = force === undefined ? !m : !!force;
  if (!show) { m?.remove(); return; }
  if (m || !els?.me) { if (!m && addWinOk()) openAddWin(); return; }
  // p536 (martin): + opens ONE big window: forms list on the left, the form itself on the right
  if (addWinOk()) { openAddWin(); return; }
  const items = addItems(); if (!items.length) return;
  m = el('div', 'addmenu hud-glass', items.map(([k, label, ic]) => k === 'del'
    ? `<div class="del"><span><i class="fa-solid ${ic}" aria-hidden="true"></i>${esc(label)}</span><p>${['Transfer', 'Restock', 'Return', 'Usage'].map((t) => `<button type="button" data-add="del" data-sub="${t}">${t}</button>`).join('')}</p></div>`
    : `<button type="button" data-add="${esc(k)}"><i class="fa-solid ${ic}" aria-hidden="true"></i>${esc(label)}</button>`).join(''));
  m.setAttribute('role', 'menu');
  m.addEventListener('click', (e) => { const b = e.target.closest('[data-add]'); if (b) addOpen(b.dataset.add, b.dataset.sub); });
  els.me.appendChild(m);
}
// ---------------------------------------------------------------- p536: Add window
// martin (15-Dec-2026): "+ in the AI Office = a pane for the tasks and a preview pane for the form".
// One centred, draggable window. Left = every form this person may open (same list as before, by
// Page access / skills). Right = the real form, docked inside the window (the app's own forms are
// used as they are, so saving works exactly like before). Pick another form on the left = the open
// one closes and the new one docks. × / Esc closes the window and the form in it.
const AW_GROUP = { job: 'WorkDesk', inv: 'WorkDesk', req: 'WorkDesk', dir: 'WorkDesk', del: 'Inventory', hr: 'Manpower (HR)', hext: 'Manpower (HR)', hcontract: 'Manpower (HR)', ie: 'Invoice Management' };
const AW_SUB = { job: 'Job entry', inv: 'Invoice job (Reception)', req: 'Purchase request, no PO yet', dir: 'Already SRV\'d, COO / manager', del: 'Transfer · Restock · Return · Usage', hr: 'Manpower to another site', hext: 'Extend an existing transfer', hcontract: 'Deploy to a site for a fixed term', ie: 'Super Admin entry' };
const AW_CSS = `
#iba-addwin{position:fixed;z-index:2147480600;left:50%;top:50%;transform:translate(-50%,-50%);width:90vw;height:90vh;display:flex;flex-direction:column;border-radius:20px;color:#EAF4F7;font:14px/1.45 Inter,"Segoe UI",Arial,sans-serif;
 background:linear-gradient(160deg,rgba(16,38,64,.74),rgba(6,16,32,.82));-webkit-backdrop-filter:blur(14px) saturate(1.25);backdrop-filter:blur(14px) saturate(1.25);border:1px solid rgba(130,190,235,.2);box-shadow:0 30px 80px rgba(0,0,0,.5)}
#iba-addwin *{box-sizing:border-box;min-width:0}
#iba-addwin .aw-hd{display:flex;align-items:center;gap:12px;padding:12px 14px 12px 18px;border-bottom:1px solid rgba(130,190,235,.14);cursor:move;user-select:none}
#iba-addwin .aw-hd i.p{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:#3FB8C8;color:#06151a;font-size:15px}
#iba-addwin .aw-hd h2{margin:0;font:700 19px Inter,sans-serif;color:#fff;-webkit-text-fill-color:#fff}
#iba-addwin .aw-hd small{color:#9FB3C2;-webkit-text-fill-color:#9FB3C2;font-size:12px}
#iba-addwin .aw-grip{margin-left:auto;color:#8FA3B3;font-size:12px}
#iba-addwin .aw-x{width:34px;height:34px;border-radius:50%;border:1px solid rgba(255,255,255,.14);background:none;color:#C9D6E2;font-size:18px;line-height:1;cursor:pointer}
#iba-addwin .aw-bd{flex:1;display:grid;grid-template-columns:280px 1fr;min-height:0}
#iba-addwin:has(.aw-it.on[data-aw='hr']) .aw-bd{grid-template-columns:clamp(155px,18%,220px) minmax(0,1fr)}
#iba-addwin .aw-list{border-right:1px solid rgba(130,190,235,.14);overflow:auto;padding:8px 10px 12px}
#iba-addwin .aw-grp{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#8FA3B3;-webkit-text-fill-color:#8FA3B3;margin:12px 6px 6px}
#iba-addwin .aw-it{display:flex;align-items:center;gap:11px;width:100%;text-align:left;background:rgba(4,14,30,.42);border:1px solid transparent;border-radius:12px;padding:8px 10px;margin:0 0 6px;color:#EAF4F7;-webkit-text-fill-color:#EAF4F7;font:600 14px Inter,sans-serif;cursor:pointer}
#iba-addwin .aw-it:hover{background:rgba(63,184,200,.1)}
#iba-addwin .aw-it.on{background:rgba(63,184,200,.16);border-color:rgba(63,184,200,.6)}
#iba-addwin .aw-it>i{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;font-size:14px;background:rgba(0,0,0,.28);color:#3FB8C8;flex:none}
#iba-addwin .aw-it small{display:block;font-weight:400;font-size:11.5px;color:#9FB3C2;-webkit-text-fill-color:#9FB3C2}
#iba-addwin .aw-delivery-tabs{position:absolute;top:12px;left:16px;right:16px;display:flex;justify-content:center;gap:6px;flex-wrap:wrap}
#iba-addwin .aw-delivery-tabs[hidden]{display:none}
#iba-addwin .aw-delivery-tabs button{padding:6px 12px;border-radius:8px;border:1px solid rgba(130,190,235,.25);background:#142d42;color:#EAF4F7;font:600 13px Inter,sans-serif;cursor:pointer}
#iba-addwin .aw-delivery-tabs button[aria-current="true"]{border-color:#3FB8C8;background:#205465}
#iba-addwin .aw-delivery-tabs button:disabled{cursor:wait;opacity:.7}
#iba-addwin .aw-pane{position:relative;display:flex;align-items:center;justify-content:center;padding:18px;text-align:center;color:#9FB3C2}
#iba-addwin .aw-pane b{display:block;color:#EAF4F7;-webkit-text-fill-color:#EAF4F7;font-size:16px;margin-bottom:4px}
#iba-addwin .aw-pane i{font-size:30px;color:#3FB8C8;margin-bottom:10px;display:block}
/* the real form, docked in the right pane (rect in --aw-x/y/w/h) */
@layer iba-ui{
body.iba-aw-dock #standard-job-modal{--aw-form-width:800px}
body.iba-aw-dock #standard-job-modal.iba-ni-on{--aw-form-width:980px}
body.iba-aw-dock #transfer-job-modal{--aw-form-width:1040px}
body.iba-aw-dock #iba-dir-dim{--aw-form-width:660px}
body.iba-aw-dock #iba-hr-dim{--aw-form-width:760px}
body.iba-aw-dock #iba-hr-dim:has(.iba-hr-entry){--aw-form-width:1360px}
html body.iba-aw-dock:not(#iba-aw1):not(#iba-aw2):not(#iba-aw3) #standard-job-modal#standard-job-modal,
html body.iba-aw-dock:not(#iba-aw1):not(#iba-aw2):not(#iba-aw3) #transfer-job-modal#transfer-job-modal{position:fixed!important;inset:auto!important;left:var(--aw-x)!important;top:var(--aw-y)!important;width:var(--aw-w)!important;height:var(--aw-h)!important;padding:0!important;margin:0!important;background:transparent!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;display:flex;align-items:flex-start!important;justify-content:center!important;z-index:2147480700!important;overflow:hidden!important}
html body.iba-aw-dock:not(#iba-aw1):not(#iba-aw2):not(#iba-aw3) #standard-job-modal#standard-job-modal.hidden,
html body.iba-aw-dock:not(#iba-aw1):not(#iba-aw2):not(#iba-aw3) #transfer-job-modal#transfer-job-modal.hidden{display:none!important}
html body.iba-aw-dock:not(#iba-aw1):not(#iba-aw2):not(#iba-aw3) :is(#standard-job-modal,#transfer-job-modal)>.modal-container{box-sizing:border-box!important;width:min(100%,var(--aw-form-width))!important;max-width:100%!important;min-height:0!important;height:auto!important;max-height:100%!important;margin:0!important;border-radius:16px!important;border:0!important;box-shadow:none!important;background:transparent!important;background-image:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;transform:none!important;overflow:auto!important}
html body.iba-aw-dock:not(#iba-aw1):not(#iba-aw2):not(#iba-aw3) :is(#iba-dir-dim,#iba-hr-dim){position:fixed!important;inset:auto!important;left:var(--aw-x)!important;top:var(--aw-y)!important;width:var(--aw-w)!important;height:var(--aw-h)!important;padding:0!important;background:transparent!important;z-index:2147480700!important;align-items:flex-start!important;justify-content:center!important;overflow:hidden!important}
html body.iba-aw-dock:not(#iba-aw1):not(#iba-aw2):not(#iba-aw3) :is(#iba-dir-dim,#iba-hr-dim)[hidden]{display:none!important}
html body.iba-aw-dock:not(#iba-aw1):not(#iba-aw2):not(#iba-aw3) :is(#iba-dir-dim,#iba-hr-dim) > :is(.iba-dir-win,.iba-hr-win){box-sizing:border-box!important;width:min(100%,var(--aw-form-width))!important;max-width:100%!important;min-height:0!important;height:auto!important;max-height:100%!important;margin:0!important;overflow:auto!important;border-radius:16px!important;border:0!important;box-shadow:none!important;background:transparent!important;background-image:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;animation:none!important}
html body.iba-aw-dock:not(#iba-aw1):not(#iba-aw2):not(#iba-aw3) #iba-ig-host#iba-ig-host{--iba-ig-preview-height:var(--aw-h);--iba-ig-preview-scrim:transparent;--iba-ig-preview-padding:0px;--iba-ig-preview-align:flex-start;inset:auto!important;left:var(--aw-x)!important;top:var(--aw-y)!important;width:var(--aw-w)!important;height:var(--aw-h)!important;transform:translateZ(0)!important;z-index:2147480700!important}
}`;
const DELIVERY_TYPES = ['Transfer', 'Restock', 'Return', 'Usage'];
let aw = null, awCur = '', awSub = 'Transfer', awTick = 0, awOpening = false;
function addWinOk() { return !!document.body && innerWidth >= 900; }
function awFormOpen() {
  const vis = (id) => { const e = document.getElementById(id); return !!(e && !e.hidden && !e.classList.contains('hidden') && getComputedStyle(e).display !== 'none'); };
  return vis('standard-job-modal') || vis('transfer-job-modal') || vis('iba-ig-host') || vis('iba-dir-dim') || vis('iba-hr-dim') || !!document.getElementById('iba-office-newentry')?.open;
}
function awCloseForm() {
  try { const m = document.getElementById('standard-job-modal'); if (m && !m.classList.contains('hidden') && window.closeStandardJobModal) window.closeStandardJobModal(); } catch (_) {}
  try { const ig = document.getElementById('iba-ig-host'); if (ig && getComputedStyle(ig).display !== 'none') window.ibaInvGuide?.close?.(); } catch (_) {}
  try { const t = document.getElementById('transfer-job-modal'); if (t && !t.classList.contains('hidden') && window.closeTransferModal) window.closeTransferModal(); } catch (_) {}
  ['iba-dir-dim', 'iba-hr-dim'].forEach((id) => { const d = document.getElementById(id); if (d && !d.hidden) { d.hidden = true; d.innerHTML = ''; } });
  try { document.getElementById('iba-office-newentry')?.close(); } catch (_) {}
}
function awPlace() {
  if (!aw) return;
  const r = aw.querySelector('.aw-pane').getBoundingClientRect(), b = document.body.style;
  const inset = 16;
  b.setProperty('--aw-x', (r.left + inset) + 'px');
  const tabs = aw.querySelector('.aw-delivery-tabs');
  const top = tabs.hidden ? r.top + inset : tabs.getBoundingClientRect().bottom + 12;
  b.setProperty('--aw-y', top + 'px');
  b.setProperty('--aw-w', Math.max(0, r.width - 2 * inset) + 'px');
  b.setProperty('--aw-h', Math.max(0, r.bottom - top - inset) + 'px');
}
function awPaint() {
  const items = addItems(); let g = '';
  aw.querySelector('.aw-list').innerHTML = items.map(([k, label, ic]) => {
    const grp = AW_GROUP[k] || ''; const head = grp !== g ? `<div class="aw-grp">${esc(grp)}</div>` : ''; g = grp;
    return head + `<button type="button" class="aw-it${k === awCur ? ' on' : ''}" data-aw="${esc(k)}"><i class="fa-solid ${ic}" aria-hidden="true"></i><span>${esc(label.replace(' (Invoice Management)', ''))}<small>${esc(AW_SUB[k] || '')}</small></span></button>`;
  }).join('');
  const tabs = aw.querySelector('.aw-delivery-tabs');
  tabs.hidden = awCur !== 'del';
  aw.querySelector('.aw-placeholder').hidden = awCur === 'del';
  tabs.querySelectorAll('button').forEach(button => {
    button.disabled = awOpening;
    button.setAttribute('aria-current', String(button.dataset.sub === awSub));
  });
}
async function awPick(k, sub) {
  if (awOpening || (k === 'del' && awCur === 'del' && (!sub || sub === awSub) && awFormOpen())) return;
  if (k === 'del' && awCur === 'del' && sub && awFormOpen()) {
    const draft = window.ibaInvGuide?.state?.();
    if (draft?.busy) return;
    const hasEntries = draft?.rows?.length || draft?.cur || draft?.v?.from || (draft?.v?.to && draft.type !== 'Return');
    if (hasEntries &&
        !confirm('Switch delivery type and discard the current form?')) return;
  }
  awCloseForm();
  awCur = k;
  if (k === 'del') awSub = DELIVERY_TYPES.includes(sub) ? sub : 'Transfer';
  awOpening = k === 'del';
  awPaint(); awPlace();
  document.body.classList.add('iba-aw-dock');
  if (k !== 'del') { addOpen(k, sub); return; }
  try {
    await deliveryOpen(awSub, { restoreDraft: false });
  } finally {
    awOpening = false;
    if (aw) { awPaint(); awPlace(); }
    else awCloseForm();
  }
}
function closeAddWin() {
  if (!aw) return;
  awCloseForm(); clearInterval(awTick);
  document.body.classList.remove('iba-aw-dock');
  aw.remove(); aw = null; awCur = '';
}
function openAddWin() {
  if (aw) { closeAddWin(); return; }
  if (!document.getElementById('iba-aw-css')) { const st = document.createElement('style'); st.id = 'iba-aw-css'; st.textContent = AW_CSS; document.head.appendChild(st); }
  const items = addItems(); if (!items.length) return;
  aw = el('div', '', `<div class="aw-hd"><i class="p fa-solid fa-plus" aria-hidden="true"></i><div><h2>Add</h2><small>Pick a form on the left, fill it on the right</small></div><span class="aw-grip">Drag here to move · double-click to centre</span><button type="button" class="aw-x" aria-label="Close">×</button></div>
<div class="aw-bd"><div class="aw-list"></div><div class="aw-pane"><div class="aw-delivery-tabs" role="group" aria-label="Delivery type" hidden>${DELIVERY_TYPES.map(type => `<button type="button" data-aw="del" data-sub="${type}">${type}</button>`).join('')}</div><div class="aw-placeholder"><i class="fa-solid fa-hand-pointer" aria-hidden="true"></i><b>Pick a form on the left</b>It opens here. Pick another one any time.</div></div></div>`);
  aw.id = 'iba-addwin'; aw.setAttribute('role', 'dialog'); aw.setAttribute('aria-label', 'Add');
  document.body.appendChild(aw);
  awCur = ''; awPaint();
  aw.addEventListener('click', (e) => {
    if (e.target.closest('.aw-x')) { closeAddWin(); return; }
    const b = e.target.closest('[data-aw]'); if (b) awPick(b.dataset.aw, b.dataset.sub);
  });
  const hd = aw.querySelector('.aw-hd'); let drag = null;
  hd.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; const r = aw.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; aw.style.transform = 'none'; aw.style.left = r.left + 'px'; aw.style.top = r.top + 'px'; hd.setPointerCapture(e.pointerId); });
  hd.addEventListener('pointermove', (e) => { if (!drag) return; aw.style.left = Math.min(Math.max(-aw.offsetWidth + 160, e.clientX - drag.dx), innerWidth - 160) + 'px'; aw.style.top = Math.min(Math.max(0, e.clientY - drag.dy), innerHeight - 60) + 'px'; awPlace(); });
  hd.addEventListener('pointerup', () => { drag = null; awPlace(); });
  hd.addEventListener('dblclick', () => { aw.style.left = '50%'; aw.style.top = '50%'; aw.style.transform = 'translate(-50%,-50%)'; awPlace(); });
  awPlace();
  // the form closed by itself (saved / Cancel): back to "pick a form"; the office closed: window goes too
  clearInterval(awTick);
  awTick = setInterval(() => {
    if (!aw) { clearInterval(awTick); return; }
    const off = root(); if (!off || off.hidden) { closeAddWin(); return; }
    awPlace();
    if (awCur && awCur !== 'del' && !awFormOpen()) { awCur = ''; awPaint(); }
  }, 500);
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && aw && !awFormOpen()) closeAddWin(); });
addEventListener('resize', () => awPlace());
// ---------------------------------------------------------------- p537: arrange the bubbles above your avatar
const BUB_G = 50, BUB_X0 = -20, BUB_Y0 = 60, BUB_COLS = 7, BUB_ROWS = 5;
let bubVer = 0, bubCache = null;
function bubKey() { const me = safe(() => A()?.me(), {}) || {}; return 'iba-hud-bubbles-v1:' + String(me.key || me.name || 'me').toLowerCase(); }
function bubLayout() {
  if (bubCache && bubCache.k === bubKey()) return bubCache.v;
  let v = null; try { v = JSON.parse(localStorage.getItem(bubKey()) || 'null'); } catch (_) {}
  v = { pos: (v && v.pos) || {}, quick: (v && Array.isArray(v.quick)) ? v.quick : [] };
  bubCache = { k: bubKey(), v }; return v;
}
function bubSave(v) { bubCache = { k: bubKey(), v }; try { localStorage.setItem(bubKey(), JSON.stringify(v)); } catch (_) {} bubVer++; if (els?.thought) els.thought.dataset.k = ''; }
function bubXY([c, r]) { return [BUB_X0 + c * BUB_G, BUB_Y0 + r * BUB_G]; }
function bubCell(x, y) { return [Math.max(0, Math.min(BUB_COLS - 1, Math.round((x - BUB_X0) / BUB_G))), Math.max(0, Math.min(BUB_ROWS - 1, Math.round((y - BUB_Y0) / BUB_G)))]; }
function arrangeOn() { return !!els?.me?.classList.contains('arranging'); }
function arrange(on) {
  if (!els?.me) return;
  els.me.classList.toggle('arranging', on);
  els.me.querySelector('.arrp')?.remove();
  if (!on) { bubVer++; els.thought.dataset.k = ''; return; }
  const L = bubLayout();
  const opts = TOOLS.filter((x) => x[0] !== 'settings' && safe(() => x[3](), false));
  const p = el('div', 'arrp hud-glass', `<b>Arrange bubbles</b><small>Drag a bubble to any dot. It snaps into place.</small>
<div class="q"><span>Quick access: add shortcuts</span>${opts.map(([k, ic, label]) => `<label><input type="checkbox" data-q="${esc(k)}"${L.quick.includes(k) ? ' checked' : ''}><i class="fa-solid ${ic}" aria-hidden="true"></i>${esc(k === 'iris' && !can('iris') ? 'IBA Information' : label)}</label>`).join('')}</div>
<p><button type="button" data-reset>Reset</button><button type="button" class="ok" data-done>Done</button></p>`);
  p.addEventListener('change', (e) => { const k = e.target.dataset?.q; if (!k) return; const v = bubLayout(); v.quick = e.target.checked ? [...new Set([...v.quick, k])] : v.quick.filter((x) => x !== k); if (!e.target.checked) delete v.pos['tool:' + k]; bubSave(v); paintNow(); });
  p.addEventListener('click', (e) => { if (e.target.closest('[data-done]')) arrange(false); else if (e.target.closest('[data-reset]')) { bubSave({ pos: {}, quick: [] }); arrange(false); arrange(true); paintNow(); } });
  els.me.appendChild(p);
  bubVer++; els.thought.dataset.k = ''; paintNow();
}
function paintNow() { try { paintMe(); } catch (_) {} }
function bubDragInit() {
  let d = null;
  els.thought.addEventListener('pointerdown', (e) => {
    if (!arrangeOn()) return; const b = e.target.closest('button'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    d = { b, sx: e.clientX, sy: e.clientY, x: parseFloat(b.style.getPropertyValue('--arc-x')) || 0, y: parseFloat(b.style.getPropertyValue('--arc-y')) || 0 };
    b.classList.add('drag'); b.setPointerCapture(e.pointerId);
  }, true);
  els.thought.addEventListener('pointermove', (e) => {
    if (!d) return; const sc = parseFloat(getComputedStyle(els.thought).scale) || 1;
    d.b.style.setProperty('--arc-x', (d.x + (e.clientX - d.sx) / sc).toFixed(1) + 'px');
    d.b.style.setProperty('--arc-y', (d.y - (e.clientY - d.sy) / sc).toFixed(1) + 'px');
  });
  const up = () => {
    if (!d) return; const b = d.b, d0x = d.x, d0y = d.y; d = null; b.classList.remove('drag');
    const cell = bubCell(parseFloat(b.style.getPropertyValue('--arc-x')) || 0, parseFloat(b.style.getPropertyValue('--arc-y')) || 0);
    const v = bubLayout(), pos = {}; 
    // fix every bubble where it is now, so moving one never shuffles the others
    const taken = new Set([cell.join()]);
    const freeNear = (c) => { if (!taken.has(c.join())) return c; let best = null, bd = 1e9; for (let r = 0; r < BUB_ROWS; r++) for (let q = 0; q < BUB_COLS; q++) { if (taken.has(q + ',' + r)) continue; const dd = (q - c[0]) ** 2 + (r - c[1]) ** 2; if (dd < bd) { bd = dd; best = [q, r]; } } return best || c; };
    const others = [...els.thought.querySelectorAll('button[data-bk]')].filter((o) => o !== b);
    const old = v.pos[b.dataset.bk] || bubCell(d0x, d0y);
    others.forEach((o) => { const c = v.pos[o.dataset.bk] || bubCell(parseFloat(o.style.getPropertyValue('--arc-x')) || 0, parseFloat(o.style.getPropertyValue('--arc-y')) || 0); const f = c.join() === cell.join() ? freeNear(old) : freeNear(c); pos[o.dataset.bk] = f; taken.add(f.join()); });
    pos[b.dataset.bk] = cell;
    v.pos = pos; bubSave(v); paintNow();
  };
  els.thought.addEventListener('pointerup', up); els.thought.addEventListener('pointercancel', up);
}
function avatarBubblePositions(count) {
  const positions = [];
  const capacities = [3, 4, 5];
  for (let ring = 0; positions.length < count; ring++) {
    const capacity = capacities[ring] || ring + 3;
    const radius = 76 + 50 * ring;
    const remaining = Math.min(capacity, count - positions.length);
    for (let slot = 0; slot < remaining; slot++) {
      const angle = (-98 + slot * 86 / (capacity - 1)) * Math.PI / 180;
      positions.push([radius * Math.cos(angle), -radius * Math.sin(angle)]);
    }
  }
  return positions;
}
function paintBubbles(tasks, prints, bots) {
  const att = Number(root()?.querySelector('.iba-off-attention h3 span')?.textContent) || 0; // p457: Tasks = what the bots need from you (invoice tasks have their own bubble)
  const n = { mw: tasks, tasks: safe(() => A()?.invoiceTasksOk?.(), false) ? att : tasks, bots, me: prints };
  const tabs = tabButtons().map((b) => [b.dataset.btTab, b.textContent.trim()]);
  const inv = safe(() => !!A()?.invoiceTasksOk?.(), false), invN = inv ? (safe(() => A()?.taskCount(), 0) || 0) : 0;
  // p511 (martin): Direct approval above your head - for whoever may add entries (Imran for now) and for approvers with something waiting
  const DX = window.ibaDirect, dirN = safe(() => (DX && DX.count ? DX.count() : 0), 0), dir = dirN > 0; // p516: stamp only when Direct work waits; new entries are in the + menu
  const NX = window.ibaDna, dnaB = safe(() => (NX && NX.backCount ? NX.backCount() : { ok: 0, rej: 0 }), { ok: 0, rej: 0 }); // p626: DNA back from approval (✓ COO approved + printed, ✕ rejected)
  const HX = window.ibaHr, hrN = safe(() => (HX && HX.count ? HX.count() : 0), 0); // p524: HR transfers waiting for my signature (signers) or my paper tick / rejected (HR)
  const adds = safe(() => addItems(), []); // p516 (martin): + menu = Add New Job / New Invoice / New Requisition / Direct, by access
  const extraTools = bubLayout().quick.map((k) => TOOLS.find((x) => x[0] === k)).filter((x) => x && safe(() => x[3](), false));
  const key = JSON.stringify([bubVer, extraTools.map((x) => x[0]), tabs, n, panel === 'tasks' ? curTab() : '', !!root()?.querySelector('[data-act="away"]'), inv, invN, !!els.ring?.classList.contains('open'), dir, dirN, hrN, dnaB.ok, dnaB.rej, adds.map((x) => x[0]).join()]);
  if (els.thought.dataset.k === key) return; els.thought.dataset.k = key;
  els.thought.innerHTML = (inv ? `<button type="button" class="inv" data-inv title="My invoice tasks" aria-label="My invoice tasks"><i class="fa-solid fa-file-invoice" aria-hidden="true"></i><b>${invN ? esc(invN > 99 ? '99+' : invN) : ''}</b></button>` : '') +
    (adds.length ? '<button type="button" class="newinv" data-addmenu title="Add: new job, invoice, requisition, Direct" aria-label="Add"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>' : '') +
    (hrN > 0 ? `<button type="button" class="hr" data-hr title="Manpower transfers (HR)" aria-label="Manpower transfers"><i class="fa-solid fa-people-arrows" aria-hidden="true"></i><b>${esc(hrN > 99 ? '99+' : hrN)}</b></button>` : '') +
    (dnaB.ok > 0 ? `<button type="button" class="dnaok" data-dna title="DNA: approved by the COO, page 1 printed, now CEO Approval" aria-label="DNA approved"><i class="fa-solid fa-check" aria-hidden="true"></i><b>${esc(dnaB.ok > 99 ? '99+' : dnaB.ok)}</b></button>` : '') +
    (dnaB.rej > 0 ? `<button type="button" class="dnarej" data-dna title="DNA: rejected back to you" aria-label="DNA rejected"><i class="fa-solid fa-xmark" aria-hidden="true"></i><b>${esc(dnaB.rej > 99 ? '99+' : dnaB.rej)}</b></button>` : '') +
    (dir ? `<button type="button" class="direct" data-direct title="Direct approval" aria-label="Direct approval"><i class="fa-solid fa-stamp" aria-hidden="true"></i><b>${dirN ? esc(dirN > 99 ? '99+' : dirN) : ''}</b></button>` : '') + tabs.map(([t, label]) => `<button type="button" data-tab="${esc(t)}" class="${panel === 'tasks' && curTab() === t ? 'on' : ''}" title="${esc(label)}" aria-label="${esc(label)}"><i class="fa-solid ${TAB_ICON[t] || 'fa-circle'}" aria-hidden="true"></i><b>${n[t] ? esc(n[t] > 99 ? '99+' : n[t]) : ''}</b></button>`).join('')
    + (root()?.querySelector('[data-act="away"]') ? `<button type="button" data-away class="${els.ring?.classList.contains('open') ? 'on' : ''}" title="Character actions" aria-label="Character actions"><i class="fa-solid ${els.ring?.classList.contains('open') ? 'fa-xmark' : 'fa-person-running'}" aria-hidden="true"></i></button>` : '');
  els.thought.insertAdjacentHTML('beforeend', extraTools.map(([k, ic, label]) => `<button type="button" data-tool="${esc(k)}" title="${esc(label)}" aria-label="${esc(label)}"><i class="fa-solid ${ic}" aria-hidden="true"></i><b></b></button>`).join(''));
  const buttons = [...els.thought.querySelectorAll('button')];
  buttons.forEach((b) => { b.dataset.bk = b.hasAttribute('data-inv') ? 'inv' : b.hasAttribute('data-addmenu') ? 'add' : b.hasAttribute('data-hr') ? 'hr' : b.hasAttribute('data-direct') ? 'direct' : b.hasAttribute('data-dna') ? (b.classList.contains('dnaok') ? 'dnaok' : 'dnarej') : b.hasAttribute('data-away') ? 'away' : b.dataset.tool ? 'tool:' + b.dataset.tool : 'tab:' + (b.dataset.tab || ''); });
  // p537 (martin): bubbles can be arranged on a grid (Arrange); saved per person in this browser. Not placed yet = the old arc.
  const L = bubLayout(), arranged = Object.keys(L.pos).length > 0;
  const used = new Set(buttons.map((b) => L.pos[b.dataset.bk]).filter(Boolean).map((c) => c.join()));
  const arcs = avatarBubblePositions(buttons.length);
  const near = (c) => { if (!used.has(c.join())) return c; let best = c, bd = 1e9; for (let r = 0; r < BUB_ROWS; r++) for (let q = 0; q < BUB_COLS; q++) { if (used.has(q + ',' + r)) continue; const dd = (q - c[0]) ** 2 + (r - c[1]) ** 2; if (dd < bd) { bd = dd; best = [q, r]; } } return best; };
  let fi = 0;
  buttons.forEach((b) => {
    let c = L.pos[b.dataset.bk];
    if (!c && arranged) { c = near(bubCell(...(arcs[fi++] || [0, 0]))); used.add(c.join()); } // arranged person: a new bubble takes the nearest free dot
    const [x, y] = c ? bubXY(c) : (arcs[fi++] || [0, 0]);
    b.style.setProperty('--arc-x', x.toFixed(1) + 'px');
    b.style.setProperty('--arc-y', y.toFixed(1) + 'px');
  });
}
function tileClick(k) {
  if (k === 'tasks') { openTab(tabButtons().some((b) => b.dataset.btTab === 'tasks') ? 'tasks' : 'mw'); return; }
  if (k === 'prints') { openTab('me'); return; }
  if (k === 'bots') { openTab('bots'); return; }
  if (k === 'team') setPanel('team');
}
// p457 (martin: "when I click the action it only shows icons, like Sims"): Character actions = a ring of icons above your head.
// It uses the office's own away buttons (Lunch, Toilet, Meeting, Out of office, Back at my desk): the text pop-up stays hidden.
const AWAY_ICON = { lunch: 'fa-utensils', toilet: 'fa-restroom', meeting: 'fa-users', out: 'fa-door-open', '': 'fa-chair' };
function ring(open) {
  const r = root(); if (!r || !els?.ring) return;
  if (!open) {
    if (!els.ring.classList.contains('open')) return;
    els.ring.classList.remove('open'); els.ringName.classList.remove('show'); els.me.classList.remove('ringon');
    const pop = r.querySelector('.iba-off-pop'); if (pop && !pop.hidden && pop.querySelector('[data-away]')) r.querySelector('.iba-off-popx')?.click();
    setTimeout(() => r.classList.remove('hud-ring'), 50); paintAwayBubble(false); return;
  }
  r.classList.add('hud-ring'); click('[data-act="away"]');
  const opts = [...(r.querySelectorAll('.iba-off-pop [data-away]') || [])]; if (!opts.length) { r.classList.remove('hud-ring'); return; }
  const n = opts.length;
  els.ring.replaceChildren(...opts.map((o, i) => {
    const k = o.dataset.away || '', label = o.textContent.trim(), a = Math.PI * (.85 - .75 * i / Math.max(1, n - 1));
    const b = btn(`<i class="fa-solid ${AWAY_ICON[k] || 'fa-location-dot'}" aria-hidden="true"></i>`, label, () => { o.click(); r.classList.remove('hud-ring'); els.ring.classList.remove('open'); els.me.classList.remove('ringon'); els.ringName.classList.remove('show'); paintAwayBubble(false); setTimeout(paintMe, 200); });
    b.style.setProperty('--x', (Math.cos(a) * 112).toFixed(0) + 'px'); b.style.setProperty('--y', (-Math.sin(a) * 100).toFixed(0) + 'px'); b.style.transitionDelay = i * 35 + 'ms';
    if (o.classList.contains('on')) b.classList.add('on'); if (!k) b.classList.add('back');
    const show = () => { els.ringName.textContent = label; els.ringName.classList.add('show'); }, hide = () => els.ringName.classList.remove('show');
    b.addEventListener('mouseenter', show); b.addEventListener('focus', show); b.addEventListener('mouseleave', hide); b.addEventListener('blur', hide);
    return b; }));
  els.me.classList.add('ringon'); paintAwayBubble(true);
  requestAnimationFrame(() => requestAnimationFrame(() => els.ring.classList.add('open')));
}
function paintAwayBubble(on) { const b = els?.thought?.querySelector('[data-away]'); if (b) { b.innerHTML = `<i class="fa-solid ${on ? 'fa-xmark' : 'fa-person-running'}" aria-hidden="true"></i>`; b.classList.toggle('on', on); } }
// the side panel's own title (its profile header is hidden in this menu)
function paintSideHead() {
  const side = root()?.querySelector('.iba-off-side'); if (!side) return;
  let h = side.querySelector(':scope > .hud-side-h');
  if (!h) { h = el('div', 'hud-side-h', '<span></span><button type="button" aria-label="Close">✕</button>'); h.querySelector('button').addEventListener('click', () => setPanel('')); side.prepend(h); }
  const tab = tabButtons().find((b) => b.classList.contains('on'));
  h.querySelector('span').textContent = panel === 'log' ? 'Office log' : panel === 'settings' ? 'Settings' : (tab?.textContent.trim() || 'My panel');
}
// the › drawer next to the command bar
function paintDrawer() {
  const d = els.drawer, items = [];
  const fill = (t) => () => { const i = root()?.querySelector('#iba-off-in'); if (i) { i.value = t; i.focus(); } };
  if (can('reports')) items.push(['PO report', 'fa-file-lines', 'PO report: type a PO', fill('PO report ')], ['Vendor', 'fa-store', 'Vendor report: type a vendor', fill('Vendor report ')]);
  if (can('iris')) items.push(['Ask IRIS', 'fa-wand-magic-sparkles', 'Ask IRIS', () => window.ibaOfficeOpenIris?.()]);
  items.push(['My Desk', 'fa-computer', 'My Desk', () => click('[data-act="mydesk"]')]);
  if (can('refresh')) items.push(['Refresh', 'fa-rotate-right', 'Refresh the office (1 a minute)', () => click('[data-act="refresh"]')]);
  if (safe(() => A()?.isSuper(), false)) items.push(['Setup', 'fa-sliders', 'Office setup: rooms', () => click('[data-act="setup"]')]);
  if (root()?.querySelector('.iba-off-sumrow') && !root()?.classList.contains('is-guest')) items.push(['Cabinets', 'fa-box-archive', 'In the cabinets: For approval, With Accounts and the other cabinets', () => paintCabs()]); // p486 (martin): moved out of the Bots panel
  items.push(['All (F2)', 'fa-keyboard', 'All my commands (F2)', () => click('.iba-off-cmdlist')]);
  d.replaceChildren(...items.map(([label, icon, tip, fn]) => btn(`<i class="fa-solid ${icon}" aria-hidden="true"></i>${esc(label)}`, tip, () => { toggleDrawer(false); fn(); }))); // p457: icon tiles
}
// p486: "In the cabinets" list inside the slide (rows click the real cabinet rows, so they open the same cabinet)
function paintCabs() {
  const d = els.drawer; d.classList.add('cabs');
  const rows = [...(root()?.querySelectorAll('.iba-off-sum .iba-off-sumrow') || [])];
  const back = btn('<i class="fa-solid fa-chevron-left" aria-hidden="true"></i>Cabinets', 'Back to commands', () => { d.classList.remove('cabs'); paintDrawer(); }, 'cab-back');
  d.replaceChildren(back, ...rows.map((r) => btn(r.innerHTML, r.textContent.trim(), () => { toggleDrawer(false); r.click(); }, 'cab-row')));
  setTimeout(() => d.classList.contains('cabs') && toggleDrawer(true, true), 0);
}
function toggleDrawer(open, keep) {
  const on = open == null ? els.drawer.hidden : open;
  if (on && !keep) { els.drawer.classList.remove('cabs'); paintDrawer(); }
  els.drawer.hidden = !on; root()?.classList.toggle('hud-drawer-on', on); els.slide.classList.toggle('on', on); els.slide.textContent = on ? '‹' : '›'; els.slide.setAttribute('aria-expanded', String(on));
}

// ---------- notification cards: new office log lines ----------
function watchFeed() {
  const feed = root()?.querySelector('.iba-off-feed'); if (!feed || feedObs?.feed === feed) return;
  feedObs?.disconnect(); feedSeen = feed.firstElementChild;
  feedObs = new MutationObserver(() => {
    const top = feed.firstElementChild; if (!top || top === feedSeen) return; feedSeen = top;
    if (panel !== 'log') logUnread++;
    paintTools(); toast(top.textContent);
  });
  feedObs.feed = feed; feedObs.observe(feed, { childList: true });
}
function toast(text) {
  text = String(text || '').replace(/\s+/g, ' ').trim(); if (!text || !els) return;
  if (panel && panel !== 'tasks') return; // a panel on the right is open: the log is there
  const r = root(); if (!r || r.classList.contains('iba-hb-on')) return;
  const icon = /print/i.test(text) ? 'fa-print' : /rina|sami|rafi|ana|bot/i.test(text) ? 'fa-robot' : 'fa-bell';
  const t = el('div', 'hud-toast hud-glass', `<i class="fa-solid ${icon}" aria-hidden="true"></i><span></span><button type="button" aria-label="Dismiss">✕</button>`);
  t.querySelector('span').textContent = text.length > 140 ? text.slice(0, 137) + '…' : text;
  t.querySelector('button').addEventListener('click', () => t.remove());
  t.addEventListener('click', (e) => { if (!e.target.closest('button')) { t.remove(); setPanel('log'); } });
  els.toasts.prepend(t); while (els.toasts.children.length > 2) els.toasts.lastElementChild.remove();
  setTimeout(() => t.remove(), 7000);
}

// ---------- mini map ----------
function drawMap(now) {
  if (!mapOn || now - lastPaint < 120) return; lastPaint = now;
  const m = R()?.miniMap?.(); const c = els.canvas; if (!c) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), S = 174; if (c.width !== S * dpr) { c.width = c.height = S * dpr; }
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, S, S);
  g.fillStyle = 'rgba(12,21,29,.35)'; g.fillRect(0, 0, S, S); // p455: see-through
  mapHits = [];
  if (!m || !m.rooms.length) { els.mapLabel.textContent = 'Map'; return; }
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  m.rooms.forEach((r) => { x0 = Math.min(x0, r.x0); z0 = Math.min(z0, r.z0); x1 = Math.max(x1, r.x1); z1 = Math.max(z1, r.z1); });
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, k = (S / 2 - 8) / Math.max(1, Math.hypot(x1 - x0, z1 - z0) / 2);
  const mineId = (() => { try { return R()?.roomOf?.(A()?.myRoom()) || null; } catch (_) { return null; } })();
  const rot = m.az, cos = Math.cos(rot), sin = Math.sin(rot);
  const P = (x, z) => { const dx = (x - cx) * k, dz = (z - cz) * k; return [S / 2 + dx * cos - dz * sin, S / 2 + dx * sin + dz * cos]; };
  g.lineWidth = 1;
  for (const r of m.rooms) {
    const pts = [P(r.x0, r.z0), P(r.x1, r.z0), P(r.x1, r.z1), P(r.x0, r.z1)];
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    const mine = r.id === mineId, focus = r.id === m.focus;
    g.fillStyle = mine ? 'rgba(255,122,26,.45)' : focus ? 'rgba(63,184,200,.4)' : 'rgba(200,220,240,.12)'; g.fill(); // p455: faint fills, light outlines
    g.strokeStyle = mine ? '#ffb27a' : 'rgba(220,235,250,.7)'; g.stroke();
    mapHits.push({ id: r.id, name: r.name, pts });
  }
  for (const p of m.people) { const [x, y] = P(p.x, p.z); g.beginPath(); g.arc(x, y, p.human ? 2.6 : 2, 0, 7); g.fillStyle = p.human ? '#bfe9ef' : '#c084fc'; g.fill(); }
  { const [x, y] = P(m.target.x, m.target.z); g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x - 5, y + 4); g.lineTo(x + 5, y + 4); g.closePath(); g.fillStyle = 'rgba(127,227,240,.85)'; g.fill(); }
  if (m.me) { const [x, y] = P(m.me.x, m.me.z); g.beginPath(); g.arc(x, y, 4.6, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#ff7a1a'; g.stroke(); }
  { const r = S / 2 - 12, ax = S / 2 + r * sin, ay = S / 2 - r * cos; // north = world -z, turned with the map
    g.font = '800 11px Inter,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#7fe3f0'; g.fillText('N', ax, ay); }
  const nm = (() => { try { return A()?.roomName() || ''; } catch (_) { return ''; } })();
  els.mapLabel.textContent = (m.loft ? (m.floor === 1 ? 'First floor' : 'Ground') : 'Office') + (nm ? ' · ' + nm : '');
}
function inside(pts, x, y) { let o = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) o = !o; } return o; }
function mapClick(e) {
  if (A()?.locked?.()) return;
  const r = els.canvas.getBoundingClientRect(), x = (e.clientX - r.left) * 174 / r.width, y = (e.clientY - r.top) * 174 / r.height;
  const hit = mapHits.find((h) => inside(h.pts, x, y)); if (!hit) return;
  try { R()?.api?.()?.goView?.(hit.id); A()?.log?.(`Looking at <b>${esc(hit.name)}</b>.`); } catch (_) {}
}

// ---------- refresh: one press a minute ----------
function guardRefresh(e) {
  const b = e.target.closest?.('[data-act="refresh"],[data-office-control="refresh"]'); if (!b || !root()?.classList.contains('iba-hud')) return;
  const left = 60000 - (Date.now() - refreshAt);
  if (left > 0) { e.preventDefault(); e.stopImmediatePropagation(); A()?.log?.(`Refresh is ready again in ${Math.ceil(left / 1000)} s. The office already updates by itself.`); return; }
  refreshAt = Date.now();
}

// ---------- p461: IRIS welcome on entering the office ----------
let welcome = null, wasHidden = true;
function welcomeShow() {
  const r = root(); if (!r || welcome) return;
  style();
  const first = String(safe(() => A()?.me()?.name, '') || '').trim().split(/\s+/)[0] || '';
  const nice = first ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : '';
  const w = el('div', 'hud-welcome', `<div class="orb" aria-hidden="true"><canvas width="340" height="340"></canvas><i class="r3"></i></div><h2></h2><p>Getting your office ready…</p><div class="bar"><i></i></div>
    <div class="go"><button type="button" class="main" disabled>Enter my office<kbd>Enter</kbd></button><button type="button" disabled>See the whole office<kbd>Esc</kbd></button></div>`);
  w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', 'Welcome to the AI Office');
  w.querySelector('h2').textContent = 'Welcome' + (nice ? ' back, ' + nice : '') + '.';
  const [mine, all] = w.querySelectorAll('.go button');
  mine.addEventListener('click', () => welcomeGo('mine')); all.addEventListener('click', () => welcomeGo('all'));
  welcome = { el: w, ready: false, said: false, t0: performance.now(), key: (e) => {
    if (!welcome?.ready) { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); } return; }
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); welcomeGo('mine'); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); welcomeGo('all'); } } };
  document.addEventListener('keydown', welcome.key, true);
  r.appendChild(w);
  try { welcome.orb = A()?.irisOrb?.(w.querySelector('canvas')); welcome.orb?.set('think'); } catch (_) {} // p463: the real IRIS orb (the one in My invoice tasks), thinking while it loads
}
function welcomeTick(r) {
  if (!welcome) return;
  const ready = r.classList.contains('iba-hud') || (r.classList.contains('iba-real') && !!r.querySelector('.iba-real-zoom') && !fits(r));
  const late = performance.now() - welcome.t0 > 25000; // never trap anyone: after 25 s the buttons work anyway
  if ((ready || late) && !welcome.ready) {
    welcome.ready = true; welcome.el.classList.add('ready'); try { welcome.orb?.set('speak'); setTimeout(() => welcome?.orb?.set('idle'), 2600); } catch (_) {}
    const [mine, all] = welcome.el.querySelectorAll('.go button');
    mine.disabled = false;
    all.hidden = safe(() => !!A()?.locked(), true);
    all.disabled = all.hidden;
    welcome.el.querySelector('p').textContent = 'Your office is ready. Where do you want to go?';
    welcome.el.querySelector('.bar').hidden = true;
    welcome.el.querySelector('.go .main')?.focus({ preventScroll: true });
    if (!welcome.said) { welcome.said = true; try { A()?.say?.(welcome.el.querySelector('h2').textContent + ' Your office is ready.'); } catch (_) {} }
  }
}
function welcomeGo(where) {
  if (!welcome) return; const w = welcome; welcome = null;
  document.removeEventListener('keydown', w.key, true);
  // Enter keeps the opening camera at the assigned room without enabling room-only view.
  if (where === 'all') showWholeOffice();
  w.el.classList.add('out'); setTimeout(() => { try { w.orb?.stop(); } catch (_) {} w.el.remove(); }, 750);
}
function showWholeOffice() {
  if (safe(() => !!A()?.locked(), true)) return;
  window.ibaOfficeReal?.focusDept?.(null, false, { unclipped: true });
}
function welcomeDrop() { if (!welcome) return; document.removeEventListener('keydown', welcome.key, true); try { welcome.orb?.stop(); } catch (_) {} welcome.el.remove(); welcome = null; }

// ---------- mount ----------
function mount() {
  const r = root(); if (!r) return;
  style();
  if (!els) {
    els = {};
    els.map = el('div', 'hud hud-map'); els.canvas = el('canvas'); els.canvas.setAttribute('aria-label', 'Mini map: click a room to look at it'); els.mapLabel = el('span');
    els.canvas.addEventListener('click', mapClick); els.map.append(els.canvas, els.mapLabel); els.map.hidden = !mapOn;
    els.tools = el('div', 'hud hud-glass hud-tools'); els.tools.setAttribute('role', 'toolbar'); els.tools.setAttribute('aria-label', 'Office tools');
    els.full = ib('fa-expand', 'Full screen (hide the menu)', () => click('.iba-real-zoom .iba-real-side'));
    els.close = ib('fa-xmark', 'Close the AI Office', () => click('[data-act="close"]'));
    els.toasts = el('div', 'hud hud-toasts'); els.toasts.setAttribute('aria-live', 'polite');
    els.act = el('div', 'hud hud-glass hud-act', '<i class="fa-solid fa-robot" aria-hidden="true"></i><span></span>'); els.act.setAttribute('role', 'status'); els.actT = els.act.querySelector('span'); els.act.hidden = true;
    els.panel = el('section', 'hud hud-glass hud-panel'); els.panel.hidden = true;
    els.panel.addEventListener('click', (e) => {
      if (e.target.closest('[data-hud-x]')) { setPanel(''); return; }
      const chat = e.target.closest('[data-chat]'); if (chat) { A()?.chat?.(chat.dataset.chat); chat.closest('section, .hud-panel, aside, div')?.parentElement?.querySelectorAll('.hud-row').forEach((r) => r.classList.toggle('on', r.contains(chat))); return; } // p482: the person you chat with is marked
      if (e.target.closest('[data-repbot]')) { window.ibaReportsBot?.open?.(''); return; } // p633
      const rep = e.target.closest('[data-rep]'); if (rep) { const i = root()?.querySelector('#iba-off-in'); if (i) { i.value = rep.dataset.rep; i.focus(); } }
    });
    els.panel.addEventListener('input', (e) => { if (e.target.matches('[data-team-q]')) paintTeam(); });
    // your character, bottom left
    els.me = el('div', 'hud hud-me');
    els.me.innerHTML = '<div class="pl hud-glass"></div><span class="vt">IN THE OFFICE</span><div class="thought" role="group" aria-label="Avatar shortcuts"></div>' +
      '<button type="button" class="who" title="Find me" aria-label="Find me"></button>' +
      '<button type="button" class="look" title="Change my character" aria-label="Change my character"><i class="fa-solid fa-shirt" aria-hidden="true"></i></button>' + // p536 (martin: "how to change my character")
      '<button type="button" class="arr" title="Arrange the bubbles above me" aria-label="Arrange the bubbles above me"><i class="fa-solid fa-table-cells" aria-hidden="true"></i></button>' + // p537
      '<div class="info"><b class="nm"></b><small></small><div class="tiles"></div></div><div class="acts"></div>';
    els.who = els.me.querySelector('.who'); els.nm = els.me.querySelector('.nm'); els.where = els.me.querySelector('.info small');
    els.tiles = els.me.querySelector('.tiles'); els.thought = els.me.querySelector('.thought');
    els.who.addEventListener('click', () => realBtn('Find me')?.click()); // p459 (martin): click your avatar = Find me
    els.me.querySelector('.look').addEventListener('click', () => { try { window.ibaOfficeReal?.editProfile?.(); } catch (_) {} });
    els.me.querySelector('.arr').addEventListener('click', () => arrange(!arrangeOn()));
    els.tiles.addEventListener('click', (e) => { const t = e.target.closest('[data-tile]'); if (t) tileClick(t.dataset.tile); });
    bubDragInit();
    els.thought.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (arrangeOn()) return; if (b.dataset.tool) { toolClick(b.dataset.tool); return; } if (b.hasAttribute('data-away')) ring(!els.ring.classList.contains('open')); else if (b.hasAttribute('data-inv')) { ring(false); setPanel(''); A()?.openInvoiceTasks?.(); } else if (b.hasAttribute('data-addmenu')) { ring(false); addMenu(); } else if (b.hasAttribute('data-direct')) { ring(false); setPanel(''); const DX = window.ibaDirect; if (DX) DX.openList(); } else if (b.hasAttribute('data-hr')) { ring(false); setPanel(''); window.ibaHr?.openList(); } else if (b.hasAttribute('data-dna')) { ring(false); setPanel(''); window.ibaDna?.open(); } else { ring(false); openTab(b.dataset.tab); } });
    els.ring = el('div', 'ring'); els.ring.setAttribute('role', 'group'); els.ring.setAttribute('aria-label', 'Character actions'); els.ringName = el('div', 'ringname');
    els.me.append(els.ring, els.ringName);
    els.desk = ib('fa-computer', 'My Desk', () => click('[data-act="mydesk"]'));
    els.slide = btn('›', 'More commands (F2)', () => toggleDrawer(), 'hud hud-slide'); els.slide.setAttribute('aria-expanded', 'false');
    els.drawer = el('div', 'hud hud-glass hud-drawer'); els.drawer.setAttribute('role', 'menu'); els.drawer.setAttribute('aria-label', 'Commands'); els.drawer.hidden = true;
    els.find = ib('fa-crosshairs', 'Find me (C)', () => realBtn('Find me')?.click());
    els.walk = ib('fa-person-walking', 'Walk (W A S D)', () => { const w = realBtn('Walking-in'); if (w?.getAttribute('aria-pressed') === 'true') realBtn('Overview')?.click(); else w?.click(); setTimeout(paintMe, 80); });
    els.home = ib('fa-house', 'My home', () => realBtn('Home')?.click());
    els.me.querySelector('.acts').append(els.desk, els.find, els.walk, els.home);
    // view controls, bottom centre
    els.ctl = el('div', 'hud hud-glass hud-ctl'); els.ctl.setAttribute('role', 'toolbar'); els.ctl.setAttribute('aria-label', 'View');
    els.seg = el('div', 'hud-seg'); els.seg.setAttribute('role', 'group');
    els.moreBtn = ib('fa-ellipsis', 'More view options', () => toggleMore()); els.moreBtn.setAttribute('aria-expanded', 'false');
    els.ctl.append(els.seg, ib('fa-minus', 'Zoom out', () => click('.iba-real-zoom [data-z="out"]')), ib('fa-plus', 'Zoom in', () => click('.iba-real-zoom [data-z="in"]')), els.moreBtn);
    els.more = el('div', 'hud hud-glass hud-more'); els.more.setAttribute('role', 'group'); els.more.setAttribute('aria-label', 'More view options'); els.more.hidden = true;
    document.addEventListener('click', guardRefresh, true);
    document.addEventListener('pointerdown', (e) => { if (els?.ring?.classList.contains('open') && !e.target.closest?.('.hud-me .ring,.hud-me .thought')) ring(false); }, true);
    document.addEventListener('keydown', (e) => {
      const office = root();
      if (e.key !== 'Escape' || e.defaultPrevented || !els || !office?.classList.contains('iba-hud') || office.hidden) return;
      if (document.body.classList.contains('iba-off-jobup') ||
          document.querySelector('dialog[open],#iba-dir-dim:not([hidden])') ||
          office.querySelector('.iba-off-pop:not([hidden])')) return;
      if (els.ring.classList.contains('open')) ring(false);
      else if (els.me.querySelector('.addmenu')) addMenu(false);
      else if (!els.drawer.hidden) toggleDrawer(false);
      else if (['tasks', 'log', 'settings'].includes(panel)) setPanel('');
      else return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    document.addEventListener('pointerdown', (e) => { if (els?.me?.querySelector('.addmenu') && !e.target.closest?.('.hud-me .addmenu,.hud-me .thought')) addMenu(false); }, true);
    document.addEventListener('pointerdown', (e) => { if (els && !els.more.hidden && !e.target.closest?.('.hud-more,.hud-ctl')) toggleMore(false); if (els && !els.drawer.hidden && !e.target.closest?.('.hud-drawer,.hud-slide')) toggleDrawer(false); }, true);
  }
  r.append(els.map, els.tools, els.toasts, els.act, els.panel, els.me, els.ctl, els.more, els.slide, els.drawer);
  const tod = r.querySelector('.iba-real-tod'); if (tod && tod.parentNode !== els.ctl) els.ctl.appendChild(tod);
  r.classList.add('iba-hud');
  watchFeed(); paintTools(); paintSeg(); paintMe();
  setPanel('');
}
function unmount() {
  const r = root(); if (!r || !r.classList.contains('iba-hud')) return;
  clearInterval(teamTimer); teamTimer = 0;
  const tod = els?.ctl?.querySelector('.iba-real-tod'), host = r.querySelector('.iba-real-host'); if (tod && host) host.appendChild(tod);
  r.querySelectorAll('.iba-hud-hide').forEach((b) => b.classList.remove('iba-hud-hide'));
  ['hud-p-tasks', 'hud-p-log', 'hud-p-settings', 'iba-hud', 'iba-real-tuck', 'hud-drawer-on', 'hud-ring'].forEach((c) => r.classList.remove(c));
  const sp = r.querySelector('.iba-off-side'); if (sp) sp.inert = false;
  if (els) [els.map, els.tools, els.toasts, els.act, els.panel, els.me, els.ctl, els.more, els.slide, els.drawer].forEach((e) => e.remove());
  r.querySelector('.iba-off-side > .hud-side-h')?.remove();
  feedObs?.disconnect(); feedObs = null;
  panel = '';
}
function fits(r) {
  return !!r && !r.hidden && r.classList.contains('iba-real') && !!r.querySelector('.iba-real-zoom') && !r.querySelector('.iba-real-touch')
    && window.innerWidth >= 900 && wanted() && !!A();
}
function tick(now) {
  const r = root();
  if (r) { // p461: the welcome shows each time the office opens (PC, new menu on)
    if (r.hidden) { if (!wasHidden) welcomeDrop(); wasHidden = true; }
    else { if (wasHidden && window.innerWidth >= 900 && wanted() && !r.querySelector('.iba-real-touch')) welcomeShow(); wasHidden = false; welcomeTick(r); }
  }
  if (r && !r.hidden) {
    const on = r.classList.contains('iba-hud');
    if (fits(r)) { if (!on) mount(); else { if (!els.tools.isConnected) mount(); drawMap(now); if (!tick.slow || now - tick.slow > 1000) { tick.slow = now; watchFeed(); paintTools(); paintSeg(); paintMe(); } } }
    else if (on) unmount();
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
// p511: Direct approval count changed -> repaint the bubbles above your head
['iba-direct-count', 'iba-hr-count', 'iba-dna-count', 'iba:skill-access'].forEach((ev) => window.addEventListener(ev, () => { try { if (els && els.thought) { delete els.thought.dataset.k; paintMe(); } } catch (_) {} }));
window.ibaOfficeHud = { on: () => { try { localStorage.setItem(KEY, 'on'); } catch (_) {} }, off: () => { try { localStorage.setItem(KEY, 'off'); } catch (_) {} unmount(); }, panel: (k) => setPanel(k), addWin: () => openAddWin() };
})();
