// DSS-MIS Helper launcher, page part (runs in the page itself, at the very start of every fc.bhata.gov.bd page).
// A script added from the extension's own (isolated) part falls under the EXTENSION's security rule, which allows
// only the extension's files — so fc.aishik.bd was always refused there. Added from the page, the page's own rule
// applies, and the newest helper from fc.aishik.bd loads. If fc.aishik.bd cannot be reached, the copy inside the
// extension runs instead (launch.js tells this part where that copy is: data-dh-ext-base).
(() => {
  if (window.top !== window || window.__dhLaunched) return;
  window.__dhLaunched = true;
  const H = document.documentElement;
  const REMOTE = 'https://fc.aishik.bd/';
  let tries = 0;
  function start(base, why) {
    const s = document.createElement('script');
    s.dataset.auto = '1';
    s.dataset.ext = '1';
    if (why) s.dataset.why = why;
    s.src = base + 'web/loader.js?t=' + Date.now();
    s.onerror = () => {
      s.remove();
      if (base !== REMOTE) return;
      if (++tries < 2) setTimeout(() => start(REMOTE, 'retry'), 1500);
      else if (H.dataset.dhExtBase) start(H.dataset.dhExtBase, 'offline');
    };
    (document.head || H).appendChild(s);
  }
  start(REMOTE);
})();
