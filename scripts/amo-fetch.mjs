// Downloads the Mozilla-signed .xpi of one version already uploaded to addons.mozilla.org (unlisted is fine).
// Used by the Extension workflow when `web-ext sign` uploaded the file but lost its connection while waiting.
// usage: AMO_JWT_ISSUER=… AMO_JWT_SECRET=… node scripts/amo-fetch.mjs <version> <out.xpi> [minutes to wait]
import crypto from 'node:crypto';
import fs from 'node:fs';

const [version, out, minutes = '20'] = process.argv.slice(2);
const GUID = 'dss-helper@fc.aishik.bd';
const ISS = String(process.env.AMO_JWT_ISSUER || '').replace(/\s+/g, '');
const SEC = String(process.env.AMO_JWT_SECRET || '').replace(/\s+/g, '');
if (!version || !out || !ISS || !SEC) { console.error('usage: node scripts/amo-fetch.mjs <version> <out.xpi> [minutes]; needs AMO_JWT_ISSUER and AMO_JWT_SECRET'); process.exit(2); }

const b64u = x => Buffer.from(x).toString('base64url');
function jwt() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({alg: 'HS256', typ: 'JWT'}));
  const body = b64u(JSON.stringify({iss: ISS, jti: crypto.randomUUID(), iat: now, exp: now + 60}));
  const sig = crypto.createHmac('sha256', SEC).update(head + '.' + body).digest('base64url');
  return head + '.' + body + '.' + sig;
}
const auth = () => ({Authorization: 'JWT ' + jwt()});
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url) {
  for (let k = 0; k < 5; k++) {                           // a dropped connection is tried again
    try { return await fetch(url, {headers: auth()}); } catch (e) { console.log('network:', e.message, '— again'); await sleep(5000 * (k + 1)); }
  }
  throw new Error('no connection to addons.mozilla.org');
}

const api = `https://addons.mozilla.org/api/v5/addons/addon/${encodeURIComponent(GUID)}/versions/v${encodeURIComponent(version)}/`;
const until = Date.now() + Number(minutes) * 60000;
for (;;) {
  const r = await get(api);
  if (!r.ok) throw new Error(`version ${version}: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
  const v = await r.json();
  const f = v.file || {};
  console.log(`version ${version}: file status ${f.status || '?'}`);
  if (f.status === 'public' && f.url) {
    const d = await get(f.url);
    if (!d.ok) throw new Error(`download: HTTP ${d.status}`);
    const buf = Buffer.from(await d.arrayBuffer());
    fs.writeFileSync(out, buf);
    console.log(`signed file saved: ${out} (${buf.length} bytes)`);
    break;
  }
  if (f.status === 'disabled') throw new Error('Mozilla did not sign this version (disabled) — see the add-on on addons.mozilla.org');
  if (Date.now() > until) throw new Error('still not signed — try the workflow again later');
  await sleep(20000);
}
