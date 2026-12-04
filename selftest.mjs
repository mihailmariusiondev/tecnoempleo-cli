import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { responseDrift } from './response-schema.mjs';

const cli = fileURLToPath(new URL('./tecnoempleo', import.meta.url));
const exec = promisify(execFile);

export async function runSelftest(tasks, routes, live) {
  const rows = [];
  const results = {};
  let halted;
  let sessionUnavailable;
  const deferred = new Set(['ver-oferta', 'ver-empresa', 'informacion-del-proceso',
    'ver-cv-en-texto', 'ver-experiencia', 'ver-tecnologias']);
  const order = [...tasks.filter(task => !deferred.has(task)), ...tasks.filter(task => deferred.has(task))];
  for (const command of order) {
    const report = (status, reason, field) => rows.push({ command, status, reason, ...(field && { field }) });
    if (!live) {
      const sample = JSON.parse(await readFile(new URL('./fixtures/' + routes[command].output, import.meta.url), 'utf8'));
      const field = responseDrift(command, sample.data);
      report(sample.ok && !field ? 'ok' : 'fail', field ? 'drift' : sample.error?.code || 'Recorded response matches its schema', field);
      continue;
    }
    if (command === 'ver-cuestionario') {
      report('n.a.', 'The questionnaire is part of the application flow and requires a private link');
      continue;
    }
    if (halted) {
      report('fail', 'Skipped after ' + halted + ' stopped the run');
      continue;
    }
    const account = routes[command].route.startsWith('GET /profesionales/');
    if (account && sessionUnavailable) {
      report('fail', 'Candidate session unavailable after ' + sessionUnavailable);
      continue;
    }
    const offer = results['buscar-ofertas']?.items[0] ?? results['ofertas-por-tecnologia']?.items[0];
    const companyUrl = value => typeof value === 'string' && value.length > 0;
    const searchCompany = results['buscar-ofertas']?.items.find(item => companyUrl(item.company_url))?.company_url;
    const offerCompany = results['ver-oferta']?.company_url;
    const company = searchCompany ?? (companyUrl(offerCompany) ? offerCompany : undefined);
    const reference = results['mis-candidaturas']?.items[0]?.reference;
    const editor = { 'ver-cv-en-texto': 'cvtxt', 'ver-experiencia': 'experiencia', 'ver-tecnologias': 'tecnologias' }[command];
    const target = results['mis-cvs']?.editors.find(item => item.editor === editor);
    const editorUrl = target?.items[0]?.url ?? target?.urls[0];
    const inputs = {
      'buscar-ofertas': ['angular', '--limit', '5'], 'ofertas-por-tecnologia': ['angular'],
      'ver-oferta': [offer?.url], 'ver-empresa': [company], 'informacion-del-proceso': [reference],
      ...(editor && { [command]: ['--url', editorUrl] }),
    };
    const args = inputs[command] || [];
    if (args.includes(undefined)) {
      report('n.a.', 'The preceding successful reads provided no applicable record or link');
      if (!results['buscar-ofertas'] && !results['ofertas-por-tecnologia'] && command === 'ver-oferta' ||
          !results['mis-candidaturas'] && command === 'informacion-del-proceso' || !results['mis-cvs'] && editor) {
        rows.at(-1).status = 'fail';
        rows.at(-1).reason = 'The prerequisite reads failed';
      }
      continue;
    }
    await delay(10000);
    const node = [process.execPath, cli, '--json', '--no-relogin', command, ...args];
    const invocation = process.env.TECNOEMPLEO_COORDINATION_LOCK
      ? ['flock', '-o', '-w', '45', process.env.TECNOEMPLEO_COORDINATION_LOCK, ...node] : node;
    const env = { ...process.env, TECNOEMPLEO_MIN_INTERVAL_MS: '10000' };
    const run = await exec(invocation[0], invocation.slice(1), { env, maxBuffer: 8 * 1024 ** 2, timeout: 120000 })
      .catch(error => error);
    let result;
    try { result = JSON.parse(run.stdout); } catch {}
    if (!result?.ok) {
      const reason = result?.error?.code || 'CLI or coordination lock returned no JSON';
      report('fail', reason, reason === 'drift' ? result.error.details?.field : undefined);
      if (result?.exit_code === 5) halted = command + ' (' + reason + ')';
      if (account && result?.exit_code === 3) sessionUnavailable = command;
      continue;
    }
    results[command] = result.data;
    report('ok', 'Exit 0, response schema passed');
  }
  return { mode: live ? 'live' : 'offline', failures: rows.filter(row => row.status === 'fail').length, rows };
}
