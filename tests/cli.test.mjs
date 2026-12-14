// Offline suite: `node --test` runs each CLI call in a child process loaded with tests/guard.mjs (no sockets, no browser).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createCipheriv, createHash, pbkdf2Sync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const manifest = JSON.parse(readFileSync(join(root, 'fixtures/manifest.json'), 'utf8'));
const offer = 'https://www.tecnoempleo.com/desarrollador/angular/rf-0123456789abcdefghij';

function cli(args, { cv = '', config = null, guardChildren = true, http = null, fetchBody = null, profile = null,
  dir = mkdtempSync(join(tmpdir(), 'tecnoempleo-test-')) } = {}) {
  if (config) { mkdirSync(join(dir, 'tecnoempleo-cli'), { recursive: true }); writeFileSync(join(dir, 'tecnoempleo-cli/config'), config); }
  const log = join(dir, 'requests.log');
  const env = { ...process.env, XDG_RUNTIME_DIR: dir, XDG_CONFIG_HOME: dir, XDG_DATA_HOME: dir, TE_LOG: log, TECNOEMPLEO_CV_ID: cv,
    TECNOEMPLEO_CHROME_PROFILE: profile || join(dir, 'no-chrome') };
  if (guardChildren) env.NODE_OPTIONS = '--import=' + join(root, 'tests/guard.mjs');  // selftest --live spawns its own child processes
  if (http) env.TE_HTTP = JSON.stringify(http);
  if (fetchBody != null) env.TE_FETCH_BODY = fetchBody;
  const run = spawnSync(process.execPath, ['--import', join(root, 'tests/guard.mjs'), join(root, 'tecnoempleo'), ...args], { env, encoding: 'utf8' });
  const requests = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
  return { code: run.status, out: JSON.parse(run.stdout), requests, dir };
}

// A synthetic Chrome user-data dir: a v24 `Cookies` database with v10-encrypted values (the Linux basic password store) and `Last Version`.
function chromeProfile({ session = 'chrome-session', version = '188.0.1.2' } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'tecnoempleo-chrome-'));
  mkdirSync(join(profile, 'Default'));
  writeFileSync(join(profile, 'Last Version'), version);
  const key = pbkdf2Sync('peanuts', 'saltysalt', 1, 16, 'sha1');
  const seal = (host, value) => {
    const cipher = createCipheriv('aes-128-cbc', key, Buffer.alloc(16, ' '));
    return Buffer.concat([Buffer.from('v10'), cipher.update(Buffer.concat([createHash('sha256').update(host).digest(), Buffer.from(value)])), cipher.final()]);
  };
  const db = new DatabaseSync(join(profile, 'Default/Cookies'));
  db.exec('create table meta (key text, value text); insert into meta values (\'version\', \'24\');' +
    'create table cookies (host_key text, name text, value text, encrypted_value blob, path text, is_secure int, expires_utc int)');
  const add = db.prepare('insert into cookies values (?, ?, \'\', ?, \'/\', 1, ?)');
  add.run('www.tecnoempleo.com', 'PHPSESSID', seal('www.tecnoempleo.com', session), 0);
  add.run('.www.tecnoempleo.com', 'te_sesion_token', seal('.www.tecnoempleo.com', 'token-' + session), 0);
  add.run('.tecnoempleo.com', 'cf_clearance', seal('.tecnoempleo.com', 'clearance-' + session), (4102444800 + 11644473600) * 1e6);
  add.run('.example.com', 'unrelated', seal('.example.com', 'x'), 0);
  db.close();
  return profile;
}

const sent = requests => requests.filter(r => r.fetch || r.blocked || (r.http && r.method !== 'GET'));

// A page real enough for readDocument (jsdom) to parse: title/forms/links/text/headings/cards, all required arrays present.
function pageHtml({ title = 'Tecnoempleo', authenticated = false, forms = [], navLinks = [], mainLines = [] } = {}) {
  const field = f => {
    if (f.type === 'select') return `<select name="${f.name}">${(f.options || []).map(o => `<option value="${o.value}"${o.selected ? ' selected' : ''}>${o.label}</option>`).join('')}</select>`;
    if (f.type === 'textarea') return `<textarea name="${f.name}">${f.value ?? ''}</textarea>`;
    const attrs = [`type="${f.type}"`, `name="${f.name}"`, f.value != null ? `value="${f.value}"` : '', f.checked ? 'checked' : ''].filter(Boolean).join(' ');
    return `<input ${attrs}>`;
  };
  const formsHtml = forms.map(f => `<form${f.id ? ` id="${f.id}"` : ''} method="${f.method}" action="${f.action}">${f.fields.map(field).join('')}</form>`).join('');
  const navHtml = navLinks.length ? `<nav>${navLinks.map(l => `<a href="${l.path}">${l.label}</a>`).join('')}</nav>` : '';
  const mainHtml = mainLines.map(line => `<p>${line}</p>`).join('');
  return `<html><head><title>${title}</title></head><body>${navHtml}${authenticated ? '<a href="/profesionales/sessionabandon.php">Salir</a>' : ''}` +
    `${formsHtml}<main>${mainHtml}</main></body></html>`;
}

