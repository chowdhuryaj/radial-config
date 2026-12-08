// 0.30 config schema for the page (docs/contract-0.30.md). Data only; lane P owns this file and reads it in the
// Feel panel, quick-settings row editor, inspector and validator. tools/check_factory.py checks READ and QUICK_ROWS
// against src/engine/settings.cpp, so the names cannot drift from the firmware.
window.RADIAL_SCHEMA_030 = {
  fw: 'dftc-0.41.4',
  // Gesture-reading switches: config "read":{"<key>":true}. All default false (AJ Q16). Feel panel, "Reading changes".
  READ: [
    {key: 'lift_trim', item: 'R23', text: 'Ignore the finger roll at lift-off'},
    {key: 'rest_age', item: 'R24', text: 'Rest + turn only for a settled finger (120 ms, 250 ms at the edge)'},
    {key: 'jump_guard', item: 'R24', text: 'Ignore a jump over 32 px; two jumps cancel the touch'},
    {key: 'rim_park', item: 'R24', text: 'A finger parked on the rim for 1.5 s fires nothing'},
    {key: 'wobble', item: 'R22', text: 'A rocked knob press does not send a turn'},
    {key: 'click_notch', item: 'R22', text: 'Drop a lone notch right after a click'},
    {key: 'enc_resync', item: 'R22', text: 'Re-sync the knob notches after a rest'},
    {key: 'kick', item: 'R22', text: 'Drop the kick-back notch after a fast spin'},
    {key: 'dim_acts', item: 'R21', text: 'First touch after dimming acts (off: only wakes)'},
    {key: 'guard', item: 'R10', text: 'Guarded swipes need a 350 ms hold before lift'},
    {key: 'arm_timeout', item: 'R10', text: 'A swipe held armed for 4 s cancels itself'},
    {key: 'empty_noarm', item: 'R41', text: 'Empty directions never arm'},
  ],
  // Quick settings rows "quick_hide" may name (R40). group: 0 Now, 1 Feel, 2 Dial.
  QUICK_ROWS: [
    {id: 'screen', group: 0}, {id: 'leds', group: 0}, {id: 'lock', group: 0}, {id: 'night', group: 0},
    {id: 'practice', group: 0}, {id: 'scroll', group: 1}, {id: 'knob', group: 1}, {id: 'pointer', group: 1},
    {id: 'tap', group: 1}, {id: 'tick', group: 1}, {id: 'bt', group: 2}, {id: 'pair', group: 2},
    {id: 'help', group: 2}, {id: 'tour', group: 2}, {id: 'about', group: 2},
  ],
  // New global keys and their defaults (missing key = this default). dialOwned: the dial keeps its value when a "set"
  // leaves the key out (send the empty value to clear it).
  KEYS: {
    read: {type: 'object', def: {}, dialOwned: true},
    owner: {type: 'string', max: 24, def: '', dialOwned: true},
    seen_fw: {type: 'string', max: 16, def: '', dialOwned: true, page: 'never write'},
    min_fw: {type: 'string', max: 16, def: '', note: 'R61: oldest firmware this layout needs, "0.30.0"'},
    bt_mode: {type: 'enum', values: ['always', 'no_usb'], def: 'always', dialOwned: true},
    knob_scroll: {type: 'enum', values: ['smooth', 'precise'], def: 'smooth', dialOwned: true},
    quick_hide: {type: 'string[]', max: 16, def: [], dialOwned: true},
    ahk: {type: 'bool', def: false},
    usage: {type: 'bool', def: true},
    tips: {type: 'bool', def: true},
    'idle_home.numpad_s': {type: 'int', min: 0, max: 600, def: 10},
    'idle_home.arrows_s': {type: 'int', min: 0, max: 600, def: 30},
    'idle_home.mouse_s': {type: 'int', min: 0, max: 3600, def: 60},
    'sleep.host_dark': {type: 'bool', def: true},
    'profiles[].lighting.cue_send': {type: 'bool', def: true},
    'profiles[].lighting.cue_mode': {type: 'bool', def: true},
    'profiles[].lighting.cue_lock': {type: 'bool', def: true},
  },
  // Per-binding fields: on the binding itself (never inside os or a macro step).
  BINDING: {
    hold: {values: ['none', 'repeat', 'guard'], def: 'none', on: 'swipe_* (guard); repeat as 0.16', exclusive: 'repeat:true means hold repeat'},
    guard_ms: {min: 200, max: 1000, def: 350, on: 'hold guard'},
    div: {min: 1, max: 4, def: 1, on: '*turn* events', preset: 'Apps / Tabs modes write 2'},
    max_hz: {min: 0, max: 30, def: 0, on: '*turn* events', note: '0 = no cap; key actions in new presets write 8'},
    precise: {type: 'bool', def: false, on: 'wheel actions (Stack mode, R25)'},
  },
  MACRO_DELAY_MAX_MS: 3000,
  GUARD_SUGGEST: ['sign', 'delete', 'close'],   // R10: suggest the Guarded tick when a label contains one of these
};
