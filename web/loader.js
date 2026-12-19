// DSS Helper loader — started by the extension (launch.js) at the start of every fc.bhata.gov.bd page.
// Runs in the page itself (it needs the site's Vue app and your own login) and adds the helper's other files, through
// launch.js, from inside the extension. Nothing is downloaded from anywhere else; application data stays between this
// browser and the government server.
(() => {
  // only the page itself — never inside a frame (খানা নিরীক্ষা's own frame, print frames, …)
  if (window.top !== window) return;
  const auto = !!(window.__DH_AUTO || (document.currentScript && document.currentScript.dataset.auto) ||
    (document.documentElement && document.documentElement.dataset.dhAuto));   // userscript: Firefox/Violentmonkey may run it sandboxed
  if (!/(^|\.)fc\.bhata\.gov\.bd$/.test(location.hostname)) {
    if (!auto) alert('DSS Helper: আগে fc.bhata.gov.bd খুলে লগইন করুন, তারপর এই বুকমার্কটি চাপুন।');
    return;
  }
  // ── 🖥 desktop layout on a phone/tab: the site lays itself out for a 1280-px-wide screen (pinch to zoom) ──
  const desktop = (() => { try { return localStorage.getItem('dh_desktop') === '1'; } catch (e) { return false; } })();
  const setViewport = on => {
    let m = document.querySelector('meta[name="viewport"]');
    if (!m) { m = document.createElement('meta'); m.name = 'viewport'; (document.head || document.documentElement).appendChild(m); }
    m.content = on ? 'width=1280, initial-scale=' + Math.min(1, (screen.width || 400) / 1280).toFixed(3) + ', user-scalable=yes' : 'width=device-width, initial-scale=1';
  };
  if (desktop) { setViewport(true); document.addEventListener('DOMContentLoaded', () => setViewport(true), {once: true}); }
  // ── OTP from SMS: the OTP box is marked as one, so the phone's keyboard offers the code from the SMS; in the
  //    FC Browser app the app reads that one SMS (after you allow it) and fills the box ──
  const OTP_RE = /otp|ওটিপি|one.?time|verification.?code|যাচাই\s*কোড|ভেরিফিকেশন/i;
  const fillOtp = (el, code) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(el, code); el.dispatchEvent(new Event('input', {bubbles: true})); el.dispatchEvent(new Event('change', {bubbles: true}));
  };
  const otpBoxes = () => [...document.querySelectorAll('input')].filter(i => {
    if (i.type === 'password' || i.type === 'hidden' || i.disabled) return false;
    const lab = [i.name, i.id, i.placeholder, i.getAttribute('aria-label'), i.labels && [...i.labels].map(l => l.textContent).join(' '),
      i.closest('.v-input') && i.closest('.v-input').textContent].join(' ');
    return OTP_RE.test(lab);
  });
  let otpAsked = 0;
  const watchOtp = () => {
    const boxes = otpBoxes();
    boxes.forEach(i => { if (!i.dataset.dhOtp) { i.dataset.dhOtp = '1'; i.autocomplete = 'one-time-code'; i.inputMode = 'numeric'; } });
    if (boxes.length && window.FCApp && window.FCApp.waitOtp && Date.now() - otpAsked > 60000) { otpAsked = Date.now(); try { window.FCApp.waitOtp(); } catch (e) { /* older app */ } }
  };
  window.__dhFillOtp = code => { const b = otpBoxes(); if (b.length === 1) fillOtp(b[0], code); else if (b.length > 1) String(code).split('').forEach((d, k) => b[k] && fillOtp(b[k], d)); };
  if (!window.__dhOtpWatch) { window.__dhOtpWatch = 1; new MutationObserver(() => { clearTimeout(watchOtp.t); watchOtp.t = setTimeout(watchOtp, 300); }).observe(document.documentElement, {childList: true, subtree: true}); }
  if (window.__dhWeb) return;                               // already running on this page
  const H0 = document.documentElement;
  H0.dataset.dhLoaded = '1';
  const me = document.currentScript && document.currentScript.src;
  const BASE = window.__DH_BASE = (me ? me.replace(/web\/loader\.js.*$/, '') : (H0.dataset.dhExtBase || ''));
  // the extension's version (launch.js passes it): every file of one version, fresh after each extension update
  let V = window.__DH_VER = ((me || '').match(/[?&]v=([^&#]+)/) || [])[1] || '6.0';
  const bust = '?v=' + V;
  // Running from the extension: its launcher (launch.js) adds each file from the extension's own side, where the
  // site's security rule cannot block it. Without it (an old launcher), the page adds the files itself.
  const viaExt = !!H0.dataset.dhExt && !!H0.dataset.dhExtBase && BASE === H0.dataset.dhExtBase;
  let seq = 0;
  const ask = (key, reply, data, ms) => new Promise((res, rej) => {
    const id = 'dh' + Date.now().toString(36) + (++seq);
    const t = setTimeout(() => { removeEventListener('message', h); rej(new Error('timeout ' + (data.path || ''))); }, ms);
    const h = e => {
      const r = e.source === window && e.data && e.data[reply];
      if (!r || r.id !== id) return;
      removeEventListener('message', h); clearTimeout(t);
      res(r);
    };
    addEventListener('message', h);
    window.postMessage({[key]: {...data, id}}, location.origin);
  });
  // fetch that gives up instead of waiting for ever
  const fetchT = async (url, ms) => {
    const ac = 'AbortController' in window ? new AbortController() : null;
    const t = ac && setTimeout(() => ac.abort(), ms);
    try {
      const r = await fetch(url, ac ? {signal: ac.signal} : {});
      if (!r.ok) throw new Error(r.status + ' ' + url.replace(/\?.*$/, ''));
      return r;
    } finally { if (t) clearTimeout(t); }
  };
  const getText = async path => {
    if (viaExt) {
      try { const r = await ask('dhExtFile', 'dhExtFileText', {path}, 15000); if (r.text != null) return r.text; } catch (e) { /* the page tries itself */ }
    }
    return (await fetchT(BASE + path + bust, 15000)).text();
  };
  const onBody = fn => { if (document.body) fn(); else document.addEventListener('DOMContentLoaded', fn, {once: true}); };
  const toast = t => onBody(() => {
    const d = document.createElement('div');
    d.textContent = t;
    d.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147483647;background:#14365f;color:#fff;padding:9px 16px;border-radius:10px;font:15px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25)';
    document.body.appendChild(d); setTimeout(() => d.remove(), 3500);
  });
  const loadHere = (url, ms) => new Promise((res, rej) => {
    const s = document.createElement('script');
    let over = false;
    const t = setTimeout(() => { over = true; s.remove(); rej(new Error('timeout')); }, ms);
    s.charset = 'utf-8';
    s.src = url;
    s.onload = () => { if (!over) { clearTimeout(t); res(); } };
    s.onerror = () => { if (!over) { clearTimeout(t); s.remove(); rej(new Error('load')); } };
    document.documentElement.appendChild(s);
  });
  // one script, in order; a failed one is tried once more
  const load = async src => {
    for (let k = 0; k < 2; k++) {
      if (viaExt) {
        try { const r = await ask('dhExtLoad', 'dhExtLoaded', {path: src, query: bust, kind: 'js'}, 15000); if (r.ok) return; } catch (e) { /* below */ }
      }
      try { return await loadHere(BASE + src + bust, 15000); } catch (e) { /* once more */ }
    }
    throw new Error(src);
  };
  const css = href => {
    const here = () => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = BASE + href + bust; (document.head || document.documentElement).appendChild(l); };
    if (viaExt) ask('dhExtLoad', 'dhExtLoaded', {path: href, query: bust, kind: 'css'}, 15000).then(r => { if (!r.ok) here(); }, here);
    else here();
  };

  // ───────── the খানা নিরীক্ষা page, in a frame over the list (the extension opens it as its own tab) ─────────
  let frame = null, wrap = null, html = null;
  async function auditHtml() {
    if (html) return html;
    const t = await getText('khana/audit.html');
    html = t
      .replace(/<head>/i, `<head><base href="${BASE}khana/"><script>window.__DH_BASE=${JSON.stringify(BASE)};<\/script><script src="${BASE}web/shim.js${bust}"><\/script>`)
      .replace(/(<script src="[^"?]+)(")/g, `$1${bust}$2`)
      .replace(/(<link rel="stylesheet" href="[^"?]+)(")/g, `$1${bust}$2`);   // its stylesheet too: a new version shows at once
    return html;
  }
  let building = null;                                    // two quick calls must not build two frames
  function ensureAudit() {
    if (frame) return Promise.resolve(frame);
    if (!building) building = buildAudit().catch(e => { building = null; frame = null; if (wrap) wrap.remove(); wrap = null; throw e; });
    return building;
  }
  async function buildAudit() {
    wrap = document.createElement('div');
    wrap.id = 'dh-web-audit';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#fff;display:none;flex-direction:column';
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;align-items:center;gap:10px;padding:6px 12px;background:#14365f;color:#fff;font:15px system-ui,sans-serif';
    bar.innerHTML = '<b style="flex:1">খানা নিরীক্ষা</b><button type="button" style="font:inherit;padding:4px 14px;border:0;border-radius:8px;background:#fff;color:#14365f;cursor:pointer">✕ তালিকায় ফিরুন</button>';
    bar.querySelector('button').onclick = () => { wrap.style.display = 'none'; };
    const f = document.createElement('iframe');
    f.style.cssText = 'flex:1;border:0;width:100%';
    f.srcdoc = await auditHtml();
    wrap.append(bar, f);
    document.body.appendChild(wrap);
    return (frame = f);
  }
  async function showAudit(id) {
    try { await ensureAudit(); } catch (e) { toast('খানা নিরীক্ষা খোলা যায়নি — ইন্টারনেট দেখে আবার চাপুন।'); return; }
    wrap.style.display = 'flex';
    if (id) try { frame.contentWindow.location.hash = encodeURIComponent(id); } catch (e) { /* ignore */ }
  }
  // খানা নিরীক্ষা in its OWN TAB, at a real address (fc.bhata.gov.bd/khana-nirikkha#<আবেদন আইডি>) — as many tabs as you
  // like. The page there is the site's own (same login, same store), and the helper puts খানা নিরীক্ষা in it: by itself
  // where the helper starts on every page (extension, userscript — so a reload keeps it), else this page writes it in
  // (bookmark). It only shows; the hidden frame above does the reading. The FC Browser app shows it over the page.
  const AUDIT_PATH = '/khana-nirikkha';
  const auditDoc = async want => (await auditHtml()).replace(/<head>/i,
    `<head><script>window.__dhAuditTab=1;window.__dhViewer=1;window.__DH_WANT=${JSON.stringify(want || '')};</script>`);
  let tab = null;                                          // the newest খানা নিরীক্ষা tab: a 🧾 চেক click shows its result there
  function openAudit(id, viaClick) {
    if (window.FCApp) return showAudit(id);
    if (id && tab && !tab.closed) {
      try { tab.postMessage({dhSelect: id}, location.origin); tab.focus(); return; } catch (e) { /* gone: a new one */ }
    }
    let w = null;
    try { w = window.open(AUDIT_PATH + (id ? '#' + encodeURIComponent(id) : ''), '_blank'); } catch (e) { w = null; }
    if (!w) return showAudit(id);
    tab = w;
    if (document.documentElement.dataset.dhExt) return;   // the extension starts the helper there: it builds the page itself
    // otherwise: once the site's page has loaded there, write খানা নিরীক্ষা in (unless the helper already did)
    const t0 = Date.now();
    const iv = setInterval(async () => {
      let ready = false;
      try { if (w.closed || w.__dhAuditTab) return clearInterval(iv); ready = w.location.pathname === AUDIT_PATH && w.document.readyState === 'complete'; } catch (e) { return clearInterval(iv); }
      if (!ready || Date.now() - t0 < 2500) { if (Date.now() - t0 > 30000) clearInterval(iv); return; }
      clearInterval(iv);
      try { w.__dhAuditTab = 1; const d = await auditDoc(id); w.document.open(); w.document.write(d); w.document.close(); w.focus(); }
      catch (e) { tab = null; showAudit(id); }
    }, 300);
    if (!viaClick) { /* opened from a message: some browsers block it — the overlay above is the fallback */ }
  }
  async function reloadAudit() { if (!frame) return ensureAudit(); html = null; try { frame.srcdoc = await auditHtml(); } catch (e) { /* keep the old one */ } }
  // ───────── phones / tabs: the site's lists stay TABLES ─────────
  // On a narrow screen the site turns each list into cards (no header, no columns), and then the helper's চেক column,
  // filters and marks have nowhere to go. The table is kept a table (it scrolls sideways), so everything matches the PC.
  function keepTables() {
    const root = document.querySelector('#app') && document.querySelector('#app').__vue__;
    if (!root) return;
    const seen = new Set();
    (function walk(v) {
      if (!v || seen.has(v)) return;
      seen.add(v);
      if (v._props && 'mobileBreakpoint' in v._props && String(v._props.mobileBreakpoint) !== '0') {
        try { v._props.mobileBreakpoint = 0; } catch (e) { /* ignore */ }
      }
      (v.$children || []).forEach(walk);
    })(root);
  }

  // ───────── bottom bar (touch screens and the FC Browser app) ─────────
  // Only what is needed where it is needed: হোম, খানা নিরীক্ষা, প্রিন্ট (on a list page), and "আরও" for the rest.
  // Icons are the site's own (Material Design Icons), labels are in Bangla and read out by screen readers.
  function appBar() {
    if (document.getElementById('dh-appbar')) return;
    const Z = 'dh_zoom';
    let zoom = (() => { try { return +(localStorage.getItem(Z) || 1) || 1; } catch (e) { return 1; } })();
    const setZoom = v => { zoom = Math.min(1.6, Math.max(0.8, Math.round(v * 10) / 10)); document.body.style.zoom = zoom; try { localStorage.setItem(Z, zoom); } catch (e) { /* ignore */ } };
    if (zoom !== 1) setZoom(zoom);
    const go = path => {
      const vm = document.querySelector('#app') && document.querySelector('#app').__vue__;
      if (vm && vm.$router) vm.$router.push(path).catch(() => {}); else location.href = path;   // inside the site: no reload
    };
    const setDesktop = on => { try { localStorage.setItem('dh_desktop', on ? '1' : '0'); } catch (e) { /* ignore */ } location.reload(); };
    const css = document.createElement('style');
    css.textContent = `
#dh-appbar{position:fixed;left:0;top:0;width:100vw;z-index:2147483600;display:flex;transform-origin:0 0;background:#14365f;padding:2px 4px calc(2px + env(safe-area-inset-bottom));box-shadow:0 -2px 12px rgba(0,0,0,.25)}
#dh-appbar button,#dh-more button{flex:1;min-height:52px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;border:0;background:transparent;color:#fff;font:12px/1.2 system-ui,"Noto Sans Bengali",sans-serif;cursor:pointer;border-radius:10px}
#dh-appbar button:active,#dh-more button:active{background:rgba(255,255,255,.14)}
#dh-appbar .mdi,#dh-more .mdi{font-size:24px;line-height:24px}
#dh-appbar button[hidden]{display:none}
#dh-more{position:absolute;left:8px;right:8px;bottom:calc(100% + 6px);z-index:1;display:none;grid-template-columns:repeat(4,1fr);gap:4px;background:#1d4775;border-radius:14px;padding:6px;box-shadow:0 8px 28px rgba(0,0,0,.35)}
#dh-more.open{display:grid}
#dh-web-audit{bottom:calc(58px + env(safe-area-inset-bottom)) !important}`;
    document.head.appendChild(css);
    const btn = (k, icon, label, fn) => {
      const x = document.createElement('button');
      x.type = 'button'; x.dataset.k = k; x.setAttribute('aria-label', label); x.title = label;
      x.innerHTML = `<i class="mdi ${icon}" aria-hidden="true"></i><span>${label}</span>`;
      x.onclick = fn;
      return x;
    };
    const more = document.createElement('div');
    more.id = 'dh-more';
    more.setAttribute('role', 'menu');
    more.append(
      btn('reload', 'mdi-refresh', 'রিফ্রেশ', () => location.reload()),
      btn('small', 'mdi-format-font-size-decrease', 'লেখা ছোট', () => setZoom(zoom - 0.1)),
      btn('big', 'mdi-format-font-size-increase', 'লেখা বড়', () => setZoom(zoom + 0.1)),
      desktop ? btn('mobile', 'mdi-cellphone', 'মোবাইল ভিউ', () => setDesktop(false)) : btn('desktop', 'mdi-monitor', 'ডেস্কটপ ভিউ', () => setDesktop(true)));
    const bar = document.createElement('nav');
    bar.id = 'dh-appbar';
    bar.setAttribute('aria-label', 'DSS Helper');
    const print = btn('print', 'mdi-printer-outline', 'প্রিন্ট', () => { const p = document.getElementById('dh-print-rem'); if (p) p.click(); });
    const moreBtn = btn('more', 'mdi-dots-horizontal', 'আরও', () => { const o = more.classList.toggle('open'); moreBtn.setAttribute('aria-expanded', o); });
    moreBtn.setAttribute('aria-haspopup', 'menu');
    bar.append(
      btn('home', 'mdi-home-outline', 'হোম', () => go('/online-application-family-card/applied')),
      btn('audit', 'mdi-clipboard-check-outline', 'নিরীক্ষা', () => openAudit(null, true)),
      print, moreBtn);
    document.addEventListener('click', e => { if (!more.contains(e.target) && !moreBtn.contains(e.target)) more.classList.remove('open'); }, true);
    bar.appendChild(more);
    document.documentElement.appendChild(bar);          // outside <body>: the text-size zoom does not shrink or grow it
    // always glued to the bottom edge of the SCREEN at the same size — also when zoomed in (desktop view), scrolled
    // sideways, or with খানা নিরীক্ষা open over the page
    const pin = () => {
      const vv = window.visualViewport, s = vv ? vv.scale : 1;
      const w = vv ? vv.width : innerWidth, h = vv ? vv.height : innerHeight, x = vv ? vv.offsetLeft : 0, y = vv ? vv.offsetTop : 0;
      bar.style.width = (w * s) + 'px';
      bar.style.transform = 'translate(' + x + 'px,' + (y + h - bar.offsetHeight / s) + 'px) scale(' + (1 / s) + ')';
    };
    pin();
    if (window.visualViewport) { visualViewport.addEventListener('resize', pin); visualViewport.addEventListener('scroll', pin); }
    addEventListener('resize', pin); addEventListener('scroll', pin, {passive: true});
    document.body.style.paddingBottom = '64px';                // nothing hides behind the bar
    // প্রিন্ট only where there is a list to print
    const update = () => { print.hidden = !document.getElementById('dh-print-rem'); };
    update();
    new MutationObserver(() => { clearTimeout(update.t); update.t = setTimeout(update, 400); }).observe(document.body, {childList: true, subtree: true});
  }
  window.__dhWeb = {ensureAudit: () => ensureAudit().catch(() => null), showAudit, openAudit, reloadAudit, toast, keepTables, appBar};
  // the extension's toolbar button
  window.addEventListener('message', e => { if (e.source === window && e.data && e.data.dhShowAudit) openAudit(); });

  (async () => {
    try {
      if (location.pathname === AUDIT_PATH) {
        if (window.__dhAuditTab) return;
        window.__dhAuditTab = 1;
        if (document.readyState !== 'complete') await new Promise(r => addEventListener('load', r, {once: true}));
        const d = await auditDoc(decodeURIComponent(location.hash.slice(1)));
        document.open(); document.write(d); document.close();
        return;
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
      await load('khana/mdi.js');                          // the icon font, from inside the extension
      await load('khana/icons.js');                        // emoji pictures → the site's line icons
      await load('khana/sync.js');                         // notes and check summaries follow your fc.bhata account to every device
      ensureAudit().catch(() => { /* built again when খানা নিরীক্ষা is opened */ });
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
      b.type = 'button'; b.id = 'dh-fab'; b.innerHTML = '<i class="mdi mdi-clipboard-check-outline" aria-hidden="true" style="margin-right:6px"></i>খানা নিরীক্ষা';
      b.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147482000;padding:8px 14px;border:0;border-radius:20px;background:#14365f;color:#fff;font:14px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25);cursor:pointer';
      b.onclick = () => openAudit(null, true);
      // phone / tab / FC Browser: a bottom bar with big buttons instead of the small floating one
      if (window.FCApp || matchMedia('(pointer: coarse)').matches) appBar(); else document.body.appendChild(b);
      // phones / tabs: keep the site's lists as tables (also after moving to another list)
      if (window.FCApp || matchMedia('(pointer: coarse)').matches || innerWidth < 700) {
        keepTables();
        new MutationObserver(() => { clearTimeout(keepTables.t); keepTables.t = setTimeout(keepTables, 250); }).observe(document.body, {childList: true, subtree: true});
      }
      // the helper learns the list (and the login headers) from the table's next request: ask the table once more
      if (!auto || missed) setTimeout(() => { const s = [...document.querySelectorAll('button')].find(x => /অনুসন্ধান/.test(x.textContent)); if (s) s.click(); }, 600);
      if (!auto) toast('✔ DSS Helper চালু হয়েছে');
    } catch (e) {
      delete document.documentElement.dataset.dhLoaded;
      console.warn('DSS Helper:', e);
      onBody(() => {
        const d = document.createElement('div');
        d.setAttribute('role', 'alert');
        d.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;max-width:92vw;background:#7a1d1d;color:#fff;padding:10px 14px;border-radius:12px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3);display:flex;gap:10px;align-items:center';
        d.innerHTML = '<span></span><button type="button" style="font:inherit;border:0;border-radius:8px;padding:4px 12px;background:#fff;color:#7a1d1d;cursor:pointer">রিফ্রেশ</button>';
        d.firstChild.textContent = 'DSS Helper চালু করা যায়নি (' + (e && e.message || e) + ') — ইন্টারনেট দেখে রিফ্রেশ করুন।';
        d.lastChild.onclick = () => location.reload();
        document.body.appendChild(d);
      });
    }
  })();
})();
