// Repairs Bangla text taken out of an ISPMIS (mPDF + Kalpurush) PDF.
// The PDF keeps glyphs in the order they are drawn, so:
//   • conjuncts and special shapes are private-use codes (table in pua.js)
//   • ি ে ৈ come BEFORE the letter they follow in writing; ো / ৌ are split into ে … া / ে … ৗ
//   • the reph (র্) comes AFTER the letters it belongs before
// fixBn() turns that back into normal Unicode text.
(() => {
  const PUA = self.KN_PUA || {};
  const isCons = c => (c >= 'ক' && c <= 'হ') || (c >= 'ড়' && c <= 'য়') || c === 'ৎ';
  const HAS = '্', NUKTA = '়', REPH = '\u0001';
  const PRE = new Set(['ি', 'ে', 'ৈ']);
  const SIGN = c => (c >= 'া' && c <= 'ৌ') || c === 'ৗ' || c === 'ঁ' || c === 'ং' || c === 'ঃ';

  // one consonant cluster from position i: C (়) (্ C (়))* (্ at the very end of a half form)
  function cluster(s, i) {
    if (!isCons(s[i])) return i;
    let j = i + 1;
    if (s[j] === NUKTA) j++;
    while (s[j] === HAS && isCons(s[j + 1])) { j += 2; if (s[j] === NUKTA) j++; }
    return j;
  }

  function fixBn(raw) {
    if (!raw) return '';
    let s = '';
    for (const ch of String(raw)) {
      const cp = ch.codePointAt(0);
      if (cp >= 0xE000 && cp <= 0xF8FF) s += PUA[cp.toString(16)] ?? '';
      else s += ch;
    }
    s = s.replace(/‌|‍|◌/g, '');
    if (!/[ঀ-৿\u0001]/.test(s)) return s;
    const out = [];          // syllables: [text], so a reph can go in front of the last one
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (PRE.has(c) && isCons(s[i + 1])) {
        const j = cluster(s, i + 1);
        let syl = s.slice(i + 1, j), k = j;
        if (s[k] === REPH) { syl = 'র্' + syl; k++; }          // reph drawn between the cluster and the vowel's other half
        if (c === 'ে' && s[k] === 'া') { syl += 'ো'; k++; }        // ো
        else if (c === 'ে' && s[k] === 'ৗ') { syl += 'ৌ'; k++; }   // ৌ
        else syl += c;
        while (k < s.length && SIGN(s[k]) && !PRE.has(s[k])) syl += s[k++];
        out.push(syl); i = k; continue;
      }
      if (isCons(c)) {
        const j = cluster(s, i);
        let syl = s.slice(i, j), k = j;
        while (k < s.length && SIGN(s[k]) && !PRE.has(s[k])) syl += s[k++];
        out.push(syl); i = k; continue;
      }
      if (c === REPH) {
        if (out.length && isCons(out[out.length - 1][0])) out[out.length - 1] = 'র্' + out[out.length - 1];
        else out.push('র্');
        i++; continue;
      }
      out.push(c); i++;
    }
    return out.join('')
      .replace(/([ুূৃ])্য/g, '্য$1')   // দু্য → দ্যু (ু is drawn before the ya-phala)
      .normalize('NFC');
  }

  // A label "skeleton" for matching even if a repair is imperfect: consonants and digits only.
  const skel = s => String(s || '').replace(/[^ক-হৎড়-য়A-Za-z0-9০-৯]/g, '');
  self.KN_BN = {fixBn, skel};
})();
