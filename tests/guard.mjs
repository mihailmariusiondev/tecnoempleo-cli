// Loaded with `node --import`: blocks every socket and replaces Chrome (CDP tab list + page evaluation) with a recorder.
// TE_LOG: file that receives one JSON line per attempted request. TE_TABS: JSON tab list (else Chrome is down).
// TE_FETCH_BODY: body of every non-CDP fetch. TE_PAGE: JSON object every page read returns (the shape readDocument() builds inside Chrome).
import { appendFileSync } from 'node:fs';
import net from 'node:net';
import { syncBuiltinESMExports } from 'node:module';
import timers from 'node:timers/promises';

timers.setTimeout = async () => {};
syncBuiltinESMExports();
const pages = process.env.TE_PAGES && JSON.parse(process.env.TE_PAGES);
let index = 0;

const log = entry => process.env.TE_LOG && appendFileSync(process.env.TE_LOG, JSON.stringify(entry) + '\n');
net.Socket.prototype.connect = function () { log({ blocked: 'socket' }); throw new Error('network blocked by tests/guard.mjs'); };

globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  log({ fetch: url, method: init.method || 'GET' });
  if (/^http:\/\/127\.0\.0\.1:\d+\/json\/list$/.test(url) && process.env.TE_TABS) {
    return { ok: true, status: 200, json: async () => JSON.parse(process.env.TE_TABS) };
  }
  // TE_HTTP: JSON {path: {status, headers, body}}; answers the HTTP transport's page reads and logs the Cookie header it sent.
  if (process.env.TE_HTTP && url.startsWith('https://www.tecnoempleo.com/')) {
    const reply = JSON.parse(process.env.TE_HTTP)[new URL(url).pathname];
    log({ http: new URL(url).pathname, method: init.method || 'GET', body: init.body ? String(init.body) : undefined, origin: init.headers?.Origin, cookie: init.headers?.Cookie, agent: init.headers?.['User-Agent'], redirect: init.redirect });
    if (!reply) throw new TypeError('network blocked by tests/guard.mjs');
    const headers = new Headers(reply.headers);
    for (const line of reply.setCookie || []) headers.append('set-cookie', line);
    return new Response(reply.body ?? '', { status: reply.status ?? 200, headers });
  }
  // TE_FETCH_BODY: the body every other (public asset) fetch returns, for drift --live.
  if (process.env.TE_FETCH_BODY != null && !url.startsWith('http://127.0.0.1')) {
    const body = Buffer.from(process.env.TE_FETCH_BODY);
    return { ok: true, status: 200, headers: new Headers(), arrayBuffer: async () => body };
  }
  throw new TypeError('network blocked by tests/guard.mjs');
};

globalThis.WebSocket = class {
  constructor(url) { this.url = String(url); this.listeners = {}; setTimeout(() => this.emit('open', {}), 0); }
  addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }
  emit(type, event) { for (const callback of this.listeners[type] || []) callback(event); }
  close() {}
  send(raw) {
    const { id, method, params = {} } = JSON.parse(raw);
    const expression = params.expression || '';
    const read = expression.includes('readDocument') || expression.includes('transportError');
    if (method === 'Network.enable') {
      this.emit('message', { data: JSON.stringify({ id, result: {} }) });
      return;
    }
    const args = read ? JSON.parse(expression.slice(expression.lastIndexOf(')(...') + 5, -1)) : [];
    log({ evaluate: read ? 'page' : 'other', method, url: args[0] ?? null, post: args[1] != null });
    let value = read ? (pages?.[index++] ?? (process.env.TE_PAGE && JSON.parse(process.env.TE_PAGE))) : null;
    if (read && value?.networkRedirect) {
      const { statusCode, headers } = value.networkRedirect;
      for (const [method, params] of [
        ['Network.requestWillBeSent', { requestId: '1', request: { url: args[0] } }],
        ['Network.responseReceivedExtraInfo', { requestId: '1', statusCode, headers }],
      ]) this.emit('message', { data: JSON.stringify({ method, params }) });
    }
    if (!read && process.env.TE_RENEW) {
      if (expression.includes('getBoundingClientRect')) value = { x: 10, y: 10 };
      if (expression.includes('sessionabandon.php')) value = 'ok';
    }
    setTimeout(() => this.emit('message', { data: JSON.stringify({ id, result: { result: { value } } }) }), 0);
  }
};
