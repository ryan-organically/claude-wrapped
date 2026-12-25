// Every prompt is one line. A layout says where each line sits; a slide change moves the same lines to the next layout.
const INK = '#1a1a1a', MARK = '#7ec700', PAPER = '#e2e2e2', MUTE = '#5c5c5c';
const FACE = '"Schibsted Grotesk", "Helvetica Neue", Arial, sans-serif';
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const num = n => Math.round(n).toLocaleString('en-US');
const dateOf = day => new Date(day * 864e5);
const dayName = day => `${dateOf(day).getUTCDate()} ${MONTH[dateOf(day).getUTCMonth()]}`;
const hourName = h => h === 0 ? 'midnight' : h === 12 ? 'noon' : h < 12 ? `${h}am` : `${h - 12}pm`;

function decode(b64) {
  const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), v = new DataView(raw.buffer), n = raw.length / 8;
  const D = { n, day: new Uint16Array(n), words: new Uint16Array(n), hour: new Uint8Array(n), project: new Uint8Array(n), phrase: new Uint8Array(n), flag: new Uint8Array(n) };
  for (let i = 0; i < n; i++) {
    const o = i * 8;
    D.day[i] = v.getUint16(o, true); D.words[i] = v.getUint16(o + 2, true);
    D.hour[i] = raw[o + 4]; D.project[i] = raw[o + 5]; D.phrase[i] = raw[o + 6]; D.flag[i] = raw[o + 7];
  }
  return D;
}

function sheet(n) { return { n, x: new Float32Array(n), y: new Float32Array(n), w: new Float32Array(n), h: new Float32Array(n), c: new Uint8Array(n), labels: [], blocks: [] }; }
function group(D, key, k) { const g = Array.from({ length: k }, () => []); for (let i = 0; i < D.n; i++) if (D[key][i] < k) g[D[key][i]].push(i); return g; }
const all = D => Array.from({ length: D.n }, (_, i) => i);

// Fine lines need more ink or they read as grey.
const thick = p => p < 3 ? 0.84 : p < 6 ? 0.72 : 0.62;

// Set prompts as running text into a shape, at the largest size that still fits them all.
function flow(L, D, ids, runsAt, maxPitch) {
  const place = (p, keep) => {
    const u = p * 0.5, gap = u * 1.1, runs = runsAt(p);
    let r = 0, x = runs.length ? runs[0][0] : 0;
    for (const i of ids) {
      while (r < runs.length && runs[r][1] - x < u * 0.9) { r++; if (r < runs.length) x = runs[r][0]; }
      if (r >= runs.length) return false;
      const w = Math.min(Math.max(1, Math.min(40, D.words[i])) * u, runs[r][1] - x);
      if (keep) { L.x[i] = x; L.y[i] = runs[r][2]; L.w[i] = w; L.h[i] = p * thick(p); }
      x += w + gap;
    }
    return true;
  };
  let lo = 0.4, hi = maxPitch;
  if (place(hi, false)) lo = hi;
  else for (let k = 0; k < 13; k++) { const mid = (lo + hi) / 2; if (place(mid, false)) lo = mid; else hi = mid; }
  place(lo, true);
}

function boxRuns(R) { return p => { const out = []; for (let y = R.y; y + p * thick(p) <= R.y + R.h; y += p) out.push([R.x, R.x + R.w, y]); return out; }; }

