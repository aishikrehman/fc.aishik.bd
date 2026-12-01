(() => {
  // which copy runs here: the Chrome extension or the fc.aishik.bd bookmark (the bookmark stays out if the extension is on)
  try { document.documentElement.dataset.dhHelper = (window.chrome && chrome.runtime && chrome.runtime.id === 'fc-aishik-web') ? 'web' : 'ext'; } catch (e) { /* ignore */ }
  // ───────────── settings (saved in this browser) ─────────────
  const KEY = 'dssHelper.v1';
  const D = {q:'', ver:'all', idType:'all', col:'all', ageMin:'', ageMax:'', sortCol:'', sortDir:'asc', stale:'all', lastTab:'all', ret:'all', dp:'all', dpf:'', dpt:'',
    font:100, contrast:false, theme:false, sidebar:null, perPage:null, panelOpen:false, myReasons:[]};
  let S = {...D, ...JSON.parse(localStorage.getItem(KEY) || '{}')};
  // the site keeps its own look: the helper's "আধুনিক ডিজাইন" is off unless switched on again after this change
  if (!S.plainV1) { S.theme = false; S.plainV1 = true; }
  // every save also stores the current page's filters, so they survive a refresh
  const save = () => { if (filterPage) S.pf[filterPage] = Object.fromEntries(FKEYS.map(k => [k, S[k]])); localStorage.setItem(KEY, JSON.stringify(S)); };
  // filters that no longer have a control on screen must not stay switched on
  Object.assign(S, {idType: 'all', ageMin: '', ageMax: '', ver: 'all', q: '', col: 'all', dp: 'all', dpf: '', dpt: ''});   // application lists use the site's own filter
  // Filters are kept separately for each list page (S.pf[page]); S holds the current page's values.
  const FKEYS = ['q', 'ver', 'idType', 'col', 'ageMin', 'ageMax', 'sortCol', 'sortDir', 'stale', 'lastTab', 'ret', 'dp', 'dpf', 'dpt'];
  const FDEF = Object.fromEntries(FKEYS.map(k => [k, D[k]]));
  S.pf = S.pf || {};
  let filterPage = null;
  function switchFilters() {
    const page = location.pathname.split('/').pop();
    if (page === filterPage) return;
    if (filterPage) S.pf[filterPage] = Object.fromEntries(FKEYS.map(k => [k, S[k]]));
    Object.assign(S, FDEF, S.pf[page] || {});
    S.q = ''; S.col = 'all';
    S.dp = 'all'; S.dpf = S.dpt = '';   // every list opens normal: a date search runs only when a date button is pressed   // the helper's search box and তথ্যসংগ্রাহক selector are gone: the site's own ones are used
    filterPage = page;
    save();
  }
  // used by the report page: open a list with a filter already set
  const presetFilters = (page, f) => { S.pf[page] = {...FDEF, ...(S.pf[page] || {}), q: '', ...f}; save(); };

  // ───────────── helpers ─────────────
  const BN = '০১২৩৪৫৬৭৮৯';
  const digits = s => String(s || '').replace(/[০-৯]/g, d => BN.indexOf(d));
  const toBn = s => String(s).replace(/\d/g, d => BN[d]);
  // collector name only: some lists show "Name @username (ID: …)" on one line, others on separate lines
  const normCol = c => String(c || '').split(String.fromCharCode(10))[0].replace(/\s*@\S.*$/, '').replace(/\s*\(\s*ID\s*:.*$/i, '').trim();
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const MONTHS = [['জানু','Jan'],['ফেব্রু','Feb'],['মার্চ','Mar'],['এপ্রি','Apr'],['মে','May'],['জুন','Jun'],
    ['জুলা','Jul'],['আগ','Aug'],['সেপ্টে','Sep'],['অক্টো','Oct'],['নভে','Nov'],['ডিসে','Dec']];
  const parseDate = s => {
    s = digits(s);
    for (const [b, e] of MONTHS) if (s.includes(b)) { s = s.replace(new RegExp(b + '\\S*'), e); break; }
    return Date.parse(s);
  };
  const ageOf = t => isNaN(t) ? null : Math.floor((Date.now() - t) / 31557600000);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const isPreview = () => location.pathname.includes('/preview/');
  // The old "#dh-check" preview check is gone: 🧾 চেক now reads the whole application PDF (khana/ — খানা নিরীক্ষা).
  const isCheck = () => false;
  const chan = 'BroadcastChannel' in window ? new BroadcastChannel('dss-helper') : null;

  // ───────────── look & feel, site-wide ─────────────
  function look() {
    const h = document.documentElement;
    h.style.fontSize = S.font + '%';
    h.classList.toggle('dh-contrast', S.contrast);
    h.classList.toggle('dh-theme', S.theme);
    if (!document.getElementById('dh-skip')) {
      const a = document.createElement('a'); a.id = 'dh-skip'; a.href = '#dh-panel';
      a.textContent = 'ফিল্টারে যান'; document.body.prepend(a);
    }
  }

  // ───────────── sidebar: unverified badges + remember the site's own collapse after refresh ─────────────
  // The site collapses the sidebar by adding "family-card-shell--sidebar-collapsed" but forgets it on refresh.
  let sbRestored = false, sbObs = null;
  function sidebar() {
    const shell = document.querySelector('.family-card-shell');
    if (shell) {
      const collapsed = () => shell.classList.contains('family-card-shell--sidebar-collapsed');
      if (!sbRestored) {
        sbRestored = true;
        if (S.sidebar === 'closed' && !collapsed()) document.querySelector('.fc-bar__menu, .family-card-sidebar-toggle')?.click();
      }
      if (!sbObs) {
        sbObs = new MutationObserver(() => { const v = collapsed() ? 'closed' : 'open'; if (S.sidebar !== v) { S.sidebar = v; save(); } });
        sbObs.observe(shell, {attributes: true, attributeFilter: ['class']});
      }
    }
    const sb = document.querySelector('.family-card-sidebar');
    if (!sb) return;
    const cache = loadCache();
    sb.querySelectorAll('a.family-card-nav-item').forEach(a => {
      const t = a.querySelector('.v-list-item__title') || a.querySelector('.v-list-item__content');
      // red "✖ n" badge: unverified count remembered from that list
      const page = (a.getAttribute('href') || '').split('/').pop();
      const rows = Object.values(cache[page]?.rows || {});
      const nv = rows.filter(r => r.ver === 'not' || r.ver === 'edit').length;
      let b = a.querySelector('.dh-nv');
      if (nv && (page === 'applied' || page === 'migrated')) {
        if (!b) { b = document.createElement('span'); b.className = 'dh-nv'; (t || a).appendChild(b); }
        const txt = '✖ ' + toBn(nv);
        if (b.textContent !== txt) { b.textContent = txt; b.title = `${toBn(nv)}টি যাচাই হয়নি`; }
      } else if (b) b.remove();
    });
  }

  // Remember "Rows per page"
  let perPageDone = '';
  async function perPage() {
    const sel = document.querySelector('.v-data-footer__select .v-select');
    if (!sel) return;
    // handled quietly in newtab.js (page world): the whole list on one page
  }

  // Pick the biggest "Rows per page" option (All, if the site offers it) and remember it
  async function showAll() {
    const sel = document.querySelector('.v-data-footer__select .v-select');
    if (!sel) return;
    sel.querySelector('.v-input__slot')?.click();
    await sleep(300);
    const opts = [...document.querySelectorAll('.v-menu__content--active .v-list-item')];
    const all = opts.find(o => /all|সব/i.test(o.innerText)) ||
      opts.sort((a, b) => (+digits(b.innerText) || 0) - (+digits(a.innerText) || 0))[0];
    const cur = sel.querySelector('.v-select__selection')?.innerText.trim();
    if (all && all.innerText.trim() !== cur) all.click();
    else document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  }

  // ───────────── list pages ─────────────
  // Columns are found by their heading, so this works on every list (new entry, migrated, draft...).
  const HEAD = {
    id: t => t.includes('আইডি') || /\bid\b/i.test(t),
    col: t => t.includes('তথ্যসংগ্রাহক') || /collector/i.test(t),
    sup: t => t.includes('সুপারভাইজার') || /supervisor/i.test(t),
    name: t => t.includes('আবেদনকারীর নাম') || /applicant/i.test(t),
    nid: t => t.includes('পরিচয়পত্র') || /nid|brn/i.test(t),
    dob: t => t.includes('জন্ম তারিখ') || /birth/i.test(t),
    sub: t => (t.includes('তারিখ') && !t.includes('জন্ম')) || /submi|migrat/i.test(t),
    ver: t => t.includes('যাচাই') || /verif/i.test(t),
    act: t => t.includes('অ্যাকশন') || /action/i.test(t),
    prog: t => t.includes('অগ্রগতি') || /progress/i.test(t),
    lastTab: t => t.includes('শেষ ট্যাব') || /last tab/i.test(t),
    upd: t => t.includes('আপডেট') || /update/i.test(t),
    remark: t => t.includes('মন্তব্য') || /comment|remark/i.test(t),
  };
  let L = {}, Lsig = '{}';
  const mapCols = table => {
    const ths = [...table.querySelectorAll('thead th')].map(th => th.innerText.trim());
    const m = {};
    for (const [k, f] of Object.entries(HEAD)) {
      const i = ths.findIndex((t, j) => f(t) && !Object.values(m).includes(j));
      if (i >= 0) m[k] = i;
    }
    return m;
  };
  const getRows = () => [...document.querySelectorAll('table:not(.dh-sum) tbody tr')].filter(r => r.cells.length > 4);
  const cell = (r, k) => L[k] != null && r.cells[L[k]] ? r.cells[L[k]].innerText.trim() : '';
  // reading cells (innerText) is slow; remember each row's result until its text or the column layout changes
  const infoMemo = new WeakMap();
  const info = r => {
    const sig = r.textContent + '|' + Lsig + '|' + (L.remark != null && r.cells[L.remark] ? r.cells[L.remark].childElementCount : '');
    const m = infoMemo.get(r);
    if (m && m.sig === sig) return m.v;
    const v = readRow(r);
    infoMemo.set(r, {sig, v});
    return v;
  };
  const readRow = r => {
    const dob = parseDate(cell(r, 'dob'));
    const nidCell = cell(r, 'nid'), verTxt = cell(r, 'ver').toLowerCase();
    return {
      text: (r.innerText + ' ' + digits(r.innerText)).toLowerCase(),
      id: digits(cell(r, 'id')), name: cell(r, 'name').toLowerCase(),
      nid: digits(nidCell.split('\n').pop()).replace(/\D/g, ''),
      idType: /(brn|জন্ম)/i.test(nidCell) ? 'BRN' : 'NID',
      // three states: যাচাইকৃত / যাচাই হয়নি / প্রত্যাখ্যাত
      ver: /প্রত্যাখ্যা|প্রত্যাখা|বাতিল|reject/i.test(verTxt) ? 'rej' : /সংশোধিত|edited/i.test(verTxt) ? 'edit'
        : (verTxt.startsWith('not') || verTxt.includes('হয়নি') || verTxt.startsWith('অ') || !verTxt) ? 'not' : 'yes',
      col: normCol(cell(r, 'col')),
      dob, sub: parseDate(cell(r, 'sub')), age: ageOf(dob),
      prog: (() => { const m = digits(cell(r, 'prog')).match(/(\d+)\s*\/\s*(\d+)/); return m ? +m[1] / +m[2] : null; })(),
      progTxt: digits(cell(r, 'prog')),
      lastTab: cell(r, 'lastTab'),
      upd: parseDate(cell(r, 'upd')),
      remark: (cell(r, 'remark') || '').trim(),
      // the comment column shows either the text, or only a 💬 icon (text in a tooltip): either means "sent back"
      returned: (() => {
        const v = (cell(r, 'remark') || '').trim(), c = L.remark != null ? r.cells[L.remark] : null;
        return (!!v && !/^[-—–.\s]+$/.test(v)) || !!(c && c.querySelector('i.v-icon, .mdi, svg, button'));
      })(),
      stale: (() => { const u = parseDate(cell(r, 'upd')); return isNaN(u) ? null : Math.floor((Date.now() - u) / 864e5); })(),
    };
  };

  // ───────────── remembered rows (for the report page and cross-list duplicate check) ─────────────
  // Stored only in this browser, for this site. Each list page adds the rows it has shown.
  const CKEY = 'dssHelper.cache';
  let cacheRaw = null, cacheObj = {};
  const loadCache = () => { try { const raw = localStorage.getItem(CKEY) || '{}';
    if (raw === cacheRaw) return cacheObj;
    const c = JSON.parse(raw);
    Object.values(c).forEach(p => Object.values(p.rows || {}).forEach(r => { r.col = normCol(r.col); }));
    cacheRaw = raw; cacheObj = c; return c; } catch (e) { return {}; } };
  const pageKey = () => location.pathname.split('/').pop();
  const lastCacheSig = {};
  function cacheRows(data) {
    if (!data.length) return;
    const c = loadCache(), k = pageKey(), cur = c[k] || {at: 0, rows: {}};
    data.forEach(({r, i}) => { if (i.id) cur.rows[i.id] = {col: i.col, ver: L.ver != null ? i.ver : null, nid: i.nid, name: i.name, sub: isNaN(i.sub) ? null : i.sub, upd: isNaN(i.upd) ? null : i.upd, nm: cell(r, 'name').split(String.fromCharCode(10))[0].trim(), ret: !!i.returned}; });
    const total = (digits(document.querySelector('.v-data-footer__pagination')?.textContent || '').match(/of\s+(\d+)/) || [])[1];
    if (total) cur.total = +total;
    const sig = JSON.stringify(cur.rows) + '|' + cur.total;
    if (sig === lastCacheSig[k] && Date.now() - (cur.at || 0) < 600000) return;      // unchanged: no write
    lastCacheSig[k] = sig;
    cur.at = Date.now();
    c[k] = cur;
    try { const raw = JSON.stringify(c); localStorage.setItem(CKEY, raw); cacheRaw = raw; cacheObj = c; } catch (e) { /* storage full */ }
  }
  const PAGE_NAMES = {'drafts': 'খসড়া নতুন এন্ট্রি', 'migration-drafts': 'খসড়া স্থানান্তরিত', 'applied': 'জমাকৃত নতুন এন্ট্রি',
    'migrated': 'জমাকৃত স্থানান্তরিত', 'not-listed': 'তালিকাভুক্ত নয়'};

  // The site's page bar ("Rows per page · 51-61 of 61 · ‹ ›") is shown above the table (styles.css, no elements moved);
  // its left side gets the total for the current filter, written into an attribute the stylesheet displays.
  function footerTotal(table) {
    const ft = table.closest('.v-data-table')?.querySelector(':scope > .v-data-footer');
    if (!ft) return;
    const m = digits(ft.querySelector('.v-data-footer__pagination')?.textContent || '').match(/(\d+)\s*[-–]\s*(\d+)\s*(?:of|এর)\s*(\d+)/i);
    const t = m ? `মোট ${toBn(m[3])}টি  ·  দেখানো ${toBn(m[1])}–${toBn(m[2])}` : (/\b0\b|–/.test(ft.textContent) ? 'মোট ০টি' : '');
    if (ft.dataset.dhTotal !== t) ft.dataset.dhTotal = t;
  }
  function decorateTable(table) {
    L = mapCols(table); Lsig = JSON.stringify(L);
    table.classList.add('dh-table');
    const mark = (i, cls) => { if (i == null) return;
      table.querySelectorAll('tr').forEach(tr => tr.children[i] && tr.children[i].classList.add(cls)); };
    mark(L.act, 'dh-act');             // where the 🧾 চেক button goes
    mark(L.id, 'dh-idcell');           // আবেদন আইডি: stays fixed on the left when the table scrolls sideways
    mark(L.col, 'dh-colcell');         // collector: show the name only
    mark(L.sup, 'dh-hidecol');         // সুপারভাইজার: always the same person (you) — hidden, the table is narrower
    mark(L.ver, 'dh-vercell');         // status chip colours
    table.closest('.v-data-table')?.classList.add('dh-dt');
    // application lists: one more column at the end, "চেক" — the helper's own check marks, apart from the site's যাচাই অবস্থা
    if (L.name != null && L.ver != null) {
      const hr = table.querySelector('thead tr');
      if (hr && !hr.querySelector('th.dh-kncol')) { const th = document.createElement('th'); th.className = 'dh-kncol text-start'; th.textContent = 'চেক'; th.title = 'খানা নিরীক্ষায় পুরো পিডিএফ চেক — কতবার ও ঝুঁকি-স্কোর'; hr.appendChild(th); }
      // (the নিবন্ধন / ফোন reasons live inside the চেক cell: 🏷)
    }
  }
  // the "চেক" cell of a row (created when missing)
  function knCell(r) {
    let c = r.querySelector(':scope > td.dh-kncol');
    if (!c) { c = document.createElement('td'); c.className = 'dh-kncol'; r.appendChild(c); }
    return c;
  }

  function ensurePanel(table) {
    let p = document.getElementById('dh-panel');
    if (!p) {
      p = document.createElement('section'); p.id = 'dh-panel'; p.dataset.page = filterPage;
      p.setAttribute('aria-label', 'অতিরিক্ত ফিল্টার ও হিসাব');
      p.innerHTML = `
        <div class="dh-head">
          <div id="dh-stats" aria-live="polite"></div>
          <div class="dh-dates" id="dh-dates" role="radiogroup" aria-label="তারিখ">
            <span class="dh-dl">📅</span><button type="button" data-d="all">সব</button><button type="button" data-d="today">আজ</button><button type="button" data-d="yday">গতকাল</button><button type="button" data-d="7">৭ দিন</button><button type="button" data-d="30">৩০ দিন</button>
            <input type="date" id="dh-dpf" aria-label="তারিখ থেকে"><input type="date" id="dh-dpt" aria-label="তারিখ পর্যন্ত">
          </div>
          <input id="dh-q" type="search" placeholder="🔎 খুঁজুন · আইডি লিখে Enter = চেক" aria-label="নাম, আইডি বা এনআইডি দিয়ে খুঁজুন; পুরো আবেদন আইডি লিখে Enter চাপলে অসঙ্গতি চেক খুলবে" title="টাইপ করলে তালিকা ছেঁকে দেখায়। পুরো আবেদন আইডি লিখে Enter চাপলে সেই আবেদনের 🧾 চেক খুলবে।">
          <select id="dh-col" aria-label="তথ্যসংগ্রাহক"><option value="all">সব তথ্যসংগ্রাহক</option></select>
          <select id="dh-tab" aria-label="শেষ ট্যাব"><option value="all">সব ট্যাব</option></select>
          <button id="dh-copy" class="dh-btn ghost sm" type="button" title="তথ্যসংগ্রাহকদের জন্য তালিকা কপি">📋</button>
          <button id="dh-set" class="dh-btn ghost sm" type="button" aria-expanded="false" title="সেটিংস">⚙</button>
        </div>
        <span id="dh-copy-msg" class="dh-muted" role="status"></span>
        <div id="dh-settings" hidden>
          <button id="dh-csv" class="dh-btn ghost sm" type="button">⬇ CSV ডাউনলোড</button>
          <label class="dh-check"><input id="dh-theme" type="checkbox"> আধুনিক ডিজাইন</label>
          <label class="dh-check"><input id="dh-con" type="checkbox"> হাই কনট্রাস্ট</label>
          <label class="dh-check">লেখার আকার <input id="dh-font" type="range" min="80" max="160" step="10"> <output id="dh-font-v"></output></label>
        </div>`;
      const host = table.closest('.v-data-table') || table;
      host.parentNode.insertBefore(p, host);
      const bind = (id, key, ev = 'input') => {
        const el = p.querySelector(id); el.value = S[key];
        el.addEventListener(ev, () => { S[key] = el.value; save(); apply(); });
      };
      bind('#dh-q','q'); bind('#dh-col','col','change'); bind('#dh-tab','lastTab','change');
      p.querySelector('#dh-copy').onclick = copyDrafts;
      const f = p.querySelector('#dh-font'), fv = p.querySelector('#dh-font-v');
      f.value = S.font; fv.textContent = toBn(S.font) + '%';
      f.addEventListener('input', () => { S.font = +f.value; fv.textContent = toBn(S.font) + '%'; save(); look(); });
      const chk = (id, key) => { const c = p.querySelector(id); c.checked = S[key];
        c.addEventListener('change', () => { S[key] = c.checked; save(); look(); }); };
      chk('#dh-con', 'contrast'); chk('#dh-theme', 'theme');
      const set = p.querySelector('#dh-set');
      set.onclick = () => { const s = p.querySelector('#dh-settings'); s.hidden = !s.hidden; set.setAttribute('aria-expanded', !s.hidden); };
      p.querySelector('#dh-csv').onclick = () => exportCsv();
      p.querySelector('#dh-dates').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b) return; S.dp = b.dataset.d; S.dpf = S.dpt = ''; save(); apply(); dateAcrossList(); });
      const onD = () => { const f = p.querySelector('#dh-dpf').value, t = p.querySelector('#dh-dpt').value; if (!f && !t) { S.dp = 'all'; } else { S.dp = 'custom'; S.dpf = f || t; S.dpt = t || f; } save(); apply(); dateAcrossList(); };
      p.querySelector('#dh-dpf').onchange = onD; p.querySelector('#dh-dpt').onchange = onD;
      // the search box also opens a check: a full application ID + Enter
      const qb = p.querySelector('#dh-q');
      qb.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        const id = digits(qb.value).replace(/\s/g, '');
        clearTimeout(sTimer);
        if (!/^\d{6,}$/.test(id)) { serverSearch(qb.value); return; }
        e.preventDefault();
        if (getRows().some(r => info(r).id === id)) { checkById(qb.value); return; }
        // not on this page: search the server first, then open the check when the row arrives
        serverSearch(qb.value);
        (async () => { for (let k = 0; k < 40; k++) { await sleep(250); if (getRows().some(r => info(r).id === id)) return checkById(qb.value); } checkById(qb.value); })();
      });
      // ...and searches the WHOLE list on the server (the page shows at most what the server sends, e.g. 500 of 1824)
      qb.addEventListener('input', () => { clearTimeout(sTimer); sTimer = setTimeout(() => serverSearch(qb.value), 700); });
      if (S.q) setTimeout(() => serverSearch(S.q), 1500);
    }
    const isDraft = L.ver == null && (L.prog != null || L.upd != null);
    p.querySelector('#dh-copy').hidden = !isDraft;
    p.querySelector('#dh-tab').hidden = L.lastTab == null;
    if (L.lastTab != null) {
      const sel = p.querySelector('#dh-tab');
      const tabsSeen = [...new Set(getRows().map(r => info(r).lastTab).filter(Boolean))].sort();
      const html = '<option value="all">সব ট্যাব</option>' + tabsSeen.map(n => `<option>${esc(n)}</option>`).join('');
      if (sel.dataset.h !== html) { sel.innerHTML = html; sel.dataset.h = html; sel.value = S.lastTab; }
    }
    const has = L.col != null;
    p.querySelector('#dh-col').hidden = !has;
    if (has) {
      const sel = p.querySelector('#dh-col');
      const names = [...new Set(getRows().map(r => info(r).col).filter(Boolean))].sort();
      if (S.col !== 'all' && !names.includes(S.col)) names.push(S.col);
      const html = '<option value="all">সব তথ্যসংগ্রাহক</option>' + names.map(n => `<option>${esc(n)}</option>`).join('');
      if (sel.dataset.h !== html) { sel.innerHTML = html; sel.dataset.h = html; sel.value = S.col; }
    }
    // sortable headers
    // every column sorts (Excel-style): known columns by their value, the rest by their text
    const SORT = {[L.id]:'id', [L.name]:'name', [L.dob]:'dob', [L.sub]:'sub', [L.ver]:'ver', [L.col]:'col', [L.upd]:'upd', [L.prog]:'prog'};
    table.querySelectorAll('thead th').forEach((th, i) => {
      th.setAttribute('scope', 'col');
      const key = SORT[i] || (i === L.act || i === 0 ? null : 'c:' + i);
      if (key && !th.dataset.dh) {
        th.dataset.dh = key; th.tabIndex = 0;
        const go = () => { const k = th.dataset.dh;
          S.sortDir = (S.sortCol === k && S.sortDir === 'asc') ? 'desc' : 'asc'; S.sortCol = k; save(); apply(); };
        th.addEventListener('click', go);
        th.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      }
    });
  }

  const syncPanel = () => {
    const P = document.getElementById('dh-panel'); if (!P) return;
    [['#dh-ver', 'ver'], ['#dh-type', 'idType'], ['#dh-stale', 'stale'], ['#dh-tab', 'lastTab'], ['#dh-col', 'col']]
      .forEach(([s, k]) => { const el = P.querySelector(s); if (el) el.value = S[k]; });
  };
  // stat cards: one click handler for every kind of card
  function bindCards(st) {
    if (st.dataset.dh) return;
    st.dataset.dh = 1;
    st.addEventListener('click', e => {
      const b = e.target.closest('[data-f]'); if (!b) return;
      const f = b.dataset.f;
      if (f === 'all') { S.ver = 'all'; S.idType = 'all'; S.stale = 'all'; S.lastTab = 'all'; S.ret = 'all'; S.dp = 'all'; S.dpf = S.dpt = ''; S.col = 'all'; S.q = ''; }
      else if (f === 'showall') { showAll(); return; }
      else if (f.startsWith('sort:')) { const k = f.slice(5); S.sortDir = S.sortCol === k && S.sortDir === 'desc' ? 'asc' : 'desc'; S.sortCol = k; }
      else { const [k, val] = f.split(':'); S[k] = S[k] === val ? 'all' : val; }
      save(); syncPanel(); apply();
    });
  }

  // ───────────── drafts: follow-up ─────────────
  function draftStats(data, shown) {
    const on = (k, val) => S[k] === val ? ' on' : '';
    const old3 = data.filter(d => d.i.stale !== null && d.i.stale >= 3).length;
    const old7 = data.filter(d => d.i.stale !== null && d.i.stale >= 7).length;
    const fresh = data.filter(d => d.i.stale !== null && d.i.stale <= 1).length;
    const progs = shown.map(d => d.i.prog).filter(x => x !== null);
    const avgP = progs.length ? Math.round(progs.reduce((a, b) => a + b, 0) / progs.length * 100) : null;
    const near = shown.filter(d => d.i.prog !== null && d.i.prog >= .8).length;
    const ret = data.filter(d => d.i.returned).length;
    const stats =
      `<button type="button" class="dh-chip2${S.stale === 'all' && S.ret === 'all' ? ' on' : ''}" data-f="all">সব <b>${toBn(data.length)}</b></button>` +
      (L.remark != null
        ? `<button type="button" class="dh-chip2 ret${on('ret', 'yes')}" data-f="ret:yes" title="মন্তব্য আছে — যাচাইয়ের পর সংশোধনের জন্য প্রেরিত">↩ সংশোধনের জন্য প্রেরিত <b>${toBn(ret)}</b></button>` +
          `<button type="button" class="dh-chip2${on('ret', 'no')}" data-f="ret:no" title="মন্তব্য নেই — তথ্যসংগ্রাহকের সাধারণ খসড়া">📝 সাধারণ খসড়া <b>${toBn(data.length - ret)}</b></button>`
        : '') +
      (L.upd != null ? `<button type="button" class="dh-chip2 mid${on('stale', '3')}" data-f="stale:3">৩+ দিন <b>${toBn(old3)}</b></button>` +
        `<button type="button" class="dh-chip2 bad${on('stale', '7')}" data-f="stale:7">৭+ দিন <b>${toBn(old7)}</b></button>` : '');
    const st = document.getElementById('dh-stats');
    if (st.dataset.h !== stats) { st.dataset.h = stats; st.innerHTML = stats; }
    bindCards(st);
  }
  async function copyDrafts() {
    const g = {}, back = {};
    lastShown.filter(({i}) => i.returned).forEach(({r, i}) => (back[i.col || '—'] = back[i.col || '—'] || []).push(
      `   • ${i.id} — ${cell(r, 'name').split('\n')[0]}` + (i.remark ? `\n     মন্তব্য: ${i.remark.replace(/\s+/g, ' ')}` : '')));
    lastShown.filter(({i}) => !i.returned).forEach(({r, i}) => (g[i.col || '—'] = g[i.col || '—'] || []).push(
      `   • ${i.id} — ${cell(r, 'name').split('\n')[0]}` + (i.progTxt ? ` — অগ্রগতি ${toBn(i.progTxt)}` : '') +
      (i.lastTab ? `, শেষ ট্যাব: ${i.lastTab}` : '') + (i.stale !== null ? `, ${i.stale <= 1 ? (i.stale ? 'গতকাল' : 'আজ') : toBn(i.stale) + ' দিন আগে'}` : '')));
    // sent back for correction first (with the comment), then the unfinished drafts
    const text = (Object.keys(back).length ? '↩ সংশোধনের জন্য প্রেরিত — মন্তব্য দেখে ঠিক করে আবার জমা দিন:\n\n' +
        Object.entries(back).map(([k, v]) => `${k} — ${toBn(v.length)}টি\n${v.join('\n')}`).join('\n\n') + '\n\n' : '') +
      (Object.keys(g).length ? `অসম্পূর্ণ খসড়া (${toBn(new Date().toLocaleDateString('en-GB'))}):\n\n` +
        Object.entries(g).map(([k, v]) => `${k} — ${toBn(v.length)}টি\n${v.join('\n')}`).join('\n\n') + '\n\n' : '') +
      'দয়া করে খসড়াগুলো সম্পূর্ণ করে জমা দিন।';
    const msg = document.getElementById('dh-copy-msg');
    try { await navigator.clipboard.writeText(text); msg.textContent = `কপি হয়েছে (${toBn(lastShown.length)}টি) — হোয়াটসঅ্যাপ/মেসেজে পেস্ট করুন`; }
    catch (e) { prompt('কপি করুন:', text); }
    setTimeout(() => { msg.textContent = ''; }, 5000);
  }
  function collectorTable(shown, withVer) {
    if (L.col == null) return;
    const g = {};
    shown.forEach(({i}) => { const x = g[i.col] = g[i.col] || {n: 0, v: 0, old: 0}; x.n++; if (i.ver === 'yes') x.v++; if (i.stale >= 3) x.old++; });
    const head = withVer ? '<th scope="col">যাচাইকৃত</th><th scope="col">যাচাই হয়নি</th>' : '<th scope="col">৩+ দিন পুরোনো</th>';
    const rows = Object.entries(g).sort((a, b) => b[1].n - a[1].n).map(([k, x]) =>
      `<tr><th scope="row"><button type="button" class="dh-link" data-col="${esc(k)}">${esc(k)}</button></th><td>${toBn(x.n)}</td>` +
      (withVer ? `<td>${toBn(x.v)}</td><td class="${x.n - x.v ? 'warn' : ''}">${toBn(x.n - x.v)}</td>` : `<td class="${x.old ? 'warn' : ''}">${toBn(x.old)}</td>`) + '</tr>').join('');
    const html = `<table class="dh-sum"><thead><tr><th scope="col">তথ্যসংগ্রাহক (ক্লিকে ফিল্টার)</th><th scope="col">মোট</th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
    const body = document.getElementById('dh-coll-body');
    if (body.dataset.h !== html) { body.dataset.h = html; body.innerHTML = html; }
    if (!body.dataset.dh) { body.dataset.dh = 1;
      body.addEventListener('click', e => { const b = e.target.closest('[data-col]'); if (!b) return;
        S.col = S.col === b.dataset.col ? 'all' : b.dataset.col; save(); syncPanel(); apply(); }); }
  }

  // The site's own search box (above its table) asks the server, so it finds rows that are not on this page.
  // The helper's search box types into it and presses its search button; the helper's own filter then runs on the result.
  let sTimer, lastServerQ = null;
  // the site's "খুঁজুন (এনআইডি/জন্ম নিবন্ধন, আবেদন আইডি, মোবাইল)" box — not the তথ্যসংগ্রাহক / যাচাই অবস্থা dropdowns
  const siteSearchInput = () => {
    const ins = [...document.querySelectorAll('.family-card-main input')]
      .filter(i => !i.closest('#dh-panel, #dh-report, .v-data-table, .v-data-footer, .v-menu__content, .v-dialog, .v-select, .v-autocomplete') &&
        !i.readOnly && !i.disabled && /^(text|search|)$/.test(i.getAttribute('type') || ''));
    const label = i => (i.placeholder || '') + ' ' + (i.getAttribute('aria-label') || '') + ' ' + (i.closest('.v-input')?.querySelector('label')?.textContent || '');
    return ins.find(i => /খুঁজুন|সার্চ|search|আইডি/i.test(label(i))) || ins[0];
  };
  function serverSearch(q) {
    const inp = siteSearchInput();
    if (!inp) return false;
    const v = digits(String(q || '')).trim();          // the server stores English digits
    if (v === lastServerQ && inp.value === v) return true;
    lastServerQ = v;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(inp, v);
    inp.dispatchEvent(new Event('input', {bubbles: true}));
    inp.dispatchEvent(new Event('change', {bubbles: true}));
    // the "অনুসন্ধান" button next to it, else Enter
    let btn = null;
    for (let el = inp.parentElement, k = 0; el && k < 8 && !btn; el = el.parentElement, k++)
      btn = [...el.querySelectorAll('button')].find(b => !b.closest('#dh-panel') && /অনুসন্ধান|খুঁজুন|সার্চ|search/i.test(b.innerText || b.title || ''));
    if (btn) btn.click();
    else ['keydown', 'keypress', 'keyup'].forEach(t => inp.dispatchEvent(new KeyboardEvent(t, {key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true})));
    return true;
  }

  // ───────────── ✎ সংশোধিত খুঁজুন (whole list, every page) ─────────────
  // The site's own filter has no "সংশোধিত" choice. hook.js remembers the table's own list request; when this button is
  // pressed it repeats that request for every page (read only), and the applications whose status is "সংশোধিত" are listed.
  // Which field holds the status is learned from the rows on screen (the helper reads their status from the table).
  let listSeen = null, editWait = null, editTimer, finderMode = 'edit', finderQ = '';
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data) return;
    if (e.data.dhListSeen && e.data.dhListSeen.path === location.pathname) listSeen = e.data.dhListSeen;
    if (e.data.dhListAll && editWait && e.data.dhListAll.key === editWait) {
      editWait = null; clearTimeout(editTimer);
      finderMode === 'name' ? showNames(e.data.dhListAll, finderQ) : finderMode === 'member' ? showMembers(e.data.dhListAll, finderQ) : finderMode === 'date' ? showDates(e.data.dhListAll, finderQ) : finderMode === 'chk' ? showChk(e.data.dhListAll, finderQ) : finderMode === 'print' ? printFromAll(e.data.dhListAll, finderQ) : finderMode === 'checkall' ? checkAllFrom(e.data.dhListAll) : showEdited(e.data.dhListAll);
    }
  });
  const verText = v => {
    const s = String(v ?? '').toLowerCase().trim();
    if (/reject|প্রত্যাখ্যা|প্রত্যাখা|বাতিল/.test(s)) return 'rej';
    if (/edit|resubmit|সংশোধ/.test(s)) return 'edit';
    if (/not|pending|unverif|হয়নি|^0$|^false$|^null$|^$|^undefined$/.test(s)) return 'not';
    if (/verif|approv|যাচাইকৃত|^1$|^true$/.test(s)) return 'yes';
    return null;
  };
  const flatItem = o => {
    const f = {};
    for (const k in o) {
      const v = o[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) { for (const k2 in v) { const w = v[k2]; if (w == null || typeof w !== 'object') f[k + '.' + k2] = w; } }
      else if (!Array.isArray(v)) f[k] = v;
    }
    return f;
  };
  function editedItems(items, domRows) {
    const F = items.map(flatItem);
    const dom = new Map(domRows.filter(i => i.id).map(i => [i.id, i.ver]));
    const keys = [...new Set(F.slice(0, 200).flatMap(Object.keys))];
    const idOf = (x, k) => digits(String(x[k] ?? '')).replace(/\D/g, '');
    let idKey = null, best = 0;
    keys.forEach(k => { const c = F.filter(x => dom.has(idOf(x, k))).length; if (c > best) { best = c; idKey = k; } });
    if (!idKey) idKey = keys.find(k => /application.?(id|no)|app.?(id|no)|tracking/i.test(k)) || keys.find(k => /^id$/i.test(k));
    const matched = idKey ? F.filter(x => dom.has(idOf(x, idKey))) : [];
    // the status field: its values agree with the rows on screen, or its words say "সংশোধিত"
    let verKey = null, verMap = null, bestScore = 0;
    keys.filter(k => k !== idKey).forEach(k => {
      const vals = new Set(F.map(x => String(x[k])));
      if (vals.size > 12) return;
      const by = new Map();
      matched.forEach(x => { const val = String(x[k]), m = by.get(val) || {}; const d = dom.get(idOf(x, idKey)); m[d] = (m[d] || 0) + 1; by.set(val, m); });
      const map = new Map(); let agree = 0;
      by.forEach((m, val) => { const [top, n] = Object.entries(m).sort((p, q) => q[1] - p[1])[0]; map.set(val, top); agree += n; });
      let score = matched.length >= 3 ? agree / matched.length : 0;
      if (/verif|status|approv|reject|যাচাই/i.test(k)) score += 0.05;
      if ([...vals].some(val => verText(val) === 'edit')) score += 0.05;
      if (vals.size > 1) score += 0.02;
      if (score > bestScore) { bestScore = score; verKey = k; verMap = map; }
    });
    const sure = !!(verKey && bestScore >= 0.9);
    const isEdit = x => {
      if (sure) { const val = String(x[verKey]); const m = verMap && verMap.get(val); if ((m || verText(x[verKey])) === 'edit') return true; }
      return keys.some(k => /edit|resubmit|re_submit|correct|সংশোধ/i.test(k) && (x[k] === true || x[k] === 1 || x[k] === '1' || verText(x[k]) === 'edit'));
    };
    const strKey = re => keys.find(k => re.test(k) && F.some(x => typeof x[k] === 'string' && /\D/.test(x[k])));
    const nameKey = strKey(/name_?bn|bn_?name|bangla/i) || keys.find(k => /name/i.test(k) && !/user|collector|created|updated|supervisor|father|mother|spouse/i.test(k) && F.some(x => typeof x[k] === 'string' && /\D/.test(x[k])));
    const colKey = strKey(/collector|created_by.*name|entry.*name|user.*name/i);
    const list = F.map((x, i) => [x, i]).filter(([x]) => isEdit(x)).map(([x, i]) => ({i, id: idKey ? idOf(x, idKey) : '', name: nameKey ? String(x[nameKey] ?? '') : '', col: colKey ? String(x[colKey] ?? '') : ''}));
    // statuses not seen on screen and not readable as words (e.g. a number code): "সংশোধিত" might be one of them
    const unknown = sure ? F.filter(x => { const val = String(x[verKey]); return !(verMap && verMap.has(val)) && !verText(x[verKey]); }).length : 0;
    return {list, unknown, sure: sure || keys.some(k => /edit|resubmit|সংশোধ/i.test(k))};
  }
  function editBox(title = '✎ সংশোধিত আবেদন') {
    let b = document.getElementById('dh-edit-box');
    if (!b) {
      b = document.createElement('section'); b.id = 'dh-edit-box'; b.setAttribute('role', 'dialog');
      b.innerHTML = '<header><b class="t"></b><button type="button" class="x" aria-label="বন্ধ">✕</button></header><div class="body"></div>';
      b.querySelector('.x').onclick = () => b.remove();
      document.body.appendChild(b);
    }
    b.querySelector('.t').textContent = title; b.setAttribute('aria-label', title);
    return b.querySelector('.body');
  }
  function findEdited() { startFinder('edit', '', '✎ সংশোধিত আবেদন'); }
  // 👤 name search: the site's search box takes only NID / application ID / mobile, so names are searched here
  function findByName(q) {
    q = String(q || '').trim();
    if (q.length < 2) { editBox('👤 নাম দিয়ে খোঁজা').innerHTML = '<p>অন্তত ২টি অক্ষর লিখুন।</p>'; return; }
    startFinder('name', q, `👤 "${q}" নামে খোঁজা`);
  }
  function startFinder(mode, q, title) {
    finderMode = mode; finderQ = q;
    const body = editBox(title);
    if (!listSeen) { body.innerHTML = '<p>তালিকাটা এখনো লোড হয়নি — পাতাটা একবার রিফ্রেশ করে আবার চাপুন।</p>'; return; }
    body.innerHTML = '<p>পুরো তালিকা (সব পাতা) দেখা হচ্ছে…</p>';
    editWait = listSeen.key;
    window.postMessage({dhListFetchAll: listSeen.key}, location.origin);
    clearTimeout(editTimer);
    editTimer = setTimeout(() => { if (editWait) { editWait = null; body.innerHTML = '<p>সার্ভার থেকে উত্তর আসেনি — একটু পরে আবার চেষ্টা করুন।</p>'; } }, 90000);
  }
  // name matching: ignores spaces, dots, case and titles (মোঃ, MD …); Bangla or English, any part of the name
  const nameNorm = s => String(s ?? '').normalize('NFC').toLowerCase()
    .replace(/(^|\s)(মোঃ|মোছাঃ|মোসাঃ|মোসাম্মৎ|মোছাম্মৎ|md|mst|most|mrs|mr)\.?(?=\s|$)/g, ' ').replace(/[\s.\-_,()]+/g, '');
  function nameMatches(items, q) {
    const F = items.map(flatItem);
    const keys = [...new Set(F.slice(0, 200).flatMap(Object.keys))];
    const idKey = keys.find(k => /application.?(id|no)|app.?(id|no)|tracking/i.test(k) && F.some(x => /\d{6,}/.test(String(x[k] ?? '')))) ||
      keys.find(k => F.slice(0, 50).every(x => /^\d{8,12}$/.test(digits(String(x[k] ?? ''))))) || keys.find(k => /^id$/i.test(k));
    // the person's own names (not the collector's or the supervisor's)
    const nameKeys = keys.filter(k => /name/i.test(k) && !/user|collector|created|updated|supervisor|entry|program|union|upazila|district|division|ward|bank|branch|village/i.test(k) &&
      F.some(x => typeof x[k] === 'string' && /\D/.test(x[k])));
    const colKey = keys.find(k => /collector|created_by.*name|entry.*name|user.*name/i.test(k) && F.some(x => typeof x[k] === 'string'));
    const nq = nameNorm(q);
    const out = [];
    F.forEach((x, i) => {
      const hit = nameKeys.map(k => String(x[k] ?? '')).find(v => v && nameNorm(v).includes(nq));
      if (hit) out.push({i, id: idKey ? digits(String(x[idKey])).replace(/\D/g, '') : '', name: hit, others: nameKeys.map(k => String(x[k] ?? '')).filter(v => v && v !== hit && /\D/.test(v)).slice(0, 1).join(''), col: colKey ? String(x[colKey] ?? '') : ''});
    });
    return {list: out, nameKeys};
  }
  // ── results shown in the site's OWN table (hook.js puts the rows into the table's data; the site draws them) ──
  let shownAt = 0, srReq = 0;
  const siteSearchButton = () => [...document.querySelectorAll('.family-card-main button')]
    .find(x => !x.closest('#dh-panel, #dh-report, #dh-edit-box, #dh-shown, .v-dialog') && /অনুসন্ধান|সার্চ|search/i.test(x.innerText || ''));
  function showInTable(list, label) {
    return new Promise(res => {
      if (!listSeen || !list.length) return res(false);
      const req = ++srReq;
      const h = e => {
        if (e.source !== window || !e.data || !e.data.dhShownRows || e.data.dhShownRows.req !== req) return;
        window.removeEventListener('message', h); clearTimeout(t);
        if (!e.data.dhShownRows.ok) return res(false);
        document.getElementById('dh-edit-box')?.remove();
        shownBar(label);
        res(true);
      };
      window.addEventListener('message', h);
      const t = setTimeout(() => { window.removeEventListener('message', h); res(false); }, 2500);
      // all matches: hook.js shows them page by page (the table's own paging), so even thousands stay fast
      window.postMessage({dhShowRows: {key: listSeen.key, idx: list.map(x => x.i), req}}, location.origin);
    });
  }
  // leave results mode: hook.js stops answering, the site loads its normal list again
  function backToNormal(reload) {
    window.postMessage({dhShowClear: true}, location.origin);
    document.getElementById('dh-shown')?.remove();
    if (chkMode !== 'all') { chkMode = 'all'; clearTimeout(timer); timer = setTimeout(apply, 100); }
    // the stop message reaches hook.js (page world) asynchronously — press অনুসন্ধান only after it has arrived
    if (reload) setTimeout(() => { const s = siteSearchButton(); if (s) s.click(); else location.reload(); }, 120);
  }
  window.addEventListener('message', e => { if (e.source === window && e.data && e.data.dhServedEnd) backToNormal(false); });
  function shownBar(label) {
    shownAt = Date.now();
    let b = document.getElementById('dh-shown');
    if (!b) {
      b = document.createElement('div'); b.id = 'dh-shown'; b.setAttribute('role', 'status');
      const host = document.querySelector('.family-card-main .v-data-table');
      if (host && host.parentNode) host.parentNode.insertBefore(b, host); else document.body.prepend(b);
    }
    b.innerHTML = `<span>${label}</span><button type="button">✕ সাধারণ তালিকায় ফিরুন</button>`;
    b.querySelector('button').onclick = () => backToNormal(true);
  }
  // the site loaded its normal list again (page change, filter, search): the bar is no longer true
  window.addEventListener('message', e => {
    if (!(e.source === window && e.data && e.data.dhListSeen && Date.now() - shownAt > 1500)) return;
    const bar = document.getElementById('dh-shown');
    if (bar) { bar.remove(); if (chkMode !== 'all') { chkMode = 'all'; clearTimeout(timer); timer = setTimeout(apply, 100); } }
  });
  // 👪 any household member: their names (Bangla / English) and ID numbers come from the checks (kn_index), so applications
  // not yet checked — or checked before member IDs were kept — are checked first
  const memberHit = (e, q) => {
    const nq = nameNorm(q), dq = digits(q).replace(/\D/g, ''), byId = /^\d{4,}$/.test(dq) && !/\D/.test(digits(q).replace(/[\s\-]/g, ''));
    return (e.members || []).filter(m => byId ? m.id && m.id.includes(dq) : [m.n, m.e].some(v => v && nameNorm(v).includes(nq)));
  };
  const memberIdsKept = e => (e.members || []).every(m => 'id' in m);
  // 🔒 permanent ones are never checked again, so their members are read straight from the site's data (kept on this
  // device only, kn_members); the check result and the lock stay as they are
  let knMembers = null;
  const memOf = id => (knIndex[id] && memberIdsKept(knIndex[id]) ? knIndex[id].members : null) || (knMembers && knMembers[id]) || null;
  const deepKey = (o, k) => { if (!o || typeof o !== 'object') return null; if (k in o) return o[k]; for (const v of Object.values(o)) { const f = deepKey(v, k); if (f) return f; } return null; };
  async function lockedMembers(F, K, ids, onEach, run) {
    const T = (pidTpl && pidTpl.path === location.pathname) ? pidTpl : await previewTemplate(F, K);
    if (T && !pidTpl) pidTpl = {...T, path: location.pathname};
    if (!T) return;
    const rel = r => !r ? '' : typeof r === 'object' ? (r.name_bn || r.name || r.name_en || '') : String(r);
    for (const id of ids) {
      if (run && run.stop) return;
      const x = F.find(z => K.idOf(z, K.idKey) === id), pid = x && x[T.pidKey];
      if (pid == null) continue;
      const r = await fetchApp(String(pid));
      try {
        const fm = deepKey(JSON.parse(r.text || 'null'), 'family_members');
        if (!Array.isArray(fm)) continue;
        knMembers[id] = fm.map(m => ({n: m.name_bn || m.name_en || '', e: m.name_en || '', r: rel(m.relationship), id: digits(m.verification_number || '').replace(/\D/g, '')}));
        await chrome.storage.local.set({kn_members: knMembers});
        onEach();
      } catch (e) { /* not readable: skipped */ }
    }
  }
  // 👤 আবেদনকারী: the applicant's name, from the list itself (no checks needed)
  async function showNames({items, error}, q) {
    const body = editBox(`👤 "${q}" — আবেদনকারীর নাম`);
    if (!items) { body.innerHTML = `<p>পুরো তালিকা আনা যায়নি${error ? ' (' + esc(error) + ')' : ''}।</p>`; return; }
    const {list, nameKeys} = nameMatches(items, q);
    if (!nameKeys.length) { body.innerHTML = '<p>সাইটের তথ্যে নামের ঘর পাওয়া যায়নি।</p>'; return; }
    if (!list.length) { body.innerHTML = `<p>${toBn(items.length)}টি আবেদনের মধ্যে "${esc(q)}" নামে কোনো আবেদনকারী পাওয়া যায়নি। পরিবারের অন্য কেউ হলে "👪 সদস্য" চাপুন।</p>`; return; }
    if (await showInTable(list, `👤 "${esc(q)}" নামে <b>${toBn(list.length)}টি</b> আবেদন — পুরো তালিকা (${toBn(items.length)}টি) থেকে`)) return;
    body.innerHTML = `<p>${toBn(items.length)}টি আবেদনের মধ্যে <b>${toBn(list.length)}টি মিলেছে</b>। আইডি চাপলে সাইটের নিজের সার্চে সেটি বসিয়ে খোঁজা হবে।</p>
      <ol>${list.slice(0, 300).map(x => `<li><button type="button" class="id" data-id="${esc(x.id)}">${toBn(x.id)}</button> ${esc(x.name)}${x.others ? ` <span class="dh-muted">/ ${esc(x.others)}</span>` : ''}${x.col ? ` <span class="dh-muted">· ${esc(x.col)}</span>` : ''}</li>`).join('')}</ol>`;
    body.querySelectorAll('button.id').forEach(b => b.onclick = () => serverSearch(b.dataset.id));
  }
  // 👪 সদস্য: results in their own box (the site may reload its table while checks run), filled LIVE: each application
  // is added the moment it is read/checked; "📋 টেবিলে দেখান" puts the matches into the site's table any time
  function memBox(title) {
    let b = document.getElementById('dh-mem-box');
    if (!b) {
      b = document.createElement('section'); b.id = 'dh-mem-box'; b.setAttribute('role', 'dialog');
      b.innerHTML = '<header><b class="t"></b><button type="button" class="x" aria-label="বন্ধ">✕</button></header><div class="body"></div>';
      b.querySelector('.x').onclick = () => { b.remove(); memRun && (memRun.stop = true); };
      const P = document.getElementById('dh-panel');       // in the page, right under the toolbar
      if (P) P.after(b); else document.body.appendChild(b);
    }
    b.querySelector('.t').textContent = title; b.setAttribute('aria-label', title);
    return b.querySelector('.body');
  }
  let memRun = null;
  function findMember(q) {
    q = String(q || '').trim();
    if (q.length < 2) { memBox('👪 সদস্য খোঁজা').innerHTML = '<p>অন্তত ২টি অক্ষর লিখুন।</p>'; return; }
    if (memRun) memRun.stop = true;
    startFinder('member', q, `👪 "${q}" — সদস্য খোঁজা`);
  }
  async function showMembers({items, error}, q) {
    document.getElementById('dh-edit-box')?.remove();
    const title = `👪 "${q}" — পরিবারের সদস্য`;
    const out = () => memBox(title);
    if (!items) { out().innerHTML = `<p>পুরো তালিকা আনা যায়নি${error ? ' (' + esc(error) + ')' : ''}।</p>`; return; }
    const run = memRun = {stop: false};
    const F = items.map(flatItem), K = fieldKeys(F);
    if (!K.idKey) { out().innerHTML = '<p>সাইটের তথ্যে আবেদন আইডির ঘর পাওয়া যায়নি।</p>'; return; }
    if (!knMembers) knMembers = (await chrome.storage.local.get('kn_members')).kn_members || {};
    const idAt = i => K.idOf(F[i], K.idKey);
    const need = F.map((x, i) => idAt(i)).filter(id => id && !memOf(id));
    const toCheck = new Set(need.filter(id => !knDone[id])), locked = need.filter(id => knDone[id]);
    let done = false, last = [], drawnKey = null;
    const draw = () => {
      if (run.stop || memRun !== run) return;
      const list = [];
      F.forEach((x, i) => {
        const id = idAt(i), ms = id && memOf(id);
        if (!ms) return;
        const hits = memberHit({members: ms}, q);
        if (hits.length) list.push({i, id, name: (knIndex[id] || {}).name || (ms.find(m => m.r === 'নিজ') || ms[0] || {}).n || '', hits});
      });
      last = list;
      const left = need.filter(id => !memOf(id)).length;
      const key = list.map(x => x.i).join(',') + '|' + left + '|' + done;
      if (key === drawnKey && document.getElementById('dh-mem-box')) return;
      drawnKey = key;
      const prog = !left ? `${toBn(items.length)}টি আবেদনের সবগুলো দেখা হয়েছে।`
        : done ? `${toBn(left)}টি আবেদনের সদস্য পড়া যায়নি (চেক ব্যর্থ বা থামানো)।`
        : `<b>খোঁজা চলছে…</b> আরও ${toBn(left)}টি আবেদন বাকি — মিল পেলেই নিচে যোগ হবে।`;
      const body = out();
      body.innerHTML = `<p class="dh-mem-prog">${prog}</p>` +
        (list.length ? `<p><b>${toBn(list.length)}টি আবেদনে মিলেছে</b> <button type="button" class="dh-chip2" data-a="table">📋 টেবিলে দেখান</button></p>
          <ol class="dh-mem-list">${list.slice(0, 300).map(x => `<li><button type="button" class="id" data-id="${esc(x.id)}" title="সাইটের সার্চে এই আবেদন">${toBn(x.id)}</button> <span class="dh-muted">আবেদনকারী:</span> ${esc(x.name)}
            ${x.hits.map(m => `<div class="dh-mem-hit">👪 <b>${esc(m.n || m.e)}</b>${m.e && m.n && m.e !== m.n ? ` <span class="dh-muted">/ ${esc(m.e)}</span>` : ''} · ${esc(m.r || 'সদস্য')}${m.id ? ` · <span class="dh-muted">${toBn(m.id)}</span>` : ''}</div>`).join('')}</li>`).join('')}</ol>`
          : `<p>${left && !done ? 'এখনো ' : ''}"${esc(q)}" নামে বা নম্বরে কোনো সদস্য পাওয়া যায়নি।${done ? ' বানান একটু ছোট করে (যেমন নামের প্রথম অংশ) আবার চেষ্টা করুন।' : ''}</p>`);
      body.querySelectorAll('button.id').forEach(b => b.onclick = () => serverSearch(b.dataset.id));
      const tb = body.querySelector('[data-a="table"]');
      if (tb) tb.onclick = () => showInTable(last, `👪 "${esc(q)}" — <b>${toBn(last.length)}টি</b> আবেদনে সদস্য মিলেছে`);
    };
    draw();
    const tick = setInterval(draw, 1200);
    try {
      // the members of 🔒 ones first (quick: only their data is read, no check), then the unchecked ones are checked
      if (locked.length) await lockedMembers(F, K, locked, draw, run);
      if (toCheck.size && !run.stop) {
        await checkItems(F.filter(x => toCheck.has(K.idOf(x, K.idKey))), K, title, true);
        document.getElementById('dh-edit-box')?.remove();
        await sleep(2000);
      }
    } finally { clearInterval(tick); }
    done = true; draw();
  }
  // ── 📅 date buttons on application lists: search the WHOLE list by জমার তারিখ (like the name search) ──
  const DP_NAME = {today: 'আজ', yday: 'গতকাল', 7: 'গত ৭ দিন', 30: 'গত ৩০ দিন'};
  const dayStr = t => { const d = new Date(t); return toBn(d.getDate()) + ' ' + MONTHS[d.getMonth()][0] + ' ' + toBn(d.getFullYear()); };
  function dateAcrossList() {
    if (L.ver == null) return;                                   // drafts: the date bar filters this page (সর্বশেষ আপডেট)
    const rng = listRange();
    if (!rng) {                                                  // "সব": back to the site's normal list
      const bar = document.getElementById('dh-shown');
      if (bar && bar.dataset.mode === 'date') backToNormal(true);
      return;
    }
    const label = S.dp === 'custom' ? (S.dpf === S.dpt || !S.dpt ? dayStr(rng[0]) : dayStr(rng[0]) + ' – ' + dayStr(rng[1] - 864e5)) : DP_NAME[S.dp] || '';
    startFinder('date', {rng, label}, `📅 ${label} — জমার তারিখে খোঁজা`);
  }

  const anyTime = v => {
    if (v == null || v === '' || typeof v === 'boolean') return NaN;
    if (typeof v === 'number') return v > 1e12 ? v : v > 1e9 ? v * 1000 : NaN;
    const s = digits(String(v)).trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/);
    if (m) { const t = Date.parse(s.includes('T') || /Z$|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T')); return isNaN(t) ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime() : t; }
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1]).getTime();
    return /[a-zA-Zঀ-৿]/.test(s) ? parseDate(String(v)) : NaN;
  };
  const sameDay = (a, b) => { const x = new Date(a), y = new Date(b); return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate(); };
  function dateMatches(items, rng) {
    const F = items.map(flatItem);
    const keys = [...new Set(F.slice(0, 200).flatMap(Object.keys))];
    const dom = new Map(getRows().map(r => info(r)).filter(i => i.id && !isNaN(i.sub)).map(i => [i.id, i.sub]));
    const idOf = (x, k) => digits(String(x[k] ?? '')).replace(/\D/g, '');
    let idKey = null, best = 0;
    keys.forEach(k => { const c = F.filter(x => dom.has(idOf(x, k))).length; if (c > best) { best = c; idKey = k; } });
    if (!idKey) idKey = keys.find(k => /application.?(id|no)|app.?(id|no)|tracking/i.test(k)) || keys.find(k => /^id$/i.test(k));
    // the submission-date field: values are dates, and they agree with the table's জমার তারিখ for the rows on screen
    const sample = F.slice(0, 120);
    let dateKey = null, bestScore = -1;
    keys.filter(k => !/birth|dob|জন্ম/i.test(k)).forEach(k => {
      const parsed = sample.filter(x => !isNaN(anyTime(x[k]))).length;
      if (parsed < sample.length * 0.6) return;
      let agree = 0, seen = 0;
      F.forEach(x => { const d = dom.get(idOf(x, idKey)); if (d == null) return; seen++; if (sameDay(anyTime(x[k]), d)) agree++; });
      let score = seen ? agree / seen : 0;
      if (/submit|applied|apply|জমা/i.test(k)) score += 0.08;
      else if (/created/i.test(k)) score += 0.04;
      if (/update|modified|verif|approv|reject/i.test(k)) score -= 0.05;
      if (score > bestScore) { bestScore = score; dateKey = k; }
    });
    if (!dateKey) return {list: [], dateKey: null};
    const list = [];
    F.forEach((x, i) => { const t = anyTime(x[dateKey]); if (!isNaN(t) && t >= rng[0] && t < rng[1]) list.push({i, id: idKey ? idOf(x, idKey) : ''}); });
    return {list, dateKey};
  }
  async function showDates({items, error}, q) {
    const body = editBox(`📅 ${q.label} — জমার তারিখে খোঁজা`);
    if (!items) { body.innerHTML = `<p>পুরো তালিকা আনা যায়নি${error ? ' (' + esc(error) + ')' : ''}।</p>`; return; }
    const {list, dateKey} = dateMatches(items, q.rng);
    if (!dateKey) { body.innerHTML = '<p>সাইটের তথ্যে জমার তারিখের ঘর পাওয়া যায়নি।</p>'; return; }
    if (!list.length) { body.innerHTML = `<p>${toBn(items.length)}টি আবেদনের মধ্যে ${esc(q.label)} জমা হওয়া কোনো আবেদন নেই।</p>`; return; }
    if (await showInTable(list, `📅 ${esc(q.label)} জমা: <b>${toBn(list.length)}টি</b> আবেদন — পুরো তালিকা (${toBn(items.length)}টি) থেকে`)) {
      const bar = document.getElementById('dh-shown'); if (bar) bar.dataset.mode = 'date';
      return;
    }
    body.innerHTML = `<p>${toBn(items.length)}টি আবেদনের মধ্যে ${esc(q.label)} জমা <b>${toBn(list.length)}টি</b>। আইডি চাপলে সাইটের নিজের সার্চে সেটি আসবে।</p>
      <ol>${list.slice(0, 300).map(x => `<li><button type="button" class="id" data-id="${esc(x.id)}">${toBn(x.id)}</button></li>`).join('')}</ol>`;
    body.querySelectorAll('button.id').forEach(b => b.onclick = () => serverSearch(b.dataset.id));
  }
  // ── "চেক" filter: applications checked / not yet checked in খানা নিরীক্ষা, from the WHOLE list (all pages) ──
  let chkMode = 'all';
  const chkName = mode => mode.startsWith('tag:') ? '🏷 ' + ({reg_any: 'নিবন্ধনে সমস্যা', ph_any: 'ফোনে সমস্যা'}[mode.slice(4)] || (TAG[mode.slice(4)] || {}).t || '')
    : ({yes: '✔ চেক হয়েছে', no: '✖ চেক হয়নি', nodone: '🙈 স্থায়ী বাদে', done: '🔒 স্থায়ী'}[mode]);
  function chkFilter(mode) {
    chkMode = mode;
    apply();
    if (mode === 'all') {
      const bar = document.getElementById('dh-shown');
      if (bar && bar.dataset.mode === 'chk') backToNormal(true);
      return;
    }
    startFinder('chk', mode, chkName(mode));
  }
  function chkMatches(items, mode) {
    const F = items.map(flatItem);
    const keys = [...new Set(F.slice(0, 200).flatMap(Object.keys))];
    const onScreen = new Set(getRows().map(r => info(r).id).filter(Boolean));
    const idOf = (x, k) => digits(String(x[k] ?? '')).replace(/\D/g, '');
    let idKey = null, best = 0;
    keys.forEach(k => { const c = F.filter(x => onScreen.has(idOf(x, k))).length; if (c > best) { best = c; idKey = k; } });
    if (!idKey) idKey = keys.find(k => /application.?(id|no)|app.?(id|no)|tracking/i.test(k));
    if (!idKey) return null;
    const list = [];
    const ok = id => mode.startsWith('tag:') ? hasTag(id, mode.slice(4)) : mode === 'yes' ? !!knIndex[id] : mode === 'no' ? !knIndex[id] && !knDone[id] : mode === 'done' ? !!knDone[id] : !knDone[id];
    F.forEach((x, i) => { const id = idOf(x, idKey); if (ok(id)) list.push({i, id}); });
    return list;
  }
  async function showChk({items, error}, mode) {
    const name = chkName(mode);
    const body = editBox(name);
    if (!items) { body.innerHTML = `<p>পুরো তালিকা আনা যায়নি${error ? ' (' + esc(error) + ')' : ''}।</p>`; return; }
    const list = chkMatches(items, mode);
    if (!list) { body.innerHTML = '<p>সাইটের তথ্যে আবেদন আইডির ঘর পাওয়া যায়নি।</p>'; return; }
    if (!list.length) { body.innerHTML = `<p>${toBn(items.length)}টি আবেদনের মধ্যে ${mode === 'yes' ? 'কোনোটিই এখনো চেক করা হয়নি' : mode === 'done' ? 'কোনোটিই স্থায়ী চিহ্নিত নয়' : mode === 'nodone' ? 'সবগুলোই স্থায়ী চিহ্নিত' : 'সবগুলোই চেক করা হয়েছে'}।</p>`; return; }
    if (await showInTable(list, `${name}: <b>${toBn(list.length)}টি</b> আবেদন — পুরো তালিকা (${toBn(items.length)}টি) থেকে`)) {
      const bar = document.getElementById('dh-shown'); if (bar) bar.dataset.mode = 'chk';
      return;
    }
    body.innerHTML = `<p>${toBn(items.length)}টি আবেদনের মধ্যে ${name} <b>${toBn(list.length)}টি</b>। আইডি চাপলে সাইটের নিজের সার্চে সেটি আসবে।</p>
      <ol>${list.slice(0, 300).map(x => `<li><button type="button" class="id" data-id="${esc(x.id)}">${toBn(x.id)}</button></li>`).join('')}</ol>`;
    body.querySelectorAll('button.id').forEach(b => b.onclick = () => serverSearch(b.dataset.id));
  }
  // ── 🖨 মন্তব্যসহ প্রিন্ট: applications on THIS page that have a comment (the site's মন্তব্য, or your 📝 note),
  //    many per A4 page (landscape), for field visits. Printed from this tab (a hidden frame), no new tab. ──
  let itReq = 0;
  const siteItems = () => new Promise(res => {
    if (!listSeen) return res([]);
    const req = ++itReq;
    const h = e => { if (e.source === window && e.data && e.data.dhItemsReply && e.data.dhItemsReply.req === req) { window.removeEventListener('message', h); clearTimeout(t); res(e.data.dhItemsReply.items || []); } };
    window.addEventListener('message', h);
    const t = setTimeout(() => { window.removeEventListener('message', h); res([]); }, 1500);
    window.postMessage({dhItems: {key: listSeen.key, req}}, location.origin);
  });
  // 🧾 every not-yet-checked application on this page, one after another (progress box with থামান)
  function checkPage() {
    const ids = getRows().filter(r => !r.hidden).map(r => info(r).id).filter(id => id && !knIndex[id]);
    if (!ids.length) { editBox('🧾 এই পাতার সব চেক').innerHTML = '<p>এই পাতার সব আবেদন আগেই চেক করা হয়েছে। আবার চেক করতে কোনো সারির চেক-লেবেলে চাপুন।</p>'; return; }
    if (batchRun) { editBox('🧾 এই পাতার সব চেক').innerHTML = '<p>আগের চেক চলছে — শেষ হলে আবার চাপুন, বা নিচের বাক্সে থামান।</p>'; return; }
    document.getElementById('dh-edit-box')?.remove();
    batchCheck(ids);
  }
  // ── 🖨 প্রিন্ট: options first — which applications (only those with a comment/note, or all) and from where
  //    (this page, or a range of the whole list such as ১–২০০). Many per A4 page, sorted by collector, then village. ──
  function printRemarks() {
    const body = editBox('🖨 প্রিন্ট');
    let last = {};
    try { last = JSON.parse(localStorage.getItem('dh_printOpt') || '{}'); } catch (e) { last = {}; }
    const total = listSeen ? listSeen.total : null;
    body.innerHTML = `<form class="dh-printf">
      <fieldset><legend>কোনগুলো</legend>
        ${Object.entries(PRINT_WHICH).map(([v, [t]]) => `<label><input type="radio" name="which" value="${v}" ${(last.which in PRINT_WHICH ? last.which : 'rem') === v ? 'checked' : ''}> ${t}</label>`).join('')}
      </fieldset>
      <fieldset><legend>কোথা থেকে</legend>
        <label><input type="radio" name="src" value="page" ${last.src !== 'range' ? 'checked' : ''}> এই পাতা (${toBn(getRows().filter(r => !r.hidden).length)}টি)</label>
        <label><input type="radio" name="src" value="range" ${last.src === 'range' ? 'checked' : ''}> পুরো তালিকার ক্রম${total != null ? ` (মোট ${toBn(total)}টি)` : ''}:
          <input type="number" name="from" min="1" value="${esc(last.from || 1)}" aria-label="থেকে"> থেকে <input type="number" name="to" min="1" value="${esc(last.to || 200)}" aria-label="পর্যন্ত"> পর্যন্ত</label>
      </fieldset>
      <label class="chkfirst"><input type="checkbox" name="check" ${last.check ? 'checked' : ''}> আগে চেক করুন — এর মধ্যে যেগুলো এখনো চেক হয়নি (অসঙ্গতি ও সদস্য পূর্ণ থাকবে)</label>
      <p class="dh-muted">ক্রম মানে সাইটের তালিকায় যে ক্রমে আছে (১–৫০ প্রথম পাতা, ৫১–১০০ দ্বিতীয় পাতা …), সাইটের এখনকার ফিল্টারসহ। প্রিন্টে গ্রাম → ওয়ার্ড → তথ্যসংগ্রাহক অনুযায়ী সাজানো থাকবে। পিডিএফ চাইলে প্রিন্ট বাক্সে "Save as PDF" বেছে নিন।</p>
      <div class="acts"><button type="submit" class="dh-chip2 pri">🖨 প্রিন্ট</button></div>
    </form>`;
    const f = body.querySelector('form');
    f.from.onfocus = f.to.onfocus = () => { f.src.value = 'range'; };
    f.onsubmit = e => {
      e.preventDefault();
      const opt = {which: f.which.value, src: f.src.value, check: f.check.checked, from: Math.max(1, +f.from.value || 1), to: Math.max(1, +f.to.value || 1)};
      if (opt.to < opt.from) [opt.from, opt.to] = [opt.to, opt.from];
      try { localStorage.setItem('dh_printOpt', JSON.stringify(opt)); } catch (err) { /* ignore */ }
      if (opt.src === 'page') { document.getElementById('dh-edit-box')?.remove(); printPage(opt); }
      else startFinder('print', opt, '🖨 প্রিন্ট — পুরো তালিকা আনা হচ্ছে');
    };
  }

  // which field of the site's data is which — learned from the rows on screen where possible
  const VER_LABEL = {yes: 'যাচাইকৃত', not: 'যাচাই হয়নি', edit: 'সংশোধিত', rej: 'প্রত্যাখ্যাত'};
  function fieldKeys(F) {
    const keys = [...new Set(F.slice(0, 300).flatMap(Object.keys))];
    const str = v => (v == null ? '' : String(v)).trim();
    const dom = getRows().map(r => ({r, i: info(r)})).filter(d => d.i.id);
    const ids = new Set(dom.map(d => d.i.id));
    const idOf = (x, k) => digits(str(x[k])).replace(/\D/g, '');
    let idKey = null, best = 0;
    keys.forEach(k => { const c = F.filter(x => ids.has(idOf(x, k))).length; if (c > best) { best = c; idKey = k; } });
    if (!idKey) idKey = keys.find(k => /application.?(id|no)|app.?(id|no)|tracking/i.test(k)) || null;
    const byId = new Map(); if (idKey) F.forEach(x => { const id = idOf(x, idKey); if (id && !byId.has(id)) byId.set(id, x); });
    const pairs = dom.map(d => [d, byId.get(d.i.id)]).filter(p => p[1]);
    const bestKey = test => { let bk = null, bs = 0; keys.forEach(k => { let s = 0; pairs.forEach(([d, x]) => { try { if (test(d, x[k])) s++; } catch (e) { /* ignore */ } }); if (s > bs) { bs = s; bk = k; } }); return bs ? bk : null; };
    const has = re => keys.find(k => re.test(k) && F.some(x => str(x[k])));
    const nameKey = bestKey((d, v) => v != null && norm(String(v)) === norm(cell(d.r, 'name').split('\n')[0])) || has(/name_?bn|bn_?name|applicant.*name/i);
    const colKey = bestKey((d, v) => v != null && d.i.col && normCol(String(v)) === d.i.col) || has(/collector|created_by.*name|entry.*name|user.*name/i);
    const dateKey = bestKey((d, v) => !isNaN(d.i.sub) && sameDay(anyTime(v), d.i.sub)) || has(/submit|applied|created/i);
    // verification status: values whose pattern agrees with the table's যাচাই অবস্থা
    let verKey = null, verMap = null, vbest = 0;
    keys.filter(k => k !== idKey).forEach(k => {
      const vals = new Set(F.map(x => String(x[k]))); if (vals.size > 12) return;
      const by = new Map(); pairs.forEach(([d, x]) => { const v = String(x[k]), m = by.get(v) || {}; m[d.i.ver] = (m[d.i.ver] || 0) + 1; by.set(v, m); });
      const map = new Map(); let agree = 0;
      by.forEach((m, v) => { const [top, n] = Object.entries(m).sort((p, q) => q[1] - p[1])[0]; map.set(v, top); agree += n; });
      let sc = pairs.length >= 3 ? agree / pairs.length : 0;
      if (/verif|status|যাচাই/i.test(k)) sc += 0.05; if (vals.size > 1) sc += 0.02;
      if (sc > vbest) { vbest = sc; verKey = k; verMap = map; }
    });
    if (vbest < 0.9) verKey = keys.find(k => /verif.*status|status/i.test(k)) || null;
    return {keys, idKey, idOf, nameKey, colKey, dateKey, verKey, verMap,
      cKey: has(/remark|comment|feedback|reason|note|মন্তব্য/i),
      wKey: keys.find(k => /ward/i.test(k) && !/name_en/i.test(k) && F.some(x => /\d|[০-৯]/.test(str(x[k])))),
      vKey: has(/village|gram|mouza|para|mohalla|address|ঠিকানা|গ্রাম/i),
      nKey: keys.find(k => /(^|[._])(nid|nid_?no|national_?id|nid_?number|verification_?number)$|এনআইডি/i.test(k) && F.some(x => /\d{10,}/.test(digits(str(x[k]))))),
      bKey: keys.find(k => /(^|[._])(dob|date_?of_?birth|birth_?date)$|জন্ম/i.test(k) && F.some(x => str(x[k]))),
      mKey: keys.find(k => /member.*(count|total|number|no)|total.*member|family.*(size|count)|সদস্য/i.test(k) && F.some(x => /^\d{1,2}$/.test(digits(str(x[k]))))),
      hKey: keys.find(k => /husband|spouse|স্বামী/i.test(k) && /name|bn|^[^.]*$/i.test(k) && F.some(x => /\D/.test(str(x[k])))),
      fKey: keys.find(k => /father|পিতা/i.test(k) && F.some(x => /\D/.test(str(x[k])))),
      moKey: keys.find(k => /mobile|phone|মোবাইল/i.test(k) && !/collector|user|entry|created|updated|supervisor/i.test(k) && F.some(x => /01\d{9}/.test(digits(str(x[k]))))),
      phKey: keys.find(k => /(applicant.*(image|photo|picture))|^(image|photo|picture)$/i.test(k) && F.some(x => /^(https?:|\/)/.test(str(x[k]))))};
  }
  const strv = v => (v == null ? '' : String(v)).trim();
  const dobText = v => { const s = strv(v); if (!s) return ''; const t = Date.parse(s); return /^\d{4}-\d{2}-\d{2}/.test(s) && !isNaN(t) ? toBn(ymd(t).split('-').reverse().join('-')) : s; };
  const wardOf = v => { const s = strv(v); return s ? toBn(digits(s).replace(/\D/g, '') || s) : ''; };
  // which applications go on the print: [label, test] — "মন্তব্য" = the site's comment or your 📝 note;
  // the status words follow the site's যাচাই অবস্থা (যাচাইকৃত নয় = "যাচাই হয়নি"; সংশোধিত and প্রত্যাখ্যাত have their own option)
  const hasRem = x => !!(x.site || x.note);
  const PRINT_WHICH = {
    remYes: ['মন্তব্য + যাচাইকৃত', x => hasRem(x) && x.ver === 'yes'],
    remNo: ['মন্তব্য + যাচাইকৃত নয়', x => hasRem(x) && x.ver === 'not'],
    rem: ['মন্তব্য (সব)', x => hasRem(x)],
    yes: ['সব যাচাইকৃত', x => x.ver === 'yes'],
    no: ['সব যাচাইকৃত নয়', x => x.ver === 'not'],
    rejEdit: ['সব প্রত্যাখ্যাত ও সংশোধিত', x => x.ver === 'rej' || x.ver === 'edit'],
    all: ['সব আবেদন', () => true],
  };
  const printFilter = opt => (PRINT_WHICH[opt.which] || PRINT_WHICH.rem)[1];
  // one printable row from the site's data (+ the table row when it is on screen, + the check result, + your note)
  function printRow(x, K, r) {
    const i = r ? info(r) : null;
    const id = i ? i.id : (K.idKey ? K.idOf(x, K.idKey) : '');
    const k = knIndex[id], note = knNotes[id];
    let status = i ? cell(r, 'ver').split('\n')[0] : '', ver = i ? i.ver : '';
    if (K.verKey && (!status || !ver)) {
      const v = String(x[K.verKey]); const s = (K.verMap && K.verMap.get(v)) || verText(x[K.verKey]);
      if (!ver) ver = s || '';
      if (!status) status = VER_LABEL[s] || (/^\d+$/.test(v) ? '' : v);
    }
    if (!ver && status) ver = verText(status) || '';
    let date = i ? cell(r, 'sub').split('\n')[0] : '';
    if (!date && K.dateKey) { const t = anyTime(x[K.dateKey]); date = isNaN(t) ? strv(x[K.dateKey]) : dayStr(t); }
    const wardRaw = (k && k.ward != null) ? k.ward : (K.wKey ? x[K.wKey] : '');
    return {
      id, name: (r ? cell(r, 'name').split('\n')[0] : '') || strv(K.nameKey ? x[K.nameKey] : ''),
      col: (i && i.col) || normCol(strv(K.colKey ? x[K.colKey] : '')),
      nid: (i && i.idType === 'NID' && i.nid) || (K.nKey ? digits(strv(x[K.nKey])).replace(/\D/g, '') : '') || (k && k.nid) || (i && i.nid) || '',
      dob: (r ? cell(r, 'dob').split('\n')[0] : '') || (K.bKey ? dobText(x[K.bKey]) : '') || (k && k.dob) || '',
      village: (k && k.village) || strv(K.vKey ? x[K.vKey] : ''), ward: wardOf(wardRaw),
      date, status, ver, site: strv(K.cKey ? x[K.cKey] : '') || (i ? strv(i.remark).replace(/^[-—–.\s]+$/, '') : ''),
      note: note ? note.text : '', tags: tagText(id), checked: k || null,
      members: k && Array.isArray(k.members) ? k.members : null,
      husband: (k && k.husband) || strv(K.hKey ? x[K.hKey] : ''), father: (k && k.father) || strv(K.fKey ? x[K.fKey] : ''),
      mobile: digits((k && k.mobile) || strv(K.moKey ? x[K.moKey] : '')).replace(/\D/g, ''), photo: strv(K.phKey ? x[K.phKey] : ''),
      mcount: k && Array.isArray(k.members) ? k.members.length : (K.mKey ? +digits(strv(x[K.mKey])) || null : null),
    };
  }
  // the applicant photos saved by খানা নিরীক্ষা (small thumbnails), else the site's own photo address
  async function addThumbs(list) {
    let th = {};
    try { th = await chrome.storage.local.get(list.flatMap(x => ['kn_ph_' + x.id, 'kn_sg_' + x.id, 'kn_hs_' + x.id])); } catch (e) { th = {}; }
    list.forEach(x => { x.photoSrc = th['kn_ph_' + x.id] || (x.photo ? new URL(x.photo, location.href).href : ''); x.signSrc = th['kn_sg_' + x.id] || ''; x.houseSrc = th['kn_hs_' + x.id] || ''; });
  }
  // ── checking applications that are NOT on this page (whole list / a print range) ──
  // Each needs its preview address. From a few rows on screen the helper learns which field of the site's data holds
  // the preview's id, and the address pattern (e.g. "/preview/{pid}"); every other row's address follows from that.
  async function previewTemplate(F, K) {
    const rows = getRows().filter(r => !r.hidden).slice(0, 4);
    for (const r of rows) {
      const id = info(r).id, href = await previewHref(r);
      if (!href) continue;
      const pid = decodeURIComponent(new URL(href, location.href).pathname.split('/').filter(Boolean).pop() || '');
      const x = F.find(z => K.idKey && K.idOf(z, K.idKey) === id);
      if (!x || !pid) continue;
      const pidKey = Object.keys(x).find(k => String(x[k]) === pid);
      if (pidKey) return {pidKey, tpl: href.split('#')[0].split(pid).join('{pid}')};
    }
    return null;
  }
  let pidTpl = null;                                     // {path, pidKey, tpl} learned once per list page
  async function pageHrefs(ids) {
    const F = (await siteItems()).map(flatItem), K = fieldKeys(F);
    if (!K.idKey) return null;
    if (!pidTpl || pidTpl.path !== location.pathname) { const T = await previewTemplate(F, K); pidTpl = T ? {...T, path: location.pathname} : null; }
    if (!pidTpl) return null;
    const out = {};
    F.forEach(x => { const id = K.idOf(x, K.idKey); if (ids.includes(id) && x[pidTpl.pidKey] != null) out[id] = pidTpl.tpl.split('{pid}').join(encodeURIComponent(String(x[pidTpl.pidKey]))); });
    return out;
  }
  // check every not-yet-checked application among F (site data rows); resolves when all are done
  // all = true: every application again (🔁 সব আবার চেক), not only the unchecked ones
  async function checkItems(F, K, label, all) {
    const box = () => editBox(label);
    const todo = F.map(x => K.idKey ? K.idOf(x, K.idKey) : '').filter(id => id && !knDone[id] && (all || !knIndex[id]));
    if (!todo.length) return true;
    if (batchRun) { box().innerHTML = '<p>আগের চেক চলছে — শেষ হলে আবার চাপুন।</p>'; return false; }
    // the fast PDF address is learned from one normal check (a background tab) if it is not known yet
    if (jsonWay === false && !pdfApi) {
      const first = getRows().find(r => !r.hidden && !knIndex[info(r).id]) || getRows()[0];
      box().innerHTML = '<p>প্রথমে একটি আবেদন সাধারণভাবে চেক করে দ্রুত পথটা শিখে নেওয়া হচ্ছে…</p>';
      if (first) await batchCheck([info(first).id], {inline: true});
      if (!pdfApi) { box().innerHTML = '<p>সাইটের পিডিএফ ঠিকানা শেখা যায়নি — প্রিভিউ পাতায় "আবেদন ডাউনলোড করুন" বোতাম আছে কি না দেখুন।</p>'; return false; }
    }
    box().innerHTML = '<p>প্রিভিউ ঠিকানা মিলিয়ে নেওয়া হচ্ছে…</p>';
    const T = (pidTpl && pidTpl.path === location.pathname) ? pidTpl : await previewTemplate(F, K);
    if (T && !pidTpl) pidTpl = {...T, path: location.pathname};
    if (!T) { box().innerHTML = '<p>অন্য পাতার আবেদনের প্রিভিউ ঠিকানা বের করা যায়নি — এই পাতারগুলো "🧾 এই পাতার সব চেক" দিয়ে চেক করুন।</p>'; return false; }
    const hrefs = {};
    F.forEach(x => { const id = K.idOf(x, K.idKey); if (todo.includes(id) && x[T.pidKey] != null) hrefs[id] = T.tpl.split('{pid}').join(encodeURIComponent(String(x[T.pidKey]))); });
    document.getElementById('dh-edit-box')?.remove();
    const go = todo.filter(id => hrefs[id]);
    await batchCheck(go, {hrefs, of: F.length, skip: F.length - todo.length, noLink: todo.length - go.length});
    return true;
  }
  // 🧾 সব আবেদন চেক: the whole list (all pages, with the site's current filters)
  // 🔁 সব আবার চেক: the same, but every application (results are replaced; notes and the check count stay)
  let recheckAll = false;
  function checkAll() { recheckAll = false; startFinder('checkall', null, '🧾 অচেকড সব চেক — পুরো তালিকা আনা হচ্ছে'); }
  function recheckEvery() {
    if (!confirm('পুরো তালিকার (সাইটের এখনকার ফিল্টারসহ) সব আবেদন আবার চেক হবে — আগে চেক হওয়াগুলোও।\nআগের ফল নতুন ফলে বদলে যাবে; নোট থাকবে। চালাবেন?')) return;
    recheckAll = true; startFinder('checkall', null, '🔁 সব আবার চেক — পুরো তালিকা আনা হচ্ছে');
  }
  async function checkAllFrom({items, error}) {
    const label = recheckAll ? '🔁 সব আবার চেক' : '🧾 অচেকড সব চেক';
    if (!items) { editBox(label).innerHTML = `<p>পুরো তালিকা আনা যায়নি${error ? ' (' + esc(error) + ')' : ''}।</p>`; return; }
    const F = items.map(flatItem), K = fieldKeys(F);
    if (recheckAll) { recheckAll = false; await checkItems(F, K, label, true); return; }
    const left = F.filter(x => K.idKey && !knIndex[K.idOf(x, K.idKey)]).length;
    if (!left) { editBox(label).innerHTML = `<p>পুরো তালিকার ${toBn(F.length)}টি আবেদনই আগে চেক করা হয়েছে — আবার করতে "🔁 সব আবার চেক" চাপুন।</p>`; return; }
    await checkItems(F, K, label);
  }
  async function printPage(opt) {
    if (opt.check) {                                     // check this page's unchecked ones first
      const ids = getRows().filter(r => !r.hidden).map(r => info(r).id).filter(id => id && !knIndex[id]);
      if (ids.length) { if (batchRun) { editBox('🖨 প্রিন্ট').innerHTML = '<p>আগের চেক চলছে — শেষ হলে আবার চাপুন।</p>'; return; } await batchCheck(ids); }
    }
    const rows = getRows().filter(r => !r.hidden);
    const F = (await siteItems()).map(flatItem), K = fieldKeys(F);
    const byId = new Map(); if (K.idKey) F.forEach(x => { const id = K.idOf(x, K.idKey); if (id && !byId.has(id)) byId.set(id, x); });
    const list = rows.map(r => printRow(byId.get(info(r).id) || {}, K, r)).filter(printFilter(opt));
    await addThumbs(list);
    printList(list, `এই পাতার ${toBn(rows.length)}টি আবেদন`, opt);
  }
  async function printFromAll({items, error}, opt) {
    const body = editBox('🖨 প্রিন্ট');
    if (!items) { body.innerHTML = `<p>পুরো তালিকা আনা যায়নি${error ? ' (' + esc(error) + ')' : ''}।</p>`; return; }
    const F = items.map(flatItem), K = fieldKeys(F);
    const from = Math.min(opt.from, F.length), to = Math.min(opt.to, F.length);
    if (opt.check && !(await checkItems(F.slice(from - 1, to), K, '🖨 প্রিন্ট'))) return;   // check the range's unchecked ones first
    const onScreen = new Map(getRows().map(r => [info(r).id, r]));
    const list = F.slice(from - 1, to).map(x => printRow(x, K, onScreen.get(K.idKey ? K.idOf(x, K.idKey) : '') || null))
      .filter(printFilter(opt));
    await addThumbs(list);
    document.getElementById('dh-edit-box')?.remove();
    printList(list, `পুরো তালিকার ${toBn(from)}–${toBn(to)} নং (মোট ${toBn(F.length)}টি)`, opt);
  }
  function printList(list, scope, opt) {
    const what = (PRINT_WHICH[opt.which] || PRINT_WHICH.rem)[0];
    if (!list.length) { editBox('🖨 প্রিন্ট').innerHTML = `<p>${esc(scope)}-এর মধ্যে "${esc(what)}" — এমন কোনো আবেদন নেই।</p>`; return; }
    // sorted by গ্রাম, then ওয়ার্ড, then তথ্যসংগ্রাহক — one collector's villages together for the field visit
    const cmp = (a, b) => String(a || '').localeCompare(String(b || ''), 'bn', {numeric: true, sensitivity: 'base'});
    list.sort((a, b) => cmp(a.village, b.village) || cmp(a.ward, b.ward) || cmp(a.col, b.col) || cmp(a.id, b.id));
    const today = new Date();
    const filt = [document.querySelector('.family-card-page-header')?.innerText.trim().split('\n')[0] || '', (document.getElementById('dh-shown')?.innerText || '').split('✕')[0].trim()].filter(Boolean).join(' · ');
    const prob = c => !c ? '<span class="na">চেক হয়নি</span>' : !(c.top || []).length ? '<span class="ok">✔ সমস্যা নেই</span>'
      : `<div class="pl">${c.top.map(f => `<span><b class="s${f.w}">${esc(f.sev)}</b> ${esc(f.msg)}</span>`).join('<i> · </i>')}</div>`;   // one after another: fewer lines, less paper
    const memb = x => x.members ? `<b>${toBn(x.members.length)} জন</b> — ${x.members.map(m => esc(m.n) + (m.r ? ` <span class="en">(${esc(m.r)})</span>` : '')).join(', ')}`
      : x.mcount ? `<b>${toBn(x.mcount)} জন</b> <span class="na">(নাম: চেক হয়নি)</span>` : '<span class="na">চেক হয়নি</span>';
    const comment = x => [x.site ? esc(x.site) : '', x.tags ? `<span class="note">🏷 ${esc(x.tags)}</span>` : '', x.note ? `<span class="note">📝 ${esc(x.note)}</span>` : ''].filter(Boolean).join(' ') || '<span class="na">—</span>';
    const title = `${what} — সরেজমিন তদন্তের তালিকা`;
    const html = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>${title}</title><style>
@font-face{font-family:"P Purno";src:local("Purno Regular"),local("Purno"),local("BCC Purno Regular");size-adjust:130%;unicode-range:U+0980-09FF}
@font-face{font-family:"P Purno";src:local("Purno Bold"),local("BCC Purno Bold");font-weight:700;size-adjust:130%;unicode-range:U+0980-09FF}
@page{size:A4 landscape;margin:8mm}
*{box-sizing:border-box}body{margin:0;font:10.5px/1.35 Arial,"P Purno","Nirmala UI",sans-serif;color:#111}
h1{font-size:15px;margin:0}.sub{font-size:10px;color:#444;margin:2px 0 6px}
table{width:100%;border-collapse:collapse;table-layout:fixed}
thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}
th,td{border:1px solid #888;padding:3px 4px;vertical-align:top;text-align:left;word-wrap:break-word}
th{background:#e8edf4;font-size:10px}
td.n{text-align:center}.mono{font-family:Arial,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap}
.en{color:#555;font-size:9.5px}
b.s4,b.s3{color:#b42318}b.s2{color:#92400e}b.s1{color:#1d5fc4}.pl i{color:#999;font-style:normal}
.na{color:#777}.ok{color:#0a7a45}.note{padding:0 3px;background:#fff6d6;border:1px solid #e9d27a}
.pics{display:flex;gap:3px;align-items:flex-end;margin-bottom:2px}.pics img{border:1px solid #aaa;border-radius:2px}
.pics .ph{width:32px;height:40px;object-fit:cover}.pics .hs{height:40px;max-width:60px;object-fit:cover}.pics .sg{height:20px;max-width:64px;object-fit:contain;background:#fff}
</style></head><body>
<h1>${title}</h1>
<div class="sub">${esc(filt)}${filt ? ' · ' : ''}${esc(scope)} থেকে ${toBn(list.length)}টি · গ্রাম → ওয়ার্ড → তথ্যসংগ্রাহক অনুযায়ী সাজানো · প্রিন্ট: ${toBn(today.getDate())}/${toBn(today.getMonth() + 1)}/${toBn(today.getFullYear())}</div>
<table><colgroup><col style="width:2.4%"><col style="width:9%"><col style="width:19%"><col style="width:10.6%"><col style="width:14%"><col style="width:17%"><col style="width:28%"></colgroup>
<thead><tr><th>#</th><th>আবেদন আইডি · যাচাই অবস্থা · তারিখ</th><th>আবেদনকারী (ছবি · বাসা · স্বাক্ষর · নাম · স্বামী/পিতা · মোবাইল · এনআইডি)</th><th>গ্রাম · ওয়ার্ড · তথ্যসংগ্রাহক</th><th>সদস্য</th><th>মন্তব্য</th><th>অসঙ্গতি (খানা নিরীক্ষা)</th></tr></thead><tbody>
${list.map((x, n) => `<tr><td class="n">${toBn(n + 1)}</td><td><span class="mono">${esc(x.id)}</span>${x.status ? `<div class="en">${esc(x.status)}</div>` : ''}${x.date ? `<div class="en">${esc(x.date)}</div>` : ''}</td>
<td>${x.photoSrc || x.houseSrc || x.signSrc ? `<div class="pics">${x.photoSrc ? `<img class="ph" src="${esc(x.photoSrc)}" alt="ছবি">` : ''}${x.houseSrc ? `<img class="hs" src="${esc(x.houseSrc)}" alt="বাসা">` : ''}${x.signSrc ? `<img class="sg" src="${esc(x.signSrc)}" alt="স্বাক্ষর">` : ''}</div>` : ''}<b>${esc(x.name)}</b>${x.husband ? `<div>স্বামী: ${esc(x.husband)}</div>` : x.father ? `<div>পিতা: ${esc(x.father)}</div>` : ''}${x.mobile ? `<div class="mono">📞 ${esc(x.mobile)}</div>` : ''}<div class="en"><span class="mono">${esc(x.nid || '—')}</span>${x.dob ? ` · জন্ম: ${esc(x.dob)}` : ''}</div></td>
<td>${esc(x.village || '—')}${x.ward ? ` · ওয়ার্ড ${esc(x.ward)}` : ''}<div class="en">${esc(x.col || '')}</div></td>
<td>${memb(x)}</td><td>${comment(x)}</td><td>${prob(x.checked)}</td></tr>`).join('')}
</tbody></table></body></html>`;
    html = (window.__dhIconHtml ? window.__dhIconHtml(html) : html);                                // emoji pictures → line icons
    // FC Browser (the Android app): its own print system takes the page
    if (window.FCApp && window.FCApp.print) { window.FCApp.print(html); return; }
    // print from a hidden frame in this tab
    document.getElementById('dh-print-frame')?.remove();
    const fr = document.createElement('iframe');
    fr.id = 'dh-print-frame'; fr.setAttribute('aria-hidden', 'true');
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(fr);
    fr.contentDocument.open(); fr.contentDocument.write(html); fr.contentDocument.close();
    const go = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { /* blocked */ } };
    (fr.contentDocument.fonts ? fr.contentDocument.fonts.ready.then(go) : setTimeout(go, 300));
  }
  async function showEdited({items, error}) {
    const body = editBox();
    if (!items) { body.innerHTML = `<p>পুরো তালিকা আনা যায়নি${error ? ' (' + esc(error) + ')' : ''}।</p>`; return; }
    const {list, sure, unknown} = editedItems(items, getRows().map(r => info(r)));
    if (!list.length) {
      body.innerHTML = `<p>${toBn(items.length)}টি আবেদনের মধ্যে কোনো সংশোধিত আবেদন পাওয়া যায়নি।</p>` +
        (sure && !unknown ? '' : '<p class="dh-muted">সাইটের তথ্যে "সংশোধিত" কোন ঘরে থাকে তা এই পাতার সারি থেকে চেনা যায়নি — যে পাতায় অন্তত একটি সংশোধিত আবেদন দেখা যায়, সেখানে আবার চাপুন।</p>');
      return;
    }
    if (await showInTable(list, `✎ <b>${toBn(list.length)}টি</b> সংশোধিত আবেদন — পুরো তালিকা (${toBn(items.length)}টি) থেকে`)) return;
    body.innerHTML = `<p>${toBn(items.length)}টি আবেদনের মধ্যে <b>${toBn(list.length)}টি সংশোধিত</b>। আইডি চাপলে সাইটের নিজের সার্চে সেটি বসিয়ে খোঁজা হবে।</p>
      <div class="acts"><button type="button" class="dh-chip2" data-copy>📋 সব আইডি কপি</button></div>
      <ol>${list.map(x => `<li><button type="button" class="id" data-id="${esc(x.id)}">${toBn(x.id)}</button> ${esc(x.name)}${x.col ? ` <span class="dh-muted">· ${esc(x.col)}</span>` : ''}</li>`).join('')}</ol>`;
    body.querySelector('[data-copy]').onclick = e => { navigator.clipboard.writeText(list.map(x => x.id).join('\n')); e.target.textContent = '✔ কপি হয়েছে'; };
    body.querySelectorAll('button.id').forEach(b => b.onclick = () => {
      serverSearch(b.dataset.id);          // into the site's own search box, then its অনুসন্ধান
    });
  }

  // 🧾 check by application ID: open the check for that application, from whichever list has it
  function openCheckForRow(r) {
    const pv = [...r.querySelectorAll('button')].find(b => /প্রিভিউ|দেখুন/.test(b.innerText) && !b.classList.contains('dh-chk'));
    if (!pv) return false;
    r.hidden = false; r.scrollIntoView({block: 'center'});
    r.classList.add('dh-flash'); setTimeout(() => r.classList.remove('dh-flash'), 2400);
    checkInline(info(r).id);                 // in the background; the result shows here
    return true;
  }
  function checkById(raw) {
    const id = digits(raw).replace(/\D/g, '');
    const out = document.getElementById('dh-copy-msg');
    const say = t => { if (out) { out.textContent = t; setTimeout(() => { if (out.textContent === t) out.textContent = ''; }, 5000); } };
    if (id.length < 6) return say('পুরো আবেদন আইডি লিখুন');
    const here = getRows().find(r => info(r).id === id);
    if (here) { openCheckForRow(here); return say('চেক খোলা হচ্ছে…'); }
    // another list? (from the lists opened before)
    const c = loadCache();
    const page = ['applied', 'migrated', 'drafts', 'migration-drafts', 'not-listed'].find(p => c[p]?.rows?.[id]);
    if (page && page !== pageKey()) {
      presetFilters(page, {q: id, ver: 'all', col: 'all'});
      try { sessionStorage.setItem('dh_pending_check', id); } catch (e) { /* ignore */ }
      location.assign(LIST(page));
      return;
    }
    say('এই আইডি পাওয়া যায়নি — অন্য তালিকাটা একবার খুলে আবার চেষ্টা করুন');
  }
  // after arriving from checkById on another list
  function pendingCheck() {
    let id = null;
    try { id = sessionStorage.getItem('dh_pending_check'); } catch (e) { return; }
    if (!id) return;
    const r = getRows().find(x => info(x).id === id);
    if (!r) return;
    sessionStorage.removeItem('dh_pending_check');
    openCheckForRow(r);
  }

  // ───────────── Excel-style: select rows (tick boxes, Shift for a range) + quick actions ─────────────
  const SEL = new Set();
  let selLast = null, selData = [];
  // everify (birth registration): opens the official site with the number and date of birth filled in;
  // the captcha and the Search button are left to you. The "#" part is never sent to the server.
  const ymd = t => { const d = new Date(t); return isNaN(d) ? '' : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  // several birth registrations: ONE everify tab, one after another (everify.js reads the queue from the "#" part,
  // which never goes to the server); after each Search the result is compared with these family-card names
  function everifyQueue(items, app) {
    if (!items.length) return;
    const url = 'https://everify.bdris.gov.bd/#dhq=' + encodeURIComponent(JSON.stringify({items, i: 0, app, at: Date.now()}));
    const w = window.open(url, 'dh-everify');
    if (w) try { w.focus(); } catch (e) { /* ignore */ }
  }
  window.__dhEverifyQueue = everifyQueue;
  const everifyUrl = i => { const x = (typeof knIndex !== 'undefined' && knIndex[i.id]) || {};
    return 'https://everify.bdris.gov.bd/#dhq=' + encodeURIComponent(JSON.stringify({items: [{brn: i.nid, dob: ymd(i.dob), name: x.name || i.name || '', father: x.father || '', mother: i.mother || '', rel: i.rel || ''}], i: 0, app: i.id || ''})); };
  const canEverify = i => i.idType === 'BRN' && i.nid.length === 17 && !isNaN(i.dob);
  function selectionBar(table, data) {
    selData = data;
    const ids = new Set(data.map(d => d.i.id));
    [...SEL].forEach(id => { if (!ids.has(id)) SEL.delete(id); });
    // tick box in the first cell of every row
    data.forEach(({r, i}, idx) => {
      const c0 = r.cells[0]; if (!c0) return;
      let cb = c0.querySelector('input.dh-sel');
      if (!cb) {
        cb = document.createElement('input'); cb.type = 'checkbox'; cb.className = 'dh-sel';
        cb.setAttribute('aria-label', 'বাছাই: ' + i.id);
        cb.addEventListener('click', e => {
          e.stopPropagation();
          const vis = selData.filter(d => !d.r.hidden), me = vis.findIndex(d => d.i.id === cb.dataset.id);
          if (e.shiftKey && selLast != null) {               // Shift = select the whole range
            const a = vis.findIndex(d => d.i.id === selLast), [lo, hi] = a < me ? [a, me] : [me, a];
            vis.slice(lo, hi + 1).forEach(d => cb.checked ? SEL.add(d.i.id) : SEL.delete(d.i.id));
          } else cb.checked ? SEL.add(cb.dataset.id) : SEL.delete(cb.dataset.id);
          selLast = cb.dataset.id;
          paintSelection();
        });
        c0.prepend(cb);
      }
      cb.dataset.id = i.id;
      // everify button for birth-registration rows
      if (L.act != null && r.cells[L.act] && canEverify(i) && !r.cells[L.act].querySelector('.dh-ev')) {
        const a = document.createElement('a');
        a.className = 'dh-chk dh-ev'; a.textContent = '🔎 জন্মনিবন্ধন'; a.target = '_blank'; a.rel = 'noopener';
        a.title = 'everify-তে জন্ম নিবন্ধন যাচাই — নম্বর ও জন্ম তারিখ বসানো থাকবে, ক্যাপচা আপনি দেবেন';
        a.addEventListener('click', e => e.stopPropagation());
        r.cells[L.act].appendChild(a);
      }
      const ev = r.cells[L.act] && r.cells[L.act].querySelector('.dh-ev');
      if (ev) ev.href = everifyUrl(i);
    });
    // select-all box in the header (visible rows only)
    const h0 = table.querySelector('thead th');
    if (h0 && !h0.querySelector('input.dh-selall')) {
      const all = document.createElement('input'); all.type = 'checkbox'; all.className = 'dh-sel dh-selall';
      all.setAttribute('aria-label', 'দেখানো সব সারি বাছাই');
      all.addEventListener('click', e => {
        e.stopPropagation();
        selData.filter(d => !d.r.hidden).forEach(d => all.checked ? SEL.add(d.i.id) : SEL.delete(d.i.id));
        paintSelection();
      });
      h0.prepend(all);
    }
    paintSelection();
  }
  function paintSelection() {
    selData.forEach(({r, i}) => {
      const on = SEL.has(i.id), cb = r.cells[0] && r.cells[0].querySelector('input.dh-sel');
      if (cb && cb.checked !== on) cb.checked = on;
      r.classList.toggle('dh-picked', on);
    });
    const vis = selData.filter(d => !d.r.hidden);
    const all = document.querySelector('input.dh-selall');
    if (all) { const n = vis.filter(d => SEL.has(d.i.id)).length; all.checked = !!n && n === vis.length; all.indeterminate = !!n && n < vis.length; }
    let bar = document.getElementById('dh-selbar');
    if (!SEL.size) { bar && bar.remove(); return; }
    if (!bar) {
      bar = document.createElement('div'); bar.id = 'dh-selbar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'বাছাই করা সারির কাজ');
      document.body.appendChild(bar);
      bar.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) quickAction(b.dataset.a, b); });
    }
    const picked = selData.filter(d => SEL.has(d.i.id)), brn = picked.filter(d => canEverify(d.i)).length;
    const html = `<b>${toBn(SEL.size)}টি বাছাই</b>
      <button type="button" data-a="check" class="pri" title="বাছাই করা আবেদনগুলোর পুরো পিডিএফ একটার পর একটা খানা নিরীক্ষায় যাচাই">🧾 চেক (${toBn(SEL.size)})</button>
      <button type="button" data-a="ids">📋 আইডি কপি</button>
      <button type="button" data-a="nums">📋 NID/জন্ম নম্বর কপি</button>
      <button type="button" data-a="table">📋 টেবিল কপি (এক্সেলে পেস্ট)</button>
      <button type="button" data-a="csv">⬇ CSV</button>
      ${brn ? `<button type="button" data-a="everify">🔎 জন্মনিবন্ধন যাচাই (${toBn(brn)})</button>` : ''}
      <button type="button" data-a="clear" class="x" aria-label="বাছাই বাতিল">✕</button>`;
    if (bar.dataset.h !== html) { bar.innerHTML = html; bar.dataset.h = html; }
  }
  async function quickAction(a, btn) {
    const picked = selData.filter(d => SEL.has(d.i.id));
    const copy = async (text, label) => {
      try { await navigator.clipboard.writeText(text); btn.textContent = '✅ ' + label; } catch (e) { prompt('কপি করুন:', text); }
      setTimeout(() => paintSelection(), 1800); btn.closest('#dh-selbar').dataset.h = '';
    };
    if (a === 'clear') { SEL.clear(); paintSelection(); return; }
    if (a === 'check') { batchCheck(picked.map(d => d.i.id)); return; }
    if (a === 'ids') return copy(picked.map(d => d.i.id).join('\n'), 'কপি হয়েছে');
    if (a === 'nums') return copy(picked.map(d => d.i.nid).join('\n'), 'কপি হয়েছে');
    if (a === 'table') {   // tab-separated: pastes straight into Excel / Google Sheets columns
      const head = ['আইডি', 'তথ্যসংগ্রাহক', 'আবেদনকারীর নাম', 'ধরন', 'NID/জন্ম নম্বর', 'জন্ম তারিখ', 'বয়স', 'অবস্থা'];
      const rows = picked.map(({r, i}) => [i.id, i.col, cell(r, 'name').split('\n')[0], i.idType, i.nid, ymd(i.dob), i.age ?? '',
        ({yes: 'যাচাইকৃত', not: 'যাচাই হয়নি', edit: 'সংশোধিত', rej: 'প্রত্যাখ্যাত'})[i.ver] || ''].join('\t'));
      return copy([head.join('\t'), ...rows].join('\n'), 'কপি হয়েছে');
    }
    if (a === 'csv') return exportCsv(picked);
    if (a === 'everify') {
      const list = picked.filter(d => canEverify(d.i));
      // one everify tab, one person after another; each result is compared with the family-card data
      const items = list.map(d => { const x = knIndex[d.i.id] || {}; return {brn: d.i.nid, dob: ymd(d.i.dob), name: x.name || d.i.name || '', father: x.father || '', rel: 'আবেদনকারী'}; });
      everifyQueue(items, '');
    }
  }

  let lastShown = [];
  const exportCsv = (rows = lastShown) => {
    const q = v => '"' + String(v).replace(/"/g, '""') + '"';
    const head = ['আইডি', 'তথ্যসংগ্রাহক', 'আবেদনকারীর নাম', 'ধরন', 'NID/জন্ম নম্বর', 'বয়স', 'যাচাই'];
    const body = rows.map(({r, i}) => [i.id, i.col, cell(r, 'name').replace(/\n/g, ' / '), i.idType, i.nid,
      i.age ?? '', ({yes: 'যাচাইকৃত', not: 'যাচাই হয়নি', edit: 'সংশোধিত', rej: 'প্রত্যাখ্যাত'})[i.ver] || ''].map(q).join(','));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + [head.map(q).join(','), ...body].join('\r\n')], {type: 'text/csv'}));
    a.download = 'family-card-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
  };

  // date filter for lists: submitted lists use জমা/স্থানান্তরের তারিখ, drafts use সর্বশেষ আপডেট
  function listRange() {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0); const t0 = d0.getTime(), day = 864e5;
    switch (S.dp) {
      case 'today': return [t0, t0 + day];
      case 'yday': return [t0 - day, t0];
      case '7': return [t0 - 6 * day, t0 + day];
      case '30': return [t0 - 29 * day, t0 + day];
      case 'custom': return S.dpf ? [Date.parse(S.dpf + 'T00:00'), Date.parse((S.dpt || S.dpf) + 'T00:00') + day] : null;
      default: return null;
    }
  }
  const rowDate = i => (L.ver != null || L.upd == null) ? i.sub : i.upd;
  function listPage() {
    const table = document.querySelector('.v-data-table table, table');
    if (!table || !table.querySelector('thead th')) return;
    decorateTable(table);
    footerTotal(table);
    if (L.name == null) return;            // not an application list
    ensurePanel(table);
    const FUS = loadFU();
    const data = getRows().map(r => ({r, i: info(r)}));
    const q = digits(S.q.trim().toLowerCase());
    const rng = listRange(), inDate = i => { if (!rng) return true; const t = rowDate(i); return !isNaN(t) && t >= rng[0] && t < rng[1]; };
    // date bar state
    const db = document.getElementById('dh-dates');
    if (db) {
      db.querySelectorAll('[data-d]').forEach(b => b.classList.toggle('on', b.dataset.d === (S.dp || 'all')));
      const f = db.querySelector('#dh-dpf'), t = db.querySelector('#dh-dpt');
      if (document.activeElement !== f) f.value = S.dp === 'custom' ? S.dpf : '';
      if (document.activeElement !== t) t.value = S.dp === 'custom' ? S.dpt : '';
      db.title = (L.ver != null || L.upd == null) ? 'জমা/স্থানান্তরের তারিখ অনুযায়ী' : 'সর্বশেষ আপডেটের তারিখ অনুযায়ী';
    }
    data.forEach(({r, i}) => {
      const ok = inDate(i) && (!q || i.text.includes(q)) &&
        (L.ver != null || S.ver === 'all' || (S.ver === 'fu' ? !!FUS[i.id] : S.ver === i.ver)) &&   // application lists: the site's own filter
        (S.ret === 'all' || L.remark == null || L.ver != null || (S.ret === 'yes') === i.returned) &&
        (S.stale === 'all' || L.upd == null || (S.stale === 'fresh' ? i.stale !== null && i.stale <= 1 : i.stale !== null && i.stale >= +S.stale)) &&
        (S.lastTab === 'all' || L.lastTab == null || S.lastTab === i.lastTab) &&
        (S.col === 'all' || L.col == null || S.col === i.col) &&
        (S.ageMin === '' || (i.age !== null && i.age >= +S.ageMin)) &&
        (S.ageMax === '' || (i.age !== null && i.age <= +S.ageMax));
      r.hidden = !ok; i.ok = ok;
      r.classList.toggle('dh-unver', L.ver != null && i.ver === 'not');
      r.classList.toggle('dh-isver', L.ver != null && i.ver === 'yes');
      r.classList.toggle('dh-isrej', L.ver != null && i.ver === 'rej');
      r.classList.toggle('dh-isedit', L.ver != null && i.ver === 'edit');
      r.classList.toggle('dh-fu', !!FUS[i.id]);
      // "🧾 চেক" next to the action buttons: checks the whole PDF in the background; the result shows in this tab
      if (L.ver == null && L.act != null && r.cells[L.act] && !r.cells[L.act].querySelector('.dh-chk')) {   // application lists: it is in the চেক column
        const pv = [...r.cells[L.act].querySelectorAll('button')].find(b => /প্রিভিউ|দেখুন/.test(b.innerText));
        if (pv) {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'dh-chk'; b.textContent = '🧾 চেক';
          b.title = 'পুরো আবেদনপত্র (পিডিএফ) খানা নিরীক্ষায় যাচাই করুন';
          b.onclick = e => { e.stopPropagation(); checkInline(info(b.closest('tr')).id); };   // stays in this tab
          r.cells[L.act].appendChild(b);
        }
      }
      if (L.ver != null) knMark(knCell(r), i.id);   // "চেক" column: ✔ checked n times · risk score
      // drafts: progress bar and "how old" badge
      if (L.prog != null && i.prog !== null) {
        const c = r.cells[L.prog];
        if (!c.querySelector('.dh-bar')) { const b = document.createElement('div'); b.className = 'dh-bar'; b.innerHTML = '<i></i>'; c.appendChild(b); }
        const bar = c.querySelector('.dh-bar i'); const w = Math.round(i.prog * 100) + '%';
        if (bar.style.width !== w) { bar.style.width = w; bar.parentNode.className = 'dh-bar' + (i.prog >= .8 ? ' hi' : i.prog < .4 ? ' lo' : ''); }
      }
      r.classList.toggle('dh-ret', L.ver == null && i.returned);
      if (L.upd != null && i.stale !== null && L.ver == null) {
        const c = r.cells[L.upd]; let b = c.querySelector('.dh-age');
        const txt = i.stale === 0 ? 'আজ' : i.stale === 1 ? 'গতকাল' : toBn(i.stale) + ' দিন আগে';
        if (!b) { b = document.createElement('span'); c.appendChild(b); }
        const cls = 'dh-age' + (i.stale >= 7 ? ' old' : i.stale >= 3 ? ' mid' : '');
        if (b.textContent !== txt || b.className !== cls) { b.textContent = txt; b.className = cls; }
      }
      r.querySelectorAll('a,button').forEach(b => {
        if (!b.getAttribute('aria-label') && b.innerText.trim()) b.setAttribute('aria-label', b.innerText.trim() + ' — ' + i.id);
      });
    });
    if (S.sortCol && data.length) {
      const k = S.sortCol, dir = S.sortDir === 'asc' ? 1 : -1, tb = data[0].r.parentNode;
      const val = (d) => k.startsWith('c:') ? digits((d.r.cells[+k.slice(2)] || {}).innerText || '').trim() : d.i[k];
      [...data].sort((a, b) => { const x = val(a), y = val(b);
        return (typeof x === 'number' || typeof y === 'number' ? (x || 0) - (y || 0)
          : String(x ?? '').localeCompare(String(y ?? ''), 'bn', {numeric: true})) * dir;
      }).forEach(d => tb.appendChild(d.r));
    }
    selectionBar(table, data);
    table.querySelectorAll('thead th[data-dh]').forEach(th =>
      th.setAttribute('aria-sort', th.dataset.dh === S.sortCol ? (S.sortDir === 'asc' ? 'ascending' : 'descending') : 'none'));
    cacheRows(data);
    pendingCheck();
    const shown = lastShown = data.filter(d => d.i.ok);
    if (L.ver == null) { draftStats(data.filter(d => inDate(d.i)), shown); return; }
    // application lists: the site's own filter does the filtering; the helper only adds "✎ সংশোধিত খুঁজুন"
    const st = document.getElementById('dh-stats');
    const html = `<form id="dh-name-f" class="dh-namef" role="search"><input id="dh-name-q" type="search" placeholder="নাম বা জন্ম নিবন্ধন / এনআইডি" aria-label="খোঁজার নাম বা নম্বর" title="নাম (বাংলা বা ইংরেজি) বা জন্ম নিবন্ধন / এনআইডি নম্বর লিখে বোতাম চাপুন — পুরো তালিকা (সব পাতা) দেখা হয়"><button type="submit" class="dh-chip2" data-w="member" title="পরিবারের যেকোনো সদস্য — নাম বা জন্ম নিবন্ধন / এনআইডি নম্বর। অচেকড আবেদনগুলো চেক হতে হতে মিলগুলো সাথে সাথে দেখায়; 🔒 স্থায়ীগুলোর শুধু সদস্যদের তথ্য পড়া হয়">👪 সদস্য</button><button type="submit" class="dh-chip2" data-w="applicant" title="শুধু আবেদনকারীর নাম — সাথে সাথে, চেক ছাড়াই">👤 আবেদনকারী</button></form>` +
      `<button type="button" class="dh-chip2 edit" id="dh-find-edit" title="পুরো তালিকায় (সব পাতা) সংশোধিত আবেদন খুঁজুন — একবার প্রত্যাখ্যাত, তথ্যসংগ্রাহক ঠিক করে আবার পাঠিয়েছেন">✎ সংশোধিত খুঁজুন</button>` +
      `<button type="button" class="dh-chip2" id="dh-check-all" title="পুরো তালিকার (সব পাতা, সাইটের এখনকার ফিল্টারসহ) যেসব আবেদন এখনো চেক হয়নি — শুধু সেগুলো চেক">🧾 অচেকড সব চেক</button>` +
      `<button type="button" class="dh-chip2" id="dh-recheck-all" title="পুরো তালিকার সব আবেদন আবার চেক — আগে চেক হওয়াগুলোও (নতুন নিয়ম/সংশোধনের পর)">🔁 সব আবার চেক</button>` +
      `<button type="button" class="dh-chip2" id="dh-check-page" title="এই পাতার যেসব আবেদন এখনো চেক হয়নি, সবগুলো একটার পর একটা খানা নিরীক্ষায় চেক — এই ট্যাবেই থাকুন। পরের পাতায় গিয়ে আবার চাপুন।">🧾 এই পাতার সব চেক</button>` +
      `<button type="button" class="dh-chip2" id="dh-print-rem" title="মন্তব্যসহ বা সব আবেদন — এই পাতা, বা পুরো তালিকার ক্রম (যেমন ১–২০০) — এক পাতায় অনেকগুলো (A4 আড়াআড়ি), সরেজমিনের জন্য">🖨 প্রিন্ট</button>` +
      `<span class="dh-seg" id="dh-chkf" role="group" aria-label="চেক অনুযায়ী ছাঁকুন (সব পাতা)" title="খানা নিরীক্ষায় চেক হয়েছে কি না — পুরো তালিকা (সব পাতা) থেকে; সাইটের ফিল্টারও সাথে থাকে">` +
      [['all', 'চেক: সব'], ['yes', '✔ চেক হয়েছে'], ['no', '✖ চেক হয়নি'], ['nodone', '🙈 স্থায়ী লুকান'], ['done', '🔒 স্থায়ী']].map(([k, t]) => `<button type="button" data-c="${k}" class="${chkMode === k ? 'on' : ''}">${t}</button>`).join('') + `</span>` +
      `<select id="dh-tagf" class="dh-chip2" aria-label="যাচাইয়ের কারণ অনুযায়ী ছাঁকুন (সব পাতা)" title="নিবন্ধন / ফোনে যাচাইয়ের কারণ অনুযায়ী — পুরো তালিকা থেকে">` +
      [['', '🏷 কারণ: সব'], ['reg_any', 'নিবন্ধনে যেকোনো সমস্যা'], ...TAGS.filter(t => t.g === 'reg').map(t => [t.k, t.t]), ['ph_any', 'ফোনে যেকোনো সমস্যা'], ...TAGS.filter(t => t.g === 'ph').map(t => [t.k, t.t])]
        .map(([k, t]) => `<option value="${k}" ${chkMode === 'tag:' + k ? 'selected' : ''}>${t}</option>`).join('') + `</select>`;
    if (st.dataset.h !== html) {
      st.dataset.h = html; st.innerHTML = html;
      st.querySelector('#dh-find-edit').onclick = findEdited;
      st.querySelector('#dh-print-rem').onclick = printRemarks;
      st.querySelector('#dh-check-page').onclick = checkPage;
      st.querySelector('#dh-check-all').onclick = checkAll;
      st.querySelector('#dh-recheck-all').onclick = recheckEvery;
      st.querySelector('#dh-chkf').onclick = e => { const b = e.target.closest('[data-c]'); if (b) chkFilter(b.dataset.c); };
      st.querySelector('#dh-tagf').onchange = e => chkFilter(e.target.value ? 'tag:' + e.target.value : 'all');
      st.querySelector('#dh-name-f').onsubmit = e => { e.preventDefault(); const v = st.querySelector('#dh-name-q').value; ((e.submitter && e.submitter.dataset.w) || 'member') === 'applicant' ? findByName(v) : findMember(v); };
    }
  }

  // A 🧾 চেক tab chose ✔ গ্রহণ / ⊘ প্রত্যাখ্যান: bring this tab forward, open the site's own যাচাই window for that row,
  // set the status and comment, and LEAVE IT OPEN — the user presses "সংরক্ষণ". After saving, the next one opens.
  const waitFor = async (fn, ms = 6000, step = 120) => { const end = Date.now() + ms;
    while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(step); } return null; };
  const verifyDlg = () => [...document.querySelectorAll('.v-dialog--active')].find(d => d.innerText.includes('তথ্য যাচাই'));
  const TAB_ID = Math.random().toString(36).slice(2, 10);
  async function openDecision(m) {
    if (isPreview() || !chan) return;
    const row = rowById(m.id);
    if (!row) return;                                    // another list tab may have it
    const run = async () => {
      const flag = 'dh_done_' + m.reqId;
      if (localStorage.getItem(flag)) return;
      localStorage.setItem(flag, '1');
      setTimeout(() => localStorage.removeItem(flag), 120000);
      const reply = (ok, msg) => chan.postMessage({type: 'decideResult', reqId: m.reqId, ok, msg});
      try { chrome.runtime.sendMessage({type: 'focusMe'}); } catch (x) { /* extension reloaded */ }
      try {
        pendingProblems = []; autoNextFrom = null;
        const cancel = dlg => [...(dlg || document).querySelectorAll('button')].find(b => b.innerText.trim() === 'বাতিল')?.click();
        // a যাচাই window left open by an earlier unsaved attempt: close it ("বাতিল") and start again
        if (verifyDlg()) { cancel(verifyDlg()); await waitFor(() => !verifyDlg(), 3000); }
        if (verifyDlg()) return reply(false, 'তালিকার ট্যাবে আগের যাচাই উইন্ডোটা বন্ধ করা যায়নি — সেটা বন্ধ করে আবার চেষ্টা করুন।');
        const btn = [...row.querySelectorAll('button')].find(b => b.innerText.trim() === 'যাচাই');
        if (!btn) return reply(false, 'এই আবেদনের "যাচাই" বাটন পাওয়া যায়নি।');
        btn.click();
        const d = await waitFor(verifyDlg);
        if (!d) return reply(false, 'যাচাই উইন্ডো খোলেনি।');
        const fail = msg => { cancel(d); return reply(false, msg); };     // never leave a half-filled window open
        // status: chosen directly in the site's dropdown by the page-world helper (newtab.js)
        const cur = () => (d.querySelector('.v-select__selection')?.innerText || '').trim();
        const pattern = m.status === 'প্রত্যাখ্যাত' ? 'প্রত্যাখ্যা|প্রত্যাখা|প্রত্যাক্ষা|বাতিল|অযোগ্য|reject' : '^(যাচাইকৃত|verified)$';
        const want = new RegExp(pattern, 'i');
        if (!want.test(cur())) {
          const req = 's' + Date.now();
          const ans = await new Promise(res => {
            const h = e => { if (e.source === window && e.data && e.data.dhSelected && e.data.dhSelected.req === req) { window.removeEventListener('message', h); res(e.data.dhSelected); } };
            window.addEventListener('message', h);
            window.postMessage({dhSelect: {req, pattern}}, location.origin);
            setTimeout(() => { window.removeEventListener('message', h); res(null); }, 3000);
          });
          if (!ans) return fail('অবস্থা বাছাই করা গেল না (হেল্পারের পাতার অংশ সাড়া দেয়নি) — তালিকার ট্যাব রিফ্রেশ করে আবার চেষ্টা করুন।');
          // the site offers "প্রত্যাখ্যাত" only once per application (reject_count < 1)
          if (!ans.ok && m.status === 'প্রত্যাখ্যাত' && ans.options && ans.options.length && ans.options.every(o => /যাচাইকৃত|verified/i.test(o)))
            return fail('এই আবেদনটি আগে একবার প্রত্যাখ্যাত হয়েছে — সাইটের নিয়মে একটি আবেদন একবারই প্রত্যাখ্যান করা যায়, তাই এখন শুধু "যাচাইকৃত" দেওয়া সম্ভব। উইন্ডো বাতিল করা হলো।');
          if (!ans.ok) return fail(`"${m.status}" অবস্থাটি যাচাই উইন্ডোতে পাওয়া যায়নি${ans.options && ans.options.length ? ' — আছে: ' + ans.options.join(', ') : ''}। উইন্ডো বাতিল করা হলো।`);
          await waitFor(() => want.test(cur()), 2000);
        }
        // comment
        const ta = d.querySelector('textarea');
        if (ta) setVal(ta, m.comment || '');
        await sleep(200);
        // leave the window open for the user; after "সংরক্ষণ" the next application opens in a new check tab
        autoNextFrom = m.id; autoNextSeen = true;
        row.hidden = false; row.scrollIntoView({block: 'center'});
        (d.querySelector('.v-card__actions button:last-child') || d.querySelector('textarea'))?.focus();
        reply(true, 'উইন্ডো খোলা হয়েছে');
      } catch (err) { reply(false, 'অপ্রত্যাশিত সমস্যা: ' + (err && err.message || err)); }
    };
    if (navigator.locks) await navigator.locks.request('dh-verify-' + m.reqId, run); else await run();
  }

  // ───────────── 🧾 চেক for many rows: one after another, each in a background tab ─────────────
  // For every ticked row: the preview's address is taken (newtab.js), opened as a background tab marked "#dh-pdfb",
  // capture.js there presses "আবেদন ডাউনলোড করুন", sends the PDF to খানা নিরীক্ষা and says "done"; bg.js closes the tab.
  let batchRun = null;
  const previewHref = row => new Promise(res => {
    const pv = [...row.querySelectorAll('button')].find(b => /প্রিভিউ|দেখুন/.test(b.innerText) && !b.classList.contains('dh-chk'));
    if (!pv) return res(null);
    const h = e => { if (e.source === window && e.data && e.data.dhHref) { window.removeEventListener('message', h); clearTimeout(t); res(e.data.dhHref); } };
    window.addEventListener('message', h);
    const t = setTimeout(() => { window.removeEventListener('message', h); delete document.documentElement.dataset.dhCapture; res(null); }, 4000);
    document.documentElement.dataset.dhCapture = '1';
    pv.click();
  });
  const pdfDone = (key, ms) => new Promise(res => {
    if (!chan) return res(false);
    const h = e => { const m = e.data || {}; if ((m.type === 'knPdfDone' || m.type === 'knPdfFail') && m.key === key) { chan.removeEventListener('message', h); clearTimeout(t); res(m.type === 'knPdfDone'); } };
    chan.addEventListener('message', h);
    const t = setTimeout(() => { chan.removeEventListener('message', h); res(false); }, ms);
  });
  function batchBox(run) {
    let b = document.getElementById('dh-batch');
    if (!b) {
      b = document.createElement('div'); b.id = 'dh-batch'; b.setAttribute('role', 'status'); b.setAttribute('aria-live', 'polite');
      document.body.appendChild(b);
      b.addEventListener('click', e => { const x = e.target.closest('[data-b]'); if (!x) return;
        if (x.dataset.b === 'stop' && batchRun) { batchRun.stop = true; x.textContent = 'থামানো হচ্ছে…'; }
        if (x.dataset.b === 'open') { if (window.__dhWeb) window.__dhWeb.openAudit(null, true); else try { chrome.runtime.sendMessage({type: 'knOpen', force: true}); } catch (err) { /* reloaded */ } }
        if (x.dataset.b === 'close') b.remove(); });
    }
    const fin = run.done + run.fail.length, pct = run.total ? Math.round(fin / run.total * 100) : 0;
    const secs = run.started ? Math.round((Date.now() - run.started) / 1000) : 0;
    // whole list: say why fewer than the list's total are being checked (the ones already checked are skipped)
    const why = run.of ? `<div class="why">তালিকায় মোট ${toBn(run.of)}টি${run.skip ? ` — আগে চেক হয়েছে ${toBn(run.skip)}টি (বাদ)` : ' — সবগুলো আবার'}${run.noLink ? `, প্রিভিউ ঠিকানা মেলেনি ${toBn(run.noLink)}টি` : ''} — এখন চেক ${toBn(run.total)}টি</div>` : '';
    b.innerHTML = run.finished
      ? `<b>🧾 চেক শেষ</b> — ${toBn(run.done)}টি যাচাই হয়েছে${run.fail.length ? `, ${toBn(run.fail.length)}টি হয়নি (${run.fail.map(toBn).join(', ')})` : ''}${secs ? ` · ${toBn(secs)} সেকেন্ডে` : ''}।
         <span class="acts"><button type="button" data-b="open">ফলাফল দেখুন</button><button type="button" data-b="close">✕</button></span>${why}`
      : `<b>🧾 চেক হচ্ছে: ${toBn(fin)}/${toBn(run.total)} শেষ</b>${run.active ? ` · একসাথে ${toBn(run.active)}টি` : ''}
         <i style="--p:${pct}%"></i><span class="acts"><button type="button" data-b="open">ফলাফল দেখুন</button><button type="button" data-b="stop">থামান</button></span>${why}`;
  }
  // how many preview tabs at once (খানা নিরীক্ষা → সেটিংস → "একসাথে কতটি চেক"; default 10)
  // direct PDF requests at once (no tabs): default 24, up to 100 — the server and Chrome decide how many really run together
  const fastSetting = async () => {
    try { const d = await chrome.storage.local.get('kn_settings'); const n = +((d.kn_settings || {}).fastParallel); return n >= 1 && n <= 100 ? Math.round(n) : 24; } catch (e) { return 24; }
  };
  const parallelSetting = async () => {
    try { const d = await chrome.storage.local.get('kn_settings'); const n = +((d.kn_settings || {}).parallel); return n >= 1 && n <= 20 ? Math.round(n) : 10; } catch (e) { return 10; }
  };
  // ── the fast way: ask the server for the PDF directly (learned from the first check — see capture.js / hook.js) ──
  let pdfApi = null, pfReq = 0;
  try {
    chrome.storage.local.get('kn_pdf_api').then(d => { pdfApi = d.kn_pdf_api || null; });
    chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.kn_pdf_api) pdfApi = ch.kn_pdf_api.newValue || null; });
  } catch (e) { /* reloaded */ }
  const b64Of = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  function fetchPdf(pid) {
    return new Promise(res => {
      if (!pdfApi || !pid) return res(null);
      const req = ++pfReq;
      const h = e => {
        if (e.source !== window || !e.data || !e.data.dhPdfFetched || e.data.dhPdfFetched.req !== req) return;
        window.removeEventListener('message', h); clearTimeout(t);
        res(e.data.dhPdfFetched.buf || null);
      };
      window.addEventListener('message', h);
      const t = setTimeout(() => { window.removeEventListener('message', h); res(null); }, 30000);
      window.postMessage({dhFetchPdf: {req, method: pdfApi.method, url: pdfApi.url.split('{pid}').join(encodeURIComponent(pid)), body: pdfApi.body ? pdfApi.body.split('{pid}').join(pid) : null}}, location.origin);
    });
  }
  // ── the fastest way: the application's own data (the JSON the preview page is drawn from) — no PDF at all ──
  // jsonWay: null = not tried yet, true = works, false = the site refused it (then PDFs as before)
  let jsonWay = null, lkReady = null;
  function fetchApp(pid) {
    return new Promise(res => {
      const req = ++pfReq;
      const h = e => {
        if (e.source !== window || !e.data || !e.data.dhAppFetched || e.data.dhAppFetched.req !== req) return;
        window.removeEventListener('message', h); clearTimeout(t);
        res(e.data.dhAppFetched);
      };
      window.addEventListener('message', h);
      const t = setTimeout(() => { window.removeEventListener('message', h); res({error: 'timeout'}); }, 30000);
      window.postMessage({dhFetchApp: {req, pid}}, location.origin);
    });
  }
  // the labels of coded answers (gender, literacy, …): the site's public lists, kept for a week
  const LOOKUP_TYPES = [2, 8, 9, 11, 32, 33, 34, 41, 42, 43, 44, 45];
  function ensureLookups() {
    if (lkReady) return lkReady;
    return (lkReady = (async () => {
      try {
        const d = await chrome.storage.local.get('kn_lookups'), L = d.kn_lookups;
        if (L && L.at > Date.now() - 7 * 864e5 && LOOKUP_TYPES.every(t => L.map && L.map[t] && Object.keys(L.map[t]).length)) return true;
        const req = ++pfReq;
        const out = await new Promise(res => {
          const h = e => { if (e.source === window && e.data && e.data.dhLookups && e.data.dhLookups.req === req) { window.removeEventListener('message', h); res(e.data.dhLookups.out); } };
          window.addEventListener('message', h);
          setTimeout(() => { window.removeEventListener('message', h); res(null); }, 20000);
          window.postMessage({dhFetchLookups: {req, types: LOOKUP_TYPES}}, location.origin);
        });
        if (out && Object.keys(out).length) await chrome.storage.local.set({kn_lookups: {at: Date.now(), map: out}});
        return true;
      } catch (e) { lkReady = null; return false; }
    })());
  }
  // one application: its data (JSON) when possible, else the PDF straight from the server, else its preview in a background tab
  async function checkOne(id, href) {
    const before = (knIndex[id] || {}).at || 0;
    const pid = decodeURIComponent(new URL(href, location.href).pathname.split('/').filter(Boolean).pop() || '');
    if (jsonWay !== false && /^\d+$/.test(pid)) {
      await ensureLookups();
      const r = await fetchApp(pid);
      if (r && r.text && /family_members/.test(r.text)) {
        jsonWay = true;
        const key = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
        try { await chrome.storage.local.set({['kn_in_' + key]: {key, text: r.text, base: r.base, src: 'json', page: href.split('#')[0], at: Date.now()}}); }
        catch (e) { return false; }
        try { chrome.runtime.sendMessage({type: 'knEnsureAudit'}); } catch (e) { /* reloaded */ }
        return {later: knWaitIndex(id, before, 120000)};
      }
      if (jsonWay === null && r && /HTTP (401|403|404|405)/.test(r.error || '')) jsonWay = false;   // this site/list does not give it: PDFs
    }
    if (pdfApi) {
      const buf = await fetchPdf(pid);
      if (buf) {
        const key = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
        try { await chrome.storage.local.set({['kn_in_' + key]: {key, b64: b64Of(buf), src: 'api', page: href.split('#')[0], at: Date.now()}}); }
        catch (e) { return false; }
        try { chrome.runtime.sendMessage({type: 'knEnsureAudit'}); } catch (e) { /* reloaded */ }
        return {later: knWaitIndex(id, before, 180000)};        // the worker moves on; reading finishes on its own
      }
    }
    // the slow, sure way (it also teaches the fast way for the next ones)
    const key = id + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    const wait = pdfDone(key, 90000);
    try { chrome.runtime.sendMessage({type: 'knBatchTab', url: href.split('#')[0] + '#dh-pdfb=' + encodeURIComponent(key)}); }
    catch (e) { return false; }
    return (await wait) && (await knWaitIndex(id, before, 120000));
  }
  async function batchCheck(ids, opt = {}) {
    ids = ids.filter(id => !knDone[id]);                           // 🔒 permanent ones are never checked again
    if (!ids.length) return;
    if (batchRun) { batchQueue.push(...ids.filter(x => !batchQueue.includes(x))); return; }   // the rest wait their turn
    const run = batchRun = {stop: false, done: 0, fail: [], total: ids.length, active: 0, started: Date.now(), of: opt.of, skip: opt.skip || 0, noLink: opt.noLink || 0};
    let conc = opt.inline ? 1 : await parallelSetting();
    if ((jsonWay !== false || pdfApi) && !opt.inline) conc = await fastSetting();          // direct PDF requests: খানা নিরীক্ষা → সেটিংস (default 24, up to 100)
    ids.forEach(id => knRowState(id, 'wait'));
    if (!opt.inline) batchBox(run);
    // fast: once the link pattern is known, preview addresses come from the site's data — no clicking row by row
    if (!opt.hrefs && (jsonWay !== false || pdfApi)) { try { opt.hrefs = await pageHrefs(ids); } catch (e) { /* click instead */ } }
    // the preview addresses are read one by one (the site's router), and checking starts with the first one
    const jobs = [];
    let reading = true, wake = null;
    (async () => {
      for (const id of ids) {
        if (run.stop) break;
        const row = rowById(id);
        // rows not on this page come with their preview address worked out from the site's data (opt.hrefs)
        const href = (opt.hrefs && opt.hrefs[id]) || (row && await previewHref(row));
        if (href) jobs.push({id, href}); else { run.fail.push(id); knRowState(id, 'fail'); }
        if (wake) { const w = wake; wake = null; w(); }
      }
      reading = false;
      if (wake) { const w = wake; wake = null; w(); }
    })();
    let next = 0;
    const worker = async () => {
      for (;;) {
        if (run.stop) return;
        if (next >= jobs.length) { if (!reading) return; await new Promise(r => { wake = r; setTimeout(r, 300); }); continue; }
        // fetching runs ahead of reading, but at most ~30 PDFs may wait to be read (memory)
        while (!run.stop && pendingRead >= Math.max(40, conc * 2)) await sleep(60);
        if (run.stop) return;
        const j = jobs[next++];
        run.active++; knRowState(j.id, 'busy'); if (!opt.inline) batchBox(run);
        const res = await checkOne(j.id, j.href);
        run.active--;
        const finish = ok => { ok ? run.done++ : run.fail.push(j.id); knRowState(j.id, ok ? '' : 'fail'); if (!opt.inline && !run.finished) batchBox(run); };
        if (res && res.later) { pendingRead++; later.push(res.later.then(ok => { pendingRead--; finish(ok); })); }
        else finish(res);
        if (!opt.inline) batchBox(run);
      }
    };
    let pendingRead = 0;
    const later = [];
    await Promise.all(Array.from({length: Math.max(1, Math.min(conc, ids.length))}, worker));
    await Promise.all(later);                                    // the last PDFs still being read
    ids.filter(id => knState[id] === 'wait').forEach(id => knRowState(id, ''));      // stopped: the rest go back to normal
    run.finished = true; if (!opt.inline) batchBox(run); batchRun = null;
    if (batchQueue.length) { const q = batchQueue.splice(0); batchCheck(q, {inline: q.length === 1}); }   // pressed while another was running
  }
  const batchQueue = [];

  // ── comparison (for checking the helper itself): the same applications read from the PDF and from the site's data ──
  // The page posts {dhCompare: {req, pids}}; each pair goes to the খানা নিরীক্ষা page (kn_cmp_<req>_<pid>), which reads
  // both and answers with a field-by-field list (kn_cmpres_…, personal values masked). Nothing else is stored or changed.
  window.addEventListener('message', async e => {
    if (e.source !== window || !e.data || !e.data.dhCompare) return;
    const {req, pids, pdfs} = e.data.dhCompare;   // pdfs: {pid: ArrayBuffer} — PDFs made on a preview page (the site draws them in the browser)
    if (e.data.dhCompare.reloadAudit) { try { await chrome.runtime.sendMessage({type: 'knReloadAudit'}); } catch (err) { /* ignore */ } await new Promise(r => setTimeout(r, 2500)); }   // newest audit files
    const send = o => window.postMessage({dhCompared: {req, ...o}}, location.origin);
    try { chrome.runtime.sendMessage({type: 'knEnsureAudit'}); } catch (err) { return send({error: 'extension reloaded'}); }
    await ensureLookups();
    for (const pid of pids || []) {
      const [app, buf] = await Promise.all([fetchApp(pid), (pdfs && pdfs[pid]) || fetchPdf(pid)]);
      if (!app || !app.text) { send({pid, error: 'data: ' + (app && app.error)}); continue; }
      if (!buf) { send({pid, error: pdfApi ? 'pdf fetch failed' : 'pdf address not learned yet'}); continue; }
      const k = req + '_' + pid;
      const res = new Promise(r => {
        const h = (ch, area) => { if (area === 'local' && ch['kn_cmpres_' + k] && ch['kn_cmpres_' + k].newValue) { chrome.storage.onChanged.removeListener(h); r(ch['kn_cmpres_' + k].newValue); } };
        chrome.storage.onChanged.addListener(h);
        setTimeout(() => { chrome.storage.onChanged.removeListener(h); r({error: 'audit page did not answer'}); }, 60000);
      });
      await chrome.storage.local.set({['kn_cmp_' + k]: {text: app.text, base: app.base, b64: b64Of(buf)}});
      const out = await res;
      chrome.storage.local.remove('kn_cmpres_' + k);
      send({pid, ...out});
    }
    send({done: true});
  });

  // ───────────── the "চেক" cell: check button and result in one place, plus a note ─────────────
  // খানা নিরীক্ষা (khana/audit.js) keeps a small index {id: {n, at, score, lvl, counts, top[]}} in chrome.storage.
  //   not checked yet → "🧾 চেক" button
  //   checked         → the label "✔ n বার · score" IS the button (click = check again); "↗" opens the full result
  //   📝              → a short note of your own, kept in this browser (kn_notes), shown under the label
  // 🔒 "স্থায়ীভাবে চেক করা হয়েছে" (kn_done {id: {at}}): never checked again — not by any button — and can be hidden
  let knIndex = {}, knNotes = {}, knDone = {}, knTags = {};
  // fixed reasons from the field / phone check, per application: kn_tags {id: {at, list: [{k, who}]}}
  const TAGS = [
    {k: 'reg_fix', g: 'reg', t: 'নিবন্ধন সংশোধন দরকার', who: true, bad: true},
    {k: 'reg_nf', g: 'reg', t: 'নিবন্ধন পাওয়া যায়নি', who: true, bad: true},
    {k: 'reg_wrong', g: 'reg', t: 'নিবন্ধন নম্বর ভুল', who: true, bad: true},
    {k: 'reg_ok', g: 'reg', t: 'নিবন্ধন ঠিক আছে'},
    {k: 'ph_off', g: 'ph', t: 'ফোন বন্ধ — যাচাই হয়নি', bad: true},
    {k: 'ph_wrong', g: 'ph', t: 'ফোন নম্বর ভুল', bad: true},
    {k: 'ph_busy', g: 'ph', t: 'ফোন ব্যস্ত', bad: true},
    {k: 'ph_noans', g: 'ph', t: 'ফোন ধরেনি', bad: true},
    {k: 'ph_ok', g: 'ph', t: 'ফোনে যাচাই হয়েছে'},
  ];
  const TAG = Object.fromEntries(TAGS.map(t => [t.k, t]));
  const tagsOf = id => ((knTags[id] || {}).list || []).filter(x => TAG[x.k]);
  const tagText = id => tagsOf(id).map(x => TAG[x.k].t + (x.who ? ' — ' + x.who : '')).join('; ');
  const hasTag = (id, k) => tagsOf(id).some(x => k === 'reg_any' ? TAG[x.k].g === 'reg' && TAG[x.k].bad : k === 'ph_any' ? TAG[x.k].g === 'ph' && TAG[x.k].bad : x.k === k);
  const knWaiters = [], knState = {};
  try {
    chrome.storage.local.get(['kn_index', 'kn_notes', 'kn_done', 'kn_tags']).then(d => { knIndex = d.kn_index || {}; knNotes = d.kn_notes || {}; knDone = d.kn_done || {}; knTags = d.kn_tags || {}; apply(); });
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== 'local' || !(ch.kn_index || ch.kn_notes || ch.kn_done || ch.kn_tags)) return;
      if (ch.kn_tags) knTags = ch.kn_tags.newValue || {};
      if (ch.kn_index) { knIndex = ch.kn_index.newValue || {}; knWaiters.splice(0).forEach(w => w()); }
      if (ch.kn_notes) knNotes = ch.kn_notes.newValue || {};
      if (ch.kn_done) knDone = ch.kn_done.newValue || {};
      clearTimeout(timer); timer = setTimeout(apply, 200);
    });
  } catch (e) { /* extension reloaded: marks come back after a page refresh */ }
  const knWaitIndex = (id, before, ms) => new Promise(res => {
    const end = Date.now() + ms;
    const check = () => {
      const x = knIndex[id];
      if (x && x.at > before) return res(true);
      if (Date.now() > end) return res(false);
      knWaiters.push(check); setTimeout(() => { const k = knWaiters.indexOf(check); if (k >= 0) { knWaiters.splice(k, 1); check(); } }, 1500);
    };
    check();
  });
  const whenBn = t => new Date(t).toLocaleString('bn-BD', {day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'});
  function renderKnCell(c, id) {
    const st = knState[id], x = knIndex[id], note = knNotes[id], done = knDone[id];
    const tg = tagsOf(id);
    const sig = [id, st, x && x.n, x && x.score, x && x.lvl, x && x.at, note && note.text, done && done.at, JSON.stringify(tg)].join('|');
    if (c.dataset.sig === sig) return;
    c.dataset.sig = sig; c.dataset.id = id;
    let main;
    if (done) main = `<span class="dh-kn done" title="${esc('স্থায়ীভাবে চেক করা হয়েছে (' + whenBn(done.at) + ') — আর চেক হবে না। খুলতে 🔒 চাপুন।' + (x ? '\n' + toBn(x.n) + ' বার চেক · ঝুঁকি-স্কোর ' + toBn(x.score) : ''))}">🔒 স্থায়ী${x ? ' · ' + toBn(x.score) : ''}</span>` +
      (x ? `<button type="button" class="dh-kn-go" data-k="open" title="পুরো ফলাফল (খানা নিরীক্ষা পাতা)" aria-label="পুরো ফলাফল">↗</button>` : '');
    else if (st === 'busy') main = '<span class="dh-kn busy" title="পুরো আবেদনের তথ্য আনা ও যাচাই হচ্ছে — এই ট্যাবেই থাকুন">⏳ চেক হচ্ছে…</span>';
    else if (st === 'wait') main = '<span class="dh-kn wait" title="এই চেক সারিতে আছে — আগেরগুলো শেষ হলে শুরু হবে">… অপেক্ষায়</span>';
    else if (st === 'fail') main = '<button type="button" class="dh-kn fail" data-k="check" title="পিডিএফ আনা যায়নি — প্রিভিউ পাতায় &quot;আবেদন ডাউনলোড করুন&quot; বোতাম আছে কি না দেখে আবার চাপুন">⚠ হয়নি — আবার</button>';
    else if (x) {
      const tip = `${toBn(x.n)} বার চেক · শেষবার ${whenBn(x.at)} · ঝুঁকি-স্কোর ${toBn(x.score)}` +
        ((x.top || []).length ? '\n\n' + x.top.map(f => `• [${f.sev}] ${f.msg}`).join('\n') : '\nকোনো সমস্যা নেই') + '\n\nচাপলে আবার চেক হবে';
      main = `<button type="button" class="dh-kn l${x.lvl || 0}" data-k="check" title="${esc(tip)}">✔ ${toBn(x.n)} বার · ${toBn(x.score)}</button>` +
        `<button type="button" class="dh-kn-go" data-k="open" title="পুরো ফলাফল (খানা নিরীক্ষা পাতা)" aria-label="পুরো ফলাফল">↗</button>`;
    } else main = '<button type="button" class="dh-chk" data-k="check" title="পুরো আবেদনপত্র (পিডিএফ) খানা নিরীক্ষায় চেক — এই ট্যাবেই">🧾 চেক</button>';
    const lock = `<button type="button" class="dh-lock-b${done ? ' on' : ''}" data-k="lock" title="${done ? 'স্থায়ী চিহ্ন তুলে দিন (আবার চেক করা যাবে)' : 'স্থায়ীভাবে চেক করা হয়েছে — আর কখনো চেক হবে না, চাইলে তালিকা থেকে লুকানো যাবে'}" aria-label="স্থায়ী">${done ? '🔒' : '🔓'}</button>`;
    const tagB = `<button type="button" class="dh-tag-b${tg.length ? ' has' : ''}" data-k="tag" title="${tg.length ? esc('যাচাইয়ের কারণ: ' + tagText(id)) : 'যাচাইয়ের কারণ লিখুন — নিবন্ধন / ফোন'}" aria-label="যাচাইয়ের কারণ">🏷</button>`;
    const tagLine = tg.length ? `<div class="dh-tags" data-k="tag">${tg.map(z => `<span class="dh-tag ${TAG[z.k].bad ? 'bad' : 'ok'}">${esc(TAG[z.k].t)}${z.who ? ` <i>— ${esc(z.who)}</i>` : ''}</span>`).join('')}</div>` : '';
    c.innerHTML = `<div class="dh-knrow">${main}${lock}${tagB}<button type="button" class="dh-note-b${note ? ' has' : ''}" data-k="note" title="${note ? esc('নোট: ' + note.text + '\n(' + whenBn(note.at) + ')') : 'নোট রাখুন'}" aria-label="নোট">📝</button></div>` +
      tagLine + (note ? `<div class="dh-note-t" data-k="note" title="${esc(note.text)}">${esc(note.text)}</div>` : '');
  }
  // clicks inside any "চেক" cell (one listener for the whole page)
  document.addEventListener('click', e => {
    const b = e.target.closest('td.dh-kncol [data-k]');
    if (!b) return;
    e.stopPropagation(); e.preventDefault();
    const id = b.closest('td.dh-kncol').dataset.id;
    if (!id) return;
    if (b.dataset.k === 'check') {
      // one application: খানা নিরীক্ষা opens in its own tab now (from the click — tabs opened later are blocked) and shows this result when ready
      if (window.__dhWeb && !batchRun && !knDone[id]) window.__dhWeb.openAudit(id, true);
      checkInline(id);
    }
    else if (b.dataset.k === 'open') { if (window.__dhWeb) window.__dhWeb.openAudit(id, true); else try { chrome.runtime.sendMessage({type: 'knOpen', force: true, id}); } catch (err) { /* reloaded */ } }
    else if (b.dataset.k === 'note') noteEditor(id, b);
    else if (b.dataset.k === 'lock') toggleDone(id);
    else if (b.dataset.k === 'tag') tagPicker(id, b);
  }, true);
  function noteEditor(id, anchor) {
    document.getElementById('dh-note-pop')?.remove();
    const p = document.createElement('div'); p.id = 'dh-note-pop'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'নোট');
    const cur = knNotes[id];
    p.innerHTML = `<b>📝 নোট — আবেদন ${toBn(id)}</b><textarea rows="4" placeholder="যেমন: সরেজমিনে যেতে হবে / ফোনে কথা হয়েছে…">${esc(cur ? cur.text : '')}</textarea>
      <div class="a"><button type="button" class="pri" data-n="save">সংরক্ষণ</button>${cur ? '<button type="button" data-n="del">মুছুন</button>' : ''}<button type="button" data-n="x">বাতিল</button></div>
      <div class="dh-muted">নোট শুধু এই ব্রাউজারে থাকে — সাইটে যায় না।</div>`;
    document.body.appendChild(p);
    const r = anchor.getBoundingClientRect();
    p.style.top = Math.min(window.innerHeight - p.offsetHeight - 10, r.bottom + 6) + 'px';
    p.style.left = Math.max(10, Math.min(window.innerWidth - p.offsetWidth - 10, r.right - p.offsetWidth)) + 'px';
    const ta = p.querySelector('textarea'); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    const close = () => { p.remove(); document.removeEventListener('mousedown', outside, true); };
    const outside = ev => { if (!p.contains(ev.target)) close(); };
    setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
    const store = async notes => { knNotes = notes; try { await chrome.storage.local.set({kn_notes: notes}); } catch (err) { /* reloaded */ } apply(); };
    p.addEventListener('click', async ev => {
      const k = ev.target.closest('[data-n]')?.dataset.n; if (!k) return;
      if (k === 'save') { const t = ta.value.trim(); const n = {...knNotes}; if (t) n[id] = {text: t, at: Date.now()}; else delete n[id]; await store(n); close(); }
      if (k === 'del') { const n = {...knNotes}; delete n[id]; await store(n); close(); }
      if (k === 'x') close();
    });
    ta.addEventListener('keydown', ev => { if (ev.key === 'Escape') close(); if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) p.querySelector('[data-n="save"]').click(); });
  }
  function knMark(cellEl, id) { renderKnCell(cellEl, id); }
  // the reason picker: the group's fixed reasons; for a birth-registration reason, whose (applicant or a member)
  function tagPicker(id, anchor) {
    document.getElementById('dh-tag-pop')?.remove();
    const cur = tagsOf(id);
    const mems = ((knIndex[id] || {}).members || []).map(m => m.n + (m.r ? ' (' + m.r + ')' : '')).filter(Boolean);
    const p = document.createElement('div');
    p.id = 'dh-tag-pop'; p.className = 'dh-note-pop';
    // জন্ম নিবন্ধন: one line per member, each with its own result — several registrations can each have a problem.
    // (Not checked yet → no member list: free lines where the name is typed.)
    const regTags = TAGS.filter(t => t.g === 'reg');
    const regCur = cur.filter(x => TAG[x.k].g === 'reg');
    const people = [...new Set([...mems, ...regCur.map(x => x.who).filter(Boolean)])];
    const sel = v => `<select data-reg><option value="">—</option>${regTags.map(t => `<option value="${t.k}" ${v === t.k ? 'selected' : ''}>${esc(t.t)}</option>`).join('')}</select>`;
    const regRows = people.length
      ? people.map(w => { const on = regCur.find(x => x.who === w); return `<label class="dh-tag-opt dh-reg-row" data-who="${esc(w)}"><span class="w">${esc(w)}</span>${sel(on && on.k)}</label>`; }).join('')
      : [0, 1, 2].map(k => { const on = regCur[k]; return `<label class="dh-tag-opt dh-reg-row"><input type="text" class="w" placeholder="সদস্যের নাম" value="${esc(on && on.who || '')}">${sel(on && on.k)}</label>`; }).join('');
    p.innerHTML = `<b>যাচাইয়ের কারণ — ${toBn(id)}</b>` +
      `<div class="dh-tag-h">জন্ম নিবন্ধন</div>${regRows}` +
      `<div class="dh-tag-h">ফোন</div>` + TAGS.filter(t => t.g === 'ph').map(t => `<label class="dh-tag-opt"><input type="checkbox" value="${t.k}" ${cur.some(x => x.k === t.k) ? 'checked' : ''}> ${esc(t.t)}</label>`).join('') +
      '<div class="acts"><button type="button" data-n="save">সেভ</button><button type="button" data-n="x">বাতিল</button></div>';
    document.body.appendChild(p);
    const rc = anchor.getBoundingClientRect();
    p.style.top = Math.max(10, Math.min(window.innerHeight - p.offsetHeight - 10, rc.bottom + 6)) + 'px';
    p.style.left = Math.max(10, Math.min(window.innerWidth - p.offsetWidth - 10, rc.left)) + 'px';
    const close = () => { p.remove(); document.removeEventListener('mousedown', out, true); };
    const out = ev => { if (!p.contains(ev.target)) close(); };
    setTimeout(() => document.addEventListener('mousedown', out, true), 0);
    p.addEventListener('click', async ev => {
      const k = ev.target.closest('[data-n]')?.dataset.n; if (!k) return;
      if (k === 'x') return close();
      const reg = [...p.querySelectorAll('.dh-reg-row')].map(row => {
        const k2 = row.querySelector('select[data-reg]').value;
        const who = row.dataset.who || (row.querySelector('input.w') || {}).value || '';
        return k2 ? {k: k2, ...(who.trim() ? {who: who.trim()} : {})} : null;
      }).filter(Boolean);
      const ph = [...p.querySelectorAll('input[type=checkbox]:checked')].map(c => ({k: c.value}));
      const list = reg.concat(ph);
      const n = {...knTags};
      if (list.length) n[id] = {at: Date.now(), list}; else delete n[id];
      knTags = n;
      try { await chrome.storage.local.set({kn_tags: n}); } catch (err) { /* reloaded */ }
      close(); apply();
    });
  }

  function knRowState(id, st) {
    if (st) knState[id] = st; else delete knState[id];
    const r = rowById(id);
    if (r) { r.classList.toggle('dh-checking', st === 'busy' || st === 'wait'); if (L.ver != null) renderKnCell(knCell(r), id); }
    if (st === 'fail') setTimeout(() => { if (knState[id] === 'fail') { delete knState[id]; const rr = rowById(id); if (rr && L.ver != null) renderKnCell(knCell(rr), id); } }, 15000);
  }
  async function toggleDone(id) {
    const n = {...knDone};
    if (n[id]) { if (!confirm('আবেদন ' + toBn(id) + ' থেকে "স্থায়ীভাবে চেক করা হয়েছে" চিহ্ন তুলে দেবেন? এরপর আবার চেক করা যাবে।')) return; delete n[id]; }
    else n[id] = {at: Date.now()};
    knDone = n;
    try { await chrome.storage.local.set({kn_done: n}); } catch (err) { /* reloaded */ }
    apply();
  }
  // one application's 🧾 চেক: its result (খানা নিরীক্ষা) opens as soon as the check is done
  async function checkInline(id) {
    if (!id || knDone[id]) return;
    const r = rowById(id);
    if (r) { r.hidden = false; r.classList.add('dh-flash'); setTimeout(() => r.classList.remove('dh-flash'), 2400); }
    const before = (knIndex[id] || {}).at || 0;
    if (batchRun) return batchCheck([id], {inline: true});      // waits its turn behind a running batch: no jump then
    await batchCheck([id], {inline: true});
    if (((knIndex[id] || {}).at || 0) > before) { try { chrome.runtime.sendMessage({type: 'knOpen', force: true, id}); } catch (err) { /* reloaded */ } }
  }


  // Preview page asked to verify an application: open its যাচাই window here.
  // The list tab also serves "previous / next" for the Preview page's queue.
  const rowById = id => getRows().find(r => info(r).id === id);
  let pendingNav = null;
  window.addEventListener('message', e => {           // href captured by newtab.js (page world)
    if (e.source !== window || !e.data || !e.data.dhHref || !pendingNav || !chan) return;
    chan.postMessage({type: 'goto', href: e.data.dhHref, ...pendingNav});
    pendingNav = null;
  });
  if (chan) chan.onmessage = async e => {
    const m = e.data || {};
    if (isPreview()) return;
    if (m.type === 'nav') {
      // queue = visible rows in their current order; "unverified only" when the list has a status column
      const rows = getRows().filter(r => !r.hidden);
      const q = L.ver != null && m.onlyUnver ? rows.filter(r => /^(not|edit)$/.test(info(r).ver) || info(r).id === m.fromId) : rows;
      const i = q.findIndex(r => info(r).id === m.fromId);
      // the current one may have left the list after saving: then "next" is the first one in the queue
      const target = i < 0 ? (m.dir > 0 ? q[0] : null) : q[i + m.dir];
      if (!target) { chan.postMessage({type: 'gotoNone', forId: m.fromId, dir: m.dir}); return; }
      const btn = [...target.querySelectorAll('button')].find(b => /প্রিভিউ|দেখুন/.test(b.innerText));
      if (!btn) return;
      const left = q.filter(r => /^(not|edit)$/.test(info(r).ver)).length;
      pendingNav = {forId: m.fromId, pos: i + m.dir + 1, total: q.length, left};
      document.documentElement.dataset.dhCapture = '1';
      btn.click();
      setTimeout(() => { delete document.documentElement.dataset.dhCapture; }, 1500);
      return;
    }
    if (m.type === 'ping') { const rw = rowById(m.id); chan.postMessage({type: 'pong', pingId: m.pingId, v: HELPER_VERSION, has: !!rw, ver: rw ? info(rw).ver : null, page: pageKey(), tab: TAB_ID}); return; }
    if (m.type === 'decide') { if (m.to === TAB_ID) openDecision(m); return; }
    if (m.type !== 'verify') return;
    const row = rowById(m.id);
    if (!row) return;
    chan.postMessage({type: 'verifyAck', id: m.id});
    pendingProblems = m.problems || [];
    // only a যাচাই started from a 🧾 চেক tab opens the next one after saving
    autoNextFrom = m.fromCheck ? m.id : null; autoNextSeen = false;
    row.hidden = false; row.scrollIntoView({block: 'center'});
    row.classList.add('dh-flash'); setTimeout(() => row.classList.remove('dh-flash'), 2500);
    const btn = [...row.querySelectorAll('button')].find(b => b.innerText.trim() === 'যাচাই');
    if (btn) btn.click();
    try { chrome.runtime.sendMessage({type: 'focusMe'}); } catch (err) { /* extension reloaded */ }
  };

  // ───────────── preview page: inconsistency check ─────────────
  // All ten tabs of the preview are already in the page (hidden), so everything is read without clicking.
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
  const pvItems = () => [...document.querySelectorAll('.v-window-item')];
  const pvTabs = () => [...document.querySelectorAll('.v-tab')].filter(t => t.offsetParent !== null || t.closest('.v-tabs'));
  const isPvReady = () => { const n = pvTabs().length; return n > 0 && pvItems().length >= n; };
  // The site builds a tab's content only when it is first opened, so open each tab once, then go back.
  let preparing = false;
  async function preparePreview() {
    if (preparing || isPvReady() || !pvTabs().length) return;
    preparing = true;
    const tabs = pvTabs(), first = tabs.find(t => t.classList.contains('v-tab--active')) || tabs[0];
    document.documentElement.classList.add('dh-loading');
    for (const t of tabs) {
      const before = pvItems().length;
      t.click();
      for (let k = 0; k < 20 && pvItems().length === before; k++) await sleep(50);
    }
    first.click();
    await sleep(100);
    document.documentElement.classList.remove('dh-loading');
    preparing = false;
    apply();
  }
  // label -> value pairs: every field on the preview is .elig-item > .elig-label + .elig-value
  // Address fields appear twice (permanent / collection address), so they are also stored as "<card title> › <label>".
  const readFields = () => {
    const F = {};
    document.querySelectorAll('.elig-item').forEach(it => {
      const k = norm(it.querySelector('.elig-label')?.textContent);
      const vEl = it.querySelector('.elig-value');
      if (!k || !vEl) return;
      const chips = [...vEl.querySelectorAll('.elig-chip')].map(c => norm(c.textContent)).filter(Boolean);
      const v = chips.length ? chips.join(', ') : norm(vEl.textContent);
      const card = it.closest('.address-sub-card');
      if (card) F[norm(card.querySelector('.font-weight-bold, .text-subtitle-1')?.textContent) + ' › ' + k] = v;
      if (!(k in F)) F[k] = v;
      if (k.includes('পরিসম্পদ')) F.__assets = v;
    });
    return F;
  };
  // find a table by its header cells (not body text: a name like "খাতুন" contains "খাত")
  const tableIn = (...heads) => [...document.querySelectorAll('table')].find(t => {
    const hs = [...t.querySelectorAll('thead th')].map(h => norm(h.textContent));
    return heads.every(k => hs.some(h => h === k || h.startsWith(k + ' ') || h.startsWith(k + '(')));
  });
  const famTable = () => {
    const t = tableIn('সম্পর্ক');
    if (!t) return [];
    const hs = [...t.querySelectorAll('thead th')].map(h => norm(h.textContent));
    const ix = k => hs.findIndex(h => h.includes(k));
    const [iN, iE, iR, iId, iInc, iJob] = [ix('নাম (বাংলা)'), ix('ইংরেজি'), ix('সম্পর্ক'), ix('এনআইডি'), ix('আয়'), ix('চাকুরী')];
    return [...t.querySelectorAll('tbody tr')].filter(r => r.cells.length > 3).map(r => {
      const c = i => i >= 0 && r.cells[i] ? norm(r.cells[i].textContent) : '';
      return {name: c(iN), en: c(iE), rel: c(iR), id: digits(c(iId)).replace(/\D/g, ''), inc: +digits(c(iInc)).replace(/\D/g, '') || 0, job: c(iJob)};
    });
  };
  const num = s => { const n = parseInt(digits(s), 10); return isNaN(n) ? null : n; };
  // অর্থ ব্যবহার: rows of {what, amt} plus the "মোট" line
  const moneyTable = () => {
    const t = tableIn('খাত', 'পরিমাণ');
    if (!t) return null;
    const rows = []; let total = null;
    t.querySelectorAll('tbody tr').forEach(r => {
      const what = norm(r.cells[0]?.textContent), amt = num((r.cells[1]?.textContent || '').replace(/,/g, ''));
      if (!what) return;
      if (what === 'মোট') total = amt; else rows.push({what, amt: amt || 0});
    });
    return {rows, total};
  };
  // gender guess for a family member: relation first, then name prefix
  const MALE_REL = /^(নিজ_পুরুষ|স্বামী|পুত্র|ছেলে|পিতা|বাবা|ভাই|শ্বশুর|দাদা|নানা|জামাই|চাচা|মামা|ভাতিজা|ভাগ্নে)$/;
  const FEMALE_REL = /^(স্ত্রী|কন্যা|মেয়ে|মাতা|মা|বোন|শাশুড়ি|শাশুড়ী|দাদি|দাদী|নানি|নানী|নাতনি|নাতনী|পুত্রবধূ|বউমা|চাচি|মামি|ভাতিজি|ভাগ্নি)$/;
  const relGender = m => MALE_REL.test(m.rel) ? 'M' : FEMALE_REL.test(m.rel) ? 'F' : null;
  const nameGender = m => {
    const n = (m.name + ' ' + m.en).toUpperCase().replace(/[.,]/g, ' ');
    if (/(^|\s)(মোছাঃ|মোসাঃ|মোসাম্মৎ|মোছাম্মৎ|মিসেস|বেগম|খাতুন|আক্তার|আখতার|MST|MOST|MOSAMMAT|MRS|BEGUM|KHATUN|AKTER|AKTAR|AKHTER)(\s|$)/.test(n)) return 'F';
    if (/(^|\s)(মোঃ|মোহাম্মদ|মুহাম্মদ|MD|MOHAMMAD|MUHAMMAD|MOHAMMED)(\s|$)/.test(n)) return 'M';
    return null;
  };
  const genderOf = m => nameGender(m) || relGender(m);
  const OLDER_REL = /^(মাতা|মা|পিতা|বাবা|শ্বশুর|শাশুড়ি|শাশুড়ী|দাদা|দাদি|দাদী|নানা|নানি|নানী)$/;
  const YOUNGER_REL = /^(পুত্র|কন্যা|ছেলে|মেয়ে|নাতি|নাতনি|নাতনী|পুত্রবধূ|জামাই)$/;

  // ───────────── সমস্যা → ধরন + করণীয় (written for this helper) ─────────────
  const FIXES = [
    [/সরকারি চাকুরিজীবী দেখানো/, 'পেশা ও আয়', 'অপ্রাপ্তবয়স্ক সদস্যের "সরকারি চাকুরী" উত্তর "না" করুন, অথবা জন্ম তারিখ যাচাই করুন।'],
    [/বর্তমানে শিক্ষার্থী/, 'শিক্ষা', 'বয়স অনুযায়ী "বর্তমানে শিক্ষার্থী" উত্তরটি ঠিক করুন।'],
    [/সাক্ষরতা/, 'শিক্ষা', 'সাক্ষরতা ও শিক্ষার স্তর মিলিয়ে সংশোধন করুন।'],
    [/-এর শিক্ষা "/, 'শিক্ষা', 'বয়স অনুযায়ী শিক্ষার স্তর ঠিক করুন (শিশুর ক্ষেত্রে "প্রযোজ্য নয়" বা সঠিক শ্রেণি)।'],
    [/পেশা "ছাত্র/, 'শিক্ষা', 'পেশা ও "বর্তমানে শিক্ষার্থী" উত্তর মিলিয়ে ঠিক করুন।'],
    [/পেশা "বেকার"/, 'পেশা ও আয়', 'পেশা অথবা আয় — যেটি ভুল — সংশোধন করুন।'],
    [/প্রতিবন্ধী/, 'সদস্য ও পরিবার', 'প্রতিবন্ধী হ্যাঁ/না আর প্রতিবন্ধিতার ধরন একসাথে মিলিয়ে ঠিক করুন।'],
    [/নামে জাতীয় পরিচয়পত্র/, 'নাম ও পরিচয় নম্বর', '১৬ বছরের কম সদস্যের ক্ষেত্রে জন্ম নিবন্ধন নম্বর দিন, অথবা জন্ম তারিখ যাচাই করুন।'],
    [/লেখা, কিন্তু লিঙ্গ/, 'সদস্য ও পরিবার', 'সম্পর্ক অথবা লিঙ্গ — যেটি ভুল — সংশোধন করুন।'],
    [/দুজনেরই লিঙ্গ/, 'সদস্য ও পরিবার', 'আবেদনকারী বা স্বামী/স্ত্রীর লিঙ্গ সংশোধন করুন।'],
    [/মা ও .*বয়সের ব্যবধান/, 'বয়স ও জন্মতারিখ', 'মা ও সন্তানের জন্ম তারিখ জন্ম নিবন্ধন/NID দেখে সংশোধন করুন।'],
    [/দেখানো হয়েছে$/, 'বয়স ও জন্মতারিখ', 'অফিসে বসে "অবিবাহিত" করবেন না — খানায় গিয়ে জন্ম নিবন্ধন দেখে বয়স ও বৈবাহিক অবস্থা যাচাই করুন।'],
    [/অন্য আবেদনেও আছে/, 'অন্য আবেদনের সাথে মিল', 'দুটো আবেদন পাশাপাশি খুলে দেখুন — একই খানা দুবার জমা, খানা ভাগ হওয়া, না ভুল নম্বর। দুবার জমা হলে একটি প্রত্যাখ্যান করুন।'],
    [/এনআইডির জন্মসাল/, 'বয়স ও জন্মতারিখ', 'NID কার্ড দেখে জন্ম তারিখ বা NID নম্বর — যেটি ভুল — সংশোধন করুন।'],
    [/"বয়স" ঘরে/, 'বয়স ও জন্মতারিখ', 'জন্ম তারিখ অনুযায়ী "বয়স" ঘর ঠিক করুন।'],
    [/আবেদনকারীর বয়স ১৮-এর কম/, 'বয়স ও জন্মতারিখ', 'জন্ম তারিখ NID/জন্ম নিবন্ধনের সাথে মিলিয়ে দেখুন; ১৮ বছরের কম হলে আবেদনকারী বদলাতে হবে।'],
    [/জন্ম তারিখ পড়া যায়নি/, 'বয়স ও জন্মতারিখ', 'প্রিভিউতে জন্ম তারিখ নিজে দেখে নিন।'],
    [/এনআইডি নম্বরের দৈর্ঘ্য|সদস্যের নম্বরের দৈর্ঘ্য/, 'নাম ও পরিচয় নম্বর', 'NID ১০/১৩/১৭ এবং জন্ম নিবন্ধন ১৭ সংখ্যার হয় — কার্ড দেখে নম্বর সংশোধন করুন।'],
    [/নম্বর নেই$/, 'নাম ও পরিচয় নম্বর', 'সদস্যদের NID বা জন্ম নিবন্ধন নম্বর যোগ করুন।'],
    [/একই এনআইডি\/জন্মনিবন্ধন একাধিকবার/, 'সদস্য ও পরিবার', 'একই সদস্য দুবার লেখা হয়েছে কি না দেখুন; ডুপ্লিকেট সারি মুছে দিন।'],
    [/"নিজ"/, 'সদস্য ও পরিবার', 'পারিবারিক তালিকায় আবেদনকারীকে ঠিক একবার "নিজ" হিসেবে রাখুন।'],
    [/এনআইডি পারিবারিক তালিকায় নেই/, 'সদস্য ও পরিবার', 'আবেদনকারীর নিজের সারিতে তার NID ঠিকমতো লেখা আছে কি না দেখুন।'],
    [/খানার সদস্য সংখ্যা .* লেখা, কিন্তু পারিবারিক তালিকায়/, 'সদস্য ও পরিবার', 'খানায় আসলে কয়জন থাকেন জেনে "খানার সদস্য সংখ্যা" অথবা সদস্য-তালিকা সংশোধন করুন।'],
    [/পুরুষ .* \+ নারী .* \+ হিজড়া/, 'সদস্য ও পরিবার', 'পুরুষ, নারী ও হিজড়া সংখ্যার যোগফল খানার মোট সদস্যের সমান করুন (শিশুরাও এর ভেতরে)।'],
    [/পুরুষ\+নারী\+হিজড়া/, 'সদস্য ও পরিবার', 'পুরুষ/নারী সংখ্যা সদস্য-তালিকার সাথে মিলিয়ে ঠিক করুন।'],
    [/(পুরুষ|নারী) সদস্য .* লেখা, কিন্তু সম্পর্ক\/নাম/, 'সদস্য ও পরিবার', 'সদস্য-তালিকা দেখে পুরুষ ও নারী সদস্যের সংখ্যা গুনে ঠিক করুন।'],
    [/শিশু/, 'সদস্য ও পরিবার', 'সদস্য-তালিকায় ১৮ বছরের কম কয়জন গুনে "খানার শিশু সংখ্যা" ঠিক করুন।'],
    [/লেখা, কিন্তু জন্মসাল/, 'সদস্য ও পরিবার', 'সম্পর্ক সংশোধন করুন (যেমন মাতা → কন্যা/পুত্র), অথবা সদস্যের জন্ম তারিখ ঠিক করুন।'],
    [/লেখা, কিন্তু নাম দেখে/, 'সদস্য ও পরিবার', 'সম্পর্ক অথবা নাম — যেটি ভুল — সংশোধন করুন (যেমন মোঃ নাম হলে পুত্র/স্বামী)।'],
    [/বৈবাহিক অবস্থা .*কিন্তু তালিকায় স্বামী\/স্ত্রী আছে/, 'সদস্য ও পরিবার', 'আবেদনকারীর বৈবাহিক অবস্থা অথবা তালিকার স্বামী/স্ত্রী — যেটি ভুল — সংশোধন করুন।'],
    [/বিবাহিত", কিন্তু তালিকায় স্বামী\/স্ত্রী নেই/, 'সদস্য ও পরিবার', 'স্বামী/স্ত্রী একই খানায় থাকেন কি না জেনে তালিকায় যোগ করুন, না থাকলে কারণ লিখে রাখুন।'],
    [/জন স্বামী\/স্ত্রী/, 'সদস্য ও পরিবার', 'একাধিক স্বামী/স্ত্রী সঠিক কি না দেখুন; ভুল সম্পর্ক সংশোধন করুন।'],
    [/আবেদনকারী (পুরুষ|নারী), কিন্তু তালিকায়/, 'সদস্য ও পরিবার', 'আবেদনকারীর লিঙ্গ অথবা স্বামী/স্ত্রীর সম্পর্ক সংশোধন করুন।'],
    [/লিঙ্গ ".*", কিন্তু নাম/, 'নাম ও পরিচয় নম্বর', 'NID দেখে লিঙ্গ অথবা নামের পদবি (মোঃ/মোছাঃ) সংশোধন করুন।'],
    [/কিন্তু স্বামীর শিক্ষা/, 'শিক্ষা', 'স্বামী আছেন, তাই স্বামীর শিক্ষার স্তর লিখুন ("স্বামী নেই/প্রযোজ্য নয়" নয়)।'],
    [/চাকুরীজীবী"/, 'পেশা ও আয়', 'অপ্রাপ্তবয়স্ক সদস্যের পেশা/চাকুরী ঘর সংশোধন করুন।'],
    [/বাৎসরিক আয়/, 'পেশা ও আয়', 'শিশুর নামে আয় লেখা হয়েছে কি না দেখুন; আয়টি সঠিক সদস্যের ঘরে বসান।'],
    [/চাকুরিজীবী আছেন/, 'পেশা ও আয়', 'চাকুরীর তথ্য সঠিক কি না সরেজমিনে নিশ্চিত হোন।'],
    [/খানা প্রধানের বয়স/, 'বয়স ও জন্মতারিখ', 'খানা প্রধানের বয়সের ঘরটি তার আসল বয়স অনুযায়ী ঠিক করুন।'],
    [/বিদেশে/, 'সদস্য ও পরিবার', 'বিদেশে থাকা সদস্য ও রেমিট্যান্সের উত্তর মিলিয়ে সংশোধন করুন।'],
    [/অর্থ ব্যবহার/, 'অর্থ ব্যবহার', 'খাতগুলোর টাকা এমনভাবে ভাগ করুন যাতে মোট ঠিক ২৫০০ হয়।'],
    [/সন্তানের শিক্ষায়/, 'অর্থ ব্যবহার', 'খানায় শিক্ষার্থী না থাকলে "সন্তানের শিক্ষা" খাতের টাকা অন্য খাতে সরান।'],
    [/রুম\/কক্ষ সংখ্যা ০|ঘর সংখ্যা ০/, 'ঘর, বিদ্যুৎ ও রান্না', 'খানায় কয়টি ঘর/কক্ষ আছে জেনে সংখ্যা ঠিক করুন।'],
    [/কক্ষ ঘরের চেয়ে কম/, 'ঘর, বিদ্যুৎ ও রান্না', 'ঘর ও কক্ষের সংখ্যা মিলিয়ে সংশোধন করুন (প্রতিটি ঘরে অন্তত একটি কক্ষ)।'],
    [/পৃথক রান্নাঘর/, 'ঘর, বিদ্যুৎ ও রান্না', 'কক্ষ সংখ্যা অথবা রান্নাঘর/খাবার ঘরের উত্তর ঠিক করুন।'],
    [/কক্ষ মাত্র/, 'ঘর, বিদ্যুৎ ও রান্না', 'কক্ষ বা সদস্য সংখ্যা লেখায় ভুল হয়েছে কি না খানায় গিয়ে মিলিয়ে দেখুন।'],
    [/বিদ্যুৎ সংযোগ/, 'ঘর, বিদ্যুৎ ও রান্না', 'বিদ্যুতের উৎস অথবা বৈদ্যুতিক সম্পদের তালিকা — যেটি ভুল — সংশোধন করুন।'],
    [/এলপিজি/, 'ঘর, বিদ্যুৎ ও রান্না', 'রান্নার জ্বালানি আর এলপিজির পরিমাণ একসাথে মিলিয়ে ঠিক করুন।'],
    [/ছাদ পাকা/, 'ঘর, বিদ্যুৎ ও রান্না', 'ঘরের ছাদ/মেঝের উপকরণ সরেজমিনে দেখে সংশোধন করুন।'],
    [/ডিজেল/, 'ঘর, বিদ্যুৎ ও রান্না', 'কৃষিকাজ না থাকলে ডিজেলের পরিমাণ ০ করুন, থাকলে শ্রমের উত্তর ঠিক করুন।'],
    [/মোবাইল নম্বর সঠিক নয়/, 'ঠিকানা, মোবাইল ও ব্যাংক', '১১ সংখ্যার সঠিক মোবাইল নম্বর (০১৩–০১৯) লিখুন।'],
    [/অ্যাকাউন্ট ধরন|মোবাইল ব্যাংকিং হিসাব নেই/, 'ঠিকানা, মোবাইল ও ব্যাংক', 'অ্যাকাউন্টের ধরন ও নম্বর একসাথে মিলিয়ে সংশোধন করুন।'],
    [/হিসাবের নাম/, 'ঠিকানা, মোবাইল ও ব্যাংক', 'হিসাবটি আবেদনকারীর নিজের কি না দেখুন; না হলে মালিকানা "নিজ" থেকে বদলান।'],
    [/ঠিকানায় অমিল/, 'ঠিকানা, মোবাইল ও ব্যাংক', 'স্থায়ী ও তথ্য সংগ্রহের ঠিকানা মিলিয়ে দেখুন — অন্য এলাকার আবেদন কি না নিশ্চিত হোন।'],
    [/ফাঁকা$/, 'নাম ও পরিচয় নম্বর', 'ফাঁকা ঘরটি পূরণ করুন।'],
  ];
  const describe = x => {
    const hit = FIXES.find(([re]) => re.test(x.t));
    return {...x, cat: hit ? hit[1] : 'অন্যান্য', fix: hit ? hit[2] : 'তথ্যটি সরেজমিনে মিলিয়ে সংশোধন করুন।'};
  };

  // ───────────── full application data (sent by newtab.js from the page) + public name lists ─────────────
  let appData = null;
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || !e.data.dhApp) return;
    appData = e.data.dhApp;
    if (isCheck() && isPvReady()) { pvUrl = ''; apply(); }       // re-run the check with the full data
  });
  // id → Bangla name, from the site's public list used by the open application form; cached for 7 days
  const LKEY = 'dssHelper.lookups', LOOKUP_BASE = 'https://familycard-api.bhata.gov.bd/api/v1/global/lookup/get/';
  let lookups = (() => { try { const c = JSON.parse(localStorage.getItem(LKEY) || 'null'); return c && Date.now() - c.at < 7 * 864e5 ? c.map : null; } catch (e) { return null; } })();
  let lookupsLoading = null;
  function loadLookups() {
    if (lookups || lookupsLoading) return lookupsLoading;
    lookupsLoading = Promise.all(Array.from({length: 80}, (_, i) => i + 1).map(t =>
      fetch(LOOKUP_BASE + t, {headers: {Accept: 'application/json'}, credentials: 'omit'}).then(r => r.ok ? r.json() : null).catch(() => null)))
      .then(all => {
        const map = {};
        all.forEach(j => { const arr = j && (Array.isArray(j) ? j : j.data); if (Array.isArray(arr)) arr.forEach(x => { if (x && x.id != null) map[x.id] = x.value_bn || x.value_en; }); });
        if (Object.keys(map).length) { lookups = map; try { localStorage.setItem(LKEY, JSON.stringify({at: Date.now(), map})); } catch (e) { /* ignore */ } }
        lookupsLoading = null;
        if (isCheck() && isPvReady()) { pvUrl = ''; apply(); }
        return lookups;
      });
    return lookupsLoading;
  }
  const LV = id => (id == null ? '' : (lookups && lookups[id]) || '');
  const yesNo = v => v === true || v === 1 ? 'হ্যাঁ' : v === false || v === 0 ? 'না' : '';
  // add the full data to each member row of the preview table (matched by NID/birth number, else by order)
  function enrichFamily(fam) {
    const mem = appData && Array.isArray(appData.family_members) ? appData.family_members : null;
    if (!mem) return fam;
    return fam.map((m, i) => {
      const x = mem.find(z => digits(z.verification_number || '').replace(/\D/g, '') === m.id && m.id) || mem[i];
      if (!x) return m;
      const dob = Date.parse(x.dob);
      return {...m, full: x, dob: isNaN(dob) ? null : dob, dobYear: isNaN(dob) ? null : new Date(dob).getFullYear(),
        age: isNaN(dob) ? null : ageOf(dob), sex: LV(x.gender_id), marital: LV(x.maritial_status_id),
        literacy: LV(x.literacy_id), edu: LV(x.education_status_id), job2: LV(x.livelihood_profession_id) || LV(x.profession_id),
        health: LV(x.health_condition_id), student: x.is_currently_student, govJob: x.is_gov_job_holder,
        disabled: x.is_member_disabled, disType: LV(x.disability_type_id), ssnp: x.is_ssnp_covered, income: +x.estimate_annual_income || 0};
    });
  }
  // checks that need the full data
  function fullChecks(fam) {
    const P = [], add = (lvl, t) => P.push({lvl, t});
    if (!fam.some(m => m.full)) return P;
    const me = fam.find(m => m.rel === 'নিজ');
    fam.forEach(m => {
      if (!m.full) return;
      const who = `${m.name || m.en}${m.age != null ? ` (${toBn(m.age)} বছর)` : ''}`;
      // sex vs relation
      const rg = relGender(m), sx = /পুরুষ/.test(m.sex) ? 'M' : /নারী|মহিলা/.test(m.sex) ? 'F' : null;
      if (rg && sx && rg !== sx) add('bad', `${who}-কে "${m.rel}" লেখা, কিন্তু লিঙ্গ "${m.sex}"`);
      if (m.age != null) {
        if (m.age < 18 && m.marital && !/অবিবাহিত/.test(m.marital)) add('bad', `${who}-কে "${m.marital}" দেখানো হয়েছে`);
        if (m.age < 16 && (m.id.length === 10 || m.id.length === 13)) add('bad', `${who}-এর নামে জাতীয় পরিচয়পত্র (NID) নম্বর`);
        if (m.age < 5 && m.edu && !/প্রযোজ্য নয়|নেই|কোনো/.test(m.edu)) add('bad', `${who}-এর শিক্ষা "${m.edu}"`);
        if (m.age < 12 && /মাধ্যমিক|উচ্চ|স্নাতক|এসএসসি|এইচএসসি/.test(m.edu)) add('bad', `${who}-এর শিক্ষা "${m.edu}"`);
        if (m.age < 18 && m.govJob) add('bad', `${who}-কে সরকারি চাকুরিজীবী দেখানো হয়েছে`);
        if (m.age > 30 && m.student === true) add('warn', `${who}-কে বর্তমানে শিক্ষার্থী দেখানো হয়েছে`);
        if (m.age < 6 && m.student === true) add('warn', `${who}-কে বর্তমানে শিক্ষার্থী দেখানো হয়েছে`);
      }
      if (/পারেন না|নিরক্ষর/.test(m.literacy) && /মাধ্যমিক|উচ্চ|স্নাতক|এসএসসি|এইচএসসি/.test(m.edu)) add('bad', `${who}: সাক্ষরতা "${m.literacy}", কিন্তু শিক্ষা "${m.edu}"`);
      if (/ছাত্র/.test(m.job2) && m.student === false) add('warn', `${who}-এর পেশা "ছাত্র/ছাত্রী", কিন্তু বর্তমানে শিক্ষার্থী "না"`);
      if (/বেকার/.test(m.job2) && m.income > 0) add('warn', `${who}-এর পেশা "বেকার", কিন্তু বার্ষিক আয় ${toBn(m.income)} টাকা`);
      if (m.disabled === true && !m.disType) add('warn', `${who}-কে প্রতিবন্ধী বলা হয়েছে, কিন্তু প্রতিবন্ধিতার ধরন নেই`);
      if (m.disabled === false && m.disType && !/প্রযোজ্য নয়/.test(m.disType)) add('warn', `${who}: প্রতিবন্ধী "না", কিন্তু ধরন "${m.disType}"`);
    });
    // spouse of the same sex
    if (me && me.sex) fam.filter(m => /স্বামী|স্ত্রী/.test(m.rel) && m.sex).forEach(s => {
      if (s.sex === me.sex) add('bad', `আবেদনকারী ও ${s.name || s.en} (${s.rel}) দুজনেরই লিঙ্গ "${s.sex}"`);
    });
    // mother–child age gap from real dates of birth
    if (me && me.dob && /নারী|মহিলা/.test(me.sex || '')) fam.filter(m => /^(পুত্র|কন্যা|ছেলে|মেয়ে)$/.test(m.rel) && m.dob).forEach(c => {
      const gap = (c.dob - me.dob) / 31557600000;
      if (gap < 12) add('bad', `মা ও ${c.name || c.en}-এর বয়সের ব্যবধান মাত্র ${toBn(Math.max(0, Math.floor(gap)))} বছর`);
    });
    return P;
  }

  let scanning = false, lastReport = null;
  function scanPreview() {
    if (!isPvReady()) return false;
    previewPanel();
    loadLookups();
    const F = readFields(), fam = enrichFamily(famTable());
    lastReport = checkPreview(F, fam, moneyTable());
    fullChecks(fam).forEach(x => lastReport.P.push(x));
    lastReport.app = appData;
    crossDup(F, fam).forEach(x => lastReport.P.unshift(x));
    lastReport.P = lastReport.P.map(describe);
    rememberCheck(previewId(), F, lastReport.P);
    renderPreview(lastReport);
    return true;
  }
  const previewId = () => (digits(document.body.innerText).match(/\b\d{10}\b/) || [])[0];

  // Same NID / birth number in another application (from lists you have opened in this browser)
  function crossDup(F, fam) {
    const c = loadCache(), me = previewId(), out = [];
    const idx = {};
    Object.entries(c).forEach(([page, v]) => Object.entries(v.rows || {}).forEach(([id, r]) => {
      if (r.nid && id !== me) (idx[r.nid] = idx[r.nid] || []).push({page, id, name: r.name});
    }));
    const mine = digits(Object.entries(F).find(([k]) => k.includes('এনআইডি') || k.includes('জন্ম নিবন্ধন নম্বর'))?.[1] || '').replace(/\D/g, '');
    const check = (n, who) => (idx[n] || []).forEach(h => out.push({lvl: 'bad',
      t: `${who}-এর নম্বর অন্য আবেদনেও আছে: ${toBn(h.id)} (${PAGE_NAMES[h.page] || h.page}${h.name ? ', ' + h.name : ''})`}));
    if (mine) check(mine, 'আবেদনকারী');
    fam.filter(m => m.rel !== 'নিজ' && m.id).forEach(m => check(m.id, m.name || m.en));
    return out;
  }

  // previous / next in the queue (served by the list tab)
  let navWait = null;
  function navPreview(dir) {
    const msg = document.getElementById('dh-pv-msg');
    if (!chan) return;
    const me = previewId();
    msg.textContent = dir > 0 ? 'পরেরটা খোলা হচ্ছে…' : 'আগেরটা খোলা হচ্ছে…';
    clearTimeout(navWait);
    navWait = setTimeout(() => { msg.textContent = 'তালিকার ট্যাব খোলা নেই। তালিকার পাতা (যেখান থেকে প্রিভিউ খুলেছেন) খোলা রাখুন।'; }, 1500);
    chan.postMessage({type: 'nav', dir, fromId: me, onlyUnver: S.queueUnver !== false});
  }
  if (chan) chan.addEventListener('message', e => {
    const m = e.data || {};
    if (!isPreview() || m.forId !== previewId()) return;
    if (m.type === 'gotoNone') { clearTimeout(navWait);
      document.getElementById('dh-pv-msg').textContent = m.dir > 0 ? '✅ এটাই শেষ — তালিকায় আর নেই।' : 'এটাই প্রথম।'; }
    if (m.type === 'goto') { clearTimeout(navWait);
      try { sessionStorage.setItem('dhQueue', JSON.stringify({pos: m.pos, total: m.total, left: m.left})); } catch (err) { /* ignore */ }
      location.href = m.href.split('#')[0] + '#dh-pdf'; }
  });

  function checkPreview(F, fam, money) {
    const P = []; // {lvl:'bad'|'warn'|'ok', t}
    const add = (lvl, t) => P.push({lvl, t});
    const G = k => { k = norm(k); if (k in F) return F[k]; const h = Object.keys(F).find(x => x.includes(k)); return h ? F[h] : undefined; };
    const dob = parseDate(G('জন্ম তারিখ') || ''), age = ageOf(dob), statedAge = num(G('বয়স') || '');
    const nid = digits(G('জাতীয় পরিচিতি নম্বর (এনআইডি)') || G('জন্ম নিবন্ধন নম্বর') || '').replace(/\D/g, '');
    const members = num(G('খানার সদস্য সংখ্যা') || ''), kids = num(G('খানার শিশু সংখ্যা') || '');
    const marital = G('বৈবাহিক অবস্থা') || '';
    // applicant
    if (age === null) add('warn', 'জন্ম তারিখ পড়া যায়নি');
    else {
      if (age < 18) add('bad', `আবেদনকারীর বয়স ১৮-এর কম (${toBn(age)})`);
      if (statedAge !== null && Math.abs(statedAge - age) > 1) add('bad', `"বয়স" ঘরে ${toBn(statedAge)}, কিন্তু জন্ম তারিখ অনুযায়ী ${toBn(age)}`);
      if (nid.length === 17 && nid.slice(0, 4) !== String(new Date(dob).getFullYear()))
        add('bad', `এনআইডির জন্মসাল (${toBn(nid.slice(0, 4))}) আর জন্ম তারিখ মেলে না`);
    }
    if (nid && ![10, 13, 17].includes(nid.length)) add('bad', `এনআইডি নম্বরের দৈর্ঘ্য ভুল (${toBn(nid.length)} সংখ্যা)`);
    // household head age bracket
    const hb = G('খানার প্রধানের বয়স');
    if (hb && age !== null) {
      const ns = (digits(hb).match(/\d+/g) || []).map(Number);
      let fit = true;
      if (ns.length >= 2) fit = age >= ns[0] && age <= ns[1];
      else if (ns.length === 1) fit = /বেশি|উপর|ঊর্ধ্ব/.test(hb) ? age >= ns[0] : /কম|নিচে/.test(hb) ? age < ns[0] : true;
      if (!fit) add('warn', `খানা প্রধানের বয়স "${hb}" দেওয়া, কিন্তু আবেদনকারীর বয়স ${toBn(age)} (আবেদনকারী খানা প্রধান হলে মিলবে না)`);
    }
    // household size = male + female + hijra (children are counted inside these, not separately)
    {
      const male = num(G('পরিবারে পুরুষ সদস্য সংখ্যা') || ''), female = num(G('পরিবারে নারী সদস্য সংখ্যা') || ''),
        hijra = num(G('পরিবারে হিজড়া সদস্য সংখ্যা') || '') || 0;
      if (male !== null && female !== null && members !== null && male + female + hijra !== members)
        add('bad', `পুরুষ ${toBn(male)} + নারী ${toBn(female)} + হিজড়া ${toBn(hijra)} = ${toBn(male + female + hijra)}, কিন্তু খানার সদস্য সংখ্যা ${toBn(members)}`);
      if (kids !== null && members !== null && kids > 0 && kids >= members)
        add('bad', `শিশু ${toBn(kids)} জন, কিন্তু খানার মোট সদস্য ${toBn(members)} — শিশুরা মোট সদস্যের মধ্যেই, তাই অন্তত একজন প্রাপ্তবয়স্ক থাকার কথা`);
    }
    // applicant's gender vs name prefix
    {
      const sex = G('লিঙ্গ') || '', ng = nameGender({name: G('সম্পূর্ণ নাম (বাংলা)') || '', en: G('সম্পূর্ণ নাম (ইংরেজি)') || ''});
      if (ng === 'M' && /নারী|মহিলা/.test(sex)) add('bad', 'লিঙ্গ "নারী", কিন্তু নাম পুরুষের (মোঃ/MD)');
      if (ng === 'F' && /পুরুষ/.test(sex)) add('bad', 'লিঙ্গ "পুরুষ", কিন্তু নাম নারীর (মোছাঃ/MST)');
    }
    // family table vs counts
    if (fam.length) {
      if (members !== null && members !== fam.length)
        add('bad', `খানার সদস্য সংখ্যা ${toBn(members)} লেখা, কিন্তু পারিবারিক তালিকায় ${toBn(fam.length)} জন`);
      const ids = fam.map(m => m.id).filter(Boolean);
      const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
      if (dup.length) add('bad', `পারিবারিক তালিকায় একই এনআইডি/জন্মনিবন্ধন একাধিকবার (${toBn(dup.length)}টি)`);
      const noId = fam.filter(m => !m.id).length;
      if (noId) add('warn', `${toBn(noId)} জন সদস্যের এনআইডি/জন্মনিবন্ধন নম্বর নেই`);
      const badLen = fam.filter(m => m.id && ![10, 13, 17].includes(m.id.length)).length;
      if (badLen) add('bad', `${toBn(badLen)} জন সদস্যের নম্বরের দৈর্ঘ্য ভুল`);
      const self = fam.filter(m => m.rel === 'নিজ').length;
      if (self !== 1) add('bad', `পারিবারিক তালিকায় "নিজ" ${toBn(self)} জন (১ জন হওয়ার কথা)`);
      if (nid && !ids.includes(nid)) add('warn', 'আবেদনকারীর এনআইডি পারিবারিক তালিকায় নেই');
      // children: 17-digit numbers start with birth year; 10/13-digit NID means adult
      const yr = m => m.dobYear || (m.id.length === 17 ? +m.id.slice(0, 4) : null);
      const now = new Date().getFullYear();
      // only the birth year is known, so someone born exactly 18 years ago could be 17 or 18: count them as neither
      const knownKids = fam.filter(m => yr(m) && now - yr(m) <= 17).length;
      const knownAdults = fam.filter(m => (m.id.length === 10 || m.id.length === 13) || (yr(m) && now - yr(m) >= 19)).length;
      if (kids !== null) {
        if (fam.every(m => m.age != null)) {
          // every member's real date of birth is known (full data): compare exactly
          const exact = fam.filter(m => m.age < 18).length;
          if (exact !== kids) add('bad', `খানার শিশু সংখ্যা ${toBn(kids)} লেখা, কিন্তু জন্ম তারিখ অনুযায়ী ১৮-এর কম ${toBn(exact)} জন`);
        } else {
          // only estimates (birth year from the number): flag clear cases only
          if (kids > 0 && knownKids === 0 && knownAdults === fam.length)
            add('bad', `খানার শিশু সংখ্যা ${toBn(kids)} লেখা, কিন্তু পারিবারিক তালিকায় কোনো শিশু নেই`);
          if (kids === 0 && knownKids > 0) add('bad', `খানার শিশু সংখ্যা ০ লেখা, কিন্তু তালিকায় ${toBn(knownKids)} জন ১৮ বছরের কম`);
          if (kids > 0 && knownKids > kids) add('bad', `শিশু সংখ্যা ${toBn(kids)} লেখা, কিন্তু জন্মসাল অনুযায়ী অন্তত ${toBn(knownKids)} জন ১৮-এর কম`);
        }
      }
      // relationship vs marital status
      const spouse = fam.filter(m => /স্বামী|স্ত্রী/.test(m.rel)).length;
      if (/বিধবা|তালাক|অবিবাহিত|বিপত্নীক/.test(marital) && spouse) add('bad', `বৈবাহিক অবস্থা "${marital}", কিন্তু তালিকায় স্বামী/স্ত্রী আছে`);
      if (/বিবাহিত/.test(marital) && !/অবিবাহিত/.test(marital) && !spouse) add('warn', 'বৈবাহিক অবস্থা "বিবাহিত", কিন্তু তালিকায় স্বামী/স্ত্রী নেই');
      if (spouse > 1) add('warn', `তালিকায় ${toBn(spouse)} জন স্বামী/স্ত্রী`);
      // relationship vs age: parents must be older, children younger
      const myYr = age !== null ? new Date(dob).getFullYear() : null;
      fam.forEach(m => {
        const y = yr(m), who = m.name || m.en; if (!y || myYr === null || m.rel === 'নিজ') return;
        if (OLDER_REL.test(m.rel) && y > myYr - 12)
          add('bad', `${who}-কে "${m.rel}" লেখা, কিন্তু জন্মসাল ${toBn(y)} — আবেদনকারীর (${toBn(myYr)}) চেয়ে ${y >= myYr ? 'ছোট' : 'মাত্র ' + toBn(myYr - y) + ' বছরের বড়'}`);
        if (YOUNGER_REL.test(m.rel) && y < myYr + 12)
          add('bad', `${who}-কে "${m.rel}" লেখা, কিন্তু জন্মসাল ${toBn(y)} — আবেদনকারীর সাথে পার্থক্য ১২ বছরের কম`);
      });
      // relation says one gender, name says the other
      fam.forEach(m => {
        const r = relGender(m), n = nameGender(m);
        if (r && n && r !== n) add('bad', `${m.name || m.en}-কে "${m.rel}" লেখা, কিন্তু নাম দেখে ${n === 'M' ? 'পুরুষ' : 'নারী'} মনে হচ্ছে`);
      });
      // employment / income of minors
      fam.forEach(m => {
        const y = yr(m), a = y ? now - y : null, who = m.name || m.en;
        if (a !== null && a < 18 && /চাকুরী|চাকরি/.test(m.job)) add('bad', `${who}-এর বয়স আনুমানিক ${toBn(a)}, কিন্তু "চাকুরীজীবী" লেখা`);
        if (a !== null && a < 15 && m.inc > 0) add('bad', `${who}-এর বয়স আনুমানিক ${toBn(a)}, কিন্তু বাৎসরিক আয় ${toBn(m.inc)} টাকা`);
      });
      // applicant's gender vs spouse relation
      const sex = G('লিঙ্গ') || '';
      if (/পুরুষ/.test(sex) && fam.some(m => m.rel === 'স্বামী')) add('bad', 'আবেদনকারী পুরুষ, কিন্তু তালিকায় "স্বামী" আছে');
      if (/নারী|মহিলা/.test(sex) && fam.some(m => m.rel === 'স্ত্রী')) add('bad', 'আবেদনকারী নারী, কিন্তু তালিকায় "স্ত্রী" আছে');
      // male / female / hijra counts
      const male = num(G('পরিবারে পুরুষ সদস্য সংখ্যা') || ''), female = num(G('পরিবারে নারী সদস্য সংখ্যা') || ''),
        hijra = num(G('পরিবারে হিজড়া সদস্য সংখ্যা') || '') || 0;
      if (male !== null && female !== null) {
        const sum = male + female + hijra;
        if (sum !== fam.length) add('bad', `পুরুষ+নারী+হিজড়া = ${toBn(sum)}, কিন্তু পারিবারিক তালিকায় ${toBn(fam.length)} জন`);
        const g = fam.map(m => m.rel === 'নিজ' ? (/পুরুষ/.test(sex) ? 'M' : /নারী|মহিলা/.test(sex) ? 'F' : genderOf(m)) : genderOf(m));
        const gm = g.filter(x => x === 'M').length, gf = g.filter(x => x === 'F').length, unknown = g.filter(x => !x).length;
        if (gm > male || (unknown === 0 && gm !== male))
          add('warn', `পুরুষ সদস্য ${toBn(male)} লেখা, কিন্তু সম্পর্ক/নাম দেখে মনে হচ্ছে ${toBn(gm)} জন${unknown ? ` (${toBn(unknown)} জন বোঝা যায়নি)` : ''}`);
        if (gf > female || (unknown === 0 && gf !== female))
          add('warn', `নারী সদস্য ${toBn(female)} লেখা, কিন্তু সম্পর্ক/নাম দেখে মনে হচ্ছে ${toBn(gf)} জন${unknown ? ` (${toBn(unknown)} জন বোঝা যায়নি)` : ''}`);
      }
      // members abroad
      const abroad = ['বিদেশে বসবাসরত পরিবারের পুরুষ সদস্য সংখ্যা', 'বিদেশে বসবাসরত পরিবারের মহিলা সদস্য সংখ্যা', 'বিদেশে বসবাসরত পরিবারের হিজড়া সদস্য সংখ্যা']
        .reduce((a, k) => a + (num(G(k) || '') || 0), 0);
      if (members !== null && abroad > members) add('bad', `বিদেশে বসবাসরত সদস্য (${toBn(abroad)}) খানার সদস্য সংখ্যার চেয়ে বেশি`);
      if (abroad > 0 && /^না/.test(G('গত ২ বছরে আপনার খানা বিদেশে অবস্থানরত কারো নিকট হতে কোন অর্থ গ্রহণ করেছে কি?') || ''))
        add('warn', `বিদেশে ${toBn(abroad)} জন সদস্য আছেন, কিন্তু বিদেশ থেকে অর্থ পাননি লেখা`);
    }
    // অর্থ ব্যবহার: total must be 2500 and rows must add up
    if (money && (money.rows.length || money.total !== null)) {
      const sum = money.rows.reduce((a, r) => a + r.amt, 0);
      if (money.total !== null && money.total !== 2500) add('bad', `অর্থ ব্যবহারের মোট ${toBn(money.total)} টাকা — সবসময় ২৫০০ হওয়ার কথা`);
      if (money.total !== null && sum !== money.total) add('bad', `অর্থ ব্যবহারের ঘরগুলোর যোগফল ${toBn(sum)}, কিন্তু মোট লেখা ${toBn(money.total)}`);
      if (money.total === null && sum !== 2500) add('bad', `অর্থ ব্যবহারের যোগফল ${toBn(sum)} টাকা — ২৫০০ হওয়ার কথা`);
      const edu = money.rows.find(r => r.what.includes('সন্তানের শিক্ষা'));
      if (edu && edu.amt > 0 && fam.length && !fam.some(m => /পুত্র|কন্যা|ছেলে|মেয়ে/.test(m.rel)))
        add('warn', `সন্তানের শিক্ষায় ${toBn(edu.amt)} টাকা ধরা, কিন্তু তালিকায় পুত্র/কন্যা নেই`);
    }
    // housing / fuel / farm answers that contradict each other
    const fuel = G('রান্নার জ্বালানির প্রধান উপকরণ কি') || '';
    const lpg = num(G('খানায় রান্নার জ্বালানির প্রধান উপকরণ এলপিজি গ্যাস হলে প্রতিমাসে এলপিজি গ্যাস ব্যবহারের পরিমান') || '');
    if (fuel && !/এলপিজি|LPG/i.test(fuel) && lpg > 0) add('bad', `জ্বালানি "${fuel}", কিন্তু মাসে ${toBn(lpg)} কেজি এলপিজি লেখা`);
    if (/এলপিজি|LPG/i.test(fuel) && lpg === 0) add('warn', 'জ্বালানি এলপিজি, কিন্তু এলপিজির পরিমাণ ০');
    const diesel = num(G('কৃষি কাজে ডিজেল ব্যবহার হলে তার মাসিক আনুমানিক পরিমাণ') || '');
    const labour = G('খানার কোন সদস্য কি কৃষি অথবা অকৃষি শ্রমিক হিসেবে নিয়োজিত আছেন?') || '';
    if (diesel > 0 && /^(না|অকৃষি)/.test(labour)) add('warn', `কৃষিতে ডিজেল ${toBn(diesel)} লেখা, কিন্তু শ্রম "${labour}"`);
    // houses vs rooms
    const rooms = num(G('রুম/কক্ষ সংখ্যা') || G('কক্ষ সংখ্যা') || '');
    const houseKey = Object.keys(F).find(k => /ঘর(ের)? সংখ্যা/.test(k) && !/কক্ষ|রুম/.test(k));
    const houses = houseKey ? num(F[houseKey]) : null;
    if (rooms === 0) add('bad', 'মোট রুম/কক্ষ সংখ্যা ০');
    if (houses !== null && rooms !== null && houses > rooms) add('bad', `ঘর ${toBn(houses)}টি, কিন্তু মোট কক্ষ ${toBn(rooms)}টি — কক্ষ ঘরের চেয়ে কম হতে পারে না`);
    if (houses === 0) add('bad', 'ঘর সংখ্যা ০');
    const kitchen = /^হ্যাঁ/.test(G('পৃথক রান্নাঘর') || ''), dining = /^হ্যাঁ/.test(G('পৃথক খাবার ঘর') || '');
    if (rooms !== null && kitchen && dining && rooms < 2) add('warn', `পৃথক রান্নাঘর ও খাবার ঘর আছে বলা, কিন্তু মোট কক্ষ ${toBn(rooms)}টি`);
    if (rooms !== null && members !== null && members / Math.max(rooms, 1) > 8) add('warn', `${toBn(members)} জন সদস্য, কক্ষ মাত্র ${toBn(rooms)}টি — দেখে নিন`);
    // electricity vs electric assets
    const power = G('বিদ্যুৎ লাইনের উৎস') || '', assets = F['__assets'] || '';
    const electric = (assets.match(/পাখা|টিভি|টেলিভিশন|ফ্রিজ|রেফ্রিজারেটর|কম্পিউটার|ল্যাপটপ|এসি|ওয়াশিং/g) || []);
    if (/নেই|না$|সংযোগ নেই/.test(power) && electric.length) add('bad', `বিদ্যুৎ সংযোগ "${power}", কিন্তু সম্পদে আছে: ${[...new Set(electric)].join(', ')}`);
    // house materials vs toilet/floor (pucca house but kacha toilet etc. is fine; a pucca roof with mud floor is odd)
    if (/পাকা|কংক্রিট|ঢালাই/.test(G('ছাদ কি দিয়ে') || '') && /মাটি/.test(G('মেঝে বা ফ্লোর') || ''))
      add('warn', 'ঘরের ছাদ পাকা, কিন্তু মেঝে মাটির');
    // bank / mobile banking
    const accType = G('অ্যাকাউন্ট ধরন') || '', empty = v => !v || /^[—\-–]$/.test(v);
    if (/ব্যাংক/.test(accType)) {
      if (empty(G('ব্যাংকের নাম'))) add('bad', 'অ্যাকাউন্ট ধরন ব্যাংক, কিন্তু ব্যাংকের নাম নেই');
    } else if (/মোবাইল|এমএফএস|বিকাশ|নগদ|রকেট/.test(accType)) {
      const acc = Object.keys(F).find(k => /নম্বর|নাম্বার/.test(k) && /একাউন্ট|অ্যাকাউন্ট|হিসাব|ওয়ালেট/.test(k));
      if (!acc || empty(F[acc])) add('bad', 'অ্যাকাউন্ট ধরন মোবাইল ব্যাংকিং, কিন্তু হিসাব নম্বর নেই');
    }
    const owner = G('অ্যাকাউন্টের মালিকানা') || '', accName = G('হিসাবের নাম') || '';
    if (/নিজ/.test(owner) && !empty(accName)) {
      const a = accName.toUpperCase().replace(/[^A-Zঀ-৿]/g, ''), b = ((G('সম্পূর্ণ নাম (ইংরেজি)') || '') + (G('সম্পূর্ণ নাম (বাংলা)') || '')).toUpperCase().replace(/[^A-Zঀ-৿]/g, '');
      if (a.length > 3 && !b.includes(a.slice(-5))) add('warn', `মালিকানা "নিজ", কিন্তু হিসাবের নাম "${accName}" আবেদনকারীর নামের সাথে মেলে না`);
    }
    const mfsQ = G('মোবাইল ব্যাংকিং-এ কোন হিসাব') || '';
    if (/^(না|নেই)/.test(mfsQ) && /মোবাইল|এমএফএস|বিকাশ|নগদ|রকেট/.test(accType)) add('bad', 'মোবাইল ব্যাংকিং হিসাব নেই বলা, কিন্তু অ্যাকাউন্ট ধরন মোবাইল ব্যাংকিং');
    // mobile number format
    const mob = digits(G('মোবাইল নম্বর') || '').replace(/\D/g, '');
    if (mob && !/^(88)?01[3-9]\d{8}$/.test(mob)) add('bad', `মোবাইল নম্বর সঠিক নয় (${toBn(mob.length)} সংখ্যা)`);
    // permanent vs collection address
    ['উপজেলা', 'ইউনিয়ন', 'ওয়ার্ড'].forEach(k => {
      const vals = Object.entries(F).filter(([key]) => key.includes(' › ') && key.split(' › ')[1].includes(k));
      if (vals.length >= 2 && new Set(vals.map(([, v]) => norm(v))).size > 1)
        add('warn', 'ঠিকানায় অমিল — ' + vals.map(([key, v]) => key.split(' › ')[0] + ': ' + v).join(' ≠ '));
    });
    // Husband's education: required when there is a husband (married, or a husband in the list).
    // Unmarried, widowed or divorced: any answer is accepted (e.g. "নিরক্ষর" for an unmarried applicant).
    const hed0 = G('স্বামীর শিক্ষা') || '', hasHusband = fam.some(m => m.rel === 'স্বামী');
    const married = /বিবাহিত/.test(marital) && !/অবিবাহিত/.test(marital);
    const sexA = G('লিঙ্গ') || '';
    if ((hasHusband || (married && /নারী|মহিলা/.test(sexA))) && (!hed0.trim() || /^[—\-–]$/.test(hed0.trim()) || /নেই|প্রযোজ্য নয়/.test(hed0)))
      add('warn', `${hasHusband ? 'তালিকায় স্বামী আছে' : 'আবেদনকারী বিবাহিত'}, কিন্তু স্বামীর শিক্ষা ${hed0.trim() ? `"${hed0}"` : 'দেওয়া নেই'}`);
    // empty important fields
    ['সম্পূর্ণ নাম (ইংরেজি)', 'পিতার নাম (বাংলা)', 'মাতার নাম (বাংলা)', 'মোবাইল নম্বর'].forEach(k => {
      if (G(k) !== undefined && (!G(k) || G(k) === '—' || G(k) === '-')) add('warn', `"${k}" ফাঁকা`);
    });
    return {P, fam, members, kids, age, F};
  }

  function previewPanel() {
    let p = document.getElementById('dh-pv');
    if (!p) {
      p = document.createElement('aside'); p.id = 'dh-pv'; p.setAttribute('aria-label', 'অসঙ্গতি যাচাই');
      p.innerHTML = `
        <div class="dh-pv-head">
          <span class="dh-pv-title">অসঙ্গতি</span><span id="dh-pv-badge"></span>
          <button id="dh-pv-min" class="dh-icon" type="button" aria-label="ছোট/বড় করুন">–</button>
        </div>
        <div id="dh-pv-body"></div>
        <div class="dh-pv-foot">
          <div class="dh-pv-nav">
            <button id="dh-pv-prev" class="dh-icon" type="button" title="আগেরটা (P)" aria-label="আগেরটা">‹</button>
            <span id="dh-pv-pos"></span>
            <button id="dh-pv-next" class="dh-icon" type="button" title="পরেরটা (N)" aria-label="পরেরটা">›</button>
          </div>
          <button id="dh-pv-fu" class="dh-icon wide" type="button" title="আবার ভুল এসেছে — যাচাই না করে ফলো-আপে রাখুন (মন্তব্যটা নোট হিসেবে থাকবে)">⚑ ফলো-আপ</button>
          <button id="dh-pv-house" class="dh-icon wide" type="button" title="খানার গঠন, পারিবারিক গাছ, ছবি ও সরেজমিন যাচাই-ফর্ম (H)">📄 ফর্ম</button>
        </div>
        <div class="dh-pv-decide">
          <button id="dh-pv-acc" class="dh-dec acc" type="button" title="গ্রহণ (A) — তালিকার ট্যাবে যাচাই উইন্ডো খুলবে, আপনি সংরক্ষণ চাপবেন">✔ গ্রহণ</button>
          <button id="dh-pv-rej" class="dh-dec rej" type="button" title="প্রত্যাখ্যান (R) — অসঙ্গতিগুলো মন্তব্যে বসিয়ে যাচাই উইন্ডো খুলবে">⊘ প্রত্যাখ্যান</button>
        </div>
        <div id="dh-pv-msg" role="status"></div>`;
      document.body.appendChild(p);
      // fixed right-hand sidebar; "–" folds it to a thin strip (remembered)
      const fold = v => { p.classList.toggle('min', v); document.documentElement.classList.toggle('dh-pvside-min', v); p.querySelector('#dh-pv-min').textContent = v ? '‹' : '–'; };
      fold(!!S.pvMin);
      p.querySelector('#dh-pv-min').onclick = () => { S.pvMin = !S.pvMin; save(); fold(S.pvMin); };
      document.documentElement.classList.add('dh-pvside');
      p.querySelector('#dh-pv-acc').onclick = () => decide('যাচাইকৃত');
      p.querySelector('#dh-pv-rej').onclick = () => decide('প্রত্যাখ্যাত');
      p.querySelector('#dh-pv-house').onclick = openHousehold;
      p.querySelector('#dh-pv-fu').onclick = () => {
        const id = previewId(); if (!id) return;
        const name = (lastReport && lastReport.F && lastReport.F['সম্পূর্ণ নাম (বাংলা)']) || '';
        const on = toggleFollowup(id, name, problemsText());
        paintFU();
        p.querySelector('#dh-pv-msg').innerHTML = on
          ? '<span class="ok">⚑ ফলো-আপে রাখা হলো — তালিকার "⚑ ফলো-আপ" চিপে আর রিপোর্টের ফিডব্যাক বার্তায় থাকবে।</span>'
          : 'ফলো-আপ থেকে সরানো হলো।';
      };
      p.querySelector('#dh-pv-prev').onclick = () => navPreview(-1);
      p.querySelector('#dh-pv-next').onclick = () => navPreview(1);
      try {
        const qd = JSON.parse(sessionStorage.getItem('dhQueue') || 'null');
        const left = localStorage.getItem('dh_queue_left');      // set by the list tab when it opened this one
        if (left != null) { p.querySelector('#dh-pv-pos').textContent = `বাকি ${toBn(left)}`; localStorage.removeItem('dh_queue_left'); }
        else if (qd) p.querySelector('#dh-pv-pos').textContent = qd.left != null ? `বাকি ${toBn(qd.left)}` : `${toBn(qd.pos)}/${toBn(qd.total)}`;
      } catch (e) { /* ignore */ }
    }
    return p;
  }

  function paintFU() {
    const b = document.getElementById('dh-pv-fu'); if (!b) return;
    const on = !!loadFU()[previewId()];
    b.classList.toggle('on', on); b.textContent = on ? '⚑ ফলো-আপে আছে' : '⚑ ফলো-আপ';
  }
  function renderPreview(R) {
    const p = previewPanel();
    const bad = R.P.filter(x => x.lvl === 'bad'), warn = R.P.filter(x => x.lvl === 'warn');
    const state = bad.length ? 'bad' : warn.length ? 'mid' : 'ok';
    const badge = p.querySelector('#dh-pv-badge');
    badge.className = state;
    badge.textContent = bad.length ? toBn(bad.length) : warn.length ? toBn(warn.length) : '✓';
    // one card per problem: severity + type, then সমস্যা and করণীয়
    const card = x => `<li class="dh-issue ${x.lvl}">
        <div class="dh-issue-top"><span class="dh-sev">${x.lvl === 'bad' ? 'বড়' : 'সামান্য'}</span><span class="dh-cat">${esc(x.cat || '')}</span></div>
        <div class="dh-issue-row prob"><b title="সমস্যা"><i>✖</i></b><span>${esc(x.t)}</span></div>
        <div class="dh-issue-row fix"><b title="করণীয়"><i>✔</i></b><span>${esc(x.fix || '')}</span></div></li>`;
    const all = [...bad, ...warn];
    p.querySelector('#dh-pv-body').innerHTML = all.length
      ? `<div class="dh-pv-count">${bad.length ? `<span class="b">বড় ${toBn(bad.length)}</span>` : ''}${warn.length ? `<span class="w">সামান্য ${toBn(warn.length)}</span>` : ''}</div>` +
        '<ul class="dh-issues">' + all.map(card).join('') + '</ul>'
      : '<div class="dh-allok"><b>✓</b><span>সমস্যা নেই<small>দেওয়া তথ্যগুলোর মধ্যে কোনো অমিল পাওয়া যায়নি।</small></span></div>';
    p.dataset.state = state;
    paintFU();
    if (p.dataset.rejFor !== previewId()) { p.dataset.rejFor = previewId(); refreshRejectState(); }
  }

  // ───────────── ✔ গ্রহণ / ⊘ প্রত্যাখ্যান: close this tab, open the site's own যাচাই window in the list tab ─────────────
  // The status is pre-chosen and (for a rejection) the comment pre-filled; YOU press সংরক্ষণ there.
  // After saving, the next application opens in a new check tab.
  const HELPER_VERSION = (() => { try { return chrome.runtime.getManifest().version; } catch (e) { return '?'; } })();
  const problemsText = () => {
    const P = (lastReport && lastReport.P) || [], NL = String.fromCharCode(10);
    return P.map(x => `✖ ${x.t}` + (x.fix ? NL + `✔ ${x.fix}` : '')).join(NL + NL);
  };
  function askLists(id, ms = 1500) {
    return new Promise(res => {
      const pingId = 'p' + Date.now() + Math.random().toString(36).slice(2, 6), answers = [];
      const h = e => { const m = e.data || {}; if (m.type === 'pong' && m.pingId === pingId) answers.push(m); };
      chan.addEventListener('message', h);
      chan.postMessage({type: 'ping', pingId, id});
      setTimeout(() => { chan.removeEventListener('message', h); res(answers); }, ms);
    });
  }
  // the site allows one rejection per application: already rejected / সংশোধিত → no second rejection
  async function refreshRejectState() {
    const b = document.getElementById('dh-pv-rej'), id = previewId();
    if (!b || !chan || !id) return;
    const holder = (await askLists(id, 1200)).find(a => a.has);
    const used = holder && (holder.ver === 'edit' || holder.ver === 'rej');
    b.disabled = !!used;
    b.title = used ? 'এই আবেদন আগে একবার প্রত্যাখ্যাত হয়েছে — সাইটের নিয়মে আর প্রত্যাখ্যান করা যায় না। আবার ভুল এলে ⚑ ফলো-আপে রাখুন।'
                   : 'প্রত্যাখ্যান (R) — অসঙ্গতিগুলো মন্তব্যে বসিয়ে যাচাই উইন্ডো খুলবে';
  }
  let deciding = false;
  async function decide(status) {
    const p = previewPanel(), msg = p.querySelector('#dh-pv-msg'), id = previewId();
    const btn = p.querySelector(status === 'যাচাইকৃত' ? '#dh-pv-acc' : '#dh-pv-rej');
    const err = t => { msg.innerHTML = `<span class="err">✖ ${esc(t)}</span>`; };
    if (btn.disabled) return err(btn.title);
    if (!chan || !id) return err('আবেদন আইডি পাওয়া যায়নি।');
    if (deciding) return;
    deciding = true;
    const label = btn.textContent; btn.textContent = 'খোলা হচ্ছে…'; msg.textContent = '';
    const done = () => { deciding = false; btn.textContent = label; };
    const answers = await askLists(id);
    const fresh = answers.filter(a => a.v === HELPER_VERSION), holder = fresh.find(a => a.has);
    if (!answers.length) { done(); return err('কোনো তালিকার ট্যাব সাড়া দেয়নি। যে তালিকায় আবেদনটা আছে সেটা খোলা রাখুন — খোলা থাকলে একবার রিফ্রেশ (F5) করুন।'); }
    if (!fresh.length) { done(); return err('তালিকার ট্যাবে হেল্পারের পুরোনো সংস্করণ চলছে — তালিকার ট্যাবটা একবার রিফ্রেশ (F5) করুন।'); }
    if (!holder) { done(); return err(`খোলা তালিকায় (${fresh.map(a => PAGE_NAMES[a.page] || a.page).join(', ')}) এই আবেদনটা নেই — যে তালিকায় আছে সেটা খুলুন, বা ফিল্টার "সব" করুন।`); }
    const reqId = id + '-' + Date.now();
    const h = e => {
      const m = e.data || {};
      if (m.reqId !== reqId || m.type !== 'decideResult') return;
      chan.removeEventListener('message', h); clearTimeout(t); done();
      if (!m.ok) return err(m.msg);
      msg.innerHTML = '<span class="ok">✔ তালিকার ট্যাবে যাচাই উইন্ডো খোলা হয়েছে — সেখানে দেখে সংরক্ষণ চাপুন।</span>';
      try { chrome.runtime.sendMessage({type: 'closeMe'}); } catch (x) { window.close(); }
    };
    chan.addEventListener('message', h);
    const t = setTimeout(() => { chan.removeEventListener('message', h); done(); err('তালিকার ট্যাব সাড়া দেয়নি — সেখানে আগে থেকে কোনো উইন্ডো খোলা আছে কি না দেখুন।'); }, 15000);
    chan.postMessage({type: 'decide', reqId, id, status, comment: status === 'প্রত্যাখ্যাত' ? problemsText() : '', to: holder.tab});
  }

  // ───────────── খানার পাতা: গঠন, পারিবারিক গাছ, ছবি ও সরেজমিন যাচাই-ফর্ম (opens in a new tab) ─────────────
  const GEN = [
    [/^(দাদা|দাদি|দাদী|নানা|নানি|নানী)$/, 0],
    [/^(পিতা|বাবা|মাতা|মা|শ্বশুর|শাশুড়ি|শাশুড়ী)$/, 1],
    [/^(নিজ|স্বামী|স্ত্রী|ভাই|বোন|দেবর|ননদ|ভাসুর|জা)$/, 2],
    [/^(পুত্র|কন্যা|ছেলে|মেয়ে|পুত্রবধূ|বউমা|জামাই|জামাতা|ভাতিজা|ভাতিজি|ভাগ্নে|ভাগ্নি)$/, 3],
    [/^(নাতি|নাতনি|নাতনী)$/, 4],
  ];
  const GEN_NAME = ['দাদা-দাদি / নানা-নানি', 'বাবা-মা / শ্বশুর-শাশুড়ি', 'আবেদনকারী ও স্বামী/স্ত্রী', 'ছেলে-মেয়ে', 'নাতি-নাতনি'];
  function householdHtml(R) {
    const F = R.F || {}, fam = R.fam || [], P = (R.P || []);
    const G = k => { const h = Object.keys(F).find(x => x === k || x.includes(k)); return h ? F[h] : ''; };
    const now = new Date().getFullYear();
    const ageOfM = m => m.age != null ? m.age : m.rel === 'নিজ' && R.age != null ? R.age : (m.id.length === 17 ? now - +m.id.slice(0, 4) : null);
    const sexOf = m => m.sex ? (/পুরুষ/.test(m.sex) ? 'M' : /নারী|মহিলা/.test(m.sex) ? 'F' : null) : m.rel === 'নিজ' ? (/পুরুষ/.test(G('লিঙ্গ')) ? 'M' : /নারী|মহিলা/.test(G('লিঙ্গ')) ? 'F' : genderOf(m)) : genderOf(m);
    const males = fam.filter(m => sexOf(m) === 'M').length, females = fam.filter(m => sexOf(m) === 'F').length;
    const kids = fam.filter(m => { const a = ageOfM(m); return a != null && a < 18; }).length;
    const img = kind => [...document.querySelectorAll('img')].map(i => i.currentSrc || i.src).find(s => s.includes('/' + kind + '/')) || '';
    const photo = (kind, label) => { const s = img(kind);
      return `<figure>${s ? `<img src="${esc(s)}" alt="${esc(label)}">` : '<div class="nophoto">ছবি নেই</div>'}<figcaption>${label}</figcaption></figure>`; };
    const id = previewId() || '';
    const area = ['গ্রাম/বাড়ি', 'ওয়ার্ড', 'ইউনিয়ন', 'উপজেলা', 'জেলা'].map(k => {
      const key = Object.keys(F).find(x => x.startsWith('স্থায়ী ঠিকানা › ') && x.includes(k)); return key ? F[key] : ''; }).filter(Boolean).join(', ');
    // family tree by generation
    const rows = [[], [], [], [], []], other = [];
    fam.forEach(m => { const g = GEN.find(([re]) => re.test(m.rel)); (g ? rows[g[1]] : other).push(m); });
    const person = m => { const a = ageOfM(m), s = sexOf(m);
      return `<div class="p ${m.rel === 'নিজ' ? 'me' : ''} ${s === 'M' ? 'm' : s === 'F' ? 'f' : ''}"><b>${esc(m.name || m.en)}</b>
        <span>${esc(m.rel === 'নিজ' ? 'আবেদনকারী' : m.rel)}${a != null ? ' · ' + toBn(a) + ' বছর' : ''}${s ? ' · ' + (s === 'M' ? 'পুরুষ' : 'নারী') : ''}</span>
        ${(m.marital || (m.rel === 'নিজ' && G('বৈবাহিক অবস্থা'))) ? `<span>${esc(m.marital || G('বৈবাহিক অবস্থা'))}</span>` : ''}</div>`; };
    // every detail the data-entry person filled in, per member
    const A = R.app || {};
    const dt = t => { if (!t) return ''; const d = new Date(t); return isNaN(d) ? '' : toBn(String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear()); };
    const detailRows = fam.some(m => m.full) ? fam.map((m, i) => `<tr><td>${toBn(i + 1)}</td><td><b>${esc(m.name)}</b><div class="en">${esc(m.en)}</div></td><td>${esc(m.rel)}</td>
      <td>${dt(m.dob)}${m.age != null ? `<div class="en">${toBn(m.age)} বছর</div>` : ''}</td><td>${esc(m.sex || '')}</td><td>${esc(m.marital || '')}</td>
      <td>${esc(m.edu || '')}${m.literacy ? `<div class="en">${esc(m.literacy)}</div>` : ''}${m.student ? '<div class="en">বর্তমানে শিক্ষার্থী</div>' : ''}</td>
      <td>${esc(m.job2 || '')}${m.govJob ? '<div class="en">সরকারি চাকুরী</div>' : ''}</td><td class="num">${m.income ? toBn(m.income) : '—'}</td>
      <td>${esc(m.health || '')}${m.disabled ? `<div class="en">প্রতিবন্ধী${m.disType ? ': ' + esc(m.disType) : ''}</div>` : ''}${m.ssnp ? '<div class="en">অন্য ভাতা পান</div>' : ''}</td></tr>`).join('') : '';
    const extra = [['স্বামী/স্ত্রীর নাম', A.spouse_name_bn || A.spouse_name_en], ['পরিচয় চিহ্ন', A.identification_mark], ['নমিনি', A.nominee_bn || A.nominee_en],
      ['নমিনির সম্পর্ক', A.nominee_relation_with_beneficiary], ['ব্যাংক', A.bank && (A.bank.name_bn || A.bank.name_en)], ['শাখা', A.branch && (A.branch.name_bn || A.branch.name_en)],
      ['জমার সময়', dt(A.created_at)]].map(([k, v]) => [k, v && typeof v === 'object' ? (v.value_bn || v.name_bn || v.value_en || '') : v]).filter(([, v]) => v);
    const tree = rows.map((r, i) => r.length ? `<div class="gen"><div class="genname">${GEN_NAME[i]}</div><div class="genrow">${r.map(person).join('')}</div></div>` : '')
      .filter(Boolean).join('<div class="link"></div>') + (other.length ? `<div class="gen other"><div class="genname">অন্যান্য</div><div class="genrow">${other.map(person).join('')}</div></div>` : '');
    const memberRows = fam.map((m, i) => { const a = ageOfM(m);
      return `<tr><td>${toBn(i + 1)}</td><td>${esc(m.name)}<div class="en">${esc(m.en)}</div></td><td>${esc(m.rel)}</td><td>${a != null ? toBn(a) : ''}</td><td class="chk">☐</td></tr>`; }).join('');
    const probRows = P.length ? P.map((x, i) => `<tr><td>${toBn(i + 1)}</td><td><span class="sev ${x.lvl}">${x.lvl === 'bad' ? 'বড়' : 'সামান্য'}</span>
        <p class="pr"><b title="সমস্যা"><i>✖</i></b> ${esc(x.t)}</p><p class="fx"><b title="করণীয়"><i>✔</i></b> ${esc(x.fix || '')}</p></td>
        <td class="res"><label>☐ সঠিক পাওয়া গেছে</label><label>☐ সংশোধন প্রয়োজন</label><label>☐ খানা পাওয়া যায়নি</label></td></tr>`).join('')
      : '<tr><td colspan="3" class="none">কোনো অমিল পাওয়া যায়নি — শুধু সদস্য-তালিকা ও ছবি মিলিয়ে নিন।</td></tr>';
    const name = G('সম্পূর্ণ নাম (বাংলা)'), today = new Date();
    return `<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(name || 'খানা')} — খানার তথ্য ও যাচাই-ফর্ম</title>
<style>
:root{--ink:#1f2430;--mut:#6b7280;--line:#e3e6eb;--pri:#1e4e8c;--bad:#c62828;--mid:#b45309;--m:#2563eb;--f:#db2777}
*{box-sizing:border-box}body{margin:0;background:#eef1f5;color:var(--ink);font:15px/1.55 "Segoe UI","Nirmala UI",Nikosh,sans-serif}
.bar{position:sticky;top:0;z-index:2;display:flex;gap:10px;align-items:center;padding:10px 20px;background:var(--pri);color:#fff}
.bar b{font-size:15px}.bar button{font:inherit;font-weight:600;padding:6px 16px;border-radius:8px;border:0;background:#fff;color:var(--pri);cursor:pointer}
.bar span{opacity:.8;font-size:13px}
.page{max-width:820px;margin:18px auto;background:#fff;border-radius:6px;box-shadow:0 1px 3px rgba(0,0,0,.08);padding:28px 32px}
h1{font-size:20px;margin:0}h2{font-size:16px;color:var(--pri);margin:22px 0 8px;padding-bottom:4px;border-bottom:2px solid #dbe4f0}
.top{display:grid;grid-template-columns:1fr auto;gap:18px;align-items:start;border-bottom:1px solid var(--line);padding-bottom:14px}
.sub{color:var(--mut);font-size:13px}
.photos{display:flex;gap:8px}.photos figure{margin:0;text-align:center}.photos img,.nophoto{display:block;height:96px;max-width:170px;object-fit:cover;border:1px solid var(--line);border-radius:4px}
.nophoto{width:90px;display:flex;align-items:center;justify-content:center;color:var(--mut);font-size:12px;background:#f7f8fa}
.photos figcaption{font-size:11.5px;color:var(--mut);margin-top:3px}
.info{display:grid;grid-template-columns:110px 1fr 110px 1fr;gap:4px 12px;margin-top:12px;font-size:14px}.info dt{color:var(--mut)}.info dd{margin:0}
.counts{display:flex;gap:10px;flex-wrap:wrap}.counts div{flex:1;min-width:120px;border:1px solid var(--line);border-radius:8px;padding:8px 12px}
.counts b{display:block;font-size:22px}.counts span{font-size:12.5px;color:var(--mut)}
.counts .m b{color:var(--m)}.counts .f b{color:var(--f)}
.gen{text-align:center}.genname{font-size:12px;color:var(--mut);margin:4px 0}
.genrow{display:flex;justify-content:center;flex-wrap:wrap;gap:8px}
.p{min-width:150px;max-width:210px;border:1.5px solid var(--line);border-radius:10px;padding:6px 10px;background:#fff;text-align:left}
.p b{display:block;font-size:14px}.p span{display:block;font-size:12px;color:var(--mut)}
.p.m{border-color:#bfdbfe;background:#f5f9ff}.p.f{border-color:#fbcfe8;background:#fff6fb}
.p.me{border-width:2.5px;border-color:var(--pri)}
.link{width:2px;height:16px;background:#93b4dc;margin:2px auto}
.gen.other{margin-top:12px;padding-top:8px;border-top:1px dashed var(--line)}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{border:1px solid #cfd6e0;padding:6px 8px;vertical-align:top;text-align:left}
th{background:#eaf0f8;font-weight:700}.en{font-size:12px;color:var(--mut)}td.chk{text-align:center;width:70px}
td p{margin:2px 0}.sev{display:inline-block;font-size:11px;font-weight:700;padding:0 6px;border-radius:4px;color:#fff;background:var(--bad)}
.sev.warn{background:#fde68a;color:#78350f}td.res{width:170px}td.res label{display:block;font-size:13px}td.none{color:var(--mut);text-align:center}
.lines{margin-top:6px}.lines div{border-bottom:1px dashed #b8c0cc;height:26px}
.sign{display:grid;grid-template-columns:repeat(4,1fr);gap:18px;margin-top:34px;text-align:center;font-size:13px}.sign div{border-top:1px solid var(--ink);padding-top:4px}
.note{margin-top:16px;font-size:12px;color:var(--mut)}
p.pr i,p.fx i{font-style:normal;display:inline-block;width:16px;height:16px;line-height:16px;text-align:center;border-radius:50%;color:#fff;font-size:10px;margin-right:2px}
p.pr i{background:#dc2626}p.fx i{background:#16a34a}p.pr b{color:#b91c1c}p.fx b{color:#15803d}
table.detail{font-size:13px}table.detail td{vertical-align:top}td.num{text-align:right;white-space:nowrap}
.page.wide{max-width:1000px}
.screen-only{}
@media print{body{background:#fff}.bar,.screen-only{display:none!important}.page{box-shadow:none;margin:0;max-width:none;padding:10mm 12mm}
  .form{page-break-before:always}@page{size:A4;margin:0}}
</style></head><body>
<div class="bar"><b>খানার তথ্য ও সরেজমিন যাচাই-ফর্ম</b><button onclick="window.print()">প্রিন্ট করুন</button><span>প্রিন্টে দুই পাতা: খানার তথ্য, তারপর যাচাই-ফর্ম (A4)</span></div>

<div class="page wide">
  <div class="top"><div><h1>${esc(name)}</h1><div class="sub">${esc(G('সম্পূর্ণ নাম (ইংরেজি)'))} · আবেদন আইডি ${toBn(id)}</div><div class="sub">${esc(area)}</div></div>
    <div class="photos">${photo('applicant_image', 'আবেদনকারীর ছবি')}${photo('house_image', 'বাসার ছবি')}${photo('applicant_signature', 'স্বাক্ষর')}</div></div>
  <h2>খানার গঠন (সদস্য-তালিকা অনুযায়ী)</h2>
  <div class="counts"><div><b>${toBn(fam.length)}</b><span>খানার মোট সদস্য${R.members != null && R.members !== fam.length ? ` (ফর্মে লেখা ${toBn(R.members)})` : ''}</span></div>
    <div class="m"><b>${toBn(males)}</b><span>পুরুষ (ছেলে শিশুসহ)</span></div><div class="f"><b>${toBn(females)}</b><span>নারী (মেয়ে শিশুসহ)</span></div>
    <div><b>${toBn(kids)}</b><span>শিশু (১৮-এর কম, জন্মসাল জানা)</span></div></div>
  ${extra.length ? `<dl class="info">${extra.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
  ${detailRows ? `<h2>সদস্যদের বিস্তারিত (তথ্য সংগ্রহকারী যা দিয়েছেন)</h2>
  <table class="detail"><thead><tr><th>#</th><th>নাম</th><th>সম্পর্ক</th><th>জন্ম তারিখ</th><th>লিঙ্গ</th><th>বৈবাহিক</th><th>শিক্ষা</th><th>পেশা</th><th>বার্ষিক আয়</th><th>স্বাস্থ্য</th></tr></thead><tbody>${detailRows}</tbody></table>`
  : '<p class="note">সদস্যদের পূর্ণ বিবরণ এখনো আসেনি — প্রিভিউ পাতা পুরো লোড হলে আবার 📄 ফর্ম চাপুন।</p>'}
  <h2>পারিবারিক গাছ (মাঝে আবেদনকারী)</h2>
  ${tree || '<p class="sub">সদস্য-তালিকা পাওয়া যায়নি।</p>'}
  <p class="note">নীল = পুরুষ, গোলাপি = নারী। বয়স সদস্যের জন্ম নিবন্ধন/NID-এর জন্মসাল থেকে আনুমানিক।</p>
</div>

<div class="page form">
  <div class="top"><div><h1>সরেজমিন যাচাই-ফর্ম</h1><div class="sub">সমাজসেবা অধিদপ্তর · ফ্যামিলি কার্ড আবেদন</div></div>
    <div class="photos">${photo('applicant_image', 'আবেদনকারী')}${photo('house_image', 'বাসা')}</div></div>
  <dl class="info"><dt>আবেদনকারী</dt><dd>${esc(name)}</dd><dt>আবেদন আইডি</dt><dd>${toBn(id)}</dd>
    <dt>পিতা</dt><dd>${esc(G('পিতার নাম (বাংলা)'))}</dd><dt>মোবাইল</dt><dd>${toBn(G('মোবাইল নম্বর'))}</dd>
    <dt>ঠিকানা</dt><dd style="grid-column:span 3">${esc(area)}</dd></dl>
  <h2>সদস্য-তালিকা (খানায় মিলিয়ে নিন)</h2>
  <table><thead><tr><th>#</th><th>নাম</th><th>সম্পর্ক</th><th>বয়স</th><th>মিলেছে</th></tr></thead><tbody>${memberRows}</tbody></table>
  <h2>যা যাচাই করবেন</h2>
  <table><thead><tr><th>#</th><th>সমস্যা ও করণীয়</th><th>যাচাইয়ের ফল</th></tr></thead><tbody>${probRows}</tbody></table>
  <h2>সার্বিক মন্তব্য</h2><div class="lines"><div></div><div></div><div></div></div>
  <div class="sign"><div>যাচাইকারীর নাম</div><div>পদবি</div><div>তারিখ</div><div>স্বাক্ষর</div></div>
  <p class="note">এটি তথ্য যাচাইয়ের ফর্ম, কারও বিরুদ্ধে ব্যবস্থার সুপারিশ নয়। প্রতিটি অমিলের নির্দোষ ব্যাখ্যাও থাকতে পারে; যা পাওয়া গেছে তা-ই লিখুন। তৈরি: ${toBn(today.getDate())}/${toBn(today.getMonth() + 1)}/${toBn(today.getFullYear())}</p>
</div></body></html>`;
  }
  function openHousehold() {
    if (!lastReport) return;
    const url = URL.createObjectURL(new Blob([(window.__dhIconHtml ? window.__dhIconHtml(householdHtml(lastReport)) : householdHtml(lastReport))], {type: 'text/html'}));
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function verifyFromPreview() {
    const msg = document.getElementById('dh-pv-msg');
    const id = previewId();
    if (!chan || !id) { msg.textContent = 'ফ্যামিলি কার্ড আইডি পাওয়া যায়নি।'; return; }
    let acked = false;
    const h = e => { if (e.data && e.data.type === 'verifyAck' && e.data.id === id) acked = true; };
    chan.addEventListener('message', h);
    chan.postMessage({type: 'verify', id, fromCheck: isCheck(), problems: (lastReport?.P || []).map(x => ({lvl: x.lvl, t: x.t, fix: x.fix || ''}))});
    msg.textContent = 'তালিকার ট্যাবে যাচাই উইন্ডো খোলা হচ্ছে…';
    setTimeout(() => {
      chan.removeEventListener('message', h);
      msg.textContent = acked ? 'তালিকার ট্যাবে যাচাই উইন্ডো খোলা হয়েছে।'
        : 'তালিকার ট্যাব খোলা নেই, বা এই আবেদনটা ওই পাতায় নেই। তালিকার পাতাটা খোলা রেখে আবার চেষ্টা করুন।';
    }, 1200);
  }

  // ───────────── যাচাই window: rejection reasons ─────────────
  const REASONS = [
    'এনআইডি/জন্মনিবন্ধনের তথ্য মেলেনি',
    'খানার সদস্য সংখ্যা ও পারিবারিক তালিকায় অসঙ্গতি',
    'একই খানা/পরিবার আগে থেকেই তালিকাভুক্ত',
    'একই এনআইডি একাধিক আবেদনে ব্যবহৃত',
    'আবেদনকারী যোগ্যতার মানদণ্ড পূরণ করেন না',
    'আবেদনকারী বা পরিবারের সদস্য সরকারি চাকুরিজীবী',
    'আবেদনকারী অন্য ভাতা/সহায়তা পাচ্ছেন',
    'আবেদনকারী জীবিত নেই',
    'আবেদনকারী এই এলাকার স্থায়ী বাসিন্দা নন',
    'জন্ম তারিখ ও বয়সে অসঙ্গতি',
    'ছবি/স্বাক্ষর/বাড়ির ছবি অস্পষ্ট বা নেই',
    'মোবাইল/ব্যাংক/এমএফএস তথ্য ভুল',
    'তথ্য অসম্পূর্ণ',
  ];
  let pendingProblems = [], autoNextFrom = null, autoNextSeen = false;
  function openNextAfter(id) {
    const rows = getRows().filter(r => !r.hidden);
    const i = rows.findIndex(r => info(r).id === id);
    const next = rows.slice(i + 1).concat(rows.slice(0, Math.max(i, 0)))
      .find(r => /^(not|edit)$/.test(info(r).ver) && info(r).id !== id);
    if (!next) return;
    next.scrollIntoView({block: 'center'});
    next.classList.add('dh-flash'); setTimeout(() => next.classList.remove('dh-flash'), 2500);
    const pv = [...next.querySelectorAll('button')].find(b => /প্রিভিউ|দেখুন/.test(b.innerText) && !b.classList.contains('dh-chk'));
    if (!pv) return;
    // the previous check tab is already closed: open the next application in a NEW check tab
    const left = getRows().filter(r => !r.hidden && /^(not|edit)$/.test(info(r).ver) && info(r).id !== id).length;
    try { localStorage.setItem('dh_queue_left', String(left)); } catch (e) { /* ignore */ }
    checkInline(info(next).id);
  }

  // ───────────── remembered check results (for collector feedback on the report page) ─────────────
  // ⚑ follow-up: applications that came back wrong again after their one allowed rejection.
  // They are kept unverified, with a note, until the collector fixes them (stored only in this browser).
  const FKEY = 'dssHelper.followups';
  const loadFU = () => { try { const o = JSON.parse(localStorage.getItem(FKEY) || '{}'); Object.values(o).forEach(x => { x.col = normCol(x.col); }); return o; } catch (e) { return {}; } };
  const saveFU = o => { try { localStorage.setItem(FKEY, JSON.stringify(o)); } catch (e) { /* storage full */ } };
  function toggleFollowup(id, name, note) {
    const all = loadFU();
    if (all[id]) delete all[id];
    else all[id] = {at: Date.now(), name: name || '', note: note || '',
      col: (Object.values(loadCache()).map(p => p.rows && p.rows[id] && p.rows[id].col).find(Boolean)) || ''};
    saveFU(all);
    return !!all[id];
  }
  const KKEY = 'dssHelper.checks';
  const loadChecks = () => { try { const o = JSON.parse(localStorage.getItem(KKEY) || '{}'); Object.values(o).forEach(x => { x.col = normCol(x.col); }); return o; } catch (e) { return {}; } };
  function rememberCheck(id, F, P) {
    if (!id) return;
    const all = loadChecks();
    const col = (Object.values(loadCache()).map(p => p.rows?.[id]?.col).find(Boolean)) || '';
    all[id] = {at: Date.now(), col, name: F['সম্পূর্ণ নাম (বাংলা)'] || '',
      bad: P.filter(x => x.lvl === 'bad').map(x => x.t), warn: P.filter(x => x.lvl === 'warn').map(x => x.t)};
    // keep the newest 2000
    const ids = Object.keys(all);
    if (ids.length > 2000) ids.sort((a, b) => all[a].at - all[b].at).slice(0, ids.length - 2000).forEach(k => delete all[k]);
    try { localStorage.setItem(KKEY, JSON.stringify(all)); } catch (e) { /* storage full */ }
  }
  const setVal = (ta, v) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, v); ta.dispatchEvent(new Event('input', {bubbles: true}));
  };
  function verifyDialog() {
    // forget the auto-next request once that যাচাই window closes without saving
    const vActive = [...document.querySelectorAll('.v-dialog--active')].some(d => d.innerText.includes('তথ্য যাচাই'));
    if (vActive) autoNextSeen = true; else if (autoNextSeen) { autoNextFrom = null; autoNextSeen = false; }
    document.querySelectorAll('.v-dialog').forEach(d => {
      if (!d.innerText.includes('তথ্য যাচাই')) return;
      const ta = d.querySelector('textarea'); if (!ta) return;
      let box = d.querySelector('#dh-reasons');
      if (!box) {
        box = document.createElement('div'); box.id = 'dh-reasons';
        box.innerHTML = `
          <label>প্রত্যাখ্যানের কারণ বাছাই করুন
            <select id="dh-rsel"><option value="">— কারণ বাছাই করুন —</option></select></label>
          <div id="dh-rprob"></div>
          <div class="dh-rrow"><input id="dh-rnew" type="text" placeholder="নিজের কারণ যোগ করুন (পরের বারও থাকবে)">
            <button id="dh-radd" class="dh-btn ghost sm" type="button">যোগ</button></div>`;
        const wrap = ta.closest('.v-input') || ta;
        wrap.parentNode.insertBefore(box, wrap);
        const sel = box.querySelector('#dh-rsel');
        const fill = () => { sel.innerHTML = '<option value="">— কারণ বাছাই করুন —</option>' +
          [...REASONS, ...S.myReasons].map(r => `<option>${esc(r)}</option>`).join(''); };
        fill();
        const addLine = r => { const cur = ta.value.trim();
          if (cur.split('\n').some(l => l.replace(/^[•\-\s]+/, '') === r)) return;
          setVal(ta, (cur ? cur + '\n' : '') + '• ' + r); ta.focus(); };
        sel.onchange = () => { if (sel.value) addLine(sel.value); sel.value = ''; };
        box.querySelector('#dh-radd').onclick = () => {
          const v = box.querySelector('#dh-rnew').value.trim(); if (!v) return;
          if (!S.myReasons.includes(v)) { S.myReasons.push(v); save(); fill(); }
          addLine(v); box.querySelector('#dh-rnew').value = '';
        };
        // problems found on the Preview page, as one-click chips
        const pr = box.querySelector('#dh-rprob');
        if (pendingProblems.length) {
          // the problems found by 🧾 চেক go straight into the comment box, numbered: ✖ problem / ✔ what to do
          const list = pendingProblems.map(x => typeof x === 'string' ? {t: x, fix: ''} : x);
          const NL = String.fromCharCode(10);
          const text = list.map(x => `✖ ${x.t}` + (x.fix ? NL + `✔ ${x.fix}` : '')).join(NL + NL);
          if (!ta.value.trim()) setVal(ta, text);
          pr.innerHTML = `<span class="dh-muted">✔ চেকে পাওয়া ${toBn(list.length)}টি অসঙ্গতি মন্তব্যে বসানো হয়েছে।</span>`;
          pendingProblems = [];
        }
      }
      // the comment box always stays open; rejection reasons are offered when the status is not "যাচাইকৃত"
      const status = (d.querySelector('.v-select__selection')?.innerText || '').trim();
      box.querySelector('label').hidden = status === 'যাচাইকৃত';
      (ta.closest('.v-input') || ta).classList.remove('dh-hide');
      // after "সংরক্ষণ", open the next unverified application in the preview window
      const saveBtn = [...d.querySelectorAll('button')].find(b => b.innerText.trim() === 'সংরক্ষণ');
      if (saveBtn && !saveBtn.dataset.dh) {
        saveBtn.dataset.dh = 1;
        saveBtn.addEventListener('click', () => {
          const from = autoNextFrom; autoNextFrom = null;
          if (!from) return;
          let n = 0;
          const t = setInterval(() => {
            if (++n > 40) return clearInterval(t);
            if (document.querySelector('.v-dialog--active')?.innerText.includes('তথ্য যাচাই')) return;  // still open (e.g. error)
            clearInterval(t);
            setTimeout(() => openNextAfter(from), 800);
          }, 250);
        });
      }
    });
  }

  // ───────────── supervisor report: ONE Excel-style table (plus a day-wise view), any period, downloads ─────────────
  const isReport = () => location.pathname.endsWith('/supervisor-report');
  const LIST = p => '/online-application-family-card/' + p;
  const BN_MON = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রি', 'মে', 'জুন', 'জুলা', 'আগ', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
  const BN_DAY = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
  const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const VER_BN = {yes: 'যাচাইকৃত', not: 'যাচাই হয়নি', edit: 'সংশোধিত', rej: 'প্রত্যাখ্যাত'};
  const LIST_BN = {applied: 'জমাকৃত নতুন', migrated: 'জমাকৃত স্থানান্তরিত', drafts: 'খসড়া নতুন', 'migration-drafts': 'খসড়া স্থানান্তরিত'};

  // chosen period → [from, to) in ms; R = {key: 'today'|'yday'|'7'|'30'|'all'|'custom', from:'YYYY-MM-DD', to:'YYYY-MM-DD'}
  function periodRange() {
    const R = S.rp || {key: 'all'}, d0 = new Date(); d0.setHours(0, 0, 0, 0); const day = 864e5, t0 = d0.getTime();
    if (R.key === 'today') return [t0, t0 + day];
    if (R.key === 'yday') return [t0 - day, t0];
    if (R.key === '7') return [t0 - 6 * day, t0 + day];
    if (R.key === '30') return [t0 - 29 * day, t0 + day];
    if (R.key === 'custom' && R.from) { const f = Date.parse(R.from + 'T00:00'), t = Date.parse((R.to || R.from) + 'T00:00') + day; return [f, t]; }
    return [-Infinity, Infinity];
  }
  const periodLabel = () => {
    const R = S.rp || {key: 'all'};
    return ({today: 'আজ', yday: 'গতকাল', '7': 'শেষ ৭ দিন', '30': 'শেষ ৩০ দিন', all: 'সব সময়'})[R.key] ||
      (R.from ? toBn(R.from) + (R.to && R.to !== R.from ? ' থেকে ' + toBn(R.to) : '') : 'সব সময়');
  };

  // everything the table needs, per collector
  function reportData() {
    const c = loadCache(), checks = loadChecks(), fus = loadFU(), [from, to] = periodRange(), inP = t => t != null && t >= from && t < to;
    const by = {};
    const R = name => by[name] = by[name] || {name, mobile: '', area: '', dN: 0, dM: 0, ret: 0, old: 0, n: 0, m: 0, yes: 0, not: 0, edit: 0, rej: 0, bad: 0, fu: 0, dToday: 0, siteDN: null, siteDM: null};
    // the site's own table: mobile, area and its draft counts (always current)
    const table = document.querySelector('.family-card-main table');
    if (table) {
      const hs = [...table.querySelectorAll('thead th')].map(th => norm(th.textContent));
      const ix = k => hs.findIndex(h => h.includes(k));
      const [iName, iMob, iArea, iDN, iDM] = [ix('নাম'), ix('মোবাইল'), ix('এলাকা'), ix('নতুন খসড়া'), ix('খসড়া স্থানান্তর')];
      table.querySelectorAll('tbody tr').forEach(tr => {
        if (tr.cells.length < 4 || iName < 0) return;
        const name = normCol(tr.cells[iName].innerText); if (!name) return;
        const x = R(name);
        if (iMob >= 0) x.mobile = digits(tr.cells[iMob].innerText).trim();
        if (iArea >= 0) x.area = norm(tr.cells[iArea].innerText);
        if (iDN >= 0) x.siteDN = num(tr.cells[iDN].innerText);
        if (iDM >= 0) x.siteDM = num(tr.cells[iDM].innerText);
      });
    }
    const today = dayKey(Date.now());
    [['drafts', 'dN'], ['migration-drafts', 'dM']].forEach(([p, k]) => Object.values(c[p]?.rows || {}).forEach(r => {
      if (!r.col) return; const x = R(r.col); x[k]++; if (r.ret) x.ret++;
      if (r.upd && (Date.now() - r.upd) / 864e5 >= 3) x.old++;
      if (r.upd && dayKey(r.upd) === today) x.dToday++;
    }));
    const apps = [];   // every submitted application in the period (for the download)
    [['applied', 'n'], ['migrated', 'm']].forEach(([p, k]) => Object.entries(c[p]?.rows || {}).forEach(([id, r]) => {
      if (!r.col || !inP(r.sub)) return;
      const x = R(r.col); x[k]++; if (x[r.ver] != null) x[r.ver]++;
      if (checks[id] && checks[id].bad.length) x.bad++;
      if (fus[id]) x.fu++;
      apps.push({id, page: p, ...r, check: checks[id], fu: fus[id]});
    }));
    Object.values(by).forEach(x => { if (x.siteDN != null) x.dN = x.siteDN; if (x.siteDM != null) x.dM = x.siteDM; });
    return {rows: Object.values(by), apps, cache: c};
  }

  const RCOLS = [
    // key, header, group, class, link (list + filter)
    ['name', 'তথ্যসংগ্রাহক', '', 'nm'],
    ['dN', 'নতুন', 'খসড়া (এখন)', '', ['drafts', {}]],
    ['dM', 'স্থানান্তর', 'খসড়া (এখন)', '', ['migration-drafts', {}]],
    ['ret', '↩ ফেরত', 'খসড়া (এখন)', 'rejc', ['drafts', {ret: 'yes'}]],
    ['old', '৩+ দিন', 'খসড়া (এখন)', 'mid', ['drafts', {stale: '3'}]],
    ['n', 'নতুন', 'জমা (নির্বাচিত সময়ে)', '', ['applied', {}]],
    ['m', 'স্থানান্তর', 'জমা (নির্বাচিত সময়ে)', '', ['migrated', {}]],
    ['tot', 'মোট', 'জমা (নির্বাচিত সময়ে)', 'tot'],
    ['yes', '✔', 'ওই জমাগুলোর অবস্থা', 'ok', ['applied', {ver: 'yes'}]],
    ['not', '✖', 'ওই জমাগুলোর অবস্থা', 'bad', ['applied', {ver: 'not'}]],
    ['edit', '✎', 'ওই জমাগুলোর অবস্থা', 'edit', ['applied', {ver: 'edit'}]],
    ['rej', '⊘', 'ওই জমাগুলোর অবস্থা', 'rejc', ['applied', {ver: 'rej'}]],
    ['rate', 'হার', 'ওই জমাগুলোর অবস্থা', 'rate'],
    ['bad', 'অসঙ্গতি', 'মান', 'bad'],
    ['fu', '⚑', 'মান', 'fuc', ['applied', {ver: 'fu'}]],
  ];
  const rval = (x, k) => k === 'tot' ? x.n + x.m : k === 'rate' ? (x.n + x.m ? Math.round(x.yes / (x.n + x.m) * 100) : -1) : x[k];

  // The site's page stays exactly as it is (cards, search, table); the helper's report is added below it.
  function keepSiteCards(host, box) {
    host.querySelectorAll('.dh-site-hide').forEach(el => el.classList.remove('dh-site-hide'));
    if (host.lastElementChild !== box) host.appendChild(box);
  }

  function reportPage() {
    const host = document.querySelector('.family-card-main > .v-card > .v-card__text') || document.querySelector('.family-card-main');
    if (!host) return;
    document.documentElement.classList.add('dh-report');
    let box = document.getElementById('dh-report');
    if (box) keepSiteCards(host, box);
    if (!box) {
      box = document.createElement('section'); box.id = 'dh-report';
      box.innerHTML = `
        <div class="rp-bar">
          <div class="rp-seg" id="rp-period" role="radiogroup" aria-label="সময়">
            <button type="button" data-k="today">আজ</button><button type="button" data-k="yday">গতকাল</button>
            <button type="button" data-k="7">৭ দিন</button><button type="button" data-k="30">৩০ দিন</button><button type="button" data-k="all">সব</button>
          </div>
          <label class="rp-dates">তারিখ <input type="date" id="rp-from"> – <input type="date" id="rp-to"></label>
          <input id="rp-q" type="search" placeholder="🔎 তথ্যসংগ্রাহক খুঁজুন">
          <div class="rp-seg" id="rp-view"><button type="button" data-v="col">তথ্যসংগ্রাহক অনুযায়ী</button><button type="button" data-v="day">দিন অনুযায়ী</button></div>
          <span class="rp-grow"></span>
          <button type="button" class="rp-btn" data-a="copy">📋 এক্সেলে কপি</button>
          <button type="button" class="rp-btn" data-a="csv" title="এই টেবিলটা এক্সেল ফাইলে">⬇ সারাংশ (এক্সেল)</button>
          <button type="button" class="rp-btn" data-a="apps" title="নির্বাচিত সময়ের প্রতিটা আবেদন, এক্সেল ফাইলে">⬇ সব আবেদন (এক্সেল)</button>
          <button type="button" class="rp-btn pri" data-a="offline" title="নেট ছাড়া ফোন/কম্পিউটারে খোলার ফাইল — খোঁজা, সাজানো, মাঠের ফল ও নোট">⬇ অফলাইন ফাইল</button>
        </div>
        <div class="rp-note" id="rp-note"></div>
        <div class="rp-wrap" id="rp-wrap"></div>`;
      host.prepend(box);
      keepSiteCards(host, box);
      box.querySelector('#rp-period').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; S.rp = {key: b.dataset.k}; save(); reportPage(); });
      const f = box.querySelector('#rp-from'), t = box.querySelector('#rp-to');
      const onDate = () => { if (!f.value) return; S.rp = {key: 'custom', from: f.value, to: t.value || f.value}; save(); reportPage(); };
      f.onchange = onDate; t.onchange = onDate;
      box.querySelector('#rp-q').addEventListener('input', e => { S.rq = e.target.value; reportPage(); });
      box.querySelector('#rp-view').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; S.rv = b.dataset.v; save(); reportPage(); });
      box.addEventListener('click', e => {
        const a = e.target.closest('[data-a]'); if (a) return reportAction(a.dataset.a, a);
        const s = e.target.closest('th[data-sort]');
        if (s) { const k = s.dataset.sort; S.rs = {k, d: S.rs && S.rs.k === k && S.rs.d === 'desc' ? 'asc' : 'desc'}; save(); return reportPage(); }
        const l = e.target.closest('[data-go]');
        if (l) { presetFilters(l.dataset.go, {col: l.dataset.col || 'all', ...JSON.parse(l.dataset.f || '{}')}); location.assign(LIST(l.dataset.go)); }
        const fb = e.target.closest('[data-fb]'); if (fb) copyFeedback(fb.dataset.fb, fb);
      });
    }
    // controls state
    const R = S.rp || {key: 'all'};
    box.querySelectorAll('#rp-period [data-k]').forEach(b => b.classList.toggle('on', b.dataset.k === R.key));
    box.querySelector('#rp-from').value = R.key === 'custom' ? R.from || '' : '';
    box.querySelector('#rp-to').value = R.key === 'custom' ? R.to || '' : '';
    const view = S.rv || 'col';
    box.querySelectorAll('#rp-view [data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === view));
    const D = reportData();
    const ago = p => D.cache[p]?.at ? Math.round((Date.now() - D.cache[p].at) / 60000) : null;
    const stale = ['applied', 'migrated', 'drafts', 'migration-drafts'].filter(p => ago(p) === null || ago(p) > 120);
    box.querySelector('#rp-note').innerHTML = `সময়: <b>${periodLabel()}</b> · জমা ও অবস্থা ওই সময়ে জমা পড়া আবেদনের; খসড়া এখনকার।` +
      (stale.length ? ` <span class="warn">হালনাগাদ নয়: ${stale.map(p => `<a href="${LIST(p)}">${LIST_BN[p]}</a>`).join(', ')} — একবার খুলে এলে হিসাব ঠিক হবে।</span>` : '');
    const html = view === 'day' ? dayView(D) : collectorView(D);
    const wrap = box.querySelector('#rp-wrap');
    if (wrap.dataset.h !== html) { wrap.innerHTML = html; wrap.dataset.h = html; }
  }

  function collectorView(D) {
    const q = (S.rq || '').trim().toLowerCase();
    let rows = D.rows.filter(x => !q || x.name.toLowerCase().includes(q));
    const sk = S.rs || {k: 'tot', d: 'desc'};
    rows.sort((a, b) => { const x = rval(a, sk.k), y = rval(b, sk.k);
      return (typeof x === 'string' ? x.localeCompare(y, 'bn') : x - y) * (sk.d === 'asc' ? 1 : -1); });
    const sum = {name: 'মোট'}; RCOLS.forEach(([k]) => { if (k !== 'name') sum[k] = rows.reduce((a, x) => a + (x[k] || 0), 0); });
    const groups = []; RCOLS.forEach(([, , g]) => { const last = groups[groups.length - 1]; if (last && last.g === g) last.n++; else groups.push({g, n: 1}); });
    const head1 = groups.map(g => `<th colspan="${g.n}" class="grp">${g.g}</th>`).join('');
    const head2 = RCOLS.map(([k, h, , cls]) => `<th data-sort="${k}" class="${cls || ''}${sk.k === k ? ' s-' + sk.d : ''}" title="ক্লিকে সাজান">${h}</th>`).join('') + '<th></th>';
    const cellOf = (x, total) => RCOLS.map(([k, , , cls, link]) => {
      const v = rval(x, k);
      if (k === 'name') return `<td class="nm">${total ? '<b>মোট</b>' : `<b>${esc(x.name)}</b>${x.mobile || x.area ? `<span>${esc([x.mobile, x.area].filter(Boolean).join(' · '))}</span>` : ''}`}</td>`;
      if (k === 'rate') return v < 0 ? '<td class="n rate">—</td>' : `<td class="n rate"><i style="--p:${v}%"></i>${toBn(v)}%</td>`;
      const shown = v ? toBn(v) : '<span class="z">০</span>';
      const go = link && v ? ` data-go="${link[0]}" data-col="${total ? '' : esc(x.name)}" data-f='${JSON.stringify(link[1])}' title="তালিকায় দেখুন"` : '';
      return `<td class="n ${cls || ''}${go ? ' go' : ''}"${go}>${shown}</td>`;
    }).join('');
    const body = rows.map(x => `<tr>${cellOf(x)}<td class="act">${(x.bad || x.fu) ? `<button type="button" class="rp-mini" data-fb="${esc(x.name)}" title="এই তথ্যসংগ্রাহকের জন্য অসঙ্গতি ও ফলো-আপের বার্তা কপি">📋 ফিডব্যাক</button>` : ''}</td></tr>`).join('');
    sum.rate = sum.n + sum.m ? Math.round(sum.yes / (sum.n + sum.m) * 100) : -1;
    return rows.length ? `<div class="rp-scroll"><table class="rp-t"><thead><tr>${head1}<th></th></tr><tr>${head2}</tr></thead>
      <tbody>${body}</tbody><tfoot><tr>${cellOf({...sum, rate: undefined, ...{n: sum.n, m: sum.m, yes: sum.yes}}, true).replace(/<td class="n rate">[^]*?<\/td>/, sum.rate < 0 ? '<td class="n rate">—</td>' : `<td class="n rate">${toBn(sum.rate)}%</td>`)}<td></td></tr></tfoot></table></div>`
      : '<p class="rp-empty">কোনো তথ্য নেই — তালিকাগুলো একবার খুলে আসুন।</p>';
  }

  function dayView(D) {
    const [from, to] = periodRange(), by = {};
    D.apps.forEach(a => { const k = dayKey(a.sub), x = by[k] = by[k] || {n: 0, m: 0, yes: 0, not: 0, edit: 0, rej: 0};
      x[a.page === 'applied' ? 'n' : 'm']++; if (x[a.ver] != null) x[a.ver]++; });
    let days = Object.keys(by).sort().reverse();
    if (isFinite(from)) { days = []; for (let t = to - 864e5; t >= from; t -= 864e5) days.push(dayKey(t)); }
    if (!days.length) return '<p class="rp-empty">এই সময়ে কোনো জমা নেই।</p>';
    const max = Math.max(1, ...days.map(k => (by[k]?.n || 0) + (by[k]?.m || 0))), today = dayKey(Date.now());
    const body = days.map(k => { const x = by[k] || {n: 0, m: 0, yes: 0, not: 0, edit: 0, rej: 0}, t = x.n + x.m, d = new Date(k + 'T00:00');
      return `<tr class="${k === today ? 'today' : ''}${t ? '' : ' zero'}"><td class="nm"><b>${toBn(d.getDate())} ${BN_MON[d.getMonth()]} ${toBn(d.getFullYear())}</b><span>${BN_DAY[d.getDay()]}বার${k === today ? ' · আজ' : ''}</span></td>
        <td class="n">${toBn(x.n)}</td><td class="n">${toBn(x.m)}</td><td class="n tot">${toBn(t)}</td>
        <td class="n ok">${toBn(x.yes)}</td><td class="n bad">${toBn(x.not)}</td><td class="n edit">${toBn(x.edit)}</td><td class="n rejc">${toBn(x.rej)}</td>
        <td class="spark"><div style="width:${Math.max(6, t / max * 100)}%"><i class="v" style="width:${t ? x.yes / t * 100 : 0}%"></i><i class="u" style="width:${t ? (x.not + x.edit) / t * 100 : 0}%"></i><i class="r" style="width:${t ? x.rej / t * 100 : 0}%"></i></div></td>
        <td class="act"><button type="button" class="rp-mini" data-a="day:${k}" title="এই দিনের সব আবেদন ডাউনলোড">⬇</button></td></tr>`; }).join('');
    return `<div class="rp-scroll"><table class="rp-t"><thead><tr><th class="nm">তারিখ</th><th>নতুন</th><th>স্থানান্তর</th><th>মোট</th><th>✔</th><th>✖</th><th>✎</th><th>⊘</th><th>অবস্থা</th><th></th></tr></thead><tbody>${body}</tbody></table></div>`;
  }

  // downloads / copies
  const csvq = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  function download(name, rows) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(csvq).join(',')).join('\r\n')], {type: 'text/csv'}));
    a.download = name; a.click();
  }
  const fname = (base, ext = '.xls') => base + '-' + ((S.rp && S.rp.key === 'custom') ? (S.rp.from + (S.rp.to && S.rp.to !== S.rp.from ? '_' + S.rp.to : '')) : (S.rp ? S.rp.key : 'all')) + ext;
  function appRows(apps) {
    return [['আবেদন আইডি', 'তালিকা', 'তথ্যসংগ্রাহক', 'আবেদনকারী', 'NID/জন্ম নম্বর', 'জমার তারিখ', 'অবস্থা', 'অসঙ্গতি', 'ফলো-আপ নোট'],
      ...apps.sort((a, b) => (a.sub || 0) - (b.sub || 0)).map(a => [a.id, LIST_BN[a.page], a.col, a.nm || a.name || '', a.nid, a.sub ? dayKey(a.sub) : '',
        VER_BN[a.ver] || '', a.check && a.check.bad.length ? a.check.bad.join(' | ') : '', a.fu ? (a.fu.note || 'ফলো-আপ') : ''])];
  }
  function summaryRows() {
    const D = reportData();
    return [RCOLS.map(([k, h, g]) => (g ? g + ' · ' : '') + h), ...D.rows.map(x => RCOLS.map(([k]) => { const v = rval(x, k); return k === 'rate' ? (v < 0 ? '' : v + '%') : v; }))];
  }
  // Excel file (.xls): an HTML table Excel opens directly; long numbers stay as text (no 1.9E+16), Bangla stays readable
  function downloadXls(name, rows, title) {
    const cellX = (v, h) => `<${h ? 'th' : 'td'} style="mso-number-format:'\\@';${h ? 'background:#dbe6f5;font-weight:bold;' : ''}border:.5pt solid #b7c3d4;padding:3px 6px;vertical-align:top">${esc(v ?? '')}</${h ? 'th' : 'td'}>`;
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8">
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Sheet1</x:Name><x:WorksheetOptions><x:FreezePanes/><x:FrozenNoSplit/><x:SplitHorizontal>2</x:SplitHorizontal><x:TopRowBottomPane>2</x:TopRowBottomPane></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
<style>body,td,th{font-family:"Nirmala UI","Segoe UI",Nikosh,sans-serif;font-size:11pt}</style></head><body>
<table><tr><td colspan="${rows[0].length}" style="font-size:13pt;font-weight:bold">${esc(title || '')} · ${esc(new Date().toLocaleString('bn-BD'))}</td></tr>
${rows.map((r, i) => '<tr>' + r.map(v => cellX(v, i === 0)).join('') + '</tr>').join('\n')}</table></body></html>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + html], {type: 'application/vnd.ms-excel'}));
    a.download = name.endsWith('.xls') ? name : name + '.xls'; a.click();
  }

  // Offline file (.html): one file that opens without internet on any phone/computer browser.
  // Search, sort, status filter, a field result + note per application (kept on that device), print, and an
  // export of the field results back to Excel.
  function downloadOffline(apps) {
    const data = apps.sort((a, b) => (a.sub || 0) - (b.sub || 0)).map(a => ({
      id: a.id, list: LIST_BN[a.page] || '', col: a.col || '', name: a.nm || a.name || '', nid: a.nid || '',
      sub: a.sub ? dayKey(a.sub) : '', ver: VER_BN[a.ver] || '', bad: a.check && a.check.bad.length ? a.check.bad : [],
      fu: a.fu ? (a.fu.note || 'ফলো-আপ') : ''}));
    const key = 'fc-field-' + dayKey(Date.now()) + '-' + data.length;
    const title = 'মাঠ যাচাই — ' + periodLabel();
    const page = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
*{box-sizing:border-box}body{margin:0;font:15px/1.5 "Nirmala UI","Segoe UI",Nikosh,"Noto Sans Bengali",sans-serif;color:#1f2430;background:#f5f6f8}
header{position:sticky;top:0;z-index:2;background:#1e4e8c;color:#fff;padding:10px 14px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
header h1{font-size:16px;margin:0 8px 0 0}header input,header select{height:36px;border-radius:8px;border:0;padding:0 10px;font:inherit;min-width:0}
header input{flex:1 1 160px}header button{height:36px;border-radius:8px;border:0;padding:0 12px;font:inherit;font-weight:600;cursor:pointer}
.sum{font-size:13px;opacity:.9}
table{width:100%;border-collapse:collapse;background:#fff}
th{position:sticky;top:56px;background:#eef2f8;font-size:12.5px;text-align:left;padding:8px;border-bottom:1px solid #d9dee6;cursor:pointer;white-space:nowrap}
td{padding:8px;border-bottom:1px solid #eceff3;vertical-align:top;font-size:14px}
td small{display:block;color:#6b7280;font-size:12px}
.bad{color:#b91c1c;font-size:12.5px}.bad div::before{content:"✖ ";color:#dc2626}
.v{font-size:12px;font-weight:600;padding:1px 8px;border-radius:999px;background:#eef2f7;white-space:nowrap}
.v.y{background:#ecfdf3;color:#15803d}.v.n{background:#fef2f2;color:#dc2626}.v.e{background:#eff6ff;color:#1d4ed8}.v.r{background:#faf5ff;color:#7e22ce}
select.res{height:34px;border-radius:8px;border:1px solid #cfd6e0;font:inherit;width:100%}
textarea{width:100%;min-height:36px;border-radius:8px;border:1px solid #cfd6e0;font:inherit;padding:6px;resize:vertical}
tr.done td{background:#f6fff8}tr.fix td{background:#fff8f6}
@media (max-width:760px){thead{display:none}table,tbody,tr,td{display:block;width:100%}tr{border-bottom:6px solid #f5f6f8;background:#fff;padding:6px 8px}td{border:0;padding:3px 0}td[data-l]::before{content:attr(data-l)": ";color:#6b7280;font-size:12px}}
@media print{header{position:static}select,textarea{border:1px solid #999}}
</style></head><body>
<header><h1>${esc(title)}</h1><input id="q" type="search" placeholder="খুঁজুন: নাম, আইডি, নম্বর, তথ্যসংগ্রাহক">
<select id="fv"><option value="">সব অবস্থা</option><option>যাচাই হয়নি</option><option>সংশোধিত</option><option>যাচাইকৃত</option><option>প্রত্যাখ্যাত</option></select>
<select id="fr"><option value="">সব মাঠের ফল</option><option value="-">ফল দেওয়া হয়নি</option><option>সঠিক পাওয়া গেছে</option><option>সংশোধন প্রয়োজন</option><option>খানা পাওয়া যায়নি</option></select>
<button id="exp">⬇ ফল এক্সেলে</button><button onclick="print()">🖨</button><span class="sum" id="sum"></span></header>
<table><thead><tr><th data-k="id">আবেদন</th><th data-k="col">তথ্যসংগ্রাহক</th><th data-k="sub">জমা</th><th data-k="ver">অবস্থা</th><th>অসঙ্গতি</th><th>মাঠের ফল</th><th>নোট</th></tr></thead><tbody id="tb"></tbody></table>
<script>
const DATA=${JSON.stringify(data).replace(/</g, '\\u003c')};const KEY=${JSON.stringify(key)};
let st={};try{st=JSON.parse(localStorage.getItem(KEY)||'{}')}catch(e){}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(st))}catch(e){}};
const E=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const VC={'যাচাইকৃত':'y','যাচাই হয়নি':'n','সংশোধিত':'e','প্রত্যাখ্যাত':'r'};
let sortK='sub',dir=1;
function draw(){const q=document.getElementById('q').value.trim().toLowerCase(),fv=document.getElementById('fv').value,fr=document.getElementById('fr').value;
 const rows=DATA.filter(d=>(!q||[d.id,d.name,d.nid,d.col].join(' ').toLowerCase().includes(q))&&(!fv||d.ver===fv)&&(!fr||(fr==='-'?!(st[d.id]&&st[d.id].r):(st[d.id]&&st[d.id].r===fr))))
  .sort((a,b)=>String(a[sortK]).localeCompare(String(b[sortK]),'bn',{numeric:true})*dir);
 document.getElementById('tb').innerHTML=rows.map(d=>{const s=st[d.id]||{};return '<tr data-id="'+E(d.id)+'" class="'+(s.r==='সঠিক পাওয়া গেছে'?'done':s.r?'fix':'')+'">'+
  '<td data-l="আবেদন"><b>'+E(d.name)+'</b><small>'+E(d.id)+' · '+E(d.nid)+'</small><small>'+E(d.list)+'</small></td>'+
  '<td data-l="তথ্যসংগ্রাহক">'+E(d.col)+'</td><td data-l="জমা">'+E(d.sub)+'</td>'+
  '<td data-l="অবস্থা"><span class="v '+(VC[d.ver]||'')+'">'+E(d.ver)+'</span>'+(d.fu?'<small>⚑ '+E(d.fu)+'</small>':'')+'</td>'+
  '<td class="bad" data-l="অসঙ্গতি">'+(d.bad.length?d.bad.map(b=>'<div>'+E(b)+'</div>').join(''):'<span style="color:#9aa1ac">—</span>')+'</td>'+
  '<td data-l="মাঠের ফল"><select class="res"><option value="">—</option>'+['সঠিক পাওয়া গেছে','সংশোধন প্রয়োজন','খানা পাওয়া যায়নি'].map(o=>'<option'+(s.r===o?' selected':'')+'>'+o+'</option>').join('')+'</select></td>'+
  '<td data-l="নোট"><textarea placeholder="নোট">'+E(s.n||'')+'</textarea></td></tr>'}).join('');
 const done=DATA.filter(d=>st[d.id]&&st[d.id].r).length;document.getElementById('sum').textContent='দেখানো '+rows.length+' / '+DATA.length+' · মাঠের ফল দেওয়া '+done;}
document.getElementById('tb').addEventListener('change',e=>{const tr=e.target.closest('tr');if(!tr)return;const id=tr.dataset.id;st[id]=st[id]||{};
 if(e.target.matches('select.res'))st[id].r=e.target.value;save();draw();});
document.getElementById('tb').addEventListener('input',e=>{if(!e.target.matches('textarea'))return;const id=e.target.closest('tr').dataset.id;st[id]=st[id]||{};st[id].n=e.target.value;save();});
['q','fv','fr'].forEach(i=>document.getElementById(i).addEventListener('input',draw));
document.querySelectorAll('th[data-k]').forEach(th=>th.onclick=()=>{const k=th.dataset.k;dir=sortK===k?-dir:1;sortK=k;draw();});
document.getElementById('exp').onclick=()=>{const head=['আবেদন আইডি','আবেদনকারী','NID/জন্ম নম্বর','তালিকা','তথ্যসংগ্রাহক','জমার তারিখ','অবস্থা','অসঙ্গতি','মাঠের ফল','নোট'];
 const td=v=>'<td style="mso-number-format:\\'\\\\@\\';border:.5pt solid #bbb">'+E(v)+'</td>';
 const html='<html><head><meta charset="utf-8"></head><body><table><tr>'+head.map(h=>'<th style="background:#dbe6f5;border:.5pt solid #bbb">'+h+'</th>').join('')+'</tr>'+DATA.map(d=>{const s=st[d.id]||{};return '<tr>'+[d.id,d.name,d.nid,d.list,d.col,d.sub,d.ver,d.bad.join(' | '),s.r||'',s.n||''].map(td).join('')+'</tr>'}).join('')+'</table></body></html>';
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\\ufeff'+html],{type:'application/vnd.ms-excel'}));a.download='field-results.xls';a.click();};
draw();
</script></body></html>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([(window.__dhIconHtml ? window.__dhIconHtml(page) : page)], {type: 'text/html'}));
    a.download = 'field-' + ((S.rp && S.rp.key === 'custom') ? S.rp.from : (S.rp ? S.rp.key : 'all')) + '.html'; a.click();
  }

  async function reportAction(a, btn) {
    if (a === 'csv') return downloadXls(fname('supervisor-report'), summaryRows(), 'সারাংশ — ' + periodLabel());
    if (a === 'offline') { const D = reportData(); return downloadOffline(D.apps); }
    if (a === 'apps') {
      const D = reportData();
      if (!D.apps.length) { btn.textContent = 'এই সময়ে কোনো আবেদন নেই'; setTimeout(() => { btn.textContent = '⬇ এই সময়ের সব আবেদন'; }, 2500); return; }
      return downloadXls(fname('applications'), appRows(D.apps), 'আবেদন — ' + periodLabel());
    }
    if (a.startsWith('day:')) { const k = a.slice(4); return downloadXls('applications-' + k + '.xls', appRows(reportData().apps.filter(x => dayKey(x.sub) === k)), 'আবেদন — ' + toBn(k)); }
    if (a === 'copy') {
      const text = summaryRows().map(r => r.join('\t')).join('\n');
      try { await navigator.clipboard.writeText(text); btn.textContent = '✅ কপি হয়েছে'; } catch (e) { prompt('কপি করুন:', text); }
      setTimeout(() => { btn.textContent = '📋 এক্সেলে কপি'; }, 2000);
    }
  }
  async function copyFeedback(name, f) {
    const fus = loadFU();
    const items = Object.entries(loadChecks()).filter(([id, k]) => k.col === name && k.bad.length && !fus[id]);
    const again = Object.entries(fus).filter(([, x]) => x.col === name);
    const NL = '\n';
    const text = `${name} ভাই/আপা,` + NL +
      (again.length ? NL + '⚑ এই আবেদনগুলো আগে একবার ফেরত পাঠানো হয়েছিল, কিন্তু আবারও ভুল এসেছে। দয়া করে এবার পুরোপুরি ঠিক করে জানান:' + NL + NL +
        again.map(([id, x]) => `আবেদন ${toBn(id)}${x.name ? ' — ' + x.name : ''}` + (x.note ? NL + x.note : '')).join(NL + NL) + NL : '') +
      (items.length ? NL + 'নিচের আবেদনগুলোতে অসঙ্গতি পাওয়া গেছে। দয়া করে ঠিক করে দিন:' + NL + NL +
        items.map(([id, k]) => `আবেদন ${toBn(id)}${k.name ? ' — ' + k.name : ''}` + NL + k.bad.map(t => '✖ ' + t).join(NL)).join(NL + NL) + NL : '') +
      NL + 'ধন্যবাদ।';
    try { await navigator.clipboard.writeText(text); f.textContent = '✅ কপি হয়েছে'; } catch (err) { prompt('কপি করুন:', text); }
    setTimeout(() => { f.textContent = '📋 ফিডব্যাক'; }, 2500);
  }

  // ───────────── keyboard shortcuts ─────────────
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if (typing || document.querySelector('.v-dialog--active')) return;
    const k = e.key.toLowerCase();
    if (isCheck()) {
      if (k === 'n') { navPreview(1); e.preventDefault(); }
      else if (k === 'p') { navPreview(-1); e.preventDefault(); }
      else if (k === 'a') { document.getElementById('dh-pv-acc')?.click(); e.preventDefault(); }
      else if (k === 'r') { document.getElementById('dh-pv-rej')?.click(); e.preventDefault(); }
      else if (k === 'h') { openHousehold(); e.preventDefault(); }
    } else {
      if (e.key === '/') { const q = document.getElementById('dh-q');
        if (q) { q.focus(); e.preventDefault(); } }
      else if (k === 'a') { showAll(); e.preventDefault(); }
    }
  });

  // ───────────── run ─────────────
  let obs, timer, pvUrl = '';
  function apply() {
    if (obs) obs.disconnect();
    switchFilters();
    if (document.getElementById('dh-panel') && document.getElementById('dh-panel').dataset.page !== filterPage) document.getElementById('dh-panel').remove();
    look(); sidebar(); perPage();
    if (isPreview()) {
      document.getElementById('dh-panel')?.remove();
      if (isCheck() && pvUrl !== location.href) {
        if (!isPvReady()) { if (pvTabs().length) { previewPanel().querySelector('#dh-pv-body').innerHTML = '<p class="dh-muted">তথ্য পড়া হচ্ছে…</p>'; preparePreview(); } }
        else if (scanPreview()) pvUrl = location.href;
      }
    } else {
      document.getElementById('dh-pv')?.remove(); pvUrl = ''; document.documentElement.classList.remove('dh-pvside', 'dh-pvside-min');
      if (isReport()) { document.getElementById('dh-panel')?.remove(); reportPage(); }
      else { document.getElementById('dh-report')?.remove(); document.documentElement.classList.remove('dh-report'); listPage(); }
    }
    verifyDialog();
    if (obs) obs.observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
  }
  // Re-run only for changes that matter: new/removed content (rows, dialogs, pages) and a dialog opening/closing.
  // Mouse ripples, tooltips, menus and the helper's own panels are ignored, so hovering and clicking stay light.
  const IGNORE = '#dh-panel,#dh-pv,#dh-report,#dh-selbar,#dh-skip,td.dh-kncol,td.dh-regcol,td.dh-phcol,#dh-tag-pop,#dh-note-pop,#dh-shown,#dh-edit-box,#dh-mem-box,#dh-batch,.v-ripple__container,.v-tooltip__content,.v-menu__content,.v-overlay';
  const isNoise = n => n.nodeType !== 1 || (n.classList && (n.classList.contains('v-ripple__container') || n.classList.contains('v-ripple__animation')));
  const matters = m => {
    const t = m.target;
    if (!t || t.nodeType !== 1) return false;
    if (t.closest && t.closest(IGNORE)) return false;
    if (m.type === 'attributes') return t.classList.contains('v-dialog') || t.classList.contains('v-window-item') || t.classList.contains('v-select');
    return [...m.addedNodes, ...m.removedNodes].some(n => !isNoise(n));
  };
  // (emoji pictures → the site's line icons: khana/icons.js)

  // খানা নিরীক্ষা's ✔ যাচাইকৃত / ✖ প্রত্যাখ্যাত (or just "what is its state now?"): this page sends it with its login
  // (khana/hook.js), then the list is asked again so the row shows the new state
  // May this application be rejected again? The SITE decides: its own যাচাই window's rule (rejectAlreadyUsed) is asked
  // with this application's count, so when DSS changes that rule on the site the helper follows by itself. Where the
  // site's list is not on this page, its present rule is kept: once rejected = no second rejection.
  function siteBlocksReject(rejectCount) {
    try {
      const root = document.querySelector('#app') && document.querySelector('#app').__vue__;
      let c = null;
      (function walk(v) { if (c || !v) return; if (v.$data && 'verifyForm' in v.$data) { c = v; return; } (v.$children || []).forEach(walk); })(root);
      const def = c && c.$options.computed && c.$options.computed.rejectAlreadyUsed;
      const get = def && (typeof def === 'function' ? def : def.get);
      if (typeof get === 'function') return !!get.call(Object.assign(Object.create(c), {verifyTarget: {...(c.verifyTarget || {}), reject_count: rejectCount}}));
    } catch (e) { /* fall back to the known rule */ }
    return rejectCount >= 1;
  }
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (!m || m.type !== 'knVerifyApi') return;
    (async () => {
      // the application's state straight from the site's API: its জমাকৃত list searched by the application ID (the
      // same request the list's search box makes) — no matter which page or list is open here
      const root = document.querySelector('#app') && document.querySelector('#app').__vue__;
      const ax = root && root.$axios;
      if (!ax || typeof ax.get !== 'function') return reply({error: 'noaxios'});
      let row = null;
      try {
        // (an older খানা নিরীক্ষা page sends only the site's own id: its application ID is read from the application first)
        // the site keeps two lists, each with its own যাচাই address: জমাকৃত (applied) and জমাকৃত স্থানান্তরিত (migrated)
        const LISTS = ['applied', 'migrated'];
        const findKey = (o, k, d = 0) => { if (!o || typeof o !== 'object' || d > 4) return undefined; if (k in o && typeof o[k] !== 'object') return o[k]; for (const v of Object.values(o)) { const f = findKey(v, k, d + 1); if (f !== undefined) return f; } return undefined; };
        // (an older খানা নিরীক্ষা page sends only the site's own id: its application ID is read from the application first)
        for (const L of LISTS) {
          if (m.appId || !m.pid) break;
          try { const one = await ax.get('family-card/applications/' + L + '/' + encodeURIComponent(m.pid), {params: {lang: 'bn'}}); m.appId = findKey(one && one.data, 'application_id'); } catch (e) { /* the other list */ }
        }
        const listOf = o => Array.isArray(o) ? o : (o && typeof o === 'object' ? Object.values(o).map(listOf).find(Boolean) : null);
        for (const L of LISTS) {
          const g = await ax.get('family-card/applications/' + L, {params: {page: 1, per_page: 20, search: m.appId || m.pid, lang: 'bn'}});
          const items = listOf(g && g.data) || [];
          row = items.find(x => x && m.pid && String(x.id) === String(m.pid)) || items.find(x => x && String(x.application_id) === String(m.appId));
          if (row) { m.list = L; break; }
        }
      } catch (err) { const rsp = err && err.response; return reply({error: rsp ? 'HTTP ' + rsp.status : String(err && err.message || err), msg: (rsp && rsp.data && rsp.data.message) || ''}); }
      if (!row) return reply({error: 'notinlist'});
      m.pid = row.id;                                                 // the site's own id for this application
      const rc0 = +(row.reject_count || 0);
      const now = {verified: row.verified == null ? null : +row.verified, rejectCount: rc0, rejectBlocked: siteBlocksReject(rc0), pid: row.id, list: m.list};
      if (m.readOnly) return reply({ok: true, now});
      if (m.verified === 0 && now.rejectBlocked) return reply({error: 'reject_used', now});
      // sent with the site's OWN request object ($axios — its base address, login and every header its interceptors add,
      // e.g. "role"), exactly as its যাচাই window sends it
      const comment = String(m.comment || '').trim();
      try {
        const res = await ax.patch('family-card/applications/' + m.list + '/' + encodeURIComponent(m.pid) + '/verify', {verified: m.verified, comment});
        const rc = now.rejectCount + (m.verified === 0 ? 1 : 0);
        setTimeout(() => { const s = siteSearchButton(); if (s) s.click(); }, 300);
        reply({ok: true, msg: (res && res.data && res.data.message) || '', now: {verified: m.verified, rejectCount: rc, rejectBlocked: siteBlocksReject(rc), pid: m.pid}});
      } catch (err) {
        const rsp = err && err.response;
        reply({error: rsp ? 'HTTP ' + rsp.status : String(err && err.message || err), msg: (rsp && rsp.data && rsp.data.message) || '', now});
      }
    })();
    return true;
  });
  obs = new MutationObserver(muts => {
    if (preparing || !muts.some(matters)) return;
    clearTimeout(timer); timer = setTimeout(apply, 300);
  });
  apply();

  // ───────────── preview → পারিবারিক তথ্য: check each member's birth registration on everify ─────────────
  // The table shows the number but not the date of birth; the date comes from the full application data
  // the page already loaded (appData, sent by newtab.js). everify opens with both filled in; the captcha is yours.
  function familyEverify() {
    if (!isPreview()) return;
    const t = tableIn('সম্পর্ক');
    if (!t) return;
    const hs = [...t.querySelectorAll('thead th')].map(h => norm(h.textContent));
    const iId = hs.findIndex(h => h.includes('এনআইডি') || h.includes('জন্মনিবন্ধন'));
    if (iId < 0) return;
    const mem = appData && Array.isArray(appData.family_members) ? appData.family_members : null;
    const rows = [...t.querySelectorAll('tbody tr')].filter(r => r.cells.length > 3);
    const ready = [], queue = [];
    // a child's parents = the applicant and the spouse (see khana/audit.js evItem); anyone else: own father/mother
    const relOf = z => String((z && z.relationship && (z.relationship.value_bn || z.relationship.value_en)) || '');
    const parentsOf = x => {
      if (!x || !/ছেলে|মেয়ে|পুত্র|কন্যা|সন্তান|son|daughter/i.test(relOf(x))) return {father: (x && x.father_name_bn) || '', mother: (x && x.mother_name_bn) || ''};
      const husband = (mem || []).find(z => /স্বামী|husband/i.test(relOf(z))), wife = (mem || []).find(z => /স্ত্রী|wife/i.test(relOf(z)));
      const ap = {bn: (appData && appData.name_bn) || '', en: (appData && appData.name_en) || ''};
      if (husband || !wife) return {mother: ap.bn, motherEn: ap.en, father: husband ? husband.name_bn || '' : '', fatherEn: husband ? husband.name_en || '' : ''};
      return {father: ap.bn, fatherEn: ap.en, mother: wife.name_bn || '', motherEn: wife.name_en || ''};
    };
    rows.forEach((r, i) => {
      const cellEl = r.cells[iId];
      if (!cellEl) return;
      const own = [...cellEl.childNodes].filter(n => !(n.nodeType === 1 && (n.classList.contains('dh-fev') || n.classList.contains('dh-fkind')))).map(n => n.textContent).join('');
      const id = digits(own).replace(/\D/g, '');
      if (!id) return;
      const x = mem && (mem.find(z => digits(z.verification_number || '').replace(/\D/g, '') === id) || (mem.length === rows.length ? mem[i] : null));
      // Which kind of number: the site's own verification_type (1 = জাতীয় পরিচয়পত্র, as the preview labels it).
      // Old NIDs have 17 digits too, so the length alone cannot tell a birth registration from an NID.
      const kind = x && x.verification_type != null ? (String(x.verification_type) === '1' ? 'NID' : 'BRN')
        : (id.length === 10 || id.length === 13 ? 'NID' : null);
      let badge = cellEl.querySelector('.dh-fkind');
      if (!badge) { badge = document.createElement('span'); badge.className = 'dh-fkind'; cellEl.appendChild(badge); }
      const bt = kind === 'NID' ? 'এনআইডি' : kind === 'BRN' ? 'জন্মনিবন্ধন' : (mem ? 'ধরন অজানা' : '…');
      if (badge.textContent !== bt) { badge.textContent = bt; badge.dataset.k = kind || ''; }
      if (kind !== 'BRN' || id.length !== 17) { const old = cellEl.querySelector('.dh-fev'); if (old) old.remove(); return; }
      const dob = x ? Date.parse(x.dob) : NaN;
      let a = cellEl.querySelector('.dh-fev');
      if (!a) {
        a = document.createElement('a');
        a.className = 'dh-fev'; a.target = '_blank'; a.rel = 'noopener';
        a.addEventListener('click', e => { e.stopPropagation(); if (a.getAttribute('aria-disabled') === 'true') e.preventDefault(); });
        cellEl.appendChild(a);
      }
      if (isNaN(dob)) {
        const t2 = mem ? 'জন্ম তারিখ নেই' : 'তারিখ লোড হচ্ছে…';
        if (a.textContent !== t2) { a.textContent = t2; a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); a.title = 'everify-তে খুঁজতে জন্ম তারিখ লাগে'; }
        return;
      }
      const href = 'https://everify.bdris.gov.bd/#dhq=' + encodeURIComponent(JSON.stringify({items: [{brn: id, dob: ymd(dob), name: (x && x.name_bn) || '', en: (x && x.name_en) || '',
        rel: norm(r.cells[2] ? r.cells[2].textContent : ''), ...parentsOf(x)}], i: 0, app: previewId() || ''}));
      if (a.getAttribute('href') !== href) {
        a.href = href; a.removeAttribute('aria-disabled');
        a.textContent = 'everify ↗';
        a.title = 'everify-তে যাচাই — নম্বর ও জন্ম তারিখ (' + toBn(ymd(dob)) + ') বসানো থাকবে, ক্যাপচা আপনি দেবেন';
      }
      ready.push(href);
      queue.push({brn: id, dob: ymd(dob), name: (x && x.name_bn) || norm(r.cells[0] ? r.cells[0].textContent : ''), en: (x && x.name_en) || norm(r.cells[1] ? r.cells[1].textContent : ''),
        rel: norm(r.cells[2] ? r.cells[2].textContent : ''), ...parentsOf(x)});
    });
    // one button for every member at once, next to the section title
    const card = t.closest('.detail-card'), title = card && card.querySelector('.detail-card-title');
    if (!title) return;
    let all = title.querySelector('.dh-fev-all');
    if (!ready.length) { if (all) all.remove(); return; }
    if (!all) {
      all = document.createElement('button');
      all.type = 'button'; all.className = 'dh-fev-all';
      all.addEventListener('click', e => {
        e.stopPropagation();
        // one popup window; members come one after another there, only the captcha is typed
        // one everify tab: members one after another, only the captcha is typed; results compared with FC data
        everifyQueue(JSON.parse(all.dataset.queue || '[]'), previewId() || '');
      });
      title.appendChild(all);
    }
    const txt = ready.length > 1 ? `everify-তে পরপর যাচাই (${toBn(ready.length)} জন)` : 'everify-তে যাচাই';
    if (all.textContent !== txt) all.textContent = txt;
    const q = JSON.stringify(queue);
    if (all.dataset.queue !== q) all.dataset.queue = q;
  }
  setInterval(familyEverify, 1000);
})();
