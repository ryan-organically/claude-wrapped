#!/usr/bin/env node
// Claude Wrapped. Reads ~/.claude on this machine, writes one HTML file. No network, no dependencies.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findFunnies, autoPick, quotable, nameList, mask } from './funnies.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const CLAUDE = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const HELP = `claude-wrapped [period] [options]

period   year (default) | month | all | 2026 | 2026-11
--out <dir>         where to write (default ./claude-wrapped-out)
--hide "<phrase>"   leave a phrase out of the top five (repeatable)
--show-projects     show project names. Without it they are Project 1, Project 2 ...
--funnies           print a fresh set of funny candidates as JSON, and stop
--picks <file>      use these: [{"id": "...", "setup": "...", "punch": "..."}]
--no-funnies        leave them out
--fast              skip the transcripts, use only what you typed
--json              also print the numbers as JSON`;

function parseArgs(argv) {
  const o = { period: 'year', out: 'claude-wrapped-out', hide: [], showProjects: false, fast: false, json: false, funnies: true, list: false, picks: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => argv[++i] ?? fail(`${a} needs a value`);
    if (a === '--out') o.out = value();
    else if (a === '--hide') o.hide.push(normal(value()));
    else if (a === '--show-projects') o.showProjects = true;
    else if (a === '--fast') o.fast = true;
    else if (a === '--funnies') o.list = true;
    else if (a === '--no-funnies') o.funnies = false;
    else if (a === '--picks') o.picks = value();
    else if (a === '--json') o.json = true;
    else if (a === '--help' || a === '-h') { console.log(HELP); process.exit(0); }
    else if (a.startsWith('-')) fail(`Unknown option ${a}\n\n${HELP}`);
    else o.period = a;
  }
  return o;
}

function fail(msg) { console.error(msg); process.exit(1); }

function periodRange(p) {
  const now = new Date();
  const y = now.getFullYear();
  const year = n => ({ from: +new Date(n, 0, 1), to: +new Date(n + 1, 0, 1), label: String(n), said: n === y ? 'this year' : `in ${n}` });
  const month = (n, m) => ({ from: +new Date(n, m, 1), to: +new Date(n, m + 1, 1), label: `${MONTHS[m].slice(0, 3)} ${n}`, said: `in ${MONTHS[m]}` });
  let m;
  if (p === 'year') return year(y);
  if (p === 'month') return month(y, now.getMonth());
  if (p === 'all') return { from: 0, to: Date.now() + 1, label: 'All', said: 'so far' };
  if (/^\d{4}$/.test(p)) return year(+p);
  if ((m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(p))) return month(+m[1], +m[2] - 1);
  return fail(`I don't know the period "${p}".\n\n${HELP}`);
}

// ---- what you typed -------------------------------------------------------

const PLACEHOLDER = /\[(?:Pasted text|Image|\.\.\.Truncated text)[^\]]*\]/gi;
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu;
const KIND = /(?<!\p{L})(?:please|pls|plz|thanks|thank you|thx|por favor|gracias|s'il (?:te|vous) pla[iî]t|stp|svp|merci|bitte|danke|obrigad[oa]|per favore|grazie|proszę|dziękuję|пожалуйста|спасибо)(?!\p{L})|ください|お願い|ありがとう|请|請|谢谢|謝謝|감사|주세요/giu;
const SWEAR = /(?<!\p{L})(?:\w*fuck\w*|(?:bull|dog|horse)?shit(?:ty|s)?|damn(?:it)?|goddamn|wtf|crap|ass(?:hole)?|bitch\w*|bastard|ffs|mierda|joder|merde|putain|schei(?:ß|ss)e|caralho|porra|cazzo|блин)(?!\p{L})/giu;
// Languages without spaces need a real word splitter.
const DENSE = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}]/u, SPLIT = new Intl.Segmenter(undefined, { granularity: 'word' });
const countWords = s => { if (!DENSE.test(s)) return (s.match(WORD) || []).length; let n = 0; for (const w of SPLIT.segment(s)) if (w.isWordLike) n++; return n; };

function normal(s) {
  return s.toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();
}

// A phrase is shown on a slide, so only short runs of plain words qualify:
// no digits, paths, addresses, or anything long enough to be a key.
function phraseOf(text) {
  if (/[\/\\@:=_\d]/.test(text)) return null;
  const n = normal(text);
  const words = n.split(' ');
  if (!n || words.length > 5 || words.some(w => w.length > 14)) return null;
  return n;
}