function glyphRuns(lines, R, sit = 'bottom', gap = 0) {
  const W = Math.max(1, Math.round(R.w)), H = Math.max(1, Math.round(R.h));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const font = s => { g.font = `900 ${s}px ${FACE}`; g.letterSpacing = `${-0.035 * s}px`; };
  font(100);
  const boxes = lines.map(t => g.measureText(t));
  const wide = Math.max(...boxes.map(b => b.actualBoundingBoxRight + b.actualBoundingBoxLeft)) + 2;
  const cap = Math.max(...boxes.map(b => b.actualBoundingBoxAscent)) + 1, low = lines.length > 1 ? 22 : Math.max(...boxes.map(b => b.actualBoundingBoxDescent)) + 2;
  const step = cap + low + 4 + gap, tall = step * (lines.length - 1) + cap + low + gap;
  const s = Math.min(W / wide, H / tall) * 100;
  const drop = sit === 'bottom' ? H - tall * s / 100 : 0;
  font(s);
  lines.forEach((t, k) => {
    g.fillText(t, g.measureText(t).actualBoundingBoxLeft + s / 100, drop + (cap + step * k) * s / 100);
  });
  const px = g.getImageData(0, 0, W, H).data;
  const runsAt = p => {
    const out = [];
    for (let y = 0; y + p * thick(p) <= H; y += p) {
      const row = Math.min(H - 1, Math.round(y + p * 0.31)) * W;
      let start = -1;
      for (let x = 0; x <= W; x++) {
        const on = x < W && px[(row + x) * 4 + 3] > 127;
        if (on && start < 0) start = x;
        if (!on && start >= 0) { if (x - start > p * 0.5) out.push([R.x + start, R.x + x, R.y + y]); start = -1; }
      }
    }
    return out;
  };
  runsAt.under = lines.map((_, k) => R.y + drop + (cap + low + step * k) * s / 100);
  return runsAt;
}

// Same-sized cells growing up from a baseline, so height is an honest count.
function pile(L, D, ids, x, base, w, across, unit) {
  const cw = w / across;
  ids.forEach((i, k) => {
    const full = cw > 5 ? 0.35 + 0.65 * Math.min(1, D.words[i] / 25) : 1;
    L.x[i] = x + (k % across) * cw; L.y[i] = base - (Math.floor(k / across) + 1) * unit;
    L.w[i] = cw * (across > 1 && cw > 2 ? 0.86 : 1) * full; L.h[i] = unit * thick(unit);
  });
}
function pileSize(most, w, H) {
  let across = 1;
  while (H / Math.ceil(most / across) < 1.7 && w / (across + 1) > 1.5) across++;
  return [across, Math.min(14, H / Math.ceil(most / across))];
}

// Ranked rows: a name, its count, and one line per prompt running right.
function ranked(L, D, S, R, groups, items, mark) {
  const n = items.length, rowH = Math.min(R.h / n, R.w * 0.5), size = Math.min(rowH * 0.4, R.w / 13), barH = rowH - size * 1.7;
  const most = Math.max(...groups.map(g => g.length));
  const k = Math.max(2, Math.min(Math.floor(barH / 2), Math.round(Math.sqrt(most * 3.2 * barH / R.w)))), cw = R.w / Math.ceil(most / k), pitch = barH / k;
  items.forEach(([name, count], r) => {
    const y = R.y + r * rowH;
    L.labels.push({ text: name, x: R.x, y: y + size * 0.8, size, weight: 800, max: R.w * 0.76 });
    L.labels.push({ text: num(count), x: R.x + R.w, y: y + size * 0.8, size, weight: 400, align: 'right' });
    groups[r].forEach((i, j) => {
      const full = cw > 6 ? 0.45 + 0.4 * Math.min(1, D.words[i] / 12) : 0.78;
      L.x[i] = R.x + Math.floor(j / k) * cw; L.y[i] = y + size * 1.12 + (j % k) * pitch;
      L.w[i] = cw * full; L.h[i] = pitch * thick(pitch); L.c[i] = r === mark ? 1 : 0;
    });
  });
}

