// Tab helpers:
//  • focusMe — bring the list tab to the front (its যাচাই window has just been opened)
//  • closeMe — close a helper tab (a 🧾 চেক preview after its PDF was taken)
//  • knOpen — open / bring forward the খানা নিরীক্ষা page (khana/audit.html)
//  • knFetchBlob, knVerify — pass a request from the খানা নিরীক্ষা page to the fc.bhata.gov.bd tabs
const AUDIT = chrome.runtime.getURL('khana/audit.html');
const FC = 'https://fc.bhata.gov.bd/*';

// Last line of defence: Chrome's own "tab is being dragged" refusal is harmless (the action is retried below),
// so if it ever escapes anywhere in this worker it is not reported as an error. Every other error still shows.
const DRAG = /cannot be edited right now|user may be dragging/i;
self.addEventListener('unhandledrejection', e => { if (DRAG.test(String(e.reason && e.reason.message || e.reason))) e.preventDefault(); });
self.addEventListener('error', e => { if (DRAG.test(String(e.message || ''))) e.preventDefault(); });

// Chrome refuses tab changes for a moment while a tab is being dragged ("Tabs cannot be edited right now").
// Every tab/window change goes through here: wait and try again (up to ~5 s); a tab that is already gone is ignored.
const pause = ms => new Promise(r => setTimeout(r, ms));
async function safe(fn) {
  for (let k = 0; k < 25; k++) {
    try { return await fn(); }
    catch (e) {
      const m = String(e && e.message || e);
      if (/No tab with id|No window with id|Invalid tab ID/i.test(m)) return null;   // closed meanwhile: nothing to do
      if (!DRAG.test(m) || k === 24) { console.warn('DSS helper:', m); return null; }
      await pause(200);
    }
  }
  return null;
}
// Firefox for Android has no windows and ignores tab positions: if a tab cannot be put at a place, open it plainly
const tabCreate = async o => {
  const t = await safe(() => chrome.tabs.create(o));
  if (t || (o.index == null && o.windowId == null)) return t;
  return safe(() => chrome.tabs.create({url: o.url, active: o.active}));
};
const tabUpdate = (id, o) => safe(() => chrome.tabs.update(id, o));
const tabRemove = id => safe(() => chrome.tabs.remove(id));
const winFocus = id => (chrome.windows && id != null) ? safe(() => chrome.windows.update(id, {focused: true})) : Promise.resolve(null);
const findAudit = async () => ((await safe(() => chrome.tabs.query({url: AUDIT + '*'}))) || [])[0];

// exactly one খানা নিরীক্ষা page in the background, even when many check tabs finish at the same moment
let auditCreating = null;
async function ensureAudit() {
  const t = await findAudit();
  if (t) return t;
  if (!auditCreating) auditCreating = tabCreate({url: AUDIT, active: false}).finally(() => setTimeout(() => { auditCreating = null; }, 4000));
  return auditCreating;
}

// open / bring forward the খানা নিরীক্ষা page; with an application id it opens on that application (audit.html#id)
async function openAudit(focus, id) {
  const url = AUDIT + (id ? '#' + encodeURIComponent(id) : '');
  const tab = await findAudit();
  if (tab) {
    if (id) await tabUpdate(tab.id, {url});
    if (focus) { await tabUpdate(tab.id, {active: true}); await winFocus(tab.windowId); }
    return;
  }
  await tabCreate({url, active: !!focus});
}