test('every write command previews without network, with or without --dry-run', () => {
  const offerArg = ['offer-preview', 'registration-preview'];
  const writes = manifest.routes.filter(r => r.classification === 'write_not_run' && !['apply', 'registration-view'].includes(r.handler));
  assert.ok(writes.length > 30);
  const urlFile = join(mkdtempSync(join(tmpdir(), 'tecnoempleo-url-')), 'url');
  writeFileSync(urlFile, 'https://www.tecnoempleo.com/responder-kq.php?refer=00000000000000000000&TK=synthetic\n');
  for (const route of writes) {
    const args = [route.command, ...(offerArg.includes(route.handler) ? [offer] : []),
      ...(route.handler === 'screening' ? ['--url-file', urlFile] : [])];
    for (const flags of [[], ['--dry-run']]) {
      const preview = cli([...args, ...flags], { cv: '1' });
      assert.equal(preview.code, 0, route.command + ' ' + JSON.stringify(preview.out.error));
      assert.equal(preview.out.outcome, 'preview', route.command);
      assert.equal(preview.out.data.transmitted, false, route.command);
      assert.deepEqual(preview.requests, [], route.command);
    }
  }
});

test('abrir-inscripcion (GET /enviar.php) never fetches: a GET there can register an application too', () => {
  const run = cli(['abrir-inscripcion', offer]);
  assert.equal(run.code, 0, JSON.stringify(run.out.error));
  assert.equal(run.out.data.transmitted, false);
  assert.deepEqual(run.requests, []);
});

test('apply previews a saved form offline and only --send may post', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tecnoempleo-form-'));
  const form = join(dir, 'form.json');
  writeFileSync(form, readFileSync(join(root, 'fixtures/enviar-form.json')));
  const args = ['apply', offer.replace(/rf-\w+/, 'rf-00000000000000000000'), '--form-file', form];
  for (const flags of [[], ['--dry-run']]) {
    const run = cli([...args, ...flags]);
    assert.equal(run.code, 0);
    assert.equal(run.out.outcome, 'preview');
    assert.deepEqual(run.requests, []);
    assert.equal(run.out.data.transmitted, false);
  }
  assert.equal(cli([...args, '--dry-run', '--send']).code, 2);
});

function login(extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'tecnoempleo-http-'));
  const file = join(dir, 'cookies.json');
  writeFileSync(file, JSON.stringify(cookies));
  const run = cli(['auth', 'login', '--cookie-file', file], { dir, ...extra });
  assert.equal(run.code, 0, JSON.stringify(run.out));
  return dir;
}

const cookies = [
  { name: 'PHPSESSID', value: 'fake-session', domain: 'www.tecnoempleo.com', path: '/', secure: true, expires: -1 },
  { name: 'te_sesion_token', value: 'fake-token', domain: '.www.tecnoempleo.com', path: '/', secure: true, expires: -1 },
  { name: 'cf_clearance', value: 'fake-clearance', domain: '.tecnoempleo.com', path: '/', secure: true, expires: 4102444800 },
  { name: 'unrelated', value: 'x', domain: '.example.com', path: '/', secure: true, expires: -1 },
];
const accountPage = pageHtml({ title: 'Seguimiento de Candidaturas - tecnoempleo', authenticated: true, mainLines: ['Mis candidaturas'] });

test('registration preview can inspect a public offer without fetching either registration route', () => {
  const dir = login();
  const html = pageHtml({ title: 'Oferta', authenticated: true,
    forms: [{ method: 'GET', action: '/validacion_enviar.php', fields: [
      { name: 'refer', type: 'hidden', value: '0123456789abcdefghij' }, { name: 'TK', type: 'hidden', value: 'synthetic' }] }] });
  const run = cli(['validar-inscripcion', offer, '--live-form'], { dir, http: { [new URL(offer).pathname]: { body: html } } });
  assert.equal(run.code, 0, JSON.stringify(run.out.error));
  assert.equal(run.out.data.first_step.path, '/validacion_enviar.php');
  assert.equal(run.out.data.registration_blocked, true);
  assert.deepEqual(run.requests.filter(r => r.http).map(r => r.http), [new URL(offer).pathname]);
  assert.doesNotMatch(JSON.stringify(run.out), /synthetic/);
});

test('success envelope from the offline doctor', () => {
  const run = cli(['doctor']);
  assert.equal(run.code, 0);
  assert.equal(run.out.schema_version, 2);
  assert.equal(run.out.ok, true);
  assert.equal(run.out.error, null);
  assert.deepEqual(Object.keys(run.out.data.exit_codes).sort(), ['0', '1', '2', '3', '4', '5']);
  assert.deepEqual(run.requests, []);
});

test('usage error envelope, abbreviated flags rejected', () => {
  for (const args of [['no-such-command'], ['no-such-command', '--help'], ['apply', offer, '--form-file', 'x', '--sen'], ['apply', offer, '--form-file', 'x', '--conf']]) {
    const run = cli(args);
    assert.equal(run.code, 2, args.join(' '));
    assert.equal(run.out.outcome, 'usage');
    if (args[0] === 'apply') assert.match(run.out.error.message, /Invalid command arguments/);
    for (const key of ['code', 'message', 'retryable', 'write_happened', 'next_step']) assert.ok(key in run.out.error, key);
  }
});

test('session error when there is no cookie file, and a missing CV id is a usage error', () => {
  const down = cli(['mi-cuenta']);
  assert.equal(down.code, 3);
  assert.equal(down.out.outcome, 'session');
  const dir = login();
  const noCv = cli(['mis-cvs'], { dir });
  assert.equal(noCv.code, 2);
  assert.match(noCv.out.error.message, /TECNOEMPLEO_CV_ID/);
  assert.deepEqual(noCv.requests, []);
});