const LAYOUT = {
  glyph(D, S, R, lines, sit) { const L = sheet(D.n); flow(L, D, all(D), glyphRuns(lines, R, sit), 30); return L; },

  // Each word of the type, with the reason for it underneath.
  type(D, S, R) {
    const L = sheet(D.n), fs = labelSize(R) * 1.25, runs = glyphRuns(S.type.words, R, 'bottom', 58);
    flow(L, D, all(D), runs, 30);
    S.type.why.forEach((text, k) => L.labels.push({ text, x: R.x, y: runs.under[k] + fs * 0.75, size: fs, weight: 400, max: R.w }));
    return L;
  },

  page(D, S, R) {
    const L = sheet(D.n); flow(L, D, all(D), boxRuns(R), 30);
    let far = 0; for (let i = 1; i < D.n; i++) if (D.words[i] > D.words[far]) far = i;
    for (let i = 0; i < D.n; i++) if (Math.abs(L.y[i] - L.y[far]) < 0.01) L.c[i] = i === far ? 1 : 0;
    return L;
  },

  days(D, S, R) {
    const L = sheet(D.n), fs = labelSize(R), total = S.lastDay - S.firstDay + 1, bin = R.w / total < 2.2 ? 7 : 1;
    const cols = Math.ceil(total / bin), cw = R.w / cols, H = R.h - fs * 3.6, base = R.y + R.h - fs * 1.8;
    const g = Array.from({ length: cols }, () => []);
    for (let i = 0; i < D.n; i++) g[Math.floor(D.day[i] / bin)].push(i);
    const [across, unit] = pileSize(Math.max(...g.map(a => a.length)), cw * 0.84, H);
    g.forEach((ids, c) => pile(L, D, ids, R.x + c * cw, base, cw * 0.84, across, unit));
    const busy = S.busyDay - S.firstDay;
    for (let i = 0; i < D.n; i++) if (D.day[i] === busy) L.c[i] = 1;
    const at = Math.floor(busy / bin), x = R.x + (at + 0.5) * cw, top = base - Math.ceil(g[at].length / across) * unit;
    L.labels.push({ text: `${dayName(S.busyDay)}, ${num(S.busyCount)}`, x: clamp(x, R.x + fs * 4, R.x + R.w - fs * 4), y: top - fs * 0.7, size: fs, weight: 700, align: 'center' });
    let last = -Infinity;
    for (let d = 0; d < total; d++) {
      const t = dateOf(S.firstDay + d), lx = R.x + d / bin * cw, long = total > 62;
      if (long ? t.getUTCDate() !== 1 : d % 7) continue;
      if (lx - last < fs * 2.3) continue;
      last = lx;
      L.labels.push({ text: long ? MONTH[t.getUTCMonth()].slice(0, 3) : String(t.getUTCDate()), x: lx, y: R.y + R.h - fs * 0.2, size: fs, weight: 400 });
    }
    return L;
  },

  // The whole year again, with only the prompts behind this joke marked.
  moment(D, S, R, marks) {
    const L = LAYOUT.days(D, S, R), on = new Set(marks);
    for (let i = 0; i < D.n; i++) { L.c[i] = on.has(i) ? 1 : 0; if (L.c[i]) { L.w[i] = Math.max(L.w[i], 5); L.h[i] = Math.max(L.h[i], 5); } }
    L.labels = L.labels.slice(1);
    return L;
  },

  hours(D, S, R) {
    const L = sheet(D.n), fs = labelSize(R), g = group(D, 'hour', 24), cw = R.w / 24, H = R.h - fs * 2.2, base = R.y + R.h - fs * 1.8;
    const [across, unit] = pileSize(Math.max(...S.hours), cw * 0.84, H);
    g.forEach((ids, h) => pile(L, D, ids, R.x + h * cw, base, cw * 0.84, across, unit));
    for (const i of g[S.peak]) L.c[i] = 1;
    for (let h = 0; h < 24; h++) {
      const near = Math.abs(h - S.peak) < 3 && h !== S.peak;
      if (h === S.peak || (h % 6 === 0 && !near)) L.labels.push({ text: hourName(h), x: h ? R.x + (h + 0.42) * cw : R.x, y: R.y + R.h - fs * 0.2, size: fs, weight: h === S.peak ? 700 : 400, align: h ? 'center' : 'left' });
    }
    return L;
  },

  phrases(D, S, R) { const L = sheet(D.n); ranked(L, D, S, R, group(D, 'phrase', S.phrases.length), S.phrases, 0); return L; },
  projects(D, S, R) { const L = sheet(D.n); ranked(L, D, S, R, group(D, 'project', S.projects.length), S.projects, 0); return L; },

  manners(D, S, R) {
    const L = sheet(D.n), kind = [], swear = [];
    for (let i = 0; i < D.n; i++) { if (D.flag[i] & 1) kind.push(i); else if (D.flag[i] & 2) swear.push(i); }
    const both = [[kind, ['please and thanks', S.kind]], [swear, ['swearing', S.swear]]].filter(b => b[1][1]);
    ranked(L, D, S, R, both.map(b => b[0]), both.map(b => b[1]), S.kind >= S.swear ? 0 : both.length - 1);
    return L;
  },

  off(D, S, R) {
    const L = sheet(D.n), fs = labelSize(R), a = dateOf(S.firstDay), b = dateOf(S.lastDay);
    const month = t => (t.getUTCFullYear() - a.getUTCFullYear()) * 12 + t.getUTCMonth() - a.getUTCMonth();
    const span = month(b) + 1, left = fs * 2.7, byDay = new Map();
    for (let i = 0; i < D.n; i++) { const d = D.day[i]; if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(i); }
    const weeks = span < 3, offset = weeks ? (a.getUTCDay() + 6) % 7 : 0;
    const rows = weeks ? Math.ceil((S.lastDay - S.firstDay + 1 + offset) / 7) : span, cw = (R.w - left) / (weeks ? 7 : 31), rh = Math.min(R.h / rows, cw * 4);
    const [across, unit] = pileSize(S.busyCount, cw * 0.86, rh * 0.82);
    for (const [d, ids] of byDay) {
      const t = dateOf(S.firstDay + d), r = weeks ? Math.floor((d + offset) / 7) : month(t), c = weeks ? (d + offset) % 7 : t.getUTCDate() - 1;
      pile(L, D, ids, R.x + left + c * cw, R.y + (r + 0.9) * rh, cw * 0.86, across, unit);
    }
    for (const day of S.off.days) {
      const d = day - S.firstDay, t = dateOf(day), r = weeks ? Math.floor((d + offset) / 7) : month(t), c = weeks ? (d + offset) % 7 : t.getUTCDate() - 1;
      L.blocks.push({ x: R.x + left + c * cw, y: R.y + (r + 0.1) * rh, w: cw * 0.86, h: rh * 0.8, c: MARK });
    }
    for (let r = 0; r < rows; r++) {
      const text = weeks ? String(dateOf(S.firstDay + Math.max(0, r * 7 - offset)).getUTCDate()) : MONTH[(a.getUTCMonth() + r) % 12].slice(0, 3);
      L.labels.push({ text, x: R.x, y: R.y + (r + 0.9) * rh, size: Math.min(fs, rh * 0.8), weight: 400 });
    }
    return L;
  },

  ratio(D, S, R) {
    const L = sheet(D.n), side = Math.max(3, Math.sqrt(R.w * R.h / S.claude.perWord)), pad = Math.max(4, side * 0.4), fs = labelSize(R);
    L.blocks.push({ x: R.x, y: R.y, w: R.w, h: R.h, c: MARK });
    const x = R.x + pad * 1.6 + fs * 0.4, y = R.y + R.h - side - pad * 1.6 - fs * 0.4;
    for (let i = 0; i < D.n; i++) if (D.flag[i] & 4) { L.x[i] = x + (i * 0.618 % 1) * side * 0.75; L.y[i] = y + (i * 0.381 % 1) * side * 0.75; L.w[i] = L.h[i] = side * 0.25; }
    L.labels.push({ text: 'You', x: x + side + fs * 0.5, y: y + side / 2 + fs * 0.35, size: fs * 1.15, weight: 800 });
    L.labels.push({ text: 'Claude', x: R.x + R.w - fs, y: R.y + fs * 2, size: fs * 1.15, weight: 800, align: 'right' });
    return L;
  },

  none(D) { return sheet(D.n); },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const labelSize = R => clamp(R.w / (R.h > R.w * 0.7 ? 32 : 50), 13, 34);
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

function drawLabels(g, L, alpha) {
  g.globalAlpha = alpha; g.fillStyle = INK; g.textBaseline = 'alphabetic';
  for (const l of L.labels) {
    g.font = `${l.weight} ${l.size}px ${FACE}`; g.letterSpacing = l.size > 30 ? `${-0.03 * l.size}px` : '0px'; g.textAlign = l.align || 'left';
    let text = l.text;
    if (l.max && g.measureText(text).width > l.max) {
      const s = l.size * Math.max(0.6, l.max / g.measureText(text).width);
      g.font = `${l.weight} ${s}px ${FACE}`;
      while (text.length > 2 && g.measureText(text).width > l.max * 1.01) text = text.replace(/…$/, '').slice(0, -1) + '…';
    }
    g.fillText(text, l.x, l.y);
  }
  g.globalAlpha = 1; g.letterSpacing = '0px'; g.textAlign = 'left';
}

// t runs 0 to 1 between layout A and layout B. Lines leave in the order they were typed.
function draw(g, A, B, t) {
  for (const b of B.blocks) { g.fillStyle = b.c; const e = ease(t); g.fillRect(b.x, b.y + b.h * (1 - e), b.w, b.h * e); }
  if (A !== B) for (const b of A.blocks) { g.fillStyle = b.c; const e = 1 - ease(Math.min(1, t * 2)); g.fillRect(b.x, b.y + b.h * (1 - e), b.w, b.h * e); }
  for (const pass of [0, 1]) {
    g.fillStyle = pass ? MARK : INK;
    for (let i = 0; i < B.n; i++) {
      const e = t >= 1 ? 1 : ease(clamp((t - i / B.n * 0.42) / 0.58, 0, 1));
      if ((e < 0.5 ? A.c[i] : B.c[i]) !== pass) continue;
      const from = A.w[i] > 0, to = B.w[i] > 0;
      if (!from && !to) continue;
      const ax = from ? A.x[i] : B.x[i], ay = from ? A.y[i] : B.y[i], bx = to ? B.x[i] : A.x[i], by = to ? B.y[i] : A.y[i];
      const w = A.w[i] + (B.w[i] - A.w[i]) * e;
      if (w > 0.02) g.fillRect(ax + (bx - ax) * e, ay + (by - ay) * e, w, A.h[i] + (B.h[i] - A.h[i]) * e);
    }
  }
  drawLabels(g, B, clamp((t - 0.6) / 0.4, 0, 1));
}

// The picture people post. No project names on it.
function drawCard(g, D, S, W = 1080, H = 1350) {
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
  const m = 72;
  const L = LAYOUT.glyph(D, S, { x: m, y: m, w: W - m * 2, h: 380 }, [S.label], 'top');
  draw(g, L, L, 1);
  const text = (t, x, y, size, weight, align = 'left') => { g.fillStyle = INK; g.font = `${weight} ${size}px ${FACE}`; g.letterSpacing = `${-0.03 * size}px`; g.textAlign = align; g.fillText(t, x, y); return g.measureText(t).width; };
  let size = 84;
  const name = S.type.words.join(' ');
  g.letterSpacing = '0px'; g.font = `800 ${size}px ${FACE}`; size = Math.min(size, size * (W - m * 2 - 30) / g.measureText(name).width);
  g.font = `800 ${size}px ${FACE}`; g.letterSpacing = `${-0.03 * size}px`;
  g.fillStyle = MARK; g.fillRect(m, 520, g.measureText(name).width + 28, size * 1.18);
  text(name, m + 14, 520 + size * 0.9, size, 800);
  S.phrases.forEach(([p, c], i) => { text(p, m, 740 + i * 66, 50, 800); text(num(c), W - m, 740 + i * 66, 50, 400, 'right'); });
  [`${num(S.prompts)} prompts on ${num(S.activeDays)} days`, `${num(S.words)} words, busiest at ${S.peakName}`, `${num(S.off.days.length)} ${S.off.days.length === 1 ? 'day' : 'days'} off`]
    .forEach((t, i) => text(t, m, 1150 + i * 52, 36, 400));
  g.textAlign = 'left'; g.letterSpacing = '0px';
}
