// node test/run.mjs: builds a page for each invented person and checks what must always hold.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
import { PEOPLE } from './histories.mjs';
const script = path.join(import.meta.dirname, '../scripts/wrapped.mjs'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-test-')); let bad = 0;
const check = (ok, what) => { if (!ok) { bad++; console.log('  FAILED:', what); } };
for (const [name, rows] of Object.entries(PEOPLE)) {
  const home = path.join(tmp, name), out = path.join(home, 'out'); fs.mkdirSync(home); fs.writeFileSync(path.join(home, 'history.jsonl'), rows.map(r => JSON.stringify(r)).join('\n'));
  const run = (...a) => spawnSync(process.execPath, [script, '2026', '--out', out, ...a], { env: { ...process.env, CLAUDE_CONFIG_DIR: home }, encoding: 'utf8' });
  const a = run('--funnies'), list = JSON.parse(a.stdout || '[]'); check(a.status === 0, a.stderr);
  const picks = path.join(home, 'picks.json'); fs.writeFileSync(picks, JSON.stringify(list.slice(0, 2).map(f => ({ id: f.id, setup: '<b>Mine</b>' }))));
  const b = run(), p = run('--picks', picks); check(b.status === 0, b.stderr); check(p.status === 0, p.stderr);
  const page = JSON.parse(fs.readFileSync(path.join(out, 'wrapped-2026.json'), 'utf8')).stats;
  check(page.funny.length === Math.min(2, list.length), 'picks reach the page');
  check(list.length > 0, 'everybody gets a joke');
  const html = fs.readFileSync(path.join(out, fs.readdirSync(out).find(f => f.endsWith('.html'))), 'utf8');
  const shown = JSON.stringify([list, page]); for (const leak of ['jane@', 'sk_test', 'divorce', 'Margaret', 'funeral', '/home/', 'shit', 'fuck']) check(!shown.includes(leak), `quoted something private: ${leak}`);
  for (const dir of new Set(rows.map(r => path.basename(r.project)))) if (!page.phrases.concat(page.funny.flatMap(f => f.lines)).some(x => String(x).includes(dir))) check(!html.includes(`"${dir}"`), `project name in the page: ${dir}`);
  if (name === 'card') {
    check(JSON.stringify(page.phrases) === JSON.stringify([['this is ████', 5], ['more soup', 4], ['smaller soup', 3]]), `card phrases: ${JSON.stringify(page.phrases)}`);
    for (const w of [/margaret/i, /acme/i, /salary/i]) check(!w.test(shown) && !w.test(html), `private phrase got through: ${w}`);
    run('--show-projects'); check(fs.readFileSync(path.join(out, 'wrapped-2026.json'), 'utf8').includes('acme-website'), '--show-projects shows them');
  }
  const first = JSON.stringify(list.map(f => f.id)), other = JSON.stringify(JSON.parse(run('--funnies').stdout).map(f => f.id)); if (list.length > 8) check(first !== other, 'two runs give the same draw');
  console.log(name, rows.length, 'prompts,', list.length, 'candidates'); if (process.argv.includes('-v')) for (const f of list.slice(0, 7)) console.log('   ', f.kind, '|', f.setup, '|', f.lines.join(' / '), '|', f.punch);
}
fs.rmSync(tmp, { recursive: true, force: true }); console.log(bad ? `${bad} failed` : 'all held'); process.exit(bad ? 1 : 0);
