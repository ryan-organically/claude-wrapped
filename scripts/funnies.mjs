// Finds the funny parts of anyone's prompt history. Nothing here knows whose history it is.
// Each finder looks for a pattern and returns candidates; a person (or Claude, then a person) picks.

// ---- what may be quoted ---------------------------------------------------

const PRIVATE = /[\w.+-]+@\w|https?:|www\.|[\/\\]\w|[A-Za-z0-9_+-]{18,}|\d{5,}|[=<>{}`$|]|\.(?:com|org|net|io|dev|co|app|ai)\b|\b(?:key|token|password|passwd|pwd|secret|api|login|ssn|iban|invoice|salary)\b/i;
const HEAVY = /\b(?:suicid\w*|kill (?:my|your|him|her|them)sel\w*|funeral|cancer|chemo|hospital|divorc\w*|died|dying|dead|death|depress\w*|anxiety|rape\w*|abus\w*|miscarr\w*|overdos\w*|laid off|fired|lawsuit|lawyer|therap\w*|pregnan\w*|breakup|broke up|sex\w*|porn\w*|nud(?:e|es|ity)|penis|dick|pussy|daddy|retard\w*|nazi\w*|hitler|terroris\w*)\b/i;
// Slurs, in rot13 so the list is not readable at a glance. A prompt holding one is never quoted.
const SLUR = new RegExp(`(?:${'avttre avttn snttbg genaal xvxr fcvp puvax jrgonpx tbbx genaavr qlxr phag cnxv'.split(' ').map(w => w.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97))).join('|')})`, 'i');
const SWEARS = /\b(?:\w*fuck\w*|(?:bull|dog|horse)?shit\w*|goddamn|bitch\w*|bastard|asshole|mierda|puta|joder|merde|putain|scheiße|scheisse|caralho|porra|cazzo)\b/giu;
export const mask = s => s.replace(SWEARS, w => '█'.repeat(Math.min(6, w.length)));

// "call margaret", "ask dave about it": typed in lower case, a name still tends to follow one of these.
const TO_SOMEONE = /\b(?:call|calls|called|email|emailed|text|texted|message|messaged|ask|asked|tell|told|meet|remind|invite|cc|dm|llama a|appelle|ruf)\s+(?!(?:me|it|its|them|us|you|him|her|everyone|someone|claude|the|a|an|this|that|these|those|my|your|our|for|if|when|what|why|how|who|to|again|back|and|or|is|in|on|at|now|first|before|about|size|color|colour|field|box|align\w*)\b)\p{L}/iu;

// Folder names, and the longer words in them: "acme-website" also covers "acme website" and "acme".
const PLAIN = new Set('claude website project server client backend frontend landing portal mobile shared tools scripts design docs tests agent agents studio platform'.split(' '));
const loose = s => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
export const nameList = projects => [...new Set(projects.flatMap(p => { const all = loose(p).trim(); return [all, ...all.split(' ').filter(w => w.length > 3 && !PLAIN.has(w))]; }))].filter(p => p.length > 2 && !PLAIN.has(p));

// The one gate for any prompt text that reaches the page or the card. `projects` comes from nameList().
export function quotable(text, projects) {
  if (!text || text.length > 90 || text.includes('\n') || PRIVATE.test(text) || TO_SOMEONE.test(text) || HEAVY.test(text) || SLUR.test(text)) return false;
  const words = text.split(/\s+/);
  if (words.length > 16) return false;
  if (text !== text.toUpperCase()) {
    // A capital in the middle of a sentence is probably somebody's name.
    for (let i = 1; i < words.length; i++) if (/^\p{Lu}\p{Ll}/u.test(words[i]) && !/^(?:I'|Claude)/.test(words[i]) && !/[.!?…]$/.test(words[i - 1])) return false;
  }
  const low = loose(text);
  return !projects.some(p => low.includes(p.length > 4 ? p : ` ${p} `));
}

// ---- helpers ---------------------------------------------------------------

const fold = s => s.toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}\s'?]/gu, ' ').replace(/\s+/g, ' ').trim();
const COMMON = new Set('the a an to it is in on of and or for with this that i you me my we be do not at as so but if just can from up out all are was have has please now still again again. de la el los y que en un una le les et der die das und ist nicht'.split(' '));
const VERBS = new Set('make remove add fix push run go show put let lets get start use open close change move set give try do send read check create delete write need want'.split(' '));
const content = s => new Set(fold(s).replace(/\?/g, '').split(' ').filter(w => w && !COMMON.has(w) && !VERBS.has(w)));
const overlap = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / Math.max(1, Math.min(a.size, b.size)); };
const clock = at => { const d = new Date(at), h = d.getHours(); return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`; };
const n0 = n => n.toLocaleString('en-US');
const many = (n, w) => `${n0(n)} ${w}${n === 1 ? '' : 's'}`;
const clip = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const MIN = 6e4, HOUR = 36e5, DAY = 864e5;