test('search parser on a synthetic result page', () => {
  const dir = login();
  const html = pageHtml({ title: 'Ofertas', mainLines: [],
    forms: [], navLinks: [] }).replace('<main></main>',
    '<h2>2 Ofertas de empleo</h2>' +
    '<a name="rf-abcdefghij0123456789"></a><div><h3><a href="/desarrollador/angular/rf-abcdefghij0123456789">Desarrollador de ejemplo</a></h3>' +
    '<a class="link-muted" href="/empresa/ejemplo">Empresa Ejemplo</a><div class="text-right">01/11/2026<br>100% remoto<br>Programador<br>30.000€</div></div>');
  const run = cli(['buscar-ofertas', 'angular'], { dir, http: { '/ofertas-trabajo/': { body: html } } });
  assert.equal(run.code, 0, JSON.stringify(run.out.error));
  assert.equal(run.out.data.total, 2);
  assert.deepEqual(run.out.data.items[0], { reference: 'abcdefghij0123456789', title: 'Desarrollador de ejemplo', company: 'Empresa Ejemplo', date: '01/11/2026',
    location: '100% remoto', role: 'Programador', salary: '30.000€', applied: false, url: 'https://www.tecnoempleo.com/desarrollador/angular/rf-abcdefghij0123456789', remote: true });
});

test('doctor --live is exactly one account GET and reports the session state', () => {
  const dir = login();
  const ok = cli(['doctor', '--live'], { dir, http: { '/profesionales/candidat.php': { body: pageHtml({ authenticated: true }) } } });
  assert.equal(ok.code, 0, JSON.stringify(ok.out.error));
  assert.deepEqual(ok.requests.filter(r => r.http).map(r => r.http), ['/profesionales/candidat.php']);
  assert.equal(ok.out.data.live.authenticated, true);
  const out = cli(['doctor', '--live'], { dir, http: { '/profesionales/candidat.php': { body: pageHtml({ authenticated: false }) } } });
  assert.equal(out.code, 3);
  assert.deepEqual(sent(out.requests), []);
});

test('drift --live reports a changed asset hash even when every literal is present', () => {
  const body = manifest.bundles.flatMap(bundle => bundle.literals).join('\n');
  const run = cli(['drift', '--live'], { fetchBody: body });
  assert.equal(run.code, 1, JSON.stringify(run.out));
  assert.ok(run.out.error.details.drift.some(item => item.same_bytes === false && item.missing_literals.length === 0));
});

test('applications, CV and inbox reads on synthetic pages', () => {
  const dir = login();
  const applicationsHtml = pageHtml({ authenticated: true,
    navLinks: [{ path: '/profesionales/leeroff5.php?refer=synthetic0000000000001', label: 'Desarrollador de ejemplo' },
      { path: '/profesionales/segui.php?pagina=2', label: '2' }],
    mainLines: ['Mis candidaturas', 'Desarrollador de ejemplo', 'Empresa Ejemplo', 'En proceso', '01/11/2026'] });
  const list = cli(['mis-candidaturas'], { dir, http: { '/profesionales/segui.php': { body: applicationsHtml } } });
  assert.equal(list.code, 0, JSON.stringify(list.out.error));
  assert.deepEqual(list.out.data.items.map(({ detail, ...item }) => item),
    [{ reference: 'synthetic0000000000001', title: 'Desarrollador de ejemplo', company: 'Empresa Ejemplo', external: false, status: 'En proceso' }]);
  assert.equal(list.out.data.next_url, '/profesionales/segui.php?pagina=2');

  const cvHtml = pageHtml({ title: 'Mi CV', authenticated: true,
    navLinks: [{ path: '/profesionales/ajax_controller/modal_idiomas.php?idversion_curri=1&cmd_accion=cargar', label: 'Idiomas' }],
    forms: [{ id: 'cv', method: 'POST', action: '/profesionales/curriculum.php', fields: [
      { name: 'idversion_curri', type: 'hidden', value: '1' }, { name: 'titulo', type: 'text', value: 'Perfil de ejemplo' }] }] });
  const cv = cli(['mis-cvs'], { dir, cv: '1', http: { '/profesionales/curriculum.php': { body: cvHtml } } });
  assert.equal(cv.code, 0, JSON.stringify(cv.out.error));
  assert.deepEqual(cv.out.data.editors, [{ editor: 'idiomas', urls: ['/profesionales/ajax_controller/modal_idiomas.php?idversion_curri=1&cmd_accion=cargar'], items: [] }]);
  assert.equal(cv.out.data.forms[0].fields.find(field => field.name === 'titulo').value, 'Perfil de ejemplo');

  const repeatedHtml = pageHtml({ title: 'Mi CV', authenticated: true,
    navLinks: ['', '&idtecno=7&cmd_accion=cargar', '&idtecno=8&cmd_accion=cargar', '&idtecno=8&cmd_accion=cargar']
      .map(rest => ({ path: '/profesionales/ajax_controller/modal_tecnologias.php?idversion_curri=1' + rest, label: rest ? 'Modificar esta tecnología' : 'Añadir' })) });
  const repeated = cli(['mis-cvs'], { dir, cv: '1', http: { '/profesionales/curriculum.php': { body: repeatedHtml } } });
  assert.deepEqual(repeated.out.data.editors, [{ editor: 'tecnologias',
    urls: ['/profesionales/ajax_controller/modal_tecnologias.php?idversion_curri=1'],
    items: ['7', '8'].map(id => ({ id, url: '/profesionales/ajax_controller/modal_tecnologias.php?idversion_curri=1&idtecno=' + id + '&cmd_accion=cargar' })) }]);

  const inboxHtml = pageHtml({ title: 'Mensajes', authenticated: true, mainLines: ['Empresa Ejemplo', 'Hola, gracias por tu candidatura'] });
  const inbox = cli(['mensajes-con-empresas'], { dir, http: { '/profesionales/mensajesp.php': { body: inboxHtml } } });
  assert.equal(inbox.code, 0, JSON.stringify(inbox.out.error));
  assert.deepEqual([inbox.out.data.title, inbox.out.data.text, inbox.out.data.items, inbox.out.data.count], ['Mensajes', 'Empresa Ejemplo\nHola, gracias por tu candidatura', null, null]);

  const emptyHtml = pageHtml({ title: 'Mensajes', authenticated: true, mainLines: ['Actualmente no tienes ningún mensaje en esta sección o filtro.'] });
  const empty = cli(['mensajes-con-empresas'], { dir, http: { '/profesionales/mensajesp.php': { body: emptyHtml } } });
  assert.deepEqual([empty.out.data.items, empty.out.data.count], [[], 0]);
  assert.equal(empty.out.warnings, undefined);  // the empty state is not drift

  const oneHtml = pageHtml({ title: 'Mensajes', authenticated: true, navLinks: [{ path: '/profesionales/mensajesp.php?id=5', label: 'Empresa Ejemplo' }], mainLines: ['Empresa Ejemplo'] });
  const one = cli(['mensajes-con-empresas'], { dir, http: { '/profesionales/mensajesp.php': { body: oneHtml } } });
  assert.deepEqual([one.out.data.items, one.out.data.count], [[{ id: '5', label: 'Empresa Ejemplo', url: 'https://www.tecnoempleo.com/profesionales/mensajesp.php?id=5' }], 1]);

  for (const run of [list, cv, inbox]) assert.deepEqual(sent(run.requests), []);
});

