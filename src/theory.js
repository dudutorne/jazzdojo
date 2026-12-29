// Chord symbols → structured chords. Pure functions, no DOM.

export const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const DEGREES = [1, 3, 5, 7, 9, 11, 13];

export function pcOf(name) {
  let p = PC[name[0]];
  for (const c of name.slice(1)) {
    if (c === 'b' || c === '♭') p--;
    else if (c === '#' || c === '♯') p++;
  }
  return (p + 12) % 12;
}

/** Normalises a quality string (text or iReal style) to iReal-ish tokens: ^ maj, - minor, h half-dim, o dim, + aug. */
export function normalizeQuality(q0) {
  let q = (q0 || '').replace(/♭/g, 'b').replace(/♯/g, '#').replace(/Δ/g, '^').replace(/ø/g, 'h').replace(/°/g, 'o').replace(/\s/g, '');
  q = q.replace(/maj|Maj|MAJ|MA|ma|M(?=\d|$)/g, '^');
  q = q.replace(/^(min|mi|m)/, '-');
  q = q.replace(/^-7b5|^-7\(b5\)/, 'h7');
  q = q.replace(/^dim/, 'o').replace(/^aug/, '+');
  return q;
}

export function analyzeQuality(q0) {
  const q = normalizeQuality(q0);
  const minor = q.startsWith('-');
  const hdim = q.startsWith('h');
  const dim = q.startsWith('o');
  const alt = /alt/.test(q);
  const aug = q.startsWith('+') || /#5|\+5/.test(q);
  const sus4 = /sus(?!2)/.test(q);
  const sus2 = /sus2/.test(q);
  const maj7 = q.includes('^');
  const noAdd = q.replace(/add\d+/g, '');
  const six = /6/.test(noAdd.replace(/b6|#6|13/g, ''));
  const has7 = maj7 || hdim || (dim && /7/.test(q)) || (!six && /7|9|11|13|alt/.test(noAdd));
  const dom = has7 && !maj7 && !minor && !hdim && !dim;

  const iv = { 1: 0 };
  iv[3] = sus4 ? 5 : sus2 ? 2 : (minor || hdim || dim) ? 3 : 4;
  iv[5] = (hdim || dim || /b5/.test(q)) ? 6 : (aug || alt) ? 8 : 7;
  iv[7] = maj7 ? 11 : (dim && /7/.test(q)) ? 9 : six ? 9 : 10;
  iv[9] = /b9/.test(q) ? 1 : /#9/.test(q) ? 3 : alt ? 1 : 2;
  const explicit11 = /#11/.test(q) ? 6 : /11/.test(q) ? 5 : null;
  // 11 on major and dominant chords defaults to ♯11 (lydian / lydian dominant); configurable via `sharp11`.
  const auto11 = explicit11 === null && (maj7 || (dom && !sus4));
  iv[11] = explicit11 ?? (auto11 ? 6 : 5);
  iv[13] = (/b13/.test(q) || alt || hdim) ? 8 : 9;

  // Degrees literally present in the symbol (used by "only written degrees").
  const written = [1, 3, 5];
  if (has7 || six) written.push(7);
  if (/9|11|13|alt|69/.test(q)) written.push(9);
  if (/11/.test(q)) written.push(11);
  if (/13|alt/.test(q)) written.push(13);

  // Rootless comping voicing (pitch-class intervals above the root).
  const tones = [];
  tones.push(sus4 ? 5 : iv[3]);
  if (has7 || six) tones.push(iv[7]);
  if (!dim && !(hdim && !/9/.test(q))) tones.push(iv[9]);
  tones.push(/13/.test(q) || alt ? iv[13] : iv[5]);

  return { q, iv, auto11, written, tones: [...new Set(tones.map(x => x % 12))], minor, dom, maj7, hdim, dim, six, sus4 };
}

/** Parses "Cmaj9", "C^9", "Bb-7", "F#h7", "G7alt/B"... Returns null if there is no recognizable root. */
export function parseChord(label) {
  if (!label) return null;
  const m = /^([A-G])([b#♭♯]?)(.*)$/.exec(String(label).trim());
  if (!m) return null;
  let rest = m[3];
  let bass = null;
  const sl = /\/([A-G][b#♭♯]?)$/.exec(rest);
  if (sl) { bass = pcOf(sl[1]); rest = rest.slice(0, -sl[0].length); }
  rest = rest.replace(/\(.*?\)/g, '');
  if (!/^[0-9^\-+#b♭♯hoaltusdijMmngΔø°/]*$/.test(rest.replace(/\s/g, ''))) return null;
  const root = pcOf(m[1] + m[2]);
  const a = analyzeQuality(rest);
  const flat = m[2] === 'b' || m[2] === '♭' || (m[1] === 'F' && !m[2]) || ((a.minor || a.hdim || a.dim) && ['C', 'G', 'D'].includes(m[1]) && !m[2]);
  return { root, bass, flat, label, rootName: m[1] + (m[2] === '♭' ? 'b' : m[2] === '♯' ? '#' : m[2]), ...a };
}

/* A degree is a number (it follows the chord: 3 is the minor 3rd of a minor chord) or, written with an accidental, a
   string such as 'b3', '#9', 'b13': that one is taken from the major scale of the root, whatever the chord is. */
const MAJ = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11, 8: 0, 9: 2, 10: 4, 11: 5, 12: 7, 13: 9 };
export const degNum = d => (typeof d === 'number' ? d : +String(d).replace(/[^0-9]/g, ''));
export const degAcc = d => (typeof d === 'number' ? 0 : /[b♭]/.test(d) ? -1 : /[#♯]/.test(d) ? 1 : 0);
export const degLabel = d => (typeof d === 'number' ? String(d) : (degAcc(d) < 0 ? '♭' : degAcc(d) > 0 ? '♯' : '') + degNum(d));

/** A plain degree written with the accidental it has on this chord: on D−7 the 3 is ♭3 and the 7 ♭7, on C7 the 7 is ♭7,
 *  on C7♯11 the 11 is ♯11. The 7 of a 6 chord is written 6, the 3 of a sus chord 4 (or 2). */
export function degSpelled(chord, d, opts = {}) {
  if (typeof d !== 'number' || !chord) return degLabel(d);
  if (d === 7 && chord.six) return '6';
  if (d === 3 && chord.sus4) return '4';
  if (d === 3 && chord.iv[3] === 2) return '2';
  let diff = ((degreeInterval(chord, d, opts) - MAJ[d]) % 12 + 12) % 12;
  if (diff > 6) diff -= 12;
  return (diff < 0 ? '♭'.repeat(-diff) : '♯'.repeat(diff)) + d;
}

/** Interval in semitones of a degree for a parsed chord. */
export function degreeInterval(chord, deg, opts = {}) {
  if (typeof deg !== 'number') return (((MAJ[degNum(deg)] ?? 0) + degAcc(deg)) % 12 + 12) % 12;
  if (deg === 11 && chord.auto11 && opts.sharp11 === false) return 5;
  const map = { 2: 9, 4: 11, 6: 13 };
  return chord.iv[map[deg] || deg] ?? 0;
}

/** MIDI notes of an arpeggio (a list of degrees) over a chord: the root in the octave from `lo` up, 3 5 7 above it and
 *  9 11 13 in the next octave, so the line has the shape the digits suggest. */
export function arpMidis(chord, degs, opts = {}, lo = 53) {
  const root = lo + (((chord.root - lo) % 12) + 12) % 12;
  return degs.map(d => root + degreeInterval(chord, d, opts) + (degNum(d) >= 8 ? 12 : 0));
}

/** Spells a chord degree with the right letter: C7's 7 is B♭ (not A♯). Double sharps/flats are simplified (E7♯9's ♯9 → G). */
export function spellDegree(chord, deg, opts = {}) {
  const L = 'CDEFGAB', NAT = [0, 2, 4, 5, 7, 9, 11];
  const li = L.indexOf((chord.rootName || 'C')[0]);
  let steps = (degNum(deg) - 1) % 7;
  const adapt = typeof deg === 'number';
  if (adapt && deg === 7 && chord.six) steps = 5;           // 6 chords: the "7" slot is the 6th
  if (adapt && deg === 3 && chord.sus4) steps = 3;          // sus4: the "3" slot is the 4th
  const letter = (li + steps) % 7;
  const pc = (chord.root + degreeInterval(chord, deg, opts)) % 12;
  let diff = ((pc - NAT[letter]) % 12 + 12) % 12;
  if (diff > 6) diff -= 12;
  if (Math.abs(diff) !== 1 && diff !== 0) return noteName(pc, diff < 0);
  return L[letter] + ({ '-1': '♭', 0: '', 1: '♯' }[diff]);
}

export function noteName(pc, flat) {
  return (flat ? FLATS : SHARPS)[((pc % 12) + 12) % 12].replace('b', '♭').replace('#', '♯');
}

/* Transposing instruments: the chords as a B♭, E♭ or F player reads them (the sound stays at concert pitch).
   Roots are spelled the way they are usually written in a jazz chart: D♭, E♭, F♯, A♭, B♭ (C♯m, F♯m, G♯m for minors). */
const TP_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const TP_MINOR = { 1: 'C#', 8: 'G#' };
export function transposeLabel(label, semis) {
  if (!semis || !label) return label;
  const m = /^([A-G][b#♭♯]?)(.*?)(?:\/([A-G][b#♭♯]?))?$/.exec(String(label));
  if (!m) return label;
  const pc = (pcOf(m[1]) + semis) % 12, q = m[2];
  const minor = /^(-|m(?!a)|min|mi(?=\d|$)|h|o|dim|ø|°)/.test(q);
  const root = (minor && TP_MINOR[pc]) || TP_NAMES[pc];
  return root + q + (m[3] ? '/' + TP_NAMES[(pcOf(m[3]) + semis) % 12] : '');
}

/** Display form: C^9 → CΔ9, D-7 → Dm7, Bh7 → Bø7. */
export function pretty(label) {
  if (!label) return 'N.C.';
  const m = /^([A-G])([b#]?)([^/]*)(\/[A-G][b#]?)?$/.exec(label);
  if (!m) return label;
  let q = m[3].replace(/\(.*?\)/g, '');
  // written-out qualities to lead-sheet symbols: m7b5 → ø7, dim7 → °7, min7 → m7
  q = q.replace(/^(m|min|-)7b5$/, 'h7').replace(/^dim/, 'o').replace(/^min/, 'm').replace(/^mi(?=\d|$)/, 'm');
  q = q.replace(/^maj/, '^').replace(/^-\^/, 'mΔ').replace(/\^/g, 'Δ').replace(/^-/, 'm').replace(/^h/, 'ø').replace(/^o/, '°')
    .replace(/b(\d)/g, '♭$1').replace(/#(\d)/g, '♯$1');
  if (q === 'Δ') q = 'Δ7';
  if (q === 'ø') q = 'ø7';
  const acc = s => s.replace('b', '♭').replace('#', '♯');
  return acc(m[1] + m[2]) + q + (m[4] ? '/' + acc(m[4].slice(1)) : '');
}

/** Lead-sheet parts: root, quality (set smaller and raised) and slash bass. */
export function chordParts(label) {
  if (!label) return { root: 'N.C.', q: '', bass: '' };
  const pr = pretty(label);
  const m = /^([A-G][♭♯]?)([^/]*)(?:\/(.+))?$/.exec(pr);
  return m ? { root: m[1], q: m[2], bass: m[3] || '' } : { root: pr, q: '', bass: '' };
}

/** Splits a display quality (as chordParts gives it) into the chord itself (m, ø, °, Δ, sus and the first number: the 7th,
 *  6th, or the 9/11/13 that stands for it) and the tensions after it (♭9, ♯5, ♯11, add…), which are set smaller. */
export function splitQuality(q) {
  const m = /^(mΔ|m|−|-|ø|°|Δ|\+|sus)?(\d+)?(.*)$/.exec(q || '');
  return { base: (m[1] || '') + (m[2] || ''), ten: m[3] || '' };
}

/** Chord quality families used to organise and filter exercises. */
export function family(chord) {
  if (!chord) return 'altres';
  if (chord.hdim) return 'm7♭5';
  if (chord.dim) return 'disminuït';
  if (chord.sus4) return 'sus';
  if (chord.minor) return 'menor';
  if (chord.dom) return 'dominant';
  if (chord.maj7 || chord.six) return 'major';
  return 'tríada';
}
