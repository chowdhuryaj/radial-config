// RaDial "Try it" (0.17 x5). Loaded after the page's main script; uses its helpers
// (h, $, put, sv, txt, ann, pt, P, B, cfg, layer, SWIPES, modeInfo, mouseView, shortLabel, bound, COL, cat, BODY, MONO, DISP).
// Drag on the drawn dial with the mouse to see what the dial would do with the current profile, no serial needed:
//  - Tap & swipe / Hold & turn layers = the home screen (swipe8): tap / double tap (a still touch shorter than
//    min(center_tap_max_ms, hold_ms)), 8-way swipe from inside swipe_r (armed while past arm_px, fires on lift only if
//    still past it; once armed, back inside cancel_px cancels), ring scroll from ring_r out (between them the first
//    12 px decide), still (under 12 px) for zone_hold_ms = zone menu (swipe to a zone, then the knob turn runs its
//    mode), rest + turn. Mirrors src/engine/engine.cpp radialMove / endTouch / tapEnd (test/test_tryit pins them).
//  - Mouse layer = mouse mode (src/engine/mouse.cpp): ring band (only when the profile's ring mode is not off) = ring
//    scroll as on home; inside it tap = left click at once on lift (two taps = two clicks, the computer's double
//    click; 0.18), slide = cursor (rim glide), still
//    swipe_ms then swipe = one of 4 zones (the profile's arm_px / cancel_px; the arm sticks, a cancel is final), still
//    right_ms (within 6 px) = right click (lifted still before it = a slow tap, left click), tap then touch near it and
//    slide = drag; a touch under 180 ms that stayed within 8 px is a tap even if it rolled past 3 px. No ring taps anywhere. Touch lock = no touch.
// The overlay svg (#tryov) sits on top of the dial drawing with the same viewBox (1 unit = 1 px of the 240 px glass).
(function () {
  'use strict';
  const ov = $('tryov'), out = $('tryOut'), btn = $('bTry');
  if (!ov || !out || !btn) return;
  let on = false, tch = null, raf = 0, lastTap = null, hist = [], now = '';
  const DIR8 = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];
  const ZN = ['up', 'right', 'down', 'left'], MZEV = ['swipe_u', 'swipe_r', 'swipe_d', 'swipe_l'];
  const MOVE = 12, DECIDE = 12;   // home: TAP_MOVE_PX (a tap / zone menu rest moves less), ring/swipe decision travel (px)
  const M_STILL = 3, M_SLOP = 6, M_DRAG_MS = 200, RIM = 12;   // mouse mode: MOVE_PX before swipe_ms, HOLD_SLOP_PX after
  const M_TAP_MS = 180, M_TAP_SLOP = 8, M_DRAG_NEAR = 25;   // Mouse::TAP_MS / TAP_SLOP_PX (a short rolled tap clicks), DRAG_NEAR_PX
  const LIME = '#b6f23a', AMB = '#ffb547', RED = '#ff8a80';

  const isMouse = () => layer === 'mouse';
  function prm() {
    const p = P();
    return { sr: p.swipe_r ?? 60, rr: p.ring_r ?? 72, arm: p.arm_px ?? 30, can: p.cancel_px ?? 15, zh: Math.max(250, p.zone_hold_ms || 300),
      tw: cfg.tap_window_ms ?? 200, ring: p.ring || {}, scale: cfg.scroll_scale ?? 1,
      ringOn: ((p.ring && p.ring.mode) || 'none') !== 'none',   // mouse mode: ring off = no ring band (main.cpp applyMouse)
      tapMin: cfg.slice_min_ms ?? 40, tapMax: Math.min(cfg.center_tap_max_ms ?? 250, cfg.hold_ms ?? 450) };
  }
  const deg = (dx, dy) => (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;    // 0 = 12 o'clock, clockwise
  const sector = (a, n) => Math.round(a / (360 / n)) % n;
  function local(e) { const m = ov.getScreenCTM().inverse(); const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return { x: q.x, y: q.y }; }
  function act(ev) { const a = B()[ev]; return bound(a) ? shortLabel(a) : null; }
  function mact(ev) { const a = mouseView().bind[ev]; return bound(a) ? shortLabel(a) : null; }
  const zoneName = n => modeInfo('z' + n).name || null;

  // ------------------------------------------------------------------ classifier
  function down(e) {
    if (e.button !== 0) return;
    const q = local(e), r0 = Math.hypot(q.x, q.y);
    if (r0 > 120) { setNow('Off the glass: the dial has no touch out there.'); return; }
    if (cfg.touch_lock) {   // the dial ignores every touch that lands (home and mouse mode); the knob still works
      const m = 'Touch lock is on: the dial ignores touches (the knob still works)';
      hist.unshift(m); hist = hist.slice(0, 5); setNow(m); draw(null); return;
    }
    e.preventDefault(); ov.setPointerCapture(e.pointerId);
    const t = performance.now(), P0 = prm();
    tch = { id: e.pointerId, x0: q.x, y0: q.y, r0, t0: t, x: q.x, y: q.y, path: [[q.x, q.y]], d: 0, maxd: 0, kind: null, armed: false, dir: null, zone: null,
      menu: false, movedEarly: false, everArmed: false, cancel: false, moved: false, ang: 0, lastA: deg(q.x, q.y), fired: null, mouse: isMouse(), p: P0, mv: mouseView(),
      dragOK: false };
    if (tch.mouse) {
      tch.dragOK = tch.mv.drag && lastTap && lastTap.mouse && t - lastTap.t <= M_DRAG_MS &&
        Math.hypot(q.x - lastTap.x, q.y - lastTap.y) <= M_DRAG_NEAR;   // near the tap only
      if (P0.ringOn && r0 >= P0.rr) tch.kind = 'ring';   // ring off: the whole glass is the trackpad
    } else if (r0 >= P0.rr) tch.kind = 'ring';
    else if (r0 <= P0.sr) tch.kind = 'swipe';
    tick(); raf = requestAnimationFrame(loop);
  }
  function move(e) {
    if (!tch || e.pointerId !== tch.id) return;
    const q = local(e); tch.x = q.x; tch.y = q.y; tch.path.push([q.x, q.y]);
    if (tch.path.length > 400) tch.path.splice(1, 1);
    tick();
  }
  function loop() { if (!tch) return; tick(); raf = requestAnimationFrame(loop); }
  function up(e) {
    if (!tch || e.pointerId !== tch.id) return;
    cancelAnimationFrame(raf); tick();
    const res = tch.mouse ? liftMouse(tch) : liftHome(tch);
    hist.unshift(res); hist = hist.slice(0, 5);
    const t = tch; tch = null; draw(t, true); setNow(null);
  }

  // per frame / move: update the state of the touch
  function tick() {
    const t = tch, dt = performance.now() - t.t0, dx = t.x - t.x0, dy = t.y - t.y0;
    t.d = Math.hypot(dx, dy); t.maxd = Math.max(t.maxd, t.d); t.dt = dt;
    if (t.kind === 'ring') {
      const a = deg(t.x, t.y); let da = a - t.lastA; if (da > 180) da -= 360; if (da < -180) da += 360; t.ang += da; t.lastA = a;
    } else if (t.mouse) tickMouse(t, dt);
    else tickHome(t, dt);
    draw(t, false);
    setNow(status(t));
  }
  function tickHome(t, dt) {
    const p = t.p;
    if (t.kind === null && t.d >= DECIDE) {   // landed between swipe_r and ring_r: the first 12 px decide
      const ux = t.x0 / t.r0, uy = t.y0 / t.r0, dx = t.x - t.x0, dy = t.y - t.y0, rad = Math.abs(dx * ux + dy * uy), tan = Math.abs(dx * uy - dy * ux);
      t.kind = tan > rad ? 'ring' : 'swipe';
      if (t.kind === 'ring') { t.lastA = deg(t.x0, t.y0); const a = deg(t.x, t.y); let da = a - t.lastA; if (da > 180) da -= 360; if (da < -180) da += 360; t.ang = da; t.lastA = a; }
    }
    if (t.kind === 'ring') return;
    if (!t.menu && !t.movedEarly) {
      if (t.d >= MOVE) t.movedEarly = true;
      else if (dt >= p.zh && t.r0 < p.rr) { t.menu = true; if (t.kind === null) t.kind = 'swipe'; }   // still for zone_hold_ms: the zone menu opens
    }
    if (t.kind !== 'swipe') return;
    t.armed = t.d >= p.arm;   // the engine re-reads it every sample: only past arm_px at lift fires
    if (t.armed) {
      t.everArmed = true;
      const a = deg(t.x - t.x0, t.y - t.y0);
      if (t.menu) t.zone = sector(a, 4) + 1; else t.dir = sector(a, 8);
    }
    t.cancel = t.everArmed && t.d < p.can;
  }
  function tickMouse(t, dt) {
    const mv = t.mv;
    if (t.kind === 'right') return;   // right click fired: later movement does nothing
    if (t.kind === null) {
      if (t.d > M_STILL) t.kind = t.dragOK ? 'drag' : dt < mv.swipe_ms ? 'cursor' : 'hold';
      else if (dt >= mv.swipe_ms) t.kind = 'hold';
    }
    if (t.kind === 'hold' && !t.cancel) {   // a cancel is final (M_DONE): nothing more until lift
      if (t.d > M_SLOP) t.moved = true;   // a swipe is coming: no right click
      if (!t.moved && dt >= mv.right_ms) { t.kind = 'right'; t.fired = 'Right click'; return; }
      if (t.moved) {
        if (t.d >= t.p.arm) t.armed = true;   // the arm sticks in mouse mode
        if (t.armed && t.d < t.p.can) { t.cancel = true; t.zone = null; return; }
        t.zone = sector(deg(t.x - t.x0, t.y - t.y0), 4) + 1;
      }
    }
    if (t.kind === 'cursor' || t.kind === 'drag') t.glide = mv.glide && t.kind === 'cursor' && Math.hypot(t.x, t.y) >= 120 - RIM;
  }

  function ringText(t) {
    const r = t.p.ring, dir = t.ang >= 0 ? 'clockwise ⟳' : 'counter-clockwise ⟲', a = Math.abs(t.ang);
    if (r.mode === 'none') return { now: 'Ring band: the ring is off, nothing fires', fire: 'nothing (ring scroll is off)' };
    if (r.mode === 'keys') {
      const ev = t.ang >= 0 ? 'ring_r' : 'ring_l', n = Math.floor(a / (r.step_deg ?? 15));
      return { now: 'Ring keys ' + dir + ': ' + n + ' × ' + (act(ev) || ev + ' (unbound)'), fire: n + ' × ' + (act(ev) || ev + ' (unbound)') };
    }
    const n = Math.round(a / 10 * (r.sensitivity ?? 1) * t.p.scale);
    const what = 'Ring scroll ' + dir + ' (' + Math.round(a) + '°, about ' + n + ' notch' + (n === 1 ? '' : 'es') + (r.mode === 'scroll_h' ? ', horizontal' : '') + ')';
    return { now: what, fire: what + ((r.inertia ?? 2) > 0 ? ', a fast lift coasts' : '') };
  }
  function status(t) {
    if (t.kind === 'ring') return ringText(t).now + (t.mouse ? ' · mouse mode keeps the ring' : '');
    if (t.mouse) {
      const mv = t.mv;
      switch (t.kind) {
        case 'drag': return 'Drag: left button held until you lift';
        case 'cursor': return 'Cursor moves' + (t.glide ? ' · resting at the rim: it keeps gliding outward' : '');
        case 'right': return 'Right click (fired at ' + mv.right_ms + ' ms, finger still down); moving now does nothing';
        case 'hold':
          if (t.cancel) return 'Pulled back: cancelled, nothing fires on lift';
          if (t.armed) return 'Swipe ' + ZN[t.zone - 1] + ': lift = ' + (mact(MZEV[t.zone - 1]) || 'nothing (unbound)');
          if (t.moved) return 'Moving: arms at ' + t.p.arm + ' px (no right click now)';
          return 'Holding: swipe to a zone, keep still until ' + mv.right_ms + ' ms for a right click, or lift now = left click';
        default: return t.dragOK ? 'Second touch: slide to drag, lift to click again' : 'Touching: lift now = left click';
      }
    }
    const p = t.p;
    if (t.kind === null) return 'Between the swipe and ring circles: the first ' + DECIDE + ' px decide (around = scroll, outward = swipe)';
    if (t.menu) {
      if (t.cancel) return 'Zone menu: pulled back, cancelled';
      if (t.zone && t.armed) return 'Zone ' + t.zone + ' (' + ZN[t.zone - 1] + ', ' + (zoneName(t.zone) || 'no mode') + '): turn the knob now; lifting without a turn fires nothing';
      if (t.everArmed) return 'Zone menu: back under ' + p.arm + ' px, a knob turn now does nothing';
      return 'Zone menu open: swipe toward a zone, or turn the knob now for the rest mode (' + (modeInfo('rest').name || 'none') + ')';
    }
    if (t.cancel) return 'Pulled back inside ' + p.can + ' px: cancelled';
    if (t.armed) return 'Swipe ' + DIR8[t.dir] + ' armed: lift = ' + (act(SWIPES[t.dir][0]) || 'nothing (unbound)');
    if (t.everArmed) return 'Back under ' + p.arm + ' px: lift now = nothing (go back out to fire, inside ' + p.can + ' px cancels)';
    if (!t.movedEarly) return 'Resting: lift = tap · turn the knob = rest mode (' + (modeInfo('rest').name || 'none') + ') · hold ' + p.zh + ' ms = zone menu';
    return 'Moving: arms at ' + p.arm + ' px';
  }

  function tapResult(mouse, t, p) {
    const n = lastTap && lastTap.mouse === mouse && t - lastTap.t <= p ? lastTap.n + 1 : 1;
    lastTap = { t, n, mouse };
    return n;
  }
  function liftHome(t) {
    const p = t.p;
    if (t.kind === 'ring' && !(t.maxd < MOVE && Math.abs(t.ang) < 8)) return ringText(t).fire;   // a ring tap is a tap (no ring zones)
    if (t.kind === null && t.maxd >= MOVE) return 'Too short to decide: nothing';
    if (t.menu) return t.cancel ? 'Zone menu, cancelled: nothing' : t.zone ? 'Zone ' + t.zone + ' picked, no knob turn: nothing (turn before lifting to run ' + (zoneName(t.zone) || 'its mode') + ')' : 'Zone menu closed without a swipe or turn: nothing';
    if (t.cancel) return 'Swipe cancelled: nothing';
    if (t.armed) { const ev = SWIPES[t.dir][0], a = act(ev); lastTap = null; return 'Swipe ' + DIR8[t.dir] + ' → ' + (a ? a : 'nothing (' + ev + ' is unbound)'); }
    if (t.everArmed) { lastTap = null; return 'Lifted back under ' + p.arm + ' px (' + Math.round(t.d) + ' px): nothing'; }
    if (t.maxd >= MOVE) { lastTap = null; return 'Moved but never armed (' + Math.round(t.maxd) + ' of ' + p.arm + ' px): nothing'; }
    if (t.dt >= p.tapMax) { lastTap = null; return 'Held too long for a tap (' + Math.round(t.dt) + ' ms, a tap is under ' + p.tapMax + ' ms): nothing'; }
    if (t.dt < p.tapMin) return 'Too short for a tap (under ' + p.tapMin + ' ms): nothing';
    const n = tapResult(false, performance.now(), p.tw), ev = ['tap', 'double_tap', 'triple_tap'][Math.min(n, 3) - 1], a = act(ev);
    const wait = n === 1 && (bound(B().double_tap) || bound(B().triple_tap));
    return (n === 1 ? 'Tap' : n === 2 ? 'Double tap' : 'Triple tap') + ' → ' + (a || 'nothing (' + ev + ' is unbound)') + (wait ? ' (after waiting ' + p.tw + ' ms for a second tap)' : '');
  }
  function liftMouse(t) {
    const mv = t.mv;
    switch (t.kind) {
      case 'ring': return t.maxd < MOVE && Math.abs(t.ang) < 8 ? 'Tap on the ring band: nothing (only touches inside the ring are the trackpad)' : ringText(t).fire;
      case 'drag': lastTap = null; return 'Drag (left button held) → released on lift';
      case 'cursor':
        if (t.dt < M_TAP_MS && t.maxd <= M_TAP_SLOP) {   // short and hardly moved: still a tap (a finger roll)
          lastTap = { t: performance.now(), n: 1, mouse: true, x: t.x, y: t.y };
          return 'Left click (a short tap; the few px it rolled do not make it a cursor move)';
        }
        lastTap = null; return 'Cursor moved' + (t.glide ? ', glided at the rim' : '');
      case 'right': lastTap = null; return 'Right click (at ' + mv.right_ms + ' ms)';
      case 'hold':
        lastTap = null;
        if (t.cancel) return 'Mouse swipe cancelled: nothing';
        if (t.armed) { const ev = MZEV[t.zone - 1], a = mact(ev); return 'Mouse swipe ' + ZN[t.zone - 1] + ' → ' + (a || 'nothing (unbound)'); }
        if (t.moved) return 'Moved in the hold but never armed (' + Math.round(t.maxd) + ' of ' + t.p.arm + ' px): nothing';
        lastTap = { t: performance.now(), n: 1, mouse: true, x: t.x, y: t.y };   // a slow tap: lifted still before right_ms (its own click)
        return 'Left click (a slow tap: lifted still before ' + mv.right_ms + ' ms; sent at once)';
      default: {
        const n = tapResult(true, performance.now(), prm().tw);
        lastTap.x = t.x; lastTap.y = t.y;   // a drag starts only near it
        return n >= 2 ? 'Left click again, at once (two quick clicks: the computer sees a double click)' : 'Left click (sent at once on lift)';
      }
    }
  }

  // ------------------------------------------------------------------ drawing
  function wedge(r0, r1, a, half, fill, op) { return sv('path', { d: ann(r0, r1, a - half, a + half), fill, 'fill-opacity': op, stroke: fill, 'stroke-opacity': op * 2, 'stroke-width': 1 }); }
  function label(s, x, y, col, size) {
    const g = sv('g', null), w = s.length * (size || 7) * 0.55 + 10;
    g.append(sv('rect', { x: x - w / 2, y: y - 7, width: w, height: 14, rx: 7, fill: '#0b0d09', 'fill-opacity': 0.85, stroke: col, 'stroke-width': 0.8 }),
      txt(s, x, y, size || 7, col, 700, DISP));
    return g;
  }
  function draw(t, ended) {
    ov.textContent = '';
    const p = prm(), mouse = t ? t.mouse : isMouse();
    // the classifier circles on the glass (true px)
    ov.append(sv('circle', { r: 120, fill: 'none', stroke: '#62d0ff', 'stroke-opacity': 0.25, 'stroke-width': 1 }));
    if (!mouse || p.ringOn) ov.append(sv('circle', { r: p.rr, fill: 'none', stroke: AMB, 'stroke-opacity': 0.5, 'stroke-width': 0.8, 'stroke-dasharray': '4 3' }));
    if (!mouse) ov.append(sv('circle', { r: p.sr, fill: 'none', stroke: LIME, 'stroke-opacity': 0.4, 'stroke-width': 0.8, 'stroke-dasharray': '2 3' }));
    if (!t) return;   // the how-to text is in the box under the dial (#tryOut), not over the dial's own labels
    const hot = ended ? 0.22 : 0.3;
    if (t.kind === 'ring') {
      ov.append(sv('path', { d: ann(p.rr, 119, t.lastA - 14, t.lastA + 14), fill: AMB, 'fill-opacity': hot }));
    } else if (mouse) {
      if (t.kind === 'hold') {   // the 4 labels appear only during the hold
        for (let i = 0; i < 4; i++) {
          const pick = t.armed && !t.cancel && t.zone === i + 1;
          ov.append(wedge(23, p.rr - 2, i * 90, 45, pick ? LIME : '#62d0ff', pick ? hot : 0.07));   // the drawing already carries the labels
        }
      }
      if (!ended && t.kind !== 'right' && (t.kind === 'hold' || t.kind === null) && !t.moved && t.maxd <= M_SLOP) {   // right click fill ring
        const mv = t.mv, f = Math.max(0, Math.min(1, (t.dt - mv.swipe_ms) / (mv.right_ms - mv.swipe_ms))), C = 2 * Math.PI * 13;
        if (f > 0) ov.append(sv('circle', { cx: t.x, cy: t.y, r: 13, fill: 'none', stroke: '#62d0ff', 'stroke-width': 3, 'stroke-dasharray': (C * f).toFixed(1) + ' ' + C.toFixed(1),
          transform: `rotate(-90 ${t.x.toFixed(1)} ${t.y.toFixed(1)})` }));
      }
      if (t.kind === 'right') ov.append(sv('circle', { cx: t.x, cy: t.y, r: 13, fill: '#62d0ff', 'fill-opacity': 0.35, stroke: '#62d0ff', 'stroke-width': 2 }));
      if (t.glide) { const a = deg(t.x, t.y), [x, y] = pt(a, 132); ov.append(sv('line', { x1: t.x, y1: t.y, x2: x, y2: y, stroke: LIME, 'stroke-width': 2, 'stroke-dasharray': '3 2' })); }
    } else if (t.menu) {   // zone menu: 4 big wedges
      for (let i = 0; i < 4; i++) {
        const pick = t.zone === i + 1 && t.armed && !t.cancel, [x, y] = pt(i * 90, 62);
        ov.append(wedge(23, 118, i * 90, 45, pick ? LIME : AMB, pick ? hot : 0.07));
        if (layer !== 'mode') ov.append(txt(zoneName(i + 1) || 'zone ' + (i + 1), x, y, 8.5, pick ? LIME : '#ffd9a0', 700, DISP));   // Hold & turn already draws the names
      }
    } else if (t.armed && !t.cancel) {
      ov.append(wedge(23, 78, t.dir * 45, 22.5, LIME, hot));
    }
    // arm / cancel radii around the landing point
    const arm = t.p.arm, can = t.p.can;   // mouse mode uses the profile's radii too (main.cpp applyMouse)
    if (t.kind !== 'ring' && t.kind !== 'cursor' && t.kind !== 'drag' && t.kind !== 'right') ov.append(
      sv('circle', { cx: t.x0, cy: t.y0, r: arm, fill: 'none', stroke: '#e9eee0', 'stroke-width': 0.8, 'stroke-dasharray': '3 2', 'stroke-opacity': 0.8 }),
      sv('circle', { cx: t.x0, cy: t.y0, r: can, fill: 'none', stroke: RED, 'stroke-width': 0.8, 'stroke-dasharray': '2 2' }));
    ov.append(sv('polyline', { points: t.path.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' '), fill: 'none', stroke: t.cancel ? RED : LIME, 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-opacity': 0.85 }),
      sv('circle', { cx: t.x0, cy: t.y0, r: 2.5, fill: '#e9eee0' }),
      sv('circle', { cx: t.x, cy: t.y, r: 5, fill: LIME, 'fill-opacity': ended ? 0.35 : 0.8 }));
    const msg = ended ? hist[0] : status(t);
    ov.append(label(msg.length > 46 ? msg.slice(0, 45) + '…' : msg, 0, -136, ended ? LIME : '#e9eee0', 6.5));
  }

  // ------------------------------------------------------------------ panel under the dial
  function setNow(s) {
    if (s !== null) now = s;
    put(out, h('div', null, h('b', null, tch ? 'Now: ' : 'Try it: '), tch ? now : (hist.length ? 'last touch → ' + hist[0] : intro())),
      hist.length ? h('ol', { 'aria-label': 'Last touches, newest first' }, hist.map(x => h('li', null, x))) : null);
  }
  // idle text: what to do on the drawing (it used to sit on the bezel, over the knob labels)
  function intro() {
    const p = prm(), how = matchMedia('(pointer:coarse)').matches ? 'drag a finger on the drawing' : 'drag on the drawing';
    if (cfg.touch_lock) return how + '. Touch lock is on: the dial ignores touches.';
    if (isMouse()) return how + ' (the dial in mouse mode). ' + (p.ringOn ? 'Inside the dashed circle = trackpad, outside = ring scroll.' : 'Ring scroll is off: the whole glass is the trackpad.');
    return how + ': tap, swipe from the middle, hold still, or circle the rim. Uses this profile as the dial would (no dial needed).';
  }
  function setOn(v) {
    on = v; btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    $('dial').classList.toggle('try', on);   // dims the knob labels under the overlay's status line
    ov.toggleAttribute('hidden', !on); out.hidden = !on;   // an svg element has no hidden property
    if (on) { hist = []; lastTap = null; draw(null); setNow(''); } else { tch = null; cancelAnimationFrame(raf); }
  }
  btn.addEventListener('click', () => setOn(!on));
  ov.addEventListener('pointerdown', down);
  ov.addEventListener('pointermove', move);
  ov.addEventListener('pointerup', up);
  ov.addEventListener('pointercancel', e => { if (tch && e.pointerId === tch.id) { cancelAnimationFrame(raf); tch = null; draw(null); setNow(''); } });
  document.querySelectorAll('[data-layer]').forEach(b => b.addEventListener('click', () => { if (on && !tch) { lastTap = null; draw(null); setNow(''); } }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && on && !document.querySelector('dialog[open]')) setOn(false); });
  window.TryIt = { setOn, get on() { return on; } };
})();