// toolbar button: খানা নিরীক্ষা now opens over the fc.bhata.gov.bd page itself (same as on the tab/phone);
// on any other page it opens fc.bhata.gov.bd
chrome.action.onClicked.addListener(async tab => {
  if (tab && /^https:\/\/fc\.bhata\.gov\.bd\//.test(tab.url || '')) { try { await chrome.tabs.sendMessage(tab.id, {type: 'dhShowAudit'}); return; } catch (e) { /* not ready */ } }
  const t = ((await safe(() => chrome.tabs.query({url: FC}))) || [])[0];
  if (t) { await tabUpdate(t.id, {active: true}); await winFocus(t.windowId); try { await chrome.tabs.sendMessage(t.id, {type: 'dhShowAudit'}); } catch (e) { /* ignore */ } }
  else tabCreate({url: 'https://fc.bhata.gov.bd/', active: true});
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg) return;
  if (msg.type === 'focusMe' && sender.tab) { tabUpdate(sender.tab.id, {active: true}); winFocus(sender.tab.windowId); }
  if (msg.type === 'closeMe' && sender.tab) tabRemove(sender.tab.id);
  // several everify tabs at once (a page may open only one tab per click): first one in front, the rest behind it
  if (msg.type === 'openTabs' && Array.isArray(msg.urls)) {
    const ok = msg.urls.filter(u => /^https:\/\/everify\.bdris\.gov\.bd\//.test(u)).slice(0, 50);
    const at = sender.tab ? {index: sender.tab.index + 1, windowId: sender.tab.windowId} : {};
    (async () => { for (let k = 0; k < ok.length; k++) await tabCreate({url: ok[k], active: k === 0, ...(at.index != null ? {index: at.index + k, windowId: at.windowId} : {})}); })();
  }
  // PDFs fetched directly by the list tab: make sure the খানা নিরীক্ষা page is there (in the background) to read them
  if (msg.type === 'knEnsureAudit') ensureAudit();
  // comparison runs: load the খানা নিরীক্ষা page again so it reads with the newest files (results are kept)
  if (msg.type === 'knReloadAudit') (async () => { const t = await findAudit(); if (t) await safe(() => chrome.tabs.reload(t.id)); reply({ok: !!t}); })();
  // 🧾 চেক for many rows: each preview opens as a background tab next to the list
  if (msg.type === 'knBatchTab' && sender.tab) {
    tabCreate({url: msg.url, active: false, index: sender.tab.index + 1, windowId: sender.tab.windowId});
  }
  if (msg.type === 'knOpen') {
    // one of many: keep the খানা নিরীক্ষা page open (in the background) and close the preview tab
    if (msg.batch && sender.tab) {
      (async () => {
        await ensureAudit();
        await tabRemove(sender.tab.id);
      })();
      return;
    }
    // A 🧾 চেক tab: show the result in place of it (no jumping back to the list tab).
    if (msg.fromCheck && sender.tab) {
      (async () => {
        const tab = await findAudit();
        if (!tab) return tabUpdate(sender.tab.id, {url: AUDIT, active: true});
        await tabUpdate(tab.id, {active: true});
        await winFocus(tab.windowId);
        await tabRemove(sender.tab.id);
      })();
      return;
    }
    chrome.storage.local.get('kn_settings').then(d => {
      const auto = !!(d.kn_settings && d.kn_settings.autoOpen);   // off unless switched on: stay on the list tab
      openAudit(msg.force || auto, msg.id);
    }).catch(() => {});
  }
  if (msg.type === 'knFetchBlob') {
    (async () => {
      const tabs = (await safe(() => chrome.tabs.query({url: FC}))) || [];
      tabs.forEach(t => chrome.tabs.sendMessage(t.id, msg).catch(() => {}));
      reply({sent: tabs.length > 0});
    })();
    return true;
  }
  if (msg.type === 'knVerify') {
    // one fc tab is enough: it broadcasts to the list tabs, and the tab that has the row opens the যাচাই window
    (async () => {
      const tabs = (await safe(() => chrome.tabs.query({url: FC}))) || [];
      for (const t of tabs) {
        try { const r = await chrome.tabs.sendMessage(t.id, msg); if (r && r.ok) return reply({ok: true}); } catch (e) { /* tab without the helper */ }
      }
      reply({ok: false});
    })();
    return true;
  }
});
