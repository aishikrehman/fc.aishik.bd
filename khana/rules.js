// খানা নিরীক্ষা — rule engine for one parsed application (KN_PARSE) and for a batch of them.
// Rule codes (KN-xxx) and severities follow family_card_rules_master.xlsx ("রুল" sheet), including the user's
// own additions: wider name-title list (KN-015), repeating/made-up numbers (KN-012), village ↔ ward (KN-136),
// allowed post codes (KN-090), fixed total spending (KN-058/059) and each তথ্যসংগ্রাহক's own wards (KN-086).
// A flag means "needs checking", never "fraud" (the sheet's own principle).
(() => {
  const P = self.KN_PARSE;
  const {digits, norm, NA} = P;
  const BN = '০১২৩৪৫৬৭৮৯';
  const toBn = s => String(s).replace(/\d/g, d => BN[d]);
  const SEV = {'গুরুতর': 4, 'উচ্চ': 3, 'মধ্যম': 2, 'নিম্ন': 1, 'তথ্য': 0};

  // ───────────── default settings (from the sheet's "প্যারামিটার" + the user's notes) ─────────────
  const DEFAULT_VILLAGES = `১: কুমড়াশাসন, তেরছাটি, সাধার পাড়া, হারুয়া
২: বড়জোড়া
৩: চর শংকর, পিতাম্বরপাড়া, বড় উত্তমপুর, মল্লিকপুর, মোজাটিয়া
৪: কবিরভুলসোমা, কুমুরিয়ার চর, রাউলের চর
৫: কুল্লাপাড়া, ছোট্ট উত্তমপুর, নিজগাঁও, ভাসা গোকুল নগর
৬: কদুখালী, ক্ষুদ্রসাই, মাইজবাগ পাছপাড়া, সাধুরগোলা
৭: তারাটি, সাটিহারি
৮: বড়ইবাড়ী, বিল রাউল
৯: করিমপুর, দত্তগ্রাম`;
  // each তথ্যসংগ্রাহক may take applications only from these wards (name, then ward numbers; a name without wards = not checked)
  const DEFAULT_COLLECTOR_WARDS = `Anika Nourin: 1, 4
MD Masum Mia: 1, 3, 5
MEHEDI HASAN: 1, 3, 2
Mitun Chandra Das: 1, 2
Tamanna Akter: 1, 3, 6
Zakia Sultana: 1, 3, 4
Md Arman Bhuiyan: 7, 9
MST NARGIS AKTER: 1, 3, 5`;
  const DEFAULTS = {
    totalSpend: 2500, allowedWards: '', collectorWards: DEFAULT_COLLECTOR_WARDS, postCodes: '2280, 2282, 2290', union: 'মাইজবাগ', villages: DEFAULT_VILLAGES,
    nightFrom: 22, nightTo: 6, batchWindowMin: 20, sameAnswersPct: 85, autoOpen: false, parallel: 10, fastParallel: 24,
  };

  // ───────────── text helpers ─────────────
  // rough Bangla → Latin, only for "sounds like" comparisons (Dattagram ≈ দত্তগ্রাম, ishwarganj ≈ ঈশ্বরগঞ্জ)
  const TR = {'অ': 'o', 'আ': 'a', 'ই': 'i', 'ঈ': 'i', 'উ': 'u', 'ঊ': 'u', 'ঋ': 'ri', 'এ': 'e', 'ঐ': 'oi', 'ও': 'o', 'ঔ': 'ou',
    'ক': 'k', 'খ': 'kh', 'গ': 'g', 'ঘ': 'gh', 'ঙ': 'ng', 'চ': 'ch', 'ছ': 'ch', 'জ': 'j', 'ঝ': 'jh', 'ঞ': 'n', 'ট': 't', 'ঠ': 'th',
    'ড': 'd', 'ঢ': 'dh', 'ণ': 'n', 'ত': 't', 'থ': 'th', 'দ': 'd', 'ধ': 'dh', 'ন': 'n', 'প': 'p', 'ফ': 'f', 'ব': 'b', 'ভ': 'bh',
    'ম': 'm', 'য': 'j', 'র': 'r', 'ল': 'l', 'শ': 'sh', 'ষ': 'sh', 'স': 's', 'হ': 'h', 'ড়': 'r', 'ঢ়': 'r', 'য়': 'y', 'ৎ': 't',
    'ং': 'ng', 'ঃ': '', 'ঁ': '', 'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ৃ': 'ri', 'ে': 'e', 'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou', '্': ''};
  const translit = s => {
    s = String(s || '').normalize('NFD').replace(/য়/g, 'y').replace(/[ডঢ]়/g, 'r').replace(/়/g, '')
      .replace(/্[বয]/g, '').replace(/্/g, '');   // য় ড় ঢ় as sounds; ba-/ya-phala are mostly silent
    let o = '';
    for (const ch of s) o += ch in TR ? TR[ch] : ch;
    return o.toLowerCase();
  };
  // consonant skeleton of a name in either script
  const skel = s => {
    let t = translit(s).toLowerCase().replace(/[^a-z]/g, '');
    t = t.replace(/ph/g, 'f').replace(/sh/g, 's').replace(/ch/g, 'c').replace(/kh/g, 'k').replace(/gh/g, 'g').replace(/th/g, 't')
      .replace(/dh/g, 'd').replace(/bh/g, 'b').replace(/jh/g, 'j').replace(/z/g, 'j').replace(/v/g, 'b').replace(/q/g, 'k')
      .replace(/x/g, 'ks').replace(/w/g, '').replace(/h/g, '').replace(/[aeiouy]/g, '');
    return t.replace(/(.)\1+/g, '$1');
  };
  // the same, but vowels kept (as one "a"), for short names whose consonants alone say too little:
  // হারুয়া → "hara", Harua → "hara"; নিজগাঁও → "naja", Nijgaon → "najan"
  const vform = s => {
    let t = translit(s).toLowerCase().replace(/[^a-z]/g, '');
    t = t.replace(/ph/g, 'f').replace(/sh/g, 's').replace(/ch/g, 'c').replace(/kh/g, 'k').replace(/gh/g, 'g').replace(/th/g, 't')
      .replace(/dh/g, 'd').replace(/bh/g, 'b').replace(/jh/g, 'j').replace(/z/g, 'j').replace(/v/g, 'b').replace(/q/g, 'k')
      .replace(/x/g, 'ks').replace(/w/g, '').replace(/[aeiouy]+/g, 'a');
    return t.replace(/(.)\1+/g, '$1');
  };
  const lev = (a, b) => {
    if (a === b) return 0;
    const d = Array.from({length: b.length + 1}, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = d[0]; d[0] = i;
      for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
    }
    return d[b.length];
  };
  const sim = (a, b) => { if (!a || !b) return 0; const m = Math.max(a.length, b.length); return 1 - lev(a, b) / m; };
  const TITLES = /^(মোঃ|মোহাম্মদ|মুহাম্মদ|মুহাম্মাদ|মোহাম্মাদ|মোছাঃ|মোসাঃ|মোসাম্মৎ|মোছাম্মৎ|মিসেস|মৃত|md|mohammad|muhammad|mohammed|mst|most|mosammat|mrs|mr|late)\.?$/i;
  const cleanName = s => norm(s).replace(/[.,()]/g, ' ').split(' ').filter(w => w && !TITLES.test(w)).join(' ');
  const nameSim = (a, b) => sim(skel(cleanName(a)), skel(cleanName(b)));
  const sameName = (a, b) => !NA(a) && !NA(b) && nameSim(a, b) >= 0.8;

  // KN-015 (user's list): title or ending → sex
  const nameSex = n => {
    const w = norm(n).toUpperCase().replace(/[.,()]/g, ' ').split(' ').filter(Boolean);
    if (!w.length) return null;
    const first = w[0], lastW = w[w.length - 1];
    if (/^(মোছাঃ|মোসাঃ|মোসাম্মৎ|মোছাম্মৎ|মিসেস|MST|MOST|MOSAMMAT|MOSAMMOT|MRS)$/.test(first)) return 'F';
    if (/^(মোঃ|মোহাম্মদ|মুহাম্মদ|মুহাম্মাদ|মোহাম্মাদ|MD|MOHAMMAD|MUHAMMAD|MOHAMMED|MOHAMMOD)$/.test(first)) return 'M';
    if (/^(আক্তার|আখতার|খাতুন|বেগম|বিবি|নেছা|নেসা|AKTER|AKTAR|AKHTER|KHATUN|BEGUM|BIBI|NESA|NESSA)$/.test(lastW)) return 'F';
    if (/^(হোসেন|হোসাইন|মিয়া|মিঞা|ইসলাম|ফকির|সরকার|উদ্দিন|উদ্দীন|ভূইয়া|ভূঁইয়া|ভুঁইয়া|HOSSAIN|HOSSEN|HOSEN|MIA|MIAH|ISLAM|FAKIR|SARKER|SARKAR|UDDIN|BHUIYAN|BHUYAN)$/.test(lastW)) return 'M';
    return null;
  };
  const sexOf = g => /পুরুষ/.test(g || '') ? 'M' : /নারী|মহিলা/.test(g || '') ? 'F' : /হিজড়া|তৃতীয়/.test(g || '') ? 'H' : null;
  const MALE_REL = /^(স্বামী|পুত্র|ছেলে|পিতা|বাবা|ভাই|শ্বশুর|দাদা|নানা|জামাই|চাচা|মামা|নাতি|ভাতিজা|ভাগ্নে)$/;
  const FEMALE_REL = /^(স্ত্রী|কন্যা|মেয়ে|মাতা|মা|বোন|শাশুড়ি|শাশুড়ী|দাদি|দাদী|নানি|নানী|নাতনি|নাতনী|পুত্রবধূ|বউমা|চাচি|মামি|ভাতিজি|ভাগ্নি)$/;
  const CHILD_REL = /^(পুত্র|কন্যা|ছেলে|মেয়ে)$/;
  const SPOUSE_REL = /^(স্বামী|স্ত্রী)$/;
  const isNidType = t => /এনআইডি|জাতীয় পরিচয়/.test(t || '');
  const isBrnType = t => /জন্ম নিবন্ধন/.test(t || '');

  // KN-012 + user: repeating / sequence / pattern numbers
  function oddNumber(n) {
    n = String(n || '');
    if (n.length < 6) return null;
    if (/^(\d)\1+$/.test(n)) return 'সব অঙ্ক একই';
    if (/(\d)\1{5,}/.test(n)) return 'একই অঙ্ক টানা ৬ বা বেশিবার';
    if (/0{6,}/.test(n)) return 'শূন্য দিয়ে ভরা';
    const asc = '01234567890123456789', desc = '98765432109876543210';
    for (let i = 0; i + 6 <= n.length; i++) { const w = n.slice(i, i + 6); if (asc.includes(w) || desc.includes(w)) return 'ক্রমিক অঙ্ক (১২৩৪৫৬…)'; }
    for (let p = 1; p <= 3; p++) { const m = n.match(new RegExp(`(\\d{${p}})\\1{${Math.ceil(8 / p) - 1},}`)); if (m && m[0].length >= 8) return 'একই অঙ্ক-গুচ্ছ বারবার'; }
    if (n.length === 11 && new Set(n.slice(3)).size <= 2) return 'শেষ ৮ অঙ্কে মাত্র ১–২টি ভিন্ন অঙ্ক';
    return null;
  }
  const mobileOk = m => /^01[3-9]\d{8}$/.test(String(m || '').replace(/^\+?88/, ''));

  const eduYears = e => {
    e = norm(e);
    if (!e || /প্রযোজ্য নয়|কোনো|কোন শিক্ষা|নিরক্ষর|পড়াশোনা নেই/.test(e)) return 0;
    if (/স্নাতকোত্তর|কামিল|মাস্টার্স|এমএ|এমএসসি|এমকম/.test(e)) return 16;
    if (/স্নাতক|ফাজিল|ডিগ্রি|অনার্স|বিএ|বিএসসি|বিকম/.test(e)) return 14;
    if (/এইচএসসি|আলিম|এ-লেভেল|উচ্চ মাধ্যমিক|ডিপ্লোমা/.test(e)) return 12;
    if (/এসএসসি|দাখিল|ও-লেভেল|মাধ্যমিক/.test(e)) return 10;
    if (/জেএসসি|জেডিসি|অষ্টম/.test(e)) return 8;
    if (/পিএসসি|ইবতেদায়ী|প্রাথমিক|পঞ্চম/.test(e)) return 5;
    const m = digits(e).match(/(\d{1,2})/);
    return m ? Math.min(+m[1], 12) : null;
  };
  const eduRange = e => {         // PMT answer → [min,max] years
    e = norm(e);
    if (!e || /প্রযোজ্য নয়|স্বামী নেই|স্ত্রী নেই/.test(e)) return null;
    if (/কোন শিক্ষা নেই|নিরক্ষর|পড়াশোনা নেই|শিক্ষা নেই/.test(e)) return [0, 0];
    if (/স্নাতক|উচ্চতর|স্নাতকোত্তর/.test(e)) return [13, 20];
    const m = digits(e).match(/(\d{1,2})\s*[-–]\s*(\d{1,2})/);
    if (m) return [+m[1], +m[2]];
    if (/প্রাথমিক/.test(e)) return [1, 5];
    return null;
  };
  const yesText = v => /^হ্যাঁ/.test(norm(v));
  const parseList = s => String(s || '').split(/[,،\s]+/).map(x => digits(x).replace(/\D/g, '')).filter(Boolean);
  const parseVillages = txt => {
    const out = [];
    String(txt || '').split(/\n/).forEach(line => {
      const m = line.match(/^\s*([০-৯\d]+)\s*(?:নং)?\s*(?:ওয়ার্ড)?\s*[:：\-–]\s*(.+)$/);
      if (!m) return;
      const ward = +digits(m[1]);
      m[2].split(/[,،]/).map(norm).filter(Boolean).forEach(v => out.push({ward, name: v, sk: skel(v)}));
    });
    return out;
  };
  // "Anika Nourin: 1, 4" or "Anika Nourin 1 4" per line → [{name, sk, wards}]
  const parseCollectors = txt => String(txt || '').split(/\n/).map(line => {
    const m = line.match(/^\s*([^:০-৯\d]+?)\s*[:：\-–]?\s*([০-৯\d][০-৯\d,\s]*)?$/);
    if (!m) return null;
    const name = norm(m[1]);
    return name ? {name, sk: skel(cleanName(name)), wards: parseList(m[2] || '').map(Number)} : null;
  }).filter(Boolean);
  // the entry user's name in the PDF (e.g. "MD ARMAN BHUIYAN") → that line, matched by sound so spelling/titles can differ
  function collectorWardsFor(entryName, txt) {
    if (NA(entryName)) return null;
    const sk = skel(cleanName(entryName));
    let best = null;
    parseCollectors(txt).forEach(c => { const s = sim(sk, c.sk); if (s >= 0.85 && (!best || s > best.s)) best = {...c, s}; });
    return best;
  }

  // best village for an address text: compare every 1–3 word window by sound
  function findVillage(addr, villages) {
    const words = norm(addr).replace(/[.,;:()/\\-]/g, ' ').split(' ').filter(Boolean);
    let best = null;
    for (let i = 0; i < words.length; i++) for (let k = 1; k <= 3 && i + k <= words.length; k++) {
      const txt = words.slice(i, i + k).join(' ');
      const w = skel(txt), wv = vform(txt);
      for (const v of villages) {
        const vv = v.vf || (v.vf = vform(v.name));
        // consonants only (long names), or with vowels (short names like হারুয়া, where only "r" is left)
        const a = w.length >= 3 && v.sk && v.sk.length >= 3 ? sim(w, v.sk) : 0;
        const b = wv.length >= 3 && vv.length >= 3 ? sim(wv, vv) : 0;
        const s = Math.max(a, b);
        if (!best || s > best.s) best = {...v, s, text: txt};
      }
    }
    return best;
  }

  const EXPENSIVE = [['ফ্রিজ|রেফ্রিজারেটর', 35000], ['মোটরসাইকেল|মোটর সাইকেল', 150000], ['কম্পিউটার|ল্যাপটপ', 40000], ['সেচ|পাম্প', 30000],
    ['সোফা', 25000], ['ডাইনিং', 20000], ['টিলার', 100000]];
  const ELECTRIC = /ফ্রিজ|রেফ্রিজারেটর|হিটার|বৈদ্যুতিক|টেলিভিশন|টিভি|কম্পিউটার|ল্যাপটপ|রাইস কুকার|ইলেকট্রিক|ওভেন|ইস্ত্রি/;
  const MANUAL = /দিনমজুর|শ্রমিক|গার্মেন্টস|রিকশা|রিক্সা|ভ্যান|পরিবহন|কুলি/;
  const SALARIED = /চাকরি|চাকুরি|চাকুরী|গার্মেন্টস|বেতন/;

  // ───────────── single application ─────────────
  function check(A, settings) {
    const st = {...DEFAULTS, ...(settings || {})};
    const F = [];
    const add = (code, sev, cat, msg, fix, extra) => F.push({code, sev, w: SEV[sev], cat, msg, fix: fix || '', ...(extra || {})});
    const ap = A.applicant || {}, mem = A.members || [], pm = A.pmt || {}, ex = A.extra || {};
    const who = m => `${m.nameBn || m.nameEn || 'সদস্য ' + toBn(m.no)}${m.age != null ? ` (${toBn(m.age)} বছর)` : ''}`;
    const me = mem.find(m => m.rel === 'নিজ') || mem[0];
    const meSex = sexOf(ap.gender) || (me && sexOf(me.gender));
    const job = m => !NA(m.livelihood) ? m.livelihood : (!NA(m.occupation) ? m.occupation : '');

    // ১. ফাইল ও ফর্ম
    if (!/mPDF/i.test(A.file.producer) || !/পরিবার কার্ড আবেদনপত্র/.test(A.file.title))
      add('KN-001', 'উচ্চ', 'ফাইল ও ফর্ম', `ফাইলটি ISPMIS-এর মূল পিডিএফ মনে হচ্ছে না (তৈরি: "${A.file.producer || '—'}", শিরোনাম: "${A.file.title || '—'}")`, 'সাইট থেকে সরাসরি খোলা আবেদনপত্রটি ব্যবহার করুন — স্ক্যান/এডিট করা কপি নয়।');
    if (!A.id || !mem.length) add('KN-002', 'উচ্চ', 'ফাইল ও ফর্ম', 'আবেদন আইডি বা সদস্য-তালিকা পড়া যায়নি', 'পিডিএফটি সম্পূর্ণ কি না দেখুন।');
    if (A.id && !/^\d{10}$/.test(A.id)) add('KN-003', 'নিম্ন', 'ফাইল ও ফর্ম', `আবেদন আইডি ${toBn(A.id)} — ১০ অঙ্কের নয়`);
    if (A.appDate && A.prepTime && A.appDate > A.prepTime + 60000) add('KN-004', 'উচ্চ', 'ফাইল ও ফর্ম', 'আবেদনের তারিখ পিডিএফ প্রস্তুতির সময়ের পরে', 'পিডিএফটি নতুন করে খুলে দেখুন।');
    const req = [['নাম (বাংলা)', ap.nameBn], ['নাম (ইংরেজি)', ap.nameEn], ['জন্ম তারিখ', ap.dobText], ['এনআইডি/জন্ম নিবন্ধন', ap.nid], ['ঠিকানা', A.perm && A.perm.address]];
    req.filter(([, v]) => NA(v)).forEach(([k]) => add('KN-005', 'উচ্চ', 'ফাইল ও ফর্ম', `আবেদনকারীর "${k}" ফাঁকা`, 'ফাঁকা ঘরটি পূরণ করুন।'));
    if (A.file.page1Images != null && A.file.page1Images < 3) add('KN-110', 'উচ্চ', 'ছবি ও স্বাক্ষর', `প্রথম পাতায় ছবি মাত্র ${toBn(A.file.page1Images)}টি — আবেদনকারীর ছবি, স্বাক্ষর ও বাসার ছবি তিনটিই থাকার কথা`, 'ছবি/স্বাক্ষর/বাসার ছবি আপলোড হয়েছে কি না দেখুন।');

    // ২. পরিচয় নম্বর ও নাম  ·  ৩. জন্মতারিখ ও বয়স
    const ids = new Map();
    const appAt = A.appDate || Date.now();
    const person = (m, isApplicant) => {
      const id = isApplicant ? ap.nid : m.idNo, type = isApplicant ? 'এনআইডি' : m.idType, dob = m.dob, age = m.age, label = isApplicant ? `আবেদনকারী ${ap.nameBn || ''}` : who(m);
      if (id) {
        if (id.length === 17 && dob && dob.valid && +id.slice(0, 4) !== dob.y)
          add('KN-006', 'উচ্চ', 'পরিচয় নম্বর', `${label}: ১৭ অঙ্কের নম্বরের সাল ${toBn(id.slice(0, 4))}, কিন্তু জন্মসাল ${toBn(dob.y)}`, 'কার্ড/সনদ দেখে জন্ম তারিখ বা নম্বর — যেটি ভুল — সংশোধন করুন।', {id, dobIso: dob && dob.valid ? isoDob(dob) : ''});
        if (isBrnType(type) && id.length !== 17) add('KN-007', 'উচ্চ', 'পরিচয় নম্বর', `${label}: জন্ম নিবন্ধন নম্বর ${toBn(id.length)} অঙ্কের (১৭ হওয়ার কথা)`, 'সনদ দেখে নম্বর ঠিক করুন।');
        else if (!isBrnType(type) && ![10, 13, 17].includes(id.length)) add('KN-007', 'উচ্চ', 'পরিচয় নম্বর', `${label}: এনআইডি নম্বর ${toBn(id.length)} অঙ্কের (১০/১৩/১৭ হওয়ার কথা)`, 'NID কার্ড দেখে নম্বর ঠিক করুন।');
        const odd = oddNumber(id);
        if (odd) add('KN-012', 'মধ্যম', 'পরিচয় নম্বর', `${label}: ${isBrnType(type) ? 'জন্ম নিবন্ধন' : 'এনআইডি'} নম্বর সন্দেহজনক — ${odd}`, 'বানানো/ভুল নম্বর কি না কার্ড দেখে যাচাই করুন।');
      }
      if (dob) {
        if (!dob.valid) add('KN-020', 'উচ্চ', 'জন্মতারিখ ও বয়স', `${label}: জন্ম তারিখ "${m.dobText}" ক্যালেন্ডারে নেই`);
        else if (dob.t > appAt) add('KN-020', 'উচ্চ', 'জন্মতারিখ ও বয়স', `${label}: জন্ম তারিখ আবেদনের তারিখের পরে`);
        else if (age > 110 || dob.y < 1900) add('KN-020', 'উচ্চ', 'জন্মতারিখ ও বয়স', `${label}: বয়স ${toBn(age)} বছর — অসম্ভব`);
        if (dob.valid && dob.d === 1 && dob.m === 0) add('KN-021', 'নিম্ন', 'জন্মতারিখ ও বয়স', `${label}: জন্ম তারিখ ০১ জানুয়ারি — অনুমানে বসানো হতে পারে`, 'সনদ/কার্ডের সাথে মিলিয়ে নিন।');
      } else if (!NA(m.dobText)) add('KN-020', 'মধ্যম', 'জন্মতারিখ ও বয়স', `${label}: জন্ম তারিখ "${m.dobText}" পড়া যায়নি`);
    };
    // The applicant's NID and date of birth are verified against the server at entry, so they are never checked here
    // (nor the same person's "নিজ" row in the member list). Every other member is checked.
    mem.forEach(m => {
      if (m.rel !== 'নিজ') person(m, false);
      if (m.idNo) { if (ids.has(m.idNo)) add('KN-008', 'উচ্চ', 'পরিচয় নম্বর', `একই নম্বর ${toBn(m.idNo)} — ${ids.get(m.idNo)} ও ${who(m)}`, 'একই সদস্য দুবার লেখা কি না দেখুন।'); else ids.set(m.idNo, who(m)); }
      if (m.age != null) {
        if (m.age < 16 && isNidType(m.idType)) add('KN-009', 'উচ্চ', 'পরিচয় নম্বর', `${who(m)}-এর নামে এনআইডি — ১৬ বছরের কম বয়সে NID থাকার কথা নয়`, 'জন্ম নিবন্ধন নম্বর দিন, অথবা জন্ম তারিখ যাচাই করুন।');
        if (m.age >= 18 && isBrnType(m.idType)) add('KN-010', 'মধ্যম', 'পরিচয় নম্বর', `${who(m)} প্রাপ্তবয়স্ক, কিন্তু এনআইডি নেই (জন্ম নিবন্ধন দেওয়া)`, 'NID না থাকার কারণ জেনে নিন।');
        if (m.age < 18 && !m.idNo) add('KN-011', 'নিম্ন', 'পরিচয় নম্বর', `${who(m)}-এর জন্ম নিবন্ধন নম্বর নেই`);
      }
    });
    if (me && ap.nid && me.idNo && me.idNo !== ap.nid) add('KN-033', 'উচ্চ', 'পরিবার ও সম্পর্ক', 'আবেদনকারীর এনআইডি আর সদস্য-তালিকার "নিজ"-এর নম্বর আলাদা');
    // names
    const names = [['আবেদনকারী (বাংলা)', ap.nameBn, 'bn'], ['আবেদনকারী (ইংরেজি)', ap.nameEn, 'en'], ['পিতা (বাংলা)', ap.fatherBn, 'bn'], ['পিতা (ইংরেজি)', ap.fatherEn, 'en'],
      ['মাতা (বাংলা)', ap.motherBn, 'bn'], ['মাতা (ইংরেজি)', ap.motherEn, 'en'], ...mem.flatMap(m => [[`সদস্য ${toBn(m.no)} (বাংলা)`, m.nameBn, 'bn'], [`সদস্য ${toBn(m.no)} (ইংরেজি)`, m.nameEn, 'en']])];
    names.forEach(([k, v, sc]) => {
      if (NA(v)) return;
      if (/^(test|abc|xxx|asdf|aaa|na|n\/a|none|null)$/i.test(norm(v)) || /^[^A-Za-zঀ-৿]+$/.test(v) || norm(v).length < 2)
        add('KN-013', 'মধ্যম', 'পরিচয় নম্বর ও নাম', `${k} নামের ঘরে অর্থহীন লেখা: "${v}"`, 'আসল নাম লিখুন।');
      if (sc === 'en' && /[^A-Za-z .\-()']/.test(v)) add('KN-016', 'মধ্যম', 'পরিচয় নম্বর ও নাম', `${k} নামে ইংরেজি ছাড়া অন্য অক্ষর: "${v}"`);
      if (sc === 'bn' && /[A-Za-z0-9০-৯]/.test(v)) add('KN-016', 'মধ্যম', 'পরিচয় নম্বর ও নাম', `${k} নামে ইংরেজি অক্ষর বা সংখ্যা: "${v}"`);
      if (/\s{2,}/.test(v) || /\d|[০-৯]/.test(v)) add('KN-017', 'নিম্ন', 'পরিচয় নম্বর ও নাম', `${k} নামে বাড়তি স্পেস বা সংখ্যা: "${v}"`);
    });
    [['আবেদনকারী', ap.nameBn, ap.nameEn], ['পিতা', ap.fatherBn, ap.fatherEn], ['মাতা', ap.motherBn, ap.motherEn], ...mem.map(m => [who(m), m.nameBn, m.nameEn])].forEach(([k, b, e]) => {
      if (NA(b) || NA(e)) return;
      const s = nameSim(b, e);
      if (s < 0.5) add('KN-014', 'নিম্ন', 'পরিচয় নম্বর ও নাম', `${k}: বাংলা "${b}" ও ইংরেজি "${e}" নাম একই ব্যক্তির মনে হচ্ছে না`, 'NID/সনদ দেখে বানান মিলিয়ে নিন।');
    });
    // KN-015 title/ending vs sex
    const t15 = (label, name, sx) => { const ns = nameSex(name); if (ns && sx && sx !== 'H' && ns !== sx) add('KN-015', 'মধ্যম', 'পরিচয় নম্বর ও নাম', `${label}: নাম "${name}" ${ns === 'M' ? 'পুরুষের' : 'নারীর'}, কিন্তু লিঙ্গ "${sx === 'M' ? 'পুরুষ' : 'নারী'}"`, 'NID দেখে লিঙ্গ অথবা নামের পদবি সংশোধন করুন।'); };
    t15('আবেদনকারী', ap.nameBn, meSex); t15('আবেদনকারী', ap.nameEn, meSex);
    t15('পিতা', ap.fatherBn, 'M'); t15('পিতা', ap.fatherEn, 'M'); t15('মাতা', ap.motherBn, 'F'); t15('মাতা', ap.motherEn, 'F');
    mem.filter(m => m.rel !== 'নিজ').forEach(m => { t15(who(m), m.nameBn, sexOf(m.gender)); t15(who(m), m.nameEn, sexOf(m.gender)); t15(who(m) + '-এর পিতা', m.fatherBn, 'M'); t15(who(m) + '-এর মাতা', m.motherBn, 'F'); });

    // ৪. পরিবার ও সম্পর্ক
    const n = mem.length;
    const counts = [['কার্যক্রমের তথ্য', A.program.size], ['পিএমটি', pm.size]].filter(([, v]) => v != null);
    counts.forEach(([k, v]) => { if (v !== n) add('KN-022', 'উচ্চ', 'পরিবার ও সম্পর্ক', `${k} অংশে সদস্য সংখ্যা ${toBn(v)}, কিন্তু সদস্য-তালিকায় ${toBn(n)} জন`, 'খানায় আসলে কয়জন থাকেন জেনে সংখ্যা বা তালিকা সংশোধন করুন।'); });
    const kids = mem.filter(m => m.age != null && m.age < 18).length;
    if (pm.children != null && pm.children !== kids) add('KN-023', 'মধ্যম', 'পরিবার ও সম্পর্ক', `"খানার শিশু সংখ্যা" ${toBn(pm.children)}, কিন্তু তালিকায় ১৮ বছরের কম ${toBn(kids)} জন`, 'সদস্য-তালিকা গুনে শিশু সংখ্যা ঠিক করুন।');
    if (ex.male != null && ex.female != null) {
      const tot = ex.male + ex.female + (ex.hijra || 0);
      if (tot !== n) add('KN-024', 'উচ্চ', 'পরিবার ও সম্পর্ক', `পুরুষ ${toBn(ex.male)} + নারী ${toBn(ex.female)} + হিজড়া ${toBn(ex.hijra || 0)} = ${toBn(tot)}, কিন্তু সদস্য ${toBn(n)} জন`);
      const lm = mem.filter(m => sexOf(m.gender) === 'M').length, lf = mem.filter(m => sexOf(m.gender) === 'F').length;
      if (lm !== ex.male || lf !== ex.female) add('KN-024', 'উচ্চ', 'পরিবার ও সম্পর্ক', `তালিকায় পুরুষ ${toBn(lm)}, নারী ${toBn(lf)} — কিন্তু লেখা আছে পুরুষ ${toBn(ex.male)}, নারী ${toBn(ex.female)}`, 'সদস্য-তালিকা দেখে পুরুষ/নারী সংখ্যা ঠিক করুন।');
    }
    const spouses = mem.filter(m => SPOUSE_REL.test(m.rel));
    const husband = mem.find(m => m.rel === 'স্বামী');
    if (/বিধবা|তালাক|বিচ্ছিন্ন|পরিত্যক্ত/.test(ap.marital) && husband) add('KN-025', 'গুরুতর', 'পরিবার ও সম্পর্ক', `আবেদনকারী "${ap.marital}", অথচ সদস্য-তালিকায় স্বামী (${husband.nameBn}) আছেন`, 'বর্তমান বৈবাহিক অবস্থা যাচাই করুন (পুনর্বিবাহ বা ভুল উত্তর)।');
    if (/অবিবাহিত/.test(ap.marital) && spouses.length) add('KN-026', 'উচ্চ', 'পরিবার ও সম্পর্ক', 'আবেদনকারী "অবিবাহিত", অথচ তালিকায় স্বামী/স্ত্রী আছে');
    spouses.forEach(s => {
      if (!NA(s.marital) && !/^বিবাহিত/.test(s.marital)) add('KN-026', 'উচ্চ', 'পরিবার ও সম্পর্ক', `${who(s)} (${s.rel})-এর বৈবাহিক অবস্থা "${s.marital}"`);
      if (meSex && sexOf(s.gender) === meSex) add('KN-027', 'উচ্চ', 'পরিবার ও সম্পর্ক', `আবেদনকারী ও ${who(s)} (${s.rel}) দুজনের লিঙ্গ একই`);
    });
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = mem[i], b = mem[j];
      if (a.dob && b.dob && a.dob.t === b.dob.t && sameName(a.nameBn, b.nameBn)) add('KN-028', 'উচ্চ', 'পরিবার ও সম্পর্ক', `${who(a)} ও ${who(b)} — একই নাম ও জন্ম তারিখ (একই ব্যক্তি দুবার?)`, 'অতিরিক্ত লাইন মুছে সদস্য সংখ্যা সংশোধন করুন।');
    }
    const mother = meSex === 'F' ? {...ap, dob: ap.dob, nameBn: ap.nameBn, label: 'আবেদনকারী'} : (mem.find(m => m.rel === 'স্ত্রী') ? {...mem.find(m => m.rel === 'স্ত্রী'), label: 'স্ত্রী'} : null);
    const children = mem.filter(m => CHILD_REL.test(m.rel));
    children.forEach(c => {
      if (mother && mother.dob && mother.dob.valid && c.dob && c.dob.valid) {
        const gap = (c.dob.t - mother.dob.t) / 31557600000;
        if (gap < 12) add('KN-029', 'উচ্চ', 'পরিবার ও সম্পর্ক', `মা (${mother.label}) ও ${who(c)}-এর বয়সের ব্যবধান মাত্র ${toBn(Math.max(0, Math.floor(gap)))} বছর`, 'জন্ম নিবন্ধন/NID দেখে জন্ম তারিখ সংশোধন করুন।');
        else if (gap < 15 || gap > 50) add('KN-030', 'নিম্ন', 'পরিবার ও সম্পর্ক', `মা ও ${who(c)}-এর বয়সের ব্যবধান ${toBn(Math.floor(gap))} বছর (স্বাভাবিক ১৫–৫০)`);
      }
      if (meSex === 'F' && !NA(c.motherBn) && !NA(ap.nameBn) && nameSim(c.motherBn, ap.nameBn) < 0.6)
        add('KN-035', 'উচ্চ', 'পরিবার ও সম্পর্ক', `${who(c)}-এর মাতার নাম "${c.motherBn}", আবেদনকারী "${ap.nameBn}"`, 'সন্তানের মাতার নাম আবেদনকারীর নামের সাথে মিলিয়ে সংশোধন করুন।');
      if (husband && !NA(c.fatherBn) && nameSim(c.fatherBn, husband.nameBn) < 0.6)
        add('KN-036', 'মধ্যম', 'পরিবার ও সম্পর্ক', `${who(c)}-এর পিতার নাম "${c.fatherBn}", তালিকার স্বামী "${husband.nameBn}"`);
      if (!NA(c.fatherBn) && !NA(c.motherBn) && sameName(c.fatherBn, c.motherBn)) add('KN-018', 'মধ্যম', 'পরিবার ও সম্পর্ক', `${who(c)}-এর পিতা ও মাতার নাম একই`);
      if (!NA(c.fatherBn) && !NA(ap.fatherBn) && meSex === 'M' && sameName(c.fatherBn, ap.fatherBn)) add('KN-018', 'মধ্যম', 'পরিবার ও সম্পর্ক', `${who(c)}-এর পিতার নাম আবেদনকারীর পিতার নামের কপি`);
    });
    mem.forEach(m => {
      if (m.age != null && m.age < 18 && /^বিবাহিত/.test(m.marital)) add('KN-031', 'উচ্চ', 'পরিবার ও সম্পর্ক', `${who(m)}-কে "বিবাহিত" দেখানো হয়েছে`, 'অফিসে বসে উত্তর বদলাবেন না — খানায় গিয়ে জন্ম নিবন্ধন দেখে যাচাই করুন।', {field: true});
      const rg = MALE_REL.test(m.rel) ? 'M' : FEMALE_REL.test(m.rel) ? 'F' : null, sx = sexOf(m.gender);
      if (rg && sx && rg !== sx) add('KN-034', 'উচ্চ', 'পরিবার ও সম্পর্ক', `${who(m)}-কে "${m.rel}" লেখা, কিন্তু লিঙ্গ "${m.gender}"`, 'সম্পর্ক অথবা লিঙ্গ — যেটি ভুল — সংশোধন করুন।');
    });
    const hb = digits(pm.headAge).match(/(\d+)\s*[-–]\s*(\d+)/);
    if (hb && ap.age != null && (ap.age < +hb[1] || ap.age > +hb[2])) add('KN-032', 'নিম্ন', 'পরিবার ও সম্পর্ক', `পিএমটিতে খানাপ্রধানের বয়স "${pm.headAge}", আবেদনকারীর বয়স ${toBn(ap.age)}`, 'খানাপ্রধান অন্য কেউ হলে স্বাভাবিক; না হলে বয়স-শ্রেণি ঠিক করুন।');
    if (ap.age != null && ap.age < 18) add('KN-033', 'উচ্চ', 'পরিবার ও সম্পর্ক', `আবেদনকারীর বয়স ${toBn(ap.age)} — ১৮-এর কম`);
    const selfN = mem.filter(m => m.rel === 'নিজ').length;
    if (selfN !== 1) add('KN-033', 'উচ্চ', 'পরিবার ও সম্পর্ক', `সদস্য-তালিকায় "নিজ" ${toBn(selfN)} বার (ঠিক একবার হওয়ার কথা)`);
    if (/^বিবাহিত/.test(ap.marital) && meSex === 'F' && !husband) add('KN-037', 'তথ্য', 'পরিবার ও সম্পর্ক', 'আবেদনকারী বিবাহিত, কিন্তু স্বামী সদস্য-তালিকায় নেই (প্রবাস/আলাদা থাকা হতে পারে)');
    if (meSex === 'M') add('KN-038', 'তথ্য', 'পরিবার ও সম্পর্ক', 'আবেদনকারী পুরুষ — কর্মসূচির নীতি (নারী প্রধান) মিলিয়ে নিন');

    // ৫. শিক্ষা  ·  ৬. পেশা ও আয়
    mem.forEach(m => {
      const yrs = eduYears(m.edu), j = job(m);
      if (m.age != null && yrs && yrs > m.age - 5) add('KN-040', 'মধ্যম', 'শিক্ষা', `${who(m)}-এর শিক্ষা "${m.edu}" — বয়সের তুলনায় বেশি`, 'বয়স অনুযায়ী শিক্ষার স্তর ঠিক করুন।');
      if (yrs >= 5 && /পারেন না|নিরক্ষর/.test(m.literacy)) add('KN-041', 'নিম্ন', 'শিক্ষা', `${who(m)}: শিক্ষা "${m.edu}", কিন্তু সাক্ষরতা "${m.literacy}"`);
      if (m.age != null && m.age < 4 && /পড়তে ও লিখতে পারেন/.test(m.literacy)) add('KN-041', 'নিম্ন', 'শিক্ষা', `${who(m)}: ৪ বছরের কম, কিন্তু "পড়তে ও লিখতে পারেন"`);
      if (m.age != null && m.age < 3 && m.student === true) add('KN-042', 'মধ্যম', 'শিক্ষা', `${who(m)}: ৩ বছরের কম, কিন্তু "বর্তমানে শিক্ষার্থী"`);
      if (m.student === true && j && !/ছাত্র/.test(j)) add('KN-045', 'উচ্চ', 'শিক্ষা', `${who(m)}: বর্তমানে শিক্ষার্থী "হ্যাঁ", কিন্তু পেশা "${j}"`, 'পেশা ও "বর্তমানে শিক্ষার্থী" উত্তর মিলিয়ে ঠিক করুন।');
      if (m.student === false && /ছাত্র/.test(j)) add('KN-045', 'উচ্চ', 'শিক্ষা', `${who(m)}: পেশা "${j}", কিন্তু বর্তমানে শিক্ষার্থী "না"`);
      if (m.age != null && m.age >= 60 && m.student === true) add('KN-046', 'নিম্ন', 'শিক্ষা', `${who(m)}: ৬০+ বয়সে "বর্তমানে শিক্ষার্থী"`);
      if (m.govJob === true && !/সরকারি/.test(j) && !/অবসর/.test(j)) add('KN-047', 'নিম্ন', 'পেশা ও আয়', `${who(m)}: সরকারি চাকরিজীবী "হ্যাঁ", কিন্তু পেশা "${j || 'প্রযোজ্য নয়'}"`);
      if (m.govJob === false && /সরকারি চাকরি/.test(j) && !/বেসরকারি/.test(j)) add('KN-047', 'নিম্ন', 'পেশা ও আয়', `${who(m)}: পেশা "${j}", কিন্তু সরকারি চাকরিজীবী "না"`);
      if (SALARIED.test(j) && !m.income) add('KN-048', 'মধ্যম', 'পেশা ও আয়', `${who(m)}: পেশা "${j}", কিন্তু বার্ষিক আয় ০`);
      if (m.age != null && m.age < 14 && m.income > 0) add('KN-049', 'মধ্যম', 'পেশা ও আয়', `${who(m)}-এর নামে বার্ষিক আয় ${toBn(m.income)} টাকা`, 'আয়টি সঠিক সদস্যের ঘরে বসান।');
      if (/বেকার/.test(j) && m.income > 0) add('KN-049', 'মধ্যম', 'পেশা ও আয়', `${who(m)}: পেশা "বেকার", কিন্তু আয় ${toBn(m.income)} টাকা`);
      if (m.age != null && m.age < 10 && j && !/ছাত্র|শিশু|প্রযোজ্য নয়/.test(j)) add('KN-050', 'মধ্যম', 'পেশা ও আয়', `${who(m)}-এর পেশা "${j}"`);
      if (/দিনমজুর|রিকশা|রিক্সা|ভ্যান|গৃহকর্মী/.test(j) && m.income > 360000) add('KN-051', 'মধ্যম', 'পেশা ও আয়', `${who(m)}: পেশা "${j}", আয় ${toBn(m.income)} — অস্বাভাবিক বেশি`, 'মাসিক আয় বার্ষিক ঘরে বসেছে কি না দেখুন।');
      if (/দিনমজুর/.test(j) && m.income > 0 && m.income < 30000) add('KN-052', 'উচ্চ', 'পেশা ও আয়', `${who(m)}: দিনমজুরের বার্ষিক আয় মাত্র ${toBn(m.income)} টাকা`, 'মাসিক/মৌসুমি আয় বার্ষিক ঘরে বসেছে কি না দেখুন।');
      if (/সম্পূর্ণ অক্ষম/.test(m.health) && MANUAL.test(j)) add('KN-053', 'মধ্যম', 'পেশা ও আয়', `${who(m)} "সম্পূর্ণ অক্ষম", কিন্তু পেশা "${j}"`);
      if (!j && m.income > 0) add('KN-054', 'মধ্যম', 'পেশা ও আয়', `${who(m)}: পেশা "প্রযোজ্য নয়", কিন্তু আয় ${toBn(m.income)} টাকা`, 'আয়ের উৎস/পেশা লিখুন।');
      if (/গৃহিণী/.test(j) && sexOf(m.gender) === 'M') add('KN-055', 'নিম্ন', 'পেশা ও আয়', `${who(m)}: পুরুষ, কিন্তু পেশা "গৃহিণী"`);
      if (m.income === 1 || (m.income >= 1000000 && m.income % 100000 === 0)) add('KN-055', 'নিম্ন', 'পেশা ও আয়', `${who(m)}: আয়ের সংখ্যা সন্দেহজনক (${toBn(m.income)})`);
      if (m.disabled === true && NA(m.disType)) add('KN-101', 'উচ্চ', 'প্রতিবন্ধিতা ও ভাতা', `${who(m)} প্রতিবন্ধী "হ্যাঁ", কিন্তু ধরন নেই`);
      if (m.disabled === false && !NA(m.disType)) add('KN-101', 'উচ্চ', 'প্রতিবন্ধিতা ও ভাতা', `${who(m)} প্রতিবন্ধী "না", কিন্তু ধরন "${m.disType}"`);
      if (m.ssnp === true && NA(m.govCard)) add('KN-102', 'উচ্চ', 'প্রতিবন্ধিতা ও ভাতা', `${who(m)}: সামাজিক নিরাপত্তা কর্মসূচিতে "হ্যাঁ", কিন্তু সরকারি কার্ডের ধরন নেই`);
      if (m.ssnp === false && !NA(m.govCard)) add('KN-102', 'উচ্চ', 'প্রতিবন্ধিতা ও ভাতা', `${who(m)}: সামাজিক নিরাপত্তা "না", কিন্তু কার্ডের ধরন "${m.govCard}"`);
      if (m.mobile) {
        if (!mobileOk(m.mobile)) add('KN-094', 'মধ্যম', 'মোবাইল ও ব্যাংক', `${who(m)}-এর মোবাইল ${m.mobile} সঠিক নয়`, '১১ অঙ্কের ০১৩–০১৯ নম্বর লিখুন।');
        const o = oddNumber(m.mobile); if (o) add('KN-012', 'মধ্যম', 'মোবাইল ও ব্যাংক', `${who(m)}-এর মোবাইল ${m.mobile} সন্দেহজনক — ${o}`);
      }
    });
    const spouse = mem.find(m => SPOUSE_REL.test(m.rel));
    const sr = eduRange(pm.spouseEdu);
    if (spouse && sr) { const y = eduYears(spouse.edu); if (y != null && (y < sr[0] || y > sr[1])) add('KN-043', 'উচ্চ', 'শিক্ষা', `পিএমটিতে স্বামী/স্ত্রীর শিক্ষা "${pm.spouseEdu}", তালিকায় ${who(spouse)}-এর শিক্ষা "${spouse.edu}"`, 'দুই জায়গার উত্তর এক করুন।'); }
    if (spouse && /স্বামী নেই|স্ত্রী নেই/.test(pm.spouseEdu)) add('KN-043', 'উচ্চ', 'শিক্ষা', `পিএমটিতে "${pm.spouseEdu}", অথচ তালিকায় ${spouse.rel} আছেন`);
    const hr = eduRange(pm.headEdu);
    if (me && hr) { const y = eduYears(me.edu); if (y != null && (y < hr[0] || y > hr[1])) add('KN-044', 'উচ্চ', 'শিক্ষা', `পিএমটিতে খানাপ্রধানের শিক্ষা "${pm.headEdu}", তালিকায় আবেদনকারীর শিক্ষা "${me.edu}"`, 'খানাপ্রধান অন্য কেউ না হলে দুই উত্তর এক করুন।'); }
    if (!NA(pm.labour)) {
      const anyLab = mem.some(m => /দিনমজুর|শ্রমিক|কৃষি/.test(job(m)));
      if (/^না|নেই|কেউ নয়/.test(pm.labour) && anyLab) add('KN-056', 'নিম্ন', 'পেশা ও আয়', `পিএমটিতে শ্রমিক "${pm.labour}", অথচ কোনো সদস্যের পেশা শ্রম/কৃষি`);
      if (/শ্রম/.test(pm.labour) && !/নেই|^না|কেউ নয়/.test(pm.labour) && !anyLab) add('KN-056', 'নিম্ন', 'পেশা ও আয়', `পিএমটিতে "${pm.labour}", কিন্তু কোনো সদস্যের পেশা শ্রম/কৃষি নয়`, 'সদস্যদের পেশা অথবা শ্রমের উত্তর ঠিক করুন।');
    }

    // ৭. অর্থ ব্যবহার
    const mo = A.money || {rows: []};
    const sum = mo.rows.reduce((s, r) => s + (r.amt || 0), 0);
    if (mo.total != null && sum !== mo.total) add('KN-057', 'উচ্চ', 'অর্থ ব্যবহার', `খাতগুলোর যোগফল ${toBn(sum)}, কিন্তু "মোট" ${toBn(mo.total)}`);
    const T = +st.totalSpend;
    if (T) {
      if (mo.total != null && mo.total !== T) add('KN-058', 'উচ্চ', 'অর্থ ব্যবহার', `মোট ব্যয় ${toBn(mo.total)} টাকা — নির্ধারিত ${toBn(T)} টাকা`, `খাতগুলোর টাকা এমনভাবে ভাগ করুন যাতে মোট ঠিক ${toBn(T)} হয়।`);
      if (mo.rows.length && sum !== T && sum !== mo.total) add('KN-059', 'উচ্চ', 'অর্থ ব্যবহার', `খাতগুলোর যোগফল ${toBn(sum)} — নির্ধারিত ${toBn(T)}`);
      if (mo.total == null && !mo.rows.length) add('KN-058', 'উচ্চ', 'অর্থ ব্যবহার', '"অর্থ ব্যবহার" অংশ পাওয়া যায়নি');
    }
    mo.rows.forEach(r => { if (r.amt < 0 || /\.\d/.test(digits(r.raw)) || r.amt > (T || 2500) * 4) add('KN-061', 'উচ্চ', 'অর্থ ব্যবহার', `"${r.what}" খাতে অস্বাভাবিক পরিমাণ (${toBn(r.raw)})`); });
    const eduKhat = mo.rows.filter(r => /শিক্ষা/.test(r.what)).reduce((s, r) => s + r.amt, 0);
    const students = mem.filter(m => m.student === true || (m.age != null && m.age >= 4 && m.age < 18)).length;
    if (eduKhat > 0 && !students) add('KN-062', 'নিম্ন', 'অর্থ ব্যবহার', `"সন্তানের শিক্ষা" খাতে ${toBn(eduKhat)} টাকা, কিন্তু খানায় শিক্ষার্থী/স্কুল-বয়সী নেই`, 'সন্তান অন্যত্র পড়লে স্বাভাবিক; না হলে টাকা অন্য খাতে সরান।');
    const igKhat = mo.rows.filter(r => /আয়বর্ধক|ব্যবসা|পশু|হাঁস|গবাদি/.test(r.what)).reduce((s, r) => s + r.amt, 0);
    if (igKhat > 0 && !mem.some(m => /ব্যবসা|কৃষি|পশু|খামার|দোকান/.test(job(m))) && !pm.assets.some(a => /গরু|ছাগল|হাঁস|মুরগি|পাম্প|টিলার/.test(a)))
      add('KN-063', 'মধ্যম', 'অর্থ ব্যবহার', `আয়বর্ধক খাতে ${toBn(igKhat)} টাকা, কিন্তু ব্যবসা/কৃষি/পশুপালনের কোনো লক্ষণ নেই`);

    // ৮. আবাসন  ·  ৯. সম্পদ বনাম আয়
    const assets = pm.assets || [], has = re => assets.some(a => re.test(a));
    const noElec = /নেই|সংযোগ নেই/.test(pm.electricity), solar = /সোলার|সৌর/.test(pm.electricity);
    if (noElec && has(ELECTRIC)) add('KN-066', 'গুরুতর', 'ঘর, বিদ্যুৎ ও রান্না', `বিদ্যুৎ "${pm.electricity}", অথচ সম্পদে ${assets.filter(a => ELECTRIC.test(a)).join(', ')}`, 'বিদ্যুতের উৎস অথবা সম্পদের তালিকা — যেটি ভুল — সংশোধন করুন।');
    if (solar && has(/ফ্রিজ|রেফ্রিজারেটর|হিটার|রাইস কুকার|ইলেকট্রিক চুলা/)) add('KN-067', 'মধ্যম', 'ঘর, বিদ্যুৎ ও রান্না', 'বিদ্যুৎ সোলার, অথচ ফ্রিজ/হিটার/বিদ্যুতে রান্না');
    const pucca = /ইট|সিমেন্ট|পাকা/.test(pm.wall) && /ঢালাই|কংক্রিট|সিমেন্ট|পাকা/.test(pm.roof);
    if (pucca && !/স্যানিটারি|উন্নত|ফ্লাশ|পাকা/.test(pm.toilet) && !/ভাড়া|সাবলেট/.test(pm.ownership)) add('KN-065', 'নিম্ন', 'ঘর, বিদ্যুৎ ও রান্না', `পাকা ঘর, কিন্তু টয়লেট "${pm.toilet}"`);
    if (/ঢালাই|কংক্রিট/.test(pm.roof) && /খড়|মাটি|ছন|পাটকাঠি/.test(pm.wall)) add('KN-068', 'মধ্যম', 'ঘর, বিদ্যুৎ ও রান্না', `ছাদ "${pm.roof}", কিন্তু দেয়াল "${pm.wall}"`, 'ঘরের উপকরণ সরেজমিনে দেখে সংশোধন করুন।');
    if (pm.rooms === 1 && (yesText(pm.dining) || yesText(pm.kitchen))) add('KN-070', 'মধ্যম', 'ঘর, বিদ্যুৎ ও রান্না', `কক্ষ মাত্র ১টি, কিন্তু পৃথক ${yesText(pm.dining) ? 'খাবার ঘর' : 'রান্নাঘর'} "হ্যাঁ"`);
    if (pm.rooms === 0) add('KN-071', 'মধ্যম', 'ঘর, বিদ্যুৎ ও রান্না', 'রুম/কক্ষ সংখ্যা ০');
    else if (pm.rooms) { const per = n / pm.rooms; if (per > 6) add('KN-071', 'মধ্যম', 'ঘর, বিদ্যুৎ ও রান্না', `প্রতি কক্ষে ${toBn(per.toFixed(1))} জন — অস্বাভাবিক`); else if (per > 3) add('KN-071', 'নিম্ন', 'ঘর, বিদ্যুৎ ও রান্না', `প্রতি কক্ষে ${toBn(per.toFixed(1))} জন — ঘিঞ্জি`); }
    const lpgFuel = /এলপিজি|এলপি গ্যাস|সিলিন্ডার/.test(pm.fuel);
    // only one direction: a household can cook mainly with wood and still use some LPG, so "wood + LPG kg" is not flagged
    if (lpgFuel && !pm.lpgKg) add('KN-072', 'উচ্চ', 'ঘর, বিদ্যুৎ ও রান্না', `রান্নার প্রধান জ্বালানি "${pm.fuel}", কিন্তু মাসিক এলপিজি ০ কেজি`, 'এলপিজি প্রধান জ্বালানি হলে মাসে কত কেজি লাগে তা লিখুন।');
    if (/সাপ্লাই|পাইপ|লাইনের গ্যাস|প্রাকৃতিক গ্যাস/.test(pm.fuel) && /ইউনিয়ন|পল্লী/.test(pm.location)) add('KN-069', 'মধ্যম', 'ঘর, বিদ্যুৎ ও রান্না', `পল্লী এলাকায় জ্বালানি "${pm.fuel}" — পাইপলাইন গ্যাস আছে কি না দেখুন`, 'সম্ভবত এলপিজি সিলিন্ডার — সংশোধন করুন।');
    const agri = /কৃষি/.test(pm.labour) || mem.some(m => /কৃষি|কৃষক/.test(job(m)));
    if (/জমি নেই|ভূমিহীন|^০ /.test(pm.land) && !agri && has(/সেচ|পাম্প|টিলার/)) add('KN-073', 'মধ্যম', 'ঘর, বিদ্যুৎ ও রান্না', 'জমি ও কৃষিকাজ নেই, অথচ সেচ পাম্প/টিলার আছে');
    if (pm.dieselKg > 0 && !agri) add('KN-073', 'মধ্যম', 'ঘর, বিদ্যুৎ ও রান্না', `কৃষিকাজ নেই, অথচ কৃষিতে ডিজেল ${toBn(pm.dieselKg)} কেজি`, 'কৃষিকাজ না থাকলে ডিজেল ০ করুন।');
    const kutcha = /মাটি|খড়|বাঁশ|পাটকাঠি|কাঁচা|ছন/.test(pm.wall) && /খড়|ছন|পলিথিন|মাটি/.test(pm.roof) && /মাটি/.test(pm.floor);
    if (kutcha && assets.length >= 6) add('KN-074', 'উচ্চ', 'ঘর, বিদ্যুৎ ও রান্না', `কাঁচা ঘর, কিন্তু ${toBn(assets.length)}টি ভোগ্য সম্পদ`, 'ঘর ও সম্পদ সরেজমিনে দেখুন।', {field: true});
    [['দেয়াল', pm.wall], ['ছাদ', pm.roof], ['মেঝে', pm.floor], ['পানির উৎস', pm.water], ['টয়লেট', pm.toilet]].filter(([, v]) => NA(v)).forEach(([k]) => add('KN-076', 'নিম্ন', 'ঘর, বিদ্যুৎ ও রান্না', `ঘরের "${k}" উত্তর ফাঁকা/প্রযোজ্য নয়`));
    if (/পৌর|সিটি/.test(pm.location) && A.perm && !NA(A.perm.union) && !/পৌর|সিটি/.test(A.perm.union)) add('KN-077', 'মধ্যম', 'ঠিকানা', `খানার অবস্থান "${pm.location}", কিন্তু ঠিকানায় ইউনিয়ন "${A.perm.union}"`);
    if (/ইউনিয়ন|পল্লী/.test(pm.location) && A.perm && /পৌরসভা|সিটি/.test(A.perm.union)) add('KN-077', 'মধ্যম', 'ঠিকানা', `খানার অবস্থান "${pm.location}", কিন্তু ঠিকানা "${A.perm.union}"`);
    const totalIncome = mem.reduce((s, m) => s + (m.income || 0), 0);
    const remitYes = yesText(pm.remit);
    const exp = EXPENSIVE.filter(([re]) => has(new RegExp(re)));
    if (!totalIncome && !remitYes && exp.length) add('KN-079', 'গুরুতর', 'সম্পদ বনাম আয়', `কোনো সদস্যের আয় বা রেমিট্যান্স নেই, অথচ দামি সম্পদ: ${exp.map(([re]) => re.split('|')[0]).join(', ')}`, 'আয়ের ঘর ফাঁকা কি না, নাকি উপহার/পুরোনো সম্পদ — জেনে নিন।');
    const val = exp.reduce((s, [, v]) => s + v, 0);
    if (totalIncome && val > totalIncome * 2) add('KN-080', 'মধ্যম', 'সম্পদ বনাম আয়', `দামি সম্পদের আনুমানিক দাম ${toBn(val)} টাকা, খানার মোট বার্ষিক আয় ${toBn(totalIncome)} টাকা`);
    if (mobileOk(ap.mobile) && assets.length && !has(/মোবাইল/)) add('KN-081', 'নিম্ন', 'সম্পদ বনাম আয়', 'আবেদনকারীর মোবাইল নম্বর আছে, কিন্তু সম্পদে "মোবাইল ফোন" নেই');
    if (!assets.length) add('KN-082', 'নিম্ন', 'সম্পদ বনাম আয়', 'পরিসম্পদের তালিকা পুরো ফাঁকা');

    // ১০. প্রবাস ও রেমিট্যান্স
    const abroad = (ex.abroadM || 0) + (ex.abroadF || 0) + (ex.abroadH || 0);
    if (abroad > 0 && /^না/.test(norm(pm.remit))) add('KN-083', 'উচ্চ', 'প্রবাস ও রেমিট্যান্স', `বিদেশে ${toBn(abroad)} জন সদস্য, কিন্তু ২ বছরে বিদেশ থেকে অর্থ পায়নি`, 'সম্প্রতি গেলে স্বাভাবিক; না হলে উত্তর সংশোধন করুন।');
    if (!abroad && mem.some(m => /প্রবাসী|বিদেশ/.test(job(m)))) add('KN-084', 'উচ্চ', 'প্রবাস ও রেমিট্যান্স', 'বিদেশে থাকা সদস্য ০, অথচ তালিকায় কেউ প্রবাসী');
    if (!abroad && remitYes) add('KN-085', 'মধ্যম', 'প্রবাস ও রেমিট্যান্স', 'বিদেশে কোনো সদস্য নেই, অথচ বিদেশ থেকে অর্থ পেয়েছে "হ্যাঁ"');

    // ১১. ঠিকানা (+ user's ward / village / post-code lists)
    const wards = parseList(st.allowedWards).map(Number), posts = parseList(st.postCodes);
    const villages = parseVillages(st.villages);
    const unionOk = s => !st.union || !s || skel(s) === skel(st.union) || sim(skel(s), skel(st.union)) >= 0.8;
    [['স্থায়ী', A.perm], ['তথ্য সংগ্রহের', A.coll]].forEach(([k, ad]) => {
      if (!ad) return;
      if (ad.ward == null) add('KN-087', 'নিম্ন', 'ঠিকানা', `${k} ঠিকানায় ওয়ার্ড নম্বর পড়া যায়নি ("${ad.wardText}")`);
      else {
        if (wards.length && !wards.includes(ad.ward)) add('KN-086', 'উচ্চ', 'ঠিকানা', `${k} ঠিকানার ওয়ার্ড ${toBn(ad.ward)} — অনুমোদিত ওয়ার্ড ${wards.map(toBn).join(', ')}`, 'এই ওয়ার্ডের আবেদন এখন নেওয়ার কথা নয় — নিশ্চিত হোন।');
        if (ad.ward < 1 || ad.ward > 9) add('KN-087', 'নিম্ন', 'ঠিকানা', `${k} ঠিকানার ওয়ার্ড ${toBn(ad.ward)} — ১–৯ এর বাইরে`);
      }
      if (ad.post && !/^\d{4}$/.test(ad.post)) add('KN-090', 'মধ্যম', 'ঠিকানা', `${k} ঠিকানার পোস্ট কোড "${ad.post}" — ৪ অঙ্কের নয়`);
      else if (ad.post && posts.length && !posts.includes(ad.post)) add('KN-090', 'উচ্চ', 'ঠিকানা', `${k} ঠিকানার পোস্ট কোড ${toBn(ad.post)} — হওয়ার কথা ${posts.map(toBn).join(', ')}`, 'সঠিক পোস্ট কোড বসান।');
      if (NA(ad.address) || norm(ad.address).length < 3) add('KN-089', 'নিম্ন', 'ঠিকানা', `${k} ঠিকানায় গ্রাম/মহল্লার নাম নেই`, 'মাঠে খানা খুঁজে পেতে গ্রাম/পাড়া লিখুন।');
      else if (/[<>{}\[\]@#$%^*=_|~`]/.test(ad.address)) add('KN-093', 'নিম্ন', 'ঠিকানা', `${k} ঠিকানায় অপ্রয়োজনীয় চিহ্ন: "${ad.address}"`);
      // village ↔ ward (user's list; spellings vary, so matched by sound in Bangla or English)
      if (villages.length && !NA(ad.address) && unionOk(ad.union)) {
        const v = findVillage(ad.address, villages);
        if (v && v.s >= 0.75) {
          if (ad.ward != null && v.ward !== ad.ward) add('KN-136', 'উচ্চ', 'ঠিকানা', `${k} ঠিকানার গ্রাম "${ad.address}" (≈ ${v.name}) ${toBn(v.ward)} নং ওয়ার্ডের, কিন্তু ওয়ার্ড লেখা ${toBn(ad.ward)}`, 'গ্রাম অথবা ওয়ার্ড — যেটি ভুল — সংশোধন করুন।');
          else ad.village = v.name;
        } else add('KN-136', 'নিম্ন', 'ঠিকানা', `${k} ঠিকানার গ্রাম "${ad.address}" ইউনিয়নের গ্রাম-তালিকায় পাওয়া যায়নি${v && v.s >= 0.5 ? ` (কাছাকাছি: ${v.name}, ${toBn(v.ward)} নং ওয়ার্ড)` : ''}`, 'গ্রামের নাম ও ওয়ার্ড যাচাই করুন।');
      }
    });
    if (A.perm && A.coll && ['district', 'upazila', 'union', 'ward'].some(k => String(A.perm[k] ?? '') !== String(A.coll[k] ?? '')))
      add('KN-091', 'তথ্য', 'ঠিকানা', 'স্থায়ী ও তথ্য সংগ্রহের ঠিকানা আলাদা');
    const um = String(A.entry.userId || '').match(/^usso\.([a-z]+)\.([a-z]+)\.e\d+$/i);
    if (A.entry.userId && !um) add('KN-122', 'মধ্যম', 'এন্ট্রি ব্যবহারকারী', `ইউজার আইডি "${A.entry.userId}" প্রচলিত ধরন (usso.<উপজেলা>.<জেলা>.e<সংখ্যা>) মেলে না`);
    if (um && A.perm) {
      if (!NA(A.perm.upazila) && sim(skel(um[1]), skel(A.perm.upazila)) < 0.6) add('KN-092', 'উচ্চ', 'এন্ট্রি ব্যবহারকারী', `এন্ট্রি ইউজারের উপজেলা "${um[1]}", আবেদনকারীর উপজেলা "${A.perm.upazila}"`, 'অন্য উপজেলার ইউজার এন্ট্রি দিয়েছেন কি না দেখুন।');
      if (!NA(A.perm.district) && sim(skel(um[2]), skel(A.perm.district)) < 0.6) add('KN-092', 'উচ্চ', 'এন্ট্রি ব্যবহারকারী', `এন্ট্রি ইউজারের জেলা "${um[2]}", আবেদনকারীর জেলা "${A.perm.district}"`);
    }
    // the তথ্যসংগ্রাহক's own wards (user's list): the household's ward must be one of them
    const cw = collectorWardsFor(A.entry.name, st.collectorWards);
    const hw = (A.coll && A.coll.ward != null) ? A.coll.ward : (A.perm ? A.perm.ward : null);
    if (cw && cw.wards.length && hw != null && !cw.wards.includes(hw))
      add('KN-086', 'উচ্চ', 'ঠিকানা', `তথ্যসংগ্রাহক ${cw.name}-এর দায়িত্বের ওয়ার্ড ${cw.wards.map(toBn).join(', ')} — কিন্তু এই খানা ${toBn(hw)} নং ওয়ার্ডের`,
        'অন্য তথ্যসংগ্রাহকের ওয়ার্ডের আবেদন কি না দেখুন; ওয়ার্ড ভুল হলে ঠিকানা সংশোধন করুন।');
    if (A.entry.mobile && [ap.mobile, ...mem.map(m => m.mobile)].includes(A.entry.mobile)) add('KN-123', 'উচ্চ', 'এন্ট্রি ব্যবহারকারী', 'এন্ট্রি ব্যবহারকারীর মোবাইল আবেদনকারী/সদস্যের মোবাইলের সাথে এক', 'স্বার্থের সংঘাত কি না দেখুন।');
    if (!NA(A.entry.name) && [ap.nameEn, ...mem.map(m => m.nameEn)].some(x => sameName(x, A.entry.name))) add('KN-123', 'উচ্চ', 'এন্ট্রি ব্যবহারকারী', 'এন্ট্রি ব্যবহারকারীর নাম আবেদনকারী/সদস্যের নামের সাথে এক');

    // ১২. মোবাইল ও ব্যাংক
    [['আবেদনকারীর', ap.mobile], ['এন্ট্রি ব্যবহারকারীর', A.entry.mobile]].forEach(([k, m]) => {
      if (!m) return;
      if (!mobileOk(m)) add('KN-094', 'মধ্যম', 'মোবাইল ও ব্যাংক', `${k} মোবাইল নম্বর ${m} সঠিক নয়`, '১১ অঙ্কের ০১৩–০১৯ নম্বর লিখুন।');
      const o = oddNumber(m); if (o) add('KN-012', 'মধ্যম', 'মোবাইল ও ব্যাংক', `${k} মোবাইল ${m} সন্দেহজনক — ${o}`, 'বানানো নম্বর কি না ফোন করে যাচাই করুন।');
    });
    const bk = A.bank || {};
    if (/^নিজ/.test(bk.owner) && !NA(bk.accName) && nameSim(bk.accName, ap.nameEn || ap.nameBn) < 0.6 && nameSim(bk.accName, ap.nameBn) < 0.6)
      add('KN-095', 'উচ্চ', 'মোবাইল ও ব্যাংক', `হিসাবের নাম "${bk.accName}", আবেদনকারী "${ap.nameBn}" — মালিকানা "নিজ"`, 'হিসাবটি আবেদনকারীর নিজের কি না দেখুন।');
    // KN-098 (bank account type without a number) is not checked: no application has an account number at this stage
    if (!NA(bk.branch) && A.perm && !NA(A.perm.upazila) && !bk.branch.includes(A.perm.upazila) && !(A.perm.district && bk.branch.includes(A.perm.district)))
      add('KN-096', 'নিম্ন', 'মোবাইল ও ব্যাংক', `ব্যাংক শাখা "${bk.branch}" খানার উপজেলা/জেলার নয়`);
    if (me && me.mobile && ap.mobile && me.mobile !== ap.mobile) add('KN-100', 'নিম্ন', 'মোবাইল ও ব্যাংক', 'আবেদনকারীর মোবাইল আর তালিকার "নিজ"-এর মোবাইল আলাদা');

    // ১৩. ভাতা  ·  ১৬. সময়
    const memDss = mem.some(m => m.dss === true);
    if (ex.dssBenefit != null && memDss !== ex.dssBenefit) add('KN-103', 'উচ্চ', 'প্রতিবন্ধিতা ও ভাতা', `সদস্য-স্তরে ডিএসএস সুবিধা "${memDss ? 'হ্যাঁ' : 'না'}", খানা-স্তরে "${ex.dssBenefit ? 'হ্যাঁ' : 'না'}"`);
    if (A.appDate) {
      const h = new Date(A.appDate).getHours();
      if (h >= +st.nightFrom || h < +st.nightTo) add('KN-120', 'মধ্যম', 'সময়', `আবেদন রাতে জমা (${toBn(A.appDateText)})`, 'অফলাইনে নেওয়া তথ্য রাতে সিঙ্ক হলে স্বাভাবিক।');
    }
    return finish(F);
  }

  const isoDob = d => `${d.y}-${String(d.m + 1).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
  function finish(F) {
    // same code + same message only once
    const seen = new Set();
    const out = F.filter(f => { const k = f.code + '|' + f.msg; if (seen.has(k)) return false; seen.add(k); return true; });
    out.sort((a, b) => b.w - a.w || a.code.localeCompare(b.code));
    return out;
  }
  const score = F => F.reduce((s, f) => s + f.w, 0);
  const counts = F => { const c = {}; Object.keys(SEV).forEach(k => { c[k] = 0; }); F.forEach(f => { c[f.sev]++; }); return c; };

  // ───────────── batch (all applications checked so far) ─────────────
  function batch(apps, settings) {
    const st = {...DEFAULTS, ...(settings || {})};
    const out = {};                       // id → flags
    // with: the other applications this finding is about (the খানা নিরীক্ষা page shows them side by side)
    const add = (id, code, sev, cat, msg, fix, withIds) => { (out[id] = out[id] || []).push({code, sev, w: SEV[sev], cat, msg, fix: fix || '', batch: true, ...(withIds ? {with: withIds} : {})}); };
    const rest = (set, id) => [...set].filter(x => x !== id);
    const list = apps.filter(a => a && a.id);
    const by = (keyFn, minLen = 1) => { const m = new Map(); list.forEach(a => { [].concat(keyFn(a) || []).forEach(k => { if (k && String(k).length >= minLen) { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(a.id); } }); }); return m; };
    const others = (set, id) => [...set].filter(x => x !== id).map(toBn).join(', ');
    by(a => a.members.map(m => m.idNo).concat(a.applicant.nid), 10).forEach((set, k) => { if (set.size > 1) set.forEach(id => add(id, 'KN-134', 'উচ্চ', 'অন্য আবেদনের সাথে মিল', `পরিচয় নম্বর ${toBn(k)} অন্য আবেদনেও আছে: ${others(set, id)}`, 'দুটো আবেদন পাশাপাশি দেখুন — একই খানা দুবার জমা কি না।', rest(set, id))); });
    by(a => a.applicant.mobile, 11).forEach((set, k) => { if (set.size > 1) set.forEach(id => add(id, 'KN-132', 'উচ্চ', 'অন্য আবেদনের সাথে মিল', `মোবাইল ${k} অন্য আবেদনেও: ${others(set, id)}`, '', rest(set, id))); });
    by(a => /\d{6,}/.test(a.bank.accNo) ? a.bank.accNo.replace(/\D/g, '') : null, 6).forEach((set, k) => { if (set.size > 1) set.forEach(id => add(id, 'KN-128', 'গুরুতর', 'অন্য আবেদনের সাথে মিল', `হিসাব নম্বর ${toBn(k)} একাধিক খানায়: ${others(set, id)}`, '', rest(set, id))); });
    by(a => a.perm && !NA(a.applicant.fatherBn) && !NA(a.applicant.motherBn) ? `${a.perm.ward}|${skel(cleanName(a.applicant.fatherBn))}|${skel(cleanName(a.applicant.motherBn))}` : null).forEach(set => {
      if (set.size > 1) set.forEach(id => add(id, 'KN-129', 'উচ্চ', 'অন্য আবেদনের সাথে মিল', `একই ওয়ার্ডে একই পিতা-মাতার আরেকটি আবেদন: ${others(set, id)}`, 'ভাই-বোন আলাদা খানা, নাকি একই খানা ভেঙে দুবার — যাচাই করুন।', rest(set, id)));
    });
    // KN-124: one user id, different names/mobiles
    const users = new Map();
    list.forEach(a => { const u = a.entry.userId; if (!u) return; if (!users.has(u)) users.set(u, new Set()); users.get(u).add(`${norm(a.entry.name).toUpperCase()}|${a.entry.mobile}`); });
    list.forEach(a => { const s = users.get(a.entry.userId); if (s && s.size > 1) add(a.id, 'KN-124', 'মধ্যম', 'এন্ট্রি ব্যবহারকারী', `ইউজার আইডি ${a.entry.userId}-এর নাম/মোবাইল ভিন্ন ভিন্ন আবেদনে ভিন্ন`, 'শেয়ার্ড লগইন বা ভুল এন্ট্রি কি না দেখুন।'); });
    // KN-127: several applications from one ward inside the window
    const win = (+st.batchWindowMin || 20) * 60000;
    const wardGroups = new Map();
    list.filter(a => a.appDate && a.perm).forEach(a => { const k = a.perm.ward; if (!wardGroups.has(k)) wardGroups.set(k, []); wardGroups.get(k).push(a); });
    wardGroups.forEach(g => {
      g.sort((x, y) => x.appDate - y.appDate);
      g.forEach((a, i) => {
        const near = g.filter(b => b !== a && Math.abs(b.appDate - a.appDate) <= win);
        if (near.length >= 2) add(a.id, 'KN-127', 'নিম্ন', 'ব্যাচ', `একই ওয়ার্ডে ${toBn(st.batchWindowMin)} মিনিটের মধ্যে আরও ${toBn(near.length)}টি আবেদন`, 'মাঠে না গিয়ে একসাথে এন্ট্রি কি না দেখুন।');
      });
    });
    // KN-133: forms with ≥85% identical answers (ignoring answers nearly everyone shares)
    const keys = ['headAge', 'headEdu', 'spouseEdu', 'labour', 'land', 'remit', 'wall', 'dining', 'kitchen', 'water', 'toilet', 'assetsText', 'roof', 'rooms', 'location', 'floor', 'fuel', 'electricity', 'ownership', 'lpgKg', 'dieselKg', 'size', 'children'];
    const near = {};
    if (list.length >= 3) {
      const common = keys.filter(k => { const c = new Map(); list.forEach(a => c.set(String(a.pmt[k]), (c.get(String(a.pmt[k])) || 0) + 1)); return Math.max(...c.values()) / list.length >= 0.9; });
      const use = keys.filter(k => !common.includes(k));
      if (use.length >= 5) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const same = use.filter(k => String(a.pmt[k]) === String(b.pmt[k])).length / use.length;
        if (same * 100 >= +st.sameAnswersPct) {
          const p = Math.round(same * 100);
          (near[a.id] = near[a.id] || []).push({id: b.id, pct: p});
          (near[b.id] = near[b.id] || []).push({id: a.id, pct: p});
        }
      }
    }
    // neighbours often answer the PMT alike (same village, same kind of house): ONE information line per application,
    // not a problem, with each similar application listed so it can be compared side by side
    Object.entries(near).forEach(([id, ps]) => {
      ps.sort((x, y) => y.pct - x.pct);
      const lo = ps[ps.length - 1].pct, hi = ps[0].pct;
      add(id, 'KN-133', 'তথ্য', 'অন্য আবেদনের সাথে মিল',
        `${toBn(ps.length)}টি আবেদনের সাথে পিএমটি উত্তর প্রায় এক (${toBn(lo)}${hi !== lo ? '–' + toBn(hi) : ''}%) — পাশাপাশি খানায় এটা স্বাভাবিক`,
        'সন্দেহ হলে পাশাপাশি মিলিয়ে দেখুন।', ps.map(x => x.id));
      out[id][out[id].length - 1].pairs = ps;
    });
    // KN-060: identical spending split everywhere
    if (list.length >= 5) {
      const c = new Map(); list.forEach(a => { const k = a.money.rows.map(r => r.what + ':' + r.amt).sort().join('|'); c.set(k, (c.get(k) || 0) + 1); });
      const top = Math.max(...c.values());
      if (top / list.length >= 0.9) list.forEach(a => add(a.id, 'KN-060', 'নিম্ন', 'অর্থ ব্যবহার', `${toBn(top)}টি আবেদনে খাত-বিভাজন হুবহু এক — ডিফল্ট/কপির সংকেত`));
    }
    Object.keys(out).forEach(k => { out[k] = finish(out[k]); });
    return out;
  }

  // ward-level patterns (KN-140 Whipple, 01-Jan share, KN-142 applications per ward)
  function wardStats(apps) {
    const W = new Map();
    apps.forEach(a => {
      const w = a.perm ? a.perm.ward : null;
      if (!W.has(w)) W.set(w, {ward: w, apps: 0, ages: [], jan1: 0, dobs: 0});
      const s = W.get(w); s.apps++;
      // the applicant ("নিজ") is left out: that date of birth is verified at entry
      a.members.filter(m => m.rel !== 'নিজ').forEach(m => { if (m.age != null) s.ages.push(m.age); if (m.dob && m.dob.valid) { s.dobs++; if (m.dob.d === 1 && m.dob.m === 0) s.jan1++; } });
    });
    return [...W.values()].map(s => {
      const r = s.ages.filter(x => x >= 23 && x <= 62);
      const whipple = r.length >= 20 ? Math.round(r.filter(x => x % 5 === 0).length / r.length * 500) : null;
      return {...s, whipple, jan1Pct: s.dobs ? Math.round(s.jan1 / s.dobs * 100) : 0};
    }).sort((a, b) => (a.ward ?? 99) - (b.ward ?? 99));
  }

  self.KN_RULES = {check, batch, wardStats, score, counts, SEV, DEFAULTS, toBn, skel, sim, nameSim, translit, oddNumber, isoDob, isBrnType};
})();
