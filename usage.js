// RaDial usage stats panel (0.17 x3). Loaded after the page's main script; uses its helpers
// (h, $, put, callEv, conn, P, B, cfg, SWIPES, shortLabel, bound, swapTargets, setLayer, touch, renderPanel, say, plural).
// {"cmd":"usage"} -> {"ev":"usage","since":<s>,"counts":{event:n},"rejects":{reason:n}}; {"cmd":"usage","reset":true} clears.
// The panel (More > Usage) shows bars per event, cancel / reject rates and suggestions (e.g. the most-used swipe sits on a
// hard diagonal -> swap it with the least-used cardinal). Demo mode answers with made-up numbers.
(function () {
  'use strict';
  let last = null, busy = false, err = '';
  const applied = new Set();   // suggestions already applied this session (counts are by event, not by action)
  const DIAG = ['swipe_ur', 'swipe_dr', 'swipe_dl', 'swipe_ul'], CARD = ['swipe_u', 'swipe_r', 'swipe_d', 'swipe_l'];
  const TOUCH = /^(tap|double_tap|triple_tap|swipe_(u|ur|r|dr|d|dl|l|ul)|ring|ring_[lr])$/;
  const REASON = {
    cancel: 'cancelled', short: 'too short', moved: 'moved, no swipe', busy: 'busy (scroll)',
    zone_no_turn: 'zone, no turn', scroll_lock: 'scroll lock', edge: 'edge'
  };

  // demo: numbers that make every suggestion show up once
  let demoCounts = null;
  function demoData() {
    return {
      counts: { swipe_ur: 142, swipe_ul: 70, swipe_l: 88, swipe_r: 61, swipe_d: 40, swipe_dr: 35, swipe_dl: 12, swipe_u: 9, tap: 20, double_tap: 31,
        turn_r: 410, turn_l: 380, touch_turn_r: 60, touch_turn_l: 55, sector_1_turn_r: 44, sector_3_turn_l: 20, click: 25, double_click: 6, triple_click: 3 },
      rejects: { cancel: 18, short: 96, moved: 9, zone_no_turn: 61, busy: 6 }, since: 3 * 86400 + 4 * 3600
    };
  }
  function demo(o) {
    if (!demoCounts) demoCounts = demoData();
    if (o.reset) { demoCounts = { counts: {}, rejects: {}, since: 0 }; return { ok: true }; }
    return Object.assign({ ev: 'usage' }, JSON.parse(JSON.stringify(demoCounts)));
  }

  async function read() {
    if (!conn) { say('Connect (or start Demo) to read usage from the dial.', 'err'); return; }
    busy = true; err = ''; render();
    try {
      const r = await callEv({ cmd: 'usage' }, 'usage', false);
      if (!r || typeof r.counts !== 'object') throw new Error(r && r.error || 'bad reply');
      last = { counts: r.counts || {}, rejects: r.rejects || {}, since: +r.since || 0, at: Date.now() };
    } catch (e) { err = e.message; }
    busy = false; render();
  }
  async function reset() {
    if (!conn) return;
    if (!confirm('Clear the usage counts on the dial? This cannot be undone.')) return;
    try {
      const r = await callEv({ cmd: 'usage', reset: true }, 'usage', true);
      if (r && r.ok === false) throw new Error(r.error || 'dial refused');
      applied.clear(); say('Usage counts cleared on the dial.', 'ok');
    } catch (e) { say('Usage reset failed: ' + e.message, 'err'); }
    await read();
  }

  function sinceText(s) {
    if (s > 1e9) return 'since ' + new Date(s * 1000).toLocaleDateString();
    if (!s) return 'just reset';
    const d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), mm = Math.floor(s % 3600 / 60);
    return 'over ' + (d ? d + ' d ' : '') + (d || hh ? hh + ' h' : mm + ' min') + ' since the last reset';
  }
  function evName(ev) {
    const sw = SWIPES.find(s => s[0] === ev);
    if (sw) return 'Swipe ' + sw[2].replace(" o'clock", ':00');
    let m = /^sector_(\d)_(turn_l|turn_r|click)$/.exec(ev);
    if (m) return 'Zone ' + m[1] + ' ' + { turn_l: '⟲', turn_r: '⟳', click: 'click' }[m[2]];
    m = /^(touch_|press_)?turn_([lr])$/.exec(ev);
    if (m) return (m[1] === 'touch_' ? 'Rest ' : m[1] === 'press_' ? 'Press+turn ' : 'Knob ') + (m[2] === 'l' ? '⟲' : '⟳');
    return ev.replace(/_/g, ' ');
  }
  function evAction(ev) { try { const a = B()[ev]; return bound(a) ? shortLabel(a) : ''; } catch (e) { return ''; } }
  const nTouch = n => n + ' touch' + (n === 1 ? '' : 'es');
  const pct = (n, d) => d ? Math.round(n * 1000 / d) / 10 + '%' : '—';

  function suggestions(u) {
    const c = u.counts, rj = u.rejects, p = P(), out = [];
    const n = ev => c[ev] || 0;
    const touches = Object.keys(c).filter(k => TOUCH.test(k)).reduce((a, k) => a + c[k], 0);
    const att = touches + Object.values(rj).reduce((a, v) => a + v, 0);
    const rate = k => att ? (rj[k] || 0) / att : 0;
    const b = B();
    // most-used swipe on a hard diagonal -> swap with the least-used cardinal
    const sw = SWIPES.map(s => s[0]).filter(ev => bound(b[ev]) && !applied.has('swap:' + ev));
    const top = sw.slice().sort((x, y) => n(y) - n(x))[0];
    if (top && DIAG.includes(top) && n(top) >= 10) {
      const low = CARD.filter(ev => !applied.has('swap:' + ev)).sort((x, y) => n(x) - n(y))[0];
      if (low && n(top) > n(low) * 1.5) out.push({
        text: 'Your most-used swipe, ' + (evAction(top) || top) + ' (' + n(top) + '), is on a diagonal, ' + evName(top) + '. Diagonals are harder to hit. ' +
          evName(low) + ' (' + (evAction(low) || 'unbound') + ') is used ' + n(low) + ' times: swap them?',
        btn: 'Swap them', go: () => { swapTargets(top, low, false); applied.add('swap:' + top); applied.add('swap:' + low); setLayer('tap'); }
      });
    }
    const arm = p.arm_px ?? 30, can = p.cancel_px ?? 15;
    if ((rj.short || 0) >= 5 && rate('short') > 0.12 && arm - 5 > can && !applied.has('arm'))
      out.push({ text: nTouch(rj.short) + ' stopped short of the arm distance (' + arm + ' px). Lower it to ' + (arm - 5) + ' px?', btn: 'Arm at ' + (arm - 5),
        go: () => { p.arm_px = arm - 5; applied.add('arm'); touch(); } });
    const zh = Math.max(250, p.zone_hold_ms || 300);
    if ((rj.zone_no_turn || 0) >= 5 && rate('zone_no_turn') > 0.08 && zh + 100 <= 1500 && !applied.has('zh'))
      out.push({ text: 'The zone menu opened ' + rj.zone_no_turn + ' times without a knob turn: resting fingers may be opening it. Raise the zone menu hold from ' + zh + ' to ' + (zh + 100) + ' ms?',
        btn: 'Hold ' + (zh + 100) + ' ms', go: () => { p.zone_hold_ms = zh + 100; applied.add('zh'); touch(); } });
    const lock = p.scroll_lock_ms ?? 250;
    if ((rj.busy || 0) >= 5 && rate('busy') > 0.05 && lock >= 100 && !applied.has('lock'))
      out.push({ text: nTouch(rj.busy) + ' only stopped a scroll or autoscroll. If you meant them as swipes, lower the scroll lock from ' + lock + ' to ' + (lock - 100) + ' ms.',
        btn: 'Lock ' + (lock - 100) + ' ms', go: () => { p.scroll_lock_ms = lock - 100; applied.add('lock'); touch(); } });
    if ((rj.cancel || 0) >= 5 && rate('cancel') > 0.15 && can - 3 >= 5 && !applied.has('can'))
      out.push({ text: plural(rj.cancel, 'swipe') + ' were cancelled by sliding back (' + pct(rj.cancel, att) + '). If that was not on purpose, lower the cancel distance from ' + can + ' to ' + (can - 3) + ' px.',
        btn: 'Cancel at ' + (can - 3), go: () => { p.cancel_px = can - 3; applied.add('can'); touch(); } });
    const sr = p.swipe_r ?? 60, rr = p.ring_r ?? 72;
    if ((rj.moved || 0) >= 5 && rate('moved') > 0.1 && sr + 6 < rr && !applied.has('sr'))
      out.push({ text: nTouch(rj.moved) + ' moved but never became a swipe. Start swipes nearer the middle, or widen the swipe start radius from ' + sr + ' to ' + (sr + 6) + ' px.',
        btn: 'Swipe radius ' + (sr + 6), go: () => { p.swipe_r = sr + 6; applied.add('sr'); touch(); } });
    const swTotal = SWIPES.reduce((a, s) => a + n(s[0]), 0), unused = SWIPES.map(s => s[0]).filter(ev => bound(b[ev]) && !n(ev));
    if (swTotal >= 30 && unused.length) out.push({ text: 'Never used: ' + unused.map(ev => (evAction(ev) || ev) + ' (' + evName(ev) + ')').join(', ') + '. Those spots are free for something you use.' });
    return out;
  }

  function bars(entries, col, label) {
    const max = Math.max(1, ...entries.map(e => e[1]));
    return h('ul', { class: 'ub', 'aria-label': label }, entries.map(([k, v, sub]) => h('li', null,
      h('span', { class: 'ubn' }, k, sub ? h('small', null, sub) : null),
      h('span', { class: 'ubb' }, h('i', { style: 'width:' + Math.max(1.5, v * 100 / max).toFixed(1) + '%;background:' + col })),
      h('span', { class: 'ubv' }, String(v)))));
  }

  function render() {
    const box = $('mUsage'); if (!box) return;
    const head = h('div', { class: 'row' },
      h('button', { type: 'button', class: 'small', disabled: !conn || busy, onclick: read }, busy ? 'Reading…' : last ? 'Refresh' : 'Read usage from the dial'),
      h('button', { type: 'button', class: 'small danger', disabled: !conn || busy, onclick: reset }, 'Reset counts'));
    if (!last) {
      put(box, h('p', { class: 'mut', style: 'margin:0 0 4px;font-size:13px' }, 'The dial counts every action it fires and every touch it cancels or rejects (0.17 firmware). ' + (conn ? '' : 'Connect or start Demo to read them.')),
        head, err ? h('p', { class: 'err-inline' }, err) : null);
      return;
    }
    const u = last, c = u.counts, rj = u.rejects;
    const fired = Object.values(c).reduce((a, v) => a + v, 0);
    const touches = Object.keys(c).filter(k => TOUCH.test(k)).reduce((a, k) => a + c[k], 0);
    const cancels = rj.cancel || 0, rejects = Object.entries(rj).filter(([k]) => k !== 'cancel').reduce((a, [, v]) => a + v, 0);
    const att = touches + cancels + rejects;
    const evs = Object.entries(c).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => [evName(k), v, evAction(k)]);
    const rjs = Object.entries(rj).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => [REASON[k] || k.replace(/_/g, ' '), v, pct(v, att)]);
    const sg = suggestions(u);
    put(box,
      h('p', { class: 'mut', style: 'margin:0 0 4px;font-size:12.5px' }, plural(fired, 'action') + ' fired, ' + sinceText(u.since) + '.'),
      h('div', { class: 'ust' },
        h('div', null, h('b', null, String(touches)), h('small', null, 'touch gestures fired')),
        h('div', null, h('b', null, pct(cancels, att)), h('small', null, 'cancel rate (' + cancels + ')')),
        h('div', { class: att && rejects / att > 0.15 ? 'hi' : '' }, h('b', null, pct(rejects, att)), h('small', null, 'reject rate (' + rejects + ')'))),
      sg.length ? h('div', { class: 'usg' }, h('span', { class: 'fl' }, 'Suggestions'), sg.map(s => h('div', { class: 'note' }, s.text, s.btn ? ' ' : null,
        s.btn ? h('button', { type: 'button', class: 'link', onclick: () => { s.go(); render(); say('Applied: ' + s.btn + '. Save to dial to keep it.', 'ok'); } }, s.btn + ' ›') : null))) : null,
      evs.length ? [h('span', { class: 'fl', style: 'margin-top:8px' }, 'Actions fired'), bars(evs, 'var(--nav)', 'Actions fired, most used first')] : h('p', { class: 'mut' }, 'Nothing counted yet.'),
      rjs.length ? [h('span', { class: 'fl', style: 'margin-top:8px' }, 'Cancelled and rejected touches'), bars(rjs, 'var(--media)', 'Cancelled and rejected touches by reason')] : null,
      head, err ? h('p', { class: 'err-inline' }, err) : null);
  }

  const st = document.createElement('style');
  st.textContent = '.ub{list-style:none;margin:0 0 6px;padding:0;display:grid;gap:3px;max-height:320px;overflow:auto}' +
    '.ub li{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(60px,1fr) 3.2em;gap:8px;align-items:center;font-size:12px}' +
    '.ubn{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ubn small{color:var(--muted);margin-left:6px}' +
    '.ubb{height:9px;background:var(--scr);border-radius:5px;overflow:hidden}.ubb i{display:block;height:100%;border-radius:5px}' +
    '.ubv{font-family:var(--mono);font-size:11.5px;text-align:right;color:var(--muted)}' +
    '.ust{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:6px 0}' +
    '.ust>div{background:var(--card2);border:1px solid var(--line);border-radius:9px;padding:5px 8px}' +
    '.ust b{display:block;font-family:var(--display);font-size:17px}.ust small{font-size:10.5px;color:var(--muted)}.ust .hi b{color:var(--media)}' +
    '.usg .note{margin:4px 0}';
  document.head.append(st);

  window.Usage = { render, read, demo, suggestions: () => last ? suggestions(last) : [] };
  render();
})();
