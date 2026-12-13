import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export const origin = 'https://www.tecnoempleo.com';
// Optional KEY=VALUE file with non-secret settings; the environment always wins over it.
export const configFile = (process.env.XDG_CONFIG_HOME || homedir() + '/.config') + '/tecnoempleo-cli/config';
const config = {};
try {
  for (const line of readFileSync(configFile, 'utf8').split('\n')) {
    const at = line.indexOf('='), key = line.slice(0, at).trim();
    if (at > 0 && !key.startsWith('#')) config[key] = line.slice(at + 1).trim().replace(/^["']|["']$/g, '');
  }
} catch {}
export const setting = (key, fallback = '') => process.env[key] || config[key] || fallback;
export const cdpPort = setting('TECNOEMPLEO_CDP_PORT', '9222');  // DevTools port of the signed-in Chrome
const cdp = 'http://127.0.0.1:' + cdpPort;
const challenge = /just a moment|attention required|security verification|verificaci[oó]n de seguridad|verify (?:that )?you are human|verifica que eres humano|un momento[.…]|comprobando si eres humano/i;
export const runtime = (process.env.XDG_RUNTIME_DIR || '/run/user/' + process.getuid()) + '/tecnoempleo';
export class CliError extends Error {
  constructor(code, message, http = null, nextStep = undefined) {
    super(message);
    this.code = code;
    this.http = http;
    this.nextStep = nextStep;
  }
}
// --no-relogin clears this: an expired session then fails with exit 3 instead of logging in through autofill.
export const session = { relogin: true };
// Previews (--dry-run) never log in: the password autofill belongs to commands that read for real.
const previewLogin = (http = null) => new CliError(3, 'The Tecnoempleo session is expired or missing; previews never log in.', http,
  'Run a read such as `tecnoempleo mi-cuenta` (it renews the session through Chrome autofill), then repeat the preview.');

async function tabs() {
  try {
    const response = await fetch(cdp + '/json/list', { signal: AbortSignal.timeout(4000) });
    if (!response.ok) throw new Error();
    return (await response.json()).filter(tab => tab.type === 'page' && tab.url.startsWith(origin + '/'));
  } catch {
    throw new CliError(3, 'Open the signed-in Chrome on CDP port ' + cdpPort + ' (TECNOEMPLEO_CDP_PORT).');
  }
}

async function send(tab, method, params, requestUrl) {
  const url = new URL(tab.webSocketDebuggerUrl);
  if (url.origin !== 'ws://127.0.0.1:' + cdpPort) throw new CliError(3, 'Unexpected Chrome debugger address.');
  const ws = new WebSocket(url);
  try {
    return await new Promise((resolve, reject) => {
      const fail = () => reject(new CliError(3, 'Chrome tab did not respond. Select the signed-in Tecnoempleo tab.'));
      const timeout = setTimeout(fail, 20000);
      const finish = callback => event => {
        clearTimeout(timeout);
        callback(event);
      };
      const command = { id: 1, method, params };
      // Manual fetch redirects hide Location. Read its headers through CDP without following it.
      // https://chromedevtools.github.io/devtools-protocol/tot/Network/#event-responseReceivedExtraInfo
      const requestIds = new Set();
      const redirects = new Map();
      ws.addEventListener('open', () => ws.send(JSON.stringify(requestUrl ? { id: 2, method: 'Network.enable' } : command)));
      ws.addEventListener('error', finish(fail));
      ws.addEventListener('close', finish(fail));
      ws.addEventListener('message', event => {
        const message = JSON.parse(event.data);
        if (message.id === 2) {
          if (message.error) { clearTimeout(timeout); fail(); }
          else ws.send(JSON.stringify(command));
          return;
        }
        if (requestUrl && message.method === 'Network.requestWillBeSent' && message.params.request.url === requestUrl) {
          requestIds.add(message.params.requestId);
        }
        if (requestUrl && message.method === 'Network.responseReceivedExtraInfo') {
          const { requestId, statusCode, headers } = message.params;
          if (statusCode >= 300 && statusCode < 400 && statusCode !== 304) {
            const redirectHeaders = Object.fromEntries(Object.entries(headers)
              .map(([name, value]) => [name.toLowerCase(), value]));
            redirects.set(requestId, { statusCode, headers: redirectHeaders });
          }
        }
        if (message.id !== 1) return;
        clearTimeout(timeout);
        const { result, error } = message;
        if (error || !result) { fail(); return; }
        const redirect = [...requestIds].map(id => redirects.get(id)).find(Boolean);
        resolve(redirect ? { ...result, redirect } : result);
      });
    });
  } finally {
    ws.close();
  }
}

async function evaluate(tab, fn, ...args) {
  const { result, exceptionDetails, redirect } = await send(tab, 'Runtime.evaluate', {
    expression: '(' + fn + ')(...' + JSON.stringify(args) + ')',
    awaitPromise: true,
    returnByValue: true,
  }, fn === readDocument && args[2] ? args[0] : undefined);
  if (exceptionDetails || !result) throw new CliError(3, 'Chrome tab did not respond. Select the signed-in Tecnoempleo tab.');
  return result.value?.redirected && redirect ? { ...result.value, redirect } : result.value;
}

async function poll(tab, fn, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await delay(500)) {
    const value = await evaluate(tab, fn).catch(() => null);
    if (value) return value;
  }
  return null;
}

// Logs in through Chrome's own password autofill: no credential is read, printed or stored here.
async function renewSession(tab) {
  await send(tab, 'Page.bringToFront', {});
  await send(tab, 'Page.navigate', { url: origin + '/demanda-trabajo-informatica.php' });
  const box = await poll(tab, () => {
    const r = document.readyState === 'complete' && document.querySelector('#login #e_mail')?.getBoundingClientRect();
    return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  if (!box) throw new CliError(5, 'The Tecnoempleo login form did not load (browser challenge?). No login was tried.');
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send(tab, 'Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 });
  }
  await delay(1500);
  await evaluate(tab, () => document.querySelector('#login #password').focus());
  for (const type of ['keyDown', 'keyUp']) {
    await send(tab, 'Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' && { text: '\r' }) });
  }
  const outcome = await poll(tab, () => document.readyState === 'complete' &&
    (document.querySelector('a[href*="sessionabandon.php"]') ? 'ok' : /auth_2fa/.test(location.pathname) ? '2fa' : null), 20000);
  if (outcome === 'ok') return;
  await writeFile(runtime + '.backoff', String(Date.now() + 15 * 60000), { mode: 0o600 });
  throw new CliError(3, outcome === '2fa' ? 'Tecnoempleo asks for two-step verification. Log in by hand. Paused 15 minutes.' :
    'Tecnoempleo login did not complete: Chrome may have no saved login, or the site asked for a captcha. Paused 15 minutes.');
}

// A fresh Chrome restores no tabs, and the session cookie dies with it: open one on the home page.
async function openTab() {
  try {
    const response = await fetch(cdp + '/json/new?' + origin + '/', { method: 'PUT', signal: AbortSignal.timeout(4000) });
    const tab = await response.json();
    await poll(tab, () => location.origin === 'https://www.tecnoempleo.com' && document.readyState === 'complete');
    return tab;
  } catch {
    throw new CliError(3, 'Open a signed-in Tecnoempleo tab in that Chrome.');
  }
}

// --- HTTP transport: the same page reads without Chrome, from a cookie file imported once (`tecnoempleo auth login`) ---

const userAgent = () => setting('TECNOEMPLEO_USER_AGENT') || savedAgent || 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
let savedAgent = '';
export const jarFile = () => (process.env.XDG_DATA_HOME || homedir() + '/.local/share') + '/tecnoempleo-cli/cookies.json';
// TECNOEMPLEO_TRANSPORT=chrome|http|auto: auto uses HTTP once a cookie file exists, Chrome until then.
export const httpMode = () => { const mode = setting('TECNOEMPLEO_TRANSPORT', 'auto'); return mode === 'http' || (mode === 'auto' && existsSync(jarFile())); };

async function readJar() {
  try {
    const jar = JSON.parse(await readFile(jarFile(), 'utf8'));
    savedAgent = jar.user_agent || '';
    return jar;
  } catch {
    throw new CliError(3, 'No Tecnoempleo cookie file.', null, 'Run `tecnoempleo auth login --from-chrome` (or --cookie-file FILE), then retry.');
  }
}

async function writeJar(jar) {
  const file = jarFile();
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file + '.part', JSON.stringify(jar), { mode: 0o600 });
  await rename(file + '.part', file);
}

