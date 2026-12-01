// Runs in the page's own world, before the site's code (fc.bhata.gov.bd).
// The site builds the application PDF in the browser and opens it as "blob:https://fc.bhata.gov.bd/…".
// We see every PDF blob the moment it is created and hand its bytes to the helper (capture.js) —
// no download, no file to choose. Nothing leaves the browser.
(() => {
  if (window.__dhPdfHook) return;
  window.__dhPdfHook = true;
  const H = document.documentElement;
  const origCreate = URL.createObjectURL.bind(URL);
  const origOpen = window.open;
  const isPdf = async b => {
    if (!(b instanceof Blob) || b.size < 1000) return false;
    if (/pdf/i.test(b.type)) return true;
    try { const h = new Uint8Array(await b.slice(0, 5).arrayBuffer()); return String.fromCharCode(...h) === '%PDF-'; } catch (e) { return false; }
  };
  const pdfUrls = new Set();
  const send = async (blob, src, url) => {
    try {
      const buf = await blob.arrayBuffer();
      window.postMessage({dhPdfBytes: buf, dhPdfSrc: src, dhPdfUrl: url || ''}, location.origin, [buf]);
    } catch (e) { window.postMessage({dhPdfError: String(e && e.message || e)}, location.origin); }
  };
  URL.createObjectURL = function (obj) {
    const url = origCreate(obj);
    isPdf(obj).then(ok => { if (ok) { pdfUrls.add(url); send(obj, 'blob', url); } });
    return url;
  };
  // While the helper is fetching a PDF for 🧾 চেক ("data-dh-pdf-capture" on <html>), do not open the PDF tab.
  const capturing = () => H.dataset.dhPdfCapture === '1';
  const isBlobPdf = u => typeof u === 'string' && u.startsWith('blob:') && (pdfUrls.has(u) || capturing());
  const fakeWin = () => ({closed: false, close() {}, focus() {}, blur() {}, print() {}, location: {href: ''}, document: {write() {}, writeln() {}, close() {}, open() {}, title: ''}});
  window.open = function (u, ...rest) {
    if (capturing() && isBlobPdf(String(u || ''))) return fakeWin();
    return origOpen.call(window, u, ...rest);
  };
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (capturing() && isBlobPdf(this.href)) return;
    return origClick.call(this);
  };
  // ───────── list totals ─────────
  // The site's table asks its server for one page (e.g. 50 rows). We remember that request, and when the helper asks,
  // repeat it for every page (500 rows at a time) with the same login headers, so counts can cover the whole list.
  // Nothing is changed on the server: these are the same read requests the table itself makes.
  const PER = ['per_page', 'perPage', 'limit', 'size', 'page_size', 'pageSize', 'length', 'rowsPerPage', 'itemsPerPage', 'take'];
  const PAGE = ['page', 'pageNo', 'page_no', 'current_page', 'currentPage', 'pageNumber', 'page_number'];
  const OFFSET = ['offset', 'start', 'skip'];
  const origFetch = window.fetch.bind(window);
  const lists = new Map();            // key → {req, total, where, perKey, pageKey, offKey}
  const findList = json => {
    let best = null;
    const seen = new Set();
    const walk = (o, d) => {
      if (!o || typeof o !== 'object' || d > 4 || seen.has(o)) return;
      seen.add(o);
      if (Array.isArray(o)) { if (o.length && o.every(x => x && typeof x === 'object' && !Array.isArray(x)) && (!best || o.length > best.length)) best = o; return; }
      for (const k in o) walk(o[k], d + 1);
    };
    walk(json, 0);
    let total = null;
    const tw = (o, d) => {
      if (!o || typeof o !== 'object' || Array.isArray(o) || d > 3) return;
      for (const k in o) {
        if (total == null && /^(total|totalItems|total_items|totalCount|total_count|recordsTotal|recordsFiltered|totalRecords|total_records|count)$/i.test(k) && typeof o[k] === 'number') total = o[k];
        else tw(o[k], d + 1);
      }
    };
    tw(json, 0);
    return best ? {items: best, total} : null;
  };
  // where the page size / page number live: the address (?page=&per_page=) or a JSON body
  const locate = (url, body) => {
    const u = new URL(url, location.href);
    const qk = [...u.searchParams.keys()];
    const perKey = PER.find(k => qk.includes(k));
    if (perKey) return {where: 'query', perKey, pageKey: PAGE.find(k => qk.includes(k)), offKey: OFFSET.find(k => qk.includes(k))};
    let b = null; try { b = body ? JSON.parse(body) : null; } catch (e) { /* not JSON */ }
    if (b && typeof b === 'object') {
      const bk = Object.keys(b), per = PER.find(k => bk.includes(k));
      if (per) return {where: 'body', perKey: per, pageKey: PAGE.find(k => bk.includes(k)), offKey: OFFSET.find(k => bk.includes(k))};
    }
    return null;
  };
  const listKey = (req, loc) => {
    const u = new URL(req.url, location.href);
    [loc.perKey, loc.pageKey, loc.offKey].forEach(k => k && u.searchParams.delete(k));
    let b = req.body || '';
    if (loc.where === 'body') { try { const o = JSON.parse(b); [loc.perKey, loc.pageKey, loc.offKey].forEach(k => k && delete o[k]); b = JSON.stringify(o); } catch (e) { /* keep */ } }
    return req.method + ' ' + u.href + ' ' + b;
  };
  function inspect(req, resp) {
    const loc = locate(req.url, req.body);
    if (!loc) return;
    let json = resp;
    if (typeof resp === 'string') { try { json = JSON.parse(resp); } catch (e) { return; } }
    const L = json && findList(json);
    if (!L || L.total == null) return;
    const key = listKey(req, loc);
    lists.set(key, {req, total: L.total, ...loc, tmpl: json});
    window.postMessage({dhListSeen: {key, total: L.total, n: L.items.length, path: location.pathname}}, location.origin);
  }
  // ───────── results mode ─────────
  // While name / date / চেক / সংশোধিত results are shown, the table's own list requests (next page, rows per page …)
  // are answered here from those results, in the server's own reply format — so paging stays inside the results.
  // Any other list request (a site filter changed) ends the mode and goes to the server as usual.
  let served = null;                 // {key, path, rows, tmpl, armedUntil}
  const num = v => { const n = parseInt(v, 10); return isNaN(n) ? null : n; };
  function pageOf(req, loc) {
    const u = new URL(req.url, location.href);
    let src = u.searchParams, get = k => src.get(k);
    if (loc.where === 'body') { let b = {}; try { b = JSON.parse(req.body || '{}'); } catch (e) { /* ignore */ } get = k => b[k]; }
    const per = num(get(loc.perKey)) || 50;
    const page = loc.pageKey ? (num(get(loc.pageKey)) || 1) : loc.offKey ? Math.floor((num(get(loc.offKey)) || 0) / per) + 1 : 1;
    return {page, per};
  }
  function serveFor(req) {
    if (!served) return null;
    const loc = locate(req.url, req.body);
    if (!loc) return null;
    const key = listKey(req, loc), path = new URL(req.url, location.href).pathname;
    if (key !== served.key) {
      // the first request right after the helper pressed অনুসন্ধান belongs to the results, even if it looks a bit different
      if (Date.now() < served.armedUntil && path === served.path) served.key = key;
      else { served = null; window.postMessage({dhServedEnd: true}, location.origin); return null; }
    }
    served.armedUntil = 0;
    const {page, per} = pageOf(req, loc), n = served.rows.length;
    const json = JSON.parse(JSON.stringify(served.tmpl));
    const L = findList(json);
    if (!L) return null;
    L.items.length = 0;
    served.rows.slice((page - 1) * per, page * per).forEach(r => L.items.push(r));
    const fix = (o, d) => {
      if (!o || typeof o !== 'object' || Array.isArray(o) || d > 4) return;
      for (const k in o) {
        const v = o[k];
        if (typeof v === 'number') {
          if (/^(total|totalItems|total_items|totalCount|total_count|recordsTotal|recordsFiltered|totalRecords|total_records|count)$/i.test(k)) o[k] = n;
          else if (/^(last_?page|lastPage|total_?pages|totalPages|page_count)$/i.test(k)) o[k] = Math.max(1, Math.ceil(n / per));
          else if (/^(current_?page|currentPage|page)$/i.test(k)) o[k] = page;
          else if (/^(per_?page|perPage|page_size|pageSize|limit)$/i.test(k)) o[k] = per;
          else if (/^from$/i.test(k)) o[k] = n ? (page - 1) * per + 1 : 0;
          else if (/^to$/i.test(k)) o[k] = Math.min(page * per, n);
        } else fix(v, d + 1);
      }
    };
    fix(json, 0);
    return JSON.stringify(json);
  }
  function fakeXhr(x, text, url) {
    setTimeout(() => {
      const def = (k, v) => Object.defineProperty(x, k, {configurable: true, get: () => v});
      def('readyState', 4); def('status', 200); def('statusText', 'OK'); def('responseURL', new URL(url, location.href).href);
      def('responseText', text);
      def('response', x.responseType === 'json' ? JSON.parse(text) : text);
      x.getAllResponseHeaders = () => 'content-type: application/json\r\n';
      x.getResponseHeader = h => /content-type/i.test(h) ? 'application/json' : null;
      ['readystatechange', 'load', 'loadend'].forEach(t => x.dispatchEvent(new ProgressEvent(t)));
    }, 15);
  }
  window.addEventListener('message', e => {
    if (e.source === window && e.data && e.data.dhShowClear) served = null;
  });
  // the site's own data for the list (the page shown, the results shown, everything fetched): for the print list
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || !e.data.dhItems) return;
    const {key, req} = e.data.dhItems;
    const out = [];
    try {
      const L = lists.get(key), t = L && L.tmpl && findList(L.tmpl);
      if (t) out.push(...t.items);
      if (served) out.push(...served.rows);
      const c = allCache.get(key); if (c) out.push(...c.items);
    } catch (err) { /* nothing known */ }
    let items = [];
    try { items = JSON.parse(JSON.stringify(out)); } catch (err) { items = []; }
    window.postMessage({dhItemsReply: {req, items}}, location.origin);
  });

  const XP = XMLHttpRequest.prototype, xOpen = XP.open, xSend = XP.send, xSet = XP.setRequestHeader;
  XP.open = function (m, u) { this.__dh = {method: String(m || 'GET').toUpperCase(), url: String(u), headers: {}}; return xOpen.apply(this, arguments); };
  XP.setRequestHeader = function (k, v) { if (this.__dh) this.__dh.headers[k] = v; return xSet.apply(this, arguments); };
  XP.send = function (body) {
    const d = this.__dh;
    if (d) {
      d.body = typeof body === 'string' ? body : null;
      d.cred = this.withCredentials;
      let fake = null;
      try { fake = serveFor(d); } catch (e) { fake = null; }
      if (fake != null) { fakeXhr(this, fake, d.url); return; }          // results mode: answered from the results
      this.addEventListener('load', () => {
        try {
          if (this.status !== 200) return;
          if (this.responseType === 'blob' || this.responseType === 'arraybuffer') { pdfSeen(d, this.response, this.getResponseHeader('content-type')); return; }
          const r = this.responseType === 'json' ? this.response : (this.responseType === '' || this.responseType === 'text') ? this.responseText : null;
          if (r) inspect(d, r);
        } catch (e) { /* not a list */ }
      });
    }
    return xSend.apply(this, arguments);
  };
  window.fetch = function (input, init) {
    let req = null;
    try {
      const url = typeof input === 'string' ? input : input.url;
      const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      const h = {};
      const hs = (init && init.headers) || (input && input.headers);
      if (hs) new Headers(hs).forEach((v, k) => { h[k] = v; });
      req = {method, url, headers: h, body: init && typeof init.body === 'string' ? init.body : null, cred: init && init.credentials === 'include'};
      try { rememberAuth(req); } catch (e) { /* defined below */ }
      const fake = serveFor(req);
      if (fake != null) return Promise.resolve(new Response(fake, {status: 200, headers: {'Content-Type': 'application/json'}}));
    } catch (e) { /* ignore */ }
    const p = origFetch(input, init);
    try {
      if (req) p.then(r => {
        if (!r.ok) return;
        if (/pdf|octet-stream/i.test(r.headers.get('content-type') || '')) r.clone().blob().then(b => pdfSeen(req, b, r.headers.get('content-type'))).catch(() => {});
        else if (locate(req.url, req.body)) r.clone().text().then(t => inspect(req, t)).catch(() => {});
      }).catch(() => {});
    } catch (e) { /* ignore */ }
    return p;
  };

  // ───────── the PDF request itself ─────────
  // The application PDF is made on the server; "আবেদন ডাউনলোড করুন" just asks for it. When such a request is seen
  // (on a preview page), its address is handed to the helper, which learns where the PDF of ANY application comes from.
  // Later the list tab asks for PDFs directly (no preview tab), with the same login headers as its own list requests.
  let lastAuth = null;                                   // headers of the latest API request of this tab (login token etc.)
  function pdfSeen(req, data, ctype) {
    const done = isPdfData => { if (isPdfData) window.postMessage({dhPdfReqSeen: {method: req.method, url: new URL(req.url, location.href).href, body: req.body || null}}, location.origin); };
    try {
      if (/pdf/i.test(ctype || '')) return done(true);
      const b = data instanceof Blob ? data : new Blob([data]);
      b.slice(0, 5).arrayBuffer().then(h => done(String.fromCharCode(...new Uint8Array(h)) === '%PDF-')).catch(() => {});
    } catch (e) { /* ignore */ }
  }
  const rememberAuth = req => { if (req && req.headers && Object.keys(req.headers).some(k => /authori|token|x-/i.test(k))) lastAuth = {headers: req.headers, cred: req.cred}; };
  const _xs = XP.send;
  XP.send = function () { try { rememberAuth(this.__dh); } catch (e) { /* ignore */ } return _xs.apply(this, arguments); };
  window.addEventListener('message', async e => {
    if (e.source !== window || !e.data || !e.data.dhFetchPdf) return;
    const {req, url, method, body} = e.data.dhFetchPdf;
    const reply = o => window.postMessage({dhPdfFetched: {req, ...o}}, location.origin);
    try {
      const L = [...lists.values()].pop();               // the list request carries the login headers
      const auth = lastAuth || (L ? {headers: L.req.headers, cred: L.req.cred} : {headers: {}, cred: false});
      const r = await origFetch(url, {method: method || 'GET', headers: auth.headers, body: method && method !== 'GET' ? body : undefined, credentials: auth.cred ? 'include' : 'same-origin'});
      if (!r.ok) return reply({error: 'HTTP ' + r.status});
      const buf = await r.arrayBuffer();
      if (String.fromCharCode(...new Uint8Array(buf.slice(0, 5))) !== '%PDF-') return reply({error: 'not a PDF'});
      window.postMessage({dhPdfFetched: {req, buf}}, location.origin, [buf]);
    } catch (err) { reply({error: String(err && err.message || err)}); }
  });
  // ───────── the application's own data (no PDF at all) ─────────
  // The preview page (and its PDF) is drawn from one JSON answer: …/family-card/applications/applied/<id>.
  // The list tab asks for it directly with its own login headers; the labels of coded fields (gender, literacy, …)
  // come from the site's public lookup lists (…/global/lookup/get/<type>).
  const apiBase = () => {
    const L = [...lists.values()].pop();
    try { if (L) return new URL(L.req.url, location.href).origin; } catch (e) { /* ignore */ }
    return 'https://familycard-api.bhata.gov.bd';
  };
  const authOf = () => {
    const L = [...lists.values()].pop();
    return lastAuth || (L ? {headers: L.req.headers, cred: L.req.cred} : {headers: {}, cred: false});
  };
  // ✔ যাচাইকৃত / ✖ প্রত্যাখ্যাত straight from খানা নিরীক্ষা: the same request the site's own যাচাই window sends
  // (PATCH …/applied/<id>/verify {verified: 1|0, comment}), with this page's login. The application's current state is
  // read first, and the site's own rules are kept: a comment for a rejection, and no second rejection.
  window.addEventListener('message', async e => {
    if (e.source !== window || !e.data || !e.data.dhVerifyApp) return;
    const {req, pid, verified, comment, readOnly, rejectAllowed} = e.data.dhVerifyApp;
    const reply = o => window.postMessage({dhVerified: {req, ...o}}, location.origin);
    try {
      const a = authOf();
      const url = apiBase() + '/api/v1/family-card/applications/applied/' + encodeURIComponent(pid);
      // the state (verified, reject_count) is in the LIST rows, not in the application's own data: the page of the
      // list the site showed last, else the whole list (fetched as the table does it; kept a minute)
      const pick = items => (items || []).find(x => x && String(x.id) === String(pid));
      let row = null;
      for (const L of [...lists.values()].reverse()) { const f = findList(L.tmpl); row = f && pick(f.items); if (row) break; }
      if (!row || !readOnly) for (const k of [...lists.keys()].reverse()) { try { const r2 = pick(await fetchAll(k)); if (r2) { row = r2; break; } } catch (err) { /* next list */ } }
      if (!row) return reply({error: 'notinlist'});
      const now = {verified: row.verified == null ? null : +row.verified, rejectCount: +(row.reject_count || 0)};
      if (readOnly) return reply({ok: true, now});
      if (verified !== 0 && verified !== 1) return reply({error: 'bad'});
      if (verified === 0 && !String(comment || '').trim()) return reply({error: 'comment', now});
      // the list page asks the site's own rule first (content.js siteBlocksReject); without its yes, the known rule
      if (verified === 0 && now.rejectCount >= 1 && !rejectAllowed) return reply({error: 'reject_used', now});
      const r = await origFetch(url + '/verify', {method: 'PATCH', credentials: a.cred ? 'include' : 'same-origin',
        headers: {...(a.headers || {}), 'Content-Type': 'application/json', Accept: 'application/json'},
        body: JSON.stringify({verified, comment: String(comment || '').trim()})});
      let msg = ''; try { const t = await r.json(); msg = t && (t.message || t.msg) || ''; } catch (err) { /* no body */ }
      if (!r.ok) return reply({error: 'HTTP ' + r.status, msg});
      row.verified = verified; if (verified === 0) row.reject_count = now.rejectCount + 1;
      reply({ok: true, msg, now: {verified, rejectCount: now.rejectCount + (verified === 0 ? 1 : 0)}});
    } catch (err) { reply({error: String(err && err.message || err)}); }
  });
  window.addEventListener('message', async e => {
    if (e.source !== window || !e.data || !(e.data.dhFetchApp || e.data.dhFetchLookups)) return;
    if (e.data.dhFetchApp) {
      const {req, pid} = e.data.dhFetchApp;
      try {
        const a = authOf();
        const r = await origFetch(apiBase() + '/api/v1/family-card/applications/applied/' + encodeURIComponent(pid) + '?lang=bn',
          {headers: a.headers, credentials: a.cred ? 'include' : 'same-origin'});
        if (!r.ok) return window.postMessage({dhAppFetched: {req, error: 'HTTP ' + r.status}}, location.origin);
        const text = await r.text();
        window.postMessage({dhAppFetched: {req, text, base: apiBase()}}, location.origin);
      } catch (err) { window.postMessage({dhAppFetched: {req, error: String(err && err.message || err)}}, location.origin); }
      return;
    }
    const {req, types} = e.data.dhFetchLookups, out = {};
    await Promise.all((types || []).map(async t => {
      try {
        const r = await origFetch(apiBase() + '/api/v1/global/lookup/get/' + t + '?lang=bn');
        const j = await r.json();
        const arr = Array.isArray(j) ? j : (j && Array.isArray(j.data) ? j.data : []);
        out[t] = {};
        arr.forEach(x => { if (x && x.id != null) out[t][x.id] = x.value_bn || x.name_bn || x.value_en || x.name_en || ''; });
      } catch (err) { /* this list stays unknown */ }
    }));
    window.postMessage({dhLookups: {req, out}}, location.origin);
  });
  // repeat the remembered request for every page
  const allCache = new Map();
  async function fetchAll(key) {
    const L = lists.get(key);
    if (!L) return null;
    const c = allCache.get(key);
    if (c && Date.now() - c.at < 60000) return c.items;
    const PERN = 500, pages = Math.ceil(L.total / PERN);
    const pageKey = L.pageKey || (L.offKey ? null : 'page');   // no page field seen: the usual 'page'
    const one = async page => {
      const u = new URL(L.req.url, location.href);
      let body = L.req.body;
      const set = (o, k, v) => { if (!k) return; if (o instanceof URLSearchParams) o.set(k, String(v)); else o[k] = v; };
      if (L.where === 'query') {
        set(u.searchParams, L.perKey, PERN); set(u.searchParams, pageKey, page); set(u.searchParams, L.offKey, (page - 1) * PERN);
      } else {
        const o = JSON.parse(body || '{}');
        set(o, L.perKey, PERN); set(o, pageKey, page); set(o, L.offKey, (page - 1) * PERN);
        body = JSON.stringify(o);
      }
      const r = await origFetch(u.href, {method: L.req.method, headers: L.req.headers, body: L.req.method === 'GET' ? undefined : body, credentials: L.req.cred ? 'include' : 'same-origin'});
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const f = findList(await r.json());
      return f ? f.items : [];
    };
    const items = [];
    for (let p = 1; p <= pages && p <= 40; p += 2) {
      const got = await Promise.all([one(p), p + 1 <= pages ? one(p + 1) : Promise.resolve([])]);
      got.forEach(g => items.push(...g));
    }
    allCache.set(key, {at: Date.now(), items});
    return items;
  }
  window.addEventListener('message', async e => {
    if (e.source !== window || !e.data || !e.data.dhListFetchAll) return;
    const key = e.data.dhListFetchAll;
    try {
      const items = await fetchAll(key);
      window.postMessage({dhListAll: {key, items: items ? JSON.parse(JSON.stringify(items)) : null}}, location.origin);
    } catch (err) { window.postMessage({dhListAll: {key, items: null, error: String(err && err.message || err)}}, location.origin); }
  });

  // ───────── show chosen rows in the site's own table ─────────
  // Name search / "সংশোধিত" results come from the whole list (all pages). They are put into the table's own data,
  // so the site draws them itself — same look, same buttons. Pressing the site's অনুসন্ধান brings the normal list back.
  function tableOwner() {
    const el = document.querySelector('.family-card-main .v-data-table') || document.querySelector('.v-data-table');
    let t = el && el.__vue__;
    while (t && !(t.$options && t.$options.propsData && 'items' in t.$options.propsData)) t = t.$parent;
    // Vuetify nests v-data inside v-data-table: climb to the outermost component that is handed the same rows
    while (t && t.$parent && t.$parent.$options && t.$parent.$options.propsData && t.$parent.$options.propsData.items === t.items) t = t.$parent;
    if (!t || !t.$vnode || !t.$vnode.context) return null;
    const owner = t.$vnode.context;
    // where the table's rows live in the page component: a data field, or a field of an object in its data
    let set = null;
    for (const k of Object.keys(owner.$data || {})) {
      if (owner[k] === t.items) { set = v => { owner[k] = v; }; break; }
      const o = owner[k];
      if (o && typeof o === 'object' && !Array.isArray(o)) {
        const k2 = Object.keys(o).find(x => o[x] === t.items);
        if (k2) { set = v => { o[k2] = v; }; break; }
      }
    }
    if (!set) return null;
    let setLen = () => {};
    const len = t.serverItemsLength;
    if (typeof len === 'number' && len >= 0) {
      for (const k of Object.keys(owner.$data || {})) {
        if (owner[k] === len) { setLen = v => { owner[k] = v; }; break; }
        const o = owner[k];
        if (o && typeof o === 'object' && !Array.isArray(o)) { const k2 = Object.keys(o).find(x => o[x] === len && /total|length|count/i.test(x)); if (k2) { setLen = v => { o[k2] = v; }; break; } }
      }
    }
    return {set, setLen, t, owner};
  }
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || !e.data.dhShowRows) return;
    const {key, idx, req} = e.data.dhShowRows;
    let ok = false;
    try {
      const c = allCache.get(key), T = c && tableOwner();
      if (T) {
        const rows = idx.map(i => c.items[i]).filter(Boolean);
        const L = lists.get(key);
        const per = L ? pageOf(L.req, L).per : 50;
        // results mode: page 1 now; every later page request of the table is answered from these rows
        served = L && L.tmpl ? {key, path: new URL(L.req.url, location.href).pathname, rows, tmpl: L.tmpl, armedUntil: Date.now() + 4000} : null;
        T.set(served ? rows.slice(0, per) : rows); T.setLen(rows.length);
        // back to page 1 if the table was further on (the page change is answered from the results too)
        const opt = T.t.options;
        if (served && opt && opt.page > 1) {
          const k = Object.keys(T.owner.$data || {}).find(x => T.owner[x] === opt);
          if (k) T.owner[k].page = 1;
        }
        ok = true;
      }
    } catch (err) { ok = false; }
    window.postMessage({dhShownRows: {req, ok}}, location.origin);
  });

  // a pasted blob link: read it here, where it was made
  window.addEventListener('message', async e => {
    if (e.source !== window || !e.data || !e.data.dhFetchBlob) return;
    const url = e.data.dhFetchBlob;
    try {
      const r = await fetch(url);
      const b = await r.blob();
      if (await isPdf(b)) send(b, 'link', url);
    } catch (err) { /* made in another tab, or already released */ }
  });
})();
