// No emoji pictures in the helper: the site's own line icons (Material Design Icons) instead — on the fc.bhata pages
// (where the icon font is already loaded) and on the খানা নিরীক্ষা page (which borrows the site's icon stylesheet).
(() => {
  if (window.__dhIcons) return; window.__dhIcons = true;
  if (window.__DH_ICONS_ALL) {
    // the খানা নিরীক্ষা page: the stylesheet of the fc.bhata page that opened it, else a public copy of the same icons
    let href = null;
    try { for (const w of [window.parent, window.opener]) { if (!w || w === window) continue;
      const l = [...w.document.querySelectorAll('link[rel=stylesheet]')].find(x => /chunk-vendors|materialdesignicons/.test(x.href)); if (l) { href = l.href; break; } } } catch (e) { /* not reachable */ }
    const add = h => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = h; document.head.appendChild(l); return l; };
    const l = add(href || 'https://cdn.jsdelivr.net/npm/@mdi/font@7.4.47/css/materialdesignicons.min.css');
    if (href) l.onerror = () => add('https://cdn.jsdelivr.net/npm/@mdi/font@7.4.47/css/materialdesignicons.min.css');
    const st = document.createElement('style');
    st.textContent = '.dh-ic{font-size:1.15em;line-height:1;vertical-align:-.14em;margin-right:4px;color:inherit;font-style:normal}.dh-ic:last-child{margin-right:0}';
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
  let icT = 0;
  const iconSoon = () => { if (icT) return; icT = setTimeout(() => { icT = 0; document.querySelectorAll(HELPER).forEach(el => { if (!el.parentElement || !el.parentElement.closest(HELPER)) iconize(el); }); }, 60); };
  new MutationObserver(iconSoon).observe(document.documentElement, {childList: true, subtree: true, characterData: true});
  iconSoon();
})();
