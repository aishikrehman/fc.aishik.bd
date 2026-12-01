// খানা নিরীক্ষা page: receives PDFs (captured on fc.bhata.gov.bd, chosen, dropped, or fetched from a blob link),
// reads the whole PDF, runs every rule, and keeps the results in this browser (chrome.storage.local).
(() => {
  const R = self.KN_RULES, P = self.KN_PARSE, toBn = R.toBn;
  pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('lib/pdf.worker.min.js');
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const NA = P.NA;
  // patterns about HOW applications were entered (night-time submission, many in 20 minutes, answers like another
  // application, the same spending split everywhere, one user id with different names) — not mistakes in the
  // application's own data: shown on this page, but left out of the print, the row marks and the যাচাই comment
  const NOT_DATA = new Set(['KN-120', 'KN-127', 'KN-133', 'KN-060', 'KN-124']);
  let notes = {};   // 📝 notes written in the list's চেক column (kn_notes)
  let done = {}, tags = {};   // 🔒 permanent marks (kn_done) and 🏷 reasons (kn_tags) — the same ones as the list's চেক column
  let settings = {...R.DEFAULTS}, apps = {}, batchFlags = {}, selected = null, fresh = new Set();
  const store = chrome.storage.local;

  // ───────────── status line ─────────────
  let stT;
  const status = (t, err) => { const s = $('#status'); s.textContent = t; s.classList.toggle('err', !!err); clearTimeout(stT); if (t && !err) stT = setTimeout(() => { s.textContent = ''; }, 6000); };

  // ───────────── storage ─────────────
  async function load() {
    const d = await store.get(['kn_settings', 'kn_apps', 'kn_notes', 'kn_done', 'kn_tags']);
    notes = d.kn_notes || {}; done = d.kn_done || {}; tags = d.kn_tags || {};
    settings = {...R.DEFAULTS, ...(d.kn_settings || {})};
    // earlier versions saved "1, 3, 7" as allowed wards; now every ward is allowed and each তথ্যসংগ্রাহক has his/her own wards
    if (String(settings.allowedWards).replace(/\s/g, '') === '1,3,7') { settings.allowedWards = ''; store.set({kn_settings: settings}); }
    apps = d.kn_apps || {};
  }
  // more than one খানা নিরীক্ষা page can be open (the reader in the background + the tab you look at): every save is
  // stamped with this page's id, and a save from another page replaces what this page holds, so none undoes another
  const ME = Math.random().toString(36).slice(2, 10);
  let rev = 0;
  const saveApps = () => store.set({kn_apps: apps, kn_apps_rev: ME + ':' + (++rev)});
  // a page only for looking (the খানা নিরীক্ষা tab): the background reader does the checking
  const VIEWER = !!window.__dhViewer;

  // ───────────── processing ─────────────
  const b64ToBytes = b64 => { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  async function processBytes(bytes, meta) {
    let app;
    try { app = await P.parsePdf(pdfjsLib, bytes, nextWorker()); }
    catch (e) { status(`পিডিএফ পড়া যায়নি${meta.name ? ' (' + meta.name + ')' : ''}: ${e.message || e}`, true); return null; }
    if (!app.id && !app.members.length) { status(`এটি ফ্যামিলি কার্ড আবেদনপত্র মনে হচ্ছে না${meta.name ? ' (' + meta.name + ')' : ''}.`, true); return null; }
    const id = app.id || ('file-' + Date.now());
    const prev = apps[id];
    apps[id] = {app, flags: R.check(app, settings), at: Date.now(), src: meta.src || 'file', name: meta.name || '', page: meta.page || '',
      checks: ((prev && prev.checks) || (prev ? 1 : 0)) + 1, firstAt: (prev && (prev.firstAt || prev.at)) || Date.now()};
    fresh.add(id);
    const ph = app.photos || {};
    saveThumb(id, ph.photo); saveThumb(id, ph.sign, 'kn_sg_', 40); saveThumb(id, ph.house, 'kn_hs_', 64);
    return id;
  }
  // the application's own data (JSON from the site) instead of a PDF: same structure, same rules, no reading time
  let lookups = null;
  async function processJson(item) {
    let json;
    try { json = JSON.parse(item.text); } catch (e) { status('আবেদনের তথ্য পড়া যায়নি (JSON)।', true); return null; }
    if (!lookups) lookups = (await store.get('kn_lookups')).kn_lookups || {};
    const app = self.KN_JSON.toApp(json, lookups.map || {}, item.base);
    if (!app || !app.id) { status('এটি ফ্যামিলি কার্ড আবেদনের তথ্য মনে হচ্ছে না।', true); return null; }
    const id = app.id, prev = apps[id];
    apps[id] = {app, flags: R.check(app, settings), at: Date.now(), src: 'json', name: '', page: item.page || '',
      checks: ((prev && prev.checks) || (prev ? 1 : 0)) + 1, firstAt: (prev && (prev.firstAt || prev.at)) || Date.now()};
    fresh.add(id);
    const ph = app.photos || {};
    saveThumb(id, ph.photo); saveThumb(id, ph.sign, 'kn_sg_', 40); saveThumb(id, ph.house, 'kn_hs_', 64);
    return id;
  }
  // ── comparison (see content.js): one application read from its PDF and from the site's data, field by field ──
  const BNd = '০১২৩৪৫৬৭৮৯';
  const cmpNorm = v => String(v ?? '').replace(/[০-৯]/g, d => BNd.indexOf(d)).replace(/\s+/g, ' ').trim();
  const PERSONAL = /name|father|mother|nid|idNo|mobile|accNo|accName|address|email|userId|nameBn|nameEn/i;
  const mask = s => s.replace(/[A-Za-z]/g, 'a').replace(/\d/g, '9').replace(/[\u0980-\u09FF]/g, 'ক');
  function flatApp(a) {
    const o = {}, put = (k, v) => { o[k] = v && typeof v === 'object' && 'y' in v ? (v.valid ? `${v.y}-${v.m + 1}-${v.d}` : 'invalid') : cmpNorm(v); };
    put('id', a.id);
    put('appDate', a.appDate ? new Date(a.appDate).toISOString().slice(0, 16) : '');
    Object.entries(a.program || {}).forEach(([k, v]) => put('program.' + k, v));
    Object.entries(a.applicant || {}).forEach(([k, v]) => put('applicant.' + k, v));
    ['perm', 'coll', 'bank', 'extra', 'entry'].forEach(s => Object.entries(a[s] || {}).forEach(([k, v]) => put(s + '.' + k, v)));
    Object.entries(a.pmt || {}).forEach(([k, v]) => { if (k !== 'assetsText') put('pmt.' + k, Array.isArray(v) ? [...v].sort().join(', ') : v); });
    put('money.total', a.money && a.money.total);
    put('money.rows', ((a.money && a.money.rows) || []).map(r => cmpNorm(r.what) + ':' + r.amt).sort().join(' | '));
    put('members.count', (a.members || []).length);
    (a.members || []).forEach((m, i) => Object.entries(m).forEach(([k, v]) => { if (k !== 'raw' && k !== 'title') put(`m${i + 1}.${k}`, v); }));
    put('photos', ['photo', 'sign', 'house'].filter(k => a.photos && a.photos[k]).join(','));
    return o;
  }
  async function compareSlot(slot) {
    const item = (await store.get(slot))[slot];
    if (!item) return;
    const k = slot.slice('kn_cmp_'.length), out = {};
    try {
      const pdf = await P.parsePdf(pdfjsLib, b64ToBytes(item.b64), nextWorker());
      if (!lookups) lookups = (await store.get('kn_lookups')).kn_lookups || {};
      const js = self.KN_JSON.toApp(JSON.parse(item.text), lookups.map || {}, item.base);
      const A = flatApp(pdf), B = flatApp(js), diff = [];
      let same = 0;
      [...new Set([...Object.keys(A), ...Object.keys(B)])].forEach(p => {
        const x = A[p] ?? '(none)', y = B[p] ?? '(none)';
        // the same thing written two ways: 'প্রযোজ্য নয়' = blank; dates are compared as dates (the dob field), not as text
        if (x === y || (NA(x) && NA(y)) || /dobText$/.test(p)) { same++; return; }
        const priv = PERSONAL.test(p);
        diff.push({path: p, pdf: priv ? mask(x) : x, json: priv ? mask(y) : y});
      });
      Object.assign(out, {same, diff, flagsPdf: R.check(pdf, settings).map(f => f.code).sort().join(' '), flagsJson: R.check(js, settings).map(f => f.code).sort().join(' ')});
    } catch (e) { out.error = String(e && e.message || e); }
    await store.remove(slot);
    await store.set({['kn_cmpres_' + k]: out});
  }
  const processItem = item => item.text ? processJson(item) : processBytes(b64ToBytes(item.b64), item);
  let busy = false;
  // the applicant's photo as a small thumbnail ("kn_ph_<id>", ~3 KB) — the list page's print shows it
  function saveThumb(id, src, prefix = 'kn_ph_', height = 96) {
    if (!id || !src) return Promise.resolve();
    return new Promise(async res => {
      // a picture on the site's server: fetched as a file first, so it can be drawn small and kept
      let tmp = null;
      if (/^https?:/.test(src)) {
        try { const r = await fetch(src); if (!r.ok) return res(); tmp = src = URL.createObjectURL(await r.blob()); } catch (e) { return res(); }
      }
      const done = () => { if (tmp) URL.revokeObjectURL(tmp); res(); };
      const im = new Image();
      im.onload = () => {
        try {
          const h = height, w = Math.round(im.width * h / im.height), c = document.createElement('canvas');
          c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h);
          store.set({[prefix + id]: c.toDataURL('image/jpeg', 0.7)}).then(done, done);
        } catch (e) { done(); }
      };
      im.onerror = () => done();
      im.src = src;
    });
  }
  // PDFs waiting to be read: each in its own storage slot "kn_in_<key>" (older versions used one list, kn_inbox)
  const pendingIn = new Set();
  async function scanSlots() {
    try {
      const all = await store.get(null);
      Object.keys(all).filter(k => k.startsWith('kn_in_')).forEach(k => pendingIn.add(k));
      Object.keys(all).filter(k => k.startsWith('kn_cmp_')).forEach(k => compareSlot(k));
      // a small photo for every checked application that does not have one yet (for the list page's print)
      for (const [id, x] of Object.entries(apps)) {
        const ph = (x.app && x.app.photos) || {};
        if (!all['kn_ph_' + id] && ph.photo) await saveThumb(id, ph.photo);
        if (!all['kn_sg_' + id] && ph.sign) await saveThumb(id, ph.sign, 'kn_sg_', 40);
        if (!all['kn_hs_' + id] && ph.house) await saveThumb(id, ph.house, 'kn_hs_', 64);
      }
    } catch (e) { /* ignore */ }
  }
  // speed: up to 4 PDFs are read at the same time; the screen (and the list's marks) refresh at most every 0.3 s,
  // and the full results are written to storage at most once a second
  let saveT, renderT;
  const saveAppsSoon = () => { clearTimeout(saveT); saveT = setTimeout(saveApps, 900); };
  window.addEventListener('pagehide', () => { if (saveT) { clearTimeout(saveT); saveApps(); } });   // closing the page: save at once
  const renderSoon = () => { if (!renderT) renderT = setTimeout(() => { renderT = null; render(); }, 300); };
  let readers = 0;
  // every processor core reads PDFs (one core is left for the browser itself); more at once would only queue
  const CORES = Math.max(2, Math.min(16, (navigator.hardwareConcurrency || 4) - 1));
  const READERS = CORES * 2;
  const workers = [];
  let wNext = 0;
  function nextWorker() {
    try { if (workers.length < CORES) workers.push(new pdfjsLib.PDFWorker({name: 'kn-' + workers.length})); } catch (e) { return null; }
    return workers[wNext++ % workers.length];
  }
  async function processInbox() {
    if (busy) return;
    busy = true;                                         // older versions: one shared list (kn_inbox) — read those one by one first
    try {
      for (;;) {
        const {kn_inbox: box = []} = await store.get('kn_inbox');
        if (!box.length) break;
        const item = box[0];
        const id = await processItem(item);
        const {kn_inbox: now = []} = await store.get('kn_inbox'); await store.set({kn_inbox: now.filter(x => x.key !== item.key)});
        if (id) { selected = id; saveAppsSoon(); }
        renderSoon();
      }
    } finally { busy = false; }
    while (readers < READERS && pendingIn.size) { readers++; reader().finally(() => { readers--; }); }
  }
  async function reader() {
    while (pendingIn.size) {
      const slot = pendingIn.values().next().value; pendingIn.delete(slot);
      const item = (await store.get(slot))[slot];
      if (!item) continue;
      status(`${item.text ? 'আবেদনের তথ্য' : 'পিডিএফ'} পড়া হচ্ছে…${pendingIn.size ? ` (আরও ${toBn(pendingIn.size)}টি অপেক্ষায়)` : ''}`);
      const id = await processItem(item);
      await store.remove(slot);
      if (id) { selected = id; saveAppsSoon(); status(`✔ আবেদন ${toBn(id)} যাচাই হয়েছে।`); }
      renderSoon();                                        // marks on the list update right after
    }
  }
  async function addFiles(files) {
    let last = null, n = 0;
    for (const f of files) {
      if (!/pdf$/i.test(f.name) && f.type !== 'application/pdf') continue;
      status(`পড়া হচ্ছে: ${f.name}`);
      const id = await processBytes(new Uint8Array(await f.arrayBuffer()), {src: 'file', name: f.name});
      if (id) { last = id; n++; }
    }
    if (last) { selected = last; await saveApps(); status(`✔ ${toBn(n)}টি আবেদন যাচাই হয়েছে।`); }
    render();
  }
  function recheckAll() {
    Object.values(apps).forEach(x => { x.flags = R.check(x.app, settings); });
    saveApps();
  }

  // ───────────── helpers for display ─────────────
  const allFlags = id => [...(apps[id]?.flags || []), ...(batchFlags[id] || [])];
  const level = F => { const top = Math.max(-1, ...F.filter(f => f.w > 0).map(f => f.w)); return top < 0 ? 0 : top; };
  const scoreHtml = F => `<span class="score l${level(F)}" title="ঝুঁকি-স্কোর (ওজনের যোগফল)">${toBn(R.score(F))}</span>`;
  const countChips = F => { const c = R.counts(F); return Object.keys(R.SEV).filter(k => c[k]).map(k => `<span class="chip sev-${k}">${k} ${toBn(c[k])}</span>`).join(' '); };
  const fmtTime = t => t ? new Date(t).toLocaleString('bn-BD', {day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'}) : '—';
  const isBrnMember = m => m.idNo && (R.isBrnType(m.idType) || (m.idNo.length === 17 && m.age != null && m.age < 18));
  const evUrls = a => a.members.filter(m => m.rel !== 'নিজ' && isBrnMember(m)).map(m => `https://everify.bdris.gov.bd/#dh=${encodeURIComponent(m.idNo + ',' + (m.dob && m.dob.valid ? R.isoDob(m.dob) : ''))}`);
  // a child's birth registration names the applicant and the spouse as parents: applicant woman → mother = applicant,
  // father = husband (none in the list → not compared); applicant man → the other way round. Anyone else: own parents.
  const CHILD = /ছেলে|মেয়ে|পুত্র|কন্যা|সন্তান|son|daughter/i;
  function evItem(a, m) {
    let father = m.fatherBn || '', fatherEn = '', mother = m.motherBn || '', motherEn = '';
    if (CHILD.test(m.rel || '')) {
      const ap = a.applicant || {}, mem = a.members || [];
      const husband = mem.find(x => /স্বামী|husband/i.test(x.rel || '')), wife = mem.find(x => /স্ত্রী|wife/i.test(x.rel || ''));
      const male = /পুরুষ|male/i.test(ap.gender || '') && !/মহিলা|নারী|female/i.test(ap.gender || '');
      if (husband || (!wife && !male)) { mother = ap.nameBn || ''; motherEn = ap.nameEn || ''; father = husband ? husband.nameBn || '' : ''; fatherEn = husband ? husband.nameEn || '' : ''; }
      else { father = ap.nameBn || ''; fatherEn = ap.nameEn || ''; mother = wife ? wife.nameBn || '' : ''; motherEn = wife ? wife.nameEn || '' : ''; }
    }
    return {brn: m.idNo, dob: m.dob && m.dob.valid ? R.isoDob(m.dob) : '', name: m.nameBn, en: m.nameEn, rel: m.rel, father, fatherEn, mother, motherEn};
  }
  const everify = m => {
    const brn = m.idNo && (R.isBrnType(m.idType) || (m.idNo.length === 17 && m.age != null && m.age < 18));
    if (!brn) return '';
    const dob = m.dob && m.dob.valid ? R.isoDob(m.dob) : '';
    return `<a class="btn small ev" target="_blank" rel="noopener" href="https://everify.bdris.gov.bd/#dhq=${encodeURIComponent(JSON.stringify({items: [{...evItem(apps[selected] ? apps[selected].app : {members: []}, m), dob}], i: 0, app: selected || ''}))}" title="everify-তে জন্ম নিবন্ধন যাচাই — নম্বর ও জন্ম তারিখ বসানো থাকবে, ক্যাপচা আপনি লিখবেন">✔ everify</a>`;
  };

  // ───────────── list ─────────────
  function visibleIds() {
    const q = $('#q').value.trim().toLowerCase(), fs = $('#f-sev').value, so = $('#f-sort').value;
    let ids = Object.keys(apps);
    if (q) ids = ids.filter(id => {
      const a = apps[id].app;
      const hay = [id, toBn(id), a.applicant.nameBn, a.applicant.nameEn, a.applicant.mobile, toBn(a.applicant.mobile || ''), a.perm?.address, a.perm?.village, ...a.members.map(m => m.nameBn + ' ' + m.nameEn + ' ' + m.idNo)].join(' ').toLowerCase();
      return hay.includes(q);
    });
    if (fs === 'গুরুতর') ids = ids.filter(id => allFlags(id).some(f => f.w >= 4));
    else if (fs === 'উচ্চ') ids = ids.filter(id => allFlags(id).some(f => f.w >= 3));
    else if (fs === 'clean') ids = ids.filter(id => !allFlags(id).some(f => f.w > 0));
    const by = {new: (a, b) => apps[b].at - apps[a].at, score: (a, b) => R.score(allFlags(b)) - R.score(allFlags(a)),
      ward: (a, b) => (apps[a].app.perm?.ward ?? 99) - (apps[b].app.perm?.ward ?? 99) || apps[b].at - apps[a].at};
    return ids.sort(by[so]);
  }
  function renderList() {
    const ids = visibleIds();
    $('#n-apps').textContent = toBn(Object.keys(apps).length);
    const ol = $('#items');
    if (!ids.length) { ol.innerHTML = `<li class="empty" aria-disabled="true">${Object.keys(apps).length ? 'এই ছাঁকনিতে কিছু নেই।' : 'এখনো কোনো আবেদন নেই।'}</li>`; return; }
    ol.innerHTML = ids.map(id => {
      const x = apps[id], a = x.app, F = allFlags(id);
      return `<li data-id="${esc(id)}" aria-selected="${id === selected}" tabindex="0">
        <span class="nm">${fresh.has(id) ? '<span class="new">● </span>' : ''}${esc(a.applicant.nameBn || a.applicant.nameEn || '—')}</span>${scoreHtml(F)}
        <span class="sub"><span>${toBn(id)}</span>${a.perm?.ward != null ? `<span>ওয়ার্ড ${toBn(a.perm.ward)}</span>` : ''}${a.perm?.village ? `<span>${esc(a.perm.village)}</span>` : ''}${countChips(F)}</span>
      </li>`;
    }).join('');
  }

  // ───────────── detail ─────────────
  function intro() {
    return `<div class="card"><h2>কীভাবে কাজ করে</h2>
      <ol>
        <li>fc.bhata.gov.bd-তে কোনো আবেদনের <b>পিডিএফ</b> খুলুন (ব্রাউজারে <code>blob:</code> লিংক হিসেবে খোলে) — হেল্পার সেটি ডাউনলোড ছাড়াই ধরে এখানে পাঠাবে।</li>
        <li>তালিকার পাতায় <b>🧾 চেক</b> চাপলেও একই কাজ হয়: প্রিভিউ খুলে পিডিএফ বের করে এখানে আনে, তারপর সেই ট্যাব বন্ধ করে।</li>
        <li>ডাউনলোড করা পিডিএফও <b>📂 পিডিএফ যোগ</b> দিয়ে বা এই পাতায় টেনে এনে দেওয়া যায় — একসাথে অনেকগুলো।</li>
        <li>উপরে <code>blob:https://fc.bhata.gov.bd/…</code> লিংক বসিয়েও যাচাই করা যায় (যে ট্যাবে পিডিএফটি তৈরি হয়েছে, সেটা খোলা থাকতে হবে)।</li>
      </ol>
      <p class="muted">পুরো পিডিএফ (সব পাতা) একবারে পড়া হয়: ব্যক্তিগত তথ্য, দুই ঠিকানা, ব্যাংক, পিএমটি, প্রত্যেক সদস্য, অর্থ ব্যবহার ও এন্ট্রি ব্যবহারকারী। তারপর রুল-শিটের নিয়ম আর আপনার শর্ত (মোট ব্যয়, ওয়ার্ড, পোস্ট কোড, গ্রাম-ওয়ার্ড) চালানো হয়।</p></div>`;
  }
  // ───────────── one application: problems first, then EVERY field of the form, in the form's own order ─────────────
  // mobile numbers are always shown in English digits; other numbers in Bangla
  const isMobileKey = k => /মোবাইল|ফোন|mobile|phone/i.test(k);
  const val = (k, v) => isMobileKey(k) ? P.digits(v || '—') : toBn(v || '—');
  const kv = bag => {
    const e = Object.entries(bag || {}).filter(([k]) => k);
    return e.length ? `<dl class="kv">${e.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(val(k, v))}</dd></div>`).join('')}</dl>` : '<p class="muted">—</p>';
  };
  const photoFig = (src, label) => `<figure>${src ? `<img src="${src}" alt="${esc(label)}">` : '<div class="nophoto">ছবি নেই</div>'}<figcaption>${esc(label)}</figcaption></figure>`;
  // family tree by generation, the applicant in the middle row
  const GEN = [
    [/^(দাদা|দাদি|দাদী|নানা|নানি|নানী)$/, 0], [/^(পিতা|বাবা|মাতা|মা|শ্বশুর|শাশুড়ি|শাশুড়ী)$/, 1],
    [/^(নিজ|স্বামী|স্ত্রী|ভাই|বোন|দেবর|ননদ|ভাসুর|জা)$/, 2],
    [/^(পুত্র|কন্যা|ছেলে|মেয়ে|পুত্রবধূ|বউমা|জামাই|জামাতা|ভাতিজা|ভাতিজি|ভাগ্নে|ভাগ্নি)$/, 3], [/^(নাতি|নাতনি|নাতনী)$/, 4],
  ];
  const GEN_NAME = ['দাদা-দাদি / নানা-নানি', 'বাবা-মা / শ্বশুর-শাশুড়ি', 'আবেদনকারী ও স্বামী/স্ত্রী', 'ছেলে-মেয়ে', 'নাতি-নাতনি'];
  const sexClass = g => /পুরুষ/.test(g || '') ? 'm' : /নারী|মহিলা/.test(g || '') ? 'f' : '';
  function treeHtml(members) {
    const rows = [[], [], [], [], []], other = [];
    members.forEach(m => { const g = GEN.find(([re]) => re.test(m.rel)); (g ? rows[g[1]] : other).push(m); });
    // each card also carries the person's ID, and — for a birth registration — the everify button (one place to check them)
    const person = m => `<div class="p ${m.rel === 'নিজ' ? 'me' : ''} ${sexClass(m.gender)}"><b>${esc(m.nameBn || m.nameEn)}</b>
      <span>${esc(m.rel === 'নিজ' ? 'আবেদনকারী' : m.rel)}${m.age != null ? ' · ' + toBn(m.age) + ' বছর' : ''}</span>
      <span>${esc([m.gender, m.marital].filter(v => v && !NA(v)).join(' · '))}</span>
      ${m.idNo ? `<span class="pid">${isBrnMember(m) ? 'জন্ম নিবন্ধন' : 'এনআইডি'} ${toBn(m.idNo)}</span>` : ''}
      ${m.rel !== 'নিজ' ? everify(m) : ''}</div>`;
    const html = rows.map((r, i) => r.length ? `<div class="gen"><div class="genname">${GEN_NAME[i]}</div><div class="genrow">${r.map(person).join('')}</div></div>` : '')
      .filter(Boolean).join('<div class="link"></div>') + (other.length ? `<div class="gen other"><div class="genname">অন্যান্য</div><div class="genrow">${other.map(person).join('')}</div></div>` : '');
    return html ? `<div class="tree">${html}</div><p class="muted small">নীল = পুরুষ, গোলাপি = নারী; মোটা দাগ = আবেদনকারী।</p>` : '';
  }
  function addrTable(a) {
    const P = a.sections.perm || {}, C = a.sections.coll || {};
    const keys = [...new Set([...Object.keys(P), ...Object.keys(C)])];
    if (!keys.length) return '<p class="muted">—</p>';
    return `<div class="tbl-wrap"><table class="addr"><thead><tr><th></th><th>স্থায়ী ঠিকানা</th><th>তথ্য সংগ্রহের ঠিকানা</th></tr></thead><tbody>
      ${keys.map(k => `<tr${P[k] !== C[k] ? ' class="diff"' : ''}><th>${esc(k)}</th><td>${esc(toBn(P[k] || '—'))}</td><td>${esc(toBn(C[k] || '—'))}</td></tr>`).join('')}
      ${a.perm && a.perm.village ? `<tr><th>গ্রাম (তালিকা অনুযায়ী)</th><td>${esc(a.perm.village)}</td><td>${esc((a.coll && a.coll.village) || '—')}</td></tr>` : ''}
    </tbody></table></div>`;
  }
  function memberBlocks(a) {
    return a.members.map(m => `<div class="member ${sexClass(m.gender)}">
      <div class="mhead"><span class="no">${toBn(m.no ?? '')}</span><div><b>${esc(m.nameBn)}</b> <span class="muted">${esc(m.nameEn)}</span>
        <div class="muted small">${esc(m.rel === 'নিজ' ? 'আবেদনকারী (নিজ)' : m.rel)}${m.age != null ? ` · ${toBn(m.age)} বছর` : ''}</div></div>${everify(m)}</div>
      ${kv(Object.fromEntries(Object.entries(m.raw || {}).filter(([k]) => !/^নাম \((বাংলা|ইংরেজি)\)$/.test(k))))}
    </div>`).join('');
  }
  function renderDetail() {
    const box = $('#detail');
    if (!selected || !apps[selected]) { box.innerHTML = intro(); return; }
    const x = apps[selected], a = x.app, ap = a.applicant, F = allFlags(selected), S = a.sections || {}, ph = a.photos || {};
    const cats = [];
    F.forEach(f => { let c = cats.find(c => c.name === f.cat); if (!c) cats.push(c = {name: f.cat, list: []}); c.list.push(f); });
    const ad = a.perm || {};
    const known = ['top', 'program', 'personal', 'perm', 'coll', 'bank', 'pmt', 'extra', 'entry', 'photos'];
    const otherSecs = Object.keys(S).filter(k => !known.includes(k));
    box.innerHTML = `
      <div class="card">
        <div class="top-split"><div class="ts-info">
        <div class="head">
          <div>
            <h2>${esc(ap.nameBn || '—')} <span class="muted">${esc(ap.nameEn || '')}</span></h2>
            <div class="meta"><span>আবেদন আইডি <b>${toBn(a.id)}</b></span><span>আবেদন ${esc(a.appDateText || '—')}</span><span>যাচাই ${fmtTime(x.at)}</span>${x.name ? `<span>ফাইল: ${esc(x.name)}</span>` : ''}</div>
          </div>
          <div class="big">${scoreHtml(F)}<div class="counts">${countChips(F) || '<span class="chip" style="background:var(--okbg);color:var(--ok)">কোনো ফ্ল্যাগ নেই</span>'}</div></div>
        </div>
        ${notes[a.id] ? `<div class="note"><b>📝 নোট</b> ${esc(notes[a.id].text)} <span class="muted small">· ${fmtTime(notes[a.id].at)}</span></div>` : ''}
        <div class="photos">${photoFig(ph.photo, 'আবেদনকারীর ছবি')}${photoFig(ph.sign, 'আবেদনকারীর স্বাক্ষর')}${photoFig(ph.house, 'বাসার ছবি')}</div>
        ${!a.photos ? '<p class="muted small">এই আবেদনটি আগের সংস্করণে যাচাই হয়েছিল — ছবি দেখতে পিডিএফটি আবার যাচাই করুন।</p>' : ''}
        <div class="facts">
          <div class="fact"><b>গ্রাম/ঠিকানা</b>${esc(ad.address || '—')}${ad.village ? ` (${esc(ad.village)})` : ''}</div>
          <div class="fact"><b>ওয়ার্ড · ইউনিয়ন</b>${ad.ward != null ? toBn(ad.ward) : '—'} · ${esc(ad.union || '—')}</div>
          <div class="fact"><b>সদস্য</b>${toBn(a.members.length)} জন</div>
          <div class="fact"><b>মোবাইল</b>${esc(ap.mobile || '—')}</div>
          <div class="fact"><b>মোট ব্যয়</b>${a.money.total != null ? toBn(a.money.total) + ' টাকা' : '—'}</div>
          <div class="fact"><b>এন্ট্রি</b>${esc(a.entry.name || '—')}</div>
        </div>
        </div>
        <div class="ts-decide">${decideHtml(a)}</div></div>
        <div class="actions">
          <button class="btn" id="act-copy" type="button">📋 মন্তব্য কপি</button>
          <button class="btn" id="act-form" type="button" title="খানায় গিয়ে মিলিয়ে নেওয়ার A4 ফর্ম: সদস্য-তালিকা, প্রতিটি অসঙ্গতির পাশে যাচাইয়ের ফল, মন্তব্য ও স্বাক্ষর">🖨 সরেজমিন যাচাই-ফর্ম</button>
          <button class="btn" id="act-print" type="button">🖨 এই পাতা প্রিন্ট</button>
          <button class="btn danger" id="act-del" type="button">মুছুন</button>
        </div>
      </div>
      <div class="two-col">
      <div class="card"><div class="card-h"><h2>পারিবারিক গাছ <span class="pill">${toBn(a.members.length)} জন</span></h2>
          ${evUrls(a).length ? `<button class="btn primary small" id="act-ev" type="button" title="সব জন্ম নিবন্ধন everify-তে একই ট্যাবে পরপর — নম্বর ও জন্ম তারিখ বসানো থাকবে, ক্যাপচা আপনি দেবেন; ফল এলে নাম, জন্ম তারিখ, পিতা-মাতার নাম মিলিয়ে দেখাবে">🔎 সব জন্ম নিবন্ধন যাচাই (${toBn(evUrls(a).length)})</button>` : ''}</div>
        ${treeHtml(a.members) || '<p class="muted">—</p>'}
      </div>
      <div class="card"><h2>অসঙ্গতি ও করণীয়</h2>
        ${F.length ? `<div class="flags">${cats.map(c => `<div class="cat"><h3>${esc(c.name)}</h3>${c.list.map(f => `
          <div class="flag"><div><span class="chip sev-${f.sev}">${f.sev}</span><span class="code">${f.code}</span></div>
          <div><div>${esc(f.msg)}${f.batch ? '<span class="tag">ব্যাচ</span>' : ''}${f.pairs ? `<div class="cmp-list">${f.pairs.filter(p => apps[p.id]).map(p => `<button type="button" class="cmp-b sm" data-cmp="${esc(p.id)}" title="পাশাপাশি মিলিয়ে দেখুন — নতুন ট্যাবে">⚖ ${toBn(p.id)} · ${toBn(p.pct)}%</button>`).join('')}</div>` : ''}${!f.pairs && (f.with || []).some(w => apps[w]) ? `<button type="button" class="cmp-b" data-cmp="${esc(f.with.filter(w => apps[w]).join(','))}" title="এই আবেদন আর মিলে যাওয়া আবেদন পাশাপাশি — নতুন ট্যাবে">⚖ মিলিয়ে দেখুন</button>` : ''}${f.field ? '<span class="tag">সরেজমিন</span>' : ''}</div>${f.fix ? `<div class="fix">${esc(f.fix)}</div>` : ''}</div></div>`).join('')}</div>`).join('')}</div>`
          : '<p class="clean">✔ কোনো অসঙ্গতি পাওয়া যায়নি।</p>'}
      </div>
      </div>
      <div class="card"><h2>আবেদন ও কার্যক্রম</h2>${kv({...(S.top || {}), ...(S.program || {}), 'পিডিএফ প্রস্তুতির সময়': (a.prepText || '').replace(/^.*?:\s*/, '')})}</div>
      <div class="card"><h2>ব্যক্তিগত তথ্য</h2>${kv(S.personal)}</div>
      <div class="card"><h2>ঠিকানা</h2>${addrTable(a)}</div>
      <div class="card"><h2>ব্যাংক / এমএফএস তথ্য</h2>${kv(S.bank)}</div>
      <div class="card"><h2>পিএমটি তথ্য</h2>${kv(S.pmt)}</div>
      <div class="card"><h2>অতিরিক্ত ভাতার তথ্য</h2>${kv(S.extra)}</div>
      <div class="card"><h2>পরিবারের সদস্য — প্রত্যেকের সব তথ্য <span class="pill">${toBn(a.members.length)}</span></h2>
        <div class="members">${memberBlocks(a)}</div>
      </div>
      <div class="card"><h2>অর্থ ব্যবহার</h2><div class="tbl-wrap"><table><thead><tr><th>খাত</th><th>পরিমাণ (টাকা)</th><th>অন্যান্য বিবরণ</th></tr></thead>
        <tbody>${a.money.rows.map(r => `<tr><td>${esc(r.what)}</td><td class="num">${toBn(r.amt)}</td><td>${esc(r.other)}</td></tr>`).join('')}
        <tr><th>মোট</th><th class="num">${a.money.total != null ? toBn(a.money.total) : '—'}</th><th></th></tr></tbody></table></div></div>
      <div class="card"><h2>এন্ট্রি ব্যবহারকারীর তথ্য</h2>${kv(S.entry)}</div>
      ${otherSecs.map(k => `<div class="card"><h2>${esc(SECTION_NAMES[k] || k)}</h2>${kv(S[k])}</div>`).join('')}
      ${a.warnings.length ? `<p class="muted small">পড়ার সময় নোট: ${a.warnings.map(esc).join(' · ')}</p>` : ''}`;
    bindDecide(a);
    $('#act-copy').onclick = () => { navigator.clipboard.writeText(commentText(selected)).then(() => status('মন্তব্য কপি হয়েছে।')); };
    // every birth registration in ONE everify tab, one after another; each result compared with the FC data
    // (name, date of birth, father's and mother's names)
    if ($('#act-ev')) $('#act-ev').onclick = () => {
      const items = a.members.filter(m => m.rel !== 'নিজ' && isBrnMember(m)).map(m => evItem(a, m));
      const w = window.open('https://everify.bdris.gov.bd/#dhq=' + encodeURIComponent(JSON.stringify({items, i: 0, app: a.id, at: Date.now()})), 'dh-everify');
      if (w) try { w.focus(); } catch (e) { /* ignore */ }
    };
    $('#act-form').onclick = () => openFieldForm(selected);
    $('#act-print').onclick = () => window.print();
    $('#act-del').onclick = () => { if (!confirm(`আবেদন ${toBn(selected)} এই তালিকা থেকে মুছবেন?`)) return; delete apps[selected]; selected = null; saveApps(); render(); };
  }
  // ───────────── A4 field-verification form (opens in a new tab; print from there) ─────────────
  function openFieldForm(id) {
    const x = apps[id]; if (!x) return;
    const a = x.app, ap = a.applicant, ph = a.photos || {}, P = allFlags(id).filter(f => f.w > 0);
    const area = [a.perm && (a.perm.village || a.perm.address), a.perm && a.perm.ward != null ? 'ওয়ার্ড ' + toBn(a.perm.ward) : '', a.perm && a.perm.union, a.perm && a.perm.upazila, a.perm && a.perm.district].filter(Boolean).join(', ');
    const img = (s, l) => `<figure>${s ? `<img src="${s}" alt="${esc(l)}">` : '<div class="nophoto">ছবি নেই</div>'}<figcaption>${esc(l)}</figcaption></figure>`;
    const today = new Date();
    const html = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>${esc(ap.nameBn || 'খানা')} — সরেজমিন যাচাই-ফর্ম</title><style>
@font-face{font-family:"F Purno";src:local("Purno Regular"),local("Purno"),local("BCC Purno Regular");size-adjust:130%;unicode-range:U+0980-09FF}
@font-face{font-family:"F Purno";src:local("Purno Bold"),local("BCC Purno Bold");font-weight:700;size-adjust:130%;unicode-range:U+0980-09FF}
*{box-sizing:border-box}body{margin:0;background:#eef1f5;color:#1f2430;font:15px/1.55 Arial,"F Purno","Nirmala UI",sans-serif}
.bar{position:sticky;top:0;display:flex;gap:12px;align-items:center;padding:10px 20px;background:#0f2f57;color:#fff}
.bar button{font:inherit;font-weight:700;padding:6px 16px;border-radius:8px;border:0;background:#fff;color:#0f2f57;cursor:pointer}
.page{max-width:820px;margin:18px auto;background:#fff;border-radius:6px;box-shadow:0 1px 3px rgba(0,0,0,.08);padding:28px 32px}
h1{font-size:21px;margin:0}h2{font-size:16px;color:#1d4f8f;margin:20px 0 8px;padding-bottom:4px;border-bottom:2px solid #dbe4f0}
.top{display:grid;grid-template-columns:1fr auto;gap:18px;align-items:start;border-bottom:1px solid #e3e6eb;padding-bottom:12px}.sub{color:#6b7280;font-size:13px}
.ph{display:flex;gap:8px}.ph figure{margin:0;text-align:center}.ph img,.nophoto{display:block;height:92px;max-width:160px;object-fit:cover;border:1px solid #e3e6eb;border-radius:4px}
.nophoto{width:86px;display:flex;align-items:center;justify-content:center;color:#6b7280;font-size:12px;background:#f7f8fa}.ph figcaption{font-size:11.5px;color:#6b7280}
.info{display:grid;grid-template-columns:110px 1fr 110px 1fr;gap:4px 12px;margin-top:12px;font-size:14px}.info dt{color:#6b7280}.info dd{margin:0}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{border:1px solid #cfd6e0;padding:6px 8px;vertical-align:top;text-align:left}th{background:#eaf0f8}
td.c{text-align:center;width:70px}.en{font-size:12px;color:#6b7280}td.res{width:175px}td.res label{display:block;font-size:13px}td p{margin:2px 0}
.sev{display:inline-block;font-size:11px;font-weight:700;padding:0 6px;border-radius:4px}.s4,.s3{background:#fde2e1;color:#b42318}.s2{background:#fef3c7;color:#92400e}.s1{background:#e0ecff;color:#1d5fc4}
.lines div{border-bottom:1px dashed #b8c0cc;height:28px}.sign{display:grid;grid-template-columns:repeat(4,1fr);gap:18px;margin-top:34px;text-align:center;font-size:13px}.sign div{border-top:1px solid #1f2430;padding-top:4px}
.note{margin-top:16px;font-size:12px;color:#6b7280}
@media print{body{background:#fff}.bar{display:none}.page{box-shadow:none;margin:0;max-width:none;padding:10mm 12mm}@page{size:A4;margin:0}}
</style></head><body><div class="bar"><b>সরেজমিন যাচাই-ফর্ম</b><button onclick="print()">প্রিন্ট করুন</button></div>
<div class="page"><div class="top"><div><h1>সরেজমিন যাচাই-ফর্ম</h1><div class="sub">সমাজসেবা অধিদপ্তর · ফ্যামিলি কার্ড আবেদন</div></div>
<div class="ph">${img(ph.photo, 'আবেদনকারী')}${img(ph.house, 'বাসা')}</div></div>
<dl class="info"><dt>আবেদনকারী</dt><dd>${esc(ap.nameBn)}<div class="en">${esc(ap.nameEn)}</div></dd><dt>আবেদন আইডি</dt><dd>${toBn(a.id)}</dd>
<dt>পিতা</dt><dd>${esc(ap.fatherBn)}</dd><dt>মোবাইল</dt><dd>${esc(ap.mobile || '')}</dd><dt>ঠিকানা</dt><dd style="grid-column:span 3">${esc(area)}</dd>
<dt>তথ্যসংগ্রাহক</dt><dd style="grid-column:span 3">${esc(a.entry.name || '')}</dd></dl>
<h2>সদস্য-তালিকা (খানায় মিলিয়ে নিন)</h2><table><thead><tr><th>#</th><th>নাম</th><th>সম্পর্ক</th><th>বয়স</th><th>মিলেছে</th></tr></thead><tbody>
${a.members.map((m, i) => `<tr><td>${toBn(i + 1)}</td><td>${esc(m.nameBn)}<div class="en">${esc(m.nameEn)}</div></td><td>${esc(m.rel)}</td><td>${m.age != null ? toBn(m.age) : ''}</td><td class="c">☐</td></tr>`).join('')}</tbody></table>
<h2>যা যাচাই করবেন</h2><table><thead><tr><th>#</th><th>অসঙ্গতি ও করণীয়</th><th>যাচাইয়ের ফল</th></tr></thead><tbody>
${P.length ? P.map((f, i) => `<tr><td>${toBn(i + 1)}</td><td><span class="sev s${f.w}">${f.sev}</span><p><b>✖</b> ${esc(f.msg)}</p>${f.fix ? `<p><b>✔</b> ${esc(f.fix)}</p>` : ''}</td>
<td class="res"><label>☐ সঠিক পাওয়া গেছে</label><label>☐ সংশোধন প্রয়োজন</label><label>☐ খানা পাওয়া যায়নি</label></td></tr>`).join('')
 : '<tr><td colspan="3" style="text-align:center;color:#6b7280">কোনো অসঙ্গতি নেই — সদস্য-তালিকা ও ছবি মিলিয়ে নিন।</td></tr>'}</tbody></table>
<h2>সার্বিক মন্তব্য</h2><div class="lines"><div></div><div></div><div></div></div>
<div class="sign"><div>যাচাইকারীর নাম</div><div>পদবি</div><div>তারিখ</div><div>স্বাক্ষর</div></div>
<p class="note">এটি তথ্য যাচাইয়ের ফর্ম, কারও বিরুদ্ধে ব্যবস্থার সুপারিশ নয়; প্রতিটি অসঙ্গতির নির্দোষ ব্যাখ্যাও থাকতে পারে — যা পাওয়া গেছে তা-ই লিখুন। তৈরি: ${toBn(today.getDate())}/${toBn(today.getMonth() + 1)}/${toBn(today.getFullYear())}</p>
</div></body></html>`;
    const url = URL.createObjectURL(new Blob([(window.__dhIconHtml ? window.__dhIconHtml(html) : html)], {type: 'text/html'}));
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  }
  const SECTION_NAMES = {top: 'আবেদন', program: 'কার্যক্রমের তথ্য', personal: 'ব্যক্তিগত তথ্য', perm: 'স্থায়ী ঠিকানা', coll: 'তথ্য সংগ্রহের ঠিকানা',
    bank: 'ব্যাংক / এমএফএস', pmt: 'পিএমটি তথ্য', extra: 'অতিরিক্ত ভাতার তথ্য', entry: 'এন্ট্রি ব্যবহারকারী', nominee: 'নমিনি'};
  // ───────── ⚖ মিলিয়ে দেখুন: this application and the ones it matches, side by side, in a new tab ─────────
  // equal values (what makes them match) are marked yellow, so the same person / number / household shows at a glance
  document.addEventListener('click', e => {
    const all = e.target.closest('[data-cmp-ids]');            // ব্যাচ ও ওয়ার্ড → পারস্পরিক মিল: the row's own applications
    if (all) { e.preventDefault(); openCompare(all.dataset.cmpIds.split(',').filter(Boolean)); return; }
    const b = e.target.closest('[data-cmp]');
    if (!b || !selected) return;
    e.preventDefault();
    openCompare([selected, ...b.dataset.cmp.split(',').filter(Boolean)]);
  });
  function compareHtml(ids) {
    const A = ids.map(id => apps[id] && apps[id].app).filter(Boolean);
    if (A.length < 2) return status('মিলে যাওয়া আবেদনটি এই ব্রাউজারে চেক করা নেই — আগে সেটি চেক করুন।', true);
    const en = s => String(s ?? '').replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
    const norm = v => en(v).replace(/\s+/g, ' ').trim().toLowerCase();
    const dob = d => d && d.valid ? toBn(`${String(d.d).padStart(2, '0')}-${String(d.m + 1).padStart(2, '0')}-${d.y}`) : '';
    const spouse = a => { const m = (a.members || []).find(x => /স্বামী|স্ত্রী/.test(x.rel || '')); return m ? m.nameBn || m.nameEn : ''; };
    const place = p => p ? [p.village, p.ward != null ? 'ওয়ার্ড ' + toBn(p.ward) : '', p.union].filter(Boolean).join(', ') : '';
    const rows = [
      ['আবেদনের তারিখ', a => a.appDateText || ''],
      ['নাম', a => a.applicant.nameBn, 1], ['নাম (ইংরেজি)', a => a.applicant.nameEn, 1],
      ['পিতা', a => a.applicant.fatherBn, 1], ['মাতা', a => a.applicant.motherBn, 1], ['স্বামী/স্ত্রী', spouse, 1],
      ['এনআইডি', a => a.applicant.nid, 1], ['জন্ম তারিখ', a => dob(a.applicant.dob), 1], ['মোবাইল', a => en(a.applicant.mobile), 1],
      ['স্থায়ী ঠিকানা', a => place(a.perm) + (a.perm && a.perm.address ? ' — ' + a.perm.address : '')],
      ['তথ্য সংগ্রহের ঠিকানা', a => place(a.coll)],
      ['তথ্যসংগ্রাহক', a => a.entry && a.entry.name],
      ['ব্যাংক', a => a.bank ? (a.bank.bank || '') : ''],
      ['হিসাব নম্বর', a => a.bank ? en(a.bank.accNo || '').replace(/\D/g, '') : '', 1],
      ['সদস্য সংখ্যা', a => toBn((a.members || []).length)],
      ['ঘর (দেয়াল / ছাদ / মেঝে)', a => [a.pmt.wall, a.pmt.roof, a.pmt.floor].filter(Boolean).join(' / ')],
      ['জমি', a => a.pmt.land], ['পানি / টয়লেট', a => [a.pmt.water, a.pmt.toilet].filter(Boolean).join(' / ')],
      ['সম্পদ', a => [...(a.pmt.assets || [])].sort().join(', ')],
      ['টাকা ব্যবহার', a => ((a.money && a.money.rows) || []).map(r => r.what + ' ' + toBn(r.amt)).join(', ')],
    ];
    // same village, data collector, bank, house type… is normal for neighbours: only who-it-is values are marked
    const cell = (vals, i, ident) => {
      const v = vals[i] || '';
      const same = ident && v && vals.filter(x => x && norm(x) === norm(v)).length > 1;
      return `<td class="${same ? 'same' : ''}">${esc(v) || '<span class="na">—</span>'}</td>`;
    };
    const photo = a => { const p = a.photos && a.photos.photo; return p ? `<img src="${esc(p)}" alt="আবেদনকারীর ছবি">` : ''; };
    // every member of every application; numbers / names found in another application are marked
    const allIds = A.map(a => new Set([a.applicant.nid, ...(a.members || []).map(m => m.idNo)].filter(Boolean)));
    const allNames = A.map(a => new Set((a.members || []).map(m => norm(m.nameBn || m.nameEn)).filter(Boolean)));
    const elsewhere = (i, sets, v) => !!v && sets.some((st, j) => j !== i && st.has(v));
    const members = A.map((a, i) => `<td class="mem"><table>${(a.members || []).map(m => {
      const idHit = elsewhere(i, allIds, m.idNo), nmHit = elsewhere(i, allNames, norm(m.nameBn || m.nameEn));
      return `<tr><td class="${nmHit ? 'same' : ''}">${esc(m.nameBn || m.nameEn)}<div class="sm">${esc(m.rel || '')}${m.age != null ? ' · ' + toBn(m.age) + ' বছর' : ''}</div></td>` +
        `<td class="${idHit ? 'same' : ''}">${esc(en(m.idNo))}<div class="sm">${dob(m.dob)}</div></td></tr>`;
    }).join('')}</table></td>`).join('');
    const body = rows.map(([label, fn, ident]) => {
      const vals = A.map(a => { try { return String(fn(a) ?? ''); } catch (e) { return ''; } });
      return `<tr><th>${label}</th>${vals.map((v, i) => cell(vals, i, ident)).join('')}</tr>`;
    }).join('');
    const css = `body{margin:0;font:15px/1.5 "Noto Sans Bengali","Nirmala UI",system-ui,sans-serif;color:#16233a;background:#f5f7fb}
header{background:#14365f;color:#fff;padding:10px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
header b{font-size:18px} header span{opacity:.85;font-size:14px}
header button{margin-left:auto;font:inherit;border:0;border-radius:8px;padding:5px 14px;cursor:pointer}
.wrap{padding:12px;overflow-x:auto}
table.cmp{border-collapse:collapse;background:#fff;min-width:100%;box-shadow:0 1px 4px rgba(0,0,0,.08)}
.cmp th,.cmp td{border:1px solid #dfe5ee;padding:6px 9px;vertical-align:top;text-align:left}
.cmp th{background:#eef3fa;width:150px;font-weight:600} .cmp thead th{background:#14365f;color:#fff;text-align:center}
.same{background:#fff3b0} .na{color:#9aa7b8} .sm{font-size:12px;color:#5b6b82} img{height:110px;border-radius:6px}
td.mem{padding:0} td.mem table{border-collapse:collapse;width:100%} td.mem td{border:0;border-bottom:1px solid #eef1f6;padding:5px 8px}
.legend{margin:8px 0 0;font-size:13px;color:#5b6b82} .legend i{background:#fff3b0;padding:0 6px;font-style:normal}
@media print{header button{display:none}}
@media (prefers-color-scheme:dark){body{background:#0f172a;color:#e6edf7}.cmp{background:#16213a}.cmp th{background:#1d2b47}.cmp th,.cmp td{border-color:#26344f}.same{background:#5c4b00;color:#fff}}`;
    const html = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>মিলিয়ে দেখা — ${A.map(a => toBn(a.id)).join(' ↔ ')}</title><style>${css}</style></head><body>
<header><b>⚖ মিলিয়ে দেখা</b><span>${A.map(a => esc(a.applicant.nameBn || '') + ' (' + toBn(a.id) + ')').join(' ↔ ')}</span><button onclick="print()">🖨 প্রিন্ট</button></header>
<div class="wrap"><table class="cmp"><thead><tr><th></th>${A.map(a => `<th>${toBn(a.id)}</th>`).join('')}</tr></thead><tbody>
<tr><th>ছবি</th>${A.map(a => `<td>${photo(a)}</td>`).join('')}</tr>${body}
<tr><th>সদস্য<div class="sm">নাম · সম্পর্ক · বয়স / নম্বর · জন্ম</div></th>${members}</tr>
</tbody></table><p class="legend"><i>হলুদ</i> = পরিচয়ের তথ্য দুই আবেদনে হুবহু এক (নাম, পিতা-মাতা, পরিচয় নম্বর, জন্ম তারিখ, মোবাইল, হিসাব নম্বর, সদস্য) — একই মানুষ/খানা দুবার কি না সরেজমিনে দেখুন। একই গ্রাম, তথ্যসংগ্রাহক বা ঘরের ধরন মেলা স্বাভাবিক, তাই সেগুলো চিহ্নিত নয়।</p></div></body></html>`;
    return window.__dhIconHtml ? window.__dhIconHtml(html) : html;
  }
  // its own tab at a real address — fc.bhata.gov.bd/khana-nirikkha#cmp=<id>,<id> — so it can be kept, shared in the
  // browser's history and reloaded (the helper there builds খানা নিরীক্ষা, which sees "cmp=" and shows the comparison)
  const ORIGIN = (() => { try { return window.top.location.origin; } catch (e) { return 'https://fc.bhata.gov.bd'; } })();
  function openCompare(ids) {
    const html = compareHtml(ids);
    if (!html) return;
    // FC Browser (Android app) has no second tab: show it in place of খানা নিরীক্ষা, with a way back
    const w = (window.FCApp || (window.parent && window.parent.FCApp)) ? null : window.open(ORIGIN + '/khana-nirikkha#cmp=' + ids.map(encodeURIComponent).join(','), '_blank');
    if (!w) {
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff;overflow:auto';
      box.innerHTML = '<button type="button" style="position:sticky;top:0;margin:8px;padding:6px 14px;font:inherit">✕ ফিরে যান</button><iframe style="width:100%;height:calc(100% - 50px);border:0"></iframe>';
      box.querySelector('button').onclick = () => box.remove();
      document.body.appendChild(box);
      box.querySelector('iframe').srcdoc = html;
      return;
    }
    // where the helper does not start by itself in a new tab (bookmark): write the comparison in once the page is there
    const t0 = Date.now();
    const iv = setInterval(() => {
      try {
        if (w.closed || w.__dhAuditTab) return clearInterval(iv);
        if (w.location.pathname !== '/khana-nirikkha' || w.document.readyState !== 'complete' || Date.now() - t0 < 2500) { if (Date.now() - t0 > 30000) clearInterval(iv); return; }
        clearInterval(iv); w.__dhAuditTab = 1;
        w.document.open(); w.document.write(html); w.document.close(); w.focus();
      } catch (err) { clearInterval(iv); }
    }, 300);
  }
  // ───────── সিদ্ধান্ত: the site's যাচাই (✔ যাচাইকৃত / ✖ প্রত্যাখ্যাত, with a comment), and the helper's own marks
  // (🔒 স্থায়ী, 📝 নোট, 🏷 কারণ) — all from here. The site's decision goes through the fc.bhata page that opened this one
  // (its login): the same request as the site's own যাচাই window, after reading the application's state there. ─────────
  const TAGS = [
    {k: 'reg_fix', g: 'reg', t: 'নিবন্ধন সংশোধন দরকার', bad: true}, {k: 'reg_nf', g: 'reg', t: 'নিবন্ধন পাওয়া যায়নি', bad: true},
    {k: 'reg_wrong', g: 'reg', t: 'নিবন্ধন নম্বর ভুল', bad: true}, {k: 'reg_ok', g: 'reg', t: 'নিবন্ধন ঠিক আছে'},
    {k: 'ph_off', g: 'ph', t: 'ফোন বন্ধ — যাচাই হয়নি', bad: true}, {k: 'ph_wrong', g: 'ph', t: 'ফোন নম্বর ভুল', bad: true},
    {k: 'ph_busy', g: 'ph', t: 'ফোন ব্যস্ত', bad: true}, {k: 'ph_noans', g: 'ph', t: 'ফোন ধরেনি', bad: true}, {k: 'ph_ok', g: 'ph', t: 'ফোনে যাচাই হয়েছে'}];
  const TAG = Object.fromEntries(TAGS.map(t => [t.k, t]));
  const tagList = id => ((tags[id] || {}).list || []).filter(x => TAG[x.k]);
  const siteState = {};      // id → {verified, rejectCount} as read from the site
  const stateText = s => !s ? 'দেখা হচ্ছে…' : s.verified === 1 ? 'যাচাইকৃত' : s.verified === 0 ? 'প্রত্যাখ্যাত' : 'যাচাই হয়নি';
  function decideHtml(a) {
    const id = a.id, tl = tagList(id), s = siteState[id];
    const stCls = s ? (s.verified === 1 ? 'ok' : s.verified === 0 ? 'bad' : 'wait') : '';
    // two parts: the site's decision (status · comment · buttons), then the helper's own marks
    return `<div class="decide" id="decide">
      <div class="dc-head"><h3>সাইটে যাচাই</h3>
        <span class="dc-st ${stCls}" id="dc-st">${stateText(s)}${s && s.list === 'migrated' ? ' · স্থানান্তরিত' : ''}${s && s.rejectCount ? ` · প্রত্যাখ্যান ${toBn(s.rejectCount)} বার` : ''}</span></div>
      <div class="dc-cmt-wrap">
        <textarea id="dc-cmt" rows="3" placeholder="মন্তব্য — সাইটে যাবে (প্রত্যাখ্যানে অবশ্যই লাগবে)"></textarea>
        <button class="dc-link" id="dc-fill" type="button">অসঙ্গতিগুলো মন্তব্যে বসান</button>
      </div>
      <div class="dc-row">
        <button class="btn ok" id="dc-yes" type="button">✔ যাচাইকৃত</button>
        <button class="btn danger" id="dc-no" type="button" ${s && s.rejectBlocked ? 'disabled' : ''} title="${s && s.rejectBlocked ? 'সাইটের নিয়মে একবার প্রত্যাখ্যাত আবেদন আবার প্রত্যাখ্যান করা যায় না' : 'মন্তব্য লাগবে'}">✖ প্রত্যাখ্যান</button>
        ${s && s.rejectBlocked ? '<span class="muted small">আগে একবার প্রত্যাখ্যাত — সাইটের নিয়মে এখন শুধু "যাচাইকৃত" করা যায়</span>' : ''}
      </div>
      <div class="dc-marks">
        <span class="dc-lbl">হেল্পারের চিহ্ন</span>
        <button class="btn small ${done[id] ? 'on' : ''}" id="dc-lock" type="button" title="স্থায়ীভাবে চেক করা — আর কখনো আবার চেক হবে না">🔒 ${done[id] ? 'স্থায়ী' : 'স্থায়ী করুন'}</button>
        <button class="btn small ${notes[id] ? 'on' : ''}" id="dc-note" type="button">📝 নোট</button>
        <button class="btn small ${tl.length ? 'on' : ''}" id="dc-tag" type="button">🏷 কারণ${tl.length ? ' (' + toBn(tl.length) + ')' : ''}</button>
        ${tl.length ? `<span class="dc-tags">${tl.map(x => `<span class="chip ${TAG[x.k].bad ? 'bad' : 'ok'}">${esc(TAG[x.k].t)}${x.who ? ' — ' + esc(x.who) : ''}</span>`).join('')}</span>` : ''}
      </div>
      <div id="dc-pane"></div>
    </div>`;
  }
  // the list page that opened this one does the site's part; none open → say so
  const askSite = msg => new Promise(res => {
    let fin = false;
    const t = setTimeout(() => { if (!fin) { fin = true; res({error: 'nohost'}); } }, 35000);
    try { chrome.runtime.sendMessage({type: 'knVerifyApi', ...msg}, r => { if (fin) return; fin = true; clearTimeout(t); res(r || {error: 'nohost'}); }); }
    catch (e) { fin = true; clearTimeout(t); res({error: 'nohost'}); }
  });
  const siteErr = r => r.error === 'nohost' || r.error === 'timeout' ? 'fc.bhata.gov.bd-এর কোনো পাতা খোলা পাওয়া যায়নি — তালিকার পাতাটি খোলা রেখে আবার চাপুন।'
    : r.error === 'reject_used' ? 'সাইটের নিয়মে এই আবেদন আগে একবার প্রত্যাখ্যাত — আবার প্রত্যাখ্যান করা যায় না।'
    : r.error === 'comment' ? 'প্রত্যাখ্যানের জন্য মন্তব্য লিখুন।'
    : r.error === 'noaxios' ? 'যে fc.bhata পাতা থেকে খোলা হয়েছে সেটি পুরো লোড হয়নি — তালিকার পাতাটি রিফ্রেশ করে আবার চেষ্টা করুন।'
    : r.error === 'notinlist' ? 'সাইটের জমাকৃত বা জমাকৃত স্থানান্তরিত তালিকায় এই আবেদন খুঁজে পাওয়া যায়নি (আইডি দিয়ে খোঁজা হয়েছে) — হয়তো এটি আপনার তত্ত্বাবধানে নেই।'
    : /HTTP 40[13]/.test(r.error || '') ? 'সাইট অনুমতি দেয়নি (লগইন শেষ হয়ে থাকতে পারে) — তালিকার পাতা রিফ্রেশ করে আবার চেষ্টা করুন।'
    : 'সাইটে সংরক্ষণ হয়নি: ' + (r.msg || r.error || 'অজানা কারণ');
  async function refreshSite(a) {
    const r = await askSite({appId: a.id, pid: a.pid, readOnly: true});
    if (r && r.ok && r.now) { siteState[a.id] = r.now; if (selected === a.id) renderDetail(); }
    else if (selected === a.id && $('#dc-st')) $('#dc-st').textContent = r && r.error === 'nohost' ? 'তালিকার পাতা খোলা নেই' : r && r.error === 'notinlist' ? 'তালিকায় পাওয়া যায়নি' : 'অবস্থা জানা যায়নি';
  }
  function bindDecide(a) {
    const id = a.id;
    if (!siteState[id]) refreshSite(a);
    $('#dc-fill').onclick = () => { const c = $('#dc-cmt'); c.value = (c.value.trim() ? c.value.trim() + '\n\n' : '') + commentText(id); c.focus(); };
    const decide = async verified => {
      const cmt = $('#dc-cmt').value.trim();
      if (verified === 0 && !cmt) { status('প্রত্যাখ্যানের জন্য মন্তব্য লিখুন ("অসঙ্গতি বসান" চাপলে সমস্যাগুলো বসে যাবে)।', true); $('#dc-cmt').focus(); return; }
      const what = verified === 1 ? '"যাচাইকৃত"' : '"প্রত্যাখ্যাত"';
      if (!confirm(`আবেদন ${toBn(id)} (${a.applicant.nameBn || ''}) সাইটে ${what} হিসেবে সংরক্ষণ হবে${cmt ? ', মন্তব্যসহ' : ''}।${verified === 0 ? '\nসাইটের নিয়মে একবার প্রত্যাখ্যাত আবেদন আর প্রত্যাখ্যান করা যায় না।' : ''}\n\nসংরক্ষণ করবেন?`)) return;
      ['#dc-yes', '#dc-no'].forEach(s => { if ($(s)) $(s).disabled = true; });
      status('সাইটে সংরক্ষণ হচ্ছে…');
      const r = await askSite({appId: a.id, pid: (siteState[id] && siteState[id].pid) || a.pid, verified, comment: cmt});
      if (r && r.ok) { siteState[id] = r.now; status(`✔ সাইটে ${what} হিসেবে সংরক্ষণ হয়েছে।${r.msg ? ' (' + r.msg + ')' : ''}`); }
      else { if (r && r.now) siteState[id] = r.now; status(siteErr(r || {}), true); }
      if (selected === id) renderDetail();
    };
    $('#dc-yes').onclick = () => decide(1);
    $('#dc-no').onclick = () => decide(0);
    $('#dc-lock').onclick = async () => {
      const n = {...done};
      if (n[id]) { if (!confirm('আবেদন ' + toBn(id) + ' থেকে "স্থায়ী" চিহ্ন তুলে দেবেন? এরপর আবার চেক করা যাবে।')) return; delete n[id]; }
      else n[id] = {at: Date.now()};
      done = n; await store.set({kn_done: n}); renderDetail();
    };
    const pane = $('#dc-pane');
    $('#dc-note').onclick = () => {
      if (pane.dataset.k === 'note') { pane.innerHTML = ''; pane.dataset.k = ''; return; }
      pane.dataset.k = 'note';
      pane.innerHTML = `<textarea rows="3" placeholder="নিজের নোট — শুধু হেল্পারে থাকে, সাইটে যায় না (যেমন: সরেজমিনে যেতে হবে)">${esc((notes[id] || {}).text || '')}</textarea>
        <div class="dc-row"><button class="btn primary small" data-n="save" type="button">সংরক্ষণ</button>${notes[id] ? '<button class="btn small" data-n="del" type="button">মুছুন</button>' : ''}<button class="btn small" data-n="x" type="button">বাতিল</button></div>`;
      const ta = pane.querySelector('textarea'); ta.focus();
      pane.onclick = async e => {
        const k = e.target.closest('[data-n]')?.dataset.n; if (!k) return;
        if (k === 'x') { pane.innerHTML = ''; pane.dataset.k = ''; return; }
        const n = {...notes}, t = ta.value.trim();
        if (k === 'save' && t) n[id] = {text: t, at: Date.now()}; else delete n[id];
        notes = n; await store.set({kn_notes: n}); renderDetail();
      };
    };
    $('#dc-tag').onclick = () => {
      if (pane.dataset.k === 'tag') { pane.innerHTML = ''; pane.dataset.k = ''; return; }
      pane.dataset.k = 'tag';
      const cur = tagList(id), regT = TAGS.filter(t => t.g === 'reg');
      // birth registration: one line per member (each can have its own problem); phone: tick what happened
      const people = a.members.map(m => m.nameBn || m.nameEn || '').filter(Boolean);
      pane.innerHTML = `<div class="dc-h">জন্ম নিবন্ধন</div>` + people.map((p, i) => {
        const was = cur.find(x => TAG[x.k].g === 'reg' && x.who === p);
        return `<label class="dc-reg"><span>${esc(p)} <span class="muted small">${esc(a.members[i] ? a.members[i].rel || '' : '')}</span></span><select data-who="${esc(p)}"><option value="">—</option>${regT.map(t => `<option value="${t.k}" ${was && was.k === t.k ? 'selected' : ''}>${esc(t.t)}</option>`).join('')}</select></label>`;
      }).join('') + `<div class="dc-h">ফোন</div>` + TAGS.filter(t => t.g === 'ph').map(t => `<label class="dc-ph"><input type="checkbox" value="${t.k}" ${cur.some(x => x.k === t.k) ? 'checked' : ''}> ${esc(t.t)}</label>`).join('') +
        `<div class="dc-row"><button class="btn primary small" data-n="save" type="button">সংরক্ষণ</button><button class="btn small" data-n="x" type="button">বাতিল</button></div>`;
      pane.onclick = async e => {
        const k = e.target.closest('[data-n]')?.dataset.n; if (!k) return;
        if (k === 'x') { pane.innerHTML = ''; pane.dataset.k = ''; return; }
        const list = [...pane.querySelectorAll('select[data-who]')].filter(s => s.value).map(s => ({k: s.value, who: s.dataset.who}))
          .concat([...pane.querySelectorAll('.dc-ph input:checked')].map(c => ({k: c.value})));
        const n = {...tags};
        if (list.length) n[id] = {at: Date.now(), list}; else delete n[id];
        tags = n; await store.set({kn_tags: n}); renderDetail();
      };
    };
  }
  const problemsOf = id => allFlags(id).filter(f => f.w > 0 && !NOT_DATA.has(f.code)).map(f => ({lvl: f.w >= 3 ? 'bad' : 'warn', t: f.msg, fix: f.fix}));
  const commentText = id => problemsOf(id).map(p => `✖ ${p.t}` + (p.fix ? `\n✔ ${p.fix}` : '')).join('\n\n');
  function sendVerify(id) {
    chrome.runtime.sendMessage({type: 'knVerify', id, problems: problemsOf(id)}, r => {
      if (chrome.runtime.lastError || !r || !r.ok) status('fc.bhata.gov.bd-এর তালিকার পাতা খোলা পাওয়া যায়নি — তালিকাটি খোলা রেখে আবার চাপুন।', true);
      else status('তালিকার ট্যাবে যাচাই উইন্ডো খোলা হচ্ছে — স্ট্যাটাস বেছে "সংরক্ষণ" চাপুন।');
    });
  }

  // ───────────── batch & ward ─────────────
  function renderBatch() {
    const list = Object.values(apps).map(x => x.app);
    const W = R.wardStats(list);
    const bf = Object.entries(batchFlags).flatMap(([id, F]) => F.map(f => ({id, ...f})));
    const allowed = String(settings.allowedWards).split(/[,\s]+/).map(s => +P.digits(s)).filter(Boolean);
    $('#batch').innerHTML = `
      <div class="card"><h2>ওয়ার্ড-ভিত্তিক সারাংশ</h2><div class="tbl-wrap"><table>
        <thead><tr><th>ওয়ার্ড</th><th>আবেদন</th><th>অনুমোদিত?</th><th>০১ জানুয়ারি জন্মতারিখ</th><th>বয়সের Whipple সূচক</th></tr></thead>
        <tbody>${W.map(s => `<tr><td>${s.ward != null ? toBn(s.ward) : '—'}</td><td class="num">${toBn(s.apps)}</td>
          <td>${allowed.length ? (allowed.includes(s.ward) ? '✔' : '<span class="chip sev-উচ্চ">না</span>') : '—'}</td>
          <td class="num">${toBn(s.jan1Pct)}%${s.jan1Pct >= 20 ? ' <span class="chip sev-মধ্যম">বেশি</span>' : ''}</td>
          <td class="num">${s.whipple == null ? '<span class="muted">কমপক্ষে ২০ জন লাগে</span>' : toBn(s.whipple) + (s.whipple >= 175 ? ' <span class="chip sev-উচ্চ">খুবই আনুমানিক</span>' : s.whipple >= 125 ? ' <span class="chip sev-মধ্যম">আনুমানিক</span>' : ' ✔')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">এখনো কোনো আবেদন নেই।</td></tr>'}</tbody>
      </table></div>
      <p class="muted">Whipple: ২৩–৬২ বছর বয়সীদের মধ্যে ০/৫-এ শেষ হওয়া বয়সের আধিক্য (১০০ = স্বাভাবিক; ১২৫+ আনুমানিক বয়স; ১৭৫+ খুবই আনুমানিক)।</p></div>
      <div class="card"><h2>আবেদনগুলোর পারস্পরিক মিল <span class="pill">${toBn(bf.length)}</span></h2>
        ${bf.length ? `<div class="tbl-wrap"><table><thead><tr><th>আবেদন</th><th>তীব্রতা</th><th>নিয়ম</th><th>বিবরণ</th><th>তুলনা</th></tr></thead><tbody>
          ${bf.sort((a, b) => b.w - a.w).map(f => {
            // the applications this finding is about, side by side (only the ones checked in this browser can be shown)
            const others = [...new Set([...(f.with || []), ...(f.pairs || []).map(p => p.id)])].filter(w => w !== f.id && apps[w]);
            const cmp = others.length ? `<button type="button" class="cmp-b sm" data-cmp-ids="${esc([f.id, ...others].join(','))}" title="এই আবেদনগুলো পাশাপাশি — নতুন ট্যাবে">⚖ মিলিয়ে দেখুন</button>` : '<span class="muted">—</span>';
            return `<tr><td><a href="#" data-open="${esc(f.id)}">${toBn(f.id)}</a></td><td><span class="chip sev-${f.sev}">${f.sev}</span></td><td>${f.code}</td><td>${esc(f.msg)}</td><td>${cmp}</td></tr>`;
          }).join('')}
        </tbody></table></div>` : '<p class="muted">এখন পর্যন্ত যাচাই করা আবেদনগুলোর মধ্যে একই পরিচয় নম্বর, মোবাইল, হিসাব, পিতা-মাতা বা প্রায় হুবহু উত্তর পাওয়া যায়নি।</p>'}
      </div>`;
    $('#batch').querySelectorAll('[data-open]').forEach(a => a.onclick = e => { e.preventDefault(); selected = a.dataset.open; showTab('apps'); render(); });
  }

  // ───────────── every rule in use ─────────────
  function renderRules() {
    const C = self.KN_CATALOG || [];
    const n = C.reduce((s, [, list]) => s + list.length, 0);
    $('#rules').innerHTML = `
      <div class="card"><h2>যেভাবে ভুল ধরা হয়</h2>
        <ol>
          <li>প্রিভিউ পাতার <b>"আবেদন ডাউনলোড করুন"</b> চাপলে সাইট ব্রাউজারের ভেতরেই পিডিএফটি বানায় (<code>blob:</code> লিংক)। হেল্পার সেই মুহূর্তে পিডিএফটি ধরে — ডাউনলোড বা ফাইল বাছাই লাগে না। 🧾 চেক এই বোতামটি নিজেই চাপে।</li>
          <li>পিডিএফের সব পাতা পড়া হয়। এর বাংলা লেখা ভাঙা থাকে (যুক্তাক্ষর বাদ পড়ে, ি/ে আগে বসে) — Kalpurush ফন্টের নিজের টেবিল দিয়ে মেরামত করে স্বাভাবিক বাংলা বানানো হয়।</li>
          <li>প্রতিটি ঘর তার লেবেলের সাথে মিলিয়ে সাজানো হয়: ব্যক্তিগত তথ্য, দুই ঠিকানা, ব্যাংক, পিএমটি, অতিরিক্ত তথ্য, প্রত্যেক সদস্য, অর্থ ব্যবহার, এন্ট্রি ব্যবহারকারী।</li>
          <li>তারপর নিচের ${toBn(n)}টি নিয়ম চলে — ফর্মের উত্তরগুলো পরস্পরের সাথে, আপনার শর্তের সাথে, আর আগে যাচাই করা আবেদনগুলোর সাথে মেলে কি না। ফ্ল্যাগ মানে "যাচাই দরকার", জালিয়াতি নয়।</li>
        </ol>
        <p class="muted">তীব্রতা ও ঝুঁকি-স্কোর: গুরুতর = ৪, উচ্চ = ৩, মধ্যম = ২, নিম্ন = ১, তথ্য = ০ (স্কোর হলো আবেদনের সব ফ্ল্যাগের যোগফল)। নিয়ম ও সংখ্যা family_card_rules_master.xlsx থেকে; "আপনার" লেখা নিয়মগুলো আপনার যোগ করা। অঙ্কগুলো (ওয়ার্ড, পোস্ট কোড, মোট ব্যয়, গ্রাম-তালিকা) সেটিংস ট্যাবে বদলানো যায়।</p>
      </div>
      ${C.map(([cat, list]) => `<div class="card"><h2>${esc(cat)} <span class="pill">${toBn(list.length)}</span></h2><div class="tbl-wrap"><table>
        <thead><tr><th>নিয়ম</th><th>তীব্রতা</th><th>কী দেখা হয়</th><th>উৎস</th></tr></thead>
        <tbody>${list.map(([code, sev, text, src]) => `<tr><td class="num">${code}</td><td>${sev.split('/').map(s => `<span class="chip sev-${s}">${s}</span>`).join(' ')}</td><td>${esc(text)}</td><td>${esc(src)}</td></tr>`).join('')}</tbody>
      </table></div></div>`).join('')}
      <div class="card"><h2>যা পিডিএফ থেকে দেখা হয় না</h2><ul>${(self.KN_NOT_CHECKED || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
  }

  // ───────────── export ─────────────
  function exportXls() {
    const ids = visibleIds();
    if (!ids.length) return status('রপ্তানি করার মতো আবেদন নেই।', true);
    const head = ['আবেদন আইডি', 'আবেদনের তারিখ', 'আবেদনকারী', 'Name', 'মোবাইল', 'ওয়ার্ড', 'গ্রাম/ঠিকানা', 'সদস্য', 'মোট ব্যয়', 'স্কোর', 'গুরুতর', 'উচ্চ', 'মধ্যম', 'নিম্ন', 'অসঙ্গতি', 'এন্ট্রি ইউজার'];
    const rows = ids.map(id => { const a = apps[id].app, F = allFlags(id), c = R.counts(F);
      return [id, a.appDateText, a.applicant.nameBn, a.applicant.nameEn, a.applicant.mobile, a.perm?.ward ?? '', (a.perm?.village || a.perm?.address || ''), a.members.length, a.money.total ?? '', R.score(F), c['গুরুতর'], c['উচ্চ'], c['মধ্যম'], c['নিম্ন'],
        F.filter(f => f.w > 0).map(f => `[${f.sev}] ${f.msg}`).join('<br>'), a.entry.userId]; });
    const cell = v => `<td style="mso-number-format:'\\@';vertical-align:top">${esc(v).replace(/&lt;br&gt;/g, '<br>')}</td>`;
    const html = `<html><head><meta charset="utf-8"></head><body><table border="1"><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(cell).join('')}</tr>`).join('')}</table></body></html>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + html], {type: 'application/vnd.ms-excel'}));
    a.download = `khana-nirikkha-${new Date().toISOString().slice(0, 10)}.xls`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }

  // ───────────── settings ─────────────
  function fillSettings() {
    const f = $('#settings');
    Object.entries(settings).forEach(([k, v]) => { const el = f.elements[k]; if (!el) return; if (el.type === 'checkbox') el.checked = !!v; else el.value = v; });
  }
  $('#settings').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, s = {...settings};
    Object.keys(R.DEFAULTS).forEach(k => { const el = f.elements[k]; if (!el) return; s[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? +el.value : el.value; });
    settings = s;
    await store.set({kn_settings: s});
    recheckAll(); render();
    status('✔ সংরক্ষণ হয়েছে, সব আবেদন নতুন সেটিংসে আবার যাচাই করা হয়েছে।');
  };
  $('#reset').onclick = () => { settings = {...R.DEFAULTS}; fillSettings(); status('ডিফল্ট মান বসানো হয়েছে — "সংরক্ষণ" চাপুন।'); };
  // remove every stored result (and anything still waiting in the inbox); nothing on the site is touched
  const clearAll = async () => {
    const n = Object.keys(apps).length;
    if (!n) return status('মোছার মতো কিছু নেই।');
    if (!confirm(`যাচাই করা ${toBn(n)}টি আবেদনের ফলাফল এই ব্রাউজার থেকে মুছে যাবে (সাইটের আবেদনের কিছু হবে না)। নিশ্চিত?`)) return;
    apps = {}; selected = null; fresh.clear();
    await saveApps(); await store.set({kn_inbox: []});
    render(); status('✔ সব মুছে ফেলা হয়েছে।');
  };
  $('#clear').onclick = clearAll;
  $('#del-all').onclick = clearAll;

  // ───────────── tabs, list events, files ─────────────
  function showTab(t) {
    document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    document.querySelectorAll('.tab').forEach(s => s.classList.toggle('on', s.id === 'tab-' + t));
    if (t === 'batch') renderBatch();
    if (t === 'rules') renderRules();
  }
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  $('#items').addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (!li) return; selected = li.dataset.id; fresh.delete(selected); render(); });
  $('#items').addEventListener('keydown', e => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    if (e.key === 'Enter') { selected = li.dataset.id; fresh.delete(selected); render(); $(`#items li[data-id="${CSS.escape(selected)}"]`)?.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); (e.key === 'ArrowDown' ? li.nextElementSibling : li.previousElementSibling)?.focus(); }
  });
  ['#q', '#f-sev', '#f-sort'].forEach(s => $(s).addEventListener('input', renderList));
  $('#file').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
  $('#export').onclick = exportXls;
  $('#blob-form').onsubmit = e => {
    e.preventDefault();
    const url = $('#blob').value.trim();
    if (!/^blob:https:\/\/fc\.bhata\.gov\.bd\//.test(url)) return status('লিংকটি blob:https://fc.bhata.gov.bd/… ধরনের হতে হবে।', true);
    status('লিংক থেকে পিডিএফ আনা হচ্ছে…');
    chrome.runtime.sendMessage({type: 'knFetchBlob', url}, r => {
      if (chrome.runtime.lastError || !r || !r.sent) status('fc.bhata.gov.bd-এর কোনো ট্যাব খোলা নেই। যে ট্যাবে পিডিএফটি তৈরি হয়েছিল সেটি খোলা রাখুন।', true);
    });
    setTimeout(() => { if ($('#status').textContent.startsWith('লিংক থেকে')) status('পিডিএফটি পাওয়া যায়নি — যে ট্যাবে এটি তৈরি হয়েছিল সেটি বন্ধ বা অন্য পাতায় চলে গেছে। সাইটে পিডিএফটি আবার খুলুন।', true); }, 8000);
    $('#blob').value = '';
  };
  let dragN = 0;
  window.addEventListener('dragenter', e => { if ([...e.dataTransfer.types].includes('Files')) { dragN++; $('#drop').hidden = false; } });
  window.addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; $('#drop').hidden = true; } });
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => { e.preventDefault(); dragN = 0; $('#drop').hidden = true; addFiles([...e.dataTransfer.files]); });

  // small index for the list pages on the site: "✔ n বার · score" beside each checked row, and its result panel there
  let idxT;
  function writeIndex() {
    clearTimeout(idxT);
    idxT = setTimeout(() => {
      const idx = {};
      Object.entries(apps).forEach(([id, x]) => {
        const F = allFlags(id).filter(f => !NOT_DATA.has(f.code));   // score and marks: data problems only
        idx[id] = {n: x.checks || 1, at: x.at, score: R.score(F), lvl: level(F), counts: R.counts(F), name: x.app.applicant.nameBn || x.app.applicant.nameEn || '',
          // for the list page's print: where the household is
          ward: (x.app.coll && x.app.coll.ward != null ? x.app.coll.ward : x.app.perm && x.app.perm.ward) ?? null,
          nid: x.app.applicant.nid || '', dob: x.app.applicant.dobText || '',
          // household members, for the list page's print (name + relation) and the 👤 search (any member: name or ID number)
          members: (x.app.members || []).map(m => ({n: m.nameBn || m.nameEn || '', r: m.rel === 'নিজ' ? 'নিজ' : (m.rel || ''), e: m.nameEn || '', id: m.idNo || ''})),
          husband: ((x.app.members || []).find(z => z.rel === 'স্বামী') || {}).nameBn || '',
          father: x.app.applicant.fatherBn || x.app.applicant.fatherEn || '', mobile: x.app.applicant.mobile || '',
          village: (x.app.coll && (x.app.coll.village || x.app.coll.address)) || (x.app.perm && (x.app.perm.village || x.app.perm.address)) || '',
          top: F.filter(f => f.w > 0 && !NOT_DATA.has(f.code)).slice(0, 12).map(f => ({sev: f.sev, w: f.w, cat: f.cat, msg: f.msg, fix: f.fix}))};
      });
      store.set({kn_index: idx});
    }, 150);
  }
  function render() {
    batchFlags = R.batch(Object.values(apps).map(x => x.app), settings);
    writeIndex();
    renderList(); renderDetail();
    if ($('#tab-batch').classList.contains('on')) renderBatch();
    // its own tab (fc.bhata.gov.bd/khana-nirikkha#<id>): the address follows the open application, so a reload keeps it
    if (window.__dhAuditTab && selected && decodeURIComponent(location.hash.slice(1)) !== selected) {
      // (the full address: the page's <base> points at the helper's files)
      try { history.replaceState(null, '', location.origin + location.pathname + location.search + '#' + encodeURIComponent(selected)); } catch (e) { /* ignore */ }
    }
  }

  // opened from a list page as audit.html#<application id>
  const pick = w => { if (w && apps[w]) { selected = w; fresh.delete(w); showTab('apps'); render(); } };
  window.addEventListener('hashchange', () => pick(decodeURIComponent(location.hash.slice(1))));
  // the list page asks this tab to show one application
  window.addEventListener('message', e => { if (e.origin === location.origin && e.data && e.data.dhSelect) { pendingPick = e.data.dhSelect; pick(e.data.dhSelect); } });
  let pendingPick = null;
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local') return;
    if (ch.kn_apps_rev && !String(ch.kn_apps_rev.newValue || '').startsWith(ME + ':')) {
      store.get('kn_apps').then(d => { apps = d.kn_apps || {}; if (pendingPick && apps[pendingPick]) { selected = pendingPick; pendingPick = null; } renderSoon(); });
    }
    if (ch.kn_settings) settings = {...R.DEFAULTS, ...(ch.kn_settings.newValue || {})};
    if (ch.kn_done || ch.kn_tags) { if (ch.kn_done) done = ch.kn_done.newValue || {}; if (ch.kn_tags) tags = ch.kn_tags.newValue || {}; if (!ch.kn_notes) renderDetail(); }
    if (VIEWER) { if (ch.kn_notes) { notes = ch.kn_notes.newValue || {}; renderDetail(); } return; }
    if (ch.kn_inbox && (ch.kn_inbox.newValue || []).length) processInbox();
    const slots = Object.keys(ch).filter(k => k.startsWith('kn_in_') && ch[k].newValue);
    if (slots.length) { slots.forEach(k => pendingIn.add(k)); processInbox(); }
    if (ch.kn_lookups) lookups = null;
    Object.keys(ch).filter(k => k.startsWith('kn_cmp_') && ch[k].newValue).forEach(compareSlot);
    if (ch.kn_notes) { notes = ch.kn_notes.newValue || {}; renderDetail(); }
  });

  (async () => {
    await load();
    if (window.__dhAuditTab && /^#cmp=/.test(location.hash)) {
      const html = compareHtml(location.hash.slice(5).split(',').map(decodeURIComponent).filter(Boolean));
      if (html) { document.open(); document.write(html); document.close(); return; }
    }
    fillSettings();
    const ids = Object.keys(apps).sort((a, b) => apps[b].at - apps[a].at);
    const want = decodeURIComponent(location.hash.slice(1)) || window.__DH_WANT || '';
    if (want && !apps[want]) pendingPick = want;
    selected = (want && apps[want]) ? want : (ids[0] || null);
    render();
    if (VIEWER) return;
    await scanSlots();                 // PDFs that arrived while this page was closed
    processInbox();
  })();
})();
