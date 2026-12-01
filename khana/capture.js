// fc.bhata.gov.bd (helper side): takes the PDF bytes found by hook.js and sends them to the খানা নিরীক্ষা page.
// Also: on a preview opened by 🧾 চেক ("#dh-pdf"), presses the site's own PDF button, waits for the PDF, then closes the tab.
(() => {
  const H = document.documentElement;
  const toast = (html, ms = 6000) => {
    let t = document.getElementById('kn-toast');
    if (!t) {
      t = document.createElement('div'); t.id = 'kn-toast'; t.setAttribute('role', 'status');
      t.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483000;max-width:380px;background:#14365f;color:#fff;padding:10px 14px;border-radius:10px;font:14px "Nirmala UI","Segoe UI",sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25);line-height:1.45';
      document.body.appendChild(t);
    }
    t.innerHTML = html; t.hidden = false;
    clearTimeout(t._h); if (ms) t._h = setTimeout(() => { t.hidden = true; }, ms);
    return t;
  };
  const bytesToB64 = buf => {
    const u = new Uint8Array(buf); let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  };
  // the same PDF can be turned into a blob more than once — send it once
  let lastSig = '', lastAt = 0;
  const sig = buf => { const u = new Uint8Array(buf); let h = u.length; for (let i = 0; i < u.length; i += 997) h = (h * 31 + u[i]) | 0; return String(h); };

  // #dh-pdf: remembered for this tab even if the site's router drops the mark
  // "#dh-pdf" = one চেক (this tab becomes the result page); "#dh-pdfb=<key>" = one of many (background tab, closed after)
  const bm = location.hash.match(/^#dh-pdfb=([^&]+)/);
  try {
    if (location.hash === '#dh-pdf') sessionStorage.setItem('dh_pdf', '1');
    if (bm) sessionStorage.setItem('dh_pdf', 'b:' + decodeURIComponent(bm[1]));
  } catch (e) { /* storage blocked */ }
  const modeVal = () => { try { return sessionStorage.getItem('dh_pdf') || (location.hash === '#dh-pdf' ? '1' : bm ? 'b:' + decodeURIComponent(bm[1]) : ''); } catch (e) { return location.hash === '#dh-pdf' ? '1' : bm ? 'b:' + decodeURIComponent(bm[1]) : ''; } };
  const pdfMode = () => !!modeVal();
  const batchKey = () => { const v = modeVal(); return v.startsWith('b:') ? v.slice(2) : ''; };
  let gotPdf = false;

  window.addEventListener('message', async e => {
    if (e.source !== window || !e.data) return;
    if (e.data.dhPdfError) return;
    if (!e.data.dhPdfBytes) return;
    const buf = e.data.dhPdfBytes, s = sig(buf);
    if (s === lastSig && Date.now() - lastAt < 15000) return;
    lastSig = s; lastAt = Date.now();
    gotPdf = true;
    const item = {key: Date.now() + '-' + Math.random().toString(36).slice(2, 8), b64: bytesToB64(buf), src: e.data.dhPdfSrc, page: location.href.split('#')[0], at: Date.now()};
    try {
      // each PDF in its own slot: many preview tabs finishing at the same moment never overwrite each other
      await chrome.storage.local.set({['kn_in_' + item.key]: item});
      const fromCheck = pdfMode(), bkey = batchKey();
      if (fromCheck) {
        delete H.dataset.dhPdfCapture;
        try { sessionStorage.removeItem('dh_pdf'); } catch (x) { /* ignore */ }
      }
      if (bkey) {                                   // one of many: tell the list tab, then bg.js closes this tab
        if (chan) chan.postMessage({type: 'knPdfDone', key: bkey});
        chrome.runtime.sendMessage({type: 'knOpen', fromCheck: true, batch: true});
        return;
      }
      chrome.runtime.sendMessage({type: 'knOpen', fromCheck});   // a চেক tab becomes the result page (bg.js)
      toast('🏠 <b>খানা নিরীক্ষা</b>: আবেদনপত্র পিডিএফ পুরোটা পড়া হচ্ছে… <a href="#" id="kn-open" style="color:#9fd0ff">ফলাফল দেখুন</a>');
      const a = document.getElementById('kn-open'); if (a) a.onclick = ev => { ev.preventDefault(); chrome.runtime.sendMessage({type: 'knOpen', force: true}); };
    } catch (err) {
      toast('খানা নিরীক্ষা: এক্সটেনশন আবার লোড হয়েছে — পাতাটা রিফ্রেশ করুন।');
    }
  });

  // The request that brought the PDF (seen by hook.js): learn its address as a pattern with the preview's own id in it,
  // e.g. ".../application/pdf/12345" → ".../application/pdf/{pid}". Only the address is kept — never the login token.
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || !e.data.dhPdfReqSeen || !location.pathname.includes('/preview/')) return;
    const pid = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '');
    const {method, url, body} = e.data.dhPdfReqSeen;
    if (!pid || pid.length < 2 || !(url.includes(pid) || (body || '').includes(pid))) return;
    const api = {method, url: url.split(pid).join('{pid}'), body: body ? body.split(pid).join('{pid}') : null, at: Date.now()};
    try { chrome.storage.local.set({kn_pdf_api: api}); } catch (err) { /* reloaded */ }
  });

  // messages from the extension: a pasted blob link, or "open the যাচাই window with these problems"
  const chan = 'BroadcastChannel' in window ? new BroadcastChannel('dss-helper') : null;
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m && m.type === 'knFetchBlob') { window.postMessage({dhFetchBlob: m.url}, location.origin); reply({ok: true}); }
    if (m && m.type === 'knVerify') {
      if (!chan) return reply({ok: false});
      chan.postMessage({type: 'verify', id: m.id, fromCheck: true, problems: m.problems || []});
      reply({ok: true});
    }
  });

  // 🧾 চেক opened this preview with "#dh-pdf": press the site's PDF button
  const PDF_BTN = /পিডিএফ|PDF|ডাউনলোড|প্রিন্ট|Download|Print/i;
  // the preview's "আবেদন ডাউনলোড করুন" button first; other PDF/print buttons only if it is missing
  const findPdfButton = () => {
    const btns = [...document.querySelectorAll('button, a, [role="button"]')]
      .filter(b => b.offsetParent !== null && !b.closest('#kn-toast') && !b.closest('#dh-panel') && !b.closest('#dh-pv'));
    const label = b => (b.innerText || '') + ' ' + (b.title || '') + ' ' + (b.getAttribute('aria-label') || '');
    return btns.find(b => /আবেদন\s*ডাউনলোড/.test(label(b))) || btns.find(b => PDF_BTN.test(label(b)));
  };
  async function autoPdf() {
    if (!pdfMode() || !location.pathname.includes('/preview/')) return;
    H.dataset.dhPdfCapture = '1';
    toast('🏠 খানা নিরীক্ষা: আবেদনপত্র পিডিএফ তৈরি হচ্ছে…', 0);
    const bkey = batchKey();
    for (let i = 0; i < (bkey ? 30 : 60) && !gotPdf; i++) {
      const b = findPdfButton();
      if (b) {
        b.click();
        for (let k = 0; k < 40 && !gotPdf; k++) await new Promise(r => setTimeout(r, 250));
        if (gotPdf) return;
      }
      await new Promise(r => setTimeout(r, 500));
    }
    if (!gotPdf && bkey) {                          // one of many: report it and close, so the next one can start
      try { sessionStorage.removeItem('dh_pdf'); } catch (x) { /* ignore */ }
      if (chan) chan.postMessage({type: 'knPdfFail', key: bkey});
      chrome.runtime.sendMessage({type: 'closeMe'});
      return;
    }
    if (!gotPdf) {
      delete H.dataset.dhPdfCapture;
      toast('খানা নিরীক্ষা: এই পাতায় পিডিএফ বোতাম খুঁজে পাইনি। পাতার পিডিএফ বোতামটি নিজে চাপুন — পিডিএফ খুললেই হেল্পার ধরে নেবে।', 15000);
    }
  }
  if (document.readyState === 'complete') autoPdf(); else window.addEventListener('load', autoPdf);
})();