// Keeps only Tecnoempleo's cookies of a CDP-shaped list (name, value, domain, path, secure, expires); values are never printed.
export async function importCookies(entries, agent = '') {
  const list = Array.isArray(entries) ? entries : entries?.cookies;
  const cookies = (Array.isArray(list) ? list : []).filter(c => c && typeof c.name === 'string' && typeof c.value === 'string' &&
    /(^|\.)tecnoempleo\.com$/.test(String(c.domain || '').replace(/^\./, ''))).map(c => ({
    name: c.name, value: c.value, domain: c.domain, path: c.path || '/', secure: Boolean(c.secure), expires: c.expires > 0 ? c.expires : -1 }));
  if (!cookies.length) throw new CliError(2, 'No Tecnoempleo cookies in that file (expected a JSON list of name, value, domain, path, secure, expires).');
  await writeJar({ user_agent: agent || entries?.user_agent || '', cookies });
  return cookies.length;
}

export const dropCookies = () => unlink(jarFile()).then(() => true, () => false);
export async function cookieNames() {
  try { return [...new Set(JSON.parse(await readFile(jarFile(), 'utf8')).cookies.map(c => c.name))].sort(); } catch { return []; }
}

// One browser-level CDP read of the account cookies and the browser's own User-Agent (Cloudflare binds its clearance to it).
export async function chromeCookies() {
  let version;
  try {
    version = await (await fetch(cdp + '/json/version', { signal: AbortSignal.timeout(4000) })).json();
    const ws = new WebSocket(version.webSocketDebuggerUrl);
    const cookies = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('timeout')), 15000);
      ws.addEventListener('open', () => ws.send(JSON.stringify({ id: 1, method: 'Storage.getCookies' })));
      ws.addEventListener('error', () => reject(new Error('ws')));
      ws.addEventListener('message', event => {
        const message = JSON.parse(event.data);
        if (message.id !== 1) return;
        clearTimeout(timeout);
        message.result ? resolve(message.result.cookies) : reject(new Error('cdp'));
      });
    }).finally(() => ws.close());
    return { cookies, user_agent: version['User-Agent'] };
  } catch {
    throw new CliError(3, 'Open the signed-in Chrome on CDP port ' + cdpPort + ' (TECNOEMPLEO_CDP_PORT).');
  }
}
const syncFromChrome = async () => { const { cookies, user_agent } = await chromeCookies(); await importCookies(cookies, user_agent); };

