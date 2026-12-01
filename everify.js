// everify.bdris.gov.bd — birth registration check, one person after another in ONE tab, compared with the FC data.
//  • "#dh=<number>,<YYYY-MM-DD>"  one person: the number and date of birth are filled in.
//  • "#dhq=<queue>" (or the older "#aitcq=")  several people: {items:[{brn, dob, name, en, rel, father, mother}], i, app}.
//    For each person the number and date are filled in; you type only the captcha and press Search. When the result
//    shows, the person's name, date of birth, father's and mother's names are compared with the family-card data
//    (✔ / ✖ per field), then "পরের জন →" moves on in the same tab. At the end: a summary.
// The "#" part never goes to the server; the queue is kept in this tab only (sessionStorage) and removed at the end.
// The captcha and the Search button are always left to the person.
(() => {
  if (window.top !== window || window.__dhEv) return;
  window.__dhEv = true;
  const KEY = 'dh_everify_q';
  const BN = '০১২৩৪৫৬৭৮৯';
  const en = s => String(s ?? '').replace(/[০-৯]/g, d => BN.indexOf(d));
  const toBn = s => String(s ?? '').replace(/\d/g, d => BN[d]);

  // ── the queue: from the address (new) or this tab's memory (after a Search) ──
  let q = null;
  const h = location.hash.match(/^#(dhq|aitcq|dh)=(.+)$/);
  if (h) {
    try {
      const raw = decodeURIComponent(h[2]);
      if (h[1] === 'dh') { const [brn, dob] = raw.split(','); q = {items: [{brn, dob}], i: 0, single: true}; }
      else q = JSON.parse(raw);
    } catch (e) { q = null; }
    history.replaceState(null, '', location.pathname + location.search);       // keep the address clean
    if (q) { q.res = q.res || []; save(); }
  } else {
    try { q = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { q = null; }
  }
  if (!q || !Array.isArray(q.items) || !q.items.length) return;
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(q)); } catch (e) { /* ignore */ } }
  const cur = () => q.items[q.i];

  // ── names: titles and spelling differences do not count ──
  // titles, after punctuation and the visarga (ঃ) became spaces: মোছাঃ = মোছা: = মোছা, মোঃ = মো, Md. = Md, Mst. = Mst
  const TITLES = /^(মোছাম্মৎ|মোসাম্মৎ|মোসাম্মাৎ|মোছা|মোসা|মোহাম্মদ|মুহাম্মদ|মোহাম্মাদ|মো|মৃত|মরহুম|শ্রীমতী|শ্রী|md|mohammad|muhammad|mohammed|mst|mosammat|most|late|sri)\s+/i;
  const normName = s => {
    let t = en(s).toLowerCase().normalize('NFC').replace(/[ড়]/g, 'ড়').replace(/[ঢ়]/g, 'ঢ়').replace(/[য়]/g, 'য়');
    t = t.replace(/[.,:;()\-_'"`ঃ]/g, ' ').replace(/\s+/g, ' ').trim();
    for (let k = 0; k < 3; k++) t = t.replace(TITLES, '');
    return t.replace(/\s+/g, '');
  };
  const lev = (a, b) => {
    const m = a.length, n = b.length; if (!m || !n) return Math.max(m, n);
    let p = Array.from({length: n + 1}, (_, j) => j);
    for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
    return p[n];
  };
  // ✔ same, ≈ almost (a letter or two differ), ✖ different, — nothing to compare
  const verdict = (fcVals, evVals) => {
    const A = fcVals.map(normName).filter(Boolean), B = evVals.map(normName).filter(Boolean);
    if (!A.length || !B.length) return '—';
    let best = 0;
    A.forEach(a => B.forEach(b => { const r = 1 - lev(a, b) / Math.max(a.length, b.length); if (r > best) best = r; }));
    return best >= 0.999 ? '✔' : best >= 0.8 ? '≈' : '✖';
  };

  const BNCH = /[\u0980-\u09FF]/;
  function twoWay(fcBn, fcEn, evVals) {
    const evBn = evVals.filter(v => BNCH.test(v)), evEn = evVals.filter(v => !BNCH.test(v) && /[a-z]/i.test(v));
    // the family card has the name but the birth record does not → "নেই" (a problem, shown red)
    const one = (fc, ev) => fc && String(fc).trim() ? (ev.length ? verdict([fc], ev) : 'নেই') : '—';
    const bn = one(fcBn, evBn), enV = one(fcEn, evEn);
    const parts = [bn !== '—' ? 'বাং ' + bn : '', enV !== '—' ? 'ইং ' + enV : ''].filter(Boolean);
    if (!parts.length) return verdict([fcBn, fcEn], evVals);          // nothing to pair by script: compare all
    if (parts.length === 1 || bn === enV) return bn !== '—' ? bn : enV;
    return parts.join(' · ');
  }
  // ── the result page: label → values (Bangla and English cells) ──
  const FIELDS = {
    name: /registered\s*person'?s?\s*name|নিবন্ধিত\s*ব্যক্তির\s*নাম|^name\b|ব্যক্তির\s*নাম/i,
    dob: /date\s*of\s*birth|জন্ম\s*তারিখ/i,
    father: /father'?s?\s*name|পিতার\s*নাম/i,
    mother: /mother'?s?\s*name|মাতার\s*নাম/i,
  };
  // the result table: a label's value is either beside it (same row) or — when a row holds only labels — in the same
  // column of the row below (colspans counted). Bangla and English cells both kept.
  function readResult() {
    const out = {name: [], dob: [], father: [], mother: []};
    const isLabel = t => Object.values(FIELDS).some(r => r.test(t)) || /registration|নিবন্ধন|office|sex|লিঙ্গ|nationality|জাতীয়তা|place|স্থান|address|ঠিকানা|issuance|order/i.test(t);
    const grid = [...document.querySelectorAll('tr')].map(tr => {
      const cells = []; let col = 0;
      [...tr.children].forEach(c => { const span = +c.colSpan || 1; cells.push({t: c.textContent.replace(/\s+/g, ' ').trim(), col, span}); col += span; });
      return cells;
    });
    const atCol = (row, col) => row && row.filter(c => c.col <= col && col < c.col + c.span);
    grid.forEach((cells, k) => {
      const labelRow = cells.filter(c => c.t && isLabel(c.t)).length >= 2 && cells.every(c => !c.t || isLabel(c.t) || c.t.length < 3);
      cells.forEach((c, ci) => {
        Object.entries(FIELDS).forEach(([f, re]) => {
          if (!c.t || !re.test(c.t) || c.t.length > 60) return;
          let vals = [];
          if (labelRow) {
            // the row(s) below, same columns (two rows when Bangla and English are on separate lines)
            for (let d = 1; d <= 2 && grid[k + d]; d++) {
              const below = grid[k + d];
              if (below.filter(x => x.t && isLabel(x.t)).length >= 2) break;
              (atCol(below, c.col) || []).forEach(x => { if (x.t && !isLabel(x.t)) vals.push(x.t); });
            }
          } else {
            vals = cells.slice(ci + 1).map(x => x.t).filter(v => v && !isLabel(v));
            if (!vals.length && grid[k + 1]) vals = (atCol(grid[k + 1], c.col) || grid[k + 1]).map(x => x.t).filter(v => v && !isLabel(v));
          }
          vals.forEach(v => { if (!out[f].includes(v)) out[f].push(v); });
        });
      });
    });
    if (!out.name.length) {
      document.body.innerText.split('\n').forEach(line => {
        const m = line.match(/^\s*([^:：]{3,40})[:：]\s*(.+)$/);
        if (!m) return;
        Object.entries(FIELDS).forEach(([f, re]) => { if (re.test(m[1])) out[f].push(m[2].trim()); });
      });
    }
    return out.name.length || out.father.length || out.mother.length ? out : null;
  }
  const MON = {jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12};
  // a date in any of the usual shapes — 16/07/2016, 16-07-2016, 2016-07-16, 16 July 2016 — whatever spaces or
  // invisible characters sit between the parts
  const pad2 = x => String(x).padStart(2, '0');
  const dobOf = vals => {
    for (const v of vals) {
      const t = en(v);
      const w = t.match(/(\d{1,2})(?:st|nd|rd|th)?[^\dA-Za-z]+([A-Za-z]{3})[a-z]*[^\d]+(\d{4})/);
      if (w && MON[w[2].toLowerCase()]) return `${w[3]}-${pad2(MON[w[2].toLowerCase()])}-${pad2(w[1])}`;
      const g = t.match(/\d+/g) || [];
      for (let k = 0; k + 2 < g.length; k++) {
        const [a, b, c] = g.slice(k, k + 3);
        if (a.length === 4 && +b >= 1 && +b <= 12 && +c >= 1 && +c <= 31) return `${a}-${pad2(+b)}-${pad2(+c)}`;
        if (c.length === 4 && +b >= 1 && +b <= 12 && +a >= 1 && +a <= 31) return `${c}-${pad2(+b)}-${pad2(+a)}`;
      }
    }
    return '';
  };

  // ── the panel ──
  const panel = document.createElement('div');
  panel.id = 'dh-ev';
  panel.style.cssText = 'position:fixed;right:12px;top:12px;z-index:2147483000;width:min(420px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;background:#fff;color:#16233a;border-radius:12px;box-shadow:0 10px 34px rgba(0,0,0,.28);font:14px/1.5 "Nirmala UI","Noto Sans Bengali","Segoe UI",sans-serif';
  const css = document.createElement('style');
  css.textContent = `#dh-ev header{background:#1e4e8c;color:#fff;padding:8px 12px;border-radius:12px 12px 0 0;display:flex;gap:8px;align-items:center}
#dh-ev header b{flex:1}#dh-ev header button{background:transparent;border:0;color:#fff;font-size:16px;cursor:pointer}
#dh-ev .b{padding:10px 12px}#dh-ev table{border-collapse:collapse;width:100%;margin:6px 0}
#dh-ev td,#dh-ev th{border:1px solid #e2e8f0;padding:4px 6px;vertical-align:top;text-align:left;font-size:13px}
#dh-ev .ok{color:#15803d;font-weight:700}#dh-ev .near{color:#b45309;font-weight:700}#dh-ev .bad{color:#b91c1c;font-weight:700}
#dh-ev .acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}#dh-ev .acts button{font:inherit;padding:5px 12px;border-radius:8px;border:1px solid #1e4e8c;background:#fff;color:#1e4e8c;cursor:pointer}
#dh-ev .acts button.p{background:#1e4e8c;color:#fff}#dh-ev .muted{color:#64748b;font-size:12px}`;
  document.head.appendChild(css);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const cls = v => /✖|নেই/.test(v) ? 'bad' : /≈/.test(v) ? 'near' : /✔/.test(v) ? 'ok' : 'muted';
  const head = () => `<header><b>জন্ম নিবন্ধন যাচাই${q.items.length > 1 ? ` — ${toBn(Math.min(q.i + 1, q.items.length))}/${toBn(q.items.length)}` : ''}</b><button type="button" data-a="close" title="বন্ধ" aria-label="বন্ধ">✕</button></header>`;
  function show(html) { panel.innerHTML = head() + `<div class="b">${html}</div>`; if (!panel.isConnected) document.body.appendChild(panel); }
  panel.addEventListener('click', e => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    const k = a.dataset.a;
    if (k === 'close') { panel.remove(); if (q.i >= q.items.length || q.single) sessionStorage.removeItem(KEY); }
    if (k === 'next') { q.i++; save(); if (q.i >= q.items.length) summary(); else location.href = '/'; }
    if (k === 'again') { save(); location.href = '/'; }
    if (k === 'skip') { q.res[q.i] = {skipped: true}; q.i++; save(); if (q.i >= q.items.length) summary(); else fillForm(); }
    if (k === 'end') { sessionStorage.removeItem(KEY); panel.remove(); }
  });

  const who = it => `${esc(it.name || it.en || 'সদস্য')}${it.rel ? ` <span class="muted">(${esc(it.rel)})</span>` : ''}`;
  function fillForm() {
    const it = cur();
    const set = (el, v) => {
      if (!el || !v) return;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', {bubbles: true})); el.dispatchEvent(new Event('change', {bubbles: true}));
    };
    let tries = 0;
    const go = () => {
      const u = document.getElementById('ubrn'), d = document.getElementById('BirthDate'), c = document.getElementById('CaptchaInputText');
      if (!u || !d) { if (++tries < 40) setTimeout(go, 150); return; }
      set(u, en(it.brn)); set(d, en(it.dob));
      if (c) { c.value = ''; c.focus(); }
      show(`<p>${who(it)}</p><p>নম্বর <b>${toBn(it.brn)}</b> · জন্ম তারিখ <b>${toBn(it.dob)}</b> বসানো হয়েছে।</p>
        <p><b>ক্যাপচা লিখে Search চাপুন</b> — ফল এলে নাম, জন্ম তারিখ, পিতা ও মাতার নাম ফ্যামিলি কার্ডের তথ্যের সাথে মিলিয়ে দেখানো হবে।</p>
        ${q.items.length > 1 ? '<div class="acts"><button type="button" data-a="skip">এই জন বাদ দিন →</button></div>' : ''}`);
    };
    go();
  }
  function compare(r) {
    const it = cur();
    const rows = [
      ['নাম', twoWay(it.name, it.en, r.name), [it.name, it.en].filter(Boolean).join(' / '), r.name.join(' / ')],
      ['জন্ম তারিখ', !it.dob || !dobOf(r.dob) ? '—' : en(it.dob) === dobOf(r.dob) ? '✔' : '✖', toBn(it.dob || ''), r.dob.join(' / ')],
      ['পিতার নাম', twoWay(it.father, it.fatherEn, r.father), [it.father, it.fatherEn].filter(Boolean).join(' / '), r.father.join(' / ')],
      ['মাতার নাম', twoWay(it.mother, it.motherEn, r.mother), [it.mother, it.motherEn].filter(Boolean).join(' / '), r.mother.join(' / ')],
    ];
    q.res[q.i] = {who: it.name || it.en || it.brn, rel: it.rel || '', rows: rows.map(x => [x[0], x[1]])};
    save();
    const last = q.i >= q.items.length - 1;
    show(`<p>${who(it)}</p>
      <table><tr><th></th><th>ফ্যামিলি কার্ড</th><th>জন্ম নিবন্ধন</th><th></th></tr>
      ${rows.map(([k, v, a, b]) => `<tr><th>${k}</th><td>${esc(a) || '<span class="muted">—</span>'}</td><td>${esc(b) || '<span class="muted">—</span>'}</td><td class="${cls(v)}">${v}</td></tr>`).join('')}</table>
      <p class="muted">✔ হুবহু এক · ≈ প্রায় এক (বানানে সামান্য তফাত) · ✖ ভিন্ন · নেই = জন্ম নিবন্ধনে এই নাম নেই · বাং/ইং = বাংলা ও ইংরেজি আলাদা ফল — ভিন্ন হলে আবেদনে সংশোধন দরকার কি না দেখুন।</p>
      <div class="acts">${last ? '<button type="button" class="p" data-a="next">শেষ — সারাংশ</button>' : '<button type="button" class="p" data-a="next">পরের জন →</button>'}<button type="button" data-a="again">আবার খুঁজুন</button></div>`);
  }
  function summary() {
    const res = q.res || [];
    show(`<p><b>সারাংশ</b>${q.app ? ` — আবেদন ${toBn(q.app)}` : ''}</p>
      <table><tr><th>সদস্য</th><th>নাম</th><th>জন্ম</th><th>পিতা</th><th>মাতা</th></tr>
      ${q.items.map((it, k) => { const r = res[k]; if (!r || r.skipped) return `<tr><td>${who(it)}</td><td colspan="4" class="muted">${r && r.skipped ? 'বাদ দেওয়া' : 'খোঁজা হয়নি'}</td></tr>`;
        return `<tr><td>${who(it)}</td>${r.rows.map(x => `<td class="${cls(x[1])}">${x[1]}</td>`).join('')}</tr>`; }).join('')}</table>
      <div class="acts"><button type="button" class="p" data-a="end">শেষ</button></div>`);
    // tell the family-card tab that opened this one (it may keep the result with the application)
    try { if (window.opener) window.opener.postMessage({dhEverifyDone: {app: q.app || '', res}}, 'https://fc.bhata.gov.bd'); } catch (e) { /* ignore */ }
  }

  const start = () => {
    if (q.i >= q.items.length) return summary();
    const r = readResult();
    if (r) return compare(r);
    if (document.getElementById('ubrn')) {
      // back on the form after a Search: wrong captcha or "not found" — say so, keep the same person
      const t = document.body.innerText;
      if (q.tried === q.i && /not\s*found|no\s*record|invalid|wrong|পাওয়া\s*যায়নি|সঠিক\s*নয়|ভুল/i.test(t)) {
        fillForm();
        panel.querySelector('.b').insertAdjacentHTML('afterbegin', '<p class="bad">আগের খোঁজায় ফল আসেনি — ক্যাপচা ঠিক ছিল কি না, অথবা নম্বর/তারিখ দেখে আবার চাপুন।</p>');
      } else fillForm();
      q.tried = q.i; save();
      return;
    }
    show(`<p>${who(cur())}</p><p class="muted">এই পাতায় ফলাফল চেনা গেল না।</p><div class="acts"><button type="button" class="p" data-a="next">পরের জন →</button><button type="button" data-a="again">আবার খুঁজুন</button></div>`);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true}); else start();
})();
