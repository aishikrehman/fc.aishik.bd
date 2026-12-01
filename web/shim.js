// fc.aishik.bd — the DSS-MIS Helper without the Chrome extension (any browser, phone or tablet).
// The extension's code expects chrome.storage and chrome.runtime; this file gives the same calls inside the
// fc.bhata.gov.bd page itself:
//   • chrome.storage.local → IndexedDB of fc.bhata.gov.bd (stays on this device, in this browser)
//   • chrome.storage.onChanged → told to every frame/tab of fc.bhata.gov.bd (BroadcastChannel)
//   • chrome.runtime.sendMessage → handled here (what bg.js does in the extension); the খানা নিরীক্ষা page runs
//     in a frame over the list instead of its own tab.
(() => {
  if (window.__dhShim) return;
  window.__dhShim = true;
  const BASE = window.__DH_BASE || (window.parent && window.parent.__DH_BASE) || '';
  const isTop = window.top === window;
  const chrome = window.chrome = window.chrome || {};

  // ───────── storage: IndexedDB key → value ─────────
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('dss-helper', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function readAll() {
    const s = (await db()).transaction('kv').objectStore('kv');
    const [keys, vals] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
    const o = {};
    keys.forEach((k, i) => { o[k] = vals[i]; });
    return o;
  }
  async function readSome(keys) {
    const s = (await db()).transaction('kv').objectStore('kv'), o = {};
    await Promise.all(keys.map(async k => { const v = await req(s.get(k)); if (v !== undefined) o[k] = v; }));
    return o;
  }
  const listeners = [];
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('dss-helper-store') : null;
  const fire = ch => listeners.slice().forEach(fn => { try { fn(ch, 'local'); } catch (e) { console.error(e); } });
  if (bc) bc.onmessage = e => fire(e.data);
  const announce = ch => { if (!Object.keys(ch).length) return; fire(ch); if (bc) bc.postMessage(ch); };
  // values are stored as plain data (like chrome.storage: JSON-like copies)
  const plain = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const cb = (p, f) => { if (typeof f === 'function') p.then(f, () => f()); return p; };
  const local = {
    get(keys, f) {
      return cb((async () => {
        if (keys == null) return readAll();
        if (typeof keys === 'string') return readSome([keys]);
        if (Array.isArray(keys)) return readSome(keys);
        const got = await readSome(Object.keys(keys));            // {key: default}
        return {...keys, ...got};
      })(), f);
    },
    set(items, f) {
      return cb((async () => {
        const keys = Object.keys(items), old = await readSome(keys);
        const t = (await db()).transaction('kv', 'readwrite'), s = t.objectStore('kv'), ch = {};
        keys.forEach(k => { const v = plain(items[k]); s.put(v, k); ch[k] = {oldValue: old[k], newValue: v}; });
        await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); });
        announce(ch);
      })(), f);
    },
    remove(keys, f) {
      return cb((async () => {
        keys = [].concat(keys);
        const old = await readSome(keys);
        const t = (await db()).transaction('kv', 'readwrite'), s = t.objectStore('kv'), ch = {};
        keys.forEach(k => { s.delete(k); if (k in old) ch[k] = {oldValue: old[k]}; });
        await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); });
        announce(ch);
      })(), f);
    },
    clear(f) { return cb(readAll().then(all => local.remove(Object.keys(all))), f); },
  };
  chrome.storage = {local, onChanged: {addListener: fn => listeners.push(fn), removeListener: fn => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }}};

  // FC Browser (Android app): window.print() goes to Android's print system
  const app = window.FCApp || (window.parent && window.parent.FCApp);
  if (app && app.print) window.print = () => app.print('<!doctype html>' + document.documentElement.outerHTML);

  // ───────── messages (bg.js) ─────────
  const msgListeners = [];
  // what bg.js does, done in the top page
  async function handle(msg) {
    const D = window.__dhWeb;
    switch (msg && msg.type) {
      case 'knEnsureAudit': D.ensureAudit(); return {ok: true};
      case 'knOpen': {
        let auto = false;
        try { auto = !!((await local.get('kn_settings')).kn_settings || {}).autoOpen; } catch (e) { /* ignore */ }
        if (msg.batch) { D.ensureAudit(); return {ok: true}; }
        D.ensureAudit();
        if (msg.force || msg.fromCheck || auto) D.showAudit(msg.id);
        return {ok: true};
      }
      case 'knReloadAudit': D.reloadAudit(); return {ok: true};
      case 'openTabs': (msg.urls || []).filter(u => /^https:\/\/everify\.bdris\.gov\.bd\//.test(u)).slice(0, 10).forEach(u => window.open(u, '_blank')); return {ok: true};
      case 'knBatchTab': window.open(msg.url, '_blank'); return {ok: true};
      case 'focusMe': case 'closeMe': return {ok: true};
      default: {
        // knVerify / knFetchBlob: in the extension these go to the fc.bhata.gov.bd tabs — here that is this page
        for (const fn of msgListeners.slice()) {
          const r = await new Promise(res => { let done = false; const keep = fn(msg, {tab: {id: 0}}, v => { done = true; res(v); }); if (keep !== true && !done) res(undefined); });
          if (r !== undefined) return r;
        }
        return undefined;
      }
    }
  }
  let rq = 0;
  const waiting = new Map();
  window.addEventListener('message', async e => {
    const d = e.data;
    if (!d || e.origin !== location.origin) return;
    if (isTop && d.dhRt) { const r = await handle(d.dhRt.msg); e.source.postMessage({dhRtReply: {id: d.dhRt.id, r}}, location.origin); }
    if (!isTop && d.dhRtReply && waiting.has(d.dhRtReply.id)) { waiting.get(d.dhRtReply.id)(d.dhRtReply.r); waiting.delete(d.dhRtReply.id); }
  });
  chrome.runtime = {
    id: 'fc-aishik-web',
    lastError: undefined,
    getURL: p => BASE + String(p).replace(/^\//, ''),
    getManifest: () => ({version: 'web ' + (window.__DH_VER || '')}),
    sendMessage(msg, f) {
      const p = isTop ? handle(msg) : new Promise(res => { const id = ++rq; waiting.set(id, res); window.parent.postMessage({dhRt: {id, msg}}, location.origin); setTimeout(() => { if (waiting.has(id)) { waiting.delete(id); res(undefined); } }, 30000); });
      return cb(p, f);
    },
    onMessage: {addListener: fn => msgListeners.push(fn)},
  };
})();