const cookieMatches = (cookie, url) => {
  const domain = cookie.domain.replace(/^\./, '');
  const host = cookie.domain.startsWith('.') ? url.hostname === domain || url.hostname.endsWith('.' + domain) : url.hostname === domain;
  const path = cookie.path === '/' || url.pathname === cookie.path || url.pathname.startsWith(cookie.path.replace(/\/$/, '') + '/');
  return host && path && (!cookie.secure || url.protocol === 'https:') && (cookie.expires <= 0 || cookie.expires > Date.now() / 1000);
};

// Set-Cookie lines into the jar (same name, domain and path replace; an expiry in the past deletes).
function storeCookies(jar, url, lines) {
  for (const line of lines) {
    const [pair, ...attributes] = line.split(';').map(part => part.trim());
    const at = pair.indexOf('=');
    if (at < 1) continue;
    const cookie = { name: pair.slice(0, at), value: pair.slice(at + 1), domain: url.hostname, path: url.pathname.replace(/[^/]*$/, '') || '/', secure: false, expires: -1 };
    for (const attribute of attributes) {
      const [key, ...rest] = attribute.split('='), value = rest.join('=');
      const name = key.toLowerCase();
      if (name === 'domain') cookie.domain = '.' + value.replace(/^\./, '');
      else if (name === 'path' && value.startsWith('/')) cookie.path = value;
      else if (name === 'secure') cookie.secure = true;
      else if (name === 'expires' && !Number.isNaN(Date.parse(value)) && !attributes.some(x => /^max-age=/i.test(x))) cookie.expires = Date.parse(value) / 1000;
      else if (name === 'max-age' && /^-?\d+$/.test(value)) cookie.expires = Date.now() / 1000 + Number(value);
    }
    jar.cookies = jar.cookies.filter(c => !(c.name === cookie.name && c.domain === cookie.domain && c.path === cookie.path));
    if (cookie.expires === -1 || cookie.expires > Date.now() / 1000) jar.cookies.push(cookie);
  }
}

