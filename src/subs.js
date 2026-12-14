// Chord substitutions over ii–V–I progressions. Pure functions, no DOM.
import { parseChord, FLATS } from './theory.js';

/** The kinds of substitution: id, short name, and the semitones up for each direction ('up', 'dn', or 'all' of them).
 *  All keep the kind of chord (m7, 7, Δ7…). The tritone has no direction. */
export const SUB_TYPES = [
  ['m3', '3m', { up: [3], dn: [9], all: [3, 6, 9] }],
  ['M3', '3M', { up: [4], dn: [8], all: [4, 8] }],
  ['tri', 'Tritò', null],
  ['st', 'Semitò', { up: [1], dn: [11], all: [1, 11] }],
];
export const SUB_DIRS = [['up', '↑'], ['dn', '↓'], ['all', 'Totes']];
/** Older saved rules (one id per direction) in today's form. */
const OLD = { m3up: ['m3', 'up'], m3dn: ['m3', 'dn'], M3up: ['M3', 'up'], M3dn: ['M3', 'dn'], hup: ['st', 'up'], hdn: ['st', 'dn'] };
export function normRule(r) {
  if (r.t === 'do') return parseChord(r.chord) ? { t: 'do', chord: r.chord, w: whereOf(whereList(r.w || 'ii')) || 'ii' } : null;
  const o = OLD[r.t];
  const t = o ? o[0] : r.t, ty = SUB_TYPES.find(x => x[0] === t);
  if (!ty) return null;
  return { t, dir: ty[2] ? (o ? o[1] : r.dir || 'up') : null, d: r.d, w: !r.w || r.w === 'iivi' ? r.d : whereOf(whereList(r.w)) || r.d };
}
/** Semitones up of a rule's substitutes. */
export function ruleShifts(r) {
  const ty = SUB_TYPES.find(x => x[0] === r.t);
  if (!ty) return [];
  return ty[2] ? ty[2][r.dir || 'up'] || [] : [6];
}
const INTERVALS = ['igual', 'half up', '2M ↑', '3m ↑', '3M ↑', '4a ↑', 'Tritò', '4a ↓', '3M ↓', '3m ↓', '2M ↓', 'half down'];
const DEG_IN_C = { ii: 2, V: 7, I: 0 };
/** A "do mòbil" rule said the relative way: Fm7 under the ii (in C) is "3m ↑" of the ii. */
export function doAsInterval(r) {
  const c = parseChord(r.chord);
  if (!c || r.w === 'all' || whereList(r.w).length !== 1) return null;
  return INTERVALS[(c.root - DEG_IN_C[r.w] + 12) % 12];
}
/** A rule's short name: 3m ↑, 3M totes, Tritò, half up… */
export function ruleName(r) {
  if (r.t === 'do') return doAsInterval(r) || r.chord;
  if (r.t === 'tri') return 'Tritò';
  if (r.t === 'st') return r.dir === 'all' ? 'half up / down' : r.dir === 'dn' ? 'half down' : 'half up';
  const ty = SUB_TYPES.find(x => x[0] === r.t);
  return ty[1] + (r.dir === 'all' ? ' totes' : r.dir === 'dn' ? ' ↓' : ' ↑');
}
export const SUB_DEGREES = ['ii', 'V', 'I'];
/** One to three rules as if someone had picked them by hand: each written under a different chord of the ii–V–I. */
export function randomRules(rand = Math.random) {
  const pick = l => l[Math.floor(rand() * l.length)];
  const n = 1 + Math.floor(rand() * 3), pool = [...SUB_DEGREES], where = [];
  while (where.length < n) where.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return SUB_DEGREES.filter(w => where.includes(w)).map(w => {
    const ty = pick(SUB_TYPES);
    return { t: ty[0], dir: ty[2] ? pick(['up', 'dn', 'all']) : null, d: rand() < 0.65 ? w : pick(SUB_DEGREES), w };
  });
}
/** Where a substitution is written: under the ii, the V or the I of the same ii–V–I, or under all three. */
export const SUB_WHERE = [['ii', 'ii'], ['V', 'V'], ['I', 'I'], ['all', 'Tots']];
/** Where a rule writes its substitute: one degree ('V'), several ('ii+V') or all of them ('all'). */
export const whereList = w => (w === 'all' ? [...SUB_DEGREES] : String(w || '').split('+').filter(d => SUB_DEGREES.includes(d)));
/** A list of degrees as a rule's `w`: in ii–V–I order, 'all' when it is the three. */
export function whereOf(list) {
  const l = SUB_DEGREES.filter(d => list.includes(d));
  return l.length === SUB_DEGREES.length ? 'all' : l.join('+');
}
/** How a rule's `w` is shown: V, ii + V, Tots. */
export const whereName = w => (w === 'all' ? 'Tots' : whereList(w).join(' + '));