test('applications without a status badge parse, and the last card stops at the footer', () => {
  const card = (n, ...lines) => [`Oferta ${n}`, ...lines, 'CV enviado: Perfil de ejemplo', '- 01/11/2026'];
  const cards = [
    card(1, 'Empresa A'),
    card(2, 'Empresa B [Oferta Archivada]'),  // archived: no badge
    card(3, 'Empresa C (Oferta externa)', '[Oferta Archivada]'),
    card(4, 'Empresa D'),  // read by the employer, no badge: «Leído:» is a label, not a status
  ];
  cards[0].push('En proceso', 'Leído:', '02/11/2026', 'Recibir ofertas similares');
  cards[1].push('Recibir ofertas similares');
  cards[2].push('Recibir ofertas similares');
  cards[3].push('Leído:', '02/11/2026', 'Recibir ofertas similares', '+ Info del proceso');
  const footer = ['Resultado: 7-10 de 10 Candidaturas', 'Certificado Búsqueda Activa de Empleo', 'Que D/ Nombre Ejemplo, con NIF/NIE DOCUMENTO-DE-PRUEBA'];
  const lines = ['Mis candidaturas', ...cards.flat(), ...footer, 'Oferta 1'];  // the print table repeats titles after the footer
  const html = pageHtml({ authenticated: true,
    navLinks: [1, 2, 3, 4].map(n => ({ path: '/profesionales/leeroff5.php?refer=synthetic000000000000' + n, label: `Oferta ${n}` })),
    mainLines: lines });
  const run = cli(['mis-candidaturas', '--page', '2'], { dir: login(), http: { '/profesionales/segui.php': { body: html } } });
  assert.equal(run.code, 0, JSON.stringify(run.out.error));
  assert.deepEqual(run.out.data.items.map(item => [item.title, item.company, item.external, item.status]), [
    ['Oferta 1', 'Empresa A', false, 'En proceso'],
    ['Oferta 2', 'Empresa B [Oferta Archivada]', false, null],
    ['Oferta 3', 'Empresa C', true, null],
    ['Oferta 4', 'Empresa D', false, null]]);
  assert.ok(!run.out.data.items[3].detail.some(line => /Resultado|NIF/.test(line)), 'the last card must not swallow the footer');
  assert.ok((run.out.warnings || []).every(warning => /\.status$|next_url$/.test(warning.field)), JSON.stringify(run.out.warnings));
});

test('drift offline checks every fixture', () => {
  const run = cli(['drift']);
  assert.equal(run.code, 0);
  assert.deepEqual(run.requests, []);
});

test('the published candidate examples use fictional references and optional local settings', () => {
  const { data } = JSON.parse(readFileSync(join(root, 'fixtures/outputs/mis-candidaturas.json')));
  assert.ok(data.items.length > 0);
  for (const item of data.items) {
    assert.match(item.reference, /^fixture\d{13}$/);
    assert.match(item.title, /^Oferta ficticia /);
  }
  const config = readFileSync(join(root, 'config.example'), 'utf8');
  const configured = cli(['doctor'], { config }).out.data;
  assert.equal(configured.config.exists, true);
  assert.equal(configured.config.TECNOEMPLEO_CV_ID, false);
});

test('every command has non-empty help', () => {
  for (const route of manifest.routes) {
    const run = spawnSync(process.execPath, [join(root, 'tecnoempleo'), route.command, '--help'], { encoding: 'utf8' });
    assert.equal(run.status, 0, route.command);
    assert.match(run.stdout, /^Usage: tecnoempleo \S+/, route.command);
  }
});

test('the guard blocks sockets', async () => {
  await import('./guard.mjs');
  const net = await import('node:net');
  assert.throws(() => new net.Socket().connect(443, '192.0.2.1'), /network blocked/);
});