// The fetch readDocument() sees in HTTP mode: same-origin GETs with the jar's cookies, redirects never followed.
function jarFetch(jar, state) {
  return async (input, init = {}) => {
    const url = new URL(input, origin);
    if (url.origin !== origin || (init.method || 'GET') !== 'GET') throw new Error('The HTTP transport only reads same-origin pages.');
    const agent = userAgent(), major = /Chrome\/(\d+)/.exec(agent)?.[1] || '0';
    const response = await fetch(url, { method: 'GET', redirect: 'manual', signal: init.signal, headers: {
      'User-Agent': agent, 'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8', Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Referer: origin + '/', 'sec-ch-ua': `"Chromium";v="${major}", "Not-A.Brand";v="24", "Google Chrome";v="${major}"`,
      'sec-ch-ua-mobile': '?0', 'sec-ch-ua-platform': '"Linux"', 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'same-origin', 'Sec-Fetch-Site': 'same-origin',
      Cookie: jar.cookies.filter(c => cookieMatches(c, url)).map(c => c.name + '=' + c.value).join('; '), ...init.headers } });
    const lines = response.headers.getSetCookie?.() ?? [];
    if (lines.length) { storeCookies(jar, url, lines); state.dirty = true; }
    if (response.status >= 300 && response.status < 400 && response.status !== 304) {
      state.redirect = { statusCode: response.status, headers: Object.fromEntries([...response.headers].map(([name, value]) => [name.toLowerCase(), value])) };
      return { type: 'opaqueredirect', status: 0, ok: false, headers: new Headers(), text: async () => '' };
    }
    return response;
  };
}

// Runs readDocument (written for the page) over HTTP: its DOM work goes to jsdom, its fetch to jarFetch.
async function httpDocument(url, publicRead, challengePattern) {
  const { JSDOM } = await import('jsdom');
  const jar = await readJar(), state = { dirty: false, redirect: null };
  const read = new Function('location', 'fetch', 'document', 'return (' + readDocument + ')')(new URL(origin), jarFetch(jar, state), new JSDOM('').window.document);
  const value = await read(url, null, publicRead, challengePattern);
  if (state.dirty) await writeJar(jar);
  return value?.redirected && state.redirect ? { ...value, redirect: state.redirect } : value;
}