function projectName(p) {
  if (!p) return 'unknown';
  if (path.resolve(p) === os.homedir()) return '~';
  const clean = p.replace(/[\/\\]\.(?:claude[\/\\])?worktrees[\/\\].*$/, '').replace(/[\/\\]+$/, '');
  return clean.split(/[\/\\]/).pop() || clean;
}

function readHistory(range) {
  const file = path.join(CLAUDE, 'history.jsonl');
  if (!fs.existsSync(file)) fail(`No prompt history at ${file}. Has Claude Code been used on this machine?`);
  const rows = [];
  let unreadable = 0;
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.replace(/\0/g, '').trim();
    if (!line) continue;
    let o;
    try { o = JSON.parse(line); } catch { unreadable++; continue; }
    const at = Number(o.timestamp);
    if (!(at >= range.from && at < range.to) || typeof o.display !== 'string') continue;
    const text = o.display.trim();
    const cmd = /^\/[a-z][\w:-]*(?=\s|$)/i.exec(text);
    if (cmd) continue;
    if (text.startsWith('!')) continue;
    const typed = text.replace(PLACEHOLDER, ' ').trim();
    rows.push({
      at, text: typed, dir: o.project || '', words: countWords(typed), project: projectName(o.project),
      phrase: phraseOf(typed), kind: (typed.match(KIND) || []).length, swear: (typed.match(SWEAR) || []).length,
    });
  }
  rows.sort((a, b) => a.at - b.at);
  return { rows, unreadable };
}

// ---- what Claude did ------------------------------------------------------

function* walk(dir) {
  let list;
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of list) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.name.endsWith('.jsonl')) yield p;
  }
}

function eachLine(file, fn) {
  const fd = fs.openSync(file, 'r');
  const chunk = Buffer.allocUnsafe(4 << 20);
  let rest = [];
  try {
    for (let n; (n = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0;) {
      let start = 0;
      for (let nl; (nl = chunk.indexOf(10, start)) !== -1 && nl < n; start = nl + 1) {
        const part = chunk.subarray(start, nl);
        if (rest.length) { rest.push(Buffer.from(part)); fn(Buffer.concat(rest)); rest = []; } else fn(part);
      }
      if (start < n) rest.push(Buffer.from(chunk.subarray(start, n)));
    }
    if (rest.length) fn(Buffer.concat(rest));
  } finally { fs.closeSync(fd); }
}

function modelName(id) {
  const m = /^(?:.*\.)?claude-(?:(\d+(?:-\d+)?)-)?([a-z]+)(?:-(\d+(?:-\d{1,2})?))?(?:-\d{8})?(?:\[.*\])?$/.exec(id);
  if (!m) return id;
  return `${m[2][0].toUpperCase()}${m[2].slice(1)} ${(m[3] || m[1] || '').replace('-', '.')}`.trim();
}

function readTranscripts(range) {
  const out = new Map();      // message id -> [tokens, model]; streamed lines repeat the id
  const seenTools = new Set();
  const files = new Set();
  let since = Infinity, helpers = 0;
  const list = [...walk(path.join(CLAUDE, 'projects'))].filter(f => fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs >= range.from);
  const mark = Buffer.from('"assistant"');
  list.forEach((file, i) => {
    if (process.stderr.isTTY && i % 200 === 0) process.stderr.write(`\r  reading transcripts ${i} of ${list.length}`);
    let used = false;
    try {
      eachLine(file, buf => {
        if (!buf.includes(mark)) return;
        let o;
        try { o = JSON.parse(buf.toString('utf8')); } catch { return; }
        if (o.type !== 'assistant' || !o.message) return;
        const at = Date.parse(o.timestamp);
        if (!(at >= range.from && at < range.to)) return;
        const { id, model, usage, content } = o.message;
        if (!model || model === '<synthetic>') return;
        used = true;
        if (at < since) since = at;
        const tokens = usage?.output_tokens || 0;
        const had = out.get(id);
        if (!had || had[0] < tokens) out.set(id, [tokens, model]);
        for (const b of Array.isArray(content) ? content : []) {
          if (b.type !== 'tool_use' || seenTools.has(b.id)) continue;
          seenTools.add(b.id);
          if (/^(?:Edit|Write|MultiEdit|NotebookEdit)$/.test(b.name)) files.add(b.input?.file_path || b.input?.notebook_path);
        }
      });
    } catch { /* a file can vanish while we read */ }
    if (used && /[\/\\]subagents[\/\\]/.test(file)) helpers++;
  });
  if (process.stderr.isTTY) process.stderr.write('\r\x1b[K');
  if (!out.size) return null;
  files.delete(undefined);
  const byModel = new Map();
  let tokens = 0;
  for (const [t, m] of out.values()) { tokens += t; const n = modelName(m); byModel.set(n, (byModel.get(n) || 0) + t); }
  return { since, tokens, helpers, files: files.size, models: top(byModel, 3), toolCalls: seenTools.size };
}

// ---- numbers --------------------------------------------------------------

function top(map, n) { return [...map].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(b[0])).slice(0, n); }
function tally(rows, key) { const m = new Map(); for (const r of rows) { const k = r[key]; if (k != null) m.set(k, (m.get(k) || 0) + 1); } return m; }
function dayKey(at) { const d = new Date(at); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; }

