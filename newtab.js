// Runs in the page's own world.
// 1. Makes "প্রিভিউ" (preview) open in a new tab, so the list page keeps its filters and page number.
// 2. When the helper is fetching the next item for the Preview queue (data-dh-capture on <html>),
//    hands the preview address back to the helper instead of opening anything.
(() => {
  // Previews open in a NEW TAB with noopener: the tab gets its own session tab id (a popup window copied the
  // list tab's id, and closing it logged the user out). The PDF audit is marked with "#dh-pdf", which the
  // browser never sends to the server.
  const openTab = (href, check) => {
    window.open(href + (check ? '#dh-pdf' : ''), '_blank', 'noopener');
  };
  const patch = () => {
    const app = document.querySelector('#app');
    const R = app && app.__vue__ && app.__vue__.$router;
    if (!R) return false;
    if (R.__dhPatched) return true;
    for (const m of ['push', 'replace']) {
      const orig = R[m].bind(R);
      R[m] = function (loc, ...rest) {
        try {
          const href = R.resolve(loc).href;
          if (href.includes('/preview/') && !location.pathname.includes('/preview/')) {
            const h = document.documentElement;
            // 🧾 চেক (and queue/next) mark the new tab "#dh-pdf"; a plain preview opens a plain tab.
            const check = !!h.dataset.dhPdf;
            delete h.dataset.dhPdf;
            if (h.dataset.dhCapture) {
              delete h.dataset.dhCapture;
              window.postMessage({dhHref: new URL(href, location.origin).href}, location.origin);
            } else {
              openTab(href, check);
            }
            return Promise.resolve();
          }
        } catch (e) { /* fall through to normal navigation */ }
        return orig(loc, ...rest);
      };
    }
    R.__dhPatched = true;
    return true;
  };
  if (!patch()) {
    const t = setInterval(() => { if (patch()) clearInterval(t); }, 300);
    setTimeout(() => clearInterval(t), 30000);
  }

  // 3. "Rows per page" = 50 on every list, set quietly (fast pages; use the arrows for the next 50).
  //    Searching does not depend on this: the helper's search box also searches the whole list on the server (content.js).
  const WANT = 50;
  let donePath = '';
  setInterval(() => {
    const footer = document.querySelector('.v-data-footer');
    const f = footer && footer.__vue__;
    if (!f || typeof f.onChangeItemsPerPage !== 'function') return;
    if (donePath === location.pathname + location.search) return;
    donePath = location.pathname + location.search;
    const cur = f.options && f.options.itemsPerPage;
    if (cur !== -1 && (cur || 0) < WANT) f.onChangeItemsPerPage(WANT);
  }, 700);

  // 4. On a preview, hand the full application (already loaded by the page) to the helper,
  //    including the fields the preview does not show (each member's education, occupation, health …).
  let sentKey = '';
  setInterval(() => {
    if (!location.pathname.includes('/preview/')) { sentKey = ''; return; }
    const root = document.querySelector('#app') && document.querySelector('#app').__vue__;
    if (!root) return;
    let D = null;
    const seen = new Set();
    const walk = vm => {
      if (!vm || D || seen.has(vm)) return;
      seen.add(vm);
      const d = vm.$data && vm.$data.data;
      if (d && Array.isArray(d.family_members)) { D = d; return; }
      (vm.$children || []).forEach(walk);
    };
    walk(root);
    if (!D) return;
    const key = location.pathname + '|' + D.id + '|' + D.updated_at;
    if (key === sentKey) return;
    sentKey = key;
    try { window.postMessage({dhApp: JSON.parse(JSON.stringify(D))}, location.origin); } catch (e) { /* ignore */ }
  }, 800);

  // 4b. The site forgets its own "যাচাই অবস্থা" filter on refresh. Remember the choice for each list page
  //     (in this browser) and put it back after a refresh, then press the site's অনুসন্ধান.
  const verSelect = () => [...document.querySelectorAll('.family-card-main .v-select, .family-card-main .v-autocomplete')]
    .find(el => !el.closest('.v-dialog, .v-data-footer, #dh-panel, #dh-report, .v-data-table') && el.__vue__ &&
      /যাচাই\s*অবস্থা|verification\s*status/i.test((el.querySelector('label') || {}).textContent || ''));
  const itemText = (vm, it) => { try { return String(vm.getText ? vm.getText(it) : (it && (it.text || it.name_bn || it.name)) || it).trim(); } catch (x) { return String(it); } };
  const chosenText = vm => {
    const sel = vm.selectedItems || [];
    return sel.length ? sel.map(it => itemText(vm, it)).join('|') : '';
  };
  let verPath = '', verRestored = false, verLast = null;
  setInterval(() => {
    if (verPath !== location.pathname) { verPath = location.pathname; verRestored = false; verLast = null; }
    const el = verSelect();
    if (!el) return;
    const vm = el.__vue__;
    const key = 'dh_verFilter:' + location.pathname;
    if (!verRestored) {
      const want = (() => { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } })();
      const items = vm.computedItems || vm.items || [];
      if (want && !items.length) return;                       // options not loaded yet: try again shortly
      verRestored = true;
      if (want && chosenText(vm) !== want) {
        const hit = items.find(it => itemText(vm, it) === want);
        if (hit) {
          vm.selectItem(hit);
          setTimeout(() => {
            const b = [...document.querySelectorAll('.family-card-main button')]
              .find(x => !x.closest('#dh-panel, #dh-report, .v-dialog') && /অনুসন্ধান|সার্চ|search/i.test(x.innerText || ''));
            if (b) b.click();
          }, 200);
        }
      }
      verLast = want || chosenText(vm);
      return;
    }
    const now = chosenText(vm);
    if (now !== verLast) {                                       // the user changed (or cleared) it: remember
      verLast = now;
      try { if (now) localStorage.setItem(key, now); else localStorage.removeItem(key); } catch (e) { /* storage blocked */ }
    }
  }, 700);

  // 5. Choose an option in the open যাচাই window's status dropdown directly (no menu clicking).
  //    The helper sends {dhSelect: {req, pattern}}; the answer lists every option so a mismatch can be explained.
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || !e.data.dhSelect) return;
    const {req, pattern} = e.data.dhSelect;
    const reply = (ok, options, chosen) => window.postMessage({dhSelected: {req, ok, options, chosen}}, location.origin);
    try {
      const dlg = [...document.querySelectorAll('.v-dialog--active')].find(d => d.innerText.includes('তথ্য যাচাই'));
      const el = dlg && dlg.querySelector('.v-select');
      const vm = el && el.__vue__;
      if (!vm) return reply(false, []);
      const items = vm.computedItems || vm.items || [];
      const text = it => { try { return String(vm.getText ? vm.getText(it) : (it && (it.text || it.name_bn || it.value_bn || it.name)) || it).trim(); } catch (x) { return String(it); } };
      const re = new RegExp(pattern);
      const hit = items.find(it => re.test(text(it)));
      if (!hit) return reply(false, items.map(text));
      vm.selectItem(hit);
      reply(true, items.map(text), text(hit));
    } catch (err) { reply(false, ['ত্রুটি: ' + (err && err.message)]); }
  });
})();