test('settings come from the environment (where to look), then the config file, then the default', () => {
  const config = '# comment\nTECNOEMPLEO_CV_ID="42"\n';
  const fromFile = cli(['--json', 'doctor'], { config, cv: '' }).out.data;
  assert.equal(fromFile.config.exists, true);
  assert.equal(fromFile.config.TECNOEMPLEO_CV_ID, true);
  const dir = mkdtempSync(join(tmpdir(), 'tecnoempleo-cfg-'));
  mkdirSync(join(dir, 'tecnoempleo-cli'), { recursive: true }); writeFileSync(join(dir, 'tecnoempleo-cli/config'), config);
  const run = env => JSON.parse(spawnSync(process.execPath, ['--import', join(root, 'tests/guard.mjs'), join(root, 'tecnoempleo'), '--json', 'doctor'], { env, encoding: 'utf8' }).stdout).data;
  const base = { PATH: process.env.PATH, HOME: dir, XDG_RUNTIME_DIR: dir, XDG_CONFIG_HOME: dir };
  assert.equal(run(base).config.TECNOEMPLEO_CV_ID, true);
  assert.equal(run({ ...base, TECNOEMPLEO_CV_ID: '' }).config.TECNOEMPLEO_CV_ID, true);
  assert.equal(run({ ...base, XDG_CONFIG_HOME: join(dir, 'none') }).config.exists, false);
});

const formPreviews = ['guardar-alertas', 'guardar-boletin-y-avisos', 'guardar-perfil-publico', 'guardar-permisos-de-impresion',
  'guardar-carta-de-presentacion', 'mover-candidaturas', 'enviar-opinion', 'gestionar-candidaturas-espontaneas',
  'solicitar-copia-de-datos', 'enviar-oferta-a-un-amigo', 'enviar-oferta-mas-tarde'];
// Each of the first nine POSTs back to the page it reads; the last two live on the offer page itself.
const formPreviewPaths = {
  'guardar-alertas': '/profesionales/alertas.php', 'guardar-boletin-y-avisos': '/profesionales/newsletter.php',
  'guardar-perfil-publico': '/profesionales/conf_perfil_publico.php', 'guardar-permisos-de-impresion': '/profesionales/imper.php',
  'guardar-carta-de-presentacion': '/profesionales/carta_de_presentacion.php', 'mover-candidaturas': '/profesionales/segui.php',
  'enviar-opinion': '/profesionales/encuesta.php', 'gestionar-candidaturas-espontaneas': '/profesionales/verenvios.php',
  'solicitar-copia-de-datos': '/profesionales/exportacion-datos-xml.php',
  'enviar-oferta-a-un-amigo': new URL(offer).pathname, 'enviar-oferta-mas-tarde': new URL(offer).pathname,
};
// enviar-oferta-a-un-amigo's form lives ON the offer page but posts to its own route, not back to the offer.
const formPreviewActions = { 'enviar-oferta-a-un-amigo': '/enviar-amigo.php' };
const formPreviewHtml = {};
for (const command of formPreviews) {
  const path = formPreviewPaths[command];
  const own = { method: 'POST', action: formPreviewActions[command] ?? path, fields: [{ name: 'campo', type: 'text', value: '' }] };
  if (command === 'guardar-alertas') own.fields.push({ name: 'boton', type: 'submit', value: 'Guardar' });
  const existing = formPreviewHtml[path] ? JSON.parse(formPreviewHtml[path]) : null;
  const forms = existing ? [...existing, own] : [own];
  formPreviewHtml[path] = JSON.stringify(forms);
}
for (const path in formPreviewHtml) formPreviewHtml[path] = pageHtml({ authenticated: true, forms: JSON.parse(formPreviewHtml[path]) });

test('non-CV form previews are offline from the shipped sample; only --live-form reads the page', () => {
  for (const command of formPreviews) {
    const args = [command, ...(manifest.routes.find(r => r.command === command).handler === 'offer-preview' ? [offer] : []), '--dry-run',
      ...(command === 'guardar-alertas' ? ['--control', 'boton'] : [])];
    const run = cli(args, { cv: '1' });
    assert.equal(run.code, 0, command + ' ' + JSON.stringify(run.out.error));
    assert.equal(run.out.outcome, 'preview', command);
    assert.equal(run.out.data.source, 'shipped_sample', command);
    assert.deepEqual(run.requests, [], command);
    const path = formPreviewPaths[command];
    const live = cli([...args, '--live-form'], { dir: login(), cv: '1', http: { [path]: { body: formPreviewHtml[path] } } });
    assert.equal(live.code, 0, command + ' ' + JSON.stringify(live.out.error));
    assert.deepEqual(live.requests.filter(r => r.http).map(r => r.http), [path], command);
    assert.deepEqual(sent(live.requests), [], command);
  }
});

test('preview command help explains --form-file, --fields, --control and --live-form', () => {
  const run = spawnSync(process.execPath, [join(root, 'tecnoempleo'), 'guardar-alertas', '--help'], { encoding: 'utf8' });
  for (const option of ['--form-file', '--fields', '--control', '--live-form', '--dry-run']) {
    assert.match(run.stdout, new RegExp('^  ' + option + '\\b.*\\S{3,}.*\\w', 'm'), option);
  }
});

test('the skill does not claim live reads are redacted (read commands return visible text as is)', () => {
  assert.doesNotMatch(readFileSync(join(root, 'skill/SKILL.md'), 'utf8'), /Live output is redacted/);
});

function text(args) {
  const run = spawnSync(process.execPath, ['--import', join(root, 'tests/guard.mjs'), join(root, 'tecnoempleo'), ...args], { encoding: 'utf8' });
  return { code: run.status, out: run.stdout };
}

test('top help lists only the task commands; api --help lists every other command', () => {
  const top = text(['--help']);
  const listed = [...top.out.matchAll(/^  ([a-z][a-z-]*)\b/gm)].map(m => m[1]);
  assert.equal(top.code, 0);
  assert.ok(listed.length >= 20 && listed.length <= 40 && listed.includes('doctor'), listed.join(' '));
  assert.ok(top.out.includes('tecnoempleo api --help') && !listed.includes('abrir-inscripcion') && !listed.includes('validar-inscripcion'));
  const api = text(['api', '--help']);
  const endpoints = [...api.out.matchAll(/^  ([a-z][a-z-]*) /gm)].map(m => m[1]);
  assert.deepEqual([...endpoints, ...listed.filter(n => !['auth', 'doctor', 'drift', 'selftest'].includes(n))].sort(), manifest.routes.map(r => r.command).sort());
});

