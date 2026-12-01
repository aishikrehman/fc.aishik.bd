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
  if (window.__dhWeb) { window.__dhWeb.toast('DSS Helper আগেই চালু আছে।'); return; }
  const me = document.currentScript && document.currentScript.src;
  const BASE = window.__DH_BASE = (me ? me.replace(/web\/loader\.js.*$/, '') : 'https://fc.aishik.bd/');
  const V = window.__DH_VER = '5.26';
  const bust = '?v=' + V;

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
  async function reloadAudit() { if (!frame) return ensureAudit(); html = null; frame.srcdoc = await auditHtml(); }
  window.__dhWeb = {ensureAudit, showAudit, reloadAudit, toast};

  (async () => {
    try {
      const early = document.readyState === 'loading';      // userscript at page start
      await load('web/shim.js');
      await load('khana/hook.js');                           // early enough to see the list's very first request
      if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, {once: true}));
      if (auto) await new Promise(r => setTimeout(r, 1200));  // an installed extension shows itself by then: it stays in charge
      if (document.documentElement.dataset.dhHelper === 'ext') return;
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
      b.onclick = () => showAudit();
      document.body.appendChild(b);
      // the helper learns the list (and the login headers) from the table's next request: ask the table once more
      if (!early) setTimeout(() => { const s = [...document.querySelectorAll('button')].find(x => /অনুসন্ধান/.test(x.textContent)); if (s) s.click(); }, 600);
      if (!auto) toast('✔ DSS Helper চালু হয়েছে');
    } catch (e) {
      if (document.body) toast('DSS Helper চালু করা যায়নি: ' + e.message);
    }
  })();
})();
