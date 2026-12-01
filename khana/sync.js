// Sync between devices (PC, tab, phone): 📝 notes and each application's check summary (kn_index) follow the
// fc.bhata.gov.bd account. No password: the key is made on the device from the logged-in account's own details
// (number, username, mobile, MFS number). Everything is compressed and locked (AES-GCM) here before it leaves;
// the sync server (sync/worker.js) only keeps the locked blob and never sees the key or the fc.bhata login.
(() => {
  if (window.top !== window || window.__dhSync) return;
  window.__dhSync = true;
  const SYNC = 'https://dss-helper-sync.aishikrehman9888.workers.dev/v1/';
  const store = chrome.storage.local;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const pipe = async (u8, T) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(T)).arrayBuffer());

  // ── who is logged in (the site keeps it in its own storage) ──
  function account() {
    try {
      const u = (JSON.parse(localStorage.getItem('vuex') || '{}') || {}).familyCardUserData;
      if (!u || !u.id || !u.username) return null;
      return `dss-helper-sync|${u.id}|${u.username}|${u.mobile || ''}|${u.mfs_number || ''}`;
    } catch (e) { return null; }
  }
  let cur = null;   // {material, doc, key}
  async function keys() {
    const m = account();
    if (!m) return null;
    if (cur && cur.material === m) return cur;
    const doc = hex(await crypto.subtle.digest('SHA-256', enc.encode('doc|' + m)));
    const raw = await crypto.subtle.digest('SHA-256', enc.encode('key|' + m));
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    return (cur = {material: m, doc, key});
  }
  async function lock(obj, key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const z = await pipe(enc.encode(JSON.stringify(obj)), new CompressionStream('gzip'));
    const c = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, z));
    return 'v1.' + b64(iv) + '.' + b64(c);
  }
  async function unlock(text, key) {
    const [v, iv, c] = text.split('.');
    if (v !== 'v1') throw new Error('unknown format');
    const z = new Uint8Array(await crypto.subtle.decrypt({name: 'AES-GCM', iv: unb64(iv)}, key, unb64(c)));
    return JSON.parse(dec.decode(await pipe(z, new DecompressionStream('gzip'))));
  }

  // ── merging: for every application the newest wins (a deletion counts, with its time) ──
  const stampOf = x => (x && (x.at || 0)) || 0;
  function mergeMap(a, b, ta, tb) {
    const out = {}, tomb = {...ta};
    Object.entries(tb || {}).forEach(([k, t]) => { if (!(tomb[k] >= t)) tomb[k] = t; });
    new Set([...Object.keys(a || {}), ...Object.keys(b || {})]).forEach(k => {
      const x = (a || {})[k], y = (b || {})[k];
      const best = !x ? y : !y ? x : (stampOf(y) > stampOf(x) ? y : x);
      if (best && !(tomb[k] >= stampOf(best))) out[k] = best;
    });
    Object.keys(tomb).forEach(k => { if (out[k] && stampOf(out[k]) > tomb[k]) delete tomb[k]; });
    return {map: out, tomb};
  }
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);

  // ── deletions made on this device are remembered (kn_sync_tomb) so they reach the other devices too ──
  let applying = false;
  store.get('kn_sync_tomb').then(() => {});
  chrome.storage.onChanged.addListener(async (ch, area) => {
    if (area !== 'local' || applying) return;
    const parts = [['kn_notes', 'notes'], ['kn_index', 'index'], ['kn_done', 'done'], ['kn_tags', 'tags']].filter(([k]) => ch[k]);
    if (!parts.length) return;
    const {kn_sync_tomb: T = {notes: {}, index: {}, done: {}, tags: {}}} = await store.get('kn_sync_tomb');
    let changed = false;
    const now = Date.now();
    parts.forEach(([k, name]) => {
      const o = ch[k].oldValue || {}, n = ch[k].newValue || {};
      Object.keys(o).forEach(id => { if (!(id in n)) { (T[name] = T[name] || {})[id] = now; changed = true; } });
    });
    if (changed) await store.set({kn_sync_tomb: T});
    soon(parts.some(([k]) => k !== 'kn_index') ? 1500 : 60000);   // notes/marks quickly; check summaries at most once a minute (free-tier write limits)
  });

  // ── one round: fetch, merge, keep locally what is newer, send back what the server lacks ──
  let running = false, again = false, timer = null, lastPut = '', fails = 0, retry = null;
  const soon = ms => { clearTimeout(timer); timer = setTimeout(run, ms); };
  async function run() {
    clearTimeout(retry);
    if (running) { again = true; return; }
    running = true;
    try {
      const K = await keys();
      if (!K) return;
      const r = await fetch(SYNC + K.doc, {cache: 'no-store'});
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const remote = r.status === 204 ? {notes: {}, index: {}, done: {}, tags: {}, tomb: {notes: {}, index: {}, done: {}, tags: {}}} : await unlock(await r.text(), K.key);
      const L = await store.get(['kn_notes', 'kn_index', 'kn_done', 'kn_tags', 'kn_sync_tomb']);
      const lt = {notes: {}, index: {}, done: {}, tags: {}, ...(L.kn_sync_tomb || {})}, rt = {notes: {}, index: {}, done: {}, tags: {}, ...(remote.tomb || {})};
      const N = mergeMap(L.kn_notes, remote.notes, lt.notes, rt.notes);
      const I = mergeMap(L.kn_index, remote.index, lt.index, rt.index);
      const Dn = mergeMap(L.kn_done, remote.done, lt.done, rt.done);
      const Tg = mergeMap(L.kn_tags, remote.tags, lt.tags, rt.tags);
      const tomb = {notes: N.tomb, index: I.tomb, done: Dn.tomb, tags: Tg.tomb};
      const set = {};
      if (!same(N.map, L.kn_notes || {})) set.kn_notes = N.map;
      if (!same(I.map, L.kn_index || {})) set.kn_index = I.map;
      if (!same(Dn.map, L.kn_done || {})) set.kn_done = Dn.map;
      if (!same(Tg.map, L.kn_tags || {})) set.kn_tags = Tg.map;
      if (!same(tomb, lt)) set.kn_sync_tomb = tomb;
      if (Object.keys(set).length) { applying = true; try { await store.set(set); } finally { setTimeout(() => { applying = false; }, 50); } }
      const merged = {notes: N.map, index: I.map, done: Dn.map, tags: Tg.map, tomb};
      const sig = JSON.stringify(merged);
      if (sig !== lastPut && !same(merged, {notes: remote.notes || {}, index: remote.index || {}, done: remote.done || {}, tags: remote.tags || {}, tomb: rt})) {
        const p = await fetch(SYNC + K.doc, {method: 'PUT', body: await lock(merged, K.key), headers: {'Content-Type': 'text/plain'}});
        if (!p.ok) throw new Error('HTTP ' + p.status);
      }
      lastPut = sig;
      document.documentElement.dataset.dhSync = 'ok';
      fails = 0;
    } catch (e) {
      document.documentElement.dataset.dhSync = 'error';
      // a passing network or server hiccup: try again in 10 s, 30 s, then 2 min; only a lasting problem is reported
      fails++;
      if (fails >= 3) console.warn('DSS helper sync:', e && e.message || e);
      retry = setTimeout(run, [10000, 30000, 120000][Math.min(fails - 1, 2)]);
    } finally {
      running = false;
      if (again) { again = false; soon(1000); }
    }
  }
  setTimeout(run, 2500);
  setInterval(run, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(500); });
})();
