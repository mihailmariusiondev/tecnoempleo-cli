// Loaded with `node --import`: blocks every socket and answers `fetch` from a recorder (no browser, no CDP).
// TE_LOG: file that receives one JSON line per attempted request. TE_HTTP: JSON {path: {status, headers, body}}
// answers the HTTP transport's page reads. TE_FETCH_BODY: body of every other (public asset) fetch, for drift --live.
import { appendFileSync } from 'node:fs';
import net from 'node:net';
import { syncBuiltinESMExports } from 'node:module';
import timers from 'node:timers/promises';

timers.setTimeout = async () => {};
syncBuiltinESMExports();

const log = entry => process.env.TE_LOG && appendFileSync(process.env.TE_LOG, JSON.stringify(entry) + '\n');
net.Socket.prototype.connect = function () { log({ blocked: 'socket' }); throw new Error('network blocked by tests/guard.mjs'); };

globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  if (process.env.TE_HTTP && url.startsWith('https://www.tecnoempleo.com/')) {
    const reply = JSON.parse(process.env.TE_HTTP)[new URL(url).pathname];
    log({ http: new URL(url).pathname, method: init.method || 'GET', body: init.body ? String(init.body) : undefined,
      origin: init.headers?.Origin, cookie: init.headers?.Cookie, agent: init.headers?.['User-Agent'], redirect: init.redirect });
    if (!reply) throw new TypeError('network blocked by tests/guard.mjs');
    const headers = new Headers(reply.headers);
    for (const line of reply.setCookie || []) headers.append('set-cookie', line);
    return new Response(reply.body ?? '', { status: reply.status ?? 200, headers });
  }
  if (process.env.TE_FETCH_BODY != null && !url.startsWith('http://127.0.0.1')) {
    log({ fetch: url, method: init.method || 'GET' });
    const body = Buffer.from(process.env.TE_FETCH_BODY);
    return { ok: true, status: 200, headers: new Headers(), arrayBuffer: async () => body };
  }
  log({ fetch: url, method: init.method || 'GET' });
  throw new TypeError('network blocked by tests/guard.mjs');
};
