// RaDial cheat sheet (0.16, lane D): a printable one-page sheet drawn from the live config.
// Loaded after index.html's main script; uses its globals (cfg, P, B, SWIPES, ZONES, shortLabel, pairName,
// CONSUMER_NAME, h, sv, SVGNS). Opens in an overlay with Print / Close; @media print prints only the sheet.
"use strict";
(function(){
const CSS=`
#csOverlay{position:fixed;inset:0;z-index:50;background:rgba(10,12,8,.72);overflow:auto;padding:16px}
#csOverlay[hidden]{display:none}
.cs-bar{max-width:820px;margin:0 auto 10px;display:flex;gap:8px;justify-content:flex-end}
.cs-sheet{max-width:820px;margin:0 auto;background:#fff;color:#1b1e17;border-radius:10px;padding:26px 30px;
  font:12px/1.4 Inter,system-ui,sans-serif;color-scheme:light}
.cs-sheet h1{font:700 22px/1.1 "Space Grotesk",system-ui,sans-serif;margin:0}
.cs-sheet h1 span{font-weight:500;color:#5d6455}
.cs-sheet h2{font:600 11px/1 "Space Grotesk",system-ui,sans-serif;text-transform:uppercase;letter-spacing:.08em;color:#4c7a00;margin:14px 0 5px}
.cs-sub{color:#5d6455;margin:3px 0 0}
.cs-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:8px 24px;align-items:start;margin-top:10px}
@media (max-width:640px){.cs-grid{grid-template-columns:1fr}.cs-sheet{padding:18px 16px}}
.cs-dial{width:100%;height:auto;display:block}
.cs-t{width:100%;border-collapse:collapse}
.cs-t td{padding:3px 4px;border-top:1px solid #e3e5dc;vertical-align:middle}
.cs-t tr:first-child td{border-top:0}
.cs-t td.w{color:#5d6455;white-space:nowrap;width:1%}
.cs-t td.i{width:18px;padding-right:0}
.cs-t b{font-weight:600}
.cs-k{font:500 10.5px/1.3 "JetBrains Mono",ui-monospace,monospace;color:#5d6455}
.cs-ic{width:16px;height:16px;display:block;fill:none;color:#1b1e17;stroke:#1b1e17;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.cs-none{color:#8a9380}
.cs-foot{margin-top:12px;color:#8a9380;font-size:10.5px}
@media print{
  @page{size:letter portrait;margin:10mm}
  body{background:#fff!important}
  body>*:not(#csOverlay){display:none!important}
  #csOverlay{position:static;background:none;padding:0;overflow:visible}
  .cs-bar{display:none}
  .cs-sheet{max-width:none;border-radius:0;padding:0}
  .cs-grid{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)}
}`;

// Icons from the shared library (web/icons.js, loaded by index.html). Unknown names, or no library, draw nothing; the label carries it.
function icon(a){
  const d=a&&window.RADIAL_ICONS&&window.RADIAL_ICONS[a.icon];
  if(!d) return null;
  const s=sv('svg',{class:'cs-ic',viewBox:'0 0 24 24','aria-hidden':'true'});
  s.innerHTML=d;
  return s;
}
const bound=a=>!!(a&&a.t&&a.t!=='none');
// What the action sends, host-aware, in words (the label says what it is for).
function keyText(a){
  if(!bound(a)) return '';
  const mac=cfg.host==='mac';
  switch(a.t){
    case 'key': {
      const m={primary:mac?'Cmd':'Ctrl',gui:mac?'Cmd':'Win',ctrl:'Ctrl',shift:'Shift',alt:mac?'Option':'Alt'};
      return (a.mods||[]).map(x=>(m[x]||x)+'+').join('')+a.key;
    }
    case 'os': return keyText(a[mac?'mac':'win']);
    case 'macro': return (a.steps||[]).map(keyText).filter(Boolean).join(', ');
    case 'consumer': return CONSUMER_NAME[a.key]||a.key;
    case 'switcher': return (a.kind==='window'?'Window':'App')+' switcher '+(a.dir>0?'next':'back');
    case 'shuttle': return 'Autoscroll';
    case 'home': return 'Home screen';
    case 'numpad': return 'Numpad screen';
    case 'arrows': return 'Arrows screen';
    case 'quick': return 'Quick settings';
    case 'mouse_mode': return 'Mouse mode on / off';
    case 'tour': return 'Tour';
    case 'wheel': return 'Wheel '+(a.v?(a.v>0?'up ':'down ')+Math.abs(a.v):(a.h>0?'right ':'left ')+Math.abs(a.h));
    case 'mouse': return a.button[0].toUpperCase()+a.button.slice(1)+(a.action==='double'?' double click':' click');
    case 'profile': return 'Profile '+(a.dir>0?'next':'back');
    case 'delay': return '';
  }
  return a.t;
}
// One cell: label in bold, what it sends below (skipped when it says the same thing).
function what(a){
  if(!bound(a)) return h('span',{class:'cs-none'},'unbound');
  const n=shortLabel(a), k=keyText(a);
  return [h('b',null,n), k&&k!==n?h('div',{class:'cs-k'},k):null];
}
// A turn pair (left / right) as one cell.
function pair(l,r){
  if(!bound(l)&&!bound(r)) return h('span',{class:'cs-none'},'unbound');
  const kl=keyText(l), kr=keyText(r), nm=pairName({x_l:l,x_r:r},'x');
  const k=kl===kr?kl:'↺ '+(kl||'nothing')+'  ↻ '+(kr||'nothing');
  return [h('b',null,nm||shortLabel(r)||shortLabel(l)), k&&k!==nm?h('div',{class:'cs-k'},k):null];
}
function row(when,a,cell){return h('tr',null,h('td',{class:'i'},icon(a)),h('td',{class:'w'},when),h('td',null,cell||what(a)));}

function dialSvg(b){
  const C=150, R=118, P2=(a,r)=>[+(C+r*Math.sin(a*Math.PI/180)).toFixed(1),+(C-r*Math.cos(a*Math.PI/180)).toFixed(1)];
  const T=(s,x,y,size,o)=>sv('text',Object.assign({x,y,'font-size':size,'text-anchor':'middle','dominant-baseline':'central',
    'font-family':'Inter, system-ui, sans-serif',fill:'#1b1e17'},o||{}),s);
  const g=sv('svg',{class:'cs-dial',viewBox:'0 -16 300 316',role:'img','aria-label':'Dial with swipe directions'});
  // knob bezel + glass
  g.append(sv('circle',{cx:C,cy:C,r:146,fill:'#eceee6',stroke:'#c9cdc0'}),
    sv('circle',{cx:C,cy:C,r:R+6,fill:'#fff',stroke:'#8a9380','stroke-width':1.2}));
  // slice dividers
  for(let i=0;i<8;i++){const [x1,y1]=P2(i*45+22.5,34),[x2,y2]=P2(i*45+22.5,R+6);
    g.append(sv('line',{x1,y1,x2,y2,stroke:'#e3e5dc','stroke-width':1}));}
  // hold-swipe-turn zone ring
  g.append(sv('circle',{cx:C,cy:C,r:46,fill:'none',stroke:'#c9cdc0','stroke-dasharray':'3 3'}));
  // swipes: icon + label + keys, outside in
  SWIPES.forEach(([ev],i)=>{
    const a=b[ev], [x,y]=P2(i*45,88), on=bound(a);
    const ic=icon(a);
    if(ic){ic.setAttribute('x',x-8);ic.setAttribute('y',y-26);ic.setAttribute('width',16);ic.setAttribute('height',16);g.append(ic);}
    g.append(T(on?shortLabel(a):'·',x,y-2,11,{'font-weight':600,fill:on?'#1b1e17':'#8a9380'}));
    const k=keyText(a);
    if(k&&k!==shortLabel(a)) g.append(T(k.length>16?k.slice(0,15)+'…':k,x,y+11,7.5,{'font-family':'JetBrains Mono, monospace',fill:'#5d6455'}));
    const [ax,ay]=P2(i*45,R-2), [bx,by]=P2(i*45,R+4);  // tick on the rim
    g.append(sv('line',{x1:ax,y1:ay,x2:bx,y2:by,stroke:'#4c7a00','stroke-width':2,'stroke-linecap':'round'}));
  });
  // zone mode names on the dashed ring
  for(let i=0;i<4;i++){
    const base='sector_'+(i+1)+'_turn', nm=pairName(b,base), [x,y]=P2(i*90,46);
    g.append(sv('rect',{x:x-19,y:y-6,width:38,height:12,rx:6,fill:'#fff',stroke:nm?'#4c7a00':'#c9cdc0'}),
      T(nm?(nm.length>8?nm.slice(0,7)+'…':nm):'·',x,y,7.5,{'font-weight':600,fill:nm?'#4c7a00':'#8a9380'}));
  }
  // center
  const tp=b.tap, dt=b.double_tap;
  g.append(T('tap',C,C-12,7,{fill:'#8a9380','font-family':'JetBrains Mono, monospace'}),
    T(bound(tp)?shortLabel(tp):'—',C,C-3,9,{'font-weight':600,fill:bound(tp)?'#1b1e17':'#8a9380'}),
    T('2× tap',C,C+8,7,{fill:'#8a9380','font-family':'JetBrains Mono, monospace'}),
    T(bound(dt)?shortLabel(dt):'—',C,C+17,9,{'font-weight':600,fill:bound(dt)?'#1b1e17':'#8a9380'}));
  // knob labels around the bezel
  const kt=pairName(b,'turn'), kc=b.click;
  g.append(T('knob turn: '+(kt||'—')+'   ·   click: '+(bound(kc)?shortLabel(kc):'—'),C,-8,8,{fill:'#5d6455','font-family':'JetBrains Mono, monospace'}));
  return g;
}

// Numpad / Arrows screens bound anywhere in the profile: one line on how to leave them
function screens(b){
  const t=new Set(Object.values(b).flatMap(a=>a&&a.t==='os'?[a.mac&&a.mac.t,a.win&&a.win.t]:[a&&a.t]));
  return [t.has('numpad')?'numpad':null,t.has('arrows')?'arrows':null].filter(Boolean).join(' / ');
}
// Mouse mode (0.17): fixed trackpad gestures plus the cfg.mouse bindings, as the dial reads them (mouseView fills defaults)
function mouseBlock(b,ring){
  const entry=Object.keys(b).filter(k=>b[k]&&b[k].t==='mouse_mode');
  if(!entry.length||typeof mouseView!=='function') return null;
  const mv=mouseView(), mb=mv.bind, fx=(when,t)=>row(when,null,h('b',null,t));
  const words=k=>typeof evWords==='function'?evWords(k):k.replace(/_/g,' ');
  return [h('h2',null,'Mouse mode'),
    h('p',{class:'cs-sub',style:'margin:0 0 4px'},'On / off: '+entry.map(words).join(', ')+'. Home also leaves. The glass is a trackpad.'),
    tbl2([fx('tap','Left click'),fx('two taps','Double click'),fx('still '+mv.right_ms+' ms','Right click'),
      mv.drag?fx('tap, then slide','Drag'):null,
      ...[['↑','swipe_u'],['→','swipe_r'],['↓','swipe_d'],['←','swipe_l']].map(([d,k])=>bound(mb[k])?row('still '+mv.swipe_ms+' ms, '+d,mb[k]):null),
      (ring.mode||'none')!=='none'?fx('ring edge','Scroll, as on home'):null,
      row('knob turn',mb.turn_r||mb.turn_l,pair(mb.turn_l,mb.turn_r)),
      (bound(mb.touch_turn_l)||bound(mb.touch_turn_r))?row('finger + turn',mb.touch_turn_r||mb.touch_turn_l,pair(mb.touch_turn_l,mb.touch_turn_r)):null,
      (bound(mb.press_turn_l)||bound(mb.press_turn_r))?row('press + turn',mb.press_turn_r||mb.press_turn_l,pair(mb.press_turn_l,mb.press_turn_r)):null,
      bound(mb.click)?row('knob click',mb.click):null])];
}
function tbl2(rows){rows=rows.filter(Boolean);return rows.length?h('table',{class:'cs-t'},h('tbody',null,rows)):null;}
function sheet(){
  const p=P(), b=B(), mac=cfg.host==='mac';
  const tbl=rows=>{rows=rows.filter(Boolean);return rows.length?h('table',{class:'cs-t'},h('tbody',null,rows)):null;};
  const opt=(when,ev)=>bound(b[ev])?row(when,b[ev]):null;
  const zones=[0,1,2,3].map(i=>{
    const n=i+1, l=b['sector_'+n+'_turn_l'], r=b['sector_'+n+'_turn_r'], c=b['sector_'+n+'_click'];
    return h('tr',null,h('td',{class:'i'},icon(r||l)),h('td',{class:'w'},['↑','→','↓','←'][i]+' '+ZONES[i]),
      h('td',null,pair(l,r),bound(c)?h('div',{class:'cs-k'},'click: '+shortLabel(c)+(keyText(c)&&keyText(c)!==shortLabel(c)?' ('+keyText(c)+')':'')):null));
  });
  const ring=p.ring||{}, ringName={scroll_v:'Scroll up / down',scroll_h:'Scroll left / right',keys:'Keys (ring left / right)',none:'Off'}[ring.mode]||'?';
  return h('div',{class:'cs-sheet'},
    h('h1',null,'RaDial ',h('span',null,'cheat sheet')),
    h('p',{class:'cs-sub'},(cfg.preset?cfg.preset+' · ':'')+(p.name||'')+' · '+(mac?'Mac':'Windows')+' shortcuts'),
    h('div',{class:'cs-grid'},
      h('div',null,
        dialSvg(b),
        h('h2',null,'Swipe from the middle'),
        tbl(SWIPES.map(([ev,,clock])=>row(clock,b[ev])))),
      h('div',null,
        h('h2',null,'Hold, swipe, turn (modes)'),
        h('p',{class:'cs-sub',style:'margin:0 0 4px'},'Rest a finger until the zone menu opens, swipe, keep it down, turn the knob.'),
        tbl(zones),
        h('h2',null,'Knob'),
        tbl([row('turn',b.turn_r||b.turn_l,pair(b.turn_l,b.turn_r)),opt('click','click'),opt('2× click','double_click'),
          opt('3× click','triple_click'),opt('4× click','quad_click'),opt('click + hold','click_hold'),opt('hold','hold'),
          (bound(b.press_turn_l)||bound(b.press_turn_r))?row('press + turn',b.press_turn_r||b.press_turn_l,pair(b.press_turn_l,b.press_turn_r)):null,
          // 0.19 two computers (fixed, not a binding): only while click_hold is unbound and Bluetooth is on
          !bound(b.click_hold)&&cfg.bt!==false?h('tr',null,h('td',{class:'i'}),h('td',{class:'w'},'click, then hold 2 s'),
            h('td',null,h('b',null,'switch workstation (USB) / Mac (Bluetooth)'),' · home and mouse screens')):null]),
        h('h2',null,'Rest a finger, turn the knob'),
        tbl([row('turn',b.touch_turn_r||b.touch_turn_l,pair(b.touch_turn_l,b.touch_turn_r)),opt('click','touch_click')]),
        h('h2',null,'Screen'),
        tbl([row('tap',b.tap),row('2× tap',b.double_tap),opt('3× tap','triple_tap'),opt('tap + hold','tap_hold'),
          opt('long press','long_press'),
          h('tr',null,h('td',{class:'i'}),h('td',{class:'w'},'ring edge'),h('td',null,h('b',null,ringName))),
          screens(b)?h('tr',null,h('td',{class:'i'}),h('td',{class:'w'},screens(b)),h('td',null,h('b',null,'knob click = back'))):null]),
        mouseBlock(b,ring))),
    h('p',{class:'cs-foot'},'Printed from the RaDial config page'+(conn==='serial'?' (live from the dial)':'')+', '+new Date().toLocaleDateString()+'.'));
}

function open(){
  let ov=document.getElementById('csOverlay');
  if(!ov){
    ov=h('div',{id:'csOverlay',role:'dialog','aria-modal':'true','aria-label':'Cheat sheet',hidden:true});
    ov.addEventListener('click',e=>{if(e.target===ov) close();});
    document.body.append(ov);
  }
  ov.replaceChildren(
    h('div',{class:'cs-bar'},h('button',{type:'button',class:'pri',onclick:()=>window.print()},'Print'),
      h('button',{type:'button',id:'csClose',onclick:close},'Close')),
    sheet());
  ov.hidden=false;
  document.getElementById('csClose').focus();
}
function close(){const ov=document.getElementById('csOverlay');if(ov) ov.hidden=true;const bt=document.getElementById('bCheat');if(bt) bt.focus();}
document.addEventListener('keydown',e=>{const ov=document.getElementById('csOverlay');if(e.key==='Escape'&&ov&&!ov.hidden) close();});
document.head.append(h('style',null,CSS));
const bt=document.getElementById('bCheat');
if(bt) bt.onclick=open;
window.radialCheatSheet={open,close,keyText};
})();
