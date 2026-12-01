// No emoji pictures in the helper: the site's own line icons (Material Design Icons) instead — on the fc.bhata pages
// (where the icon font is already loaded) and on the খানা নিরীক্ষা page (which loads the same icon font).
(() => {
  if (window.__dhIcons) return; window.__dhIcons = true;
  const IC_CSS = '.dh-ic{font-size:1.15em;line-height:1;vertical-align:-.14em;margin-right:4px;color:inherit;font-style:normal}.dh-ic:last-child{margin-right:0}';
  if (window.__DH_ICONS_ALL) {
    // the খানা নিরীক্ষা page: only the icon font (the site's whole stylesheet would restyle the page's own boxes)
    const l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = 'https://cdn.jsdelivr.net/npm/@mdi/font@7.4.47/css/materialdesignicons.min.css';
    document.head.appendChild(l);
    const st = document.createElement('style');
    st.textContent = IC_CSS;
    document.head.appendChild(st);
  }
  const ICONS = {'🧾': 'clipboard-check-outline', '📋': 'clipboard-text-outline', '🏷': 'tag-outline', '📅': 'calendar-blank-outline',
    '🔎': 'magnify', '⚙': 'cog-outline', '⬇': 'download', '📝': 'note-edit-outline', '👤': 'account', '👪': 'account-group',
    '🔒': 'lock', '🔓': 'lock-open-variant-outline', '🙈': 'eye-off-outline', '🖨': 'printer', '🔁': 'refresh', '📞': 'phone',
    '✅': 'check-circle', '⏳': 'timer-sand', '⚠': 'alert-outline', '📄': 'file-document-outline', '💬': 'comment-outline',
    '🖥': 'monitor', '✎': 'pencil', '📂': 'folder-open-outline', '🗑': 'delete-outline', '⚖': 'scale-balance', '🏠': 'home-outline'};
  const ICON_RE = new RegExp('(' + Object.keys(ICONS).join('|') + ')\uFE0F?', 'g');
  // on the site: only the helper's own parts; on the খানা নিরীক্ষা page: all of it
  const HELPER = window.__DH_ICONS_ALL ? 'body' : '[id^="dh-"],td.dh-kncol,td.dh-idcell,.dh-kn,.dh-tags';
  function iconize(root) {
    const els = [root, ...root.querySelectorAll('[title],[aria-label],[placeholder]')];
    els.forEach(el => ['title', 'aria-label', 'placeholder'].forEach(a => {
      const v = el.getAttribute && el.getAttribute(a);
      if (v && ICON_RE.test(v)) { ICON_RE.lastIndex = 0; el.setAttribute(a, v.replace(ICON_RE, '').replace(/^\s+/, '').replace(/\s{2,}/g, ' ')); }
      ICON_RE.lastIndex = 0;
    }));
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), hits = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) { ICON_RE.lastIndex = 0; if (ICON_RE.test(n.data)) hits.push(n); }
    hits.forEach(n => {
      const p = n.parentNode; if (!p) return;
      if (p.closest('option,select,textarea,script,style,title')) { n.data = n.data.replace(ICON_RE, '').replace(/^\s+/, ''); return; }
      const f = document.createDocumentFragment(); let last = 0; ICON_RE.lastIndex = 0;
      for (let m; (m = ICON_RE.exec(n.data));) {
        if (m.index > last) f.append(n.data.slice(last, m.index));
        const i = document.createElement('i'); i.className = 'mdi mdi-' + ICONS[m[1]] + ' dh-ic'; i.setAttribute('aria-hidden', 'true');
        f.append(i); last = m.index + m[0].length;
      }
      if (last < n.data.length) f.append(n.data.slice(last));
      p.replaceChild(f, n);
    });
  }
  // a whole page made as text (print, compare, the downloaded report): the same, plus the icon font in its <head>
  window.__dhIconHtml = html => {
    html = String(html); ICON_RE.lastIndex = 0;
    if (!ICON_RE.test(html)) { ICON_RE.lastIndex = 0; return html; }
    ICON_RE.lastIndex = 0;
    let plain = 0;                                  // inside <title>, <style>, <script>, <option>, <textarea>: no markup
    const out = html.split(/(<[^>]*>)/).map(part => {
      if (part[0] === '<') {
        const m = /^<(\/?)(title|style|script|textarea|option)\b/i.exec(part);
        if (m) plain = Math.max(0, plain + (m[1] ? -1 : 1));
        return part.replace(ICON_RE, '');           // attributes (tooltips, labels): just without the picture
      }
      return plain ? part.replace(ICON_RE, '') : part.replace(ICON_RE, (x, e) => '<i class="mdi mdi-' + ICONS[e] + ' dh-ic" aria-hidden="true"></i>');
    }).join('');
    const head = '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@mdi/font@7.4.47/css/materialdesignicons.min.css"><style>' + IC_CSS + '</style>';
    return /<head[^>]*>/i.test(out) ? out.replace(/<head[^>]*>/i, h => h + head) : head + out;
  };
  let icT = 0;
  const iconSoon = () => { if (icT) return; icT = setTimeout(() => { icT = 0; document.querySelectorAll(HELPER).forEach(el => { if (!el.parentElement || !el.parentElement.closest(HELPER)) iconize(el); }); }, 60); };
  new MutationObserver(iconSoon).observe(document.documentElement, {childList: true, subtree: true, characterData: true});
  iconSoon();
})();