// Days with no prompt, from the first day you typed to the last day of the period.
function restDays(perDay, lastDay) {
  const days = [], weekends = { worked: 0, total: 0 };
  let run = { length: 0, start: 0 }, now = 0;
  for (let d = Math.min(...perDay.keys()); d <= lastDay; d++) {
    const on = perDay.has(d), weekday = new Date(d * 864e5).getUTCDay();
    if (weekday % 6 === 0) { weekends.total++; if (on) weekends.worked++; }
    now = on ? 0 : now + 1;
    if (!on) days.push(d);
    if (now > run.length) run = { length: now, start: d - now + 1 };
  }
  return { days, longest: run, weekends };
}

// Thresholds are house rules, not science. They are listed in the README.
function typeOf({ median, topShare, peak, kind, swear, prompts, projectCount }) {
  const manner = (kind + swear) / prompts < 0.005 ? 'Plain' : kind >= swear ? 'Polite' : 'Blunt';
  const time = peak >= 5 && peak < 10 ? 'Early' : peak >= 10 && peak < 17 ? 'Midday' : peak >= 17 && peak < 22 ? 'Evening' : 'Midnight';
  const noun = median < 12 ? (topShare < 0.4 ? 'Switchboard' : 'Telegraph') : (topShare < 0.4 ? 'Correspondent' : 'Novelist');
  return { words: [manner, time, noun], why: [
    `${kind.toLocaleString('en-US')} pleases and thanks, ${swear.toLocaleString('en-US')} swears`,
    `busiest at ${hourName(peak)}`,
    `${median} word${median === 1 ? '' : 's'} at a time, ${topShare < 0.4 ? `across ${projectCount} projects` : 'mostly on one project'}`,
  ] };
}
function hourName(h) { return h === 0 ? 'midnight' : h === 12 ? 'noon' : h < 12 ? `${h}am` : `${h - 12}pm`; }

