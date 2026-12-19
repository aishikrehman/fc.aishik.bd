// DSS-MIS Helper extension — launcher (Chrome and Firefox, desktop and Android).
// At the very start of every fc.bhata.gov.bd page it starts the helper that is INSIDE the extension (web/loader.js and
// the files it loads). Nothing is downloaded from anywhere else, so it works the same offline-from-fc.aishik.bd, and a
// new version arrives only with a new extension version.
// The helper itself runs in the page (it needs the site's own Vue app and login). Every file it needs is added from
// HERE, the extension's own side: the extension's security rule allows its own files, so the site's rule cannot block
// them (Chrome and Firefox alike). The page asks over postMessage: {dhExtLoad} for a script or stylesheet,
// {dhExtFile} for a file's text (the খানা নিরীক্ষা page).
// The extension also keeps what a page cannot do: many e-verify tabs at once, the toolbar button, and the one-time
// move of results saved by older extension versions.
(() => {
  if (window.top !== window) return;                      // never inside a frame
  const H = document.documentElement;
  if (!H || H.dataset.dhExt) return;
  H.dataset.dhExt = '1';
  const BASE = chrome.runtime.getURL('');
  H.dataset.dhExtBase = BASE;
  H.dataset.dhAuto = '1';

  // only the extension's own files, by plain relative path
  const okPath = p => typeof p === 'string' && /^[a-z0-9_\-/.]+$/i.test(p) && !p.includes('..') && !p.startsWith('/');
  const strip = p => String(p || '').replace(/[?#].*$/, '');

  function addScript(path, query) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.charset = 'utf-8';                                // Bangla text in the code: never the page's own charset
      s.src = BASE + path + (query || '');
      s.async = false;
      s.onload = () => res();
      s.onerror = () => { s.remove(); rej(new Error(path)); };
      (document.head || document.documentElement).appendChild(s);
    });
  }
  function addCss(path, query) {
    return new Promise((res, rej) => {
      const l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = BASE + path + (query || '');
      l.onload = () => res();
      l.onerror = () => rej(new Error(path));
      (document.head || document.documentElement).appendChild(l);
    });
  }

  // ── page → extension ──
  window.addEventListener('message', async e => {
    if (e.source !== window || !e.data) return;
    const d = e.data;
    if (d.dhExtMsg && ['openTabs', 'knBatchTab', 'focusMe'].includes(d.dhExtMsg.type)) {
      try { chrome.runtime.sendMessage(d.dhExtMsg).catch(() => {}); } catch (err) { /* extension reloaded */ }
    }
    if (d.dhExtLoad && d.dhExtLoad.id) {
      const {id, kind} = d.dhExtLoad, path = strip(d.dhExtLoad.path);
      let ok = false, error = '';
      if (okPath(path)) {
        try { await (kind === 'css' ? addCss : addScript)(path, d.dhExtLoad.query || ''); ok = true; } catch (err) { error = err.message; }
      } else error = 'bad path';
      window.postMessage({dhExtLoaded: {id, ok, error}}, location.origin);
    }
    if (d.dhExtFile && d.dhExtFile.id) {
      const {id} = d.dhExtFile, path = strip(d.dhExtFile.path);
      let text = null, error = '';
      if (okPath(path)) {
        try { const r = await fetch(BASE + path); if (!r.ok) throw new Error(r.status); text = await r.text(); } catch (err) { error = String(err && err.message || err); }
      } else error = 'bad path';
      window.postMessage({dhExtFileText: {id, text, error}}, location.origin);
    }
    // the helper's store is ready: hand over what older versions kept in the extension (once)
    if (d.dhShimReady) migrate();
  });
  // toolbar button → open খানা নিরীক্ষা on this page
  chrome.runtime.onMessage.addListener(msg => {
    if (msg && msg.type === 'dhShowAudit') window.postMessage({dhShowAudit: true}, location.origin);
  });

  // ── start the helper (the extension's own copy) ──
  let tries = 0;
  const start = () => {
    const s = document.createElement('script');
    s.dataset.auto = '1';
    s.dataset.ext = '1';
    s.charset = 'utf-8';
    s.src = BASE + 'web/loader.js?v=' + encodeURIComponent(chrome.runtime.getManifest().version);
    s.onerror = () => { s.remove(); if (++tries < 3) setTimeout(start, 800 * tries); };
    (document.head || H).appendChild(s);
  };
  start();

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