// This function runs in Chrome (or, in HTTP mode, in Node with jsdom's document). Template contents keep the response HTML inert.
async function readDocument(url, updateBody, publicRead, challengePattern) {
  if (location.origin !== 'https://www.tecnoempleo.com') return { authenticated: false };
  const loadedForm = url === null;
  if (loadedForm && location.pathname !== '/enviar.php') return { forms: [] };
  if (loadedForm) url = location.href;
  const catalogRequest = new URL(url).pathname === '/_ajax/select_ajax.php';
  let response;
  try {
    if (!loadedForm) response = await fetch(url, {
      ...(updateBody === null ? { method: 'GET' } : {
        // Field pairs mean a multipart form: FormData gives the same parts a native submit sends.
        method: 'POST', body: Array.isArray(updateBody)
          ? updateBody.reduce((data, [name, value]) => (data.append(name, value), data), new FormData())
          : new URLSearchParams(updateBody),
      }),
      mode: 'same-origin', redirect: 'manual', cache: 'no-store',
      headers: catalogRequest ? { 'X-Requested-With': 'XMLHttpRequest' } : undefined,
      signal: AbortSignal.timeout(14000),
    });
  } catch {
    return { transportError: true };
  }
  const status = response?.status ?? 200;
  if (response?.type === 'opaqueredirect') return { redirected: true };
  if (response?.headers.get('cf-mitigated') === 'challenge') {
    return { status, challenged: true, retryAfter: response.headers.get('retry-after') };
  }
  const retryAfter = response?.headers.get('retry-after');
  if (response && !response.ok && (!publicRead || [403, 429].includes(status))) return { status, retryAfter };
  const html = response ? await response.text() : '';
  const template = document.createElement('template');
  template.innerHTML = html;
  const root = loadedForm ? document : template.content;
  const pageTitle = root.querySelector('title')?.textContent.trim() || '';
  if (root.querySelector('#challenge-form, #cf-challenge-running') ||
      new RegExp(challengePattern, 'i').test(pageTitle)) {
    return { status, challenged: true, retryAfter };
  }
  if (response && !response.ok) return { status, retryAfter };
  if (catalogRequest) {
    let options;
    try { options = JSON.parse(html); } catch { return { status, invalidCatalog: true }; }
    if (!Array.isArray(options)) return { status, invalidCatalog: true };
    return { status, catalogOptions: options.filter(option => typeof option.label === 'string').map(option => ({
      label: option.label, value: String(option.value ?? ''), selected: Number(option.selected) === 1,
    })) };
  }
  const catalog = element => {
    if (element.tagName !== 'SELECT' || element.dataset.ajaxMethod !== 'GET') return undefined;
    const source = element.dataset.ajaxUrlSelfPopulate || element.dataset.ajaxUrl;
    if (!source || sameOrigin(source) !== '/_ajax/select_ajax.php') return undefined;
    const params = [...(element.dataset.ajaxParams || '').matchAll(/\['([^']*)','([^']*)'\]/g)].map(match => match.slice(1));
    return { params, target: element.dataset.ajaxTarget, self: !!element.dataset.ajaxUrlSelfPopulate };
  };
  const authenticated = !!root.querySelector('a[href*="sessionabandon.php"]');
  const login = !!root.querySelector('input[name="cmd_acceso"],input[type="password"]');
  const sameOrigin = value => {
    try {
      const resolved = new URL(value || url, url);
      return resolved.origin === location.origin ? resolved.pathname + resolved.search : null;
    } catch {
      return null;
    }
  };
  const forms = [...root.querySelectorAll('form')].filter(form => !form.querySelector('input[type=password]')).map(form => ({
    id: form.id || null,
    action: sameOrigin(form.getAttribute('action')),
    method: form.method.toUpperCase(),
    encoding: form.enctype,
    fields: [...form.elements].filter(element => (element.name || element.type === 'submit') && (!element.matches(':disabled') || catalog(element))).map(element => ({
      name: element.name,
      type: element.type,
      controlId: element.id || undefined,
      catalog: catalog(element),
      value: element.value,
      checked: element.checked,
      required: element.required || false,
      maximum: element.maxLength > 0 ? element.maxLength : null,
      label: [...(element.labels || [])].map(x => x.textContent.trim()).join(' ') ||
        (element.tagName === 'BUTTON' ? element.textContent.trim() : ''),
      options: element.options ? [...element.options].filter(x => !x.disabled && !x.closest('optgroup[disabled]')).map(x => ({
        value: x.value, label: x.textContent.trim(), selected: x.selected,
      })) : undefined,
      submitAction: element.hasAttribute('formaction') ? sameOrigin(element.getAttribute('formaction')) : undefined,
      submitMethod: element.getAttribute('formmethod')?.toUpperCase(),
      submitEncoding: element.getAttribute('formenctype') || undefined,
    })),
  }));
  if (loadedForm) return { forms, title: pageTitle };
  const facets = [...root.querySelectorAll('input[type=checkbox][onclick]')].flatMap(field => {
    const match = field.getAttribute('onclick').match(/^location\.href=['"]([^'"]+)['"];?$/);
    const target = match && sameOrigin(match[1]);
    if (!target?.startsWith('/ofertas-trabajo/?') || !field.name) return [];
    return [{ name: field.name, value: field.value, checked: field.checked,
      label: field.parentElement.textContent.replace(/\s+/g, ' ').trim() }];
  });
  // Search result cards: an <a name="rf-REF"> anchor followed by the card (TE-3/TE-4).
  const cards = [...root.querySelectorAll('a[name^="rf-"]')].flatMap(anchor => {
    const card = anchor.nextElementSibling;
    const side = card?.querySelector('.text-right')?.cloneNode(true);
    if (!card || !side) return [];
    const applied = /inscrit/i.test(side.querySelector('.alert')?.textContent || '');
    for (const el of side.querySelectorAll('div')) el.remove();
    const [date = null, place = null, role = null, ...rest] = side.innerHTML.split(/<br\s*\/?>/i).map(part => {
      const holder = document.createElement('template');
      holder.innerHTML = part;
      return holder.content.textContent.replace(/\s+/g, ' ').trim();
    }).filter(Boolean);
    const company = card.querySelector('a.link-muted');
    const companyPath = company && sameOrigin(company.getAttribute('href'));
    return [{ reference: anchor.name.slice(3), title: card.querySelector('h3 a')?.textContent.trim() || null,
      path: sameOrigin(card.querySelector('h3 a')?.getAttribute('href'))?.split('?')[0] ?? null,
      company: company?.textContent.trim() || null,
      ...(companyPath && /\/re-\d+\/?$/.test(companyPath) && { company_url: location.origin + companyPath }), date, location: place, role,
      salary: rest.find(part => /€/.test(part)) || null, applied }];
  });
  const activePage = Number(root.querySelector('.pagination .page-item.active')?.textContent.trim()) || null;
  const links = [...root.querySelectorAll('a[href]')].map(a => ({
    label: a.textContent.replace(/\s+/g, ' ').trim() || a.title || '',
    path: sameOrigin(a.getAttribute('href')),
    rel: a.getAttribute('rel'),
  })).filter(link => link.path);
  for (const el of root.querySelectorAll('script, style, noscript, nav, header, footer')) el.remove();
  for (const el of root.querySelectorAll('br')) el.replaceWith('\n');
  for (const el of root.querySelectorAll('p,div,li,tr,section,h1,h2,h3,h4,h5,h6')) el.append('\n');
  const text = (root.querySelector('main, [role=main]') || root).textContent
    .split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  const headings = [...root.querySelectorAll('h1,h2,h3,h4')].map(el => el.textContent.trim()).filter(Boolean);
  return { status, title: pageTitle, authenticated, login, headings, links, forms, text, facets, cards, activePage };
}