function build(opts) {
  const range = periodRange(opts.period);
  const { rows, unreadable } = readHistory(range);
  if (!rows.length) fail(`No prompts found for ${opts.period}.`);
  if (opts.period === 'all') range.from = +new Date(new Date(rows[0].at).getFullYear(), new Date(rows[0].at).getMonth(), 1);

  const firstDay = dayKey(range.from);
  const lastDay = Math.min(dayKey(range.to - 1), dayKey(Date.now()));
  const perDay = new Map(), hours = Array(24).fill(0);
  for (const r of rows) {
    r.day = dayKey(r.at); r.hour = new Date(r.at).getHours();
    perDay.set(r.day, (perDay.get(r.day) || 0) + 1);
    hours[r.hour]++;
  }
  const phraseCounts = tally(rows, 'phrase');
  for (const h of opts.hide) phraseCounts.delete(h);
  // The top five go on the card, so they pass the same gate as the jokes. One private wording drops the phrase.
  const gate = nameList(rows.map(r => r.project)), blocked = new Set();
  for (const r of rows) if (r.phrase && !blocked.has(r.phrase) && !(quotable(r.text, gate) && quotable(r.phrase, gate))) blocked.add(r.phrase);
  for (const p of blocked) phraseCounts.delete(p);
  const phrases = top(phraseCounts, 5).filter(p => p[1] > 1);
  const projects = top(tally(rows, 'project'), 5);
  const sum = k => rows.reduce((a, r) => a + r[k], 0);
  const sorted = rows.map(r => r.words).sort((a, b) => a - b);
  const words = sum('words'), median = sorted[sorted.length >> 1];
  const peak = hours.indexOf(Math.max(...hours));
  const [busyDay, busyCount] = top(perDay, 1)[0];
  const off = restDays(perDay, lastDay);
  const kind = sum('kind'), swear = sum('swear');
  const outDir = path.resolve(opts.out), seenFile = path.join(outDir, '.seen.json');
  let seen = []; try { seen = JSON.parse(fs.readFileSync(seenFile, 'utf8')); } catch { /* first run */ }
  const names = [...new Set(rows.map(r => r.project))];
  if (opts.list) return { list: findFunnies(rows, { projects: names, seen }).map(({ marks, ...f }) => ({ ...f, prompts: marks.length })) };
  let funny = [];
  if (opts.picks) {
    let want; try { want = JSON.parse(fs.readFileSync(opts.picks, 'utf8')); } catch (e) { fail(`Could not read ${opts.picks}: ${e.message}`); }
    // The quoted lines always come from the history. Only the words around them can be rewritten.
    const words = (s, d) => typeof s === 'string' ? s.trim().slice(0, 90) : d;
    funny = findFunnies(rows, { projects: names, ids: want.map(w => w.id) }).map(f => { const w = want.find(x => x.id === f.id); return { ...f, setup: words(w.setup, f.setup), punch: words(w.punch, f.punch) }; });
    if (funny.length < want.length) console.error(`${want.length - funny.length} of the picks were not found and were left out.`);
  } else if (opts.funnies) funny = autoPick(findFunnies(rows, { projects: names, seen }));
  if (funny.length) { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(seenFile, JSON.stringify([...new Set([...seen, ...funny.map(f => f.id)])].slice(-200))); }
  const claude = opts.fast ? null : readTranscripts(range);
  if (claude) {
    claude.typedSince = rows.reduce((a, r) => a + (r.at >= claude.since ? r.words : 0), 0);
    claude.perWord = claude.typedSince ? Math.round(claude.tokens / claude.typedSince) : null;
    claude.sinceDay = dayKey(claude.since);
  }

  const stats = {
    label: range.label, said: range.said, firstDay, lastDay,
    prompts: rows.length, words, median, activeDays: perDay.size, projectCount: tally(rows, 'project').size,
    busyDay, busyCount, off, hours, peak, peakName: hourName(peak), kind, swear,
    phrases: phrases.map(([p, c]) => [mask(p), c]), projects: projects.map(([n, c], i) => [opts.showProjects ? n : `Project ${i + 1}`, c]),
    named: opts.showProjects, type: typeOf({ median, topShare: projects[0][1] / rows.length, peak, kind, swear, prompts: rows.length, projectCount: tally(rows, 'project').size }),
    funny: funny.map(({ setup, lines, times, punch, marks }) => ({ setup, lines, times, punch, marks })), claude, unreadable,
  };

  // One record per prompt: numbers only. Prompt text goes into the page only for the top five and the chosen funnies.
  const n = rows.length, REC = 8, buf = Buffer.alloc(n * REC);
  const pi = new Map(projects.map(([k], i) => [k, i])), fi = new Map(phrases.map(([k], i) => [k, i]));
  rows.forEach((r, i) => {
    const o = i * REC;
    buf.writeUInt16LE(Math.min(r.day - firstDay, 65535), o);
    buf.writeUInt16LE(Math.min(r.words, 65535), o + 2);
    buf[o + 4] = r.hour;
    buf[o + 5] = pi.get(r.project) ?? 255;
    buf[o + 6] = fi.get(r.phrase) ?? 255;
    buf[o + 7] = (r.kind ? 1 : 0) | (r.swear ? 2 : 0) | (claude && r.at >= claude.since ? 4 : 0);
  });
  return { stats, bars: buf.toString('base64') };
}

export function fill(template, data) {
  const read = f => fs.readFileSync(path.join(ROOT, 'assets', f));
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return template
    .replace('/*FONT*/', () => read('schibsted-grotesk.woff2').toString('base64'))
    .replace('/*MARK*/', () => read('mark.png').toString('base64'))
    .replace('/*ENGINE*/', () => read('engine.js').toString())
    .replace('/*DATA*/', () => json);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseArgs(process.argv.slice(2));
  const data = build(opts);
  if (data.list) { console.log(JSON.stringify(data.list, null, 1)); process.exit(0); }
  const dir = path.resolve(opts.out);
  fs.mkdirSync(dir, { recursive: true });
  const slug = data.stats.label.toLowerCase().replace(/\s+/g, '-');
  const page = path.join(dir, `wrapped-${slug}.html`);
  fs.writeFileSync(page, fill(fs.readFileSync(path.join(ROOT, 'assets', 'page.html'), 'utf8'), data));
  fs.writeFileSync(path.join(dir, `wrapped-${slug}.json`), JSON.stringify(data));
  if (opts.json) console.log(JSON.stringify({ ...data.stats, funny: data.stats.funny.map(({ marks, ...f }) => f) }, null, 2));
  console.log(page);
}
