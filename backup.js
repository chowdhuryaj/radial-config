// RaDial auto backup (0.17 x6). Loaded after the page's main script; uses its helpers
// (h, $, put, cfg, clone, stable, diffCount, validateConfig, loadConfig, savedSnap, dirty, updateUI, scheduleLive, say, download, conn, fw).
// Every successful Save to dial pushes the saved config here: the last 10, newest first, in this browser's localStorage
// (key radial.backups). Nothing leaves the browser. More > Data > Backups lists them with dates; Restore loads one into
// the editor (not saved to the dial until Save to dial), the arrow downloads it as JSON.
(function () {
  'use strict';
  const KEY = 'radial.backups', MAX = 10;

  function load() {
    try {
      const a = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(a) ? a.filter(e => e && typeof e.at === 'number' && e.cfg && Array.isArray(e.cfg.profiles)) : [];
    } catch (e) { return []; }
  }
  function store(list) {
    // a full localStorage drops the oldest backups until the rest fit
    for (let l = list.slice(); l.length; l.pop()) {
      try { localStorage.setItem(KEY, JSON.stringify(l)); return l.length; } catch (e) { /* quota: try with fewer */ }
    }
    return 0;
  }

  function push(c) {
    const list = load(), s = stable(c);
    const entry = { at: Date.now(), name: c.preset || 'Custom', fw: conn === 'demo' ? 'demo' : (fw || ''), cfg: clone(c) };
    if (list.length && stable(list[0].cfg) === s) list[0] = Object.assign(list[0], { at: entry.at, fw: entry.fw });  // same config saved again: refresh the date
    else list.unshift(entry);
    store(list.slice(0, MAX));
    render();
  }

  function when(ms) {
    const d = new Date(ms);
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' +
      d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }

  function restore(e) {
    const errs = validateConfig(e.cfg);
    if (errs.length) { say('That backup does not pass the checks: ' + errs[0], 'err'); return; }
    if (dirty && !confirm('Replace your unsaved edits with the backup from ' + when(e.at) + '?')) return;
    loadConfig(clone(e.cfg), { keepSaved: true });
    dirty = diffCount(cfg, savedSnap) > 0; updateUI(); scheduleLive();
    say('Restored the backup from ' + when(e.at) + '.' + (conn ? ' Save to dial to keep it.' : ''), 'ok');
  }

  function render() {
    const box = $('mBackups'); if (!box) return;
    const list = load();
    if (!list.length) {
      put(box, h('p', { class: 'mut', style: 'margin:0;font-size:13px' }, 'None yet. Each Save to dial keeps a copy here (last ' + MAX + ', this browser only).'));
      return;
    }
    const ul = h('ul', { class: 'bk', 'aria-label': 'Saved configs, newest first' });
    list.forEach(e => {
      const n = diffCount(cfg, e.cfg);
      ul.append(h('li', null,
        h('span', { class: 'bkw' }, h('b', null, when(e.at)), h('small', null, (e.name || 'Custom') + (e.fw ? ' · fw ' + e.fw : '') + ' · ' + (n ? n + ' change' + (n === 1 ? '' : 's') + ' from now' : 'same as now'))),
        h('button', { type: 'button', class: 'small', onclick: () => restore(e), 'aria-label': 'Restore the backup from ' + when(e.at) }, 'Restore'),
        h('button', { type: 'button', class: 'small ghost', title: 'Download as JSON', 'aria-label': 'Download the backup from ' + when(e.at),
          onclick: () => download(JSON.stringify(e.cfg, null, 2), 'radial-backup-' + new Date(e.at).toISOString().slice(0, 16).replace(/[-:T]/g, '') + '.json') }, '⇩')));
    });
    put(box, ul, h('p', { class: 'mut', style: 'margin:4px 0 0;font-size:11.5px' }, 'Last ' + MAX + ' configs saved to the dial from this browser. Restore loads one into the editor; Save to dial keeps it.'));
  }

  const st = document.createElement('style');
  st.textContent = '.bk{list-style:none;margin:0;padding:0;display:grid;gap:4px}' +
    '.bk li{display:flex;align-items:center;gap:8px;background:var(--card2);border:1px solid var(--line);border-radius:9px;padding:5px 8px}' +
    '.bkw{flex:1;min-width:0}.bkw b{display:block;font-size:12.5px;font-weight:600}' +
    '.bkw small{display:block;font-size:11px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}';
  document.head.append(st);

  window.Backups = { push, render, load };
  render();
})();
