// RaDial pop-out overlay (R50, lane O, docs/contract-0.30.md 12.3). A small always-on-top window (Chrome Document
// Picture-in-Picture), 220 x 220 or a 320 x 64 strip, fed by the dial's live stream: idle = near black with a thin
// ring, finger down = the 8 swipe labels, armed = the name at 28 px, after lift = the sent action for 1.2 s, grey
// "no link" when nothing arrives. Where Document PiP is missing or refused (policy, headless, Firefox) the same
// drawing opens as a preview panel inside the page.
// It mounts only into #overlay-mount (lane P, under the dial drawing).
// It talks to the dial only through window.radialSerial (contract 12.6): {"cmd":"live","on":true} and on('lv', fn).
// In the page's Demo mode it plays a made-up stream from the current layout, so it can be tried without a dial.
// The pure part (reduce / view / demo script) runs in node for tests.
(function (root) {
  'use strict';
  const SENT_MS = 1200, FADE_MS = 300, CANCEL_MS = 800, COUNT_MS = 1500, STALE_MS = 4000, NOLINK_MS = 5000;
  const COLORS = {   // design tokens (contract section 11, day column)
    bg: '#050505', ring: '#1d2119', ring2: '#2b3125', fg: '#eef2e6', mut: '#8a9380', faint: '#454c3e',
    edit: '#c6f432', nav: '#62d0ff', media: '#ffb547', sys: '#c79bff', dial: '#c6f432',
    red: '#ff5a4f', amber: '#f0a35a', grey: '#b8c0ad',
  };
  const DIRS = ['swipe_u', 'swipe_ur', 'swipe_r', 'swipe_dr', 'swipe_d', 'swipe_dl', 'swipe_l', 'swipe_ul'];
  const ARROW = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
  const catOk = c => (['edit', 'nav', 'media', 'sys', 'dial'].includes(c) ? c : c === 'fn' ? 'sys' : 'dial');

  // ------------------------------------------------------------------ state (pure)
  function initial() {
    return { lastLine: -1e12, phase: 'idle', phaseAt: 0, dir: null, name: '', keys: '', cat: 'dial', guard: false,
      zone: 0, count: 0, countAt: 0, sent: null, sentAt: -1e12, cancel: null, cancelAt: -1e12, status: null, held: '',
      screen: 'home', app: 'other', fp: '', prompt: '' };
  }
  function reduce(s0, o, now) {
    if (!o || typeof o !== 'object' || typeof o.lv !== 'string') return s0;
    const s = Object.assign({}, s0, { lastLine: now });
    const set = (phase, extra) => Object.assign(s, { phase, phaseAt: now }, extra || {});
    switch (o.lv) {
      case 'down': set('labels', { dir: null, name: '', keys: '' }); break;
      case 'arm': set('armed', { dir: (o.dir | 0) & 7, name: String(o.name || ''), keys: String(o.keys || ''), cat: catOk(o.cat), guard: !!o.guard }); break;
      case 'disarm': set('labels', { dir: null }); break;
      case 'menu': set('menu', { dir: null }); break;
      case 'zone': set('zone', { zone: o.zone | 0, name: String(o.name || ''), cat: catOk(o.cat), count: 0, keys: '' }); break;
      case 'count':
        if (s.phase !== 'count' && s.phase !== 'zone') s.cat = 'nav';
        set('count', { count: o.n | 0, countAt: now, name: String(o.name || s.name || '') }); break;
      case 'sent': {
        const sent = { name: String(o.name || ''), keys: String(o.keys || ''), cat: catOk(o.cat), ev: String(o.ev || '') };
        // a knob step inside a running mode is shown by the count, not as a new "sent"
        if (s.phase === 'count' && /turn/.test(sent.ev) && now - s.countAt < COUNT_MS) break;
        set('sent', { sent, sentAt: now }); break;
      }
      case 'cancel': set('cancel', { cancel: { name: s.name, why: String(o.why || '') }, cancelAt: now }); break;
      case 'screen':
        s.screen = String(o.s || '');
        if (['idle', 'off'].includes(s.screen)) set('idle');
        break;
      case 'status': s.status = o.id ? { id: String(o.id), level: String(o.level || 'grey'), text: String(o.text || '') } : null; break;
      case 'held': s.held = String(o.keys || ''); break;
      case 'hb':
        if (o.app) s.app = String(o.app);
        if (o.fp) s.fp = String(o.fp);
        if (o.screen) s.screen = String(o.screen);
        break;
      default: break;   // knob, click, unknown: the link is alive, nothing to draw
    }
    return s;
  }
  // What to draw at time `now`. ahkMeaning(chord, app) gives the per-program text for F13-F24 (R52).
  function view(s, now, ahkMeaning) {
    const v = { kind: 'idle', title: '', sub: '', cat: 'dial', dir: null, opacity: 1, footer: '', footerLevel: 'grey', count: null };
    if (now - s.lastLine > NOLINK_MS) { v.kind = 'nolink'; v.title = 'no link'; return v; }
    if (s.held) { v.footer = 'Holding ' + s.held; v.footerLevel = 'amber'; }
    else if (s.status) { v.footer = s.status.text; v.footerLevel = s.status.level; }
    const age = now - s.phaseAt;
    const per = keys => {
      if (!ahkMeaning || !keys) return '';
      const m = ahkMeaning(keys, s.app);
      return m ? m : '';
    };
    switch (s.phase) {
      case 'sent':
        if (now - s.sentAt < SENT_MS + FADE_MS) {
          const p = per(s.sent.keys);
          Object.assign(v, { kind: 'sent', title: p || s.sent.name || s.sent.keys, sub: p && p !== s.sent.name ? s.sent.name + ' · ' + s.sent.keys : s.sent.keys, cat: s.sent.cat,
            opacity: now - s.sentAt < SENT_MS ? 1 : Math.max(0, 1 - (now - s.sentAt - SENT_MS) / FADE_MS) });
          if (v.sub === v.title) v.sub = '';
        }
        break;
      case 'cancel':
        if (now - s.cancelAt < CANCEL_MS) Object.assign(v, { kind: 'cancel', title: s.cancel.name || 'cancelled', sub: s.cancel.why && s.cancel.why !== 'cancel' ? s.cancel.why.replace(/_/g, ' ') : '' });
        break;
      case 'count':
        if (now - s.countAt < COUNT_MS) Object.assign(v, { kind: 'count', title: s.name, cat: s.cat, count: s.count });
        break;
      case 'armed':
        if (age < STALE_MS) Object.assign(v, { kind: 'armed', title: s.name || s.keys, sub: per(s.keys) || (s.name ? s.keys : ''), cat: s.cat, dir: s.dir });
        if (s.guard && v.kind === 'armed') v.sub = 'hold to confirm';
        break;
      case 'labels': if (age < STALE_MS) v.kind = 'labels'; break;
      case 'menu': if (age < STALE_MS) v.kind = 'menu'; break;
      case 'zone': if (age < STALE_MS) Object.assign(v, { kind: 'zone', title: s.name, cat: s.cat, dir: ((s.zone - 1) & 3) * 2 }); break;
      default: break;
    }
    if (v.kind === 'idle' && s.prompt) { v.kind = 'prompt'; v.title = s.prompt; }
    return v;
  }

  // ------------------------------------------------------------------ demo stream (pure: a list of [delay_ms, line])
  function demoScript(layout, step) {
    const L = layout || { swipes: [], zones: [] };
    const sw = L.swipes.map((x, i) => Object.assign({ dir: i }, x)).filter(x => x && x.name);
    const zs = L.zones.map((x, i) => Object.assign({ zone: i + 1 }, x)).filter(x => x && x.name);
    const pick = (a, k) => a[k % a.length];
    const out = [];
    const k = step | 0;
    const kind = ['swipe', 'swipe', 'mode', 'swipe', 'cancel', 'tap'][k % 6];
    if (kind === 'swipe' && sw.length) {
      const x = pick(sw, k * 3);
      out.push([0, { lv: 'down', x: 120, y: 120 }], [180, { lv: 'arm', dir: x.dir, name: x.name, keys: x.keys, cat: x.cat, guard: false }],
        [420, { lv: 'sent', ev: DIRS[x.dir], name: x.name, keys: x.keys, cat: x.cat }]);
    } else if (kind === 'cancel' && sw.length) {
      const x = pick(sw, k);
      out.push([0, { lv: 'down', x: 120, y: 120 }], [200, { lv: 'arm', dir: x.dir, name: x.name, keys: x.keys, cat: x.cat, guard: false }],
        [350, { lv: 'disarm' }], [250, { lv: 'cancel', why: 'cancel' }]);
    } else if (kind === 'mode' && zs.length) {
      const z = pick(zs, k);
      out.push([0, { lv: 'down', x: 120, y: 120 }], [320, { lv: 'menu' }], [260, { lv: 'zone', zone: z.zone, name: z.name, cat: z.cat }]);
      for (let n = 1; n <= 3; n++) out.push([220, { lv: 'count', n, name: z.name }]);
      out.push([600, { lv: 'screen', s: 'home' }]);
    } else if (L.tap && L.tap.name) {
      out.push([0, { lv: 'down', x: 120, y: 120 }], [120, { lv: 'sent', ev: 'tap', name: L.tap.name, keys: L.tap.keys, cat: L.tap.cat }]);
    } else {
      out.push([0, { lv: 'knob', n: 1 }]);
    }
    return out;
  }

  const api = { initial, reduce, view, demoScript, SENT_MS, FADE_MS, NOLINK_MS };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  if (typeof document === 'undefined') return;

  // ------------------------------------------------------------------ page part
  /* global conn, P, B, cfg, shortLabel, cat, capsText, modeInfo */
  const pg = {
    conn: () => (typeof conn !== 'undefined' ? conn : null),
    bind: () => { try { return typeof B === 'function' ? B() : {}; } catch (e) { return {}; } },
    label: a => { try { return typeof shortLabel === 'function' ? shortLabel(a) : (a && a.label) || ''; } catch (e) { return ''; } },
    cat: a => { try { return typeof cat === 'function' ? catOk(cat(a)) : 'dial'; } catch (e) { return 'dial'; } },
    keys: a => { try { return typeof capsText === 'function' ? capsText(a) : ''; } catch (e) { return ''; } },
    zone: n => { try { return typeof modeInfo === 'function' ? modeInfo('z' + n) : null; } catch (e) { return null; } },
  };
  const bound = a => !!(a && a.t && a.t !== 'none');
  // 0.40 deck (contract 12.2, risk 9): a config without 0.30 bindings shows the Home page's ring buttons; slot j of n
  // sits at the nearest of the 8 directions (arm.dir is the slot, which is the direction on an 8-button Home)
  function deckHome() {
    try {
      const d = typeof cfg !== 'undefined' && cfg && cfg.deck;
      if (!d || !Array.isArray(d.screens) || !Array.isArray(d.pages)) return null;
      const h = d.screens.find(x => x && x.id === d.pages[0]);
      return h && Array.isArray(h.items) ? h : null;
    } catch (e) { return null; }
  }
  function layoutNow() {
    const b = pg.bind();
    const one = a => bound(a) ? { name: pg.label(a), keys: pg.keys(a), cat: pg.cat(a) } : null;
    const h = DIRS.some(ev => bound(b[ev])) ? null : deckHome();
    if (h) {
      const sw = DIRS.map(() => null), n = h.items.length;
      h.items.forEach((a, j) => { const k = Math.round(j * 8 / n) % 8; if (!sw[k] && bound(a)) sw[k] = one(a); });
      return { swipes: sw, zones: [null, null, null, null], tap: one(h.center && h.center.tap) };
    }
    return {
      swipes: DIRS.map(ev => one(b[ev])),
      zones: [1, 2, 3, 4].map(n => {
        const m = pg.zone(n), a = b['sector_' + n + '_turn_r'] || b['sector_' + n + '_turn_l'];
        return m && m.name ? { name: m.name, cat: pg.cat(a) } : (bound(a) ? { name: pg.label(a), cat: pg.cat(a) } : null);
      }),
      tap: one(b.tap),
    };
  }
  const PREF = 'radial.overlay';
  let pref = { size: 'square' };
  try { Object.assign(pref, JSON.parse(localStorage.getItem(PREF) || '{}')); } catch (e) { /* default */ }
  const savePref = () => { try { localStorage.setItem(PREF, JSON.stringify(pref)); } catch (e) { /* private mode */ } };

  let state = initial(), targets = [], mount = null, source = null, unsub = null, demoT = null, demoStep = 0, liveOn = false, statusEl = null;
  const now = () => Date.now();
  function feed(line) {
    let o = line;
    if (typeof line === 'string') { try { o = JSON.parse(line); } catch (e) { return; } }
    state = reduce(state, o, now());
    paintAll();
  }
  function prompt(text) { state = Object.assign({}, state, { prompt: String(text || '') }); paintAll(); }

  // ---- drawing (one SVG per target document)
  const SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(doc, tag, attrs) { const e = doc.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function wedge(cx, cy, r0, r1, a0, a1) {
    const p = (a, r) => [cx + r * Math.sin(a * Math.PI / 180), cy - r * Math.cos(a * Math.PI / 180)].map(x => x.toFixed(1)).join(',');
    return 'M' + p(a0, r1) + 'A' + r1 + ',' + r1 + ' 0 0 1 ' + p(a1, r1) + 'L' + p(a1, r0) + 'A' + r0 + ',' + r0 + ' 0 0 0 ' + p(a0, r0) + 'Z';
  }
  const fitSize = (text, max, width, min) => Math.max(min, Math.min(max, Math.floor(width / (Math.max(1, String(text).length) * 0.58))));
  function paint(t) {
    const doc = t.doc, W = t.box.clientWidth || (t.strip ? 320 : 220), H = t.box.clientHeight || (t.strip ? 64 : 220);
    const strip = W / Math.max(1, H) > 2;
    const v = view(state, now(), window.RADIAL_AHK && window.RADIAL_AHK.meaning);
    const col = c => COLORS[c] || COLORS.dial;
    const svg = svgEl(doc, 'svg', { viewBox: strip ? '0 0 320 64' : '0 0 220 220', width: '100%', height: '100%', role: 'img',
      'aria-label': 'RaDial overlay: ' + (v.kind === 'idle' ? 'idle' : v.title || v.kind), 'data-kind': v.kind });
    svg.append(svgEl(doc, 'rect', { x: 0, y: 0, width: strip ? 320 : 220, height: strip ? 64 : 220, fill: COLORS.bg }));
    const text = (s, x, y, size, fill, extra) => {
      const e = svgEl(doc, 'text', Object.assign({ x, y, 'font-size': size, fill, 'text-anchor': 'middle', 'dominant-baseline': 'central',
        'font-family': 'Space Grotesk, Segoe UI, system-ui, sans-serif', 'font-weight': 600 }, extra || {}));
      e.textContent = s; svg.append(e); return e;
    };
    if (strip) {
      const grey = v.kind === 'nolink';
      svg.append(svgEl(doc, 'circle', { cx: 32, cy: 32, r: 22, fill: 'none', stroke: grey ? COLORS.faint : COLORS.ring, 'stroke-width': 1.5, 'stroke-dasharray': grey ? '3 4' : 'none' }));
      if (v.dir != null) text(ARROW[v.dir], 32, 32, 22, col(v.cat));
      else if (v.kind === 'sent' || v.kind === 'count') svg.append(svgEl(doc, 'circle', { cx: 32, cy: 32, r: 7, fill: col(v.cat), opacity: v.opacity }));
      const big = v.kind === 'labels' ? '…' : v.kind === 'menu' ? 'zones' : v.title;
      if (big) {
        const e = text(big, 66, 30, v.kind === 'nolink' ? 16 : fitSize(big, 28, 170, 14), v.kind === 'nolink' || v.kind === 'cancel' ? COLORS.mut :
          v.kind === 'sent' || v.kind === 'zone' || v.kind === 'count' ? col(v.cat) : COLORS.fg, { 'text-anchor': 'start', opacity: v.opacity, 'data-role': 'title' });
        if (v.kind === 'cancel') e.setAttribute('text-decoration', 'line-through');
      }
      const right = v.count != null ? (v.count > 0 ? '+' : '') + v.count : v.footer || v.sub;
      if (right) text(right, 310, 32, v.count != null ? 26 : 12, v.count != null ? COLORS.fg : v.footer ? COLORS[v.footerLevel] || COLORS.grey : COLORS.mut,
        { 'text-anchor': 'end', opacity: v.opacity, 'data-role': v.count != null ? 'count' : 'sub' });
    } else {
      const grey = v.kind === 'nolink';
      svg.append(svgEl(doc, 'circle', { cx: 110, cy: 110, r: 104, fill: 'none', stroke: grey ? COLORS.faint : COLORS.ring, 'stroke-width': 1.5, 'stroke-dasharray': grey ? '4 6' : 'none' }));
      const L = ['labels', 'armed'].includes(v.kind) ? layoutNow() : null;
      if (L) L.swipes.forEach((x, i) => {
        if (v.kind === 'armed' && i === v.dir) svg.append(svgEl(doc, 'path', { d: wedge(110, 110, 58, 103, i * 45 - 22.5, i * 45 + 22.5), fill: col(v.cat), 'fill-opacity': 0.4 }));
        if (!x) return;
        const a = i * 45 * Math.PI / 180, lx = 110 + 82 * Math.sin(a), ly = 110 - 82 * Math.cos(a);
        text(x.name.length > 8 ? x.name.slice(0, 7) + '…' : x.name, lx.toFixed(1), ly.toFixed(1), 11, col(x.cat),
          { opacity: v.kind === 'armed' && i !== v.dir ? 0.28 : 0.75 });
      });
      if (v.kind === 'menu' || v.kind === 'zone') {
        const Z = layoutNow().zones;
        Z.forEach((z, i) => {
          if (v.kind === 'zone' && i * 2 === v.dir) svg.append(svgEl(doc, 'path', { d: wedge(110, 110, 58, 103, i * 90 - 45, i * 90 + 45), fill: col(v.cat), 'fill-opacity': 0.35 }));
          if (!z) return;
          const a = i * Math.PI / 2;
          text(z.name.length > 8 ? z.name.slice(0, 7) + '…' : z.name, (110 + 80 * Math.sin(a)).toFixed(1), (110 - 80 * Math.cos(a)).toFixed(1), 13, col(z.cat), { opacity: v.kind === 'zone' && i * 2 !== v.dir ? 0.3 : 0.8 });
        });
      }
      if (v.kind === 'count') {
        text(v.title, 110, 88, fitSize(v.title, 22, 140, 13), col(v.cat), { 'data-role': 'title' });
        text((v.count > 0 ? '+' : '') + v.count, 110, 128, 40, COLORS.fg, { 'font-weight': 700, 'data-role': 'count' });
      } else if (v.kind === 'nolink') {
        text('no link', 110, 104, 16, COLORS.mut, { 'data-role': 'title' });
        text(pg.conn() ? 'waiting for the dial (it starts by itself)' : 'connect the dial on the page', 110, 126, 10.5, COLORS.faint);
      } else if (v.title && v.kind !== 'labels' && v.kind !== 'menu') {
        const size = v.kind === 'prompt' ? fitSize(v.title, 20, 150, 12) : fitSize(v.title, 28, 132, 14);
        const e = text(v.title, 110, v.sub ? 104 : 110, size, v.kind === 'cancel' ? COLORS.mut : v.kind === 'sent' || v.kind === 'zone' ? col(v.cat) : COLORS.fg,
          { 'font-weight': 700, opacity: v.opacity, 'data-role': 'title' });
        if (v.kind === 'cancel') e.setAttribute('text-decoration', 'line-through');
        if (v.sub) text(v.sub.length > 22 ? v.sub.slice(0, 21) + '…' : v.sub, 110, 132, 12, COLORS.mut, { opacity: v.opacity, 'data-role': 'sub' });
      }
      if (v.footer) text(v.footer, 110, 192, 11.5, COLORS[v.footerLevel] || COLORS.grey, { 'data-role': 'footer' });
    }
    t.box.replaceChildren(svg);
  }
  function paintAll() { for (const t of targets) { try { paint(t); } catch (e) { /* window closing */ } } }

  // ---- targets: the PiP window, or the in-page preview panel
  const BOX_CSS = 'html,body{margin:0;height:100%;background:#050505;overflow:hidden}#rdov{width:100vw;height:100vh}';
  function addTarget(doc, win, box, kind) {
    const t = { doc, win, box, kind };
    targets.push(t);
    t.timer = win.setInterval(() => paint(t), 100);   // the target's own timer: not throttled while the page tab is hidden
    paint(t);
    return t;
  }
  function removeTarget(t) {
    try { t.win.clearInterval(t.timer); } catch (e) { /* closed */ }
    targets = targets.filter(x => x !== t);
    if (!targets.length) stopFeed();
    renderMount();
  }
  async function popOut() {
    const size = pref.size === 'strip' ? { width: 320, height: 64 } : { width: 220, height: 220 };
    let why = '', late = false, req = null;
    if ('documentPictureInPicture' in window && !targets.some(t => t.kind === 'pip')) {
      try {
        // some setups never settle the request (headless, some policies): give up after 3 s and use the preview
        late = false;
        req = window.documentPictureInPicture.requestWindow(size);
        const w = await Promise.race([req, new Promise((_, rej) => setTimeout(() => { late = true; rej(new Error('the pop-out window did not open')); }, 3000))]);
        w.document.title = 'RaDial overlay';
        const st = w.document.createElement('style'); st.textContent = BOX_CSS; w.document.head.append(st);
        const box = w.document.createElement('div'); box.id = 'rdov'; w.document.body.append(box);
        const t = addTarget(w.document, w, box, 'pip');
        const openedAt = Date.now();
        w.addEventListener('pagehide', () => {
          removeTarget(t);
          if (Date.now() - openedAt < 1500) preview('the pop-out window closed at once');   // e.g. headless or a policy
        });
        w.addEventListener('resize', () => paint(t));
        closePreview();
        startFeed(); renderMount();
        return 'pip';
      } catch (e) {
        why = e && e.message ? e.message : String(e);
        if (late && req) req.then(w => { try { w.close(); } catch (x) { /* gone */ } }, () => {});
      }
    } else if (!('documentPictureInPicture' in window)) why = 'this browser has no pop-out windows (Document Picture-in-Picture)';
    preview(why);
    return 'preview';
  }
  let previewT = null;
  function preview(why) {
    if (previewT) { closePreview(); }
    const strip = pref.size === 'strip';
    const panel = document.createElement('div');
    panel.id = 'rdovPreview';
    panel.setAttribute('role', 'region'); panel.setAttribute('aria-label', 'Overlay preview');
    panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:60;background:#050505;border:1px solid #2b3125;border-radius:12px;padding:6px;box-shadow:0 8px 30px #000a';
    const box = document.createElement('div');
    box.className = 'rdov-box';
    box.style.cssText = 'width:' + (strip ? 320 : 220) + 'px;height:' + (strip ? 64 : 220) + 'px';
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;font:11.5px system-ui,sans-serif;color:#8a9380;margin-top:4px;max-width:' + (strip ? 320 : 220) + 'px';
    const note = document.createElement('span'); note.textContent = why ? 'Preview in the page (pop-out not available: ' + why + ')' : 'Preview in the page';
    const x = document.createElement('button'); x.type = 'button'; x.textContent = 'Close'; x.onclick = closePreview;
    bar.append(note, x);
    panel.append(box, bar);
    document.body.append(panel);
    previewT = addTarget(document, window, box, 'preview');
    startFeed(); renderMount();
  }
  function closePreview() { if (!previewT) return; const t = previewT; previewT = null; const p = document.getElementById('rdovPreview'); if (p) p.remove(); removeTarget(t); }
  function closeAll() {
    for (const t of [...targets]) { if (t.kind === 'pip') { try { t.win.close(); } catch (e) { /* gone */ } removeTarget(t); } }
    closePreview();
  }

  // ---- feed: the dial's live stream through radialSerial, or the demo stream
  function wantSource() {
    const l = window.radialSerial;
    if (l && l.connected) return 'serial';
    if (pg.conn() === 'demo') return 'demo';
    return null;
  }
  let subscribedTo = null;
  function startFeed() { syncFeed(); }
  function stopFeed() {
    clearTimeout(demoT); demoT = null;
    if (typeof unsub === 'function') { try { unsub(); } catch (e) { /* ignore */ } subscribedTo = null; }   // the next start subscribes again
    unsub = null;
    const l = window.radialSerial;   // 0.30 review P2: the page's own mirror may still want the stream (live() counts holders)
    if (liveOn && l && l.connected) (typeof l.live === 'function' ? l.live(false) : l.send({ cmd: 'live', on: false })).catch(() => {});
    liveOn = false; source = null;
  }
  function syncFeed() {
    if (!targets.length) return;
    const want = wantSource();
    if (want === source) return;
    stopFeed(); source = want;
    if (want === 'serial') {
      const l = window.radialSerial;
      if (subscribedTo !== l) {   // on() has no documented unsubscribe: subscribe once per link object and gate on `source`
        subscribedTo = l;
        const r = l.on('lv', o => { if (source === 'serial') feed(o); });
        if (typeof r === 'function') unsub = r;
      }
      (typeof l.live === 'function' ? l.live(true) : l.send({ cmd: 'live', on: true })).then(r => { liveOn = !!(r && r.ok); if (!liveOn) say('The dial did not start its live stream' + (r && r.error ? ': ' + r.error : '') + '.'); }).catch(e => say('Live stream: ' + e.message));
    } else if (want === 'demo') {
      const run = () => {
        const steps = demoScript(layoutNow(), demoStep++);
        let at = 0;
        for (const [dt, line] of steps) { at += dt; setTimeout(() => { if (source === 'demo') feed(line); }, at); }
        feed({ lv: 'hb', fw: 'demo', fp: '----', target: 'usb', screen: 'home', practice: false, app: ['ps', 'pacs', 'other'][demoStep % 3] });
        demoT = setTimeout(run, Math.max(2600, at + 1500));
      };
      run();
    }
  }
  setInterval(syncFeed, 1000);

  // ---- the mount: buttons on the page
  function say(t) { if (statusEl) statusEl.textContent = t; }
  function findMount() { return document.getElementById('overlay-mount'); }   // lane P's mount under the dial
  function btn(text, title, on, extra) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = text; if (title) b.title = title; b.onclick = on;
    if (extra) for (const k in extra) b.setAttribute(k, extra[k]);
    return b;
  }
  function renderMount() {
    if (!mount) return;
    const open = targets.length > 0, morning = /(^|[#&])overlay\b/.test(location.hash);
    const main = btn(open ? 'Close overlay' : morning ? 'Start overlay' : 'Pop out overlay',
      'An always-on-top mini window that shows what the dial armed and sent. Put it on the dictation monitor, never on a diagnostic display.',
      () => (open ? closeAll() : popOut()), { id: 'bOverlay', 'aria-pressed': String(open) });
    if (morning && !open) main.className = 'pri';
    const size = document.createElement('select');
    size.setAttribute('aria-label', 'Overlay size'); size.id = 'overlaySize';
    for (const [v, n] of [['square', '220 × 220'], ['strip', 'Strip 320 × 64']]) { const o = document.createElement('option'); o.value = v; o.textContent = n; size.append(o); }
    size.value = pref.size;
    size.onchange = () => { pref.size = size.value; savePref(); if (open) { const pip = targets.some(t => t.kind === 'pip'); closeAll(); if (pip) popOut(); else preview(''); } };
    const link = btn('Copy start link', 'A bookmark that opens this page ready to start the overlay with one click each morning', async () => {
      const url = location.href.replace(/#.*$/, '') + '#overlay';
      try { await navigator.clipboard.writeText(url); say('Copied: ' + url + ' (bookmark it)'); } catch (e) { say('Bookmark this: ' + url); }
    });
    statusEl = document.createElement('span'); statusEl.className = 'mut'; statusEl.style.fontSize = '11.5px'; statusEl.setAttribute('role', 'status');
    mount.replaceChildren(main, size, link, statusEl);
    if (open && !wantSource()) say('Connect the dial (or start Demo) to feed the overlay.');
  }
  function init() {
    mount = findMount();
    renderMount();
    // R77: the page's drill (P) announces each prompt; the overlay shows it while idle (done / paused clears it)
    window.addEventListener('radial:drill', e => { const d = e.detail || {}; prompt(d.done || d.paused ? '' : d.prompt || ''); });
    if (mount && /(^|[#&])overlay\b/.test(location.hash)) { try { mount.scrollIntoView({ block: 'center' }); } catch (e) { /* old browser */ } }
  }
  Object.assign(api, { open: popOut, preview, close: closeAll, feed, prompt });
  Object.defineProperty(api, 'state', { get: () => state });
  Object.defineProperty(api, 'targets', { get: () => targets.map(t => t.kind) });
  window.RadialOverlay = api;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(this);
