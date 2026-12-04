// RaDial gesture drills (0.16, record mode). Loaded after the page's main script; uses its helpers
// (h, $, call, conn, fw, P, download, say). The page hands every {"ev":"trace"} line to Drill.trace().
// Each trace line from the dial is one try, scored against the prompted gesture:
//   right  = the prompted action fired
//   missed = nothing fired (the dial rejected or ignored the touch)
//   WRONG  = a different action fired (another event, or a ring scroll the other way / when none was asked)
//   ignored = not a try: stopping the knob autoscroll (turn back, press, or a touch the dial rejects as busy)
// While a run is on the dial is muted ({"cmd":"trace","on":true,"mute":true}): it sends nothing to the computer.
// Pass mark (AJ): 49 of 50 right and zero wrong, scaled to the tries setting (right >= ceil(tries * 49 / 50)).
(function () {
  'use strict';
  const CLOCK = ['12:00', '1:30', '3:00', '4:30', '6:00', '7:30', '9:00', '10:30'];
  const SW = ['swipe_u', 'swipe_ur', 'swipe_r', 'swipe_dr', 'swipe_d', 'swipe_dl', 'swipe_l', 'swipe_ul'];
  const ZONE_DIR = ['up', 'right', 'down', 'left'];

  // Gesture catalogue: id, short label, prompt, what counts as right. All are on by default.
  function zoneName(n) {
    try { const b = P().bind || {}, a = b['sector_' + n + '_turn_r'] || b['sector_' + n + '_turn_l']; if (a && a.label) return a.label; } catch (e) {}
    return 'zone ' + n;
  }
  function catalogue() {
    const g = [
      { id: 'tap', label: 'Tap', prompt: 'Tap', hint: 'Anywhere on the glass.', fired: 'tap' },
      { id: 'double_tap', label: 'Double tap', prompt: 'Double tap', hint: 'Two quick taps.', fired: 'double_tap' },
    ];
    SW.forEach((ev, i) => g.push({ id: ev, label: 'Swipe ' + CLOCK[i], prompt: 'Swipe to ' + CLOCK[i], hint: 'From the middle, lift at the end.', fired: ev }));
    g.push({ id: 'ring_cw', label: 'Ring scroll clockwise', prompt: 'Ring scroll clockwise', hint: 'Finger on the outer band, slide around.', ring: 1 });
    g.push({ id: 'ring_ccw', label: 'Ring scroll counter-clockwise', prompt: 'Ring scroll counter-clockwise', hint: 'Finger on the outer band, slide around.', ring: -1 });
    for (let n = 1; n <= 4; n++) {
      g.push({ id: 'zone_' + n, label: 'Zone ' + n + ' (' + ZONE_DIR[n - 1] + ')', prompt: 'Hold, swipe ' + ZONE_DIR[n - 1] + ', turn',
        hint: zoneName(n) + ': rest a finger, swipe ' + ZONE_DIR[n - 1] + ', turn the knob, lift.', zone: n });
    }
    g.push({ id: 'knob_auto', label: 'Knob autoscroll', prompt: 'Turn the knob clockwise', hint: 'No finger on the glass: autoscroll down. Turn back, press or tap to stop; stops are not scored.', knob: 'turn_r' });
    return g;
  }

  // One trace line -> 'right' | 'missed' | 'wrong' | 'ignored' for gesture g.
  function score(g, t) {
    const fired = t.fired == null ? null : String(t.fired);
    if (g.fired && fired === g.fired) return 'right';
    if (g.zone && t.kind === 'zone' && t.zone === g.zone) return 'right';
    if (g.knob && t.kind === 'knob' && fired === g.knob) return 'right';
    if (g.knob) {   // the autoscroll drill: the stop after each try is its own record, not a try
      const back = g.knob === 'turn_r' ? 'turn_l' : 'turn_r';
      if (t.kind === 'knob' && (fired === back || fired === 'click' || (!fired && Math.sign(t.travel || 0) !== (g.knob === 'turn_r' ? 1 : -1)))) return 'ignored';
      if (t.kind === 'reject' && t.why === 'busy') return 'ignored';
    }
    if (g.ring && t.kind === 'ring' && Math.sign(t.travel || 0) === g.ring) return 'right';
    if (fired) return 'wrong';
    if (t.kind === 'ring' && t.travel) return 'wrong';   // scrolled when something else was asked (or the other way)
    return 'missed';
  }
  function passMark(tries) { return Math.ceil(tries * 49 / 50); }
  function passed(r, tries) { return r.wrong === 0 && r.right >= passMark(tries); }

  // ---------------------------------------------------------------- state
  const PREF = 'radial.drill';
  let prefs = { tries: 50, off: [] };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREF) || '{}')); } catch (e) {}
  function savePrefs() { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch (e) {} }

  let run = null;  // {tries, gestures:[{g, right, missed, wrong, tries:[]}], idx, traces:[], t0, paused}

  // ---------------------------------------------------------------- styles (scoped to the drill)
  const css = `
.drill .glist{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:2px 10px;margin:6px 0}
.drill .glist label{font-size:13px}
#drillRun{position:fixed;inset:0;z-index:50;background:var(--bg);display:flex;flex-direction:column;align-items:center;
  justify-content:center;gap:14px;padding:16px;text-align:center;overflow:auto}
#drillRun .kick{font-family:var(--mono);font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
#drillRun .big{font-family:var(--display);font-weight:700;font-size:clamp(34px,8vw,72px);line-height:1.05;margin:0}
#drillRun .hint{color:var(--muted);font-size:15px;margin:0;max-width:36em}
#drillRun .tally{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
#drillRun .tally span{font-family:var(--mono);font-size:15px;padding:6px 14px;border-radius:99px;background:var(--card2);border:1px solid var(--line)}
#drillRun .tally .r{color:var(--ok)}#drillRun .tally .w{color:var(--err);font-weight:700}
#drillRun .last{min-height:1.6em;font-family:var(--mono);font-size:13px;color:var(--muted)}
#drillRun .last.wrong{color:var(--err);font-weight:700}#drillRun .last.right{color:var(--ok)}
#drillRun .dots{display:flex;flex-wrap:wrap;gap:3px;max-width:520px;justify-content:center}
#drillRun .dots i{width:9px;height:9px;border-radius:50%;background:var(--line)}
#drillRun .dots i.right{background:var(--ok)}#drillRun .dots i.missed{background:var(--faint);opacity:.6}
#drillRun .dots i.wrong{background:var(--err)}
#drillRun table{border-collapse:collapse;font-size:14px;margin:4px auto}
#drillRun th,#drillRun td{padding:4px 10px;border-bottom:1px solid var(--line);text-align:right}
#drillRun th:first-child,#drillRun td:first-child{text-align:left}
#drillRun td.pass{color:var(--ok);font-weight:600}#drillRun td.fail{color:var(--err);font-weight:700}
`;
  document.head.append(h('style', null, css));

  // ---------------------------------------------------------------- setup panel (in the More section)
  function renderSetup() {
    let box = $('mDrill');
    if (!box) {
      const grid = document.querySelector('#more .moregrid');
      if (!grid) return;
      box = h('section', { id: 'mDrill', class: 'drill' });
      grid.append(box);
    }
    const gs = catalogue();
    const tries = h('input', { type: 'number', min: 5, max: 200, step: 1, value: prefs.tries, style: 'width:5em',
      onchange: e => { const v = Math.round(+e.target.value); prefs.tries = v >= 5 && v <= 200 ? v : 50; e.target.value = prefs.tries; savePrefs(); } });
    const live = typeof conn !== 'undefined' && conn === 'serial';
    box.replaceChildren(
      h('h3', null, 'Gesture drills'),
      h('p', { class: 'mut', style: 'margin:0 0 6px;font-size:13px' },
        'Measures how reliably the dial reads each gesture. The page prompts a gesture, the dial reports what it saw, and each try scores right, missed (nothing fired) or WRONG (a different action fired). Pass: 49 of 50 right and zero wrong. While a drill runs the dial sends no keys or clicks to the computer, and the page also swallows any key that reaches it (except Esc). Firmware older than 0.16 cannot mute: there app and tab switch keys still act on the computer.'),
      h('div', { class: 'glist', role: 'group', 'aria-label': 'Gestures to drill' },
        gs.map(g => h('label', null, h('input', { type: 'checkbox', checked: !prefs.off.includes(g.id),
          onchange: e => { prefs.off = prefs.off.filter(x => x !== g.id); if (!e.target.checked) prefs.off.push(g.id); savePrefs(); } }), ' ' + g.label))),
      h('div', { class: 'row' }, h('label', null, 'Tries per gesture ', tries),
        h('button', { type: 'button', class: 'pri', id: 'bDrill', disabled: !live, onclick: start }, 'Start drill')),
      live ? null : h('p', { class: 'mut', style: 'margin:0;font-size:12.5px' }, 'Connect the dial to drill (needs firmware 0.16 or later).'));
  }

  // ---------------------------------------------------------------- run
  async function setTrace(on) {   // on: record mode + mute (the dial sends no HID output during the drill)
    const r = await call(on ? { cmd: 'trace', on: true, mute: true } : { cmd: 'trace', on: false });
    if (!r || !r.ok) throw new Error((r && r.error) || 'dial refused');
  }
  async function start() {
    const gs = catalogue().filter(g => !prefs.off.includes(g.id));
    if (!gs.length) { say('Pick at least one gesture to drill.', 'err'); return; }
    try { await setTrace(true); }
    catch (e) { say('Drill: the dial did not start record mode (' + e.message + '). Update the firmware to 0.16.', 'err'); return; }
    run = { tries: prefs.tries, idx: 0, t0: Date.now(), traces: [], paused: false, done: false,
      gestures: gs.map(g => ({ g, right: 0, missed: 0, wrong: 0, tries: [] })) };
    document.body.append(h('div', { id: 'drillRun', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Gesture drill' }));
    document.addEventListener('keydown', onKey, true);   // capturing: runs before the page's own shortcuts
    renderRun();
  }
  async function stop() {
    if (!run) return;
    run.done = true;
    try { await setTrace(false); } catch (e) {}
    renderRun();
  }
  function close() {
    if (run && !run.done) stop();
    run = null;
    document.removeEventListener('keydown', onKey, true);
    const o = $('drillRun'); if (o) o.remove();
    renderSetup();
  }
  // Fallback for keys the dial still sends (firmware without mute): during a run swallow every key but Esc, so
  // Alt+Left, Tab, Ctrl+-/= and the like cannot navigate, move focus or zoom the page. The OS app / tab switchers
  // (Alt+Tab, Cmd+Tab, Ctrl+Tab in some browsers) cannot be blocked from a page.
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (run && !run.done) stop(); else close(); return; }
    if (run && !run.done) { e.preventDefault(); e.stopPropagation(); }
  }
  function skip() {
    if (!run || run.done) return;
    next();
  }
  function next() {
    run.idx++;
    if (run.idx >= run.gestures.length) { stop(); return; }
    run.paused = true;   // a short gap so a late trace from the last gesture is not scored on the new one
    renderRun();
    setTimeout(() => { if (run) { run.paused = false; renderRun(); } }, 1200);
  }

  function onTrace(t) {
    if (!run || run.done) return;
    const rec = { at: Date.now() - run.t0, trace: t };
    const cur = run.gestures[run.idx];
    if (run.paused || !cur) { rec.ignored = true; run.traces.push(rec); return; }
    const res = score(cur.g, t);
    rec.gesture = cur.g.id; rec.result = res;
    run.traces.push(rec);
    if (res === 'ignored') { run.last = { res, t }; renderRun(); return; }
    cur[res]++;
    cur.tries.push({ n: cur.tries.length + 1, result: res, trace: t });
    run.last = { res, t };
    if (cur.tries.length >= run.tries) next(); else renderRun();
  }

  function describe(t) {
    const bits = [t.kind];
    if (t.fired) bits.push('fired ' + t.fired);
    if (t.kind === 'ring') bits.push((t.travel > 0 ? '+' : '') + t.travel + '°');
    if (t.why) bits.push(t.why);
    if (t.ms != null) bits.push(t.ms + ' ms');
    return bits.join(' · ');
  }

  function renderRun() {
    const o = $('drillRun'); if (!o || !run) return;
    if (run.done) { o.replaceChildren(...card()); return; }
    const cur = run.gestures[run.idx], n = cur.tries.length;
    const last = run.last && !run.paused ? run.last : null;
    o.replaceChildren(
      h('div', { class: 'kick' }, 'Gesture ' + (run.idx + 1) + ' of ' + run.gestures.length + ' · try ' + Math.min(n + 1, run.tries) + ' of ' + run.tries),
      h('h2', { class: 'big', 'aria-live': 'polite' }, run.paused ? 'Next: ' + cur.g.prompt : cur.g.prompt),
      h('p', { class: 'hint' }, run.paused ? 'Get ready...' : cur.g.hint),
      h('div', { class: 'tally', 'aria-live': 'polite' },
        h('span', { class: 'r' }, 'right ' + cur.right), h('span', null, 'missed ' + cur.missed), h('span', { class: 'w' }, 'WRONG ' + cur.wrong)),
      h('div', { class: 'dots', 'aria-hidden': 'true' },
        Array.from({ length: run.tries }, (_, i) => h('i', { class: cur.tries[i] ? cur.tries[i].result : '' }))),
      h('div', { class: 'last' + (last ? ' ' + last.res : '') },
        last ? (last.res === 'wrong' ? 'WRONG: ' : last.res === 'missed' ? 'Missed: ' : last.res === 'ignored' ? 'Stop (not a try): ' : 'Right: ') + describe(last.t) : ''),
      h('div', { class: 'row', style: 'justify-content:center' },
        h('button', { type: 'button', onclick: skip }, 'Skip gesture'),
        h('button', { type: 'button', class: 'danger', onclick: stop }, 'Stop')));
  }

  function card() {
    const rows = run.gestures.filter(r => r.tries.length);
    const all = rows.length && rows.every(r => r.tries.length >= run.tries && passed(r, run.tries));
    return [
      h('div', { class: 'kick' }, 'Drill finished · pass = ' + passMark(run.tries) + ' of ' + run.tries + ' right, zero wrong'),
      h('h2', { class: 'big' }, rows.length ? (all ? 'All passed' : 'Score card') : 'No tries recorded'),
      rows.length ? h('table', null,
        h('thead', null, h('tr', null, ['Gesture', 'Tries', 'Right', 'Missed', 'Wrong', ''].map(s => h('th', null, s)))),
        h('tbody', null, rows.map(r => {
          const full = r.tries.length >= run.tries, ok = full && passed(r, run.tries);
          return h('tr', null, h('td', null, r.g.label), h('td', null, String(r.tries.length)), h('td', null, String(r.right)),
            h('td', null, String(r.missed)), h('td', { class: r.wrong ? 'fail' : '' }, String(r.wrong)),
            h('td', { class: ok ? 'pass' : 'fail' }, ok ? 'PASS' : full ? 'FAIL' : r.wrong ? 'FAIL' : 'incomplete'));
        }))) : null,
      h('div', { class: 'row', style: 'justify-content:center' },
        h('button', { type: 'button', class: 'pri', onclick: saveRun }, 'Save run'),
        h('button', { type: 'button', onclick: close }, 'Close'))];
  }

  function saveRun() {
    if (!run) return;
    const d = new Date(run.t0), pad = x => String(x).padStart(2, '0');
    const stamp = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes());
    let profile = null; try { profile = P().name || null; } catch (e) {}
    const out = {
      radial_drill: 1, started: d.toISOString(), fw: typeof fw !== 'undefined' ? fw : null, profile,
      tries_per_gesture: run.tries, pass_mark: passMark(run.tries),
      scores: run.gestures.map(r => ({ gesture: r.g.id, label: r.g.label, tries: r.tries.length, right: r.right, missed: r.missed,
        wrong: r.wrong, pass: r.tries.length >= run.tries && passed(r, run.tries) })),
      tries: run.gestures.flatMap(r => r.tries.map(x => ({ gesture: r.g.id, n: x.n, result: x.result }))),
      traces: run.traces,   // every trace line the dial sent during the run, with ms since the start
    };
    download(JSON.stringify(out, null, 1), 'radial-drill-' + stamp + '.json');
  }

  // A disconnect mid-run ends it (the dial forgets record mode on its own when it restarts).
  let wasLive = null;
  setInterval(() => {
    const live = typeof conn !== 'undefined' && conn === 'serial';
    if (run && !run.done && !live) { run.done = true; renderRun(); }
    if (live !== wasLive) { wasLive = live; renderSetup(); }
  }, 1000);

  window.Drill = { trace: onTrace, score, passMark, passed, catalogue, render: renderSetup };
  renderSetup();
})();