const isII = c => c && (c.hdim || (c.minor && !c.maj7 && !c.six && /\d/.test(c.q)));
const isV = c => c && c.dom;
const isI = c => c && !c.dom && !c.hdim && !c.dim && !c.sus4;

/** For each chord label, its role in a ii–V–I ('ii', 'V' or 'I') or null, and the number of its ii–V–I (or -1).
 *  A ii–V without its I still counts. */
export function findRoles(labels) {
  const ch = labels.map(l => parseChord(l));
  const roles = labels.map(() => null), group = labels.map(() => -1);
  // a chord repeated in the next bar (% in the chart) is the same chord: the ii–V–I is looked for over the first of each
  // run, and head[i] says which chord a repeat repeats
  const head = labels.map(() => 0), H = [];
  labels.forEach((l, i) => { if (i && l && l === labels[i - 1]) head[i] = head[i - 1]; else { head[i] = i; H.push(i); } });
  let g = 0;
  for (let k = 0; k + 1 < H.length; k++) {
    const i = H[k], j = H[k + 1], a = ch[i], b = ch[j];
    if (!isII(a) || !isV(b) || b.root !== (a.root + 5) % 12 || roles[i] || roles[j]) continue;
    roles[i] = 'ii'; roles[j] = 'V'; group[i] = group[j] = g;
    const n = H[k + 2], c = ch[n];
    if (n != null && isI(c) && c.root === (b.root + 5) % 12 && !roles[n]) { roles[n] = 'I'; group[n] = g; }
    g++;
  }
  return { roles, group, head, kinds: ch.map(c => (isV(c) ? 'V' : isII(c) ? 'ii' : isI(c) ? 'I' : null)) };
}

/** A chord label moved up a number of semitones, keeping its kind ("G7", 6 → "Db7"), or null without a chord. */
export function substitute(label, shift) {
  const m = /^([A-G][b#]?)([^/]*)/.exec(label || '');
  const c = parseChord(label);
  if (!m || !c) return null;
  return FLATS[(c.root + shift) % 12] + m[2];
}

/** For every chord of a progression, the substitutes the rules allow, and the ii–V–I it belongs to. A rule
 *  {t: type, d: degree, w: where} takes the chord on degree d of each ii–V–I, substitutes it, and writes the result under
 *  the chord on degree w of the same ii–V–I (or under all of them): Tritò of the V under the I puts D♭7 under CΔ7. */
export function subCandidates(labels, rules) {
  const { roles, group } = findRoles(labels);
  const out = labels.map((l, i) => ({ list: [], group: group[i] >= 0 ? group[i] : 1000 + i, role: roles[i] }));
  const groups = new Map();
  group.forEach((g, i) => { if (g >= 0) (groups.get(g) || groups.set(g, {}).get(g))[roles[i]] = i; });
  for (const r of rules) {
    for (const at of groups.values()) {
      if (r.t === 'do') {
        // written in C: moved to this ii–V–I's key (from its I, or from its V or ii when there is no I)
        const c = parseChord(r.chord), m = /^([A-G][b#]?)([^/]*)/.exec(r.chord), ch = k => parseChord(labels[at[k]]);
        const tonic = at.I != null ? ch('I').root : at.V != null ? (ch('V').root + 5) % 12 : (ch('ii').root + 10) % 12;
        const s = FLATS[(c.root + tonic) % 12] + m[2];
        const targets = whereList(r.w).map(k => at[k]);
        for (const i of targets) if (i != null && !out[i].list.includes(s)) out[i].list.push(s);
        continue;
      }
      if (at[r.d] == null) continue;
      const targets = whereList(r.w || r.d).map(k => at[k]);
      for (const sh of ruleShifts(r)) {
        const s = substitute(labels[at[r.d]], sh);
        if (s) for (const i of targets) if (i != null && !out[i].list.includes(s)) out[i].list.push(s);
      }
    }
  }
  return out;
}

/** One substitute per chord: the same one everywhere ('same'), a different one for each ii–V–I ('key'),
 *  or, with a new seed every lap, a different one each lap ('lap'). */
export function pickSubs(cands, vary, seed = 0) {
  const hash = s => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const rootOf = l => (parseChord(l) || {}).root;
  const used = new Map();   // roots already written in each ii–V–I, so it is not A♭ A♭ A♭ when it can be something else
  let prev = null;
  return cands.map(c => {
    if (!c.list.length) { prev = null; return null; }
    const start = hash(`${vary === 'same' ? 0 : c.group}|${c.role}|${seed}`) % c.list.length;
    const u = used.get(c.group) || new Set();
    let pick = c.list[start];
    for (let k = 0; k < c.list.length; k++) {
      const s = c.list[(start + k) % c.list.length], r = rootOf(s);
      if (!u.has(r) && r !== prev) { pick = s; break; }
    }
    u.add(rootOf(pick)); used.set(c.group, u); prev = rootOf(pick);
    return pick;
  });
}
