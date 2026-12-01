// The application's own data (the JSON the site's preview page is drawn from) → the same structure parse.js makes
// from the PDF, so every rule works unchanged — but with no PDF to download or read, it takes a millisecond.
// lookups: {type: {id: Bangla label}} from the site's public lookup lists (see hook.js).
(() => {
  const P = self.KN_PARSE;
  // lookup list numbers used by the site's own form
  const LK = {gender: 2, edu: 8, religion: 9, disability: 11, marital: 32, nationality: 33, profession: 34, relation: 41, facility: 42, health: 43, livelihood: 44, literacy: 45};
  const TYPES = [...new Set(Object.values(LK))];
  const nm = o => o == null ? '' : typeof o === 'object' ? (o.name_bn || o.value_bn || o.name_en || o.value_en || '') : String(o);
  const yn = v => v === true || v === 1 || v === '1' ? 'হ্যাঁ' : v === false || v === 0 || v === '0' ? 'না' : '';
  const pad = n => String(n).padStart(2, '0');
  // the PDF prints times as "২৯-১১-২০২৬ ০৫:৩৯ পিএম"; the same shape here, so parse.js reads it the same way
  const stamp = s => {
    const t = s ? Date.parse(String(s).replace(' ', 'T')) : NaN;
    if (isNaN(t)) return '';
    const d = new Date(t), h = d.getHours();
    return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(h % 12 || 12)}:${pad(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
  };
  // the application object is the one with family_members; the rest of the answer (money use, entry user) sits beside it
  function findApp(j, depth = 0) {
    if (!j || typeof j !== 'object' || depth > 3) return null;
    if (Array.isArray(j.family_members) && (j.application_id || j.id)) return j;
    for (const k of Object.keys(j)) { const r = findApp(j[k], depth + 1); if (r) return r; }
    return null;
  }
  function findKey(j, key, depth = 0) {
    if (!j || typeof j !== 'object' || depth > 3) return undefined;
    if (key in j && j[key] != null) return j[key];
    for (const k of Object.keys(j)) { if (j[k] && typeof j[k] === 'object' && !Array.isArray(j[k])) { const r = findKey(j[k], key, depth + 1); if (r !== undefined) return r; } }
    return undefined;
  }
  // location record with its parents: ward → union → upazila → district → division
  function chain(loc) {
    const out = [];
    for (let o = loc, k = 0; o && typeof o === 'object' && k < 8; o = o.parent, k++) out.push(o);
    return out.reverse();
  }
  // the raw answer gives most places as bare id numbers (e.g. district 35, ward 24124) — never print those:
  // a number is looked up in the location chain by id; otherwise the chain level of that kind is used
  function place(objs, loc) {
    const c = chain(loc), by = re => c.find(o => re.test(String(o.type || '')));
    const pos = i => c[i];
    const one = v => v && typeof v === 'object' ? nm(v) : (v != null && v !== '' ? nm(c.find(o => String(o.id) === String(v))) : '');
    const get = (k, re, i) => one(objs[k]) || nm(by(re)) || (c.length >= 5 ? nm(pos(i)) : '');
    return {
      'বিভাগ': get('division', /div/i, 0), 'জেলা': get('district', /dist/i, 1), 'উপজেলা': get('upazila', /upa|thana/i, 2),
      'ইউনিয়ন': get('union', /union|pour/i, 3), 'ওয়ার্ড': get('ward', /ward/i, 4).replace(/[-–—]/g, ' '),   // "নং-০৩" is ward 3, not −3
    };
  }
  const idTypeOf = t => /brn|birth|জন্ম/i.test(String(t || '')) ? 'জন্ম নিবন্ধন' : /nid|জাতীয়|এনআইডি/i.test(String(t || '')) ? 'এনআইডি' : String(t) === '2' ? 'জন্ম নিবন্ধন' : 'এনআইডি';

  // The site's data writes য় ড় ঢ় as one letter each; the PDF (and every rule) uses the two-part form (য + ়).
  // Everything is brought to the PDF's form first, otherwise words like "কোথায়" or "হিজড়া" would not match.
  const BN_ONE = {'ড়': 'ড়', 'ঢ়': 'ঢ়', 'য়': 'য়'};
  const fixBn = v => typeof v === 'string' ? v.replace(/[ড়ঢ়য়]/g, c => BN_ONE[c])
    : Array.isArray(v) ? v.map(fixBn) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fixBn(x)])) : v;
  function toApp(json, lookups, base) {
    json = fixBn(json); lookups = fixBn(lookups || {});
    const D = findApp(json);
    if (!D) return null;
    const L = (type, id) => id == null ? '' : ((lookups && lookups[type]) || {})[id] || '';
    const media = p => !p ? '' : /^(https?:|data:)/.test(p) ? p : (base || 'https://familycard-api.bhata.gov.bd') + '/cloud/' + String(p).replace(/^\/+/, '');
    const S = {};
    S.top = {'আবেদন আইডি': String(D.application_id || ''), 'আবেদনের তারিখ': stamp(D.created_at)};
    S.program = {'প্রধান কার্যক্রম': nm(D.main_program), 'উপ-কার্যক্রম': nm(D.program), 'সদস্য সংখ্যা': String(D.no_of_family_members ?? '')};
    S.personal = {
      'নাম (ইংরেজি)': D.name_en || '', 'নাম (বাংলা)': D.name_bn || '', 'লিঙ্গ': L(LK.gender, D.gender_id) || nm(D.gender),
      'এনআইডি / জন্ম নিবন্ধন নম্বর': D.verification_number || '', 'জাতীয়তা': nm(D.nationality), 'মোবাইল': D.mobile || '', 'ইমেইল': D.email || '',
      'জন্ম তারিখ': D.date_of_birth || '', 'বয়স': String(D.age ?? ''),
      'পিতার নাম (ইংরেজি)': D.father_name_en || '', 'পিতার নাম (বাংলা)': D.father_name_bn || '',
      'মাতার নাম (ইংরেজি)': D.mother_name_en || '', 'মাতার নাম (বাংলা)': D.mother_name_bn || '',
      'স্বামী/স্ত্রীর নাম (ইংরেজি)': D.spouse_name_en || '', 'স্বামী/স্ত্রীর নাম (বাংলা)': D.spouse_name_bn || '',
      'বৈবাহিক অবস্থা': nm(D.marital_status), 'ধর্ম': nm(D.religion), 'শিক্ষা': nm(D.education_status), 'পেশা': nm(D.profession),
    };
    S.perm = {...place({division: D.permanent_division_id, district: D.permanent_district_id, upazila: D.permanent_thana_id || D.permanent_upazila_id, union: D.permanent_union_id, ward: D.permanent_ward_id}, D.permanent_location),
      'ঠিকানা': D.permanent_address || '', 'পোস্ট কোড': String(D.permanent_post_code || '')};
    S.coll = {...place({division: D.division_id || D.current_division_id, district: D.district_id || D.current_district_id, upazila: D.thana_id || D.current_thana_id || D.current_upazila_id, union: D.union_id || D.current_union_id, ward: D.ward_id || D.current_ward_id}, D.current_location),
      'ঠিকানা': D.current_address || '', 'পোস্ট কোড': String(D.current_post_code || D.post_code || '')};
    const hasBank = !!(D.bank || D.bank_name), hasMfs = !!(D.mfs || D.mfs_name);
    S.bank = {'হিসাবের ধরন': hasBank ? 'ব্যাংক হিসাব' : hasMfs ? 'মোবাইল ব্যাংকিং' : '', 'ব্যাংক': nm(D.bank) || D.bank_name || nm(D.mfs) || D.mfs_name || '',
      'শাখা': nm(D.branch) || D.branch_name || '', 'হিসাবের নাম': D.account_name || '', 'হিসাব নম্বর': D.account_number || '', 'হিসাবের মালিক': nm(D.account_owner)};
    // PMT: each question with its chosen answer(s); the three "পরিসম্পদ" questions become one list
    S.pmt = {};
    const subs = D.subvariable || [];
    let assets = [];
    (D.variable || []).forEach(v => {
      const ans = subs.filter(s => s.parent_id === v.id).map(s => s.name_bn || s.value || s.name_en || '').filter(Boolean);
      const label = (v.name_bn || v.name_en || '').trim();
      if (/পরিসম্পদ/.test(label)) { assets = assets.concat(ans); return; }
      S.pmt[label in S.pmt ? label + ' #2' : label] = ans.join(', ');
    });
    assets = [...new Set(assets)];
    S.pmt['খানার মালিকানাধীন পরিসম্পদ'] = assets.length ? assets.join(', ') : 'নেই';
    // অতিরিক্ত ভাতার তথ্য: the question and the chosen option
    S.extra = {};
    const vals = D.allow_addi_field_value || [];
    (D.allow_addi_fields || []).forEach(f => {
      const v = vals.find(x => x.additional_field_id === f.id);
      S.extra[(f.name_bn || f.name_en || '').replace(/\s+/g, ' ').trim()] = v ? (v.value_bn || v.value_en || String(v.value ?? '')) : '';
    });
    const ext = findKey(json, 'external_info') || {}, cbu = D.created_by_family_card_user || findKey(json, 'created_by_family_card_user') || {};
    const enu = findKey(json, 'enumerator') || {};   // the raw answer also names the তথ্যসংগ্রাহক: {full_name, username}
    const uid = [cbu.username, enu.username, ext.user_id, cbu.user_name].find(x => x && !/^\d+$/.test(String(x))) || '';
    S.entry = {'ব্যবহারকারীর নাম': ext.user_name_en || enu.full_name || cbu.full_name || cbu.name || '', 'ব্যবহারকারীর মোবাইল': ext.user_mobile || cbu.mobile || '', 'ইউজার আইডি': uid};
    const members = (D.family_members || []).map((m, i) => ({no: i + 1, title: `সদস্য ${i + 1}`, f: {
      'নাম (বাংলা)': m.name_bn || '', 'নাম (ইংরেজি)': m.name_en || '', 'যাচাইকরণের ধরন': idTypeOf(m.verification_type) + ' নম্বর',
      [idTypeOf(m.verification_type) + ' নম্বর']: m.verification_number || '', 'জন্ম তারিখ': m.dob || '',
      'সম্পর্ক': nm(m.relationship) || L(LK.relation, m.relationship_id), 'পিতার নাম': m.father_name_bn || '', 'মাতার নাম': m.mother_name_bn || '',
      'লিঙ্গ': L(LK.gender, m.gender_id), 'বৈবাহিক অবস্থা': L(LK.marital, m.maritial_status_id ?? m.marital_status_id), 'ধর্ম': L(LK.religion, m.religion_id),
      'মোবাইল নম্বর': m.mobile_number || '', 'পেশা': L(LK.profession, m.profession_id), 'বার্ষিক আয়': String(m.estimate_annual_income ?? ''),
      'সরকারি চাকরিজীবী': yn(m.is_gov_job_holder), 'প্রতিবন্ধী': yn(m.is_member_disabled), 'প্রতিবন্ধীর ধরন': L(LK.disability, m.disability_type_id),
      'সাক্ষরতা': L(LK.literacy, m.literacy_id), 'বর্তমানে শিক্ষার্থী': yn(m.is_currently_student), 'শিক্ষাগত যোগ্যতা': L(LK.edu, m.education_status_id),
      'স্বাস্থ্য': L(LK.health, m.health_condition_id), 'জীবিকার পেশা': L(LK.livelihood, m.livelihood_profession_id),
      'সামাজিক নিরাপত্তা': yn(m.is_ssnp_covered), 'ডিএসএস': yn(m.is_dss_training_or_financial_benefit),
      'সরকারি কার্ডের ধরন': (m.facilities_ids || []).map(id => L(LK.facility, typeof id === 'object' ? id.id : id)).filter(Boolean).join(', '),
    }}));
    const cash = findKey(json, 'cash_usages') || [];
    const rows = (Array.isArray(cash) ? cash : []).map(c => ({what: nm(c) || c.keyword || '', amt: +c.amount || 0, raw: String(c.amount ?? ''), other: c.other_detail || ''}));
    const money = {rows, total: rows.length ? rows.reduce((s, r) => s + r.amt, 0) : null};
    const photos = {photo: media(D.image), sign: media(D.signature), house: media(D.house_image)};
    const R = {meta: {Producer: 'mPDF (সাইটের তথ্য — JSON)', Title: 'পরিবার কার্ড আবেদনপত্র'}, pages: 0, images: 0,
      page1Images: [D.image, D.signature, D.house_image].filter(Boolean).length, footer: '', photos};
    const app = P.structure(R, {sections: S, members, money, warnings: []});
    app.source = 'json';
    app.pid = D.id;
    app.status = D.status || '';
    return app;
  }
  self.KN_JSON = {toApp, TYPES};
})();
