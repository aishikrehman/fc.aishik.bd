// DSS Helper sync — Cloudflare Worker (KV binding: SYNC).
// Stores one locked (encrypted) blob per user under a 64-hex id. The key that locks it is made on the device from the
// fc.bhata.gov.bd account and never comes here, so this server cannot read anything it keeps.
const ORIGIN = 'https://fc.bhata.gov.bd';
export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': ORIGIN,
      'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, {headers: cors});
    try { return await handle(req, env, cors); }
    catch (e) { return new Response('try again later', {status: 503, headers: {...cors, 'Retry-After': '10'}}); }   // KV busy / limit: answer properly
  },
};
async function handle(req, env, cors) {
  {
    if ((req.headers.get('Origin') || '') !== ORIGIN) return new Response('forbidden', {status: 403, headers: cors});
    const m = new URL(req.url).pathname.match(/^\/v1\/([0-9a-f]{64})$/);
    if (!m) return new Response('not found', {status: 404, headers: cors});
    if (req.method === 'GET') {
      const v = await env.SYNC.get(m[1]);
      return v == null ? new Response(null, {status: 204, headers: cors}) : new Response(v, {headers: {...cors, 'Content-Type': 'text/plain', 'Cache-Control': 'no-store'}});
    }
    if (req.method === 'PUT') {
      const body = await req.text();
      if (body.length > 20 * 1024 * 1024) return new Response('too large', {status: 413, headers: cors});
      if (!/^[A-Za-z0-9+/=.]+$/.test(body)) return new Response('bad body', {status: 400, headers: cors});
      await env.SYNC.put(m[1], body);
      return new Response('ok', {headers: cors});
    }
    return new Response('method not allowed', {status: 405, headers: cors});
  }
}