// ---- finders ---------------------------------------------------------------

const FINDERS = {
  // The same request, put again and again.
  spiral({ rows, ok }) {
    const out = [], open = new Map();
    const close = c => {
      const good = c.items.filter(r => ok(r)), last = c.items.at(-1);
      if (c.items.length < 3 || good.length < 3 || new Set(good.map(r => fold(r.text))).size < 3) return;
      const heat = r => (/!|\?\?/.test(r.text) ? 1 : 0) + (r.text === r.text.toUpperCase() && /\p{Lu}{4}/u.test(r.text) ? 2 : 0) + (/\b(?:still|again|please|no|not|wtf|bro|dude|why|sigue|otra vez|encore|toujours|immer noch|wieder)\b/i.test(r.text) ? 1 : 0) + (r.swear ? 1 : 0);
      const mid = good.slice(1, -1).sort((a, b) => heat(b) - heat(a))[0], lines = [good[0], mid, good.at(-1)];
      const mins = Math.max(1, Math.round((last.at - c.items[0].at) / MIN));
      out.push({ score: clip(.45 + c.items.length * .04 + (heat(mid) + heat(good.at(-1))) * .09), rows: lines, all: c.items, timed: true, setup: [`One request, ${many(mins, 'minute')}`, 'Asking nicely, and then'], punch: [`Attempt ${c.items.length}.`, `That was take ${c.items.length}.`] });
    };
    for (const r of rows) {
      const words = content(r.text); if (!words.size) continue;
      const c = open.get(r.dir);
      if (c && r.at - c.items.at(-1).at < 20 * MIN && overlap(words, c.words) >= .5 && fold(r.text) !== fold(c.items.at(-1).text)) { c.items.push(r); if (c.items.length < 4) for (const w of words) c.words.add(w); }
      else { if (c) close(c); open.set(r.dir, { items: [r], words }); }
    }
    for (const c of open.values()) close(c);
    return out;
  },
  // The identical prompt, several times running.
  again({ rows, ok }) {
    const out = []; let run = [];
    const close = () => { if (run.length > 2 && ok(run[0])) out.push({ score: clip(.45 + run.length * .07), rows: [run[0]], all: run, setup: [`Sent ${run.length} times in a row`], punch: ['Just to be sure.', 'It heard you.'] }); };
    for (const r of rows) { if (run.length && fold(r.text) && fold(r.text) === fold(run[0].text) && r.at - run.at(-1).at < HOUR) run.push(r); else { close(); run = [r]; } }
    close(); return out;
  },
  // "Last one." It was not the last one.
  lastone({ rows, ok }) {
    const said = /(?<!\b(?:the|that|this|your|my|a|at) )\b(?:last (?:one|thing|question|change|fix|tweak)|one (?:more|last) (?:thing|change|tweak)|final (?:tweak|change|one)|that'?s (?:it|all) for (?:today|now|tonight)|good ?night|going to bed|calling it|última cosa|lo último|dernière chose|une dernière|letzte frage|eine letzte|última coisa|ultima cosa)\b/iu;
    return rows.flatMap((r, i) => {
      if (r.words > 9 || !said.test(r.text) || !ok(r)) return [];
      let k = i; while (k + 1 < rows.length && rows[k + 1].at - rows[k].at < 45 * MIN) k++;
      const after = k - i; if (after < 4) return [];
      return [{ score: clip(.55 + after * .012), rows: [r], all: rows.slice(i, k + 1), setup: [`At ${clock(r.at)} you said`], punch: [`${many(after, 'more prompt')} followed.`, `Then you sent ${n0(after)} more.`] }];
    });
  },
  // A word that has been spelled wrong for months.
  typo({ rows }) {
    const count = new Map(), where = new Map();
    for (const r of rows) for (const w of new Set(r.text.toLowerCase().match(/\p{L}+/gu) || [])) { count.set(w, (count.get(w) || 0) + 1); if (!where.has(w)) where.set(w, []); where.get(w).push(r); }
    const out = [];
    for (const [w, n] of count) {
      if (n < 3 || w.length < 4 || w.length > 14 || !/^[a-zà-ÿ]+$/.test(w)) continue;
      const tries = new Set();
      for (let i = 0; i < w.length - 1; i++) if (w[i] !== w[i + 1]) tries.add(w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2));
      if (w.length > 5) for (let i = 1; i < w.length - 1; i++) { if (w[i] === w[i - 1]) tries.add(w.slice(0, i) + w.slice(i + 1)); tries.add(w.slice(0, i) + w[i] + w.slice(i)); }
      let best = null; for (const t of tries) if ((count.get(t) || 0) >= Math.max(12, n * 8) && (!best || count.get(t) > count.get(best))) best = t;
      if (!best || PRIVATE.test(w) || HEAVY.test(w + ' ' + best) || SLUR.test(w)) continue;
      out.push({ score: clip(.4 + n * .02, 0, .85), quote: [w], all: where.get(w), setup: [`Spelled this way ${n0(n)} times`], punch: [`The word is ${best}.`], check: `Drop this if "${w}" is a real word or a name.` });
    }
    return out;
  },
  night({ rows, ok }) {
    return rows.filter(r => r.hour >= 1 && r.hour < 5 && r.words >= 2 && ok(r)).map(r => ({ score: clip(.35 + (r.hour === 3 || r.hour === 4 ? .2 : .05) + r.odd * .35), rows: [r], setup: [`At ${clock(r.at)} you typed`], punch: ['It could not wait.', 'Everyone else was asleep.'] }));
  },
  // A very long prompt, and the very short one that came next.
  longshort({ rows, ok }) {
    return rows.flatMap((r, i) => { const b = rows[i + 1]; return b && r.words >= 60 && b.words > 0 && b.words <= 4 && b.at - r.at < HOUR && ok(b) ? [{ score: clip(.35 + r.words / 700 + (b.words === 1 ? .1 : 0)), rows: [b], all: [r, b], setup: [`You wrote ${n0(r.words)} words. Then:`], punch: ['Summed it up.', ''] }] : []; });
  },
  opposites({ whole }) {
    const pairs = [['bigger', 'smaller'], ['more', 'less'], ['darker', 'lighter'], ['faster', 'slower'], ['longer', 'shorter'], ['undo', 'redo'], ['up', 'down'], ['left', 'right'], ['start', 'stop'], ['higher', 'lower'], ['más', 'menos'], ['plus', 'moins'], ['größer', 'kleiner'], ['mais', 'menos']];
    return pairs.flatMap(([a, b]) => { const x = whole.get(a) || [], y = whole.get(b) || []; if (x.length < 2 || y.length < 2) return []; const d = x.length - y.length; return [{ score: clip(.5 + Math.min(x.length, y.length) * .03 + (Math.abs(d) < 3 ? .15 : 0)), quote: [`${a}, ${many(x.length, 'time')}`, `${b}, ${many(y.length, 'time')}`], all: [...x, ...y], setup: ['Making up your mind'], punch: [d ? `So, ${Math.abs(d)} ${d > 0 ? a : b}.` : 'Back where you started.'] }]; });
  },
  yeses({ whole }) {
    const list = [...whole].filter(([k]) => /^(?:y+|y+e+s*|ye+a+h*|y+a+h*|yep+|yup+|sure(?: thing)?|ok+|okay|kk?|fine|yes (?:please|do it|go ahead|sir)|go ahead|do it|sí|si|vale|dale|claro|oui|ouais|d'accord|ja|jawohl|klar|sim|はい|うん|да|ага)$/iu.test(k)).sort((a, b) => b[1].length - a[1].length);
    return list.length < 4 ? [] : [{ score: clip(.4 + list.length * .03), quote: list.slice(0, 6).map(([k, v]) => `${k}, ${n0(v.length)}`), all: list.flatMap(x => x[1]), setup: [`${list.length} ways you said yes`], punch: ['All of them worked.', 'Claude got the idea.'] }];
  },
  once({ rows, whole, ok }) {
    return rows.filter(r => r.words >= 2 && r.words <= 12 && r.odd > .45 && whole.get(fold(r.text))?.length === 1 && ok(r)).sort((a, b) => b.odd - a.odd).slice(0, 40).map(r => ({ score: clip(.25 + r.odd * .55), rows: [r], setup: ['Typed once, never explained', 'No context on file', 'A real thing you typed'], punch: [''] }));
  },
  caps({ rows, ok }) {
    const loud = rows.filter(r => r.words > 1 && r.text === r.text.toUpperCase() && /\p{Lu}{3}/u.test(r.text)), show = loud.filter(ok).sort((a, b) => b.odd - a.odd);
    return loud.length > 1 && show.length ? show.slice(0, 4).map(r => ({ score: clip(.45 + r.odd * .3), rows: [r], all: loud, setup: [`${n0(loud.length)} prompts, all capitals`], punch: ['Message received.', 'It has no ears.'] })) : [];
  },
  hello({ rows, ok }) { return count(rows, ok, /^(?:hi+|hey+|hello+|yo|good (?:morning|evening|afternoon)|hola|buenas|bonjour|salut|hallo|moin|olá|oi|ciao|こんにちは|おはよう|привет|你好)\b|^(?:こんにちは|おはよう|привет|你好)/iu, 4, n => [`You said hello ${n0(n)} times`], ['It never said it first.']); },
  sorry({ rows, ok }) { return count(rows, ok, /\b(?:sorry|my bad|apologies|perdón|lo siento|désolée?|pardon|entschuldigung|desculpa|scusa)\b/iu, 2, n => [`You apologised ${n0(n)} times`], ['It has let it go.', 'All is forgiven.']); },
  praise({ rows, ok }) { return count(rows, ok, /\b(?:good (?:job|work|bot|boy|girl)|well done|nice (?:work|job|one)|love (?:it|this|you)|you(?:'| a)?re (?:the best|amazing|great)|perfect|genius|buen trabajo|perfecto|parfait|génial|super gemacht|perfekt)\b/iu, 2, n => [`You praised it ${n0(n)} times`], ['It will never forget this. It has already forgotten.']); },
  waiting({ rows, ok }) { return count(rows, ok, /^(?:is it (?:done|ready|working|finished|still going)|are you (?:done|there|stuck|ok|still)|still (?:going|running|there)|you there|done yet|hello\?|ya está|c'est bon|fertig)/iu, 2, n => [`Checking on it, ${n0(n)} times`], ['Are we there yet?']); },
  still({ rows, ok }) { return count(rows.filter(r => r.words < 9), ok, /\b(?:still (?:not|broken|wrong|the same|doesn'?t|isn'?t|nothing|no)|sigue sin|toujours pas|immer noch nicht|ainda não|ancora non)\b/iu, 3, n => [`Still not right, ${n0(n)} times`], ['Still.', 'Hope never left.']); },
  marks({ whole }) { const q = [...whole].filter(([k]) => /^\?+$/.test(k)).flatMap(x => x[1]); return q.length < 2 ? [] : [{ score: clip(.5 + q.length * .03), quote: ['?'], all: q, setup: [`The whole prompt, ${n0(q.length)} times`], punch: ['Fair question.'] }]; },
  // Gone for days. First words back.
  comeback({ rows, ok }) {
    return rows.flatMap((r, i) => { const gap = i ? Math.floor((r.at - rows[i - 1].at) / DAY) : 0; return gap >= 4 && ok(r) ? [{ score: clip(.35 + gap * .02 + (r.words < 5 ? .15 : 0)), rows: [r], all: [rows[i - 1], r], setup: [`${gap} days of silence. Then:`], punch: ['As if nothing happened.', ''] }] : []; });
  },
  burst({ rows }) {
    let best = [], a = 0; for (let b = 0; b < rows.length; b++) { while (rows[b].at - rows[a].at > MIN) a++; if (b - a + 1 > best.length) best = rows.slice(a, b + 1); }
    return best.length < 5 ? [] : [{ score: clip(.3 + best.length * .04), quote: [`${best.length} prompts`, 'in 60 seconds'], all: best, setup: [`Your fastest minute, ${clock(best[0].at)}`], punch: ['Breathe.', 'It was still on the first one.'] }];
  },
  // One prompt doing most of the work.
  habit({ rows, whole, ok }) {
    const [k, v] = [...whole].sort((a, b) => b[1].length - a[1].length)[0] || []; if (!k || rows.length < 20 || v.length < rows.length * .08 || !ok(v[0])) return [];
    const pct = Math.round(v.length / rows.length * 100);
    return [{ score: clip(.5 + pct / 100), rows: [v[0]], all: v, setup: [`${pct}% of everything you typed`], punch: ['If it works, it works.', 'You two have an understanding.'] }];
  },
  // Everyone has a first prompt, so even a short history gets a joke.
  first({ rows, ok }) { const r = rows.find(x => x.words && ok(x)); if (r && rows.length === 1) return [{ score: .5, rows: [r], setup: ['Everything you typed'], punch: ['No notes.', 'A strong start.'] }];
    return r && rows.length > 1 ? [{ score: .3 + r.odd * .15, rows: [r], setup: [rows[0] === r ? 'It all began with' : 'Early on, you typed'], punch: [`${many(rows.length - 1, 'more prompt')} since.`.replace('prompts since', 'prompts so far'), 'And here we are.'] }] : []; },
  latest({ rows, ok }) { const r = rows.findLast(x => x.words && ok(x)); return r && rows.length > 2 ? [{ score: .25 + r.odd * .15, rows: [r], setup: ['And most recently'], punch: ['The work continues.', 'Growth.'] }] : []; },
};

function count(rows, ok, re, least, setup, punch) {
  const hit = rows.filter(r => r.words && re.test(r.text)), show = hit.filter(ok).sort((a, b) => b.odd - a.odd);
  return hit.length < least || !show.length ? [] : show.slice(0, 3).map(r => ({ score: clip(.4 + Math.log10(hit.length) * .15 + r.odd * .2), rows: [r], all: hit, setup: setup(hit.length), punch }));
}

// How strange a prompt is for this person: rare words, plus signs that they were having a moment.
function oddness(rows) {
  const df = new Map();
  for (const r of rows) for (const w of new Set(fold(r.text).split(' '))) df.set(w, (df.get(w) || 0) + 1);
  const top = Math.log(rows.length + 1) || 1;
  const WORK = /\b(?:fix|push|commit|merge|branch|deploy|server|file|build|error|test|lint|component|function|import|config|repo|css|html|json|api|sql|endpoint|button|nav|header|footer|section|page|md|docs?|migrat\w*|refactor|update|add|run)\b/i;
  const FUN = /\b(?:lol|lmao|haha+|jaja+|mdr|kkk+|bro|dude|bruh|weird|cursed|haunted|goblin|wizard|horse|goat|cow|duck|cat|dog|frog|bear|fish|pizza|banana|cheese|potato|ghost|dragon|pirate|moon|fire|explode\w*|scream\w*|upside|melting|floating|screaming|naked|ugly|sad|angry|scared|why is|why are|what the)\b/i;
  for (const r of rows) {
    const w = fold(r.text).split(' ').filter(x => x && !COMMON.has(x)), rare = w.length ? w.reduce((a, x) => a + 1 - Math.log(df.get(x) || 1) / top, 0) / w.length : 0;
    r.odd = clip(rare * .55 + (FUN.test(r.text) ? .35 : 0) + (/[!?]{2,}/.test(r.text) ? .08 : 0) + (r.words > 2 && r.words < 9 ? .08 : 0) - (WORK.test(r.text) ? .22 : 0));
  }
}

// ---- choosing --------------------------------------------------------------

function random(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function findFunnies(rows, { projects = [], seed = Date.now(), seen = [], limit = 24, ids = null } = {}) {
  if (!rows.length) return [];
  const names = nameList(projects), rand = random(seed), pick = a => a[Math.floor(rand() * a.length)];
  oddness(rows);
  const whole = new Map(); for (const r of rows) { const k = /^\?+$/.test(r.text) ? r.text : fold(r.text); if (k) { if (!whole.has(k)) whole.set(k, []); whole.get(k).push(r); } }
  const memo = new Map(), ok = r => { if (!memo.has(r)) memo.set(r, quotable(r.text, names)); return memo.get(r); };
  const index = new Map(rows.map((r, i) => [r, i])), old = new Set(seen), found = [];
  for (const [kind, find] of Object.entries(FINDERS)) for (const c of find({ rows, whole, ok })) {
    const lines = (c.quote || c.rows.map(r => r.text)).map(mask), marks = (c.all || c.rows).map(r => index.get(r));
    const id = `${kind}-${marks[0]}`;
    found.push({ id, kind, score: +c.score.toFixed(3), setup: pick(c.setup), lines, times: c.timed ? c.rows.map(r => clock(r.at)) : undefined, punch: pick(c.punch), check: c.check, marks: marks.slice(0, 400), again: old.has(id) });
  }
  if (ids) return ids.map(id => found.find(f => f.id === id)).filter(Boolean);
  // Weighted draw: good ones come up more, no pattern crowds the list, and what was shown last time waits its turn.
  const used = new Map(), text = new Set(), out = [];
  const pool = found.map(f => ({ f, w: f.score ** 3 * (f.again ? .03 : 1) }));
  while (out.length < limit && pool.length) {
    const live = pool.map(p => p.w / 4 ** (used.get(p.f.kind) || 0)), sum = live.reduce((a, b) => a + b, 0);
    let x = rand() * sum, i = 0; while (i < pool.length - 1 && (x -= live[i]) > 0) i++;
    const { f } = pool.splice(i, 1)[0], key = f.lines.join('|').toLowerCase();
    if (text.has(key) || (used.get(f.kind) || 0) >= ({ once: 4, spiral: 3 }[f.kind] || 2)) continue;
    text.add(key); used.set(f.kind, (used.get(f.kind) || 0) + 1); delete f.again; out.push(f);
  }
  return out;
}

// Without Claude choosing: the best few of this draw, one of each pattern.
export function autoPick(list, n = 4) {
  const kinds = new Set(), out = [];
  for (const f of [...list].sort((a, b) => b.score - a.score)) { if (f.check || kinds.has(f.kind)) continue; kinds.add(f.kind); out.push(f); if (out.length === n) break; }
  return out;
}
