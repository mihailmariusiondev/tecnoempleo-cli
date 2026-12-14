// Offline suite: `node --test` runs each CLI call in a child process loaded with tests/guard.mjs (no sockets, fake Chrome).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const manifest = JSON.parse(readFileSync(join(root, 'fixtures/manifest.json'), 'utf8'));
const offer = 'https://www.tecnoempleo.com/desarrollador/angular/rf-0123456789abcdefghij';
const tab = { type: 'page', url: 'https://www.tecnoempleo.com/profesionales/', title: 'Tecnoempleo', webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/A' };

function cli(args, { tabs = null, page = null, cv = '', config = null, fetchBody = null, pages = null, renew = false, guardChildren = false, http = null, dir = mkdtempSync(join(tmpdir(), 'tecnoempleo-test-')) } = {}) {
  if (config) { mkdirSync(join(dir, 'tecnoempleo-cli'), { recursive: true }); writeFileSync(join(dir, 'tecnoempleo-cli/config'), config); }
  const log = join(dir, 'requests.log');
  const env = { ...process.env, XDG_RUNTIME_DIR: dir, XDG_CONFIG_HOME: dir, XDG_DATA_HOME: dir, TE_LOG: log, TECNOEMPLEO_CDP_PORT: '9222', TECNOEMPLEO_CV_ID: cv };
  if (guardChildren) env.NODE_OPTIONS = '--import=' + join(root, 'tests/guard.mjs');
  if (pages) env.TE_PAGES = JSON.stringify(pages);
  if (renew) env.TE_RENEW = '1';
  env.TECNOEMPLEO_TRANSPORT = http || (!tabs && !page) ? 'http' : 'chrome';  // fake-Chrome tests pass tabs/page; the rest run over HTTP
  if (http) env.TE_HTTP = JSON.stringify(http);
  if (tabs) env.TE_TABS = JSON.stringify(tabs);
  if (page) env.TE_PAGE = JSON.stringify(page);
  if (fetchBody != null) env.TE_FETCH_BODY = fetchBody;
  const run = spawnSync(process.execPath, ['--import', join(root, 'tests/guard.mjs'), join(root, 'tecnoempleo'), ...args], { env, encoding: 'utf8' });
  const requests = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
  return { code: run.status, out: JSON.parse(run.stdout), requests, dir };
}

const blank = { status: 200, authenticated: true, title: 'Tecnoempleo', headings: [], links: [], forms: [], text: '', facets: [], cards: [], activePage: null };
const sent = requests => requests.filter(r => r.post || (r.fetch && r.method !== 'GET') || r.blocked);

test('every write command previews without network, with or without --dry-run', () => {
  const writes = manifest.routes.filter(r => r.classification === 'write_not_run' && r.handler !== 'apply' && r.handler !== 'registration-view');
  assert.ok(writes.length > 30);
  const urlFile = join(mkdtempSync(join(tmpdir(), 'tecnoempleo-url-')), 'url');
  writeFileSync(urlFile, 'https://www.tecnoempleo.com/responder-kq.php?refer=00000000000000000000&TK=synthetic\n');
  for (const route of writes) {
    const args = [route.command, ...(['offer-preview', 'registration-preview'].includes(route.handler) ? [offer] : []),
      ...(route.handler === 'screening' ? ['--url-file', urlFile] : [])];
    for (const flags of [[], ['--dry-run']]) {
      const preview = cli([...args, ...flags], { tabs: [tab], page: blank, cv: '1' });
      assert.equal(preview.code, 0, route.command + ' ' + JSON.stringify(preview.out.error));
      assert.equal(preview.out.outcome, 'preview', route.command);
      assert.equal(preview.out.data.transmitted, false, route.command);
      assert.deepEqual(preview.requests, [], route.command);
    }
  }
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

test('registration preview can inspect a public offer without fetching either registration route', () => {
  const form = { action: '/validacion_enviar.php', method: 'GET',
    fields: [{ name: 'refer', type: 'hidden', value: '0123456789abcdefghij' },
      { name: 'TK', type: 'hidden', value: 'synthetic' }] };
  const run = cli(['validar-inscripcion', offer, '--live-form'], { tabs: [tab], page: { ...blank, forms: [form] } });
  assert.equal(run.code, 0, JSON.stringify(run.out.error));
  assert.equal(run.out.data.first_step.path, '/validacion_enviar.php');
  assert.equal(run.out.data.registration_blocked, true);
  assert.deepEqual(run.requests.filter(r => r.evaluate === 'page').map(r => [r.url, r.post]), [[offer, false]]);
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

test('session error when Chrome is down, and a missing CV id is a usage error', () => {
  const down = cli(['mi-cuenta']);
  assert.equal(down.code, 3);
  assert.equal(down.out.outcome, 'session');
  const noCv = cli(['mis-cvs'], { tabs: [tab] });
  assert.equal(noCv.code, 2);
  assert.match(noCv.out.error.message, /TECNOEMPLEO_CV_ID/);
});

test('403/429 stores a cool-down and stops the next command before it sends', () => {
  const first = cli(['mi-cuenta'], { tabs: [tab], page: { status: 429, retryAfter: '120' } });
  assert.equal(first.code, 5);
  assert.equal(first.out.outcome, 'blocked');
  assert.ok(existsSync(join(first.dir, 'tecnoempleo.backoff')));
  const env = { ...process.env, XDG_RUNTIME_DIR: first.dir, TE_TABS: JSON.stringify([tab]) };
  const again = spawnSync(process.execPath, ['--import', join(root, 'tests/guard.mjs'), join(root, 'tecnoempleo'), 'mi-cuenta'], { env, encoding: 'utf8' });
  assert.equal(again.status, 5);
});

test('upstream failure is exit 4 with nothing written', () => {
  const run = cli(['mi-cuenta'], { tabs: [tab], page: { transportError: true } });
  assert.equal(run.code, 4);
  assert.equal(run.out.outcome, 'unavailable');
  assert.equal(run.out.error.write_happened, false);
});

test('search parser on a synthetic result page', () => {
  const page = { status: 200, authenticated: true, title: 'Ofertas', headings: ['2 Ofertas de empleo'], links: [], forms: [], text: '', facets: [], activePage: 1,
    cards: [{ reference: 'abcdefghij0123456789', title: 'Desarrollador de ejemplo', path: '/desarrollador/angular/rf-abcdefghij0123456789', company: 'Empresa Ejemplo',
      date: '01/11/2026', location: '100% remoto', role: 'Programador', salary: '30.000€', applied: false }] };
  const run = cli(['buscar-ofertas', 'angular'], { tabs: [tab], page });
  assert.equal(run.code, 0, JSON.stringify(run.out.error));
  assert.equal(run.out.data.total, 2);
  assert.deepEqual(run.out.data.items[0], { reference: 'abcdefghij0123456789', title: 'Desarrollador de ejemplo', company: 'Empresa Ejemplo', date: '01/11/2026',
    location: '100% remoto', role: 'Programador', salary: '30.000€', applied: false, url: 'https://www.tecnoempleo.com/desarrollador/angular/rf-abcdefghij0123456789', remote: true });
});

test('doctor --live is exactly one account GET and never logs in', () => {
  const reads = run => run.requests.filter(r => r.evaluate === 'page');
  const ok = cli(['doctor', '--live'], { tabs: [tab], page: { ...blank, authenticated: true } });
  assert.equal(ok.code, 0, JSON.stringify(ok.out.error));
  assert.deepEqual(reads(ok).map(r => [r.url, r.post]), [['https://www.tecnoempleo.com/profesionales/candidat.php', false]]);
  assert.equal(ok.out.data.live.authenticated, true);
  const out = cli(['doctor', '--live'], { tabs: [tab], page: { ...blank, authenticated: false } });
  assert.equal(out.code, 3);
  assert.equal(reads(out).length, 1);
  assert.deepEqual(sent(out.requests), []);
});

test('--no-relogin turns an expired session into exit 3 without the autofill login', () => {
  const expired = { ...tab, url: 'https://www.tecnoempleo.com/?finsesion=1' };
  const run = cli(['--no-relogin', 'mis-candidaturas'], { tabs: [expired], page: blank });
  assert.equal(run.code, 3);
  assert.match(run.out.error.message, /--no-relogin/);
  assert.deepEqual(run.requests.filter(r => r.evaluate), []);
  const loggedOut = cli(['mis-candidaturas', '--no-relogin'], { tabs: [tab], page: { ...blank, authenticated: false } });
  assert.equal(loggedOut.code, 3);
  assert.equal(loggedOut.requests.filter(r => r.evaluate === 'page').length, 1);
});

test('drift --live reports a changed asset hash even when every literal is present', () => {
  const body = manifest.bundles.flatMap(bundle => bundle.literals).join('\n');
  const run = cli(['drift', '--live'], { fetchBody: body });
  assert.equal(run.code, 1, JSON.stringify(run.out));
  assert.ok(run.out.error.details.drift.some(item => item.same_bytes === false && item.missing_literals.length === 0));
});

test('applications, CV and inbox reads on synthetic pages', () => {
  const applications = { ...blank, activePage: 1,
    links: [{ path: '/profesionales/leeroff5.php?refer=synthetic0000000000001', label: 'Desarrollador de ejemplo' },
      { path: '/profesionales/segui.php?pagina=2', label: '2' }],
    text: 'Mis candidaturas\nDesarrollador de ejemplo\nEmpresa Ejemplo\nEn proceso\n01/11/2026' };
  const list = cli(['mis-candidaturas'], { tabs: [tab], page: applications });
  assert.equal(list.code, 0, JSON.stringify(list.out.error));
  assert.deepEqual(list.out.data.items.map(({ detail, ...item }) => item),
    [{ reference: 'synthetic0000000000001', title: 'Desarrollador de ejemplo', company: 'Empresa Ejemplo', external: false, status: 'En proceso' }]);
  assert.equal(list.out.data.next_url, '/profesionales/segui.php?pagina=2');
  const cvPage = { ...blank, title: 'Mi CV', links: [{ path: '/profesionales/ajax_controller/modal_idiomas.php?idversion_curri=1&cmd_accion=cargar', label: 'Idiomas' }],
    forms: [{ id: 'cv', method: 'POST', action: '/profesionales/curriculum.php', fields: [{ name: 'idversion_curri', type: 'hidden', value: '1', label: '', required: false, maximum: null }, { name: 'titulo', type: 'text', value: 'Perfil de ejemplo', label: 'Título', required: false, maximum: null }] }] };
  const cv = cli(['mis-cvs'], { tabs: [tab], page: cvPage, cv: '1' });
  assert.equal(cv.code, 0, JSON.stringify(cv.out.error));
  assert.deepEqual(cv.out.data.editors, [{ editor: 'idiomas', urls: ['/profesionales/ajax_controller/modal_idiomas.php?idversion_curri=1&cmd_accion=cargar'], items: [] }]);
  const repeated = { ...cvPage, links: ['', '&idtecno=7&cmd_accion=cargar', '&idtecno=8&cmd_accion=cargar', '&idtecno=8&cmd_accion=cargar']
    .map(rest => ({ path: '/profesionales/ajax_controller/modal_tecnologias.php?idversion_curri=1' + rest, label: rest ? 'Modificar esta tecnología' : 'Añadir' })) };
  assert.deepEqual(cli(['mis-cvs'], { tabs: [tab], page: repeated, cv: '1' }).out.data.editors, [{ editor: 'tecnologias',
    urls: ['/profesionales/ajax_controller/modal_tecnologias.php?idversion_curri=1'],
    items: ['7', '8'].map(id => ({ id, url: '/profesionales/ajax_controller/modal_tecnologias.php?idversion_curri=1&idtecno=' + id + '&cmd_accion=cargar' })) }]);
  assert.equal(cv.out.data.forms[0].fields.find(field => field.name === 'titulo').value, 'Perfil de ejemplo');
  const inbox = cli(['mensajes-con-empresas'], { tabs: [tab], page: { ...blank, title: 'Mensajes', headings: ['Mensajes'], text: 'Empresa Ejemplo\nHola, gracias por tu candidatura' } });
  assert.equal(inbox.code, 0, JSON.stringify(inbox.out.error));
  assert.deepEqual([inbox.out.data.title, inbox.out.data.text, inbox.out.data.items, inbox.out.data.count], ['Mensajes', 'Empresa Ejemplo\nHola, gracias por tu candidatura', null, null]);
  const empty = cli(['mensajes-con-empresas'], { tabs: [tab], page: { ...blank, text: 'Actualmente no tienes ningún mensaje en esta sección o filtro.' } });
  assert.deepEqual([empty.out.data.items, empty.out.data.count], [[], 0]);
  assert.equal(empty.out.warnings, undefined);  // the empty state is not drift
  const one = cli(['mensajes-con-empresas'], { tabs: [tab], page: { ...blank, text: 'Empresa Ejemplo', links: [{ path: '/profesionales/mensajesp.php?id=5', label: 'Empresa Ejemplo' }] } });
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
  const page = { ...blank, activePage: 2,
    links: [1, 2, 3, 4].map(n => ({ path: '/profesionales/leeroff5.php?refer=synthetic000000000000' + n, label: `Oferta ${n}` })),
    text: ['Mis candidaturas', ...cards.flat(), ...footer, 'Oferta 1'].join('\n') };  // the print table repeats titles after the footer
  const run = cli(['mis-candidaturas', '--page', '2'], { tabs: [tab], page });
  assert.equal(run.code, 0, JSON.stringify(run.out.error));
  assert.deepEqual(run.out.data.items.map(item => [item.title, item.company, item.external, item.status]), [
    ['Oferta 1', 'Empresa A', false, 'En proceso'],
    ['Oferta 2', 'Empresa B [Oferta Archivada]', false, null],
    ['Oferta 3', 'Empresa C', true, null],
    ['Oferta 4', 'Empresa D', false, null]]);
  assert.ok(!run.out.data.items[3].detail.some(line => /Resultado|NIF/.test(line)), 'the last card must not swallow the footer');
  // a missing badge is an optional-field warning at most, never drift (exit 4)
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
  assert.equal(configured.cdp.port, 9222);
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

test('settings come from the environment, then the config file, then the default', () => {
  const config = '# comment\nTECNOEMPLEO_CDP_PORT=9333\nTECNOEMPLEO_CV_ID="42"\n';
  const fromFile = cli(['--json', 'doctor'], { config, cv: '' }).out.data;
  assert.equal(fromFile.config.exists, true);
  assert.equal(fromFile.config.TECNOEMPLEO_CV_ID, true);
  const run = (env) => JSON.parse(spawnSync(process.execPath, ['--import', join(root, 'tests/guard.mjs'), join(root, 'tecnoempleo'), '--json', 'doctor'], { env, encoding: 'utf8' }).stdout).data;
  const dir = mkdtempSync(join(tmpdir(), 'tecnoempleo-cfg-'));
  mkdirSync(join(dir, 'tecnoempleo-cli'), { recursive: true }); writeFileSync(join(dir, 'tecnoempleo-cli/config'), config);
  const base = { PATH: process.env.PATH, HOME: dir, XDG_RUNTIME_DIR: dir, XDG_CONFIG_HOME: dir };
  assert.equal(run(base).cdp.port, 9333);
  assert.equal(run({ ...base, TECNOEMPLEO_CDP_PORT: '9444' }).cdp.port, 9444);
  assert.equal(run({ ...base, XDG_CONFIG_HOME: join(dir, 'none') }).cdp.port, 9222);
});

const formPreviews = ['guardar-alertas', 'guardar-boletin-y-avisos', 'guardar-perfil-publico', 'guardar-permisos-de-impresion',
  'guardar-carta-de-presentacion', 'mover-candidaturas', 'enviar-opinion', 'gestionar-candidaturas-espontaneas',
  'solicitar-copia-de-datos', 'enviar-oferta-a-un-amigo', 'enviar-oferta-mas-tarde'];

test('non-CV form previews are offline from the shipped sample; only --live-form reads the page', () => {
  for (const command of formPreviews) {
    const args = [command, ...(manifest.routes.find(r => r.command === command).handler === 'offer-preview' ? [offer] : []), '--dry-run',
      ...(command === 'guardar-alertas' ? ['--control', 'boton'] : [])];  // that page has two forms, as live
    const run = cli(args, { tabs: [tab], page: blank, cv: '1' });
    assert.equal(run.code, 0, command + ' ' + JSON.stringify(run.out.error));
    assert.equal(run.out.outcome, 'preview', command);
    assert.equal(run.out.data.source, 'shipped_sample', command);
    assert.deepEqual(run.requests, [], command);  // no tab list, no page read, no socket
    const live = cli([...args, '--live-form'], { tabs: [tab], page: blank, cv: '1' });
    assert.equal(live.requests.filter(r => r.evaluate === 'page').length, 1, command);
    assert.deepEqual(sent(live.requests), [], command);
  }
});

test('a challenge tab found before any request still writes the durable cool-down', () => {
  const challenged = { ...tab, title: 'Just a moment...' };
  const run = cli(['doctor', '--live'], { tabs: [challenged], page: blank });
  assert.equal(run.code, 5);
  assert.ok(existsSync(join(run.dir, 'tecnoempleo.backoff')));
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

test('all six public commands read recorded pages in an expired tab without logging in', () => {
  const expired = { ...tab, url: 'https://www.tecnoempleo.com/?finsesion=1' };
  const company = 'https://www.tecnoempleo.com/example/re-1234';
  for (const args of [
    ['buscar-ofertas', 'angular'], ['buscar-empleo'], ['ofertas-por-tecnologia', 'angular'],
    ['ultimas-ofertas'], ['ver-oferta', offer], ['ver-empresa', company],
  ]) {
    const recorded = JSON.parse(readFileSync(join(root, 'fixtures/outputs', args[0] + '.json'))).data;
    const page = { ...blank, authenticated: false, ...Object.fromEntries(
      ['title', 'headings', 'text'].filter(key => key in recorded).map(key => [key, recorded[key]])),
      cards: args[0] === 'buscar-ofertas' ? recorded.items.map(({ url, remote, ...item }) =>
        ({ ...item, path: new URL(url).pathname })) : [],
      links: args[0] === 'ofertas-por-tecnologia' ? recorded.items.map(item =>
        ({ path: new URL(item.url).pathname, label: item.title })) : [],
      ...(args[0] === 'buscar-empleo' && { facets: Object.values(recorded.facets).flat() }),
    };
    for (const flags of [[], ['--no-relogin']]) {
      const run = cli([...flags, ...args], { tabs: [expired], page, renew: true });
      assert.equal(run.code, 0, args[0] + ' ' + JSON.stringify(run.out.error));
      assert.equal(run.requests.filter(r => r.evaluate === 'page').length, 1);
      assert.equal(run.requests.filter(r => /^(Page|Input)\./.test(r.method)).length, 0);
    }
  }
});

test('recorded public challenge and opaque redirects save a cooldown without retrying', () => {
  const capture = JSON.parse(readFileSync(join(root, 'fixtures/acceso-candidatos.json'))).last_native_attempt;
  for (const page of [
    { status: capture.http, challenged: capture.challenge },
    { status: 200, title: 'Just a moment…', redirected: true },
    { status: 200, title: 'Security verification', redirected: true },
    { redirected: true },
    { redirected: true, networkRedirect: { statusCode: 302, headers: {
      Location: '/cdn-cgi/challenge-platform/example', 'Retry-After': '120',
    } } },
    { redirected: true, networkRedirect: { statusCode: 302, headers: {
      Location: '/ofertas-trabajo/?te=typescript', 'CF-Mitigated': 'challenge',
    } } },
  ]) {
    for (const args of [['ultimas-ofertas'], ['buscar-ofertas', 'angular']]) {
      const run = cli(args, { tabs: [tab], page, renew: true });
      assert.equal(run.code, 5, JSON.stringify(run.out));
      assert.equal(run.out.outcome, 'blocked');
      assert.ok(Number(readFileSync(join(run.dir, 'tecnoempleo.backoff'), 'utf8')) > Date.now());
      assert.equal(run.requests.filter(r => r.evaluate === 'page').length, 1);
      assert.equal(run.requests.filter(r => /^(Page|Input)\./.test(r.method)).length, 0);
    }
  }
});

test('public redirects distinguish a suggested search keyword from an unexpected destination', () => {
  const redirect = Location => ({ redirected: true, networkRedirect: { statusCode: 302, headers: { Location } } });
  const suggestion = cli(['buscar-ofertas', 'angular'], { tabs: [tab], page: redirect('/ofertas-trabajo/?te=typescript') });
  assert.equal(suggestion.code, 0, JSON.stringify(suggestion.out));
  assert.equal(suggestion.out.data.redirected, true);
  for (const page of [redirect('/enviar.php'), { status: 401 }]) {
    const unexpected = cli(['buscar-ofertas', 'angular'], { tabs: [tab], page, renew: true });
    assert.equal(unexpected.code, 4);
    assert.equal(unexpected.out.outcome, 'unavailable');
    assert.equal(unexpected.requests.filter(r => r.evaluate === 'page').length, 1);
    assert.ok(unexpected.requests.filter(r => r.url).every(r => !r.url.includes('/enviar.php')));
    assert.equal(unexpected.requests.filter(r => /^(Page|Input)\./.test(r.method)).length, 0);
  }
});

test('session advice recovers a guarded expired read after one renewal', () => {
  const pages = [{ status: 401 }, blank];
  const stopped = cli(['mi-cuenta', '--no-relogin'], { tabs: [tab], pages, renew: true });
  assert.equal(stopped.code, 3);
  assert.equal(stopped.out.error.http, 401);
  assert.match(stopped.out.error.next_step, /Repeat without --no-relogin/);
  assert.equal(stopped.requests.filter(r => r.evaluate === 'page').length, 1);
  const recovered = cli(['mi-cuenta'], { tabs: [tab], pages, renew: true });
  assert.equal(recovered.code, 0, JSON.stringify(recovered.out));
  assert.equal(recovered.requests.filter(r => r.evaluate === 'page').length, 2);
  assert.equal(recovered.requests.filter(r => r.method === 'Page.navigate').length, 1);
});

test('403, 429 and a challenge stop immediately with a durable cooldown and truthful advice', () => {
  for (const page of [{ status: 403 }, { status: 429, retryAfter: '120' }, { status: 200, challenged: true }]) {
    const run = cli(['mi-cuenta'], { tabs: [tab], page });
    assert.equal(run.code, 5, JSON.stringify(page));
    assert.equal(run.out.error.write_happened, false);
    assert.match(run.out.error.next_step, /Wait out the challenge, rate limit, cooldown/);
    assert.ok(existsSync(join(run.dir, 'tecnoempleo.backoff')));
    assert.equal(run.requests.filter(r => r.evaluate === 'page').length, 1);
  }
});

test('network and drift envelopes name the recovery and failing field', () => {
  const network = cli(['mi-cuenta'], { tabs: [tab], page: { transportError: true } });
  assert.equal(network.code, 4);
  assert.match(network.out.error.next_step, /Check your network/);
  assert.equal(cli(['mi-cuenta'], { tabs: [tab], page: blank }).code, 0);
  const changed = cli(['mi-cuenta', '--soft-drift'], { tabs: [tab], page: { ...blank, headings: null } });
  assert.equal(changed.code, 4);
  assert.equal(changed.out.outcome, 'drift');
  assert.equal(changed.out.error.write_happened, false);
  assert.deepEqual(changed.out.error.details, { command: 'mi-cuenta', field: 'page.headings' });
  assert.match(changed.out.error.next_step, /tecnoempleo drift/);
  assert.equal(cli(['drift']).code, 0);
});

test('optional response fields warn in the exit-0 envelope in both default and compatibility mode', () => {
  for (const flags of [[], ['--soft-drift']]) {
    const run = cli(['ver-oferta', offer, ...flags], { tabs: [tab], page: blank });
    assert.equal(run.code, 0);
    assert.equal(run.out.data.reference, '0123456789abcdefghij');
    assert.ok(run.out.warnings.some(warning => warning.code === 'drift' &&
      warning.command === 'ver-oferta' && warning.field === 'data.company_url'));
  }
});

test('live selftest names the command and the field in a drift row', () => {
  const run = cli(['--json', 'selftest', '--live'], {
    tabs: [tab], page: { ...blank, headings: null }, guardChildren: true,
  });
  assert.equal(run.code, 4);
  assert.deepEqual(run.out.error.details.rows[0], {
    command: 'buscar-ofertas', status: 'fail', reason: 'drift', field: 'page.headings',
  });
});

test('selftest works offline and never opens Chrome', () => {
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
  const run = cli(['--json', 'selftest', '--live'], {
    tabs: [tab], page: { status: 429, retryAfter: '120' }, guardChildren: true,
  });
  assert.equal(run.code, 4, JSON.stringify(run.out));
  assert.deepEqual(run.out.error.details.rows[0], { command: 'buscar-ofertas', status: 'fail', reason: 'blocked' });
  assert.equal(run.out.error.details.rows.find(row => row.command === 'ver-cuestionario').status, 'n.a.');
  assert.equal(run.requests.filter(r => r.evaluate === 'page').length, 1);
  assert.deepEqual(sent(run.requests), []);
});

// --- HTTP transport: cookies imported once, page reads without Chrome (Chrome is down in these runs: no TE_TABS) ---

const cookies = [
  { name: 'PHPSESSID', value: 'fake-session', domain: 'www.tecnoempleo.com', path: '/', secure: true, expires: -1 },
  { name: 'te_sesion_token', value: 'fake-token', domain: '.www.tecnoempleo.com', path: '/', secure: true, expires: -1 },
  { name: 'cf_clearance', value: 'fake-clearance', domain: '.tecnoempleo.com', path: '/', secure: true, expires: 4102444800 },
  { name: 'unrelated', value: 'x', domain: '.example.com', path: '/', secure: true, expires: -1 },
];
const accountPage = '<html><head><title>Seguimiento de Candidaturas - tecnoempleo</title></head><body><main><h1>Mis candidaturas</h1>' +
  '<a href="/profesionales/sessionabandon.php">Salir</a></main></body></html>';

function login(extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'tecnoempleo-http-'));
  const file = join(dir, 'cookies.json');
  writeFileSync(file, JSON.stringify(cookies));
  const run = cli(['auth', 'login', '--cookie-file', file], { dir, ...extra });
  assert.equal(run.code, 0, JSON.stringify(run.out));
  return dir;
}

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
  assert.equal(cli(['auth', 'login'], { dir }).code, 2);
});

test('a read over HTTP sends the jar cookies, needs no Chrome and stores a rotated session cookie', () => {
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
  assert.deepEqual(run.requests.filter(r => r.fetch && r.fetch.startsWith('http://127.0.0.1')), []);
  assert.match(readFileSync(join(dir, 'tecnoempleo-cli/cookies.json'), 'utf8'), /"value":"rotated"/);
});

test('HTTP: a POST (the help search) goes over HTTP with the jar cookies and an Origin header, never through Chrome', () => {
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
  assert.deepEqual(run.requests.filter(r => r.fetch && r.fetch.startsWith('http://127.0.0.1')), []);
});

test('HTTP: an expired session cannot sign in alone and says why (login sits behind a managed challenge)', () => {
  const dir = login();
  const run = cli(['mis-candidaturas'], { dir, http: { '/profesionales/segui.php': { status: 302, headers: { location: '../finsesion.php?r=c' } } } });
  assert.equal(run.code, 3);
  assert.match(run.out.error.message, /managed challenge/);
  assert.match(run.out.error.next_step, /auth login --cookie-file/);
  assert.equal(run.requests.filter(r => r.http).length, 1);
});

test('HTTP: a Cloudflare challenge stops with a saved cooldown and no retry', () => {
  const dir = login();
  const http = { '/profesionales/segui.php': { status: 403, headers: { 'cf-mitigated': 'challenge' }, body: '<title>Just a moment...</title>' } };
  const run = cli(['mis-candidaturas'], { dir, http });
  assert.equal(run.code, 5);
  assert.equal(run.requests.filter(r => r.http).length, 1);
  assert.equal(cli(['mis-candidaturas'], { dir, http }).out.error.message, 'Tecnoempleo cooldown is active.');
});

test('HTTP: an expired session with --no-relogin is exit 3 and never opens Chrome', () => {
  const dir = login();
  const run = cli(['--no-relogin', 'mis-candidaturas'], { dir, http: { '/profesionales/segui.php': { status: 302, headers: { location: '../finsesion.php?r=c' } } } });
  assert.equal(run.code, 3);
  assert.deepEqual(run.requests.filter(r => r.fetch && r.fetch.startsWith('http://127.0.0.1')), []);
});

test('TECNOEMPLEO_TRANSPORT=chrome keeps the Chrome transport even with a cookie file', () => {
  const dir = login();
  const run = cli(['mis-candidaturas'], { dir, tabs: [tab], page: blank, config: 'TECNOEMPLEO_TRANSPORT=chrome\n' });
  assert.equal(run.code, 0, JSON.stringify(run.out.error));
  assert.equal(run.requests.filter(r => r.http).length, 0);
  assert.equal(run.requests.filter(r => r.evaluate === 'page').length, 1);
});

// --- chaos matrix on the HTTP transport (the Chrome transport's rows are above): every row ends in its exit code, never a false ok ---

test('chaos HTTP: an expired session with the autofill login and Chrome gone is exit 3, not ok', () => {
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
