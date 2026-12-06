// RaDial AHK companion (lane O, docs/contract-0.30.md): per-app meaning table (R52), generated RaDial.ahk with the
// on-screen pill and the COM link (R51, R53, R55), Workstation kit, Check AHK (R54).
// The pure part (table model, chord -> AHK Send text, script generator, zip, crc) also runs in node:
// tools/ahk/test_ahk.js generates the script for every preset and lints it (tools/ahk/ahklint.js).
// The page part mounts only into #tab-ahk (lane P, Device tab); without it the panel is not drawn. It talks to the dial only through window.radialSerial (contract 12.6).
// The table is stored with the page export as `ahk_table` (P's export/import call RADIAL_AHK.getTable / setTable)
// and in localStorage. Never on the dial.
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ model
  const APPS = ['ps', 'pacs', 'epic', 'browser', 'other'];
  const APP_NAME = { ps: 'PowerScribe', pacs: 'PACS', epic: 'Epic', browser: 'Browser', other: 'Everything else' };
  const APP_SHORT = { ps: 'PS', pacs: 'PACS', epic: 'Epic', browser: 'Browser', other: 'Other' };
  // Window matchers (ahk_exe). PS + PACS from AJ's workstation (ahk-radiology notes: match by exe, never by title or
  // class). Epic differs by site and version: check with Window Spy.
  const DEFAULT_EXES = {
    ps: ['Nuance.PowerScribe360.exe', 'Nuance.PSOne.exe'],
    pacs: ['IntelliSpacePACSRadiology.exe'],
    epic: ['Hyperdrive.exe', 'EpicHyperspace.exe', 'Epic.exe'],
    browser: ['chrome.exe', 'msedge.exe', 'firefox.exe'],
  };
  const FKEYS = Array.from({ length: 12 }, (_, i) => 'F' + (i + 13));
  const MOD_ORDER = ['ctrl', 'shift', 'alt', 'gui'];
  const MOD_WORD = { ctrl: 'Ctrl', shift: 'Shift', alt: 'Alt', gui: 'Win' };
  const MOD_AHK = { ctrl: '^', shift: '+', alt: '!', gui: '#' };
  const STORE = 'radial.ahkTable';
  const SCRIPT_VERSION = '0.30.0';
  const CAT_HEX = { edit: 'C6F432', nav: '62D0FF', media: 'FFB547', sys: 'C79BFF', fn: 'C79BFF', dial: 'C6F432', red: 'FF5A4F', none: '8A9380' };

  // key names the page uses (index.html KEYSET) -> AHK key names
  const KEY_AHK = {
    Tab: 'Tab', Enter: 'Enter', Esc: 'Esc', Space: 'Space', Up: 'Up', Down: 'Down', Left: 'Left', Right: 'Right',
    PageUp: 'PgUp', PageDown: 'PgDn', Home: 'Home', End: 'End', Backspace: 'Backspace', Delete: 'Del', Insert: 'Ins',
    NumLock: 'NumLock', KP0: 'Numpad0', KP1: 'Numpad1', KP2: 'Numpad2', KP3: 'Numpad3', KP4: 'Numpad4', KP5: 'Numpad5',
    KP6: 'Numpad6', KP7: 'Numpad7', KP8: 'Numpad8', KP9: 'Numpad9', 'KP.': 'NumpadDot', KPEnter: 'NumpadEnter',
    'KP+': 'NumpadAdd', 'KP-': 'NumpadSub', 'KP*': 'NumpadMult', 'KP/': 'NumpadDiv',
  };
  for (let i = 1; i <= 24; i++) KEY_AHK['F' + i] = 'F' + i;
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') KEY_AHK[c] = c.toLowerCase();
  for (const c of '0123456789') KEY_AHK[c] = c;
  for (const c of "[];',./\\-=`") KEY_AHK[c] = c;
  const KEY_LOWER = new Map(Object.keys(KEY_AHK).map(k => [k.toLowerCase(), k]));
  KEY_LOWER.set('pgup', 'PageUp'); KEY_LOWER.set('pgdn', 'PageDown'); KEY_LOWER.set('del', 'Delete');
  KEY_LOWER.set('escape', 'Esc'); KEY_LOWER.set('return', 'Enter'); KEY_LOWER.set('ins', 'Insert');
  const MOD_LOWER = { ctrl: 'ctrl', control: 'ctrl', shift: 'shift', alt: 'alt', win: 'gui', gui: 'gui', cmd: 'gui' };

  // "Ctrl+Shift+Tab" -> {mods:['ctrl','shift'], key:'Tab'} or null
  function parseChord(s) {
    const m = /^(?:(.*?)\s*\+\s*)?(KP\+|[^+]+)$/i.exec(String(s || '').trim());   // "KP+" is a key, not a separator
    if (!m) return null;
    const parts = m[1] ? m[1].split('+').map(x => x.trim()) : [];
    const key = KEY_LOWER.get(m[2].trim().toLowerCase());
    if (!key) return null;
    const mods = [];
    for (const m of parts) { const mm = MOD_LOWER[m.toLowerCase()]; if (!mm || mods.includes(mm)) return null; mods.push(mm); }
    return { mods: MOD_ORDER.filter(m => mods.includes(m)), key };
  }
  const chordText = c => [...MOD_ORDER.filter(m => c.mods.includes(m)).map(m => MOD_WORD[m]), c.key].join('+');
  // AHK v2 Send text for a chord: modifiers as ^+!#, the key always in braces ({a}, {;}, {Tab}).
  function chordSend(c) { return MOD_ORDER.filter(m => c.mods.includes(m)).map(m => MOD_AHK[m]).join('') + '{' + KEY_AHK[c.key] + '}'; }
  // AHK hotkey name ($ = keyboard hook, so the script's own pass-through Send never re-fires it)
  function chordHotkey(c) { return '$' + MOD_ORDER.filter(m => c.mods.includes(m)).map(m => MOD_AHK[m]).join('') + KEY_AHK[c.key]; }

  // An action the dial sends that AHK can hook: a key action whose key is F13-F24 (the Windows side of "os").
  function hookChord(a, host) {
    if (!a || typeof a !== 'object') return null;
    if (a.t === 'os') return hookChord(a[host === 'mac' ? 'mac' : 'win'], host);
    if (a.t !== 'key' || !FKEYS.includes(String(a.key))) return null;
    const mods = (a.mods || []).map(m => m === 'primary' ? (host === 'mac' ? 'gui' : 'ctrl') : m).filter(m => MOD_ORDER.includes(m));
    return chordText({ mods: MOD_ORDER.filter(m => mods.includes(m)), key: String(a.key) });
  }
  const EV_WORDS = {
    tap: 'tap', double_tap: '2x tap', triple_tap: '3x tap', click: 'knob click', double_click: 'knob 2x click',
    triple_click: 'knob 3x click', turn_l: 'knob turn left', turn_r: 'knob turn right', touch_turn_l: 'rest + turn left',
    touch_turn_r: 'rest + turn right', press_turn_l: 'press + turn left', press_turn_r: 'press + turn right',
    swipe_u: 'swipe up', swipe_ur: 'swipe up-right', swipe_r: 'swipe right', swipe_dr: 'swipe down-right',
    swipe_d: 'swipe down', swipe_dl: 'swipe down-left', swipe_l: 'swipe left', swipe_ul: 'swipe up-left',
  };
  const ZONE_WORD = ['up', 'right', 'down', 'left'];
  function evWords(ev) {
    if (EV_WORDS[ev]) return EV_WORDS[ev];
    let m = /^sector_(\d)_(turn_l|turn_r|click)$/.exec(ev);
    if (m) return 'zone ' + ZONE_WORD[m[1] - 1] + ' ' + { turn_l: 'turn left', turn_r: 'turn right', click: 'click' }[m[2]];
    m = /^([a-z0-9_]+)\.(\d+|tap|dbl|hold|r\d)(?:\.(l|r|click))?$/.exec(ev);   // 0.40 deck slot
    if (m && !/^mouse$/.test(m[1])) {
      const sl = /^\d+$/.test(m[2]) ? 'button ' + (+m[2] + 1) : /^r\d$/.test(m[2]) ? 'hold way ' + (+m[2][1] + 1) : { tap: 'centre tap', dbl: 'centre double', hold: 'centre hold' }[m[2]];
      return m[1] + ' ' + sl + (m[3] ? ' ' + { l: 'turn left', r: 'turn right', click: 'click' }[m[3]] : '');
    }
    m = /^mouse\.(.*)$/.exec(ev);
    if (m) return 'mouse mode ' + evWords(m[1]);
    return ev.replace(/_/g, ' ');
  }
  function catOf(a, host) {
    if (!a) return 'sys';
    if (a.t === 'os') return catOf(a[host === 'mac' ? 'mac' : 'win'], host);
    const ic = String(a.icon || '');
    if (/mic|dictat|edit|undo|redo|copy|paste|cut|del/.test(ic)) return 'edit';
    if (/field|fwd|back|next|prev|tab|scroll|nav|arrow|apps|win/.test(ic)) return 'nav';
    if (/zoom|fit|play|vol|media|cine|window_level/.test(ic)) return 'media';
    return 'sys';
  }
  // Rows = the distinct chords (F13-F24 with modifiers) the profile sends, each with the gestures that send it.
  function hookedRows(cfg) {
    const rows = new Map(), host = (cfg && cfg.host) || 'win';
    const p = cfg && cfg.profiles && cfg.profiles[0];
    const add = (ev, a) => {
      const ch = hookChord(a, host); if (!ch) return;
      if (!rows.has(ch)) rows.set(ch, { chord: ch, events: [], names: [], cat: catOf(a, host) });
      const r = rows.get(ch); r.events.push(ev);
      const nm = a.label || (a.t === 'os' && a.win && a.win.label) || '';
      if (nm && !r.names.includes(nm)) r.names.push(nm);
    };
    if (p && p.bind) for (const [ev, a] of Object.entries(p.bind)) add(ev, a);
    // 0.40 deck: every button (ring / pad items, centre tap / double / hold, radial ways, knob button parts), named
    // "<screen>.<slot>" as the live stream names them (contract 12.2)
    const dk = cfg && cfg.deck, ob = x => x && typeof x === 'object' && !Array.isArray(x);
    const btn = (ev, b) => {
      if (!ob(b)) return;
      if (b.t === 'knob') { for (const k of ['l', 'r', 'click']) if (ob(b[k])) add(ev + '.' + k, Object.assign({ label: b.label }, b[k])); return; }
      if (b.t === 'radial') { (Array.isArray(b.items) ? b.items : []).forEach((w, i) => btn(ev.replace(/hold$/, 'r' + i), w)); return; }
      add(ev, b);
    };
    if (ob(dk) && Array.isArray(dk.screens)) for (const sc of dk.screens) {
      if (!ob(sc)) continue;
      (Array.isArray(sc.items) ? sc.items : []).forEach((b, i) => btn(sc.id + '.' + i, b));
      if (ob(sc.center)) for (const k of ['tap', 'dbl', 'hold']) btn(sc.id + '.' + k, sc.center[k]);
    }
    const mb = cfg && cfg.mouse && cfg.mouse.bind;
    if (mb) for (const [ev, a] of Object.entries(mb)) add('mouse.' + ev, a);
    const order = c => { const pc = parseChord(c); return pc ? FKEYS.indexOf(pc.key) * 16 + pc.mods.length : 999; };
    return [...rows.values()].sort((a, b) => order(a.chord) - order(b.chord) || (a.chord < b.chord ? -1 : 1));
  }

  // Suggested cells for the factory (AJ + AHK). Everything else starts blank = the F-key passes through.
  const SUGGEST = {
    F13: { other: { label: 'Dictate', keys: 'F4', ps: true, mic: 'toggle' } },
    F14: { ps: { label: 'Prev field', keys: 'Shift+Tab' } },
    F15: { ps: { label: 'Next field', keys: 'Tab' } },
  };
  function emptyTable() {
    return { v: 1, rows: {}, exes: JSON.parse(JSON.stringify(DEFAULT_EXES)), diag: [], pill: true, com: 'auto', page_title: 'RaDial editor' };
  }
  function defaultTable(cfg) {
    const t = emptyTable();
    const aj = cfg && /AHK/.test(String(cfg.preset || ''));
    for (const r of hookedRows(cfg)) t.rows[r.chord] = aj && SUGGEST[r.chord] ? JSON.parse(JSON.stringify(SUGGEST[r.chord])) : {};
    return t;
  }
  // Cell kinds: missing / {} = pass through (falls to "Everything else", then the F-key itself);
  // {keys} = send a chord here; {wheel:n} = n wheel notches (+ up); {block:true} = swallow.
  // Options: ps:true = send into PowerScribe from any app and come back; mic:'toggle'|'on'|'off' = dictation state
  // reported to the dial in the host frame (LED L1 red while live).
  function cellProblem(c) {
    if (!c || typeof c !== 'object') return 'not an object';
    const kinds = ['keys', 'wheel', 'block'].filter(k => c[k] !== undefined && c[k] !== '' && c[k] !== false);
    if (!kinds.length) return c.label || c.ps || c.mic ? 'pick an action (keys, wheel or nothing)' : null;
    if (kinds.length > 1) return 'one action per cell';
    if (c.keys !== undefined && !parseChord(c.keys)) return 'unknown keys "' + c.keys + '" (write them like Ctrl+Shift+Tab)';
    if (c.wheel !== undefined && !(Number.isInteger(c.wheel) && c.wheel !== 0 && Math.abs(c.wheel) <= 20)) return 'wheel notches 1-20 (minus = down)';
    if (c.mic !== undefined && !['toggle', 'on', 'off'].includes(c.mic)) return 'mic must be toggle, on or off';
    if (c.ps && c.keys === undefined) return '"into PowerScribe" needs keys';
    if (c.label !== undefined && (typeof c.label !== 'string' || c.label.length > 24)) return 'label up to 24 letters';
    return null;
  }
  const isPass = c => !c || (!c.keys && c.wheel === undefined && !c.block);
  function normTable(t, cfg) {
    const base = defaultTable(cfg), out = emptyTable();
    if (!t || typeof t !== 'object') return base;
    if (t.exes && typeof t.exes === 'object') for (const a of APPS.slice(0, 4))
      out.exes[a] = Array.isArray(t.exes[a]) ? t.exes[a].map(String).map(s => s.trim()).filter(s => /^[\w .()+-]+\.exe$/i.test(s)).slice(0, 8) : base.exes[a];
    out.diag = Array.isArray(t.diag) ? t.diag.filter(n => Number.isInteger(n) && n >= 1 && n <= 16) : [];
    out.pill = t.pill !== false;
    out.com = typeof t.com === 'string' && /^(auto|off|COM\d{1,3})$/i.test(t.com) ? (t.com.toLowerCase() === 'auto' || t.com.toLowerCase() === 'off' ? t.com.toLowerCase() : t.com.toUpperCase()) : 'auto';
    out.page_title = typeof t.page_title === 'string' && t.page_title.trim() ? t.page_title.trim().slice(0, 40) : 'RaDial editor';
    for (const r of Object.keys(base.rows)) {
      const src = t.rows && t.rows[r];
      out.rows[r] = {};
      if (src && typeof src === 'object') for (const a of APPS) if (src[a] && !cellProblem(src[a]) && !isPass(src[a])) out.rows[r][a] = src[a];
    }
    // rows for chords the layout no longer sends are kept (a later layout may send them again)
    if (t.rows && typeof t.rows === 'object') for (const [r, src] of Object.entries(t.rows))
      if (!out.rows[r] && parseChord(r) && FKEYS.includes(parseChord(r).key)) {
        const keep = {}; for (const a of APPS) if (src && src[a] && !cellProblem(src[a]) && !isPass(src[a])) keep[a] = src[a];
        if (Object.keys(keep).length) out.rows[r] = keep;
      }
    return out;
  }
  function tableProblems(t) {
    const out = [];
    for (const [r, row] of Object.entries(t.rows || {})) for (const a of APPS) {
      const p = row[a] && cellProblem(row[a]); if (p) out.push(r + ' / ' + APP_NAME[a] + ': ' + p);
    }
    return out;
  }
  function cellText(c) {
    if (isPass(c)) return '';
    if (c.block) return c.label || 'nothing';
    const what = c.wheel !== undefined ? 'Wheel ' + (c.wheel > 0 ? 'up' : 'down') + (Math.abs(c.wheel) > 1 ? ' ×' + Math.abs(c.wheel) : '') : c.keys;
    return (c.label ? c.label + ' · ' : '') + what + (c.ps ? ' → PS' : '');
  }
  const cellLabel = (c, chord) => isPass(c) ? '' : c.label || (c.block ? 'Nothing' : c.wheel !== undefined ? (c.wheel > 0 ? 'Wheel up' : 'Wheel down') : c.keys) || chord;
  // What AHK does with a chord in one app ('' = the F-key passes through).
  function meaning(t, chord, app) {
    const row = t && t.rows && t.rows[chord]; if (!row) return '';
    const c = !isPass(row[app]) ? row[app] : row.other;
    return isPass(c) ? '' : cellLabel(c, chord);
  }
  // Short text for the page, cheat sheet and overlay (R64: window.RADIAL_AHK.labelFor(key)).
  function labelFor(t, chord) {
    const row = t && t.rows && t.rows[chord]; if (!row) return '';
    const parts = [];
    for (const a of APPS.slice(0, 4)) if (!isPass(row[a])) parts.push(APP_SHORT[a] + ': ' + cellLabel(row[a], chord));
    if (!isPass(row.other)) parts.push((parts.length ? 'else: ' : '') + cellLabel(row.other, chord));
    return parts.join(' · ');
  }

  // ------------------------------------------------------------------ crc32 + zip (stored, no compression)
  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(bytes) { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = CRC_T[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  const utf8 = s => new TextEncoder().encode(s);
  const hex8 = n => n.toString(16).padStart(8, '0');
  function zip(files) {   // files: [{name, text}] -> Uint8Array (.zip, stored)
    const parts = [], central = []; let off = 0;
    const d = new Date(), dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of files) {
      const name = utf8(f.name), data = typeof f.text === 'string' ? utf8(f.text) : f.text, crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosT, true); lh.setUint16(12, dosD, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, dosT, true); ch.setUint16(14, dosD, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
      ch.setUint32(42, off, true);
      central.push(new Uint8Array(ch.buffer), name);
      off += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((n, p) => n + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)], out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
    let o = 0; for (const p of all) { out.set(p, o); o += p.length; }
    return out;
  }

  // ------------------------------------------------------------------ AHK v2 script generator
  // AHK v2 string literal: double quotes, backtick escapes.
  const ahkStr = s => '"' + String(s).replace(/`/g, '``').replace(/"/g, '`"').replace(/\r?\n/g, '`n').replace(/;/g, '`;') + '"';
  const ahkArr = a => '[' + a.map(ahkStr).join(', ') + ']';
  function cellAhk(c, cat) {
    const ch = c.keys ? parseChord(c.keys) : null;
    return '{label: ' + ahkStr(cellLabel(c, '')) + ', send: ' + ahkStr(ch ? chordSend(ch) : '') + ', to: ' + ahkStr(c.ps ? 'ps' : '') +
      ', wheel: ' + (c.wheel || 0) + ', mic: ' + ahkStr(c.mic || '') + ', cat: ' + ahkStr(cat) + '}';
  }
  function tableId(t) { return hex8(crc32(utf8(JSON.stringify(t)))).slice(0, 6); }

  function generate(opts) {
    const cfg = opts.cfg || {}, t = normTable(opts.table, cfg), rows = hookedRows(cfg);
    const info = new Map(rows.map(r => [r.chord, r]));
    // only chords with at least one cell are hooked; the rest reach the programs untouched (no hotkey at all)
    const chords = [...new Set([...rows.map(r => r.chord), ...Object.keys(t.rows)])].filter(ch => t.rows[ch] && APPS.some(a => !isPass(t.rows[ch][a])));
    const unhooked = rows.map(r => r.chord).filter(ch => !chords.includes(ch));
    const preset = String(cfg.preset || (cfg.profiles && cfg.profiles[0] && cfg.profiles[0].name) || 'custom').replace(/[^\w +.-]/g, '').slice(0, 32);
    const fp = /^[0-9a-f]{4}$/.test(opts.fp || '') ? opts.fp : '----';
    const fw = String(opts.fw || 'dftc-0.30.0').replace(/[^\w.-]/g, '');
    const date = opts.date || new Date().toISOString().slice(0, 10);
    const tid = tableId(t);
    const L = [];
    const push = (...xs) => L.push(...xs);
    push(
      '; RaDial.ahk: the RaDial companion script, made by the RaDial config page (AutoHotkey v2).',
      '; Do not edit this file: the page replaces it every time you download it. Put your own code in',
      '; RaDial.user.ahk in the same folder (it is loaded at the end of this file if it exists).',
      '; Layout: ' + preset + ' · fingerprint ' + fp + ' · table ' + tid + ' · made ' + date + ' · script ' + SCRIPT_VERSION,
      '; What it does: gives the dial\'s F13-F24 keys a meaning per program (the table on the page), shows a small',
      '; click-through pill with that meaning, and links to the dial over its USB COM port (no driver) while the',
      '; config page is closed, so the dial knows the program in focus, dictation and a locked screen.',
      '#Requires AutoHotkey v2.0',
      '#SingleInstance Force',
      '#UseHook',
      'SendMode "Input"',
      'SetTitleMatchMode 2',
      'CoordMode "Mouse", "Screen"',
      'A_MaxHotkeysPerInterval := 2000',
      'A_HotkeyInterval := 1000',
      '',
      '; ---------------------------------------------------------------- 1. Settings (from the page)',
      'global RD_SCRIPT := ' + ahkStr(SCRIPT_VERSION),
      'global RD_FW := ' + ahkStr(fw) + '            ; firmware the layout was made on',
      'global RD_FP := ' + ahkStr(fp) + '                   ; layout fingerprint (the dial shows the same 4 letters)',
      'global RD_TABLE_ID := ' + ahkStr(tid),
      'global RD_PRESET := ' + ahkStr(preset),
      'global RD_APPS := Map(' + APPS.slice(0, 4).map(a => ahkStr(a) + ', ' + ahkArr(t.exes[a])).join(', ') + ')',
      'global RD_DIAG := [' + t.diag.join(', ') + ']          ; diagnostic monitors: the pill never shows there',
      'global RD_PILL := ' + (t.pill ? 'true' : 'false'),
      'global RD_PILL_MS := 900',
      'global RD_COM := ' + ahkStr(t.com === 'off' ? '' : t.com) + '             ; "auto" = find the dial (USB VID 303A), "COM5" = fixed, "" = no link',
      'global RD_PAGE_TITLES := ' + ahkArr([t.page_title, 'RaDial workstation check']) + '   ; a Chrome / Edge window with one of these in its title holds the port',
      'global RD_CHECK_TITLE := "RaDial AHK check"   ; Check AHK on the page: caught keys are swallowed there',
      'global RD_RETURN_DELAY := 60',
      '',
      '; ---------------------------------------------------------------- 2. The table: chord -> program -> action',
      '; Programs: ps, pacs, epic, browser, other (= everything else). A chord with no entry for the program in',
      '; focus uses "other"; with no "other" either, the F-key itself goes through untouched.',
      'global RD_TABLE := Map()');
    for (const ch of unhooked) push('; ' + ch + ': ' + info.get(ch).events.map(evWords).join(', ') + ' (empty row: not hooked, the key reaches every program as it is)');
    for (const ch of chords) {
      const row = t.rows[ch] || {}, cat = (info.get(ch) && info.get(ch).cat) || 'sys';
      const cells = APPS.filter(a => !isPass(row[a]));
      const gest = info.get(ch) ? info.get(ch).events.map(evWords).join(', ') : 'not in this layout';
      push('; ' + ch + ': ' + gest.replace(/[\r\n]/g, ' '));
      push('RD_TABLE[' + ahkStr(ch) + '] := Map(' + cells.map(a => ahkStr(a) + ', ' + cellAhk(row[a], cat)).join(', ') + ')');
    }
    push(
      '',
      '; ---------------------------------------------------------------- 3. Start',
      'global RD_Q := []',
      'global RD_LAST := {chord: "", n: 0, t: 0}',
      'global RD_MIC := false',
      'global RD_LOCKED := false',
      'global RD_H := 0',
      'global RD_PORT := ""',
      'global RD_FOUND := ""   ; the dial\'s COM port as last found ("auto")',
      'global RD_MISS := 0',
      'global RD_SKIP := 0',
      'global RD_FAILS := 0',
      'global RD_RX := ""',
      'global RD_PAUSED := false',
      'global RD_LINK_T := 0',
      'global RD_DIAL_FP := ""',
      'global RD_FRAME := ""',
      'global RD_FRAME_T := 0',
      'global RD_PILL_GUI := 0',
      'global RD_PILL_TEXT := 0',
      'global RD_PILL_BAR := 0',
      'Persistent()   ; keep running for the timers and the session messages even with an empty table',
      'RD_TrayInit()',
      'DllCall("Wtsapi32\\WTSRegisterSessionNotification", "Ptr", A_ScriptHwnd, "UInt", 0)',
      'OnMessage(0x02B1, RD_OnSession)   ; WM_WTSSESSION_CHANGE: screen locked / unlocked',
      'SetTimer(RD_LinkTick, 10000)',
      'RD_LinkTick()',
      'RD_Tip()',
      '',
      '; ---------------------------------------------------------------- 4. Hotkeys (one per chord the dial sends)');
    for (const ch of chords) push(chordHotkey(parseChord(ch)) + '::RD_Key(' + ahkStr(ch) + ')');
    push(
      '; Safety net: Ctrl+Alt+Shift+F12 lets go of every key and mouse button.',
      '^!+F12::RD_ReleaseAll()',
      '',
      '; ---------------------------------------------------------------- 5. Key handling',
      'RD_Key(chord) {',
      '    if WinActive(RD_CHECK_TITLE) {   ; Check AHK: the page must not see a key AHK caught',
      '        RD_Pill(chord " caught", "dial")',
      '        return',
      '    }',
      '    app := RD_App()',
      '    if RD_UserHook(chord, app)',
      '        return',
      '    cell := RD_Cell(chord, app)',
      '    if !IsObject(cell) {',
      '        RD_PassThrough(chord)',
      '        return',
      '    }',
      '    RD_Queue(chord, cell)',
      '}',
      '',
      '; RaDial.user.ahk may define RaDial_UserKey(chord, app); returning true means "handled, skip the table".',
      'RD_UserHook(chord, app) {',
      '    try fn := %"RaDial_UserKey"%',
      '    catch',
      '        return false',
      '    return fn(chord, app) ? true : false',
      '}',
      '',
      'RD_InApp(app) {',
      '    if !RD_APPS.Has(app)',
      '        return false',
      '    for exe in RD_APPS[app] {',
      '        if WinActive("ahk_exe " exe)',
      '            return true',
      '    }',
      '    return false',
      '}',
      '',
      'RD_App() {',
      '    for app in ["ps", "pacs", "epic", "browser"] {',
      '        if RD_InApp(app)',
      '            return app',
      '    }',
      '    return "other"',
      '}',
      '',
      'RD_Cell(chord, app) {',
      '    if !RD_TABLE.Has(chord)',
      '        return 0',
      '    row := RD_TABLE[chord]',
      '    if row.Has(app)',
      '        return row[app]',
      '    if row.Has("other")',
      '        return row["other"]',
      '    return 0',
      '}',
      '',
      '; No entry: send the same chord on ({Blind} keeps the modifiers the dial is holding).',
      'RD_PassThrough(chord) {',
      '    parts := StrSplit(chord, "+")',
      '    Send("{Blind}{" parts[parts.Length] "}")',
      '}',
      '',
      '; Fast knob detents queue up here and run as one batch (coalesced), never one Send per detent behind the other.',
      'RD_Queue(chord, cell) {',
      '    global RD_Q',
      '    if (RD_Q.Length && RD_Q[RD_Q.Length].chord = chord)',
      '        RD_Q[RD_Q.Length].n += 1',
      '    else',
      '        RD_Q.Push({chord: chord, cell: cell, n: 1})',
      '    SetTimer(RD_Flush, -1)',
      '}',
      '',
      'RD_Flush() {',
      '    global RD_Q',
      '    loop {',
      '        Critical "On"',
      '        if !RD_Q.Length {',
      '            Critical "Off"',
      '            return',
      '        }',
      '        job := RD_Q.RemoveAt(1)',
      '        Critical "Off"',
      '        RD_Run(job.chord, job.cell, job.n)',
      '    }',
      '}',
      '',
      'RD_Run(chord, cell, n) {',
      '    global RD_MIC',
      '    ok := true',
      '    if (cell.wheel != 0)',
      '        Send("{" (cell.wheel > 0 ? "WheelUp" : "WheelDown") " " Abs(cell.wheel) * n "}")',
      '    else if (cell.send != "") {',
      '        if (cell.to = "ps")',
      '            ok := RD_PSFire(cell.send, n)',
      '        else',
      '            loop n',
      '                Send(cell.send)',
      '    }',
      '    RD_ReleaseMods()',
      '    if !ok   ; nothing reached PowerScribe: the mic state stays and so does its red pill',
      '        return',
      '    if (cell.mic = "toggle")',
      '        RD_SetMic(Mod(n, 2) ? !RD_MIC : RD_MIC)',
      '    else if (cell.mic != "")',
      '        RD_SetMic(cell.mic = "on")',
      '    RD_PillCount(chord, cell, n)',
      '}',
      '',
      '; Explicit modifier release: a modifier that is down for Windows but not held by any keyboard (or the dial) goes up.',
      'RD_ReleaseMods() {',
      '    for k in ["LCtrl", "RCtrl", "LShift", "RShift", "LAlt", "RAlt", "LWin", "RWin"] {',
      '        if (GetKeyState(k) && !GetKeyState(k, "P"))',
      '            Send("{Blind}{" k " up}")',
      '    }',
      '}',
      '',
      'RD_ReleaseAll() {',
      '    Send("{LButton up}{RButton up}{MButton up}{LCtrl up}{RCtrl up}{LAlt up}{RAlt up}{LShift up}{RShift up}{LWin up}{RWin up}")',
      '    RD_Pill("All keys released", "dial")',
      '}',
      '',
      '; Into PowerScribe from any program: activate it by exe (never by window handle), send, come back.',
      'RD_PSFire(keys, n) {   ; true = the keys went to PowerScribe',
      '    if RD_InApp("ps") {',
      '        loop n',
      '            Send(keys)',
      '        return true',
      '    }',
      '    win := ""',
      '    for exe in RD_APPS["ps"] {',
      '        if WinExist("ahk_exe " exe) {',
      '            win := "ahk_exe " exe',
      '            break',
      '        }',
      '    }',
      '    if (win = "") {',
      '        RD_Pill("PowerScribe is not running", "red")',
      '        return false',
      '    }',
      '    prev := WinExist("A")',
      '    try WinActivate(win)',
      '    if !WinWaitActive(win, , 1) {',
      '        RD_Pill("PowerScribe did not come to the front", "red")',
      '        return false',
      '    }',
      '    Sleep(50)',
      '    loop n',
      '        Send(keys)',
      '    if prev {',
      '        Sleep(RD_RETURN_DELAY)',
      '        try WinActivate("ahk_id " prev)',
      '    }',
      '    return true',
      '}',
      '',
      'RD_SetMic(on) {',
      '    global RD_MIC',
      '    RD_MIC := on ? true : false',
      '    RD_HostSend(true)',
      '}',
      '',
      '; ---------------------------------------------------------------- 6. The pill (click-through, never takes focus)',
      'RD_PillCount(chord, cell, n) {',
      '    global RD_LAST',
      '    now := A_TickCount',
      '    if (RD_LAST.chord = chord && now - RD_LAST.t < RD_PILL_MS)',
      '        RD_LAST.n += n',
      '    else',
      '        RD_LAST.n := n',
      '    RD_LAST.chord := chord',
      '    RD_LAST.t := now',
      '    text := cell.label',
      '    if (cell.mic != "")',
      '        text .= RD_MIC ? " ON" : " OFF"',
      '    else if (RD_LAST.n > 1)',
      '        text .= " +" RD_LAST.n',
      '    RD_Pill(text, cell.cat)',
      '}',
      '',
      'RD_CatColor(cat) {',
      '    colors := Map(' + Object.entries(CAT_HEX).map(([k, v]) => ahkStr(k) + ', ' + ahkStr(v)).join(', ') + ')',
      '    return colors.Has(cat) ? colors[cat] : "C6F432"',
      '}',
      '',
      'RD_PillInit() {',
      '    global RD_PILL_GUI, RD_PILL_TEXT, RD_PILL_BAR',
      '    ; +E0x20 = click-through, +E0x08000000 = never activates, +ToolWindow = no taskbar button',
      '    g := Gui("+AlwaysOnTop -Caption +ToolWindow +E0x20 +E0x08000000 -DPIScale")',
      '    g.BackColor := "101210"',
      '    g.MarginX := 0',
      '    g.MarginY := 0',
      '    RD_PILL_BAR := g.Add("Text", "x0 y0 w8 h56 BackgroundC6F432")',
      '    g.SetFont("s15 w600 cEEF2E6", "Segoe UI")',
      '    RD_PILL_TEXT := g.Add("Text", "x22 y0 w230 h56 +0x200 BackgroundTrans", "")',
      '    RD_PILL_GUI := g',
      '}',
      '',
      'RD_Pill(text, cat := "edit") {',
      '    if !RD_PILL',
      '        return',
      '    pos := RD_PillSpot()',
      '    if !IsObject(pos)',
      '        return',
      '    if !RD_PILL_GUI',
      '        RD_PillInit()',
      '    RD_PILL_TEXT.Value := text',
      '    RD_PILL_BAR.Opt("Background" RD_CatColor(cat))',
      '    RD_PILL_BAR.Redraw()',
      '    RD_PILL_GUI.Show("NoActivate x" pos.x " y" pos.y " w260 h56")',
      '    WinSetTransparent(215, RD_PILL_GUI)',
      '    WinSetRegion("0-0 w260 h56 r28-28", RD_PILL_GUI)',
      '    SetTimer(RD_PillHide, -RD_PILL_MS)',
      '}',
      '',
      'RD_PillHide() {',
      '    if RD_PILL_GUI',
      '        RD_PILL_GUI.Hide()',
      '}',
      '',
      '; Bottom centre of the monitor that holds the active window, 80 px above the taskbar.',
      '; A diagnostic monitor is never used: then the main monitor, else the first monitor not on the list, else nothing.',
      '; Until the diagnostic monitor list is filled in, always the main monitor (the active window may be on a PACS display).',
      'RD_PillSpot() {',
      '    mon := 0',
      '    if RD_DIAG.Length {',
      '        try {',
      '            WinGetPos(&wx, &wy, &ww, &wh, "A")',
      '            mon := RD_MonitorAt(wx + ww // 2, wy + wh // 2)',
      '        }',
      '    }',
      '    if (!mon || RD_IsDiag(mon)) {',
      '        mon := 0',
      '        prim := MonitorGetPrimary()',
      '        if !RD_IsDiag(prim)',
      '            mon := prim',
      '        else {',
      '            loop MonitorGetCount() {',
      '                if !RD_IsDiag(A_Index) {',
      '                    mon := A_Index',
      '                    break',
      '                }',
      '            }',
      '        }',
      '    }',
      '    if !mon',
      '        return 0',
      '    MonitorGetWorkArea(mon, &l, &t, &r, &b)',
      '    return {x: (l + r) // 2 - 130, y: b - 56 - 80}',
      '}',
      '',
      'RD_MonitorAt(x, y) {',
      '    loop MonitorGetCount() {',
      '        MonitorGet(A_Index, &l, &t, &r, &b)',
      '        if (x >= l && x < r && y >= t && y < b)',
      '            return A_Index',
      '    }',
      '    return 0',
      '}',
      '',
      'RD_IsDiag(n) {',
      '    for d in RD_DIAG {',
      '        if (d = n)',
      '            return true',
      '    }',
      '    return false',
      '}',
      '',
      '; ---------------------------------------------------------------- 7. Link to the dial over its COM port (no driver)',
      '; Only one program can hold the port: the config page first. The script opens it only while no page window is',
      '; open, tries again every 10 s, lets go when a page window appears, on a failed read or write, and from the tray.',
      '; "auto": the port found once is kept (the WMI query is slow and holds up hotkeys while it runs); it is looked up',
      '; again after 3 failed opens, and a dial that is not there is looked for less and less often (10 s up to 5 min).',
      'RD_LinkTick() {',
      '    global RD_FOUND, RD_MISS, RD_SKIP, RD_FAILS',
      '    if (RD_H || RD_PAUSED || RD_COM = "" || RD_PageOpen())',
      '        return',
      '    port := RD_COM',
      '    if (RD_COM = "auto") {',
      '        if (RD_FOUND = "") {',
      '            if (RD_SKIP > 0) {',
      '                RD_SKIP -= 1',
      '                return',
      '            }',
      '            RD_FOUND := RD_FindPort()',
      '            if (RD_FOUND = "") {',
      '                RD_MISS := Min(RD_MISS + 1, 5)',
      '                RD_SKIP := Min((1 << RD_MISS) - 1, 29)',
      '                RD_Tip()',
      '                return',
      '            }',
      '            RD_MISS := 0',
      '        }',
      '        port := RD_FOUND',
      '    }',
      '    if RD_Open(port)',
      '        RD_FAILS := 0',
      '    else if (RD_COM = "auto" && ++RD_FAILS >= 3) {',
      '        RD_FOUND := ""',
      '        RD_FAILS := 0',
      '    }',
      '    RD_Tip()',
      '}',
      '',
      'RD_PageOpen() {',
      '    for title in RD_PAGE_TITLES {',
      '        for exe in ["chrome.exe", "msedge.exe"] {',
      '            if WinExist(title " ahk_exe " exe)',
      '                return true',
      '        }',
      '    }',
      '    return false',
      '}',
      '',
      '; The dial is the USB serial device with Espressif\'s vendor id 303A (inbox usbser.sys, no driver to install).',
      'RD_FindPort() {',
      '    try {',
      '        wmi := ComObjGet("winmgmts:")',
      '        for dev in wmi.ExecQuery("SELECT Name, PNPDeviceID FROM Win32_PnPEntity WHERE PNPDeviceID LIKE \'USB\\\\VID_303A%\'") {',
      '            if RegExMatch(dev.Name, "\\((COM\\d+)\\)", &m)',
      '                return m[1]',
      '        }',
      '    }',
      '    return ""',
      '}',
      '',
      'RD_Open(port) {',
      '    global RD_H, RD_PORT, RD_RX, RD_LINK_T, RD_FRAME',
      '    h := DllCall("CreateFileW", "Str", "\\\\.\\" port, "UInt", 0xC0000000, "UInt", 0, "Ptr", 0, "UInt", 3, "UInt", 0, "Ptr", 0, "Ptr")',
      '    if (h = -1 || h = 0)',
      '        return false   ; busy (the page has it) or unplugged: try again in 10 s',
      '    dcb := Buffer(28, 0)',
      '    NumPut("UInt", 28, dcb, 0)',
      '    DllCall("GetCommState", "Ptr", h, "Ptr", dcb)',
      '    DllCall("BuildCommDCBW", "Str", "baud=115200 parity=N data=8 stop=1 dtr=on rts=on", "Ptr", dcb)',
      '    DllCall("SetCommState", "Ptr", h, "Ptr", dcb)',
      '    ; COMMTIMEOUTS: reads return at once with what has arrived (polled), writes give up after 300 ms',
      '    tmo := Buffer(20, 0)',
      '    NumPut("UInt", 0xFFFFFFFF, tmo, 0)',
      '    NumPut("UInt", 300, tmo, 16)',
      '    DllCall("SetCommTimeouts", "Ptr", h, "Ptr", tmo)',
      '    DllCall("EscapeCommFunction", "Ptr", h, "UInt", 5)   ; SETDTR: the dial only talks to an open port',
      '    DllCall("PurgeComm", "Ptr", h, "UInt", 0x0C)',
      '    RD_H := h',
      '    RD_PORT := port',
      '    RD_RX := ""',
      '    RD_FRAME := ""',
      '    RD_LINK_T := A_TickCount',
      '    if !RD_Write(\'{"cmd":"live","on":true}\' "`n")',
      '        return false',
      '    RD_HostSend(true)',
      '    SetTimer(RD_Poll, 50)',
      '    RD_Tip()',
      '    return true',
      '}',
      '',
      'RD_Close(why) {',
      '    global RD_H, RD_PORT',
      '    SetTimer(RD_Poll, 0)',
      '    if RD_H',
      '        DllCall("CloseHandle", "Ptr", RD_H)',
      '    RD_H := 0',
      '    RD_PORT := ""',
      '    RD_Tip(why)',
      '    return false',
      '}',
      '',
      '; One frame at a time: Critical keeps a timer (host frame, poll) from writing between the pieces of another frame.',
      'RD_Write(text) {',
      '    if !RD_H',
      '        return false',
      '    was := A_IsCritical',
      '    Critical "On"',
      '    ok := RD_WritePieces(text)',
      '    Critical was',
      '    return ok',
      '}',
      '',
      'RD_WritePieces(text) {',
      '    size := StrPut(text, "UTF-8") - 1',
      '    buf := Buffer(size + 1)',
      '    StrPut(text, buf, "UTF-8")',
      '    off := 0',
      '    while (off < size) {   ; 32-byte pieces with a short gap, like the page (docs/usb-cdc.md)',
      '        n := Min(32, size - off)',
      '        wrote := 0',
      '        ok := DllCall("WriteFile", "Ptr", RD_H, "Ptr", buf.Ptr + off, "UInt", n, "UInt*", &wrote, "Ptr", 0)',
      '        if (!ok || wrote != n)',
      '            return RD_Close("write failed")',
      '        off += n',
      '        if (off < size)',
      '            Sleep(3)',
      '    }',
      '    return true',
      '}',
      '',
      'RD_Poll() {',
      '    global RD_RX',
      '    if !RD_H',
      '        return',
      '    if RD_PageOpen() {',
      '        RD_Close("page open")',
      '        return',
      '    }',
      '    buf := Buffer(1024)',
      '    loop 8 {',
      '        got := 0',
      '        if !DllCall("ReadFile", "Ptr", RD_H, "Ptr", buf, "UInt", 1024, "UInt*", &got, "Ptr", 0) {',
      '            RD_Close("read failed")',
      '            return',
      '        }',
      '        if !got',
      '            break',
      '        RD_RX .= StrGet(buf, got, "UTF-8")',
      '        while (i := InStr(RD_RX, "`n")) {',
      '            line := Trim(SubStr(RD_RX, 1, i - 1), " `r`t")',
      '            RD_RX := SubStr(RD_RX, i + 1)',
      '            RD_OnLine(line)',
      '        }',
      '        if (StrLen(RD_RX) > 8000)',
      '            RD_RX := ""',
      '    }',
      '    RD_HostSend(false)',
      '}',
      '',
      '; Host frame (docs/ahk-signals.md): on every change and every 2 s.',
      'RD_HostSend(force) {',
      '    global RD_FRAME, RD_FRAME_T',
      '    if !RD_H',
      '        return',
      '    frame := \'{"cmd":"host","app":"\' RD_App() \'","mic":\' (RD_MIC ? "true" : "false") \',"locked":\' (RD_LOCKED ? "true" : "false") "}"',
      '    if (force || frame != RD_FRAME || A_TickCount - RD_FRAME_T >= 2000) {',
      '        if RD_Write(frame "`n") {',
      '            RD_FRAME := frame',
      '            RD_FRAME_T := A_TickCount',
      '        }',
      '    }',
      '}',
      '',
      '; Lines from the dial (live stream, docs/contract-0.30.md 12.3). The pill shows "Holding Ctrl" from it.',
      'RD_OnLine(line) {',
      '    global RD_LINK_T, RD_DIAL_FP',
      '    if !RegExMatch(line, \'"lv":"(\\w+)"\', &m)',
      '        return',
      '    RD_LINK_T := A_TickCount',
      '    if (m[1] = "hb") {',
      '        if RegExMatch(line, \'"fp":"([0-9a-f]{4})"\', &f) && f[1] != RD_DIAL_FP {',
      '            RD_DIAL_FP := f[1]',
      '            RD_Tip()',
      '        }',
      '    } else if (m[1] = "held") {',
      '        if RegExMatch(line, \'"keys":"([^"]+)"\', &k)',
      '            RD_Pill("Holding " k[1], "red")',
      '    }',
      '}',
      '',
      'RD_OnSession(wParam, lParam, msg, hwnd) {',
      '    global RD_LOCKED',
      '    if (wParam = 7)',
      '        RD_LOCKED := true',
      '    else if (wParam = 8)',
      '        RD_LOCKED := false',
      '    else',
      '        return',
      '    RD_HostSend(true)',
      '}',
      '',
      '; ---------------------------------------------------------------- 8. Tray menu and tip',
      'RD_TrayInit() {',
      '    A_TrayMenu.Add()',
      '    A_TrayMenu.Add("Release dial port", RD_TrayRelease)',
      '    A_TrayMenu.Add("Pill on screen", RD_TrayPill)',
      '    if RD_PILL',
      '        A_TrayMenu.Check("Pill on screen")',
      '    A_TrayMenu.Add("Show monitor numbers", RD_TrayMonitors)',
      '}',
      '',
      'RD_TrayRelease(item, pos, menu) {',
      '    global RD_PAUSED',
      '    RD_PAUSED := !RD_PAUSED',
      '    if RD_PAUSED {',
      '        RD_Close("released from the tray")',
      '        menu.Check(item)',
      '    } else {',
      '        menu.Uncheck(item)',
      '        RD_LinkTick()',
      '    }',
      '}',
      '',
      'RD_TrayPill(item, pos, menu) {',
      '    global RD_PILL',
      '    RD_PILL := !RD_PILL',
      '    menu.ToggleCheck(item)',
      '}',
      '',
      '; Flashes each monitor\'s number for 3 s (only when you ask), to fill in the diagnostic monitor list on the page.',
      'RD_TrayMonitors(*) {',
      '    guis := []',
      '    loop MonitorGetCount() {',
      '        MonitorGetWorkArea(A_Index, &l, &t, &r, &b)',
      '        g := Gui("+AlwaysOnTop -Caption +ToolWindow +E0x20 +E0x08000000 -DPIScale")',
      '        g.BackColor := "101210"',
      '        g.SetFont("s48 w700 cC6F432", "Segoe UI")',
      '        g.Add("Text", "x0 y0 w160 h120 Center +0x200", A_Index)',
      '        g.Show("NoActivate x" ((l + r) // 2 - 80) " y" ((t + b) // 2 - 60) " w160 h120")',
      '        guis.Push(g)',
      '    }',
      '    Sleep(3000)',
      '    for g in guis',
      '        g.Destroy()',
      '}',
      '',
      'RD_Tip(why := "") {',
      '    link := RD_H ? RD_PORT " linked" : (RD_PAUSED ? "port released" : (RD_COM = "" ? "no link" : "dial not linked"))',
      '    if (why != "")',
      '        link .= " (" why ")"',
      '    tip := "RaDial AHK " RD_SCRIPT " · " RD_PRESET " · fp " RD_FP "`n" link',
      '    if (RD_DIAL_FP != "" && RD_DIAL_FP != RD_FP)',
      '        tip .= "`nDial layout changed (" RD_DIAL_FP "): download RaDial.ahk again"',
      '    A_IconTip := SubStr(tip, 1, 127)',
      '}',
      '',
      '; ---------------------------------------------------------------- 9. Your own code (optional, never overwritten)',
      '#Include *i %A_ScriptDir%\\RaDial.user.ahk',
      '');
    return L.join('\r\n');
  }

  const USER_SAMPLE = [
    '; RaDial.user.ahk: your own AutoHotkey v2 code for the RaDial companion. The page never overwrites this file.',
    '; RaDial.ahk loads it at its end. Keep it next to RaDial.ahk and run RaDial.ahk (not this file).',
    ';',
    '; Rules:',
    '; - Do not define the F13-F24 chords that RaDial.ahk already hooks (AutoHotkey stops with "Duplicate hotkey").',
    ';   To change what one of them does, use RaDial_UserKey below.',
    '; - Names starting with RD_ belong to RaDial.ahk.',
    '',
    '; Called for every dial chord before the table. chord is like "F13" or "Ctrl+F15"; app is one of',
    '; "ps", "pacs", "epic", "browser", "other". Return true when you handled it (the table is then skipped).',
    'RaDial_UserKey(chord, app) {',
    '    ; Example: in PACS, F16 opens the prior study (Ctrl+P in this example PACS).',
    '    ; if (chord = "F16" && app = "pacs") {',
    '    ;     Send("^p")',
    '    ;     return true',
    '    ; }',
    '    return false',
    '}',
    '',
    '; Your own hotkeys for other keys can go here too, for example the multi-monitor jump from the old script:',
    '; +F7::TeleportMonitor(-1)',
    '',
  ].join('\r\n');

  const README = [
    'RaDial workstation kit',
    '',
    'RaDial.ahk         The companion script (AutoHotkey v2). Made by the config page; download it again after',
    '                   you change the table or the layout. Do not edit it.',
    'RaDial.user.ahk    A sample for your own code. Copy it only if you do not have one yet: yours is never replaced.',
    'radial-layout.json The layout and the per-program table (Import it on the config page).',
    'cheat-sheet.html   What each gesture does in each program. Open it and print.',
    '',
    'Put RaDial.ahk and RaDial.user.ahk in one folder (for example Documents\\RaDial), double-click RaDial.ahk.',
    'To start it with Windows, put a shortcut to RaDial.ahk in shell:startup.',
    'Details: docs/ahk-companion.md in the RaDial repository.',
    '',
  ].join('\r\n');

  function cheatSheetHtml(cfg, t) {
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const rows = hookedRows(cfg), tt = normTable(t, cfg);
    const head = '<tr><th>Keys</th><th>Gesture</th>' + APPS.map(a => '<th>' + APP_NAME[a] + '</th>').join('') + '</tr>';
    const body = rows.map(r => '<tr><td><b>' + esc(r.chord) + '</b></td><td>' + esc(r.events.map(evWords).join(', ')) + '</td>' +
      APPS.map(a => '<td>' + esc(cellText((tt.rows[r.chord] || {})[a]) || (a === 'other' ? 'passes through' : '·')) + '</td>').join('') + '</tr>').join('');
    return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>RaDial per-program cheat sheet</title><style>' +
      'body{font:13px/1.4 system-ui,sans-serif;margin:24px;color:#141712}table{border-collapse:collapse;width:100%}' +
      'th,td{border:1px solid #c9cec0;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eef1e8}' +
      'h1{font-size:18px;margin:0 0 4px}p{color:#5d6556;margin:0 0 12px}</style></head><body>' +
      '<h1>RaDial: what the F-keys do in each program</h1><p>' + esc(cfg.preset || '') + ' · AutoHotkey table ' + tableId(tt) +
      ' · printed ' + new Date().toLocaleDateString() + '. "·" = same as Everything else.</p><table>' + head + body + '</table></body></html>';
  }

  const api = {
    APPS, APP_NAME, DEFAULT_EXES, FKEYS, SCRIPT_VERSION,
    parseChord, chordText, chordSend, chordHotkey, hookChord, hookedRows, evWords,
    emptyTable, defaultTable, normTable, cellProblem, tableProblems, cellText, meaning, labelFor, tableId,
    generate, USER_SAMPLE, README, cheatSheetHtml, crc32, zip, utf8,
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  if (typeof document === 'undefined') return;

  // ------------------------------------------------------------------ page part
  // page globals (index.html top-level let/function; no eval, so a strict CSP keeps working)
  /* global cfg, fw, cleanConfig */
  const G = {
    cfg: () => (typeof cfg !== 'undefined' ? cfg : undefined),
    fw: () => (typeof fw !== 'undefined' ? fw : undefined),
    cleanConfig: () => (typeof cleanConfig === 'function' ? cleanConfig : undefined),
  };
  const g = name => G[name]();
  const pageCfg = () => g('cfg') || { profiles: [{ bind: {} }] };
  let table = null;
  function load() {
    let stored = null;
    try { stored = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { stored = null; }
    table = normTable(stored || defaultTable(pageCfg()), pageCfg());
  }
  function store() { try { localStorage.setItem(STORE, JSON.stringify(table)); } catch (e) { /* private mode */ } }
  function getTable() { if (!table) load(); return JSON.parse(JSON.stringify(normTable(table, pageCfg()))); }
  function setTable(t) { table = normTable(t, pageCfg()); store(); render(); }
  // the dial's actionLabel ("Ctrl+F15", "F15") or a page chord -> the table's row name
  const normChord = k => { const c = parseChord(String(k || '').replace(/\s+/g, '')); return c ? chordText(c) : String(k || ''); };
  const link = () => window.radialSerial && window.radialSerial.connected ? window.radialSerial : null;

  async function fingerprint() {
    const l = link();
    if (l) { try { const r = await l.send({ cmd: 'fp' }); if (r && r.ok && /^[0-9a-f]{4}$/.test(r.fp)) return r.fp; } catch (e) { /* older dial */ } }
    const clean = g('cleanConfig'), c = pageCfg();   // contract 12.1: CRC-32 of the config JSON, first 4 hex
    return hex8(crc32(utf8(JSON.stringify(typeof clean === 'function' ? clean(c) : c)))).slice(0, 4);
  }
  function save(name, data, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: type || 'text/plain' }));
    a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function scriptText() {
    const fwv = g('fw');
    return generate({ cfg: pageCfg(), table: getTable(), fp: await fingerprint(), fw: fwv && fwv !== 'demo' ? fwv : 'dftc-0.30.0' });
  }
  async function downloadScript() { save('RaDial.ahk', await scriptText()); say('RaDial.ahk downloaded. Put it next to your RaDial.user.ahk and double-click it.'); }
  async function downloadKit() {
    const c = pageCfg(), clean = g('cleanConfig');
    const layout = { radial_preset: 1, name: c.preset || 'My layout', config: typeof clean === 'function' ? clean(c) : c, ahk_table: getTable() };
    const files = [
      { name: 'RaDial.ahk', text: await scriptText() },
      { name: 'RaDial.user.ahk', text: USER_SAMPLE },
      { name: 'radial-layout.json', text: JSON.stringify(layout, null, 2) },
      { name: 'cheat-sheet.html', text: cheatSheetHtml(c, getTable()) },
      { name: 'README.txt', text: README },
    ];
    save('RaDial-workstation-kit.zip', zip(files), 'application/zip');
    say('Workstation kit downloaded (script, your-code sample, layout file, cheat sheet).');
  }

  // ---- Check AHK (R54): the dial sends F13-F24 one by one; a key the page sees was NOT caught by AHK.
  let checking = false, checkRes = null;
  async function checkAhk() {
    const l = link();
    if (!l) { say('Connect the dial first (Check AHK needs the dial to send the keys).', 'err'); return; }
    if (checking) return;
    checking = true; checkRes = { seen: new Set(), done: false, note: 'Click the dial\'s knob once to send the 12 test keys. Keep this page in front.' };
    const oldTitle = document.title; document.title = 'RaDial AHK check';   // the script swallows caught keys in this window
    const onKey = e => { if (FKEYS.includes(e.key) || FKEYS.includes(e.code)) { checkRes.seen.add(FKEYS.includes(e.key) ? e.key : e.code); e.preventDefault(); renderCheck(); } };
    window.addEventListener('keydown', onKey, true);
    let off = null, timer = null;
    const finish = note => {
      if (!checking) return;
      checking = false; checkRes.done = true; checkRes.note = note;
      window.removeEventListener('keydown', onKey, true); clearTimeout(timer); if (typeof off === 'function') off();
      document.title = oldTitle; renderCheck();
    };
    renderCheck();
    try {
      off = l.on('ev', o => { if (o && o.ev === 'keytest' && o.done) setTimeout(() => finish('Done. Green = AHK caught the key. Red = a key in the table reached the page, so AHK did not catch it. Grey = not in the table, passes through.'), 400); });
      const r = await l.send({ cmd: 'keytest', keys: FKEYS, gap_ms: 150 });
      if (!r || !r.ok) { finish('The dial did not start the test: ' + ((r && r.error) || 'no reply') + (r && r.error === 'not yet' ? ' (firmware without keytest)' : '')); return; }
      timer = setTimeout(() => finish('No knob click within 60 s: test stopped.'), 60000);
    } catch (e) { finish('Check failed: ' + e.message); }
  }

  // ---- UI
  const CSS = `
#tab-ahk .ahk-wrap{display:grid;gap:10px}
#tab-ahk .ahk-scroll{overflow-x:auto}
#tab-ahk .ahk-t{border-collapse:collapse;width:100%;font-size:12.5px}
#tab-ahk .ahk-t th,#tab-ahk .ahk-t td{border:1px solid var(--line,#2a2f25);padding:4px 6px;text-align:left;vertical-align:top}
#tab-ahk .ahk-t th{font-size:11.5px;color:var(--muted,#97a08c);font-weight:600}
#tab-ahk .ahk-t td.cell{cursor:pointer;min-width:90px}
#tab-ahk .ahk-t td.cell:hover,#tab-ahk .ahk-t td.cell.sel{outline:2px solid var(--edit,#b6f23a);outline-offset:-2px}
#tab-ahk .ahk-t td.pass{color:var(--faint,#8a927f)}
#tab-ahk .ahk-t small{display:block;color:var(--muted,#97a08c);font-size:11.5px}
#tab-ahk .ahk-ed{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:8px;border:1px solid var(--line,#2a2f25);border-radius:10px}
#tab-ahk .ahk-ed input[type=text]{width:130px}
#tab-ahk .ahk-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#tab-ahk .ahk-msg{font-size:12.5px;min-height:1.2em}
#tab-ahk .ahk-msg.err{color:var(--err,#ff8a80)}
#tab-ahk .ok{color:var(--edit,#b6f23a)}#tab-ahk .bad{color:var(--err,#ff8a80)}#tab-ahk .wait{color:var(--muted,#97a08c)}
#tab-ahk details summary{cursor:pointer;font-size:12.5px}
#tab-ahk label.inl{display:inline-flex;gap:4px;align-items:center;font-size:12.5px}
#tab-ahk .ahk-keys{display:inline-flex;gap:4px;align-items:center}#tab-ahk .ahk-keys[hidden],#tab-ahk label.inl[hidden]{display:none}`;
  let mount = null, sel = null, msgEl = null;
  const el = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  };
  function say(text, cls) { if (msgEl) { msgEl.textContent = text; msgEl.className = 'ahk-msg' + (cls ? ' ' + cls : ''); } }
  function findMount() { return document.getElementById('tab-ahk'); }   // lane P's Device tab panel
  function render() {
    if (!mount) return;
    if (!table) load();
    const c = pageCfg(), rows = hookedRows(c), t = table;
    for (const r of rows) if (!t.rows[r.chord]) t.rows[r.chord] = {};
    const tbl = el('table', { class: 'ahk-t' },
      el('thead', null, el('tr', null, el('th', null, 'Dial sends'), ...APPS.map(a => el('th', null, APP_NAME[a])))),
      el('tbody', null, rows.length ? rows.map(r => el('tr', null,
        el('td', null, el('b', null, r.chord), el('small', null, r.events.map(evWords).join(', ') + (r.names.length ? ' (' + r.names.join(', ') + ')' : ''))),
        ...APPS.map(a => {
          const cc = (t.rows[r.chord] || {})[a], txt = cellText(cc);
          return el('td', { class: 'cell' + (txt ? '' : ' pass') + (sel && sel.chord === r.chord && sel.app === a ? ' sel' : ''), tabindex: '0',
            title: 'Edit what ' + r.chord + ' does in ' + APP_NAME[a],
            onclick: () => { sel = { chord: r.chord, app: a }; render(); },
            onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sel = { chord: r.chord, app: a }; render(); } } },
          txt || (a === 'other' ? 'passes through' : '—'));
        }))) : [el('tr', null, el('td', { colspan: String(APPS.length + 1) }, 'This layout sends no F13-F24 keys, so AutoHotkey has nothing to catch. Bind a gesture to F13-F24 (Keys › F13-F24) to use it.'))]));
    put(mount,
      el('h3', null, 'AutoHotkey companion'),
      el('div', { class: 'ahk-wrap' },
        el('p', { class: 'mut', style: 'margin:0;font-size:12.5px' }, 'The dial sends F13-F24; AutoHotkey gives each one a meaning per program. Click a cell to set it. — = the program uses "Everything else"; "passes through" = the F-key reaches the program unchanged.'),
        el('div', { class: 'ahk-scroll' }, tbl), editor(), checkBlock(), settings(),
        el('div', { class: 'ahk-row' },
          el('button', { type: 'button', class: 'pri', onclick: downloadScript }, 'Download RaDial.ahk'),
          el('button', { type: 'button', onclick: downloadKit, title: 'RaDial.ahk, a RaDial.user.ahk sample, the layout file and a cheat sheet in one zip' }, 'Workstation kit'),
          el('button', { type: 'button', onclick: () => save('RaDial.user.ahk', USER_SAMPLE), title: 'Only if you have none yet: your own copy is never replaced' }, 'RaDial.user.ahk sample'),
          el('button', { type: 'button', onclick: checkAhk, title: 'The dial sends F13-F24 one by one; this page shows which ones AutoHotkey caught' }, 'Check AHK')),
        msgEl = el('div', { class: 'ahk-msg', role: 'status', 'aria-live': 'polite' })));
    const probs = tableProblems(t); if (probs.length) say(probs[0], 'err');
  }
  function put(e, ...kids) { e.replaceChildren(...kids.flat().filter(Boolean)); }
  function editor() {
    if (!sel) return null;
    const row = table.rows[sel.chord] || (table.rows[sel.chord] = {});
    const c = Object.assign({}, row[sel.app] || {});
    const kind = c.block ? 'block' : c.wheel !== undefined ? 'wheel' : c.keys ? 'keys' : 'pass';
    const label = el('input', { type: 'text', value: c.label || '', maxlength: '24', placeholder: 'Name (pill text)', 'aria-label': 'Name' });
    const kindSel = el('select', { 'aria-label': 'Action' }, ...[['pass', sel.app === 'other' ? 'Pass the F-key through' : 'Same as Everything else'], ['keys', 'Send keys'], ['wheel', 'Mouse wheel'], ['block', 'Do nothing']].map(([v, n]) => el('option', { value: v }, n)));
    kindSel.value = kind;
    const keys = el('input', { type: 'text', value: c.keys || '', placeholder: 'Ctrl+Shift+Tab', 'aria-label': 'Keys' });
    // 0.30 review P5: typing edits the text; a shortcut is recorded only after "Press keys" (one chord, Esc cancels)
    const rec = el('button', { type: 'button', title: 'Then press the shortcut on the keyboard (Esc cancels)' }, 'Press keys');
    let recOff = null;
    const recStop = () => { if (recOff) { recOff(); recOff = null; } rec.textContent = 'Press keys'; rec.removeAttribute('aria-pressed'); };
    rec.addEventListener('click', () => {
      if (recOff) { recStop(); return; }
      rec.textContent = 'Press the shortcut… (Esc cancels)'; rec.setAttribute('aria-pressed', 'true');
      const onKey = e => {
        if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
        e.preventDefault(); e.stopPropagation();
        if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) { recStop(); return; }
        const map = { Escape: 'Esc', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', ' ': 'Space' };
        const k = map[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key);
        const ch = parseChord([e.ctrlKey && 'Ctrl', e.shiftKey && 'Shift', e.altKey && 'Alt', e.metaKey && 'Win', k].filter(Boolean).join('+'));
        if (ch) keys.value = chordText(ch);
        recStop(); keys.focus();
      };
      window.addEventListener('keydown', onKey, true);
      recOff = () => window.removeEventListener('keydown', onKey, true);
    });
    const keysBox = el('span', { class: 'ahk-keys' }, keys, rec);
    const wheel = el('input', { type: 'number', value: String(c.wheel || -1), min: '-20', max: '20', step: '1', 'aria-label': 'Wheel notches (minus = down)', style: 'width:64px' });
    const ps = el('input', { type: 'checkbox' }); ps.checked = !!c.ps;
    const mic = el('select', { 'aria-label': 'Dictation' }, ...[['', 'no dictation change'], ['toggle', 'toggles dictation'], ['on', 'dictation on'], ['off', 'dictation off']].map(([v, n]) => el('option', { value: v }, n)));
    mic.value = c.mic || '';
    const sync = () => { keysBox.hidden = kindSel.value !== 'keys'; if (keysBox.hidden) recStop(); wheel.hidden = kindSel.value !== 'wheel'; ps.parentNode && (ps.parentNode.hidden = kindSel.value !== 'keys'); };
    kindSel.addEventListener('change', sync);
    const apply = () => {
      recStop();
      const n = {};
      if (label.value.trim()) n.label = label.value.trim();
      if (kindSel.value === 'keys') { n.keys = keys.value.trim(); if (ps.checked) n.ps = true; }
      if (kindSel.value === 'wheel') n.wheel = parseInt(wheel.value, 10);
      if (kindSel.value === 'block') n.block = true;
      if (mic.value && kindSel.value !== 'pass') n.mic = mic.value;
      if (kindSel.value === 'pass') { delete row[sel.app]; store(); sel = null; render(); return; }
      const p = cellProblem(n);
      if (p) { say(p, 'err'); return; }
      if (n.keys) n.keys = chordText(parseChord(n.keys));
      row[sel.app] = n; store(); sel = null; render(); say('Saved in this browser. Download RaDial.ahk again to use it.');
    };
    const box = el('div', { class: 'ahk-ed', role: 'group', 'aria-label': 'Edit cell' },
      el('b', null, sel.chord + ' in ' + APP_NAME[sel.app] + ':'), kindSel, keysBox, wheel,
      el('label', { class: 'inl' }, ps, 'into PowerScribe from any program'), mic, label,
      el('button', { type: 'button', class: 'pri', onclick: apply }, 'Set'),
      el('button', { type: 'button', onclick: () => { recStop(); sel = null; render(); } }, 'Cancel'));
    setTimeout(sync, 0);
    return box;
  }
  function settings() {
    const t = table;
    const exes = APPS.slice(0, 4).map(a => el('label', { class: 'inl', style: 'display:flex' }, el('span', { style: 'width:90px' }, APP_NAME[a]),
      el('input', { type: 'text', value: t.exes[a].join(', '), style: 'flex:1;min-width:200px', 'aria-label': APP_NAME[a] + ' programs',
        onchange: e => { t.exes[a] = e.target.value.split(/[,;]/).map(s => s.trim()).filter(s => /^[\w .()+-]+\.exe$/i.test(s)).slice(0, 8); store(); } })));
    const diag = el('input', { type: 'text', value: t.diag.join(', '), placeholder: 'e.g. 2, 3', style: 'width:90px', 'aria-label': 'Diagnostic monitors',
      onchange: e => { t.diag = e.target.value.split(/[ ,;]+/).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 16); store(); } });
    const pill = el('input', { type: 'checkbox', onchange: e => { t.pill = e.target.checked; store(); } }); pill.checked = t.pill;
    const com = el('input', { type: 'text', value: t.com, style: 'width:70px', 'aria-label': 'COM port', title: 'auto = find the dial; COM5 = fixed; off = no link',
      onchange: e => { const v = e.target.value.trim(); if (/^(auto|off|COM\d{1,3})$/i.test(v)) { t.com = /^com/i.test(v) ? v.toUpperCase() : v.toLowerCase(); store(); } else { say('COM link: auto, off or COMn', 'err'); e.target.value = t.com; } } });
    return el('details', null, el('summary', null, 'Programs, monitors and the dial link'),
      el('div', { class: 'ahk-wrap', style: 'margin-top:6px' },
        el('p', { class: 'mut', style: 'margin:0;font-size:12px' }, 'Program files (ahk_exe) per column, from Window Spy in the AutoHotkey tray menu.'), ...exes,
        el('div', { class: 'ahk-row' }, el('label', { class: 'inl' }, 'Diagnostic monitors (the pill never goes there):', diag),
          el('label', { class: 'inl' }, pill, 'On-screen pill'), el('label', { class: 'inl' }, 'Dial link:', com)),
        el('p', { class: 'mut', style: 'margin:0;font-size:12px' }, 'Monitor numbers: AutoHotkey tray menu › Show monitor numbers. The link uses the dial\'s USB COM port while this page is closed (Windows has the driver built in); with the page open the page keeps the port.')));
  }
  function checkBlock() {
    if (!checkRes) return null;
    const rows = FKEYS.map(k => {
      const seen = checkRes.seen.has(k), inTable = Object.entries(table.rows).some(([r, row]) => (r === k || r.endsWith('+' + k)) && APPS.some(a => !isPass(row[a])));
      // (0.30 review P14: a key the table does not hook is meant to reach the page: neutral, not red)
      const st = seen ? (inTable ? ['bad', 'reached the page: AHK did not catch it'] : ['wait', 'not hooked (passes through)'])
        : checkRes.done ? ['ok', 'caught by AHK'] : ['wait', 'waiting'];
      return el('tr', null, el('td', null, k), el('td', { class: st[0] }, st[1]), el('td', null, inTable ? 'in the table' : 'not in the table (passes through by design)'));
    });
    return el('div', null, el('p', { style: 'margin:0;font-size:12.5px' }, checkRes.note),
      el('table', { class: 'ahk-t', id: 'ahkCheck' }, el('tbody', null, rows)),
      el('p', { class: 'mut', style: 'margin:4px 0 0;font-size:11.5px' }, 'A key your own RaDial.user.ahk hooks with ~ (pass-through) shows red even though AutoHotkey saw it.'));
  }
  function renderCheck() { const old = mount && mount.querySelector('#ahkCheck'); if (old) { const nb = checkBlock(); old.parentNode.replaceWith(nb); } else render(); }

  function init() {
    if (!document.getElementById('rdo-ahk-css')) document.head.append(el('style', { id: 'rdo-ahk-css' }, CSS));
    mount = findMount(); load(); render();
    // re-render when the layout changes (the page re-renders on every edit; keep this cheap)
    let lastRows = '';
    setInterval(() => { const k = hookedRows(pageCfg()).map(r => r.chord + r.events.join()).join('|'); if (k !== lastRows) { lastRows = k; if (!sel) render(); } }, 1500);
  }
  Object.assign(api, {
    getTable, setTable,
    labelFor: (chord, t) => labelFor(t || getTable(), normChord(chord)),
    meaning: (chord, app, t) => meaning(t || getTable(), normChord(chord), app),
    scriptText, checkAhk, exportKey: 'ahk_table',
  });
  window.RADIAL_AHK = api;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(this);