test('api COMMAND and the old top-level name run the same command', () => {
  for (const args of [['api', 'mi-cuenta'], ['mi-cuenta'], ['api', 'cerrar-sesion', '--dry-run']]) {
    const run = cli(args);
    assert.ok([3, 0].includes(run.code) && run.out.outcome !== 'usage', args.join(' '));
    assert.deepEqual(sent(run.requests), [], args.join(' '));
  }
});

test('a Cloudflare challenge, by title or by redirect, saves a cooldown without retrying', () => {
  const titleChallenge = pageHtml({ title: 'Just a moment...' });
  for (const [path, reply] of [
    ['/ultimas-ofertas-de-empleo.php', { body: titleChallenge }],
    ['/ofertas-trabajo/', { status: 302, headers: { location: '/cdn-cgi/challenge-platform/example' } }],
  ]) {
    const dir = login();
    const command = path === '/ofertas-trabajo/' ? ['buscar-ofertas', 'angular'] : ['ultimas-ofertas'];
    const run = cli(command, { dir, http: { [path]: reply } });
    assert.equal(run.code, 5, JSON.stringify(run.out));
    assert.equal(run.out.outcome, 'blocked');
    assert.ok(Number(readFileSync(join(dir, 'tecnoempleo.backoff'), 'utf8')) > Date.now());
    assert.deepEqual(run.requests.filter(r => r.http).map(r => r.http), [path]);
  }
});

test('a search redirect to a suggested keyword is not a challenge; an unrelated redirect is unavailable, not blocked', () => {
  const dir = login();
  const suggestion = cli(['buscar-ofertas', 'angular'], { dir,
    http: { '/ofertas-trabajo/': { status: 302, headers: { location: '/ofertas-trabajo/?te=typescript' } } } });
  assert.equal(suggestion.code, 0, JSON.stringify(suggestion.out));
  assert.equal(suggestion.out.data.redirected, true);
  const unexpected = cli(['buscar-ofertas', 'angular'], { dir: login(),
    http: { '/ofertas-trabajo/': { status: 302, headers: { location: '/enviar.php' } } } });
  assert.equal(unexpected.code, 4);
  assert.equal(unexpected.out.outcome, 'unavailable');
  assert.ok(unexpected.requests.filter(r => r.http).every(r => r.http !== '/enviar.php'));
});

test('403, 429 and a response-header challenge all stop immediately with a durable cooldown', () => {
  for (const reply of [{ status: 403 }, { status: 429, headers: { 'retry-after': '120' } }, { status: 200, headers: { 'cf-mitigated': 'challenge' } }]) {
    const dir = login();
    const run = cli(['mi-cuenta'], { dir, http: { '/profesionales/candidat.php': reply } });
    assert.equal(run.code, 5, JSON.stringify(reply));
    assert.equal(run.out.error.write_happened, false);
    assert.match(run.out.error.next_step, /Wait out the challenge, rate limit, cooldown/);
    assert.ok(existsSync(join(dir, 'tecnoempleo.backoff')));
  }
});

test('a dead network names checking it; drift stays offline-clean', () => {
  const dir = login();
  const network = cli(['mi-cuenta'], { dir, http: {} });  // no matching path: the fetch fake refuses
  assert.equal(network.code, 4);
  assert.match(network.out.error.next_step, /Check your network/);
  assert.equal(cli(['mi-cuenta'], { dir, http: { '/profesionales/candidat.php': { body: accountPage } } }).code, 0);
  assert.equal(cli(['drift']).code, 0);
});

test('optional response fields warn in the exit-0 envelope in both default and compatibility mode', () => {
  const html = pageHtml({ title: 'Oferta' });  // no company link: data.company_url stays absent, an optional-field warning
  for (const flags of [[], ['--soft-drift']]) {
    const dir = login();
    const run = cli(['ver-oferta', offer, ...flags], { dir, http: { [new URL(offer).pathname]: { body: html } } });
    assert.equal(run.code, 0, JSON.stringify(run.out.error));
    assert.equal(run.out.data.reference, '0123456789abcdefghij');
    assert.ok(run.out.warnings.some(warning => warning.code === 'drift' &&
      warning.command === 'ver-oferta' && warning.field === 'data.company_url'));
  }
});

test('selftest works offline and never opens a connection', () => {
  const run = cli(['--json', 'selftest']);
  assert.equal(run.code, 0, JSON.stringify(run.out));
  assert.equal(run.out.data.mode, 'offline');
  assert.ok(run.out.data.rows.length >= 20);
  assert.ok(run.out.data.rows.every(row => row.status === 'ok'));
  assert.deepEqual(run.requests, []);
  assert.equal(cli(['--json', 'selftest', '--liv']).code, 2);
});

test('apply preview matches the redacted native multipart capture field by field', () => {
  const form = join(root, 'fixtures/enviar-form.json');
  const reference = '00000000000000000000';
  const route = offer.replace(/rf-\w+/, 'rf-' + reference);
  const { out, requests } = cli(['apply', route, '--form-file', form]);
  assert.deepEqual(requests, []);
  assert.equal(out.data.transmitted, false);
  assert.deepEqual(out.data.request, {
    method: 'POST', path: '/enviar.php?refer=' + reference + '&TK=%3Credacted%3E',
    encoding: 'multipart/form-data',
    fields: [['idversion_curri_enviar', '100000'], ['select_cartas', 'no_carta'], ['comentarios', ''],
      ['plantilla_titulo', ''], ['enviar', 'Enviar Cv a esta Oferta']], body: null,
  });
});

