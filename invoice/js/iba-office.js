/* ==========================================================================
   js/iba-office.js — 18.0.0 patch 150 (3D visual refinement; business/bot logic retained)
   A 3D (isometric) office that shows the REAL invoice system as rooms.
   SUPER ADMIN ONLY until martin announces it: the "Office" menu button is
   added by a small boot in index.html, and this file is only downloaded when
   the Super Admin clicks it. Nothing here runs for anyone else.

   - Rooms: Reception, Scan desk, Sorting, Logistics, your office, CEO, COO,
     Report room, Accounts, Meeting room, Break room, Pantry, Toilet.
   - Each cabinet holds the real records for that step (counted from the
     saved invoice copy window.ibaInvoiceEntriesLoad(): only changed POs are
     downloaded, never the full tree). Click a cabinet = the list; a row's
     "Open" button goes to Invoice Records with that PO searched.
   - People in the rooms come from the user list. The red number over a
     person = open invoices with Attention on that person. Click = the list.
   - Printer (Report room) = the real print basket.
   - Bots (Rina, Sami, Rafi, Ana) walk to their cabinet and say the count,
     then take breaks (pantry, toilet, sofa with the news) when idle.
   - Setup (gear): put people in rooms and pick their colours. Saved in
     system_settings/office_v1 (tiny node).
   - Starts zoomed on your own office (or the whole office: "Whole office"
     remembers it, localStorage iba-office-start-v1). +/- and mouse wheel zoom.
   - Patch 137: Rina collects Reception entries into Under Review, your desk tray sorts
     them (For SRV / Report), Sami sends them. Nothing leaves your desk without Done.
   - When closed, the drawing and timers stop completely.
   ========================================================================== */
(function () {
'use strict';
if (window.ibaOffice && window.ibaOffice.ready) return;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// ---------- page ----------
const root = document.createElement('div');
root.id = 'iba-office'; root.hidden = true;
root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'IBA Office');
root.innerHTML = `
<div class="iba-off-top">
   <div class="iba-off-title"><b>IBA</b> OFFICE</div>
  <div class="iba-off-ctrl">
    <button type="button" data-act="zin" title="Zoom in" aria-label="Zoom in">+</button>
    <button type="button" data-act="zout" title="Zoom out" aria-label="Zoom out">&minus;</button>
    <button type="button" data-act="me">My office</button>
    <button type="button" data-act="all">Whole office</button>
   <button type="button" data-act="theme" class="iba-off-theme" hidden title="Pixel office is switched off for now">Clean · Walnut</button>
    <button type="button" data-act="mydesk" class="iba-off-mydesk" title="Everything under your name: approve, SRV Done, transfers">My Desk</button>
    <button type="button" data-act="iris" class="iba-off-iris" title="Open IRIS on top of the office">IRIS</button>
    <button type="button" data-act="refresh" title="Read the latest changes">Refresh</button>
    <button type="button" data-act="setup" title="Put people in rooms">Setup</button>
    <button type="button" data-act="close" class="iba-off-x">Close</button>
  </div>
</div>
<div class="iba-off-body">
  <div class="iba-off-stagewrap">
    <div class="iba-off-stage"><canvas aria-label="Legacy fallback office map"></canvas><div class="iba-off-3d-host" aria-label="Interactive three-dimensional office"></div><div class="iba-off-load">Opening the cabinets…</div></div>
    <form class="iba-off-cmd" autocomplete="off">
      <label for="iba-off-in">COMMAND</label>
      <input id="iba-off-in" placeholder="call Rina  ·  PO 12345  ·  TRF 458  ·  find site 175  ·  or ask IRIS anything">
      <button type="button" class="iba-off-cmdlist" title="My commands (F2)">☰ Commands <kbd>F2</kbd></button>
      <button type="submit">Send</button>
    </form>
  </div>
  <aside class="iba-off-side">
    <section class="iba-off-bt">
    <header class="iba-off-panel-profile">
      <div class="iba-off-profile-slot"></div>
      <div class="iba-off-profile-actions">
        <button type="button" class="iba-off-sm" data-act="mydesk">My Desk</button>
        <button type="button" class="iba-off-icon iba-off-myroom" data-act="myroom" aria-label="Go to my office" title="My office: view from behind your desk"><i class="fa-solid fa-door-open" aria-hidden="true"></i></button>
        <button type="button" class="iba-off-icon iba-off-away" data-act="away" aria-label="Character actions" title="Character actions"><i class="fa-solid fa-person-running" aria-hidden="true"></i></button>
        <button type="button" class="iba-off-icon iba-off-settings-toggle" aria-label="Office settings" title="Office settings" aria-expanded="false" aria-controls="iba-off-profile-settings"><i class="fa-solid fa-gear" aria-hidden="true"></i></button>
        <button type="button" class="iba-off-icon iba-off-panel-close" data-act="close" aria-label="Close Office" title="Close Office"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
      </div>
    </header>
    <div class="iba-off-settings" id="iba-off-profile-settings" hidden>
      <div class="iba-off-settings-actions">
        <button type="button" data-office-control="me">My office</button>
        <button type="button" data-office-control="mydesk">My Desk</button>
        <button type="button" data-office-control="all">Whole office</button>
        <button type="button" data-office-control="iris">IRIS</button>
        <button type="button" data-office-control="refresh">Refresh</button>
        <button type="button" data-office-control="build">Build</button>
        <button type="button" data-office-control="setup">Setup</button>
        <label class="iba-off-quality">Graphics
          <select data-office-quality aria-label="Graphics quality">
            <option value="performance">Performance</option>
            <option value="high">High</option>
          </select>
        </label>
        <label class="iba-off-quality">View
          <select data-office-view aria-label="Office view">
            <option value="realistic">Realistic</option>
            <option value="loft">Loft (new)</option>
          </select>
        </label>
      </div>
    </div>
    <nav class="iba-off-bt-tabs" aria-label="Office panel"><button type="button" class="on" data-bt-tab="tasks">Pipeline</button><button type="button" data-bt-tab="bots">Bots</button><button type="button" data-bt-tab="me">Prints</button></nav>
    <div class="iba-off-bt-body"></div></section>
    <details class="iba-off-cabs"><summary>In the cabinets</summary><div class="iba-off-sum"></div></details>
    <section><h3>Office log</h3><ul class="iba-off-feed"></ul></section>
  </aside>
</div>
<div class="iba-off-pop" hidden><div class="iba-off-box" role="dialog" aria-modal="true"><button type="button" class="iba-off-popx">Close</button><button type="button" class="iba-off-popback" hidden aria-label="Back to the previous list">← Back</button><h3></h3><p></p><div class="iba-off-popb"></div></div></div>`;
document.body.appendChild(root);
const Q = (s) => root.querySelector(s);
const officeSettings = Q('.iba-off-settings');
const settingsToggle = Q('.iba-off-settings-toggle');
function setOfficeSettingsOpen(open) {
  officeSettings.hidden = !open;
  settingsToggle.setAttribute('aria-expanded', String(open));
  if (open) refreshOfficeSettings();
}
settingsToggle.addEventListener('click', () => setOfficeSettingsOpen(officeSettings.hidden));
officeSettings.addEventListener('click', (event) => {
  const action = event.target.closest('[data-office-control]')?.dataset.officeControl;
  if (!action || root.hidden || (!isSuperNow() && !['me', 'looks', 'close'].includes(action))) return;
  if (action === 'build' && root.classList.contains('iba-real')) {
    if (window.ibaHomeBuild?.open(true) || window.ibaOfficeReal?.api()?.openRealBuild()) setOfficeSettingsOpen(false);
    else log('Realistic Build is not ready yet.');
    return;
  }
  const control = action === 'build' ? Q('.iba-off-ctrl .iba-off-build')
    : action === 'looks' ? Q('.iba-off-ctrl .iba-off-looks') : Q('.iba-off-ctrl [data-act="' + action + '"]');
  if (control) { setOfficeSettingsOpen(false); control.click(); }
});
function refreshOfficeSettings() {
  const graphics = window.ibaOfficeReal;
  const quality = Q('[data-office-quality]');
  const mode = graphics?.quality?.();
  const view = Q('[data-office-view]');
  const activeView = graphics?.view?.();
  view.disabled = !activeView;
  if (activeView) view.value = activeView;
  quality.disabled = !mode;
  if (mode) quality.value = mode;
  Q('[data-office-control="build"]').disabled = root.classList.contains('iba-real')
    ? !graphics?.api()?.openRealBuild : !Q('.iba-off-ctrl .iba-off-build');
}
Q('[data-office-quality]').addEventListener('change', (event) => {
  if (isSuperNow() && !root.hidden) window.ibaOfficeReal?.setQuality(event.target.value);
});
Q('[data-office-view]').addEventListener('change', (event) => {
  if (!isSuperNow() || root.hidden) return;
  const graphics = window.ibaOfficeReal;
  if (!graphics) return;
  if (graphics.setView) graphics.setView(event.target.value === 'loft' ? 'loft' : 'realistic'); // p276: Classic removed, Loft (new) added
  else graphics.on();
  setOfficeSettingsOpen(false);
});
let GUEST = false, myWork = null, mwAt = 0, mwQ = '', mwCab = null, mwBusy = false;
let mwShown = [], guestLogged = false; // p172 guest office (see openGuest)
let officeTheme = 'clean'; // p159 (martin): Pixel office switched off for now, Clean · Walnut only
root.dataset.theme = officeTheme;
function setOfficeTheme(theme) {
  officeTheme = 'clean'; root.dataset.theme = officeTheme;
  const b = Q('.iba-off-theme'); if (b) b.textContent = officeTheme === 'pixel' ? 'Pixel · Crimson noir' : 'Clean · Walnut';
  try { localStorage.setItem('iba-office-theme-v1', officeTheme); } catch (_) {}
}
setOfficeTheme(officeTheme);
// Generated art atlases: shared across both themes so layout, staff and bots stay identical.
const ART={architecture:null,furniture:null,human:null,bot:null};
function loadOfficeAtlas(key,file){const a=new Image();a.onload=()=>{ART[key]=a;if(staticDone){sc.clearRect(0,0,CW,CH);drawStatic(sc);}};a.onerror=()=>console.warn('Office art atlas unavailable:',file);a.src='design/ai-office/'+file;}
function drawAtlasCell(c,a,col,row,x,y,w,h){if(!a||!a.complete||!a.naturalWidth)return false;const cw=a.naturalWidth/4,ch=a.naturalHeight/4,px=cw*.035,py=ch*.035;c.drawImage(a,col*cw+px,row*ch+py,cw-px*2,ch-py*2,x,y,w,h);return true;}
const GW=42,GH=34,TW=60,TH=30,WALL=118,PART=44;
const OX=GH*TW/2+30,OY=WALL+60;
const CW=(GW+GH)*TW/2+60,CH=(GW+GH)*TH/2+WALL+90;
const cv=Q('canvas'),vctx=cv.getContext('2d');const scene=document.createElement('canvas'),ctx=scene.getContext('2d');
// Patch 148 draws the live Office with WebGL geometry; the generated sprite atlases
// remain in design/ai-office/ as approved art references and are not downloaded here.
const DPR=Math.min(2,window.devicePixelRatio||1);
cv.width=CW*DPR;cv.height=CH*DPR;scene.width=CW*DPR;scene.height=CH*DPR;ctx.scale(DPR,DPR);
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const iso=(x,y,z=0)=>[OX+(x-y)*TW/2,OY+(x+y)*TH/2-z];
function poly(c,pts,fill,stroke){c.beginPath();pts.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.closePath();if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.stroke();}}
function shade(hex,k){let r,g,b;const m=/^rgb\((\d+),(\d+),(\d+)\)/.exec(hex);if(m){r=+m[1];g=+m[2];b=+m[3];}else{const n=parseInt(hex.slice(1),16);r=n>>16;g=n>>8&255;b=n&255;}const f=v=>Math.max(0,Math.min(255,Math.round(k<0?v*(1+k):v+(255-v)*k)));return `rgb(${f(r)},${f(g)},${f(b)})`;}
// box: x,y tile origin, w,d size, h height, z base; col base color
function box(c,x,y,w,d,h,col,z=0,opts={}){
  const A=iso(x,y,z+h),B=iso(x+w,y,z+h),C=iso(x+w,y+d,z+h),D=iso(x,y+d,z+h);
  const Cb=iso(x+w,y+d,z),Db=iso(x,y+d,z),Bb=iso(x+w,y,z);
  const a=opts.alpha==null?1:opts.alpha;c.globalAlpha=a;
  poly(c,[D,C,Cb,Db],opts.left||shade(col,-.22));
  poly(c,[B,C,Cb,Bb],opts.right||shade(col,-.38));
  poly(c,[A,B,C,D],opts.top||col);
  if(opts.edge){c.strokeStyle=opts.edge;c.lineWidth=1;c.beginPath();c.moveTo(D[0],D[1]);c.lineTo(C[0],C[1]);c.lineTo(B[0],B[1]);c.stroke();}
  c.globalAlpha=1;}
function shadowAt(c,x,y,rx,ry,a=.28){const p=iso(x,y);c.fillStyle=`rgba(0,0,0,${a})`;c.beginPath();c.ellipse(p[0],p[1],rx,ry,0,0,Math.PI*2);c.fill();}
// ---------- map ----------
// 18.0.0 patch 178 (martin, his approved architect floor plan): the building is a RECTANGLE 42 x 34 m, entrance in the
// middle of the south wall (Reception). North row = the managers + Boardroom, then a corridor, an inner row (Meeting
// room 2, Bot room, IT, Logistics, Archive) facing the hall with the info desk in the middle; Accounts / Spare room / HR
// on the west, Site / Warehouse / Procurement on the east; IRWIN, Lounge, Reception, Pantry and the toilets on the south.
// Walls (martin picked "Clear fronts, solid side walls"): between two rooms = solid when either room is private or
// solid, else glass; a wall facing a corridor = clear glass, private rooms get a frosted band at eye level (g 3).
const OCT = 0; // p178: no cut corners any more (kept so Build mode / the 3D view keep working)
function inOct(x, y) { return x >= 0 && y >= 0 && x < GW && y < GH; }
const ROOMS=[
  {id:'plaza',name:'',x:0,y:0,w:42,h:34,floor:'#243047',kind:'tile'},
  {id:'md',name:'Managing Director',x:0,y:0,w:8,h:8,floor:'#5A4632',kind:'carpet',wall:'frost'},
  {id:'coo',name:'COO office',x:8,y:0,w:6,h:8,floor:'#3E4A5E',kind:'carpet',wall:'frost'},
  {id:'pd',name:'Project Director',x:14,y:0,w:6,h:8,floor:'#4E3E5A',kind:'carpet',wall:'frost'},
  {id:'meet',name:'Boardroom',x:20,y:0,w:10,h:8,floor:'#B98A58',kind:'wood',wall:'glass'},
  {id:'spA',name:'MEP Manager',x:30,y:0,w:6,h:8,floor:'#4A4F5E',kind:'carpet',wall:'frost'},
  {id:'fin',name:'Finance Manager',x:36,y:0,w:6,h:8,floor:'#3E5A4E',kind:'carpet',wall:'frost'},
  {id:'meet2',name:'Meeting room 2',x:10,y:10,w:5,h:6,floor:'#B98A58',kind:'wood',wall:'glass'},
  {id:'bot',name:'Bot room',x:15,y:10,w:4,h:6,floor:'#33465C',kind:'carpet',wall:'glass'},
  {id:'it',name:'IT room',x:19,y:10,w:4,h:6,floor:'#2A3240',kind:'tile',wall:'solid'},
  {id:'log',name:'Logistics',x:23,y:10,w:4,h:6,floor:'#4B5D7A',kind:'carpet',wall:'glass'},
  {id:'archive',name:'Archive',x:27,y:10,w:5,h:6,floor:'#B7BEC6',kind:'tile',wall:'solid'},
  {id:'acc',name:'Accounts',x:0,y:10,w:8,h:6,floor:'#C9935A',kind:'wood',wall:'glass'},
  {id:'spB',name:'Architect & Designer',x:0,y:16,w:8,h:3,floor:'#4A4F5E',kind:'carpet',wall:'glass'},
  {id:'hrd',name:'HR',x:0,y:19,w:8,h:5,floor:'#4E5A6E',kind:'carpet',wall:'frost'},
  {id:'site',name:'Site room',depts:['Site DC','QS · Head Draftsman'],x:34,y:10,w:8,h:7,floor:'#A9824F',kind:'wood',wall:'glass'},
  {id:'wh',name:'Warehouse',x:34,y:17,w:8,h:3,floor:'#B7BEC6',kind:'tile',wall:'solid'},
  {id:'hr',name:'Procurement',x:34,y:20,w:8,h:4,floor:'#5A4E3E',kind:'carpet',wall:'glass'},
  {id:'me',name:'IRWIN',x:0,y:26,w:4,h:8,floor:'#2E4C6E',kind:'carpet',wall:'frost'},
  {id:'qs',name:'QS',x:4,y:26,w:5,h:8,floor:'#4A4F5E',kind:'carpet',wall:'glass'}, // p469 (martin): QS room (Senior QS + 4)
  {id:'break',name:'Lounge',x:9,y:26,w:7,h:8,floor:'#7A5A86',kind:'wood',wall:'glass'},
  {id:'rec',name:'Reception',x:16,y:26,w:10,h:8,floor:'#2F6468',kind:'tile',wall:'glass'},
  {id:'pantry',name:'Pantry',x:26,y:26,w:8,h:8,floor:'#E9E2D2',kind:'wood',wall:'glass'},
  {id:'wc',name:'Men',x:34,y:26,w:3,h:8,floor:'#DCE7EE',kind:'tile',wall:'solid'},
  {id:'wcl',name:'Toilets',x:37,y:26,w:2,h:6,floor:'#DCE7EE',kind:'tile',wall:'solid'},
  {id:'wca',name:'Accessible',x:37,y:32,w:2,h:2,floor:'#DCE7EE',kind:'tile',wall:'solid'},
  {id:'wcw',name:'Women',x:39,y:26,w:3,h:8,floor:'#DCE7EE',kind:'tile',wall:'solid'},
];
// doors per room side: cells along that side that stay open (private offices 1 cell, team rooms 2+)
const ROOM_DOORS={
  md:{S:[7]}, coo:{S:[13]}, pd:{S:[14]}, meet:{S:[28,29]}, spA:{S:[30]}, fin:{S:[36]},
  meet2:{S:[13,14]}, bot:{S:[17,18]}, it:{S:[22]}, log:{S:[23,24]}, archive:{S:[30,31]},
  acc:{E:[14,15]}, spB:{E:[18]}, hrd:{E:[19,20]},
  site:{W:[10,11]}, wh:{W:[19]}, hr:{W:[20,21]},
  me:{N:[3]}, qs:{N:[6,7]}, break:{N:[10,11,12,13,14]}, rec:{N:[20,21,22]}, pantry:{N:[27,28,29]},
  wcl:{N:[37,38]}, wc:{E:[27]}, wcw:{W:[27]}, wca:{N:[37]},
};
// Walls between rooms (shared sides once; the outside wall is drawn by the 3D view). g: 1 = solid, 2 = clear glass,
// 3 = glass with a frosted band at eye level (private room facing a corridor).
const WALLS=(()=>{const edges=new Map();
  const put=(k,line,c,open,kind,g)=>{const key=k+'|'+line+'|'+c;const e=edges.get(key)||{k,line,c,open:false,kinds:[]};e.open=e.open||!!open;if(kind)e.kinds.push(kind);if(g)e.g=g;edges.set(key,e);};
  ROOMS.forEach((r)=>{if(r.id==='plaza')return;const d=ROOM_DOORS[r.id]||{},kd=r.wall||'solid';
    for(let x=r.x;x<r.x+r.w;x++){if(r.y>0)put('h',r.y,x,(d.N||[]).includes(x),kd);if(r.y+r.h<GH)put('h',r.y+r.h,x,(d.S||[]).includes(x),kd);}
    for(let y=r.y;y<r.y+r.h;y++){if(r.x>0)put('v',r.x,y,(d.W||[]).includes(y),kd);if(r.x+r.w<GW)put('v',r.x+r.w,y,(d.E||[]).includes(y),kd);}});
  for(let y=0;y<2;y++)put('v',6,y,false,null,1);for(let x=6;x<8;x++)put('h',2,x,x===7,null,1); // compact MD WC, door toward the office entrance
  edges.forEach((e)=>{if(e.g)return;const ks=e.kinds;e.g=ks.length>1?(ks.some((q)=>q!=='glass')?1:2):(ks[0]==='glass'?2:ks[0]==='frost'?3:1);});
  const lines=new Map();edges.forEach((e)=>{const key=e.k+'|'+e.line+'|'+e.g;if(!lines.has(key))lines.set(key,[]);lines.get(key).push(e);});
  const out=[];lines.forEach((list)=>{list.sort((a,b)=>a.c-b.c);let run=null;list.forEach((e)=>{if(run&&e.c===run.end){run.end++;if(e.open)run.doors.push(e.c);}else{if(run)out.push(run);run={k:e.k,line:e.line,g:e.g,start:e.c,end:e.c+1,doors:e.open?[e.c]:[]};}});if(run)out.push(run);});
  return out.map((r)=>r.k==='v'?[r.line,r.start,r.line,r.end,r.g,r.doors]:[r.start,r.line,r.end,r.line,r.g,r.doors]);})();
const blockedEdge=new Set();
function edgeKey(a,b){return a<b?a+'|'+b:b+'|'+a;}
const tk=(x,y)=>x+','+y;
WALLS.forEach(([x1,y1,x2,y2,g,doors])=>{
  if(x1===x2){for(let y=y1;y<y2;y++){if(doors.includes(y))continue;blockedEdge.add(edgeKey(tk(x1-1,y),tk(x1,y)));}}
  else{for(let x=x1;x<x2;x++){if(doors.includes(x))continue;blockedEdge.add(edgeKey(tk(x,y1-1),tk(x,y1)));}}
});
const blocked=new Set();
for(let x=0;x<GW;x++)for(let y=0;y<GH;y++)if(!inOct(x,y))blocked.add(tk(x,y));
const FURN=[];
function F(o){FURN.push(o);if(o.block!==false)for(let i=0;i<Math.max(1,Math.round(o.w));i++)for(let j=0;j<Math.max(1,Math.round(o.d));j++)blocked.add(tk(Math.floor(o.x)+i,Math.floor(o.y)+j));}
// p162 (martin): no plant in front of a door or its name plaque.
const DOOR_CELLS=(()=>{const out=[];ROOMS.forEach((r)=>{const d=ROOM_DOORS[r.id];if(!d)return;
  (d.N||[]).forEach((x)=>out.push({h:1,line:r.y,c:x}));(d.S||[]).forEach((x)=>out.push({h:1,line:r.y+r.h,c:x}));
  (d.W||[]).forEach((y)=>out.push({h:0,line:r.x,c:y}));(d.E||[]).forEach((y)=>out.push({h:0,line:r.x+r.w,c:y}));});return out;})();
function nearDoor(x,y){return DOOR_CELLS.some((e)=>e.h?(Math.abs(x-e.c)<=3&&y>=e.line-2&&y<=e.line+1):(Math.abs(y-e.c)<=3&&x>=e.line-2&&x<=e.line+1));}
const PLANT=(x,y)=>{if(nearDoor(x,y))return;F({x,y,w:1,d:1,h:26,col:'#3E8E4A',t:'plant'});};
const CAB=(x,y,face,t)=>F({x,y,w:1,d:1,h:56,col:'#7A5232',t:t||'cabinet',face});
const RUG=(x,y,w,d)=>F({x,y,w,d,h:1,col:'#3C4A66',t:'rug',block:false});
const BOOKS=(x,y,w,d,face)=>F({x,y,w,d,h:62,col:'#6B4A2E',t:'books',face});
 // Managing Director (north-west corner): desk facing his door, two visitor chairs, sofa + table, books, his cabinet,
 // and his private toilet in the window corner (toilet + sink behind a solid wall).
F({x:1,y:2,w:3,d:1,h:24,col:'#7A4A2A',t:'exec'});BOOKS(3,0,1,1,'S');CAB(4,0,'S');
RUG(0,4,3,4);F({x:0,y:5,w:1,d:3,h:16,col:'#7152A3',t:'sofa',face:'E'});F({x:1,y:6,w:1,d:1,h:12,col:'#E9E2D2',t:'table'});PLANT(3,7);
F({x:6,y:0,w:1,d:1,h:26,col:'#E6EAEE',t:'sink',face:'S'});F({x:7,y:0,w:1,d:1,h:22,col:'#F4F6F8',t:'toilet',face:'S'});F({x:6,y:0,w:2,d:2,h:1,col:'#DCE7EE',t:'tilefloor',block:false});
 // COO, Project Director, MEP Manager, Finance Manager: the same private office (desk facing the door, two visitor
 // chairs, cabinet, books, plants).
[['coo',8],['pd',14],['spA',30],['fin',36]].forEach(([id,X])=>{F({x:X+2,y:3,w:3,d:1,h:24,col:'#8A5A35',t:'exec'});CAB(X+5,0,'S');BOOKS(X,0,1,2,'E');PLANT(X,6);PLANT(X+5,6);});
 // Boardroom: one long table for 16, a screen on the back wall, plants in the corners.
F({x:22,y:3,w:6,d:2,h:14,col:'#8A5A35',t:'table'});F({x:24,y:0,w:2,d:1,h:40,col:'#2D3550',t:'tv',face:'S'});PLANT(20,0);PLANT(29,0);PLANT(20,7);
 // Meeting room 2: a table for 10 and a screen.
F({x:11,y:12,w:3,d:2,h:14,col:'#8A5A35',t:'table'});F({x:11,y:10,w:2,d:1,h:40,col:'#2D3550',t:'tv',face:'S',block:false});
 // Bot room: the three bots in a pod; Sami's cubby on the wall.
CAB(18,10,'S','cubby');
 // IT room: two server racks.
F({x:19,y:10,w:1,d:4,h:64,col:'#2A2F3A',t:'server'});F({x:21,y:10,w:1,d:4,h:64,col:'#2A2F3A',t:'server'});
 // Logistics: one pod of four, a low cabinet on the wall.
F({x:26,y:10,w:1,d:2,h:30,col:'#6B4A2E',t:'lowcab',face:'W'});PLANT(26,13);
 // Archive: rows of cabinets.
[27,28,29,30,31].forEach((x)=>CAB(x,10,'S'));[27,28].forEach((x)=>CAB(x,13,'S'));BOOKS(31,12,1,2,'W');
 // Accounts: a pod of six, the cabinets on the west wall (incl. the reports shelf).
[10,11,12,13,14].forEach((y)=>CAB(0,y,'E'));BOOKS(0,15,1,1,'E');PLANT(7,10);
 // Spare room: empty for now (martin will decide later).
PLANT(0,16);
 // HR: a pod of four, cabinets on the wall.
CAB(0,19,'E');CAB(0,20,'E');PLANT(0,23);
 // Site room: Site DC (two pods of four), QS (pod of four) + the head draftsman; cabinets on the east wall.
[10,11,12].forEach((y)=>CAB(41,y,'W'));PLANT(41,16);
 // Warehouse: racks + boxes.
F({x:41,y:17,w:1,d:3,h:64,col:'#5A6470',t:'rack'});F({x:35,y:17,w:1,d:1,h:20,col:'#B08A5A',t:'boxes'});
 // Procurement: the team pod + the Procurement Lead's desk by the window.
F({x:39,y:21,w:1,d:3,h:24,col:'#8A5A35',t:'exec'});CAB(41,21,'W');PLANT(41,23);
 // IRWIN (south-west corner, a full rectangle to the window corner): desk facing the door side, two visitor chairs,
 // printer (Ready to Print), cabinet, books, rug.
RUG(1,28,3,5);F({x:2,y:29,w:1,d:3,h:24,col:'#7A4A2A',t:'exec'});CAB(0,27,'E');BOOKS(0,32,1,2,'E');F({x:3,y:33,w:1,d:1,h:30,col:'#2D3550',t:'printer',face:'N'});
 // Lounge: a U of sofas round a coffee table open to the TV, two single chairs, plants.
RUG(10,27,5,6);F({x:10,y:29,w:1,d:3,h:16,col:'#7C5CB0',t:'sofa',face:'E',block:false});F({x:11,y:28,w:3,d:1,h:16,col:'#7152A3',t:'sofa',face:'S',block:false});F({x:11,y:32,w:3,d:1,h:16,col:'#7152A3',t:'sofa',face:'N',block:false});
F({x:12,y:30,w:1,d:1,h:12,col:'#E9E2D2',t:'table'});F({x:14,y:30,w:1,d:1,h:40,col:'#2D3550',t:'tv',face:'W'});
PLANT(15,33);PLANT(4,33);PLANT(15,30);
// p469: QS room (Senior QS desk at the back, 4 QS desks in a pod) + plan shelf
BOOKS(4,26,2,1,'S');
 // Reception: the front desk facing the entrance, the records shelf, a waiting sofa, the IBA welcome screen.
CAB(16,27,'E','shelf');F({x:24,y:29,w:1,d:3,h:16,col:'#7152A3',t:'sofa',face:'W'});F({x:23,y:30,w:1,d:1,h:12,col:'#E9E2D2',t:'table'});
F({x:25,y:27,w:1,d:2,h:60,col:'#1E2433',t:'adtv',face:'W',block:false});PLANT(19,33);PLANT(23,33);PLANT(25,33);PLANT(16,33);
 // Pantry: kitchen + fridge on the east wall, a high table with stools, water cooler, snacks + drinks.
F({x:33,y:28,w:1,d:4,h:28,col:'#D7D2C6',t:'kitchen',face:'W'});F({x:33,y:32,w:1,d:1,h:56,col:'#EEF2F7',t:'fridge',face:'W'});F({x:29,y:30,w:3,d:1,h:30,col:'#5A4632',t:'bar'});
F({x:27,y:33,w:1,d:1,h:30,col:'#E0E6EC',t:'cooler',face:'N'});F({x:30,y:33,w:1,d:1,h:60,col:'#C8323C',t:'vending',face:'N'});F({x:31,y:33,w:1,d:1,h:60,col:'#2A2F3A',t:'drinks',face:'N'});
 // Toilets: Men (sinks, two urinals, two cubicles), Women (sinks, two cubicles), Accessible (toilet + sink).
F({x:34,y:26,w:2,d:1,h:26,col:'#E6EAEE',t:'sink',face:'S'});F({x:34,y:28,w:1,d:1,h:30,col:'#F4F6F8',t:'urinal',face:'E'});F({x:34,y:29,w:1,d:1,h:30,col:'#F4F6F8',t:'urinal',face:'E'});
F({x:35,y:33,w:1,d:1,h:22,col:'#F4F6F8',t:'toilet',face:'N'});F({x:36,y:33,w:1,d:1,h:22,col:'#F4F6F8',t:'toilet',face:'N'});F({x:36,y:32,w:.12,d:2,h:46,col:'#C9D4DE',t:'stall',block:false});
F({x:40,y:26,w:2,d:1,h:26,col:'#E6EAEE',t:'sink',face:'S'});F({x:40,y:33,w:1,d:1,h:22,col:'#F4F6F8',t:'toilet',face:'N'});F({x:41,y:33,w:1,d:1,h:22,col:'#F4F6F8',t:'toilet',face:'N'});F({x:41,y:32,w:.12,d:2,h:46,col:'#C9D4DE',t:'stall',block:false});
F({x:38,y:33,w:1,d:1,h:22,col:'#F4F6F8',t:'toilet',face:'W'});F({x:38,y:32,w:1,d:1,h:26,col:'#E6EAEE',t:'sink',face:'W'});
 // name plates inside shared rooms [x, y, wall 'h'|'v', text, text on the other side, side]: none in this plan
const PLATES=[];
const FRAME=(x,y,face,k)=>F({x,y,w:1,d:1,h:1,col:'#C9A24A',t:'art',face,k,block:false});
 // The hall: the information desk (IBA robot) in the middle, waiting sofas facing east / west, planters.
F({x:19,y:19,w:4,d:4,h:20,col:'#2D3550',t:'fountain'});
F({x:13,y:19,w:1,d:3,h:16,col:'#7152A3',t:'sofa',face:'E'});F({x:28,y:19,w:1,d:3,h:16,col:'#7152A3',t:'sofa',face:'W'});
[[13,22],[28,22]].forEach(([x,y])=>F({x,y,w:1,d:1,h:12,col:'#E9E2D2',t:'table'}));
[[11,18],[31,18],[11,23],[31,23],[9,24],[33,24]].forEach(([x,y])=>PLANT(x,y));
F({x:33,y:9,w:1,d:1,h:30,col:'#E0E6EC',t:'cooler',face:'W'}); // water dispenser in the north corridor
// ---------- path finding ----------
function walkable(x,y){return x>=0&&y>=0&&x<GW&&y<GH&&!blocked.has(tk(x,y));}
window.ibaOfficeWalkTo = (x, y) => {
  if (root.hidden || !isSuperNow() || !root.classList.contains('iba-real') || !Number.isInteger(x) || !Number.isInteger(y)) return false;
  const model = window.ibaOfficeReal?.api();
  const canWalk = (tx, ty) => walkable(tx, ty) && !model?.blocksRealFurniture(tx + .5 - GW / 2, ty + .5 - GH / 2);
  if (!canWalk(x, y)) return false;
  const me = staff.find((person) => person.me);
  if (!me || me.hidden || me.inside === false || me.path.length) return false;
  let previous = [Math.round(me.x), Math.round(me.y)];
  const path = findPath(previous, [x, y], canWalk);
  if (!path.length) return false;
  for (const step of path) {
    const adjacent = Math.abs(step[0] - previous[0]) + Math.abs(step[1] - previous[1]) === 1;
    if (!adjacent || !canWalk(...step) || blockedEdge.has(edgeKey(tk(...previous), tk(...step)))) return false;
    previous = step;
  }
  me.path = path;
  return true;
};
function findPath(from,to,canWalk=walkable){const s=tk(from[0],from[1]),g=tk(to[0],to[1]);if(s===g)return [];
  const q=[from],prev=new Map([[s,null]]);
  while(q.length){const [x,y]=q.shift();const k=tk(x,y);if(k===g)break;
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy,nk=tk(nx,ny);
      if(prev.has(nk))continue;if(!canWalk(nx,ny)&&nk!==g)continue;if(blockedEdge.has(edgeKey(k,nk)))continue;prev.set(nk,k);q.push([nx,ny]);}}
  if(!prev.has(g))return [to];const out=[];let k=g;while(k&&k!==s){out.unshift(k.split(',').map(Number));k=prev.get(k);}return out;}
// ---------- static layer ----------
const st=document.createElement('canvas');st.width=CW*DPR;st.height=CH*DPR;const sc=st.getContext('2d');sc.scale(DPR,DPR);
function drawStatic(c){
  // floors
  ROOMS.forEach(r=>{for(let x=r.x;x<r.x+r.w;x++)for(let y=r.y;y<r.y+r.h;y++){
    const p=[iso(x,y),iso(x+1,y),iso(x+1,y+1),iso(x,y+1)];let col=r.floor;
    if(r.kind==='wood'){col=shade(r.floor,((x*7+y*13)%5-2)*.025);}
    if(r.kind==='tile'){col=((x+y)%2)?r.floor:shade(r.floor,-.06);}
    if(r.kind==='carpet'){col=shade(r.floor,((x+y)%2)*.03);}
    const artCol=root.dataset.theme==='pixel'?(r.id==='plaza'?1:r.kind==='wood'?0:r.kind==='tile'?2:3):(r.kind==='wood'?0:r.id==='plaza'||r.kind==='tile'?2:3);
    const center=iso(x+.5,y+.5,0);
    if(!drawAtlasCell(c,ART.architecture,artCol,0,center[0]-TW/2-2,center[1]-TH/2-3,TW+4,TH+6))poly(c,p,col);
    if(r.kind==='wood'){c.strokeStyle='rgba(90,55,25,.18)';c.lineWidth=1;for(let k=1;k<3;k++){const a=iso(x+k/3,y),b=iso(x+k/3,y+1);c.beginPath();c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.stroke();}}
    if(r.kind==='tile'){c.strokeStyle='rgba(0,0,0,.06)';c.stroke();}
  }
  if(r.gold||r.kind==='carpet'){const p=[iso(r.x+.15,r.y+.15),iso(r.x+r.w-.15,r.y+.15),iso(r.x+r.w-.15,r.y+r.h-.15),iso(r.x+.15,r.y+r.h-.15)];c.strokeStyle=r.gold?'rgba(227,201,138,.85)':'rgba(255,255,255,.14)';c.lineWidth=r.gold?2:1.2;c.beginPath();p.forEach((q,i)=>i?c.lineTo(q[0],q[1]):c.moveTo(q[0],q[1]));c.closePath();c.stroke();}
  });
  // back walls
  const wl='#E7DDCB',wr='#D9CDB7';
  poly(c,[iso(0,0,WALL),iso(GW,0,WALL),iso(GW,0),iso(0,0)],wl);
  poly(c,[iso(0,0,WALL),iso(0,GH,WALL),iso(0,GH),iso(0,0)],wr);
  // wall tops
  poly(c,[iso(0,0,WALL),iso(GW,0,WALL),iso(GW,-.25,WALL),iso(-.25,-.25,WALL)],'#F5EFE3');
  poly(c,[iso(0,0,WALL),iso(0,GH,WALL),iso(-.25,GH,WALL),iso(-.25,-.25,WALL)],'#F5EFE3');
  // baseboards
  poly(c,[iso(0,0,8),iso(GW,0,8),iso(GW,0),iso(0,0)],'#8A6A4A');
  poly(c,[iso(0,0,8),iso(0,GH,8),iso(0,GH),iso(0,0)],'#7A5C40');
  // windows on back wall (x along)
  [0.7,7.6,12.4,15.3,20.2,25.2,30.4,33.2,37.6,41.2,43.7].forEach(x=>winX(c,x,1.3));
  [9.6,16.4,25.4,33.2].forEach(y=>winY(c,y,1.6));
  // entrance door on left wall at y=3
  poly(c,[iso(0,2.6,70),iso(0,3.6,70),iso(0,3.6,0),iso(0,2.6,0)],'#7A4E2B');poly(c,[iso(0,2.7,64),iso(0,3.5,64),iso(0,3.5,0),iso(0,2.7,0)],'#9C6636');
  poly(c,[iso(0,3.35,34),iso(0,3.42,34),iso(0,3.42,30),iso(0,3.35,30)],'#E3C98A');
  {const q=iso(1.3,4.2,2);c.save();c.translate(q[0],q[1]);c.fillStyle='rgba(8,13,24,.82)';rr(c,-74,-10,148,20,7);c.fill();c.fillStyle='#7df4ed';c.font='800 9px Inter,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('MAIN ENTRANCE / EXIT',0,0);c.restore();}
  // posters / boards
  posterX(c,3.0,'#2B3A55',null,'IBA');posterX(c,17.2,'#F4F1EA',ctxChart);
  // wall clock drawn dynamically
}
function winX(c,x,w){if(ART.architecture&&ART.architecture.complete){const p=iso(x+w/2,0,0),dw=w*TW+16,dh=142;drawAtlasCell(c,ART.architecture,2,1,p[0]-dw/2,p[1]-dh,dw,dh);return;}const z1=40,z2=96;poly(c,[iso(x,0,z2),iso(x+w,0,z2),iso(x+w,0,z1),iso(x,0,z1)],'#6E4A2A');
  const g=c.createLinearGradient(...iso(x,0,z2),...iso(x,0,z1));g.addColorStop(0,'#8FD3F5');g.addColorStop(1,'#D8F1FC');
  poly(c,[iso(x+.08,0,z2-4),iso(x+w-.08,0,z2-4),iso(x+w-.08,0,z1+4),iso(x+.08,0,z1+4)],g);
  poly(c,[iso(x+w/2-.03,0,z2-4),iso(x+w/2+.03,0,z2-4),iso(x+w/2+.03,0,z1+4),iso(x+w/2-.03,0,z1+4)],'#6E4A2A');
  poly(c,[iso(x+.2,0,z2-10),iso(x+.5,0,z2-10),iso(x+.3,0,z1+14),iso(x+.15,0,z1+14)],'rgba(255,255,255,.45)');}
function winY(c,y,w){const z1=40,z2=96;poly(c,[iso(0,y,z2),iso(0,y+w,z2),iso(0,y+w,z1),iso(0,y,z1)],'#6E4A2A');
  const g=c.createLinearGradient(...iso(0,y,z2),...iso(0,y,z1));g.addColorStop(0,'#7EC4E8');g.addColorStop(1,'#CDEBF8');
  poly(c,[iso(0,y+.08,z2-4),iso(0,y+w-.08,z2-4),iso(0,y+w-.08,z1+4),iso(0,y+.08,z1+4)],g);
  poly(c,[iso(0,y+w/2-.03,z2-4),iso(0,y+w/2+.03,z2-4),iso(0,y+w/2+.03,z1+4),iso(0,y+w/2-.03,z1+4)],'#6E4A2A');}
function ctxChart(c,x){[[.2,14],[.45,22],[.7,18],[.95,30]].forEach(([o,h])=>poly(c,[iso(x+o,0,48+h),iso(x+o+.15,0,48+h),iso(x+o+.15,0,48),iso(x+o,0,48)],'#4FB286'));}
function posterX(c,x,col,fn,label){poly(c,[iso(x,0,90),iso(x+1.3,0,90),iso(x+1.3,0,44),iso(x,0,44)],'#6E4A2A');poly(c,[iso(x+.06,0,87),iso(x+1.24,0,87),iso(x+1.24,0,47),iso(x+.06,0,47)],col);if(fn)fn(c,x);if(label){const p=iso(x+.65,0,67);c.save();c.translate(p[0],p[1]);c.transform(1,.5,0,1,0,0);c.fillStyle='#E3C98A';c.font='800 13px Inter,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(label,0,0);c.restore();}}
// ---------- furniture drawing ----------
function drawFurn(c,o,t){const z=o.z||0;
  const map={desk:[0,0],exec:[1,0],counter:[2,0],table:o.w>=4?[3,0]:[2,2],shelf:[2,1],books:[2,1],cabinet:[2,1],cubby:[3,1],sofa:o.w>=2.5?[0,2]:[1,2],printer:[0,3],kitchen:[1,3],rack:[2,3],plant:[3,3]};
  const sprite=map[o.t];if(sprite&&ART.furniture&&ART.furniture.complete){const p=iso(o.x+o.w/2,o.y+o.d/2,z),dw=Math.max(54,(o.w+o.d)*TW*.58),dh=Math.max(68,(o.h||20)*1.15+(o.w+o.d)*TH*.34);drawAtlasCell(c,ART.furniture,sprite[0],sprite[1],p[0]-dw/2,p[1]-dh+5,dw,dh);return;}
  shadowAt(c,o.x+o.w/2,o.y+o.d/2+.1,o.w*TW*.36,o.d*TH*.5,.16);
  switch(o.t){
    case 'plant':{box(c,o.x+.28,o.y+.28,.44,.44,16,'#B5502B');const p=iso(o.x+.5,o.y+.5,16);const leaf=(dx,dy,r,col)=>{c.fillStyle=col;c.beginPath();c.ellipse(p[0]+dx,p[1]+dy,r,r*.8,0,0,Math.PI*2);c.fill();};
      leaf(0,-14,12,'#2F7A40');leaf(-8,-8,9,'#3E8E4A');leaf(8,-9,9,'#3E8E4A');leaf(0,-24,9,'#4FB286');leaf(-5,-19,6,'#5FC596');break;}
    case 'desk':case 'counter':case 'exec':{box(c,o.x,o.y,o.w,o.d,o.h,o.col,z,{edge:'rgba(255,255,255,.12)'});
      if(o.t!=='counter'||o.pc){monitor(c,o.x+o.w/2-.35,o.y+.15,o.h);}
      if(o.t==='exec'){box(c,o.x+.25,o.y+.35,.6,.45,4,'#3A2E24',o.h);box(c,o.x+o.w-.8,o.y+.4,.5,.35,2,'#F4F1EA',o.h);}
      break;}
    case 'scanner':box(c,o.x,o.y,o.w,o.d,o.h,o.col,z);box(c,o.x+.1,o.y+.1,o.w-.2,.2,2,'#2B3A55',z+o.h);{const p=iso(o.x+o.w-.15,o.y+o.d-.1,z+8);c.fillStyle='#3DDC97';c.beginPath();c.arc(p[0],p[1],2,0,7);c.fill();}break;
    case 'shelf':case 'books':case 'cabinet':{box(c,o.x,o.y,o.w,o.d,o.h,o.col);
      const cols=['#C84B45','#3FD1C1','#E3C98A','#5AA9FF','#A47CF3','#3DDC97'];for(let r=0;r<3;r++)for(let i=0;i<o.w*4;i++){const bx=o.x+.1+i*.22;if(bx>o.x+o.w-.2)break;box(c,bx,o.y+o.d-.05,.16,.05,12,cols[(i+r)%6],12+r*16);}break;}
    case 'cubby':{box(c,o.x,o.y,o.w,o.d,o.h,o.col);break;}
    case 'cooler':box(c,o.x+.25,o.y+.25,.5,.5,22,'#E0E6EC');box(c,o.x+.3,o.y+.3,.4,.4,16,'#9FD8F0',22,{alpha:.85});break;
    case 'sofa':box(c,o.x,o.y,o.w,o.d,o.h,o.col);box(c,o.x,o.y,o.w,.3,o.h+14,shade(o.col,-.1));box(c,o.x,o.y,.25,o.d,o.h+8,shade(o.col,-.05));box(c,o.x+o.w-.25,o.y,.25,o.d,o.h+8,shade(o.col,-.05));break;
    case 'table':box(c,o.x,o.y,o.w,o.d,o.h,o.col,0,{edge:'rgba(255,255,255,.2)'});break;
    case 'tv':box(c,o.x+.1,o.y+.2,.3,.6,o.h,'#1A1C26');poly(c,[iso(o.x+.4,o.y+.15,o.h-2),iso(o.x+.4,o.y+.85,o.h-2),iso(o.x+.4,o.y+.85,12),iso(o.x+.4,o.y+.15,12)],'#2B5A8A');break;
    case 'printer':box(c,o.x+.1,o.y+.1,.8,.8,o.h,o.col);box(c,o.x+.25,o.y+.2,.5,.3,3,'#F4F1EA',o.h);break;
    case 'kitchen':box(c,o.x,o.y,o.w,o.d,o.h,o.col);box(c,o.x,o.y,o.w,o.d,3,'#9AA6B2',o.h);box(c,o.x+1.2,o.y+.2,.6,.5,10,'#3A3F48',o.h+3);break;
    case 'fridge':box(c,o.x+.1,o.y+.1,.8,.8,o.h,o.col,0,{edge:'rgba(0,0,0,.15)'});break;
    case 'stall':box(c,o.x,o.y,o.w,o.d,o.h,o.col,0,{edge:'rgba(0,0,0,.12)'});break;
    case 'bar':box(c,o.x,o.y+.3,o.w,o.d-.3,o.h-4,shade(o.col,-.15));box(c,o.x,o.y,o.w,o.d,4,'#3A2E24',o.h-4,{edge:'rgba(255,255,255,.15)'});[.3,1.4,2.5].forEach((dx)=>box(c,o.x+dx,o.y+.25,.18,.18,7,'#F4F1EA',o.h));break;
    case 'rack':{box(c,o.x,o.y,o.w,o.d,4,o.col);for(let k=1;k<=3;k++)box(c,o.x,o.y,o.w,o.d,3,o.col,k*20);box(c,o.x,o.y,.08,.08,o.h,o.col);box(c,o.x+o.w-.08,o.y,.08,.08,o.h,o.col);box(c,o.x,o.y+o.d-.08,.08,.08,o.h,o.col);box(c,o.x+o.w-.08,o.y+o.d-.08,.08,.08,o.h,o.col);
      const bc=['#B08A5A','#C9A06A','#9C7A4C'];for(let k=0;k<3;k++)for(let j=0;j<o.d;j++)box(c,o.x+.15,o.y+j+.15,.7,.7,14,bc[(j+k)%3],4+k*20,{edge:'rgba(0,0,0,.12)'});break;}
    case 'boxes':box(c,o.x+.1,o.y+.1,.8,.8,12,o.col,0,{edge:'rgba(0,0,0,.15)'});box(c,o.x+.2,o.y+.2,.6,.6,10,shade(o.col,.1),12,{edge:'rgba(0,0,0,.15)'});break;
    case 'sink':box(c,o.x,o.y,o.w,o.d,o.h,o.col);[.25,1.25].forEach((dx)=>{box(c,o.x+dx,o.y+.25,.5,.5,2,'#BFD7E6',o.h);box(c,o.x+dx+.2,o.y+.08,.1,.1,8,'#9AA6B2',o.h);});break;
    case 'urinal':box(c,o.x,o.y+.3,.1,.4,o.h+10,'#D9E1E8');box(c,o.x+.08,o.y+.3,.22,.4,22,o.col,14,{edge:'rgba(0,0,0,.12)'});break;
    case 'toilet':box(c,o.x+.3,o.y+.08,.4,.2,o.h+8,'#E6EAEE');box(c,o.x+.28,o.y+.3,.44,.5,o.h-8,o.col,0,{edge:'rgba(0,0,0,.12)'});{const q=iso(o.x+.5,o.y+.55,o.h-8);c.fillStyle='#BFD7E6';c.beginPath();c.ellipse(q[0],q[1],7,3.5,0,0,7);c.fill();}break;
    default:box(c,o.x,o.y,o.w,o.d,o.h,o.col);
  }}
function monitor(c,x,y,deskH){box(c,x+.3,y+.25,.1,.1,8,'#2A2D36',deskH);box(c,x,y,.7,.12,26,'#1A1C26',deskH+8);
  poly(c,[iso(x+.06,y+.12,deskH+31),iso(x+.64,y+.12,deskH+31),iso(x+.64,y+.12,deskH+12),iso(x+.06,y+.12,deskH+12)],'#2F5D8A');
  poly(c,[iso(x+.1,y+.12,deskH+27),iso(x+.4,y+.12,deskH+27),iso(x+.4,y+.12,deskH+24),iso(x+.1,y+.12,deskH+24)],'rgba(63,209,193,.9)');}
// ---------- partitions (dynamic sort) ----------
const WALLOBJ=[];
WALLS.forEach(([x1,y1,x2,y2,g,doors])=>{
  if(x1===x2){for(let y=y1;y<y2;y++){if(doors.includes(y))continue;WALLOBJ.push({x:x1-.06,y:y,w:.12,d:1,h:PART,g});}}
  else{for(let x=x1;x<x2;x++){if(doors.includes(x))continue;WALLOBJ.push({x:x,y:y1-.06,w:1,d:.12,h:PART,g});}}
});
function drawWall(c,o){if(o.frame){box(c,o.x,o.y,o.w,o.d,o.h,'#6B4A2E',o.z||0);return;}if(o.g){box(c,o.x,o.y,o.w,o.d,o.h,'#BFE3F2',0,{alpha:.35,top:'rgba(230,248,255,.9)'});box(c,o.x,o.y,o.w,o.d,4,'#8AA3B5');box(c,o.x,o.y,o.w,o.d,3,'#8AA3B5',o.h-3);}
  else box(c,o.x,o.y,o.w,o.d,o.h,'#EFE6D4',0,{top:'#FBF7EE'});}
// p162: a walk always ends. A newer walk for the same person ends the older one, and a walk that has not arrived
// in time (blocked path, slow PC, tab in the background) puts them at the spot, so a bot's job never hangs.
function go(p,to){return new Promise(res=>{if(p.res){const old=p.res;p.res=null;try{old();}catch(_){}}if(p.goT){clearTimeout(p.goT);p.goT=0;}
  const path=findPath([Math.round(p.x),Math.round(p.y)],to);if(reduce||!path.length){p.x=to[0];p.y=to[1];p.path=[];return setTimeout(res,reduce?150:0);}
  let done=false;const fin=()=>{if(done)return;done=true;if(p.goT){clearTimeout(p.goT);p.goT=0;}res();};p.path=path;p.res=fin;
  p.goT=setTimeout(()=>{if(done)return;if(p.res===fin){p.x=to[0];p.y=to[1];p.path=[];p.res=null;}fin();},Math.max(12000,path.length*1500));});}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function say(p,txt,ms=2600){p.bubble=txt;p.bubbleT=performance.now()+ms;}
function drawLegacyPerson(c,p,t){if(p.hidden)return;const [sx,sy]=iso(p.x+.5,p.y+.5);const walking=p.path.length>0;
  const bob=walking?Math.abs(Math.sin(t/110))*3:Math.sin(t/700+p.x)*0.8;const s=p.human?1:1;
  c.fillStyle='rgba(0,0,0,.28)';c.beginPath();c.ellipse(sx,sy,13,6,0,0,7);c.fill();
  const st=walking?null:seatAt(p);const seated=!!st;const back=!!(st&&(st.dir==='N'||st.dir==='W'));
  c.save();c.translate(sx,sy-bob+(seated?(st.stool?2:8):0));if(st?(st.dir==='W'||st.dir==='S'?false:st.dir==='E'):p.face<0)c.scale(-1,1);
  // legs
  const lk=walking?Math.sin(t/110)*3:0;c.fillStyle=p.human?'#2A2F3A':'#D7DEE8';
  if(!seated){c.fillRect(-6,-12+Math.max(0,lk),4,12-Math.max(0,lk));c.fillRect(2,-12+Math.max(0,-lk),4,12-Math.max(0,-lk));
  c.fillStyle=p.human?'#1A1C22':shade(p.suit,-.3);c.fillRect(-7,-2,6,3);c.fillRect(1,-2,6,3);}
  // body
  c.fillStyle=p.suit;rr(c,-9,-30,18,20,6);c.fill();
  if(p.human){c.fillStyle='#FFFFFF';c.beginPath();c.moveTo(-3,-30);c.lineTo(3,-30);c.lineTo(0,-24);c.fill();}
  else{c.fillStyle='rgba(255,255,255,.85)';c.beginPath();c.arc(0,-21,3,0,7);c.fill();c.fillStyle=p.hair;c.beginPath();c.arc(0,-21,1.8,0,7);c.fill();}
  // arms
  c.fillStyle=p.suit;const ak=walking?Math.sin(t/110)*4:0;rr(c,-13,-29+ak,5,13,2.5);c.fill();rr(c,8,-29-ak,5,13,2.5);c.fill();
  c.fillStyle=p.human?p.skin:'#EEF2F7';c.beginPath();c.arc(-10.5,-15+ak,2.6,0,7);c.arc(10.5,-15-ak,2.6,0,7);c.fill();
  // head
  const hy=-46;c.fillStyle=p.human?p.skin:'#F1F5FA';c.beginPath();c.ellipse(0,hy,15,14,0,0,7);c.fill();
  if(!p.human){c.fillStyle=p.hair;c.beginPath();c.arc(-15,hy+1,4,0,7);c.arc(15,hy+1,4,0,7);c.fill();}
  // hair
  c.fillStyle=p.hair;
  if(p.human){c.beginPath();c.ellipse(0,hy-6,16,10,0,Math.PI,0);c.fill();c.beginPath();c.moveTo(-15,hy-4);c.lineTo(-11,hy+4);c.lineTo(-6,hy-4);c.lineTo(0,hy+1);c.lineTo(6,hy-5);c.lineTo(12,hy+2);c.lineTo(15,hy-4);c.closePath();c.fill();
    if(p.beard){c.fillStyle=p.hair;c.beginPath();c.ellipse(0,hy+10,9,4,0,0,Math.PI);c.fill();}}
  else if(p.style==='spike'){c.beginPath();c.moveTo(-15,hy-2);for(let i=0;i<=6;i++){const a=Math.PI+i*Math.PI/6;c.lineTo(Math.cos(a)*(i%2?21:15),hy-4+Math.sin(a)*(i%2?20:13));}c.closePath();c.fill();c.beginPath();c.ellipse(0,hy-6,15,8,0,Math.PI,0);c.fill();}
  else if(p.style==='bob'){c.beginPath();c.ellipse(0,hy-4,17,13,0,Math.PI*1.02,Math.PI*-0.02);c.fill();c.fillRect(-17,hy-4,6,14);c.fillRect(11,hy-4,6,14);c.beginPath();c.moveTo(-14,hy-4);c.quadraticCurveTo(0,hy+2,14,hy-4);c.lineTo(14,hy-10);c.lineTo(-14,hy-10);c.fill();}
  else{c.beginPath();c.ellipse(0,hy-5,16,10,0,Math.PI,0);c.fill();c.beginPath();c.ellipse(-17,hy+2,4,9,.3,0,7);c.ellipse(17,hy+2,4,9,-.3,0,7);c.fill();c.beginPath();c.moveTo(-14,hy-4);c.quadraticCurveTo(-4,hy+3,2,hy-6);c.quadraticCurveTo(8,hy+1,14,hy-4);c.lineTo(14,hy-9);c.lineTo(-14,hy-9);c.fill();}
  // antenna for bots
  if(!p.human){c.strokeStyle=p.hair;c.lineWidth=2;c.beginPath();c.moveTo(4,hy-14);c.lineTo(7,hy-22);c.stroke();c.fillStyle=p.hair;c.beginPath();c.arc(7,hy-23,2.6,0,7);c.fill();}
  if(back){c.fillStyle=p.human?p.hair:shade(p.hair,-.1);c.beginPath();c.ellipse(0,hy-1,p.human?15.5:13,p.human?14:11,0,0,7);c.fill();if(p.human){c.fillStyle=p.skin;c.fillRect(-4,hy+11,8,4);}}
  if(!back){
  // eyes (anime)
  const blink=(Math.floor(t/90)+Math.floor(p.home[0]*13))%48===0;
  if(blink){c.strokeStyle='#1B1F2A';c.lineWidth=2;c.beginPath();c.moveTo(-8,hy+3);c.lineTo(-3,hy+3);c.moveTo(3,hy+3);c.lineTo(8,hy+3);c.stroke();}
  else{const eye=(ex)=>{c.fillStyle='#1B1F2A';c.beginPath();c.ellipse(ex,hy+2,3.2,4.6,0,0,7);c.fill();c.fillStyle=p.human?'#5A3A22':p.hair;c.beginPath();c.ellipse(ex,hy+3.5,2.2,2.6,0,0,7);c.fill();c.fillStyle='#FFFFFF';c.beginPath();c.arc(ex-1,hy,1.4,0,7);c.fill();};eye(-5.5);eye(5.5);}
  c.fillStyle='rgba(255,120,140,.35)';c.beginPath();c.ellipse(-9,hy+7,2.6,1.4,0,0,7);c.ellipse(9,hy+7,2.6,1.4,0,0,7);c.fill();
  c.strokeStyle='#7A3B3B';c.lineWidth=1.2;c.beginPath();c.arc(0,hy+7,2.2,.2,Math.PI-.2);c.stroke();
  }
  // carry
  if(p.carry){c.fillStyle='#F7F4EC';c.save();c.rotate(-.12);rr(c,7,-30,12,15,1.5);c.fill();c.fillStyle='#9AA6B2';c.fillRect(9,-26,8,1.2);c.fillRect(9,-22,6,1.2);c.restore();}
  if(p.paper){c.fillStyle='#F7F4EC';rr(c,-11,-34,22,14,1.5);c.fill();c.fillStyle='#9AA6B2';for(let i=0;i<3;i++)c.fillRect(-8,-31+i*3.5,16,1.2);}
  c.restore();
  // name + bubble
  c.font='700 10.5px Inter,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';
  const label=p.me?'You':p.name;const lw=c.measureText(label).width+10;c.fillStyle='rgba(14,17,23,.72)';rr(c,sx-lw/2,sy-bob-80,lw,15,7);c.fill();c.fillStyle=p.human?'#E3C98A':p.hair;c.fillText(label,sx,sy-bob-72.5);
  if(p.bubble&&performance.now()<p.bubbleT){c.font='700 11.5px Inter,sans-serif';const w=Math.min(230,c.measureText(p.bubble).width+16);const bx=sx-w/2,by=sy-bob-112;
    c.fillStyle='#FFFFFF';rr(c,bx,by,w,24,10);c.fill();c.beginPath();c.moveTo(sx-5,by+24);c.lineTo(sx,by+31);c.lineTo(sx+5,by+24);c.fill();c.fillStyle='#1B1F2A';c.fillText(p.bubble,sx,by+12.5,w-10);}
}
function drawPerson(c,p,t){
  if(p.hidden)return;
  const atlas=p.human?ART.human:ART.bot;
  if(!atlas||!atlas.complete||!atlas.naturalWidth){drawLegacyPerson(c,p,t);return;}
  const [sx,sy]=iso(p.x+.5,p.y+.5),walking=p.path.length>0,st=walking?null:seatAt(p),now=performance.now();
  const row=walking?1:(st||p.sit)?2:(p.bubble&&now<p.bubbleT)?3:0;
  let col;
  if(p.human){const h=hash(p.full||p.name);col=p.room==='site'?3:p.beard?1:(h%2?2:0);}
  else{col=Math.max(0,BOTS.findIndex((b)=>b.name===p.name));}
  const w=84,h=100,y=sy-h+5;c.fillStyle='rgba(0,0,0,.22)';c.beginPath();c.ellipse(sx,sy-2,18,7,0,0,Math.PI*2);c.fill();
  c.save();if(p.face<0){c.translate(sx,0);c.scale(-1,1);drawAtlasCell(c,atlas,col,row,-w/2,y,w,h);}else drawAtlasCell(c,atlas,col,row,sx-w/2,y,w,h);c.restore();
  c.font='700 10.5px Inter,system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';
  const label=p.me?'You':p.name,lw=c.measureText(label).width+10;c.fillStyle='rgba(14,17,23,.78)';rr(c,sx-lw/2,sy-105,lw,15,7);c.fill();c.fillStyle=p.human?'#E3C98A':p.hair;c.fillText(label,sx,sy-97.5);
  if(p.bubble&&now<p.bubbleT){c.font='700 11.5px Inter,sans-serif';const bw=Math.min(230,c.measureText(p.bubble).width+16),bx=sx-bw/2,by=sy-137;c.fillStyle='#FFFFFF';rr(c,bx,by,bw,24,10);c.fill();c.beginPath();c.moveTo(sx-5,by+24);c.lineTo(sx,by+31);c.lineTo(sx+5,by+24);c.fill();c.fillStyle='#1B1F2A';c.fillText(p.bubble,sx,by+12.5,bw-10);}
}function rr(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();}
function stackAt(c,x,y,z,k){for(let i=0;i<Math.min(k,7);i++)box(c,x,y,.4,.3,2,'#F7F4EC',z+i*2.4,{edge:'rgba(0,0,0,.08)'});}
function drawClock(c){const p=iso(9.6,0,76);c.save();c.translate(p[0],p[1]);c.transform(1,.5,0,1,0,0);c.fillStyle='#FFFFFF';c.beginPath();c.arc(0,0,13,0,7);c.fill();c.strokeStyle='#6E4A2A';c.lineWidth=2.5;c.stroke();
  const d=new Date(),ha=((d.getHours()%12)+d.getMinutes()/60)/12*Math.PI*2,ma=d.getMinutes()/60*Math.PI*2;c.strokeStyle='#1B1F2A';c.lineWidth=2;c.beginPath();c.moveTo(0,0);c.lineTo(Math.sin(ha)*6,-Math.cos(ha)*6);c.moveTo(0,0);c.lineTo(Math.sin(ma)*9.5,-Math.cos(ma)*9.5);c.stroke();c.restore();}
// ---------- app hooks ----------
function mainDb() { try { return (typeof db !== 'undefined' && db && db.ref) ? db : (window.db || null); } catch (_) { return window.db || null; } }
function meUser() { try { return (typeof currentApprover !== 'undefined' && currentApprover) || window.currentApprover || window.currentUser || null; } catch (_) { return window.currentApprover || null; } }
function meName() { const u = meUser() || {}; return String(u.Name || u.username || 'You').trim(); }
function approvers() {
  let all = {};
  try { all = (typeof window.getApproversDataSafe === 'function' && window.getApproversDataSafe()) || {}; } catch (_) {}
  if (!all || !Object.keys(all).length) { try { all = (typeof allApproverData !== 'undefined' && allApproverData) || {}; } catch (_) {} }
  return Object.keys(all || {}).map((k) => Object.assign({ key: k }, all[k] || {})).filter((a) => a.Name);
}
// vendor + site: same source as Invoice Records (the PO list allPOData), then the invoice's own fields (patch 134)
const okTxt = (v) => { const t = String(v == null ? '' : v).trim(); return t && !/^n\/?a$/i.test(t) ? t : ''; };
function poInfo(po, inv) {
  let p = null; try { p = (typeof allPOData !== 'undefined' && allPOData && allPOData[po]) || null; } catch (_) {}
  const r = inv || {};
  return { vendor: okTxt(p && (p['Supplier Name'] || p['Supplier'])) || okTxt(r.vendorName || r.vendor_name || r.vendor || r.supplierName),
           site: okTxt(p && p['Project ID']) || okTxt(r.site || r.site_name || r.siteName) };
}
// p162 (martin): a PO that is not in POVALUE2.csv yet but is already added in Progress-PO (records) is used right away,
// so Rina does not wait for the next POVALUE2 upload. ONE indexed read for that PO only, never the whole list.
async function poFromFile(po) {
  const key = String(po || '').trim(); const p = key.replace(/[^0-9]/g, ''); if (!p) return null;
  try {
    let val = null; const d = (typeof progressDb !== 'undefined' && progressDb && progressDb.ref) ? progressDb : null;
    if (window.ibaPoFile && typeof window.ibaPoFile.lookup === 'function') val = await window.ibaPoFile.lookup(p);
    else if (d) { let s = await d.ref('records').orderByChild('PO').equalTo(p).once('value'); if (!s.exists()) s = await d.ref('records').orderByChild('PO').equalTo(parseInt(p, 10)).once('value'); val = s.exists() ? s.val() : null; }
    if (!val || typeof val !== 'object') return null;
    const f = (rec, n) => { if (rec[n] != null) return rec[n]; const k = Object.keys(rec).find((x) => x.toLowerCase().replace(/\s/g, '') === n.toLowerCase()); return k ? rec[k] : ''; };
    const ks = Object.keys(val); const k = ks.find((x) => String(f(val[x], 'Status')).toLowerCase() === 'active') || ks[0]; if (!k) return null; const rec = val[k];
    const out = { 'PO': String(f(rec, 'PO') || p), 'ReqNum': String(f(rec, 'ReqNum') || ''), 'Supplier ID': String(f(rec, 'SupplierID') || ''), 'Supplier Name': String(f(rec, 'SupplierName') || ''),
      'Project ID': String(f(rec, 'ProjectID') || ''), 'Amount': f(rec, 'Amount') || 0, 'Status': String(f(rec, 'Status') || ''), __fromPoFile: true };
    try { if (typeof allPOData !== 'undefined') { if (!allPOData) allPOData = {}; allPOData[key] = out; if (p !== key) allPOData[p] = out; } } catch (_) {}
    return out;
  } catch (e) { console.warn('Office: Progress-PO lookup failed', po, e); return null; }
}
async function ensurePOList() {
  try { if (typeof ensureInvoicePOBaseDataFetched === 'function') await ensureInvoicePOBaseDataFetched(false); } catch (e) { console.warn('Office: PO list not loaded', e); }
}
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
// ---------- people ----------
const people = [];
function person(o) { Object.assign(o, { px: o.x, py: o.y, path: [], res: null, carry: false, bubble: '', bubbleT: 0, hidden: false, face: 1, busy: false, sit: false }); people.push(o); return o; }
const BOTS = [
  person({ name: 'Rina', tag: 'Bot 1', role: 'Reception', room: 'rec', hair: '#3FD1C1', suit: '#1E7E75', style: 'twin', x: 18, y: 29, home: [18, 29], dir: 'S', cab: [17, 27] }),
  person({ name: 'Sami', tag: 'Bot 2', role: 'Sorting', room: 'bot', hair: '#E3C98A', suit: '#8A6A2E', style: 'spike', x: 16, y: 11, home: [16, 11], cab: [18, 11] }),
  person({ name: 'Rafi', tag: 'Bot 3', role: 'Printing', room: 'bot', hair: '#5AA9FF', suit: '#2F5F9C', style: 'spike', x: 17, y: 11, home: [17, 11], cab: [1, 15] }),
  person({ name: 'Ana', tag: 'Bot 4', role: 'Accounts', room: 'bot', hair: '#FF7EB6', suit: '#A34676', style: 'bob', x: 16, y: 13, home: [16, 13], dir: 'N', cab: [1, 11] }),
];
// lounge sofa seats [x, y, facing]
const SOFA_SEATS = [[8, 29, 'E'], [8, 30, 'E'], [8, 31, 'E'], [10, 28, 'S'], [11, 28, 'S'], [12, 28, 'S'], [10, 32, 'N'], [11, 32, 'N'], [12, 32, 'N']];
const PANTRY_SEATS = [[29, 29, 'S'], [30, 29, 'S'], [31, 29, 'S'], [29, 31, 'N'], [30, 31, 'N'], [31, 31, 'N']]; // stools round the high table
const SPOT = { myFront: [3, 30], sofa: SOFA_SEATS.map(([x, y]) => [x, y]), pantry: PANTRY_SEATS.map(([x, y]) => [x, y]), wc: [[35, 32], [36, 32]], cooler: [27, 32] };
// the Boardroom: 6 + 6 along the table, 2 at each end
const MEET_SEATS = [[22, 2, 'S'], [23, 2, 'S'], [24, 2, 'S'], [25, 2, 'S'], [26, 2, 'S'], [27, 2, 'S'], [22, 5, 'N'], [23, 5, 'N'], [24, 5, 'N'], [25, 5, 'N'], [26, 5, 'N'], [27, 5, 'N'], [21, 3, 'E'], [21, 4, 'E'], [28, 3, 'W'], [28, 4, 'W']];
// seats [x, y, facing]: facing = where the desk is (S = toward you, N = back to you, W / E = sideways).
// Shared rooms: desks in pods (two rows back to back sharing one desk row, glass dividers between them).
const SEATS = {
  rec: [[17, 29, 'S']], // Hafiz; Rina (bot) has the 2nd chair at the same front desk
  log: [[24, 11, 'S'], [25, 11, 'S'], [24, 13, 'N'], [25, 13, 'N']],
  me: [[1, 30, 'E']], md: [[2, 1, 'S']], spA: [[33, 2, 'S']], fin: [[39, 2, 'S']], coo: [[11, 2, 'S']], pd: [[17, 2, 'S']],
  acc: [[2, 11, 'S'], [3, 11, 'S'], [4, 11, 'S'], [2, 13, 'N'], [3, 13, 'N'], [4, 13, 'N']],
  hr: [[40, 22, 'W'], [36, 21, 'S'], [37, 21, 'S'], [36, 23, 'N'], [37, 23, 'N']], // lead, team of 3, architect
  site: [[36, 11, 'S'], [37, 11, 'S'], [36, 13, 'N'], [37, 13, 'N'], [39, 11, 'S'], [40, 11, 'S'], [39, 13, 'N'], [40, 13, 'N'], [36, 14, 'S'], [37, 14, 'S'], [36, 16, 'N'], [37, 16, 'N'], [40, 15, 'W']], // 8 Site DC, 4 QS, head draftsman
  wh: [[37, 17, 'S'], [38, 17, 'S'], [37, 19, 'N'], [38, 19, 'N']],
  it: [[20, 15, 'N'], [21, 15, 'N']], // p287: IT staff (below the 2 server racks)
  spB: [[2, 17, 'W'], [4, 18, 'N']], // p254: architect + designer (were 0 seats, so they ended up at the Procurement table)
  hrd: [[2, 20, 'S'], [3, 20, 'S'], [2, 22, 'N'], [3, 22, 'N']],
  qs: [[6, 32, 'N'], [5, 28, 'S'], [6, 28, 'S'], [5, 30, 'N'], [6, 30, 'N']], // p469: first = Senior QS (own desk), then QS 1-4
};const DIRV = { S: [0, 1], N: [0, -1], W: [-1, 0], E: [1, 0] };
// every seat = a chair + its own desk and PC in the facing direction (an existing desk/counter/table there is shared)
const CHAIRS = [];
function deskAt(x, y) { return FURN.find((o) => o.t !== 'divider' && o.t !== 'rug' && o.t !== 'tilefloor' && o.t !== 'art' && x >= Math.floor(o.x) && x < Math.floor(o.x) + Math.max(1, Math.round(o.w)) && y >= Math.floor(o.y) && y < Math.floor(o.y) + Math.max(1, Math.round(o.d))); }
function addSeat(x, y, dir, col, opts) {
  dir = dir || 'S'; CHAIRS.push(Object.assign({ x, y, dir, col: col || '#2E3A4E', sprite: 'work' }, opts || {}));
  if (opts && opts.noDesk) return; const v = DIRV[dir]; const dx = x + v[0], dy = y + v[1];
  if (!deskAt(dx, dy)) F({ x: dx, y: dy, w: 1, d: 1, h: 24, col: '#B07A45', t: 'desk' });
}
Object.keys(SEATS).forEach((rid) => SEATS[rid].forEach(([x, y, d], i) => addSeat(x, y, d, ['me', 'md', 'coo', 'pd', 'fin', 'spA', 'spB'].includes(rid) || (rid === 'hr' && i === 0) || (rid === 'qs' && i === 0) || (rid === 'site' && i === 12) ? '#3A2A20' : null, { seat: [rid, i] })));
BOTS.forEach((b) => addSeat(b.home[0], b.home[1], b.dir || 'S', '#24303F', { bot: b.name }));
 // Pod dividers: glass along the middle of each shared desk row, and between the desks of a row. [x, desk row y, desks]
const DIV = (x, y, w, d) => F({ x, y, w, d, h: 20, col: '#C9D4DE', t: 'divider', block: false });
[[2, 12, 3], [2, 21, 2], [5, 29, 2], [24, 12, 2], [16, 12, 2], [36, 12, 2], [39, 12, 2], [36, 15, 2], [37, 18, 2], [36, 22, 2]].forEach(([x, y, n]) => { DIV(x, y + .46, n, .08); for (let i = 1; i < n; i++) DIV(x + i - .04, y, .08, 1); });
 // Visitor chairs: two in front of every private desk; meeting tables; IRWIN's visitors.
[[4, 5], [6, 5], [10, 4], [12, 4], [16, 4], [18, 4], [32, 4], [34, 4], [38, 4], [40, 4]].forEach(([x, y]) => addSeat(x, y, 'N', '#3A3F4A', { noDesk: true, sprite: 'visitor' }));
[[3, 29], [3, 31]].forEach(([x, y]) => addSeat(x, y, 'W', '#3A3F4A', { noDesk: true, sprite: 'visitor' }));
[[38, 22]].forEach(([x, y]) => addSeat(x, y, 'E', '#3A3F4A', { noDesk: true, sprite: 'visitor' })); // Procurement Lead's visitor
[[13, 29, 'W'], [13, 31, 'W']].forEach(([x, y, d]) => addSeat(x, y, d, '#69528C', { noDesk: true, sprite: 'lounge' })); // Lounge single chairs (p469: Lounge is smaller, QS room next to it)
MEET_SEATS.forEach(([x, y, d]) => addSeat(x, y, d, '#2E3A4E', { noDesk: true, sprite: 'visitor', spot: 'meet' }));
[[11, 11, 'S'], [12, 11, 'S'], [13, 11, 'S'], [11, 14, 'N'], [12, 14, 'N'], [13, 14, 'N'], [10, 12, 'E'], [10, 13, 'E'], [14, 12, 'W'], [14, 13, 'W']].forEach(([x, y, d]) => addSeat(x, y, d, '#2E3A4E', { noDesk: true, sprite: 'visitor' })); // Meeting room 2
PANTRY_SEATS.forEach(([x, y, d]) => addSeat(x, y, d, '#5A4632', { noDesk: true, stool: true, spot: 'pantry' }));
SOFA_SEATS.forEach(([x, y, d]) => addSeat(x, y, d, '', { noDesk: true, hidden: true, spot: 'sofa' }));
function seatAt(p) { return CHAIRS.find((o) => Math.abs(p.x - o.x) < .05 && Math.abs(p.y - o.y) < .05); }
function drawChair(c,o,t){
  if(o.hidden)return;
  if(o.stool){}
  else if(ART.furniture&&ART.furniture.complete){const p=iso(o.x+.5,o.y+.5,0),cell=o.sprite==='visitor'?[1,1]:o.sprite==='lounge'?[3,2]:[0,1];drawAtlasCell(c,ART.furniture,cell[0],cell[1],p[0]-37,p[1]-80,74,84);return;}
  if (o.hidden) return;
  if (o.stool) { shadowAt(c, o.x + .5, o.y + .5, 9, 4, .16); box(c, o.x + .45, o.y + .45, .1, .1, 18, '#8A8F98'); box(c, o.x + .28, o.y + .28, .44, .44, 4, o.col, 18, { edge: 'rgba(255,255,255,.12)' }); return; }
  const occ = people.some((p) => !p.hidden && !p.path.length && Math.round(p.x) === o.x && Math.round(p.y) === o.y);
  shadowAt(c, o.x + .5, o.y + .5, 13, 6, .18);
  box(c, o.x + .44, o.y + .44, .12, .12, 10, '#4A4F5A');
  box(c, o.x + .2, o.y + .2, .6, .6, 5, o.col, 10, { edge: 'rgba(255,255,255,.1)' });
  const hb = occ ? 22 : 26;
  if (o.dir === 'S') box(c, o.x + .2, o.y + .14, .6, .12, hb, o.col, 14);
  else if (o.dir === 'N') box(c, o.x + .2, o.y + .74, .6, .12, hb, o.col, 14);
  else if (o.dir === 'W') box(c, o.x + .74, o.y + .2, .12, .6, hb, o.col, 14);
  else box(c, o.x + .14, o.y + .2, .12, .6, hb, o.col, 14);
}
// door frames: two posts and a top bar on every door of a partition
WALLS.forEach(([x1, y1, x2, y2, g, doors]) => doors.forEach((d) => {
  if (x1 === x2) { if (d < y1 || d >= y2) return; WALLOBJ.push({ x: x1 - .08, y: d - .02, w: .16, d: .1, h: PART + 14, frame: 1 }, { x: x1 - .08, y: d + .92, w: .16, d: .1, h: PART + 14, frame: 1 }, { x: x1 - .08, y: d, w: .16, d: 1, h: 6, z: PART + 8, frame: 1 }); }
  else { if (d < x1 || d >= x2) return; WALLOBJ.push({ x: d - .02, y: y1 - .08, w: .1, d: .16, h: PART + 14, frame: 1 }, { x: d + .92, y: y1 - .08, w: .1, d: .16, h: PART + 14, frame: 1 }, { x: d, y: y1 - .08, w: 1, d: .16, h: 6, z: PART + 8, frame: 1 }); }
}));
const SKIN = ['#F2C9A0', '#D9A77E', '#C99470', '#E0B48C', '#B98563'];
const HAIR = ['#2B1E1A', '#4A2E1E', '#1E1A18', '#3A3A3A', '#5A3A22'];
const SUIT = ['#3B5B8A', '#5B7A3B', '#A34676', '#2F5F9C', '#8A6A2E', '#1E7E75', '#4A3A5E', '#2B2F3A'];
function hash(s) { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
let cfg = null;      // { rooms: { roomId: [{key,name,suit,beard}] } }
let staff = [];      // person objects of humans
function defaultCfg() {
  const list = approvers(); const me = norm(meName()); const used = new Set(GUEST ? [] : [me]); // p172: a guest is placed by position, never in Irwin's room
  const pick = (fn, max) => { const out = list.filter((a) => !used.has(norm(a.Name)) && fn(a)).slice(0, max); out.forEach((a) => used.add(norm(a.Name))); return out.map((a) => ({ key: a.key, name: String(a.Name).trim() })); };
  const pos = (a) => norm(a.Position); const nm = (a) => norm(a.Name);
  return { rooms: {
    me: GUEST ? [] : [{ key: (meUser() || {}).key || 'me', name: meName() }],
    md: pick((a) => /managing director|^ceo\b|chief executive/.test(pos(a)), 1),
    coo: pick((a) => /^coo\b|chief operat/.test(pos(a)), 1),
    pd: pick((a) => /project director/.test(pos(a)) || /\be\.?\s*bara\b/.test(nm(a)), 1),
    fin: pick((a) => /finance manager/.test(pos(a)) || /\bmustafa\b|\bmostafa\b/.test(nm(a)), 1),
  spB: pick((a) => /architect|designer/.test(pos(a)), 2),
  hr: pick((a) => /procurement|purchasing/.test(pos(a)), 4),
    hrd: pick((a) => /\bhr\b|human resource/.test(pos(a)), 4),
    log: pick((a) => /\b(imran|suhil|suhail)\b/.test(nm(a)) || /logistic/.test(pos(a)), 6),
    rec: pick((a) => /\bhafiz\b/.test(nm(a)) || /reception/.test(pos(a)), 2),
    acc: pick((a) => /\bgio\b/.test(nm(a)) || /account/.test(pos(a)), 6),
    wh: pick((a) => /store ?keeper|warehouse/.test(pos(a)), 4),
    qs: pick((a) => /\bqs\b|quantity|surveyor/.test(pos(a)), 5), // p469
    site: pick((a) => /\bdc\b|document control/.test(pos(a)), 7),
    draft: pick((a) => /draft|\bqs\b|quantity/.test(pos(a)), 4),
    it: pick((a) => /\bit\b|information tech/.test(pos(a)), 2),
  }, names: {} };
}
function buildStaff() {
  staff.forEach((p) => { const i = people.indexOf(p); if (i >= 0) people.splice(i, 1); });
  staff = [];
  const myKey = String(meUser()?.key || '');
  const rooms = Object.assign({}, (cfg && cfg.rooms) || {});
  { // p254 (martin): an architect / designer saved in another room (e.g. Procurement) sits in the Architect & Designer room
    const posOf = (m) => { const a = approvers().find((x) => x.key === m.key) || {}; return norm(a.Position); };
    const spB = (Array.isArray(rooms.spB) ? rooms.spB : []).slice();
    Object.keys(rooms).forEach((rid) => { if (rid === 'spB' || !Array.isArray(rooms[rid])) return;
      rooms[rid] = rooms[rid].filter((m) => { if (spB.length < SEATS.spB.length && /architect|designer/.test(posOf(m))) { spB.push(m); return false; } return true; }); });
    rooms.spB = spB;
  }
  // p287: Draftsman (Setup) sit at the Site room desks after the site people; dept 'draft' puts them in the Loft's
  // DRAFTSMAN cubicles
  if (Array.isArray(rooms.draft)) { rooms.site = (Array.isArray(rooms.site) ? rooms.site : []).concat(rooms.draft.map((m) => Object.assign({}, m, { dept: 'draft' }))); delete rooms.draft; }
  Object.keys(rooms).forEach((rid) => {
    const seats = SEATS[rid] || []; const list = Array.isArray(rooms[rid]) ? rooms[rid] : [];
    list.slice(0, seats.length).forEach((m, i) => {
      const h = hash(m.name || m.key); const isMe = (myKey && m.key ? String(m.key) === myKey : norm(m.name) === norm(meName()));
      const p = person({ name: isMe ? meName() : String(m.name || '').split(/\s+/).slice(0, 2).join(' '), full: m.name, key: m.key, pos: (approvers().find((x) => x.key === m.key) || {}).Position || '', dept: m.dept || '', human: true, me: isMe, room: rid,
        hair: m.hair || HAIR[h % HAIR.length], skin: m.skin || SKIN[(h >> 3) % SKIN.length], suit: m.suit || (isMe ? '#E3C98A' : SUIT[(h >> 5) % SUIT.length]), beard: m.beard != null ? !!m.beard : !!(h & 1),
        x: seats[i][0], y: seats[i][1], home: seats[i] });
      staff.push(p);
    });
  });
  // The signed-in user can enter even before they have a saved Office seat.
  if (!staff.some((p) => p.me)) {
    const spot = GUEST ? nearFree(21, 30) || [21, 30] : SEATS.me[0];
    staff.push(livePerson({ key: myKey || 'me', n: meName(), x: spot[0], y: spot[1] }, true));
  }
  try { Object.keys(liveRecs).forEach(liveApply); } catch (_) {}
}
// p250: a person who is not in the office setup (a visitor) - same look rules as buildStaff
function livePerson(r, isMe) {
  const name = String(r.n || r.k || 'Guest'), h = hash(name);
  return person({ name: isMe ? meName() : name.split(/\s+/).slice(0, 2).join(' '), full: name, key: r.key || r.k, human: true, me: !!isMe, room: roomAtTile(Math.round(r.x), Math.round(r.y))?.id || 'plaza',
    hair: HAIR[h % HAIR.length], skin: SKIN[(h >> 3) % SKIN.length], suit: isMe ? '#E3C98A' : SUIT[(h >> 5) % SUIT.length], beard: !!(h & 1),
    x: r.x, y: r.y, home: [Math.round(r.x), Math.round(r.y)], visitor: true });
}
// ---------- p250 (martin): everyone in the office sees everyone LIVE ----------
// Each open office writes ONE small record office_live/{userKey} {n,x,y,w,h,at} in the CHAT database (ibachat, never
// the invoice database): up to 4 times a second while walking, a heartbeat every 25 s while still, removed on close or
// when the connection drops (onDisconnect). Everyone listens to office_live (child events = only the changed person).
// A person with a live record is in the office (also after 6 PM) and walks where they really are.
const LIVE_ROOT = 'office_live';
let liveRef = null, liveMine = null, liveRecs = {}, liveSeen = {}, liveLast = { x: -99, y: -99, at: 0, w: -1, h: -1 }, liveOff = false;
function liveKeyOf(k) { return String(k || '').replace(/[.#$\[\]\/]/g, '_'); }
function liveMyKey() { const u = meUser() || {}; return u.key ? liveKeyOf(u.key) : ''; }
function liveStart() {
  const d = window.ibaChatDb, k = liveMyKey(); if (!d || !k || liveRef || liveOff) return;
  liveRef = d.ref(LIVE_ROOT); liveMine = d.ref(LIVE_ROOT + '/' + k);
  try { liveMine.onDisconnect().remove(); } catch (_) {}
  const up = (snap) => { if (snap.key === k) return; const v = snap.val(); if (!v || typeof v.x !== 'number') return; liveRecs[snap.key] = v; liveSeen[snap.key] = Date.now(); liveApply(snap.key); liveEmit(snap.key, v); };
  const rm = (snap) => { delete liveRecs[snap.key]; delete liveSeen[snap.key]; liveApply(snap.key); liveEmit(snap.key, null); };
  const bad = (e) => { console.warn('Office live: no access to office_live in the chat database (Firebase rules)', e); liveOff = true; liveStop(); };
  try { liveRef.on('child_added', up, bad); liveRef.on('child_changed', up, bad); liveRef.on('child_removed', rm, bad); } catch (e) { bad(e); return; }
  liveLast = { x: -99, y: -99, at: 0, w: -1, h: -1 }; liveSend(performance.now());
}
function liveStop() {
  try { if (liveRef) liveRef.off(); } catch (_) {}
  try { if (liveMine) { liveMine.onDisconnect().cancel(); liveMine.remove(); } } catch (_) {}
  liveRef = null; liveMine = null; const keys = Object.keys(liveRecs); liveRecs = {}; liveSeen = {}; keys.forEach(liveApply);
}
// p351 (martin): basement invite + 2-player air hockey ride on the same live record. Extra fields (inv = who Irwin
// invited, bg = the host I visit, g = my game state) are kept in liveExtra so the whole-record set() below keeps them;
// g changes often (10 a second while a 2-player game is open), so it is written as its own child.
let liveExtra = {}, liveForce = false;
function liveEmit(key, rec) { try { window.dispatchEvent(new CustomEvent('iba-office-live', { detail: { key, rec } })); } catch (_) {} }
window.ibaOfficeNet = {
  key: () => liveMyKey(),
  name: () => meName(),
  recs: () => liveRecs,
  online: () => onlineList.slice(),
  set(field, val) {
    if (val == null) delete liveExtra[field]; else liveExtra[field] = val;
    if (field === 'g') { try { if (liveMine) liveMine.child('g').set(val == null ? null : val).catch(() => {}); } catch (_) {} }
    else liveForce = true;
  }
};
// my own position: sent when I moved (max 4 a second) or as a heartbeat every 25 s
let liveClosedOff = false;
function liveSend(t) {
  if (!liveMine || document.hidden) return;
  // p287: after 5:30 PM everyone except Irwin (Super Admin) is signed off from the office: my live record goes away
  if (officeClosed() && !isSuperNow() && !window.ibaBasementVisit?.activeGuest()) { if (!liveClosedOff) { liveClosedOff = true; try { liveMine.remove(); } catch (_) {} log(qatarDay() === 5 ? 'Friday is the day off: the office is closed. You are still signed in to the app.' : 'The office closed at 5:30 PM. You are still signed in to the app, but not shown in the office (Irwin only after hours).'); } return; }
  liveClosedOff = false; const me = staff.find((p) => p.me); if (!me) return;
  const hid = me.hidden || me.inside === false ? 1 : 0, dist = Math.hypot(me.x - liveLast.x, me.y - liveLast.y), walk = dist > .02 ? 1 : 0;
  const look = (window.ibaOfficeMyLook && window.ibaOfficeMyLook()) || '', seatId = (window.ibaOfficeMySeat && window.ibaOfficeMySeat()) || '';
  const loft = window.ibaOfficeReal?.api?.()?.loftLive?.();
  const lastLoft = liveLast.loft;
  const loftChanged = !!loft !== !!lastLoft || !!loft && !!lastLoft &&
    (loft.walking !== lastLoft.walking || t - liveLast.at > 500 &&
      Math.hypot(loft.x - lastLoft.x, loft.y - lastLoft.y, loft.z - lastLoft.z) > .06);
  const due = liveForce || loftChanged || t - liveLast.at > 25000 || hid !== liveLast.h || look !== liveLast.l || seatId !== liveLast.s || (!walk && liveLast.w === 1) || (dist > .12 && t - liveLast.at > 500) /* p250d: max 2 a second (half the chat database download) */;
  if (!due) return;
  liveLast = { x: me.x, y: me.y, at: t, w: walk, h: hid, l: look, s: seatId, loft };
  const rec = { n: meName(), x: Math.round(me.x * 100) / 100, y: Math.round(me.y * 100) / 100, w: walk, h: hid, at: firebase.database.ServerValue.TIMESTAMP };
  if (loft) {
    rec.v = 'loft';
    rec.lx = Math.round(loft.x * 100) / 100;
    rec.ly = Math.round(loft.y * 100) / 100;
    rec.lz = Math.round(loft.z * 100) / 100;
    rec.lw = loft.walking ? 1 : 0;
  }
  if (seatId) rec.s = seatId; // p253: the chair / sofa I sit on, so everyone sees me sitting there
  if (look) rec.l = look; // p251: my realistic look, so everyone sees the one I picked
  Object.assign(rec, liveExtra); liveForce = false;
  const extras = Object.keys(liveExtra);
  liveMine.set(rec).catch((e) => {
    console.warn('Office live: could not send my position', e);
    // p351: if the database rules refuse the extra invite / game fields, still send the position without them
    if (extras.length && liveMine) { const plain = { ...rec }; extras.forEach((f) => delete plain[f]); liveMine.set(plain).catch(() => {}); }
  });
}
function liveFind(k, r) { const n = norm(r && r.n); return staff.find((p) => !p.me && liveKeyOf(p.key) === k) || (n ? staff.find((p) => !p.me && norm(p.full || p.name) === n) : null); }
function liveApply(k) {
  let r = liveRecs[k]; let p = staff.find((q) => q.liveK === k) || liveFind(k, r);
  if (r && officeClosed() && !isIrwinP(p) && !basementLive(r)) r = null; // p287: after 5:30 PM only Irwin is shown live (p371: and his basement guests)
  if (!r) { // they closed the office: visitors leave through the door, staff go back to their desk (or out if signed off)
    if (!p) return; p.live = null; p.liveK = null;
    if (p.visitor) { p.inside = false; walkOut(p).then(() => { if (p.live) return; const i = staff.indexOf(p); if (i >= 0) staff.splice(i, 1); const j = people.indexOf(p); if (j >= 0) people.splice(j, 1); }); }
    else if (isOnline(p) && !officeClosed()) { p.hidden = awayHides(p); if (p.home) go(p, p.away && p.awaySpot ? p.awaySpot : p.home); }
    else { p.inside = false; walkOut(p); }
    return;
  }
  if (!p) { p = livePerson({ k, n: r.n, x: r.x, y: r.y }, false); staff.push(p); }
  const was = p.hidden || p.inside === false; p.live = r; if (r.l) p.rbLook = String(r.l); p.liveSeat = r.s ? String(r.s) : ''; p.liveK = k; p.inside = true; p.walking = null; p.hidden = !!r.h;
  if (p.goT) { clearTimeout(p.goT); p.goT = 0; } if (p.res) { const f = p.res; p.res = null; try { f(); } catch (_) {} }
  if (was || Math.hypot(r.x - p.x, r.y - p.y) > 8) { p.x = r.x; p.y = r.y; p.path = []; } else p.path = Math.hypot(r.x - p.x, r.y - p.y) > .02 ? [[r.x, r.y]] : [];
}
function liveTick(t) {
  liveSend(t);
  if (t - (liveTick.sweep || 0) < 10000) return; liveTick.sweep = t; const now = Date.now();
  Object.keys(liveSeen).forEach((k) => { if (now - liveSeen[k] > 70000) { delete liveRecs[k]; delete liveSeen[k]; liveApply(k); } }); // no heartbeat for 70 s = gone
}
// who is logged in (the chat's presence list: presence/{userKey} status online + heartbeat every 2 min)
let online = null;
function isOnline(p) { if (p.me || !online) return true; return online.keys.has(String(p.key)) || online.names.has(norm(p.full || p.name)); }
// patch 141 (martin): everyone who signs in comes in through the entrance door and walks to their desk;
// signing off = walks out through the door. Office closes at 5:30 PM (Qatar, p287; was 6:00 PM): whoever is still in goes home
// then, so after 5:30 only Irwin is in the office (until 6:00 AM). All times shown as 8:30 AM / 5:45 PM.
const DOOR = [21, 33]; // p178: the main entrance in the middle of the south wall (Reception)
function qatarMin() { try { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Qatar', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()); return (+p.find((x) => x.type === 'hour').value % 24) * 60 + (+p.find((x) => x.type === 'minute').value); } catch (_) { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); } }
// p287 (martin): the office closes at 5:30 PM (was 6:00 PM). After that everyone except Irwin is signed off from the
// office automatically (also people who still have it open); Irwin stays in on overtime.
// Friday is the day off: closed all day. Signing in to the app still works (mobile / desktop); only the office is closed.
// p371 (martin): someone playing in the basement with Irwin stays visible after 5:30 PM (the office closing hid them)
function basementLive(r) { return !!r && r.v === 'loft' && Number(r.ly) < -.3 && (isSuperNow() || !!window.ibaBasementVisit?.activeGuest()); }
function officeClosed() { const m = qatarMin(); return qatarDay() === 5 || m >= 17 * 60 + 30 || m < 6 * 60; }
const isIrwinP = (p) => !!p && p.room === 'me' && !p.visitor;
function awayHides(p) { return !!(p.away && AWAY[p.away.what] && AWAY[p.away.what].hide); }
// p157 (martin): a taxi drops staff at the entrance / picks them up; Irwin + managers drive their own car (3D view only)
function ride(p, dir) { try { return (window.ibaOffice3DRide && window.ibaOffice3DRide(p.room, dir)) || 0; } catch (_) { return 0; } }
function walkIn(p) { p.walking = 'in'; p.path = []; const wait = ride(p, 'in'); p.hidden = true; return new Promise((ok) => setTimeout(ok, wait)).then(() => { if (p.walking !== 'in') return; p.hidden = false; p.x = DOOR[0]; p.y = DOOR[1]; const to = p.away && p.awaySpot && !awayHides(p) ? p.awaySpot : p.home; return go(p, to).then(() => { if (p.walking === 'in') p.walking = null; }); }); }
function walkOut(p) { if (p.hidden) { p.walking = null; return Promise.resolve(); } p.walking = 'out'; return go(p, DOOR).then(() => { if (p.walking === 'out') { p.walking = null; if (p.inside === false) { p.hidden = true; ride(p, 'out'); } } }); }
let closedLogged = false;
function todayQ() { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar' }).format(new Date()); } catch (_) { return new Date().toDateString(); } }
function markWalkInToday() { try { localStorage.setItem('iba-office-in-v1', todayQ()); } catch (_) {} }
function applyPresence(quiet) {
  const closed = officeClosed();
  const overtime = closed && !GUEST && isSuperNow();
  if (closed && !closedLogged && (overtime || staff.some(p => p.inside))) {
    closedLogged = true;
    log(overtime ? 'After hours · You are in AI Office on overtime.' : 'After hours · The office is closed.');
  }
  if (!closed) closedLogged = false;
  staff.forEach((p) => {
    const on = closed && !p.me && !isIrwinP(p) && !basementLive(p.live) ? false : !!p.live || (isOnline(p) && (!closed || p.me)); // p287: after 5:30 PM only Irwin stays in // p250: live = in the office now; your own avatar is in while your office is open
    if (p.inside === undefined) {   // first look: people already in stay at their desk; you walk in once a day
      p.inside = on; p.hidden = !on || awayHides(p);
      if (on && p.me && !awayHides(p)) { let seen = ''; try { seen = localStorage.getItem('iba-office-in-v1') || ''; } catch (_) {} if (seen !== todayQ()) { markWalkInToday(); walkIn(p); } }
      return;
    }
    if (on && !p.inside) { p.inside = true; if (!quiet) log(`<b>${esc(p.full || p.name)}</b> came in.`); if (awayHides(p)) { p.walking = null; p.hidden = true; } else { if (p.me) markWalkInToday(); walkIn(p); } }
    else if (!on && p.inside) { p.inside = false; if (!quiet && !closed) log(`<b>${esc(p.full || p.name)}</b> left the office.`); walkOut(p); }
    else if (!p.walking && !p.live) p.hidden = !on || (awayHides(p) && !p.path.length);
  });
}
// patch 162: presence lives in the chat database (window.ibaChatDb) and is LIVE: a log-in or log-out shows at once.
// The 60 s tick only re-checks the 10-min heartbeat age and reads the away signs (main database).
let onlineList = []; // p361: people online in chat (for air hockey challenges)
let presRaw = null, presRef = null, presCb = null, presOld = null, presOldRef = null, presOldCb = null;
function presDb() { return window.ibaChatDb || mainDb(); }
function presApply(quiet) {
  if (presRaw == null && presOld == null) { applyPresence(quiet); return; }
  const v = Object.assign({}, presOld || {}); Object.keys(presRaw || {}).forEach((k) => { const n = presRaw[k] || {}, o = v[k]; if (!o || (Number(n.lastSeen) || 0) >= (Number(o.lastSeen) || 0)) v[k] = n; }); const now = Date.now(); /* p162: during the switch both lists count, newest wins */ const o = { keys: new Set(), names: new Set() };
  Object.keys(v).forEach((k) => { const x = v[k] || {}; const seen = Number(x.lastSeen) || 0; if (x.status === 'online' && (!seen || now - seen < 10 * 60000)) { o.keys.add(String(k)); if (x.name) o.names.add(norm(x.name)); } });
  onlineList = Object.keys(v).filter((k) => o.keys.has(String(k))).map((k) => ({ key: liveKeyOf(k), name: String((v[k] || {}).name || '') })).filter((x) => x.name);
  online = o; applyPresence(quiet);
  staff.forEach((p) => { if (p.inside === false && p.walking !== 'out' && !p.live) p.hidden = true; });
}
function presWatch() {
  const d = presDb(); if (!d || presRef) return;
  try { presRef = d.ref('presence'); presCb = presRef.on('value', (snap) => { const first = presRaw == null; presRaw = snap.val() || {}; presApply(first); }, (e) => { console.warn('Office: presence listen failed', e); presRef = null; }); } catch (e) { console.warn('Office: presence listen failed', e); presRef = null; }
}
function presUnwatch() { try { if (presRef && presCb) presRef.off('value', presCb); if (presOldRef && presOldCb) presOldRef.off('value', presOldCb); } catch (_) {} presRef = null; presCb = null; presOldRef = null; presOldCb = null; }
// p162 quiet update: for 3 days people whose page has not reloaded yet still write their online status to the OLD
// database, so the office also listens there (the newest of the two wins).
function presWatchOld() {
  const m = mainDb(); if (!m || !window.ibaChatDb || window.ibaChatDb === m || presOldRef) return;
  let first = 0; try { first = Number(localStorage.getItem('iba-chat-switch-v1')) || 0; } catch (_) {}
  if (first && Date.now() - first > 3 * 864e5) return;
  try { presOldRef = m.ref('presence'); presOldCb = presOldRef.on('value', (snap) => { presOld = snap.val() || {}; presApply(true); }, () => { presOldRef = null; }); } catch (_) { presOldRef = null; }
}
async function loadPresence(quiet) {
  const d = presDb(); if (!d) { applyPresence(quiet); return; }
  presWatchOld();
  if (!presRef) { presWatch(); if (presRaw == null) { try { presRaw = (await d.ref('presence').once('value')).val() || {}; } catch (e) { console.warn('Office: presence read failed', e); } } }
  const m = mainDb(); if (m) { try { const a = (await m.ref(AWAY_ROOT).once('value')).val() || {}; awayAll = a; applyAway(); } catch (_) {} }
  presApply(quiet);
}
function mySetupRoom() { const m = staff.find((p) => p.me && !p.visitor); return m ? (m.dept === 'draft' ? 'draft' : m.room) : isSuperNow() ? 'me' : null; }
function canOverview() { return isSuperNow() || window.ibaPageAccess?.can?.('office-overview') === true; }
function deptFocusApply() {
  const id = mySetupRoom(), overview = canOverview(), locked = !!id && !overview;
  try { window.ibaOfficeReal?.focusDept?.(id, locked, { unclipped: overview }); } catch (_) {}
  if (locked && !deptToldAt) { deptToldAt = Date.now(); log('Your office opens on <b>your own room</b> (My department). Ask the Super Admin if you need to see the other offices.'); } }
let deptToldAt = 0;
function myRoom() { const m = staff.find((p) => p.me); return m ? m.room : 'me'; }
// ---------- real data ----------
const CLOSED = /^(with accounts|cancelled|paid|closed|original po|report approved)$/i;
const CABS = [
  { id: 'rec', at: [16, 27], title: 'Reception · New entries', jobs: true },
  { id: 'tray', at: [2, 29], tray: true, title: 'Your desk · Under Review', st: ['Under Review'] },
  { id: 'bot', at: [18, 10], title: 'Bot room · SRV / IPC / Summary', st: ['For SRV', 'For IPC', 'IPC Application', 'For Summary', 'Pending'] },
  { id: 'log', at: [26, 10], title: 'Logistics · On hold / inquiry', st: ['On Hold', 'For Inquiry', 'Unresolved'] },
  { id: 'me', at: [0, 27], title: 'Your office · For Approval', st: ['For Approval'] },
  { id: 'rtp', at: [3, 33], rtp: true, title: 'Printer · Ready to Print' },
  { id: 'print', at: [-1, -1], printer: true, title: 'Print basket' },
  { id: 'md', at: [4, 0], title: 'Managing Director · CEO Approval', st: ['CEO Approval'] },
  { id: 'acc', at: [0, 11], title: 'Accounts · With Accounts', st: ['With Accounts'] },
  { id: 'rep', at: [0, 15], title: 'Accounts · Reports', st: ['Report', 'Report Approval'] },
  { id: 'coo', at: [13, 0], title: 'COO office · In Process', st: ['In Process'] },
];// ---------- 18.0.0 patch 161 (martin): Build mode layout ----------
// The plan above is the ORIGINAL layout. Irwin's Build mode saves his own arrangement into js/iba-office-layout.js
// (window.IBA_OFFICE_LAYOUT = { furn, chairs, floors }); when that file is there it replaces the furniture, chairs and
// floors here. Seats (who sits where), the bots' chairs, meeting / sofa / pantry spots and the record cabinets follow
// the pieces they belong to, so moving a cabinet or a desk keeps its records and its person.
const LAYOUT_FLOORS = ['wood', 'carpet', 'carpet2', 'carpet3', 'tiles'];
const layoutClone = (o) => JSON.parse(JSON.stringify(o));
FURN.forEach((o, i) => { o.id = 'f' + i; }); CHAIRS.forEach((c, i) => { c.id = 'c' + i; });
CABS.forEach((cab) => { if (!cab.at || cab.at[0] < 0) return; const f = FURN.find((o) => Math.floor(o.x) === cab.at[0] && Math.floor(o.y) === cab.at[1]); if (f) (f.cabs = f.cabs || []).push(cab.id); });
const LAYOUT_ORIG = { v: 2, furn: layoutClone(FURN), chairs: layoutClone(CHAIRS), floors: {} };
function roomAtTile(x, y) { return ROOMS.find((r) => r.id !== 'plaza' && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) || null; }
function layoutClean(o) { const c = {}; Object.keys(o).forEach((k) => { if (k === 'deskH' || o[k] === undefined) return; const v = o[k]; c[k] = typeof v === 'number' ? Math.round(v * 1000) / 1000 : v; }); return c; }
function layoutNow() { const floors = {}; ROOMS.forEach((r) => { if (r.mat) floors[r.id] = r.mat; }); return { v: 2, furn: FURN.map(layoutClean), chairs: CHAIRS.map(layoutClean), floors }; }
function applyLayout(L) {
  if (!L || !Array.isArray(L.furn) || !Array.isArray(L.chairs)) return false;
  if (L !== LAYOUT_ORIG && !(+L.v >= 2)) { console.info('Office: the saved Build layout is for the old octagon office (before patch 178), so the new plan is used'); return false; }
  const furn = L.furn.filter((o) => o && o.t && Number.isFinite(+o.x) && Number.isFinite(+o.y) && Number.isFinite(+o.w) && Number.isFinite(+o.d));
  const chairs = L.chairs.filter((c) => c && Number.isFinite(+c.x) && Number.isFinite(+c.y));
  FURN.length = 0; furn.forEach((o) => FURN.push(Object.assign({}, o))); CHAIRS.length = 0; chairs.forEach((c) => CHAIRS.push(Object.assign({}, c)));
  blocked.clear(); for (let x = 0; x < GW; x++) for (let y = 0; y < GH; y++) if (!inOct(x, y)) blocked.add(tk(x, y));
  FURN.forEach((o) => { if (o.block !== false) for (let i = 0; i < Math.max(1, Math.round(o.w)); i++) for (let j = 0; j < Math.max(1, Math.round(o.d)); j++) blocked.add(tk(Math.floor(o.x) + i, Math.floor(o.y) + j)); });
  ROOMS.forEach((r) => { const m = (L.floors || {})[r.id]; if (m && LAYOUT_FLOORS.includes(m)) r.mat = m; else delete r.mat; });
  // seats: a work chair belongs to the room it stands in (when people sit in that room), else to the room it came from
  const by = {}; CHAIRS.forEach((c) => { if (!c.seat) return; const here = roomAtTile(c.x, c.y); const rid = here && SEATS[here.id] ? here.id : c.seat[0]; if (!SEATS[rid]) return; c.seat = [rid, c.seat[1] == null ? 999 : c.seat[1]]; (by[rid] = by[rid] || []).push(c); });
  Object.keys(SEATS).forEach((rid) => { if (rid === 'it' && !by[rid]) return; /* p287: layouts saved before IT had desks keep the default */ SEATS[rid].length = 0; (by[rid] || []).sort((a, b) => a.seat[1] - b.seat[1]).forEach((c) => SEATS[rid].push([c.x, c.y, c.dir || 'S'])); });
  BOTS.forEach((b) => { const c = CHAIRS.find((q) => q.bot === b.name); if (!c) return; const at = b.x === b.home[0] && b.y === b.home[1]; b.home = [c.x, c.y]; b.dir = c.dir; if (at && !b.path.length) { b.x = b.px = c.x; b.y = b.py = c.y; } });
  const spots = (k) => CHAIRS.filter((c) => c.spot === k).map((c) => [c.x, c.y, c.dir]);
  const meet = spots('meet'), sofa = spots('sofa'), pan = spots('pantry');
  if (meet.length) { MEET_SEATS.length = 0; meet.forEach((s) => MEET_SEATS.push(s)); }
  if (sofa.length) { SOFA_SEATS.length = 0; sofa.forEach((s) => SOFA_SEATS.push(s)); SPOT.sofa = sofa.map(([x, y]) => [x, y]); }
  if (pan.length) SPOT.pantry = pan.map(([x, y]) => [x, y]);
  CABS.forEach((cab) => { if (!cab.at || cab.at[0] < 0) return; const f = FURN.find((o) => (o.cabs || []).includes(cab.id)); if (f) cab.at = [Math.floor(f.x), Math.floor(f.y)]; });
  relinkSpots();
  if (staff.length) { try { buildStaff(); applyPresence(true); } catch (e) { console.warn('Office: re-seat after layout', e); } }
  return true;
}
// p167 (martin): after Build mode some record cabinets lost their piece (deleted / replaced by a new cabinet), so the
// count stayed on the old tile (Managing Director's on the water dispenser) and the bots walked to the OLD places.
// Now: a record cabinet without its piece takes the nearest free cabinet / bookcase / shelf in the same room (else
// that room's desk) and keeps it (Build Save writes it to the layout file). Bots' cabinet stops, "in front of your
// desk", the water cooler, toilets and the delivery stops are worked out from the layout that is really there.
const BOTCAB = { Rina: 'rec', Sami: 'bot', Rafi: 'rep', Ana: 'acc' };
const CAB_HOLD = ['cabinet', 'books', 'shelf', 'lowcab', 'cubby', 'rack', 'exec', 'desk', 'printer'];
function tileFree(x, y, r0) { for (let r = r0 || 1; r <= 4; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) { const a = x + dx, b = y + dy; if ((Math.abs(dx) === r || Math.abs(dy) === r) && walkable(a, b)) return [a, b]; } return null; }
function besidePiece(o) { if (!o) return null; const x = Math.floor(o.x), y = Math.floor(o.y), w = Math.max(1, Math.round(o.w)), d = Math.max(1, Math.round(o.d));
  const f = { N: [[x, y - 1]], S: [[x, y + d]], E: [[x + w, y]], W: [[x - 1, y]] }[o.face] || [];
  const ring = []; for (let i = 0; i < w; i++) ring.push([x + i, y + d], [x + i, y - 1]); for (let j = 0; j < d; j++) ring.push([x + w, y + j], [x - 1, y + j]);
  const room = roomAtTile(x, y); const same = (t) => { const r = roomAtTile(t[0], t[1]); return !room || (r && r.id === room.id); };
  return f.concat(ring).find((t) => walkable(t[0], t[1]) && same(t)) || f.concat(ring).find((t) => walkable(t[0], t[1])) || tileFree(x, y); }
function relinkSpots() {
  const taken = new Set(); FURN.forEach((o) => (o.cabs || []).forEach((id) => taken.add(id)));
  CABS.forEach((cab) => { if (!cab.at || cab.at[0] < 0 || taken.has(cab.id)) return;
    const room = roomAtTile(cab.at[0], cab.at[1]); if (!room) return;
    const inRoom = FURN.filter((o) => { const r = roomAtTile(Math.floor(o.x), Math.floor(o.y)); return r && r.id === room.id && CAB_HOLD.includes(o.t); });
    // measured from the person's own chair in that room (the Managing Director's desk), else from the old spot:
    // a cabinet / shelf within 4 tiles of the chair, else the desk itself, else the nearest cabinet in the room
    const seat = (SEATS[room.id] || [])[0] || cab.at; const dist = (o) => Math.abs(Math.floor(o.x) + (o.w - 1) / 2 - seat[0]) + Math.abs(Math.floor(o.y) + (o.d - 1) / 2 - seat[1]);
    const free = inRoom.filter((o) => !(o.cabs || []).length).sort((a, b) => dist(a) - dist(b)); const store = (o) => CAB_HOLD.indexOf(o.t) < 6;
    const pick = free.find((o) => store(o) && dist(o) <= 4) || free.find((o) => o.t === 'exec' || o.t === 'desk') || free.find(store) || free[0] || inRoom.sort((a, b) => dist(a) - dist(b))[0];
    if (!pick) return; (pick.cabs = pick.cabs || []).push(cab.id); taken.add(cab.id); cab.at = [Math.floor(pick.x), Math.floor(pick.y)]; });
  const cabPiece = (id) => FURN.find((o) => (o.cabs || []).includes(id));
  BOTS.forEach((b) => { const t = besidePiece(cabPiece(BOTCAB[b.name])); if (t) b.cab = t; });
  const desk = besidePiece(cabPiece('tray')); if (desk) SPOT.myFront = desk;
  const near = (t, list) => list.slice().sort((a, b) => Math.hypot(a.x - t[0], a.y - t[1]) - Math.hypot(b.x - t[0], b.y - t[1]))[0];
  const cool = near(SPOT.cooler || [12, 5], FURN.filter((o) => o.t === 'cooler')); const ct = besidePiece(cool); if (ct) SPOT.cooler = ct;
  if (!SPOT.wc.every((t) => walkable(t[0], t[1]))) { const w = FURN.filter((o) => o.t === 'toilet' || o.t === 'stall').map(besidePiece).filter(Boolean); if (w.length) SPOT.wc = w.length > 1 ? w : [w[0], w[0]]; }
  const site = (SEATS.site || [])[0]; SPOT.siteDrop = site ? (tileFree(site[0], site[1]) || [35, 12]) : [35, 12];
  const acc = (SEATS.acc || [])[0]; SPOT.accDrop = acc ? (tileFree(acc[0], acc[1]) || [5, 12]) : [5, 12];
}
function seatOwner(c) { if (!c) return ''; const p = people.find((q) => q.home && q.home[0] === c.x && q.home[1] === c.y && (q.human || q.tag)); return p ? (p.full || p.name) : ''; }
window.ibaOfficeLayout = { now: layoutNow, original: () => layoutClone(LAYOUT_ORIG), apply: applyLayout, inOct, roomAt: roomAtTile, seatOwner, floors: LAYOUT_FLOORS.slice(), cabs: () => CABS.filter((c) => c.at && c.at[0] >= 0).map((c) => ({ id: c.id, title: c.title })) };
if (!window.IBA_OFFICE_LAYOUT) { try { relinkSpots(); } catch (e) { console.warn('Office: spots', e); } }
if (window.IBA_OFFICE_LAYOUT) { try { if (!applyLayout(window.IBA_OFFICE_LAYOUT)) { console.warn('Office: the saved layout file is not for this plan, using the original layout'); relinkSpots(); } } catch (e) { console.warn('Office: saved layout failed, using the original', e); applyLayout(LAYOUT_ORIG); } }
let rows = [];          // flat invoices
let byStatus = {}, byAtt = {};
let loadedAt = 0, loading = false, loadAgain = null; // p607: a refresh asked during a load runs right after it
// last change of an invoice = newest of its dates and history lines
function dateOf(r) {
  if (r.__t != null) return r.__t; let t = 0;
  [r.lastUpdated, r.updatedAt, r.timestamp, r.createdAt, r.originTimestamp, r.releaseDate, r.invoiceDate].forEach((d) => { const x = typeof d === 'number' ? d : Date.parse(d); if (Number.isFinite(x) && x > t) t = x; });
  if (r.history && typeof r.history === 'object') Object.keys(r.history).forEach((k) => { const h = r.history[k] || {}; const x = Number(h.timestamp || h.at || h.time); if (Number.isFinite(x) && x > t) t = x; });
  if (t > Date.now() + 864e5) t = 0; r.__t = t; return t;
}
function sinceYesterday() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() - 864e5; }
function isNew(r) { return dateOf(r) >= sinceYesterday(); }
function officeInvoiceRows(data) {
  const entries = [];
  for (const [po, invoices] of Object.entries(data || {})) {
    if (!invoices || typeof invoices !== 'object') continue;
    for (const [key, invoice] of Object.entries(invoices)) {
      if (invoice && typeof invoice === 'object') entries.push({ ...invoice, po, key });
    }
  }
  return entries;
}
async function guestInformationRows() {
  if (!GUEST || !guestOk()) return []; // p379 (martin): everyone with AI Office access has full IBA Information (no extra sign-in)
  const [result] = await Promise.all([window.ibaInvoiceEntriesLoad?.(), ensurePOList()]);
  return officeInvoiceRows(result?.data);
}
async function loadData(quiet, background = false) {
  if (loading) { loadAgain = { quiet: !!(quiet && (!loadAgain || loadAgain.quiet)), background: !!(background && (!loadAgain || loadAgain.background)) }; return; }
  loading = true;
  if (!quiet) Q('.iba-off-load').hidden = false;
  try {
    let data = null, fromCache = false;
    const poList = ensurePOList();
    if (typeof window.ibaInvoiceEntriesLoad === 'function') { const r = await window.ibaInvoiceEntriesLoad({ background });
      if (r?.info?.mode === 'cached') {
        fromCache = true;
        console.info('[IBA Office] Using the saved invoice copy: ' + r.info.why);
        if (rows.length || !r.data) return;
      }
      data = r && r.data; }
    await poList;
    const out = officeInvoiceRows(data);
    rows = out; byStatus = {}; byAtt = {};
    out.forEach((r) => { const s = String(r.status || '').trim(); (byStatus[s] = byStatus[s] || []).push(r);
      const a = norm(r.attention); if (a && !CLOSED.test(s)) (byAtt[a] = byAtt[a] || []).push(r); });
    Object.keys(byStatus).forEach((s) => byStatus[s].sort((a, b) => dateOf(b) - dateOf(a)));
    Object.keys(byAtt).forEach((s) => byAtt[s].sort((a, b) => dateOf(b) - dateOf(a)));
    await loadJobs();
    loadedAt = Date.now(); paintSum();
    rtpScan(out);
    try { if (data && !fromCache) sumcAuto(); } catch (error) { console.warn('Rafi summary close', error); } // p383: was the 14th monthly lock
    log(`Cabinets filled: <b>${out.length.toLocaleString()}</b> invoices read from the saved copy.`);
  } catch (e) { console.warn('Office: load failed', e); log('Could not read the invoices. Try Refresh.'); }
  finally { loading = false; Q('.iba-off-load').hidden = true;
    if (loadAgain) { const a = loadAgain; loadAgain = null; setTimeout(() => loadData(a.quiet, a.background), 0); } }
}
// p607 (martin): an invoice saved in the office (New invoice entry) shows in the cabinets, desks and IRIS right away,
// without waiting for the 3-minute refresh. Then one quiet delta refresh (changed POs only, never the whole list).
function officeUpsert(po, key, inv) {
  if (!po || !key || !inv || typeof inv !== 'object') return;
  const r = { ...inv, po, key };
  const drop = (list) => { if (!list) return; const i = list.findIndex((x) => x.po === po && x.key === key); if (i >= 0) list.splice(i, 1); };
  drop(rows); Object.values(byStatus).forEach(drop); Object.values(byAtt).forEach(drop);
  rows.unshift(r);
  const s = String(r.status || '').trim(); (byStatus[s] = byStatus[s] || []).unshift(r);
  const a = norm(r.attention); if (a && !CLOSED.test(s)) (byAtt[a] = byAtt[a] || []).unshift(r);
  try { paintSum(); } catch (_) {}
}
function rtpN() { try { return window.ibaOfficePrint ? window.ibaOfficePrint.count() : 0; } catch (_) { return 0; } }
function cabRows(c) {
  if (c.printer || c.rtp) return [];
  if (c.jobs) return jobRows.slice();
  let list = []; (c.st || []).forEach((s) => { list = list.concat(byStatus[s] || []); });
  return list.sort((a, b) => dateOf(b) - dateOf(a));
}
function cabNew(c) { return c.rtp ? rtpN() : c.printer ? cabCount(c) : cabRows(c).filter(isNew).length; }
function cabCount(c) { if (c.rtp) return rtpN(); if (c.printer) { try { return window.ibaPrintBasket ? window.ibaPrintBasket.list().length : 0; } catch (_) { return 0; } } return cabRows(c).length; }
function attRows(p) { return byAtt[norm(p.full || p.name)] || []; }
// ---------- room labels + counters ----------
function badge(c, x, y, num) { if (!num) return; const s = String(num); c.font = '800 11px Inter,system-ui,sans-serif'; const w = Math.max(18, c.measureText(s).width + 10); c.fillStyle = '#E5484D'; rr(c, x - w / 2, y - 9, w, 18, 9); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, x, y + .5); }
function inRoom(r) { return people.filter((q) => !q.hidden && q.x + .5 >= r.x && q.x + .5 < r.x + r.w && q.y + .5 >= r.y && q.y + .5 < r.y + r.h); }
function roomName(r) { return r.id === 'me' ? 'IRWIN' : r.name; }
function drawLabels(c) {
  const vr = myRoom();
  ROOMS.forEach((r) => { if (!r.name) return; const own = r.id === vr; const name = own && r.id !== 'me' ? 'Your office · ' + r.name : roomName(r); const p = iso(r.x + r.w / 2, r.y + r.h / 2, 0);
    c.font = '800 12px Inter,system-ui,sans-serif'; const w = c.measureText(name).width + 18;
    c.fillStyle = own ? 'rgba(227,201,138,.95)' : 'rgba(14,17,23,.66)'; rr(c, p[0] - w / 2, p[1] - 10, w, 20, 10); c.fill(); c.fillStyle = own ? '#1A140C' : '#F1E6CF'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, p[0], p[1] + .5);
    if (zoom < .5) { const who = inRoom(r).map((q) => q.me ? 'You' : q.name); const txt = who.length ? (who.length > 4 ? who.slice(0, 4).join(', ') + ' +' + (who.length - 4) : who.join(', ')) : 'empty'; c.font = '700 10.5px Inter,system-ui,sans-serif'; const w2 = c.measureText(txt).width + 14; c.fillStyle = 'rgba(14,17,23,.8)'; rr(c, p[0] - w2 / 2, p[1] + 12, w2, 16, 8); c.fill(); c.fillStyle = who.length ? '#3FD1C1' : '#8094A8'; c.fillText(txt, p[0], p[1] + 20.5); }
    if (own) { const q = [iso(r.x + .1, r.y + .1), iso(r.x + r.w - .1, r.y + .1), iso(r.x + r.w - .1, r.y + r.h - .1), iso(r.x + .1, r.y + r.h - .1)]; c.strokeStyle = 'rgba(227,201,138,.95)'; c.lineWidth = 2.5; c.beginPath(); q.forEach((v, i) => i ? c.lineTo(v[0], v[1]) : c.moveTo(v[0], v[1])); c.closePath(); c.stroke(); } });
  // patch 139: an empty chair shows where its person is ("At lunch · 12:40")
  staff.forEach((p) => { if (!p.away) return; const h = iso(p.home[0] + .5, p.home[1] + .5, 34); const txt = awayText(p.away); c.font = '800 10.5px Inter,system-ui,sans-serif'; const w = c.measureText(txt).width + 14;
    c.fillStyle = 'rgba(247,165,49,.95)'; rr(c, h[0] - w / 2, h[1] - 9, w, 17, 8); c.fill(); c.fillStyle = '#1A140C'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, h[0], h[1]); });
}
function drawIbaLogo(c,t){
  const bx=20.5,by=14.8,bw=5,bd=2.4,bh=22,p=iso(bx+bw/2,by+bd/2,bh),pixel=root.dataset.theme==='pixel';
  const metal=pixel?'#27355A':'#737D8A',edge=pixel?'#55E8F0':'#D5DCE4',dark=pixel?'#11182B':'#3F4852';
  shadowAt(c,bx+bw/2,by+bd/2,90,30,.25);box(c,bx,by,bw,bd,bh,metal,0,{edge});
  box(c,bx+.22,by+.18,bw-.44,bd-.36,4,pixel?'#394B72':'#929DA8',bh-4,{edge});
  const f1=iso(bx+.5,by+bd,bh-4),f2=iso(bx+bw-.5,by+bd,bh-4),f3=iso(bx+bw-.5,by+bd,5),f4=iso(bx+.5,by+bd,5);
  poly(c,[f1,f2,f3,f4],dark,edge);
  const plate=iso(bx+bw/2,by+bd,10);c.save();c.translate(plate[0],plate[1]);c.transform(1,.5,0,1,0,0);c.fillStyle=pixel?'#72F2EA':'#F1F4F7';c.font='900 16px Segoe UI,Arial,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('IBA OFFICE',0,0);c.restore();
  const angle=t*.00075,sx=Math.cos(angle),top=iso(bx+bw/2,by+bd/2,bh+3);c.save();c.translate(top[0],top[1]);c.scale(Math.max(-1,Math.min(1,sx)),1);
  c.font='900 88px Segoe UI,Arial,sans-serif';c.textAlign='center';c.textBaseline='middle';
  for(let d=16;d>=1;d--){c.fillStyle=d>9?(pixel?'#263B72':'#556272'):(pixel?'#315FA3':'#3D6C97');c.fillText('IBA',0,-22-d);}
  const g=c.createLinearGradient(0,-74,0,28);g.addColorStop(0,pixel?'#A5FFF0':'#F9FCFF');g.addColorStop(.5,pixel?'#38CEE1':'#8FC6E8');g.addColorStop(1,pixel?'#927BFF':'#496B96');
  c.fillStyle=g;c.strokeStyle=edge;c.lineWidth=2;c.strokeText('IBA',0,-22);c.fillText('IBA',0,-22);c.restore();
}// ---------- camera ----------
const START_KEY = 'iba-office-start-v1';
let zoom = 1; try { zoom = localStorage.getItem(START_KEY) === 'all' ? 0 : 1; } catch (_) {}
function roomRect(r) { const xs = [iso(r.x, r.y + r.h)[0], iso(r.x + r.w, r.y)[0]]; const y0 = iso(r.x, r.y, WALL)[1] - 30, y1 = iso(r.x + r.w, r.y + r.h)[1] + 20; return { x: xs[0], y: y0, w: xs[1] - xs[0], h: y1 - y0 }; }
function camTarget() {
  if (zoom <= 0.001) return { x: 0, y: 0, w: CW, h: CH };
  const r = ROOMS.find((q) => q.id === myRoom()) || ROOMS[0], b = roomRect(r), asp = CW / CH;
  let w0 = Math.min(CW, Math.max(b.w * 1.45, b.h * 1.25 * asp, CW * .4)); const w = CW + (w0 - CW) * zoom, h = w / asp;
  let x = b.x + b.w / 2 - w / 2, y = b.y + b.h / 2 - h / 2; x = Math.max(0, Math.min(CW - w, x)); y = Math.max(0, Math.min(CH - h, y)); return { x, y, w, h };
}
let cam = camTarget();
function dimOthers(c) {
  if (zoom < .35) return; const r = ROOMS.find((q) => q.id === myRoom()); if (!r) return;
  const L = iso(r.x, r.y + r.h), T = iso(r.x, r.y), Rt = iso(r.x + r.w, r.y), B = iso(r.x + r.w, r.y + r.h), up = 120;
  c.save(); c.fillStyle = `rgba(8,11,16,${(.55 * (zoom - .35) / .65).toFixed(3)})`; c.beginPath(); c.rect(0, 0, CW, CH);
  c.moveTo(L[0], L[1]); c.lineTo(L[0], L[1] - up); c.lineTo(T[0], T[1] - up); c.lineTo(Rt[0], Rt[1] - up); c.lineTo(Rt[0], Rt[1]); c.lineTo(B[0], B[1]); c.closePath(); c.fill('evenodd'); c.restore();
}
function composite() {
  const tg = camTarget(), k = reduce ? 1 : .1; ['x', 'y', 'w', 'h'].forEach((q) => { cam[q] += (tg[q] - cam[q]) * k; });
  vctx.setTransform(1, 0, 0, 1, 0, 0); vctx.clearRect(0, 0, cv.width, cv.height);
  vctx.drawImage(scene, cam.x * DPR, cam.y * DPR, cam.w * DPR, cam.h * DPR, 0, 0, cv.width, cv.height);
  if (cam.w < CW * .98) { const mw = cv.width * .24, mh = mw * CH / CW, mx = cv.width - mw - 12 * DPR, my = cv.height - mh - 12 * DPR;
    vctx.fillStyle = 'rgba(14,17,23,.86)'; vctx.fillRect(mx - 4 * DPR, my - 20 * DPR, mw + 8 * DPR, mh + 24 * DPR);
    vctx.drawImage(scene, 0, 0, scene.width, scene.height, mx, my, mw, mh); vctx.strokeStyle = '#E3C98A'; vctx.lineWidth = 2 * DPR; vctx.strokeRect(mx + cam.x / CW * mw, my + cam.y / CH * mh, cam.w / CW * mw, cam.h / CH * mh);
    vctx.fillStyle = '#E3C98A'; vctx.font = `800 ${11 * DPR}px Inter,system-ui,sans-serif`; vctx.textAlign = 'left'; vctx.textBaseline = 'middle'; vctx.fillText('Whole office', mx, my - 10 * DPR); }
}
// ---------- frame ----------
function frame(t) {
  ctx.clearRect(0, 0, CW, CH); ctx.drawImage(st, 0, 0, CW, CH); drawClock(ctx);
   const objs = [];
  FURN.forEach((o) => objs.push({ d: o.x + o.w + o.y + o.d - .2, f: () => drawFurn(ctx, o, t) }));
  WALLOBJ.forEach((o) => objs.push({ d: o.x + o.w + o.y + o.d - .15, f: () => drawWall(ctx, o) }));
  CHAIRS.forEach((o) => objs.push({ d: o.x + o.y + 1.5, f: () => drawChair(ctx, o, t) }));
  people.forEach((p) => objs.push({ d: p.x + p.y + 1.6, f: () => drawPerson(ctx, p, t) }));
  objs.push({d:43,f:()=>drawIbaLogo(ctx,t)});
  objs.sort((a, b) => a.d - b.d).forEach((o) => o.f());
   dimOthers(ctx); drawLabels(ctx);
  // counts over cabinets and people
  CABS.forEach((c, i) => { const o = furnAt(c.at[0], c.at[1]); if (!o) return; const n = (cabNewN[i] || 0); const p = iso(o.x + o.w / 2, o.y + o.d / 2, o.h + 18); badge(ctx, p[0], p[1], n); });
  staff.forEach((p) => { if (p.hidden) return; const n = attRows(p).length; const s = iso(p.x + .5, p.y + .5); badge(ctx, s[0] + 22, s[1] - 92, n); });
}
let last = 0, raf = 0, running = false;
function botStepBlocked(bot, x, y) {
  return BOTS.includes(bot) && people.some(person => {
    if (person === bot || !person.human || person.hidden || person.inside === false) return false;
    const before = Math.hypot(person.x - bot.x, person.y - bot.y);
    const after = Math.hypot(person.x - x, person.y - y);
    return after < .68 && after < before - 1e-5;
  });
}
function loop(t) { if (!running) return; const dt = Math.min(.08, (t - last) / 1000 || 0); last = t;
  people.forEach((p) => { if (!p.path.length) return; const [tx, ty] = p.path[0]; const dx = tx - p.x, dy = ty - p.y, dist = Math.hypot(dx, dy), sp = 2.6 * dt;
    const advance = dist <= sp ? 1 : sp / dist;
    if (botStepBlocked(p, p.x + dx * advance, p.y + dy * advance)) return;
    if (dx - dy !== 0) p.face = (dx - dy) > 0 ? 1 : -1;
    if (dist <= sp) { p.x = tx; p.y = ty; p.path.shift(); if (!p.path.length && p.res) { const r = p.res; p.res = null; r(); } } else { p.x += dx / dist * sp; p.y += dy / dist * sp; } });
  try { liveTick(t); } catch (e) { console.warn('Office live', e); }
  if (window.ibaOffice3DActive) { try { window.ibaOffice3DFrame(t, window.ibaOffice3DState()); } catch (e) { console.warn('Office 3D frame failed', e); } }
  else { frame(t); composite(); }
  raf = requestAnimationFrame(loop); }
// ---------- side panel ----------
function ampm(t) { const d = new Date(Number(t) || Date.now()); const h = d.getHours(); return (h % 12 || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + (h < 12 ? 'AM' : 'PM'); }
function log(html) { const ul = Q('.iba-off-feed'); const li = document.createElement('li'); li.innerHTML = `<time>${ampm()}</time><span>${html}</span>`; ul.prepend(li); while (ul.children.length > 40) ul.lastChild.remove(); try { pipeFillLog(); } catch (_) {} }
function team() { paintBots(true); } // p157: the bots live in the Bot tasks panel
function status(b, s) { b.status = s; const el = Q(`[data-bot="${b.name}"]`); if (el) el.textContent = btStatus(b.name); }
let cabN = [], cabNewN = [];
function paintSum() {
  if (GUEST) return paintMyWork(); // p172
  cabN = CABS.map(cabCount); cabNewN = CABS.map(cabNew);
  Q('.iba-off-sum').innerHTML = CABS.map((c, i) => `<button type="button" class="iba-off-sumrow" data-cab="${i}"><span>${esc(c.title)}${!c.printer && !c.rtp && cabNewN[i] ? ` <em>+${cabNewN[i]} new</em>` : ''}</span><b>${cabN[i]}</b></button>`).join('')
    + `<div class="iba-off-note">${loadedAt ? 'Red number on a cabinet = changed today or yesterday. Read ' + ampm(loadedAt) + ' · Rina ' + (rinaOn() ? 'collects by herself' : 'is paused') : ''}</div>`;
  paintBots();
}
// ---------- pop-up lists ----------
function money(v) { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''; }
let popState = null;
function showList(title, note, list, recent, side) {
  popTitle(title); Q('.iba-off-pop p').textContent = note; // p752: title first, so ← Back keeps the list below with its own state
  popState = { list, recent, main: list, side: side || null };
  Q('.iba-off-popb').innerHTML = (side ? `<div class="iba-off-tabs"><button type="button" class="on" data-tab="main">Desk (${list.length})</button><button type="button" data-tab="side">Side cabinet (${side.length})</button></div>` : '') + '<div class="iba-off-search"><input type="search" placeholder="Search PO, invoice no., vendor, site, person or value" aria-label="Search"><span class="iba-off-cnt"></span></div><div class="iba-off-rows"></div>';
  const inp = Q('.iba-off-search input'); inp.addEventListener('input', () => renderRows(inp.value));
  Q('.iba-off-popb').querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { Q('.iba-off-popb').querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b)); popState.list = b.dataset.tab === 'side' ? popState.side : popState.main; renderRows(inp.value); }));
  renderRows(''); Q('.iba-off-pop').hidden = false; setTimeout(() => { try { inp.focus(); } catch (_) {} }, 30);
}
function renderRows(q) {
  const { list, recent } = popState || { list: [] }; const t = norm(q); let pick;
  if (t) pick = list.filter((r) => { const pi = poInfo(r.po, r); return [r.po, r.invNumber, r.key, pi.vendor, pi.site, r.site_name, r.attention, r.enteredBy, r.status, r.invValue].some((v) => norm(v).includes(t)); });
  else pick = recent ? list.filter(isNew) : list;
  const byCol = list.some((r) => r.enteredBy != null); // p370: Reception lists show who entered the entry
  const MAX = 150; const shown = pick.slice(0, MAX); popShown = shown;
  Q('.iba-off-cnt').textContent = (t ? `${pick.length} found in ${list.length}` : recent ? `${pick.length} changed today or yesterday · ${list.length} in this cabinet · type to search them all` : `${list.length} in total`) + (pick.length > MAX ? ` · showing the newest ${MAX}` : '');
  Q('.iba-off-rows').innerHTML = shown.length ? `<table><thead><tr><th>PO</th><th>Invoice</th><th>Vendor</th><th>Site</th><th>Value</th><th>Status</th>${byCol ? '<th>Entered by</th>' : ''}<th>Attention</th><th></th></tr></thead><tbody>${shown.map((r) => { const pi = poInfo(r.po, r);
    return `<tr><td><b>${esc(r.po)}</b></td><td>${esc(r.invNumber || r.key)}</td><td>${esc(pi.vendor || '')}</td><td>${esc(pi.site)}</td><td class="n">${esc(money(r.invValue))}</td><td><span class="iba-off-st">${esc(r.status || '')}</span></td>${byCol ? `<td><b>${esc(r.enteredBy || '—')}</b></td>` : ''}<td>${esc(r.job ? (r.job.attention || '') : r.attention || '')}</td><td class="iba-off-acts">${r.receptionHistory ? esc(r.releaseDate || (r.timestamp ? new Date(r.timestamp).toLocaleDateString("en-GB", { timeZone: "Asia/Qatar" }) : "")) : `${pdfBtns(r, shown.indexOf(r))}<button type="button" class="iba-off-open" data-po="${esc(r.po)}">Open</button>`}</td></tr>`; }).join('')}</tbody></table>`
    : `<div class="iba-off-empty">${t ? 'Nothing found.' : recent ? 'Nothing changed today or yesterday. Type above to search the whole cabinet.' : 'Nothing here right now.'}</div>`;
}
// p165 (martin): INV / SRV / LPO in every cabinet list, same PDF panel as the info robot (js/iba-1800-pdfpanel.js)
let popShown = [];
const hasPdf = (n) => { const t = String(n || '').trim(); return !!t && !/^nil$/i.test(t); };
function pdfBtns(r, i) {
  if (!window.ibaPdfPanel) return '';
  const b = (k, ok) => (k === "INV" || ok) ? `<button type="button" class="iba-off-pdf" data-pv="${k}" data-ri="${i}"${ok ? '' : ' disabled title="No invoice scan"'}>${k}</button>` : '';
  return b('INV', hasPdf(r.invName)) + b('SRV', hasPdf(r.srvName)) + b('LPO', !!r.po);
}
function openPdf(btn) {
  const r = popShown[+btn.dataset.ri]; if (!r || !window.ibaPdfPanel) return; const k = btn.dataset.pv, pi = poInfo(r.po, r);

  window.ibaPdfPanel.open({ kind: k, name: k === 'INV' ? r.invName : k === 'SRV' ? r.srvName : '', po: r.po, site: pi.site, invEntryID: r.invEntryID || '', title: `${k} · PO ${r.po}${r.invNumber ? ' · ' + r.invNumber : ''}` });
}
let officeReportRequest = 0;
// p176 (martin): who may run "PO report N" / "Vendor report X" in the office. Super Admin always; Skill access row
// "Office: PO / Vendor report" (office_report) when the Super Admin set one; else CEO / COO / Managing Director / Finance by Position.
function reportAllowed() {
  if (isSuperNow()) return true;
  try { const a = window.ibaSkillAccess; const d = a && a.decide ? a.decide('office_report') : null; if (d === true || d === false) return d; } catch (_) {}
  let pos = ''; try { pos = String((typeof currentApprover !== 'undefined' && currentApprover && currentApprover.Position) || (window.currentApprover && window.currentApprover.Position) || ''); } catch (_) {}
  return /\b(ceo|coo|managing director|chief|finance)\b/i.test(pos);
}
// p176: new A4 report. Header, PO box, 4 totals, bar by amount per status, invoice table with a chronological history
// list (date · step · to whom; Paid names nobody) and a gold "Next". Vendor report: one line per PO first, then the
// open invoices of each PO; a fully paid PO shows its totals only.
const RPT_COL = { 'paid': '#2E8B57', 'with accounts': '#2F6FB2', 'for approval': '#C9A227', 'ceo approval': '#B8860B', 'in process': '#7A5BB5', 'for srv': '#D2691E', 'srv done': '#3A9E9E', 'under review': '#8A94A3', 'on hold': '#B03850', 'report': '#4F7F2F' };
const rptCol = (s, i) => RPT_COL[norm(s)] || ['#1765a6', '#ae6019', '#268466', '#8849a4', '#b03850', '#397a85'][i % 6];
const rptNum = (v) => { const n = Number(String(v == null ? '' : v).replace(/,/g, '').trim()); return Number.isFinite(n) ? n : 0; };
const rptAmt = (n) => Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const REPORT_CSS = `.rp{font:12px/1.45 system-ui,Segoe UI,Arial;color:#182536}.rp h2{margin:0;font-size:19px}.rp .rp-h{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #1B2A3D;padding-bottom:6px;margin-bottom:10px}
.rp .rp-h small{color:#5b6878}.rp .rp-sum{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0}.rp .rp-sum div{border:1px solid #c9d2dc;border-radius:8px;padding:7px 9px;background:#f6f8fa}
.rp .rp-sum b{display:block;font-size:15px}.rp .rp-sum span{font-size:10.5px;color:#5b6878;text-transform:uppercase;letter-spacing:.04em}.rp .rp-bar{display:flex;height:16px;border-radius:5px;overflow:hidden;border:1px solid #c9d2dc;margin:8px 0 4px}
.rp .rp-leg{display:flex;flex-wrap:wrap;gap:4px 14px;margin:0 0 10px;padding:0;list-style:none;font-size:11px}.rp .rp-leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}
.rp section{margin:14px 0;break-inside:auto}.rp h4{margin:0 0 4px;font-size:13.5px;background:#1B2A3D;color:#fff;padding:5px 8px;border-radius:5px}.rp .rp-po{font-size:11.5px;color:#33404f;margin:4px 0 6px}
.rp table{width:100%;border-collapse:collapse}.rp td,.rp th{border:1px solid #c9d2dc;text-align:left;padding:5px 6px;vertical-align:top}.rp th{background:#e9eef3;font-size:11px}.rp td.n,.rp th.n{text-align:right;white-space:nowrap}
.rp tr{break-inside:avoid}.rp ol.tl{margin:5px 0 0;padding-left:16px;font-size:10.5px;color:#3d4a5a}.rp ol.tl li{margin:1px 0}.rp .rp-next{display:inline-block;margin-top:4px;padding:2px 7px;border-radius:4px;background:#F6E7B8;color:#5a4300;font-size:10.5px;font-weight:600}
.rp .rp-paid{color:#2E8B57;font-weight:600}.rp .rp-note{font-size:11px;color:#5b6878}`;
function reportContent(title, result, query) {
  const stamp = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Qatar' });
  const show = (v) => esc(v == null || v === '' ? '—' : v);
  const allInv = result.pos.flatMap((po) => po.items.filter((it) => it.kind === 'invoice'));
  const isPaid = (it) => norm(it.status) === 'paid';
  let poVal = 0, inv = 0, paid = 0; let anyVal = false;
  result.pos.forEach((po) => { if (po.po_value != null) { anyVal = true; poVal += rptNum(po.po_value); } });
  allInv.forEach((it) => { inv += rptNum(it.value); if (isPaid(it)) paid += rptNum(it.value); });
  // bar by amount per status
  const by = new Map(); allInv.forEach((it) => { const k = it.status || 'Unknown'; const o = by.get(k) || { n: 0, a: 0 }; o.n++; o.a += rptNum(it.value); by.set(k, o); });
  const segs = [...by.entries()].sort((a, b) => b[1].a - a[1].a).map(([s, o], i) => ({ s, n: o.n, a: o.a, c: rptCol(s, i) }));
  const tot = segs.reduce((x, g) => x + (g.a || 0), 0) || 1;
  const bar = segs.length ? `<div class="rp-bar">${segs.map((g) => `<span title="${esc(g.s)}" style="width:${Math.max(1.5, g.a / tot * 100).toFixed(2)}%;background:${g.c}"></span>`).join('')}</div>
    <ul class="rp-leg">${segs.map((g) => `<li><i style="background:${g.c}"></i>${esc(g.s)} · ${g.n} · QAR ${rptAmt(g.a)}</li>`).join('')}</ul>` : '';
  const hist = (it) => {
    const steps = (it.steps || []).map((st) => { const who = norm(st.status) === 'paid' ? '' : String(st.to || '').trim(); return `<li>${esc([st.date, st.status].filter(Boolean).join(' · '))}${who ? ' · to ' + esc(who) : ''}</li>`; }).join('');
    const next = isPaid(it) ? '' : `<span class="rp-next">Next: ${esc(it.status || '?')}${it.with ? ' · ' + esc(it.with) : ''}</span>`;
    return (steps ? `<ol class="tl">${steps}</ol>` : '') + next;
  };
  const invRows = (items) => items.map((it) => `<tr><td><b>${show(it.invoice_no)}</b>${hist(it)}</td><td>${show(it.invoice_date)}</td><td class="n">${show(it.value)}</td><td${isPaid(it) ? ' class="rp-paid"' : ''}>${show(it.status)}</td><td>${isPaid(it) ? '—' : show(it.with)}</td></tr>`).join('');
  const table = (items) => `<table><thead><tr><th>Invoice</th><th>Invoice date</th><th class="n">Amount</th><th>Status</th><th>Now with</th></tr></thead><tbody>${invRows(items)}</tbody></table>`;
  const poLine = (po, items) => { const p = items.filter(isPaid).reduce((x, it) => x + rptNum(it.value), 0), iv = items.reduce((x, it) => x + rptNum(it.value), 0);
    return `PO value ${show(po.po_value)} · Invoiced ${show(po.invoiced)} · Paid ${rptAmt(p)} · Unpaid ${rptAmt(iv - p)} · Not yet invoiced ${show(po.balance)}`; };
  let body = '';
  if (query.po) {
    body = result.pos.map((po) => { const items = po.items.filter((it) => it.kind === 'invoice');
      return `<section><h4>PO ${esc(po.po)} · ${show(po.vendor)} · Site ${show(po.site)}</h4><div class="rp-po">${poLine(po, items)}</div>${items.length ? table(items) : '<p class="rp-note">No invoices yet.</p>'}</section>`; }).join('');
  } else {
    const rowsPo = result.pos.map((po) => { const items = po.items.filter((it) => it.kind === 'invoice'); const p = items.filter(isPaid).reduce((x, it) => x + rptNum(it.value), 0), iv = items.reduce((x, it) => x + rptNum(it.value), 0);
      const open = items.filter((it) => !isPaid(it)).length;
      return `<tr><td><b>${esc(po.po)}</b></td><td>${show(po.site)}</td><td class="n">${show(po.po_value)}</td><td class="n">${rptAmt(iv)}</td><td class="n">${rptAmt(p)}</td><td class="n">${rptAmt(iv - p)}</td><td>${open ? open + ' open' : '<span class="rp-paid">Fully paid</span>'}</td></tr>`; }).join('');
    body = `<section><h4>POs of this vendor</h4><table><thead><tr><th>PO</th><th>Site</th><th class="n">PO value</th><th class="n">Invoiced</th><th class="n">Paid</th><th class="n">Unpaid</th><th>Invoices</th></tr></thead><tbody>${rowsPo}</tbody></table></section>` +
      result.pos.map((po) => { const items = po.items.filter((it) => it.kind === 'invoice'); const open = items.filter((it) => !isPaid(it)); if (!open.length) return '';
        return `<section><h4>PO ${esc(po.po)} · Site ${show(po.site)} · open invoices</h4><div class="rp-po">${poLine(po, items)}</div>${table(open)}</section>`; }).join('');
  }
  const vendor = result.vendor || (result.pos[0] && result.pos[0].vendor) || query.vendor || '';
  return `<div class="rp"><div class="rp-h"><div><h2>${esc(title)}</h2><small>${esc(vendor)}${query.po && result.pos[0] && result.pos[0].site ? ' · Site ' + esc(result.pos[0].site) : ''}</small></div><small>IBA · ${esc(stamp)} Qatar time</small></div>
    <div class="rp-sum"><div><span>PO value</span><b>${anyVal ? rptAmt(poVal) : '—'}</b></div><div><span>Invoiced</span><b>${rptAmt(inv)}</b></div><div><span>Paid</span><b>${rptAmt(paid)}</b></div><div><span>Unpaid</span><b>${rptAmt(inv - paid)}</b></div></div>
    <div class="rp-note">${allInv.length} invoice(s) · ${result.pos.length} PO(s)${result.more ? ' · ' + esc(result.more) + ' more POs are not in this report, run a PO report for them' : ''}</div>${bar}${body}</div>`;
}
async function openOfficeReport(query) {
  if (root.hidden) return;
  if (!reportAllowed()) { log('Reports are not available for your position.'); return; }
  const request = ++officeReportRequest;
  log('Preparing the invoice report…');
  try {
    const result = await window.ibaOfficeReportData(query);
    if (request !== officeReportRequest || root.hidden || !reportAllowed()) return;
    if (result.mode !== 'pos' || !result.pos.length) {
      const choices = result.suggestions?.join('; ') || (result.mode === 'summary' ? 'Try a specific PO number for this vendor.' : '');
      log(esc([result.message || 'Could not narrow the report to a PO.', choices].filter(Boolean).join(' ')));
      return;
    }
    const title = query.po ? 'PO ' + query.po + ' report' : 'Vendor report · ' + (result.vendor || query.vendor);
    const content = reportContent(title, result, query);
    const panel = Q('.iba-off-pop');
    popTitle(title);
    Q('.iba-off-pop p').textContent = 'Check it, then press Print report (A4).';
    Q('.iba-off-popb').innerHTML = `<style>${REPORT_CSS}.iba-off-popb .rp{background:#fff;border-radius:10px;padding:14px;margin-top:8px}</style><button type="button" class="iba-off-sm" data-office-report-print>Print report</button>` + content;
    Q('[data-office-report-print]').addEventListener('click', () => printOfficeReport(title, content));
    panel.hidden = false;
  } catch (error) {
    console.warn('Office: report failed', error);
    log('Could not load the report. Try again or use the main Iris PO report.');
  }
}
function printOfficeReport(title, content) {
  if (!reportAllowed() || root.hidden) return;
  const page = window.open('', '_blank');
  if (!page) { log('Allow pop-ups to open the report print preview.'); return; }
  page.opener = null;
  page.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:A4;margin:12mm}body{margin:0}thead{display:table-header-group}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}${REPORT_CSS}</style></head><body>${content}</body></html>`);
  page.document.close();
  page.focus();
  page.print();
}
// p752 (martin: "go back to the earlier menu, list or preview, not redo the search"): every office window that opens over
// another one keeps the one below (same buttons, same search) and shows ← Back; Close still closes all.
let popStack = [];
const popKey = (t) => norm(String(t || '').replace(/[\d().,·]+/g, ' ')).replace(/\s+/g, ' ').trim();
function popBackBtn() { const b = Q('.iba-off-popback'); if (b) b.hidden = !popStack.length; }
function popTitle(t) {
  const pop = Q('.iba-off-pop'), h = Q('.iba-off-pop h3'), body = Q('.iba-off-popb');
  if (pop.hidden) popStack = [];
  else if (h.textContent && popKey(h.textContent) !== popKey(t) && body.childNodes.length) {
    const frag = document.createDocumentFragment(); while (body.firstChild) frag.appendChild(body.firstChild);
    const bx = Q('.iba-off-pop .iba-off-box');
    popStack.push({ t: h.textContent, p: Q('.iba-off-pop p').textContent, frag, st: popState, w: bx ? bx.style.width : '' });
    if (popStack.length > 8) popStack.shift();
  }
  h.textContent = t; popBackBtn();
}
function popBack() {
  const x = popStack.pop(); if (!x) return;
  try { if (window.ibaPdfPanel) window.ibaPdfPanel.close(); } catch (_) {}
  Q('.iba-off-pop h3').textContent = x.t; Q('.iba-off-pop p').textContent = x.p;
  Q('.iba-off-popb').replaceChildren(x.frag); popState = x.st;
  const bx = Q('.iba-off-pop .iba-off-box'); if (bx) bx.style.width = x.w;
  popBackBtn();
}
function hidePop() { popStack = []; popBackBtn(); try { if (window.ibaPdfPanel) window.ibaPdfPanel.close(); } catch (_) {} Q('.iba-off-pop').hidden = true; try { const bx = Q('.iba-off-pop .iba-off-box'); if (bx) bx.style.width = ''; } catch (_) {} } // p665 wide Rina list resets
function openRecords(po) {
  close();
  const nav = document.querySelector('#iba-app-shell [data-iba-nav="im-reporting"]') || document.querySelector('[data-iba-nav="im-reporting"]');
  if (nav) nav.click();
  setTimeout(() => { const inp = document.getElementById('im-reporting-search'); if (inp) { inp.value = po; inp.dispatchEvent(new Event('input', { bubbles: true })); const b = document.getElementById('im-reporting-search-btn'); if (b) b.click(); } }, 600);
}
async function openHafizDrawer(button) {
  if (GUEST || !isSuperNow() || button?.disabled) return;
  if (button) button.disabled = true;
  // p370 (martin): not only Hafiz enters at Reception now - the drawer lists every WorkDesk invoice entry, with who entered it
  const isHafizInvoice = job => job && job.for === 'Invoice' && !job.archived;
  try {
    let jobs = await window.ibaJobsFromPocketWhere?.(isHafizInvoice);
    if (!jobs) {
      const db = mainDb();
      if (!db) throw new Error('WorkDesk Job Records are unavailable.');
      jobs = (await db.ref('job_entries').orderByChild('for').equalTo('Invoice').once('value')).val() || {};
    }
    if (root.hidden || GUEST || !isSuperNow() || (button && (!button.isConnected || Q('.iba-off-pop').hidden))) return;
    const received = Object.entries(jobs).filter(([, job]) => isHafizInvoice(job)).map(([key, job]) => ({
      po: String(job.po || '').trim(), key, invNumber: job.ref || '', invValue: job.amount || '',
      status: job.convertedToInvoice ? 'Converted to Invoice' : job.remarks || job.status || 'New Entry',
      attention: job.attention || '', enteredBy: job.enteredBy || '', site_name: job.site || '', vendor_name: job.vendorName || job.vendor || '',
      timestamp: Number(job.timestamp) || 0, releaseDate: job.jobRecordDateEntered || job.dateEntered || job.date || '', receptionHistory: true
    })).sort((a, b) => dateOf(b) - dateOf(a));
    showList('Reception · Drawer',
      received.length ? 'Invoice entries recorded at Reception (WorkDesk New Entry), newest first, with who entered each one. Search by PO, invoice, vendor, status or name.' : 'No Reception invoice entries were found.',
      received, false);
    const back = document.createElement('button');
    back.type = 'button'; back.className = 'iba-off-sm'; back.textContent = 'Back to Reception';
    back.addEventListener('click', () => openCab(CABS.find(c => c.jobs)));
    Q('.iba-off-popb').prepend(back);
  } catch (error) {
    log('Could not open Hafiz’s Reception drawer. Check the connection and try again.');
    console.warn('Office: Hafiz drawer failed', error);
  } finally { if (button) button.disabled = false; }
}
function openCab(c) {
  if (GUEST) { if (c.st) { mwCab = c; paintMyWork(true); log(`<b>${esc(c.title.split('·').pop().trim())}</b>: ${cabNewN[CABS.indexOf(c)] || 0} of your tasks are in this step.`); } else log('That cabinet is Irwin\'s.'); return; } // p172
  if (c.rtp) return openRtp();
  if (c.printer) {
    if (window.ibaPrintBasket && typeof window.ibaPrintBasket.open === 'function') { close(); window.ibaPrintBasket.open(); }
    else log('The print basket is not loaded on this page.');
    return;
  }
  if (c.tray) return openTray();
  if (c.jobs) {
    showList(c.title, 'Reception entries waiting to become invoices, with who entered each one. Open the Drawer to see all Reception invoice entries.', cabRows(c), false);
    if (isSuperNow()) {
      const drawer = document.createElement('button');
      drawer.type = 'button'; drawer.className = 'iba-off-sm'; drawer.textContent = 'Drawer';
      drawer.addEventListener('click', () => openHafizDrawer(drawer));
      Q('.iba-off-popb').prepend(drawer);
    }
    return;
  }
  showList(c.title, 'Shows what changed today and yesterday. Search finds anything in this cabinet. Read only.', cabRows(c), true);
  log(`Opened the cabinet: <b>${esc(c.title)}</b>.`);
}
// patch 137 (martin): a person's desk = only the work of their job; everything else on them = side cabinet
const ROLE_ST = {
  site: ['For SRV', 'On Hold'], wh: ['For SRV', 'On Hold'], log: ['For SRV', 'On Hold', 'For Inquiry', 'Unresolved'],
  acc: ['Report', 'Report Approval', 'With Accounts'], coo: ['In Process', 'For Approval'], md: ['CEO Approval'],
  me: ['For Approval'], pd: ['For Approval'], fin: ['For Approval', 'For Inquiry'],
};
// p157: your own avatar = the IRWIN print card (Reset lives there); a bot = its card (Rina = the set table)
function openPerson(p) {
  if (p.me) return;
  if (GUEST) { if (BOTS.includes(p)) return; return ocOpen(p, false); } // p172
  const bot = BOTS.indexOf(p) >= 0;
  if (bot) { btTab = 'bots'; btSel = p.name.toLowerCase(); paintBots(true); return; } // p519 (martin): a click on Rina no longer pops up the Under Review list (walk-clicks hit her when she visits); her card / Review the set opens it
  return openPersonOld(p);
}
function openPersonOld(p) {
  const all = attRows(p), who = p.me ? 'you' : (p.full || p.name);
  const st = ROLE_ST[p.room];
  if (!st) return showList((p.me ? 'You' : p.full || p.name) + ' · waiting', `Open invoices with Attention on ${who}.`, all, false);
  const want = new Set(st.map(norm));
  const desk = all.filter((r) => want.has(norm(r.status))), side = all.filter((r) => !want.has(norm(r.status)));
  showList((p.me ? 'You' : p.full || p.name) + ' · desk', `${st.join(', ')} with Attention on ${who}. Other open tasks on ${who} are in the side cabinet.`, desk, false, side);
}
// ---------- clicks on the canvas ----------
function furnAt(x, y) { return FURN.find((o) => Math.floor(o.x) === x && Math.floor(o.y) === y); }
function furnRect(o) { return { l: iso(o.x, o.y + o.d)[0], r: iso(o.x + o.w, o.y)[0], t: iso(o.x, o.y, o.h)[1] - 24, b: iso(o.x + o.w, o.y + o.d)[1] }; }
function scenePt(ev) { const b = cv.getBoundingClientRect(); return [cam.x + (ev.clientX - b.left) / b.width * cam.w, cam.y + (ev.clientY - b.top) / b.height * cam.h]; }
function pick(ev) {
  const [sx, sy] = scenePt(ev);
  const who = staff.slice().reverse().find((p) => { if (p.hidden) return false; const s = iso(p.x + .5, p.y + .5); return Math.abs(sx - s[0]) < 16 && sy < s[1] + 4 && sy > s[1] - 86; });
  if (who) return { person: who };
  const c = CABS.find((q) => { const o = furnAt(q.at[0], q.at[1]); if (!o) return false; const r = furnRect(o); return sx >= r.l && sx <= r.r && sy >= r.t && sy <= r.b; });
  return c ? { cab: c } : null;
}
cv.addEventListener('mousemove', (e) => { cv.style.cursor = pick(e) ? 'pointer' : 'default'; });
cv.addEventListener('click', (e) => { const h = pick(e); if (!h) return; if (h.person) window.ibaOffice3DSelectPerson?.(h.person.name, e.clientX, e.clientY); else openCab(h.cab); });
cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.max(0, Math.min(1, zoom - (e.deltaY > 0 ? .12 : -.12))); }, { passive: false });
// ---------- bots ----------
async function busy(b, fn) { b.busy = true; b.idleCancel = true; try { await fn(); } finally { b.busy = false; } }
async function botReport(b) {
  if (b.busy) return; const c = CABS.find((q) => q.id === BOTCAB[b.name]); if (!c) return;
  await busy(b, async () => { status(b, 'Checking the cabinet'); b.hidden = false; b.paper = false; await go(b, b.cab); await wait(500); const n = cabCount(c);
    const nn = cabNew(c); say(b, nn ? `${nn} new since yesterday (${n} in all)` : (n ? `Nothing new (${n} in all)` : 'All clear here'), 3600); status(b, nn ? `${nn} new · ${n} in all` : `${n} in all`); await wait(1600); await go(b, b.home); });
}
function botsReport() { BOTS.forEach((b, i) => setTimeout(() => botReport(b), 400 + i * 700)); }
const IDLE = [
  { where: () => SPOT.sofa[Math.floor(Math.random() * SPOT.sofa.length)], say: 'Reading the news', paper: true, ms: 6000, label: 'Break room, reading the news' },
  { where: () => SPOT.pantry[Math.floor(Math.random() * SPOT.pantry.length)], say: 'Snack time', ms: 5000, label: 'Pantry' },
  { where: () => SPOT.wc[Math.floor(Math.random() * 2)], say: '', hide: true, ms: 4000, label: 'Toilet' },
  { where: () => SPOT.cooler, say: 'Water break', ms: 3000, label: 'Water cooler' },
];
async function idleTick() { for (const b of BOTS) { if (b.busy || b.idleBusy) continue; if (Math.random() > .15) continue;
  b.idleBusy = true; b.idleCancel = false; const it = IDLE[Math.floor(Math.random() * IDLE.length)];
  (async () => { const old = b.status; status(b, it.label); await go(b, it.where()); if (b.idleCancel) { b.idleBusy = false; return; } if (it.say) say(b, it.say, 2400); if (it.hide) b.hidden = true; if (it.paper) b.paper = true;
    await wait(it.ms); b.hidden = false; b.paper = false; if (!b.busy) { status(b, old || b.role); await go(b, b.home); } b.idleBusy = false; })(); } }
// ---------- commands ----------
function findAny(term, bot) {
  const b = bot || BOTS[0];
  const sm = term.match(/^(?:site|project)\s*(?:no\.?|#)?\s*(.+)$/i); const siteQ = sm ? norm(sm[1]) : '';
  const q = norm(term); const digits = /^\d{4,}$/.test(term);
  const F = window.ibaFuzzy && typeof window.ibaFuzzy.score === 'function' ? window.ibaFuzzy : null;
  const vScore = {}; // vendor name -> fuzzy score (cached per name)
  const hit = rows.filter((r) => {
    if (digits) return String(r.po) === term || norm(r.invNumber) === q;
    const pi = poInfo(r.po, r);
    if (siteQ) return norm(pi.site) === siteQ || norm(pi.site).includes(siteQ);
    if ([pi.vendor, pi.site, r.attention, r.invNumber, r.po].some((v) => norm(v).includes(q))) return true;
    if (F && pi.vendor) { if (vScore[pi.vendor] == null) { try { vScore[pi.vendor] = F.score(term, pi.vendor); } catch (_) { vScore[pi.vendor] = 0; } } return vScore[pi.vendor] >= .55; }
    return false;
  }).sort((x, y) => dateOf(y) - dateOf(x));
  const vendors = Array.from(new Set(hit.map((r) => poInfo(r.po, r).vendor).filter(Boolean)));
  const pos = new Set(hit.map((r) => r.po));
  say(b, hit.length ? `Found ${pos.size} PO, ${hit.length} invoice(s)` : `Nothing for "${term}"`, 4000);
  if (!hit.length) { log(`<b>${esc(b.name)}</b>: nothing found for "${esc(term)}". Try part of the name, a site or a PO number.`); return; }
  log(`<b>${esc(b.name)}</b> found ${pos.size} PO and ${hit.length} invoice(s) for "${esc(term)}"${vendors.length ? ' (' + esc(vendors.slice(0, 3).join(', ')) + (vendors.length > 3 ? '…' : '') + ')' : ''}.`);
  showList(`Found: ${term}`, `${pos.size} PO · ${hit.length} invoice(s)${vendors.length ? ' · ' + vendors.slice(0, 3).join(', ') + (vendors.length > 3 ? ' and more' : '') : ''}. Newest first. Type to narrow it down.`, hit, false);
}
function findBot(s) { s = s.toLowerCase().trim(); const m = s.match(/bot\s*(\d)/); if (m) return BOTS[+m[1] - 1]; return BOTS.find((b) => s.includes(b.name.toLowerCase())); }
// p176: My Desk (js/iba-desk.js) over the office; returns false when it is not loaded
async function openInvoiceTransition(command) {
  if (!isSuperNow() || GUEST) { log('Only Super Admins can prepare invoice status changes.'); return; }
  const [, numbers, from, to] = command;
  const source = norm(from) === 'approve' ? 'approved' : norm(from);
  const target = norm(to) === 'in process' ? 'In Process' : 'CEO Approval';
  if (!(source === 'in process' ? target === 'CEO Approval' : target === 'In Process')) {
    log('Use SRV Done or Approved to In Process, or In Process to CEO Approval.');
    return;
  }
  const pos = new Set(numbers.match(/\d+/g));
  const matches = rows.filter(r => pos.has(String(r.po)) && norm(r.status) === source);
  if (!matches.length) { log('No invoices with that current status were found for those POs.'); return; }
  reviewOfficeBatch(matches, `Review invoices for ${target}`,
    'Check the invoice numbers below. Open Batch Entry to set Status and Attention before saving.',
    `Check the rows, set ${target} and Attention, then save.`);
}
const invoiceQueue = new Map();
const queueKey = r => JSON.stringify([String(r.po), String(r.key)]);
const summaryEligible = r => ['srv done', 'in process', 'for summary'].includes(norm(r.status));
function openBatchPicker() {
  if (!isSuperNow() || GUEST) { log('The invoice batch list is available to Super Admins.'); return; }
  hidePop();
  popTitle('Open batch');
  Q('.iba-off-pop p').textContent = 'Search an exact PO and add the invoice rows you need. Search the next PO when ready.';
  const body = Q('.iba-off-popb');
  body.innerHTML = '<form class="iba-off-search"><input type="search" inputmode="numeric" aria-label="PO number" placeholder="PO number" required><button type="submit" class="iba-off-sm">Search</button><button type="button" class="iba-off-sm" data-batch-review></button></form><p role="status" data-batch-feedback></p><div data-batch-results></div>';
  const form = body.querySelector('form');
  const input = form.querySelector('input');
  const review = form.querySelector('[data-batch-review]');
  const feedback = body.querySelector('[data-batch-feedback]');
  const results = body.querySelector('[data-batch-results]');
  function updateCount() { review.textContent = 'Review batch list (' + invoiceQueue.size + ')'; }
  updateCount();
  review.addEventListener('click', () => openInvoiceQueue());
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!isSuperNow() || GUEST) return;
    results.replaceChildren();
    const po = input.value.trim().replace(/^po\s*#?\s*/i, '');
    if (!/^\d+$/.test(po)) { feedback.textContent = 'Enter a PO number.'; return; }
    const matches = rows.filter(r => String(r.po) === po && !CLOSED.test(String(r.status || '').trim()));
    feedback.textContent = matches.length ? `${matches.length} open invoice(s) for PO ${po}.` : `No open invoices found for PO ${po}.`;
    for (const row of matches) {
      const item = document.createElement('div');
      item.className = 'iba-off-trayhead';
      const label = document.createElement('span');
      const amount = money(row.invValue);
      label.textContent = [row.invNumber || row.invEntryID || row.key, poInfo(row.po, row).vendor,
        amount && 'QAR ' + amount, row.status, row.attention && 'Attention: ' + row.attention].filter(Boolean).join(' · ');
      const add = document.createElement('button');
      add.type = 'button'; add.className = 'iba-off-sm';
      const key = queueKey(row);
      const update = () => {
        add.disabled = invoiceQueue.has(key);
        add.textContent = add.disabled ? 'Added' : 'Add';
      };
      update();
      add.addEventListener('click', () => {
        if (!isSuperNow() || GUEST || invoiceQueue.has(key)) return;
        invoiceQueue.set(key, { row, summary: false });
        update(); updateCount();
        feedback.textContent = 'Added ' + (row.invNumber || row.invEntryID || row.key) + '.';
      });
      item.append(label, add);
      results.append(item);
    }
    input.select();
  });
  Q('.iba-off-pop').hidden = false;
  input.focus();
}
function openInvoiceQueue() {
  if (!isSuperNow() || GUEST) { log('The invoice batch list is available to Super Admins.'); return; }
  const entries = [...invoiceQueue.values()];
  const regular = entries.filter(e => !e.summary);
  const summaries = entries.filter(e => e.summary);
  showList('Invoice batch list', 'Add invoices from several PO searches, then choose the next step.', entries.map(e => e.row), false);
  const panel = document.createElement('div');
  Q('.iba-off-popb').prepend(panel);
  const button = (parent, title, action) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'iba-off-sm'; b.textContent = title;
    b.addEventListener('click', async () => {
      if (!isSuperNow() || GUEST || panel.dataset.busy) return;
      panel.dataset.busy = '1'; b.disabled = true;
      try { await action(); } catch (error) { log(esc(error.message || String(error))); }
      finally { delete panel.dataset.busy; b.disabled = false; }
    });
    parent.append(b);
  };
  const section = (title, group) => {
    const box = document.createElement('fieldset');
    const label = document.createElement('legend');
    label.textContent = title + ' (' + group.length + ')';
    box.append(label);
    for (const e of group) {
      const row = document.createElement('div');
      row.textContent = `PO ${e.row.po} · ${e.row.invNumber || e.row.key} · ${e.row.status} `;
      if (e.summary || summaryEligible(e.row)) button(row, e.summary ? 'Move to Batch' : 'Move to Summary', () => {
        e.printedNote = '';
        e.summary = !e.summary; openInvoiceQueue();
      });
      button(row, 'Remove', () => { invoiceQueue.delete(queueKey(e.row)); openInvoiceQueue(); });
      box.append(row);
    }
    panel.append(box);
    return box;
  };
  button(panel, 'Search another PO', openBatchPicker);
  const batch = section('Batch', regular);
  if (regular.length) {
    button(batch, 'Prepare In Process', () => stageInvoiceQueue(regular, 'In Process'));
    button(batch, 'Prepare CEO Approval', () => stageInvoiceQueue(regular, 'CEO Approval'));
  }
  const summary = section('Summary', summaries);
  if (summaries.length) {
    button(summary, 'Prepare SUM notes', () => stageInvoiceQueue(summaries, 'summary'));
    button(summary, 'Start summary printing', () => printInvoiceQueue(summaries));
    button(summary, 'Prepare printed summaries for CEO Approval', () => stageInvoiceQueue(summaries, 'release'));
  }
}
async function stageInvoiceQueue(entries, action) {
  const selection = entries.filter(e => action === 'summary' || action === 'release' ||
    (action === 'In Process' ? ['srv done', 'approved', 'report', 'report approval'].includes(norm(e.row.status)) : norm(e.row.status) === 'in process'));
  if (!selection.length) throw new Error('None of these invoices are eligible for that next step.');
  if (action === 'release' && selection.some(e => !e.printedNote)) throw new Error('Start printing first and check the paper against the reviewed list.');
  if (action === 'release' && !window.confirm('Have you checked the printed notes against the invoice list?')) return;
  if (!window.ibaAddToBatch) throw new Error('Batch Entry is unavailable.');
  const result = await window.ibaAddToBatch(selection.map(({row, printedNote, requireUnassigned}) => ({
    po: row.po, key: row.key, expectedStatus: action === 'release' ? 'For Summary' : row.status,
    expectedSummaryNote: action === 'release' ? printedNote : action === 'summary' && requireUnassigned ? '' : undefined
  })), { officeAction: action });
  if (result.error) throw new Error(result.error);
  const staged = (result.added?.length || 0) + (result.already_in_batch?.length || 0);
  if (!staged) throw new Error('No invoices could be opened. Check their current status and try again.');
  close();
  const instruction = action === 'summary' ? 'Check each SUM note and vendor group, then Save as For Summary. Return to AI Office and type start summary printing.' :
    'Review only the intended rows, set ' + (action === 'release' ? 'CEO Approval' : action) + ' and Attention, then Save.';
  window.alert(`${staged} invoice(s) in Batch Entry. ${entries.length - staged} not staged. ${instruction}`);
}
async function printInvoiceQueue(entries) {
  if (!entries.length) throw new Error('Add invoices to the Summary list first.');
  if (!window.ibaSummaryBatch?.printReviewed) throw new Error('Summary printing is unavailable.');
  entries.forEach(e => { e.printedNote = ''; });
  const notes = await window.ibaSummaryBatch.printReviewed(entries.map(e => e.row), close);
  if (notes) entries.forEach(e => { e.printedNote = notes.get(queueKey(e.row)) || ''; });
}
const SUMMARY_REVIEW_DAYS = [8, 18, 28];
function summaryReviewDate(now = Date.now()) {
  const qatar = new Date(now + 3 * 3600e3);
  const day = qatar.getUTCDate();
  const nextDay = SUMMARY_REVIEW_DAYS.find(d => d >= day);
  return {
    due: SUMMARY_REVIEW_DAYS.includes(day),
    next: new Date(Date.UTC(qatar.getUTCFullYear(), qatar.getUTCMonth() + (nextDay ? 0 : 1), nextDay || SUMMARY_REVIEW_DAYS[0]))
  };
}
function unassignedSummaryRows(invoices) {
  return invoices.filter(row => summaryEligible(row) && !window.ibaSumNoteOf(row));
}
function rafiCutoffDate(now = Date.now()) {
  const date = new Date(now + 3 * 3600e3);
  return { iso: date.toISOString().slice(0, 10), month: date.toISOString().slice(0, 7), day: date.getUTCDate(), year: date.getUTCFullYear(),
    name: date.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }) };
}
function rafiCycleKey(extra = false) { return 'iba-rafi-locked-summaries-v1:' + (extra ? 'extra:' : '') + norm(meName()); }
function rafiCycleRead(extra = false) {
  try { return JSON.parse(localStorage.getItem(rafiCycleKey(extra))) || { groups: [], completed: [] }; }
  catch (_) { return { groups: [], completed: [] }; }
}
function rafiInvoiceKeys(state) {
  return state.groups.flatMap(group => group.items.map(uid));
}
function lockRafiCycle(late = false, extra = false) {
  if (!isSuperNow() || GUEST || !loadedAt) return false;
  const now = Date.now();
  const cutoff = rafiCutoffDate(now), old = rafiCycleRead(extra), other = rafiCycleRead(!extra);
  if (extra ? old.cutoff === cutoff.iso : (old.month === cutoff.month || cutoff.day < 14 || (cutoff.day !== 14 && !late))) return false;
  const completed = new Set([...old.completed, ...other.completed]);
  const owned = new Set(extra && other.month === cutoff.month ? rafiInvoiceKeys(other) : []);
  const groups = new Map();
  for (const row of rows) {
    const status = norm(row.status);
    if (!['in process', 'ceo approval'].includes(status) || completed.has(uid(row)) || owned.has(uid(row))) continue;
    const vendor = poInfo(row.po, row).vendor;
    if (!vendor) continue;
    const key = norm(vendor);
    if (!groups.has(key)) groups.set(key, { vendor, items: [] });
    const group = groups.get(key);
    group.items.push({ po: row.po, key: row.key, invoice: row.invNumber || row.invEntryID || row.key });
  }
  const groupsForPrint = [...groups.values()].filter(group => extra || group.items.length > 1);
  if (extra && !groupsForPrint.length) return false;
  const printDate = extra ? rafiCutoffDate(now + 86400e3) : cutoff;
  const noteDay = String(extra ? printDate.day : 14).padStart(2, '0');
  const labels = new Set();
  for (const group of groupsForPrint) {
    const prefix = group.vendor.slice(0, 16).trim();
    let suffix = '', n = 1;
    while (labels.has(norm(prefix + suffix))) suffix = ' ' + ++n;
    labels.add(norm(prefix + suffix));
    group.note = prefix + suffix + ' ' + noteDay + '-' + printDate.name + '-' + printDate.year;
  }
  const active = new Set(rows.filter(row => ['in process', 'ceo approval'].includes(norm(row.status))).map(uid));
  localStorage.setItem(rafiCycleKey(extra), JSON.stringify({
    month: cutoff.month, cutoff: cutoff.iso, printOn: extra ? printDate.iso : '', lockedAt: now, groups: groupsForPrint,
    completed: [...completed].filter(key => active.has(key))
  }));
  return true;
}
function reviewLockedRafi(extra = false) {
  if (!isSuperNow() || GUEST) return;
  const state = rafiCycleRead(extra), cutoff = rafiCutoffDate();
  showList(extra ? 'Rafi · Extra summary run' : 'Rafi · Monthly summary notes',
    extra ? 'Finalize the current set today. Printing opens tomorrow once all invoices in the group reach CEO Approval.' :
      'Lock on the 14th. Printing opens on the 15th once every locked invoice reaches CEO Approval.', [], false);
  const panel = Q('.iba-off-popb');
  panel.replaceChildren();
  const button = (parent, label, action, disabled = false) => {
    const control = document.createElement('button');
    control.type = 'button'; control.textContent = label; control.disabled = disabled;
    control.addEventListener('click', action);
    parent.append(control);
  };
  if (extra) {
    button(panel, "Finalize today's set", async (event) => {
      if (!confirm('Lock the current eligible invoices for tomorrow? Later arrivals go into a later set.')) return;
      const control = event.currentTarget;
      control.disabled = true;
      try {
        await loadData();
        if (!lockRafiCycle(false, true)) { alert('No new eligible invoices to lock, or a set was already finalized today.'); return; }
        reviewLockedRafi(true);
      } catch (error) { alert(error.message); }
      finally { control.disabled = false; }
    }, !loadedAt || state.cutoff === cutoff.iso);
    if (state.printOn) panel.append('First print day: ' + state.printOn + '. ');
  }
  if (!extra && state.month !== cutoff.month && cutoff.day >= 14) {
    button(panel, 'Lock current list', () => {
      if (cutoff.day > 14 && !confirm('The 14th has passed. Lock the current list as a late cutoff?')) return;
      try { lockRafiCycle(true); reviewLockedRafi(); } catch (error) { log(esc(error.message)); }
    }, !loadedAt);
  }
  if (!state.groups.length) panel.append('No vendor groups are locked.');
  const statuses = new Map(rows.map(row => [uid(row), norm(row.status)]));
  const completed = new Set(state.completed);
  const monthly = extra ? rafiCycleRead() : null;
  const monthlyKeys = new Set(monthly && monthly.lockedAt > state.lockedAt ? rafiInvoiceKeys(monthly) : []);
  const canPrint = extra ? !!state.printOn && cutoff.iso >= state.printOn : state.month === cutoff.month && cutoff.day >= 15;
  for (const group of state.groups) {
    if (group.items.every(item => completed.has(uid(item)))) continue;
    const ready = group.items.filter(item => statuses.get(uid(item)) === 'ceo approval').length;
    const carriedForward = group.items.some(item => monthlyKeys.has(uid(item)));
    const card = document.createElement('details');
    const heading = document.createElement('summary');
    heading.textContent = group.vendor + ' · ' + (carriedForward ? 'Moved to monthly review' : ready + ' of ' + group.items.length + ' in CEO Approval');
    card.append(heading);
    const list = document.createElement('ul');
    for (const item of group.items) {
      const li = document.createElement('li');
      li.textContent = 'PO ' + item.po + ' · ' + item.invoice + ' · ' + (statuses.get(uid(item)) || 'Check record');
      list.append(li);
    }
    card.append(list);
    button(card, 'Start printing', async (event) => {
      const control = event.currentTarget;
      control.disabled = true;
      try {
        if (!window.ibaSummaryBatch?.printLockedGroup) throw new Error('Summary printing is unavailable.');
        const opened = await window.ibaSummaryBatch.printLockedGroup(group, close);
        if (opened && confirm('Did the complete summary print on A4 Color?')) {
          const saved = rafiCycleRead(extra);
          if (saved.lockedAt === state.lockedAt) {
            saved.completed = [...new Set([...saved.completed, ...group.items.map(uid)])];
            localStorage.setItem(rafiCycleKey(extra), JSON.stringify(saved));
          }
        }
      } catch (error) { alert(error.message); }
      finally { control.disabled = false; }
    }, !canPrint || carriedForward || ready !== group.items.length);
    panel.append(card);
  }
}
function reviewNextSummary() {
  if (!isSuperNow() || GUEST) { log('Summary review is available to Super Admins.'); return; }
  if (!window.ibaSumNoteOf) { log('Summary note lookup is unavailable. Refresh the page and try again.'); return; }
  const eligible = unassignedSummaryRows(rows);
  const date = summaryReviewDate();
  const next = date.next.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Qatar' });
  const title = date.due ? 'Summary review · due today' : 'Summary review · next date ' + next;
  if (!eligible.length) { showList(title, 'No eligible invoices without a saved SUM note.', [], false); return; }
  reviewOfficeBatch(eligible, title,
    'Pick the invoices for this set. Leave other invoices for the next review. Saved SUM groups stay as you selected them.', '', true, true);
}
// ===========================================================================================
// 18.0.0 patch 383 (martin): ONE summary-note schedule. Every 2 business weeks (Qatar, Saturday to
// Thursday, Friday off). Week 1 = the days from the 1st up to the first Friday; a new week starts every
// Saturday. Rafi closes the set on the Saturday that starts week 3 and week 5 (Dec 2026: Sat 12, Sat 26);
// days after week 4 roll into the next month's first close. If the office was not open that Saturday,
// he catches up the next time it opens.
// The close: EVERY invoice in CEO Approval, grouped by vendor. 2+ invoices -> ONE new summary note
// "<vendor 16> dd-Mon-yyyy" (closing date): old notes still on hold are merged into it and their names
// are removed. Singles are left untouched (martin may send them to the CEO alone). A vendor whose
// invoices already share one note and got nothing new keeps that note.
// Nothing changes until martin presses Save; then Start printing works the same day.
// Saved in system_settings/office_sum_close (every PC sees the same set).
// ===========================================================================================
const SUMC_PATH = 'system_settings/office_sum_close';
let SUMC = null, sumcLoaded = false, sumcBusy = false;
const sumcQDay = (t = Date.now()) => new Date(t + 3 * 3600e3).toISOString().slice(0, 10);
function sumCloseDays(year, month) { // month 0-11 -> ['YYYY-MM-DD', ...] closing Saturdays
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate(), starts = [];
  for (let d = 1; d <= days; d++) {
    const wd = new Date(Date.UTC(year, month, d)).getUTCDay(); // 5 Fri, 6 Sat
    if (wd === 6 || (!starts.length && wd !== 5)) starts.push(d);
  }
  return [starts[2], starts[4]].filter(Boolean).map((d) => `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
}
function sumCloseDue(now = Date.now()) { // the latest closing Saturday on or before today, and the next one
  const t = sumcQDay(now), y = +t.slice(0, 4), m = +t.slice(5, 7) - 1;
  const all = [...sumCloseDays(m ? y : y - 1, m ? m - 1 : 11), ...sumCloseDays(y, m), ...sumCloseDays(m === 11 ? y + 1 : y, (m + 1) % 12)];
  return { last: all.filter((d) => d <= t).pop() || '', next: all.find((d) => d > t) || '', today: t };
}
const sumcLabel = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); };
const sumcStamp = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return `${String(d.getUTCDate()).padStart(2, '0')}-${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getUTCMonth()]}-${d.getUTCFullYear()}`; };
async function sumcLoad() {
  const d = mainDb(); if (!d) return null;
  try { SUMC = (await d.ref(SUMC_PATH).once('value')).val() || null; } catch (e) { console.warn('Rafi summary close: not read', e); }
  sumcLoaded = true; return SUMC;
}
async function sumcSave() { const d = mainDb(); if (!d || !SUMC) return; await d.ref(SUMC_PATH).set(SUMC); }
function sumcPlan(date, keepGroups) { // the proposal from the invoices in the office copy (exact records are checked again on Save)
  // p740 (martin): keepGroups = the groups of the set already on screen. A vendor whose note from that set is
  // still on hold (at least one CEO Approval invoice carries it) keeps that note name; new CEO Approval invoices
  // of that vendor join it (group shows "+N new", Save writes only the new ones). Nothing new = the group stays
  // as it was (saved / printed kept). A note whose invoices all moved on is never reused.
  const keepBy = new Map((keepGroups || []).map((g) => [norm(g.vendor), g]));
  const groups = new Map();
  for (const row of rows) {
    if (norm(row.status) !== 'ceo approval') continue;
    const vendor = poInfo(row.po, row).vendor; if (!vendor) continue;
    const k = norm(vendor); if (!groups.has(k)) groups.set(k, { vendor, items: [] });
    groups.get(k).items.push({ po: String(row.po), key: String(row.key), inv: String(row.invNumber || row.invEntryID || row.key), value: String(row.invValue || ''), old: String(window.ibaSumNoteOf?.(row) || '') });
  }
  const out = [], names = new Set();
  for (const g of groups.values()) {
    const prev = keepBy.get(norm(g.vendor));
    if (prev && prev.note && g.items.some((x) => norm(x.old) === norm(prev.note))) names.add(norm(prev.note));
  }
  for (const g of groups.values()) {
    if (g.items.length < 2) continue; // single: untouched
    const prev = keepBy.get(norm(g.vendor));
    if (prev && prev.note && g.items.some((x) => norm(x.old) === norm(prev.note))) { // p740: note still on hold -> reuse it
      const added = g.items.filter((x) => norm(x.old) !== norm(prev.note)).length;
      if (!added) { out.push({ ...prev, items: g.items }); continue; }
      out.push({ vendor: g.vendor, note: prev.note, items: g.items, saved: false, printed: false, added, reprint: !!prev.printed });
      continue;
    }
    const olds = [...new Set(g.items.map((x) => norm(x.old)))];
    if (olds.length === 1 && olds[0]) continue; // already one note, nothing new: keep it
    const prefix = g.vendor.replace(/\s+/g, ' ').slice(0, 16).trimEnd(); let name = prefix + ' ' + sumcStamp(date), n = 1;
    while (names.has(norm(name))) name = prefix + ' ' + ++n + ' ' + sumcStamp(date);
    names.add(norm(name));
    out.push({ vendor: g.vendor, note: name, items: g.items, saved: false, printed: false });
  }
  return out.sort((a, b) => a.vendor.localeCompare(b.vendor));
}
// runs after each fresh office load: makes the set on (or after a missed) closing Saturday
async function sumcAuto() {
  if (!isSuperNow() || GUEST || !loadedAt || sumcBusy) return;
  const due = sumCloseDue(); if (!due.last) return;
  if (!sumcLoaded) await sumcLoad();
  if (SUMC && SUMC.date >= due.last) return;
  if (!SUMC) { SUMC = { date: due.last, baseline: true, saved: true, groups: [] }; try { await sumcSave(); } catch (_) {} return; } // first time: start from the next closing Saturday
  SUMC = { date: due.last, madeAt: Date.now(), by: meName(), saved: false, groups: sumcPlan(due.last) };
  try { await sumcSave(); } catch (e) { console.warn('Rafi summary close: not saved', e); }
  log(`Rafi collected the summary set for <b>${esc(sumcLabel(due.last))}</b>: ${SUMC.groups.length} vendor note${SUMC.groups.length === 1 ? '' : 's'} to combine. Review it in Needs your answer.`);
  paintBots?.(true);
}
function sumcOpen(remake) {
  if (!isSuperNow() || GUEST) { log('The summary set is for Super Admins.'); return; }
  if (!sumcLoaded) { sumcLoad().then(() => sumcOpen(remake)); return; }
  const due = sumCloseDue();
  if (remake) sumcRecollect();
  const set = SUMC;
  showList('Rafi · Summary set' + (set ? ' · ' + sumcLabel(set.date) : ''),
    `Every 2 business weeks. All CEO Approval invoices of the same vendor go into one new summary note; old notes on hold are merged and their names removed. Single invoices are left untouched. Next closing day: ${due.next ? sumcLabel(due.next) : '-'}.`, [], false);
  const panel = Q('.iba-off-popb'); panel.replaceChildren();
  const btn = (parent, label, fn, dis, cls) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'iba-off-sm' + (cls ? ' ' + cls : ''); b.textContent = label; b.disabled = !!dis; b.addEventListener('click', fn); parent.append(b); return b; };
  const bar = document.createElement('div'); bar.className = 'iba-off-btns'; panel.append(bar);
  if (!set || set.baseline) { panel.append('No summary set yet. The first one is made on ' + (due.next ? sumcLabel(due.next) : 'the next closing Saturday') + '.'); btn(bar, 'Make the set now', () => sumcOpen(true), !loadedAt); return; }
  if (!set.groups.length) panel.append(' Nothing to combine: no vendor has 2 or more CEO Approval invoices with a new or different note.');
  const status = new Map(rows.map((r) => [uid(r), r.status]));
  for (const g of set.groups) {
    const card = document.createElement('details'); card.open = !g.saved;
    const olds = [...new Set(g.items.map((x) => x.old).filter((x) => x && norm(x) !== norm(g.note)))];
    card.innerHTML = `<summary><b>${esc(g.vendor)}</b> · ${g.items.length} invoices → <b>${esc(g.note)}</b>${g.added && !g.saved ? ` · <b>+${g.added} new</b>` : ''}${g.printed ? ' · printed' : g.saved ? ' · saved' : ''}</summary>` +
      (g.reprint && !g.printed ? `<p><b>Printed before:</b> the paper no longer matches, print this note again.</p>` : '') +
      (olds.length ? `<p>Replaces: ${olds.map(esc).join(', ')}</p>` : '') +
      `<ul>${g.items.map((x) => `<li>PO ${esc(x.po)} · ${esc(x.inv)}${x.value ? ' · QAR ' + esc(money(x.value)) : ''}${x.old ? ' · was ' + esc(x.old) : ' · new'}${norm(status.get(x.po + '/' + x.key)) !== 'ceo approval' ? ' · <b>now ' + esc(status.get(x.po + '/' + x.key) || '?') + '</b>' : ''}</li>`).join('')}</ul>`;
    btn(card, 'Start printing', async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try {
        if (!window.ibaSummaryBatch?.printLockedGroup) throw new Error('Summary printing is unavailable.');
        const opened = await window.ibaSummaryBatch.printLockedGroup({ vendor: g.vendor, note: g.note, items: g.items }, close);
        if (opened && confirm('Did the complete summary print on A4 Color?')) { g.printed = true; await sumcSave(); }
      } catch (err) { alert(err.message); } finally { b.disabled = false; }
    }, !g.saved);
    panel.append(card);
  }
  const pending = set.groups.filter((g) => !g.saved).length;
  btn(bar, pending ? `Save ${pending} combined note${pending === 1 ? '' : 's'}` : 'All saved', () => sumcCommit(), !pending, 'is-go');
  // p740 (martin): two ways to collect again. Both pick up invoices newly in CEO Approval; a vendor whose note
  // from this set is still on hold gets the new invoices added to that same note.
  btn(bar, 'Collect again + save', () => sumcCollectGo(false), !loadedAt || sumcBusy);
  btn(bar, 'Collect again + start printing', () => sumcCollectGo(true), !loadedAt || sumcBusy);
}
function sumcRecollect() { // p740: re-plan, keeping the names (and saved / printed state) of notes in the set that are still on hold
  const keep = SUMC && !SUMC.baseline ? (SUMC.groups || []) : [];
  const date = sumCloseDue().today, groups = sumcPlan(date, keep);
  SUMC = { date, madeAt: Date.now(), by: meName(), saved: !groups.some((g) => !g.saved), groups };
  sumcSave().catch(() => {});
  return SUMC;
}
async function sumcCollectGo(print) {
  if (!isSuperNow() || GUEST || sumcBusy) return;
  if (!sumcLoaded) await sumcLoad();
  const set = sumcRecollect(), todo = set.groups.filter((g) => !g.saved);
  const joined = todo.filter((g) => g.added), fresh = todo.filter((g) => !g.added);
  const toPrint = () => set.groups.filter((g) => g.saved && !g.printed);
  const lines = [
    ...joined.map((g) => `+${g.added} new → ${g.note}${g.reprint ? ' (was printed: print again)' : ''}`),
    ...fresh.map((g) => `New note: ${g.note} (${g.items.length} invoices)`),
  ];
  if (!todo.length) {
    if (!print) { sumcOpen(); log('Rafi collected again: nothing new to combine. The set stays as it was.'); return; }
    if (!toPrint().length) { sumcOpen(); log('Rafi collected again: nothing new, and every saved note is already printed.'); return; }
  } else if (!confirm(`Rafi collected again:\n${lines.slice(0, 15).join('\n')}${lines.length > 15 ? `\n... and ${lines.length - 15} more` : ''}\n\nSave ${todo.length === 1 ? 'this note' : 'these ' + todo.length + ' notes'}${print ? ' and start printing' : ''}? Old note names on these invoices are replaced.`)) { sumcOpen(); return; }
  if (todo.length) await sumcCommit({ silent: true, noReopen: print });
  if (!print) return;
  const list = toPrint();
  if (!window.ibaSummaryBatch?.printLockedGroup) { alert('Summary printing is unavailable.'); sumcOpen(); return; }
  for (const g of list) {
    try {
      const opened = await window.ibaSummaryBatch.printLockedGroup({ vendor: g.vendor, note: g.note, items: g.items }, close);
      if (opened && confirm(`Did "${g.note}" print completely on A4 Color?`)) { g.printed = true; g.reprint = false; await sumcSave(); }
      else if (!opened) break;
    } catch (err) { alert(err.message); break; }
  }
  log(`Rafi printed ${list.filter((g) => g.printed).length} of ${list.length} summary note${list.length === 1 ? '' : 's'}.`);
  sumcOpen(); paintBots?.(true);
}
async function sumcCommit(opts = {}) {
  const set = SUMC, d1 = invDb(); if (!set || !d1 || sumcBusy) return;
  if (!opts.silent && !confirm('Save the combined summary notes? Old note names on these invoices are replaced.')) return;
  sumcBusy = true; const skipped = [], oldNames = new Set();
  try {
    for (const g of set.groups.filter((x) => !x.saved)) {
      const keep = [];
      for (const it of g.items) {
        const path = `invoice_entries/${it.po}/${it.key}`, inv = (await d1.ref(path).once('value')).val();
        if (!inv || norm(inv.status) !== 'ceo approval') { skipped.push(`PO ${it.po} ${it.inv} (${inv ? inv.status : 'deleted'})`); continue; }
        const old = String(window.ibaSumNoteOf?.(inv) || '');
        if (old && norm(old) !== norm(g.note)) oldNames.add(old);
        if (norm(old) !== norm(g.note)) {
          await d1.ref(path).update({ summaryNote: g.note, lastUpdated: TS(), updatedBy: meName() });
          try { await window.logInvoiceHistory?.(it.po, it.key, 'CEO Approval', `Combined into summary note ${g.note} by Rafi (AI Office)${old ? ' · was ' + old : ''}`); } catch (_) {}
          try { const all = G('allInvoiceData'); if (all && all[it.po] && all[it.po][it.key]) all[it.po][it.key].summaryNote = g.note; } catch (_) {}
          const r = rows.find((x) => String(x.po) === it.po && String(x.key) === it.key); if (r) r.summaryNote = g.note;
        }
        try { await window.saveInvoiceNoteToIndex?.(g.note, { po: it.po, invoiceKey: it.key, vendor: g.vendor, status: 'CEO Approval', invValue: inv.invValue, source: 'office-rafi' }); } catch (_) {}
        try {
          await G('updateInvoiceTaskLookup')?.(it.po, it.key, { ...inv, summaryNote: g.note }, inv.attention, { skipPaymentReadySync: true });
        } catch (error) { console.warn('[Rafi summary] Active note lookup update failed', it.po, error); }
        keep.push(it);
      }
      g.items = keep; g.saved = keep.length > 1; if (g.saved) delete g.added;
    }
    set.groups = set.groups.filter((g) => g.items.length > 1);
    set.saved = true; set.savedAt = Date.now(); await sumcSave();
    try { if (oldNames.size && window.imPruneEmptyInvoiceNotes) await window.imPruneEmptyInvoiceNotes([...oldNames]); } catch (_) {}
    window.__imInvoiceReportingDirty = true;
    void window.ibaSummaryBatch?.refreshActive(true);
    log(`Rafi saved ${set.groups.length} combined summary note${set.groups.length === 1 ? '' : 's'}${oldNames.size ? ` and removed ${oldNames.size} old note name${oldNames.size === 1 ? '' : 's'}` : ''}. Start printing is open.` + (skipped.length ? ` Left out (no longer CEO Approval): ${skipped.map(esc).join(', ')}.` : ''));
  } catch (e) { alert('Not all notes were saved: ' + (e.message || e)); }
  finally { sumcBusy = false; }
  if (!opts.noReopen) sumcOpen();
  paintBots?.(true);
}
// ===========================================================================================
// 18.0.0 patch 387 (martin): Rafi's CEO list. Every invoice in CEO Approval, by vendor:
//   Combine = vendors with 2+ of these invoices (kept for the combined summary note),
//   Single  = vendors with only 1 (can go to CEO Approval on its own now).
// Each tab prints as a plain A4 list (hidden frame, no new tab), so the paper pile can be sorted.
// ===========================================================================================
function ceoListGroups() {
  const by = new Map();
  for (const r of rows) {
    if (norm(r.status) !== 'ceo approval') continue; // martin: CEO Approval only
    const pi = poInfo(r.po, r), v = pi.vendor || 'Vendor not found', k = norm(v);
    if (!by.has(k)) by.set(k, { vendor: v, items: [] });
    by.get(k).items.push({ r, site: pi.site || '' });
  }
  const all = [...by.values()].sort((a, b) => a.vendor.localeCompare(b.vendor));
  all.forEach((g) => g.items.sort((a, b) => String(a.r.po).localeCompare(String(b.r.po)) || String(a.r.invNumber || '').localeCompare(String(b.r.invNumber || ''))));
  return { combine: all.filter((g) => g.items.length > 1), single: all.filter((g) => g.items.length === 1) };
}
function ceoListTable(groups, kind) {
  const tot = (g) => g.items.reduce((s, x) => s + (parseFloat(String(x.r.invValue || '').replace(/,/g, '')) || 0), 0);
  const body = groups.map((g) => g.items.map((x, i) => `<tr${i === 0 ? ' class="first"' : ''}><td>${i === 0 ? `<b>${esc(g.vendor)}</b>${kind === 'combine' ? `<br><small>${g.items.length} invoices · QAR ${esc(money(tot(g)))}</small>` : ''}` : ''}</td><td>${esc(x.r.po)}</td><td>${esc(x.r.invNumber || x.r.invEntryID || '')}</td><td>${esc(x.site)}</td><td class="n">${esc(money(x.r.invValue))}</td><td>${esc(window.ibaSumNoteOf?.(x.r) || '')}</td><td class="tick"></td></tr>`).join('')).join('');
  return `<table class="iba-ceo-t"><thead><tr><th>Vendor</th><th>PO</th><th>Invoice no.</th><th>Site</th><th class="n">Amount</th><th>Summary note</th><th>✓</th></tr></thead><tbody>${body || '<tr><td colspan="7">Nothing here.</td></tr>'}</tbody></table>`;
}
function ceoListPrint(kind) {
  const g = ceoListGroups()[kind], n = g.reduce((s, x) => s + x.items.length, 0);
  const title = kind === 'combine' ? 'CEO list · COMBINE (keep for the summary note)' : 'CEO list · SINGLE (can go to the CEO alone)';
  const day = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Qatar' });
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:A4;margin:10mm}body{font:11px Arial,sans-serif;color:#000}h1{font-size:15px;margin:0 0 2px}p{margin:0 0 8px;color:#333}
    table{width:100%;border-collapse:collapse}th,td{border:1px solid #888;padding:4px 5px;text-align:left;vertical-align:top}th{background:#e8e8e8}td.n,th.n{text-align:right}tr.first td{border-top:2px solid #000}td.tick{width:18px}small{color:#444}</style></head>
    <body><h1>${esc(title)}</h1><p>${esc(day)} · ${g.length} vendor${g.length === 1 ? '' : 's'} · ${n} invoice${n === 1 ? '' : 's'} · CEO Approval</p>${ceoListTable(g, kind)}</body></html>`;
  document.getElementById('iba-ceo-print')?.remove();
  const f = document.createElement('iframe'); f.id = 'iba-ceo-print'; f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
  document.body.appendChild(f);
  const d = f.contentDocument; d.open(); d.write(html); d.close();
  setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { log('Could not print: ' + esc(e.message || e)); } }, 250);
}
function openCeoList(tab = 'combine') { // p769: third tab 'md' = tick, Proceed, PDFs for MD Approval (js/iba-md-approval.js)
  if (!isSuperNow() || GUEST) { log('The CEO list is for Super Admins.'); return; }
  const G2 = ceoListGroups(), cnt = (k) => G2[k].reduce((s, x) => s + x.items.length, 0);
  showList('Rafi · CEO list', tab === 'md' ? 'Tick what may go to the MD, then press Proceed. Each group becomes one PDF for him to sign.' : 'Every invoice in CEO Approval, by vendor. Combine = the vendor has 2 or more: keep them for the combined summary note. Single = only one: it can go to the CEO on its own now.', [], false);
  const panel = Q('.iba-off-popb');
  panel.innerHTML = `<div class="iba-off-tabs"><button type="button" data-ceo-tab="combine" class="${tab === 'combine' ? 'on' : ''}">Combine · ${G2.combine.length} vendors · ${cnt('combine')} inv.</button><button type="button" data-ceo-tab="single" class="${tab === 'single' ? 'on' : ''}">Single · ${cnt('single')} inv.</button><button type="button" data-ceo-tab="md" class="${tab === 'md' ? 'on' : ''}">For MD · PDF</button>${tab === 'combine' ? '<button type="button" class="iba-off-sm" data-ceo-collect>Review &amp; combine now</button>' : ''}${tab === 'md' ? '' : '<button type="button" class="iba-off-sm" data-ceo-print>Print this tab</button>'}</div>${tab === 'md' ? '<div data-ceo-md></div>' : `<div class="iba-off-rows">${ceoListTable(G2[tab], tab)}</div>`}`;
  if (tab === 'md') { const host = panel.querySelector('[data-ceo-md]'); if (window.ibaMdApproval) window.ibaMdApproval.render(host, [...G2.combine, ...G2.single]); else host.textContent = 'This part did not load. Refresh the page.'; }
  panel.querySelectorAll('[data-ceo-tab]').forEach((b) => b.addEventListener('click', () => openCeoList(b.dataset.ceoTab)));
  panel.querySelector('[data-ceo-print]')?.addEventListener('click', () => ceoListPrint(tab));
  panel.querySelector('[data-ceo-collect]')?.addEventListener('click', () => sumcOpen(true));
}
function openOfficeBatch(posText, summary) {
  if (!isSuperNow() || GUEST) { log('Batch Entry is available to Super Admins.'); return; }
  const pos = new Set(posText.match(/\d+/g));
  const matches = rows.filter(r => pos.has(String(r.po)) &&
    (summary ? summaryEligible(r) : !CLOSED.test(String(r.status || '').trim())));
  if (!matches.length) { log('No matching invoices found for those POs.'); return; }
  reviewOfficeBatch(matches, summary ? 'Add to Summary list' : 'Add to invoice batch list',
    'Select the exact invoice rows. You can search another PO and add more to the same list.', '', summary);
}
function reviewOfficeBatch(matches, title, note, next, summary, requireUnassigned = false) {
  showList(title, note, matches, false);
  const choices = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = 'Invoices to add';
  choices.append(legend);
  const checked = matches.map(r => {
    const label = document.createElement('label');
    label.style.display = 'block';
    const input = document.createElement('input');
    input.type = 'checkbox';
    const vendor = poInfo(r.po, r).vendor;
    const amount = money(r.invValue);
    const detail = [`PO ${r.po}`, r.invNumber || r.invEntryID || r.key, vendor, amount && `QAR ${amount}`, r.status, r.attention && `Attention: ${r.attention}`];
    label.append(input, ' ' + detail.filter(Boolean).join(' · '));
    choices.append(label);
    return input;
  });
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'iba-off-sm';
  button.textContent = summary === undefined ? 'Add selected to Batch Entry' : 'Add selected to list';
  button.disabled = true;
  choices.addEventListener('change', () => { button.disabled = !checked.some(input => input.checked); });
  Q('.iba-off-popb').prepend(choices, button);
  button.addEventListener('click', async () => {
    if (!isSuperNow() || GUEST || button.disabled) return;
    if (summary !== undefined) {
      matches.filter((_, i) => checked[i].checked).forEach(row => {
        const existing = invoiceQueue.get(queueKey(row));
        if (!existing || summary) invoiceQueue.set(queueKey(row), { row, summary, requireUnassigned });
      });
      openInvoiceQueue();
      return;
    }
    if (!window.ibaAddToBatch) { log('Batch Entry is unavailable.'); return; }
    button.disabled = true;
    try {
      choices.disabled = true;
      const result = await window.ibaAddToBatch(matches.filter((_, i) => checked[i].checked)
        .map(r => ({ po: r.po, key: r.key, expectedStatus: r.status })));
      if (result.error) throw new Error(result.error);
      const added = result.added?.length || 0, existing = result.already_in_batch?.length || 0;
      const skipped = result.not_added?.length || 0;
      if (added || existing) close();
      const status = `${added} added, ${existing} already in Batch Entry, ${skipped} skipped. ` +
        (added || existing ? next : 'Refresh and check the current status.');
      if (added || existing) window.alert(status);
      else log(esc(status));
    } catch (error) { log(esc(error.message || String(error))); }
    finally { choices.disabled = false; button.disabled = !checked.some(input => input.checked); }
  });
}
function syncOfficeReceiptRow(row, saved) {
  const { po, key, status, attention } = row;
  byStatus[status] = (byStatus[status] || []).filter(item => item !== row);
  const old = norm(attention);
  if (old) byAtt[old] = (byAtt[old] || []).filter(item => item !== row);
  if (!saved) {
    rows = rows.filter(item => item !== row);
    return;
  }
  Object.assign(row, saved, { po, key });
  delete row.__t;
  (byStatus[row.status] ||= []).unshift(row);
  const next = norm(row.attention);
  if (next) (byAtt[next] ||= []).unshift(row);
}
async function saveReceivedInvoice(row, from, target, opt = {}) { // p317: opt.attention / opt.note = A key For Approval
  if (!isSuperNow() || GUEST) throw new Error('Receipt confirmation requires Super Admin access.');
  const ref = invDb().ref('invoice_entries/' + row.po + '/' + row.key);
  const original = (await ref.once('value')).val();
  if (original && window.ibaDna?.holdApproved?.(original)) throw new Error('DNA invoice: Ana stamps its ESN on the DN page and sends it on by herself.'); // p626
  if (!original || norm(original.status) !== from) {
    syncOfficeReceiptRow(row, original);
    paintSum();
    const error = new Error(original ? 'The saved status is ' + (original.status || 'blank') + '.' :
      'This invoice could not be found at its saved record.');
    error.receiptListChanged = true;
    throw error;
  }
  const fixedAttention = G('imBatchFixedAttentionForStatus');
  const attention = opt.attention || (typeof fixedAttention === 'function' && fixedAttention(target));
  if (!attention) throw new Error('The Batch Entry assignee for ' + target + ' could not be resolved.');
  const upd = { status: target, attention, statusChangedAt: TS(), releaseDate: today(),
    updatedAt: TS(), lastUpdated: TS(), updatedBy: meName() };
  if (opt.attention) { upd.remarks = target; upd.statusQueueAt = TS(); }
  if (target === 'For Approval' && typeof opt.urgent === 'boolean') {
    upd.urgent = opt.urgent;
    upd.urgentBy = opt.urgent ? meName() : null;
    upd.urgentAt = opt.urgent ? TS() : null;
  }
  const guard = await window.ibaApprovals?.prepareStatusSave?.(row.po, row.key, original, upd, target);
  if (guard?.ok === false) throw new Error(guard.message);
  const fingerprint = r => [r.status, r.attention, r.statusChangedAt].join('|');
  const result = await ref.transaction(current => {
    // Firebase can start an uncached transaction at null and retry with the server value.
    if (current === null) return null;
    if (fingerprint(current) === fingerprint(original)) return { ...current, ...upd };
  }, undefined, false);
  const saved = result.snapshot.val();
  if (!result.committed || !saved) {
    const current = (await ref.once('value')).val();
    syncOfficeReceiptRow(row, current); paintSum();
    const error = new Error('This invoice changed while you were confirming it.');
    error.receiptListChanged = true;
    throw error;
  }
  syncOfficeReceiptRow(row, saved);
  const jobs = [
    async () => { await G('updateInvoiceTaskLookup')?.(row.po, row.key, saved, original.attention); },
    async () => { await window.logInvoiceHistory?.(row.po, row.key, target, opt.note || ((from === 'report' ? 'Report received in AI Office by ' : from === 'approved' ? 'Approved invoice moved on in AI Office by ' : 'Physical receipt confirmed in AI Office by ') + meName())); },
    async () => { const r = await window.ibaPoFile?.liveAdd?.([{ po: row.po, inv: saved, key: row.key }], 'receipt'); if (r && (r.pulled.length || r.notFound.length)) pullLog(r, 'from the receipt'); } // p798
  ];
  const pending = await Promise.allSettled(jobs.map(run => run()));
  pending.forEach(item => { if (item.status === 'rejected') log('Invoice receipt follow-up: ' + esc(item.reason?.message || item.reason)); });
  paintSum();
  return pending.some(item => item.status === 'rejected');
}
function invoiceAccountsName(row, note) {
  const po = poInfo(row.po, row);
  const [year, month, date] = todayQ().split('-');
  if (note) return cutText(nameText(po.vendor || row.vendor_name || ''), 23) + ' ' + date + '-' +
    ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(month) - 1] + '-' + year;
  return nameText( // p409 (martin): always a fresh SRV name; an old one (sent to Accounts before, pulled back for CEO Approval) made it jump to With Accounts
    (year + month + date) + '-' + row.po + '-' + (row.invEntryID || 'INV-XX') + '-' +
    (po.site || row.site_name || 'N/A') + '-' + (cutText(nameText(po.vendor || row.vendor_name), 21) || 'Vendor'));
}
// p409: the SRV name must be new: not an SRV PDF that is already in DC Files\SRV, and not a name another invoice is
// already waiting for in SRV Releases (two notes of one vendor on one day). Else add -2, -3 ...
// p607 (martin): sending to SRV Releases (Space, F, ticked) never asks the print helper or reads DC Files\SRV: that read
// of the whole OneDrive SRV folder made every add take ~20 s. Here only the names other invoices are already waiting
// for are skipped (-2, -3). The folder is checked once, when you press Confirm and start in Sami's SRV scan batch:
// the helper refuses a name that is already a PDF in DC Files\SRV and the batch says which one.
async function freeSrvName(name, own = []) {
  const base = normalizeScanPdfName(name); if (!base || norm(base) === 'nil') return base;
  const mine = new Set(own);
  const waiting = (n) => rows.some((r) => !mine.has(r) && norm(r.status) === 'for accounts' && norm(r.srvName) === norm(n));
  for (let i = 1; i <= 9; i++) {
    const cand = i === 1 ? base : base + '-' + i;
    if (!waiting(cand)) return cand;
  }
  return base + '-' + Date.now().toString().slice(-4);
}
window.ibaFreeSrvName = freeSrvName;
let accountsHandoffBusy = false;
async function saveOfficeAccounts(group, requestedName, target) {
  if (!isSuperNow() || GUEST || accountsHandoffBusy) throw new Error('Another Accounts handoff is active or access is unavailable.');
  if (!requestedName) throw new Error('Enter the SRV filename before sending.');
  accountsHandoffBusy = true;
  try {
    const { note, items } = group, database = invDb();
    const validateSummary = async () => {
      if (!note) return;
      const vendors = new Set(items.map(row => norm(poInfo(row.po,row).vendor || row.vendor_name)));
      if (vendors.size !== 1 || vendors.has('')) throw new Error('Confirm that the summary is for one vendor before sending it to Accounts.');
      const getRefs = G('loadInvoiceNoteRefs');
      const refs = typeof getRefs === 'function' ? await getRefs(note) : [];
      const indexed = new Set(refs.map(r => uid({ po: r.po, key: r.invoiceKey })));
      if (indexed.size !== items.length || items.some(r => !indexed.has(uid(r)))) {
        throw new Error('The saved summary membership does not match this preview. Refresh or open the original Summary Note.');
      }
    };
    const verifyInvoices = () => Promise.all(items.map(async row => {
      const path = 'invoice_entries/' + uid(row);
      const current = (await database.ref(path).once('value')).val();
      if (!current || norm(current.status) !== 'ceo approval' || norm(window.ibaSumNoteOf?.(current)) !== norm(note)) {
        throw new Error('PO ' + row.po + ' changed. Refresh and review the current records.');
      }
      return { row, path, current };
    }));
    const [srvName, verified] = await Promise.all([
      freeSrvName(requestedName, items), verifyInvoices(), validateSummary()
    ]);
    const resolved = await Promise.all(verified.map(async ({ row, path, current }) => {
      const upd = { status: target, remarks: target, attention: target === 'For Accounts' ? meName() : '', srvName, releaseDate: today(), lastUpdated: TS(),
        updatedAt: TS(), statusChangedAt: TS(), statusQueueAt: TS(), updatedBy: meName(), approvalReturnOpen: false };
      const guard = await window.ibaApprovals?.prepareStatusSave?.(row.po, row.key, current, upd, upd.status);
      if (guard?.ok === false) throw new Error(guard.message);
      return { row, path, current, upd };
    }));
    if (note) {
      const paths = {};
      for (const { path, upd } of resolved) for (const [key,value] of Object.entries(upd)) paths[path+'/'+key] = value;
      await database.ref().update(paths);
    } else {
      const { path, current, upd } = resolved[0];
      // p392: Firebase first calls this with null when the record is not in the local copy; returning nothing then
      // cancelled the save ("The invoice changed before the Accounts handoff"). Return null so Firebase asks the server.
      const result = await database.ref(path).transaction(record => {
        if (record === null) return null;
        if (record && norm(record.status) === 'ceo approval' && !window.ibaSumNoteOf?.(record) &&
            record.lastUpdated === current.lastUpdated) return { ...record, ...upd };
      });
      if (!result.committed) throw new Error('The invoice changed before the Accounts handoff.');
    }
    const metadata = resolved.flatMap(({ row,current,upd }) => {
      const saved = { ...current,...upd };
      Object.assign(row,saved);
      byStatus[current.status] = (byStatus[current.status] || []).filter(item => item !== row);
      (byStatus[target] ||= []).unshift(row);
      const owner = norm(current.attention);
      if (owner) byAtt[owner] = (byAtt[owner] || []).filter(item => item !== row);
      if (upd.attention) (byAtt[norm(upd.attention)] ||= []).unshift(row);
      const local = G('allInvoiceData');
      if (local?.[row.po]?.[row.key]) Object.assign(local[row.po][row.key], saved);
      const effects = [
        () => G('updateInvoiceTaskLookup')?.(row.po,row.key,saved,current.attention),
        () => G('updateLinkedJobEntry')?.(row.po,row.key,upd.status,'Sent to Accounts in AI Office'),
        () => window.logInvoiceHistory?.(row.po,row.key,upd.status,note ? 'Sent via summary ' + note + ' in AI Office' : 'Sent as individual invoice in AI Office')
      ];
      if (note) effects.push(() => G('saveInvoiceNoteToIndex')?.(note, {
        po: row.po, invoiceKey: row.key, status: upd.status, vendor: poInfo(row.po,row).vendor || saved.vendor_name,
        site: saved.site_name, group: saved.group, srvName, invoiceDate: saved.invoiceDate,
        invValue: saved.invValue, amountPaid: saved.amountPaid, source: 'summary-note-update'
      }));
      return effects.map(effect => Promise.resolve().then(effect));
    });
    window.__imInvoiceReportingDirty = true;
    const errors = (await Promise.allSettled(metadata)).filter(result => result.status === 'rejected');
    for (const error of errors) log('Accounts handoff follow-up: ' + esc(error.reason?.message || error.reason));
    paintSum();
    return errors.length;
  } finally { accountsHandoffBusy = false; }
}

let invoiceTaskWindow;
const RECEIPT_TABS = ['report', 'approved', 'srv done', 'in process'];
const RELEASE_TABS = ['ceo approval', 'summary']; // p392 (martin): CEO Approval done -> Space = SRV Releases; F only skips CEO Approval
// p626 DNA (Delivery Note Approval, js/iba-office-dna.js): row tag in My invoice tasks
function dnaTag(row, t) {
  if (!row || !row.dna || typeof row.dna !== 'object') return '';
  if (t !== 'ceo approval' && t !== 'summary') return ' · DNA';
  const at = Number(row.dna.printedAt) || 0, seen = Number(localStorage.getItem('iba-dna-seen-v1') || 0);
  if (!at && row.dna.phoneAt) return ' · DNA · ESN in the PDF, no paper'; // p768
  if (!at) return ' · DNA · page 1 not printed yet';
  const d = new Date(at);
  return ' · DNA · printed ' + d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' + ((d.getHours() % 12) || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + (d.getHours() < 12 ? ' AM' : ' PM') + (at > seen ? ' · NEW' : '');
}
const DNA_NO_KEY = ['in process', 'for accounts', 'summary']; // p626: D = DNA works in every other tab
// p660 (Irwin): the scan folders move these on by themselves. Report / Approved / SRV Done wait for the delivery note scan
// (09 - DN), CEO Approval waits for the MD-signed SRV scan (05 - SRV). Space no longer moves them; D is gone.
const SCAN_WAIT_TABS = ['report', 'approved', 'srv done'], SCAN_SRV_TABS = ['ceo approval', 'summary'];
const scanFlowOn = () => !!(window.ibaScanFlow && window.ibaScanFlow.on());
function scanWaitNote(k) {
  return SCAN_SRV_TABS.includes(k) ? 'No Space needed: scan the MD-signed SRV into 05 - SRV (Multi for a summary note, Scan for a single). The bot moves it to With Accounts.'
    : 'No Space needed: scan its delivery note page into 09 - DN. The bot combines it and sends it on (' + (window.ibaScanFlow?.cooOn() ? 'COO Approval' : 'In Process') + ').';
}
const RECEIPT_NEXT = { report: 'In Process', approved: 'In Process', 'srv done': 'In Process', 'in process': 'CEO Approval', other: 'In Process' }; // p473 (martin): Other Open Invoices (e.g. Under Review) Space -> In Process // p310: what Space saves in each tab // p308 (martin): Report tab, received Report -> In Process (E.Ali)
function openMyInvoiceTasks(initial = '') { // p315: no tab given = IRIS front screen first
  if (!isSuperNow() || GUEST || root.hidden) return;
  if (invoiceTaskWindow?.open) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'iba-office-invoice-tasks';
  dialog.innerHTML = '<header><h2>My invoice tasks</h2><button type="button" class="iba-invtask-toiris" hidden>◉ Ask IRIS</button><button type="button" data-close aria-label="Close invoice tasks">×</button></header>' +
    '<section class="iba-invtask-iris"><canvas width="240" height="240" aria-hidden="true"></canvas><p class="iba-invtask-say" aria-live="polite">Hi, I am IRIS. Type a PO, invoice no., vendor or site and I will find it in your tasks.</p>' +
    '<form class="iba-invtask-ask"><input type="search" autocomplete="off" placeholder="PO, invoice no., vendor or site" aria-label="Ask IRIS"><button type="submit">Ask</button></form>' +
    '<div class="iba-invtask-scan"></div><div class="iba-invtask-found"></div><button type="button" class="iba-invtask-alltabs">Open all tabs</button></section>' +
    '<nav aria-label="Invoice task tabs"><p class="iba-invtask-total" hidden></p></nav><div class="iba-invtask-layout"><section class="iba-invtask-work">' +
    '<input type="search" aria-label="Search invoices" placeholder="Search this tab: PO, invoice, vendor or site"><p class="iba-invtask-help"></p>' +
    '<div class="iba-invtask-results"></div><div class="iba-invtask-action"></div><p class="iba-invtask-status" role="status"></p>' +
    '</section><section class="iba-invtask-preview"><div class="iba-invtask-docs"></div><div class="iba-invtask-paper">Select a record to preview.</div></section></div>';
  const q = selector => dialog.querySelector(selector), search = q('.iba-invtask-work input'), list = q('.iba-invtask-results');
  const paper = q('.iba-invtask-paper'), tools = q('.iba-invtask-docs'), action = q('.iba-invtask-action');
  const notice = q('[role=status]');
  let tab = initial, selection, busy = false;
  const ticked = new Set(); // p408 (martin): ticked invoices (uid) for one Space / A on several invoices of a PO
  const TICK_TABS = [...RECEIPT_TABS, 'ceo approval'];
  const EDIT_TABS = ['report', 'approved', 'srv done', 'in process', 'ceo approval']; // p457 (martin: site cut the amount before In Process): Report, Approved and SRV Done too // p409 (martin): correct Invoice Value / Amount Paid before sending
  const canTick = (group, k) => TICK_TABS.includes(k) && !group.note;
  function tickedGroups(k) { return groupsFor(k, '').filter(g => canTick(g, k) && ticked.has(uid(g.items[0]))); }
  const statusTabs = ['report', 'approved', 'srv done', 'in process', 'ceo approval', 'for accounts'];
  function button(host, label, run) {
    const el = document.createElement('button'); el.type = 'button'; el.textContent = label;
    el.addEventListener('click',run); host.append(el); return el;
  }
  function groupsFor(t, term) { // p311: one tab's matches (the smart search checks every tab)
    const grouped = new Map();
    for (const row of rows) {
      const note = window.ibaSumNoteOf?.(row) || '';
      if (t === 'summary') {
        if (!note) continue;
      } else if (t === 'other') {
        if (statusTabs.includes(norm(row.status)) || norm(row.status) === 'dna' || !window.ibaAccountsFlow?.canRelease(row)) continue;
      } else if (norm(row.status) !== t || (t === 'ceo approval' && note)) continue;
      if (t === 'approved' && window.ibaDna?.holdApproved?.(row)) continue; // p626: Ana handles approved DNA invoices
      if (t === 'approved' && (row.approvalDecision || {}).kind === 'ceo') continue; // p810: MD approved in the app = Rafi prints his ESN, then SRV Releases by itself
      const id = t === 'summary' ? norm(note) : uid(row), po = poInfo(row.po,row);
      const group = grouped.get(id) || { note: t === 'summary' ? note : '', items: [], label: t === 'summary' ? note : 'PO ' + row.po + ' · ' + (row.invNumber || row.invEntryID) + ' · ' + (po.vendor || '') + (money(row.invValue) ? ' · QAR ' + money(row.invValue) : '') + dnaTag(row, t) }; // p322: no "→ next" on rows (martin: confusing)
      group.items.push(row); grouped.set(id,group);
    }
    let found = [...grouped.values()].filter(group =>
      (t !== 'summary' || group.items.some(r => norm(r.status) === 'ceo approval')) &&
      (!term || norm(group.label).includes(term) || group.items.some(r => {
        const p = poInfo(r.po,r);
        return [r.po,r.invNumber,p.vendor,p.site].some(v => norm(v).includes(term));
      })));
    if (RECEIPT_TABS.includes(t) && /^\d+$/.test(term)) {
      const exact = found.filter(group => String(group.items[0].po) === term);
      if (exact.length) found = exact;
    }
    return found;
  }
  const TAB_ORDER = [...statusTabs.slice(0, -1), 'summary', 'for accounts', 'other'];
  const TAB_COLOR = { report: '#7FB05A', approved: '#E0B04F', 'srv done': '#5CC6C6', 'in process': '#A88BE0', 'ceo approval': '#D9A441', summary: '#8FB8DE' };
  const TAB_NAME = { report: 'Report', approved: 'Approved', 'srv done': 'SRV Done', 'in process': 'In Process', 'ceo approval': 'CEO Approval', summary: 'Summary Notes', 'for accounts': 'SRV Releases', other: 'Other Open Invoices' };
  function useTab(k) { // p312: a search hit from another tab: work in that tab without leaving the results
    if (tab === k) return; tab = k;
    for (const el of q('nav').querySelectorAll('button')) el.setAttribute('aria-pressed', String(el.dataset.task === k));
    q('.iba-invtask-help').textContent = helpFor(k);
  }
  function helpFor(k) {
    if (scanFlowOn() && SCAN_WAIT_TABS.includes(k)) return ['Waiting for the delivery note scan (09 - DN)', 'A = for approval', 'E = edit amounts', '↑/↓ = move'].join(' · '); // p660
    if (scanFlowOn() && SCAN_SRV_TABS.includes(k)) return ['Waiting for the MD-signed SRV scan (05 - SRV)', 'E = edit amounts', 'S = one invoice single (out of the note)', '↑/↓ = move'].join(' · ');
    const keys = RECEIPT_TABS.includes(k) ? ['Space = confirm to ' + RECEIPT_NEXT[k], 'A = for approval', 'X = tick several', 'E = edit amounts'] : RELEASE_TABS.includes(k) ? (k === 'summary' ? ['Type the summary note name or a PO in it, Enter, then Space = whole note to SRV Releases', 'S = one invoice single (out of the note)'] : ['Space = SRV Releases (single invoices only)', 'X = tick several', 'E = edit amounts']) : [];
    if (k === 'other') keys.push('Space = In Process');
    if (window.ibaDna && k === 'ceo approval') keys.push('P = reprint DNA page 1');
    if (TAB_ORDER.includes(k) && !RELEASE_TABS.includes(k)) keys.push(k === 'for accounts' ? 'F = SRV Releases options' : 'F = skip CEO Approval → SRV Releases');
    return [...keys, '↑/↓ = move'].join(' · ');
  }
  function canOpenAccounts(group, k) {
    if (k === 'summary' || k === 'ceo approval') return group.items.every((item) => norm(item.status) === 'ceo approval');
    return !group.note && !!window.ibaAccountsFlow?.canRelease(group.items[0]);
  }
  function openAccountsShortcut(group, index, k) {
    if (busy) return;
    if (RELEASE_TABS.includes(k)) { setNote('CEO Approval is done: press Space to send it to SRV Releases. F is only for skipping CEO Approval.', 'err'); return; }
    if (!canOpenAccounts(group, k)) {
      const row = group.items[0];
      const assignee = row?.attention ? ' · assigned to ' + row.attention : '';
      setNote('SRV Releases is unavailable: ' + (row?.status || 'no invoice status') + assignee + '.', 'err');
      return;
    }
    useTab(k);
    if (selection !== group) select(group);
    showAccountsOptions(group, index, k);
  }
  function rowsKeys(controls, found, tabOf) {
    controls.forEach((el,i) => el.onkeydown = event => {
      if ((event.key === 'e' || event.key === 'E') && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat && EDIT_TABS.includes(tabOf(i)) && !found[i].note) { // p409: E = edit amounts
        event.preventDefault(); useTab(tabOf(i)); if (selection !== found[i]) select(found[i]); editAmounts(found[i], i); return;
      }
      if ((event.key === 'x' || event.key === 'X') && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat && canTick(found[i], tabOf(i))) { // p408: X = tick / untick
        event.preventDefault(); useTab(tabOf(i)); toggleTick(found[i], i); return;
      }
      if (event.key === ' ' && !event.repeat && ticked.size && tickedGroups(tabOf(i)).length) { event.preventDefault(); useTab(tabOf(i)); runTicked(' '); return; }
      if ((event.key === 'a' || event.key === 'A') && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat && ticked.size && RECEIPT_TABS.includes(tabOf(i)) && tickedGroups(tabOf(i)).length) { event.preventDefault(); useTab(tabOf(i)); runTicked('a'); return; }
      if (event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) { const k = tabOf(i); useTab(k); if (RECEIPT_TABS.includes(k) || k === 'other') confirmReceipt(found[i],i); else if (RELEASE_TABS.includes(k)) releaseNow(found[i],i,k); else select(found[i]); }
      }
      if ((event.key === 'a' || event.key === 'A') && !event.ctrlKey && !event.metaKey && !event.altKey) { // p317 (martin): A = send for approval
        const k = tabOf(i);
        if (RECEIPT_TABS.includes(k) && !found[i].note) { event.preventDefault(); useTab(k); openSendTo(found[i],i); }
      }
      if (event.key.toLowerCase() === 'f' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat) {
        event.preventDefault(); openAccountsShortcut(found[i], i, tabOf(i));
      }
      if (event.key.toLowerCase() === 's' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat && tabOf(i) === 'summary' && found[i].note) { // p407 (martin): S = take one invoice out of the note, send it single
        event.preventDefault(); useTab('summary');
        if (found[i].items.length === 1) askSingle(found[i], found[i].items[0]);
        else { select(found[i]); action.querySelector('.iba-invtask-single')?.focus(); setNote('Pick the invoice with Tab, then press S to send it single.', 'ok'); }
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        (event.key === 'ArrowUp' ? controls[i-1] || search : controls[i+1] || el).focus();
      }
    });
  }
  function buildList(focus = -1) {
    const term = norm(search.value);
    markTabs(term);
    const found = groupsFor(tab, term);
    list.replaceChildren();
    if (!found.length) {
      list.textContent = term ? 'No match in this tab for "' + search.value.trim() + '". Press Enter to search all tabs.' : 'No matching records.';
      if (focus >= 0 && document.activeElement !== search) search.focus();
      return;
    }
    const controls = found.slice(0,150).map((group,index) => {
      const tickable = canTick(group, tab), on = tickable && ticked.has(uid(group.items[0]));
      const el = button(list, group.label + (group.note ? ' · ' + group.items.length + ' invoices' : ''),(event) => {
        if (tickable && (event.target.closest?.('.iba-invtask-tick') || event.ctrlKey)) { toggleTick(group, index); return; } // p408: click the box (or Ctrl+click) = tick
        select(group);
      });
      el.dataset.index = index;
      if (tickable) { // p457 (martin: "the tick box is so small"): a real 20 px box, not a text character
        const box = document.createElement('span'); box.className = 'iba-invtask-tick'; box.setAttribute('aria-hidden', 'true');
        box.innerHTML = on ? '<i class="fa-solid fa-check"></i>' : ''; el.prepend(box); el.setAttribute('aria-pressed', String(on)); }
      if (on) el.classList.add('is-ticked');
      return el;
    });
    rowsKeys(controls, found, () => tab);
    if (focus >= 0) controls[Math.min(controls.length-1,focus)]?.focus();
  }
  function showSummary(group) {
    window.ibaPdfPanel?.close();
    undockTools();
    paper.innerHTML = '<article><h3>Summary Note</h3><p>' + esc(group.note) + '</p><table><thead><tr><th>PO</th><th>Invoice</th><th>Status</th></tr></thead><tbody>' +
      group.items.map(r => '<tr><td>'+esc(r.po)+'</td><td>'+esc(r.invNumber || r.invEntryID)+'</td><td>'+esc(r.status)+'</td></tr>').join('') + '</tbody></table></article>';
  }
  // p316 (martin): INV / SRV switch buttons sit on the PDF title line (one line, more room for the paper)
  const previewSec = q('.iba-invtask-preview');
  function undockTools() { if (tools.parentElement !== previewSec) { previewSec.prepend(tools); tools.classList.remove('in-head'); } }
  function dockTools() { const h = paper.querySelector('#iba-pdfp .h'); if (h && tools.children.length && tools.children.length <= 3) { h.prepend(tools); tools.classList.add('in-head'); } }
  function showFile(row,kind) {
    undockTools();
    paper.replaceChildren();
    window.ibaPdfPanel?.open({ host: paper, kind, name: kind === 'SRV' ? row.srvName : row.invName,
      po: row.po, site: poInfo(row.po,row).site, invEntryID: row.invEntryID, title: kind + ' · PO ' + row.po });
    dockTools();
    for (const b of tools.children) b.setAttribute('aria-pressed', String(b.textContent === kind));
  }
  function readyForNextInvoice() {
    if (!dialog.open) return;
    selection = null; noteTotal();
    action.replaceChildren();
    window.ibaPdfPanel?.close();
    undockTools(); tools.replaceChildren();
    paper.textContent = 'Select a record to preview.';
    search.value = '';
    buildList();
    search.focus();
  }
  async function confirmReceipt(group,index) {
    if (busy) return;
    if (scanFlowOn() && SCAN_WAIT_TABS.includes(tab)) { setNote(scanWaitNote(tab), 'err'); return; } // p660
    busy = true;
    const target = RECEIPT_NEXT[tab] || 'In Process'; // p310
    setNote('Saving PO ' + group.items[0].po + '…', 'busy');
    try {
      const from = tab === 'other' ? norm(group.items[0].status) : tab; // p473: Other Open Invoices moves from its own status
      const pending = await saveReceivedInvoice(group.items[0],from,target, tab === 'other' ? { note: 'Moved ' + (group.items[0].status || '') + ' -> In Process in AI Office (Other Open Invoices) by ' + meName() } : {});
      setNote('✓ PO ' + group.items[0].po + ' saved as ' + target + (pending ? '. Check the office log for a pending follow-up.' : '.'), 'ok');
      readyForNextInvoice();
    } catch (e) {
      if (e.receiptListChanged) {
        if (selection === group) {
          selection = null; noteTotal();
          window.ibaPdfPanel?.close();
          undockTools(); tools.replaceChildren();
          paper.textContent = 'Select a record to preview.';
        }
        buildList(index);
      }
      setNote('✗ PO ' + group.items[0].po + ' not saved: ' + e.message, 'err');
    }
    finally { busy = false; }
  }
  function setNote(text, kind) { // p317: the result is big and coloured so it cannot be missed
    notice.textContent = text; notice.dataset.kind = kind || '';
    notice.classList.remove('is-flash'); void notice.offsetWidth; notice.classList.add('is-flash');
  }
  // ---- p317 (martin): "sorting hat" A key. In Process -> For Approval to E.Ali (COO); SRV Done / Report / Approved ->
  // the engineer IRIS learned from your past invoices of the same site (same vendor first), else pick from the approvers.
  function learnedEngineers(row) {
    const site = norm(poInfo(row.po,row).site || row.site_name), vendor = norm(poInfo(row.po,row).vendor || row.vendor_name);
    const score = new Map();
    for (const r of rows) {
      if (r === row) continue;
      const name = String(r.last_approver || r.approvalEngineer || (norm(r.status) === 'for approval' ? r.attention : '') || '').trim();
      if (!name || norm(poInfo(r.po,r).site || r.site_name) !== site) continue;
      const pts = (norm(poInfo(r.po,r).vendor || r.vendor_name) === vendor ? 3 : 1) + (dateOf(r) || 0) / 1e15;
      score.set(name, (score.get(name) || 0) + pts);
    }
    return [...score.entries()].sort((a,b) => b[1] - a[1]).map(x => x[0]);
  }
  async function openSendTo(group, index, many) {
    if (busy) return;
    const row = group.items[0];
    const batch = many && many.length > 1 ? many.map(g => g.items[0]) : null; // p408: ticked invoices, one person
    const from = tab;
    selection = group; action.replaceChildren();
    const box = document.createElement('div'); box.className = 'iba-invtask-sendto';
    const cooName = G('imBatchFindPersonByNameOrPosition')?.('', 'coo', '') || '';
    const learned = learnedEngineers(row);
    let people = [];
    try { people = (await window.ibaEsnFlow?.approvers?.()) || []; } catch (_) {}
    const names = [...new Set([...(tab === 'in process' && cooName ? [cooName] : []), ...learned, ...people.map(p => p.name)].filter(Boolean))];
    const pick = tab === 'in process' ? (cooName || names[0]) : (learned[0] || '');
    const why = n => n === cooName && tab === 'in process' ? 'COO' : learned.includes(n) ? 'IRIS: sent before for site ' + (poInfo(row.po,row).site || '') : (people.find(p => p.name === n)?.pos || '');
    box.innerHTML = '<b>' + (batch ? 'Send ' + batch.length + ' invoices (' + esc([...new Set(batch.map(r => 'PO ' + r.po))].join(', ')) + ')' : 'Send PO ' + esc(row.po)) + ' for approval to</b><select aria-label="Send for approval to"></select>' +
      '<label><input type="checkbox" class="iba-invtask-urgent"> Urgent</label>' +
      '<label><input type="checkbox" class="iba-invtask-notify"> Notify me when approved</label>' +
      '<button type="button" class="is-go">Send (Enter)</button><button type="button">Cancel (Esc)</button><small></small>';
    const sel = box.querySelector('select'), small = box.querySelector('small');
    if (!pick) sel.append(new Option('Choose the engineer…', ''));
    for (const n of names) { const o = new Option(n + (why(n) ? '  ·  ' + why(n) : ''), n); sel.append(o); }
    sel.value = pick || '';
    const urgentBox = box.querySelector('.iba-invtask-urgent');
    const notifyBox = box.querySelector('.iba-invtask-notify');
    urgentBox.checked = row.urgent === true;
    function urgencyChanged() {
      if (urgentBox.checked) notifyBox.checked = true;
      notifyBox.disabled = urgentBox.checked;
    }
    urgentBox.addEventListener('change', urgencyChanged); urgencyChanged();
    small.textContent = pick ? (learned[0] === pick && tab !== 'in process' ? 'IRIS picked ' + pick + ' (sent invoices for this site before).' : '') : 'IRIS has no engineer for this site yet. Choose one.';
    const [go, cancel] = box.querySelectorAll('button');
    const done = () => { action.replaceChildren(); list.querySelectorAll('button')[Math.min(index, list.children.length - 1)]?.focus(); };
    cancel.onclick = done;
    go.onclick = async () => {
      const to = sel.value; if (!to || busy) { if (!to) setNote('Choose who approves it first.', 'err'); return; }
      const urgent = urgentBox.checked;
      const watchApproval = urgent || notifyBox.checked;
      if (watchApproval && !window.ibaWatch?.watchApproval) { setNote('Approval notifications are unavailable. Reload and try again.', 'err'); return; }
      busy = true; go.disabled = true; setNote('Sending PO ' + row.po + ' to ' + to + '…', 'busy');
      try {
        let pending = false;
        for (const r of (batch || [row])) pending = (await saveReceivedInvoice(r, from, 'For Approval', { attention: to, urgent, note: 'Sent for ' + (urgent ? 'urgent ' : '') + 'approval to ' + to + ' in AI Office by ' + meName() })) || pending;
        if (batch) { batch.forEach(r => ticked.delete(uid(r))); ticked.clear(); }
        const notify = async () => { for (const r of (batch || [row])) await window.ibaWatch.watchApproval({ po: r.po, key: r.key, inv: r.invNumber,
          vendor: poInfo(r.po, r).vendor, site: poInfo(r.po, r).site, value: r.invValue, at: Number(r.statusChangedAt) || Date.now() }); };
        let notificationFailed = false;
        if (watchApproval) try { await notify(); } catch (error) { notificationFailed = true; console.warn('[ad hoc approval] notification', error); }
        setNote('✓ ' + (batch ? batch.length + ' invoices' : 'PO ' + row.po) + ' sent to ' + to + ' for ' + (urgent ? 'urgent ' : '') + 'approval.' +
          (notificationFailed ? ' Could not set your return alert. Use Retry alert.' : watchApproval ? ' You’ll be notified when it’s approved.' : '') +
          (pending ? ' Check the office log for a pending follow-up.' : ''), notificationFailed ? 'err' : 'ok');
        readyForNextInvoice();
        if (notificationFailed) {
          const retry = button(action, 'Retry alert', async () => {
            retry.disabled = true;
            try { await notify(); retry.remove(); setNote('You’ll be notified when it’s approved.', 'ok'); }
            catch (error) { retry.disabled = false; setNote('Could not set your return alert: ' + error.message, 'err'); }
          });
        }
        // p318 (martin): same WhatsApp as the invoice system's approval reminder ("pending your approval" + the approve link)
        const apv = window.ibaApprovals;
        if (apv?.whatsAppTo && apv.approvalMessage) button(action, 'WhatsApp ' + to + ' (approval link)', () => apv.whatsAppTo(to, apv.approvalMessage(to, (batch || [row]).map(r => ({ po: r.po, inv: r }))))).className = 'iba-invtask-wa';
        else if (window.ibaOfficeShare) button(action, 'WhatsApp ' + to, () => window.ibaOfficeShare(row.po, to)).className = 'iba-invtask-wa';
      } catch (e) {
        if (e.receiptListChanged) {
          selection = null; noteTotal(); action.replaceChildren(); window.ibaPdfPanel?.close(); undockTools(); tools.replaceChildren();
          paper.textContent = 'Select a record to preview.'; buildList(index);
          setNote(norm(row.status) === 'for approval' ? 'PO ' + row.po + ' is already For Approval' + (row.attention ? ' with ' + row.attention : '') + '. It was not sent again.' : 'PO ' + row.po + ' changed. ' + e.message, 'err');
        } else { setNote('✗ PO ' + row.po + ' not sent: ' + e.message, 'err'); go.disabled = false; }
      }
      finally { busy = false; }
    };
    box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target === sel) { e.preventDefault(); go.click(); } if (e.key === 'Escape' && !busy) { e.preventDefault(); e.stopPropagation(); done(); } });
    action.append(box); sel.focus();
  }
  async function releaseSave(group, k, nil) { // p392: shared by Space (CEO Approval done) and the F / options pop-up
    const row = group.items[0];
    const target = nil ? 'With Accounts' : 'For Accounts';
    if (RELEASE_TABS.includes(k)) {
      await saveOfficeAccounts(group, nil ? 'NIL' : invoiceAccountsName(row, group.note), target);
    } else {
      const previous = row.status;
      const saved = await window.ibaAccountsFlow.action(row, nil ? 'nil' : 'wait');
      Object.assign(row, saved);
      byStatus[previous] = (byStatus[previous] || []).filter((entry) => entry !== row);
      (byStatus[target] ||= []).unshift(row);
      paintSum();
    }
    return target;
  }
  async function releaseNow(group, index, k) { // p392 (martin): Space on a CEO-approved invoice / summary note = SRV Releases (waits for the scan)
    if (busy) return;
    if (scanFlowOn() && SCAN_SRV_TABS.includes(k)) { setNote(scanWaitNote(k), 'err'); return; } // p660
    const row = group.items[0];
    if (!canOpenAccounts(group, k)) { setNote('SRV Releases is unavailable: ' + (row?.status || 'no invoice status') + '.', 'err'); return; }
    const what = group.note ? 'Summary ' + group.note : 'PO ' + row.po;
    busy = true; setNote('Sending ' + what + ' to SRV Releases…', 'busy');
    try {
      await releaseSave(group, k, false);
      setNote('✓ ' + what + ' is in SRV Releases. It goes to With Accounts once the scanned SRV is renamed.', 'ok');
      readyForNextInvoice();
    } catch (e) {
      setNote('✗ ' + what + ' not sent: ' + e.message, 'err');
      if (selection === group) { selection = null; noteTotal(); action.replaceChildren(); window.ibaPdfPanel?.close(); undockTools(); tools.replaceChildren(); paper.textContent = 'Select a record to preview.'; }
      buildList(index);
    } finally { busy = false; }
  }
  function showAccountsOptions(group, index, k) {
    if (busy || !canOpenAccounts(group, k) || dialog.querySelector('.iba-srv-release-choice')) return;
    const row = group.items[0];
    const origin = document.activeElement;
    const popup = document.createElement('dialog');
    popup.className = 'iba-srv-release-choice';
    popup.setAttribute('aria-label', 'SRV Releases');
    popup.style.cssText = 'max-width:min(420px,90vw);padding:20px;border-radius:12px';
    popup.innerHTML = '<h3>SRV Releases</h3><p></p><div class="iba-invtask-action"></div><small>Tab to choose · Enter to confirm · Esc to cancel</small>';
    popup.querySelector('p').textContent = group.note ? group.note + ' · ' + group.items.length + ' invoices' : 'PO ' + row.po + ' · ' + (row.invNumber || row.invEntryID || 'Invoice');
    const choices = popup.querySelector('div');
    let savedChoice = false;
    const send = async (nil) => {
      if (busy || selection !== group) return;
      busy = true;
      choices.querySelectorAll('button').forEach((control) => { control.disabled = true; });
      setNote('Saving PO ' + row.po + '…', 'busy');
      try {
        const target = await releaseSave(group, k, nil);
        setNote('✓ Saved as ' + (nil ? target : 'SRV Releases'), 'ok');
        savedChoice = true; popup.close(); popup.remove();
        readyForNextInvoice();
      } catch (error) {
        setNote(error.message, 'err');
        if (error.accountsRecordChanged) {
          syncOfficeReceiptRow(row, error.accountsRecord); paintSum();
          savedChoice = true; popup.close(); popup.remove(); selection = null; noteTotal(); action.replaceChildren();
          window.ibaPdfPanel?.close(); undockTools(); tools.replaceChildren(); paper.textContent = 'Select a record to preview.';
          buildList(index); return;
        }
        popup.querySelector('small').textContent = error.message;
        choices.querySelectorAll('button').forEach((control) => { control.disabled = false; });
        (nil ? nilButton : waitButton)?.focus();
      } finally { busy = false; }
    };
    const waitButton = norm(row.status) === 'for accounts' ? null : button(choices, 'Wait for SRV PDF', () => send(false));
    const nilButton = button(choices, 'NIL — no scan → With Accounts', () => send(true));
    button(choices, 'Cancel', () => popup.close());
    popup.onkeydown = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!busy) popup.close(); return; }
      if (event.key !== 'Tab' || busy) return;
      const controls = [...choices.querySelectorAll('button:not(:disabled)')];
      const active = controls.indexOf(document.activeElement);
      const next = active < 0 ? (event.shiftKey ? controls.length - 1 : 0) : (active + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
      event.preventDefault(); controls[next]?.focus();
    };
    popup.oncancel = (event) => { if (busy) event.preventDefault(); };
    popup.onclose = () => { popup.remove(); if (!savedChoice && dialog.open) origin?.focus(); };
    dialog.append(popup); popup.showModal();
    (waitButton || nilButton).focus();
  }
  // p409 (martin): Invoice Value and Amount Paid can be wrong. Edit them here (CEO Approval / In Process) before Space.
  function editAmounts(group, index) {
    if (busy || dialog.querySelector('.iba-srv-release-choice')) return;
    const row = group.items[0], origin = document.activeElement;
    const clean = (v) => { const f = G('imMoneyText'); return typeof f === 'function' ? f(v) : String(v ?? '').replace(/[,\s]/g, ''); };
    const popup = document.createElement('dialog');
    popup.className = 'iba-srv-release-choice';
    popup.style.cssText = 'max-width:min(440px,90vw);padding:20px;border-radius:12px';
    popup.innerHTML = '<h3>Edit amounts</h3><p></p><form><label>Invoice Value<br><input name="invValue" inputmode="decimal" autocomplete="off"></label><br><label>Amount Paid<br><input name="amountPaid" inputmode="decimal" autocomplete="off"></label>' +
      '<div class="iba-invtask-action"><button type="submit" class="is-go">Save (Enter)</button><button type="button" data-x>Cancel (Esc)</button></div></form><small></small>';
    popup.querySelector('p').textContent = 'PO ' + row.po + ' · ' + (row.invNumber || row.invEntryID || '') + ' · ' + (poInfo(row.po, row).vendor || '');
    const form = popup.querySelector('form'), small = popup.querySelector('small');
    form.elements.invValue.value = money(row.invValue) || row.invValue || '';
    form.elements.amountPaid.value = money(row.amountPaid) || row.amountPaid || '';
    let saved = false;
    popup.querySelector('[data-x]').onclick = () => popup.close();
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (busy) return;
      const iv = clean(form.elements.invValue.value), ap = clean(form.elements.amountPaid.value);
      if ([iv, ap].some((v) => v !== '' && !/^-?\d+(\.\d+)?$/.test(v))) { small.textContent = 'Type numbers only, e.g. 12500.50'; return; }
      busy = true; form.querySelector('.is-go').disabled = true; small.textContent = 'Saving…';
      try {
        const database = invDb(), path = 'invoice_entries/' + uid(row);
        const current = (await database.ref(path).once('value')).val();
        if (!current || norm(current.status) !== norm(row.status)) throw new Error('PO ' + row.po + ' changed. Refresh and review the current record.');
        const oldIv = clean(current.invValue), oldAp = clean(current.amountPaid);
        if (iv === oldIv && ap === oldAp) { saved = true; popup.close(); setNote('No change for PO ' + row.po + '.', 'ok'); return; }
        const upd = { invValue: iv, amountPaid: ap, lastUpdated: TS(), updatedAt: TS(), updatedBy: meName() };
        await database.ref(path).update(upd);
        const after = { ...current, invValue: iv, amountPaid: ap };
        Object.assign(row, { invValue: iv, amountPaid: ap });
        try { const local = G('allInvoiceData'); if (local?.[row.po]?.[row.key]) Object.assign(local[row.po][row.key], { invValue: iv, amountPaid: ap }); } catch (_) {}
        const what = [iv !== oldIv ? 'Invoice Value ' + (money(oldIv) || '—') + ' → ' + (money(iv) || '—') : '', ap !== oldAp ? 'Amount Paid ' + (money(oldAp) || '—') + ' → ' + (money(ap) || '—') : ''].filter(Boolean).join(', ');
        try { await window.logInvoiceHistory?.(row.po, row.key, current.status, 'Amounts corrected in AI Office: ' + what); } catch (_) {}
        try { await G('updateInvoiceTaskLookup')?.(row.po, row.key, after, current.attention); } catch (error) { console.warn('[p409] task index', error); }
        const note = window.ibaSumNoteOf?.(after);
        if (note) try { await G('saveInvoiceNoteToIndex')?.(note, { po: row.po, invoiceKey: row.key, status: current.status, vendor: poInfo(row.po, row).vendor || after.vendor_name, site: after.site_name, invValue: iv, amountPaid: ap, source: 'office-edit-amounts' }); } catch (_) {}
        window.__imInvoiceReportingDirty = true;
        group.label = 'PO ' + row.po + ' · ' + (row.invNumber || row.invEntryID) + ' · ' + (poInfo(row.po, row).vendor || '') + (money(iv) ? ' · QAR ' + money(iv) : '');
        saved = true; popup.close();
        setNote('✓ PO ' + row.po + ': ' + what + '. Press Space when ready.', 'ok');
        buildList(index); select(group);
        list.querySelectorAll('button')[index]?.focus();
      } catch (error) { small.textContent = error.message; form.querySelector('.is-go').disabled = false; }
      finally { busy = false; }
    };
    popup.onkeydown = (event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!busy) popup.close(); } };
    popup.oncancel = (event) => { if (busy) event.preventDefault(); };
    popup.onclose = () => { popup.remove(); if (!saved && dialog.open) origin?.focus(); };
    dialog.append(popup); popup.showModal(); form.elements.invValue.select();
  }
  // p408 (martin): tick several invoices (X or click the box), then ONE Space / A does all the ticked ones.
  function toggleTick(group, index) {
    const id = uid(group.items[0]);
    if (ticked.has(id)) ticked.delete(id); else ticked.add(id);
    buildList(index + 1); // p457 (martin): after X or a click on the box, go to the next entry
    const n = tickedGroups(tab).length;
    setNote(n ? n + ' ticked · Space = all to ' + (RECEIPT_NEXT[tab] || 'SRV Releases (single)') + (RECEIPT_TABS.includes(tab) ? ' · A = all for approval' : '') : 'No invoices ticked.', 'ok');
    if (n) { // p457 (martin): a button too, so the ticked ones go without picking one of them first
      const go = document.createElement('button'); go.type = 'button'; go.className = 'iba-invtask-tickgo';
      go.textContent = 'Send ' + n + ' to ' + (RECEIPT_NEXT[tab] || 'SRV Releases') + ' (Space)';
      go.onclick = () => runTicked(' '); notice.append(' ', go); }
  }
  async function runTicked(key) {
    if (busy) return;
    const groups = tickedGroups(tab);
    if (!groups.length) return;
    if (key === 'a') { openSendTo(groups[0], 0, groups); return; }
    if (scanFlowOn() && (SCAN_WAIT_TABS.includes(tab) || SCAN_SRV_TABS.includes(tab))) { setNote(scanWaitNote(tab), 'err'); return; } // p660
    busy = true;
    const done = [], failed = [];
    try {
      for (const g of groups) {
        const row = g.items[0];
        setNote('Saving PO ' + row.po + ' (' + (done.length + 1) + ' of ' + groups.length + ')…', 'busy');
        try {
          if (RECEIPT_TABS.includes(tab)) await saveReceivedInvoice(row, tab, RECEIPT_NEXT[tab] || 'In Process');
          else await releaseSave({ note: '', items: [row] }, tab, false); // CEO Approval: each one single, own SRV name
          done.push(row); ticked.delete(uid(row));
        } catch (e) { failed.push('PO ' + row.po + ' ' + (row.invNumber || '') + ': ' + e.message); }
      }
    } finally { busy = false; }
    const to = RECEIPT_TABS.includes(tab) ? RECEIPT_NEXT[tab] || 'In Process' : 'SRV Releases';
    if (failed.length) { setNote('✓ ' + done.length + ' saved as ' + to + '. ✗ ' + failed.join(' · '), 'err'); buildList(); return; }
    ticked.clear();
    setNote('✓ ' + done.length + ' invoices saved as ' + to + '.', 'ok');
    readyForNextInvoice();
  }
  // p407 (martin): a summary note that was never meant to combine. S takes ONE invoice out of the note
  // (summaryNote cleared + noSummary so an old dated Note no longer counts) and sends it single to SRV Releases
  // with a single SRV name. The other invoices stay in the note.
  function askSingle(group, item) {
    if (busy || dialog.querySelector('.iba-srv-release-choice')) return;
    const origin = document.activeElement;
    const popup = document.createElement('dialog');
    popup.className = 'iba-srv-release-choice';
    popup.style.cssText = 'max-width:min(440px,90vw);padding:20px;border-radius:12px';
    popup.innerHTML = '<h3>Send single</h3><p></p><div class="iba-invtask-action"></div><small>Enter to confirm · Esc to cancel</small>';
    popup.querySelector('p').textContent = 'Take PO ' + item.po + ' · ' + (item.invNumber || item.invEntryID || 'invoice') + ' out of "' + group.note + '" and send it single to SRV Releases?' + (group.items.length > 1 ? ' The other ' + (group.items.length - 1) + ' stay in the note.' : '');
    const choices = popup.querySelector('div');
    let done = false;
    const go = button(choices, 'Send single to SRV Releases', async () => {
      go.disabled = true;
      try { await sendSingle(group, item); done = true; popup.close(); }
      catch (error) { popup.querySelector('small').textContent = error.message; setNote('✗ PO ' + item.po + ' not sent: ' + error.message, 'err'); go.disabled = false; }
    });
    button(choices, 'Cancel', () => popup.close());
    popup.onkeydown = (event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!busy) popup.close(); } };
    popup.oncancel = (event) => { if (busy) event.preventDefault(); };
    popup.onclose = () => { popup.remove(); if (!done && dialog.open) origin?.focus(); };
    dialog.append(popup); popup.showModal(); go.focus();
  }
  async function sendSingle(group, item) {
    if (busy) throw new Error('Another save is running.');
    busy = true; setNote('Taking PO ' + item.po + ' out of ' + group.note + '…', 'busy');
    try {
      const database = invDb(), path = 'invoice_entries/' + uid(item);
      const current = (await database.ref(path).once('value')).val();
      if (!current || norm(current.status) !== 'ceo approval' || norm(window.ibaSumNoteOf?.(current)) !== norm(group.note)) throw new Error('PO ' + item.po + ' changed. Refresh and review the current record.');
      const upd = { summaryNote: '', noSummary: true, lastUpdated: TS(), updatedAt: TS(), updatedBy: meName() };
      await database.ref(path).update(upd);
      Object.assign(item, { summaryNote: '', noSummary: true });
      try { const local = G('allInvoiceData'); if (local?.[item.po]?.[item.key]) Object.assign(local[item.po][item.key], { summaryNote: '', noSummary: true }); } catch (_) {}
      try { // its pointer in the note index, so the rest of the note still matches when sent with Space
        const keyOf = G('imNoteIndexKey'), base = G('IM_NOTE_INDEX_PATH') || 'invoice_note_index';
        if (typeof keyOf === 'function') {
          const refsRef = database.ref(base + '/' + keyOf(group.note) + '/refs');
          const refs = (await refsRef.once('value')).val() || {};
          for (const [rk, r] of Object.entries(refs)) if (String(r?.po) === String(item.po) && String(r?.invoiceKey || r?.key) === String(item.key)) await refsRef.child(rk).remove();
          if (window.imPruneEmptyInvoiceNotes) await window.imPruneEmptyInvoiceNotes([group.note]);
        }
      } catch (error) { console.warn('[p407] note index', error); }
      try { await window.logInvoiceHistory?.(item.po, item.key, current.status, 'Removed from summary note ' + group.note + ' in AI Office (sent single)'); } catch (_) {}
      group.items = group.items.filter((row) => row !== item);
      busy = false;
      await releaseSave({ note: '', items: [item] }, 'ceo approval', false);
      setNote('✓ PO ' + item.po + ' is out of the note and in SRV Releases as a single invoice (' + (item.srvName || 'SRV name saved') + ').', 'ok');
      selection = null; noteTotal(); action.replaceChildren();
      if (group.items.length) select(group); else { window.ibaPdfPanel?.close(); undockTools(); tools.replaceChildren(); paper.textContent = 'Select a record to preview.'; }
      buildList(0);
    } finally { busy = false; }
  }
  function noteTotal() { // p487 (martin): combined summary note = QAR total + count top right, to check it is the correct set
    const box = q('.iba-invtask-total'), g = selection;
    if (!box) return;
    if (!g || !g.note || !g.items?.length) { box.hidden = true; box.textContent = ''; return; }
    const val = (r) => parseFloat(String(r.invValue == null ? '' : r.invValue).replace(/,/g, ''));
    const total = g.items.reduce((t, r) => t + (Number.isFinite(val(r)) ? val(r) : 0), 0), none = g.items.filter((r) => !Number.isFinite(val(r))).length;
    box.innerHTML = '<small>' + g.items.length + ' invoice' + (g.items.length === 1 ? '' : 's') + (none ? ' · <em>' + none + ' without amount</em>' : '') + '</small><b>QAR ' + esc(money(total) || '0.00') + '</b>';
    box.title = g.note + ': total of ' + g.items.length + ' invoices';
    box.hidden = false;
  }
  function select(group) {
    if (busy) return;
    selection = group; noteTotal();
    const row = group.items[0];
    tools.replaceChildren(); action.replaceChildren();
    if (group.note) {
      button(tools,'Summary details',() => showSummary(group));
      if (hasPdf(row.srvName) && group.items.every(item => norm(item.srvName) === norm(row.srvName))) {
        button(tools,'Saved SRV PDF',() => showFile(row,'SRV'));
      }
      for (const item of group.items) button(tools,'INV · ' + (item.invNumber || item.po),() => showFile(item,'INV'));
      showSummary(group);
    } else {
      button(tools,'INV',() => showFile(row,'INV'));
      if (hasPdf(row.srvName)) button(tools,'SRV',() => showFile(row,'SRV'));
      showFile(row,'INV');
    }
    if (!group.note && EDIT_TABS.includes(tab)) button(action, 'Edit amounts (E)', () => editAmounts(group, 0));
    if (canOpenAccounts(group, tab) && RELEASE_TABS.includes(tab)) {
      button(action, 'SRV Releases (Space)', () => releaseNow(group, 0, tab));
      button(action, 'NIL / other options', () => showAccountsOptions(group, 0, tab));
      if (group.note && tab === 'summary') for (const item of group.items) { // p407: S = this one invoice single
        const b = button(action, 'S · send single: PO ' + item.po + ' · ' + (item.invNumber || item.invEntryID || ''), () => askSingle(group, item));
        b.className = 'iba-invtask-single';
        b.onkeydown = (event) => { if (event.key.toLowerCase() === 's' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat) { event.preventDefault(); askSingle(group, item); } };
      }
    } else if (canOpenAccounts(group, tab)) button(action, (tab === 'for accounts' ? 'SRV Releases (F)' : 'Skip CEO Approval → SRV Releases (F)'), () => showAccountsOptions(group, 0, tab));
    else if (!group.note && window.ibaAccountsFlow?.canSend(row.status)) {
      const owner = document.createElement('p');
      owner.textContent = row.attention ? 'Currently assigned to ' + row.attention + '.' : 'This invoice has no assignee.';
      action.append(owner);
    }
    if (tab === 'for accounts' && hasPdf(row.srvName)) button(action, 'Copy SRV name', async () => {
      try { await navigator.clipboard.writeText(row.srvName); setNote('Copied SRV name.', 'ok'); }
      catch (_) { setNote('Clipboard access was blocked.', 'err'); }
    });
  }
  for (const key of TAB_ORDER) {
    const label = TAB_NAME[key];
    const tabButton = button(q('nav'),'',() => {
      if (busy) return;
      tab = key; selection = null; noteTotal(); ticked.clear(); tools.replaceChildren(); action.replaceChildren(); notice.textContent = ''; if (!keepTerm) search.value = ''; keepTerm = false; // p312/p315: a tab click shows that tab's list (IRIS keeps the searched words)
      undockTools(); window.ibaPdfPanel?.close(); paper.textContent = 'Select a record to preview.';
      for (const el of q('nav').querySelectorAll('button')) el.setAttribute('aria-pressed',String(el === tabButton));
      q('.iba-invtask-help').textContent = helpFor(key); // p316/p317: short (martin)
      tabButton.title = RECEIPT_NEXT[key] ? 'Space here moves to ' + RECEIPT_NEXT[key] : '';
      buildList(); search.focus();
    });
    tabButton.dataset.task = key;
    // p322 (martin): tab = where the invoice IS now (big); the next step is small underneath; found count badge
    tabButton.innerHTML = '<b>' + esc(label) + '</b>' + (RECEIPT_NEXT[key] ? '<small>Space → ' + esc(RECEIPT_NEXT[key]) + '</small>' : '<small>view</small>') + '<i class="iba-invtask-hits" hidden></i>';
    tabButton.style.setProperty('--fold', TAB_COLOR[key] || '#3880a4');
  }
  function markTabs(term) { // p322: tabs where the search found invoices light up in their colour with the count
    for (const el of q('nav').querySelectorAll('button[data-task]')) {
      const n = term ? groupsFor(el.dataset.task, term).length : 0, badge = el.querySelector('.iba-invtask-hits');
      el.classList.toggle('is-found', n > 0); if (badge) { badge.hidden = !n; badge.textContent = n; }
    }
  }
  // ---- p315 (martin): IRIS first. Type a PO -> the orb thinks, the tab cabinets light up, then the tabs where it
  // is show as folders. Click one -> the full view (list + preview) on that tab, filtered to what you typed.
  let keepTerm = false, irisT = 0, irisRun = 0, backTab = ''; // p406: backTab = the tab you were on before IRIS (for the way back)
  const irisBox = q('.iba-invtask-iris'), say = q('.iba-invtask-say'), irisIn = q('.iba-invtask-ask input'), scanBox = q('.iba-invtask-scan'), foundBox = q('.iba-invtask-found');
  let orb = null; try { orb = irisOrb(q('.iba-invtask-iris canvas')); } catch (_) {}
  function goFull(k, term) {
    clearTimeout(irisT); irisRun++; dialog.classList.remove('is-hunting');
    dialog.dataset.stage = 'full'; q('.iba-invtask-toiris').hidden = false;
    keepTerm = !!term; search.value = term || '';
    q('nav [data-task="' + k + '"]')?.click();
    if (term) { notice.textContent = 'IRIS found it here.'; list.querySelector('button')?.classList.add('is-hit'); }
  }
  function goIris() { backTab = dialog.dataset.stage === 'full' ? tab : ''; dialog.dataset.stage = 'iris'; q('.iba-invtask-toiris').hidden = true; undockTools(); window.ibaPdfPanel?.close(); orb?.set('idle'); irisIn.focus(); irisIn.select(); }
  function irisLook(raw) {
    const term = norm(raw); clearTimeout(irisT); const run = ++irisRun;
    foundBox.replaceChildren(); scanBox.replaceChildren();
    if (!term) { dialog.classList.remove('is-hunting'); orb?.set('idle'); say.textContent = 'Type a PO, invoice no., vendor or site and I will find it in your tasks.'; return; }
    orb?.set('think'); say.textContent = 'Looking for "' + raw.trim() + '" in your tasks…';
    if (window.ibaOfficeInfo?.paintCabinetScan) {
      window.ibaOfficeInfo.paintCabinetScan(scanBox, TAB_ORDER.map(k => TAB_NAME[k]));
      scanBox.querySelectorAll('.oi-cab').forEach((c, i) => c.style.setProperty('--oi-scan-color', TAB_COLOR[TAB_ORDER[i]] || '#afc3d2'));
    }
    dialog.classList.add('is-hunting');
    irisT = setTimeout(() => {
      if (run !== irisRun) return;
      dialog.classList.remove('is-hunting'); scanBox.replaceChildren();
      const hits = TAB_ORDER.map(k => ({ k, found: groupsFor(k, term) })).filter(x => x.found.length);
      if (!hits.length) { // p320 (martin): say where it is now instead of just "not found" (e.g. sent For Approval with A)
        orb?.set('idle');
        const else_ = rows.filter(r => String(r.po) === raw.trim() || norm(r.invNumber) === term).slice(0, 4);
        const where = else_.length ? 'It is not in your tabs now. ' + else_.map(r => 'PO ' + r.po + ((r.invNumber || r.invEntryID) ? ' · ' + (r.invNumber || r.invEntryID) : '') + ' is ' + (r.status || 'no status') + (r.attention ? ' with ' + r.attention : '')).join('; ') + '. ' : 'It is not in your tabs. ';
        if (!else_.length) { // p462 (martin): not found at all -> it may have been handed over by hand: offer a new entry (or the IRIS search)
          const t = raw.trim(), asPo = nePoRow(nePo(t)) ? nePo(t) : '';
          say.textContent = 'I can’t find "' + t + '" in your invoices. Was it handed to you directly?';
          const add = document.createElement('button'); add.type = 'button'; add.className = 'iba-invtask-fold iba-invtask-newentry'; add.style.setProperty('--fold', '#2f9e6b');
          add.innerHTML = '<b><i class="fa-solid fa-file-circle-plus"></i> Add new entry</b><small>' + (asPo ? 'PO ' + esc(asPo) : 'Invoice no. ' + esc(t)) + '</small>';
          add.addEventListener('click', () => { dialog.close(); openNewEntry(asPo ? { po: asPo } : { inv: t }); });
          const ask = document.createElement('button'); ask.type = 'button'; ask.className = 'iba-invtask-fold'; ask.style.setProperty('--fold', '#3880a4');
          ask.innerHTML = '<b>Search in IRIS</b><small>all records</small>';
          ask.addEventListener('click', () => { const back = { tab: backTab, term: t }; dialog.close(); try { irisAsk(irisLookup(t) || t); irisBackToTasks(back); } catch (e) { log('IRIS: ' + esc(e.message || e)); } });
          foundBox.append(add, ask); add.focus();
          return;
        }
        // p321/p323 (martin): not in a tab -> the AI Office IRIS workspace looks it up (not the Invoice System panel)
        say.textContent = where + 'Opening it in IRIS…'; orb?.set('think');
        setTimeout(() => {
          if (run !== irisRun || !dialog.open) return;
          const back = { tab: backTab, term: raw.trim() }; // p406 (martin): IRIS gets a way back to My Invoice Tasks
          dialog.close();
          try { irisAsk(irisLookup(raw.trim()) || raw.trim()); irisBackToTasks(back); }
          catch (e) { log('IRIS: ' + esc(e.message || e)); }
        }, 1400);
        return;
      }
      orb?.set('speak'); setTimeout(() => { if (run === irisRun) orb?.set('idle'); }, 1600);
      const n = hits.reduce((t, x) => t + x.found.length, 0);
      say.textContent = 'Found ' + n + ' match' + (n === 1 ? '' : 'es') + (hits.length > 1 ? ' in ' + hits.length + ' tabs' : ' in ' + TAB_NAME[hits[0].k]) + '. Pick a folder to open it.';
      hits.forEach(({ k, found }, i) => {
        const f = document.createElement('button'); f.type = 'button'; f.className = 'iba-invtask-fold'; f.style.setProperty('--fold', TAB_COLOR[k] || '#3880a4'); f.style.animationDelay = i * 120 + 'ms';
        f.innerHTML = '<b>' + esc(TAB_NAME[k]) + '</b><small>' + (RECEIPT_NEXT[k] ? 'Space → ' + esc(RECEIPT_NEXT[k]) : 'view') + '</small><em>' + found.length + ' found</em><span>' + esc(found[0].label) + (found.length > 1 ? ' …' : '') + '</span>';
        f.addEventListener('click', () => goFull(k, raw.trim()));
        f.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); (f.nextElementSibling || f).focus(); } if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); (f.previousElementSibling || irisIn).focus(); } });
        foundBox.append(f);
      });
      if (hits.length === 1) foundBox.firstChild?.classList.add('is-hit');
      { // p471 (martin): found PO can still get a new entry (another invoice handed over by hand)
        const t = raw.trim(), p = nePo(t), asPo = p && (nePoRow(p) || rows.some(r => String(r.po) === p)) ? p : '';
        const add = document.createElement('button'); add.type = 'button'; add.className = 'iba-invtask-fold iba-invtask-newentry'; add.style.setProperty('--fold', '#2f9e6b'); add.style.animationDelay = hits.length * 120 + 'ms';
        add.innerHTML = '<b><i class="fa-solid fa-file-circle-plus"></i> Add new entry</b><small>' + (asPo ? 'PO ' + esc(asPo) : 'new invoice') + '</small>';
        add.addEventListener('click', () => { dialog.close(); openNewEntry(asPo ? { po: asPo } : {}); });
        add.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); (add.previousElementSibling || irisIn).focus(); } });
        foundBox.append(add);
      }
    }, TAB_ORDER.length * 200 + 500);
  }
  irisIn.addEventListener('input', () => {
    clearTimeout(irisT); irisRun++; dialog.classList.remove('is-hunting');
    foundBox.replaceChildren(); scanBox.replaceChildren(); orb?.set('idle');
    say.textContent = irisIn.value.trim() ? 'Press Enter to search your tasks.' : 'Type a PO, invoice no., vendor or site and press Enter.';
  });
  q('.iba-invtask-ask').addEventListener('submit', (e) => { e.preventDefault(); cmdHistAdd(irisIn.value); irisLook(irisIn.value); });
  irisIn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' && foundBox.firstChild && !e.altKey) { const hist = cmdHistList(); if (!hist.length || irisIn.value) { e.preventDefault(); e.stopPropagation(); foundBox.firstChild.focus(); } } }, true);
  cmdHistKeys(irisIn);
  q('.iba-invtask-alltabs').addEventListener('click', () => goFull(tab, ''));
  q('.iba-invtask-toiris').addEventListener('click', goIris);
  search.oninput = () => buildList();
  search.onkeydown = event => {
    const query = search.value.trim();
    if (!event.isComposing && event.key === ' ' && !query && !event.ctrlKey && !event.metaKey && !event.altKey && ticked.size && tickedGroups(tab).length) { // p457: Space with ticks, from the empty search box too
      event.preventDefault(); if (!busy && !event.repeat) runTicked(' '); return; }
    if (!event.isComposing && event.key.toLowerCase() === 'f' && !event.ctrlKey && !event.metaKey && !event.altKey && /^\d+$/.test(query)) {
      const found = groupsFor(tab, norm(query));
      const matches = found.filter(group => group.items.some(row => String(row.po) === query));
      if (matches.length) {
        event.preventDefault();
        if (busy || event.repeat) return;
        if (matches.length > 1) { setNote('More than one invoice matches. Press ↓ to pick the invoice first.', 'err'); return; }
        const group = matches[0];
        openAccountsShortcut(group, found.indexOf(group), tab); return;
      }
    }
    if (!event.isComposing && event.key === ' ' && !event.ctrlKey && !event.metaKey && !event.altKey && RELEASE_TABS.includes(tab) && /^\d+$/.test(query)) {
      event.preventDefault(); if (busy || event.repeat) return;
      const one = groupsFor(tab, norm(query)).filter(group => group.items.some(row => String(row.po) === query));
      const inNote = !one.length && tab === 'ceo approval' ? groupsFor('summary', norm(query)).find(g => g.items.some(r => String(r.po) === query)) : null;
      if (one.length === 1) releaseNow(one[0], 0, tab);
      else if (inNote) setNote('PO ' + query + ' is in summary note ' + inNote.note + '. Use the Summary Notes tab to send the whole note together.', 'err');
      else setNote(one.length ? one.length + ' records match. Pick one with ↓ first.' : 'No CEO Approval record found for PO ' + query + '.', 'err');
      return;
    }
    // p317: 67428 stayed In Process because Space was pressed in this box (it typed a space). With a PO typed and
    // exactly one invoice found, Space confirms it and A sends it for approval, straight from here.
    if (!event.isComposing && (event.key === ' ' || event.key === 'a' || event.key === 'A') && !event.ctrlKey && !event.metaKey && !event.altKey &&
        (RECEIPT_TABS.includes(tab) || (tab === 'other' && event.key === ' ')) && /^\d+$/.test(search.value.trim())) {
      const one = groupsFor(tab, norm(search.value));
      if (one.length === 1 && !one[0].note) { event.preventDefault(); if (busy || event.repeat) return; if (event.key === ' ') confirmReceipt(one[0],0); else openSendTo(one[0],0); return; }
      if (ticked.size && tickedGroups(tab).length) { event.preventDefault(); if (!busy && !event.repeat) runTicked(event.key === ' ' ? ' ' : 'a'); return; } // p408
      if (event.key === ' ') { event.preventDefault(); setNote(one.length ? one.length + ' invoices match. Press ↓, tick the ones you need with X, then Space (or A).' : 'No invoice found for ' + search.value.trim() + '.', 'err'); return; }
    }
    // p392 (martin): Summary Notes tab = search by the summary note name (or any PO in it). Enter on exactly one note
    // opens it with all its invoices; Space then sends the whole note to SRV Releases.
    if (!event.isComposing && event.key === 'Enter' && tab === 'summary' && query) {
      const notes = groupsFor('summary', norm(query));
      if (notes.length === 1) { event.preventDefault(); if (busy) return; select(notes[0]); list.querySelector('button')?.focus();
        setNote('Summary ' + notes[0].note + ' · ' + notes[0].items.length + ' invoices' + (q('.iba-invtask-total b') && !q('.iba-invtask-total').hidden ? ' · ' + q('.iba-invtask-total b').textContent : '') + '. Press Space to send them all to SRV Releases.', 'ok'); return; }
    }
    if (event.isComposing || (event.key !== 'Enter' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    if (busy) return;
    const firstMatch = list.querySelector('button');
    if (firstMatch) firstMatch.focus();
    else if (event.key === 'Enter' && search.value.trim()) { goIris(); irisIn.value = search.value.trim(); irisLook(irisIn.value); }
  };
  async function runDna(key) { // p626: D = DNA (Ana's DNA list), P = reprint DNA page 1 (CEO Approval)
    const groups = tickedGroups(tab).length ? tickedGroups(tab) : selection && !selection.note ? [selection] : [];
    const picked = groups.map(g => g.items[0]).filter(Boolean);
    if (!picked.length) { setNote(key === 'd' ? 'Select an invoice first (X ticks several), then press D.' : 'Select or tick DNA invoices first, then press P.', 'err'); return; }
    busy = true; setNote(key === 'd' ? 'Adding ' + picked.length + ' to the DNA list…' : 'Reprinting page 1…', 'busy');
    try {
      if (key === 'd') {
        const res = await window.ibaDna.mark(picked);
        ticked.clear();
        setNote((res.done ? '✓ ' + res.done + ' on Ana’s DNA list (status DNA).' : 'Nothing added.') + (res.skipped.length ? ' ✗ ' + res.skipped.join(' · ') : ''), res.skipped.length ? 'err' : 'ok');
        buildList();
      } else {
        const res = await window.ibaDna.reprint(picked);
        setNote((res.n ? '✓ Page 1 reprinted for ' + res.n + '.' : '') + (res.errors.length ? ' ✗ ' + res.errors.join(' · ') : ''), res.errors.length ? 'err' : 'ok');
      }
    } catch (error) { setNote(error.message || String(error), 'err'); }
    finally { busy = false; }
  }
  dialog.addEventListener('keydown', event => {
    const k = event.key.toLowerCase();
    if ((k !== 'd' && k !== 'p') || !window.ibaDna || event.defaultPrevented || event.isComposing || event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
        event.target.closest('input, textarea, select, [contenteditable], .iba-srv-release-choice, .iba-invtask-sendto')) return;
    if (k === 'd') return; // p660 (Irwin): no D any more, the delivery note scan decides
    if (k === 'p' && tab !== 'ceo approval') return;
    event.preventDefault(); if (!busy) runDna(k);
  });
  dialog.addEventListener('keydown', event => { // p457 (martin): ticked invoices + Space anywhere in the window (not while typing) = send them all
    if (event.key !== ' ' || event.defaultPrevented || event.isComposing || event.repeat || event.ctrlKey || event.metaKey || event.altKey || !ticked.size || !tickedGroups(tab).length ||
        event.target.closest('input, textarea, select, [contenteditable], .iba-srv-release-choice, .iba-invtask-sendto')) return;
    event.preventDefault(); runTicked(' ');
  });
  dialog.addEventListener('keydown', event => { // p392: Space with a CEO-approved record selected (preview focused) = SRV Releases
    if (event.key !== ' ' || event.defaultPrevented || event.isComposing || event.repeat || event.ctrlKey || event.metaKey || event.altKey || !selection || !RELEASE_TABS.includes(tab) ||
        event.target.closest('input, textarea, select, button, [contenteditable], .iba-srv-release-choice, .iba-invtask-sendto')) return;
    event.preventDefault(); releaseNow(selection, 0, tab);
  });
  dialog.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.repeat || event.key.toLowerCase() !== 'f' || event.ctrlKey || event.metaKey || event.altKey || !selection ||
        event.target.closest('input, textarea, select, [contenteditable], .iba-srv-release-choice, .iba-invtask-sendto')) return;
    event.preventDefault(); openAccountsShortcut(selection, 0, tab);
  });
  q('[data-close]').onclick = () => { if (!busy) dialog.close(); };
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  dialog.onclose = () => { window.ibaPdfPanel?.close(); try { orb?.stop(); } catch (_) {} clearTimeout(irisT); irisRun++; dialog.remove(); invoiceTaskWindow = null; };
  root.append(dialog); invoiceTaskWindow = dialog; dialog.showModal();
  if (initial) { dialog.dataset.stage = 'full'; q('.iba-invtask-toiris').hidden = false; q('nav [data-task="' + initial + '"]')?.click(); }
  else { tab = 'srv done'; q('nav [data-task="srv done"]')?.click(); goIris(); }
}
function openAdminTasks(name) {
  if (!isSuperNow() || GUEST) { log('Admin tasks are available to Super Admins. Type "my tasks" to see your own work.'); return; }
  const assignees = Object.keys(byAtt);
  const query = norm(name);
  const matches = assignees.includes(query) ? [query] : assignees.filter((person) => person.includes(query));
  if (query && matches.length !== 1) {
    log(matches.length ? 'More than one assignee matches. Type the full name.' : 'No open invoice tasks found for ' + esc(name) + '.');
    return;
  }
  const tasks = query ? byAtt[matches[0]] : assignees.flatMap((person) => byAtt[person]);
  showList(query ? `Active invoice tasks · ${tasks[0].attention}` : 'Admin tasks',
    'Open invoices with an Attention assignee. Search to narrow the list.',
    tasks.slice().sort((a, b) => dateOf(b) - dateOf(a)), false);
}
let invoiceViewBack = null;
function returnFromInvoiceMonitor() {
  if (!invoiceViewBack) return;
  invoiceViewBack.parentElement.remove();
  invoiceViewBack = null;
  root.classList.remove('iba-off-monitor-open');
  document.body.classList.add('iba-office-on');
}
function openInvoiceMonitor() {
  if (root.hidden || invoiceViewBack) return;
  window.ibaDesk?.close();
  window.ibaOfficeStopArmourCue?.();
  closeLoungeJukebox();
  hidePop();
  root.classList.add('iba-off-monitor-open');
  document.body.classList.remove('iba-office-on');
  const frame = document.createElement('div');
  frame.className = 'iba-off-monitor-frame';
  invoiceViewBack = document.createElement('button');
  invoiceViewBack.type = 'button';
  invoiceViewBack.className = 'iba-off-monitor-back';
  invoiceViewBack.textContent = 'Back to Office';
  invoiceViewBack.addEventListener('click', returnFromInvoiceMonitor);
  frame.appendChild(invoiceViewBack);
  document.body.appendChild(frame);
  invoiceViewBack.focus();
}
window.ibaOfficeOpenInvoiceMonitor = openInvoiceMonitor;
function openMyDesk() { if (!window.ibaDesk) return false; window.ibaDesk.open({ inOffice: true }); return true; }
// p176: My Desk tiles / tools call back into the office (Super Admin only)
window.ibaOfficeDesk = {
  openCab: (id) => { const c = CABS.find((q) => q.id === id); if (c) openCab(c); },
  tool: async (k) => { if (!isSuperNow() || GUEST) return;
    if (k === 'csv') return exportRinaCsv();
    if (k === 'accounts-csv') return copyAccountsCsv();
    if (k === 'scan-inv') return openUnderReview(); // p805
    if (k === 'queue') return checkWaitingPullOut();
    if (k === 'pull') { const file = window.ibaPoFile; if (file && file.openLive) return file.openLive({ host: root }); if (file && file.openList) return file.openList({ host: root }); log('The PO Pull Out list is not loaded on this page.'); } }
};
// p176: "what can I do" = the commands for this person's position (Super Admin gets the bot commands too)
function officeCommandEntries() {
  const entries = [
    ['My desk', 'Open your desk.', 'my desk'],
    ['My active tasks', 'Show work assigned to you.', 'my tasks'],
    ['Print Bot', 'Find an invoice document or print a PDF.', 'open print bot'],
    ['Search records', 'Find matching records.', value => value, 'PO, invoice, vendor or site']
  ];
  if (reportAllowed()) entries.push(
    ['PO report', 'Open the A4 report for one PO.', value => 'po report ' + value, 'PO number'],
    ['Vendor report', 'Open the vendor report.', value => 'vendor report ' + value, 'Vendor name']);
  if (isSuperNow() && !GUEST) entries.push(
    ['My invoice tasks', 'Confirm receipts and send invoices to Accounts.', 'open my invoice tasks'],
    ['Hafiz drawer', 'View Reception invoice entries.', 'hafiz drawer'],
    ['Request original PO from Hafiz', 'Prepare a WhatsApp message to Reception.', 'request original po from hafiz'],
    ['Open batch', 'Find and pick invoice rows for Batch Entry.', 'open batch'],
    ['Add PO to batch', 'Choose which invoices to add.', value => 'add PO ' + value + ' to batch', 'PO number'],
    ['Batch and summary lists', 'Review your queued invoices and summaries.', 'batch list'],
    ['Start summary printing', 'Print reviewed and saved summary notes.', 'start summary printing'],
    ['Prepare PO summary', 'Review eligible invoices for a PO.', value => 'prepare summary for PO ' + value, 'PO number'],
    ['Summary set', 'Every 2 business weeks: combine CEO Approval invoices of the same vendor into one note.', 'summary set'],
    ['CEO list', 'CEO Approval by vendor: Combine and Single tabs, printable.', 'ceo list'],
    ['Rafi’s summary queue', 'Review For Summary and CEO Approval groups.', 'Rafi collect summary notes'],
    ['Print today’s summary notes', 'Open today’s summary print list.', 'print today’s summary notes'],
    ['Print summary notes', 'Open the CEO Approval summary print list.', 'print summary notes'],
    ['Report received', 'Confirm Report invoices you received and move them to In Process.', 'open reports'],
    ['Approved invoices', 'Move Approved invoices on to In Process.', 'open approved'],
    ['SRV Done receipts', 'Confirm physical receipts and move them to In Process.', 'open srv done receipts'],
    ['In Process returns', 'Confirm COO-signed returns and move them to CEO Approval.', 'open in process returns'],
    ['Admin tasks', 'Show open invoice tasks across assignees.', 'admin tasks'],
    ['Tasks for a person', 'Show one assignee’s active tasks.', value => 'show ' + value + ' tasks', 'Person’s name'],
    ['Under Review', 'Open your Under Review invoices (Rina’s set) to check, fill in or open each one.', 'under review'],
    ['Copy invoice no.', 'Copy a PO’s invoice no. for the SRV.', value => 'copy ' + value, 'PO number'],
    ['Collect Reception entries', 'Run Rina’s collection.', 'rina collect'],
    ['Collect matching entries', 'Run Rina’s collection for a specific PO, vendor, or site.', value => 'rina collect ' + value, 'PO, vendor, or site'],
    ['Return today’s entries to Hafiz', 'Review and confirm before returning them.', 'rina return today’s to hafiz'],
    ['Reassign returned entries', 'Review and confirm a new recipient.', value => 'reassign returned to ' + value, 'Recipient’s name'],
    ['Search all cabinets', 'Find a vendor, site, person, or PO.', value => 'find ' + value, 'Vendor, site, person, or PO'],
    ['Call a bot', 'Choose who to call to your office.', value => 'call ' + value, 'Bot', ['Rina','Sami','Rafi','Ana']],
    ['Under Review CSV', 'Copy the saved Under Review list for Excel.', 'under review csv'],
    ['Check PO pull-outs', 'Find POs waiting to be pulled.', 'which po do i need to pull']);
  return entries;
}
const invoiceTaskCommand = /^(?:(?:open|show(?: me)?) )?(?:my )?invoice tasks[.!?]*$/i;
function invoiceReceiptCommand(text) {
  if (/^reports?[.!?]*$/i.test(text) && window.ibaReportsBot?.allowed?.()) return ''; // p633 (Irwin): plain "report" = Reports bot; "report tab" / "my reports" still open the Report tab
  if (/^(?:(?:open|show) )?(?:my )?reports?(?: (?:received|receipts|tab|list))?[.!?]*$/i.test(text)) return 'report'; // p308
  if (/^(?:(?:open|show) )?(?:my )?approved(?: (?:invoices?|tab|list))?[.!?]*$/i.test(text)) return 'approved'; // p310
  if (/^(?:(?:open|show) )?srv done(?: receipts)?[.!?]*$/i.test(text)) return 'srv done';
  if (/^(?:(?:open|show) )?in process(?: returns)?[.!?]*$/i.test(text)) return 'in process';
  return '';
}
const myCommandsRequest = /^(?:show (?:me )?(?:my )?commands|my commands|commands|cmds?|what can i do|\?)[.!?]*$/i;
function canIrisUploadStock() {
  return !GUEST && isSuperNow() && typeof msCanUploadStockCSV === 'function' && msCanUploadStockCSV();
}
function openMyCommands(runIris = openIrisWorkspace) {
  if (root.hidden || document.getElementById('iba-office-my-commands')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'iba-office-my-commands';
  dialog.setAttribute('aria-labelledby', 'iba-office-my-commands-title');
  const header = document.createElement('header');
  const title = document.createElement('h2');
  title.id = 'iba-office-my-commands-title';
  title.textContent = 'My commands';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.addEventListener('click', () => dialog.close());
  header.append(title, close);
  dialog.append(header);
  const parameters = document.createElement('form');
  parameters.className = 'iba-command-parameters';
  parameters.hidden = true;
  const menu = document.createElement('div');
  function run(action, phrase) {
    dialog.close();
    Promise.resolve().then(() => action(phrase)).catch(error => log(esc(error.message || error)));
  }
  function askForCommand(title, prompt, options, build, action) {
    menu.hidden = true;
    parameters.replaceChildren();
    const heading = document.createElement('h3'); heading.textContent = title;
    const label = document.createElement('label'); label.textContent = prompt;
    const field = document.createElement(options ? 'select' : 'input'); field.required = true;
    if (options) for (const value of options) field.add(new Option(value,value));
    label.append(field);
    const submit = document.createElement('button'); submit.type = 'submit'; submit.textContent = 'Run';
    const back = document.createElement('button'); back.type = 'button'; back.textContent = 'Back to commands';
    back.onclick = () => { parameters.hidden = true; menu.hidden = false; menu.querySelector('button')?.focus(); };
    parameters.append(heading,label,submit,back);
    parameters.onsubmit = event => {
      event.preventDefault();
      const value = field.value.trim();
      if (value) run(action,build(value));
    };
    parameters.hidden = false;
    field.focus();
  }
  const addSection = (heading, entries, action) => {
    if (!entries.length) return;
    const label = document.createElement('h3'); label.textContent = heading;
    const list = document.createElement('ul');
    for (const [name, description, phrase, prompt, options] of entries) {
      const item = document.createElement('li');
      const control = document.createElement('button');
      control.type = 'button'; control.textContent = name;
      control.addEventListener('click', () => {
        if (prompt) askForCommand(name,prompt,options,phrase,action);
        else run(action,phrase || name);
      });
      const info = document.createElement('span'); info.textContent = description;
      item.append(control,info); list.append(item);
    }
    menu.append(label,list);
  };
  const iris = [];
  if (!GUEST && isSuperNow()) {
    iris.push(['What can I print tomorrow?', 'Review print readiness.'], ['Open documents', 'Search or review selected files.']);
    if (window.ibaOfficeChequeReport) iris.push(['Cheque report', 'Run the read-only Outlook report.']);
    if (canIrisUploadStock()) iris.push(['Upload Material Stock CSV', 'Choose and review a stock file before importing.']);
  }
  addSection('IRIS', iris, runIris);
  addSection('AI Office', officeCommandEntries(), command);
  dialog.append(menu,parameters);
  root.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
}
function openOfficeIris() {
  if (!window.ibaAssistant?.open) { log('IRIS is unavailable on this page.'); return; }
  try {
    window.ibaAssistant.open();
    const panel = document.getElementById('iba-ai-panel');
    if (!panel || panel.hidden) { log('IRIS is unavailable for your current access.'); return; }
    panel.style.setProperty('z-index', '2147480060', 'important');
    panel.querySelector('textarea, input')?.focus({ preventScroll: true });
  } catch (error) {
    console.warn('Office: IRIS could not open', error);
    log('IRIS could not open. Refresh and try again.');
  }
}
async function buildIrisReportPdf(report) {
  const library = await window.ibaOfficePrint?.pdfLib();
  if (!library) throw new Error('The PDF tool is unavailable.');
  const pdf = await library.PDFDocument.create();
  pdf.setTitle('IRIS file review');
  const canvas = document.createElement('canvas');
  canvas.width = 1190;
  canvas.height = 1684;
  const ctx = canvas.getContext('2d');
  const margin = 80, lineHeight = 30, maxWidth = canvas.width - 2 * margin;
  let y = 0, pageNumber = 0;
  function startPage() {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#102e47';
    ctx.font = 'bold 36px Arial, sans-serif';
    ctx.fillText('IRIS file review', margin, 108);
    ctx.font = '23px Arial, sans-serif';
    y = 165;
  }
  async function finishPage() {
    ctx.fillStyle = '#526477';
    ctx.fillText('Page ' + ++pageNumber, margin, canvas.height - 54);
    const image = await pdf.embedPng(canvas.toDataURL('image/png'));
    const page = pdf.addPage([595.28, 841.89]);
    page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
  }
  startPage();
  for (const paragraph of report.split('\n')) {
    let line = '';
    for (const character of paragraph + '\n') {
      if (character !== '\n' && ctx.measureText(line + character).width <= maxWidth) {
        line += character;
        continue;
      }
      if (y > canvas.height - 112) { await finishPage(); startPage(); }
      ctx.fillStyle = '#192b3b';
      ctx.fillText(line, margin, y);
      y += lineHeight;
      line = character === '\n' ? '' : character;
    }
  }
  await finishPage();
  return pdf.save();
}
function drawingRevisionEvidence(fileName, text) {
  const base = fileName.replace(/\.pdf$/i, '');
  const fileNumber = base.match(/(?:^|[\s_])([A-Z0-9]+(?:-[A-Z0-9]+){0,8}-\d{2,})(?=$|[\s_])/i)?.[1];
  const numbers = new Set(Array.from(text.matchAll(/\b(?:drawing|sheet)\s+(?:no\.?|number|id)\s*[:#]?\s*([A-Z0-9]+(?:[-./][A-Z0-9]+)*)/gi),
    match => match[1].toUpperCase()).filter(value => /\d/.test(value)));
  if (fileNumber) numbers.add(fileNumber.toUpperCase());
  const fromName = base.match(/(?:^|[\s_-])rev(?:ision)?[ ._-]*([A-Z]?\d{1,3}|[A-Z])(?:$|[\s_-])/i)?.[1];
  const fromText = new Set(Array.from(text.matchAll(/\brev(?:ision)?[.\s:_-]+([A-Z]?\d{1,3}|[A-Z])\b/gi), match => match[1].toUpperCase()));
  // An explicit filename revision can identify an issue when the title block lists the revision history.
  if (fromName && fromText.size > 0 && !fromText.has(fromName.toUpperCase())) {
    return { number: numbers.size === 1 ? [...numbers][0] : '', revision: '', problem: 'Filename and PDF revision text differ' };
  }
  return {
    number: numbers.size === 1 ? [...numbers][0] : '',
    revision: fromName?.toUpperCase() || (fromText.size === 1 ? [...fromText][0] : ''),
    problem: numbers.size > 1 ? 'Conflicting drawing numbers' : ''
  };
}
function drawingRegisterLines(records) {
  const groups = new Map(), unclear = [];
  for (const record of records) {
    if (!record.number || !record.revision || record.problem) { unclear.push(record); continue; }
    if (!groups.has(record.number)) groups.set(record.number, []);
    groups.get(record.number).push(record);
  }
  const rank = revision => {
    const numeric = /^([A-Z]?)(\d+)$/.exec(revision);
    return numeric ? [numeric[1] + '#', Number(numeric[2])] : ['letters', revision.charCodeAt(0)];
  };
  const report = [`Drawing revision register · ${records.length} PDFs checked`, `${groups.size} drawing numbers with readable revision evidence · ${unclear.length} files need review`];
  for (const [number, files] of [...groups].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))) {
    const family = new Set(files.map(file => rank(file.revision)[0]));
    files.sort((a, b) => rank(b.revision)[1] - rank(a.revision)[1]);
    const tied = files.filter(file => rank(file.revision)[1] === rank(files[0].revision)[1]);
    const latest = family.size === 1 && tied.length === 1 ? 'Latest found: Rev ' + files[0].revision :
      'Review needed: duplicate latest revision or mixed revision formats';
    report.push('', number + ' · ' + latest);
    for (const file of files) report.push('  Rev ' + file.revision + ' · ' + file.path);
  }
  if (unclear.length) {
    report.push('', 'Needs review');
    for (const file of unclear) report.push('  ' + file.path + ' · ' + (file.problem || 'Drawing number or revision could not be confirmed'));
  }
  return report;
}
function irisInvoiceSearch(rows, phrase) {
  const query = norm(phrase).replace(/[^\p{L}\p{N}# -]+/gu, ' ').trim();
  const po = query.match(/\b(?:po|lpo)\s*#?\s*(\d{4,7})\b/)?.[1] || query.match(/^(\d{4,7})$/)?.[1];
  const site = query.match(/\b(?:site|project)\s*#?\s*([a-z]{0,4}[- ]?\d{1,5})\b/)?.[1];
  const siteKey = value => norm(value).replace(/[^a-z0-9]/g, '');
  const terms = query.replace(/\b(?:po|lpo)\s*#?\s*\d{4,7}\b/g, '')
    .replace(/\b(?:site|project)\s*#?\s*[a-z]{0,4}[- ]?\d{1,5}\b/g, '')
    .split(/\s+/).filter(word => word && !/^(iris|what|happened|to|find|search|show|me|all|the|invoices?|for|at|of|from|please|vendor|supplier|which|by|can|you|i|need|look|up|do|we|have|about)$/.test(word) && word !== po);
  if (!po && !site && !terms.length) return [];
  return rows.map(row => ({ row, ...poInfo(row.po, row) })).filter(({ row, vendor, site: rowSite }) => {
    if ((po && String(row.po) !== po) || (site && siteKey(rowSite) !== siteKey(site))) return false;
    const haystack = norm([vendor, rowSite, row.po, row.invNumber, row.invEntryID, row.status].join(' '));
    return terms.every(word => haystack.includes(word));
  }).sort((a, b) => dateOf(b.row) - dateOf(a.row));
}
window.ibaOfficeCanNewEntry = () => isSuperNow() && !GUEST; // p471: IBA Information / IRIS PO header + New entry
window.ibaOfficeNewEntry = (o) => { if (!isSuperNow() || GUEST) return false; openNewEntry(o || {}); return true; };
window.ibaReleaseDate = (row) => irisReleaseDate(row); // p467: IBA Information shows it too
function irisReleaseDate(row) {
  const raw = row.releaseDate;
  const value = String(raw ?? '').trim();
  if (!value) return '';
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const formatted = /^(\d{4})-([a-z]{3})-(\d{2})$/i.exec(value);
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  if (formatted) {
    const month = months.find(name => name.toLowerCase() === formatted[2].toLowerCase());
    return month ? formatted[3] + '-' + month + '-' + formatted[1].slice(-2) : ''; // p467 (martin): DD-MMM-YY
  }
  if (iso || local) {
    const [year, month, day] = iso ? iso.slice(1) : [local[3], local[2], local[1]];
    const calendarMonth = months[Number(month) - 1];
    return calendarMonth && Number(day) > 0 && Number(day) <= 31
      ? day.padStart(2, '0') + '-' + calendarMonth + '-' + String(year).slice(-2) : '';
  }
  if (/^(?:nil|n\/a|—|-)$/i.test(value)) return '';
  const date = new Date(typeof raw === 'number' ? raw : value);
  if (!Number.isFinite(date.getTime()) || (typeof raw === 'number' && raw <= 0)) return '';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Qatar', year: 'numeric', month: 'short', day: '2-digit'
  }).formatToParts(date).map(part => [part.type, part.value]));
  return [parts.day, parts.month.slice(0, 3), String(parts.year).slice(-2)].join('-');
}
function irisDepartment(row) {
  const status = norm(row.status);
  if (row.job || row.receptionHistory || status === 'new entry') return 'Reception';
  if (/^(?:ceo approval|for ceo approval)$/.test(status)) return 'Management';
  if (/^(?:for srv|for report|report|report approval|ipc(?:\b.*)?|on hold)$/.test(status)) return 'QS / Site';
  if (/^(?:under review|for approval|approved|srv done|in process|with accounts|paid|for summary|epicor(?:e)? clos(?:e|ed))$/.test(status)) return 'Finance';
  return 'Other records';
}
function irisInvoiceSerial(row) {
  return /^inv-\d+$/i.test(String(row.invEntryID || '').trim()) ? row.invEntryID.trim().toUpperCase() : '';
}
async function searchReceptionRecords(matches, phrase) {
  if (!window.ibaJobsFromPocketWhere) return matches;
  if (!isSuperNow() && (!GUEST || !guestOk())) return matches; // p379
  const exact = /\b(?:po|lpo)\s*#?\s*(\d{4,7})\b/i.exec(phrase)?.[1] || /^\s*(\d{4,7})\s*$/.exec(phrase)?.[1];

  const inbound = job => !job.archived && !job.convertedToInvoice &&
    /^(?:invoice|ipc)(?:\b|$)/i.test(String(job.for || '')) &&
    !!String(job.enteredBy || '').trim(); // p370: anyone who enters at Reception (was Hafiz only)
  try {
    let saved = await window.ibaJobsFromPocketWhere(job => !!job && inbound(job) && (!exact || String(job.po) === exact));
    if (!saved && exact && mainDb()) {
      const snap = await mainDb().ref('job_entries').orderByChild('po').equalTo(exact).once('value');
      saved = snap.val();
    }
    const supplemental = Object.entries(saved || {}).filter(([, job]) => job && inbound(job)).map(([key, job]) => ({
      key, job, po: String(job.po || '').trim(), invEntryID: job.invEntryID || '', invNumber: job.ref || '',
      status: job.remarks || job.status || job.for || 'New Entry', invValue: job.amount || '', attention: job.attention || '',
      site_name: job.site || '', vendor_name: job.vendorName || job.vendor || '',
      releaseDate: job.releaseDate || '', timestamp: Number(job.timestamp) || 0
    })).filter(row => row.po);
    const found = irisInvoiceSearch(supplemental, phrase);
    const existing = new Set(matches.filter(match => match.row.job).map(match => match.row.key));
    return matches.concat(found.filter(match => !existing.has(match.row.key)));
  } catch (error) {
    console.warn('IRIS could not check linked Reception jobs', error);
    return matches;
  }
}
function officePoCard(po, vendor, site, count, totals) {
  const card = document.createElement('summary');
  card.className = 'iba-office-po-card';
  const project = G('allPOData')?.[po]?.['Project Name'];
  card.innerHTML = `<span class="iba-office-po-head"><span><small>PO NO.</small><strong>${esc(po)}</strong></span><b>${count} invoice${count === 1 ? '' : 's'}</b></span>
    <span class="iba-office-po-vendor"><small>VENDOR</small><strong>${esc(vendor || 'Unavailable')}</strong></span>
    ${site ? `<span class="iba-office-po-site">Site ${esc(String(site).replace(/^Site\s+/i, ''))}${project ? ' · ' + esc(project) : ''}</span>` : ''}
    <span class="iba-office-po-totals" hidden><span><small>PO VALUE</small><b></b></span><span><small>INVOICED</small><b></b></span><span><small>BALANCE</small><b></b></span></span>`;
  const amounts = card.querySelector('.iba-office-po-totals');
  const paint = data => {
    const values = [data?.po_value, data?.invoiced, data?.balance];
    amounts.hidden = values.every(value => value == null);
    amounts.querySelectorAll('b').forEach((cell, index) => { cell.textContent = values[index] == null ? 'Unavailable' : 'QAR ' + values[index]; });
  };
  if (totals) paint(totals);
  else {
    let loaded = false;
    const load = async () => {
      if (loaded || !window.ibaTrack || !/^\d+$/.test(String(po))) return;
      loaded = true;
      try {
        const result = await window.ibaTrack.search({ po: String(po) });
        if (result?.mode === 'error') loaded = false;
        paint(result?.pos?.find(entry => String(entry.po) === String(po)));
      } catch (_) { loaded = false; }
    };
    card.addEventListener('click', load);
    requestAnimationFrame(() => { if (card.parentElement?.open && card.getClientRects().length) load(); });
  }
  return card;
}
async function showIrisInvoiceSearch(phrase, workspace, dialog) {
  // p372 (martin): same browsing as IBA Information (focus on one folder at a time, not one long list)
  if (!GUEST && window.ibaOfficeInfo?.searchInvoice && String(phrase || '').trim()) {
    workspace.hidden = true; window.ibaPdfPanel?.close();
    const left = dialog.querySelector('.iba-iris-left') || dialog;
    dialog.dataset.irisStage = 'info';
    if (window.ibaOfficeInfo.searchInvoice(phrase, left, left.querySelector('.iris-dock'))) return;
    dialog.dataset.irisStage = 'matches';
  }
  const request = String((Number(dialog.dataset.irisRequest) || 0) + 1);
  dialog.dataset.irisRequest = request;
  const list = workspace.querySelector('[data-results-tree]');
  const viewer = dialog.querySelector('[data-invoice-viewer]');
  const summary = workspace.querySelector('[data-count]');
  const initial = irisInvoiceSearch(rows.concat(jobRows), phrase);
  const matches = await searchReceptionRecords(initial, phrase);
  if (!dialog.open || dialog.dataset.irisRequest !== request) return;
  dialog.dataset.irisStage = 'matches';
  workspace.hidden = false;
  list.replaceChildren();
  viewer.replaceChildren();
  window.ibaPdfPanel?.close();
  summary.textContent = loadedAt ? matches.length + (matches.length === 1 ? ' matching record' : ' matching records') :
    'Invoice data is still loading. Try again after AI Office refreshes.';
  if (loadedAt) irisSay(irisFoundLine(matches.length, phrase)); // p451
  const groups = new Map(), counts = new Map();
  function folder(map, key) {
    if (!map.has(key)) map.set(key, new Map());
    return map.get(key);
  }
  for (const match of matches.slice(0, 250)) {
    const { row, vendor, site } = match;
    const department = irisDepartment(row);
    const pos = folder(folder(folder(groups, department), vendor || 'Vendor unavailable'), site || 'Site unavailable');
    counts.set(department, (counts.get(department) || 0) + 1);
    const key = String(row.po);
    if (!pos.has(key)) pos.set(key, []);
    pos.get(key).push(match);
  }
  function select(match, button) {
    const { row, vendor, site } = match;
    list.querySelector('[aria-current="true"]')?.removeAttribute('aria-current');
    button.setAttribute('aria-current', 'true');
    dialog.dataset.irisStage = 'preview';
    window.ibaPdfPanel?.close();
    viewer.replaceChildren();
    const title = document.createElement('h3');
    title.textContent = ['PO ' + row.po, irisInvoiceSerial(row), row.invNumber].filter(Boolean).join(' · ');
    if (String(row.invNumber || '').trim()) { // p306 (martin): one click copies the invoice no. (for the SRV)
      const cp = document.createElement('button'); cp.type = 'button'; cp.className = 'iba-iris-fit iba-iris-copyinv'; cp.textContent = 'Copy inv no.'; cp.title = 'Copy ' + row.invNumber;
      cp.style.marginLeft = '10px'; cp.style.verticalAlign = 'middle';
      cp.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); copyText(String(row.invNumber).trim(), cp); });
      title.append(cp);
    }
    const back = document.createElement('button');
    back.type = 'button'; back.className = 'iba-iris-back-results'; back.textContent = 'Back to matches';
    back.addEventListener('click', () => { dialog.dataset.irisStage = 'matches'; button.focus(); });
    const meta = document.createElement('p');
    meta.textContent = [vendor, site && 'Site ' + site,
      irisReleaseDate(row) ? 'Released ' + irisReleaseDate(row) : 'Release date unavailable', irisDepartment(row), row.status, row.attention && 'Attention ' + row.attention, money(row.invValue) && 'QAR ' + money(row.invValue)].filter(Boolean).join(' · ');
    const tabs = document.createElement('div');
    tabs.className = 'iba-iris-shortcuts iba-iris-pdf-tabs';
    const host = document.createElement('div');
    host.className = 'iba-iris-invoice-paper';
    host.textContent = 'Choose INV, SRV or LPO to preview.';
    const fit = document.createElement('button');
    fit.type = 'button';
    fit.className = 'iba-iris-fit';
    fit.textContent = 'Fit width';
    fit.addEventListener('click', () => {
      const wide = host.classList.toggle('is-wide');
      fit.textContent = wide ? 'Fit page' : 'Fit width';
    });
    for (const [kind, name] of [['INV', row.invName], ['SRV', row.srvName], ['LPO', '']]) {
      const tab = document.createElement('button');
      tab.type = 'button'; tab.textContent = kind;
      tab.disabled = !window.ibaPdfPanel || (kind !== 'LPO' && !hasPdf(name));
      if (tab.disabled) tab.title = kind === 'LPO' ? 'PDF viewer unavailable' : 'No scan available';
      tab.setAttribute('aria-pressed', 'false');
      tab.addEventListener('click', () => {
        for (const peer of tabs.children) peer.setAttribute('aria-pressed', String(peer === tab));
        if (!host.querySelector('#iba-pdfp')) host.replaceChildren();
        window.ibaPdfPanel.open({ host, kind, name, po: row.po, site, invEntryID: row.invEntryID || '',
          title: kind + ' · PO ' + row.po + (row.invNumber ? ' · ' + row.invNumber : '') });
      });
      tabs.append(tab);
    }
    tabs.append(fit);
    if (irisMine()) { const share = document.createElement('button'); share.type = 'button'; share.className = 'iba-iris-share'; share.textContent = 'Share to WhatsApp'; // p260
      share.addEventListener('click', () => openShare([row].concat(rows.filter((r) => r !== row && String(r.po) === String(row.po))))); tabs.append(share); }
    viewer.append(back, title, meta, tabs, host);
    if (hasPdf(row.srvName)) setTimeout(() => window.ibaPdfPanel?.prefetch?.({ host, kind: 'SRV', name: row.srvName, po: row.po }), 600); // p257: SRV ready before its tab is clicked
    const invoiceTab = [...tabs.children].find(tab => tab !== fit && !tab.disabled);
    if (invoiceTab) requestAnimationFrame(() => {
      if (host.isConnected && dialog.open && dialog.dataset.irisStage === 'preview' && !tabs.querySelector('[aria-pressed="true"]')) invoiceTab.click();
    });
  }
  function drawGroups(map, host, depth = 0) {
    for (const [name, children] of map) {
      const details = document.createElement('details');

      const isPo = !(children instanceof Map);
      const history = isPo ? children.concat(rows.filter(row => String(row.po) === name &&
        !children.some(match => match.row.key === row.key)).map(row => ({ row, ...poInfo(row.po, row) }))) : [];
      const title = isPo ? officePoCard(name, children[0].vendor, children[0].site, history.filter(match => !match.row.job).length) : document.createElement('summary');
      if (!isPo) title.textContent = (depth === 2 && name !== 'Site unavailable' ? 'Site ' : '') + name;
      details.append(title);
      details.open = map.size === 1;
      if (!isPo) drawGroups(children, details, depth + 1);
      else for (const match of history) {
        const row = match.row;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = [irisInvoiceSerial(row), row.invNumber || 'No invoice reference', row.status].filter(Boolean).join(' · ');
        const release = document.createElement('small');
        release.className = 'iba-iris-release';
        const date = irisReleaseDate(row);
        release.textContent = date ? 'Released ' + date : 'Release date unavailable';
        button.append(release);
        button.addEventListener('click', () => select(match, button));
        const warm = () => window.ibaPdfPanel?.prefetch?.({ host: button, kind: 'INV', name: row.invName, po: row.po }); // p257: start reading the PDF on hover
        button.addEventListener('pointerenter', warm); button.addEventListener('focus', warm);
        details.append(button);
      }
      host.append(details);
    }
  }
  function showFolders() {
    dialog.dataset.irisStage = 'matches';
    window.ibaPdfPanel?.close();
    viewer.replaceChildren();
    list.replaceChildren();
    const folders = document.createElement('div');
    folders.className = 'oi-folders iba-iris-folder-tiles';
    for (const [name, contents] of groups) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'oi-fold';
      tile.style.background = window.ibaOfficeInfo?.folderColor?.(name) || '#afc3d2';
      const count = document.createElement('span');
      count.className = 'n';
      count.textContent = String(counts.get(name));
      const label = document.createElement('b');
      label.textContent = name;
      tile.append(count, label);
      tile.addEventListener('click', () => {
        const back = document.createElement('button');
        back.type = 'button';
        back.textContent = '‹ Back to folders';
        const caption = document.createElement('h3');
        caption.textContent = name;
        const contentsHost = document.createElement('div');
        contentsHost.className = 'iba-iris-folder-contents';
        list.replaceChildren(back, caption, contentsHost);
        drawGroups(contents, contentsHost, 1);
        back.addEventListener('click', () => {
          showFolders();
          [...list.querySelectorAll('.oi-fold')].find(folder => folder.querySelector('b').textContent === name)?.focus();
        });
        back.focus({ preventScroll: true });
      });
      folders.append(tile);
    }
    list.append(folders);
  }
  showFolders();
  if (matches.length > 250) summary.textContent += ' · Showing newest 250. Add a site or vendor to narrow the list.';
}
function answerOfficeQuestion(question, answer, dialog) {
  answer.replaceChildren();
  if (window.ibaReportsBot?.wants(question)) { answer.textContent = 'Opening the Reports bot…'; window.ibaReportsBot.open(String(question).trim()); return; } // p628
  if (!GUEST && isSuperNow()) { const wf = winFind(question); if (wf.best) { dialog.close(); log('Opening <b>' + esc(wf.best.name) + '</b>'); winRun(wf.best); return; } } // p790: window names typed in IRIS open the window
  if (UNDER_REVIEW_CMD.test(String(question || '').trim()) && !GUEST && isSuperNow()) { dialog.close(); openUnderReview(); return; } // p307
  { const ne = String(question || '').trim().match(NEW_ENTRY_CMD); if (ne && !GUEST && isSuperNow()) { dialog.close(); openNewEntry({ po: ne[1] || '' }); return; } } // p462
  { const cm = String(question || '').trim().match(COPY_INV) || String(question || '').trim().match(COPY_INV_ANY); // p306: copy the invoice no. here too
    if (cm && !GUEST && isSuperNow()) return (async () => { answer.textContent = 'Looking up PO ' + cm[1] + '…'; const r = await invNosFor(cm[1]);
      if (!r.list.length) { answer.textContent = 'No invoice no. found for PO ' + cm[1] + ' (Reception or invoices). '; neOffer(answer, { po: cm[1] }, dialog); return; }
      copyText(r.list[0].no); answer.innerHTML = invNosHtml(r) + ` <button type="button" class="iba-off-sm" data-copytext="${esc(r.list[0].no)}">Copy again</button>`;
      answer.querySelectorAll('[data-copytext]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); copyText(b.getAttribute('data-copytext'), b); }));
      try { log(invNosHtml(r)); } catch (_) {} })(); }
  const words = norm(question);
  const originalRequest = words.match(originalPoRequest);
  if (originalRequest) return askOriginalPo(originalRequest[1] || '');
  const workspace = dialog.querySelector('.iba-iris-invoice-search');
  const receiptTab = invoiceReceiptCommand(words);
  if (invoiceTaskCommand.test(words) || receiptTab) {
    if (!isSuperNow() || GUEST) { answer.textContent = 'My invoice tasks is available to Super Admins.'; return; }
    dialog.close();
    openMyInvoiceTasks(receiptTab || '');
    return;
  }
  if (myCommandsRequest.test(words)) {
    openMyCommands(phrase => answerOfficeQuestion(phrase, answer, dialog));
    return;
  }
  if (/^(?:(?:open|show|attach|analy[sz]e|review) )?(?:documents|files|folders?|files and reports|drawing report)[.!?]*$/.test(words)) {
    if (GUEST || !isSuperNow()) return;
    const tools = dialog.querySelector('.iba-iris-tools');
    tools.hidden = false;
    tools.open = true;
    tools.querySelector('input')?.focus();
    return;
  }
  if (/\b(?:upload|import)\b/.test(words) && /\b(?:material|materials|stock)\b/.test(words)) {
    workspace.hidden = true;
    dialog.dataset.irisStage = 'search';
    if (!canIrisUploadStock()) {
      answer.textContent = 'You do not have permission to upload Material Stock.';
      return;
    }
    const note = document.createElement('p');
    note.textContent = 'Choose the Material Stock CSV and review the new and updated counts before confirming. The CSV adds quantities to existing stock.';
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = '.csv,text/csv';
    file.setAttribute('aria-label', 'Material Stock CSV');
    file.addEventListener('change', event => handleUploadCSV(event, { requireSuperAdmin: true }));
    answer.append(note, file);
    return;
  }
  // p374/p375 (martin): payments, cheques and bank transfers -> Payments report from the saved Accounts emails
  // (OneDrive DC Files\Email, preview in the pane). The old Outlook sign-in report only when "outlook" is asked.
  const payQ = question.trim().match(/^(?:show\s+|find\s+|open\s+)?(?:payments?|paid|bank\s+transfers?|cheques?)(?:\s+(?:collections?|reports?|emails?|list))?\b\s*(?:for|of)?\s*(.*)$/i) || question.trim().match(/^(?:was|is)\s+(?:po\s*)?(\d{4,6})\s+paid\??$/i);
  if (payQ && !/\boutlook\b/i.test(question) && window.ibaPayEmail && isSuperNow() && !GUEST) { window.ibaPayEmail.open(String(payQ[1] || '').replace(/\b(?:reports?|lists?|emails?|collections?|all|summary|please)\b/gi, ' ').replace(/^\s*(?:for|of)\s+/i, '').replace(/^\s*po\s*/i, '').replace(/\s+/g, ' ').trim()); answer.textContent = 'Opened the Payments report (Accounts emails in DC Files\\Email).'; return; }
  if (/\boutlook\b/.test(words) && /\b(?:cheque|cheques|check|checks)\b/.test(words)) {
    workspace.hidden = true;
    dialog.dataset.irisStage = 'search';
    if (isSuperNow() && !GUEST && window.ibaOfficeChequeReport) window.ibaOfficeChequeReport(answer);
    else answer.textContent = 'The Outlook cheque report is unavailable for this account.';
    return;
  }
  const rafi = /\b(rafi|summar(?:y|ies)|print(?:ing)?)\b/.test(words);
  if (!rafi) {
    const explicitMaterial = /^(?:(?:find|search|look up)\s+)?(?:material(?: stock)?|transfer|vehicle|plate|item|stock)\s+.+|^(?:TRF|STK|USE|RET)[-\s]?X?\d+$/i.test(question.trim());
    if (explicitMaterial && window.ibaOfficeInfo?.searchMaterial) {
      window.ibaOfficeInfo.searchMaterial(question, answer);
      return;
    }
    return showIrisInvoiceSearch(question, workspace, dialog);
  }
  workspace.hidden = true;
  window.ibaPdfPanel?.close();
  dialog.dataset.irisStage = 'search';
  if (!loadedAt) { answer.textContent = 'Invoice data is still loading. Try again after AI Office refreshes.'; return; }
  const text = (parent, tag, value) => {
    const node = document.createElement(tag);
    node.textContent = value;
    parent.append(node);
    return node;
  };
  const action = (parent, label, open) => {
    const button = text(parent, 'button', label);
    button.type = 'button';
    button.addEventListener('click', () => { dialog.close(); open(); });
  };
  text(answer, 'small', 'Invoice snapshot loaded ' + new Date(loadedAt).toLocaleString('en-GB', { timeZone: 'Asia/Qatar' }) + ' (Qatar).');
  const tomorrow = /\btomorrow\b/.test(words);
  const date = rafiCutoffDate(Date.now() + (tomorrow ? 86400e3 : 0));
  text(answer, 'h3', 'Rafi’s locked summaries · ' + date.iso + ' (Qatar)');
  const statuses = new Map(rows.map(row => [uid(row), String(row.status || '').trim()]));
  let shown = 0;
  for (const extra of [true, false]) {
    const state = rafiCycleRead(extra);
    const complete = new Set(state.completed);
    const monthly = extra ? rafiCycleRead() : null;
    const carried = new Set(monthly?.lockedAt > state.lockedAt ? rafiInvoiceKeys(monthly) : []);
    const groups = state.groups.filter(group => !group.items.every(item => complete.has(uid(item))) && !group.items.some(item => carried.has(uid(item))));
    if (!groups.length) continue;
    shown += groups.length;
    text(answer, 'h4', extra ? 'Extra run' : 'Monthly run');
    const list = text(answer, 'ul', '');
    const opens = extra ? state.printOn : state.month + '-15';
    const windowOpen = extra ? !!opens && date.iso >= opens : state.month === date.month && date.day >= 15;
    for (const group of groups) {
      const blocked = group.items.filter(item => norm(statuses.get(uid(item))) !== 'ceo approval');
      const parts = [];
      if (!windowOpen) parts.push(opens > date.iso ? 'Print window opens ' + opens : 'Print window closed');
      for (const item of blocked) parts.push('PO ' + item.po + ' · ' + item.invoice + ' · ' + (statuses.get(uid(item)) || 'Record unavailable'));
      text(list, 'li', group.vendor + ' — ' + (parts.join(' / ') || 'Ready based on the current snapshot'));
    }
    action(answer, extra ? 'Review extra run' : 'Review monthly run', () => reviewLockedRafi(extra));
  }
  if (!shown) text(answer, 'p', 'There are no unprinted locked summaries in this browser.');
}
// ==========================================================================
// 18.0.0 patch 260 (martin): "Share to WhatsApp" = a picture of where an invoice is now, to answer a site
// engineer's "what happened to invoice 123 / PO 12456?". IRIS draws the card (no Firebase read, data from the
// saved copy), you check it, pick the person; the picture is copied and WhatsApp opens on that person's chat.
// You paste (Ctrl+V) and press Send yourself: nothing is ever sent automatically. Super Admin (Irwin) only.
// Command: "send PO 12456 to Ahmed", "share invoice GH-2026-0184 with Ahmed", "whatsapp PO 12456".
// No staff names on the card (Paid = Accounts rule): only departments.
// ==========================================================================
const SHARE_STEPS = ['Received', 'Review', 'SRV / IPC', 'COO review', 'Approval', 'Accounts', 'Paid'];
const SHARE_STATUS = {
  'new entry': [0, 'New entry at Reception.'],
  'under review': [1, 'Under review at Head Office.'],
  'for srv': [2, 'Waiting for the site to complete the SRV.'],
  'srv done': [2, 'SRV completed.'],
  'for ipc': [2, 'Waiting for IPC preparation.'],
  'ipc application': [2, 'IPC application in progress.'],
  'in process': [3, 'COO reviewing and preparing for CEO approval.'],
  'for approval': [4, 'Waiting for approval.'],
  'ceo approval': [4, 'Waiting for CEO approval.'],
  'approved': [4, 'Approved.'],
  'with accounts': [5, 'With Accounts.'],
  'paid': [6, 'Paid.'],
  'for summary': [null, 'For summary preparation.'],
  'report': [null, 'Report in progress.'],
  'report approval': [null, 'Waiting for report approval.'],
  'report approved': [null, 'Report approved.'],
  'pending signature': [null, 'Waiting for signature.'],
};
function shareStep(st) { return Object.hasOwn(SHARE_STATUS, norm(st)) ? SHARE_STATUS[norm(st)][0] : null; }
function shareNow(st) {
  const status = norm(st);
  return Object.hasOwn(SHARE_STATUS, status) ? SHARE_STATUS[status][1] : st ? String(st) + '.' : 'Status unavailable.';
}
function shareDate(v) { const t = typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(t) && t > 0 ? new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Qatar' }).replace(/ /g, '-') : ''; }
// p326 (martin): the picture says WHO has it for the steps where that matters (For SRV, Report, IPC, In Process,
// For Approval). Not for With Accounts / Paid (Accounts, everyone knows) or CEO Approval (the CEO).
function shareHolder(row) {
  const s = norm(row.status);
  if (!/for srv|report|ipc|in process|for approval/.test(s) || /ceo|with accounts|paid/.test(s)) return '';
  return String(row.attention || '').split(/\s*(?:,|;|\/|\||&|\+|->|➔)\s*/).map(x => x.trim()).filter(Boolean)[0] || '';
}
function shareData(row) {
  const pi = poInfo(row.po, row) || {};
  return { vendor: pi.vendor || row.vendor || 'Vendor', site: pi.site || row.site || '', po: row.po, serial: irisInvoiceSerial(row), invNo: row.invNumber || '',
    status: row.status || '', holder: shareHolder(row), invDate: shareDate(row.invoiceDate), released: irisReleaseDate(row) || '', amount: money(row.invValue) };
}
function shareCanvas(d, hideAmount) {
  const W = 1080, S = 2.4, c = document.createElement('canvas'), g = c.getContext('2d'), F = '"Inter","Segoe UI",Arial,sans-serif', H = '"Space Grotesk","Inter","Segoe UI",Arial,sans-serif';
  const rows2 = [['Invoice number', d.invNo || '—'], ['Invoice date', d.invDate || '—'], ['Status', d.status || '—'], ['Released', d.released || '—']];
  const extra = d.holder ? 46 : 0; // p326: "With <name>" line
  const height = 260 + 150 + 120 + 2 * 92 + (hideAmount ? 0 : 120) + 120 + extra; c.width = W; c.height = height;
  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  g.fillStyle = '#0d2236'; g.fillRect(0, 0, W, height);
  const top = g.createLinearGradient(0, 0, W, 260); top.addColorStop(0, '#123552'); top.addColorStop(1, '#0d2236'); g.fillStyle = top; g.fillRect(0, 0, W, 250);
  const P = 56; g.textBaseline = 'alphabetic';
  g.fillStyle = '#7fe3d6'; g.font = `800 ${11 * S}px ${F}`; g.fillText('IBA · INVOICE STATUS', P, 70);
  const stamp = new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Qatar' }).replace(/ (\w{3}) /, '-$1-');
  g.fillStyle = '#9fb3c6'; g.font = `600 ${10.5 * S}px ${F}`; g.textAlign = 'right'; g.fillText(stamp, W - P, 70); g.textAlign = 'left';
  g.fillStyle = '#ffffff'; g.font = `700 ${21 * S}px ${H}`; let v = d.vendor; while (g.measureText(v).width > W - 2 * P && v.length > 4) v = v.slice(0, -2); if (v !== d.vendor) v += '…'; g.fillText(v, P, 150);
  g.fillStyle = '#9fb3c6'; g.font = `500 ${12.5 * S}px ${F}`; g.fillText(['PO ' + d.po, d.serial, d.site && 'Site ' + d.site].filter(Boolean).join(' · '), P, 205);
  let y = 290; rr(P, y, W - 2 * P, 130 + extra, 26); g.fillStyle = '#163e33'; g.fill(); g.strokeStyle = '#2f8f6e'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#7ff0b8'; g.font = `700 ${10.5 * S}px ${F}`; g.fillText('WHERE IT IS NOW', P + 32, y + 50);
  g.fillStyle = '#eafff4'; g.font = `500 ${14 * S}px ${F}`; g.fillText(shareNow(d.status), P + 32, y + 100);
  if (d.holder) { g.fillStyle = '#ffe3a1'; g.font = `700 ${13 * S}px ${F}`; let h = 'With ' + d.holder; while (g.measureText(h).width > W - 2 * P - 64 && h.length > 6) h = h.slice(0, -2); g.fillText(h, P + 32, y + 146); }
  y += 170 + extra; const cur = shareStep(d.status), segW = (W - 2 * P - (SHARE_STEPS.length - 1) * 10) / SHARE_STEPS.length;
  SHARE_STEPS.forEach((n, i) => { const x = P + i * (segW + 10); rr(x, y, segW, 14, 7); g.fillStyle = cur === null ? '#24384c' : i === cur ? '#f2c14e' : '#24384c'; g.fill();
    g.fillStyle = i === cur ? '#ffe3a1' : i < cur ? '#bfe9ef' : '#7d90a3'; g.font = `${i === cur ? 700 : 500} ${9.5 * S}px ${F}`; g.textAlign = 'center'; g.fillText(n, x + segW / 2, y + 56); g.textAlign = 'left'; });
  y += 110;
  rows2.forEach(([k, val], i) => { const x = P + (i % 2) * ((W - 2 * P) / 2), yy = y + Math.floor(i / 2) * 92; g.fillStyle = '#8ea3b7'; g.font = `500 ${10.5 * S}px ${F}`; g.fillText(k, x, yy);
    g.fillStyle = '#ffffff'; g.font = `700 ${14 * S}px ${F}`; let t = String(val); while (g.measureText(t).width > (W - 2 * P) / 2 - 20 && t.length > 4) t = t.slice(0, -2); g.fillText(t, x, yy + 44); });
  y += 2 * 92 + 10;
  if (!hideAmount) { rr(P, y, W - 2 * P, 100, 24); g.fillStyle = '#123a52'; g.fill(); g.fillStyle = '#9fe8f0'; g.font = `500 ${11.5 * S}px ${F}`; g.fillText('Invoice amount', P + 30, y + 60);
    g.fillStyle = '#a8f2ff'; g.font = `800 ${19 * S}px ${H}`; g.textAlign = 'right'; g.fillText('QAR ' + (d.amount || '0.00'), W - P - 30, y + 66); g.textAlign = 'left'; y += 120; }
  g.fillStyle = '#7d90a3'; g.font = `500 ${10 * S}px ${F}`; g.fillText('Status as of the time above', P, y + 40); g.textAlign = 'right'; g.fillText('IBA Qatar', W - P, y + 40); g.textAlign = 'left';
  return c;
}
function shareContacts() {
  let all = {}; try { all = (typeof window.getApproversDataSafe === 'function' && window.getApproversDataSafe()) || {}; } catch (_) {}
  return Object.values(all || {}).map((a) => ({ name: String((a && a.Name) || '').trim(), pos: String((a && a.Position) || '').trim(), site: String((a && a.Site) || '').trim(), mobile: String((a && (a.Mobile || a.mobile)) || '').replace(/\D/g, '') }))
    .filter((a) => a.name).sort((a, b) => a.name.localeCompare(b.name));
}
function shareNumber(m) { m = String(m || '').replace(/\D/g, ''); if (m.length === 8) m = '974' + m; return m; }
// p325 (martin): Other actions icon -> type a PO -> the same Share to WhatsApp status picture as "share PO X to NAME"
const originalPoRequest = /^(?:request|ask for|ask hafiz for) (?:the )?original po(?:\s+(\d{4,9}))?(?: (?:from|to) hafiz)?[.!?]*$/i;
function askOriginalPo(initialPo = '') {
  if (root.hidden || GUEST || !isSuperNow() || Q('#iba-original-po-request')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'iba-original-po-request';
  dialog.className = 'iba-off-wa-review';
  dialog.setAttribute('aria-label', 'Request original PO from Hafiz');
  dialog.innerHTML = `<h3>Request original PO from Hafiz</h3><form>
    <label>PO number <input type="text" inputmode="numeric" pattern="[0-9]{4,9}" required></label>
    <p>WhatsApp opens with the request ready for you to review and send.</p>
    <div><button type="submit">Open WhatsApp draft</button> <button type="button" data-close>Cancel</button></div>
    <p data-status role="status"></p></form>`;
  const field = dialog.querySelector('input');
  field.value = initialPo;
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault();
    if (GUEST || !isSuperNow()) return;
    const prepare = window.ibaPoFile?.requestOriginal;
    if (!prepare) { dialog.querySelector('[data-status]').textContent = 'PO requests are unavailable. Reload and try again.'; return; }
    const po = field.value.trim();
    if (!/^\d{4,9}$/.test(po)) return;
    const row = rows.find(invoice => String(invoice.po) === po);
    prepare([{ po, ...poInfo(po, row) }]);
    dialog.close();
  };
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  root.append(dialog);
  dialog.showModal();
}
function askShareStatus() {
  if (!irisMine()) { log('Share to WhatsApp is for Irwin for now.'); return; }
  document.getElementById('iba-share-ask')?.remove();
  const d = document.createElement('dialog'); d.id = 'iba-share-ask'; d.setAttribute('aria-label', 'Invoice status on WhatsApp');
  d.innerHTML = '<form method="dialog"><h3><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> Invoice status on WhatsApp</h3>' +
    '<label>PO or invoice no. <input name="q" autocomplete="off" placeholder="e.g. 12345" required></label>' +
    '<label>To (optional) <input name="to" autocomplete="off" placeholder="Name of the person"></label>' +
    '<p class="sw-msg" role="status"></p><div class="sw-btns"><button type="submit" class="go">Next</button><button type="button" data-x>Cancel</button></div></form>';
  (Q('.iba-off-stage') || document.body).appendChild(d);
  const f = d.querySelector('form'), msg = d.querySelector('.sw-msg');
  d.querySelector('[data-x]').onclick = () => d.close();
  d.addEventListener('close', () => d.remove(), { once: true });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const list = shareRowsFor(f.elements.q.value);
    if (!list.length) { msg.textContent = 'Not found in the saved copy. Check the number or press Refresh.'; return; }
    const to = f.elements.to.value.trim(); d.close(); openShare(list, to);
  });
  d.showModal(); f.elements.q.focus();
}
function shareRowsFor(q) {
  const t = String(q || '').trim(); let m;
  if ((m = t.match(/\b(?:po|p\.o\.?|lpo)?\s*#?\s*(\d{4,7})\b/i)) && !/\b(?:invoice|inv)\b/i.test(t)) return rows.filter((r) => String(r.po) === m[1]).sort((a, b) => dateOf(b) - dateOf(a));
  const k = norm(irisLookup(t) || t).replace(/[^a-z0-9]/g, ''); if (!k) return [];
  return rows.filter((r) => norm(r.invNumber).replace(/[^a-z0-9]/g, '') === k || norm(r.invEntryID).replace(/[^a-z0-9]/g, '') === k).sort((a, b) => dateOf(b) - dateOf(a));
}
function openShare(list, toName) {
  if (!irisMine()) { log('Share to WhatsApp is for Irwin for now.'); return; }
  list = (list || []).filter(Boolean); if (!list.length) { log('I could not find that invoice in the saved copy. Try Refresh, or search it in IRIS first.'); return; }
  document.getElementById('iba-share-wa')?.remove();
  const people = shareContacts(), dlg = document.createElement('dialog'); dlg.id = 'iba-share-wa'; dlg.setAttribute('aria-label', 'Share to WhatsApp');
  dlg.innerHTML = `<h3>Share to WhatsApp</h3>
    <label class="sw-row">Invoice <select data-inv>${list.map((r, i) => `<option value="${i}">PO ${esc(r.po)} · ${esc(r.invNumber || irisInvoiceSerial(r) || 'invoice')} · ${esc(r.status || '')}</option>`).join('')}</select></label>
    <label class="sw-row">To <input data-to list="iba-share-people" placeholder="Name of the person" autocomplete="off"><datalist id="iba-share-people">${people.map((p) => `<option value="${esc(p.name)}">${esc([p.pos, p.site && 'Site ' + p.site].filter(Boolean).join(' · '))}</option>`).join('')}</datalist></label>
    <label class="sw-row">Mobile <input data-mob inputmode="tel" placeholder="974xxxxxxxx"></label>
    <img data-img alt="Invoice status picture">
    <label class="sw-chk"><input type="checkbox" data-hide> Hide the amount</label>
    <p class="sw-msg" role="status"></p>
    <div class="sw-btns"><button type="button" class="go" data-go>Copy picture + open WhatsApp</button><button type="button" data-dl>Save picture</button><button type="button" data-x>Cancel</button></div>`;
  (Q('.iba-off-stage') || document.body).appendChild(dlg);
  const sel = dlg.querySelector('[data-inv]'), to = dlg.querySelector('[data-to]'), mob = dlg.querySelector('[data-mob]'), img = dlg.querySelector('[data-img]'), hide = dlg.querySelector('[data-hide]'), msg = dlg.querySelector('.sw-msg');
  let canvas = null;
  const paint = () => { const d = shareData(list[+sel.value || 0]); canvas = shareCanvas(d, hide.checked); img.src = canvas.toDataURL('image/png'); };
  const pickPerson = () => { const n = norm(to.value); if (!n) return; const hit = people.filter((p) => norm(p.name) === n); const one = hit.length === 1 ? hit[0] : null;
    const near = one || (people.filter((p) => norm(p.name).startsWith(n)).length === 1 ? people.find((p) => norm(p.name).startsWith(n)) : null);
    if (near) { if (!one) to.value = near.name; mob.value = shareNumber(near.mobile); msg.textContent = near.mobile ? '' : near.name + ' has no mobile number in the user list. Type it in.'; }
    else if (people.filter((p) => norm(p.name).includes(n)).length > 1) msg.textContent = 'More than one person matches. Pick the right one from the list.'; };
  sel.addEventListener('change', paint); hide.addEventListener('change', paint); to.addEventListener('change', pickPerson);
  dlg.querySelector('[data-x]').addEventListener('click', () => dlg.close());
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelector('[data-dl]').addEventListener('click', () => { const a = document.createElement('a'); const d = shareData(list[+sel.value || 0]); a.href = canvas.toDataURL('image/png'); a.download = 'PO-' + d.po + '-status.png'; a.click(); });
  dlg.querySelector('[data-go]').addEventListener('click', async () => {
    const n = shareNumber(mob.value), d = shareData(list[+sel.value || 0]);
    if (!/^\d{8,15}$/.test(n)) { msg.textContent = 'Type the mobile number (8 digits for Qatar, or with the country code).'; mob.focus(); return; }
    const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png'));
    let copied = false; try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); copied = true; } catch (_) {}
    const text = 'PO ' + d.po + (d.invNo ? ' · invoice ' + d.invNo : '') + ': ' + shareNow(d.status) + (d.holder ? ' With ' + d.holder + '.' : '');
    window.open('https://wa.me/' + n + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
    msg.textContent = copied ? 'Picture copied. In WhatsApp, paste it (Ctrl+V) and press Send.' : 'Your browser did not allow copying the picture. Use Save picture, then attach it in WhatsApp.';
    try { irisAct('Shared PO ' + d.po + ' to ' + (to.value || n)); } catch (_) {}
    log(`IRIS prepared a WhatsApp picture of <b>PO ${esc(d.po)}</b> for ${esc(to.value || n)}. Nothing is sent until you press Send in WhatsApp.`);
  });
  if (toName) { to.value = toName; pickPerson(); }
  paint(); dlg.showModal(); (toName ? dlg.querySelector('[data-go]') : to).focus();
}
window.ibaOfficeShare = (q, to) => openShare(shareRowsFor(q), to);
// ==========================================================================
// IRIS search history and holographic workspace.
const IRIS_ACTS_KEY = 'iba-iris-acts-v1';
function irisActs() { try { return JSON.parse(localStorage.getItem(IRIS_ACTS_KEY) || '[]').slice(0, 6); } catch (_) { return []; } }
function irisAct(text) { const a = irisActs(); a.unshift({ t: Date.now(), x: String(text).slice(0, 90) }); try { localStorage.setItem(IRIS_ACTS_KEY, JSON.stringify(a.slice(0, 6))); } catch (_) {} return a; }
function irisOrb(canvas) {
  const g = canvas.getContext('2d'), COL = { idle: [95, 225, 242], think: [242, 193, 78], speak: [111, 227, 166] };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; let state = 'idle', cur = [...COL.idle], raf = 0, t0 = performance.now(), live = true;
  function draw(now) {
    if (!live) return; const t = (now - t0) / 1000, w = canvas.width, c = w / 2, want = COL[state] || COL.idle;
    for (let i = 0; i < 3; i++) cur[i] += (want[i] - cur[i]) * .07; const [r, gg, b] = cur.map(Math.round), R = w * .27;
    const amp = state === 'speak' ? 14 + 10 * Math.abs(Math.sin(t * 7)) : state === 'think' ? 7 : 4;
    g.clearRect(0, 0, w, w);
    const h = g.createRadialGradient(c, c, R * .4, c, c, R * 1.7); h.addColorStop(0, `rgba(${r},${gg},${b},.32)`); h.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = h; g.fillRect(0, 0, w, w);
    for (let k = 0; k < 3; k++) { g.beginPath();
      for (let a = 0; a <= Math.PI * 2 + .01; a += Math.PI / 90) { const rr = R * (1.08 + k * .13) + Math.sin(a * (3 + k) + t * (1.2 + k * .4)) * amp * (1 - k * .25), sp = state === 'think' ? t * (k % 2 ? -1 : 1) * .8 : 0;
        const x = c + Math.cos(a + sp) * rr, y = c + Math.sin(a) * rr; a === 0 ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.strokeStyle = `rgba(${r},${gg},${b},${.55 - k * .15})`; g.lineWidth = 3 - k * .7; g.stroke(); }
    { // p464 (martin: "like Jarvis"): HUD rings around IRIS - tick dial, dashed ring and two sweeping arcs (faster while thinking)
      const sp = state === 'think' ? 2.4 : state === 'speak' ? 1.5 : 1, col = (a) => `rgba(${r},${gg},${b},${a})`;
      g.save(); g.translate(c, c);
      const RT = Math.min(c - 3, R * 1.78); g.rotate(-t * .05 * sp);
      for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, L = i % 6 === 0 ? 7 : 3.5; g.beginPath(); g.moveTo(Math.cos(a) * RT, Math.sin(a) * RT); g.lineTo(Math.cos(a) * (RT - L), Math.sin(a) * (RT - L)); g.strokeStyle = col(i % 6 === 0 ? .75 : .38); g.lineWidth = i % 6 === 0 ? 1.6 : 1; g.stroke(); }
      g.rotate(t * .05 * sp);
      g.setLineDash([3, 6]); g.beginPath(); g.arc(0, 0, R * 1.62, 0, Math.PI * 2); g.lineDashOffset = -t * 12 * sp; g.strokeStyle = col(.4); g.lineWidth = 1; g.stroke(); g.setLineDash([]);
      for (const [rad, spd, len, wdt, al] of [[R * 1.5, .9, 1.1, 2.4, .85], [R * 1.5, .9, .5, 2.4, .5], [R * 1.7, -.55, .8, 1.4, .6]]) {
        const a0 = t * spd * sp + (al === .5 ? Math.PI : 0); g.beginPath(); g.arc(0, 0, rad, a0, a0 + len); g.strokeStyle = col(al); g.lineWidth = wdt; g.lineCap = 'round'; g.stroke(); }
      g.restore();
    }
    const core = g.createRadialGradient(c - R * .25, c - R * .3, R * .1, c, c, R); core.addColorStop(0, '#ffffff'); core.addColorStop(.25, `rgb(${r},${gg},${b})`); core.addColorStop(1, '#08202b');
    g.beginPath(); g.arc(c, c, R * (1 + Math.sin(t * 2) * .012), 0, Math.PI * 2); g.fillStyle = core; g.fill();
    if (state === 'think') { const y = c - R + ((t * 160) % (2 * R)); g.save(); g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.clip(); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(c - R, y, 2 * R, 3); g.restore(); }
    raf = reduce ? 0 : requestAnimationFrame(draw);
  }
  raf = requestAnimationFrame(draw);
  return { set(s) { state = s; if (reduce) requestAnimationFrame(draw); }, stop() { live = false; cancelAnimationFrame(raf); } };
}
// p451 (martin): office IRIS says what she found out loud ("I found 3 records for ...") with the app's voice (the natural
// voice when it is switched on in Assistant settings). Speaker button in the IRIS dock turns it off/on on this PC.
const IRIS_VOICE_KEY = 'iba-office-iris-voice';
function irisVoiceOn() { try { return localStorage.getItem(IRIS_VOICE_KEY) !== 'off'; } catch (_) { return true; } }
function irisSay(text) { if (!text || !irisVoiceOn()) return; try { window.ibaAssistant?.stopSpeak?.(); window.ibaAssistant?.speak?.(text); } catch (_) {} }
function irisFoundLine(n, phrase) {
  const what = String(phrase || '').replace(/^\s*(?:iris[,\s]+)?(?:please\s+)?(?:find|search|show(?:\s+me)?|look\s*up|open)\s+/i, '').trim().slice(0, 60);
  if (!what) return '';
  return n ? `I found ${n} ${n === 1 ? 'record' : 'records'} for ${what}.` : `I found nothing for ${what}.`;
}
function irisV2(dialog) {
  dialog.classList.add('iris-v2');
  const left = dialog.querySelector('.iba-iris-left');
  const stage = document.createElement('div');
  stage.className = 'iris-stage';
  stage.innerHTML = '<canvas width="560" height="560" aria-hidden="true"></canvas><p class="iris-said" aria-live="polite"></p><div class="iris-chips"></div>';
  const top = dialog.querySelector('.iba-iris-top');
  const content = document.createElement('div');
  content.className = 'iris-content';
  content.append(stage, ...left.children);
  const dock = document.createElement('div');
  dock.className = 'iris-dock';
  dock.innerHTML = '<button type="button" data-iris-history aria-label="Recent IRIS requests" aria-controls="iba-iris-history" aria-expanded="false">&#x1F552;</button><div id="iba-iris-history" popover="auto"><strong>Recent requests</strong><ul class="iris-acts"></ul></div>';
  left.append(top, content, dock);
  { const v = document.createElement('button'); v.type = 'button'; v.dataset.irisVoice = ''; // p451
    const paintV = () => { const on = irisVoiceOn(); v.innerHTML = on ? '&#x1F50A;' : '&#x1F507;'; v.title = on ? 'IRIS says her answers out loud (click to mute)' : 'IRIS is muted (click to hear her answers)'; v.setAttribute('aria-label', v.title); v.setAttribute('aria-pressed', String(on)); };
    v.addEventListener('click', () => { const on = !irisVoiceOn(); try { localStorage.setItem(IRIS_VOICE_KEY, on ? 'on' : 'off'); } catch (_) {} if (!on) { try { window.ibaAssistant?.stopSpeak?.(); } catch (_) {} } paintV(); });
    paintV(); dock.prepend(v); }
  const said = stage.querySelector('.iris-said');
  said.textContent = 'Ask about a PO, invoice, vendor, site or transfer.';
  const history = dock.querySelector('#iba-iris-history');
  const historyButton = dock.querySelector('[data-iris-history]');
  const list = history.querySelector('.iris-acts');
  historyButton.addEventListener('click', () => history.togglePopover());
  history.addEventListener('toggle', () => historyButton.setAttribute('aria-expanded', String(history.matches(':popover-open'))));
  const scan = content.querySelector('.iba-iris-network');
  const chips = stage.querySelector('.iris-chips');
  ['Show me my commands', 'What can I print tomorrow?', 'Open documents'].forEach((q) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = q;
    b.addEventListener('click', () => { const f = dialog.querySelector('.iba-iris-ask'), i = f && f.querySelector('input'); if (i) { i.value = q; f.requestSubmit(); } }); chips.append(b); });
  const paintActs = (a) => { list.innerHTML = (a || irisActs()).map((x) => `<li><time>${new Date(x.t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Qatar', hour: '2-digit', minute: '2-digit' })}</time><span>${esc(x.x)}</span></li>`).join('') || '<li class="none"><span>Nothing yet today.</span></li>'; };
  paintActs();
  const orb = irisOrb(stage.querySelector('canvas')); let speakT = 0, lastQ = '';
  const asked = (q) => { q = String(q || '').trim(); if (!q) return; lastQ = q; paintActs(irisAct(q)); };
  dialog.__irisTopic = (q) => { lastQ = String(q || '').trim(); }; // p269: file searches show their own words while the orb looks
  dialog.querySelector('.iba-iris-ask')?.addEventListener('submit', () => asked(dialog.querySelector('.iba-iris-ask input')?.value), true);
  dialog.__irisAsked = asked;
  // p384 (martin): the big orb also stays in the middle while IRIS shows the vendor / status folders; it gets small only when a list or a PDF is open
  const orbSize = () => {
    const st = dialog.dataset.irisStage || 'search';
    const big = st === 'search' ? !(dialog.querySelector('.iba-iris-answer')?.childElementCount)
      : (st === 'matches' || st === 'info') && !dialog.querySelector('.oi-list, .oi-paper, .oi-docs, #iba-pdfp:not([hidden])');
    const v = big ? 'big' : 'small'; if (dialog.dataset.irisOrb !== v) dialog.dataset.irisOrb = v;
  };
  new MutationObserver(() => { if (dialog.dataset.irisStage !== 'search') orbSize(); }).observe(dialog, { childList: true, subtree: true });
  const sync = () => {
    const busy = dialog.dataset.irisBusy === 'true' || dialog.querySelector('.iba-iris-ask')?.ariaBusy === 'true', st = dialog.dataset.irisStage || 'search';
    orbSize();
    if (dialog.dataset.irisBusy === 'true') {
      if (!scan.querySelector('.oi-scan')) window.ibaOfficeInfo?.paintCabinetScan?.(scan, ['Reception', 'QS / Site', 'Finance', 'Accounts']);
    } else {
      scan.replaceChildren();
    }
    if (busy) { orb.set('think'); said.textContent = lastQ ? 'Looking up “' + lastQ + '”…' : 'Looking…'; return; }
    if (st === 'info' && lastQ) said.textContent = 'Folders for “' + lastQ + '”.'; // p376: the orb stays and says what it found
    const n = dialog.querySelector('[data-count]'); if (st !== 'search' && st !== 'info' && n && n.textContent && lastQ) said.textContent = n.textContent + ' for “' + lastQ + '”.';
    else if (/^Looking/.test(said.textContent)) said.textContent = dialog.querySelector('.iba-iris-tools:not([hidden])[open]') ? 'Files and reports are open below.' : 'Done.'; // p269: never stays on "Looking up…"
    orb.set('speak'); clearTimeout(speakT); speakT = setTimeout(() => orb.set('idle'), 1800);
  };
  const observer = new MutationObserver(sync);
  observer.observe(dialog, { attributes: true, attributeFilter: ['data-iris-busy', 'data-iris-stage'] });
  const ans = dialog.querySelector('.iba-iris-answer');
  if (ans) observer.observe(ans, { childList: true });
  const askBox = dialog.querySelector('.iba-iris-ask'); if (askBox) observer.observe(askBox, { attributes: true, attributeFilter: ['aria-busy'] }); // p269: "Looking up…" never sticks
  dialog.dataset.irisOrb = 'big';
  dialog.addEventListener('close', () => {
    observer.disconnect();
    clearTimeout(speakT);
    try { window.ibaAssistant?.stopSpeak?.(); } catch (_) {} // p451: IRIS stops talking when her window closes
    orb.stop();
  }, { once: true });
}
// File handles on a shared drive can take much longer than local files.
function readIrisFile(file, signal, asText = false) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const abort = () => reader.abort();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('File is unavailable.'));
    reader.onabort = () => reject(signal.reason || new Error('File read cancelled.'));
    reader.onloadend = () => signal.removeEventListener('abort', abort);
    if (signal.aborted) { reject(signal.reason); return; }
    signal.addEventListener('abort', abort, { once: true });
    if (asText) reader.readAsText(file);
    else reader.readAsArrayBuffer(file);
  });
}
async function irisFileText(file, scanSignal) {
  const signal = AbortSignal.any([scanSignal, AbortSignal.timeout(10000)]);
  if (!/\.pdf$/i.test(file.name)) return { contents: await readIrisFile(file, signal, true), pages: 0 };
  if (!window.pdfjsLib) throw new Error('PDF reader unavailable.');
  const data = new Uint8Array(await readIrisFile(file, signal));
  signal.throwIfAborted();
  const task = window.pdfjsLib.getDocument({ data, isEvalSupported: false });
  let abort;
  try {
    const cancelled = new Promise((_, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
    });
    const reading = async () => {
      const pdf = await task.promise;
      let contents = '';
      let checked = 0;
      for (let page = 1; page <= Math.min(50, pdf.numPages); page++) {
        signal.throwIfAborted();
        const text = await (await pdf.getPage(page)).getTextContent();
        contents += text.items.map((item) => item.str || '').join(' ') + '\n';
        checked = page;
        if (contents.length >= 200000) break;
      }
      return { contents: contents.slice(0, 200000), pages: pdf.numPages, checked };
    };
    return await Promise.race([reading(), cancelled]);
  } finally {
    signal.removeEventListener('abort', abort);
    // Cleanup may wait on the PDF worker. Release the search independently.
    Promise.resolve().then(() => task.destroy()).catch(() => {});
  }
}
let irisDocumentFolder = [];
let irisDocumentSharePath = '';
function openIrisWorkspace(initialQuestion = '') {
  if (root.hidden || !isSuperNow() || GUEST || document.getElementById('iba-office-iris-workspace')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'iba-office-iris-workspace';
  dialog.dataset.irisStage = 'search';
  dialog.setAttribute('aria-label', 'IRIS document workspace');
  dialog.innerHTML = `
    <header class="iba-iris-top"><div class="iba-iris-brand"><span aria-hidden="true"></span> IRIS <small>IBA OFFICE</small></div><button type="button" data-close aria-label="Close IRIS">✕</button></header>
    <div class="iba-iris-left">
    <form class="iba-iris-ask"><label><span>Ask IRIS</span><input type="search" autocomplete="off" required autofocus></label><button type="submit">Ask</button></form>
    <button type="button" class="iba-iris-search-help" aria-label="How to search IRIS" aria-expanded="false" aria-controls="iba-iris-help-panel">?</button>
    <div id="iba-iris-help-panel" popover="auto">
      <strong>How to search</strong>
      <ul><li>Search by vendor, site, PO, or invoice number</li><li>Open documents to attach files or a folder</li><li>Show me my commands</li></ul>
    </div>
    <div class="iba-iris-network" aria-hidden="true"></div>
    <div class="iba-iris-answer" aria-live="polite"></div>
    <section class="iba-iris-invoice-search" hidden><p data-count aria-live="polite"></p><div class="iba-iris-search-grid">
      <nav data-results-tree aria-label="Invoice matches"></nav>
    </div></section>
    <details class="iba-iris-tools" hidden><summary>Document search</summary>
      <div class="iris-document-source" role="group" aria-label="Search source">
        <button type="button" data-document-source="local" aria-pressed="true">This PC</button>
        <button type="button" data-document-source="sharepoint" aria-pressed="false">SharePoint</button>
      </div>
      <div data-document-local class="iris-document-location">
        <button type="button" data-pick-files>Choose files</button>
        <button type="button" data-pick-folder>Choose folder</button><button type="button" data-clear-folder hidden>Clear folder</button>
        <span data-file-selection hidden></span><span data-folder-selection hidden></span>
        <input data-iris-files type="file" multiple accept=".pdf,.csv,.txt,.png,.jpg,.jpeg,.webp" hidden>
        <input data-iris-folder type="file" webkitdirectory multiple hidden>
        <details class="iris-document-report-tools" data-share-path-options hidden><summary>WhatsApp path format</summary>
          <label>Selected folder’s full Windows path (optional)<input data-iris-share-path type="text" placeholder="V:\\02 - Company Documents\\01 - IBA Trdg &amp; Cont"></label>
        </details>
      </div>
      <label data-document-cloud hidden>SharePoint folder link (optional)<input data-iris-sp-folder type="url" placeholder="Leave blank to search all accessible folders"></label>
      <label class="iris-document-query">Search phrase<input data-iris-query type="search" placeholder="Completion certificate or drawing number"></label>
      <div class="iba-iris-shortcuts"><button type="button" data-sp-search hidden>Search SharePoint</button><button type="button" data-review disabled>Search files</button><button type="button" data-stop-review hidden>Stop scan</button></div>
      <details class="iris-document-report-tools"><summary>Drawing reports</summary>
        <button type="button" data-drawings disabled>Drawing revision report</button><button type="button" data-export disabled>Download PDF</button>
      </details>
    </details>
    <p role="status"></p><div class="iba-iris-browser" hidden><nav aria-label="Matching folders and files"></nav><section aria-label="File preview"></section></div>
    <details class="iba-iris-report" hidden><summary>Report details</summary><pre hidden></pre></details>
    </div><section class="iba-iris-viewer" data-invoice-viewer aria-label="Invoice document preview"></section>`;
  root.appendChild(dialog);
  try { irisV2(dialog); } catch (e) { console.warn('IRIS v2 layout', e); } // p259: new IRIS look
  const ask = dialog.querySelector('.iba-iris-ask');
  const answer = dialog.querySelector('.iba-iris-answer');
  (dialog.querySelector('.iris-dock') || dialog.querySelector('.iba-iris-top')).prepend(ask);
  const help = dialog.querySelector('.iba-iris-search-help');
  const helpPanel = dialog.querySelector('#iba-iris-help-panel');
  ask.after(help);
  dialog.querySelector('.iba-iris-top').append(helpPanel);
  let helpTimer;
  helpPanel.addEventListener('toggle', () => {
    help.setAttribute('aria-expanded', String(helpPanel.matches(':popover-open')));
    if (!helpPanel.matches(':popover-open')) clearTimeout(helpTimer);
  });
  help.addEventListener('click', () => {
    if (helpPanel.matches(':popover-open')) { helpPanel.hidePopover(); return; }
    helpPanel.showPopover();
    const anchor = help.getBoundingClientRect();
    const { width, height } = helpPanel.getBoundingClientRect();
    const right = anchor.right + 10;
    const left = anchor.left - width - 10;
    const beside = right + width <= innerWidth - 10 || left >= 10;
    const x = right + width <= innerWidth - 10 ? right : left >= 10 ? left :
      Math.min(Math.max(10, anchor.right - width), innerWidth - width - 10);
    const y = beside ? anchor.top : anchor.bottom + 10;
    helpPanel.style.left = x + 'px';
    helpPanel.style.top = Math.max(10, Math.min(y, innerHeight - height - 10)) + 'px';
    clearTimeout(helpTimer);
    helpTimer = setTimeout(() => {
      if (helpPanel.matches(':popover-open')) helpPanel.hidePopover();
    }, 8000);
  });
  dialog.addEventListener('close', () => clearTimeout(helpTimer), { once: true });
  // p372: IBA Information folders live inside IRIS only while the stage is 'info'
  new MutationObserver(() => { if (dialog.dataset.irisStage !== 'info') window.ibaOfficeInfo?.unmount?.(); }).observe(dialog, { attributes: true, attributeFilter: ['data-iris-stage'] });
  dialog.addEventListener('close', () => window.ibaOfficeInfo?.unmount?.(), { once: true });
  cmdHistKeys(ask.querySelector('input')); // p309
  ask.addEventListener('submit', event => {
    event.preventDefault();
    if (ask.ariaBusy === 'true') return;
    cmdHistAdd(ask.querySelector('input').value);
    if (helpPanel.matches(':popover-open')) helpPanel.hidePopover();
    ask.ariaBusy = 'true';
    dialog.dataset.irisBusy = 'true';
    const question = ask.querySelector('input').value;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animated = !reduced && !/\b(?:commands?|upload|import|print|rafi|summary|summarize|cheque|documents|files)\b/i.test(question);
    if (!animated) delete dialog.dataset.irisBusy;
    const delay = animated ? 1050 : 0;
    dialog.dataset.irisStage = 'search';
    dialog.querySelector('.iba-iris-invoice-search').hidden = true;
    window.ibaPdfPanel?.close();
    setTimeout(async () => {
      try { if (dialog.open) await answerOfficeQuestion(question, answer, dialog); }
      finally { ask.ariaBusy = 'false'; delete dialog.dataset.irisBusy; }
    }, delay);
  });
  const [filesInput, folderInput, query] = dialog.querySelectorAll('[data-iris-files], [data-iris-folder], [data-iris-query]');
  const review = dialog.querySelector('[data-review]');
  const stopReview = dialog.querySelector('[data-stop-review]');
  let activeReview;
  stopReview.addEventListener('click', () => activeReview?.abort());
  const drawings = dialog.querySelector('[data-drawings]');
  const download = dialog.querySelector('[data-export]');
  const status = dialog.querySelector('p[role="status"]');
  const output = dialog.querySelector('pre');
  const documentTools = dialog.querySelector('.iba-iris-tools');
  const backToAsk = document.createElement('button');
  backToAsk.type = 'button';
  backToAsk.textContent = 'Back to Ask IRIS';
  backToAsk.className = 'iris-document-back';
  backToAsk.onclick = () => {
    documentTools.hidden = true;
    showFileResults([]);
    dialog.querySelector('.iba-iris-ask input')?.focus();
  };
  dialog.querySelector('.iba-iris-top').insertBefore(backToAsk, dialog.querySelector('[data-close]'));
  const syncDocumentMode = () => { dialog.classList.toggle('iris-document-mode', !documentTools.hidden); };
  const documentObserver = new MutationObserver(syncDocumentMode);
  documentObserver.observe(documentTools, { attributes: true, attributeFilter: ['hidden'] });
  dialog.addEventListener('close', () => documentObserver.disconnect(), { once: true });
  const sources = dialog.querySelectorAll('[data-document-source]');
  for (const button of sources) button.addEventListener('click', () => {
    const cloud = button.dataset.documentSource === 'sharepoint';
    sources.forEach((source) => source.setAttribute('aria-pressed', String(source === button)));
    dialog.querySelector('[data-document-local]').hidden = cloud;
    dialog.querySelector('[data-document-cloud]').hidden = !cloud;
    dialog.querySelector('[data-sp-search]').hidden = !cloud;
    review.hidden = cloud;
  });
  const browser = dialog.querySelector('.iba-iris-browser');
  const resultsList = browser.querySelector('nav');
  const preview = browser.querySelector('section');
  const pathOf = file => file.webkitRelativePath || file.name;
  let files = irisDocumentFolder, previewUrl = '', previewVersion = 0;
  function clearPreview() {
    previewVersion++;
    preview.replaceChildren();
    preview.hidden = true;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = '';
  }
  async function previewFile(file) {
    if (/\.(?:png|jpe?g|webp)$/i.test(file.name)) {
      clearPreview();
      const version = previewVersion, box = dialog.querySelector('[data-invoice-viewer]');
      window.ibaPdfPanel?.close();
      box.replaceChildren();
      dialog.dataset.irisStage = 'preview';
      const back = document.createElement('button');
      back.type = 'button'; back.className = 'iba-iris-back-results'; back.textContent = 'Back to files';
      back.onclick = () => { clearPreview(); box.replaceChildren(); dialog.dataset.irisStage = 'search'; };
      const title = document.createElement('h3'); title.textContent = file.name;
      const where = document.createElement('p'); where.textContent = pathOf(file);
      box.append(back, title, where);
      try {
        if (file.size > 50 * 1024 * 1024) throw new Error('This image is too large to preview here.');
        const ext = file.name.split('.').pop().toLowerCase();
        const bytes = file.__sp ? await window.ibaM365.download(file.__sp) : file;
        if (version !== previewVersion || !dialog.open) return;
        previewUrl = URL.createObjectURL(new Blob([bytes], { type: 'image/' + (ext === 'jpg' ? 'jpeg' : ext) }));
        const photo = document.createElement('img');
        photo.className = 'iris-image-preview'; photo.alt = file.name; photo.src = previewUrl;
        box.append(photo);
      } catch (error) {
        if (version === previewVersion && dialog.open) box.append(error.message || 'Could not open the image.');
      }
      return;
    }
    if (/\.pdf$/i.test(file.name) && window.ibaPdfPanel?.previewLocal && file.size <= 50 * 1024 * 1024) { // p269 (martin): the same wide viewer as INV / SRV / LPO
      clearPreview();
      const box = dialog.querySelector('[data-invoice-viewer]');
      window.ibaPdfPanel.close(); box.replaceChildren(); dialog.dataset.irisStage = 'preview';
      const head = document.createElement('h3'); head.textContent = file.name;
      const back = document.createElement('button'); back.type = 'button'; back.className = 'iba-iris-back-results'; back.textContent = 'Back to files';
      back.addEventListener('click', () => { window.ibaPdfPanel.close(); dialog.dataset.irisStage = 'search'; });
      const meta = document.createElement('p'); const where = pathOf(file); meta.textContent = (file.__sp ? 'SharePoint · ' : 'This PC · ') + (where.includes('/') ? where.slice(0, where.lastIndexOf('/')) : 'Selected files');
      const tabs = document.createElement('div'); tabs.className = 'iba-iris-shortcuts iba-iris-pdf-tabs';
      const host = document.createElement('div'); host.className = 'iba-iris-invoice-paper';
      const fit = document.createElement('button'); fit.type = 'button'; fit.className = 'iba-iris-fit'; fit.textContent = 'Fit width';
      fit.addEventListener('click', () => { const wide = host.classList.toggle('is-wide'); fit.textContent = wide ? 'Fit page' : 'Fit width'; });
      tabs.append(fit); box.append(back, head, meta, tabs, host);
      const src = file;
      window.ibaPdfPanel.previewLocal({ host, title: file.name, where: (file.__sp ? 'SharePoint · ' : '') + where },
        async () => src.__sp ? window.ibaM365.download(src.__sp) : new Uint8Array(await src.arrayBuffer()));
      return;
    }
    dialog.dataset.irisStage = 'search';
    if (file && file.__sp) { // p268: a SharePoint search result: read that one file from Microsoft 365, then preview it the same way
      clearPreview(); preview.hidden = false; const v = previewVersion; preview.textContent = 'Reading ' + file.name + ' from SharePoint…';
      try { const bytes = await window.ibaM365.download(file.__sp); if (v !== previewVersion || !dialog.open) return;
        file = new File([bytes], file.name); }
      catch (error) { if (v === previewVersion && dialog.open) preview.textContent = error.message || String(error); return; }
    }
    clearPreview();
    preview.hidden = false;
    const version = previewVersion;
    const title = document.createElement('h3');
    title.textContent = file.name;
    preview.append(title);
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error('This file is too large to preview here.');
      const extension = file.name.split('.').pop().toLowerCase();
      if (extension === 'pdf') {
        const header = await readIrisFile(file.slice(0, 1024), AbortSignal.timeout(10000), true);
        if (!header.includes('%PDF-')) throw new Error('This file does not have a readable PDF header.');
        if (version !== previewVersion || !dialog.open) return;
        previewUrl = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }));
        const frame = document.createElement('iframe');
        frame.title = file.name;
        frame.src = previewUrl;
        preview.append(frame);
      } else if (['png', 'jpg', 'jpeg', 'webp'].includes(extension)) {
        const mime = extension === 'jpg' ? 'jpeg' : extension;
        previewUrl = URL.createObjectURL(new Blob([file], { type: 'image/' + mime }));
        const photo = document.createElement('img');
        photo.alt = file.name;
        photo.src = previewUrl;
        preview.append(photo);
      } else if (['csv', 'txt'].includes(extension)) {
        const text = await readIrisFile(file.slice(0, 200000), AbortSignal.timeout(10000), true);
        if (version !== previewVersion || !dialog.open) return;
        const pre = document.createElement('pre');
        pre.textContent = text;
        preview.append(pre);
      } else {
        throw new Error('Preview is available for PDF, image, CSV, and text files.');
      }
    } catch (error) {
      if (version === previewVersion && dialog.open) preview.append(error.message);
    }
  }
  const JUNK = /^(thumbs\.db|desktop\.ini|\.ds_store)$|^~\$/i;
  const fileViewer = dialog.querySelector('[data-invoice-viewer]');
  let fileFolder = '';
  function shareFileFolder(file) {
    let link = file.__sp?.webUrl || '';
    if (link) {
      try {
        const url = new URL(link);
        if (url.protocol !== 'https:' || !url.hostname.endsWith('.sharepoint.com')) throw new Error('Invalid SharePoint link');
        url.pathname = url.pathname.slice(0, url.pathname.lastIndexOf('/')) || '/';
        url.search = '';
        url.hash = '';
        link = url.href;
      } catch (_) { link = ''; }
    }
    const path = pathOf(file);
    const relative = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    if (!link && !relative) return;
    const selectedRoot = file.webkitRelativePath && files === irisDocumentFolder ? irisDocumentSharePath : '';
    const childPath = relative.split('/').slice(1).join('\\');
    const windowsPath = selectedRoot ? [selectedRoot.replace(/[\\/]+$/, ''), childPath].filter(Boolean).join('\\') : relative.replaceAll('/', '\\');
    const message = link || windowsPath;
    window.open('https://wa.me/?text=' + encodeURIComponent(message), '_blank', 'noopener');
  }
  function showFileResults(matches) {
    const folders = new Map();
    for (const file of matches) {
      if (JUNK.test(file.name)) continue;
      const path = pathOf(file);
      const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : 'Selected files';
      if (!folders.has(folder)) folders.set(folder, []);
      folders.get(folder).push(file);
    }
    resultsList.classList.add('iba-iris-ftree');
    browser.hidden = !folders.size;
    function display(folder = '') {
      fileFolder = folder;
      clearPreview();
      window.ibaPdfPanel?.close();
      fileViewer.replaceChildren();
      resultsList.replaceChildren();
      dialog.dataset.irisStage = 'search';
      if (!folders.size) return;
      if (!folder) {
        const tiles = document.createElement('div');
        tiles.className = 'iris-file-folders';
        const colors = ['#a8e6c4', '#9fd7e0', '#f3d48f', '#c9b6ff'];
        [...folders.entries()].forEach(([path, entries], index) => {
          const tile = document.createElement('button');
          tile.type = 'button';
          tile.className = 'iris-file-folder-tile';
          tile.style.setProperty('--file-folder-color', colors[index % colors.length]);
          const label = document.createElement('strong');
          const count = document.createElement('small');
          label.textContent = path.split('/').pop();
          count.textContent = entries.length + (entries.length === 1 ? ' match' : ' matches');
          tile.title = path;
          tile.append(label, count);
          tile.onclick = () => display(path);
          tiles.append(tile);
        });
        resultsList.append(tiles);
        return;
      }
      const entries = folders.get(folder);
      const header = document.createElement('div');
      header.className = 'iris-file-folder-head';
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'iris-file-back';
      back.textContent = '‹ All folders';
      back.onclick = () => display();
      const name = document.createElement('strong');
      name.textContent = folder;
      header.append(back, name);
      resultsList.append(header);
      for (const file of entries) {
        const row = document.createElement('div');
        row.className = 'iris-file-row';
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'iris-file-open';
        const filename = document.createElement('span');
        filename.textContent = file.name;
        const action = document.createElement('small');
        action.textContent = 'Preview ›';
        open.append(filename, action);
        open.title = pathOf(file);
        open.onclick = () => {
          resultsList.querySelector('[aria-current="true"]')?.removeAttribute('aria-current');
          open.setAttribute('aria-current', 'true');
          previewFile(file);
        };
        const send = document.createElement('button');
        send.type = 'button';
        send.className = 'iris-file-share';
        send.textContent = 'Share folder location';
        send.setAttribute('aria-label', 'Share the folder location for ' + file.name + ' on WhatsApp');
        send.onclick = () => shareFileFolder(file);
        row.append(open);
        if (file.__sp?.webUrl || pathOf(file).includes('/')) row.append(send);
        resultsList.append(row);
      }

    }
    display(folders.has(fileFolder) ? fileFolder : '');
    if (folders.size) dialog.querySelector('.iba-iris-tools').open = false;
  }
  // p268 (martin): search SharePoint itself instead of choosing a 300,000-file folder: Microsoft 365 already indexes the
  // names and the text inside the files, so only the matches come back and only the clicked file is read.
  const documentScan = document.createElement('div');
  documentScan.className = 'iris-document-scan';
  documentScan.hidden = true;
  documentScan.setAttribute('aria-hidden', 'true');
  status.after(documentScan);
  async function scanDocumentSource(label) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    documentScan.hidden = false;
    window.ibaOfficeInfo?.paintCabinetScan?.(documentScan, ['Folders', 'Files', 'Matches']);
    status.textContent = label;
    await new Promise(resolve => setTimeout(resolve, 480));
    documentScan.hidden = true;
    documentScan.replaceChildren();
  }
  let startingDocumentScan = false;
  const spSearch = dialog.querySelector('[data-sp-search]');
  const spFolder = dialog.querySelector('[data-iris-sp-folder]');
  try { spFolder.value = localStorage.getItem('iba-iris-sp-folder-v1') || ''; } catch (_) {}
  spFolder.addEventListener('change', () => { try { localStorage.setItem('iba-iris-sp-folder-v1', spFolder.value.trim()); } catch (_) {} });
  spSearch.addEventListener('click', async () => {
    const M = window.ibaM365; const q = query.value.trim();
    if (!M) { status.textContent = 'Microsoft 365 search is not loaded. Reload the page.'; return; }
    if (!q) { status.textContent = 'Type what to look for, for example: completion certificate 175.'; query.focus(); return; }
    const link = spFolder.value.trim();
    if (link && !/^https:\/\/[^/]+\.sharepoint\.com\//i.test(link)) { status.textContent = 'The folder link must be a SharePoint link (https://….sharepoint.com/…), or leave it empty.'; return; }
    spSearch.disabled = true;
    try {
      if (!M.has()) { status.textContent = 'Signing in with Microsoft 365…'; await M.signIn(); }
      status.textContent = 'Searching SharePoint for "' + q + '"…';
      dialog.__irisTopic?.(q); dialog.dataset.irisStage = 'search'; dialog.dataset.irisBusy = 'true'; // p269: same scan animation as the invoice search
      let hits; try { [hits] = await Promise.all([M.searchAll(q, link), scanDocumentSource('Searching SharePoint…')]); } finally { delete dialog.dataset.irisBusy; }
      if (!dialog.open) return;
      const list = hits.map((h) => ({ name: h.name, size: h.size, webkitRelativePath: M.folderOf(h.webUrl) + '/' + h.name, __sp: h }));
      showFileResults(list);
      status.textContent = list.length ? list.length + (list.length >= 100 ? '+' : '') + ' files found in SharePoint' + (link ? ' (only that folder)' : '') + '. Choose a folder to see its matches.'
        : 'Nothing in SharePoint matches "' + q + '"' + (link ? ' in that folder' : '') + '. Try fewer or other words.';
    } catch (error) {
      status.textContent = error.code === 'signin' || /popup|auth\//i.test(String(error.code || error.message)) ? M.signInError(error) : (error.message || String(error));
    } finally { spSearch.disabled = false; }
  });
  const pickFiles = dialog.querySelector('[data-pick-files]');
  const pickFolder = dialog.querySelector('[data-pick-folder]');
  const fileSelection = dialog.querySelector('[data-file-selection]');
  const folderSelection = dialog.querySelector('[data-folder-selection]');
  const clearFolder = dialog.querySelector('[data-clear-folder]');
  const pathOptions = dialog.querySelector('[data-share-path-options]');
  const sharePath = dialog.querySelector('[data-iris-share-path]');
  sharePath.value = irisDocumentSharePath;
  sharePath.addEventListener('input', () => {
    irisDocumentSharePath = sharePath.value.trim().replaceAll('/', '\\');
  });
  const displayFolder = () => {
    const selected = irisDocumentFolder.length > 0;
    pickFolder.textContent = selected ? 'Change folder' : 'Choose folder';
    folderSelection.hidden = !selected;
    clearFolder.hidden = !selected;
    pathOptions.hidden = !selected || files !== irisDocumentFolder;
    folderSelection.textContent = selected ? pathOf(irisDocumentFolder[0]).split('/')[0] + ' · ' + irisDocumentFolder.length + ' files' : '';
  };
  displayFolder();
  review.disabled = !files.length;
  drawings.disabled = !files.some(file => /\.pdf$/i.test(file.name));
  clearFolder.addEventListener('click', () => {
    if (activeReview) return;
    if (files === irisDocumentFolder) {
      files = [];
      showFileResults([]);
      review.disabled = drawings.disabled = download.disabled = true;
      output.hidden = true;
      output.closest('details').hidden = true;
    }
    irisDocumentFolder = [];
    irisDocumentSharePath = sharePath.value = '';
    displayFolder();
    status.textContent = 'Folder cleared.';
  });
  pickFiles.addEventListener('click', () => { filesInput.value = ''; filesInput.click(); });
  pickFolder.addEventListener('click', () => { folderInput.value = ''; folderInput.click(); });
  for (const input of [filesInput, folderInput]) input.addEventListener('cancel', () => {
    status.textContent = input === folderInput ? 'Folder selection closed. The previous selection is still available.' :
      'File selection closed. The previous selection is still available.';
  });
  for (const input of [filesInput, folderInput]) input.addEventListener('change', () => {
    const selected = Array.from(input.files);
    if (!selected.length) {
      status.textContent = 'The browser did not return any files. Check that the folder is available on this PC or choose a smaller subfolder.';
      return;
    }
    files = selected;
    fileSelection.hidden = input !== filesInput;
    if (input === folderInput) {
      irisDocumentFolder = files;
      irisDocumentSharePath = sharePath.value = '';
    }
    displayFolder();
    fileSelection.textContent = input === filesInput ? files.length + ' files selected' : 'No files selected';

    showFileResults([]);
    review.disabled = false;
    drawings.disabled = !files.some(file => /\.pdf$/i.test(file.name));
    download.disabled = true;
    output.hidden = true;
    output.closest('details').hidden = true;
    status.textContent = files.length + ' files ready to search.';
  });
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { activeReview?.abort(); clearPreview(); window.ibaPdfPanel?.close(); dialog.remove(); }, { once: true });
  async function reviewFiles(drawingMode) {
    const phrase = query.value.trim().toLowerCase();
    const terms = phrase.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const largeFolder = files.length > 500;
    if (largeFolder && !drawingMode && !terms.length) {
      status.textContent = 'Enter a search phrase to look through this large folder by name.';
      query.focus();
      return;
    }
    const matches = value => {
      const text = value.toLowerCase();
      return terms.length > 0 && terms.every(term => text.includes(term));
    };
    const named = files.filter(file => matches(pathOf(file)));
    if (activeReview) return;
    const scan = new AbortController();
    activeReview = scan;
    dialog.__irisTopic?.(phrase || (drawingMode ? 'drawing revisions' : 'your files')); dialog.dataset.irisStage = 'search'; dialog.dataset.irisBusy = 'true'; // p269: same scan animation
    const found = new Set(terms.length ? named : files);
    showFileResults(drawingMode ? [] : [...found].slice(0, 250));
    const candidates = files.filter(file => drawingMode ? /\.pdf$/i.test(file.name) : /\.(pdf|csv|txt)$/i.test(file.name));
    const namedFiles = new Set(named);
    const selection = drawingMode ? candidates.slice(0, 30) :
      terms.length && !largeFolder ? [...candidates.filter(file => namedFiles.has(file)), ...candidates.filter(file => !namedFiles.has(file))] : [];
    const drawingRecords = [];
    for (const input of [filesInput, folderInput, pickFiles, pickFolder, query]) input.disabled = true;
    review.disabled = drawings.disabled = download.disabled = true;
    stopReview.hidden = !selection.length;
    output.hidden = true;
    const report = [
      'IRIS file review · ' + files.length + ' selected files',
      phrase && 'Search: ' + query.value.trim()
    ].filter(Boolean);
    let attempted = 0, unread = 0;
    try {
      if (terms.length) {
        report.push('', `Matching names or paths: ${named.length}`);
        report.push(...named.slice(0, 100).map(file => '  ' + pathOf(file)));
        if (named.length > 100) report.push('  Showing the first 100 filename matches.');
        report.push('', 'Content review');
      }
      for (const file of selection) {
        if (scan.signal.aborted || !dialog.open) break;
        attempted++;
        status.textContent = (drawingMode ? '' : found.size + ' found · ') +
          'Checking ' + attempted + ' of ' + selection.length + ' · ' + file.name;
        report.push('', pathOf(file));
        if (file.size > 25 * 1024 * 1024) {
          unread++;
          report.push('  Skipped: larger than 25 MB.');
          if (drawingMode) drawingRecords.push({ path: pathOf(file), problem: 'Larger than 25 MB' });
          continue;
        }
        try {
          const { contents, pages, checked } = await irisFileText(file, scan.signal);
          if (pages) report.push('  Pages checked: ' + checked + ' of ' + pages);
          if (drawingMode) drawingRecords.push({ path: pathOf(file),
            ...drawingRevisionEvidence(file.name, contents.slice(0, 200000)) });
          if (matches(contents.slice(0, 200000))) found.add(file);
          if (!contents.trim()) { unread++; report.push('  No readable text found. A scanned PDF may need OCR.'); continue; }
          const source = (file.name + ' ' + contents).slice(0, 200000);
          const revisions = [...new Set(Array.from(source.matchAll(/\brev(?:ision)?[.\s:_-]+([A-Z]?\d{1,3}|[A-Z]\b)/gi), (match) => match[1].toUpperCase()))];
          if (revisions.length) report.push('  Possible revisions: ' + revisions.slice(0, 8).join(', '));
          if (phrase) {
            const at = source.toLowerCase().indexOf(phrase);
            report.push(at < 0 ? (matches(contents.slice(0, 200000)) ? '  All search words occur in checked text.' : '  Search words not found in checked text.') : '  Match: ' + source.slice(Math.max(0, at - 35), at + phrase.length + 95).replace(/\s+/g, ' ').trim());
          } else {
            report.push('  Text preview: ' + contents.trim().replace(/\s+/g, ' ').slice(0, 200));
          }
        } catch (error) {
          if (scan.signal.aborted) break;
          unread++;
          const problem = error.name === 'TimeoutError' ? 'Timed out reading the file' : 'Could not read this file';
          report.push('  ' + problem + '.');
          if (drawingMode) drawingRecords.push({ path: pathOf(file), problem });
        }
      }
      if (!dialog.open) return;
      if (drawingMode) {
        report.splice(0, report.length, ...drawingRegisterLines(drawingRecords),
          '', `Scope: ${selection.length} of ${candidates.length} PDFs; up to 50 pages and 200,000 characters per file. Latest means latest among the selected evidence. Scans may need OCR.`);
      }
      if (scan.signal.aborted) report.push('', 'Stopped after ' + attempted + ' of ' + selection.length + ' files.');
      output.textContent = report.join('\n');
      output.hidden = false;
      output.closest('details').hidden = false;
      if (drawingMode) output.closest('details').open = true;
      if (drawingMode || (terms.length && found.size !== named.length)) {
        showFileResults(drawingMode ? selection.slice(0, attempted) : [...found].slice(0, 250));
      }
      const countText = found.size ? found.size + ' files found. Choose a folder to see its matches.' :
        (largeFolder ? 'No matching filenames or paths.' : 'No matching files in the checked names or readable text.');
      const scope = largeFolder && !drawingMode ? ' Names and paths only. Choose a subfolder to search inside documents.' : '';
      const limit = !drawingMode && found.size > 250 ? ' Showing the first 250 matches.' : '';
      const incomplete = unread ? ' ' + unread + ' files could not be fully checked. See Report details.' : '';
      status.textContent = (scan.signal.aborted ? 'Scan stopped. ' : '') +
        (drawingMode ? 'Drawing register ready. Select a PDF to verify the source.' : countText) + limit + scope + incomplete;
    } finally {
      delete dialog.dataset.irisBusy;
      activeReview = null;
      stopReview.hidden = true;
      for (const input of [filesInput, folderInput, pickFiles, pickFolder, query]) input.disabled = false;
      review.disabled = false;
      download.disabled = output.hidden;
      drawings.disabled = !files.some(file => /\.pdf$/i.test(file.name));
    }
  }
  review.addEventListener('click', async () => {
    if (activeReview || startingDocumentScan) return;
    startingDocumentScan = true;
    try {
      await scanDocumentSource('Searching selected files…');
      if (dialog.open && !documentTools.hidden) await reviewFiles(false);
    } finally { startingDocumentScan = false; }
  });
  drawings.addEventListener('click', () => reviewFiles(true));
  download.addEventListener('click', async () => {
    download.disabled = review.disabled = drawings.disabled = filesInput.disabled = folderInput.disabled = pickFiles.disabled = pickFolder.disabled = true;
    status.textContent = 'Preparing PDF…';
    try {
      const bytes = await buildIrisReportPdf(output.textContent);
      if (!dialog.open) return;
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url; link.download = 'iris-file-review.pdf'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = 'PDF downloaded.';
    } catch (error) {
      status.textContent = 'Could not export PDF. ' + (error.message || 'Try again.');
    } finally {
      download.disabled = review.disabled = filesInput.disabled = folderInput.disabled = pickFiles.disabled = pickFolder.disabled = false;
      drawings.disabled = !files.some(file => /\.pdf$/i.test(file.name));
    }
  });
  dialog.showModal();
  if (initialQuestion) { const box = dialog.querySelector('.iba-iris-ask input'); if (box) box.value = initialQuestion; dialog.__irisAsked?.(initialQuestion); answerOfficeQuestion(initialQuestion, answer, dialog); } // p258: show what was asked
}
window.ibaOfficeOpenIris = () => {
  if (!GUEST && isSuperNow()) openIrisWorkspace();
  else openOfficeIris();
};
// 18.0.0 patch 258 (martin: "the command should be more than a command ... it can show the IBA office or IRIS"):
// for Irwin (Super Admin) every lookup typed in the office bar opens IRIS with the answer, and anything the bar does
// not know goes to IRIS too (instead of the old "Try: ..." line). Guests keep IBA Information / their own work.
function irisLookup(s) {
  const t = String(s || '').trim().replace(/[?!.]+$/, '');
  if (/^(?:(?:bot\s*\d|rina|sami|rafi|ana)\b)/i.test(t)) return ''; // talking to a bot: the bot answers
  let m = t.match(/\b(TRF|STK|USE|RET)[-\s#]*(X?\d+)\b/i); if (m) return m[1].toUpperCase() + '-' + m[2].toUpperCase();
  if ((m = t.match(/^(?:(?:find|search(?:\s+for)?|look\s*(?:for|up)|show(?:\s+me)?|check)\s+)?((?:material(?:\s+stock)?|transfer|vehicle|plate|item|stock)\s+.+)$/i))) return m[1];
  if ((m = t.match(/\b(?:po|p\.o\.?|lpo|purchase\s+order)\s*(?:no\.?|number|#)?\s*(\d{4,7})\b/i))) return 'PO ' + m[1];
  if ((m = t.match(/\b(?:invoice|inv)\s*(?:no\.?|number|#)?\s*((?=[a-z0-9/-]*\d)[a-z0-9]+(?:[-/][a-z0-9]+)*)/i))) return m[1];
  if ((m = t.match(/\b(?:site|project)\s*#?\s*([a-z]{0,4}[- ]?\d{1,5})\b/i)) && !/\b(?:tasks?|jobs?)\b/i.test(t)) return 'site ' + m[1];
  if (/^\d{4,7}$/.test(t)) return 'PO ' + t;
  if ((m = t.match(/^(?:please\s+)?(?:find|search(?:\s+for)?|look\s*(?:for|up)|show(?:\s+me)?|where\s+is|check|status\s+of|what\s+happened\s+to)\s+(.+)$/i))) return m[1].replace(/^(?:the\s+)?(?:vendor|supplier)\s+/i, '');
  return '';
}
// 18.0.0 patch 406 (martin): My Invoice Tasks hands a search it cannot find to IRIS. IRIS then shows
// "← My Invoice Tasks" (and Esc does the same): IRIS closes and the task window opens again on the tab you were on
// (or the IRIS front screen with your search typed in). The X still just closes IRIS.
function irisBackToTasks(back) {
  const d = document.getElementById('iba-office-iris-workspace'); if (!d || !back) return;
  d.__backToTasks = back;
  let b = d.querySelector('.iris-back-tasks');
  if (!b) {
    b = document.createElement('button'); b.type = 'button'; b.className = 'iris-back-tasks';
    b.textContent = '← My Invoice Tasks'; b.title = 'Back to My Invoice Tasks (Esc)';
    const top = d.querySelector('.iba-iris-top'); top.insertBefore(b, top.querySelector('[data-close]'));
    const reopen = () => {
      const info = d.__backToTasks; d.__backToTasks = null;
      setTimeout(() => {
        if (!info || root.hidden || invoiceTaskWindow) return;
        openMyInvoiceTasks(info.tab || '');
        const w = invoiceTaskWindow; if (!w) return;
        if (!info.tab) {
          const i = w.querySelector('.iba-invtask-ask input'), say = w.querySelector('.iba-invtask-say');
          if (i) { i.value = info.term || ''; i.focus(); i.select(); }
          if (say && info.term) say.textContent = 'Back from IRIS. "' + info.term + '" is not in your tabs. Type another PO, invoice no., vendor or site.';
        } else w.querySelector('.iba-invtask-work input')?.focus();
      }, 0);
    };
    b.addEventListener('click', () => { d.__goBack = true; d.close(); });
    // Esc: back to the tasks instead of only closing (a popover open inside IRIS closes first by itself).
    // Chrome may refuse to cancel an Esc close, so the reopen runs from the close event, not from cancel.
    d.addEventListener('cancel', () => { if (d.__backToTasks) d.__goBack = true; });
    d.addEventListener('close', () => { if (d.__goBack) reopen(); d.__goBack = false; });
  }
}
function irisMine() { return !GUEST && isSuperNow(); }
function irisAsk(q) { // IRIS already open: ask in it; else open it with the question
  const d = document.getElementById('iba-office-iris-workspace'), f = d && d.querySelector('.iba-iris-ask'), i = f && f.querySelector('input');
  if (i) { i.value = q; if (!d.open) d.showModal(); f.requestSubmit(); return; }
  openIrisWorkspace(q);
}
// p304 (martin): copy an invoice no. for the SRV: Copy buttons in Rina's set and "copy inv 67619" in the command bar
function copyText(text, btn) {
  const v = String(text || ''); const done = () => { if (btn) { const o = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = o === 'Copied' ? 'Copy' : o; }, 1200); } };
  const old = () => { const a = document.createElement('textarea'); a.value = v; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (_) {} a.remove(); done(); };
  try { navigator.clipboard.writeText(v).then(done, old); } catch (_) { old(); }
}
const COPY_INV = /^(?:please\s+)?(?:copy|cp)\s+(?:the\s+)?(?:inv(?:oice)?s?\.?\s*(?:no\.?|nos?\b|number|num|#|ref)?)\s*(?:for|of|on)?\s*(?:po|lpo|p\.o\.?)?\s*(?:no\.?|#)?\s*(\d{4,7})\b/i;
// p305: invoice no. of a running / finished set item (saved items have no number: look it up by PO + key)
function invNoOf(x) { if (!x) return ''; if (x.inv) return String(x.inv); if (x.invNumber) return String(x.invNumber); const r = rows.find((q) => q.po === x.po && (!x.key || q.key === x.key)); return r ? String(r.invNumber || '') : ''; }
const copyBtn = (v) => v ? `<button type="button" class="iba-off-sm" data-copytext="${esc(v)}" title="Copy the invoice no. (for the SRV)">Copy</button>` : '';
// p306: also "copy 67619", "srv 67619", "inv no 67619" (command bar AND IRIS ask box). Rows = saved copy; none -> that one PO fresh.
const COPY_INV_ANY = /^(?:please\s+)?(?:(?:copy|cp)\s+(?:the\s+)?(?:inv(?:oice)?s?\.?\s*(?:no\.?|nos?\b|number|num|#|ref)?)?|(?:make\s+(?:the\s+)?)?srv\s*(?:for)?|inv(?:oice)?\s*(?:no\.?|number|#))\s*(?:for|of|on)?\s*(?:po|lpo|p\.o\.?)?\s*(?:no\.?|#)?\s*(\d{4,7})\s*[.!?]*$/i;
async function invNosFor(po) {
  if (!rows.length) { try { await loadData(true); } catch (_) {} }
  const pi = poInfo(po, {}) || {};
  let inv = rows.filter((r) => String(r.po).replace(/\D/g, '') === po);
  if (!inv.length) { const f = G('imReadPOInvoicesFresh'); try { const fr = typeof f === 'function' ? await f(po) : null; inv = Object.keys(fr || {}).map((k) => Object.assign({ po, key: k }, fr[k])); } catch (_) {} }
  const list1 = inv.filter((r) => String(r.invNumber || '').trim()).map((r) => ({ no: String(r.invNumber).trim(), what: [r.invEntryID, r.status || '?', r.attention ? 'att ' + r.attention : ''].filter(Boolean).join(' · '), open: !CLOSED.test(String(r.status || '').trim()), t: dateOf(r) }));
  const rec = jobRows.filter((r) => String(r.po).replace(/\D/g, '') === po && String(r.invNumber || '').trim())
    .map((r) => ({ no: String(r.invNumber).trim(), what: 'Reception · New Entry', open: true, t: dateOf(r) + 1 }));
  const seen = new Set(); const list = rec.concat(list1).filter((x) => !seen.has(x.no) && seen.add(x.no)).sort((a, b) => (b.open - a.open) || (b.t - a.t));
  const r0 = inv[0] || {};
  return { po, vendor: pi.vendor || r0.vendor_name || '', site: pi.site || r0.site_name || '', list };
}
function invNosHtml(r) {
  const btn = (x) => `<button type="button" class="iba-off-sm" data-copytext="${esc(x.no)}">Copy</button>`;
  return `Copied <b>${esc(r.list[0].no)}</b> · PO ${esc(r.po)}${r.vendor ? ' · ' + esc(r.vendor) : ''}${r.site ? ' · site ' + esc(r.site) : ''} (${esc(r.list[0].what)}).`
    + (r.list.length > 1 ? ` Other invoice nos. on this PO: ${r.list.slice(1, 8).map((x) => `${esc(x.no)} <small>${esc(x.what)}</small> ${btn(x)}`).join(' · ')}` : '');
}
async function copyInvNo(po) {
  const r = await invNosFor(po);
  if (!r.list.length) { log(`No invoice no. found for <b>PO ${esc(po)}</b> (Reception or invoices).`); return; }
  copyText(r.list[0].no); log(invNosHtml(r));
}
// p307 (martin): "under review" opens the Under Review invoices (Rina's set); each row has Open = the invoice in
// Invoice Entry (fill in details, Update), "Back to Office" returns
const NEW_ENTRY_CMD = /^(?:new|add)\s+(?:invoice\s+)?entry(?:\s+(?:for\s+)?(?:po\s*)?([A-Z0-9_-]+))?[.!?]*$/i; // p462: "new entry 4471"
const UNDER_REVIEW_CMD = /^(?:(?:open|show(?:\s+me)?|my|review)\s+)*(?:the\s+)?(?:under\s*review|ur)(?:\s+(?:set|invoices?|tray))?[.!?]*$/i;
async function openUnderReview() {
  if (!isSuperNow() || GUEST) { log('Under Review is Irwin’s desk.'); return; }
  if (!rows.length) await loadData(true);
  if (!setRows().length) { log('Nothing in Under Review right now.'); return; }
  await openTray();
}
// p462 (martin): New invoice entry inside the AI Office - for an invoice / SRV handed over by hand (not through Reception).
// The pop-up only collects the fields; saving fills the real Invoice Entry form behind the office and presses its own Add,
// so every Invoice Entry rule (Entry ID, invoice name, duplicate check, history, task list) stays the same.
let newEntryBusy = false;
const NE_WAIT = (ms) => new Promise((r) => setTimeout(r, ms));
function neToday() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function nePo(v) { return String(v == null ? '' : v).trim().toUpperCase().replace(/^PO[\s#:-]*/i, ''); }
function neNo(v) { const n = String(v == null ? '' : v); try { if (window.ibaReception?.normNo) return window.ibaReception.normNo(n); } catch (_) {} return n.trim().toLowerCase(); }
function nePoRow(po) { const all = G('allPOData'); return (all && po && all[po]) || null; }
async function nePoFind(po) { if (!po) return null; const p = nePoRow(po); if (p) return p; try { return await poFromFile(po); } catch (_) { return null; } } // p607
function openNewEntry(opts = {}) {
  if (!isSuperNow() || GUEST || root.hidden) return;
  document.getElementById('iba-office-newentry')?.remove();
  const statuses = [...(document.querySelectorAll('#im-status option') || [])].map((o) => o.value).filter(Boolean);
  if (!statuses.length) statuses.push('Under Review');
  let people = []; try { const f = G('ibaAllAttentionNames'); people = (typeof f === 'function' ? f() : []) || []; } catch (_) {}
  const dialog = document.createElement('dialog'); dialog.id = 'iba-office-newentry';
  dialog.innerHTML = '<header><h2><i class="fa-solid fa-file-circle-plus"></i> New invoice entry</h2><button type="button" data-close aria-label="Close">×</button></header>' +
    '<p class="ne-help">For an invoice or SRV handed to you directly. Saves the same way as Invoice Entry.</p>' +
    '<form autocomplete="off"><div class="ne-row"><label>PO<input name="po" required></label><label>Invoice date<input name="date" type="date" required></label></div>' +
    '<p class="ne-vendor"></p>' +
    '<label>Invoice no.<span class="ne-inv"><input name="inv" required><button type="button" data-q="i" title="I = IPC (next IPC number for this PO)">I</button><button type="button" data-q="f" title="F = Final (adds .Final to the IPC)">F</button><button type="button" data-q="5" title="5 = Five (puts the PO in front)">5</button></span></label>' +
    '<div class="ne-row"><label>Value (invoice amount)<input name="val" inputmode="decimal" placeholder="0.00" required></label><label>Amt Paid (amount to pay)<input name="paid" inputmode="decimal" placeholder="0.00"></label></div>' +
    '<div class="ne-row"><label>Status<select name="status">' + statuses.map((s) => '<option' + (s === 'Under Review' ? ' selected' : '') + '>' + esc(s) + '</option>').join('') + '</select></label>' +
    '<label>Attention<input name="att" list="iba-ne-people" placeholder="Usual person for the status"></label></div>' +
    '<datalist id="iba-ne-people">' + people.map((p) => '<option value="' + esc(p.value) + '">' + esc(p.position || '') + '</option>').join('') + '</datalist>' +
    '<label>Details<input name="details" placeholder="Optional"></label>' +
    '<label class="ne-nil"><input type="checkbox" name="nil"> No scan needed (Invoice name = nil)</label>' + // p470 (martin)
    '<p class="ne-msg" role="status"></p><footer><button type="submit" class="ne-save">Save</button><button type="button" data-close>Cancel (Esc)</button></footer></form>';
  const f = dialog.querySelector('form'), F = (n) => f.elements[n], msg = dialog.querySelector('.ne-msg'), vendor = dialog.querySelector('.ne-vendor');
  const note = (t, bad) => { msg.textContent = t || ''; msg.classList.toggle('is-bad', !!bad); };
  let paidTouched = false, poLook = 0;
  F('date').value = neToday();
  F('po').value = nePo(opts.po || ''); F('inv').value = String(opts.inv || '').trim();
  function showVendor() {
    const po = nePo(F('po').value), p = nePoRow(po);
    F('po').classList.remove('is-bad');
    if (!po) { vendor.textContent = ''; return; }
    const info = poInfo(po);
    vendor.textContent = p ? (info.vendor || 'Vendor not on the PO') + (info.site ? ' · Site ' + info.site : '') : 'Checking PO ' + po + '…';
    vendor.classList.toggle('is-bad', false);
    if (p) return;
    clearTimeout(poLook); poLook = setTimeout(async () => { // p607: a new PO (added in Progress-PO, not in POVALUE2 yet)
      const got = await nePoFind(po); if (nePo(F('po').value) !== po) return;
      if (got) { showVendor(); return; }
      vendor.textContent = 'PO ' + po + ' is not in the PO list or Progress-PO yet. Add it in Invoice Entry first.'; vendor.classList.add('is-bad');
    }, 450);
  }
  function needPo() { const po = nePo(F('po').value); if (po) return po; F('po').classList.add('is-bad'); F('po').placeholder = 'Type the PO first'; F('po').focus(); return ''; }
  F('po').addEventListener('input', showVendor);
  window.ibaPackingSlip?.mount({ input: F('inv'), amount: F('val'), getPO: () => F('po').value,
    anchor: F('inv').closest('label'), after: true,
    applySupplier: entry => {
      vendor.textContent = [entry.vendorName, entry.supplierId].filter(Boolean).join(' · ');
      vendor.classList.remove('is-bad');
    } });
  F('val').addEventListener('input', () => { if (!paidTouched) F('paid').value = F('val').value; });
  F('paid').addEventListener('input', () => { paidTouched = true; });
  dialog.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', async () => {
    const inv = F('inv'), v = inv.value.trim(), q = b.dataset.q;
    if (q === 'f') {
      if (/\.Final$/i.test(v)) { inv.focus(); return; }
      if (/\.IPC\/\d+$/i.test(v)) inv.value = v + '.Final'; else note('F works on an IPC number such as 12345.IPC/05. Press I first.', true);
      inv.focus(); return;
    }
    const po = needPo(); if (!po) return;
    if (q === '5') { if (!v.startsWith(po + '.')) inv.value = po + '.' + v; inv.focus(); return; }
    let count = 0; // I: same count as Invoice Entry (invoices already on this PO + 1)
    try { const fresh = G('imReadPOInvoicesFresh'); const bucket = typeof fresh === 'function' ? await fresh(po) : null; const all = G('allInvoiceData');
      count = Object.keys(bucket || (all && all[po]) || {}).length; } catch (_) {}
    inv.value = po + '.IPC/' + String(count + 1).padStart(2, '0'); inv.focus();
  }));
  dialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { if (!newEntryBusy) dialog.close(); }));
  dialog.addEventListener('cancel', (e) => { if (newEntryBusy) e.preventDefault(); });
  dialog.addEventListener('close', () => dialog.remove());
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); if (newEntryBusy) return;
    const d = { po: nePo(F('po').value), inv: F('inv').value.trim(), val: F('val').value.trim(), paid: F('paid').value.trim(), date: F('date').value, status: F('status').value, att: F('att').value.trim(), details: F('details').value.trim(), nil: !!F('nil').checked };
    d.packingSlip = window.ibaPackingSlip?.selected(F('inv'), d.po);
    const money = (v) => !v || /^-?[\d,]*\.?\d*$/.test(v.replace(/\s/g, ''));
    if (!d.po) { needPo(); return; }
    if (!(await nePoFind(d.po))) { note('PO ' + d.po + ' is not in the PO list or Progress-PO yet. Add it in Invoice Entry first.', true); return; }
    if (!d.inv || !d.val || !d.date) { note('Please fill in Invoice no., Value and Invoice date.', true); return; }
    if (!money(d.val) || !money(d.paid)) { note('Value and Amt Paid must be numbers.', true); return; }
    if (d.att && people.length && !people.some((p) => norm(p.value) === norm(d.att))) { note('Attention "' + d.att + '" is not a person in the list. Pick one from the list.', true); return; }
    const save = dialog.querySelector('.ne-save'); newEntryBusy = true; save.disabled = true; save.textContent = 'Saving…'; note('Checking PO ' + d.po + '…');
    try { const r = await saveNewEntry(d, note); if (r === 'saved') dialog.close(); }
    catch (err) { note('Not saved: ' + ((err && err.message) || err), true); }
    finally { newEntryBusy = false; save.disabled = false; save.textContent = 'Save'; }
  });
  dialog.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
  root.append(dialog); dialog.showModal(); showVendor();
  (F('po').value ? (F('inv').value ? F('val') : F('inv')) : F('po')).focus();
}
function neOffer(host, o, dlg) { // p462: "Add new entry" button under an IRIS answer that found no invoice
  if (!isSuperNow() || GUEST || !host) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'iba-off-sm iba-ne-offer'; b.innerHTML = '<i class="fa-solid fa-file-circle-plus"></i> Add new entry';
  b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); try { dlg?.close?.(); } catch (_) {} openNewEntry(o); });
  host.append(b);
}
async function saveNewEntry(d, note) {
  const fresh = G('imReadPOInvoicesFresh');
  const bucket = (typeof fresh === 'function' ? await fresh(d.po) : null) || (G('allInvoiceData') || {})[d.po] || {};
  const twin = Object.values(bucket).find((i) => i && neNo(i.invNumber) && neNo(i.invNumber) === neNo(d.inv));
  if (twin) { note('Invoice no. ' + d.inv + ' is already on PO ' + d.po + ' (' + (twin.invEntryID || '') + ', ' + (twin.status || 'no status') + '). Not saved.', true); return 'dup'; }
  note('Saving PO ' + d.po + ' · ' + d.inv + '…');
  const setF = (id, v) => { const el = document.getElementById(id); if (!el || v == null) return; el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  if (typeof window.ibaOpenShellPage === 'function') { try { await window.ibaOpenShellPage('im-invoice-entry'); } catch (_) {} }
  await NE_WAIT(300);
  const top = document.getElementById('im-po-search-input'); if (top) top.value = d.po;
  const ps = G('handlePOSearch'); if (typeof ps !== 'function') throw new Error('Invoice Entry is not loaded on this page.');
  await ps(d.po);
  for (let i = 0; i < 40 && norm(G('currentPO')) !== norm(d.po); i++) await NE_WAIT(200);
  if (norm(G('currentPO')) !== norm(d.po)) throw new Error('PO ' + d.po + ' could not be opened in Invoice Entry.');
  const modal = document.getElementById('im-invoice-entry-modal'), openM = G('openIMInvoiceEntryModal');
  if (modal && modal.classList.contains('hidden') && typeof openM === 'function') { openM(); await NE_WAIT(350); }
  if (G('currentlyEditingInvoiceKey')) { const rf = G('resetInvoiceForm'); if (typeof rf === 'function') rf(); await NE_WAIT(300); }
  window.importedJobHistory = null;
  setF('im-inv-no', d.inv); setF('im-inv-value', d.val.replace(/[,\s]/g, '')); setF('im-amount-paid', (d.paid || d.val).replace(/[,\s]/g, ''));
  window.ibaPackingSlip?.transfer(document.getElementById('im-inv-no'), d.packingSlip);
  setF('im-invoice-date', d.date);
  if (typeof window.imApplyQuickStatus === 'function') window.imApplyQuickStatus(d.status); else setF('im-status', d.status);
  await NE_WAIT(700); // the status picks its usual Attention first
  if (d.att && typeof window.ibaWriteAttention === 'function') { window.ibaWriteAttention(d.att); try { window.ibaAttentionPicker?.paintBox?.(); } catch (_) {} }
  if (d.details) setF('im-details', d.details);
  if (d.nil) setF('im-inv-name', 'nil'); // p470: nil = no invoice scan needed
  const before = new Set(Object.keys((G('allInvoiceData') || {})[d.po] || {}));
  const add = G('handleAddInvoice'); if (typeof add !== 'function') throw new Error('Invoice Entry Add is not loaded on this page.');
  const done = await Promise.race([Promise.resolve(add()).then(() => 'ok'), NE_WAIT(20000).then(() => 'slow')]);
  const after = (G('allInvoiceData') || {})[d.po] || {};
  const key = Object.keys(after).find((k) => !before.has(k) && neNo(after[k]?.invNumber) === neNo(d.inv));
  if (key) {
    const row = after[key];
    log(`New entry saved: <b>PO ${esc(d.po)}</b> · ${esc(d.inv)} · ${esc(row.invEntryID || '')} · ${esc(row.status || d.status)}${d.nil ? ' · nil (no scan)' : ''}${row.attention ? ' · ' + esc(row.attention) : ''}`);
    irisSay('Saved. PO ' + d.po + ', ' + (row.status || d.status) + '.');
    officeUpsert(d.po, key, row); setTimeout(() => loadData(true), 1500); // p607
    return 'saved';
  }
  // not saved: Invoice Entry said why (a message box), or is waiting for an answer - show it, never leave him stuck
  note(done === 'slow' ? 'Invoice Entry is waiting for an answer. Opening it so you can finish there.' : 'Not saved. Invoice Entry is open with your details so you can see why.', true);
  setTimeout(() => { document.getElementById('iba-office-newentry')?.close(); openInvoiceMonitor(); }, 1800);
  return 'open';
}
async function openInvoiceInApp(po, key) {
  hidePop(); tray = null;
  openInvoiceMonitor();
  try {
    if (typeof window.ibaOpenShellPage === 'function') await window.ibaOpenShellPage('im-invoice-entry');
    const ps = G('handlePOSearch'); if (typeof ps === 'function') await ps(po);
    setTimeout(() => { try { const f = G('populateInvoiceFormForEditing'); if (typeof f === 'function') f(key); } catch (e) { console.warn('Office: open invoice', e); } }, 600);
  } catch (e) { log('Could not open PO ' + esc(po) + ': ' + esc((e && e.message) || e)); }
}
// p309 (martin): like cmd: Arrow Up / Down in the command box (and the IRIS ask box) brings back what you typed
// today; Enter runs it again. Saved in this browser (localStorage iba-office-cmdhist-v1), starts empty each day (Qatar).
const CMD_HIST = 'iba-office-cmdhist-v1';
function cmdHistDay() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar' }).format(new Date()); }
function cmdHistList() { try { const v = JSON.parse(localStorage.getItem(CMD_HIST) || 'null'); return v && v.day === cmdHistDay() && Array.isArray(v.list) ? v.list : []; } catch (_) { return []; } }
function cmdHistAdd(t) {
  t = String(t || '').trim(); if (!t) return;
  const list = cmdHistList().filter((x) => x !== t); list.push(t);
  try { localStorage.setItem(CMD_HIST, JSON.stringify({ day: cmdHistDay(), list: list.slice(-100) })); } catch (_) {}
}
function cmdHistKeys(input, on) {
  if (!input || input.dataset.hist) return; input.dataset.hist = '1';
  let pos = -1, draft = '';
  input.addEventListener('input', () => { pos = -1; });
  input.addEventListener('keydown', (e) => {
    if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.altKey || e.ctrlKey || e.metaKey || (on && !on())) return;
    const list = cmdHistList(); if (!list.length) return;
    e.preventDefault(); e.stopPropagation();
    if (pos === -1) { if (e.key === 'ArrowDown') return; draft = input.value; pos = list.length; }
    pos = e.key === 'ArrowUp' ? Math.max(0, pos - 1) : pos + 1;
    if (pos >= list.length) { pos = -1; input.value = draft; } else input.value = list[pos];
    const n = input.value.length; try { input.setSelectionRange(n, n); } catch (_) {}
  });
  input.addEventListener('focus', () => { pos = -1; });
}
function openStaffPrintDesk(initialSearch = '') {
  if (root.hidden || !allowed() || Q('#iba-office-print-desk')) return;
  const panel = window.ibaPdfPanel;
  if (!panel) { log('Print preview is unavailable. Reload AI Office and try again.'); return; }
  const dialog = document.createElement('dialog');
  dialog.id = 'iba-office-print-desk';
  dialog.setAttribute('aria-label', 'Print Bot');
  dialog.innerHTML = `<header><h3>Print Bot</h3><button type="button" data-print-close>Close</button></header>
    <p>What would you like to print?</p>
    <form><label>Find a PO, invoice, vendor or site<input type="search" required></label>
    <button type="submit">Find document</button></form>
    <div class="iba-print-desk-actions"><button type="button" data-print-current>Print open document</button>
    <button type="button" data-print-attach>Attach PDF</button><input type="file" accept=".pdf,application/pdf" hidden></div>
    <p data-print-message role="status"></p><div data-print-preview hidden></div>`;
  const field = dialog.querySelector('input[type="search"]');
  field.value = initialSearch;
  const current = dialog.querySelector('[data-print-current]');
  const preview = dialog.querySelector('[data-print-preview]');
  const message = dialog.querySelector('[data-print-message]');
  const pickedFile = dialog.querySelector('input[type="file"]');
  const openTitle = panel.printableTitle?.();
  current.disabled = !openTitle;
  if (openTitle) current.textContent = 'Print ' + openTitle;
  dialog.querySelector('[data-print-close]').onclick = () => dialog.close();
  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault();
    if (!field.value.trim()) return;
    if (!window.ibaOfficeInfo) { message.textContent = 'IBA Information is unavailable.'; return; }
    dialog.close();
    window.ibaOfficeInfo.open(field.value.trim());
  };
  current.onclick = () => {
    if (!panel.printableTitle?.()) { current.disabled = true; return; }
    panel.print();
    dialog.close();
  };
  dialog.querySelector('[data-print-attach]').onclick = () => pickedFile.click();
  pickedFile.onchange = async () => {
    const file = pickedFile.files[0];
    if (!file) return;
    if (!/\.pdf$/i.test(file.name)) { message.textContent = 'Choose a PDF file.'; return; }
    current.disabled = true;
    current.textContent = 'Print attachment';
    preview.hidden = false;
    message.textContent = 'Opening ' + file.name + '…';
    await panel.previewLocal({ host: preview, title: file.name, where: 'Attached PDF' }, async () => new Uint8Array(await file.arrayBuffer()));
    if (!dialog.open) return;
    current.disabled = panel.printableTitle?.() !== file.name;
    message.textContent = current.disabled ? 'The PDF could not be opened.' :
      'Choose your printer and number of copies in the print dialog.';
  };
  dialog.addEventListener('close', () => {
    if (preview.querySelector('#iba-pdfp')) panel.close();
    dialog.remove();
  }, { once: true });
  root.append(dialog);
  dialog.showModal();
}
window.ibaOfficeOpenStaffPrint = openStaffPrintDesk;
// 18.0.0 patch 790 (martin): the command bar understands short / half-typed window names ("po pull" = PO Pull Out,
// "srv rel", "ready print", "ceo lis", "hafiz"), with small typos. A clear match opens the window; text that only
// partly fits a window says "I don't quite get what you want" and offers the closest commands to pick. Text with
// a number (PO / invoice / TRF) is never taken as a window name. Super Admin only (guests keep IBA Information).
// act:true = it does something (prints, collects): only offered as a pick, never opened by itself.
const OFFICE_WINDOWS = [
  { id: 'pull', name: 'PO Pull Out list', say: ['po pull out', 'po pullout', 'pull out list', 'pull out', 'pull po', 'sami pull', 'sami pull out'], run: () => btAction('sami-pull') },
  { id: 'pullcheck', name: 'Check open POs for pull-out', say: ['pull out check', 'check open pos'], act: true, run: () => sweepPullOut(true) },
  { id: 'pullprint', name: 'Print pull-out', say: ['print pull out', 'pull out print'], run: () => openPullPrint() },
  { id: 'pullwait', name: 'POs waiting to be pulled', say: ['which po to pull', 'waiting pull out'], run: () => checkWaitingPullOut() },
  { id: 'srv', name: 'SRV Releases', say: ['srv releases', 'srv release', 'srv scans', 'srv scan list', 'accounts scans', 'release srv'], run: () => btAction('review-accounts-scans') },
  { id: 'inv', name: 'INV scan list', say: ['inv scans', 'inv scan list', 'invoice scans', 'invoice scan list'], run: () => btAction('inv-scans') },
  { id: 'mdprint', name: 'MD approved · print page 1', say: ['md approved', 'md print', 'print md', 'ceo approved', 'md approved print', 'print md approved'], run: () => window.ibaCooPrint ? window.ibaCooPrint.open({ mode: 'md' }) : null }, // p810
  { id: 'cooprint', name: 'COO approved · print page 1', say: ['coo approved', 'coo print', 'print coo', 'coo approved print', 'print coo approved', 'coo page 1'], run: () => btAction('coo-print') }, // p791
  { id: 'rtp', name: 'Ready to Print', say: ['ready to print', 'ready print', 'esn print', 'print esn', 'rtp'], run: () => btAction('rtp') },
  { id: 'dna', name: 'Scan folders (delivery notes)', say: ['scan folders', 'dn scans', 'delivery note scans', 'delivery notes', 'dna', 'ana scans'], run: () => { if (window.ibaDna?.open) window.ibaDna.open(); else log('The scan folders are not loaded on this page.'); } },
  { id: 'pay', name: 'Payments', say: ['payments', 'payment list', 'payment report'], run: () => btAction('payments') },
  { id: 'wa', name: 'WhatsApp approval review', say: ['whatsapp review', 'wa review', 'approval reminders', 'whatsapp approvals'], run: () => btAction('wa-review') },
  { id: 'share', name: 'Share a status picture', say: ['share status', 'whatsapp status', 'status picture'], run: () => btAction('wa-status') },
  { id: 'tasks', name: 'My invoice tasks', say: ['invoice tasks', 'my invoice tasks', 'receipts'], run: () => openMyInvoiceTasks('') },
  { id: 'srvdone', name: 'SRV Done receipts', say: ['srv done', 'srv done receipts'], run: () => openMyInvoiceTasks('srv done') },
  { id: 'inproc', name: 'In Process returns', say: ['in process', 'in process returns', 'process returns'], run: () => openMyInvoiceTasks('in process') },
  { id: 'approved', name: 'Approved invoices', say: ['approved', 'approved invoices'], run: () => openMyInvoiceTasks('approved') },
  { id: 'ur', name: 'Under Review (Rina’s set)', say: ['under review', 'rina set', 'review the set', 'review set'], run: () => openUnderReview() },
  { id: 'sumset', name: 'Summary set', say: ['summary set', 'next summary'], run: () => sumcOpen() },
  { id: 'ceo', name: 'CEO list', say: ['ceo list', 'ceo approval list', 'md list', 'md approval'], run: () => openCeoList() },
  { id: 'sumprint', name: 'Print summary notes', say: ['print summary notes', 'summary notes', 'summary print'], run: () => command('print summary notes') },
  { id: 'batch', name: 'Batch and summary lists', say: ['batch list', 'summary list', 'my batch'], run: () => openInvoiceQueue() },
  { id: 'batchpick', name: 'Open batch (pick invoices)', say: ['open batch', 'batch pick', 'batch entry'], run: () => openBatchPicker() },
  { id: 'hafiz', name: 'Hafiz drawer (Reception)', say: ['hafiz drawer', 'hafiz', 'reception drawer', 'reception'], run: () => openHafizDrawer() },
  { id: 'admin', name: 'Admin tasks', say: ['admin tasks', 'all tasks'], run: () => openAdminTasks('') },
  { id: 'desk', name: 'My desk', say: ['my desk', 'desk'], run: () => { if (!openMyDesk()) log('My Desk is not loaded yet. Press Refresh on the page.'); } },
  { id: 'print', name: 'Print Bot', say: ['print bot', 'print area', 'rafi print'], run: () => openStaffPrintDesk('') },
  { id: 'new', name: 'New invoice entry', say: ['new entry', 'new invoice entry', 'add entry'], run: () => openNewEntry({}) },
  { id: 'urcsv', name: 'Under Review CSV', say: ['under review csv', 'rina csv'], run: () => exportRinaCsv() },
  { id: 'iris', name: 'IRIS', say: ['iris', 'open iris'], run: () => window.ibaOfficeOpenIris() },
  { id: 'setup', name: 'Office setup', say: ['office setup', 'setup rooms'], run: () => openSetup() },
  { id: 'cmds', name: 'My commands', say: ['my commands', 'command list', 'commands'], run: () => openMyCommands() },
  { id: 'collect', name: 'Rina collect from Reception', say: ['rina collect', 'collect reception'], act: true, run: () => command('rina collect') },
];
const WIN_FILLER = new Set(['open', 'show', 'me', 'the', 'a', 'go', 'to', 'please', 'pls', 'plz', 'my', 'list', 'window', 'page', 'tab', 'screen', 'bring', 'up', 'of', 'for', 'want', 'i', 'can', 'you', 'see']);
const WIN_WEAK = new Set(['po', 'pos', 'print', 'check', 'invoice', 'invoices', 'inv', 'list', 'scan', 'scans', 'set', 'review', 'report', 'in', 'out', 'done', 'all', 'note', 'notes', 'status']);
const winWords = (t) => norm(String(t || '').replace(/[’'`]/g, '').replace(/[^a-z0-9 ]+/gi, ' ')).split(' ').filter(Boolean).map((w) => (w === 'pos' ? 'po' : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
function winLev(a, b) { if (Math.abs(a.length - b.length) > 2) return 9; const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } }
  let n = d[b.length]; if (n === 2 && a.length === b.length) { const k = [...a].findIndex((c, i) => c !== b[i]); if (k >= 0 && a[k] === b[k + 1] && a[k + 1] === b[k] && a.slice(k + 2) === b.slice(k + 2)) n = 1; } return n; } // swapped letters count as one typo
function winTok(t, w) { // 3 exact, 2 start of the word, 1 one typo
  if (t === w) return 3;
  if (t.length >= 3 && w.startsWith(t)) return 2;
  if (t.length >= 4 && (winLev(t, w) <= (t.length >= 7 ? 2 : 1) || (w.length > t.length && winLev(t, w.slice(0, t.length)) <= 1))) return 1;
  return 0;
}
// { best, picks } : best = the one window the words clearly mean, picks = the closest windows when it is not clear
function winFind(text) {
  const s = String(text || '').trim();
  if (!s || /\d{3,}/.test(s) || s.split(/\s+/).length > 6) return { best: null, picks: [] };
  const all = winWords(s); const typed = all.filter((w) => !WIN_FILLER.has(w)); if (!typed.length) return { best: null, picks: [] };
  const joined = typed.join('');
  const scored = OFFICE_WINDOWS.map((w) => { let full = -1, part = 0, strong = 0, weak = 0;
    w.say.forEach((p) => { const aw = winWords(p).filter((x) => x === 'list' || !WIN_FILLER.has(x)); // 'list' stays so 'ceo lis' still fits if (!aw.length) return;
      if (aw.join('') === joined) { full = Math.max(full, 3 * typed.length + 2); strong = 1; return; }
      let sum = 0, ok = 0, st = 0; typed.forEach((t) => { let q = 0; aw.forEach((x) => { q = Math.max(q, winTok(t, x)); }); if (q) { sum += q; ok++; if (!WIN_WEAK.has(t) || q === 3 && aw.length === 1) st = 1; } });
      const cover = aw.filter((x) => typed.some((t) => winTok(t, x))).length / aw.length;
      if (ok === typed.length && st) { full = Math.max(full, sum + 2 * cover); strong = 1; }
      else if (st && ok) part = Math.max(part, sum * ok / typed.length);
      else if (ok) weak = Math.max(weak, sum); });
    return { w, full, part, strong, weak }; });
  const full = scored.filter((x) => x.full >= 0).sort((a, b) => b.full - a.full);
  const clear = full.length && (full.length === 1 || full[0].full - full[1].full >= 0.5);
  if (clear && !full[0].w.act) return { best: full[0].w, picks: [] };
  if (full.length) return { best: null, picks: full.map((x) => x.w).slice(0, 5), sure: true }; // every word fits: offer those (an action like a print is never run by itself)
  const picks = full.map((x) => x.w).concat(scored.filter((x) => x.full < 0 && x.part > 0).sort((a, b) => b.part - a.part).map((x) => x.w));
  if (!picks.length && /^print\b/i.test(s)) return { best: null, picks: scored.filter((x) => x.weak > 0).sort((a, b) => b.weak - a.weak).map((x) => x.w).slice(0, 6) }; // p793 (martin "print coo"): "print <something unknown>" = offer the print windows
  return { best: null, picks: picks.slice(0, 5) };
}
function winPickHtml(text, picks) {
  const btn = (w) => `<button type="button" class="iba-off-sm" data-off-win="${esc(w.id)}">${esc(w.name)}</button>`;
  return `I don't quite get what you want with "<b>${esc(text)}</b>", but here are some commands. Pick one:<div class="iba-off-btns" style="flex-wrap:wrap;gap:6px;margin-top:6px">${picks.map(btn).join('')}<button type="button" class="iba-off-sm" data-off-win-ask="${esc(text)}">Search records for "${esc(text)}"</button><button type="button" class="iba-off-sm" data-off-win="cmds">All my commands</button></div>`;
}
function winRun(w) { if (!w) return; try { const r = w.run(); if (r && r.catch) r.catch((e) => { console.warn('Office window', e); log('Could not open ' + esc(w.name) + '.'); }); } catch (e) { console.warn('Office window', e); log('Could not open ' + esc(w.name) + '.'); } }
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-off-win],[data-off-win-ask]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  if (b.hasAttribute('data-off-win-ask')) { irisAsk(b.getAttribute('data-off-win-ask')); return; }
  const w = OFFICE_WINDOWS.find((x) => x.id === b.getAttribute('data-off-win')); if (w) { const d = b.closest('dialog'); if (d && d.open && d.id === 'iba-office-iris-workspace') d.close(); log('Opening <b>' + esc(w.name) + '</b>'); winRun(w); }
}, true);
window.ibaOfficeWindowFind = winFind; // for testing in the console
async function command(txt) {
  const s = String(txt || '').trim(); if (!s) return;
  const originalRequest = s.match(originalPoRequest);
  if (originalRequest) { askOriginalPo(originalRequest[1] || ''); return; }
  const staffPrint = s.match(/^(?:(?:print bot|rafi)[,: ]+)?(?:print this|open print bot|print area|print bot)[.!?]*$/i);
  const printPO = s.match(/^(?:(?:print bot|rafi)[,: ]+)?print (?:po|invoice|inv|srv|lpo)\s+(\S+)[.!?]?$/i);
  if (staffPrint || printPO) { openStaffPrintDesk(printPO?.[1] || ''); return; }
  { const cm = s.match(COPY_INV) || s.match(COPY_INV_ANY); if (cm) { await copyInvNo(cm[1]); return; } }
  { const ne = s.match(NEW_ENTRY_CMD); if (ne && !GUEST && isSuperNow()) { openNewEntry({ po: ne[1] || '' }); return; } } // p462
  { const lp = s.match(/^(?:open\s+|show\s+)?lpo\s*(?:for\s+)?(?:po\s*)?#?(\d{3,8})[.!?]*$/i); // p466: "lpo 4471" = the LPO scan, even with no invoice on the PO
    if (lp && window.ibaPdfPanel?.open) { const po = lp[1]; let site = ''; try { site = String((G('allPOData') || {})[po]?.['Project ID'] || ''); } catch (_) {}
      window.ibaPdfPanel.open({ kind: 'LPO', name: '', po, site, invEntryID: '', title: 'LPO · PO ' + po }); log(`LPO · <b>PO ${esc(po)}</b>`); return; } }
  if (UNDER_REVIEW_CMD.test(s)) { await openUnderReview(); return; } // p307
  const receiptTab = invoiceReceiptCommand(s);
  if (invoiceTaskCommand.test(s) || receiptTab) { openMyInvoiceTasks(receiptTab || ''); return; }
  if (/^(?:open )?iris[.!?]*$/i.test(s)) { window.ibaOfficeOpenIris(); return; }
  // p176 (martin): "what can I do" lists only the commands this person's position allows
  if (/^(?:my desk|open my desk|desk)[.!]*$/i.test(s)) { if (!openMyDesk()) log('My Desk is not loaded yet. Press Refresh on the page.'); return; }
  if (myCommandsRequest.test(s) || /^(?:what i can do|help|command|what can i type|what can you do)[?!.]*$/i.test(s)) {
    openMyCommands();
    return;
  }
  if (/^(?:show (?:me )?)?(?:my (?:active )?(?:tasks|jobs)|active (?:tasks|jobs))[.!?]*$/i.test(s)) {
    const self = !GUEST && isSuperNow() && staff.find((person) => person.me);
    if (self) openPersonDesk(self, true);
    else if (!openMyDesk()) log('My Desk is not loaded yet. Press Refresh on the page.');
    return;
  }
  if (/^(?:sami\s+)?(?:pull[\s-]?out|po pull(?:[\s-]?out)?) check[.!?]*$|^check (?:open )?pos? (?:for )?pull[\s-]?out[.!?]*$/i.test(s)) { sweepPullOut(true); return; } // p388
  if (/^(?:sami\s+)?(?:force\s+)?print (?:the )?(?:po )?pull[\s-]?out(?: now)?[.!?]*$|^pull[\s-]?out print(?: now)?[.!?]*$/i.test(s)) { openPullPrint(); return; } // p389
  if (/^(?:rafi\s+)?ceo (?:list|report)[.!?]*$|^(?:open|print) (?:the )?ceo (?:list|report)[.!?]*$/i.test(s)) { openCeoList(); return; } // p387
  if (/^(?:rafi\s+)?(?:collect|make|force)\s+(?:the\s+)?summary(?: set)?(?: now)?[.!?]*$|^summary set now[.!?]*$/i.test(s)) { sumcOpen(true); return; } // p383: force the collection now (named with today's date)
  if (/^(?:(?:review|prepare|open|rafi)\s+)?(?:next\s+)?summary set[.!?]*$|^(?:review|prepare) next summary[.!?]*$/i.test(s)) { sumcOpen(); return; } // p383
  const todaySummary = /^(?:print today['’]?s summary notes?|print summary notes?(?: (?:list )?made)? today)[.!?]*$/i.test(s);
  const activeSummary = /^(?:(?:rafi[ ,]+)?(?:print (?:waiting|saved|pending)|collect) summary notes?|print (?:those|the) summary notes? you have|review summary notes?)[.!?]*$/i.test(s);
  if (activeSummary || todaySummary || /^print summary notes?[.!?]*$/i.test(s)) {
    if (!isSuperNow() || GUEST) { log('Print summary notes is available to Super Admins.'); return; }
    if (!window.ibaSummaryBatch?.open) { log('Print summary notes is unavailable.'); return; }
    close();
    await window.ibaSummaryBatch.open({ todayOnly: todaySummary, activeOnly: activeSummary });
    return;
  }
  if (/^open batch[.!?]*$/i.test(s)) { openBatchPicker(); return; }
  if (/^(?:(?:show|open|call|my)\s+)?(?:the\s+)?(?:invoice batch list|batch list|summary list|batch|my batch)[.!?]*$/i.test(s) && !/^open batch[.!?]*$/i.test(s)) { openInvoiceQueue(); return; } // p308: "call batch", "batch" too
  if (/^start (?:printing summary notes|summary printing)[.!?]*$/i.test(s)) {
    if (!isSuperNow() || GUEST) { log('Summary printing is available to Super Admins.'); return; }
    try { await printInvoiceQueue([...invoiceQueue.values()].filter(e => e.summary)); }
    catch (error) { log(esc(error.message || String(error))); }
    return;
  }
  const batch = s.match(/^(add|prepare summary for)\s+pos?\s+(\d+(?:(?:\s*,\s*|\s+and\s+|\s+)\d+)*)(?:\s+to batch(?: entry)?)?[.!?]*$/i);
  if (batch) { openOfficeBatch(batch[2], norm(batch[1]) !== 'add'); return; }
  if (/^(?:open |show )?(?:hafiz drawer|hafiz reception)[.!?]*$/i.test(s)) { await openHafizDrawer(); return; }
  const transition = s.match(/^(?:move|mark)\s+pos?\s+((?:\d+)(?:(?:\s*,\s*|\s+and\s+|\s+)\d+)*)\s+from\s+(srv done|approved?|in process)\s+to\s+(in process|ceo approval)[.!?]*$/i);
  if (transition) { await openInvoiceTransition(transition); return; }
  const personTasks = s.match(/^show (.+?)(?:['’]s)? (?:active )?(?:tasks|jobs)[.!?]*$/i);
  if (personTasks || /^admin tasks[.!?]*$/i.test(s)) { openAdminTasks(personTasks?.[1] || ''); return; }
  const report = s.match(/^(?:po report\s+|(?:make a )?report (?:for )?po\s+)(\d{4,7})[?.]?$/i);
  const vendorReport = s.match(/^(?:vendor report\s+|(?:make a )?report (?:for )?vendor\s+)(.+)$/i);
  if (report || vendorReport) {
    log(`You: "${esc(s)}"`);
    if (!reportAllowed()) { log('PO and vendor reports are not available for your position. Ask Irwin if you need one.'); return; }
    await openOfficeReport(report ? { po: report[1] } : { vendor: vendorReport[1].trim() });
    return;
  }
  if (window.ibaReportsBot?.wants(s)) { log(`You: "${esc(s)}" · Reports bot`); window.ibaReportsBot.open(s); return; } // p628: Reports bot (Epicor CSV)
  if (GUEST) { if (window.ibaOfficeInfo?.open) { window.ibaOfficeInfo.open(s); return; } mwQ = s; mwCab = null; paintMyWork(true); return; } // p448 (martin): staff searches open IBA Information (Invoice / Material); p172 fallback: their own work
  log(`You: "${esc(s)}"`); const low = s.toLowerCase(); let m;
  if (irisMine() && (m = s.match(/^(?:please\s+)?(?:send|share|whatsapp|wa)\s+(?:the\s+)?(?:status\s+of\s+)?(.+?)(?:\s+(?:to|with)\s+(.+?))?(?:\s+(?:on|by|via)\s+whatsapp)?[.!?]*$/i)) && /\d/.test(m[1])) { if (/\b(?:TRF|STK|USE|RET|transfer)\b/i.test(m[1])) { log('Sharing a transfer picture is not ready yet. Invoices and POs can be shared now.'); return; } openShare(shareRowsFor(m[1]), m[2] || ''); return; } // p260: WhatsApp picture
  if (irisMine() && /^\s*(?:\d{4,7}|(?:TRF|STK|USE|RET)[-\s#]*X?\d+)\s*$/i.test(s)) { irisAsk(irisLookup(s)); return; } // p258
  if (window.ibaOfficeInfo?.isReference?.(s) && !irisMine()) { window.ibaOfficeInfo.open(s); return; }
  if (/^(?:download my saved under review csv|under review list|under review csv)[.!?]?$/.test(low)) { exportRinaCsv(); return; }
  if (/^(?:which pos? (?:do i need to |should i )?pull|check po pull[- ]out)[?!.]?$/.test(low)) { await checkWaitingPullOut(); return; }
  // p162 (martin): "rina collect", "rina collect po 67486 from reception please", "collect now" = Rina collects now,
  // and for one PO she says exactly why it stays (no PO / not in POVALUE2 or Progress-PO / already converted / not on your list).
  // p167 (martin): "rina collect oscar invoice from reception ..." collected ALL 9. Now the words after collect are a
  // filter (PO / site N / vendor, fuzzy); only plain "collect" / "collect now" / "collect all" takes everything, and a
  // name that matches nothing collects nothing.
  // p174 (martin + ChatGPT note "Reassign returned invoices"): move entries Rina returned back onto a person's Reception list (no collecting)
  // p175: "move ..." only when it talks about returned / back / Hafiz / Reception, so other "move" sentences are not taken as a reassign
  if ((m = low.match(/^(?:(?:bot\s*1|rina)\s*,?\s+)?(?:please\s+)?(reassign|move|take\s+back|bring\s+back)\b(.*)$/)) && (m[1] === 'reassign' ? /\b(returned|hafiz|reception|irwin|me|my|to)\b/ : /\b(returned|back|hafiz|reception)\b/).test(low)) { await reassignAsk(m[2]); return; }
  if ((m = low.match(/^(?:(?:bot\s*1|rina)\s*,?\s+)?(?:please\s+)?(?:return|send\s+back|give\s+back|put\s+back|undo)\b(.*)$/)) && /\b(rina|bot\s*1|today|collect|reception|hafiz|back)\b/.test(low)) { await rinaReturnAsk(m[1]); return; }
  if (rinaAsk && /^(yes|ok|okay|confirm|go|do it|yes please|sure)\b/.test(low)) { if (rinaAsk.kind === 'reassign') await reassignDo(); else if (rinaAsk.kind === 'collectOther') { const a = rinaAsk; rinaAsk = null; if (Date.now() - a.at > 5 * 60000) log('<b>Rina</b>: that was a while ago. Say the collect again.'); else await rinaCollect(true, { po: a.po, label: 'PO ' + a.po, extra: a.rows }); } else await rinaReturnDo(); return; }
  if (rinaAsk && /^(no|cancel|stop|leave it)\b/.test(low)) { const k = rinaAsk.kind; rinaAsk = null; log(k === 'collectOther' ? '<b>Rina</b>: OK, I left it at Reception.' : k === 'reassign' ? '<b>Rina</b>: OK, nothing moved.' : '<b>Rina</b>: OK, nothing returned.'); return; }
  if ((m = low.match(/^(?:(?:bot\s*1|rina)\s*,?\s+)?(?:please\s+)?(?:collect|colect|collec|take|get\s+the\s+new)\b(.*)$/))) { await rinaCollect(true, collectFilter(m[1])); return; }
  if ((m = low.match(/^call\s+(.+)/))) { const b = findBot(m[1]); if (!b) { log('No bot with that name. Bots: Rina, Sami, Rafi, Ana (Bot 1 to 4).'); return; }
    b.idleCancel = true; b.hidden = false; b.paper = false;
    await busy(b, async () => { status(b, 'Coming to your office'); say(b, 'Coming!'); await go(b, SPOT.myFront); say(b, 'Yes boss?', 4000); status(b, 'Waiting in your office'); });
    btTab = 'bots'; btSel = b.name.toLowerCase(); paintBots(true); // p258: her card opens on the side panel
    if (b.name === 'Rina') { if (setRows().length) openTray(); else log('<b>Rina</b>: nothing in Under Review right now. Say "rina collect" to bring the new entries from Reception.'); }
    return; }
  let win = null; if (irisMine()) { win = winFind(s); if (win.best) { log('Opening <b>' + esc(win.best.name) + '</b>'); winRun(win.best); return; } } // p790: short / half-typed window names
  if (win && win.sure && win.picks.length) { log(winPickHtml(s, win.picks)); return; }
  if (irisMine()) { const q = irisLookup(s); if (q) { irisAsk(q); return; } } // p258: PO / invoice / TRF / site / vendor -> IRIS
  if (win && win.picks.length && !/^(?:(?:bot\s*\d|rina|sami|rafi|ana)\b)/i.test(s) && !/^(?:find|search|look|where|check|status|what|why|how|when|who|which|is|are|can|could|do|does|did|tell)\b/i.test(s) && !/\?\s*$/.test(s)) { log(winPickHtml(s, win.picks)); return; } // p790 (martin): not clear = offer the closest commands
  // patch 135: "rina find PO for multilink", "find invoices of site 175", "search Imran" -> any word search
  if ((m = s.match(/^(?:(?:bot\s*\d|rina|sami|rafi|ana)\s*,?\s+)?(?:please\s+)?(?:find|search(?:\s+for)?|look\s*for|show(?:\s+me)?|get|where\s+is|check)\s+(.+)$/i))) {
    let term = m[1].trim().replace(/^(?:all\s+)?(?:the\s+)?(?:pos?|p\.o\.?|invoices?|inv|records?)\b\.?\s*(?:no\.?|number|#)?\s*(?:for|of|from|with|by)?\s*/i, '').replace(/[?.!]+$/, '').trim();
    if (term) { findAny(term, findBot(low)); return; }
  }
  if ((m = low.match(/(?:find|show|where(?:\s+is)?)?\s*po\s*#?\s*(\d{4,})/))) { const po = m[1]; const list = rows.filter((r) => String(r.po) === po);
    const b = findBot(low) || BOTS[0]; say(b, list.length ? `PO ${po}: ${list.length} invoice(s)` : `PO ${po} not found`, 3500);
    if (list.length) showList('PO ' + po, 'Every invoice of this PO, with its status and Attention.', list, false); else log(`PO ${esc(po)} is not in the saved copy. Try Refresh.`); return; }
  if ((m = low.match(/(.+?)\s+take a break/))) { const b = findBot(m[1]); if (b && !b.busy) { say(b, 'Thanks boss!'); b.idleBusy = true; status(b, 'Break room, reading the news'); await go(b, SPOT.sofa[0]); b.paper = true; await wait(7000); b.paper = false; status(b, b.role); await go(b, b.home); b.idleBusy = false; } return; }
  if (/^send\b/.test(low)) { log('Sending work to people by command comes in the next step. For now the office only reads.'); return; }
  if (irisMine()) { irisAsk(s); return; } // p258: anything else = ask IRIS
  log('Try: "call Bot 1", "find PO 12345", "Rina find PO for Multilink", "find site 175", "Sami take a break".');
}
Q('.iba-off-cmd').addEventListener('submit', async (e) => { e.preventDefault(); const i = Q('#iba-off-in'); const v = i.value; i.value = '';
  if (OC.mode !== 'cmd') { if (!(await ocSend(v))) i.value = v; return; } cmdHistAdd(v); command(v); });
cmdHistKeys(Q('#iba-off-in'), () => OC.mode === 'cmd'); // p162: the pills pick Command / Private / Public
Q('#iba-off-in').addEventListener('input', () => { const a = ocApi(); if (a && OC.mode === 'dm' && OC.with) a.typing(ocTid()); });
// ---------- setup (people in rooms) ----------
const CFG_PATH = 'system_settings/office_v1';
// p287 (martin): Setup also has IT room and Draftsman (Draftsman shares the Site room desks in the classic office,
// in the Loft they sit in the DRAFTSMAN cubicles)
const ROOM_SETUP = ['me', 'md', 'coo', 'pd', 'fin', 'hr', 'hrd', 'acc', 'log', 'rec', 'site', 'draft', 'qs', 'wh', 'it', 'spA', 'spB']; // p469: QS room
const setupSeats = (id) => SEATS[id === 'draft' ? 'site' : id] || [];
const BASE_NAMES = {}; ROOMS.forEach((r) => { BASE_NAMES[r.id] = r.name; });
const FIXED_ROOM_NAMES={draft:'Draftsman',it:'IT room',meet:'Boardroom',rec:'Reception',me:'IRWIN',md:'Managing Director',spA:'MEP Manager',fin:'Finance Manager',coo:'COO office',pd:'Project Director',hr:'Procurement',hrd:'HR',acc:'Accounts',site:'Site room',qs:'QS',break:'Lounge',spB:'Architect & Designer'};
function applyNames(){const n=(cfg&&cfg.names)||{};ROOMS.forEach((r)=>{r.name=FIXED_ROOM_NAMES[r.id]||n[r.id]||BASE_NAMES[r.id]||'';});}

async function loadCfg() {
  const d = mainDb(); let v = null;
  if (d) { try { const s = await d.ref(CFG_PATH).once('value'); v = s.val(); } catch (e) { console.warn('Office setup read failed', e); } }
  if (v && v.rooms) { const r = v.rooms; if (r.imran && !r.log) { r.log = r.imran; delete r.imran; } if (r.ceo && !r.md) { r.md = r.ceo; delete r.ceo; } delete r.sort; delete r.meet; }
  cfg = (v && v.rooms) ? v : defaultCfg(); cfg.names = cfg.names || {}; cfg.swaps = Array.isArray(v && v.swaps) ? v.swaps : []; /* p401 room exchange */ if (!cfg.rooms.hrd) { const d = defaultCfg().rooms.hrd || []; if (d.length) cfg.rooms.hrd = d; } /* p157: new HR room */ applyNames(); buildStaff();
}
function openSetup() {
  const list = approvers().sort((a, b) => String(a.Name).localeCompare(String(b.Name)));
  const opts = list.map((a) => `<option value="${esc(a.key)}">${esc(a.Name)}${a.Position ? ' · ' + esc(a.Position) : ''}${a.Site ? ' · ' + esc(a.Site) : ''}</option>`).join('');
  const rooms = (cfg && cfg.rooms) || {};
  popTitle('Office setup');
  Q('.iba-off-pop p').textContent = 'Assign people to rooms, choose suit colours, and rename rooms. Manage Office entry and Overview in Settings → Page access → AI Office.';
  Q('.iba-off-popb').innerHTML = swapSetupHtml() + ROOM_SETUP.map((id) => { const label = id === 'me' ? 'Your office' : (FIXED_ROOM_NAMES[id] || (cfg.names || {})[id] || BASE_NAMES[id] || 'Support / expansion'); return `<div class="iba-off-room" data-room="${id}"><h4>${id === 'me' ? 'Your office' : `<input class="iba-off-rname" value="${esc(label)}" aria-label="Room name" maxlength="28">`} <small>${id === 'draft' ? 'shares the Site room desks' : setupSeats(id).length + ' desks'}</small></h4><div class="iba-off-ppl">${(rooms[id] || []).map((m) => pplRow(m)).join('')}</div><div class="iba-off-add"><select aria-label="Add a person to ${esc(label)}"><option value="">+ Add person…</option>${opts}</select></div></div>`; }).join('')
    + '<div class="iba-off-actions"><button type="button" class="iba-off-save">Save</button><button type="button" class="iba-off-reset">Reset to suggested</button></div>';
  Q('.iba-off-pop').hidden = false;
}
function pplRow(m) { const h = hash(m.name || m.key); const suit = m.suit || SUIT[(h >> 5) % SUIT.length];
  return `<div class="iba-off-p" data-key="${esc(m.key)}" data-name="${esc(m.name)}"><span>${esc(m.name)}</span><input type="color" value="${esc(suit)}" aria-label="Suit colour"><label><input type="checkbox" ${m.beard ? 'checked' : ''}> beard</label><button type="button" class="iba-off-rm" aria-label="Remove">×</button></div>`; }
// p401 (martin): exchange two offices of the same size (Loft view), e.g. Finance <-> MEP. Saved with the office setup
// (system_settings/office_v1/swaps = [[roomA, roomB], ...]); the realistic office rebuilds with the rooms traded.
window.ibaOfficeRoomSwaps = () => (cfg && Array.isArray(cfg.swaps) ? cfg.swaps : []);
function swapSetupHtml() {
  const list = (isSuperNow() && window.ibaOfficeReal?.swappable?.()) || []; if (list.length < 2) return '';
  const opt = list.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}${r.lv ? ' (upstairs)' : ''}</option>`).join('');
  const nm = (id) => (list.find((r) => r.id === id) || {}).name || id;
  const cur = ((cfg && cfg.swaps) || []).map((p, i) => `<li>${esc(nm(p[0]))} ⇄ ${esc(nm(p[1]))} <button type="button" class="iba-off-xundo" data-i="${i}">Undo</button></li>`).join('');
  return `<div class="iba-off-xchg-box" style="margin:0 0 12px;padding:10px 12px;border:1px solid rgba(212,175,55,.45);border-radius:10px"><h4 style="margin:0 0 8px">Exchange rooms <small>(Loft view · same size rooms swap places, people and name plates go with them)</small></h4>`
    + `<div class="iba-off-xrow" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><select class="iba-off-xa" aria-label="Room A">${opt}</select> ⇄ <select class="iba-off-xb" aria-label="Room B">${opt}</select> <button type="button" class="iba-off-xchg">Exchange</button></div>`
    + (cur ? `<ul class="iba-off-xlist">${cur}</ul>` : '') + '</div>';
}
async function saveSwaps(swaps) {
  cfg = Object.assign({}, cfg || {}, { swaps });
  const d = mainDb();
  if (d) { try { await d.ref(CFG_PATH + '/swaps').set(swaps.length ? swaps : null); log('Rooms exchanged and saved.'); } catch (e) { console.warn(e); log('Could not save the room exchange.'); } }
  try { window.ibaOfficeReal?.visit?.(); } catch (_) {}
}
async function saveSetup() {
  const rooms = {};
  root.querySelectorAll('.iba-off-room').forEach((el) => { const id = el.dataset.room; const max = setupSeats(id).length;
    rooms[id] = Array.from(el.querySelectorAll('.iba-off-p')).slice(0, max).map((p) => ({ key: p.dataset.key, name: p.dataset.name, suit: p.querySelector('input[type=color]').value, beard: p.querySelector('input[type=checkbox]').checked })); });
  const names = {}; root.querySelectorAll('.iba-off-room').forEach((el) => { const i = el.querySelector('.iba-off-rname'); if (i && i.value.trim() && i.value.trim() !== BASE_NAMES[el.dataset.room]) names[el.dataset.room] = i.value.trim().slice(0, 28); });
  const swaps = (cfg && Array.isArray(cfg.swaps)) ? cfg.swaps : [];
  cfg = { rooms, names, swaps }; applyNames(); buildStaff(); applyPresence(true);
  const d = mainDb();
  if (d) { try { await d.ref(CFG_PATH).set({ rooms, names, swaps, by: meName(), at: firebase.database.ServerValue.TIMESTAMP }); log('Office setup saved.'); } catch (e) { console.warn(e); log('Could not save the setup (kept for now).'); } }
  hidePop();
}
root.addEventListener('change', (e) => {
  const sel = e.target.closest('.iba-off-add select'); if (!sel || !sel.value) return;
  const a = approvers().find((x) => x.key === sel.value); const box = sel.closest('.iba-off-room').querySelector('.iba-off-ppl');
  if (a && !box.querySelector(`[data-key="${CSS.escape(a.key)}"]`)) box.insertAdjacentHTML('beforeend', pplRow({ key: a.key, name: String(a.Name).trim() }));
  sel.value = '';
});
root.addEventListener('click', (e) => {
  const t = e.target;
  const ct = t.closest('[data-copytext]'); if (ct) { copyText(ct.getAttribute('data-copytext'), ct); return; } // p304
  if (t.closest('.iba-off-rm')) { t.closest('.iba-off-p').remove(); return; }
  if (t.closest('.iba-off-xchg')) { const a = Q('.iba-off-xa')?.value, b = Q('.iba-off-xb')?.value; if (!a || !b || a === b) { log('Pick two different rooms to exchange.'); return; } const swaps = ((cfg && cfg.swaps) || []).slice(); swaps.push([a, b]); saveSwaps(swaps).then(() => openSetup()); return; }
  if (t.closest('.iba-off-xundo')) { const i = +t.closest('.iba-off-xundo').dataset.i; const swaps = ((cfg && cfg.swaps) || []).filter((_, k) => k !== i); saveSwaps(swaps).then(() => openSetup()); return; }
  if (t.closest('.iba-off-save')) { saveSetup(); return; }
  if (t.closest('.iba-off-reset')) { cfg = defaultCfg(); openSetup(); return; }
  if (t.closest('.iba-off-open')) { openRecords(t.closest('.iba-off-open').dataset.po); return; }
  if (t.closest('.iba-off-pdf')) { const pb = t.closest('.iba-off-pdf'); if (!pb.disabled) openPdf(pb); return; }
  if (t.closest('.iba-off-popback')) { popBack(); return; } // p752
  if (t.closest('.iba-off-popx') || t.classList.contains('iba-off-pop')) { hidePop(); return; }
  const sr = t.closest('.iba-off-sumrow'); if (sr) { openCab(CABS[+sr.dataset.cab]); return; }
  const b = t.closest('.iba-off-ctrl button, .iba-off-profile-actions [data-act]'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'close') close();
  else if (act === 'theme') setOfficeTheme(officeTheme === 'pixel' ? 'clean' : 'pixel');
  else if (act === 'zin') zoom = Math.min(1, zoom + .25);
  else if (act === 'zout') zoom = Math.max(0, zoom - .25);
  else if (act === 'me' || act === 'all') { zoom = act === 'me' ? 1 : 0; try { localStorage.setItem(START_KEY, act); } catch (_) {} log(act === 'me' ? 'Opens on your office from now on.' : 'Opens on the whole office from now on.'); }
  else if (act === 'myroom') {
    zoom = 1;
    if (mySetupRoom()) deptFocusApply();
    else window.dispatchEvent(new Event('iba-office-focus-me'));
  }
  else if (act === 'mydesk') openMyDesk();
  else if (act === 'iris') window.ibaOfficeOpenIris();
  else if (act === 'refresh') { if (GUEST) loadMyWork(false); else loadData().then(botsReport); }
  else if (act === 'setup') { if (!GUEST) openSetup(); }
  else if (act === 'away') openAway();
});
// p324 (martin): shortcut for "show my commands": F2 anywhere in the office, or the ☰ Commands button by Send
Q('.iba-off-cmdlist')?.addEventListener('click', () => openMyCommands());
document.addEventListener('keydown', (e) => {
  if (root.hidden || e.key !== 'F2' || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
  if (document.querySelector('dialog[open]')) return;
  e.preventDefault(); openMyCommands();
});
document.addEventListener('keydown', (e) => {
  if (root.hidden || e.key !== 'Escape' || e.defaultPrevented) return;
  if (document.querySelector('dialog[open]') || window.ibaDesk?.isOpen()) return;
  if (invoiceViewBack) {
    const modals = document.querySelectorAll('[aria-modal="true"]:not([hidden]), .modal.show');
    if ([...modals].some(modal => modal.getClientRects().length && getComputedStyle(modal).visibility === 'visible')) return;
    returnFromInvoiceMonitor();
  } else if (!Q('.iba-off-pop').hidden) hidePop();
  else window.ibaOfficeReal?.api()?.exitWalkingView();
});
// ==========================================================================
// patch 137 (martin): the bots do real work, two tasks only for now.
//  1. Rina collects your Reception entries (WorkDesk jobs for Invoice) by herself:
//     each becomes an invoice in Under Review (same routine as "New entries to
//     Batch": next Inv Entry ID, PO-style invoice no., auto invoice name) and the
//     reception entry is closed as Converted to Invoice. Not sure (no PO in the
//     list, no invoice no. or amount, invoice no. already on the PO) = stays in
//     Reception for you.
//  2. Your desk tray = every Under Review invoice. You tick For SRV or Report
//     (Rina pre-ticks: IPC in the invoice no. = Report), fix the invoice name or who
//     it goes to, and press Done. Sami sends them 10 s later (Undo until then):
//     For SRV -> the site DC (same routing as Batch Entry), Report -> Gio.
//  The bots never decide alone: nothing leaves your desk without your Done.
// ==========================================================================
const RINA_KEY = 'iba-office-rina-v1';
function rinaOn() { try { return localStorage.getItem(RINA_KEY) !== 'off'; } catch (_) { return true; } }
function setRina(on) { try { localStorage.setItem(RINA_KEY, on ? 'on' : 'off'); } catch (_) {} }
const G = (n) => { try { return eval('typeof ' + n + ' !== "undefined" ? ' + n + ' : undefined'); } catch (_) { return undefined; } }; // app globals (let/const live outside window)
const invDb = () => G('invoiceDb') || null;
const today = () => { const f = G('getTodayDateString'); if (typeof f === 'function') return f(); const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const nameText = (v) => { const f = G('normalizeNameText'); return typeof f === 'function' ? f(v) : String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); };
const cutText = (v, n) => { const f = G('truncateNameText'); return typeof f === 'function' ? f(v, n) : String(v || '').slice(0, n).trim(); };
const TS = () => { try { return firebase.database.ServerValue.TIMESTAMP; } catch (_) { return Date.now(); } };
const amountOk = (v) => parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')) > 0;
const NN = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// ---- Reception cabinet = your reception entries (saved Job Records copy, no big read) ----
let jobRows = [], jobUnsure = {}, jobUnsureAt = {};
async function loadJobs() {
  const f = G('fetchInvoiceEntrySidePanelJobs');
  if (typeof f !== 'function') { jobRows = []; return; }
  try {
    const list = (await f(true)) || [];
    jobRows = list.filter((j) => j && j.key && j.source === 'job_entry').map((j) => {
      const po = String(j.po || '').trim().toUpperCase();
      return { po, key: j.key, job: j, invNumber: j.ref || '', invValue: j.amount || '', status: jobUnsure[j.key] ? 'Needs you: ' + jobUnsure[j.key] : 'New Entry',
        attention: j.enteredBy || '', enteredBy: j.enteredBy || '', site_name: j.site || '', vendor_name: j.vendorName || j.vendor || '', timestamp: Number(j.timestamp) || 0, releaseDate: j.date || '' };
    }).sort((a, b) => dateOf(b) - dateOf(a));
  } catch (e) { console.warn('Office: reception list failed', e); }
}

// ---- Rina: reception entry -> Under Review invoice ----
let collecting = false, rinaAgain = null;
async function makeInvoice(j) {
  const db1 = invDb(), RB = window.ibaReceptionBatch;
  const po = String(j.po || '').trim().toUpperCase();
  const fresh = (await (G('imReadPOInvoicesFresh') || (async () => null))(po)) || {};
  const nf = RB.numberFor(po, j.ref, fresh, null);
  const dup = Object.keys(fresh).map((k) => fresh[k]).find((v) => v && v.invNumber && (NN(v.invNumber) === NN(j.ref) || NN(v.invNumber) === NN(nf.no)));
  if (dup) return { unsure: 'invoice no. already on this PO (' + (dup.invEntryID || dup.invNumber) + ')' };
  // claim the entry first: two open offices (or Batch Entry at the same time) never make it twice
  const now = (await mainDb().ref('job_entries/' + j.key).once('value')).val();
  if (!now || now.convertedToInvoice || /converted/i.test(String(now.remarks || ''))) return { skip: true };
  // p444 (martin): Rina's list can be a saved copy a few minutes old. Re-check the LIVE entry: only an Invoice entry that is still
  // New Entry is collected. An entry Reception changed to IPC Application / IPC Processed (or that moved on) is left alone.
  { const nowFor = String(now.for || '').trim(), nowSt = String(now.remarks || now.status || 'New Entry').trim() || 'New Entry';
    if (now.archived || nowFor !== 'Invoice' || !/^new entry(?: \(with .+\))?$/i.test(nowSt)) return { skip: true, left: `${nowFor || 'no type'} · ${nowSt}` }; }
  const claim = await mainDb().ref('job_entries/' + j.key + '/ibaOfficeClaim').transaction((cur) => (cur ? undefined : Date.now()));
  if (!claim || !claim.committed) return { skip: true };
  const used = (G('imUsedInvEntryNumbers') || (() => ({ max: 0 })))(fresh);
  const invEntryID = (G('imInvEntryIdFromNumber') || ((n) => 'INV-' + String(n).padStart(2, '0')))((used.max || 0) + 1);
  const pd = (G('allPOData') || {})[po] || {};
  const site = nameText(pd['Project ID'] || pd['Project ID:'] || j.site || 'N/A');
  const vendor = nameText(pd['Supplier Name'] || pd['Supplier Name:'] || j.vendorName || 'N/A');
  let group = j.group || j.category || 'Normal'; try { const g = G('imNormalizeInvoiceGroupValue'); if (typeof g === 'function') group = g(group); } catch (_) {}
  group = nameText(group) || 'Normal';
  if (/\bipc\b/i.test(String(j.invoiceConvertedFrom || j.convertedFromFor || ''))) group = 'IPC'; // p660 (Irwin): converted from an IPC job = IPC (Urgent, Report)
  const amt = String(j.amount || '').replace(/[,\s]/g, '');
  const inv = {
    invNumber: nf.no, invName: nameText(`${site}-${po}-${invEntryID}-${cutText(vendor, 21) || 'Vendor'}`), details: '', srvName: '',
    invoiceDate: RB.isoDate(j.invoiceDate || j.date) || today(), invValue: amt, amountPaid: amt, status: 'Under Review', attention: '',
    summaryNote: '', note: '', group, invoiceGroup: group, releaseDate: today(), lastUpdated: TS(),
    invEntryID, vendor_name: vendor, vendor_id: pd['Supplier ID'] || pd['Vendor ID'] || '', po_number: po, site_name: site,
    enteredAt: TS(), enteredBy: meName(), collectedBy: 'Rina (IBA Office)',
  };
  const fake = { dataset: { jobKey: j.key, jobTs: String(Number(j.timestamp) || ''), jobDate: String(j.date || j.dateEntered || ''), jobBy: String(j.enteredBy || '') }, getAttribute: () => group };
  const jobKey = RB.prepare(fake, inv);
  if (window.ibaApprovals && window.ibaApprovals.prepareStatusSave) { try { await window.ibaApprovals.prepareStatusSave(po, '', {}, inv, 'Under Review'); } catch (_) {} }
  const ref = db1.ref('invoice_entries/' + po).push();
  await ref.set(inv);
  await RB.convert(jobKey, po, ref.key, inv);
  try { const u = G('updateInvoiceTaskLookup'); if (typeof u === 'function') await u(po, ref.key, inv, null); } catch (_) {}
  try { if (window.logInvoiceHistory) await window.logInvoiceHistory(po, ref.key, 'Under Review', 'Collected from Reception by Rina (IBA Office)' + (nf.changed ? ' · invoice no. ' + j.ref + ' -> ' + nf.no : '')); } catch (_) {}
  try { const all = G('allInvoiceData'); if (all) { all[po] = all[po] || {}; all[po][ref.key] = Object.assign({ key: ref.key }, inv); } window.__imInvoiceReportingDirty = true; } catch (_) {}
  return { ok: true, po, key: ref.key, inv };
}
// p167: what to collect from the words after "collect" ('' = everything)
const FILLER = /\b(from|the|a|an|at|reception|and|send|sent|them|it|its|to|my|me|desk|table|for|under|review|please|pls|kindly|invoices?|inv|bills?|entries|entry|new|now|ones?|bring|put|on|in|into|of|all|everything|today'?s?|just|only|that|this|those|these|is|are|with|po|p\.o\.?|number|no\.?|#)\b/g;
// p168: a day too: "nov 26", "26 nov", "26/11", "today", "yesterday" (the day Reception made the entry)
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
function takeDay(t) {
  const now = new Date(); let m, d = null, mo = null, y = now.getFullYear(), hit = '';
  if ((m = t.match(/\btoday\b/))) { hit = m[0]; return { t: t.replace(hit, ' '), day: dayKey(now), label: 'today' }; }
  if ((m = t.match(/\byesterday\b/))) { hit = m[0]; return { t: t.replace(hit, ' '), day: dayKey(now.getTime() - 864e5), label: 'yesterday' }; }
  // p169 (martin): a day name = the most recent one in the last 7 days ("thursday" on a Thursday = today,
  // "last thursday" on a Thursday = a week ago); never an older month or year
  // full names only ("sun" / "sat" alone could be a vendor), short ones only after last / this / past
  if ((m = t.match(/\b(last\s+|this\s+|past\s+)?(sun|mon|tues|wednes|thurs|fri|satur)day\b/)) || (m = t.match(/\b(last\s+|this\s+|past\s+)(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)\b/))) {
    const wd = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(m[2].slice(0, 3)); let back = (now.getDay() - wd + 7) % 7; if (back === 0 && /last|past/.test(m[1] || '')) back = 7;
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    return { t: t.replace(m[0], ' '), day: dayKey(dt), label: dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) };
  }
  const mre = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
  if ((m = t.match(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?' + mre + '(?:\\s*,?\\s*(20\\d\\d))?\\b')))) { d = +m[1]; mo = MON.indexOf(m[2]); if (m[3]) y = +m[3]; hit = m[0]; }
  else if ((m = t.match(new RegExp('\\b' + mre + '\\s*(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(20\\d\\d))?\\b')))) { mo = MON.indexOf(m[1]); d = +m[2]; if (m[3]) y = +m[3]; hit = m[0]; }
  else if ((m = t.match(/\b(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{2,4}))?\b/))) { d = +m[1]; mo = +m[2] - 1; if (m[3]) y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; hit = m[0]; }
  if (!hit || mo < 0 || mo > 11 || d < 1 || d > 31) return { t };
  let dt = new Date(y, mo, d); if (dt.getTime() > now.getTime() + 864e5 && !/20\d\d/.test(hit)) dt = new Date(y - 1, mo, d);
  return { t: t.replace(hit, ' '), day: dayKey(dt), label: dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) };
}
function collectFilter(txt) {
  let t = String(txt || '').toLowerCase().replace(/[?.!,;:]+/g, ' ');
  const dd = takeDay(t); t = dd.t; const day = dd.day ? { day: dd.day, dayLabel: dd.label } : {};
  const pm = t.match(/(?:po\s*(?:no\.?|number|#)?\s*)?(\d{4,7})/); if (pm) return Object.assign({ po: pm[1], label: 'PO ' + pm[1] }, day);
  const sm = t.match(/\bsite\s*(?:no\.?|#)?\s*([a-z]?\d{1,4}[a-z]?)\b/); if (sm) return Object.assign({ site: sm[1], label: 'site ' + sm[1].toUpperCase() + (dd.day ? ' of ' + dd.label : '') }, day);
  const term = t.replace(FILLER, ' ').replace(/\b(made|entered|by|hafiz|last|dated|date|day|on)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (term) return Object.assign({ term, label: '"' + term + '"' + (dd.day ? ' of ' + dd.label : '') }, day);
  return dd.day ? Object.assign({ label: 'entries of ' + dd.label }, day) : null;
}
function jobDay(r) { const j = r.job || {}; const t = Number(j.timestamp) || Number(r.originTimestamp) || Number(r.jobRecordTimestamp) || Date.parse(j.date || r.originDateEntered || r.jobRecordDateEntered || '') || 0; return t ? dayKey(t) : ''; }
function jobVendor(r) { const pi = poInfo(r.po, r) || {}; return pi.vendor || r.vendor_name || ''; }
function jobMatches(r, f) {
  if (!f) return true; if (f.day && jobDay(r) !== f.day) return false; if (!f.po && !f.site && !f.term) return true; if (f.po) return String(r.po).replace(/\D/g, '') === String(f.po);
  const pi = poInfo(r.po, r) || {}; if (f.site) { const st = norm(pi.site || r.site_name); return st === f.site || st.split(/[^a-z0-9]+/).includes(f.site) || st.startsWith(f.site); }
  const q = f.term, v = jobVendor(r); if ([v, r.vendor_name, r.invNumber, pi.site, r.site_name].some((x) => norm(x).includes(q))) return true;
  const F = window.ibaFuzzy; if (F && v) { try { return q.split(' ').some((w) => w.length >= 3 && F.score(w, v) >= .6) || F.score(q, v) >= .55; } catch (_) {} } return false;
}
// p168: Reception entries Rina returned (history "Returned to Reception", last 3 days), still New Entry, for anyone
async function loadReturned() {
  try {
    let raw = (typeof window.ibaJobsFromPocketWhere === 'function') ? await window.ibaJobsFromPocketWhere((v) => v && v.for === 'Invoice') : null;
    if (!raw) { const d = mainDb(); if (!d) return []; raw = (await d.ref('job_entries').orderByChild('for').equalTo('Invoice').once('value')).val() || {}; }
    const since = Date.now() - 3 * 864e5;
    return Object.keys(raw).map((k) => Object.assign({ key: k }, raw[k] || {})).filter((j) => !j.convertedToInvoice && !j.archived && /^new entry$/i.test(String(j.remarks || j.status || 'New Entry').trim())
      && Object.values(j.history || {}).some((h) => h && h.action === 'Returned to Reception' && (Number(h.timestamp) || 0) >= since))
      .map((j) => { const po = String(j.po || '').trim().toUpperCase(); return { po, key: j.key, job: j, invNumber: j.ref || '', invValue: j.amount || '', status: 'New Entry (with ' + (j.attention || '?') + ')',
        attention: j.enteredBy || '', site_name: j.site || '', vendor_name: j.vendorName || j.vendor || '', timestamp: Number(j.timestamp) || 0, releaseDate: j.date || '', returned: true }; });
  } catch (e) { console.warn('Office: returned list failed', e); return []; }
}
// p303: every Reception job of one PO (targeted job_entries query on "po", no big read): mine = New Entry for
// Invoice with attention me (collect it), other = New Entry with someone else (ask first), why = plain reason
function fmtAmt(v) { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'no amount'; }
async function receptionByPo(po) {
  const d = mainDb(); const out = { mine: [], other: [], why: '' }; if (!d) return out;
  const raw = {};
  const vals = [String(po)]; if (/^\d+$/.test(po)) vals.push(Number(po));
  const got = await Promise.allSettled(vals.map((v) => d.ref('job_entries').orderByChild('po').equalTo(v).once('value')));
  got.forEach((g) => { if (g.status === 'fulfilled') Object.assign(raw, (g.value && g.value.val()) || {}); });
  const jobs = Object.keys(raw).map((k) => Object.assign({ key: k }, raw[k] || {})).filter((j) => /^\s*invoice\s*$/i.test(String(j.for || '')));
  if (got.every((g) => g.status !== 'fulfilled')) { out.why = 'I could not read Job Records just now. Check the connection and try again.'; return out; }
  if (!jobs.length) { out.why = 'there is no Reception entry for this PO (WorkDesk Job Records, "for: Invoice"). Ask Reception to enter it first.'; return out; }
  const mineTest = (j) => { const f = G('imInvoiceJobBelongsToCurrentUser'); try { if (typeof f === 'function') return !!f(j); } catch (_) {} return norm(j.attention) === norm(meName()); };
  const row = (j) => { const p = String(j.po || '').trim().toUpperCase(); return { po: p, key: j.key, job: Object.assign({}, j, { remarks: String(j.remarks || j.status || 'New Entry').trim() || 'New Entry' }), invNumber: j.ref || '', invValue: j.amount || '', status: 'New Entry',
    attention: j.enteredBy || '', site_name: j.site || '', vendor_name: j.vendorName || j.vendor || '', timestamp: Number(j.timestamp) || 0, releaseDate: j.date || '' }; };
  const open = jobs.filter((j) => !j.convertedToInvoice && !j.archived && /^(new entry)?$/i.test(String(j.remarks || j.status || '').trim()));
  open.forEach((j) => (mineTest(j) ? out.mine : out.other).push(row(j)));
  if (!open.length) {
    out.why = 'its Reception entr' + (jobs.length > 1 ? 'ies are' : 'y is') + ' already done: ' + jobs.map((j) => {
      const st = j.convertedToInvoice || /converted/i.test(String(j.remarks || '')) ? 'converted to invoice' + (j.linkedInvoiceStatus || j.invoiceWorkflowStatus ? ' (now ' + (j.linkedInvoiceStatus || j.invoiceWorkflowStatus) + ')' : '') : j.archived ? 'archived' : (j.remarks || j.status || '?');
      return esc((j.ref || 'no inv no.') + ' · ' + st);
    }).join('; ') + '. Search the PO in IRIS or Invoice Records to see the invoice.';
  }
  return out;
}
// p303: POs on the Reception list one typo away (one digit wrong, one swap of neighbours, one digit missing/extra)
function nearPos(po, list) {
  const a = String(po); const one = (b) => {
    if (b === a) return false;
    if (b.length === a.length) { const d = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(i);
      return d.length === 1 || (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]); }
    if (Math.abs(b.length - a.length) !== 1) return false;
    const [s, l] = a.length < b.length ? [a, b] : [b, a]; for (let i = 0; i < l.length; i++) if (l.slice(0, i) + l.slice(i + 1) === s) return true; return false;
  };
  return Array.from(new Set(list.filter((b) => b && one(b)))).slice(0, 3);
}
// p157: force = the "Collect now" button (any time, even when paused); by herself only in her window
async function rinaCollect(force, onePo) {
  if (!isSuperNow() || (force && !running)) return;
  if (botAtHome('Rina')) { if (force) log('<b>Rina</b> is at home sleeping. Bring Rina back to work from the Home menu first.'); return; } // p402
  const visual = running && !root.hidden;
  if (collecting) { if (force) { rinaAgain = { po: onePo || '' }; log('<b>Rina</b>: I am collecting right now. I will do this right after.'); } return; }
  if (!force && (!rinaOn() || !rinaWindow())) return;
  const RB = window.ibaReceptionBatch, b = BOTS[0];
  if (!RB || !RB.numberFor || !RB.prepare || !RB.convert || !invDb() || !mainDb()) { if (force) log('<b>Rina</b>: the Reception tools are not loaded on this page yet. Refresh and try again.'); return; }
  if (force) { await loadJobs(); Object.keys(jobUnsure).forEach((k) => { delete jobUnsure[k]; }); }
  else Object.keys(jobUnsure).forEach((k) => { if (/PO not in/.test(jobUnsure[k]) && Date.now() - (jobUnsureAt[k] || 0) > 10 * 60000) delete jobUnsure[k]; }); // p162: a held PO is tried again every 10 min (Progress-PO may have it now)
  const flt = !onePo ? null : typeof onePo === 'object' ? onePo : { po: String(onePo), label: 'PO ' + onePo };
  // p168: with a filter, entries Rina gave back (attention Hafiz etc.) in the last 3 days count too
  let pool = jobRows; if (flt) { const back = await loadReturned(); const have = new Set(jobRows.map((r) => r.key)); pool = jobRows.concat(back.filter((r) => !have.has(r.key)));
    if (flt.extra) { const have2 = new Set(pool.map((r) => r.key)); pool = pool.concat(flt.extra.filter((r) => !have2.has(r.key))); } }
  // p303 (martin, PO 67319): one PO not in the list -> read that PO's Reception entries straight from job_entries
  // (saved Job Records copy can miss it, or the entry is New Entry but attention someone else) and say exactly why
  if (flt && flt.po && !flt.extra && !pool.some((r) => jobMatches(r, flt))) {
    const look = await receptionByPo(flt.po);
    if (look.mine.length) pool = pool.concat(look.mine);
    else if (look.other.length) {
      const who = Array.from(new Set(look.other.map((r) => r.job.attention || 'nobody'))).join(', ');
      rinaAsk = { kind: 'collectOther', po: flt.po, rows: look.other, at: Date.now() };
      log(`<b>Rina</b>: PO ${esc(flt.po)} is at Reception as New Entry, but attention <b>${esc(who)}</b>, not you, so it was not on your list: ${look.other.map((r) => esc(`${r.invNumber || 'no inv no.'} · ${fmtAmt(r.invValue)} · by ${r.job.enteredBy || '?'}`)).join('; ')}. Type <b>yes</b> to collect it anyway, or <b>no</b>.`);
      say(BOTS[0], `PO ${flt.po} is with ${who}. Type yes`, 5000); return;
    } else if (look.why) {
      const near = nearPos(flt.po, pool.map((r) => String(r.po).replace(/\D/g, '')));
      log(`<b>Rina</b>: PO ${esc(flt.po)}: ${look.why}` + (near.length ? ` Did you mean ${near.map((p) => `<b>PO ${esc(p)}</b>`).join(' or ')}? ${near.length === 1 ? `Say <b>rina collect po ${esc(near[0])}</b>.` : ''}` : '')); say(BOTS[0], `PO ${flt.po} is not at Reception`, 3200); return; }
  }
  if (flt) { const hit = pool.filter((r) => jobMatches(r, flt));
    if (!hit.length) { if (flt.po) log(`<b>Rina</b>: PO ${esc(flt.po)} is not in your Reception list. It is either already converted to an invoice, closed, or the entry was made for someone else (WorkDesk Job Records, "for: Invoice", attention you).`);
      else log(`<b>Rina</b>: nothing at Reception matches ${esc(flt.label)}, so I collected nothing. At Reception now: ${jobRows.length ? esc(Array.from(new Set(jobRows.map(jobVendor).filter(Boolean))).slice(0, 8).join(', ')) : 'nothing'}.`);
      say(b, `${flt.label} is not at Reception`, 3200); return; } }
  const morning = !force && rinaMorning(), late = !force && !morning && rinaLate();
  const clock = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' });
  const todayKey = clock.format(new Date()), cutoff = Date.parse(todayKey + 'T16:30:00+03:00'); // Qatar has no DST
  const todo = pool.filter(r => !jobUnsure[r.key] && jobMatches(r, flt) &&
    /^new entry(?: \(with .+\))?$/i.test(String(r.job?.remarks || r.job?.status || r.status).trim()) &&
    (!morning || (r.timestamp > 0 && clock.format(new Date(r.timestamp)) < todayKey)) &&
    (!late || (r.timestamp > 0 && r.timestamp < cutoff)));
  if (!todo.length && !force && isSuperNow() && rinaLate()) await sweepPullOut(false); // p798: no automatic pull-out print
  if (!todo.length) { if (force) { log(flt ? `<b>Rina</b>: ${esc(flt.label)} is at Reception but needs you first (see the Reception cabinet).` : '<b>Rina</b>: nothing new at Reception.'); say(b, 'Nothing new at Reception', 2600); } return; }
  collecting = true; paintBots(true);
  try {
    b.idleCancel = true;
    for (let i = 0; i < 40 && (b.busy || b.idleBusy); i++) await wait(500);
    const made = [], unsure = [], left = []; // p444: left = no longer an Invoice New Entry, not collected
    await busy(b, async () => {
      await ensurePOList();
      if (visual && running) { status(b, `Collecting ${todo.length} from Reception`); b.hidden = false; await go(b, b.cab); say(b, `${todo.length} new at Reception, taking them`, 2600); await wait(900); b.carry = true; }
      for (const r of todo) {
        const j = r.job; let why = '';
        if (!r.po) why = 'no PO on the entry'; else if (!String(j.ref || '').trim()) why = 'no invoice no.'; else if (!amountOk(j.amount)) why = 'no amount';
        else if (!(G('allPOData') || {})[r.po] && !(await poFromFile(r.po))) why = 'PO not in the PO list or Progress-PO yet';
        if (!why) { try { const out = await makeInvoice(j); if (out.ok) { made.push(out); continue; } if (out.skip) { if (out.left) left.push(`PO ${esc(r.po || '—')} ${esc(j.ref || '')}: now ${esc(out.left)}`); continue; } why = out.unsure; } catch (e) { console.warn('Office: Rina could not collect', r.po, e); why = 'could not save (' + ((e && e.message) || 'error') + ')'; } }
        jobUnsure[r.key] = why; jobUnsureAt[r.key] = Date.now(); unsure.push(`PO ${esc(r.po || '—')} ${esc(j.ref || '')}: ${esc(why)}`);
      }
      if (!visual || !running) { b.carry = false; return; }
      if (made.length) await loadData(true); else { await loadJobs(); paintSum(); }
      await go(b, SPOT.myFront); b.carry = false;
      say(b, made.length ? `${made.length} on your desk for review` + (unsure.length ? `, ${unsure.length} need you` : '') : `${unsure.length} need you at Reception`, 4200);
      status(b, made.length ? `Put ${made.length} on your desk` : 'Some need you'); await wait(1800); await go(b, b.home);
    });
    if (left.length) { log(`<b>Rina</b>: left at Reception (no longer an Invoice New Entry): ${left.join('; ')}.`); try { await loadJobs(); } catch (_) {} }
    if (made.length) log(`<b>Rina</b> collected <b>${made.length}</b> from Reception into Under Review on your desk: ${made.map((m) => esc(m.po + ' ' + m.inv.invNumber)).join(', ')}.`);
    if (unsure.length) log(`<b>Rina</b> left ${unsure.length} at Reception for you: ${unsure.join('; ')}.`);
    if (isSuperNow()) {
      try {
        // p798 (martin): no automatic print. Sami marks the Active originals Inactive at once and keeps them on the
        // PO Pull Out list (collected time); POs not Active in Progress-PO go under Not found with their previous invoice.
        if (made.length) {
          const res = await window.ibaPoFile?.liveAdd?.(made, 'rina');
          if (res) pullLog(res, 'from this collection');
        }
        await sweepPullOut(false); // p388: once a day, In Process / CEO Approval POs too
      } catch (error) {
        // Keep the original review path available if saving the daily list failed.
        console.warn('Could not save daily PO pull-out candidates', error);
        if (made.length) await openCollectedPullOut(made, { fromSami: true });
      }
    }
  } finally { collecting = false; paintBots(true); if (rinaAgain) { const a = rinaAgain; rinaAgain = null; setTimeout(() => rinaCollect(true, a.po), 800); } }
}
// ---- p167 (martin): "rina return today's to Hafiz" = undo today's collection ----
async function finishDailyPullOut(day, opt) {
  try { return await window.ibaPoFile?.closeDailyPullOut?.(day, opt); }
  catch (error) { console.warn('Could not finish the daily PO pull-out list', error); return { printed: [], empty: 0, errors: [String(error.message || error)], waiting: 0 }; }
}
const samiPullOut = new Set();
let samiPullLater = '', pullLiveSub = null;
function samiPullPOs() {
  const file = window.ibaPoFile;
  file?.watchList?.();
  file?.watchLive?.(); // p798: the collected list repaints Sami's ask when it changes
  if (!pullLiveSub && file?.onLive) pullLiveSub = file.onLive(() => { try { paintBots(false); } catch (_) {} });
  return file?.pendingPullPOs?.() || [...samiPullOut];
}
async function reviewSamiPullOut() {
  const file = window.ibaPoFile;
  if (!isSuperNow() || GUEST || root.hidden) return;
  if (file?.openLive) return file.openLive({ host: root }); // p798: the collected list (Pulled + Not found)
  if (file?.openList) await file.openList({ host: root, review: true, reviewPOs: samiPullPOs(), onReviewSaved: () => paintBots(true) });
}
// p798: one office-log line for what Sami put on the PO Pull Out list
function pullLog(res, where) {
  const bits = [];
  if (res.pulled.length) bits.push(`marked <b>${res.pulled.length}</b> PO(s) Inactive ${where} (${esc(res.pulled.join(', '))})`);
  if (res.notFound.length) bits.push(`<b>${res.notFound.length}</b> not found in Progress-PO (${esc(res.notFound.join(', '))})`);
  if (res.errors.length) bits.push(`could not mark ${esc(res.errors.join(', '))}`);
  if (bits.length) log(`<b>Sami</b>: ${bits.join('; ')}. See <b>PO Pull Out</b> in the Pipeline. Nothing was printed.`);
  try { paintBots(true); } catch (_) {}
}
async function openCollectedPullOut(collected, { fromSami = false } = {}) {
  const file = window.ibaPoFile;
  if (!isSuperNow() || !file || !file.addOne || !file.openList) return;
  const pos = [...new Set(collected.map((item) => String(item.po || '').trim()).filter(Boolean))];
  let eligible = 0;
  const failures = [];
  try {
    for (const po of pos) {
      if (!isSuperNow()) break;
      const result = await file.addOne(po);
      if (result.ok || result.why === 'already on the list') {
        eligible++;
        if (fromSami) samiPullOut.add(po);
      }
      else if (/^(?:could not add|busy)/.test(result.why || '')) failures.push(po);
    }
    if (failures.length) log(`<b>Sami</b>: Could not queue PO ${failures.map(esc).join(', ')}. Check the pull-out list manually.`);
    if (eligible && !root.hidden && isSuperNow()) {
      if (fromSami) log(`<b>Sami</b>: ${eligible} PO(s) from this collection on the Pull Out list. Review them before marking them Pulled.`);
      else await file.openList({ host: root });
    }
    return eligible;
  } catch (error) {
    console.warn('Office: PO pull-out preparation failed', error);
    log('<b>Sami</b>: Could not prepare the PO Pull Out list.');
  }
}

// p388 (martin): Sami also checks the POs of every In Process and CEO Approval invoice (New Entry already has its own rule):
// an original PO still Active in Progress-PO goes on today's pull-out list, prints on THE NEW BLACK and becomes Inactive.
// Runs once a day after Rina's collection (or by hand: Sami card "Check open POs", command "pull out check").
let pullSweeping = false;
async function sweepPullOut(force, opt) {
  if (!isSuperNow() || GUEST || pullSweeping || !window.ibaPoFile?.collectDailyPullOut) return;
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const KEY = 'iba-office-pull-sweep-v1';
  if (!force) { try { if (localStorage.getItem(KEY) === day) return; } catch (_) {} }
  pullSweeping = true;
  try {
    const items = [];
    for (const r of rows) if (/^(in process|ceo approval)$/.test(norm(r.status)) && r.po) items.push({ po: String(r.po), inv: { invNumber: r.invNumber || '' } });
    const pos = new Set(items.map((x) => x.po));
    if (force) log(`<b>Sami</b>: checking ${pos.size} PO(s) of In Process and CEO Approval in Progress-PO…`);
    // p798: no print. Active originals are marked Inactive and go on the PO Pull Out list.
    const res = (window.ibaPoFile.liveAdd ? await window.ibaPoFile.liveAdd(items, 'sweep') : null) || { pulled: [], notFound: [], errors: [] };
    try { await window.ibaPoFile.liveRecheck?.(); } catch (_) {}
    try { if (!res.errors.length) localStorage.setItem(KEY, day); } catch (_) {}
    if (res.pulled.length || res.errors.length) pullLog(res, 'in the daily check');
    else if (force) log(`<b>Sami</b>: nothing to pull. None of the ${pos.size} PO(s) has an original that is still Active in Progress-PO.`);
  } catch (e) { console.warn('Sami pull-out sweep', e); log('<b>Sami</b>: could not check the open POs for the pull-out (' + esc(e.message || e) + ').'); }
  finally { pullSweeping = false; }
}
// p389 (martin): "Print pull-out" = print now on a printer he picks; Sami remembers the printer
async function openPullPrint() {
  if (!isSuperNow() || GUEST) { log('The PO pull-out is for Super Admins.'); return; }
  const P = window.ibaOfficePrint;
  if (!P?.checkHelper || !window.ibaPoFile?.closeDailyPullOut) { log('<b>Sami</b>: the print part of the office is not loaded yet.'); return; }
  showList('Sami · Print pull-out', 'Pick the printer. Print now prints the PO Pull Out list (Pulled + Not found), then clears the Pulled part. Sami uses this printer from now on.', [], false);
  const panel = Q('.iba-off-popb');
  panel.innerHTML = '<div class="iba-off-rows">Asking the print helper for the printers…</div>';
  const h = await P.checkHelper();
  if (!h || !h.ok) { panel.innerHTML = '<div class="iba-off-rows">The print helper is not running on this PC. Start it, then try again.</div>'; return; }
  const cur = P.pullPrinter(), list = (h.printers || []).slice();
  if (!list.includes(cur)) list.unshift(cur);
  const old = !h.pullOutPick ? '<p style="color:#b45309">The print helper on this PC is old: it can only print on ' + esc(h.dailyPullOutPrinter || 'THE NEW BLACK') + '. Run "Install print helper.bat" again to choose another printer.</p>' : '';
  panel.innerHTML = `<div class="iba-off-rows">${old}<label>Printer <select data-pp-printer>${list.map((n) => `<option${n === cur ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
<p style="margin:10px 0 0"><button type="button" class="iba-off-sm" data-pp-go>Print now</button> <button type="button" class="iba-off-sm" data-pp-again title="Print the last printed list again. Nothing changes in Progress-PO.">Print last list again</button></p><p data-pp-out></p></div>`;
  const sel = panel.querySelector('[data-pp-printer]'), out = panel.querySelector('[data-pp-out]');
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  panel.querySelector('[data-pp-go]').addEventListener('click', async () => {
    P.setPullPrinter(sel.value); out.textContent = 'Printing on ' + sel.value + '… (the result is in the office log)';
    try { const r = await window.ibaPoFile.livePrint({ printer: sel.value }); out.textContent = `Printed ${r.pulled} pulled + ${r.notFound} not found on ${sel.value}. Pulled list cleared.`; } // p798
    catch (e) { out.textContent = 'Not printed: ' + (e.message || e) + '. The list was not cleared.'; }
  });
  panel.querySelector('[data-pp-again]').addEventListener('click', async () => {
    P.setPullPrinter(sel.value); out.textContent = 'Printing today\'s list again on ' + sel.value + '…';
    try {
      const r = await window.ibaPoFile.livePrintAgain({ printer: sel.value }); // p798: the last printed list
      out.textContent = r ? `Printed again: ${r.count} row(s) on ${sel.value}.` : 'No list was printed yet. Use Print now.';
    } catch (e) { out.textContent = 'Not printed: ' + (e.message || e); }
  });
}
async function checkWaitingPullOut() {
  if (!isSuperNow() || root.hidden) return;
  const file = window.ibaPoFile;
  if (!file || !file.lookup || !file.activeOf) { log('The Progress-PO lookup is unavailable.'); return; }
  const pending = new Map();
  for (const item of runWaiting()) {
    const po = String(item.po || '').trim();
    if (/^\d+$/.test(po) && !pending.has(po)) pending.set(po, item);
  }
  if (!pending.size) { log('Rina has no POs waiting for a scan.'); return; }
  const active = [], failed = [];
  for (const [po, item] of pending) {
    if (!isSuperNow() || root.hidden) return;
    try {
      if (file.activeOf(await file.lookup(po))) active.push('PO ' + esc(po) + (item.vendor ? ' · ' + esc(item.vendor) : ''));
    } catch (_) { failed.push(esc(po)); }
  }
  if (!isSuperNow() || root.hidden) return;
  log(active.length ? '<b>Active POs to pull:</b> ' + active.join('; ') + '.'
    : 'No Active POs found among the waiting entries that could be checked.');
  if (failed.length) log('Could not check PO ' + failed.join(', ') + ' in Progress-PO.');
}

// Only invoices Rina made today that are still Under Review (not sorted, nothing else done). Rina first lists them
// and waits for "yes". Each: invoice removed, the Reception entry opens again as New Entry (Converted to Invoice taken
// off), attention = the person named (must be who entered it, e.g. Hafiz) or stays yours, history line on the entry.
let rinaAsk = null;
function dayStart() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
async function rinaReturnAsk(txt) {
  const words = String(txt || '').toLowerCase(); const tm = words.match(/\bto\s+([a-z][a-z .]{1,30}?)\s*(?:please|pls|now|$|\b(?:from|today|for)\b)/);
  let who = tm ? tm[1].trim() : ''; if (/^(reception|the reception|back|my|me|desk)$/.test(who)) who = '';
  const flt = collectFilter(words.replace(/\bto\s+[a-z][a-z .]{1,30}/, ' ').replace(/\b(return|back|give|send|collected|collection|rina|bot|today'?s?|hafiz)\b/g, ' '));
  if (!rows.length) await loadData(true);
  const t0 = dayStart(); const list = rows.filter((r) => /Rina/.test(String(r.collectedBy || '')) && Number(r.enteredAt) >= t0 && String(r.status || '') === 'Under Review' && r.linkedJobEntryKey && jobMatches(r, flt));
  const b = BOTS[0];
  if (!list.length) { rinaAsk = null; log(`<b>Rina</b>: I have nothing from today${flt ? ' for ' + esc(flt.label) : ''} that is still Under Review, so nothing to return.`); say(b, 'Nothing to return', 2600); return; }
  const bad = who ? list.filter((r) => !norm(r.originEnteredBy).includes(norm(who))) : [];
  rinaAsk = { keys: list.map((r) => r.po + '/' + r.key), who, at: Date.now() };
  log(`<b>Rina</b>: I will return <b>${list.length}</b> to Reception as New Entry${who ? `, attention <b>${esc(who.replace(/\b\w/g, (c) => c.toUpperCase()))}</b>` : ' (back on your Reception list)'}: ${list.map((r) => esc(r.po + ' ' + (r.invNumber || ''))).join(', ')}.`
    + (bad.length ? ` Note: ${bad.length} of them were entered by someone else (${esc(Array.from(new Set(bad.map((r) => r.originEnteredBy || '?'))).join(', '))}); those go back to who entered them.` : '')
    + ` Type <b>yes</b> to do it, or <b>no</b>.`);
  say(b, `Return ${list.length}? Type yes`, 5000);
}
async function rinaReturnDo() {
  const a = rinaAsk; rinaAsk = null; if (!a || Date.now() - a.at > 5 * 60000) { log('<b>Rina</b>: that was a while ago. Say the return again so I can show you the list.'); return; }
  const db1 = invDb(), db2 = mainDb(), b = BOTS[0]; if (!db1 || !db2) { log('<b>Rina</b>: the database is not ready. Refresh and try again.'); return; }
  const done = [], fail = [];
  await busy(b, async () => { b.hidden = false; status(b, 'Returning to Reception'); await go(b, SPOT.myFront); b.carry = true; await wait(600);
    for (const pk of a.keys) { const [po, key] = pk.split('/');
      try {
        const inv = (await db1.ref('invoice_entries/' + po + '/' + key).once('value')).val();
        if (!inv) { fail.push(`${po}: already gone`); continue; }
        if (String(inv.status) !== 'Under Review' || !inv.linkedJobEntryKey) { fail.push(`${po} ${inv.invNumber || ''}: now ${inv.status}, left as it is`); continue; }
        const jk = inv.linkedJobEntryKey; const job = (await db2.ref('job_entries/' + jk).once('value')).val() || {};
        let att = job.attention || '';
        if (a.who) att = norm(job.enteredBy || inv.originEnteredBy).includes(norm(a.who)) ? (job.enteredBy || inv.originEnteredBy) : (job.enteredBy || att);
        const up = { remarks: 'New Entry', status: 'New Entry', attention: att, convertedToInvoice: null, convertedFromFor: null, archived: null, linkedInvoiceKey: null, linkedInvoicePO: null,
          invoiceWorkflowStatus: null, linkedInvoiceStatus: null, invoiceConvertedFrom: null, invoiceConvertedBy: null, invoiceConvertedAt: null, ibaOfficeClaim: null,
          dateResponded: null, updatedAt: TS(), updatedBy: meName() };
        await db1.ref('invoice_entries/' + po + '/' + key).remove();
        await db2.ref('job_entries/' + jk).update(up);
        try { await db2.ref('job_entries/' + jk + '/history').push({ action: 'Returned to Reception', by: meName(), timestamp: TS(), note: 'Rina (IBA Office) returned it: invoice ' + (inv.invEntryID || key) + ' / PO ' + po + ' removed, entry open again' + (att ? ' · attention ' + att : '') + '.' }); } catch (_) {}
        try { const f = G('removeInvoiceTaskFromUser'); if (typeof f === 'function') await f(key, inv); } catch (_) {}
        try { if (typeof window.removeInvoicePaymentReadyIndex === 'function') await window.removeInvoicePaymentReadyIndex(po, key); } catch (_) {}
        try { const f = G('removeFromLocalInvoiceCache'); if (typeof f === 'function') f(po, key); const all = G('allInvoiceData'); if (all && all[po]) delete all[po][key]; window.__imInvoiceReportingDirty = true; } catch (_) {}
        try { const loc = Object.assign({}, job, up, { key: jk, source: 'job_entry', updatedAt: Date.now() }); Object.keys(up).forEach((k) => { if (up[k] === null) delete loc[k]; });
          const u = G('wdUpsertLocalWorkdeskJobEntryCache'); if (typeof u === 'function') u(jk, loc); const mk = G('wdWriteWorkdeskJobRecentMarker'); if (typeof mk === 'function') await Promise.resolve(mk(jk, loc, 'updated')).catch(() => {});
          const inv2 = G('imInvalidateActiveJobsSidebarCache'); if (typeof inv2 === 'function') inv2(); } catch (_) {}
        delete jobUnsure[jk]; done.push(`${po} ${inv.invNumber || ''}${att ? ' → ' + att : ''}`);
      } catch (e) { console.warn('Office: return failed', pk, e); fail.push(`${po}: ${(e && e.message) || 'error'}`); }
    }
    await go(b, (FURN.find((o) => (o.cabs || []).includes('rec')) && besidePiece(FURN.find((o) => (o.cabs || []).includes('rec')))) || b.cab); b.carry = false;
    say(b, done.length ? `${done.length} back at Reception` : 'Nothing returned', 3600); await wait(1500); status(b, b.role); await go(b, b.home); });
  if (done.length) log(`<b>Rina</b> returned <b>${done.length}</b> to Reception as New Entry: ${esc(done.join(', '))}.`);
  if (fail.length) log(`<b>Rina</b> did not return ${fail.length}: ${esc(fail.join('; '))}.`);
  await loadData(true);
}

// ---- p174: reassign returned entries (they stay New Entry at Reception, only Attention changes) ----
// "rina reassign today's returned to me" / "move returned from hafiz to irwin" / "reassign oscar to irwin" / "move po 67486 back to me"
// A day word = the day Reception made the entry; "returned today / yesterday / nov 27" = the day Rina returned it.
// Reads the Job Records pocket first (loadReturned), shows the list, waits for "yes", rechecks each entry before writing.
function retDay(j) { let t = 0; Object.values((j && j.history) || {}).forEach((h) => { if (h && h.action === 'Returned to Reception') t = Math.max(t, Number(h.timestamp) || 0); }); return t; }
// p175: same-name users are never mixed: the exact name wins; a first name only counts when ONE person has it,
// otherwise Rina asks which one (personFor.many)
function personFor(name) {
  personFor.many = null;
  const n = norm(name); if (!n || /^(me|my|myself|irwin'?s? desk|my desk|my reception)$/.test(n)) return meName();
  const all = approvers();
  const uniq = (list) => { const seen = {}; return list.filter((a) => { const k = String(a.Name).trim(); if (seen[k]) return false; seen[k] = 1; return true; }); };
  const exact = uniq(all.filter((a) => norm(a.Name) === n));
  if (exact.length === 1) return String(exact[0].Name).trim();
  const first = exact.length ? exact : uniq(all.filter((a) => norm(a.Name).split(' ')[0] === n.split(' ')[0]));
  if (first.length === 1) return String(first[0].Name).trim();
  if (first.length > 1) personFor.many = first.map((a) => String(a.Name).trim());
  return '';
}
async function reassignAsk(txt) {
  let words = String(txt || '').toLowerCase().replace(/[?.!,;:]+/g, ' ');
  const tm = words.match(/\bto\s+([a-z][a-z .']{0,30}?)\s*(?:please|pls|now|$)/);
  const target = personFor(tm ? tm[1].trim() : 'me'); words = tm ? words.replace(tm[0], ' ') : words;
  const fm = words.match(/\bfrom\s+([a-z][a-z.']{1,20})/); const from = fm ? fm[1] : ''; if (fm) words = words.replace(fm[0], ' ');
  const byReturn = /\breturned\s+(today|yesterday|on|last|this|\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|sun|mon|tue|wed|thu|fri|sat)/.test(words);
  const flt = collectFilter(words.replace(/\b(reassign|move|take|bring|back|returned|return|entries|entry|invoices?|rina|bot|today'?s|two|three|four|five|\d+\s+of)\b/g, (w) => (w === "today's" || w === 'todays') ? 'today' : ' '));
  const b = BOTS[0];
  if (!target && personFor.many) { log(`<b>Rina</b>: more than one person fits "${esc(tm ? tm[1] : '')}": <b>${personFor.many.map(esc).join('</b>, <b>')}</b>. Say it again with the full name, e.g. <b>to ${esc(personFor.many[0])}</b>.`); return; }
  if (!target) { log(`<b>Rina</b>: I don't know who "${esc(tm ? tm[1] : '')}" is. Use the name as it is in the app, e.g. <b>to Irwin</b>.`); return; }
  let list = await loadReturned();
  list = list.filter((r) => norm(r.job.attention) !== norm(target) && (!from || norm(r.job.attention).includes(norm(from))));
  if (flt && flt.day && byReturn) { const d = flt.day; list = list.filter((r) => dayKey(retDay(r.job)) === d); list = list.filter((r) => jobMatches(r, Object.assign({}, flt, { day: null }))); }
  else list = list.filter((r) => jobMatches(r, flt) || !!(flt && flt.day && dayKey(retDay(r.job)) === flt.day && jobMatches(r, Object.assign({}, flt, { day: null })))); // a day = made OR returned that day (the list shows both)
  if (!list.length) { rinaAsk = null; log(`<b>Rina</b>: I found no returned Reception entries${flt ? ' for ' + esc(flt.label) : ''}${from ? ' with ' + esc(from) : ''} to move to ${esc(target)} (I look at the ones returned in the last 3 days).`); say(b, 'Nothing to move', 2600); return; }
  const when = (t) => { try { return new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }); } catch (_) { return ''; } };
  rinaAsk = { kind: 'reassign', keys: list.map((r) => r.key), who: target, at: Date.now() };
  log(`<b>Rina</b>: I will move <b>${list.length}</b> Reception entr${list.length === 1 ? 'y' : 'ies'} to <b>${esc(target)}</b> (they stay New Entry, nothing is collected): `
    + list.map((r) => esc(`PO ${r.po} ${r.invNumber || ''} ${jobVendor(r) || ''} · now ${r.job.attention || '?'} · made ${when(Number(r.job.timestamp) || Date.parse(r.job.date || '') || 0)} · returned ${when(retDay(r.job))}`)).join('; ')
    + `. Type <b>yes</b> to do it, or <b>no</b>. If this is not the right count, say it again with a PO, vendor or day.`);
  say(b, `Move ${list.length}? Type yes`, 5000);
}
async function reassignDo() {
  const a = rinaAsk; rinaAsk = null; if (!a || Date.now() - a.at > 5 * 60000) { log('<b>Rina</b>: that was a while ago. Say it again so I can show you the list.'); return; }
  const d = mainDb(), b = BOTS[0]; if (!d) { log('<b>Rina</b>: the database is not ready. Refresh and try again.'); return; }
  const done = [], skip = [];
  await busy(b, async () => { status(b, 'Moving Reception entries');
    for (const jk of a.keys) {
      try {
        const job = (await d.ref('job_entries/' + jk).once('value')).val(); // recheck this one entry before writing
        const po = String((job && job.po) || jk);
        if (!job) { skip.push(`${jk}: gone`); continue; }
        if (job.convertedToInvoice || job.archived || !/^new entry$/i.test(String(job.remarks || job.status || 'New Entry').trim())) { skip.push(`PO ${po}: now ${job.remarks || job.status}, left as it is`); continue; }
        if (!retDay(job)) { skip.push(`PO ${po}: no "Returned to Reception" line, left as it is`); continue; }
        if (norm(job.attention) === norm(a.who)) { skip.push(`PO ${po}: already with ${a.who}`); continue; }
        const before = job.attention || '';
        const up = { attention: a.who, ibaOfficeClaim: null, updatedAt: TS(), updatedBy: meName() };
        await d.ref('job_entries/' + jk).update(up);
        try { await d.ref('job_entries/' + jk + '/history').push({ action: 'Reassigned', by: meName(), timestamp: TS(), note: 'Rina (IBA Office): attention ' + (before || '?') + ' → ' + a.who + '. Still New Entry at Reception (not collected).' }); } catch (_) {}
        try { const loc = Object.assign({}, job, { attention: a.who, key: jk, source: 'job_entry', updatedAt: Date.now() }); delete loc.ibaOfficeClaim;
          const u = G('wdUpsertLocalWorkdeskJobEntryCache'); if (typeof u === 'function') u(jk, loc); const mk = G('wdWriteWorkdeskJobRecentMarker'); if (typeof mk === 'function') await Promise.resolve(mk(jk, loc, 'updated')).catch(() => {});
          const inv2 = G('imInvalidateActiveJobsSidebarCache'); if (typeof inv2 === 'function') inv2(); } catch (_) {}
        delete jobUnsure[jk]; done.push(`PO ${po} ${job.ref || ''} (${before || '?'} → ${a.who})`);
      } catch (e) { console.warn('Office: reassign failed', jk, e); skip.push(`${jk}: ${(e && e.message) || 'error'}`); }
    }
    say(b, done.length ? `${done.length} moved to ${a.who}` : 'Nothing moved', 3600); await wait(800); status(b, b.role); });
  if (done.length) log(`<b>Rina</b> moved <b>${done.length}</b> to ${esc(a.who)} at Reception (still New Entry): ${esc(done.join(', '))}. To bring them to your desk, say <b>rina collect</b> with the PO, vendor or day.`);
  if (skip.length) log(`<b>Rina</b> left ${skip.length} as they were: ${esc(skip.join('; '))}.`);
  try { await loadJobs(); } catch (_) {}
}

// ---- your desk tray ----
function routingHistory(row) {
  return Object.values(row.history || row.invoiceHistory || row.statusHistory || {}).filter(event => event && typeof event === 'object');
}
function vendorSiteKey(row) {
  const { vendor, site } = poInfo(row.po, row);
  const v = norm(vendor), s = norm(site);
  return v && s && v !== 'n/a' && s !== 'n/a' ? JSON.stringify([v, s]) : '';
}
function guessTask(r) {
  // p573 (martin): Reception picks the type; IPC = Report (Gio)
  if (norm(r.group || r.invoiceGroup) === 'ipc') return { task: 'Report', why: 'Reception marked it IPC' };
  if (/\bipc\b/i.test(String(r.invoiceConvertedFrom || r.convertedFromFor || ''))) return { task: 'Report', why: 'Converted from an IPC job' }; // p660
  if (/ipc/i.test(String(r.invNumber || '') + ' ' + String(r.invName || ''))) return { task: 'Report', why: 'IPC in the invoice no. / name' };
  const samePo = rows.some(row => row.po === r.po && row.key !== r.key &&
    ([row, ...routingHistory(row)].some(event => /^(report|report approval|report approved)$/i.test(String(event.status || '').trim()))));
  if (samePo) return { task: 'Report', why: 'A previous invoice on this PO went through Report' };
  return { task: 'For SRV', why: 'No Report history for this PO' };
}
function isReceptionAttention(name) {
  const person = approvers().find(user => norm(user.Name) === norm(name));
  return /\b(?:hafiz|reception|receptionist)\b/i.test([name, person?.Position, person?.Role].filter(Boolean).join(' '));
}
function priorVendorSrv(current) {
  const key = vendorSiteKey(current);
  if (!key) return null;
  const saved = srvMem()[key];
  const staffNames = new Map(approvers().map(user => [norm(user.Name), user.Name]));
  const best = { name: '', at: 0 };
  const consider = (name, at) => {
    const known = staffNames.get(norm(name));
    if (known && !isReceptionAttention(known) && Number(at) > best.at) Object.assign(best, { name: known, at: Number(at) });
  };
  if (saved) consider(saved.name, saved.at);
  for (const row of rows) {
    if (row.key === current.key && row.po === current.po || vendorSiteKey(row) !== key) continue;
    if (norm(row.status) === 'for srv') consider(row.attention, dateOf(row));
    for (const event of routingHistory(row)) {
      const status = norm(event.status);
      const named = String(event.attention || event.assignee || '').trim() ||
        (/sami sent it to (.+)$/i.exec(String(event.note || '')) || [])[1];
      if (status === 'for srv') consider(named, event.timestamp);
      if (status === 'srv done') consider(event.updatedBy, event.timestamp);
    }
  }
  return best.name ? { name: best.name, why: 'Latest SRV routing or completion for this vendor and site' } : null;
}
async function whoFor(task, r) {
  const site = poInfo(r.po, r).site, group = r.group || r.invoiceGroup || 'Normal';
  try {
    if (task === 'Report') { const f = G('imBatchFixedAttentionForStatus'); const n = typeof f === 'function' ? f('Report') : ''; return { pick: n || 'Gio', list: [n || 'Gio'], why: 'Report always goes to ' + (n || 'Gio') }; }
    // martin: the bot must KNOW who does SRV for the site: 1) the person you last sent this site to,
    // 2) the person on this site's latest For SRV invoices, 3) only then the normal site routing
    // p573 (martin): the type Reception picked decides. Logistic = always Imran, Advance = Irwin,
    // Normal = the site's Storekeeper / Site DC from the account Site list (2+ -> history), never Irwin from history
    const kind = norm(group);
    const cf = G('imBatchGetAttentionCandidatesForSRV'), bf = G('imSrvBestCandidate');
    const person = (rx) => { const u = approvers().find(a => rx.test(String(a.Name || '').trim())); return u ? String(u.Name).trim() : ''; };
    if (kind === 'logistic') { const n = person(/^imran\b/i) || 'Imran'; return { pick: n, list: [n], why: 'Logistic works invoices always go to ' + n }; }
    if (kind === 'advance') { const n = person(/^irwin\b/i) || 'Irwin'; return { pick: n, list: [n], why: 'Advance payments go to ' + n }; }
    const notMe = (n) => n && !/^irwin\b/i.test(String(n).trim()) && !isReceptionAttention(n);
    const prevRaw = priorVendorSrv(r), learnRaw = srvPersonFor(site);
    if (typeof cf === 'function') {
      const team = (await cf(site, 'Normal')).filter(c => c.name && !c.isFallback && notMe(c.name));
      const tn = Array.from(new Set(team.map(c => c.name)));
      const inTeam = (n) => n && tn.some(x => norm(x) === norm(n));
      if (tn.length === 1) return { pick: tn[0], list: tn, why: tn[0] + ' has site ' + site + ' in the account' };
      if (tn.length > 1) {
        const h = (prevRaw && inTeam(prevRaw.name) && prevRaw) || (learnRaw && inTeam(learnRaw.name) && learnRaw) || null;
        const pk = h ? tn.find(x => norm(x) === norm(h.name)) : ((typeof bf === 'function' && bf(team)) || tn[0]);
        return { pick: pk, list: [pk, ...tn.filter(x => x !== pk)], why: h ? 'site ' + site + ' users: ' + tn.join(', ') + '; ' + h.why : 'site ' + site + ' users: ' + tn.join(', ') };
      }
    }
    const previous = prevRaw && notMe(prevRaw.name) ? prevRaw : null;
    const learned = learnRaw && notMe(learnRaw.name) ? learnRaw : null;
    let names = [], route = '';
    if (typeof cf === 'function') {
      const c = (await cf(site, group)).filter(candidate => candidate.name && !isReceptionAttention(candidate.name));
      names = Array.from(new Set(c.map(candidate => candidate.name))).filter(name => !/^irwin$/i.test(name) || c.length === 1);
      route = (typeof bf === 'function' && bf(c)) || names[0] || '';
      if (isReceptionAttention(route)) route = '';
    }
    if (previous) return { pick: previous.name, why: previous.why, list: [...new Set([previous.name, ...(learned?.others || []), ...names])] };
    if (learned) return { pick: learned.name, why: learned.why, list: [learned.name].concat(learned.others, names) };
    return { pick: route, why: route ? 'site routing (no SRV history for site ' + site + ' yet)' : '', list: names };
  } catch (_) {}
  return { pick: '', list: [] };
}
const SRV_MEM = 'iba-office-srv-site-v1';
function srvMem() { try { return JSON.parse(localStorage.getItem(SRV_MEM) || '{}') || {}; } catch (_) { return {}; } }
function rememberSrv(row, site, name) {
  if (!site || !name || isReceptionAttention(name)) return;
  try {
    const memory = srvMem(), route = { name, at: Date.now() };
    const key = vendorSiteKey(row);
    memory[norm(site)] = route;
    if (key) memory[key] = route;
    localStorage.setItem(SRV_MEM, JSON.stringify(memory));
  } catch (_) {}
}
function srvPersonFor(site) {
  const s = norm(site); if (!s || s === 'n/a') return null;
  const mine = srvMem()[s];
  // who has this site's For SRV invoices, newest first (the SRV person keeps them until SRV Done)
  const seen = {}; rows.filter((v) => norm(v.status) === 'for srv' && String(v.attention || '').trim() && !isReceptionAttention(v.attention) && norm(poInfo(v.po, v).site) === s)
    .sort((a, b) => dateOf(b) - dateOf(a)).forEach((v) => { const n = String(v.attention).trim(); const k = norm(n); if (!seen[k]) seen[k] = { name: n, n: 0, last: dateOf(v) }; seen[k].n++; });
  const ranked = Object.keys(seen).map((k) => seen[k]).sort((a, b) => b.last - a.last);
  if (mine?.name && !isReceptionAttention(mine.name)) return { name: mine.name, why: `you last sent site ${site} SRV to ${mine.name}`, others: ranked.map((x) => x.name) };
  if (ranked.length) return { name: ranked[0].name, why: `site ${site} SRV is with ${ranked[0].name} (${ranked[0].n} now)`, others: ranked.slice(1).map((x) => x.name) };
  return null;
}
// ==========================================================================
// 18.0.0 patch 157 (martin): Rina's Under Review SET. Never one by one:
//  1. Review the set = one table (vendor A-Z, then PO, then invoice date). Change the task, the person,
//     the name, tick Skip. SAVE keeps it (system_settings/office_rina_set) and goes back to the panel.
//  2. START = Rina watches DC Files\INVOICE (print helper /find, exact name only). The moment an
//     invoice's PDF is there, Sami sends it (For SRV -> site person, Report -> Gio). Progress card
//     "x of N sorted"; when all are done the set moves to History.
// ==========================================================================
let tray = null;
function rinaTabs() { return true; } // p805 (martin): ONE Rina list = two tabs (Waiting for scan / Ready) on every PC. No Save, no Start, no watch list.
const uid = (r) => r.po + '/' + r.key;
function rinaInvoiceName(value) {
  return normalizeScanPdfName(value);
}
function autoName(r) { const pi = poInfo(r.po, r); return rinaInvoiceName(`${nameText(pi.site || 'N/A')}-${r.po}-${nameText(r.invEntryID || 'INV-XX')}-${cutText(nameText(pi.vendor || 'N/A'), 21) || 'Vendor'}`); }
const SET_PATH = 'system_settings/office_rina_set';
let SET = { saved: {}, savedAt: 0, run: {}, startedAt: 0, history: [] }, setLoaded = false;
async function loadSet() {
  const d = mainDb(); if (!d) { setLoaded = true; return; }
  try { const v = (await d.ref(SET_PATH).once('value')).val() || {}; SET = { saved: v.saved || {}, savedAt: Number(v.savedAt) || 0, run: v.run || {}, startedAt: Number(v.startedAt) || 0, history: Array.isArray(v.history) ? v.history : Object.values(v.history || {}) }; } catch (e) { console.warn('Office: Rina set read failed', e); }
  setLoaded = true;
}
async function saveSet() { const d = mainDb(); if (!d) return; try { await d.ref(SET_PATH).set({ saved: SET.saved, savedAt: SET.savedAt, run: SET.run, startedAt: SET.startedAt, history: SET.history.slice(0, 60), by: meName() }); } catch (e) { console.warn('Office: Rina set not saved', e); log('Could not save Rina\'s set. Check the connection.'); } }
const skey = (k) => String(k).replace(/[.#$\[\]\/]/g, '_');
function runList() { return Object.keys(SET.run || {}).map((k) => Object.assign({ id: k }, SET.run[k])); }
function runWaiting() { return runList().filter((x) => x.state === 'wait'); }
// Under Review rows that are not already in a running set
function setRows() {
  const busyK = new Set(rinaTabs() ? [] : runWaiting().map((x) => x.po + '/' + x.key)); // p805: old watch-list leftovers show in the list again
  return (byStatus['Under Review'] || []).filter((r) => !busyK.has(uid(r))).slice().sort((a, b) => {
    const va = String(poInfo(a.po, a).vendor || '~'), vb = String(poInfo(b.po, b).vendor || '~');
    return va.localeCompare(vb, undefined, { sensitivity: 'base' }) || String(a.po).localeCompare(String(b.po), undefined, { numeric: true }) || ((Date.parse(a.invoiceDate || '') || 0) - (Date.parse(b.invoiceDate || '') || 0)) || String(a.invNumber || '').localeCompare(String(b.invNumber || ''), undefined, { numeric: true });
  });
}
function setSaved(list) { list = list || setRows(); return !!list.length && list.every((r) => SET.saved[skey(uid(r))]); }
const rinaPaperKey = () => 'iba-rina-paper-match:' + encodeURIComponent(meUser()?.key || meName());
function rinaPaperMarks() {
  try {
    const entries = JSON.parse(localStorage.getItem(rinaPaperKey()) || '[]');
    return new Map(Array.isArray(entries) ? entries : []);
  } catch (_) { return new Map(); }
}
function rinaPaperFingerprint(row, info = poInfo(row.po, row)) {
  return JSON.stringify([row.po, row.invNumber, row.invDate, row.invoiceDate, row.invValue, info.site, info.vendor]);
}
function saveRinaPaperMarks(marks) {
  try { localStorage.setItem(rinaPaperKey(), JSON.stringify([...marks].slice(-1000))); } catch (_) {}
}
async function openTray() {
  try { console.info('[IBA Office] Rina Under Review opened by', (new Error().stack || '').split('\n').slice(2, 5).join(' <- ')); } catch (_) {} // p519: find what opens it
  const list = setRows();
  const names = approvers().map((a) => String(a.Name || '').trim()).filter(Boolean).sort((a, b) => a.localeCompare(b));
  tray = { rows: list, choice: {}, names, pdf: {}, paperMarks: rinaPaperMarks() };
  for (const r of list) {
    const sv = SET.saved[skey(uid(r))];
    const g = guessTask(r); const task = sv ? sv.task : g.task; const w = await whoFor(task, r);
    const sfName = rinaTabs() ? (String(r.invName || '').trim() && norm(r.invName) !== 'nil' ? rinaInvoiceName(String(r.invName).replace(/\.pdf$/i, '')) : autoName(r)) : ''; // p660: the name the scan got
    tray.choice[uid(r)] = { task, why: sv ? 'you saved it' : g.why, toWhy: sv ? 'you saved it' : (w.why || ''), name: sfName || (sv && sv.name) || r.invName || autoName(r), to: (sv && sv.to) || w.pick, skip: !!(sv && sv.skip), cands: w.list, cand: { [task]: w.list }, candWhy: { [task]: w.why || '' } };
  }
  popTitle(`Rina · Under Review (${list.length})`);
  if (rinaTabs()) { // p660 (Irwin): scans first. The bot already renamed + moved the scans it matched.
    Q('.iba-off-pop p').textContent = 'Scan the reception paper into 12 - Tempory scan\\03 - INV whenever you like: the bot matches each scan (PO on the front or last page + invoice no. or amount), renames it and moves it to DC Files\\INVOICE. Rows with PDF Found are ready: check the task and who it goes to, then Send. Rows not scanned yet wait here. Advance and IPC go Urgent by themselves.';
    Q('.iba-off-popb').innerHTML = `<div class="iba-off-trayhead"><label><input type="checkbox" class="iba-off-rina" ${rinaOn() ? 'checked' : ''}> Rina collects automatically (Sat–Thu, 8:00–9:00 AM catch-up and 4:00–4:30 PM Qatar time)</label><span class="iba-off-cnt" data-paper-match-count aria-live="polite"></span><button type="button" class="iba-off-copyall">Copy all for Excel</button></div><div class="iba-sf-tray" data-sf-inv>${window.ibaScanFlow.invHtml()}</div><div class="iba-off-rows"></div><div class="iba-off-actions"><button type="button" class="iba-off-setcancel">Close</button><button type="button" class="iba-off-done">Send</button></div>`;
    paintTray(); Q('.iba-off-pop').hidden = false;
    checkSetPdfs();
    return;
  }
  Q('.iba-off-pop p').textContent = 'Tick Paper match beside Site after checking the physical invoice. Match in any order. The list stays sorted by vendor, PO, and invoice date. IPC or previous Report work on the PO goes to Report. For SRV uses recent vendor and site history when there is a match. Change anything, tick Skip to keep one here, then Save. Edit fixes an invoice right here. Back on Rina\'s card press Start, confirm the scan list, then scan or paste the invoices into 12 - Tempory scan\\03 - INV. When the count matches, Rina renames and moves them to DC Files\\INVOICE and Sami sorts each one.';
  Q('.iba-off-popb').innerHTML = `<div class="iba-off-trayhead"><label><input type="checkbox" class="iba-off-rina" ${rinaOn() ? 'checked' : ''}> Rina collects automatically (Sat–Thu, 8:00–9:00 AM catch-up and 4:00–4:30 PM Qatar time; missed 4 PM run catches up until midnight)</label><span class="iba-off-cnt" data-paper-match-count aria-live="polite"></span><button type="button" class="iba-off-copyall" title="Same list as the Under Review list skill: no header, tab between cells, one row per invoice name, vendor A-Z">Copy all for Excel</button></div><div class="iba-off-rows"></div><div class="iba-off-actions"><button type="button" class="iba-off-setcancel">Cancel</button><button type="button" class="iba-off-done">Save</button></div>`;
  paintTray(); Q('.iba-off-pop').hidden = false;
  checkSetPdfs();
}
// PDF column: same exact-name check the bots use (print helper on this PC)
async function checkSetPdfs() {
  const P = window.ibaOfficePrint, t = tray; if (!t || !P || !P.findPdf) return;
  // p663 (Irwin): scans the bot matched are checked first, 4 at a time, so they show at once
  let rows = t.rows;
  if (rinaTabs()) {
    let moved = new Set(); try { moved = new Set((JSON.parse(localStorage.getItem('iba-scanflow-log-v1') || '[]') || []).filter((x) => x && x.kind === 'inv' && !x.undone).map((x) => x.po + '/' + x.key)); } catch (_) {}
    const rank = (r) => moved.has(r.po + '/' + r.key) ? 0 : (String(r.invName || '').trim() && norm(r.invName) !== 'nil' ? 1 : 2);
    rows = t.rows.slice().sort((a, b) => rank(a) - rank(b));
  }
  let i = 0, off = false;
  const one = async (r) => {
    const c = t.choice[uid(r)]; const pi = poInfo(r.po, r);
    try { const f = await P.findPdf({ invName: c.name, site: pi.site, po: r.po, invEntryID: r.invEntryID }); t.pdf[uid(r)] = f.found || (t.pdf[uid(r)] === 'ok' && !c.renamed) ? 'ok' : 'no'; }
    catch (e) { if (t.pdf[uid(r)] === 'ok') return; off = true; t.pdf[uid(r)] = 'off'; t.pdfErr = e.message || 'The print helper is not running on this PC.'; }
    if (tray === t) paintPdfCells();
  };
  const worker = async () => { while (!off && tray === t && i < rows.length) await one(rows[i++]); };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (off && tray === t) { t.rows.forEach((q) => { if (!t.pdf[uid(q)]) t.pdf[uid(q)] = 'off'; }); paintPdfCells(); }
}
function pdfCell(k) { const v = tray && tray.pdf[k]; return v === 'ok' ? '<span class="iba-off-pdfok">Found</span>' : v === 'no' ? '<span class="iba-off-pdfno">Not yet</span>' : v === 'off' ? `<span class="iba-off-why" title="${esc((tray && tray.pdfErr) || '')}">Helper off</span>` : '<span class="iba-off-why">Checking…</span>'; }
function paintPdfCells() {
  if (!tray) return;
  root.querySelectorAll('.iba-off-pop tr[data-k]').forEach((tr) => { const td = tr.querySelector('[data-pdf]'); if (td) td.innerHTML = pdfCell(tr.dataset.k); });
  if (!rinaTabs()) return;
  // p664: redraw only when a row joins the list (a redraw closed the Task / Send to pickers and looked like the row vanished)
  const sig = tray.rows.filter((r) => tray.pdf[uid(r)] === 'ok').map(uid).join('|') + '#' + tray.rows.filter((r) => !tray.pdf[uid(r)]).length;
  const el = document.activeElement, busy = el && el.closest && el.closest('.iba-off-pop tr[data-k]');
  if (busy || sig === tray.lastSig) { sfSendBtn(); return; } // you are picking in a row: wait until you leave it
  tray.lastSig = sig; paintTray();
}
function sfSendBtn() {
  const d = Q('.iba-off-done'); if (!d || !tray) return;
  const ready = tray.rows.filter((r) => !tray.choice[uid(r)].skip && tray.pdf[uid(r)] === 'ok').length;
  d.disabled = !ready; d.textContent = ready ? `Send ${ready}` : 'Send (no scans matched yet)';
  const c = Q('[data-paper-match-count]'); if (c) c.textContent = `${tray.rows.filter((r) => tray.pdf[uid(r)] === 'ok').length} of ${tray.rows.length} scanned`;
}
function optList(c) { const seen = new Set(); const out = []; (c.cands || []).concat(tray.names).forEach((n) => { const k = norm(n); if (!n || seen.has(k)) return; seen.add(k); out.push(n); }); if (c.to && !seen.has(norm(c.to))) out.unshift(c.to); return out; }
function paintRinaPaperCount() {
  const count = Q('[data-paper-match-count]');
  if (!count || !tray) return;
  const matches = tray.rows.filter(row => tray.paperMarks.get(uid(row)) === rinaPaperFingerprint(row)).length;
  count.textContent = `${matches} of ${tray.rows.length} papers matched`;
}
// p667 (Irwin): Advance / IPC rows show URGENT before Send (same test sendOne uses to save urgent:true).
// Groups: "For me (Irwin)" on top (every row whose Send to is you, any task), then For SRV, then Report; each sorted by site, then PO.
function typeUrgentRow(r) { return /^(advance|ipc)$/.test(norm(r.group || r.invoiceGroup)) || /\bipc\b/i.test(String(r.invoiceConvertedFrom || r.convertedFromFor || '')); }
function sfGroups(list) {
  const me = norm(meName()), mine = (r) => !!me && norm(tray.choice[uid(r)].to) === me;
  const site = (r) => String(poInfo(r.po, r).site || '');
  const bySite = (a, b) => site(a).localeCompare(site(b), undefined, { numeric: true }) || String(a.po).localeCompare(String(b.po), undefined, { numeric: true });
  const groups = [[`For me (${meName()})`, list.filter(mine), true]].concat(['For SRV', 'Report'].map((g) => [g, list.filter((r) => !mine(r) && (tray.choice[uid(r)].task === 'Report' ? 'Report' : 'For SRV') === g), false]));
  return groups.flatMap(([g, l, m]) => l.length ? [{ grp: g, n: l.length, mine: m }].concat(l.slice().sort(bySite)) : []);
}
function paintTray() {
  paintRinaPaperCount();
  const box = Q('.iba-off-rows'); if (!box || !tray) return;
  if (!tray.rows.length) { box.innerHTML = '<div class="iba-off-empty">Nothing in Under Review. Rina brings the next set from Reception.</div>'; Q('.iba-off-done').disabled = true; return; }
  // p661/p664 (Irwin): two tabs - Ready (scan matched) and Waiting for scan (not scanned yet, or the scan needs your rename)
  const sfOn = !!rinaTabs(), seen = (r) => tray.pdf[uid(r)] === 'ok', helperOff = tray.rows.some((r) => tray.pdf[uid(r)] === 'off');
  const readyRows = sfOn ? tray.rows.filter(seen) : tray.rows, waitRows = sfOn ? tray.rows.filter((r) => !seen(r)) : [];
  const checking = sfOn ? tray.rows.filter((r) => !tray.pdf[uid(r)]).length : 0;
  const shown = sfOn && tray.tab === 'wait' ? waitRows : readyRows;
  const tabBtn = (id, label) => `<button type="button" data-sf-tab="${id}" style="padding:7px 16px;border-radius:10px 10px 0 0;border:1px solid #ffffff2a;border-bottom:0;font-weight:700;cursor:pointer;background:${(tray.tab || 'ready') === id ? '#1f9aa8;color:#fff' : '#ffffff0a;color:#9fb3c8'}">${label}</button>`;
  const tabsHtml = sfOn ? `<div style="display:flex;gap:6px;align-items:flex-end;margin:6px 0 0;border-bottom:1px solid #ffffff2a">${tabBtn('ready', `Ready · scan matched (${readyRows.length})`)}${tabBtn('wait', `Waiting for scan (${waitRows.length})`)}<span class="iba-off-why" style="margin-left:auto;padding-bottom:6px">${checking ? `Checking scans… ${tray.rows.length - checking} of ${tray.rows.length}` : ''}</span></div>` : '';
  const foldHtml = '';
  if (sfOn) sfSendBtn();
  if (!shown.length) { box.innerHTML = tabsHtml + `<div class="iba-off-empty">${helperOff && !checking ? 'The print helper is not running on this PC, so the scans cannot be checked here. Open the list on the office PC to send. ' : ''}${tray.tab === 'wait' ? (checking ? 'Checking…' : helperOff ? '' : 'Nothing waiting: every Under Review invoice is scanned.') : checking ? 'Checking which invoices are scanned…' : helperOff ? '' : 'No scans matched yet. Scan the paper into 12 - Tempory scan\\03 - INV; each one shows here about a minute later.'}</div>`; return; }
  { const bx = box.closest('.iba-off-box'); if (bx) bx.style.width = sfOn ? 'min(1500px,97vw)' : ''; } // p665 (Irwin): room for Task / Send to
  const sfCss = sfOn ? `<style>#iba-office .iba-sf-set .iba-off-paper-cell{display:none}#iba-office .iba-sf-set td{vertical-align:top;padding-top:10px;padding-bottom:10px}#iba-office .iba-sf-set .iba-off-name{min-width:300px}#iba-office .iba-sf-set .iba-off-name input{font-size:12.5px}#iba-office .iba-sf-set select[data-f=task]{min-width:120px;font-size:13px;padding:6px 8px}#iba-office .iba-sf-set select[data-f=to]{min-width:190px;font-size:13px;padding:6px 8px}#iba-office .iba-sf-set .iba-off-why{max-width:200px;font-size:11px}#iba-office .iba-sf-set .iba-off-tray-vendor{min-width:170px}</style>` : '';
  box.innerHTML = sfCss + tabsHtml + `<table class="iba-off-tray iba-off-set${sfOn ? ' iba-sf-set' : ''}"><thead><tr><th scope="col" class="iba-off-paper-cell" title="Physical invoice matches this entry">Paper match</th><th>Site</th><th>PO</th><th>Inv no.</th><th>Invoice name</th><th>Vendor</th><th class="n">Amount</th><th>PDF</th><th>Task</th><th>Send to</th><th>Skip</th></tr></thead><tbody>${(sfOn ? sfGroups(shown) : shown).map((r) => { if (r && r.grp) return `<tr class="iba-sf-grp"><td colspan="11" style="padding:12px 6px 6px;font:800 13.5px Inter,system-ui,sans-serif;color:${r.grp === 'Report' ? '#F7A531' : r.mine ? '#E6C36A' : '#3FB8C8'};border-bottom:1px solid #2A3646">${esc(r.grp)} · ${r.n}</td></tr>`; const pi = poInfo(r.po, r), k = uid(r), c = tray.choice[k];
    const matched = tray.paperMarks.get(k) === rinaPaperFingerprint(r, pi);
    return `<tr data-k="${esc(k)}" class="${c.skip ? 'is-later ' : ''}${matched ? 'is-paper-matched' : ''}"><td class="iba-off-paper-cell"><input type="checkbox" data-f="paper-match" ${matched ? 'checked' : ''} aria-label="Physical invoice matches PO ${esc(r.po)} ${esc(r.invNumber || '')}"></td><td>${esc(pi.site || '')}</td><td><b>${esc(r.po)}</b><br><small>${esc(r.invEntryID || '')}</small>${typeUrgentRow(r) ? '<br><span class="iba-sf-urg" title="Advance / IPC: saved as Urgent when you Send" style="display:inline-block;margin-top:3px;padding:1px 6px;border-radius:6px;background:#C0392B;color:#fff;font:800 10.5px Inter,system-ui,sans-serif;letter-spacing:.04em">URGENT</span>' : ''}</td><td>${r.invNumber ? `<div class="iba-off-invno"><span>${esc(r.invNumber)}</span><button type="button" data-copytext="${esc(r.invNumber)}" title="Copy the invoice no. (for the SRV)">Copy</button></div>` : ''}<button type="button" class="iba-off-sm iba-off-openinv" data-editinv="${esc(k)}" title="Edit the invoice details here, without opening the Invoice System">Edit</button></td>
      <td><div class="iba-off-name"><input type="text" value="${esc(c.name)}" data-f="name" aria-label="Invoice name" ${tray.pdf[k] === 'ok' && rinaTabs() ? 'readonly title="The scan already has this name"' : ''}><button type="button" data-copy title="Copy the name">Copy</button></div></td>
      <td class="iba-off-tray-vendor">${esc(pi.vendor || '')}</td><td class="n">${esc(money(r.invValue))}</td><td data-pdf>${pdfCell(k)}</td>
      <td><select data-f="task" aria-label="Task"><option ${c.task === 'For SRV' ? 'selected' : ''}>For SRV</option><option ${c.task === 'Report' ? 'selected' : ''}>Report</option></select><small class="iba-off-why">${esc(c.why)}</small></td>
      <td><select data-f="to" aria-label="Send to">${optList(c).map((n) => `<option ${norm(n) === norm(c.to) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>${c.toWhy ? `<small class="iba-off-why">${esc(c.toWhy)}</small>` : ''}</td>
      <td><input type="checkbox" data-f="skip" ${c.skip ? 'checked' : ''} aria-label="Skip this one (keep it on your desk)"></td></tr>`; }).join('')}</tbody></table>` + foldHtml;
  const n = tray.rows.filter((r) => !tray.choice[uid(r)].skip).length;
  const d = Q('.iba-off-done'); d.disabled = false;
  if (rinaTabs()) { // p660: Send = only the rows whose scan is already in DC Files\INVOICE
    const ready = tray.rows.filter((r) => !tray.choice[uid(r)].skip && tray.pdf[uid(r)] === 'ok').length;
    d.disabled = !ready; d.textContent = ready ? `Send ${ready}` : 'Send (no scans matched yet)';
    const c = Q('[data-paper-match-count]'); if (c) c.textContent = `${tray.rows.filter((r) => tray.pdf[uid(r)] === 'ok').length} of ${tray.rows.length} scanned`;
    return;
  }
  d.textContent = `Save (${n} to send${tray.rows.length - n ? ', ' + (tray.rows.length - n) + ' skipped' : ''})`;
}
Q('.iba-off-pop').addEventListener('change', async (e) => {
  const t = e.target; if (t.classList.contains('iba-off-rina')) { setRina(t.checked); log(t.checked ? '<b>Rina</b> collects Reception entries by herself again.' : '<b>Rina</b> paused: Reception entries stay at Reception until you press Collect now.'); paintSum(); return; }
  const tr = t.closest('tr[data-k]'); if (!tr || !tray || !tray.choice[tr.dataset.k]) return; const c = tray.choice[tr.dataset.k], r = tray.rows.find((x) => uid(x) === tr.dataset.k);
  if (t.dataset.f === 'paper-match' && r) {
    tray.paperMarks.delete(tr.dataset.k);
    if (t.checked) tray.paperMarks.set(tr.dataset.k, rinaPaperFingerprint(r));
    tr.classList.toggle('is-paper-matched', t.checked);
    saveRinaPaperMarks(tray.paperMarks);
    paintRinaPaperCount();
    return;
  }
  if (t.dataset.f === 'task') { c.task = t.value; c.why = 'you picked'; if (!c.cand[c.task]) { const w = await whoFor(c.task, r); c.cand[c.task] = w.list; c.candWhy[c.task] = w.why || ''; c.to = w.pick; } else c.to = (c.cand[c.task][0] || c.to); c.cands = c.cand[c.task]; c.toWhy = c.candWhy[c.task] || ''; paintTray(); }
  else if (t.dataset.f === 'to') { c.to = t.value; c.toWhy = 'you picked'; paintTray(); }
  else if (t.dataset.f === 'skip') { c.skip = t.checked; paintTray(); }
});
Q('.iba-off-pop').addEventListener('input', (e) => { const t = e.target; if (t.dataset.f !== 'name' || !tray) return; const tr = t.closest('tr[data-k]'); if (tr && tray.choice[tr.dataset.k]) { tray.choice[tr.dataset.k].name = t.value; tray.choice[tr.dataset.k].renamed = true; tray.pdf[tr.dataset.k] = ''; } });
Q('.iba-off-pop').addEventListener('focusout', (e) => { const t = e.target; if (t.dataset && t.dataset.f === 'name' && tray) checkSetPdfs(); });
Q('.iba-off-pop').addEventListener('focusout', () => { if (tray && rinaTabs()) setTimeout(() => { const el = document.activeElement; if (!(el && el.closest && el.closest('.iba-off-pop tr[data-k]'))) paintPdfCells(); }, 120); }); // p664
Q('.iba-off-pop').addEventListener('click', (e) => {
  const ei = e.target.closest('[data-editinv]'); if (ei) { openTrayEdit(ei.getAttribute('data-editinv')); return; } // p372
  const oi = e.target.closest('[data-openinv]'); if (oi) { const [po, key] = oi.getAttribute('data-openinv').split('|'); openInvoiceInApp(po, key); return; } // p307
  const cp = e.target.closest('[data-copy]'); if (cp) { const i = cp.parentElement.querySelector('input'); try { navigator.clipboard.writeText(i.value); } catch (_) { i.select(); document.execCommand('copy'); } cp.textContent = 'Copied'; setTimeout(() => { cp.textContent = 'Copy'; }, 1200); return; }
  if (e.target.closest('.iba-off-copyall')) { const b = e.target.closest('.iba-off-copyall'); const t = trayTsv(); const ok = () => { b.textContent = `Copied ${t.n} rows`; setTimeout(() => { b.textContent = 'Copy all for Excel'; }, 1800); };
    try { navigator.clipboard.writeText(t.tsv).then(ok, () => { const a = document.createElement('textarea'); a.value = t.tsv; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); ok(); }); } catch (_) {} log(`Copied ${t.n} Under Review rows for Excel.`); return; }
  const tb = e.target.closest('[data-sf-tab]'); if (tb) { if (tray) { tray.tab = tb.getAttribute('data-sf-tab'); paintTray(); } return; } // p664
  if (e.target.closest('.iba-off-setcancel')) { hidePop(); tray = null; return; }
  if (e.target.closest('.iba-off-done')) return rinaTabs() ? traySend() : traySave();
});
// patch 138 (martin): "Copy all" = exactly the Under Review list skill (xl_ur): Time, PO, Site, Inv No, Inv name,
// Inv Amount, Amount Paid, Status; no header, tabs; vendor A-Z, PO, invoice date; one row per invoice name.
// The name is the one in the box (your fix included).
function trayTsv() {
  const list = summaryRows(tray.rows, (r) => (tray.choice[uid(r)] || {}).name);
  const seen = new Set(), keep = list.filter((r) => { const n = norm(r.file); if (n && seen.has(n)) return false; if (n) seen.add(n); return true; });
  const cell = (v) => String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').trim();
  return { n: keep.length, tsv: keep.map((r) => rinaCsvColumns(r).map(cell).join('\t')).join('\r\n') };
}
function rinaCsvColumns(r) { return [r.since, r.po, r.site, r.no, r.file, r.value, r.paid, r.status]; }
function summaryRows(invoices, nameFor, status = 'Under Review') {
  const reached = (r) => { const f = G('ibaStatusReachedAt'); const t = typeof f === 'function' ? f(r, norm(status)) : Number(r.statusChangedAt) || 0; return t || 0; };
  const day = (t) => { if (!t) return ''; if (typeof window.ibaDay === 'function') return window.ibaDay(t); const d = new Date(t); return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }).replace(/ /g, '-'); };
  const clock = (t) => { try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Qatar', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(t)); } catch (_) { return ''; } };
  const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
  const list = invoices.map((r) => { const pi = poInfo(r.po, r); const at = reached(r);
    return { since: at ? day(at) + ' ' + clock(at) : '', po: r.po, site: pi.site || '', no: String(r.invNumber || '').trim(), file: String(nameFor(r) || r.invName || '').trim(), value: num(r.invValue).toFixed(2), paid: num(r.amountPaid).toFixed(2), status: r.status || 'Under Review', vendor: pi.vendor || '', idate: Date.parse(r.invoiceDate || '') || 0 }; });
  list.sort((x, y) => String(x.vendor || '~').localeCompare(String(y.vendor || '~'), undefined, { sensitivity: 'base' }) || String(x.po).localeCompare(String(y.po), undefined, { numeric: true }) || (x.idate - y.idate) || x.no.localeCompare(y.no, undefined, { numeric: true }));
  return list;
}
function rinaCsvKey() { return 'iba-office-under-review-csv:' + encodeURIComponent(meName()); }
async function copyInvoiceCsv(data, status, fileHeader) {
  if (!data.length) { log(`No ${esc(status)} rows are available to copy.`); return; }
  const cell = (value, index) => {
    const text = String(value ?? '').replace(/[\t\r\n]+/g, ' ').trim();
    return index !== 5 && index !== 6 && /^[\s\uFEFF]*[=+\-@]/.test(text) ? "'" + text : text;
  };
  const header = [`${status} since`, 'PO', 'Site', 'Invoice number', fileHeader, 'Invoice value', 'Amount paid', 'Status'];
  const text = [header, ...data].map((line) => line.map(cell).join('\t')).join('\r\n');
  try { await navigator.clipboard.writeText(text); log(`Copied ${data.length} ${esc(status)} rows for Excel.`); }
  catch (_) { log('Clipboard access was blocked. Use the Copy button in the active AI Office window.'); }
}
function copyAccountsCsv() {
  const data = summaryRows(rows.filter((r) => norm(r.status) === 'with accounts'), (r) => String(r.srvName || ' ').trim() || ' ', 'With Accounts').map(rinaCsvColumns);
  return copyInvoiceCsv(data, 'With Accounts', 'SRV name');
}
function accountsWaitingRows() {
  return rows.filter((row) => norm(row.status) === 'for accounts' && norm(row.srvName) !== 'nil');
}
function scanBatchWorkflow(kind) {
  return {
    collect: () => {
      if (kind === 'inv') {
        const snapshot = JSON.parse(localStorage.getItem(rinaCsvKey()) || 'null');
        if (!snapshot || snapshot.at !== SET.savedAt || SET.savedAt <= SET.startedAt || !setSaved()) throw new Error('Review and save a new Under Review set first.');
        // p477 (martin): what page 1 of each invoice scan shows, so the print helper's OCR can name scans in any order:
        // printed PO, invoice value / amount paid, vendor, invoice number. Vendor falls back to the name's vendor part.
        const amtI = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };
        return snapshot.rows.map((row) => {
          const vendor = poInfo(row[1]).vendor || String(row[4] || '').replace(/\.pdf$/i, '').split('-').slice(3).join(' ');
          return { name: row[4], po: row[1], ref: row[3], match: { type: 'invoice', pos: [String(row[1] || '').trim()].filter(Boolean), vendor: String(vendor || '').slice(0, 120), inv: String(row[3] || '').trim(), amounts: [...new Set([amtI(row[5]), amtI(row[6])].filter((v) => v != null))] } };
        });
      }
      const waiting = accountsWaitingRows();
      if (waiting.some((row) => !String(row.srvName || '').trim())) throw new Error('A For Accounts invoice is missing its SRV name.');
      const groups = new Map();
      for (const row of waiting) {
        const key = norm(String(row.srvName).replace(/\.pdf$/i, ''));
        const group = norm(window.ibaSumNoteOf?.(row));
        if (groups.has(key) && (!group || groups.get(key) !== group)) throw new Error(`Several unrelated invoices expect ${row.srvName}. Review the generated SRV names.`);
        groups.set(key, group);
      }
      const seen = new Set();
      // p449 (martin): what page 1 of each SRV scan shows, so the print helper's OCR can name scans in any order:
      // single = P.O. Number (+ amount), combined summary = its POs + vendor + total
      const amt = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };
      const matchOf = (file) => {
        const key = norm(String(file).replace(/\.pdf$/i, '')), all = waiting.filter((r) => norm(String(r.srvName).replace(/\.pdf$/i, '')) === key);
        const summary = all.some((r) => norm(window.ibaSumNoteOf?.(r)));
        const sum = (f) => { const v = all.reduce((t, r) => t + (amt(r[f]) || 0), 0); return v > 0 ? Math.round(v * 100) / 100 : null; };
        const amounts = summary ? [sum('invValue'), sum('amountPaid')] : all.flatMap((r) => [amt(r.invValue), amt(r.amountPaid)]);
        const vendor = all.map((r) => poInfo(r.po, r).vendor || r.vendor_name || '').find(Boolean) || '';
        return { type: summary ? 'summary' : 'single', pos: [...new Set(all.map((r) => String(r.po || '').trim()).filter(Boolean))], vendor: String(vendor).slice(0, 120), amounts: [...new Set(amounts.filter((v) => v != null))] };
      };
      return summaryRows(waiting, (row) => row.srvName, 'For Accounts').filter((row) => {
        const key = norm(row.file.replace(/\.pdf$/i, ''));
        if (seen.has(key)) return false;
        seen.add(key); return true;
      }).map((row) => ({ name: row.file, po: row.po, ref: row.no, match: matchOf(row.file) }));
    },
    started: kind === 'inv' ? setStart : null,
    saved: kind === 'srv' ? () => {
      btTab = 'tasks'; paintBots(true);
      Q('[data-bt="start-accounts-scans"]')?.focus();
    } : null
  };
}
function openScanBatch(kind) {
  if (!window.ibaSessionLock?.isPrimary()) { log('Review and start scan batches on the primary office PC.'); return; }
  window.ibaScanBatches?.open(kind, scanBatchWorkflow(kind));
}
async function startSamiScanBatch(control) {
  control.disabled = true;
  try { await window.ibaScanBatches.start('srv', scanBatchWorkflow('srv')); }
  catch (error) { log(esc(error.message)); }
  finally { paintBots(true); }
}
function exportRinaCsv() {
  if (!isSuperNow()) return; // p175: Rina's sets are Irwin's only (guests have no Rina)
  let snapshot;
  try { snapshot = JSON.parse(localStorage.getItem(rinaCsvKey()) || 'null'); } catch (_) {}
  const batchAt = Math.max(SET.savedAt, SET.startedAt);
  const useSnapshot = snapshot && snapshot.at >= batchAt;
  const entries = SET.savedAt > SET.startedAt && Object.keys(SET.saved).length
    ? Object.values(SET.saved).filter((x) => !x.skip) : runList();
  const sortableEntries = entries.map((entry) => {
    const current = rows.find((r) => String(r.po) === entry.po && String(r.key) === entry.key);
    const vendor = entry.vendor || (current && poInfo(current.po, current).vendor) || '~';
    return { entry, current, vendor };
  });
  sortableEntries.sort((a, b) => String(a.vendor).localeCompare(String(b.vendor), undefined, { sensitivity: 'base' })
    || String(a.entry.po).localeCompare(String(b.entry.po), undefined, { numeric: true })
    || ((Date.parse(a.current?.invoiceDate || '') || 0) - (Date.parse(b.current?.invoiceDate || '') || 0))
    || String(a.entry.invNumber || '').localeCompare(String(b.entry.invNumber || ''), undefined, { numeric: true }));
  const data = useSnapshot ? snapshot.rows : sortableEntries.map(({ entry: x, current }) => {
    const fields = current ? rinaCsvColumns(summaryRows([current], () => x.name)[0])
      : ['', x.po, x.site, x.invNumber, x.name, '', '', 'Under Review'];
    fields[7] = 'Under Review';
    return fields;
  });
  if (!data.length) { log('No saved Under Review set is available to export.'); return; }
  return copyInvoiceCsv(data, 'Under Review', 'Invoice name');
}
async function traySave() {
  if (!tray) return;
  const bad = tray.rows.find((r) => { const c = tray.choice[uid(r)]; return !c.skip && !String(c.to || '').trim(); });
  if (bad) { log(`PO ${esc(bad.po)}: pick who it goes to first (or tick Skip).`); return; }
  const saved = {};
  tray.rows.forEach((r) => { const c = tray.choice[uid(r)]; saved[skey(uid(r))] = { po: String(r.po), key: String(r.key), task: c.task, to: String(c.to || ''), name: rinaInvoiceName(c.name), skip: !!c.skip, vendor: poInfo(r.po, r).vendor || '', site: String(poInfo(r.po, r).site || ''), invEntryID: r.invEntryID || '', invNumber: r.invNumber || '' }; });
  SET.saved = saved; SET.savedAt = Date.now();
  try {
    const selected = tray.rows.filter((r) => !tray.choice[uid(r)].skip);
    const latest = summaryRows(selected, (r) => saved[skey(uid(r))].name);
    localStorage.setItem(rinaCsvKey(), JSON.stringify({ at: SET.savedAt, rows: latest.map(rinaCsvColumns) }));
  } catch (e) { console.warn('Office: CSV snapshot unavailable', e); }
  const n = tray.rows.filter((r) => !tray.choice[uid(r)].skip).length;
  hidePop(); tray = null; await saveSet();
  log(`You reviewed the Under Review set and saved it (${n} to send). <b>Rina</b> is ready: press <b>Start</b> on her card.`);
  btSel = 'rina'; btTab = 'tasks'; paintBots(true);
}
// p660 (Irwin): no Save / Start. Send = the rows whose scan the bot already renamed into DC Files\INVOICE go straight
// to Sami (For SRV / Report + attention). The choices of the other rows are kept for later.
async function traySend() {
  if (!tray || tray.sending) return;
  const ready = tray.rows.filter((r) => !tray.choice[uid(r)].skip && tray.pdf[uid(r)] === 'ok');
  const bad = ready.find((r) => !String(tray.choice[uid(r)].to || '').trim());
  if (bad) { log(`PO ${esc(bad.po)}: pick who it goes to first (or tick Skip).`); return; }
  if (!ready.length) { log('No scanned invoice to send yet. Scan them into 03 - INV first.'); return; }
  // p805 (martin): Send = the invoice moves NOW (status, attention, Urgent for Advance/IPC, history). The PDF was found
  // by this list a moment ago, so no second check and no watch list. sendOne still refuses an invoice someone moved.
  tray.sending = true; const d = Q('.iba-off-done'); if (d) { d.disabled = true; d.textContent = 'Sending…'; }
  const t = tray, now = Date.now(), items = [], sent = [];
  t.rows.forEach((r) => { const c = t.choice[uid(r)]; SET.saved[skey(uid(r))] = { po: String(r.po), key: String(r.key), task: c.task, to: String(c.to || ''), name: rinaInvoiceName(c.name), skip: !!c.skip, vendor: poInfo(r.po, r).vendor || '', site: String(poInfo(r.po, r).site || ''), invEntryID: r.invEntryID || '', invNumber: r.invNumber || '' }; });
  for (const r of ready) {
    const k = skey(uid(r)), sv = SET.saved[k];
    let why = ''; try { why = await sendOne({ r, c: { task: sv.task, to: sv.to, name: sv.name } }); } catch (e) { console.warn('Office: Sami could not send', r.po, e); why = 'could not save'; }
    items.push({ po: sv.po, inv: sv.invNumber || '', task: sv.task, to: sv.to, state: why ? 'changed' : 'done', why, at: Date.now() });
    if (why) { log(`<b>Sami</b> did not send PO ${esc(r.po)} ${esc(r.invNumber || '')}: ${esc(why)}.`); if (why !== 'could not save') delete SET.saved[k]; continue; }
    delete SET.saved[k]; if (SET.run[k]) delete SET.run[k]; sent.push(sv); if (sv.task === 'For SRV') rememberSrv(r, sv.site, sv.to);
  }
  const done = items.filter((x) => x.state === 'done').length;
  SET.history = [{ at: Date.now(), startedAt: now, n: items.length, done, items }].concat(SET.history || []).slice(0, 30);
  hidePop(); tray = null; await saveSet();
  log(`You sent ${done} of ${items.length} scanned invoice${items.length === 1 ? '' : 's'}${done ? ': ' + sent.map((x) => `PO ${esc(x.po)} ${esc(x.task)} → ${esc(x.to)}`).join('; ') : ''}.`);
  if (sent.length && running) { const b = BOTS[1], srv = sent.filter((x) => x.task === 'For SRV').length, rep = sent.length - srv;
    busy(b, async () => { status(b, 'Delivering'); b.hidden = false; await go(b, SPOT.myFront); b.carry = true; say(b, `Taking ${sent.length}`, 1800); await wait(700);
      if (srv) { await go(b, SPOT.siteDrop || [35, 12]); say(b, `${srv} For SRV delivered`, 2600); await wait(1400); }
      if (rep) { const g = people.find((q) => q.human && /\bgio/i.test(q.full || q.name || '')); await go(b, (g && g.home && tileFree(g.home[0], g.home[1])) || SPOT.accDrop || [5, 12]); say(b, `${rep} for Gio`, 2600); await wait(1400); }
      b.carry = false; status(b, b.role); await go(b, b.home); }); }
  loadData(true); paintBots(true);
}
async function setStart() {
  const list = setRows(); if (!setSaved(list)) { log('Review the set and press Save first.'); return; }
  let n = 0;
  list.forEach((r) => { const sv = SET.saved[skey(uid(r))]; if (!sv || sv.skip) return; SET.run[skey(uid(r))] = Object.assign({}, sv, { name: rinaInvoiceName(sv.name), state: 'wait', at: Date.now() }); n++; });
  list.forEach((r) => { delete SET.saved[skey(uid(r))]; }); // skipped ones stay Under Review for the next set
  SET.startedAt = Date.now(); await saveSet();
  try {
    const snapshot = JSON.parse(localStorage.getItem(rinaCsvKey()) || 'null');
    if (snapshot && snapshot.at === SET.savedAt) {
      snapshot.at = SET.startedAt;
      snapshot.rows.forEach((row) => { row[4] = rinaInvoiceName(row[4]); });
      localStorage.setItem(rinaCsvKey(), JSON.stringify(snapshot));
    }
  } catch (e) { console.warn('Office: CSV snapshot unavailable', e); }
  log(`You pressed Start. <b>Rina</b> works on ${n} invoice${n === 1 ? '' : 's'}${window.ibaScanBatches?.status('inv')?.state === 'waiting' ? ': scan or paste them into 12 - Tempory scan\\03 - INV in the list order. She renames and moves them when the count matches, then' : ' and'} <b>Sami</b> sends each one the moment its PDF is in DC Files\\INVOICE.`);
  const b = BOTS[0]; busy(b, async () => { b.hidden = false; status(b, 'Watching the INVOICE folder'); await go(b, SPOT.myFront); b.carry = true; say(b, `Got it, ${n} in the set`, 2600); await wait(1600); b.carry = false; await go(b, b.home); });
  paintBots(true); setTick(true);
}
// ==========================================================================
// 18.0.0 patch 372 (martin): invoice renaming, same as SRV Releases.
//  Rina's card Start -> scan list (saved set order: vendor A-Z, PO, invoice date) -> Confirm and start
//  -> martin scans / pastes the invoices into 12 - Tempory scan\03 - INV -> when the folder has exactly
//  the list count of new scans, the print helper renames them in order and moves them to DC Files\INVOICE
//  -> Rina's watch finds each exact name and Sami sorts it (For SRV / Report, as saved in the set).
//  Edit = small pop-up here in the office (no Invoice System window) for the invoice details.
// ==========================================================================
function startRina() { if (rinaTabs()) return openUnderReview(); // p805: no Start any more
  const list = setRows(); if (!setSaved(list)) { log('Review the set and press Save first.'); return; }
  const scan = window.ibaScanBatches?.status('inv');
  if (scan?.state === 'waiting') { openScanBatch('inv'); return; }
  if (!window.ibaScanBatches || !window.ibaSessionLock?.isPrimary()) {
    log('Invoice scans rename on the primary office PC only. <b>Rina</b> watches DC Files\\INVOICE for the exact names instead.');
    return setStart();
  }
  openScanBatch('inv');
}
function invScanLine() {
  const s = window.ibaScanBatches?.status('inv'); if (!s) return '';
  if (s.error) return `<div class="iba-off-why is-bad">${esc(s.error)}</div>`;
  if (s.state === 'waiting') return `<div class="iba-off-why">Invoice scans: <b>${s.count || 0} of ${s.expected}</b> in 03 - INV. Rina renames and moves them when the count matches.</div>`;
  if (s.state === 'complete') return `<div class="iba-off-why">${s.count} scans renamed and moved to DC Files\\INVOICE.</div>`;
  return '';
}
function openTrayEdit(k) {
  if (!tray || !isSuperNow()) return;
  const r = tray.rows.find((x) => uid(x) === k), c = tray.choice[k]; if (!r || !c) return;
  root.querySelector('.iba-off-invedit')?.remove();
  const pi = poInfo(r.po, r), dateVal = (() => { const t = Date.parse(r.invoiceDate || ''); if (!t) return ''; const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const dlg = document.createElement('dialog');
  dlg.className = 'iba-off-box iba-scan-review iba-off-invedit';
  dlg.setAttribute('aria-labelledby', 'iba-off-invedit-h');
  dlg.innerHTML = `<header><h3 id="iba-off-invedit-h">Edit · PO ${esc(r.po)} · ${esc(r.invEntryID || '')}</h3><button type="button" data-x>Close</button></header>
    <p>${esc(pi.vendor || '')}${pi.site ? ' · Site ' + esc(pi.site) : ''}. Saves straight to the invoice. It stays Under Review until Sami sends it.</p>
    <form class="iba-off-ie-grid" autocomplete="off">
      <label>Invoice no.<input name="invNumber" value="${esc(r.invNumber || '')}" required></label>
      <label>Invoice date<input name="invoiceDate" type="date" value="${esc(dateVal)}"></label>
      <label>Invoice value<input name="invValue" inputmode="decimal" value="${esc(money(r.invValue))}" required></label>
      <label class="w">Invoice name<span class="iba-off-ie-row"><input name="invName" value="${esc(c.name)}"><button type="button" data-auto title="Site-PO-InvEntryID-Vendor">Auto name</button></span></label>
      <label>Task<select name="task"><option ${c.task === 'For SRV' ? 'selected' : ''}>For SRV</option><option ${c.task === 'Report' ? 'selected' : ''}>Report</option></select></label>
      <label>Send to<select name="to">${optList(c).map((n) => `<option ${norm(n) === norm(c.to) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <label class="w">Details<input name="details" value="${esc(r.details || '')}"></label>
      <label class="w">Note<input name="note" value="${esc(r.note || '')}"></label>
      <p role="status" class="iba-scan-status w"></p>
      <div class="iba-off-actions w"><button type="button" data-x>Cancel</button><button type="submit" class="iba-off-save">Save</button></div>
    </form>`;
  root.appendChild(dlg);
  const f = dlg.querySelector('form'), st = dlg.querySelector('[role="status"]');
  dlg.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => dlg.close(); });
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelector('[data-auto]').onclick = () => { f.elements.invName.value = autoName(r); };
  f.elements.task.addEventListener('change', async () => {
    const task = f.elements.task.value; if (!c.cand[task]) { const w = await whoFor(task, r); c.cand[task] = w.list; c.candWhy[task] = w.why || ''; }
    const list = optList(Object.assign({}, c, { cands: c.cand[task], to: c.cand[task][0] || c.to }));
    f.elements.to.innerHTML = list.map((n) => `<option>${esc(n)}</option>`).join('');
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = (n) => String(f.elements[n].value || '').trim();
    const no = v('invNumber'), val = v('invValue').replace(/[,\s]/g, ''), name = nameText(v('invName'));
    if (!no) { st.textContent = 'Fill in the invoice no.'; return; }
    if (!/^-?\d+(\.\d+)?$/.test(val)) { st.textContent = `Invoice value "${v('invValue')}" is not a number. Nothing was saved.`; return; }
    if (!name) { st.textContent = 'Fill in the invoice name (or press Auto name).'; return; }
    const nn = (x) => String(x || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    const twin = rows.find((q) => String(q.po) === String(r.po) && String(q.key) !== String(r.key) && nn(q.invNumber) && nn(q.invNumber) === nn(no));
    if (twin && !confirm(`Invoice no. ${no} already exists on PO ${r.po} (${twin.status || ''}). Save anyway?`)) return;
    const btn = f.querySelector('[type="submit"]'); btn.disabled = true; st.textContent = 'Saving…';
    try {
      const db1 = invDb(); if (!db1) throw new Error('The invoice database is not ready.');
      const path = `invoice_entries/${r.po}/${r.key}`, orig = (await db1.ref(path).once('value')).val();
      if (!orig) throw new Error('This invoice no longer exists.');
      if (norm(orig.status) !== 'under review') throw new Error(`Someone moved it to ${orig.status || '?'}. Nothing was saved.`);
      const upd = { invNumber: no, invoiceDate: v('invoiceDate') || orig.invoiceDate || '', invValue: val, invName: name, details: v('details'), note: v('note'), lastUpdated: TS(), updatedAt: TS(), updatedBy: meName() };
      const changed = Object.keys(upd).filter((x) => !/^(lastUpdated|updatedAt|updatedBy)$/.test(x) && String(orig[x] ?? '') !== String(upd[x]));
      if (changed.length) {
        await db1.ref(path).update(upd);
        try { if (window.logInvoiceHistory) await window.logInvoiceHistory(r.po, r.key, 'Under Review', `Edited in IBA Office by ${meName()} (${changed.join(', ')})`); } catch (_) {}
        try { const all = G('allInvoiceData'); if (all && all[r.po] && all[r.po][r.key]) Object.assign(all[r.po][r.key], upd); window.__imInvoiceReportingDirty = true; } catch (_) {}
        Object.assign(r, upd, { lastUpdated: Date.now(), updatedAt: Date.now() });
      }
      c.name = name; if (tray) tray.pdf[k] = '';
      const task = f.elements.task.value, to = f.elements.to.value;
      if (task !== c.task) { c.task = task; c.why = 'you picked'; c.cands = c.cand[task] || c.cands; c.toWhy = c.candWhy[task] || ''; }
      if (norm(to) !== norm(c.to)) { c.to = to; c.toWhy = 'you picked'; }
      dlg.close(); paintTray(); checkSetPdfs();
      log(changed.length ? `Saved PO <b>${esc(r.po)}</b> ${esc(no)} (${esc(changed.join(', '))}). Press Save on the set to keep the task and person.` : `PO <b>${esc(r.po)}</b>: task and person updated. Press Save on the set to keep them.`);
    } catch (err) { st.textContent = err.message || 'Could not save.'; btn.disabled = false; }
  });
  dlg.showModal(); f.elements.invNumber.focus();
}
async function setStop() {
  const w = runWaiting(); w.forEach((x) => { delete SET.run[x.id]; }); await saveSet();
  log(`<b>Rina</b> stopped watching ${w.length} invoice${w.length === 1 ? '' : 's'}. They stay in Under Review on your desk.`); paintBots(true);
}
// the watch: every minute while the Office is open (and right after Start)
let setBusy = false, setNote = '';
async function setTick(now) {
  if (setBusy || !isSuperNow()) return;
  if (botAtHome('Sami')) { if (now) log('<b>Sami</b> is at home sleeping. Bring Sami back to work from the Home menu first.'); return; } // p402
  const w = runWaiting(); if (!w.length) return finishSet(); // p404: was swallowed by the p402 comment, so Sami never sorted after the INV scan
  const P = window.ibaOfficePrint; if (!P || !P.findPdf) return;
  setBusy = true; const sent = [];
  try {
    for (const x of w) {
      let f; try { f = await P.findPdf({ invName: x.name, site: x.site, po: x.po, invEntryID: x.invEntryID }); setNote = ''; }
      catch (e) { setNote = (e && e.message) || 'The print helper is not running on this PC.'; break; }
      const r = rows.find((q) => String(q.po) === String(x.po) && String(q.key) === String(x.key)) || { po: x.po, key: x.key };
      if (r.status && norm(r.status) !== 'under review') { SET.run[x.id] = Object.assign(SET.run[x.id], { state: 'changed', why: 'already ' + r.status, doneAt: Date.now() }); continue; } // p805: old watch list leftover, already moved
      if (!f.found) { if (x.pdf !== 'no') { x.pdf = 'no'; SET.run[x.id].pdf = 'no'; } continue; }
      let why = ''; try { why = await sendOne({ r, c: { task: x.task, to: x.to, name: x.name } }); } catch (e) { console.warn('Office: Sami could not send', x.po, e); why = 'could not save'; }
      SET.run[x.id] = Object.assign(SET.run[x.id], { state: why ? 'changed' : 'done', why: why || '', file: f.found, doneAt: Date.now() });
      if (!why) { sent.push(x); if (x.task === 'For SRV') rememberSrv(r, x.site, x.to); log(`<b>Rina</b> found ${esc(f.found)} · <b>Sami</b> sent PO ${esc(x.po)} ${esc(x.invNumber || '')}: ${esc(x.task)} → ${esc(x.to)}.`); }
      else log(`<b>Sami</b> did not send PO ${esc(x.po)}: ${esc(why)}.`);
    }
    if (sent.length || runWaiting().length !== w.length || w.some((x) => SET.run[x.id] && SET.run[x.id].state !== 'wait')) await saveSet();
  } finally { setBusy = false; }
  if (sent.length && running) { const b = BOTS[1], srv = sent.filter((x) => x.task === 'For SRV').length, rep = sent.length - srv;
    busy(b, async () => { status(b, 'Delivering'); b.hidden = false; await go(b, SPOT.myFront); b.carry = true; say(b, `Taking ${sent.length}`, 1800); await wait(700);
      if (srv) { await go(b, SPOT.siteDrop || [35, 12]); say(b, `${srv} For SRV delivered`, 2600); await wait(1400); }
      if (rep) { const g = people.find((q) => q.human && /\bgio/i.test(q.full || q.name || '')); await go(b, (g && g.home && tileFree(g.home[0], g.home[1])) || SPOT.accDrop || [5, 12]); say(b, `${rep} for Gio`, 2600); await wait(1400); }
      b.carry = false; status(b, b.role); await go(b, b.home); });
    loadData(true); }
  if (!runWaiting().length) finishSet(); else paintBots();
}
async function finishSet() {
  const all = runList(); if (!all.length || all.some((x) => x.state === 'wait')) return;
  const done = all.filter((x) => x.state === 'done').length;
  SET.history = [{ at: Date.now(), startedAt: SET.startedAt, n: all.length, done, items: all.map((x) => ({ po: x.po, inv: x.invNumber || '', task: x.task, to: x.to, state: x.state, why: x.why || '', at: x.doneAt || 0 })) }].concat(SET.history || []).slice(0, 30);
  SET.run = {}; SET.startedAt = 0; await saveSet();
  log(`<b>Rina</b> finished your set: ${done} of ${all.length} sorted. It is in her History.`);
  const b = BOTS[0]; if (running && !b.busy) busy(b, async () => { b.hidden = false; await go(b, SPOT.myFront); say(b, `Set done: ${done} of ${all.length} sorted`, 3600); await wait(2400); await go(b, b.home); });
  paintBots(true);
}

async function sendOne(x) {
  const db1 = invDb(); const { r, c } = x; const path = `invoice_entries/${r.po}/${r.key}`;
  if (norm(c.task) === 'for srv' && isReceptionAttention(c.to)) return 'Reception assignee blocked. Review the SRV recipient.';
  const orig = (await db1.ref(path).once('value')).val();
  if (!orig) return 'gone';
  if (norm(orig.status) !== 'under review') return 'changed to ' + (orig.status || '?') + ' by someone';
  const upd = { status: c.task, attention: c.to, releaseDate: today(), statusChangedAt: TS(), lastUpdated: TS(), updatedAt: TS(), updatedBy: meName() };
  if (c.task === 'For SRV') upd.forSrvAt = TS();
  if (/^(advance|ipc)$/.test(norm(orig.group || orig.invoiceGroup)) || /\bipc\b/i.test(String(orig.invoiceConvertedFrom || orig.convertedFromFor || ''))) { upd.urgent = true; upd.urgentBy = meName(); upd.urgentAt = Date.now(); upd.urgentWhy = 'type'; } // p660 (Irwin): Advance and IPC = Urgent
  const nm = nameText(c.name); if (nm && nm !== nameText(orig.invName)) upd.invName = nm;
  if (window.ibaApprovals && window.ibaApprovals.prepareStatusSave) { try { await window.ibaApprovals.prepareStatusSave(r.po, r.key, orig, upd, c.task); } catch (_) {} }
  await db1.ref(path).update(upd);
  try { const f = G('updateInvoiceTaskLookup'); if (typeof f === 'function') await f(r.po, r.key, Object.assign({}, orig, upd), String(orig.attention || '').trim()); } catch (_) {}
  try { if (window.logInvoiceHistory) await window.logInvoiceHistory(r.po, r.key, c.task, `Sorted in IBA Office by ${meName()} · Sami sent it to ${c.to}`); } catch (_) {}
  try { const all = G('allInvoiceData'); if (all && all[r.po] && all[r.po][r.key]) Object.assign(all[r.po][r.key], upd); window.__imInvoiceReportingDirty = true; } catch (_) {}
  return '';
}
// ==========================================================================
// patch 139 (martin): "I'm in" button = Lunch / Toilet / Meeting / Out of office / Back.
// Your avatar walks there, your chair shows "At lunch · 12:40". Saved in system_settings/office_away/{yourKey}
// (its own node: the chat's presence/{key} is rewritten on every sign-in/reconnect). Older than 12 h = ignored.
// ==========================================================================
const AWAY_ROOT = 'system_settings/office_away'; // same branch as the office setup (already allowed by the rules)
const AWAY = {
  lunch: { label: 'At lunch', btn: 'Lunch', spots: () => SPOT.pantry },
  toilet: { label: 'In the toilet', btn: 'Toilet', spots: () => SPOT.wc, hide: true },
  meeting: { label: 'In a meeting', btn: 'Meeting', spots: () => MEET_SEATS.map(([x, y]) => [x, y]) },
  out: { label: 'Out of office', btn: 'Out of office', spots: () => [[DOOR[0], DOOR[1]]], hide: true },
  room: { label: 'Away', btn: '', spots: () => [] }, // p157: right-click "Go here" (any room / the hall)
};
let awayAll = {}, myAway = null;
function hhmm(t) { return ampm(t); }
function awayText(a) { const k = AWAY[a.what]; let l = k ? k.label : 'Away'; if (a.what === 'room') { const r = ROOMS.find((q) => q.id === a.room); l = !r || r.id === 'plaza' ? 'In the hall' : 'In ' + (r.id === 'break' ? 'the Lounge' : roomName(r)); } return l + ' · ' + hhmm(a.since); }
function awayOf(p) { const a = awayAll[String(p.key)] || null; if (!a || !AWAY[a.what]) return null; const t = Number(a.since) || 0; if (t && Date.now() - t > 12 * 3600e3) return null; return a; }
function placeAway(p, a, walk) {
  const was = p.away; p.away = a || null; p.awayLabel = a ? awayText(a) : '';
  if (p.inside === false) { p.hidden = true; if (a && AWAY[a.what]) { const all = AWAY[a.what].spots(); p.awaySpot = all[0]; } return; }
  if (!a) { if (was) { p.hidden = false; if (walk) go(p, p.home); else { p.x = p.home[0]; p.y = p.home[1]; p.path = []; } } return; }
  const k = AWAY[a.what], all = (a.x != null && a.y != null) ? [[+a.x, +a.y]] : k.spots(); if (!all.length) return;
  const taken = (q) => staff.some((o) => o !== p && o.away && o.awaySpot && o.awaySpot[0] === q[0] && o.awaySpot[1] === q[1]) || BOTS.some((b) => Math.round(b.x) === q[0] && Math.round(b.y) === q[1]);
  const to = k.hide ? all[0] : (all.find((q) => !taken(q)) || all[hash(p.key || p.name) % all.length]); p.awaySpot = to;
  if (walk) { p.hidden = false; go(p, to).then(() => { if (p.away === a && k.hide) p.hidden = true; }); }
  else { p.x = to[0]; p.y = to[1]; p.path = []; p.hidden = !!k.hide; }
}
function applyAway() {
  staff.forEach((p) => { const a = awayOf(p); const same = (a && p.away && a.what === p.away.what && a.since === p.away.since) || (!a && !p.away);
    if (same) return; if (p.me) { myAway = a; paintAwayBtn(); }
    if (!p.me || !p.away) placeAway(p, a, false);
    if (!p.me && a && p.hidden === false && AWAY[a.what].hide) p.hidden = true; });
}
function paintAwayBtn() { Q('.iba-off-away')?.classList.toggle('is-away', !!myAway); }
function openAway() {
  popTitle(myAway ? awayText(myAway) : "You're in the office");
  Q('.iba-off-pop p').textContent = 'Pick where you are going. Your avatar walks there and your chair shows it, so everyone looking at the office knows you are away.';
  Q('.iba-off-popb').innerHTML = `<div class="iba-off-awaybtns">${Object.keys(AWAY).filter((k) => AWAY[k].btn).map((k) => `<button type="button" data-away="${k}" class="${myAway && myAway.what === k ? 'on' : ''}">${AWAY[k].btn}</button>`).join('')}<button type="button" data-away="" class="iba-off-back">Back at my desk</button></div>`;
  Q('.iba-off-pop').hidden = false;
}
async function setAway(what, extra) {
  const me = staff.find((p) => p.me), u = meUser() || {}, key = String(u.key || (me && me.key) || '');
  const a = what ? Object.assign({ what, since: Date.now(), name: meName() }, extra || {}) : null;
  myAway = a; paintAwayBtn(); hidePop();
  if (me) placeAway(me, a, true);
  if (!a) { try { if (window.ibaOfficeReal?.api?.()?.backToDesk?.()) setTimeout(() => window.dispatchEvent(new Event('iba-office-focus-me')), 300); } catch (_) {} } // p537: from the house / anywhere back to your desk
  if (key) { awayAll[key] = a; const d = mainDb(); if (d) { try { if (a) await d.ref(AWAY_ROOT + '/' + key).set(Object.assign({ what, since: TS(), name: meName() }, extra || {})); else await d.ref(AWAY_ROOT + '/' + key).remove(); } catch (e) { console.warn('Office: away not saved', e); log('Could not save where you are. Check the connection.'); } } }
  log(a ? `You: <b>${esc(awayText(a).replace(/ · .*$/, ''))}</b>.` : 'You are back at your desk.');
  if (!a) { const r = BOTS[0]; const n = (byStatus['Under Review'] || []).length; if (n) setTimeout(() => say(r, `Welcome back! ${n} on your desk`, 3200), 1200); }
}
Q('.iba-off-pop').addEventListener('click', (e) => { const b = e.target.closest('[data-away]'); if (b) setAway(b.dataset.away || null); });

// ==========================================================================
// patch 140 (martin): Ready to Print. The logic lives in js/iba-office-print.js
// (loaded with the office); here only the glue: the printer opens it, Rafi walks.
// ==========================================================================
function rtpCtx() {
  return {
    body: Q('.iba-off-popb'), title: (t) => { popTitle(t); }, note: (t) => { Q('.iba-off-pop p').textContent = t; },
    show: () => { Q('.iba-off-pop').hidden = false; }, log, poInfo, refreshSum: paintSum,
    basket: () => openCab(CABS.find((q) => q.printer)),
    botSay: (n, t) => { const b = BOTS.find((q) => q.name === n); if (running && b && !b.busy) busy(b, async () => { b.hidden = false; await go(b, SPOT.myFront); say(b, t, 3200); await wait(2600); await go(b, b.home); }); },
    botWalk: (n, t) => { const b = BOTS.find((q) => q.name === n); if (running && b && !b.busy) busy(b, async () => { status(b, 'Printing'); b.hidden = false; b.paper = true; await go(b, SPOT.myFront); say(b, t, 3000); await wait(2200); b.paper = false; status(b, b.role); await go(b, b.home); }); },
  };
}
function rtpScan(list, n) { try { if (window.ibaOfficePrint) window.ibaOfficePrint.scan(list, rtpCtx()).then(paintSum, () => {}); else if ((n || 0) < 20) setTimeout(() => rtpScan(rows, (n || 0) + 1), 1000); } catch (e) { console.warn('Office: ready to print scan', e); } }
function openRtp() {
  if (!window.ibaOfficePrint) { log('Ready to Print is still loading. Try again in a moment.'); return; }
  window.ibaOfficePrint.open(rtpCtx());
}

// ==========================================================================
// 18.0.0 patch 157 (martin): side panel "Bot tasks" (was "In the cabinets").
// Strip of the 4 bots, the picked bot's card (LIVE status, Call to my desk, Collect now ...),
// "Needs your answer (N)" from every bot, Rina's set progress, each bot's own work.
// Tab "IRWIN · my prints" = print History with Reset (also opens when you click your own avatar).
// ==========================================================================
let btTab = 'tasks', btSel = 'rina', btHtml = '', btLastTab = '', btLater = 0;
const BOTC = { Rina: '#3FD1C1', Sami: '#E3C98A', Rafi: '#5AA9FF', Ana: '#FF7EB6' };
const BOTROLE = { Rina: 'Reception · collects new entries into Under Review', Sami: 'Sorting · For SRV to the site person, Report to Gio', Rafi: 'Printing · approved ESNs on A4 Color', Ana: 'Accounts · finds any invoice' };
function qatarDay() { try { const w = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Qatar', weekday: 'short' }).format(new Date()); return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(w); } catch (_) { return new Date().getDay(); } }
// p286 (martin, Sat 05-Dec: "it should have been collected today"): the office works Saturday to Thursday, so Rina
// collects every day except Friday at 4:00-4:30 PM (Qatar). Before, Saturday was skipped (Sun-Thu only).
function rinaStart(day) { return day >= 0 && day !== 5 ? 16 * 60 : -1; }
function rinaMorning() { const m = qatarMin(); return rinaStart(qatarDay()) >= 0 && m >= 8 * 60 && m < 9 * 60; }
// p286: missed 4 PM run (office not open then): from 4:30 PM to midnight she still collects today's entries made
// before 4:30 PM, so they are on the desk the same day (later entries wait for tomorrow's run / morning catch-up)
function rinaLate() { const s = rinaStart(qatarDay()), m = qatarMin(); return s >= 0 && m >= s + 30 && m < 18 * 60; } // p393: catch-up stops at 6:00 PM (no automation after office hours)
function rinaWindow() { const s = rinaStart(qatarDay()), m = qatarMin(); return rinaMorning() || rinaLate() || (s >= 0 && m >= s && m < s + 30); }
function nextCollect() {
  if (rinaMorning()) return 'now, collecting earlier New Entry records until 9:00 AM';
  if (rinaLate()) return 'now, catching up today\'s entries made before 4:30 PM (missed 4 PM run)';
  if (rinaStart(qatarDay()) >= 0 && qatarMin() < 8 * 60) return 'today 8:00 AM (catch-up)';
  const d = qatarDay(), m = qatarMin(), names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  for (let i = 0; i < 8; i++) { const day = (d + i) % 7, s = rinaStart(day); if (s < 0) continue; if (i === 0 && m >= s + 30) continue; const t = (s / 60 % 12 || 12) + ':00 PM';
    return i === 0 ? (m >= s ? 'now, until ' + (s / 60 % 12 || 12) + ':30 PM' : 'today ' + t) : (i === 1 ? 'tomorrow ' : names[day] + ' ') + '8:00 AM (catch-up)'; }
  return '';
}
const botFace = (c) => `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="6" width="14" height="12" rx="3" fill="${c}"/><rect x="7.5" y="9" width="3" height="3" fill="#0E1117"/><rect x="13.5" y="9" width="3" height="3" fill="#0E1117"/><rect x="9" y="14.5" width="6" height="1.6" fill="#0E1117"/><rect x="11" y="2.5" width="2" height="3.5" fill="${c}"/><circle cx="12" cy="2.5" r="1.6" fill="#F3C45B"/><rect x="3" y="10" width="2" height="4" fill="${c}"/><rect x="19" y="10" width="2" height="4" fill="${c}"/></svg>`;
// 18.0.0 patch 159 (martin): the real 3D face of each bot and of you in the panel (letters until the 3D is ready)
function faceUrl(name) {
  try {
    if (name === '@me' && root.classList.contains('iba-real')) return window.ibaOfficeReal?.profilePortrait() || '';
    return window.ibaOffice3DPortrait?.(name) || '';
  } catch (_) { return ''; }
}
function av(name, c, letter) { const u = faceUrl(name); return `<span class="iba-off-av${u ? ' has-face' : ''}" style="background:${c}">${u ? `<img src="${u}" alt="">` : esc(letter || String(name || '?')[0])}</span>`; }
// p485 (martin, agreed sample): bots always show the robot face on a glow of their colour, never a letter
const ROBOT_SVG = '<svg viewBox="0 0 48 48"><rect x="22.5" y="2" width="3" height="7" rx="1.5" fill="#fff"/><circle cx="24" cy="3" r="3" fill="#fff"/><rect x="8" y="10" width="32" height="28" rx="11" fill="#f4f7ff"/><rect x="12" y="15" width="24" height="15" rx="7" fill="#0f1535"/><circle cx="19" cy="22.5" r="3.2" fill="#7ef0ff"/><circle cx="29" cy="22.5" r="3.2" fill="#7ef0ff"/><path d="M19 34h10" stroke="#9aa6d6" stroke-width="2.5" stroke-linecap="round"/><rect x="4" y="19" width="4" height="9" rx="2" fill="#dfe5fb"/><rect x="40" y="19" width="4" height="9" rx="2" fill="#dfe5fb"/></svg>';
function botAv(name, c) { return `<span class="iba-off-av iba-off-robot" style="--c:${c}">${ROBOT_SVG}</span>`; }
function meHead() {
  const m = staff.find((p) => p.me); if (!m) return '';
  const u = faceUrl('@me'), a = awayOf(m), r = ROOMS.find((q) => q.id === m.room);
  const where = (officeClosed() && isSuperNow() ? 'Overtime · ' : '') +
    (a ? awayText(a) : m.inside === false ? 'Not in yet' : 'At your desk' + (r ? ' · ' + roomName(r) : ''));
  return `<div class="iba-off-me"><button type="button" class="iba-off-port" data-bt="look" title="Change your character" aria-label="Change your character">${u ? `<img src="${u}" alt="">` : '<b>' + esc(String(m.name || 'I')[0]) + '</b>'}</button>
    <div><h4>${esc(m.full || m.name || 'You')}</h4><span class="iba-off-live"><i></i>${esc(where)}</span>
    </div></div>`;
}
function prints() { try { return window.ibaOfficePrint && window.ibaOfficePrint.list ? window.ibaOfficePrint.list() : []; } catch (_) { return []; } }
function btStatus(name) {
  const ur = setRows().length, w = runWaiting().length, b = BOTS.find((q) => q.name === name) || {};
  const invScan = name === 'Rina' ? window.ibaScanBatches?.status('inv') : null;
  if (!rinaTabs() && invScan?.error) return 'Invoice scans need your attention';
  if (!rinaTabs() && invScan?.state === 'waiting') return `Invoice scans · ${invScan.count || 0} of ${invScan.expected} in 03 - INV`;
  if (name === 'Rina') return collecting ? 'Collecting from Reception' : ur ? 'Waiting for your go' : 'All clear';
  if (name === 'Sami') {
    const srv = window.ibaScanBatches?.status('srv');
    if (srv?.error) return 'SRV Releases needs your attention';
    if (srv?.state === 'waiting') return `SRV Releases · ${srv.count || 0} of ${srv.expected} scanned`;
    if (b.busy) return b.status || 'Delivering';
    return accountsWaitingRows().length ? 'SRV Releases ready for review' : 'Idle · ready to sort';
  }
  if (name === 'Rafi') { const p = prints().filter((x) => x.state === 'printing' || x.state === 'staged' || x.state === 'error'); return p.some((x) => x.state === 'printing') ? 'Printing now' : p.length ? `${p.length} in Ready to Print` : 'Idle'; }
  return b.busy ? (b.status || 'Searching') : 'Ready';
}
let rafiSummaryRows = null, rafiSummaryNames = [], rafiSummaryLater = '';
function waitingSummaryCount() {
  if (rafiSummaryRows === rows) return rafiSummaryNames.length;
  const groups = new Map();
  for (const row of rows) {
    const note = norm(window.ibaSumNoteOf?.(row) || '');
    if (!note) continue;
    const eligible = /^(for summary|ceo approval)$/.test(norm(row.status));
    groups.set(note, (groups.get(note) ?? true) && eligible);
  }
  rafiSummaryRows = rows;
  rafiSummaryNames = [...groups].filter(([, eligible]) => eligible).map(([name]) => name).sort();
  return rafiSummaryNames.length;
}
// p744 (martin clicked Later by mistake: the panel repainted under his mouse): while the pointer is over the side panel,
// a repaint that you did not start (no click in the panel in the last 2 s) waits until the pointer leaves the panel.
let sideClickAt = 0, sidePending = false;
function paintBots(force) {
  if (GUEST) return paintMyWork(force); // p172
  const box = Q('.iba-off-bt-body'); if (!box) return;
  const side = Q('.iba-off-side');
  if (side && btHtml && box.firstElementChild && Date.now() - sideClickAt > 2000 && side.matches(':hover')) { sidePending = true; return; }
  sidePending = false;
  const a = document.activeElement; if (!force && a && box.contains(a) && (a.tagName === 'INPUT' || a.tagName === 'SELECT')) return; // never repaint under your typing (p744: or an open status list)
  const profile = Q('.iba-off-profile-slot');
  const identity = meHead();
  if (profile._ibaIdentity !== identity) {
    profile._ibaIdentity = identity;
    profile.innerHTML = identity;
  }
  Q('.iba-off-bt-tabs').querySelectorAll('[data-bt-tab]').forEach((button) => {
    const selected = button.dataset.btTab === btTab;
    button.classList.toggle('on', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  const html = btTab === 'me' ? meHtml() : btTab === 'bots' ? botsHtml() : botReviewHtml();
  if (html !== btHtml || !box.firstElementChild) {
    const focused = box.contains(a) && a?.matches('button') ? Array.from(box.querySelectorAll('button')).indexOf(a) : -1;
    btHtml = html;
    pipeKeepDirty(box); // p744: typed-but-unsaved board rows survive a repaint
    box.innerHTML = html;
    pipeFill();
    if (focused >= 0 && btLastTab === btTab) box.querySelectorAll('button')[focused]?.focus({ preventScroll: true });
  }
  btLastTab = btTab;
  root.classList.toggle('iba-pipe-wide', pipeWide && btTab === 'tasks' && !GUEST); // p744
}
window.ibaOfficeRefreshProfile = () => { if (!root.hidden) paintBots(true); };
function meHtml() {
  const P = window.ibaOfficePrint; if (!P || !P.list) return '<div class="iba-off-empty">Ready to Print is still loading.</div>';
  const done = prints().filter((x) => x.state === 'printed' || x.state === 'skipped').sort((a, b) => (b.printedAt || b.skippedAt || 0) - (a.printedAt || a.skippedAt || 0)).slice(0, 25);
  const when = (t) => { if (!t) return ''; const d = new Date(Number(t)); const same = new Date().toDateString() === d.toDateString(); return (same ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ') + ampm(t); };
  return `<div class="iba-off-card"><div class="iba-off-bh">${av('@me', '#E3C98A', 'I')}<span class="iba-off-nm"><b>IRWIN</b><small>Your print history · Reset sends it back to Rafi</small></span><button type="button" class="iba-off-sm" data-bt="desk">My desk</button></div>
    <div class="iba-off-btrows">${done.map((x) => `<div class="iba-off-btrow"><div class="l"><b>PO ${esc(x.po)}</b> · ${esc(x.esn || '')}<small>${esc(x.vendor || '')} · ${x.state === 'printed' ? (x.noPaper ? 'ESN in the PDF, no paper ' : 'printed ') + esc(when(x.printedAt)) : 'skipped ' + esc(when(x.skippedAt))}</small></div><button type="button" class="iba-off-sm" data-bt-reset="${esc(x.id)}" title="Forget this print: Rafi picks it up again and prints it by himself">Reset</button></div>`).join('')}</div>
    ${done.length ? '' : '<div class="iba-off-empty">Nothing printed yet.</div>'}<div class="iba-off-btsub"><span>Reset = Rafi picks it up again and prints by himself (8:30 AM - 6:00 PM).</span><button type="button" class="iba-off-sm" data-bt="rtp">Ready to Print</button></div></div>`;
}
// ===========================================================================================
// 18.0.0 patch 742 (martin): ONE source window. The Tasks tab is the Pipeline: 8 stages from Reception to
// With Accounts. Each stage = count of invoices (from the office copy `rows`, no new Firebase reads), its
// state (Waiting for you / Running / Scheduled / Open anytime), the bots' asks for that stage, the job
// buttons that used to sit on the bot cards, "Edit invoices" (status, invoice no., attention, note saved
// in place with history) and, under the stages, every Reports bot report. Replaces Needs your answer.
// ===========================================================================================
const PIPE = [
  { n: 'Reception', bots: ['Rina'], st: ['new entry', 'under review'], when: 'Sat to Thu, 8:00 AM and 4:00 PM', jobs: [['collect', 'Collect now'], ['set', 'Review the set']] },
  { n: 'Sorting', bots: ['Rina', 'Sami'], st: ['for srv', 'report'], when: 'when INV scans arrive', jobs: [] }, // p805: Send in Rina's list moves the invoice; no scan list / PDF watch,
  { n: 'Delivery note', bots: ['Ana'], st: ['approved', 'dna'], when: 'when DN scans arrive', jobs: [['@dna', 'Scan folders']] },
  { n: 'Approval', bots: ['Rafi'], st: ['for approval', 'coo approval'], when: 'ESN prints 8:30 AM to 6:00 PM', jobs: [['rtp', 'Ready to Print']] },
  { n: 'Receipts', bots: ['Sami', 'Rafi'], st: ['srv done', 'in process'], when: 'when you open it', jobs: [['review-srv-done', 'SRV Done receipts'], ['review-in-process', 'In Process to CEO'], ['invoice-tasks', 'My invoice tasks']] },
  { n: 'CEO set', bots: ['Rafi'], st: ['for summary', 'ceo approval'], when: '', jobs: [['rafi-close', 'Summary set'], ['rafi-summary', 'Summary notes to print'], ['ceo-list', 'CEO list'], ['@coo', 'COO approved · print']] }, // p791 (martin): print page 1 of every COO approved invoice
  { n: 'SRV release', bots: ['Sami'], st: ['for accounts'], when: 'when SRV scans arrive', jobs: [['review-accounts-scans', 'SRV Releases'], ['sami-pull', 'PO Pull Out'], ['sami-sweep', 'Check open POs'], ['sami-print', 'Print pull-out']] },
  { n: 'With Accounts', bots: ['Accounts'], st: ['with accounts'], when: 'Accounts marks Paid', jobs: [['payments', 'Payments']] },
  // p750 (martin: stage 4 = only invoices still waiting for approval): rejected and on-hold invoices park here. p751: Approved = waiting for its DN scan (Ana moves it to COO Approval / CEO Approval), so it sits in stage 3
  { n: 'On hold', bots: ['You'], st: ['on hold', 'rejected'], when: 'when you open it', jobs: [] },
];
const PIPE_ACC = 7; // With Accounts: Accounts' own step, no edits
const PIPE_REPORTS = [['PO statement of account', 'po statement'], ['PO report', 'purchase order'], ['PO status', 'po status'], ['Committed cost', 'committed cost report'], ['PO balance', 'po balance'], ['Material', 'material list'], ['Vehicle costs', 'vehicle costs report']];
const PIPE_EDIT_ST = ['Under Review', 'For SRV', 'Report', 'On Hold', 'COO Approval', 'For Approval', 'Approved', 'SRV Done', 'In Process', 'For Summary', 'CEO Approval'];
let pipeOpen = -1;
// p744 (martin: "that panel is okay but at least an option full view board"): Full view = the same Pipeline as a wide board
let pipeWide = (() => { try { return localStorage.getItem('iba-pipe-wide-v1') === '1'; } catch (_) { return false; } })();
let pipeQ = '', pipeDirty = {}, pipeMsg = {};
const pipeStageOf = (st) => PIPE.findIndex((x) => x.st.includes(norm(st)));
const pipeRows = (i) => rows.filter((r) => pipeStageOf(r.status) === i);
function pipeAskStage(q) { const h = q.btns || '';
  if (/data-bt="set"|data-bt-addpo|data-bt-recheck/.test(h)) return 0;
  if (/data-bt="inv-scans"/.test(h)) return 1;
  if (/data-ana-dna/.test(h)) return 2;
  if (/data-bt="rtp"|data-bt-skip/.test(h)) return 3;
  if (/review-srv-done|review-in-process/.test(h)) return 4;
  if (/rafi-close|rafi-summary/.test(h)) return 5;
  if (/review-accounts-scans|sami-pull/.test(h)) return 6;
  return 0; }
function pipeRunning(i) {
  if (i === 1) return ''; // p805: no PDF watch list
  if (i === 3) { const n = prints().filter((x) => x.state === 'staged' || x.state === 'printing').length; return n ? `${n} to print` : ''; }
  if (i === 6) return window.ibaScanBatches?.status('srv')?.state === 'waiting' ? 'scanning' : '';
  if (i === 0 && collecting) return 'collecting';
  return ''; }
function pipeHtml(asks, tile) {
  const by = PIPE.map(() => []); asks.forEach((q) => by[pipeAskStage(q)].push(q));
  if (pipeOpen === -1) { pipeOpen = by.findIndex((x) => x.length); if (pipeOpen < 0) pipeOpen = 0; }
  const due = sumCloseDue();
  const stages = PIPE.map((st, i) => {
    const n = pipeRows(i).length, run = pipeRunning(i), wait = by[i].length;
    const sched = st.when || ('next set ' + sumcLabel(due.next || due.today));
    const [lab, cls] = wait ? [`Waiting for you · ${wait}`, 'w'] : run ? [`Running · ${run}`, 'r'] : /when you open|Accounts marks/.test(sched) ? ['Open anytime', 'o'] : ['Scheduled', 's'];
    const jobs = st.jobs.map(([a, l]) => a === '@coo' ? (window.ibaCooPrint ? `<button type="button" class="iba-off-sm" data-bt="coo-print">${esc(l)}${window.ibaCooPrint.count(rows) ? ' (' + window.ibaCooPrint.count(rows) + ')' : ''}</button>` : '') : a === '@dna' ? (window.ibaDna ? `<button type="button" class="iba-off-sm" data-ana-dna>${esc(l)}</button>` : '') : `<button type="button" class="iba-off-sm" data-bt="${a}">${esc(l)}</button>`).join('');
    return `<details class="iba-pipe-st" data-pipe-i="${i}" ${i === pipeOpen ? 'open' : ''}><summary><span class="n">${i + 1}</span><span class="t"><b>${esc(st.n)}</b><small>${esc(st.bots.join(', '))} · ${esc(sched)}</small></span><span class="c">${n}</span><span class="iba-pipe-pill is-${cls}">${esc(lab)}</span></summary>
      <div class="iba-pipe-body">${by[i].map(tile).join('')}<div class="iba-pipe-jobs">${jobs}${i !== PIPE_ACC ? `<button type="button" class="iba-off-sm is-go" data-pipe-edit="${i}" ${n ? '' : 'disabled'}>Edit invoices (${n})</button>` : ''}</div></div></details>`;
  }).join('');
  const reps = window.ibaReportsBot?.allowed?.() ? `<section class="iba-pipe-reps"><h3>Reports</h3><div class="iba-pipe-jobs">${PIPE_REPORTS.map(([l, q]) => `<button type="button" class="iba-off-sm" data-pipe-rep="${esc(q)}">${esc(l)}</button>`).join('')}</div></section>` : '';
  if (pipeWide) return pipeBoardHtml(asks, tile, by, due);
  return `<section class="iba-off-attention iba-pipe"><h3 class="iba-pipe-h">Pipeline · <span>${asks.length}</span> waiting for you<button type="button" class="iba-off-sm" data-pipe-wide="1" title="Open the Pipeline as a wide board"><i class="fa-solid fa-expand" aria-hidden="true"></i> Full view</button></h3>${stages}</section>${reps}`;
}
// p744: the wide board = 8 stage cards in a row, Reports, then the picked stage (asks, jobs, its invoices editable in place) beside Today's log
function pipeStageState(i, st, wait, run, due) {
  const sched = st.when || ('next set ' + sumcLabel(due.next || due.today));
  const [lab, cls] = wait ? [`Waiting for you · ${wait}`, 'w'] : run ? [`Running · ${run}`, 'r'] : /when you open|Accounts marks/.test(sched) ? ['Open anytime', 'o'] : ['Scheduled', 's'];
  return { sched, lab, cls }; }
function pipeBoardHtml(asks, tile, by, due) {
  const pick = pipeOpen >= 0 ? pipeOpen : Math.max(0, by.findIndex((x) => x.length));
  const cards = PIPE.map((st, i) => { const n = pipeRows(i).length, run = pipeRunning(i), wait = by[i].length, S = pipeStageState(i, st, wait, run, due);
    return `<button type="button" class="iba-pipe-card${i === pick ? ' on' : ''}" data-pipe-pick="${i}" aria-pressed="${i === pick}"><small>Stage ${i + 1}</small><b>${esc(st.n)}</b><span class="bt"><i style="background:${BOTC[st.bots[0]] || '#8892A0'}"></i>${esc(st.bots.join(', '))}</span><strong>${n}</strong><span class="iba-pipe-pill is-${S.cls}">${esc(S.lab)}</span></button>`; }).join('');
  const reps = window.ibaReportsBot?.allowed?.() ? `<div class="iba-pipe-reprow"><b>Reports</b>${PIPE_REPORTS.map(([l, q]) => `<button type="button" class="iba-off-sm" data-pipe-rep="${esc(q)}">${esc(l)}</button>`).join('')}</div>` : '';
  const st = PIPE[pick], n = pipeRows(pick).length, S = pipeStageState(pick, st, by[pick].length, pipeRunning(pick), due);
  const jobs = st.jobs.map(([a, l]) => a === '@coo' ? (window.ibaCooPrint ? `<button type="button" class="iba-off-sm" data-bt="coo-print">${esc(l)}${window.ibaCooPrint.count(rows) ? ' (' + window.ibaCooPrint.count(rows) + ')' : ''}</button>` : '') : a === '@dna' ? (window.ibaDna ? `<button type="button" class="iba-off-sm" data-ana-dna>${esc(l)}</button>` : '') : `<button type="button" class="iba-off-sm" data-bt="${a}">${esc(l)}</button>`).join('');
  const edit = pick !== PIPE_ACC && isSuperNow() && !GUEST;
  return `<section class="iba-pipe-board"><header class="iba-pipe-bh"><h3>Pipeline · <span>${asks.length}</span> waiting for you</h3><button type="button" class="iba-off-sm" data-pipe-wide="0" title="Back to the list"><i class="fa-solid fa-compress" aria-hidden="true"></i> List view</button></header>
    <div class="iba-pipe-cards">${cards}</div>${reps}
    <div class="iba-pipe-main"><section class="iba-pipe-detail"><header><h3>Stage ${pick + 1} · ${esc(st.n)}</h3><small>${esc(st.bots.join(', '))} · ${esc(S.sched)}</small></header>
      ${by[pick].map(tile).join('')}<div class="iba-pipe-jobs">${jobs}</div>
      ${pick !== PIPE_ACC ? `<h4>Invoices in this stage · ${n}</h4>${edit ? `<input type="search" class="iba-pipe-q" data-pipe-q value="${esc(pipeQ)}" placeholder="Search PO, vendor, invoice no. or attention" aria-label="Search invoices in this stage"><datalist id="iba-pipe-att-b">${pipeAttNames().map((x) => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}<div class="iba-pipe-rows" data-pipe-rows="${pick}"></div>` : '<p class="iba-off-empty">With Accounts: Accounts marks Paid in Payments.</p>'}
    </section><aside class="iba-pipe-log"><h3>Today's log</h3><ul data-pipe-log></ul></aside></div></section>`;
}
function pipeRowForm(r, att) { const k = uid(r);
  return `<form class="iba-pipe-row" data-k="${esc(k)}" autocomplete="off"><div class="l"><b>PO ${esc(r.po)}</b><small>${esc(poInfo(r.po, r).vendor || '')}</small><small>QAR ${esc(money(r.invValue))}</small></div>
    <label>Status<select name="status">${(PIPE_EDIT_ST.some((x) => norm(x) === norm(r.status)) ? PIPE_EDIT_ST : [r.status].concat(PIPE_EDIT_ST)).map((x) => `<option ${norm(x) === norm(r.status) ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
    <label>Invoice no.<input name="invNumber" value="${esc(r.invNumber || '')}"></label>
    <label>Attention<input name="attention" list="${att}" value="${esc(r.attention || '')}"></label>
    <label>Note<input name="note" value="${esc(r.note || '')}"></label>
    <button type="submit" class="iba-off-sm is-go" disabled>Save</button><p role="status" class="s"></p></form>`; }
// p750 (martin: sort the list, one group per status, not mixed): rows grouped in the stage's status order, PO order inside
function pipeGrouped(i, list, one) {
  const order = PIPE[i].st, groups = order.map(() => []);
  list.forEach((r) => { const g = order.indexOf(norm(r.status)); groups[g < 0 ? 0 : g].push(r); });
  return groups.map((g) => g.sort((a, b) => String(a.po).localeCompare(String(b.po), undefined, { numeric: true }))).filter((g) => g.length)
    .map((g) => `<h5 class="iba-pipe-grp">${esc(g[0].status || '')} · ${g.length}</h5>` + g.map(one).join('')).join('');
}
function pipeFilter(i, q) { return pipeRows(i).filter((r) => !q || [r.po, r.invNumber, r.attention, poInfo(r.po, r).vendor, r.note].some((v) => norm(v).includes(q))); }
const PIPE_F = ['status', 'invNumber', 'attention', 'note'];
function pipeKeepDirty(box) { box.querySelectorAll('.iba-pipe-board .iba-pipe-row').forEach((f) => { if (!f.querySelector('button[type="submit"]').disabled) pipeDirty[f.dataset.k] = Object.fromEntries(PIPE_F.map((n) => [n, f.elements[n].value])); }); }
function pipeFillLog() { const ul = Q('.iba-off-bt-body [data-pipe-log]'); if (!ul) return; // p744: the board log copies the office feed without repainting the panel
  const li = [...(Q('.iba-off-feed')?.children || [])].slice(0, 12).map((x) => `<li>${x.innerHTML}</li>`).join(''); ul.innerHTML = li || '<li><span>Nothing yet.</span></li>'; }
function pipeFill() {
  pipeFillLog();
  const list = Q('.iba-off-bt-body [data-pipe-rows]'); if (!list) return;
  const i = +list.dataset.pipeRows;
  if (!isSuperNow() || GUEST) { const all = pipeRows(i); list.innerHTML = all.length ? pipeGrouped(i, all.slice(0, 40), (r) => `<div class="iba-pipe-row is-ro"><div class="l"><b>PO ${esc(r.po)}</b><small>${esc(poInfo(r.po, r).vendor || '')}</small></div><span>${esc(r.status || '')}</span><span>${esc(r.invNumber || '')}</span><span>${esc(r.attention || '')}</span></div>`) : '<p class="iba-off-empty">No invoices here.</p>'; return; }
  const all = pipeFilter(i, pipeQ), shown = all.slice(0, 60);
  list.innerHTML = (shown.length ? pipeGrouped(i, shown, (r) => pipeRowForm(r, 'iba-pipe-att-b')) : '<p class="iba-off-empty">No invoices here.</p>') + (all.length > shown.length ? `<p class="iba-off-empty">Showing 60 of ${all.length}. Search to narrow.</p>` : '');
  list.querySelectorAll('.iba-pipe-row').forEach((f) => { const d = pipeDirty[f.dataset.k]; if (d) { PIPE_F.forEach((n) => { f.elements[n].value = d[n]; }); f.querySelector('button[type="submit"]').disabled = false; }
    const m = pipeMsg[f.dataset.k]; if (m) f.querySelector('.s').textContent = m; });
}
async function pipeSubmitRow(f) {
  const k = f.dataset.k, r = rows.find((x) => uid(x) === k), out = f.querySelector('.s'), b = f.querySelector('button[type="submit"]');
  if (!r) { out.textContent = 'This invoice is no longer in the office list.'; return null; }
  const v = (n) => String(f.elements[n].value || '').trim();
  b.disabled = true; out.textContent = 'Saving…';
  try { const msg = await pipeSave(r, { status: v('status'), invNumber: v('invNumber'), attention: v('attention'), note: v('note') });
    out.textContent = msg; log(msg); return r;
  } catch (err) { out.textContent = err.message || String(err); b.disabled = false; return null; }
}
function pipeAttNames() { const s = new Set(); rows.forEach((r) => { if (r.attention) s.add(String(r.attention)); }); return [...s].sort((a, b) => a.localeCompare(b)); }
function openPipeEdit(i) {
  if (!isSuperNow() || GUEST) return;
  root.querySelector('.iba-pipe-edit')?.remove();
  const st = PIPE[i]; let q = '';
  const dlg = document.createElement('dialog');
  dlg.className = 'iba-off-box iba-scan-review iba-pipe-edit';
  dlg.setAttribute('aria-labelledby', 'iba-pipe-edit-h');
  dlg.innerHTML = `<header><h3 id="iba-pipe-edit-h">${i + 1} · ${esc(st.n)} · edit invoices</h3><button type="button" data-x>Close</button></header>
    <p>Change status, invoice no., attention or note and press Save on that row. Same saved record as Invoice Entry, with a history line. For Accounts, With Accounts and Paid keep their own steps (SRV Releases, Accounts).</p>
    <input type="search" class="iba-pipe-q" placeholder="Search PO, vendor, invoice no. or attention" aria-label="Search">
    <datalist id="iba-pipe-att">${pipeAttNames().map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
    <div class="iba-pipe-rows"></div>`;
  root.appendChild(dlg);
  const list = dlg.querySelector('.iba-pipe-rows');
  const draw = () => {
    const all = pipeFilter(i, q);
    const shown = all.slice(0, 80);
    list.innerHTML = (shown.length ? pipeGrouped(i, shown, (r) => pipeRowForm(r, 'iba-pipe-att')) : '<p class="iba-off-empty">No invoices here.</p>') + (all.length > shown.length ? `<p class="iba-off-empty">Showing 80 of ${all.length}. Search to narrow.</p>` : '');
  };
  draw();
  dlg.querySelector('.iba-pipe-q').addEventListener('input', (e) => { q = norm(e.target.value); draw(); });
  list.addEventListener('input', (e) => { const f = e.target.closest('form'); if (f) f.querySelector('button[type="submit"]').disabled = false; });
  list.addEventListener('change', (e) => { const f = e.target.closest('form'); if (f) f.querySelector('button[type="submit"]').disabled = false; });
  list.addEventListener('submit', async (e) => {
    e.preventDefault(); const r = await pipeSubmitRow(e.target); if (!r) return;
    paintSum(); paintBots(true);
    if (pipeStageOf(r.status) !== i) setTimeout(draw, 1200);
  });
  dlg.querySelectorAll('[data-x]').forEach((x) => { x.onclick = () => dlg.close(); });
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}
async function pipeSave(row, want) {
  if (!isSuperNow() || GUEST) throw new Error('Editing invoices here needs Super Admin access.');
  const ref = invDb().ref('invoice_entries/' + row.po + '/' + row.key);
  const original = (await ref.once('value')).val();
  if (!original) throw new Error('This invoice could not be found at its saved record.');
  if (['for accounts', 'with accounts', 'paid'].includes(norm(original.status))) throw new Error(`It is ${original.status} now: change it in its own step.`);
  const upd = {}, ch = [];
  if (want.status && norm(want.status) !== norm(original.status)) {
    if (!PIPE_EDIT_ST.some((x) => norm(x) === norm(want.status))) throw new Error('That status keeps its own step.');
    if (window.ibaDna?.holdApproved?.(original)) throw new Error('DNA invoice: Ana moves it on by herself.');
    upd.status = want.status; upd.statusChangedAt = TS(); ch.push(`status ${original.status || '-'} → ${want.status}`); }
  if (want.invNumber !== String(original.invNumber || '')) { if (!want.invNumber) throw new Error('Fill in the invoice no.'); upd.invNumber = want.invNumber; ch.push('invoice no. ' + want.invNumber); }
  if (want.attention !== String(original.attention || '')) { upd.attention = want.attention; ch.push('attention ' + (want.attention || 'none')); }
  if (want.note !== String(original.note || '')) { upd.note = want.note; ch.push('note changed'); }
  if (!ch.length) return `PO ${row.po}: nothing changed.`;
  Object.assign(upd, { updatedAt: TS(), lastUpdated: TS(), updatedBy: meName() });
  if (upd.status) { const guard = await window.ibaApprovals?.prepareStatusSave?.(row.po, row.key, original, upd, upd.status); if (guard?.ok === false) throw new Error(guard.message); }
  const fp = (r) => [r.status, r.attention, r.invNumber, r.note, r.lastUpdated].join('|');
  const result = await ref.transaction((cur) => { if (cur === null) return null; if (fp(cur) === fp(original)) return { ...cur, ...upd }; }, undefined, false);
  const saved = result.snapshot.val();
  if (!result.committed || !saved) throw new Error('This invoice changed while you were editing it. Close and open the list again.');
  Object.assign(row, saved);
  try { const all = G('allInvoiceData'); if (all && all[row.po] && all[row.po][row.key]) Object.assign(all[row.po][row.key], saved); } catch (_) {}
  const jobs = [
    async () => { await G('updateInvoiceTaskLookup')?.(row.po, row.key, saved, original.attention); },
    async () => { await window.logInvoiceHistory?.(row.po, row.key, saved.status, `Edited in AI Office Pipeline by ${meName()}: ${ch.join(', ')}`); }
  ];
  (await Promise.allSettled(jobs.map((run) => run()))).forEach((x) => { if (x.status === 'rejected') log('Pipeline edit follow-up: ' + esc(x.reason?.message || x.reason)); });
  window.__imInvoiceReportingDirty = true;
  return `Saved PO ${row.po}: ${ch.join(', ')}.`;
}
let lastAsks = []; // p482: the bots' asks from the last paint (Bots tab counts)
function botReviewHtml(only) { // only = a bot's name: just that bot's task tiles (Bots tab)
  const list = setRows(), saved = setSaved(list), nSrv = list.filter((r) => ((SET.saved[skey(uid(r))] || {}).task || guessTask(r).task) === 'For SRV').length;
  // Needs your answer: what any bot is waiting on you for
  const asks = [], invScan = window.ibaScanBatches?.status('inv');
  if (!rinaTabs() && invScan?.state === 'waiting') asks.push({
    b: 'Rina', room: 'Invoice scans',
    t: invScan.error ? esc(invScan.error) : `<b>${invScan.count || 0} of ${invScan.expected} PDFs</b> detected in 03 - INV.`,
    btns: '<button type="button" data-bt="inv-scans">View scan batch</button>'
  });
  const sf = rinaTabs() ? (window.ibaScanFlow?.counts?.() || { inv: { moved: 0, left: 0 } }) : null; // p660: scans first, no Start (p805: every PC)
  if (sf && list.length && btLater !== list.length) asks.push({ b: 'Rina', room: 'Your desk · 03 - INV',
    t: `Under Review: <b>${list.length}</b>. Scans today: <b>${sf.inv.moved}</b> matched${sf.inv.left ? ` · <b style="color:#F7A531">${sf.inv.left} need your rename</b>` : ''}. Matched ones are ready to send.`,
    btns: `<button type="button" data-bt="set">Open the list</button><button type="button" data-ana-dna>Scan folders</button><div class="iba-off-btns"><button type="button" class="is-cancel" data-bt="later">Later</button></div>` });
  else if (list.length && btLater !== list.length) asks.push({ b: 'Rina', t: `Under Review set: <b>${list.length} invoice${list.length > 1 ? 's' : ''}</b> (${nSrv} For SRV · ${list.length - nSrv} Report). ${saved ? 'Reviewed and saved. Press Start and I do the rest.' : 'Review the table once, Save, then Start.'}`, room: 'Your desk · ' + (saved ? 'Ready to start' : 'Review first'),
    btns: `<button type="button" data-bt="set">${saved ? 'Review again' : 'Review the set'}</button>${saved && invScan?.state !== 'waiting' ? '<button type="button" data-bt="inv-scans">Review INV scan list</button>' : ''}<div class="iba-off-btns"><button type="button" class="is-go" data-bt="start" ${saved ? '' : 'disabled title="Review the set and Save first"'}>Start</button><button type="button" class="is-cancel" data-bt="later">Later</button></div>` });
  const amb = prints().filter((x) => x.state === 'staged' && !x.file && x.candidates && x.candidates.length);
  const lc = isSuperNow() ? window.ibaPoFile?.liveCounts?.() : null; // p798: collected PO Pull Out list
  if (lc && lc.total) asks.push({ b: 'Sami', t: `PO Pull Out list: <b>${lc.pulled} pulled</b> (marked Inactive)${lc.notFound ? `, <b>${lc.notFound} not found</b> in Progress-PO` : ''}. Nothing printed. Review it, then print or clear it.`, room: 'PO Pull Out · Collected',
    btns: `<button type="button" data-bt="sami-pull">Open the list</button>` });
  const savedPull = window.ibaPoFile?.savedPullCount?.() || 0;
  const pullPOs = isSuperNow() ? samiPullPOs().sort() : [];
  if ((savedPull || (pullPOs.length && samiPullLater !== JSON.stringify(pullPOs))) && isSuperNow()) asks.push({
    b: 'Sami', t: savedPull ? `<b>${savedPull} pulled PO(s)</b> saved. Press Start to mark them Inactive.` : `<b>${pullPOs.length} PO(s)</b> to check. Review, mark the ones you physically pulled, then Save.`,
    room: 'Manual pull-out list · Review first',
    btns: `<button type="button" data-bt="sami-manual">Review the set</button><div class="iba-off-btns"><button type="button" class="is-go" data-bt="sami-pull-start" ${savedPull ? '' : 'disabled'}>Start</button><button type="button" class="is-cancel" data-bt="sami-pull-later">Later</button></div>`
  });
  if (isSuperNow()) {
    const waiting = accountsWaitingRows().length, scan = window.ibaScanBatches?.status('srv');
    const scanning = scan?.state === 'waiting', savedScan = scan?.state === 'saved';
    if (!sf && (waiting || scanning || savedScan)) asks.push({
      b: 'Sami', room: 'SRV Releases', p: scanning && scan.expected ? .7 + .3 * Math.min(1, (scan.count || 0) / scan.expected) : null,
      t: scanning ? (scan.error ? esc(scan.error) : `<b>${scan.count || 0} of ${scan.expected} PDFs</b> detected. Scan the documents in the saved order.`) :
        savedScan ? `<b>${scan.expected} PDFs</b> in the saved scan order. Press Start, then scan the documents.` :
        `<b>${waiting} invoice${waiting === 1 ? '' : 's'}</b> ready for SRV scan review. Confirm and save the order before starting.`,
      btns: `<button type="button" data-bt="review-accounts-scans">${scanning ? 'View scan batch' : savedScan ? 'Review saved list' : 'Review scan list'}</button>` +
        (scanning ? '' : `<button type="button" class="is-go" data-bt="start-accounts-scans" ${savedScan ? '' : 'disabled title="Confirm and save the scan list first"'}>Start</button>`)
    });
    const received = rows.filter((row) => norm(row.status) === 'srv done').length;
    const inProcess = rows.filter((row) => norm(row.status) === 'in process').length;
    if (sf && (sf.dn.waiting || sf.srv.waiting)) asks.push({ b: 'Ana', room: 'Scan folders', t: `<b>${sf.dn.waiting}</b> waiting for a delivery note (09 - DN) · <b>${sf.srv.waiting}</b> CEO Approval waiting for the MD-signed SRV (05 - SRV)${sf.dn.left + sf.srv.left ? ` · <b style="color:#F7A531">${sf.dn.left + sf.srv.left} scans need you</b>` : ''}.`, btns: '<button type="button" data-ana-dna>Open scan folders</button>' });
    else if (received) asks.push({ b: 'Sami', t: `<b>${received} SRV Done</b> · Confirm which papers you received.`, room: 'Your desk', btns: '<button type="button" data-bt="review-srv-done">Review received invoices</button>' });
    if (inProcess) asks.push({ b: 'Rafi', t: `<b>${inProcess} In Process</b> · Select invoices for the next CEO summary.`, room: 'Your desk', btns: '<button type="button" data-bt="review-in-process">Review for CEO</button>' });
  }
  if (SUMC && !SUMC.saved && SUMC.groups?.length) asks.push({ b: 'Rafi', t: `Summary set for <b>${esc(sumcLabel(SUMC.date))}</b>: <b>${SUMC.groups.length} vendor note${SUMC.groups.length === 1 ? '' : 's'}</b> to combine (all CEO Approval, singles left alone). Review, Save, then print today.`,
    room: 'Printer · Review first', btns: '<button type="button" class="is-go" data-bt="rafi-close">Review the set</button>' }); // p383
  const summaryCount = waitingSummaryCount();
  const rafiSaved = window.ibaSummaryBatch?.rafiSavedCount?.() || 0;
  if (summaryCount && rafiSummaryLater !== JSON.stringify(rafiSummaryNames)) {
    asks.push({ b: 'Rafi', t: `Summary notes to print: <b>${summaryCount} vendor group${summaryCount === 1 ? '' : 's'}</b>. ${rafiSaved ? `${rafiSaved} saved. Press Start to print.` : 'Review and save the groups you want, then press Start.'}`,
      room: 'Printer · Review first',
      btns: `<button type="button" data-bt="rafi-summary">Review the set</button><div class="iba-off-btns"><button type="button" class="is-go" data-bt="rafi-summary-start" ${rafiSaved ? '' : 'disabled title="Review and Save first"'}>Start</button><button type="button" class="is-cancel" data-bt="rafi-summary-later">Later</button></div>` });
  }
  if (amb.length) asks.push({ b: 'Rafi', t: amb.length === 1 ? `PO <b>${esc(amb[0].po)}</b> ${esc(amb[0].esn || '')}: ${amb[0].candidates.length} PDFs look alike. Pick the right one and I print it.` : `<b>${amb.length} approved invoices</b> have PDFs that look alike (PO ${amb.slice(0, 5).map((x) => esc(x.po)).join(', ')}${amb.length > 5 ? '…' : ''}). Pick the right PDF for each and I print them.`, room: 'Printer',
    btns: `<div class="iba-off-btns"><button type="button" class="is-go" data-bt="rtp">Pick ${amb.length === 1 ? 'it' : 'them'}</button>${amb.length === 1 ? `<button type="button" class="is-cancel" data-bt-skip="${esc(amb[0].id)}">Don't print</button>` : ''}</div>` });
  // p162 (martin): new entries Rina had to leave at Reception, with the reason; a missing PO gets "Add PO now"
  const held = jobRows.filter((r) => jobUnsure[r.key]);
  held.filter((r) => /PO not in/.test(jobUnsure[r.key])).slice(0, 4).forEach((r) => { const j = r.job || {};
    asks.push({ b: 'Rina', t: `New entry <b>PO ${esc(r.po)}</b>${j.ref ? ' · ' + esc(j.ref) : ''}${j.amount ? ' · ' + esc(j.amount) : ''}${j.enteredBy ? ' (from ' + esc(j.enteredBy) + (j.date ? ', ' + esc(j.date) : '') + ')' : ''} is still at Reception: this PO is not in POVALUE2 or Progress-PO yet. Add the PO and I take it to your desk.`, room: 'Reception',
      btns: `<div class="iba-off-btns"><button type="button" class="is-go" data-bt-addpo="${esc(r.po)}">Add PO now</button><button type="button" data-bt-recheck="${esc(r.po)}">Check again</button></div>` }); });
  const other = held.filter((r) => !/PO not in/.test(jobUnsure[r.key]));
  if (other.length) asks.push({ b: 'Rina', t: `<b>${other.length} new entr${other.length > 1 ? 'ies' : 'y'}</b> I could not take: ` + other.slice(0, 5).map((r) => `PO ${esc(r.po || '—')} (${esc(jobUnsure[r.key])})`).join(', ') + (other.length > 5 ? '…' : '') + '. Fix the entry in WorkDesk Job Records, then press Check again.', room: 'Reception',
    btns: `<div class="iba-off-btns"><button type="button" class="is-go" data-bt-recheck="all">Check again</button></div>` });
  // p482 (martin, game sample 3 in office colours): one tile per task = bot face | who + what | buttons
  // p485 (martin): the dots under each task = how far it is (review, saved, started / PDFs found)
  const tileBar = (q) => { let f = q.p; if (f == null) f = /class="is-go"[^>]*disabled/.test(q.btns) ? .3 : /class="is-go"/.test(q.btns) ? .7 : .2;
    const on = Math.max(1, Math.min(10, Math.round(f * 10))); return `<div class="iba-off-bar" title="${on * 10}% done">${'<i class="on"></i>'.repeat(on)}${'<i></i>'.repeat(10 - on)}</div>`; };
  const tileNum = (q) => { const m = /<b>(\d+)/.exec(q.t); return m ? m[1] : '<i class="fa-solid fa-pen" aria-hidden="true"></i>'; };
  const tile = (q) => `<article class="iba-off-ask iba-off-tile" style="--c:${BOTC[q.b]}">${only ? `<span class="iba-off-tile-num">${tileNum(q)}</span>` : `<span class="iba-off-tile-face">${botAv(q.b, BOTC[q.b])}</span>`}<div class="iba-off-tile-tx"><b class="iba-off-tile-who">${esc(q.b)}</b><p>${q.t}</p>${tileBar(q)}<div class="iba-off-room">${esc(q.room)}</div></div><div class="iba-off-tile-bt">${q.btns}</div></article>`;
  lastAsks = asks;
  if (only) return asks.filter((q) => q.b === only).map(tile).join('');
  const cards = asks.map(tile).join('');
  return pipeHtml(asks, tile) + `<section class="iba-off-panel-tools"><h3>Other actions</h3><div class="iba-off-toolicons">` + // p325 (martin): small icons
    `<button type="button" data-bt="wa-review" title="Approval reminder (WhatsApp): who has invoices waiting for approval" aria-label="Approval reminder on WhatsApp"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i><i class="fa-solid fa-bell" aria-hidden="true"></i></button>` +
    `<button type="button" data-bt="wa-status" title="Invoice status on WhatsApp: send the current status picture of a PO" aria-label="Invoice status on WhatsApp"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i><i class="fa-solid fa-image" aria-hidden="true"></i></button>` +
    `<button type="button" data-bt="wa-original-po" title="Request original PO from Hafiz on WhatsApp" aria-label="Request original PO from Hafiz on WhatsApp"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i><i class="fa-solid fa-folder-open" aria-hidden="true"></i></button>` +
    `<button type="button" data-bt="payments" title="Payments: Accounts emails (cheques, bank transfers) matched to POs and invoices" aria-label="Payments report"><i class="fa-solid fa-money-check-dollar" aria-hidden="true"></i><small>Payments</small></button>` + // p374
    `</div></section>`;
}
function botsHtml() {
  const list = setRows();
  const sel = btSel, B = BOTS.find((b) => b.name.toLowerCase() === sel) || BOTS[0], c = BOTC[B.name];
  let mine = ''; try { mine = botReviewHtml(B.name); } catch (e) { console.warn('IBA Office: bot tasks', e); } // p482: the picked bot's own tasks, as tiles
  const cnt = (n) => { const k = lastAsks.filter((q) => q.b === n).length; return k ? `<i class="iba-off-cnt">${k}</i>` : ''; };
  const strip = `<div class="iba-off-bot-picker" aria-label="Select a bot">${BOTS.map(bot => `<button type="button" data-bt-sel="${bot.name.toLowerCase()}" aria-pressed="${bot === B}">${botAv(bot.name, BOTC[bot.name])}${cnt(bot.name)}<span><b>${esc(bot.name)}</b><small>${esc(btStatus(bot.name))}</small></span></button>`).join('')}</div>`;
  // p742 (martin: one source, no onion layers): the bot's job buttons moved to its stages on the Pipeline tab; the card keeps Call + a jump to each stage
  const acts = [`<button type="button" class="iba-off-sm" data-bt="call">Call to my desk</button>`].concat(PIPE.map((st, i) => st.bots.includes(B.name) ? `<button type="button" class="iba-off-sm" data-pipe-go="${i}">${i + 1} · ${esc(st.n)}</button>` : '').filter(Boolean));
  const prof = `<div class="iba-off-prof" style="--c:${c}"><button type="button" class="iba-off-port" data-bt="${B.name === 'Rina' ? 'set' : 'none'}" title="${B.name === 'Rina' ? 'Open the Under Review set' : esc(B.name)}">${faceUrl(B.name) ? `<img src="${faceUrl(B.name)}" alt="">` : botFace(c)}</button><div><h4>${B.name === 'Rina' ? `<button type="button" class="iba-off-link" data-bt="set">${esc(B.name)}</button>` : esc(B.name)} <small>${esc(B.tag)}</small></h4><div class="iba-off-role">${esc(BOTROLE[B.name] || B.role)}</div><span class="iba-off-live"><i></i>LIVE · <span data-bot="${esc(B.name)}">${esc(btStatus(B.name))}</span></span><div class="iba-off-acts">${acts.join('')}</div></div></div>`;

  let run = ''; const all = runList();
  if (all.length && !rinaTabs()) { const w = all.filter((x) => x.state === 'wait'), done = all.length - w.length, pct = Math.round(done / all.length * 100);
    run = `<div class="iba-off-ask" style="--c:${BOTC.Rina}"><div class="iba-off-who2">${av('Rina', BOTC.Rina)}Rina · working on your set</div><p><b>${done} of ${all.length}</b> sorted${w.length ? ` · ${w.length} waiting for the PDF in DC Files\\INVOICE` : ' · all done'}</p><div class="iba-off-bar"><i style="width:${pct}%;background:${BOTC.Rina}"></i></div>
      ${invScanLine()}${setNote ? `<div class="iba-off-why is-bad">Paused: ${esc(setNote)}</div>` : ''}
      ${w.length ? `<div class="iba-off-btrows">${w.slice(0, 12).map((x) => `<div class="iba-off-btrow"><div class="l"><b>PO ${esc(x.po)}</b> · ${esc(x.task)} → ${esc(x.to)}<small>${invNoOf(x) ? 'Inv no. ' + esc(invNoOf(x)) + ' · ' : ''}Waiting for ${esc(x.name)}.pdf</small></div>${copyBtn(invNoOf(x))}</div>`).join('')}${w.length > 12 ? `<div class="iba-off-why">and ${w.length - 12} more</div>` : ''}</div>` : ''}
      <div class="iba-off-btns"><button type="button" data-bt="check">Check now</button><button type="button" class="is-cancel" data-bt="stop">Stop watching</button></div></div>`; }
  // the picked bot's own work
  let work = '';
  if (B.name === 'Rina') { const h = SET.history || [];
    work = `<div class="iba-off-card"><h4>Rina is doing</h4><div class="iba-off-empty">${collecting ? 'Collecting your Reception entries now.' : list.length ? `Waiting for your go on ${list.length} invoice${list.length > 1 ? 's' : ''}.` : 'Nothing right now.'} ${rinaOn() ? 'Next collection: ' + esc(nextCollect()) + '.' : 'Collecting by herself is paused (Collect now still works).'}${jobRows.length ? ` ${jobRows.length} at Reception now.` : ''}</div>
      ${h.length ? `<details class="iba-off-hist"><summary>History · finished sets (${h.length})</summary>${h.slice(0, 10).map((s) => `<div class="iba-off-btrow"><div class="l"><b>${s.done} of ${s.n} sorted</b><small>Finished ${esc(new Date(s.at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }))} ${esc(ampm(s.at))}</small></div></div>${(s.items || []).map((i) => `<div class="iba-off-btrow"><div class="l"><b>PO ${esc(i.po)}</b> · ${esc(i.task)} → ${esc(i.to)}<small>${invNoOf(i) ? 'Inv no. ' + esc(invNoOf(i)) : ''}</small></div>${copyBtn(invNoOf(i))}</div>`).join('')}`).join('')}</details>` : ''}</div>`; }
  if (B.name === 'Sami' && !rinaTabs()) { const w = runWaiting();
    work = `<div class="iba-off-card"><h4>Sami is doing</h4>${w.length ? `<div class="iba-off-btrows">${w.map((x) => `<div class="iba-off-btrow"><div class="l"><b>PO ${esc(x.po)}</b> · ${esc(x.task)} → ${esc(x.to)}<small>Sends it by himself when ${esc(x.name)}.pdf is in DC Files\\INVOICE</small></div></div>`).join('')}</div>` : '<div class="iba-off-empty">Nothing waiting. He sends Rina\'s set after you press Start.</div>'}</div>`; }
  if (B.name === 'Sami') {
    const waiting = accountsWaitingRows().length, srv = window.ibaScanBatches?.status('srv');
    const status = srv?.error || (srv?.state === 'waiting' ? `${srv.count || 0} of ${srv.expected} PDFs detected.` : waiting ? `${waiting} invoice${waiting === 1 ? '' : 's'} ready for review.` : srv?.state === 'complete' ? `${srv.count} PDFs moved to OneDrive.` : 'Nothing waiting.');
    work += `<div class="iba-off-card"><h4>SRV Releases</h4><p class="iba-off-empty">${esc(status)}</p></div>`;
  }
  if (B.name === 'Rafi') { const p = prints().filter((x) => x.state === 'staged' || x.state === 'printing' || x.state === 'error');
    work = `<div class="iba-off-card"><h4>Rafi is doing</h4>${p.length ? `<div class="iba-off-btrows">${p.map((x) => { const g = x.prog || {}; const st = x.state === 'error' ? `<span class="is-bad">${esc(x.error || 'Did not print')}</span>` : esc(g.txt || (x.state === 'printing' ? 'Printing…' : 'Waiting its turn'));
      return `<div class="iba-off-btrow"><div class="l"><b>PO ${esc(x.po)}</b> · ${esc(x.esn || '')}<small>${esc(x.vendor || '')}</small></div><button type="button" class="iba-off-sm" data-bt-print="${esc(x.id)}" ${x.state === 'printing' ? 'disabled' : ''}>Print by hand</button><div class="st">${st}</div><div class="iba-off-bar"><i style="width:${Math.max(4, g.pct || 0)}%"></i></div></div>`; }).join('')}</div>` : '<div class="iba-off-empty">Nothing waiting. New approved ESNs print by themselves, 8:30 AM to 6:00 PM.</div>'}<div class="iba-off-btsub"><span>Use Prints for history and resets.</span><button type="button" class="iba-off-sm" data-bt-tab="me">Print history</button></div></div>`; }
  if (B.name === 'Ana') work = `<div class="iba-off-card"><h4>Ask Ana</h4><form class="iba-off-ana" autocomplete="off"><input type="search" placeholder="Search vendor or PO" aria-label="Search vendor or PO"><button type="submit" class="iba-off-sm">Find</button></form><div class="iba-off-empty">Type a vendor name or a PO number. Ana walks to the cabinets and brings back every invoice.</div></div>` +
    (window.ibaDna && isSuperNow() ? `<div class="iba-off-card"><h4>Scan folders · INV, DN, SRV</h4><div class="iba-off-empty">${window.ibaScanFlow?.on() ? esc(window.ibaScanFlow.line()) : (window.ibaDna.count() ? window.ibaDna.count() + ' invoice(s) on the list or waiting for DN scans.' : 'Empty.')}</div><button type="button" class="iba-off-sm" data-ana-dna>Open scan folders</button></div>` : ''); // p626, p660
  const others = BOTS.map((x) => x.name).filter((n) => n !== B.name); const hint = others.length ? `<p class="iba-off-hint">Tap ${others.slice(0, -1).join(', ')}${others.length > 1 ? ' or ' : ''}${others[others.length - 1]} to see their tasks.</p>` : '';
  return strip + prof + (mine ? `<section class="iba-off-attention iba-off-mine"><h3>${esc(B.name)}'s tasks</h3>${mine}</section>` : '') + hint + run + work; // p482, p484 hint
}
Q('.iba-off-side').addEventListener('click', (e) => { if (e.target.closest('[data-ana-dna]')) window.ibaDna?.open(); }); // p626
Q('.iba-off-side').addEventListener('pointerdown', () => { sideClickAt = Date.now(); }, true); // p744: your own clicks repaint at once
Q('.iba-off-side').addEventListener('keydown', () => { sideClickAt = Date.now(); }, true);
Q('.iba-off-side').addEventListener('mouseleave', () => { if (sidePending) paintBots(true); });
Q('.iba-off-side').addEventListener('toggle', (e) => { const d = e.target; if (!d.matches?.('.iba-pipe-st')) return; const i = +d.dataset.pipeI; if (d.open) { pipeOpen = i; Q('.iba-off-side').querySelectorAll('.iba-pipe-st[open]').forEach((x) => { if (x !== d) x.open = false; }); } else if (pipeOpen === i) pipeOpen = -2; }, true); // p742: one stage open at a time
root.addEventListener('click', (e) => { if (e.target.closest('[data-ana-dna]') && !e.target.closest('.iba-off-side')) window.ibaDna?.open(); }); // p660: Rina / Ana task tiles
// p744: board rows save in place; the search narrows only the rows
Q('.iba-off-side').addEventListener('input', (e) => { const t = e.target;
  if (t.matches?.('[data-pipe-q]')) { pipeQ = norm(t.value); pipeKeepDirty(Q('.iba-off-bt-body')); pipeFill(); return; }
  const f = t.closest?.('.iba-pipe-board .iba-pipe-row'); if (f) f.querySelector('button[type="submit"]').disabled = false; });
Q('.iba-off-side').addEventListener('change', (e) => { const f = e.target.closest?.('.iba-pipe-board .iba-pipe-row'); if (f) f.querySelector('button[type="submit"]').disabled = false; });
Q('.iba-off-side').addEventListener('submit', async (e) => { const f = e.target.closest('.iba-pipe-board .iba-pipe-row'); if (!f) return; e.preventDefault();
  const k = f.dataset.k; const r = await pipeSubmitRow(f); pipeMsg = { [k]: f.querySelector('.s').textContent };
  if (r) { delete pipeDirty[k]; paintSum(); paintBots(true); } });
Q('.iba-off-side').addEventListener('submit', (e) => { const f = e.target.closest('.iba-off-ana'); if (!f) return; e.preventDefault(); const q = f.querySelector('input').value.trim(); if (!q) return;
  const b = BOTS[3]; log(`You asked <b>Ana</b>: "${esc(q)}"`); if (!b.busy) busy(b, async () => { b.hidden = false; status(b, 'Searching the cabinets'); await go(b, b.cab); await wait(600); findAny(/^\d{4,}$/.test(q) ? q : q, b); await wait(1500); status(b, b.role); await go(b, b.home); }); else findAny(q, b); });
window.addEventListener('iba:scan-batch-status', (event) => {
  const kind = event.detail?.kind; if (GUEST) return;
  // p372: the moment the helper has renamed + moved the invoice scans, Rina checks DC Files\INVOICE and Sami sorts
  if (kind === 'inv' && window.ibaScanBatches?.status('inv')?.state === 'complete') { log('<b>Rina</b> renamed the scans and moved them to DC Files\\INVOICE. <b>Sami</b> is sorting them now.'); setTick(true); }
  if ((kind === 'srv' || kind === 'inv') && !root.hidden) paintBots(true);
});
Q('.iba-off-side').addEventListener('click', async (e) => {
  const t = e.target.closest('button'); if (!t || !Q('.iba-off-side').contains(t)) return;
  if (GUEST) { if (t.dataset.btTab) { paintMyWork(true); return; } if (await guestClick(t)) return; return; } // p172
  if (t.dataset.btTab) { btTab = t.dataset.btTab; paintBots(true); return; }
  if (t.dataset.btSel) { btSel = t.dataset.btSel; btTab = 'bots'; paintBots(true); return; }
  if (t.dataset.btReset) { t.disabled = true; t.textContent = 'Resetting…'; try { await window.ibaOfficePrint.resetRow(t.dataset.btReset); } catch (err) { log('Reset failed: ' + esc(err.message || err)); } paintBots(true); paintSum(); return; }
  if (t.dataset.btAddpo) { const po = t.dataset.btAddpo; if (!window.ibaAddPo || !window.ibaAddPo.resolve) { log('The Add PO window is not loaded on this page. Add it from Invoice Entry, then press Check again.'); return; }
    let ok = null; try { ok = await window.ibaAddPo.resolve(po); } catch (err) { log('Add PO failed: ' + esc(err.message || err)); }
    if (ok) { log(`PO <b>${esc(po)}</b> added. Rina is collecting it now.`); rinaCollect(true, String(po).replace(/\D/g, '')); } paintBots(true); return; }
  if (t.dataset.btRecheck) { const po = t.dataset.btRecheck; rinaCollect(true, po === 'all' ? '' : String(po).replace(/\D/g, '')); return; }
  if (t.dataset.btSkip) { try { await window.ibaOfficePrint.skipRow(t.dataset.btSkip); log('Rafi will not print that one (skipped).'); } catch (_) {} paintBots(true); return; }
  if (t.dataset.btPrint) { t.disabled = true; t.textContent = 'Printing…'; rtpCtx(); try { await window.ibaOfficePrint.printOne(t.dataset.btPrint); } catch (err) { log('Not printed: ' + esc(err.message || err)); } paintBots(true); return; }
  if (t.dataset.pipeEdit) return openPipeEdit(+t.dataset.pipeEdit); // p742
  if (t.dataset.pipeWide) { pipeWide = t.dataset.pipeWide === '1'; try { localStorage.setItem('iba-pipe-wide-v1', pipeWide ? '1' : '0'); } catch (_) {} paintBots(true); return; } // p744
  if (t.dataset.pipePick) { const i = +t.dataset.pipePick; if (i !== pipeOpen) { pipeOpen = i; pipeQ = ''; } paintBots(true); return; }
  if (t.dataset.pipeGo) { pipeOpen = +t.dataset.pipeGo; btTab = 'tasks'; paintBots(true); return; }
  if (t.dataset.pipeRep) { if (!window.ibaReportsBot?.open) { log('The Reports bot is not loaded on this page.'); return; } window.ibaReportsBot.open(t.dataset.pipeRep); return; }
  if (t.dataset.bt === 'start-accounts-scans') return startSamiScanBatch(t);
  if (t.dataset.bt) return btAction(t.dataset.bt);
});
function openWhatsAppApprovalReview() {
  if (GUEST || !isSuperNow() || Q('.iba-off-wa-review')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'iba-off-wa-review';
  dialog.setAttribute('aria-label', 'WhatsApp approval reminder');
  dialog.innerHTML = '<form><h3>WhatsApp approval reminder</h3><p>Review a pending PO, then press Start to open the draft. Send it from WhatsApp.</p>' +
    '<label>PO number <input name="po" required inputmode="numeric" pattern="[0-9]{4,7}"></label> ' +
    '<button type="submit">Review</button> <button type="button" data-close>Close</button><div role="status"></div></form>';
  root.append(dialog);
  const result = dialog.querySelector('[role="status"]');
  const form = dialog.querySelector('form');
  const review = form.querySelector('[type="submit"]');
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!isSuperNow() || GUEST) return;
    review.disabled = true;
    result.textContent = 'Checking current approval status…';
    try {
      const info = await window.ibaApprovals.approvalReminder(form.elements.po.value);
      result.replaceChildren();
      if (!info.groups.length) result.textContent = 'This PO has no invoices pending approval.';
      for (const group of info.groups) {
        const item = document.createElement('p');
        const phone = String(group.phone || '').replace(/[^0-9]/g, '');
        if (group.blocked || !phone) item.textContent = group.blocked || ('No saved WhatsApp number for ' + group.who + '.');
        else {
          const draft = document.createElement('pre');
          draft.textContent = group.text;
          const start = document.createElement('a');
          start.href = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(group.text);
          start.target = '_blank';
          start.rel = 'noopener noreferrer';
          start.textContent = 'Start · Open WhatsApp for ' + group.who;
          item.append(start);
          result.append(draft);
        }
        result.append(item);
      }
    } catch (error) { result.textContent = 'Could not prepare the reminder. ' + (error.message || 'Try again.'); }
    finally { review.disabled = false; }
  });
  dialog.showModal();
}
async function btAction(act) {
  if (act === 'invoice-tasks') return openMyInvoiceTasks();
  if (act === 'review-accounts-scans') return openScanBatch('srv');
  if (act === 'payments') { if (window.ibaPayEmail) window.ibaPayEmail.open(''); else log('The Payments report is not loaded on this page.'); return; } // p374
  if (act === 'inv-scans' && rinaTabs()) return openUnderReview(); // p805: the old INV scan list (count must match) is gone
  if (act === 'inv-scans') {
    const scan = window.ibaScanBatches?.status('inv');
    if (scan?.state === 'waiting' || scan?.state === 'saved' || setSaved()) return openScanBatch('inv');
    log(setRows().length ? '<b>Rina</b>: review and save the Under Review set before opening the INV scan list.' : '<b>Rina</b>: no Under Review set to scan right now.');
    return;
  }
  if (act === 'desk' && openMyDesk()) return; // p176: My Desk
  if (GUEST) { if (act === 'desk') { mwCab = null; mwQ = ''; paintMyWork(true); } else if (act === 'look') { if (root.classList.contains('iba-real') && window.ibaOfficeReal?.editProfile) window.ibaOfficeReal.editProfile(); else if (window.ibaOffice3DLooks) { const m = staff.find((p) => p.me); if (m) window.ibaOffice3DLooks(m); } } return; } // p172 (p536: realistic Characters window for everyone)
  if (act === 'review-srv-done') return openMyInvoiceTasks('srv done');
  if (act === 'review-in-process') return openMyInvoiceTasks('in process');
  if (act === 'wa-review') return openWhatsAppApprovalReview();
  if (act === 'wa-status') return askShareStatus(); // p325
  if (act === 'wa-original-po') return askOriginalPo();
  if (act === 'set') { if (setRows().length) openTray(); else log('<b>Rina</b>: nothing in Under Review right now.'); return; }
  if (act === 'start') return startRina(); // p372: Start = invoice scan batch
  if (act === 'later') { btLater = setRows().length; log('<b>Rina</b> keeps the set on your desk for later.'); paintBots(true); return; }
  if (act === 'stop') return setStop();
  if (act === 'check') { log('<b>Rina</b> checks the INVOICE folder now.'); return setTick(true); }
  if (act === 'collect') { rinaCollect(true); paintBots(true); return; }
  if (act === 'call') { const B = BOTS.find((b) => b.name.toLowerCase() === btSel) || BOTS[0]; command('call ' + B.name); return; }
  if (act === 'sami-pull') return reviewSamiPullOut();
  if (act === 'sami-manual') { const f = window.ibaPoFile; if (f?.openList && !root.hidden) return f.openList({ host: root, review: true, reviewPOs: samiPullPOs(), onReviewSaved: () => paintBots(true) }); return; } // p798: the +Del list
  if (act === 'sami-sweep') return sweepPullOut(true); // p388
  if (act === 'sami-print') return openPullPrint(); // p389
  if (act === 'sami-pull-start') {
    const picked = window.ibaPoFile?.savedPullPOs?.() || [];
    try {
      if (await window.ibaPoFile?.startPullReview?.()) {
        picked.forEach(po => samiPullOut.delete(po));
        log('<b>Sami</b>: Reviewed POs marked Inactive.');
      }
    }
    catch (error) { log(esc(error.message)); }
    finally { paintBots(true); }
    return;
  }
  if (act === 'sami-pull-later') { window.ibaPoFile?.clearPullReview?.(); samiPullLater = JSON.stringify(samiPullPOs().sort()); paintBots(true); return; }
  if (act === 'rafi-summary-later') {
    waitingSummaryCount();
    rafiSummaryLater = JSON.stringify(rafiSummaryNames);
    paintBots(true);
    return;
  }
  if (act === 'rafi-close') return sumcOpen(); // p383
  if (act === 'rafi-combine-now') return sumcOpen(true);
  if (act === 'ceo-list') return openCeoList(); // p387
  if (act === 'coo-print') return window.ibaCooPrint ? window.ibaCooPrint.open() : log('The COO approved print window is not loaded. Reload the page.'); // p791
  if (act === 'rafi-summary' && isSuperNow()) {
    rafiSummaryLater = '';
    paintBots(true);
    return window.ibaSummaryBatch?.open({ activeOnly: true, saveForRafi: true, onSave: () => paintBots(true) });
  }
  if (act === 'rafi-summary-start' && isSuperNow()) {
    try { await window.ibaSummaryBatch?.startRafi(close); }
    catch (error) { if (root.hidden) window.alert(error.message); else log(esc(error.message)); }
    finally { if (!root.hidden) paintBots(true); }
    return;
  }
  if (act === 'rtp') return openRtp();
  if (act === 'desk') { const m = staff.find((p) => p.me); if (m) openPersonDesk(m); return; }
  if (act === 'look') {
    if (root.classList.contains('iba-real')) { window.ibaOfficeReal?.editProfile(); return; }
    const m = staff.find((p) => p.me); if (m) window.ibaOffice3DLooks?.(m);
    return;
  }
}

// ==========================================================================
// 18.0.0 patch 159 (martin): right-click (no drag) on a person or a bot = a round wheel of things you can do with them.
// People: Chat (your app's own private chat), Call to my desk (a chat message), Their desk, Walk over, Wave, Look.
// You: My desk, Change my look, Lunch, Toilet, Meeting, Back. Bots: their own jobs + Call to my desk + Bot card.
// ==========================================================================
let wheel = null;
function hideWheel() { if (wheel) { wheel.remove(); wheel = null; } }
function chatWith(p) {
  try { if (typeof dmOpen !== 'function' || typeof dmOpenThread !== 'function') { log('The chat is not loaded on this page.'); return; }
    dmOpen(); const m = document.getElementById('dm-modal'); if (m) m.style.zIndex = '2147481500'; const tw = document.getElementById('dm-toast-wrap'); if (tw) tw.style.zIndex = '2147481600';
    dmOpenThread(String(p.key), p.full || p.name); } catch (e) { log('Chat could not open: ' + esc(e.message || e)); }
}
async function callToDesk(p) {
  try { if (typeof window.dmSendDirectMessage !== 'function') { log('The chat is not loaded, so the call was not sent.'); return; }
    await window.dmSendDirectMessage(String(p.key), p.full || p.name, 'Hi ' + (p.name || '') + ', please come to my desk when you can. (sent from IBA Office)');
    log(`Asked <b>${esc(p.full || p.name)}</b> to come to your desk (chat message sent).`); const me = staff.find((q) => q.me); if (me) say(me, 'Sent to ' + p.name, 2200); } catch (e) { log('Call not sent: ' + esc(e.message || e)); }
}
function wheelItems(p) {
  const me = staff.find((q) => q.me);
  if (GUEST) { // p172: no bots, no 'their desk' / 'call to my desk'
    if (p.me) return [['say', '📢', 'Say to everyone'], ['desk', '🗂️', 'My work'], ['lunch', '🍽️', 'Lunch'], ['toilet', '🚻', 'Toilet'], ['meeting', '👥', 'Meeting'], ['back', '🪑', 'Back to desk']];
    if (BOTS.includes(p)) return [];
    const g = [['chat', '💬', 'Private chat'], ['say', '📢', 'Public chat'], ['wave', '👋', 'Wave']]; if (me && me.inside !== false && p.inside !== false) g.push(['walk', '🚶', 'Walk over']); return g;
  }
  if (p.me) return [['say', '📢', 'Say to everyone'], ['desk', '🗂️', 'My desk'], ['look', '🎨', 'Change my look'], ['lunch', '🍽️', 'Lunch'], ['toilet', '🚻', 'Toilet'], ['meeting', '👥', 'Meeting'], ['back', '🪑', 'Back to desk']];
  if (BOTS.includes(p)) { const x = { Rina: [['collect', '📥', 'Collect now'], ['set', '📋', 'Review the set']], Sami: [['check', '📂', 'Check PDFs now']], Rafi: [['rafi-summary', '📋', 'Summary notes'], ['rtp', '🖨️', 'Ready to Print'], ['prints', '🧾', 'My prints']], Ana: [['find', '🔎', 'Find…']] }[p.name] || [];
    return x.concat([['call', '📣', 'Call to my desk'], ['card', '🤖', p.name + "'s card"]]); }
  const items = [['chat', '💬', 'Chat'], ['calldesk', '📣', 'Call to my desk'], ['theirdesk', '🗂️', 'Their desk'], ['wave', '👋', 'Wave']];
  if (me && me.inside !== false && p.inside !== false) items.push(['walk', '🚶', 'Walk over']);
  items.push(['plook', '🎨', 'Their look']); return items;
}
async function wheelDo(p, k) {
  const me = staff.find((q) => q.me);
  if (k === 'say') return ocOpen(null, true, wheelAt);
  if (k === 'desk') return btAction('desk'); if (k === 'look') return btAction('look');
  if (k === 'lunch' || k === 'toilet' || k === 'meeting') return setAway(k); if (k === 'back') return setAway(null);
  if (BOTS.includes(p)) { btTab = 'bots'; btSel = p.name.toLowerCase();
    if (k === 'card') { paintBots(true); return; } if (k === 'prints') { btTab = 'me'; paintBots(true); return; }
    if (k === 'find') { paintBots(true); setTimeout(() => { const i = Q('.iba-off-ana input'); if (i) i.focus(); }, 60); return; }
    paintBots(true); return btAction(k); }
  if (k === 'chat') return ocOpen(p, false, wheelAt); // p162: the small glass chat beside them (Open in Messages is inside it)
  if (k === 'calldesk') return callToDesk(p);
  if (k === 'theirdesk') return openPersonDesk(p);
  if (k === 'wave') { if (me) say(me, '👋 Hi ' + p.name, 2600); say(p, '👋', 2200); return; }
  if (k === 'plook') { if (window.ibaOffice3DLooks) window.ibaOffice3DLooks(p); return; }
  if (k === 'walk') { const to = nearFree(Math.round(p.x) + 1, Math.round(p.y) + 1); if (!to) { log('No free spot next to ' + esc(p.name) + '.'); return; } const r = roomAtTile(to[0], to[1]); return setAway('room', { room: r ? r.id : 'plaza', x: to[0], y: to[1] }); }
}
// ==========================================================================
// 18.0.0 patch 162 (martin, mix of samples A + B): office chat.
// Right-click a person > Chat = a small glass window beside them (🔒 private). Right-click yourself > Say to everyone
// (📢 public). The switch in its header flips private/public. ▾ tucks it into one slim typing line above the Command
// box; replies still pop up over the person's head. "writing…" shows while they type. 200 characters max.
// Private = the app's own chat (they get it in Messages as usual). Public = office_chat (everyone sees a toast,
// deleted after 1 day). All of it lives in the chat database (ibachat-f1250), never in the main one.
// ==========================================================================
const OC = { mode: 'cmd', pub: false, with: null, tucked: false, win: null, at: null, ref: null, cb: null, tRef: null, tCb: null, msgs: [], pub20: [], pubRef: null, pubCb: null, boot: 0 };
const OC_MAX = 200;
function ocApi() { return window.ibaChat || null; }
function ocMe() { return staff.find((q) => q.me); }
function ocPersonByKey(k) { return people.find((q) => q.key != null && String(q.key) === String(k)); }
function ocBubble(p, text, kind, ms) { if (!p) return; p.chatBubble = kind || 'dm'; say(p, text, ms || Math.min(15000, 6000 + text.length * 60)); }
function ocTid() { const a = ocApi(), me = a && a.me(); return (a && me && me.key && OC.with) ? a.threadId(me.key, OC.with.key) : ''; }
function ocStopThread() { try { if (OC.ref && OC.cb) OC.ref.off('child_added', OC.cb); if (OC.tRef && OC.tCb) OC.tRef.off('value', OC.tCb); } catch (_) {} OC.ref = OC.cb = OC.tRef = OC.tCb = null; OC.msgs = []; }
function ocWatchThread() {
  ocStopThread(); const a = ocApi(), tid = ocTid(); if (!a || !tid) return; const d = a.db(), me = a.me(); OC.boot = Date.now();
  try { d.ref(`dm_unread/${me.key}/${tid}`).remove().catch(() => {}); } catch (_) {}
  OC.ref = d.ref(`dm_threads/${tid}/messages`).limitToLast(20);
  OC.cb = OC.ref.on('child_added', (s) => { const m = s.val() || {}; OC.msgs.push(m); if (OC.msgs.length > 20) OC.msgs.shift(); ocPaint();
    if (Date.now() - OC.boot < 1500) return; const mine = String(m.fromKey) === String(me.key); const p = mine ? ocMe() : ocPersonByKey(m.fromKey);
    ocBubble(p, (mine ? '🔒 ' : '💬 ') + String(m.text || ''), 'dm'); if (!mine) { try { d.ref(`dm_unread/${me.key}/${tid}`).remove().catch(() => {}); } catch (_) {} if (window.playMessagePop) try { window.playMessagePop(); } catch (_) {} } });
  OC.tRef = d.ref(`dm_threads/${tid}/typing/${OC.with.key}`);
  OC.tCb = OC.tRef.on('value', (s) => { const p = ocPersonByKey(OC.with && OC.with.key); if (!p) return; const on = s.val() === true;
    if (on) { p.chatBubble = 'dm'; say(p, 'writing …', 8000); } else if (/^writing/.test(String(p.bubble || ''))) p.bubbleT = 0; });
}
function ocWatchPublic() {
  const a = ocApi(); if (!a || OC.pubRef) return; const d = a.db(); const t0 = Date.now();
  try { OC.pubRef = d.ref('office_chat').orderByChild('ts').startAt(Date.now() - 864e5).limitToLast(20);
    OC.pubCb = OC.pubRef.on('child_added', (s) => { const m = s.val() || {}; OC.pub20.push(m); if (OC.pub20.length > 20) OC.pub20.shift(); ocPaint();
      if (Date.now() - t0 < 1500) return; const me = a.me(); const p = String(m.fromKey) === String(me && me.key) ? ocMe() : ocPersonByKey(m.fromKey); ocBubble(p, '📢 ' + String(m.text || ''), 'pub'); }, () => { OC.pubRef = null; }); } catch (_) { OC.pubRef = null; }
}
function ocUnwatchAll() { ocStopThread(); try { if (OC.pubRef && OC.pubCb) OC.pubRef.off('child_added', OC.pubCb); } catch (_) {} OC.pubRef = OC.pubCb = null; OC.pub20 = []; }
window.ibaOfficeChatTake = (m) => !root.hidden && OC.with && (OC.win || OC.tucked) && String(m.fromKey) === String(OC.with.key);
window.ibaOfficeChatSeesPublic = () => !root.hidden;
function ocFace(p) { const f = p ? faceUrl(p.me ? '@me' : p.name) : ''; return f ? `<img src="${f}" alt="">` : `<b>${p ? esc(String(p.name || '?')[0]) : '📢'}</b>`; }
function ocSwitch() { return `<span class="iba-oc-sw" role="group" aria-label="Who can read it"><button type="button" data-oc="priv" class="${OC.pub ? '' : 'on'}" ${OC.with ? '' : 'disabled'} title="Only this person reads it">🔒 Private</button><button type="button" data-oc="pub" class="${OC.pub ? 'on' : ''}" title="Everyone reads it">📢 Public</button></span>`; }
function ocTitle() { return OC.pub ? 'Everyone' : (OC.with ? (OC.with.full || OC.with.name) : ''); }
function ocLines() {
  const a = ocApi(), me = a && a.me(); const list = OC.pub ? OC.pub20 : OC.msgs;
  if (!list.length) return `<p class="iba-oc-empty">${OC.pub ? 'No public messages today. Everyone in the system will see what you write here.' : 'No messages yet. Only ' + esc(OC.with ? OC.with.name : '') + ' will see this.'}</p>`;
  return list.map((m) => { const mine = me && String(m.fromKey) === String(me.key); const t = Number(m.ts) ? new Date(Number(m.ts)) : null;
    return `<div class="iba-oc-m${mine ? ' me' : ''}">${OC.pub && !mine ? `<i>${esc(m.fromName || '')}</i>` : ''}<span>${esc(m.text || '')}</span>${t ? `<time>${t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>` : ''}</div>`; }).join('');
}
function ocInput(cls) { return `<form class="${cls}" autocomplete="off"><input maxlength="${OC_MAX}" placeholder="${OC.pub ? 'Say to everyone…' : 'Message ' + esc(OC.with ? OC.with.name : '') + '…'}"><small>0/${OC_MAX}</small><button type="submit">Send</button></form>`; }
function ocPaint() {
  if (OC.win) { const b = OC.win.querySelector('.iba-oc-body'); if (b) { b.innerHTML = ocLines(); b.scrollTop = b.scrollHeight; } }
  ocPills();
}
function ocRender() {
  const host = Q('.iba-off-stage'); if (!host) return;
  if (OC.win) { OC.win.remove(); OC.win = null; } const old = Q('.iba-oc-bar'); if (old) old.remove();
  if (OC.tucked) { // B: one slim typing line above the Command box
    const bar = document.createElement('div'); bar.className = 'iba-oc-bar' + (OC.pub ? ' pub' : '');
    bar.innerHTML = `<span class="iba-oc-face">${ocFace(OC.pub ? null : OC.with)}</span>${ocSwitch()}${ocInput('iba-oc-f')}${ocTeams() ? '<button type="button" data-oc="call" title="Teams call">📞</button>' : ''}<button type="button" data-oc="open" title="Show the whole conversation">▢</button><button type="button" data-oc="x" title="Close the chat">✕</button>`;
    Q('.iba-off-stagewrap').insertBefore(bar, Q('.iba-off-cmd')); ocBind(bar); ocPills(); ocBarPlace(bar); return; }
  const w = document.createElement('div'); w.className = 'iba-oc-win' + (OC.pub ? ' pub' : ''); w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', 'Chat with ' + ocTitle());
  w.innerHTML = `<header><span class="iba-oc-face">${ocFace(OC.pub ? null : OC.with)}</span><b>${esc(ocTitle())}</b>${ocSwitch()}${ocTeams() ? '<button type="button" data-oc="call" title="Teams call">📞</button>' : ''}<button type="button" data-oc="tuck" title="Minimize: keep only the typing line, replies pop up over their head">–</button><button type="button" data-oc="x" title="Close">✕</button></header>
    <div class="iba-oc-body"></div>${ocInput('iba-oc-f')}<footer>${OC.with && !OC.pub ? '<button type="button" data-oc="full">Open in Messages</button>' : ''}<span class="iba-oc-left"></span></footer>`;
  // p261 (martin): the window covered his face when it opened beside the person. It now docks in the
  // bottom-right corner (the camera keeps the avatar in the middle), and stays where he drags it.
  const hb = host.getBoundingClientRect(); let W0 = 300, H0 = 330; const pos = ocPref('pos');
  const free = ocFree(hb); // the open floor: left of the side panel, above the Command box
  let x = free.r - W0 - 12, y = free.b - H0 - 10;
  const side = [Q('.hud-panel:not([hidden])'), Q('.iba-off-side')].find((e) => e && e.offsetParent && e.getBoundingClientRect().width), sr = side ? side.getBoundingClientRect() : null; // p482: the Team list (or the side panel)
  if (OC.dock && sr && sr.width && sr.left - hb.left > 360) { // p482: docked next to the Team list, same height
    W0 = 340; H0 = Math.max(330, Math.round(sr.height)); x = sr.left - hb.left - W0 - 12; y = sr.top - hb.top;
    w.classList.add('dock'); w.style.width = W0 + 'px'; w.style.height = H0 + 'px';
  } else if (pos && isFinite(pos.rx) && isFinite(pos.ry)) { x = pos.rx * (hb.width - W0); y = pos.ry * (hb.height - H0); }
  const fit = () => { x = Math.max(8, Math.min(hb.width - W0 - 8, x)); y = Math.max(8, Math.min(hb.height - H0 - 8, y)); w.style.left = x + 'px'; w.style.top = y + 'px'; };
  fit(); host.appendChild(w); OC.win = w; ocBind(w);
  const hd = w.querySelector('header'); hd.title = 'Drag to move the chat';
  hd.addEventListener('pointerdown', (e) => { if (e.button !== 0 || e.target.closest('button') || w.classList.contains('dock')) return; e.preventDefault(); e.stopPropagation();
    const sx = e.clientX - x, sy = e.clientY - y; hd.setPointerCapture(e.pointerId); w.classList.add('moving');
    const mv = (ev) => { x = ev.clientX - sx; y = ev.clientY - sy; fit(); };
    const up = () => { hd.removeEventListener('pointermove', mv); hd.removeEventListener('pointerup', up); hd.removeEventListener('pointercancel', up); w.classList.remove('moving');
      ocPref('pos', { rx: x / Math.max(1, hb.width - W0), ry: y / Math.max(1, hb.height - H0) }); };
    hd.addEventListener('pointermove', mv); hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up); }); ocPaint(); ocLeft(); setTimeout(() => { const i = w.querySelector('input'); if (i) i.focus(); }, 30);
}
function ocLeft() { const a = ocApi(); const el = OC.win && OC.win.querySelector('.iba-oc-left'); if (el && a) { const k = OC.pub ? 'u' : 'p'; el.textContent = a.capLeft(k) + ' of ' + a.caps[k] + ' left today'; } }
async function ocSend(text) {
  const a = ocApi(); const t = String(text || '').trim().slice(0, OC_MAX); if (!t) return false;
  if (!a) { log('The chat is not loaded on this page, so nothing was sent.'); return false; }
  try {
    if (OC.pub) { const ok = await a.sendPublic(t); if (ok === false) { log('Not sent: the daily public limit is used up.'); return false; } }
    else { if (!OC.with) { log('Right-click a person and pick <b>Chat</b> first.'); return false; } if (a.capLeft('p') <= 0) { log('Not sent: the daily private limit is used up.'); return false; } const tid = ocTid(); await a.send(String(OC.with.key), OC.with.full || OC.with.name, t); a.typingStop(tid); }
    ocLeft(); return true;
  } catch (e) { log('Message not sent: ' + esc(e.message || e)); return false; }
}
function ocBind(el) {
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-oc]'); if (!b) return; const k = b.dataset.oc;
    if (k === 'x') return ocClose();
    if (k === 'call') { const m = ocTeams(); if (m) ibaTeamsCall(m); return; } // p269
    if (k === 'tuck') { OC.tucked = true; OC.mode = 'cmd'; ocPref('min', true); return ocRender(); } // the slim line types the chat; the Command box goes back to commands
    if (k === 'open') { OC.tucked = false; ocPref('min', false); OC.mode = OC.pub ? 'pub' : 'dm'; return ocRender(); }
    if (k === 'full') { const p = OC.with; ocClose(); return chatWith(p); }
    if (k === 'pub' || k === 'priv') { if (k === 'priv' && !OC.with) return; OC.pub = k === 'pub'; if (!OC.tucked) OC.mode = OC.pub ? 'pub' : 'dm'; if (OC.pub) ocWatchPublic(); return ocRender(); } });
  const f = el.querySelector('.iba-oc-f'); if (!f) return; const i = f.querySelector('input'), c = f.querySelector('small');
  i.addEventListener('input', () => { c.textContent = i.value.length + '/' + OC_MAX; const a = ocApi(); if (a && !OC.pub && OC.with) a.typing(ocTid()); });
  i.addEventListener('keydown', (e) => e.stopPropagation()); // office shortcuts (R, Del, arrows) never fire while typing
  f.addEventListener('submit', async (e) => { e.preventDefault(); const v = i.value; if (!v.trim()) return; i.value = ''; c.textContent = '0/' + OC_MAX; if (!(await ocSend(v))) i.value = v; });
}
function ocOpen(p, pub, at, dock) {
  if (!ocApi()) { log('The chat is not loaded on this page.'); return; }
  OC.at = at || OC.at; OC.tucked = !!ocPref('min'); // p261: opens minimized if he left it minimized last time
  // p482 (martin): Chat in the Team list opens the chat as a panel to the LEFT of the Team list; Chat from a person's
  // wheel (walking / Overview) opens the chat window on the open floor, never the slim line beside his character
  OC.dock = !!dock; if (dock || at) OC.tucked = false;
  if (p && !p.me && p.key != null) { if (!OC.with || String(OC.with.key) !== String(p.key)) { OC.with = p; ocWatchThread(); } OC.pub = !!pub; }
  else OC.pub = true;
  OC.mode = OC.tucked ? 'cmd' : (OC.pub ? 'pub' : 'dm'); ocWatchPublic(); ocRender();
  if (OC.tucked) setTimeout(() => { const i = Q('.iba-oc-bar input'); if (i) i.focus(); }, 30);
}
// p261: the stage runs under the side panel and the Command box, so keep the chat out of both
function ocFree(hb) { let r = hb.width, b = hb.height;
  const side = Q('.iba-off-side'), cmd = Q('.iba-off-cmd');
  if (side && side.offsetParent) { const sr = side.getBoundingClientRect(); if (sr.width && sr.left > hb.left + 200 && sr.left < hb.right) r = sr.left - hb.left; }
  if (cmd) { const cr = cmd.getBoundingClientRect(); if (cr.height && cr.top > hb.top + 200 && cr.top < hb.bottom) b = cr.top - hb.top; }
  return { r, b }; }
// p261: the minimized typing line sits just above the Command box (the real office floats the box over the stage)
function ocBarPlace(bar) { const cmd = Q('.iba-off-cmd'); if (!bar || !cmd || !bar.isConnected) return;
  if (getComputedStyle(cmd).position !== 'absolute') { bar.classList.remove('float'); return; }
  bar.classList.add('float'); const pr = bar.parentElement.getBoundingClientRect(), cr = cmd.getBoundingClientRect();
  let l = cr.left; const z = Q('.iba-real-zoom'); // keep the view buttons (Overview, Walking-in, +/-) clear
  if (z && z.offsetParent) { const zr = z.getBoundingClientRect(); if (zr.bottom > cr.top - 52 && zr.top < cr.top) l = Math.max(l, zr.right + 10); }
  bar.style.left = (l - pr.left) + 'px'; bar.style.width = Math.max(260, Math.min(620, cr.right - l)) + 'px'; bar.style.bottom = (pr.bottom - cr.top + 6) + 'px'; }
window.addEventListener('resize', () => ocBarPlace(Q('.iba-oc-bar')));
// p269 (martin): start the call straight in the Teams app (msteams: link, no browser tab). Chrome asks once
// "Open Microsoft Teams?" - tick "Always allow". No Teams app on this PC: the Teams web page opens instead.
function ibaTeamsCall(m) {
  const web = 'https://teams.microsoft.com/l/call/0/0?users=' + encodeURIComponent(m);
  let left = false; const off = () => { left = true; }; window.addEventListener('blur', off, { once: true });
  const a = document.createElement('a'); a.href = 'msteams:/l/call/0/0?users=' + encodeURIComponent(m); a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => { window.removeEventListener('blur', off); if (!left && !document.hidden) window.open(web, '_blank', 'noopener'); }, 2500);
  try { log('Calling in Teams: ' + esc(m)); } catch (_) {}
}
window.ibaTeamsCall = ibaTeamsCall;
// p269 (martin): Teams call from the office chat (private chat only): the person's IBA email from the user list
function ocTeams() { if (OC.pub || !OC.with || OC.with.key == null) return '';
  try { const all = typeof getApproversDataSafe === 'function' ? getApproversDataSafe() : {}; const r = all && all[OC.with.key];
    const m = String((r && r.Email) || '').trim().toLowerCase(); return /^[^\s@]+@iba\.com\.qa$/.test(m) ? m : ''; } catch (_) { return ''; } }
// p261: chat window place + minimized, remembered on this PC
function ocPref(k, v) { const K = 'iba-office-chat-v1'; let o = {}; try { o = JSON.parse(localStorage.getItem(K) || '{}') || {}; } catch (_) {}
  if (arguments.length < 2) return o[k]; o[k] = v; try { localStorage.setItem(K, JSON.stringify(o)); } catch (_) {} return v; }
function ocClose() { if (OC.win) OC.win.remove(); OC.win = null; const bar = Q('.iba-oc-bar'); if (bar) bar.remove(); OC.tucked = false; const a = ocApi(); if (a && OC.with) a.typingStop(ocTid()); ocStopThread(); OC.with = null; OC.pub = false; OC.mode = 'cmd'; ocPills(); }
// the Command box: Command / 🔒 Private / 📢 Public pills
function ocPills() {
  const f = Q('.iba-off-cmd'); if (!f) return; let g = f.querySelector('.iba-oc-pills');
  if (!g) { g = document.createElement('span'); g.className = 'iba-oc-pills'; f.insertBefore(g, f.querySelector('input'));
    g.addEventListener('click', (e) => { const b = e.target.closest('[data-pill]'); if (!b) return; const k = b.dataset.pill;
      if (k === 'dm' && !OC.with) { log('Right-click a person and pick <b>Chat</b> to choose who gets the private message.'); return; }
      OC.mode = k; if (k === 'pub') { OC.pub = true; ocWatchPublic(); } else if (k === 'dm') OC.pub = false; if (OC.win || OC.tucked) ocRender(); else ocPills(); Q('#iba-off-in').focus(); }); }
  const lab = f.querySelector('label'); if (lab) lab.hidden = true;
  g.innerHTML = [['cmd', GUEST ? 'Search' : 'Command'], ['dm', '🔒 ' + (OC.with ? esc(OC.with.name) : 'Private')], ['pub', '📢 Public']].map(([k, t]) => `<button type="button" data-pill="${k}" class="${OC.mode === k ? 'on' : ''}">${t}</button>`).join('');
  const i = Q('#iba-off-in'); if (!i) return;
  if (OC.mode === 'cmd') { i.removeAttribute('maxlength'); i.placeholder = i.dataset.ph || i.placeholder; }
  else { if (!i.dataset.ph) i.dataset.ph = i.placeholder; i.maxLength = OC_MAX; i.placeholder = OC.mode === 'pub' ? 'Say to everyone (200 characters)…' : 'Message ' + (OC.with ? OC.with.name : '') + ' (200 characters)…'; }
}
let wheelAt = null;
window.ibaOfficeWheel = (name, cx, cy) => {
  wheelAt = [cx, cy];
  hideWheel(); hideGoMenu(); if (root.hidden) return false; const p = people.find((q) => q.name === name); if (!p) return false;
  const items = wheelItems(p), R = items.length > 5 ? 96 : 88, host = Q('.iba-off-stage'), hb = host.getBoundingClientRect();
  const x = Math.min(hb.width - R - 50, Math.max(R + 50, cx - hb.left)), y = Math.min(hb.height - R - 40, Math.max(R + 40, cy - hb.top));
  const face = faceUrl(p.me ? '@me' : p.name), c = BOTS.includes(p) ? BOTC[p.name] : p.me ? '#E3C98A' : '#8FB3D9';
  wheel = document.createElement('div'); wheel.className = 'iba-off-wheel'; wheel.setAttribute('role', 'menu'); wheel.style.left = x + 'px'; wheel.style.top = y + 'px'; wheel.style.setProperty('--c', c);
  wheel.innerHTML = `<div class="iba-off-wheel-mid">${face ? `<img src="${face}" alt="">` : `<b>${esc(String(p.name || '?')[0])}</b>`}<span>${esc(p.me ? 'You' : (p.full || p.name))}</span></div>`
    + items.map(([k, ic, lab], i) => { const a = Math.PI / 2 + (i + 1) / (items.length + 1) * Math.PI * 2; return `<button type="button" role="menuitem" data-wh="${k}" style="left:${(Math.cos(a) * R).toFixed(1)}px;top:${(Math.sin(a) * R).toFixed(1)}px;animation-delay:${i * 25}ms"><i>${ic}</i><span>${esc(lab)}</span></button>`; }).join('');
  host.appendChild(wheel);
  wheel.addEventListener('click', (e) => { const b = e.target.closest('[data-wh]'); if (!b) return; const k = b.dataset.wh; hideWheel(); wheelDo(p, k); });
  wheel.addEventListener('contextmenu', (e) => e.preventDefault());
  return true;
};
document.addEventListener('pointerdown', (e) => { if (wheel && !wheel.contains(e.target)) hideWheel(); }, true);
document.addEventListener('keydown', (e) => { if (wheel && e.key === 'Escape') hideWheel(); });
// your own avatar / a bot avatar in the office
function openPersonDesk(p, active = false) {
  openPersonOld(p);
  if (!p.me || !isSuperNow()) return;
  const tools = document.createElement('div');
  tools.className = 'iba-off-trayhead';
  tools.innerHTML = '<b>Under Review tools</b><button type="button" class="iba-off-sm" data-desk-tool="csv">Copy Under Review CSV</button><button type="button" class="iba-off-sm" data-desk-tool="queue">Add Waiting POs to Pull Out</button><button type="button" class="iba-off-sm" data-desk-tool="open">Open PO Pull Out</button>';
  tools.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-desk-tool]');
    if (!button || !isSuperNow() || root.hidden) return;
    const action = button.dataset.deskTool;
    if (action === 'csv') { exportRinaCsv(); return; }
    const file = window.ibaPoFile;
    if (!file?.openList) { log('The PO Pull Out list is unavailable.'); return; }
    button.disabled = true;
    try {
      if (action === 'queue') {
        const waiting = runWaiting();
        if (!waiting.length) { log('There are no invoices waiting for PDFs.'); return; }
        const eligible = await openCollectedPullOut(waiting);
        if (!eligible) log('No waiting POs could be added. Check Progress-PO or open the pull-out list manually.');
      } else {
        await file.openList({ host: root });
      }
    } catch (error) {
      console.warn('Office: desk tool failed', error);
      log('Could not open the PO Pull Out list. Please try again.');
    } finally { button.disabled = false; }
  });
  const body = Q('.iba-off-popb');
  const desk = document.createElement('div');
  desk.append(...body.childNodes);
  const tasks = document.createElement('div');
  tasks.hidden = true;
  const tabs = document.createElement('div');
  tabs.className = 'iba-off-tabs';
  tabs.innerHTML = '<button type="button" class="on" aria-pressed="true">Desk</button><button type="button" aria-pressed="false">Active Tasks</button>';
  const [deskTab, taskTab] = tabs.children;
  const selectTasks = (selected) => {
    desk.hidden = selected;
    tasks.hidden = !selected;
    deskTab.classList.toggle('on', !selected);
    taskTab.classList.toggle('on', selected);
    deskTab.setAttribute('aria-pressed', String(!selected));
    taskTab.setAttribute('aria-pressed', String(selected));
    if (selected) loadDeskTasks(tasks);
  };
  deskTab.addEventListener('click', () => selectTasks(false));
  taskTab.addEventListener('click', () => selectTasks(true));
  tasks.addEventListener('click', (event) => handleDeskTask(tasks, event.target.closest('button')));
  body.append(tabs, tools, desk, tasks);
  if (active) selectTasks(true);
}

const DESK_TASK_GROUPS = ['SRV Done', 'In Process', 'CEO Approval'];
async function loadDeskTasks(panel) {
  if (!isSuperNow() || root.hidden || panel.dataset.loading) return;
  panel.dataset.loading = '1';
  panel.textContent = 'Loading your Active Tasks…';
  try {
    const work = window.ibaMyWork && await window.ibaMyWork(8000);
    if (!panel.isConnected || root.hidden || !isSuperNow()) return;
    const tasks = work?.tasks || [];
    panel.deskTasks = tasks;
    const renderGroup = (label, matches) => {
      const items = tasks.map((task, index) => matches(task) ? mwTaskLi(task, index) : '').filter(Boolean);
      return items.length ? `<h4>${label} (${items.length})</h4><ul class="iba-off-mw">${items.join('')}</ul>` : '';
    };
    const groups = DESK_TASK_GROUPS.map((status) => renderGroup(status, (task) => norm(task.status) === norm(status)));
    groups.push(renderGroup('Other Active Tasks', (task) => !DESK_TASK_GROUPS.some((status) => norm(task.status) === norm(status))));
    const refresh = '<button type="button" class="iba-off-sm" data-desk-refresh>Refresh Active Tasks</button>';
    panel.innerHTML = refresh + (groups.join('') || (work ? '<p>No Active Tasks assigned to you.</p>' : '<p>Your Active Tasks are unavailable. Try Refresh.</p>'));
  } catch (error) {
    console.warn('Office: Active Tasks unavailable', error);
    panel.innerHTML = '<p>Could not load your Active Tasks.</p><button type="button" class="iba-off-sm" data-desk-refresh>Try again</button>';
  } finally { delete panel.dataset.loading; }
}
async function handleDeskTask(panel, button) {
  if (!button || !isSuperNow() || root.hidden) return;
  if (button.hasAttribute('data-desk-refresh')) return loadDeskTasks(panel);
  const actions = window.ibaTaskActions;
  if (button.dataset.taskAct && actions) return actions.run(button);
  const task = panel.deskTasks?.[Number(button.dataset.mi ?? button.dataset.mwOpen)];
  if (!task) return;
  const kind = button.dataset.mwPdf;
  if (kind && window.ibaPdfPanel) {
    return window.ibaPdfPanel.open({ kind, name: kind === 'INV' ? task.invName : task.srvName, po: task.po, site: task.site, invEntryID: task.invEntryID || '', title: `${kind} · PO ${task.po}` });
  }
  if (button.dataset.mwOpen !== undefined && actions) {
    close();
    actions.open({ key: task.key, po: task.po, ref: task.ref, kind: task.kind, status: task.status });
  }
}

// ==========================================================================
// 18.0.0 patch 157 (martin): right-click (no drag) on the floor = "Go here". Your avatar walks there and
// the office shows where you are ("In the Lounge · 2:10 PM"). Same "I'm in" save as Lunch / Toilet.
// ==========================================================================
let goMenu = null;
function nearFree(x, y) { for (let r = 0; r <= 3; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) { const a = x + dx, b = y + dy; if ((Math.abs(dx) === r || Math.abs(dy) === r) && walkable(a, b)) return [a, b]; } return null; }
function roomAtTile(x, y) { return ROOMS.find((r) => r.id !== 'plaza' && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) || ROOMS.find((r) => r.id === 'plaza'); }
function hideGoMenu() { if (goMenu) { goMenu.remove(); goMenu = null; } }
window.ibaOfficeGoMenu = (x, y, cx, cy) => {
  hideGoMenu(); if (root.hidden) return; const me = staff.find((p) => p.me); if (!me || me.inside === false) { log('You are not in the office right now, so your avatar cannot walk.'); return; }
  const to = nearFree(x, y); const room = roomAtTile(x, y); const own = room && room.id === me.room; const rn = room && room.id === 'plaza' ? 'the hall' : (room ? roomName(room) : 'there');
  goMenu = document.createElement('div'); goMenu.className = 'iba-off-gomenu'; goMenu.setAttribute('role', 'menu');
  goMenu.innerHTML = `<b>${esc(own ? 'Your office' : rn)}</b>` + (to ? `<button type="button" role="menuitem" data-go="here">${own ? 'Go back to my desk' : 'Go here'}</button>` : '<span>Can\'t stand there.</span>') + (myAway && !own ? '<button type="button" role="menuitem" data-go="back">Back to my desk</button>' : '') + '<button type="button" role="menuitem" data-go="x">Cancel</button>';
  const host = Q('.iba-off-stage'), hb = host.getBoundingClientRect(); goMenu.style.left = Math.min(hb.width - 180, Math.max(4, cx - hb.left)) + 'px'; goMenu.style.top = Math.min(hb.height - 120, Math.max(4, cy - hb.top)) + 'px';
  host.appendChild(goMenu);
  goMenu.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (!b) return; const g = b.dataset.go; hideGoMenu();
    if (g === 'back' || (g === 'here' && own)) { setAway(null); return; }
    if (g !== 'here' || !to) return;
    const what = room && /^wc/.test(room.id) ? 'toilet' : room && room.id === 'meet' ? 'meeting' : room && room.id === 'pantry' ? 'lunch' : 'room';
    setAway(what, what === 'room' ? { room: room ? room.id : 'plaza', x: to[0], y: to[1] } : (what === 'lunch' || what === 'meeting') ? { x: to[0], y: to[1] } : null); });
};
document.addEventListener('pointerdown', (e) => { if (goMenu && !goMenu.contains(e.target)) hideGoMenu(); }, true);


// ==========================================================================
// 18.0.0 patch 172 (martin): GUEST office for the people Irwin ticks in Skill access ("IBA Office (guest)",
// system_settings/skill_access/iba_office). Pilot: COO, Finance Manager and 2 normal users.
// - Their desk = THEIR OWN tasks only: the same Active Task + Inventory Active Job lists the Now brief uses
//   (window.ibaMyWork in iba-assistant.js). Those are already in memory after sign-in: no new Firebase reads.
// - Buttons = exactly what they can already do in Active Task (Approve / Reject, SRV Done, Process = Forward / Hold ...,
//   window.ibaTaskActions) and Open in Active Job for transfers. INV / SRV open in the PDF side panel from their own
//   synced DC Files folder (js/iba-1800-pdfpanel.js p172).
// - No bots, no Setup / Build / Characters, no cabinets of other people's work, no Ready to Print.
// - Firebase while open: office setup (system_settings/office_v1, once), presence + office chat (chat database),
//   "I'm in" (office_away). A few KB, same as the chat.
// ==========================================================================
function isSuperNow() { try { if (window.ibaTestAs) return false; return typeof imIsCurrentUserSuperAdmin === 'function' && !!imIsCurrentUserSuperAdmin(); } catch (_) { return false; } }
function guestOk() { try { return !isSuperNow() && !!(window.ibaOfficeGuest && window.ibaOfficeGuest()); } catch (_) { return false; } }
async function loadMyWork(quiet) {
  if (mwBusy) return; mwBusy = true; if (!quiet) paintMyWork(true);
  try { const w = window.ibaMyWork ? await window.ibaMyWork(quiet ? 3000 : 15000) : null; if (w) { myWork = w; mwAt = Date.now(); } }
  catch (e) { console.warn('Office guest: my work', e); }
  finally { mwBusy = false; }
  guestCounts(); paintMyWork(true);
}
const mwSt = (c, x) => !!(c && c.st && c.st.some((v) => norm(v) === norm(x.status)));
function guestCounts() { const t = (myWork && myWork.tasks) || []; cabNewN = CABS.map((c) => (c.st ? t.filter((x) => mwSt(c, x)).length : 0)); cabN = cabNewN.slice(); }
function mwMatch(x, q) { return !q || [x.po, x.ref, x.vendor, x.site, x.status, x.attention, x.control, x.product, x.from, x.to, x.step, x.type, x.requestor].some((v) => norm(v).includes(q)); }
function mwAge(at) { const d = at ? Math.floor((Date.now() - Number(at)) / 864e5) : null; return d === null || !isFinite(d) ? '' : d <= 0 ? 'today' : d === 1 ? '1 day' : d + ' days'; }
function mwTaskLi(x, i) {
  const acts = (window.ibaTaskActions && window.ibaTaskActions.html(x)) || '';
  const pdf = window.ibaPdfPanel ? [['INV', x.invName], ['SRV', x.srvName]].filter(([kind, name]) => kind === "INV" || hasPdf(name)).map(([kind, name]) => `<button type="button" class="iba-off-pdf" data-mw-pdf="${kind}" data-mi="${i}"${hasPdf(name) ? '' : ' disabled title="No invoice scan"'}>${kind}</button>`).join('') : '';
  const bits = [x.status, x.site ? 'Site ' + x.site : '', x.amount ? 'QAR ' + money(x.amount) : '', mwAge(x.at)].filter(Boolean).map(esc).join(' · ');
  return `<li class="iba-off-mw-row"><div class="iba-ai-grow"><b>PO ${esc(x.po)}${x.ref ? ' · ' + esc(x.ref) : ''}</b>${x.vendor ? `<span class="iba-off-mw-v">${esc(x.vendor)}</span>` : ''}<small>${bits}</small></div>`
    + `<div class="iba-off-mw-b">${pdf}${acts}<button type="button" class="iba-ai-mini" data-mw-open="${i}" title="Open it in Active Task">Open</button></div></li>`;
}
function mwJobLi(x) {
  const bits = [x.step, x.from || x.to ? (x.from || '?') + ' → ' + (x.to || '?') : '', x.qty ? 'Qty ' + x.qty : '', x.requestor ? 'by ' + x.requestor : '', mwAge(x.at)].filter(Boolean).map(esc).join(' · ');
  return `<li class="iba-off-mw-row"><div class="iba-ai-grow"><b>${esc(x.type || 'Transfer')} ${esc(x.control)}</b>${x.product ? `<span class="iba-off-mw-v">${esc(x.product)}</span>` : ''}<small>${bits}</small></div>`
    + `<div class="iba-off-mw-b"><button type="button" class="iba-ai-mini is-main" data-mw-job="${esc(x.control)}" title="Approve or do the next step in Inventory Active Job">Open in Active Job</button></div></li>`;
}
function paintMyWork(force) {
  const box = Q('.iba-off-bt-body'); if (!box) return;
  const a = document.activeElement; if (!force && a && box.contains(a) && a.tagName === 'INPUT') return;
  const q = norm(mwQ), all = (myWork && myWork.tasks) || [], jobsAll = (myWork && myWork.jobs) || [];
  const tasks = all.filter((x) => (!mwCab || mwSt(mwCab, x)) && mwMatch(x, q)), jobs = mwCab ? [] : jobsAll.filter((x) => mwMatch(x, q));
  mwShown = tasks.slice(0, 120);
  const profile = staff.some((person) => person.me) ? '<button type="button" class="iba-off-port" data-mw-look title="Change your character" aria-label="Change your character">' + av('@me', '#E3C98A') + '</button>' : '';
  const head = `<div class="iba-off-mw-h">${profile}<b>My work</b><span>${all.length} invoice task${all.length === 1 ? '' : 's'} · ${jobsAll.length} transfer${jobsAll.length === 1 ? '' : 's'}${mwAt ? ' · ' + ampm(mwAt) : ''}</span><button type="button" class="iba-ai-mini" data-mw-refresh title="Show the latest from your Active Task (no download)">Refresh</button></div>`
    + `<div class="iba-off-mw-s"><input type="search" placeholder="Search my work: PO, vendor, site, status" value="${esc(mwQ)}" aria-label="Search my work"></div>`
    + (mwCab ? `<div class="iba-off-mw-f">Cabinet: <b>${esc(mwCab.title.split('·').pop().trim())}</b> <button type="button" data-mw-all>Show all</button></div>` : '');
  let body;
  const noInv = (() => { try { return !!(window.ibaPageAccess && window.ibaPageAccess.data && window.ibaPageAccess.data('invoice') === false); } catch (_) { return false; } })(); // p542: HR-only etc.
  if (!myWork && noInv) body = `<p class="iba-off-mw-e">No invoice or job tasks for you.</p>`;
  else if (!myWork) body = `<p class="iba-off-mw-e">${mwBusy ? 'Reading your Active Task…' : 'Your task list is still loading after sign-in. Press Refresh in a moment.'}</p>`;
  else if (!tasks.length && !jobs.length) body = `<p class="iba-off-mw-e">${q || mwCab ? 'Nothing found in your work.' : 'Nothing waiting for you. Well done!'}</p>`;
  else body = (mwShown.length ? `<h4>Invoices (${tasks.length})</h4><ul class="iba-off-mw">${mwShown.map(mwTaskLi).join('')}</ul>` : '')
    + (jobs.length ? `<h4>Transfers (${jobs.length})</h4><ul class="iba-off-mw">${jobs.slice(0, 80).map(mwJobLi).join('')}</ul>` : '');
  box.innerHTML = head + body;
  const inp = box.querySelector('.iba-off-mw-s input');
  inp.addEventListener('input', () => { mwQ = inp.value; const pos = inp.selectionStart; paintMyWork(true); const n = Q('.iba-off-mw-s input'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (_) {} } });
}
function guestTabs() {
  const tabs = Q('.iba-off-bt-tabs');
  if (tabs) {
    Q('.iba-off-profile-slot').replaceChildren();
    tabs.querySelectorAll('[data-bt-tab]').forEach((button) => button.remove());
    tabs.insertAdjacentHTML('afterbegin', '<button type="button" class="on" data-bt-tab="mw">My work</button>');
  }
  const i = Q('#iba-off-in'); if (i) { i.dataset.ph = 'Search my work: PO, vendor, site, status'; i.placeholder = i.dataset.ph; }
}
async function guestClick(t) {
  if (t.hasAttribute('data-mw-look')) { const me = staff.find((person) => person.me); if (me) window.ibaOffice3DLooks?.(me); return true; }
  if (t.dataset.mwRefresh !== undefined) { loadMyWork(false); return true; }
  if (t.dataset.mwAll !== undefined) { mwCab = null; paintMyWork(true); return true; }
  if (t.dataset.mwPdf) { const x = mwShown[+t.dataset.mi]; if (!x || !window.ibaPdfPanel) return true; const k = t.dataset.mwPdf;
    window.ibaPdfPanel.open({ kind: k, name: k === 'INV' ? x.invName : x.srvName, po: x.po, site: x.site, invEntryID: x.invEntryID || '', title: `${k} · PO ${x.po}${x.ref ? ' · ' + x.ref : ''}` }); return true; }
  if (t.dataset.mwOpen) { const x = mwShown[+t.dataset.mwOpen]; if (x && window.ibaTaskActions) { close(); window.ibaTaskActions.open({ key: x.key, po: x.po, ref: x.ref, kind: x.kind, status: x.status }); } return true; }
  if (t.dataset.mwJob) { const c = t.dataset.mwJob; close(); if (window.ibaTaskActions && window.ibaTaskActions.openJob) window.ibaTaskActions.openJob(c); return true; }
  if (t.dataset.taskAct) { if (window.ibaTaskActions) { await window.ibaTaskActions.run(t); setTimeout(() => loadMyWork(true), 1500); } return true; }
  return false;
}
async function openGuest() {
  if (!cfg) await loadCfg();
  if (!mySetupRoom() && !canOverview()) {
    (window.ibaToast || window.alert)('Ask the Super Admin to assign you a room in Office Setup.');
    return;
  }
  BOTS.forEach((b) => { b.hidden = true; b.busy = true; }); guestTabs();
  if (!staticDone) { drawStatic(sc); staticDone = true; }
  root.hidden = false; document.body.classList.add('iba-office-on');
  if (window.ibaOffice3DInit) { try { window.ibaOffice3DInit(window.ibaOffice3DState()); } catch (e) { console.error('Office 3D could not start', e); log('The 3D office could not start. Check that WebGL is available.'); } }
  if (!running) { running = true; last = 0; raf = requestAnimationFrame(loop); }
  paintMyWork(true);
  await loadPresence(true); try { ocPills(); ocWatchPublic(); } catch (_) {}
  liveStart(); // p250
  // p176 (martin): guests make NO timed Firebase reads. Online / offline comes live from IBA chat (presence watch, re-painted here);
  // new tasks: loadMyWork re-reads the Active Task / Active Job lists the app already keeps in memory (no download).
  timers.push(setInterval(() => { if (!document.hidden) { try { presApply(true); } catch (_) {} } }, 60000), setInterval(() => { if (!document.hidden) loadMyWork(true); }, 60000));
  if (!staff.some((p) => p.me)) zoom = 0; // not placed in a room yet (Irwin's Setup): the whole office
  cam = camTarget(); Q('.iba-off-load').hidden = true;
  deptFocusApply();
  await loadMyWork(false);
  if (!guestLogged) { guestLogged = true; log(`Welcome, <b>${esc(meName().split(/\s+/)[0])}</b>. Your desk on the right shows only your own tasks. A cabinet shows your tasks in that step. Right-click a person to chat.`); }
}

// ---------- open / close ----------
let timers = [], staticDone = false;
function allowed() { return isSuperNow() || guestOk(); } // p172: Super Admin = full office, Skill access 'IBA Office (guest)' = guest office
async function open() {
  if (!allowed()) return;
  GUEST = !isSuperNow(); root.classList.toggle('is-guest', GUEST);
  if (GUEST) return openGuest();
  if (!staticDone) { drawStatic(sc); staticDone = true; team(); paintSum(); }
  root.hidden = false; document.body.classList.add('iba-office-on');
  if (window.ibaOffice3DInit) { try { window.ibaOffice3DInit(window.ibaOffice3DState()); } catch (e) { console.error('Office 3D could not start', e); log('The 3D office could not start. Check that WebGL is available and the Three.js library loaded.'); } }
  if (!running) { running = true; last = 0; raf = requestAnimationFrame(loop); }
  timers.push(setInterval(idleTick, 3000), setInterval(paintSum, 5000));
  if (!setLoaded && !window.ibaOfficeViewOnly?.()) loadSet().then(() => paintBots(true)); // p428: no bot settings read on a phone
  if (!cfg) { await loadCfg(); log('Office opened.'); }
  deptFocusApply();
  await loadPresence(true); try { ocPills(); ocWatchPublic(); } catch (_) {}
  liveStart(); // p250
  timers.push(setInterval(() => { if (!document.hidden) loadPresence(false); }, 60000));
  cam = camTarget();
  if (window.ibaOfficeViewOnly?.()) { if (!viewOnlyTold) { viewOnlyTold = true; log('Phone: walk-around view only. Records, bots and automation stay on the desktop (no downloads here).'); } return; } // p428 (martin)
  if (!loadedAt || Date.now() - loadedAt > 120000) await loadData(); botsReport();
}
let viewOnlyTold = false;
function close() {
  if (invoiceTaskWindow?.open) invoiceTaskWindow.close();
  returnFromInvoiceMonitor();
  closeLoungeJukebox();
  window.ibaOfficeStopArmourCue?.();
  try { if (window.ibaOfficeInfo) window.ibaOfficeInfo.close(); } catch (_) {} // p163
  hideGoMenu(); root.hidden = true; document.body.classList.remove('iba-office-on'); hidePop();
  // p543 (martin: "HR closes the AI Office and lands on the login screen"): people sent straight into the office on
  // sign-in (HR only, no main pages) never left the login view underneath. Signed in = show the main system.
  try {
    const vis = (id) => { const e = document.getElementById(id); return !!(e && !e.classList.contains('hidden') && e.offsetParent !== null); };
    let signed = false; try { signed = !!(typeof currentApprover !== 'undefined' && currentApprover); } catch (_) {} signed = signed || !!window.currentApprover;
    if (signed && (vis('login-view') || vis('password-view')) && typeof window.ibaOpenShellPage === 'function') { void window.ibaOpenShellPage('dashboard'); }
  } catch (_) {}
  running = false; cancelAnimationFrame(raf); timers.forEach(clearInterval); timers = []; presUnwatch(); liveStop(); try { ocClose(); ocUnwatchAll(); } catch (_) {}
}
window.ibaOfficeLog = (h) => { try { log(h); } catch (_) {} }; // p161: Build mode tells you where it saved
window.ibaOffice3DState = () => ({ gw: GW, gh: GH, rooms: ROOMS, walls: WALLS, furniture: FURN, chairs: CHAIRS, people, cabs: CABS, door: DOOR, oct: OCT, plates: PLATES, counts: cabNewN, currentRoom: myRoom(), theme: officeTheme, zoom });
window.ibaOfficeIsGuest = () => GUEST; // p250
window.ibaOffice3DSelectKiosk = () => { if (GUEST) { if (window.ibaOfficeInfo) { window.ibaOfficeInfo.open(); return; } const i = Q('.iba-off-mw-s input'); if (i) i.focus(); log('<b>Info desk</b>: type a PO, vendor or site in <b>Search my work</b>.'); return; } /* p250: guests get IBA Information (own tasks + own sites) */ if (window.ibaOfficeInfo) { window.ibaOfficeInfo.open(); return; } btTab = 'bots'; btSel = 'ana'; paintBots(true); log('<b>Info desk</b>: type a vendor, PO or invoice no. and Ana shows where it is now.'); setTimeout(() => { const i = Q('.iba-off-ana input'); if (i) i.focus(); }, 80); };
window.ibaOfficeCanOpenHafizDrawer = () => !GUEST && isSuperNow();
const LOUNGE_TRACKS = {
  Pop: [['kJQP7kiw5Fk', 'Luis Fonsi ft. Daddy Yankee', 'Despacito'], ['09R8_2nJtjg', 'Maroon 5', 'Sugar'], ['ffxKSjUwKdU', 'Ariana Grande', 'no tears left to cry'], ['1ekZEVeXwek', 'Ariana Grande', 'Into You']],
  Rock: [['fJ9rUzIMcZQ', 'Queen', 'Bohemian Rhapsody'], ['btPJPFnesV4', 'Survivor', 'Eye of the Tiger']],
  OPM: [['EzjhC7LLfK8', 'ABS-CBN Star Music', 'OPM Hits That Don’t Quit'], ['o8keaeukpLY', 'ABS-CBN Star Music', 'New PPop Playlist']]
};
function loungeYouTubeSource(value) {
  let url;
  try { url = new URL(value); } catch (_) { return null; }
  if (url.protocol !== 'https:') return null;
  const short = url.hostname === 'youtu.be';
  if (!short && !['youtube.com', 'www.youtube.com', 'music.youtube.com', 'm.youtube.com'].includes(url.hostname)) return null;
  const video = short ? url.pathname.slice(1) : url.searchParams.get('v') || '';
  const list = url.searchParams.get('list') || '';
  if (list && !/^[A-Za-z0-9_-]{10,100}$/.test(list)) return null;
  if (video && !/^[A-Za-z0-9_-]{11}$/.test(video)) return null;
  return list || video ? { video, list } : null;
}
// p251 (martin): pick a genre and music plays with NO player showing: free internet radio (SomaFM, Radio Swiss),
// no YouTube, no adverts. While anything plays the 3D jukebox lights run (window.ibaOfficeMusicOn).
const LOUNGE_RADIO = [['🌴', 'Chill', 'https://ice1.somafm.com/groovesalad-128-mp3'], ['🍸', 'Lounge', 'https://ice1.somafm.com/secretagent-128-mp3'],
  ['🎷', 'Jazz', 'https://stream.srg-ssr.ch/m/rsj/mp3_128'], ['🎻', 'Classical', 'https://stream.srg-ssr.ch/m/rsc_de/mp3_128'], ['🎤', 'Pop', 'https://stream.srg-ssr.ch/m/rsp/mp3_128'],
  ['📼', '80s hits', 'https://ice1.somafm.com/u80s-128-mp3'], ['☕', 'Bossa nova', 'https://ice1.somafm.com/bossa-128-mp3'], ['🧠', 'Focus', 'https://ice1.somafm.com/dronezone-128-mp3']];
let loungeAudio = null;
function loungeRadioStop() { if (loungeAudio) { try { loungeAudio.pause(); loungeAudio.removeAttribute('src'); loungeAudio.load(); } catch (_) {} } window.ibaOfficeMusicOn = false; }
function closeLoungeJukebox() {
  const panel = Q('.iba-off-jukebox');
  loungeRadioStop(); // p251
  if (!panel) return;
  panel.cleanup();
  panel.remove();
}
function loungeSpotifySource(value) {
  const match = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|artist)\/([A-Za-z0-9]{22})(?:[?#].*)?$/i.exec(value);
  return match ? { kind: match[1].toLowerCase(), id: match[2] } : null;
}
function openLoungeJukebox() {
  if (root.hidden || Q('.iba-off-jukebox')) return;
  const lifetime = new AbortController();
  const dialog = document.createElement('section');
  dialog.cleanup = () => lifetime.abort();
  dialog.className = 'iba-off-jukebox';
  dialog.setAttribute('aria-label', 'Lounge jukebox');
  dialog.innerHTML = '<header><h3>Lounge jukebox</h3><button type="button" data-minimize aria-label="Minimize Jukebox" aria-pressed="false">−</button><button type="button" data-close aria-label="Close Jukebox">×</button></header>' +
    '<nav data-music-source aria-label="Music source"><button type="button" data-provider="radio">Radio</button><button type="button" data-provider="youtube">YouTube</button><button type="button" data-provider="spotify">Spotify</button></nav><nav data-genre aria-label="Music genre"></nav><form><label><span>Artist, song or YouTube link</span> <input type="search" required></label><button type="submit">Find</button></form>' +
    '<div data-results aria-live="polite"></div><iframe hidden title="Lounge jukebox" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>';
  const player = dialog.querySelector('iframe');
  const controls = dialog.querySelector('[data-genre]');
  const sourceControls = dialog.querySelector('[data-music-source]');
  const form = dialog.querySelector('form');
  const results = dialog.querySelector('[data-results]');
  let provider = 'radio';
  const radio = document.createElement('div'); radio.className = 'iba-off-radio'; radio.setAttribute('role', 'group'); radio.setAttribute('aria-label', 'Radio genre');
  const radioNow = document.createElement('p'); radioNow.className = 'iba-off-radio-now'; radioNow.setAttribute('aria-live', 'polite');
  radioNow.textContent = 'Pick a genre. Only the music plays, no player.';
  for (const [icon, name, url] of LOUNGE_RADIO) {
    const b = document.createElement('button'); b.type = 'button'; b.innerHTML = '<i aria-hidden="true">' + icon + '</i>' + esc(name); b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      window.ibaOfficeStopArmourCue?.(); player.hidden = true; player.removeAttribute('src');
      for (const x of radio.children) x.setAttribute('aria-pressed', String(x === b));
      if (!loungeAudio) { loungeAudio = new Audio(); loungeAudio.preload = 'none'; loungeAudio.volume = .5; }
      radioNow.textContent = 'Tuning in: ' + name + '…'; loungeAudio.src = url;
      loungeAudio.play().then(() => { window.ibaOfficeMusicOn = true; radioNow.textContent = '♪ Playing ' + name + ' radio'; })
        .catch(() => { window.ibaOfficeMusicOn = false; radioNow.textContent = name + ' could not play (blocked or offline). Try another genre.'; });
    });
    radio.append(b);
  }
  const radioStop = document.createElement('button'); radioStop.type = 'button'; radioStop.className = 'iba-off-radio-stop'; radioStop.textContent = 'Stop';
  radioStop.addEventListener('click', () => { loungeRadioStop(); for (const x of radio.children) x.setAttribute('aria-pressed', 'false'); radioNow.textContent = 'Stopped. Pick a genre to play again.'; });
  sourceControls.after(radio, radioNow, radioStop);
  function chooseProvider(selected) {
    provider = selected;
    const spotify = selected === 'spotify', isRadio = selected === 'radio';
    radio.hidden = radioNow.hidden = radioStop.hidden = !isRadio; form.hidden = isRadio;
    if (!isRadio) loungeRadioStop();
    controls.hidden = spotify || isRadio;
    form.querySelector('label span').textContent = spotify ? 'Spotify song, album, artist or playlist link' : 'Artist, song or YouTube link';
    form.querySelector('[type="submit"]').textContent = spotify ? 'Open' : 'Find';
    results.replaceChildren();
    for (const option of sourceControls.children) option.setAttribute('aria-pressed', String(option.dataset.provider === selected));
  }
  for (const option of sourceControls.children) option.addEventListener('click', () => chooseProvider(option.dataset.provider));
  chooseProvider(provider);
  function play(label, video, options = {}) {
    window.ibaOfficeStopArmourCue?.();
    for (const option of controls.children) option.setAttribute('aria-pressed', String(option.textContent === label));
    dialog.classList.remove('is-spotify');
    const url = new URL('https://www.youtube-nocookie.com/embed/' + video);
    url.searchParams.set('autoplay', '1');
    url.searchParams.set('playsinline', '1');
    for (const [key, value] of Object.entries(options)) url.searchParams.set(key, value);
    player.title = 'Lounge jukebox · ' + label;
    player.hidden = false;
    player.src = url.href; window.ibaOfficeMusicOn = true; // p251: jukebox lights
    clampPosition();
  }
  function playGenre(genre, first) {
    const tracks = LOUNGE_TRACKS[genre];
    const artist = tracks.find(([id]) => id === first)?.[1];
    const queue = tracks.filter(([id]) => id !== first);
    const ordered = [...queue.filter(([, performer]) => performer === artist), ...queue.filter(([, performer]) => performer !== artist)];
    const options = { playlist: ordered.map(([id]) => id).join(',') };
    play(genre, first, options);
  }
  for (const [genre, tracks] of Object.entries(LOUNGE_TRACKS)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = genre;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => playGenre(genre, tracks[0][0]));
    controls.append(button);
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    results.replaceChildren();
    const query = form.querySelector('input').value.trim();
    if (!query) return;
    const spotify = loungeSpotifySource(query);
    if (spotify) {
      chooseProvider('spotify');
      window.ibaOfficeStopArmourCue?.();
      for (const option of controls.children) option.setAttribute('aria-pressed', 'false');
      dialog.classList.add('is-spotify');
      player.title = 'Spotify · ' + spotify.kind;
      player.hidden = false;
      player.src = 'https://open.spotify.com/embed/' + spotify.kind + '/' + spotify.id; window.ibaOfficeMusicOn = true; // p251
      clampPosition();
      return;
    }
    const source = loungeYouTubeSource(query);
    if (source) {
      chooseProvider('youtube');
      play(source.list ? 'Playlist' : 'Song', source.video,
        source.list ? { listType: 'playlist', list: source.list } : {});
      return;
    }
    if (provider === 'spotify') {
      results.textContent = 'Paste a Spotify share link to play it here.';
      return;
    }
    const words = query.toLowerCase().split(/\s+/);
    for (const [genre, tracks] of Object.entries(LOUNGE_TRACKS)) {
      for (const [id, artist, title] of tracks) {
        const name = artist + ' · ' + title;
        if (!words.every(word => (name + ' ' + genre).toLowerCase().includes(word))) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = name;
        button.addEventListener('click', () => playGenre(genre, id));
        results.append(button);
      }
    }
    if (!results.children.length) results.textContent = 'No match in the built-in tracks. Paste a YouTube or Spotify link.';
  });
  const minimize = dialog.querySelector('[data-minimize]');
  function place(x, y) {
    const left = Math.max(0, Math.min(x, innerWidth - dialog.offsetWidth));
    const top = Math.max(0, Math.min(y, innerHeight - dialog.offsetHeight));
    dialog.style.left = left + 'px';
    dialog.style.top = top + 'px';
  }
  function clampPosition() {
    const box = dialog.getBoundingClientRect();
    place(box.left, box.top);
  }
  minimize.addEventListener('click', () => {
    const compact = dialog.classList.toggle('is-compact');
    minimize.setAttribute('aria-pressed', String(compact));
    minimize.setAttribute('aria-label', compact ? 'Expand Jukebox' : 'Minimize Jukebox');
    minimize.textContent = compact ? '+' : '−';
    clampPosition();
  });
  const header = dialog.querySelector('header');
  let drag = null;
  header.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.closest('button')) return;
    const box = dialog.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX - box.left, y: event.clientY - box.top };
    header.setPointerCapture(event.pointerId);
  });
  header.addEventListener('pointermove', (event) => {
    if (drag?.id === event.pointerId) place(event.clientX - drag.x, event.clientY - drag.y);
  });
  header.addEventListener('lostpointercapture', () => { drag = null; });
  dialog.querySelector('[data-close]').addEventListener('click', () => closeLoungeJukebox());
  root.append(dialog);
  window.addEventListener('resize', clampPosition, { signal: lifetime.signal });
}
window.ibaOffice3DSelectCab = (id) => { if (id === 'lounge-jukebox') return openLoungeJukebox(); if (id === 'hafiz-drawer') return openHafizDrawer(); const c = CABS.find((q) => q.id === id); if (c) openCab(c); };
window.ibaOffice3DSelectPerson = (name, x, y) => {
  const p = people.find(q => q.name === name);
  if (!p || p.me) return;
  if (Number.isFinite(x) && Number.isFinite(y) && window.ibaOfficeWheel?.(name, x, y)) return;
  openPerson(p);
};
window.ibaOffice3DSetZoom = (value) => { zoom = Math.max(0, Math.min(1, Number(value) || 0)); };
// 18.0.0 patch 155: a short summary for the phone "My office" card (filled once the office has been opened)
function summary() { return { at: loadedAt || 0, open: !root.hidden, cabs: CABS.map((c, i) => ({ id: c.id, title: c.title, n: (cabN && cabN[i]) || 0 })), bots: BOTS.map((b) => ({ name: b.name, status: b.status || b.role })) }; }
// 18.0.0 patch 163: what the info robot search window (js/iba-office-info.js) reads: the same saved copy, no new reads
// p448 (martin): what the new office menu (js/iba-office-hud.js) needs to know about this person.
// Every button is decided per account: Tasks + IBA Information for everyone, the rest by Super Admin / Skill access.
function hudSkill(id) { try { const a = window.ibaSkillAccess; const d = a && a.decide ? a.decide(id) : null; return d === true || d === false ? d : null; } catch (_) { return null; } }
window.ibaOfficeHudApi = {
  guest: () => GUEST, isSuper: () => isSuperNow() && !GUEST, myRoom: () => mySetupRoom(),
  locked: () => !canOverview(),
  can: (what) => { const sup = isSuperNow() && !GUEST;
    if (what === 'iris') return irisMine();
    if (what === 'reports') return reportAllowed();
    if (what === 'build' || what === 'refresh' || what === 'bots') return sup;
    return true; },
  me: () => { const p = staff.find((q) => q.me) || {}; let pos = p.pos || ''; try { pos = pos || String((typeof currentApprover !== 'undefined' && currentApprover && currentApprover.Position) || ''); } catch (_) {}
    return { name: meName(), pos, face: faceUrl('@me') || '' }; },
  say: (t) => irisSay(t), // p461: IRIS welcome
  irisOrb: (c) => irisOrb(c), // p463: the welcome screen uses the real IRIS orb
  newEntry: (o) => openNewEntry(o || {}), // p462: + New invoice entry bubble above your head
  openInvoiceTasks: () => openMyInvoiceTasks(), // p457: the My invoice tasks bubble above your head
  invoiceTasksOk: () => isSuperNow() && !GUEST,
  taskCount: () => GUEST ? ((myWork?.tasks?.length || 0) + (myWork?.jobs?.length || 0)) : (byAtt[norm(meName())] || []).length,
  // Team (everyone): the people of my room + everyone online now in the office (from the chat presence already watched)
  team: () => { const id = mySetupRoom(), row = (p) => ({ key: p.key, name: p.full || p.name, pos: p.pos || '', me: !!p.me, visitor: !!p.visitor, online: isOnline(p), room: p.room || '' });
    const mine = id ? staff.filter((p) => p.room === id).map(row) : [];
    const seen = new Set(mine.map((p) => String(p.key)));
    const others = staff.filter((p) => !p.me && !seen.has(String(p.key)) && online && isOnline(p)).map(row);
    others.forEach((p) => { p.roomName = FIXED_ROOM_NAMES[p.room] || (cfg && cfg.names && cfg.names[p.room]) || BASE_NAMES[p.room] || ''; });
    return { mine, online: others }; },
  chatKey: () => (OC.dock && OC.win && OC.with ? String(OC.with.key) : ''), // p482
  chat: (key) => { const p = staff.find((q) => q.key != null && String(q.key) === String(key)); if (p && !p.me) ocOpen(p, false, null, true); }, // p482: docked left of the Team list
  roomName: () => { const id = mySetupRoom(); if (!id) return ''; return FIXED_ROOM_NAMES[id] || (cfg && cfg.names && cfg.names[id]) || BASE_NAMES[id] || id; },
  // p451: the character corner (Super Admin): prints waiting or printing, and what each bot is doing now
  printing: () => prints().filter((x) => x.state === 'printing' || x.state === 'staged').length,
  bots: () => (isSuperNow() && !GUEST ? BOTS.map((b) => ({ name: b.name, status: btStatus(b.name), home: !!botHome[b.name] })) : []),
  log
};
window.ibaOfficeData = { officePoCard, irisOrb, guestInformationRows, rows: () => rows, jobs: () => jobRows, searchReceptionRecords, poInfo, dateOf, me: meName, log, money, openRecords: (po) => openRecords(po) };
// p402 (martin): bots can be sent to the private home (Home menu in the Loft). A bot at home sleeps and does NO work:
// Rina no collecting, Sami no sorting / set checks, Rafi no print-queue scan, Ana no background refresh = no database
// reads for that bot. Saved at system_settings/office_bot_home ({Rina:true,...}; one small read), copy in localStorage.
const BOT_HOME_PATH = 'system_settings/office_bot_home', BOT_HOME_LS = 'iba-office-bot-home-v1';
let botHome = {}, botHomeLoaded = false;
try { botHome = JSON.parse(localStorage.getItem(BOT_HOME_LS) || '{}') || {}; } catch (_) { botHome = {}; }
async function loadBotHome() {
  if (botHomeLoaded || !mainDb()) return; botHomeLoaded = true;
  try { const v = (await mainDb().ref(BOT_HOME_PATH).once('value')).val(); botHome = v && typeof v === 'object' ? v : {}; localStorage.setItem(BOT_HOME_LS, JSON.stringify(botHome)); } catch (e) { console.warn('Bot home read failed', e); }
}
window.ibaOfficeBotHome = {
  // p409: also at home outside bot work hours (Sat-Wed 8-6, Thu 8-2, Fri off); manual = sent home from the Home menu
  has: (name) => !!botHome[name] || botOffHours(),
  manual: (name) => !!botHome[name],
  afterHours: () => botOffHours(),
  list: () => Object.keys(botHome).filter((k) => botHome[k]),
  load: loadBotHome,
  async set(name, home) {
    if (!isSuperNow() || !['Rina', 'Sami', 'Rafi', 'Ana'].includes(name)) return;
    if (home) botHome[name] = true; else delete botHome[name];
    try { localStorage.setItem(BOT_HOME_LS, JSON.stringify(botHome)); } catch (_) {}
    try { if (mainDb()) await mainDb().ref(BOT_HOME_PATH + '/' + name).set(home ? true : null); } catch (e) { console.warn('Bot home save failed', e); }
    try { log(`<b>${name}</b> ${home ? 'went home to sleep. No work until you bring them back.' : 'is back at work.'}`); } catch (_) {}
    try { paintBots(true); } catch (_) {}
  }
};
const botAtHome = (name) => !!botHome[name];
function botOffHours() { return typeof window.ibaOfficeWorkHours === 'function' && !window.ibaOfficeWorkHours(); }
let officeBackgroundBusy = false, nextBackgroundRefresh = 0;
async function backgroundTick() {
  if (!isSuperNow() || officeBackgroundBusy || !mainDb() || !invDb()) return;
  if (typeof window.ibaOfficeAutomationAllowed === 'function' && !window.ibaOfficeAutomationAllowed()) return; // p393: office PC + 8 AM-6 PM only
  await loadBotHome();
  if (['Rina', 'Sami', 'Ana'].every(botAtHome)) return; // p402: the working bots are all at home
  officeBackgroundBusy = true;
  try {
    if (!setLoaded) await loadSet();
    if (!botAtHome('Rina') && rinaOn() && rinaWindow()) {
      await loadJobs();
      await rinaCollect(false);
    }
    if (!botAtHome('Sami') && (runWaiting().length || runList().length)) await setTick();
    if (!botAtHome('Ana') && Date.now() >= nextBackgroundRefresh && (running || window.ibaOfficePrint?.inHours?.())) {
      nextBackgroundRefresh = Date.now() + 180000;
      await loadData(true, true);
      if (running) botsReport();
    }
  } finally { officeBackgroundBusy = false; }
}
window.ibaOffice = { ready: true, backgroundTick, summary, open, close, refresh: () => loadData(), collect: () => rinaCollect(true), set: () => SET, openRina: () => openTray(), // p660
  // p626: what js/iba-office-dna.js (Ana's DNA list) needs from the office
  dna: { rows: () => rows, sync: (row, saved) => syncOfficeReceiptRow(row, saved), paintSum: () => paintSum(), log: (html) => log(html), poInfo: (po, row) => poInfo(po, row),
    // p660: what js/iba-office-scanflow.js (scan folders run by themselves) needs
    invName: (r) => { const n = String(r.invName || '').trim().replace(/\.pdf$/i, ''); return n && norm(n) !== 'nil' ? rinaInvoiceName(n) : autoName(r); },
    srvName: (row, note) => invoiceAccountsName(row, note), freeSrvName: (n, own) => freeSrvName(n, own),
    toAccounts: (group, name) => saveOfficeAccounts(group, name, 'With Accounts'), busyRun: () => new Set(runWaiting().map((x) => x.po + '/' + x.key)),
    trayPdfRecheck: () => { if (tray && rinaTabs()) { Object.keys(tray.pdf).forEach((k) => { if (tray.pdf[k] !== 'ok') delete tray.pdf[k]; }); const box = Q('[data-sf-inv]'); if (box) box.innerHTML = window.ibaScanFlow.invHtml(); checkSetPdfs(); } } } };
})();