export async function loadedApplicationForms() {
  const pages = await tabs();
  const forms = [];
  for (const page of pages) {
    if (new URL(page.url).pathname !== '/enviar.php') continue;
    if (challenge.test(page.title)) {
      await writeFile(runtime + '.backoff', String(Date.now() + 60000), { mode: 0o600 });
      throw new CliError(5, 'The loaded browser tab shows a challenge. Cooldown saved.');
    }
    const result = await evaluate(page, readDocument, null, null, false, challenge.source);
    forms.push(...(result.forms || []));
  }
  return forms;
}

export async function browserSession(run, { preview = false, publicRead = false } = {}) {
  const lock = spawn('flock', ['-x', '-w', '45', runtime + '.lock', 'sh', '-c', 'printf "locked\\n"; cat >/dev/null'],
    { stdio: ['pipe', 'pipe', 'ignore'] });
  const ended = once(lock, 'exit');
  lock.stdin.on('error', () => {});
  try {
    const acquired = await Promise.race([once(lock.stdout, 'data').then(() => true), ended.then(() => false)]);
    if (!acquired) throw new CliError(5, 'Another Tecnoempleo command is still running.');
    const pausedUntil = Number(await readFile(runtime + '.backoff', 'utf8').catch(() => 0));
    if (pausedUntil > Date.now()) throw new CliError(5, 'Tecnoempleo cooldown is active.');
    const viaHttp = httpMode();
    let tab;
    // One login attempt per command, before any request when Chrome already shows the expired page.
    let renewed = false;
    const renew = async (http = null) => {
      if (preview) throw previewLogin(http);
      if (!session.relogin) throw new CliError(3, 'The Tecnoempleo session is expired; --no-relogin refused the autofill login.', http,
        'Repeat without --no-relogin (it logs in once through Chrome autofill) or log in by hand, then retry.');
      renewed = true;
      await useChrome();
      await renewSession(tab);
      if (viaHttp) await syncFromChrome();  // the new session cookies go into the cookie file
    };
    // Finds the signed-in tab. HTTP mode only comes here for a write or a Chrome login.
    const useChrome = async () => {
      if (tab) return;
      const targetId = setting('TECNOEMPLEO_CDP_TAB');
      const pages = (await tabs()).filter(tab => !targetId || tab.id === targetId);
      if (targetId && !pages.length) throw new CliError(3, 'The configured Tecnoempleo CDP tab is unavailable.', null,
        'Open a Tecnoempleo tab in the configured Chrome and update or unset TECNOEMPLEO_CDP_TAB, then retry.');
      if (pages.some(tab => challenge.test(tab.title) || new URL(tab.url).searchParams.has('__cf_chl_rt_tk'))) {
        await writeFile(runtime + '.backoff', String(Date.now() + 60000), { mode: 0o600 });  // durable: the next process stops too
        throw new CliError(5, 'Tecnoempleo shows a browser challenge. Stopped before sending a request; cooldown saved.');
      }
      const expired = !publicRead && pages.find(tab => new URL(tab.url).searchParams.has('finsesion'));
      if (preview && (expired || !pages.length)) throw previewLogin();
      tab = (publicRead ? pages[0] : expired || pages.find(page => page.url.startsWith(origin + '/profesionales/')) || pages[0]) || await openTab();
      if (expired) await renew();
    };
    if (!viaHttp) await useChrome();
    const attempt = async (path, { account = false, signature, updateBody = null, applicationWrite = false, allowRedirect = false } = {}) => {
      const destination = new URL(path, origin);
      const registration = ['/validacion_enviar.php', '/enviar.php'].includes(destination.pathname);
      const finalPost = applicationWrite && destination.pathname === '/enviar.php' && updateBody !== null;
      if (destination.origin !== origin || (registration && !finalPost)) {
        throw new CliError(2, 'The registration route may submit an application even on GET. It is blocked.');
      }
      const interval = Number(process.env.TECNOEMPLEO_MIN_INTERVAL_MS || 0);
      if (interval > 0) {
        const lastRead = Number(await readFile(runtime + '.last-read', 'utf8').catch(() => 0));
        await delay(Math.max(0, lastRead + interval - Date.now()));
      } else {
        await delay(1000 + Math.random() * 2000);
      }
      const read = async () => {
        if (viaHttp && updateBody === null) return httpDocument(destination.href, publicRead, challenge.source);
        await useChrome();
        return evaluate(tab, readDocument, destination.href, updateBody, publicRead, challenge.source);
      };
      const page = await read().finally(async () => {
        if (interval > 0) await writeFile(runtime + '.last-read', String(Date.now()), { mode: 0o600 });
      });
      const status = page.redirect?.statusCode ?? page.status;
      const retryAfter = page.redirect?.headers['retry-after'] ?? page.retryAfter;
      const location = page.redirect?.headers.location;
      const redirect = location && URL.canParse(location, destination) ? new URL(location, destination) : null;
      const redirectChallenge = publicRead && page.redirected && (!redirect ||
        page.redirect?.headers['cf-mitigated'] === 'challenge' ||
        /^\/cdn-cgi\/challenge-platform(?:\/|$)/i.test(redirect.pathname) ||
        [...redirect.searchParams.keys()].some(key => key.startsWith('__cf_chl_')) ||
        /security[-_/]verification/i.test(redirect.pathname));
      if ([403, 429].includes(status) || page.challenged || challenge.test(page.title || '') || redirectChallenge) {
        const seconds = Number(retryAfter);
        const parsed = retryAfter && Number.isNaN(seconds) ? Date.parse(retryAfter) : Date.now() + seconds * 1000;
        await writeFile(runtime + '.backoff', String(Math.max(Date.now() + 60000, parsed || 0)), { mode: 0o600 });
        throw new CliError(5, redirectChallenge && !redirect
          ? 'Tecnoempleo returned an unclassified public redirect. Stopped without following it; cooldown saved.'
          : 'Tecnoempleo asked this client to back off. No retry was sent.', status);
      }
      if (page.invalidCatalog) throw Object.assign(new CliError(4, 'Tecnoempleo returned an invalid CV option list.', status),
        { responseField: 'page.catalogOptions' });
      if (page.transportError) {
        throw applicationWrite ? Object.assign(new CliError(4, 'The application POST may have been sent; its outcome is unknown.'), { writeUnknown: true })
          : new CliError(4, 'The Tecnoempleo request failed on the network.', null,
            'Check your network and whether the page opens in Chrome, then retry the read.');
      }
      // A search with no results can redirect to a suggested keyword (TE-5).
      const suggestedKeyword = redirect?.searchParams.get('te');
      const searchSuggestion = allowRedirect && redirect?.origin === origin && redirect.pathname === destination.pathname &&
        suggestedKeyword && suggestedKeyword !== destination.searchParams.get('te');
      if (page.redirected && (updateBody !== null || searchSuggestion)) return page;
      if (!publicRead && (page.redirected || status === 401 || (status === 200 && account && !page.authenticated && !signature?.(page)))) {
        throw Object.assign(new CliError(3, 'Tecnoempleo redirected or did not confirm the account session.', status), { loggedOut: true });
      }
      if (page.redirected || status !== 200) {
        const error = new CliError(4, 'Tecnoempleo returned an unexpected response.', status);
        // A 5xx/408 to the application POST may have landed after the server got it.
        throw applicationWrite && (status >= 500 || status === 408) ? Object.assign(error, { writeUnknown: true }) : error;
      }
      if (updateBody === null && !destination.pathname.startsWith('/_ajax/')) {
        const types = { title: 'string', text: 'string', headings: 'array', forms: 'array', links: 'array', cards: 'array' };
        for (const [field, type] of Object.entries(types)) {
          if ((type === 'array' ? Array.isArray(page[field]) : typeof page[field] === type)) continue;
          throw Object.assign(new CliError(4, 'Incomplete Tecnoempleo page.', status), { responseField: 'page.' + field });
        }
      }
      return page;
    };
    const request = async (path, options = {}) => {
      try {
        return await attempt(path, options);
      } catch (error) {
        // A logged-out read renews the session and repeats once; a write is never sent twice.
        if (!error.loggedOut || options.updateBody != null || renewed) throw error;
        await renew(error.http);
        return attempt(path, options);
      }
    };
    const sendApplication = async (path, body) => {
      const destination = new URL(path, origin);
      const fields = new URLSearchParams(body);
      if (destination.origin !== origin || destination.pathname !== '/enviar.php' ||
          !(typeof body === 'string' || Array.isArray(body)) || fields.getAll('enviar').length !== 1 || !fields.get('enviar')) {
        throw new CliError(2, 'Expected the native final application POST.');
      }
      return request(path, { updateBody: body, applicationWrite: true });
    };
    const searchHelp = async body => {
      const fields = new URLSearchParams(body);
      if (!fields.get('pclave') || !fields.has('buscar') || [...fields.keys()].some(key => !['pclave', 'buscar'].includes(key))) {
        throw new CliError(2, 'Expected the native help search form.');
      }
      return request('/ayuda.php', { updateBody: body });
    };
    return await run(request, sendApplication, searchHelp);
  } finally {
    lock.stdin.end();
    await ended.catch(() => {});
  }
}
