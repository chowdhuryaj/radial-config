// 0.40 deck schema for the page (docs/contract-0.40.md sections 4 and 5). Data only; lane P owns this file, loads it
// from web/src/page.html and reads it in the Deck tab, the dial mirror, the try-out and the page validator. The
// numbers equal src/engine/deck.h (tools/check_factory.py compares them).
// LIMITS.bytes / set_max: AJ 2026-12-05 raised the config cap to 32 KB (contract 4.4 said 16 000 / 16 384; lane F
// raises MAXLINE on the dial to match). The page blocks a Save over `bytes` and the set line may be `set_max` long.
window.RADIAL_SCHEMA_040 = {
  fw: 'dftc-0.41.1',
  LIMITS: {screens: 16, slots: 12, pages: 8, ways: [4, 8], stack: 4, recent: 8, id_max: 12, title_max: 12, name_max: 24,
           bytes: 32000, set_max: 32768},
  // key: [default, min, max, step]
  TIMING: {hold_ms: [350, 200, 1000, 10], dbl_ms: [200, 100, 500, 10], rep_delay_ms: [400, 150, 1500, 10],
           rep_ms: [90, 30, 500, 5], flick_mm: [6, 3, 15, 0.5], flick_ms: [260, 100, 600, 10],
           ring_mm: [5, 2, 9, 0.5], ring_deg: [11.5, 5, 30, 0.5]},
  // geometry per panel: px across, mm across, then radii in px (deck.h DeckGeo, same order of meaning)
  GEO: {
    240: {px: 240, mm: 32.5, R: 120, rim: 106, rim_land: 96, rc: 40, rr: 82, rb: 22, ic: 24, fs: 0, big: 48, ring_max: 8},
    480: {px: 480, mm: 53.3, R: 240, rim: 212, rim_land: 208, rc: 80, rr: 168, rb: 34, ic: 28, fs: 12, big: 62, ring_max: 12},
  },
  MM: {center_move: 1.8, arm: 4, disarm: 2, scroll_min_r: 10, rep_far: 8},
  FLICK_RATIO: 1.6, SCROLL_RAD: 0.2, REP_SLOW: 2.5, KNOB_IDLE_MS: 4000, REP_MAX_MS: 30000,
  TT_MIN_AGE_MS: 120, TT_MIN_AGE_RIM_MS: 250,
  KINDS: ['send', 'page', 'folder', 'knob', 'back'],          // button kinds; JSON "t": page | folder | knob | back | (any action type = send)
  HOLD: ['none', 'single', 'repeat', 'radial'],
  // 0.41: send buttons that repeat while held unless switched ("repeat": true / false); src/deck_schema.cpp autoRepeat
  REPEAT_AUTO: {keys: ['Up', 'Down', 'Left', 'Right', 'Backspace', 'Delete', 'PageUp', 'PageDown', 'Tab', 'Enter', 'KPEnter'],
                consumer: ['vol_up', 'vol_down'], zoom_keys: ['-', '=', 'KP+', 'KP-'], zoom_mods: ['ctrl', 'gui', 'primary']},
  ONESHOT_MS: 150,
  RESERVED_IDS: ['quick', 'recent'],
  ANIM: {slide_ms: 220, zoom_in_ms: 200, zoom_out_ms: 180},
};
