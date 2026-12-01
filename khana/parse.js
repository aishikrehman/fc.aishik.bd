// Reads a whole ISPMIS family-card application PDF (all pages) into one structured object.
// Needs pdf.js (pdfjsLib) and bnfix.js (KN_BN).
(() => {
  const BN = '০১২৩৪৫৬৭৮৯';
  const digits = s => String(s ?? '').replace(/[০-৯]/g, d => BN.indexOf(d));
  const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  const num = s => { const m = digits(s).replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
  const NA = v => !v || /^(প্রযোজ্য নয়|নেই|N\/A|-)$/i.test(norm(v));
  const MONTHS = [['জানু', 0], ['ফেব্রু', 1], ['মার্চ', 2], ['এপ্রি', 3], ['মে', 4], ['জুন', 5], ['জুলা', 6], ['আগ', 7], ['সেপ্টে', 8], ['অক্টো', 9], ['নভে', 10], ['ডিসে', 11],
    ['Jan', 0], ['Feb', 1], ['Mar', 2], ['Apr', 3], ['May', 4], ['Jun', 5], ['Jul', 6], ['Aug', 7], ['Sep', 8], ['Oct', 9], ['Nov', 10], ['Dec', 11]];
  // "২৫ ফেব্রু ১৯৯২" → {y,m,d,valid}; months matched by stem (জুলাই ≠ জুন)
  function parseDob(s) {
    s = digits(norm(s));
    const m = s.match(/^(\d{1,2})\s+(\S+)\s+(\d{4})$/);
    let d, mo, y;
    if (m) {
      d = +m[1]; y = +m[3];
      const hit = MONTHS.filter(([b]) => m[2].startsWith(b)).sort((a, b) => b[0].length - a[0].length)[0];
      if (!hit) return null;
      mo = hit[1];
    } else {
      const n = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/) || s.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!n) return null;
      if (n[1].length === 4) { y = +n[1]; mo = +n[2] - 1; d = +n[3]; } else { d = +n[1]; mo = +n[2] - 1; y = +n[3]; }
    }
    const t = new Date(y, mo, d);
    return {y, m: mo, d, t: t.getTime(), valid: t.getFullYear() === y && t.getMonth() === mo && t.getDate() === d};
  }
  // "২৯-১১-২০২৬ ০৫:৩৯ পিএম" → time in ms (local)
  function parseStamp(s) {
    const m = digits(norm(s)).match(/(\d{1,2})-(\d{1,2})-(\d{4})\s+(\d{1,2}):(\d{2})\s*(এএম|পিএম|AM|PM)?/i);
    if (!m) return null;
    let h = +m[4];
    const pm = /পিএম|PM/i.test(m[6] || ''), am = /এএম|AM/i.test(m[6] || '');
    if (pm && h < 12) h += 12;
    if (am && h === 12) h = 0;
    return new Date(+m[3], +m[2] - 1, +m[1], h, +m[5]).getTime();
  }
  const ageAt = (dob, at) => {
    if (!dob || !dob.valid || !at) return null;
    const a = new Date(at);
    let y = a.getFullYear() - dob.y;
    if (a.getMonth() < dob.m || (a.getMonth() === dob.m && a.getDate() < dob.d)) y--;
    return y;
  };

  const HEADERS = [
    ['program', /^কার্যক্রমের তথ্য$/], ['photos', /^ছবি ও নথিপত্র$/], ['personal', /^ব্যক্তিগত তথ্য$/],
    ['address', /^স্থায়ী ঠিকানা$/], ['bank', /^ব্যাংক\s*\/\s*এমএফএস তথ্য$/], ['pmt', /^পিএমটি তথ্য$/],
    ['extra', /^অতিরিক্ত ভাতার তথ্য$/], ['members', /^পরিবারের সদস্য$/], ['money', /^অর্থ ব্যবহার$/],
    ['entry', /^এন্ট্রি ব্যবহারকারীর তথ্য$/], ['nominee', /^নমিনি/],
  ];
  const isLabelX = x => (x >= 30 && x < 62) || (x >= 290 && x < 315);

  // pdf.js text → rows of cells (page, y, x, text), Bangla repaired
  async function readRows(pdfjsLib, data, worker) {
    const doc = await pdfjsLib.getDocument({data, worker: worker || undefined, isEvalSupported: false, disableFontFace: true, useSystemFonts: false}).promise;
    const meta = await doc.getMetadata().catch(() => ({info: {}}));
    const rows = [];
    let images = 0, page1Images = 0, imgBoxes = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const pg = await doc.getPage(p);
      const tc = await pg.getTextContent();
      try {
        if (p > 1) throw 0;                               // pictures are only on page 1: skip the slow drawing list elsewhere
        const ops = await pg.getOperatorList();
        const O = pdfjsLib.OPS;
        const n = ops.fnArray.filter(f => f === O.paintImageXObject || f === O.paintJpegXObject || f === O.paintInlineImageXObject).length;
        images += n; if (p === 1) page1Images = n;
        if (p === 1) imgBoxes = imageBoxes(ops, O, pg);
      } catch (e) { /* images are optional */ }
      const byY = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const y = it.transform[5], x = it.transform[4];
        if (y < 45) continue;                                   // footer: printed time, page number, copyright
        let r = byY.find(r => Math.abs(r.y - y) <= 2.5);
        if (!r) { r = {page: p, y, cells: []}; byY.push(r); }
        r.cells.push({x, text: norm(self.KN_BN.fixBn(it.str))});
      }
      // the footer line also carries the PDF's own "prepared at" time
      const foot = tc.items.find(it => /[\d০-৯]/.test(it.str) && /:/.test(it.str) && it.transform[5] < 45 && it.transform[4] < 100);
      if (foot && p === 1) rows.footer = norm(self.KN_BN.fixBn(foot.str));
      byY.sort((a, b) => b.y - a.y).forEach(r => { r.cells.sort((a, b) => a.x - b.x); rows.push(r); });
    }
    const out = {rows, meta: meta.info || {}, pages: doc.numPages, images, page1Images, footer: rows.footer, photos: matchPhotos(imgBoxes, rows)};
    try { doc.destroy(); } catch (e) { /* ignore */ }      // free it: hundreds of checks must not pile up in memory
    return out;
  }

  // ── photos: where each picture sits on page 1, matched to the caption printed just below it ──
  function imageBoxes(ops, O, pg) {
    const out = [], stack = [];
    let ctm = [1, 0, 0, 1, 0, 0];
    const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    ops.fnArray.forEach((f, i) => {
      const a = ops.argsArray[i];
      if (f === O.save) stack.push(ctm.slice());
      else if (f === O.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
      else if (f === O.transform) ctm = mul(ctm, a);
      else if (f === O.paintImageXObject || f === O.paintJpegXObject) {
        let obj = null;
        try { obj = pg.objs.has(a[0]) ? pg.objs.get(a[0]) : (pg.commonObjs.has(a[0]) ? pg.commonObjs.get(a[0]) : null); } catch (e) { /* not ready */ }
        out.push({x: ctm[4], y: ctm[5], w: ctm[0], h: ctm[3], obj});
      }
    });
    return out;
  }
  // a small JPEG (data: address) of a decoded pdf.js image; only in a browser page
  function toDataUrl(obj) {
    if (!obj || typeof document === 'undefined') return '';
    try {
      const W = obj.width, Hh = obj.height, c = document.createElement('canvas');
      c.width = W; c.height = Hh;
      const g = c.getContext('2d');
      if (obj.bitmap) g.drawImage(obj.bitmap, 0, 0);
      else if (obj.data) {
        const id = g.createImageData(W, Hh), d = obj.data;
        if (obj.kind === 3) id.data.set(d.subarray ? d.subarray(0, W * Hh * 4) : d);
        else if (obj.kind === 2) for (let s = 0, t = 0; t < W * Hh * 4; s += 3, t += 4) { id.data[t] = d[s]; id.data[t + 1] = d[s + 1]; id.data[t + 2] = d[s + 2]; id.data[t + 3] = 255; }
        else return '';
        g.putImageData(id, 0, 0);
      } else return '';
      const k = Math.min(1, 420 / Math.max(W, Hh));
      if (k < 1) { const c2 = document.createElement('canvas'); c2.width = Math.round(W * k); c2.height = Math.round(Hh * k); c2.getContext('2d').drawImage(c, 0, 0, c2.width, c2.height); return c2.toDataURL('image/jpeg', 0.82); }
      return c.toDataURL('image/jpeg', 0.82);
    } catch (e) { return ''; }
  }
  function matchPhotos(boxes, rows) {
    const out = {};
    const caps = [['photo', /আবেদনকারীর ছবি/], ['sign', /স্বাক্ষর/], ['house', /বাসার ছবি/]];
    const p1 = rows.filter(r => r.page === 1);
    caps.forEach(([k, re]) => {
      let cap = null;
      p1.forEach(r => r.cells.forEach(c => { if (!cap && re.test(c.text)) cap = {x: c.x, y: r.y}; }));
      if (!cap) return;
      const b = boxes.filter(b => b.obj && cap.y < b.y + 2 && b.y - cap.y < 30 && cap.x >= b.x - 30 && cap.x <= b.x + b.w + 10)
        .sort((m, n) => (m.y - cap.y) - (n.y - cap.y))[0];
      if (b) out[k] = toDataUrl(b.obj);
    });
    return out;
  }

  function build(R) {
    const out = {sections: {}, members: [], money: {rows: [], total: null}, warnings: []};
    let sec = 'top', mem = null;
    const last = {};           // column → last label entry, for wrapped labels
    let prevY = null, prevPage = null;
    const put = (bag, key, val) => { if (!(key in bag)) bag[key] = val; else bag[key + ' #2'] = val; };
    const secBag = name => (out.sections[name] = out.sections[name] || {});
    const flushEntry = () => { Object.keys(last).forEach(k => delete last[k]); };
    for (const r of R.rows) {
      const texts = r.cells.map(c => c.text);
      const joined = texts.join(' ');
      // headers
      const hdr = HEADERS.find(([, re]) => re.test(texts[0] || ''));
      if (hdr) { sec = hdr[0]; mem = null; flushEntry(); prevY = r.y; prevPage = r.page; continue; }
      const mh = joined.match(/^সদস্য\s*([০-৯\d]+)\s*[—-]/);
      if (mh && (sec === 'members' || sec === 'extra')) {
        sec = 'members'; mem = {no: num(mh[1]), title: joined, f: {}}; out.members.push(mem); flushEntry(); prevY = r.y; prevPage = r.page; continue;
      }
      if (sec === 'money') {
        if (/ব্যবহারের খাত/.test(joined)) continue;
        const what = texts[0], amt = num(texts[1]);
        if (/^মোট$/.test(what)) out.money.total = amt;
        else if (what) out.money.rows.push({what, amt: amt ?? 0, raw: texts[1] || '', other: texts.slice(2).join(' ')});
        continue;
      }
      const gap = prevPage === r.page && prevY != null ? prevY - r.y : 99;
      prevY = r.y; prevPage = r.page;
      // label / value pairing
      const labels = r.cells.filter(c => isLabelX(c.x));
      const values = r.cells.filter(c => !isLabelX(c.x));
      if (!values.length && labels.length && gap < 15) {   // wrapped label text: add it to the label above
        labels.forEach(l => { const col = l.x < 200 ? 'L' : 'R'; if (last[col]) last[col].key += ' ' + l.text; });
        continue;
      }
      if (sec === 'top') {     // "আবেদন আইডি  ৬২৭৪…  আবেদনের তারিখ  ২৯-১১-…"
        for (let i = 0; i < texts.length - 1; i += 2) put(secBag('top'), texts[i], texts[i + 1]);
        continue;
      }
      const entries = [];
      labels.forEach(l => entries.push({x: l.x, key: l.text, val: []}));
      values.forEach(v => {
        const owner = [...entries].reverse().find(e => e.x < v.x);
        if (owner) owner.val.push(v.text); else if (sec !== 'photos') out.warnings.push('লেবেল ছাড়া মান: ' + v.text);
      });
      entries.forEach(e => {
        const col = e.x < 200 ? 'L' : 'R';
        const ent = {key: e.key, val: e.val.join(' '), col, sec, mem};
        last[col] = ent;
        (out._entries = out._entries || []).push(ent);
      });
    }
    // entries → maps (after wrapped labels are complete)
    (out._entries || []).forEach(e => {
      const key = norm(e.key);
      if (e.mem) put(e.mem.f, key, e.val);
      else if (e.sec === 'address') put(secBag(e.col === 'L' ? 'perm' : 'coll'), key, e.val);
      else put(secBag(e.sec), key, e.val);
    });
    delete out._entries;
    return out;
  }

  // look a field up by label pattern
  const pick = (bag, ...res) => {
    if (!bag) return '';
    for (const re of res) { const k = Object.keys(bag).find(k => re.test(k)); if (k) return bag[k]; }
    return '';
  };
  const yes = v => /^হ্যাঁ/.test(norm(v)) ? true : /^না$/.test(norm(v)) ? false : null;

  function structure(R, B) {
    const S = B.sections, top = S.top || {}, pr = S.program || {}, pe = S.personal || {}, pm = S.pmt || {}, ex = S.extra || {}, bk = S.bank || {}, en = S.entry || {};
    const appDate = parseStamp(pick(top, /আবেদনের তারিখ/));
    const addr = b => b && {
      division: pick(b, /^বিভাগ/), district: pick(b, /^জেলা/), upazila: pick(b, /^উপজেলা/), union: pick(b, /^ইউনিয়ন|^পৌরসভা|^সিটি/),
      wardText: pick(b, /^ওয়ার্ড/), ward: num(pick(b, /^ওয়ার্ড/)), address: pick(b, /^ঠিকানা/), post: digits(pick(b, /^পোস্ট/)).replace(/\D/g, ''),
    };
    const dob = parseDob(pick(pe, /^জন্ম তারিখ/));
    const applicant = {
      nameEn: pick(pe, /^নাম \(ইংরেজি\)/), nameBn: pick(pe, /^নাম \(বাংলা\)/), gender: pick(pe, /^লিঙ্গ/),
      nid: digits(pick(pe, /এনআইডি|জন্ম নিবন্ধন/)).replace(/\D/g, ''), nationality: pick(pe, /^জাতীয়তা/),
      mobile: digits(pick(pe, /^মোবাইল/)).replace(/\D/g, ''), email: pick(pe, /^ইমেইল/), dobText: pick(pe, /^জন্ম তারিখ/), dob,
      ageField: num(pick(pe, /^বয়স/)), age: ageAt(dob, appDate || Date.now()),
      fatherEn: pick(pe, /^পিতার নাম \(ইংরেজি\)/), fatherBn: pick(pe, /^পিতার নাম \(বাংলা\)/),
      motherEn: pick(pe, /^মাতার নাম \(ইংরেজি\)/), motherBn: pick(pe, /^মাতার নাম \(বাংলা\)/),
      marital: pick(pe, /^বৈবাহিক/), religion: pick(pe, /^ধর্ম/),
    };
    const members = B.members.map(m => {
      const f = m.f, d = parseDob(pick(f, /^জন্ম তারিখ/));
      const idType = pick(f, /^যাচাইকরণের ধরন/);
      const idKey = Object.keys(f).find(k => /নম্বর/.test(k) && !/যাচাই/.test(k) && /এনআইডি|জন্ম নিবন্ধন|পরিচয়/.test(k));
      return {
        no: m.no, nameBn: pick(f, /^নাম \(বাংলা\)/), nameEn: pick(f, /^নাম \(ইংরেজি\)/),
        idType, idNo: digits(idKey ? f[idKey] : '').replace(/\D/g, ''), dobText: pick(f, /^জন্ম তারিখ/), dob: d, age: ageAt(d, appDate || Date.now()),
        rel: pick(f, /^সম্পর্ক/), fatherBn: pick(f, /^পিতার নাম/), motherBn: pick(f, /^মাতার নাম/), gender: pick(f, /^লিঙ্গ/),
        marital: pick(f, /^বৈবাহিক/), religion: pick(f, /^ধর্ম/), mobile: digits(pick(f, /^মোবাইল/)).replace(/\D/g, ''),
        occupation: pick(f, /^পেশা/), income: num(pick(f, /বার্ষিক আয়/)) ?? 0, incomeText: pick(f, /বার্ষিক আয়/),
        govJob: yes(pick(f, /সরকারি চাকরিজীবী/)), disabled: yes(pick(f, /^প্রতিবন্ধী$/)), disType: pick(f, /প্রতিবন্ধীর ধরন/),
        literacy: pick(f, /^সাক্ষরতা/), student: yes(pick(f, /বর্তমানে শিক্ষার্থী/)), edu: pick(f, /শিক্ষাগত যোগ্যতা/),
        health: pick(f, /স্বাস্থ্য/), livelihood: pick(f, /জীবিকার পেশা/), ssnp: yes(pick(f, /সামাজিক নিরাপত্তা/)),
        dss: yes(pick(f, /^ডিএসএস/)), govCard: pick(f, /সরকারি কার্ডের ধরন/), raw: f,
      };
    });
    const pmt = {
      size: num(pick(pm, /খানার সদস্য সংখ্যা/)), children: num(pick(pm, /শিশু সংখ্যা/)), headAge: pick(pm, /প্রধানের বয়স/),
      headEdu: pick(pm, /প্রধানের শিক্ষা/), spouseEdu: pick(pm, /স্বামীর শিক্ষা|স্ত্রীর শিক্ষা/), labour: pick(pm, /শ্রমিক/),
      land: pick(pm, /জমির/), remit: pick(pm, /বিদেশে অবস্থানরত/), wall: pick(pm, /দেয়াল/), dining: pick(pm, /খাবার ঘর/),
      kitchen: pick(pm, /রান্নাঘর/), water: pick(pm, /পানির উৎস/), toilet: pick(pm, /পায়খানা|টয়লেট/), assetsText: pick(pm, /পরিসম্পদ/),
      roof: pick(pm, /ছাদ/), rooms: num(pick(pm, /রুম|কক্ষ সংখ্যা/)), location: pick(pm, /কোথায় অবস্থিত/), floor: pick(pm, /মেঝে|ফ্লোর/),
      fuel: pick(pm, /^রান্নার জ্বালানির প্রধান উপকরণ কি/), electricity: pick(pm, /বিদ্যুৎ/), ownership: pick(pm, /মালিকানা ধরণ|মালিকানা ধরন/),
      ethnic: pick(pm, /নৃগোষ্ঠী/), lpgKg: num(pick(pm, /এলপিজি/)), dieselKg: num(pick(pm, /ডিজেল/)),
    };
    pmt.assets = NA(pmt.assetsText) ? [] : pmt.assetsText.split(/\s*,\s*/).map(norm).filter(Boolean);
    const extra = {
      male: num(pick(ex, /পুরুষ সদস্য সংখ্যা/)), female: num(pick(ex, /নারী সদস্য সংখ্যা/)), hijra: num(pick(ex, /^পরিবারে হিজড়া/)),
      dssBenefit: yes(pick(ex, /সমাজসেবা অধিদপ্তর/)), mfs: pick(ex, /মোবাইল ব্যাংকিং/),
      abroadM: num(pick(ex, /বিদেশে .*পুরুষ/)), abroadF: num(pick(ex, /বিদেশে .*মহিলা|বিদেশে .*নারী/)), abroadH: num(pick(ex, /বিদেশে .*হিজড়া/)),
    };
    return {
      file: {producer: R.meta.Producer || '', title: R.meta.Title || '', created: R.meta.CreationDate || '', pages: R.pages, images: R.images, page1Images: R.page1Images},
      id: digits(pick(top, /আবেদন আইডি/)).replace(/\D/g, ''), appDate, appDateText: pick(top, /আবেদনের তারিখ/),
      prepTime: parseStamp((R.footer || '').replace(/^.*?:/, '')), prepText: R.footer || '',
      program: {main: pick(pr, /প্রধান কার্যক্রম/), sub: pick(pr, /উপ-কার্যক্রম/), size: num(pick(pr, /সদস্য সংখ্যা/))},
      applicant, perm: addr(S.perm), coll: addr(S.coll),
      bank: {type: pick(bk, /হিসাবের ধরন/), bank: pick(bk, /^ব্যাংক/), branch: pick(bk, /^শাখা/), accName: pick(bk, /হিসাবের নাম/), accNo: digits(pick(bk, /হিসাব নম্বর/)), owner: pick(bk, /হিসাবের মালিক/)},
      pmt, extra, members, money: B.money,
      entry: {name: pick(en, /ব্যবহারকারীর নাম/), mobile: digits(pick(en, /ব্যবহারকারীর মোবাইল/)).replace(/\D/g, ''), userId: pick(en, /ইউজার আইডি/)},
      sections: B.sections, warnings: B.warnings, photos: R.photos || {},
    };
  }

  async function parsePdf(pdfjsLib, data, worker) {
    const R = await readRows(pdfjsLib, data, worker);
    return structure(R, build(R));
  }
  self.KN_PARSE = {parsePdf, structure, parseDob, parseStamp, ageAt, digits, norm, num, NA};
})();