test('doctor rejects unknown and abbreviated options', () => {
  for (const option of ['--liv', '--unknown']) assert.equal(cli(['doctor', option]).code, 2);
});

test('screening preview builds a saved native POST offline and redacts the token', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tecnoempleo-screening-'));
  const link = join(dir, 'url');
  const file = join(dir, 'form.json');
  const action = '/responder-kq.php?refer=00000000000000000000&TK=fake';
  writeFileSync(link, 'https://www.tecnoempleo.com' + action);
  writeFileSync(file, JSON.stringify({
    action, method: 'POST', encoding: 'application/x-www-form-urlencoded',
    fields: [
      { name: 'respuestas_kq_despues1', type: 'radio', checked: true, value: 'yes' },
      { name: 'respuestas_kq_despues1', type: 'radio', checked: false, value: 'no' },
      { name: 'respuestas_kq_despues2', type: 'textarea', value: 'Example' },
      { name: 'enviar_despues', type: 'submit', value: 'Enviar' },
    ],
  }));
  const run = cli(['responder-cuestionario', '--url-file', link, '--form-file', file]);
  assert.equal(run.code, 0, JSON.stringify(run.out));
  assert.equal(run.out.data.transmitted, false);
  assert.deepEqual(run.requests, []);
  assert.deepEqual(run.out.data.request, {
    method: 'POST', path: '/responder-kq.php?refer=00000000000000000000&TK=%3Credacted%3E',
    encoding: 'application/x-www-form-urlencoded',
    fields: [['respuestas_kq_despues1', 'yes'], ['respuestas_kq_despues2', 'Example'], ['enviar_despues', 'Enviar']],
    body: 'respuestas_kq_despues1=yes&respuestas_kq_despues2=Example&enviar_despues=Enviar',
  });
});

test('live selftest reports a challenge and stops before any other request', () => {
  const dir = login();
  const run = cli(['--json', 'selftest', '--live'], { dir, http: { '/ofertas-trabajo/': { status: 429, headers: { 'retry-after': '120' } } } });
  assert.equal(run.code, 4, JSON.stringify(run.out));
  assert.deepEqual(run.out.error.details.rows[0], { command: 'buscar-ofertas', status: 'fail', reason: 'blocked' });
  assert.equal(run.out.error.details.rows.find(row => row.command === 'ver-cuestionario').status, 'n.a.');
  assert.deepEqual(run.requests.filter(r => r.http).map(r => r.http), ['/ofertas-trabajo/']);
  assert.deepEqual(sent(run.requests), []);
});

// --- HTTP transport: cookies imported once, every page read and write over plain HTTP ---

test('auth login keeps only Tecnoempleo cookies in a private file and never prints a value', () => {
  const dir = login();
  const jar = join(dir, 'tecnoempleo-cli/cookies.json');
  assert.equal(statSync(jar).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(readFileSync(jar, 'utf8')).cookies.map(c => c.name), ['PHPSESSID', 'te_sesion_token', 'cf_clearance']);
  const status = cli(['auth', 'status'], { dir });
  assert.deepEqual(status.out.data.cookie_names, ['PHPSESSID', 'cf_clearance', 'te_sesion_token']);
  assert.equal(status.out.data.transport, 'http');
  assert.doesNotMatch(JSON.stringify(status.out), /fake-/);
  assert.equal(cli(['auth', 'logout'], { dir }).out.data.present, false);
  assert.equal(existsSync(jar), false);
  assert.equal(cli(['auth', 'login', '--cookie-file'], { dir }).code, 2);
});

test('a read over HTTP sends the jar cookies and stores a rotated session cookie', () => {
  const dir = login();
  const run = cli(['mis-candidaturas'], { dir, http: { '/profesionales/segui.php': { body: accountPage,
    setCookie: ['PHPSESSID=rotated; Path=/; Secure; HttpOnly'] } } });
  assert.equal(run.code, 0, JSON.stringify(run.out.error));
  assert.equal(run.out.ok, true);
  const [read] = run.requests.filter(r => r.http);
  assert.match(read.cookie, /PHPSESSID=fake-session/);
  assert.match(read.cookie, /te_sesion_token=fake-token/);
  assert.match(read.cookie, /cf_clearance=fake-clearance/);
  assert.doesNotMatch(read.cookie, /x$/);
  assert.match(read.agent, /Chrome\//);
  assert.equal(read.redirect, 'manual');
  assert.match(readFileSync(join(dir, 'tecnoempleo-cli/cookies.json'), 'utf8'), /"value":"rotated"/);
});

test('HTTP: a POST (the help search) goes over HTTP with the jar cookies and an Origin header', () => {
  const dir = login();
  const page = '<html><head><title>Ayuda</title></head><body><main><form action="/ayuda.php" method="post"><input name="pclave"><input type="submit" name="buscar" value="Buscar"></form><p>respuesta</p></main></body></html>';
  const run = cli(['buscar-en-ayuda', 'curriculum'], { dir, http: { '/ayuda.php': { body: page } } });
  assert.equal(run.code, 0, JSON.stringify(run.out.error));
  const [get, post] = run.requests.filter(r => r.http);
  assert.equal(get.method, 'GET');
  assert.equal(post.method, 'POST');
  assert.match(post.body, /pclave=curriculum/);
  assert.match(post.body, /buscar=Buscar/);
  assert.equal(post.origin, 'https://www.tecnoempleo.com');
  assert.match(post.cookie, /PHPSESSID=fake-session/);
});

test('HTTP: an expired session the owner Chrome cannot refresh says what to do and sends no second read', () => {
  const dir = login();
  const run = cli(['mis-candidaturas'], { dir, http: { '/profesionales/segui.php': { status: 302, headers: { location: '../finsesion.php?r=c' } } } });
  assert.equal(run.code, 3);
  assert.match(run.out.error.next_step, /Open Tecnoempleo once in the owner Chrome/);
  assert.equal(run.requests.filter(r => r.http).length, 1);
});

test('Chrome profile: with no jar the session and the real User-Agent come from the profile files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tecnoempleo-http-'));
  const run = cli(['mis-candidaturas'], { dir, profile: chromeProfile(), http: { '/profesionales/segui.php': { body: accountPage } } });
  assert.equal(run.code, 0, JSON.stringify(run.out));
  const [read] = run.requests.filter(r => r.http);
  assert.match(read.cookie, /PHPSESSID=chrome-session/);
  assert.match(read.cookie, /te_sesion_token=token-chrome-session/);
  assert.match(read.cookie, /cf_clearance=clearance-chrome-session/);
  assert.doesNotMatch(read.cookie, /unrelated/);
  assert.match(read.agent, /Chrome\/188\.0\.0\.0 /);
  assert.equal(statSync(join(dir, 'tecnoempleo-cli/cookies.json')).mode & 0o777, 0o600);
});

