// everify.bdris.gov.bd — fills in the birth registration number and date of birth sent by the helper
// (as "#dh=<number>,<YYYY-MM-DD>" in the address; the "#" part never goes to the server).
// The captcha and the Search button are always left to the user.
(() => {
  const m = location.hash.match(/^#dh=([^&]+)/);
  if (!m) return;
  const [ubrn, dob] = decodeURIComponent(m[1]).split(',');
  history.replaceState(null, '', location.pathname + location.search);     // keep the address clean
  const set = (el, v) => {
    if (!el || !v) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, v);
    el.dispatchEvent(new Event('input', {bubbles: true}));
    el.dispatchEvent(new Event('change', {bubbles: true}));
  };
  let tries = 0;
  const fill = () => {
    const u = document.getElementById('ubrn'), d = document.getElementById('BirthDate'), c = document.getElementById('CaptchaInputText');
    if (!u || !d) { if (++tries < 40) setTimeout(fill, 150); return; }
    set(u, ubrn); set(d, dob);
    if (c) c.focus();
    const note = document.createElement('div');
    note.textContent = `হেল্পার জন্ম নিবন্ধন নম্বর (${ubrn}) ও জন্ম তারিখ (${dob}) বসিয়েছে — ক্যাপচা লিখে Search চাপুন।`;
    note.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:99999;background:#1e4e8c;color:#fff;padding:8px 14px;border-radius:8px;font:14px "Segoe UI","Nirmala UI",sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.2)';
    document.body.appendChild(note);
    setTimeout(() => note.remove(), 8000);
  };
  fill();
})();
