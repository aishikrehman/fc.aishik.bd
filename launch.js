// DSS-MIS Helper extension = launcher. At the very start of every fc.bhata.gov.bd page it adds the newest helper from
// fc.aishik.bd (web/loader.js — the same code the bookmark and the FC Browser app run), so the extension never needs a
// reload after an update. If fc.aishik.bd cannot be reached, the copy inside the extension runs instead.
// The extension itself only keeps what a page cannot do: many e-verify tabs at once, the toolbar button, and the
// one-time move of results saved by the older extension versions.
(() => {
  const H = document.documentElement;
  if (H.dataset.dhExt) return;
  H.dataset.dhExt = '1';
  const REMOTE = 'https://fc.aishik.bd/';
  const LOCAL = chrome.runtime.getURL('');
  let started = false, tries = 0;
  function start(base, why) {
    if (started) return;
    started = true;
    const s = document.createElement('script');
    s.dataset.auto = '1';
    s.dataset.ext = '1';
    if (why) s.dataset.why = why;
    s.src = base + 'web/loader.js?t=' + Date.now();
    // fc.aishik.bd did not answer: try once more a moment later, then use the copy inside the extension
    s.onerror = () => {
      if (base !== REMOTE) return;
      started = false; s.remove();
      if (++tries < 2) setTimeout(() => start(REMOTE, 'retry'), 1500);
      else start(LOCAL, 'offline');
    };
    (document.head || H).appendChild(s);
  }
  // the newest code first; the built-in copy if fc.aishik.bd cannot be reached
  start(REMOTE);

  // ── page → extension (only what needs the extension) ──
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data) return;
    const d = e.data;
    if (d.dhExtMsg && ['openTabs', 'knBatchTab', 'focusMe'].includes(d.dhExtMsg.type)) {
      try { chrome.runtime.sendMessage(d.dhExtMsg); } catch (err) { /* extension reloaded */ }
    }
    // the helper's store is ready: hand over what older versions kept in the extension (once)
    if (d.dhShimReady) migrate();
  });
  // toolbar button → open খানা নিরীক্ষা on this page
  chrome.runtime.onMessage.addListener(msg => {
    if (msg && msg.type === 'dhShowAudit') window.postMessage({dhShowAudit: true}, location.origin);
  });

  // ── one-time move: results, notes, marks, thumbnails saved by extension versions before 5.27 ──
  let moving = false;
  async function migrate() {
    if (moving) return;
    moving = true;
    try {
      const all = await chrome.storage.local.get(null);
      if (all.kn_moved_v1) return;
      const data = {};
      Object.keys(all).forEach(k => { if (/^kn_/.test(k) && !/^kn_(in|cmp|cmpres)_/.test(k) && k !== 'kn_pdf_api') data[k] = all[k]; });
      if (!Object.keys(data).length) { await chrome.storage.local.set({kn_moved_v1: Date.now()}); return; }
      const done = new Promise(res => {
        const h = e => { if (e.source === window && e.data && e.data.dhMigrated) { window.removeEventListener('message', h); res(e.data.dhMigrated); } };
        window.addEventListener('message', h);
        setTimeout(() => { window.removeEventListener('message', h); res(null); }, 120000);
      });
      window.postMessage({dhMigrate: data}, location.origin);
      const r = await done;
      if (r && r.ok) await chrome.storage.local.set({kn_moved_v1: Date.now()});   // the old copy stays as a backup
    } catch (err) { /* try again next time */ } finally { moving = false; }
  }
})();