test('Chrome profile: without a Last Version file the old fixed User-Agent is sent', () => {
  const profile = chromeProfile();
  rmSync(join(profile, 'Last Version'));
  const run = cli(['mis-candidaturas'], { profile, http: { '/profesionales/segui.php': { body: accountPage } } });
  assert.equal(run.code, 0, JSON.stringify(run.out));
  assert.match(run.requests.find(r => r.http).agent, /Chrome\/159\.0\.0\.0 /);
});

test('Chrome profile: a rejected session is replaced from the profile and the read repeats once', () => {
  const dir = login();
  const rejected = { '/profesionales/segui.php': { status: 302, headers: { location: '../finsesion.php?r=c' } } };
  const run = cli(['mis-candidaturas'], { dir, profile: chromeProfile({ session: 'newer' }), http: rejected });
  assert.equal(run.code, 3);
  const reads = run.requests.filter(r => r.http);
  assert.equal(reads.length, 2);
  assert.match(reads[0].cookie, /PHPSESSID=fake-session/);
  assert.match(reads[1].cookie, /PHPSESSID=newer/);
});

test('Chrome profile: no signed-in Tecnoempleo session in it is exit 3 with the open-Chrome step, no request', () => {
  const run = cli(['mis-candidaturas'], { profile: mkdtempSync(join(tmpdir(), 'tecnoempleo-chrome-')) });
  assert.equal(run.code, 3);
  assert.match(run.out.error.next_step, /Open Tecnoempleo once in the owner Chrome/);
  assert.equal(run.requests.filter(r => r.http).length, 0);
});

test('auth login without a file copies the session from the Chrome profile and prints no value', () => {
  const run = cli(['auth', 'login'], { profile: chromeProfile() });
  assert.equal(run.code, 0, JSON.stringify(run.out));
  assert.deepEqual(run.out.data.cookie_names, ['PHPSESSID', 'cf_clearance', 'te_sesion_token']);
  assert.doesNotMatch(JSON.stringify(run.out), /chrome-session/);
});

test('HTTP: a Cloudflare challenge stops with a saved cooldown and no retry', () => {
  const dir = login();
  const http = { '/profesionales/segui.php': { status: 403, headers: { 'cf-mitigated': 'challenge' }, body: '<title>Just a moment...</title>' } };
  const run = cli(['mis-candidaturas'], { dir, http });
  assert.equal(run.code, 5);
  assert.equal(run.requests.filter(r => r.http).length, 1);
  assert.equal(cli(['mis-candidaturas'], { dir, http }).out.error.message, 'Tecnoempleo cooldown is active.');
});

// --- chaos matrix on the HTTP transport: every row ends in its exit code, never a false ok ---

test('chaos HTTP: an expired session with no self sign-in route is exit 3, not ok', () => {
  const dir = login();
  const run = cli(['mis-candidaturas'], { dir, http: { '/profesionales/segui.php': { status: 302, headers: { location: '../finsesion.php?r=c' } } } });
  assert.equal(run.code, 3, JSON.stringify(run.out));
  assert.equal(run.out.ok, false);
  assert.equal(run.out.error.write_happened, false);
});

test('chaos HTTP: a dead network is exit 4 with nothing written', () => {
  const dir = login();
  const run = cli(['mis-candidaturas'], { dir, http: { '/elsewhere': { body: '' } } });
  assert.equal(run.code, 4, JSON.stringify(run.out));
  assert.equal(run.out.ok, false);
  assert.equal(run.out.error.write_happened, false);
});

test('chaos HTTP: a cool-down already on disk stops before any request', () => {
  const dir = login();
  writeFileSync(join(dir, 'tecnoempleo.backoff'), String(Date.now() + 600000));
  const run = cli(['mis-candidaturas'], { dir, http: { '/profesionales/segui.php': { body: accountPage } } });
  assert.equal(run.code, 5, JSON.stringify(run.out));
  assert.equal(run.requests.filter(r => r.http).length, 0);
});

test('chaos HTTP: a 200 page that lost the account markers counts as a lapsed session (exit 3), never ok', () => {
  const dir = login();
  const run = cli(['mis-candidaturas'], { dir, http: { '/profesionales/segui.php': { body: '<html><head><title>Mantenimiento</title></head><body>vuelve pronto</body></html>' } } });
  assert.equal(run.code, 3, JSON.stringify(run.out));
  assert.equal(run.out.ok, false);
});
