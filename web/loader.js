// fc.aishik.bd loader — tapped as a bookmark on a logged-in fc.bhata.gov.bd page, or started on every page load by
// the userscript (web/dss-helper.user.js, window.__DH_AUTO) so the helper is always on.
// Loads the helper's own files (the same ones the Chrome extension uses) into this page. Everything runs in this
// browser with your own fc.bhata.gov.bd login; nothing is sent to fc.aishik.bd — it only serves these files.
(() => {
  if (!/(^|\.)fc\.bhata\.gov\.bd$/.test(location.hostname)) {
    alert('DSS Helper: আগে fc.bhata.gov.bd খুলে লগইন করুন, তারপর এই বুকমার্কটি চাপুন।');
    return;
  }
  const auto = !!(window.__DH_AUTO || (document.currentScript && document.currentScript.dataset.auto));
  if (!auto && document.documentElement.dataset.dhHelper === 'ext') { alert('DSS Helper এক্সটেনশন এই ব্রাউজারে আগেই চালু আছে — বুকমার্ক লাগবে না।'); return; }
  if (window.__dhWeb) { if (!auto && document.body) window.__dhWeb.toast('DSS Helper আগেই চালু আছে।'); return; }
  const me = document.currentScript && document.currentScript.src;
  const BASE = window.__DH_BASE = (me ? me.replace(/web\/loader\.js.*$/, '') : 'https://fc.aishik.bd/');
  let V = window.__DH_VER = '5.27';
  // every file of one version: web/version.json (changed by every publish, never cached) names it, so a new version
  // runs on the very next page load everywhere — extension, bookmark, userscript and the FC Browser app
  let bust = '?v=' + V + '.' + Math.floor(Date.now() / 600000);

  const toast = t => {
    const d = document.createElement('div');
    d.textContent = t;
    d.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147483647;background:#14365f;color:#fff;padding:9px 16px;border-radius:10px;font:15px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25)';
    document.body.appendChild(d); setTimeout(() => d.remove(), 3500);
  };
  const load = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = BASE + src + bust; s.onload = res; s.onerror = () => rej(new Error(src)); document.documentElement.appendChild(s); });
  const css = href => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = BASE + href + bust; document.head.appendChild(l); };

  // ───────── the খানা নিরীক্ষা page, in a frame over the list (the extension opens it as its own tab) ─────────
  let frame = null, wrap = null, html = null;
  async function auditHtml() {
    if (html) return html;
    const t = await (await fetch(BASE + 'khana/audit.html' + bust)).text();
    html = t
      .replace(/<head>/i, `<head><base href="${BASE}khana/"><script>window.__DH_BASE=${JSON.stringify(BASE)};<\/script><script src="${BASE}web/shim.js${bust}"><\/script>`)
      .replace(/(<script src="[^"]+)(")/g, `$1${bust}$2`);
    return html;
  }
  async function ensureAudit() {
    if (frame) return frame;
    wrap = document.createElement('div');
    wrap.id = 'dh-web-audit';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#fff;display:none;flex-direction:column';
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;align-items:center;gap:10px;padding:6px 12px;background:#14365f;color:#fff;font:15px system-ui,sans-serif';
    bar.innerHTML = '<b style="flex:1">খানা নিরীক্ষা</b><button type="button" style="font:inherit;padding:4px 14px;border:0;border-radius:8px;background:#fff;color:#14365f;cursor:pointer">✕ তালিকায় ফিরুন</button>';
    bar.querySelector('button').onclick = () => { wrap.style.display = 'none'; };
    frame = document.createElement('iframe');
    frame.style.cssText = 'flex:1;border:0;width:100%';
    frame.srcdoc = await auditHtml();
    wrap.append(bar, frame);
    document.body.appendChild(wrap);
    return frame;
  }
  async function showAudit(id) {
    await ensureAudit();
    wrap.style.display = 'flex';
    if (id) try { frame.contentWindow.location.hash = encodeURIComponent(id); } catch (e) { /* ignore */ }
  }
  // খানা নিরীক্ষা in its OWN TAB (like the extension always did). The tab starts as about:blank from this page, so it
  // shares this page's store (IndexedDB) and stays in step; it only shows — the hidden frame above does the reading.
  // Opened straight from a click (browsers block tabs opened later); if a tab cannot be opened (blocked, or the
  // FC Browser app), খানা নিরীক্ষা shows over the page instead.
  let tab = null;
  function openAudit(id, viaClick) {
    if (window.FCApp) return showAudit(id);
    if (tab && !tab.closed) {
      try { if (id) tab.postMessage({dhSelect: id}, location.origin); tab.focus(); } catch (e) { /* ignore */ }
      return;
    }
    let w = null;
    try { w = window.open('', 'dh-khana-nirikkha'); } catch (e) { w = null; }
    if (!w) return showAudit(id);
    tab = w;
    // the named tab may already hold খানা নিরীক্ষা (opened earlier from this page): then only select
    try { if (w.__dhAuditTab) { if (id) w.postMessage({dhSelect: id}, location.origin); w.focus(); return; } } catch (e) { /* other origin: rewrite */ }
    auditHtml().then(h => {
      const head = `<script>window.__dhAuditTab=1;window.__dhViewer=1;window.__DH_WANT=${JSON.stringify(id || '')};</script>`;
      try { w.document.open(); w.document.write(h.replace(/<head>/i, '<head>' + head)); w.document.close(); w.focus(); } catch (e) { tab = null; showAudit(id); }
    });
    if (!viaClick) { /* opened from a message: some browsers block it — the overlay above is the fallback */ }
  }
  async function reloadAudit() { if (!frame) return ensureAudit(); html = null; frame.srcdoc = await auditHtml(); }
  // ───────── bottom bar (touch screens and the FC Browser app) ─────────
  // হোম (the application list), খানা নিরীক্ষা, প্রিন্ট, রিফ্রেশ, and text size — big targets, labelled for screen readers
  function appBar() {
    if (document.getElementById('dh-appbar')) return;
    const Z = 'dh_zoom';
    let zoom = +(localStorage.getItem(Z) || 1);
    const setZoom = v => { zoom = Math.min(1.6, Math.max(0.8, Math.round(v * 10) / 10)); document.body.style.zoom = zoom; try { localStorage.setItem(Z, zoom); } catch (e) { /* ignore */ } };
    if (zoom !== 1) setZoom(zoom);
    const go = path => {
      const vm = document.querySelector('#app') && document.querySelector('#app').__vue__;
      if (vm && vm.$router) vm.$router.push(path).catch(() => {}); else location.href = path;   // inside the site: no reload
    };
    const items = [
      ['home', '🏠', 'হোম', () => go('/online-application-family-card/applied')],
      ['audit', '🧾', 'নিরীক্ষা', () => openAudit(null, true)],
      ['print', '🖨', 'প্রিন্ট', () => { const p = document.getElementById('dh-print-rem'); if (p) p.click(); else toast('প্রিন্ট আবেদনের তালিকার পাতা থেকে'); }],
      ['reload', '🔄', 'রিফ্রেশ', () => location.reload()],
      ['small', 'অ−', 'ছোট লেখা', () => setZoom(zoom - 0.1)],
      ['big', 'অ+', 'বড় লেখা', () => setZoom(zoom + 0.1)],
    ];
    const bar = document.createElement('nav');
    bar.id = 'dh-appbar';
    bar.setAttribute('aria-label', 'DSS Helper');
    bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147482000;display:flex;justify-content:space-around;background:#14365f;padding:4px 4px calc(4px + env(safe-area-inset-bottom));box-shadow:0 -2px 12px rgba(0,0,0,.25);zoom:1';
    items.forEach(([k, ic, label, fn]) => {
      const x = document.createElement('button');
      x.type = 'button'; x.dataset.k = k; x.setAttribute('aria-label', label); x.title = label;
      x.innerHTML = '<span aria-hidden="true" style="font-size:20px;line-height:1">' + ic + '</span><span style="font-size:11px">' + label + '</span>';
      x.style.cssText = 'flex:1;min-width:48px;min-height:48px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border:0;background:transparent;color:#fff;font-family:system-ui,sans-serif;cursor:pointer;border-radius:10px';
      x.onclick = fn;
      bar.appendChild(x);
    });
    document.body.appendChild(bar);
    document.body.style.paddingBottom = '64px';                // nothing hides behind the bar
  }
  window.__dhWeb = {ensureAudit, showAudit, openAudit, reloadAudit, toast};
  // the extension's toolbar button
  window.addEventListener('message', e => { if (e.source === window && e.data && e.data.dhShowAudit) openAudit(); });

  (async () => {
    try {
      if (/^https?:/.test(BASE)) {
        try { const v = await (await fetch(BASE + 'web/version.json?t=' + Date.now(), {cache: 'no-store'})).json(); if (v && v.v) { V = window.__DH_VER = String(v.v); bust = '?v=' + encodeURIComponent(V); } } catch (e) { /* keep the time-based one */ }
      }
      const listSeen = () => performance.getEntriesByType('resource').some(e => /\/family-card\/applications\/[a-z-]+\?/.test(e.name));
      await load('web/shim.js');
      const missed = listSeen();                              // the table asked for its rows before the helper was here
      await load('khana/hook.js');
      if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, {once: true}));
      if (document.documentElement.dataset.dhHelper === 'ext') return;   // an old (pre-5.27) extension copy is running
      if (!auto) toast('DSS Helper চালু হচ্ছে…');
      css('styles.css');
      await load('newtab.js');
      await load('content.js');
      await load('khana/sync.js');                         // notes and check summaries follow your fc.bhata account to every device
      ensureAudit();
      // On a phone/tab a reload switches the helper off (Chrome there runs no add-ons), so avoid accidental reloads:
      // no pull-down-to-refresh, and a warning before leaving while a check is still running
      document.documentElement.style.overscrollBehaviorY = 'contain';
      document.body.style.overscrollBehaviorY = 'contain';
      window.addEventListener('beforeunload', e => {
        const b = document.getElementById('dh-batch');
        if (b && /চেক হচ্ছে/.test(b.textContent)) { e.preventDefault(); e.returnValue = ''; }
      });
      // a button to open খানা নিরীক্ষা (the extension has its toolbar icon for this)
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = '🧾 খানা নিরীক্ষা';
      b.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147482000;padding:8px 14px;border:0;border-radius:20px;background:#14365f;color:#fff;font:14px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25);cursor:pointer';
      b.onclick = () => openAudit(null, true);
      // phone / tab / FC Browser: a bottom bar with big buttons instead of the small floating one
      if (window.FCApp || matchMedia('(pointer: coarse)').matches) appBar(); else document.body.appendChild(b);
      // the helper learns the list (and the login headers) from the table's next request: ask the table once more
      if (!auto || missed) setTimeout(() => { const s = [...document.querySelectorAll('button')].find(x => /অনুসন্ধান/.test(x.textContent)); if (s) s.click(); }, 600);
      if (!auto) toast('✔ DSS Helper চালু হয়েছে');
    } catch (e) {
      if (document.body) toast('DSS Helper চালু করা যায়নি: ' + e.message);
    }
  })();
})();
