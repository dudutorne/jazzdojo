// JazzDojo app: state, persistence, scheduling loop and UI wiring.
import { parseChord, pretty, chordParts, transposeLabel, splitQuality, spellDegree, arpMidis, family, FLATS, DEGREES, degLabel, degSpelled } from './theory.js';
import { parseIReal, parseIRealPart, parseTextChords, eventsToText, generateCycle, cycleRoots, QUALS, CYCLES } from './ireal.js';
import { ArpEngine } from './arps.js';
import { Sequencer, layout } from './sequencer.js';
import { Groove, swingRatio } from './groove.js';
import { METERS, GROUPINGS, groupsOf, meterGrid, groupLabel } from './meter.js';
import { AudioEngine } from './audio.js';
import { getLang, setLang, startI18n, LANGS, LANG_NAMES } from './i18n.js';
import { Soloist } from './solo.js';
import { LOG_KEY, normLog, addTime, streak, lastDays, total, topExercises, calendar, mergeLogs, dayKey } from './log.js';
import { SUB_TYPES, SUB_DIRS, SUB_DEGREES, SUB_WHERE, normRule, ruleShifts, ruleName, doAsInterval, findRoles, substitute, subCandidates, pickSubs, randomRules, whereList, whereOf, whereName } from './subs.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------------- storage ---------------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
};
const BELTS = [['blanc', '#EDEBE4', 'Blanc'], ['groc', '#E9C33B', 'Groc'], ['taronja', '#E8873A', 'Taronja'], ['verd', '#4E9A5A', 'Verd'],
  ['blau', '#3F78C0', 'Blau'], ['marro', '#7A5233', 'Marró'], ['negre', '#0E0D0B', 'Negre']];
const DEF = {
  degrees: [1, 3, 5, 7, 9], len: 5, source: 'random', order: 'shuffle',
  sets: [{ id: 'set1', name: 'Bàsics', text: '13579, 53971, 97531, 35791, 1357, 7531' }], setId: 'set1',
  change: 'chord', every: { beats: 2, bars: 2 }, syncChord: true, laps: 'new',
  leadBeats: 2, harmonyPop: 'piano', countBars: 1, complexity: 0.5, harmony: 'piano', theme: 'system', vol: { bass: 0.35, drums: 0.7, comp: 0.6, arp: 0.65, master: 0.85 },
  listen: true, arpDur: 0.5, bigDig: true, bigAll: false, bigZoom: 1.3225,
  songId: null, songPrefs: {},
  // substi mode: its own exercise and the substitutions that are on ({t: type, d: degree of the ii–V–I})
  mode: 'digi', subSongId: 'sub1', subRules: [{ t: 'tri', dir: null, d: 'V', w: 'V' }], subVary: 'same', subEvery: 1, subAhead: true, subKind: 'rel', subSets: [], subSetName: '',
};
const S = Object.assign({}, DEF, store.get('jd.settings', {}));
const capFirst = t => t.charAt(0).toUpperCase() + t.slice(1);
S.subSets = (S.subSets || []).map(x => ({ ...x, name: capFirst(x.name) })); if (S.subSetName) S.subSetName = capFirst(S.subSetName);
S.mode = 'digi';   // the app always opens in Digitacions (substi is one tap away, and a shared set link opens it)
/* Visit counts (GoatCounter: no cookies, nothing personal), only on the published site. track() counts an event:
   what was done, never who did it. */
const STATS = location.hostname === 'dudutorne.github.io';
if (STATS) {
  const gc = document.createElement('script');
  gc.async = true; gc.src = 'https://gc.zgo.at/count.js'; gc.dataset.goatcounter = 'https://jazzdojo.goatcounter.com/count';
  document.head.append(gc);
}
const tracked = new Set();
function track(name, once = true) {
  if (!STATS || (once && tracked.has(name))) return;
  tracked.add(name);
  const go = () => { try { window.goatcounter.count({ path: name, title: name, event: true }); } catch (e) { /* ignore */ } };
  if (window.goatcounter && window.goatcounter.count) go(); else setTimeout(() => window.goatcounter && window.goatcounter.count && go(), 3000);
}
S.vol = Object.assign({}, DEF.vol, S.vol || {});
S.every = Object.assign({}, DEF.every, S.every || {});
if (!S.sets || !S.sets.length) S.sets = DEF.sets;
// settings from older versions: no more "seconds" mode or reveal modes, quieter bass by default
if ((S.v || 0) < 3) {
  if (S.change === 'seconds' || S.change === 'beats') S.change = 'chord';
  if (S.vol.bass === 0.8) S.vol.bass = 0.6;
  S.leadBeats = 1;
  delete S.lead; delete S.sharp11;
  delete S.onlyWritten;
  S.v = 3;
}
// v6: the bass is quieter by default
if ((S.v || 0) >= 3 && S.v < 6 && S.vol.bass === 0.6) S.vol.bass = 0.5;
// v4: new defaults — the next arpeggio shows 2 beats early, a 1-bar count-in
if (S.v < 4) { S.leadBeats = 2; S.countBars = 1; S.v = 4; }
if (S.change !== 'chord' && S.change !== 'bars') S.change = 'chord'; // "every N beats" was removed
if (S.countBars === undefined) { S.countBars = S.countIn === false ? 0 : 1; delete S.countIn; } // count-in: 0, 1 or 2 bars
const saveS = () => store.set('jd.settings', S);

const uid = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// The exercise that opens by default: Ariel Pierdomenico's chart of all the 9 and ♭9 chords around the cycle of fourths
const DEFAULT_IREAL = 'irealb://Acordes%209%20Y%20b9%201=Pierdomenico%20Ariel==Tango=C==1r34LbKcu7L9%5EBZ4C%5E9LZL9%5EbDZL9%5EbAZL%5E9bEZL9%5EbBZL9%5EFZGb%5E9L5TA%2A%5BL9bDZZA%5E9LL9bEZL9bBZL9FZ9LCB%2A%5B%209%5EGZL9%5EDZZAb9LL9%5EEZbEZL9ZB9LZL9b7FZL9b7CC%2A%5B%20%5D9GZL9DZL9AZL9EZBb7bL9bGZZL9b7Ab7b97AZL9b7EZL9b7BLZ9b7bGZL9b7bDZLb9LZDZL9b7%2DBZL9%5B%2ADC%2D9%2DbDZL9%2DbAZL9%2DEbZL9%2DbBZL9%2DFZL9LZGb%2D%209b7GDZLhb9LZA%2DEZLhbBZLhFZLhC%2AA%7B%5D%209%2DGZL9%2DDZL9bhLZA%2DEZL95%237bBbhLZBFZL5%237CB%2A%7B%7D%20hGLZhDZLhAZLhEZL%2Ch7%235LZGZLhb7DZL5%235LZA5%237EZL5%237BZL5%23b7GZL5%237bDZL5%237bLZA7%237bEZL%5E%2DbDZ7%235%20%7DAZL9%5E%2DbEZL9%5E%2DbZBL9%5E%2DFZL9%5E%2DCC%2A%5Bb%2D%5E9LGZL5%239LZGb%2D%5E9LZB%2D%5E9LZE%2D%5E9LZA%2D%5E9LZD%2D%5E9LZG%2D%5E9%20%5D%20=Latin%2DBrazil%3A%20Bossa%20Electric=60=1';
function defaultExercise() {
  const s = parseIReal(DEFAULT_IREAL)[0];
  // the half-diminished and the 7♯5 chords go round the cycle twice: the first time with the 9, the second time with the ♭9
  const seen = new Set();
  for (const e of s.events) {
    const m = /^([A-G][b#]?)(h|7#5)$/.exec(e.label || '');
    if (!m) continue;
    if (seen.has(e.label)) e.label += 'b9'; else seen.add(e.label);
  }
  return { ...s, id: 'demo0', title: 'Cicle de quartes · tots els acords de 9 i ♭9', style: 'swing', level: 'blanc', goals: ['cicle de quartes', 'extensions'], key: 'totes' };
}
// the exercises of substi mode: ii–V–I in the 12 keys (major, minor) and ii–V–I by tones
const SUBSTI_IREAL = [
  ['sub1', 'irealb://II%2DV%2DI%20in%2012%20Major%20Keys=Exercise==Medium%20Swing=C==1r34LbKcu7cKQyX%2D7XyQyX7C%7CQyX7%2DGZL%20clKQyX7%5EC%7CQyX7G%7CQ%7CF%5E7D44T%5BX7%5EbEC%2D7XybB%7CQyX7%2DFZL%20lcQKyX7%5EbB%7CQyX7F%7CQ7XyQ%7C%7CZL%20lQyX7b%20LZBb7%2DbEZL%20lcKQyX7b%5EA%7CQyX7bE%7CQyX7%2DXyQ%7CAlcKQyQyX7%2DXyQKclcKQyX7%5EbG%7CQyXb7D%7CQyX7%2DbA%7CZL%20l%20LZC%237%5EbD%7CX7%2DBZyQ%7CB%5EQyX7%5EE%7CQyX7B%7CQXy7%2D%23FZL%20lcKQyX7Kcl%20LX7%23F%7CX7%2DAZXyQ%7CAQyX7%5ED%7CQyX7A%7CQXy7%2DEZL%20lcKQyX7%5EKcl%20L7E%7CQyyQ%7CD7XyQ%7CG%5E7XyQKcl%20%20Z%20==65=2'],
  ['sub2', 'irealb://II%2DV%2DI%20in%2012%20Minor%20Keys=Exercise==Medium%20Swing=C%2D==1r34LbKcu7%7CQyX9%2D7b5XyX5b7%2DGZL%20lcKQXy6%2DC%7CQyX9b7G%7CQyQ%7CC7bD44T%5ByX5b7QKcl%20lcKQyX6%2DbB%7CQyXb97F%7CQyX5b7%2DC%7CZL%20LZF%2DyX6%2DFQyX6%2Db9XyQX9b7bE%7CQyX5b7%2DBbZL%20lcKQyX6%2DbE%7CyQ%7CAb7bB%7CQC%7CQyXZD%23%2D7G%7CZL%20lcKQyX6%2D%23%7CCQyX9b7%23G%7CQyX5b%23%2D7b5L%20lcK%20lcKQyQ%7CF%23%7CQyX9b7%23F%7CQyX57b%2D%23CZL%20lcKQyX6%2DB%2D6XyX9b7%23A%7CQyX7b5XyQyX5b7%2DBZL%20lcKyQX6%2DE%7CQyX9b7B%7CQ%7CE7b9%2D%23FZLD%7CQyXKcl%20LZL%20lcKQyX6%2DD%7CQXy9b7A%7CQyX5b7%2DEZA%2D7b5QyX6%2D7b9XyQ%7CG%2D6XyQKcl%20%20Z%20==0=0'],
  ['sub3', 'irealb://II%2DV%2DI%20Per%20tons=Aaron==Medium%20Swing=C==1r34LbKcu7QyX7%5E%2D7XyQX7F%7CQyX7%2DC%7B%7DQyxX%7CQyX7%5EC%7CQyX7G%7CyQ%7CBbD44T%7BQyX7%23%7D%7BBb%2D7%2D%23G%7B%7DQyXx%7CQyX%5E7bA%7CQyX7bE%7CQyX7XyQ%7CCQyXx%7CA%7CQyXXyQ%7CxQyXx%7CQyX7%5EE%7CQy7XB%7CQyX7%2D%23F%7B%7DQyX%7D%7BE%2D77%5E%23F%7C%2D%23C%7B%7DD%5E7XyQyX7%5EbD%7CQyX7bAQ%7CyX7%2DbE%7B%7DQyXx%7CQ%7CxXyQ%7CQyX7%7DQyXxF%237Xy%5EA%7CQyX7E%7CQyX7%2D%7BB%7DQyXx%7CQyX7%5EB%7CQ7XyQ%7C%7CQyX7yXx%7CQyQ%7CD7%7CQyX7C%7CQyX7%2DG%7BQ%7DyXx%7CQyX7%5EG%7CQyXF%5E7XyX7%2DA%7BQ%7D%7BF%2D7XyQ%7CBb7XyQ%7CEb%5E7XyQ%7CxXyQ%7D%20=Jazz%2DMedium%20Swing=100=4'],
];
/** Chords held for several whole bars become one chord per bar (drawn as %), so each bar can be picked on its own. */
function barByBar(events) {
  return events.flatMap(e => (Number.isInteger(e.bars) && e.bars > 1 ? Array.from({ length: e.bars }, () => ({ ...e, bars: 1 })) : [e]));
}
function substiExercises() {
  return SUBSTI_IREAL.map(([id, url]) => { const s = parseIReal(url)[0]; return { ...s, events: barByBar(s.events), id, mode: 'substi', bpm: 120, style: 'swing', level: 'blanc', goals: ['ii-V-I', 'substitucions'], key: 'totes' }; });
}
function seedLibrary() {
  const a = generateCycle(['^9', '9', '-9'], 5, 0, 1);
  const b = generateCycle(['-7', '7', '^7'], 5, 0, 2);
  const c = generateCycle(['h7', '7alt', '-^7'], 5, 0, 2);
  return [
    defaultExercise(),
    { ...a, id: 'demo1', title: 'Cicle de quartes · Δ9, 9, m9', level: 'blanc', goals: ['cicle de quartes', 'extensions'], key: 'totes' },
    { ...b, id: 'demo2', title: 'Cicle de quartes · m7, 7, Δ7 (2 compassos)', level: 'groc', goals: ['cicle de quartes'], key: 'totes' },
    { ...c, id: 'demo3', title: 'Menor: ø7, 7alt, mΔ7', level: 'blau', goals: ['dominants alterats', 'menor'], key: 'totes' },
  ];
}
let library = store.get('jd.library', null);
if (!Array.isArray(library) || !library.length) library = seedLibrary();
// v5: the 9 / ♭9 cycle chart becomes the first exercise and opens by default, also for existing libraries
if (S.v < 5) {
  if (!library.some(x => x.id === 'demo0')) library.unshift(defaultExercise());
  S.songId = 'demo0'; S.v = 5;
  store.set('jd.library', library);
}
if (S.v < 6) S.v = 6;
// v7: the default exercise plays swing
if (S.v < 7) {
  const d = library.find(x => x.id === 'demo0');
  if (d && d.style === 'bossa') { d.style = 'swing'; store.set('jd.library', library); }
  S.v = 7;
}
// v8: the complexity fader starts in the middle ("Normal") again
if (S.v < 8) { S.complexity = 0.5; S.v = 8; }
// v9: three levels instead of a fader: Simple, Normal, Alta
if (S.v < 9) { S.v = 9; }
// v10: the bass is quieter by default (35)
if (S.v < 10) { if (S.vol.bass === 0.5) S.vol.bass = 0.35; S.v = 10; }
// v11: the arpeggio is heard, in eighths, from the start
if (S.v < 11) { S.listen = true; S.arpDur = 0.5; S.v = 11; }
// v12: the big chart opens a little bigger (two steps of the magnifier) with the digits on; no more hidden chord names
if (S.v < 12) { S.bigZoom = 1.3225; S.bigDig = true; S.bigAll = false; delete S.hideNames; S.v = 12; }
// v13: the arpeggio a little louder by default
if (S.v < 13) { if (S.vol.arp === 0.6) S.vol.arp = 0.65; S.v = 13; }
// v14: the default exercise's second round of half-diminished chords is ♭9; it opens again by default
if (S.v < 14) {
  const d = library.find(x => x.id === 'demo0'), fresh = defaultExercise();
  if (d && d.events.length === fresh.events.length && d.events.every((e, i) => e.label === fresh.events[i].label.replace(/hb9$/, 'h'))) { d.events = fresh.events; store.set('jd.library', library); }
  if (d) S.songId = 'demo0';
  S.v = 14;
}
// v15: the second round of 7♯5 chords is 7♯5♭9 too; the default exercise is the same for everyone, so it is put back as it is
if (S.v < 15) {
  const d = library.find(x => x.id === 'demo0'), fresh = defaultExercise();
  if (d) { d.events = fresh.events; d.sections = fresh.sections; d.meter = fresh.meter; } else library.unshift(fresh);
  store.set('jd.library', library);
  S.songId = 'demo0';
  S.v = 15;
}
S.subRules = (S.subRules || []).map(normRule).filter(Boolean);
// v17: the theme follows the computer (light or dark) until you choose one
if ((S.v || 0) >= 16 && S.v < 17) { S.theme = 'system'; S.v = 17; }
// v16: substi mode and its three exercises
if (S.v < 16) {
  for (const x of substiExercises()) if (!library.some(s => s.id === x.id)) library.push(x);
  store.set('jd.library', library);
  S.v = 17;
}
// v18: in substi exercises, one chord per bar
if (S.v < 18) {
  for (const s of library) if (s.mode === 'substi' && s.events.some(e => Number.isInteger(e.bars) && e.bars > 1)) { s.events = barByBar(s.events); delete s.subEdits; delete s.subRoleEdits; }
  store.set('jd.library', library);
  S.v = 18;
}
// v19: the substi exercises start at 120 bpm (a tempo you chose stays)
if (S.v < 19) {
  for (const s of library) if (['sub1', 'sub2', 'sub3'].includes(s.id)) s.bpm = 120;
  store.set('jd.library', library);
  S.v = 19;
}
S.complexity = S.complexity < 0.35 ? 0.2 : S.complexity <= 0.7 ? 0.5 : 1;
const saveLib = () => store.set('jd.library', library);

/* ---------------- runtime state ---------------- */
let song = null;      // library entry
let seq = null;       // Sequencer for the laid-out song
const UI = { start: 0, range: null, loop: 'off', help: true, hl: 0, sel: null, edit: false };   // hl: 0 all chords, 1 every other one blurred, 2 none
const audio = new AudioEngine('samples/');
const groove = new Groove();
const P = { playing: false, paused: false, next: 0, timer: null, vis: [], k: 0, nextK: 1, disp: 0, revealed: true, slotChord: {}, bar: null, endAt: 0 };

const prefs = () => (S.songPrefs[song.id] ||= {});
const tempo = () => prefs().tempo || song.bpm || 120;
const style = () => prefs().style || song.style || 'swing';
const meterStr = m => `${m.num}/${m.den}`;
const meterLabel = m => {
  const opts = GROUPINGS[meterStr(m)], g = groupsOf(m);
  if (!opts || opts.length < 2 || opts[0][1].join() === g.join()) return meterStr(m); // default grouping: just the meter
  return `${meterStr(m)} (${(opts.find(o => o[1].join() === g.join()) || [groupLabel(g)])[0]})`;
};
/* Transposing instruments: the chords are written as a B♭, E♭ or F player reads them; the sound stays at concert pitch. */
const TRANSP = [[0, 'Do', 'Afinació real', 'afinació real: piano, guitarra, contrabaix, flauta, trombó'], [2, 'Si♭', 'Instruments en Si♭', 'trompeta, saxo tenor, saxo soprano, clarinet'],
  [9, 'Mi♭', 'Instruments en Mi♭', 'saxo alt, saxo baríton'], [7, 'Fa', 'Instruments en Fa', 'trompa']];
const tp = l => transposeLabel(l, S.transp || 0);
const untp = l => transposeLabel(l, (12 - (S.transp || 0)) % 12);
const keyLabel = k => String(tp(k) || '').replace(/^([A-G])b/, '$1♭').replace(/^([A-G])#/, '$1♯').replace(/-$/, 'm');
const parseMeter = s => { const [n, d] = String(s).split('/').map(Number); return { num: n || 4, den: d || 4 }; };
const arpOpts = () => ({});

const arps = new ArpEngine(() => ({
  source: S.source, degrees: S.degrees, len: S.len, onlyWritten: false, order: S.order,
  patterns: (S.sets.find(x => x.id === S.setId) || S.sets[0]).text,
}));
const chordForSlot = k => P.slotChord[k] || null;
const arpAt = k => arps.at(k, chordForSlot);

function seqCfg() {
  // "voltes": with no loop on, the exercise is played that many times
  const reps = S.reps || 1, loop = UI.loop === 'off' && reps > 1 && seq && seq.lap < reps ? 'all' : UI.loop;
  return {
    loop, range: UI.range, change: S.change, every: S.every[S.change] || 1,
    seconds: S.every.seconds, syncChord: true, laps: S.laps, // a new chord always brings a new arpeggio
  };
}
function buildSeq() {
  const meter = song.meter || { num: 4, den: 4 };
  const events = layout(song.events.map(e => ({ ...e, chord: parseChord(e.label) })), meter);
  seq = new Sequencer({ meter, events }, seqCfg);
}

/** The exercises of the mode that is on (digi or substi). */
const modeLib = () => library.filter(s => (s.mode || 'digi') === S.mode);
function loadSong(id) {
  stop();
  if (UI.edit) setEditMode(false);
  if (S.mode === 'substi' && !modeLib().length) { library.push(...substiExercises()); store.set('jd.library', library); }
  const mine = modeLib();
  song = mine.find(s => s.id === id) || mine[0] || library[0];
  song.meter ||= { num: 4, den: 4 };
  if (S.mode === 'substi') S.subSongId = song.id; else S.songId = song.id;
  saveS();
  arps.reset();
  buildSeq();
  const p = prefs();
  const N = song.events.length;
  UI.start = Math.min(p.start || 0, N - 1);
  UI.range = p.range && p.range[1] < N ? p.range : null;
  UI.loop = p.loop || 'off';
  if (UI.loop === 'range' && !UI.range) UI.loop = 'off';
  restAll();
  renderAll();
}
/** In substi mode the count-in dots go just above the line where the music starts, wherever it is on the page. */
function placeCountIn() {
  if (S.mode !== 'substi') return;
  const i = seq ? seq.startIndex(UI.start) : 0;
  const cell = $('subGrid').querySelector(`.cell[data-i="${i}"]`), line = cell && cell.closest('.sline');
  $('progress').style.top = line ? (line.offsetTop - 47) + 'px' : '';
  if (line) {
    const r = line.getBoundingClientRect(), topB = document.querySelector('.top').getBoundingClientRect().bottom;
    if (r.top - 40 < topB || r.bottom > document.querySelector('.transport').getBoundingClientRect().top) window.scrollBy({ top: r.top - 60 - topB, behavior: 'smooth' });
  }
}
const soloist = new Soloist();
function savePrefs() { const p = prefs(); p.start = UI.start; p.range = UI.range; p.loop = UI.loop; saveS(); }

/* ---------------- transport ---------------- */
async function play() {
  audio.unlock();   // in the tap itself, before anything waits (Safari)
  track('toca-' + S.mode);
  await audio.init();
  if (P.playing && P.paused) { await audio.resume(); P.paused = false; setPlayIcon(); wake(true); return; }
  if (P.playing) { await audio.suspend(); P.paused = true; setPlayIcon(); return; }
  placeCountIn();
  await audio.resume();
  ensureSamples();
  audio.newSession();
  groove.reset();
  soloist.reset(); P.soloLast = false;
  seq.reset(UI.start);
  P.slotChord = {};
  P.slotChord[0] = seq.E[seq.ev].chord;
  Object.assign(P, { playing: true, paused: false, vis: [], endAt: 0, plan: null, planNext: null, lapShown: false });
  const m = song.meter, spb = 60 / tempo();
  let t = audio.now + 0.12;
  const bars = S.countBars || 0;
  if (bars > 0) {
    const gr = meterGrid(m);
    for (let i = 0; i < bars * m.num; i++) {
      const bb = i % m.num, e = bb * gr.perBeat;
      audio.click(t + i * spb, bb === 0 ? 2 : gr.startSet.has(e) ? 1 : 0);
      // one empty dot per beat of the bar; they fill up beat by beat (and start again on a second bar)
      P.vis.push({ t: t + i * spb, f: () => { $('progress').innerHTML = Array.from({ length: m.num }, (_, k) => `<i class="ci ${k <= bb ? 'on' : ''}"></i>`).join(''); } });
    }
    t += bars * m.num * spb;
  }
  P.next = t;
  clearInterval(P.timer);
  P.timer = setInterval(tick, 25);
  tick();
  wake(true);
  setPlayIcon();
  // Safari sometimes leaves the sound stuck the first time: stop, and the next tap starts with a fresh audio context
  if (!(await audio.alive()) && P.playing && !P.paused) { audio.stale = true; stop(); toast('El so no ha arrencat. Torna a tocar ▶.', true); }
}
function stop() {
  clearInterval(P.timer); P.timer = null;
  audio.endSession();
  if (audio.ctx && audio.ctx.state === 'suspended') audio.resume();
  const was = P.playing;
  Object.assign(P, { playing: false, paused: false, vis: [], bar: null, plan: null });
  follow.grid = follow.big = null;
  wake(false);
  if (was) arps.reset();
  if (song) restAll();
  setPlayIcon();
}
async function restart() {
  if (!P.playing) return play();
  if (P.paused) { await audio.resume(); P.paused = false; }
  audio.newSession();
  groove.reset();
  arps.reset();
  seq.reset(UI.start);
  P.slotChord = { 0: seq.E[seq.ev].chord };
  P.vis = []; P.plan = null; follow.grid = follow.big = null;
  P.next = audio.now + 0.08;
  setPlayIcon();
}
function tick() {
  if (!P.playing || P.paused) return;
  const now = audio.now;
  if (seq.done) { if (now > P.endAt) stop(); return; }
  while (P.next < now + 0.15 && !seq.done) {
    const spb = 60 / tempo();
    // where this lap's arpeggios fall on the chart: worked out at the start, on every new lap and when the settings change
    if (!P.plan || seq.k < 0 || seq.justWrapped || seq.forceSlot) {
      const cur = seq.k >= 0 && !seq.justWrapped && !seq.forceSlot ? P.schedCur : null;
      P.plan = seq.plan();
      if (cur && !(P.plan[0] && P.plan[0].k === cur.k)) P.plan.unshift(cur);
      P.planNext = null; P.lapShown = false;
    }
    const rem = seq.lapRemaining();
    const b = seq.step(P.next, spb);
    onBeat(b, rem);
    P.next += spb;
    if (b.done) {
      // the end: one hit of the exercise's first chord on the next downbeat, left to ring
      const endT = b.t + spb;
      const first = seq.E[0];
      if (first && first.chord) for (const n of groove.ending(first.chord, endT, spb, { style: style(), harmony: harmonyFamily() })) {
        const snd = sounds();
        if (n.kind === 'bass') n.inst = snd.bass; else if (n.kind === 'chord') n.inst = snd.harmony;
        audio.play(n);
      }
      P.endAt = endT + Math.max(1.6, spb * 2.5);
    }
  }
}
function onBeat(b, lapRem = Infinity) {
  // which chord each arpeggio slot belongs to (for "only written degrees" and note names)
  for (const c of b.changes) {
    P.slotChord[c.k] = b.ev.chord;
    if (S.change === 'chord' && b.nextEv) P.slotChord[c.nextK] = b.nextEv.chord;
    arpAt(c.k); arpAt(c.nextK);
    const k = c.k, nk = c.nextK;
    // the same slot on the chart, and the one that follows it (on the next lap if this is the last one)
    const plan = P.plan || [];
    const cur = plan.find(e => e.k === k && e.i === b.evIdx) || { k, i: b.evIdx, n: b.barNo - 1 };
    P.schedCur = cur;
    let nxt = plan[plan.indexOf(cur) + 1] || null;
    if (!nxt && plan.indexOf(cur) >= 0 && UI.loop !== 'off') nxt = (P.planNext ||= seq.plan(true))[0] || null;
    P.vis.push({ t: c.t, f: () => {
      if (P.dg.base !== plan) { P.dg.base = plan; P.dg.show = plan; }
      P.dg.cur = cur; P.dg.nxt = nxt;
      showArp(k, nk, true);
    } });
  }
  // all the digits on the chart: a little before a new lap they change to the ones of that lap
  const ahead = Math.max(song.meter.num, Math.ceil(S.leadBeats));
  if (UI.loop !== 'off' && !P.lapShown && lapRem <= ahead && lapBeats() > 2 * ahead) {
    P.lapShown = true;
    const nx = (P.planNext ||= seq.plan(true));
    P.vis.push({ t: b.t + 1e-4, f: () => { P.dg.show = nx; paintDigits(); } });
  }
  // one line of digits: it switches to the next arpeggio `leadBeats` beats (0, 0.5, 1…) before the change
  const L = S.leadBeats;
  if (L > 0 && b.slotLen) {
    const d = (b.slotLen - b.inSlot) - L;          // beats from this beat to the moment of switching
    if ((d >= 0 && d < 1) || (b.inSlot === 0 && d < 0)) {
      const k = b.k;
      // when the next arpeggio comes with a new chord, the chord help lights that chord up too (it moves to the front on its downbeat)
      const newChord = !!b.nextEv && (b.slotLen - b.inSlot) === (b.ev.beats - b.bi);
      P.vis.push({ t: b.t + Math.max(0, d) * b.spb + 1e-4, f: () => { if (P.k === k) { P.upChord = newChord; showUpcoming(); } } });
    }
  }
  const chordOnly = b.chordStart && !b.changes.some(c => Math.abs(c.t - b.t) < 1e-6);
  const info = { evIdx: b.evIdx, bar: b.barNo, lap: b.lap, lapRem, inSlot: b.inSlot, slotLen: b.slotLen, up: b.upcoming, chordOnly };
  P.vis.push({ t: b.t, f: () => onBeatVisual(info) });
  const st = style(), snd = sounds();
  // "Escolta l'arpegi": the arpeggio of this slot on vibraphone, in the chosen note value. It starts on the first beat of
  // the slot (never early: the anticipation on screen is only time to think), plays once and then rests until the next
  // one; notes that don't fit before the slot ends are left out
  if (S.listen && S.mode !== 'substi' && b.ev.chord && b.slotLen) {
    const mids = arpMidis(b.ev.chord, arpAt(b.k), arpOpts()), d = S.arpDur;
    const sw = d === 0.5 && song.meter.den === 4 ? swingRatio(st, tempo()) : 0.5;   // plain eighths swing with the band
    for (let j = Math.ceil(b.inSlot / d - 1e-9); j < mids.length && j * d < b.inSlot + 1 - 1e-9 && j * d < b.slotLen - 1e-9; j++) {
      let off = j * d - b.inSlot;
      if (Math.abs(off - 0.5) < 1e-6) off = sw;
      const first = j === 0;
      audio.play({ kind: 'arp', midi: mids[j], t: b.t + off * b.spb, dur: Math.max(0.25, d * b.spb * 1.6), v: first ? 0.8 : 0.62 });
    }
  }
  // "Let me solo" (substi mode): a bebop line on jazz guitar that goes through the substitutes and resolves them;
  // in the last bar it always comes to rest on a note of the written chord
  if (S.mode === 'substi' && S.solo) {
    const E = seq.E, bpb = song.meter.num, [ra, rb] = seq.region();
    let left = E[b.evIdx].beats - b.bi;                       // beats to the end of the lap, this one included
    for (let j = b.evIdx + 1; j <= rb; j++) left += E[j].beats;
    let from = b.bi;                                          // beats since the start of the lap, for the bar it is in
    for (let j = ra; j < b.evIdx; j++) from += E[j].beats;
    const subs = currentSubs();
    // the substitute that sounds on beat `bi` of chord j: with two per bar, the second one from the middle of the bar
    const chordOf = (j, written, bi = 0) => (!written && ((subs.two[j] && bi >= E[j].beats / 2 && parseChord(subs.two[j])) || (subs[j] && parseChord(subs[j])))) || E[j].chord;
    const same = (x, y) => x === y || (!!x && !!y && x.root === y.root && x.q === y.q);
    const lastBar = left <= bpb, nextInLast = left - 1 <= bpb;
    const sameEv = b.bi < E[b.evIdx].beats - 1, nj = sameEv ? b.evIdx : (b.nextEv ? b.nextEv.i : b.evIdx);
    const chord = chordOf(b.evIdx, lastBar, b.bi), nextChord = chordOf(nj, nextInLast, sameEv ? b.bi + 1 : 0);
    // how long this chord lasts (a repeated bar is the same chord), and the one that follows it
    let changeIn = E[b.evIdx].beats - b.bi, thenChord = null;
    if (subs.two[b.evIdx] && !lastBar) { const half = E[b.evIdx].beats / 2; if (b.bi < half) { changeIn = half - b.bi; thenChord = chordOf(b.evIdx, false, half); } }
    for (let j = b.evIdx + 1; j <= rb && !thenChord; j++) { if (same(chordOf(j), chord)) changeIn += E[j].beats; else thenChord = chordOf(j); }
    changeIn = Math.min(changeIn, left - bpb);                // the last bar is another matter
    const notes = soloist.beat({ chord, nextChord, changeNext: !same(nextChord, chord), lastBar, firstOfLast: lastBar && !P.soloLast, beatsLeft: left,
      simple: !lastBar && !!subs[b.evIdx], changeIn, thenChord, bar: Math.floor(from / bpb), beatInBar: from % bpb, bpb });
    P.soloLast = lastBar;
    if (lastBar && left <= 1) soloist.reset();                 // the next lap starts a new phrase
    // the solo swings lighter than the band, closer to even eighths. A note lasts until the place its written length
    // reaches (so joined notes really join), and a staccato one is cut to less than half of that
    const sw = song.meter.den === 4 ? 0.5 + (swingRatio(st, tempo()) - 0.5) * 0.5 : 0.5;
    const pos = x => { const w = Math.floor(x + 1e-6), f = x - w; return w + (Math.abs(f - 0.5) < 1e-6 ? sw : f); };
    for (const n of notes) {
      const from = pos(n.off), len = (pos(n.off + n.dur) - from) * b.spb;
      audio.play({ kind: 'arp', inst: 'jguitar', midi: n.midi, t: b.t + from * b.spb, dur: n.art === 'stac' ? Math.min(len * 0.45, 0.2) : len, v: n.v, art: n.art, damp: n.damp });
    }
  }
  for (const n of groove.beat(b, { style: st, meter: song.meter, harmony: harmonyFamily(), tempo: tempo(), complexity: S.complexity })) {
    if (n.kind === 'bass') n.inst = snd.bass;
    else if (n.kind === 'chord') n.inst = snd.harmony;
    audio.play(n);
  }
}

/* ---------------- visuals ---------------- */
function visLoop() {
  if (audio.ctx && P.vis.length) {
    const now = audio.now;
    P.vis.sort((a, b) => a.t - b.t);
    while (P.vis.length && P.vis[0].t <= now) P.vis.shift().f();
  }
  requestAnimationFrame(visLoop);
}
/* What the digits say: the degrees as written, or (Aleatoris with «Amb alteracions») with the accidental each one has
   on the chord of that slot. */
const degLabels = (arr, k) => {
  const ch = S.source === 'random' && S.showAcc ? P.slotChord[k] : null;
  return arr.map(d => (ch ? degSpelled(ch, d, arpOpts()) : degLabel(d)));
};
/* A digit's width: one figure .62em, two (11, 13) 1.08; each accidental (♭3, ♯11) adds a small sign in front. */
const tileW = l => { const n = l.replace(/[♭♯]/g, ''); return (n.length > 1 ? 1 : 0.62) + 0.3 * (l.length - n.length); };
const tilesHTML = ls => ls.map(l => {
  const n = l.replace(/[♭♯]/g, ''), a = l.slice(0, l.length - n.length);
  return `<span class="t${a ? ' a' + Math.min(2, a.length) : ''}"${n.length > 1 ? ' style="width:1em"' : ''}>${a ? `<small class="acc">${a}</small>` : ''}${n}</span>`;
}).join('');
/* Width of a line of digits in em (single digits .62, 11/13 1.08, gaps .16). The digits shrink to fit up to 7 notes
   with every extension on one line; the size only grows back when the arpeggio settings change, so it doesn't jump. */
const tilesW = ls => ls.reduce((w, l) => w + tileW(l), 0) + 0.16 * Math.max(0, ls.length - 1);
function rowsW(list) { UI.tileW = Math.max(UI.tileW || 3.74, ...list.map(tilesW)); return UI.tileW.toFixed(2); }
/** One line of digits. It shows slot k (first digit in red) and switches to the next arpeggio a little before
 *  the change (`leadBeats`). Short ordered lists of own patterns are shown as fixed rows instead. */
function showArp(k, nk) {
  P.k = k; P.nextK = nk; P.upcoming = false; P.upChord = false;
  renderRows();
  if (UI.help) renderHelp();
  paintDigits();
}
function showUpcoming() { P.upcoming = true; renderRows(); if (UI.help) renderHelp(); paintDigits(); }
const lapBeats = () => { const [a, b] = seq.region(); let n = 0; for (let i = a; i <= b; i++) n += seq.E[i].beats; return n; };

/* ---------------- the big chart: digits above the chords, following the music ---------------- */
/** Writes the arpeggio digits above the chords of the big chart: only the one in play (it moves to the next chord with
 *  the same anticipation as the big digits), or all of them. Entries are slots from Sequencer.plan(). */
function paintDigits() {
  const g = $('bigGrid');
  g.classList.toggle('dig', !!S.bigDig);
  const on = S.bigDig && !$('bigScore').hidden && P.dg;
  if (!on) { g.querySelectorAll('.dg').forEach(x => x.remove()); g._dg = null; return; }
  const tgt = P.upcoming ? P.dg.nxt : P.dg.cur;
  const list = S.bigAll ? (P.dg.show || []) : (tgt ? [tgt] : []);
  const same = (a, b) => !!a && !!b && a.k === b.k && a.i === b.i && a.n === b.n;
  // all of them already written: only the highlight moves
  if (S.bigAll && g._dg === list) { g.querySelectorAll('.dg').forEach((el, j) => el.classList.toggle('cur', same(list[+el.dataset.j], tgt))); return; }
  g.querySelectorAll('.dg').forEach(x => x.remove());
  const jobs = list.map((e, j) => ({ e, j, cell: g.querySelector(`.cell[data-i="${e.i}"][data-n="${e.n}"]`) })).filter(x => x.cell);
  for (const x of jobs) { x.left = x.cell.offsetLeft; x.room = x.cell.offsetWidth - 2; }
  for (const x of jobs) {
    const el = x.el = document.createElement('span');
    el.className = 'dg' + (same(x.e, tgt) ? ' cur' : '');
    el.dataset.j = x.j;
    el.textContent = degLabels(arpAt(x.e.k), x.e.k).join(' ');
    el.style.left = x.left + 'px';
    x.cell.parentNode.appendChild(el);
  }
  if (jobs.length) {
    const fs = parseFloat(getComputedStyle(jobs[0].el).fontSize);
    for (const x of jobs) x.w = x.el.offsetWidth;
    for (const x of jobs) if (x.w > x.room && x.room > 0) x.el.style.fontSize = Math.max(fs * 0.5, fs * x.room / x.w).toFixed(1) + 'px';
  }
  g._dg = S.bigAll ? list : null;
}
/** Keeps the line being played in view (chart in the panel and big chart): when the music reaches a line whose next
 *  line doesn't fit on screen, the chart scrolls so that line goes to the top. */
const follow = { grid: null, big: null, sub: null };
function followScore(i, n) {
  const botB = document.querySelector('.transport').getBoundingClientRect().top;
  for (const key of ['big', 'grid', 'sub']) {
    const big = key === 'big', g = $(big ? 'bigGrid' : key === 'sub' ? 'subGrid' : 'grid');
    if (!g.offsetParent || (!big && !$('bigScore').hidden)) { follow[key] = null; continue; }
    const cell0 = g.querySelector(`.cell[data-i="${i}"][data-n="${n}"]`), line0 = cell0 && cell0.closest('.sline');
    if (key === 'sub') {
      // the substi chart is on the page: keep the line that plays in view, under the top bar and above the transport
      if (!line0 || line0 === follow.sub) continue;
      follow.sub = line0;
      const topB = document.querySelector('.top').getBoundingClientRect().bottom, lr = line0.getBoundingClientRect();
      const nr = (line0.nextElementSibling || line0).getBoundingClientRect();
      if (lr.top - 12 < topB || nr.bottom > botB) window.scrollBy({ top: lr.top - 12 - topB - lr.height * 0.4, behavior: 'smooth' });
      continue;
    }
    const cell = g.querySelector(`.cell[data-i="${i}"][data-n="${n}"]`), line = cell && cell.closest('.sline');
    if (!line || line === follow[key]) continue;
    follow[key] = line;
    // what scrolls: the big chart itself; in the panel, the panel when it has its own scroll (wide screens), else the page
    const panel = document.querySelector('.panel');
    const inPanel = !big && getComputedStyle(panel).overflowY !== 'visible' && panel.scrollHeight > panel.clientHeight + 1;
    const scroller = big ? $('bigScore') : inPanel ? panel : window;
    let topB, bot = botB;
    if (big) topB = document.querySelector('.bshead').getBoundingClientRect().bottom;
    else {
      const pr = panel.getBoundingClientRect();
      topB = Math.max(0, document.querySelector('.top').getBoundingClientRect().bottom, inPanel ? pr.top : 0);
      if (inPanel) bot = Math.min(bot, pr.bottom);
      const tabs = document.querySelector('.tabs').getBoundingClientRect();
      if (tabs.top <= topB + 2 && tabs.bottom > topB) topB = tabs.bottom;          // the tabs are stuck at the top
    }
    const lr = line.getBoundingClientRect(), nr = (line.nextElementSibling || line).getBoundingClientRect();
    const pad = lr.height * (S.bigDig && big ? 1.15 : 0.75);   // room for section letters and digits above the line
    if (lr.top - pad < topB || nr.bottom > bot) scroller.scrollBy({ top: lr.top - pad - topB, behavior: 'smooth' });
  }
}
function renderRows() {
  const box = $('rows');
  const fixed = arps.fixedRows();
  if (fixed) {
    const act = Math.max(0, arps.sourceIndex(P.k));
    box.className = 'rows r' + fixed.length;
    const ls = fixed.map(p => degLabels(p));
    const w = rowsW(ls);
    box.innerHTML = ls.map((l, i) => `<div class="tiles ${i === act ? 'active' : ''}" style="--w:${w}">${tilesHTML(l)}</div>`).join('');
    P.shownKey = null;
    return;
  }
  box.className = 'rows r1';
  const kk = P.upcoming ? P.nextK : P.k, arp = degLabels(arpAt(kk), kk);
  const key = arp.join('-') + '/' + kk;
  if (key === P.shownKey && box.children.length === 1) return; // same arpeggio already on screen (e.g. it switched early)
  P.shownKey = key;
  box.innerHTML = `<div class="tiles active" style="--w:${rowsW([arp])}">${tilesHTML(arp)}</div>`;
}
function renderDots(inSlot, len, bpb) {
  const box = $('progress');
  if (inSlot < 0 || !len) { box.innerHTML = ''; return; }
  if (len > 32) { box.innerHTML = `<span class="hint num">${inSlot + 1} / ${len}</span>`; return; }
  let h = '';
  for (let i = 0; i < len; i++) { if (i && bpb && i % bpb === 0) h += '<i class="sep"></i>'; h += `<i class="${i <= inSlot ? 'on' : ''}"></i>`; }
  box.innerHTML = h;
}
let flashT = 0;
function onBeatVisual(i) {
  $('countLbl').textContent = '';
  // in the last bar of a lap that goes round again, the chart goes back up to where it starts, so you can read it in time
  if (S.mode === 'substi' && i.lapRem <= song.meter.num && i.lapRem < Infinity && !follow.backUp) {
    follow.backUp = true;
    const a = seq.region()[0], cell = $('subGrid').querySelector(`.cell[data-i="${a}"]`), line = cell && cell.closest('.sline');
    if (line) {
      const topB = document.querySelector('.top').getBoundingClientRect().bottom, r = line.getBoundingClientRect();
      if (r.top - 12 < topB || r.bottom > document.querySelector('.transport').getBoundingClientRect().top) window.scrollBy({ top: r.top - 12 - topB - r.height * 0.4, behavior: 'smooth' });
    }
  }
  if (i.lapRem > song.meter.num) follow.backUp = false;
  if (S.mode === 'substi' && S.subVary === 'lap') {
    const lap = i.lap + (S.subAhead && UI.loop !== 'off' && i.lapRem <= song.meter.num ? 1 : 0);
    const seed = Math.floor((lap - 1) / (S.subEvery || 1)) + 1;
    if (seed !== UI.subLap) { UI.subLap = seed; renderGrid(); }
  }
  renderDots(i.inSlot, i.slotLen, song.meter.num);
  P.pos = i;
  if (i.up) { P.up = i.up; highlightCell(i.evIdx); }
  followScore(i.evIdx, i.bar - 1);
  if (i.chordOnly && S.change !== 'chord') {
    const f = $('chordFlash'); f.classList.add('on'); clearTimeout(flashT); flashT = setTimeout(() => f.classList.remove('on'), 650);
  }
  if (UI.help) renderHelp();
}
function restAll() {
  // resting state: show what the first slot will be
  if (!seq) return;
  const i = seq.startIndex(UI.start);
  P.slotChord = { 0: seq.E[i].chord };
  if (S.change === 'chord') { const n = seq.nextIdx(i); if (n >= 0) P.slotChord[1] = seq.E[n].chord; }
  P.up = seq.upcoming(i); P.pos = null; P.shownKey = null;
  { // the chart digits at rest: the lap that would start now
    const s0 = new Sequencer(seq.song, seqCfg); s0.reset(UI.start);
    const plan = s0.plan();
    P.dg = { base: plan, show: plan, cur: plan[0] || null, nxt: plan[1] || null };
  }
  showArp(0, 1);
  $('countLbl').textContent = '';
  $('progress').innerHTML = '';
  highlightCell(-1);
  renderHelp();
}
function renderHelp() {
  if (!UI.help || !seq || $('chordView').classList.contains('strip')) return;   // (not while it is being dragged)
  let up = P.up || seq.upcoming(seq.startIndex(UI.start));
  // once the digits show the next arpeggio (the anticipation), its chord moves to the front straight away; it is
  // underlined when it really starts sounding, on its first beat
  const pend = !!(P.upcoming && P.upChord && up[1] != null && up[1] >= 0);
  if (pend) { const l = up[up.length - 1]; up = [...up.slice(1), l == null || l < 0 ? -1 : seq.nextIdx(l)]; }
  $('chickenChk').checked = !!S.chicken;
  $('chordView').classList.toggle('chick', !!S.chicken);
  // the highlight goes with the digits: once they show the next arpeggio (the anticipation), the next chord lights up
  // where it is; on its first beat the row moves on and it becomes the first one
  const hi = 0;
  $('chordView').innerHTML = up.map((ix, j) => {
    if (ix == null || ix < 0) return `<div class="c"><div class="n">—</div></div>`;
    const ev = seq.E[ix];
    // "chicken mode": also spell out the notes of the arpeggio on screen
    const shown = S.transp ? parseChord(tp(ev.label)) || ev.chord : ev.chord;
    const notes = S.chicken && j === hi && ev.chord ? arpAt(P.upcoming ? P.nextK : P.k).map(d => spellDegree(shown, d, arpOpts())).join(' ') : '';
    return `<div class="c ${j === hi ? 'cur' + (pend ? ' pend' : ' now') : ''}${UI.hl === 1 && ix % 2 ? ' bl' : ''}" data-ci="${ix}" data-cj="${j}" role="button" tabindex="0" title="Comença des d'aquí"><div class="n">${helpName(ev.label)}</div>${notes ? `<div class="notes">${notes}</div>` : ''}</div>`;
  }).join('');
}
/** A chord name for the chord help: the tensions smaller than the root and the 7th; the half-diminished circle from the chart font. */
function helpName(label) {
  const c = chordParts(tp(label)), { base, ten } = splitQuality(c.q);
  const hd = s => esc(s).replace(/ø/g, '<span class="hd">ø</span>');
  return esc(c.root) + hd(base) + (ten ? `<span class="tn">${hd(ten)}</span>` : '') + (c.bass ? '/' + esc(c.bass) : '');
}
function setPlayIcon() {
  const on = P.playing && !P.paused;
  document.documentElement.classList.toggle('jdplaying', !!P.playing);
  $('playIcon').innerHTML = on ? '<rect x="6.5" y="5.5" width="4" height="13" rx="1"/><rect x="13.5" y="5.5" width="4" height="13" rx="1"/>' : '<path d="M8 5.5v13l11-6.5z"/>';
  $('playBtn').setAttribute('aria-label', on ? 'Pausa' : 'Reprodueix');
}
let wakeLock = null;
async function wake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { /* not allowed here */ }
}

/* ---------------- samples ---------------- */
const loadState = {};
audio.onStatus = (inst, st) => { if (inst === 'vibes' || inst === 'jguitar') return; loadState[inst] = st; renderSoundStatus(); };
/* Pop uses its own band: electric bass, and piano / synth / clean electric guitar. */
const isPop = () => style() === 'even';
const harmonyFamily = () => (isPop() ? S.harmonyPop : S.harmony);
function sounds() {
  if (!isPop()) return { bass: 'bass', harmony: S.harmony };
  return { bass: 'ebass', harmony: { piano: 'piano', synth: 'synth', guitar: 'eguitar' }[S.harmonyPop] || 'piano' };
}
function ensureSamples() { const s = sounds(); audio.load('drums'); audio.load(s.bass); audio.load(s.harmony); if (S.mode === 'substi' ? S.solo : S.listen) audio.load(S.mode === 'substi' ? 'jguitar' : 'vibes'); }
function renderSoundStatus() {
  const s = sounds();
  const need = ['drums', s.bass, s.harmony];
  const st = need.map(k => loadState[k]);
  const el = $('soundStatus');
  el.classList.toggle('ready', st.every(x => x === 'ready'));
  el.querySelector('span').textContent = st.every(x => x === 'ready') ? 'Sons reals carregats'
    : st.some(x => x === 'error') ? 'No s\'han pogut carregar alguns sons: sonen sintetitzats'
      : st.some(x => x === 'loading') ? 'Carregant els sons reals… mentrestant sonen sintetitzats'
        : 'Els sons reals es carreguen quan prems ▶';
}

/* ---------------- render ---------------- */
const setSeg2 = (id, on) => $(id).setAttribute('aria-pressed', String(!!on));
function setSeg(id, val) { $(id).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === val))); }
function renderReps() {
  const n = S.reps || 1;
  $('repsOut').textContent = n + (n === 1 ? ' volta' : ' voltes');
  document.documentElement.classList.toggle('loopoff', UI.loop === 'off');   // with a loop on, it goes round for ever
}
const repsBy = d => { S.reps = Math.max(1, Math.min(99, (S.reps || 1) + d)); saveS(); renderReps(); };
$('repsMinus').onclick = () => repsBy(-1);
$('repsPlus').onclick = () => repsBy(1);
function renderLoop() {
  renderReps();
  // icon only: grey = off, red outline = whole exercise, filled red = the selected bars
  const label = { off: 'Sense bucle', all: 'Bucle de tot l\'exercici', range: 'Bucle del tram triat' }[UI.loop];
  $('loopBtn').dataset.on = UI.loop === 'off' ? '0' : '1';
  $('loopBtn').dataset.mode = UI.loop;
  $('loopBtn').setAttribute('aria-label', label); $('loopBtn').title = label;
}
function renderHead() {
  $('songTitle').textContent = song.title;
  const STYLE_NAMES = { swing: 'Swing', bossa: 'Bossa', even: 'Pop', ballad: 'Balada' };
  $('songMeta').textContent = [`${song.events.length} acords`, meterLabel(song.meter), STYLE_NAMES[style()], song.key && song.key !== 'totes' ? `en ${keyLabel(song.key)}` : ''].filter(Boolean).join(' · ');
  const belt = BELTS.find(b => b[0] === song.level);
  $('songBelt').style.background = belt ? belt[1] : '';
  $('songBelt').title = belt ? `Cinturó ${belt[2]}` : '';
  $('meterSel').value = meterStr(song.meter);
  const opts = GROUPINGS[meterStr(song.meter)] || [];
  $('groupSel').hidden = opts.length < 2;
  $('groupSel').innerHTML = opts.map(([label, g]) => `<option value="${g.join(',')}">${label}</option>`).join('');
  $('groupSel').value = groupsOf(song.meter).join(',');
}
function renderTempo() { $('tempoOut').textContent = tempo(); $('tempoRange').value = tempo(); }
const PLAY_SVG = '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>';
/* Chord chart as a lead sheet, set like a real-book chart: big root, accidental raised, quality small and low,
   slash bass hanging below; 4 bars per line (8 in the big view on wide screens), boxed section letters. */
const SIMILE_SVG = '<svg viewBox="0 0 40 30" aria-hidden="true"><path d="M8 27 L32 3" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><circle cx="11" cy="9" r="3.6" fill="currentColor"/><circle cx="29" cy="21" r="3.6" fill="currentColor"/></svg>';
function chordHTML(label) {
  const c = chordParts(tp(label));
  if (c.root === 'N.C.') return '<span class="ch"><b class="rt nc">N.C.</b></span>';
  const acc = c.root.slice(1), q = c.q.replace(/^m(?!aj)/, '−');
  const { base, ten } = splitQuality(q); // the tensions smaller than the 7th
  return `<span class="ch"><b class="rt">${esc(c.root[0])}</b><span class="st"><span class="ac">${esc(acc)}</span><span class="ql">${esc(base)}${ten ? `<span class="tn">${esc(ten)}</span>` : ''}</span>${c.bass ? `<span class="bs"><i>/</i>${esc(c.bass)}</span>` : ''}</span></span>`;
}
function scoreHTML(perLine, withSubs = false) {
  const bpb = song.meter.num, E = seq.E;
  const subs = withSubs && !S.subHide ? currentSubs() : null;
  const subHTML = i => (subs && subs[i] ? (subs.two && subs.two[i] ? `<span class="subs">${chordHTML(subs[i])}</span><span class="subs sub2">${chordHTML(subs.two[i])}</span>` : `<span class="subs">${chordHTML(subs[i])}</span>`) : '');
  const total = E[E.length - 1].start + E[E.length - 1].beats;
  const nBars = Math.ceil(total / bpb);
  const bars = Array.from({ length: nBars }, () => []);
  E.forEach((e, i) => {
    const end = e.start + e.beats;
    for (let b = Math.floor(e.start / bpb); b * bpb < end; b++) {
      const s0 = Math.max(e.start, b * bpb), s1 = Math.min(end, (b + 1) * bpb);
      bars[b].push({ i, beats: s1 - s0, cont: s0 > e.start });
    }
  });
  const secAt = new Map((song.sections || []).filter(x => x.bar < nBars).map(x => [x.bar, x.label]));
  const [a, b] = UI.loop === 'range' && UI.range ? UI.range : [-1, -1];
  const cls = i => `${i >= a && i <= b ? 'inrange' : ''} ${i === UI.start ? 'start' : ''} ${E[i].label && !E[i].chord ? 'bad' : ''}`;
  const go = i => (i === UI.sel ? `<button class="go" data-go="${i}" aria-label="Toca des d'aquí">${PLAY_SVG}</button>` : '');
  const ts = `<span class="ts" aria-label="Compàs ${meterStr(song.meter)}"><b>${song.meter.num}</b><b>${song.meter.den}</b></span>`;
  const barHTML = (items, n) => {
    let inner;
    if (items.length === 1 && items[0].cont) inner = `<div class="cell sim ${cls(items[0].i)}" data-i="${items[0].i}" data-n="${n}" style="--b:1" aria-label="Repeteix">${SIMILE_SVG}</div>`;
    else if (items.length === 1 && items[0].i > 0 && E[items[0].i].beats === bpb && E[items[0].i].label && E[items[0].i].label === E[items[0].i - 1].label)
      inner = `<div class="cell sim ${cls(items[0].i)}" data-i="${items[0].i}" data-n="${n}" style="--b:1" role="button" tabindex="0" aria-label="Repeteix">${SIMILE_SVG}${subHTML(items[0].i)}${go(items[0].i)}</div>`;
    else inner = items.map(it => {
      if (it.cont) return `<div class="cell slash ${cls(it.i)}" data-i="${it.i}" data-n="${n}" style="--b:${it.beats}">/</div>`;
      return `<div class="cell ${cls(it.i)}" data-i="${it.i}" data-n="${n}" style="--b:${it.beats}" role="button" tabindex="0" aria-label="${esc(pretty(tp(E[it.i].label)))}">${chordHTML(E[it.i].label)}${subHTML(it.i)}${go(it.i)}</div>`;
    }).join('');
    const sec = secAt.get(n);
    return `<div class="sbar ${n === nBars - 1 ? 'final' : ''} ${items.length > 1 ? 'multi' : ''} ${sec ? 'secL' : ''}">${sec ? `<span class="sec">${esc(sec)}</span>` : ''}${n === 0 ? ts : ''}${inner}</div>`;
  };
  let html = '';
  for (let l = 0; l < nBars; l += perLine) {
    let line = '';
    for (let n = l; n < l + perLine; n++) line += n < nBars ? barHTML(bars[n], n) : '<div class="sbar empty"></div>';
    const roomy = subs && bars.slice(l, l + perLine).some(items => items.some(it => !it.cont && subs[it.i]));
    html += `<div class="sline ${roomy ? 'withsub' : ''}" style="--per:${perLine}">${line}</div>`;
  }
  return html;
}
/* Shrink crowded bars (several chords, long qualities) until every chord fits its share of the bar. */
function fitScore(el) {
  if (!el || !el.offsetParent) return;
  el.querySelectorAll('.sbar').forEach(bar => {
    bar.style.removeProperty('--k');
    const over = () => [...bar.querySelectorAll('.cell')].some(c => c.scrollWidth > c.clientWidth + 1);
    for (let k = 0.92; k >= 0.5 && over(); k -= 0.07) bar.style.setProperty('--k', k.toFixed(2));
  });
}
function renderGrid() {
  const g = $('grid');
  g.innerHTML = scoreHTML(4);
  fitScore(g);
  if (S.mode === 'substi') { $('subGrid').innerHTML = scoreHTML(4, true); fitScore($('subGrid')); }
  if (!$('bigScore').hidden) {
    // the magnifier: everything smaller or bigger; from a certain point down, twice as many bars per line
    const z = S.bigZoom || 1;
    $('bigGrid').style.setProperty('--z', z.toFixed(3));
    $('bigGrid').innerHTML = scoreHTML((window.innerWidth >= 1000 ? 8 : 4) * (z < 0.62 ? 2 : 1));
    $('bigGrid')._dg = null;
    setSeg2('bigDig', S.bigDig); setSeg2('bigAll', S.bigAll); $('bigAll').hidden = !S.bigDig;
    $('bigTitle').textContent = song.title;
    $('bigStyle').textContent = song.styleName || '';
    $('bigComposer').textContent = song.composer || '';
    fitScore($('bigGrid'));
    paintDigits();
  }
  if (P.playing && P.pos) highlightCell(P.pos.evIdx);
}
function highlightCell(i) {
  document.querySelectorAll('.score .cell.playing').forEach(c => c.classList.remove('playing'));
  if (i >= 0) document.querySelectorAll(`.score .cell[data-i="${i}"]`).forEach(c => c.classList.add('playing'));
}
function renderArpPane() {
  setSeg('srcSeg', S.source); setSeg('orderSeg', S.order); $('showAccChk').checked = !!S.showAcc; setSeg('changeSeg', S.change); setSeg('lapsSeg', S.laps);
  $('randomOpts').hidden = S.source !== 'random';
  $('listOpts').hidden = S.source !== 'list';
  $('degChips').innerHTML = DEGREES.map(d => `<button class="chip" data-d="${d}" aria-pressed="${S.degrees.includes(d)}">${d}</button>`).join('');
  S.len = Math.max(2, Math.min(S.len, 12));
  $('lenOut').textContent = S.len;
  const set = S.sets.find(x => x.id === S.setId) || S.sets[0];
  $('setSel').innerHTML = S.sets.map(x => `<option value="${x.id}" ${x.id === set.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  if (document.activeElement !== $('patterns')) $('patterns').value = set.text;
  if (document.activeElement !== $('setName')) $('setName').value = set.name;
  $('everyRow').hidden = S.change === 'chord';
  $('everyLbl').textContent = S.change === 'bars' ? 'Cada quants compassos' : '';
  $('everyOut').textContent = S.every[S.change];
  $('leadOut').textContent = String(S.leadBeats).replace('.', ',');
  $('leadField').hidden = !!arps.fixedRows();
}
function renderSoPane() {
  setSeg('styleSeg', style());
  const opts = isPop() ? [['piano', 'Piano'], ['synth', 'Synth'], ['guitar', 'Guitarra']] : [['piano', 'Piano'], ['rhodes', 'Rhodes'], ['guitar', 'Guitarra']];
  $('harmSeg').innerHTML = opts.map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('');
  setSeg('harmSeg', harmonyFamily());
  setSeg('countSeg', String(S.countBars));
  setSeg('cxSeg', String(S.complexity));
  const names = { bass: 'Baix', drums: 'Bateria', comp: 'Harmonia', arp: 'Arpegi', master: 'General' };
  if (S.mode === 'substi') { if (S.solo) names.arp = 'Solo'; else delete names.arp; }   // in substi mode the vibraphone only plays the solo
  $('mixer').innerHTML = Object.keys(names).map(k => `<div class="mix"><label for="v-${k}">${names[k]}</label><input type="range" id="v-${k}" data-k="${k}" min="0" max="100" value="${Math.round(S.vol[k] * 100)}"><output id="o-${k}">${Math.round(S.vol[k] * 100)}</output></div>`).join('');
  renderSoundStatus();
}
const effTheme = () => (S.theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : S.theme);
function applyTheme() {
  document.documentElement.setAttribute('data-jd-theme', S.theme);
  document.documentElement.setAttribute('data-jd-eff', effTheme());   // the moon is filled in light mode
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = effTheme() === 'light' ? '#EFEAE0' : '#17140F';
}
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', applyTheme);
function renderAll() { renderListen(); renderSubPane(); renderHead(); renderTempo(); renderLoop(); renderGrid(); renderArpPane(); renderSoPane(); $('help').classList.toggle('off', !UI.help); renderHelp(); }

/* ---------------- arpeggio settings changes ---------------- */
function arpsChanged() {
  UI.tileW = 0;
  $('bigGrid')._dg = null;
  if (P.playing) { arps.reset(P.k); P.shownKey = null; renderRows(); paintDigits(); }
  else { arps.reset(); restAll(); }
}

/* ---------------- events ---------------- */
$('playBtn').onclick = play;
/* The Stop button (and Esc) also goes back to the very beginning: the next ▶ plays from the first chord
   (from the start of the loop if a stretch is looping). Other stops — reaching the end, changing exercise — keep the place. */
function stopToStart() {
  stop();
  // stop also takes the loop off: the next ▶ plays the whole exercise from the start
  const looped = UI.loop !== 'off' || UI.range;
  if (looped) { UI.loop = 'off'; UI.range = null; renderLoop(); }
  if (looped || UI.start !== 0 || UI.sel != null) { UI.start = 0; UI.sel = null; savePrefs(); renderGrid(); restAll(); }
  scoreToTop();
}
/** Shows the beginning of the chart again (the panel's chart and the big one), where the next ▶ starts. */
function scoreToTop() {
  follow.grid = follow.big = follow.sub = null;
  if (S.mode === 'substi') {
    const y = document.querySelector('.stage').getBoundingClientRect().top + window.scrollY - (document.querySelector('.top').offsetHeight || 0) - 8;
    if (window.scrollY > y) window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    return;
  }
  if (!$('bigScore').hidden) $('bigScore').scrollTo({ top: 0, behavior: 'smooth' });
  if ($('pane-str').hidden) return;
  const panel = document.querySelector('.panel');
  const inPanel = getComputedStyle(panel).overflowY !== 'visible' && panel.scrollHeight > panel.clientHeight + 1;
  if (inPanel) panel.scrollTo({ top: 0, behavior: 'smooth' });
  else {
    // phone: the page scrolls; bring the top of the panel (tabs + first line of the chart) just under the top bar
    const y = panel.getBoundingClientRect().top + window.scrollY - (document.querySelector('.top').offsetHeight || 0);
    if (window.scrollY > y) window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  }
}
$('stopBtn').onclick = stopToStart;
$('restartBtn').onclick = restart;
$('loopBtn').onclick = () => {
  const order = UI.range ? ['off', 'all', 'range'] : ['off', 'all'];
  UI.loop = order[(order.indexOf(UI.loop) + 1) % order.length];
  renderLoop(); savePrefs(); renderGrid();
  if (!P.playing) restAll(); else { P.plan = null; renderHelp(); }
};
const setTempo = v => { prefs().tempo = Math.max(30, Math.min(320, Math.round(v))); saveS(); renderTempo(); };
$('tMinus').onclick = () => setTempo(tempo() - 1);
$('tPlus').onclick = () => setTempo(tempo() + 1);
// press on the bpm number and drag: up = faster, down = slower, in steps of 5
(() => {
  const el = $('tempoOut'); let d = null;
  el.addEventListener('pointerdown', e => { d = { y: e.clientY, v: tempo(), id: e.pointerId }; el.setPointerCapture(e.pointerId); el.classList.add('dragging'); e.preventDefault(); });
  el.addEventListener('pointermove', e => { if (!d || e.pointerId !== d.id) return; const steps = Math.trunc((d.y - e.clientY) / 14); setTempo(d.v + steps * 5); });
  const end = () => { d = null; el.classList.remove('dragging'); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
})();
$('tempoRange').oninput = e => setTempo(+e.target.value);
const HL_NEXT = ['Esborrona la meitat dels acords', 'Amaga els acords', 'Mostra els acords'];
function paintHelpBtn() {
  const b = $('helpBtn'), t = HL_NEXT[UI.hl];
  b.dataset.hl = String(UI.hl);
  b.setAttribute('aria-pressed', String(UI.help)); b.setAttribute('aria-label', t); b.title = t + ' (A)';
}
/** The eye: all the chords → every other chord blurred (to make you remember it) → no chords → all again. */
function toggleHelp() {
  UI.hl = (UI.hl + 1) % 3; UI.help = UI.hl < 2;
  paintHelpBtn(); $('help').classList.toggle('off', !UI.help); renderHelp();
  track('ull-' + UI.hl);
}
paintHelpBtn();
$('helpBtn').onclick = toggleHelp;
$('chickenChk').onchange = e => { S.chicken = e.target.checked; saveS(); renderHelp(); };
$('themeBtn').onclick = () => { S.theme = effTheme() === 'dark' ? 'light' : 'dark'; saveS(); applyTheme(); };
function showPane(id) {
  document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-selected', String(x.dataset.pane === id)));
  document.querySelectorAll('.pane').forEach(p => { p.hidden = p.id !== id; });
  if (id === 'pane-str') fitScore($('grid'));
}
const mainPane = () => (S.mode === 'substi' ? 'pane-sub' : 'pane-arp');
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => showPane(b.dataset.pane));

/* ---------------- modes: digi (arpeggio digits) and substi (chord substitutions) ---------------- */
function applyMode(animate) {
  const sub = S.mode === 'substi';
  document.documentElement.classList.toggle('substi', sub);
  // the count-in dots: over the first line of the substi chart, or back in their place on the stage
  if (sub) $('subWrap').prepend($('progress')); else $('help').after($('progress'));   // under the chords
  $('modeSw').setAttribute('aria-checked', String(sub));
  $('modeLbl').textContent = sub ? 'substitucions' : 'digitacions';
  if (animate) {
    for (const [el, c] of [[$('brand'), 'spin'], [$('modeSw'), 'moving'], [$('modeLbl'), 'swap']]) { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); }
  }
}
$('modeSw').onclick = () => {
  stop();
  S.mode = S.mode === 'substi' ? 'digi' : 'substi'; saveS();
  track('mode-' + S.mode);
  applyMode(true);
  loadSong(S.mode === 'substi' ? S.subSongId : S.songId);
  showPane(mainPane());
  nudgeHelp();
};
$('brand').addEventListener('animationend', () => $('brand').classList.remove('spin'));
$('modeLbl').addEventListener('animationend', () => $('modeLbl').classList.remove('swap'));
$('modeSw').addEventListener('animationend', e => { if (!e.target.closest('.mdigi') || e.target.classList.contains('n3')) setTimeout(() => $('modeSw').classList.remove('moving'), 350); });
// the Substitucions pane: three menus (what substitution, on which chord, where it can appear), the list of the active
// ones, and whether each key / each lap gets the same substitution or a different one
const SUB_DEG_NAMES = { ii: 'ii', V: 'V', I: 'I' };
const SUB_VARY = [['same', 'La mateixa'], ['key', 'Diferent a cada to'], ['lap', 'Diferent a cada volta']];
/** The substitute shown under every chord (null where there is none). */
function currentSubs() {
  const c = subCandidates(seq.E.map(e => e.label), S.subRules);
  const out = pickSubs(c, S.subVary, S.subVary === 'lap' ? UI.subLap || 1 : 0);
  if (S.subVary === 'same' && song.subRoleEdits) {
    // with "La mateixa", a substitute edited by hand is the same in every key: kept as an interval from its chord
    const labels = seq.E.map(e => e.label), roles = findRoles(labels).roles;
    roles.forEach((r, i) => {
      const e = r && song.subRoleEdits[r]; if (!e) return;
      out[i] = e.q == null ? null : substitute(labels[i].replace(/^([A-G][b#]?)[^/]*/, '$1') + e.q, e.shift);
    });
  }
  // a chord repeated in the next bar (%) keeps the substitute of the bar it repeats, unless it is edited by hand
  const head = findRoles(seq.E.map(e => e.label)).head;
  head.forEach((h, i) => { if (h !== i) out[i] = out[h]; });
  for (const [i, l] of Object.entries(song.subEdits || {})) if (out[i] !== undefined) out[i] = l || null;   // edited by hand
  // «Dues per compàs»: a second substitute for the second half of the bar, another of the chord's options (a different root)
  out.two = out.map((a, i) => {
    if (!S.subTwo || !a) return null;
    const list = c[head[i]].list, ra = (parseChord(a) || {}).root, k = list.indexOf(a);
    for (let n = 1; n <= list.length; n++) { const b = list[((k < 0 ? 0 : k) + n) % list.length]; if ((parseChord(b) || {}).root !== ra) return b; }
    return null;
  });
  return out;
}
function subExample(r) {
  const labels = seq ? seq.E.map(e => e.label) : [];
  if (r.t === 'do') {
    const c = subCandidates(labels, [r]), i = c.findIndex(x => x.list.length);
    return i < 0 ? '' : `${pretty(tp(labels[i]))} → ${pretty(tp(c[i].list[0]))}`;
  }
  const i = findRoles(labels).roles.indexOf(r.d);
  if (i < 0) return '';
  const out = ruleShifts(r).map(sh => substitute(labels[i], sh)).filter(Boolean).map(x => pretty(tp(x)));
  return out.length ? `${pretty(tp(labels[i]))} → ${out.join(' / ')}` : '';
}
function renderSubPane() {
  const fill = (id, opts, def) => { const v = $(id).value || def; $(id).innerHTML = opts.map(([k, n]) => `<option value="${k}">${n}</option>`).join(''); $(id).value = v; };
  setSeg('subKind', S.subKind || 'rel');
  const dm = S.subKind === 'do';
  $('subRelBox').hidden = dm; $('subDoBox').hidden = !dm;
  fill('subType', SUB_TYPES.map(x => [x[0], x[1]]), 'tri');
  fill('subDir', SUB_DIRS, 'up');
  $('subDirBox').hidden = !SUB_TYPES.find(x => x[0] === $('subType').value)[2];   // the tritone has no direction
  fill('subDeg', SUB_DEGREES.map(d => [d, SUB_DEG_NAMES[d]]), 'V');
  if (!$('subWhere').dataset.value) setMsel($('subWhere'), $('subDeg').value);
  if (!$('subDoWhere').dataset.value) setMsel($('subDoWhere'), 'ii');
  $('subList').innerHTML = S.subRules.length ? S.subRules.map((r, k) => {
    const e = subExample(r);
    let txt;
    if (r.t === 'do') {
      const rel = doAsInterval(r);
      txt = rel ? `<b>${esc(rel)}</b> del <b>${r.w}</b> al <b>${r.w}</b>` : `<b>${esc(pretty(r.chord))}</b> en Do ` + (r.w === 'all' ? 'a <b>tots</b>' : `al <b>${whereName(r.w)}</b>`);
    } else txt = `<b>${esc(ruleName(r))}</b> del <b>${SUB_DEG_NAMES[r.d]}</b>` + (r.w === 'all' ? ' a <b>tots</b>' : ` al <b>${whereName(r.w)}</b>`);
    if (k === UI.subEditK) return subEditForm(r, k);
    return `<div class="subitem"><button class="t" data-subedit="${k}" title="Toca per canviar-la">${txt}</button>${e ? `<span class="ex">${esc(e)}</span>` : ''}<button class="iconbtn" data-subdel="${k}" aria-label="Treu" title="Treu"><svg class="ico" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
  }).join('') : '<div class="exempty">Encara no n\'hi ha cap. Tria-la a dalt i prem «Afegeix».</div>';
  $('subClear').hidden = $('subSave').hidden = !S.subRules.length;
  $('setsLbl').textContent = S.subSetName || 'Sense set';
  $('setsBtn').classList.toggle('on', !!S.subSetName);
  $('subVary').innerHTML = SUB_VARY.map(([k, n]) => `<button data-v="${k}">${n}</button>`).join('');
  setSeg('subVary', S.subVary);
  $('subLapOpts').hidden = S.subVary !== 'lap';
  $('subEveryOut').textContent = S.subEvery;
  $('subEveryLbl').textContent = S.subEvery === 1 ? 'volta' : 'voltes';
  $('subAheadChk').checked = !!S.subAhead;
  $('subTwoChk').checked = !!S.subTwo;
}
$('subKind').onclick = e => { const v = e.target.closest('button')?.dataset.v; if (!v) return; S.subKind = v; saveS(); renderSubPane(); };
const subsChanged = (keepName = false) => { UI.subEditK = null; if (!keepName) S.subSetName = ''; saveS(); renderSubPane(); renderGrid(); };
$('subDoAdd').onclick = () => {
  const v = $('subDoIn').value.trim().replace(/^[a-g]/, c => c.toUpperCase()).replace(/♭/g, 'b').replace(/♯/g, '#').replace(/Δ/g, '^').replace(/ø/g, 'h').replace(/°/g, 'o').replace(/−/g, '-').replace(/\s+/g, '');
  if (!parseChord(v)) { toast('No reconec aquest acord. Escriu-lo en Do, per exemple Fm7 o D♭7.', true); $('subDoIn').focus(); return; }
  const r = { t: 'do', chord: v, w: $('subDoWhere').dataset.value };
  if (!S.subRules.some(x => x.t === 'do' && x.chord === r.chord && x.w === r.w)) { snap(); S.subRules.push(r); }
  $('subDoIn').value = ''; subsChanged();
};
$('subDoIn').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('subDoAdd').click(); } };
$('subClear').onclick = () => {
  if (!$('subClear').classList.contains('danger')) { $('subClear').classList.add('danger'); $('subClear').textContent = 'Segur? Toca un altre cop'; setTimeout(() => { $('subClear').classList.remove('danger'); $('subClear').textContent = 'Esborra-les totes'; }, 3000); return; }
  snap(); S.subRules = []; $('subClear').classList.remove('danger'); $('subClear').textContent = 'Esborra-les totes'; subsChanged();
};
// a random handful of substitutions, as if picked by hand (never the ones that are already there)
$('subRandom').onclick = () => {
  const now = JSON.stringify(S.subRules);
  let r = randomRules();
  for (let k = 0; k < 5 && JSON.stringify(r) === now; k++) r = randomRules();
  snap(); S.subRules = r; subsChanged();
};
$('subSave').onclick = () => { $('subSaveRow').hidden = false; $('subSetName').focus(); };
$('subSetOk').onclick = () => {
  const name = $('subSetName').value.trim();
  if (!name) { $('subSetName').focus(); return; }
  saveSet(name);
  $('subSetName').value = ''; $('subSaveRow').hidden = true;
};
$('subSetName').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('subSetOk').click(); } if (e.key === 'Escape') $('subSaveRow').hidden = true; };
function saveSet(name) {
  name = capFirst(name);
  S.subSets = (S.subSets || []).filter(x => x.name !== name).concat([{ name, rules: S.subRules.map(r => ({ ...r })) }]);
  S.subSetName = name; subsChanged(true); renderSets(); toast(`Set «${name}» desat.`);
}
// the sets of substitutions: a list like the exercises one, for every exercise
function renderSets() {
  const sets = S.subSets || [];
  const BIN = '<svg class="ico" viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>';
  const SHARE = '<svg class="ico" viewBox="0 0 24 24"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 13v6h14v-6"/></svg>';
  $('setList').innerHTML = sets.length ? sets.map((x, k) => {
    const cur = x.name === S.subSetName;
    const what = x.rules.map(r => (r.t === 'do' ? (doAsInterval(r) || pretty(r.chord)) : ruleName(r)) + ' ' + (r.t === 'do' ? '' : r.d + '→') + (r.w === 'all' ? 'tots' : whereName(r.w).replace(/ /g, ''))).join(' · ');
    return `<div class="excard ${cur ? 'cur' : ''}"><span class="stripe"></span><button class="open" data-setload="${k}">${cur ? '<span class="now">Ara fas servir</span>' : ''}<span class="ttl">${esc(x.name)}</span><span class="meta">${esc(what)}</span></button>`
      + `<span class="acts"><button class="iconbtn" data-setshare="${k}" aria-label="Comparteix «${esc(x.name)}»" title="Comparteix">${SHARE}</button><button class="iconbtn" data-setdel="${k}" aria-label="Esborra «${esc(x.name)}»" title="Esborra">${BIN}</button></span></div>`;
  }).join('') : '<div class="exempty">Encara no tens cap set. Posa les substitucions que vulguis, escriu un nom a dalt i prem «Desa».</div>';
}
$('setsBtn').onclick = () => { renderSets(); $('setSheet').hidden = false; };
$('setClose').onclick = () => { $('setSheet').hidden = true; };
$('setSheet').onclick = e => { if (e.target === $('setSheet')) $('setSheet').hidden = true; };
$('setNameOk').onclick = () => {
  const name = $('setNameNew').value.trim();
  if (!name) { $('setNameNew').focus(); return; }
  if (!S.subRules.length) { toast('Primer afegeix alguna substitució.', true); return; }
  $('setNameNew').value = ''; saveSet(name);
};
$('setNameNew').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('setNameOk').click(); } };
/* Sharing a set: a link to the app that carries it (name and rules). Whoever opens it gets the set added to theirs;
   the link (or a .json file) can also be pasted, chosen or dropped in the sets sheet. */
const SHARE_BASE = 'https://dudutorne.github.io/jazzdojo/';
const b64e = str => btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = str => decodeURIComponent(escape(atob(str.replace(/-/g, '+').replace(/_/g, '/'))));
const setLink = x => SHARE_BASE + '#set=' + b64e(JSON.stringify({ n: x.name, r: x.rules }));
/** A set read from a link, a link's #set= part or a .json file's text; null when it isn't one. */
function readSet(text) {
  try {
    text = String(text).trim();
    const m = /#set=([A-Za-z0-9_-]+)/.exec(text);
    const o = JSON.parse(m ? b64d(m[1]) : text);
    const name = String(o.n || o.name || '').trim().slice(0, 40), rules = (o.r || o.rules || []).map(normRule).filter(Boolean);
    return name && rules.length ? { name: capFirst(name), rules } : null;
  } catch (e) { return null; }
}
function importSet(x) {
  if (!x) { toast('Això no sembla un set de JazzDojo.', true); return false; }
  const sets = S.subSets || (S.subSets = []);
  const same = sets.find(y => y.name === x.name);
  if (same && JSON.stringify(same.rules) === JSON.stringify(x.rules)) { toast(`Ja tens el set «${x.name}».`); return true; }
  let name = x.name;
  for (let k = 2; sets.some(y => y.name === name); k++) name = `${x.name} (${k})`;
  sets.push({ name, rules: x.rules }); saveS(); renderSets(); toast(`Set «${name}» importat.`);
  return true;
}
async function shareSet(x) {
  const url = setLink(x);
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: `JazzDojo · ${x.name}`, text: `Set de substitucions «${x.name}»`, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('Enllaç copiat. Qui l\'obri tindrà el set.'); }
  catch (e) { window.prompt('Copia aquest enllaç:', url); }
}
$('setImport').onclick = () => { $('setImportRow').hidden = !$('setImportRow').hidden; if (!$('setImportRow').hidden) $('setImportIn').focus(); };
$('setImportOk').onclick = () => { if (importSet(readSet($('setImportIn').value))) { $('setImportIn').value = ''; $('setImportRow').hidden = true; } };
$('setImportIn').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('setImportOk').click(); } };
$('setImportFile').onchange = async e => { const f = e.target.files[0]; if (f) importSet(readSet(await f.text())); e.target.value = ''; };
{
  const sheet = document.querySelector('#setSheet .sheet');
  sheet.addEventListener('dragover', e => { e.preventDefault(); sheet.classList.add('dropping'); });
  sheet.addEventListener('dragleave', e => { if (!sheet.contains(e.relatedTarget)) sheet.classList.remove('dropping'); });
  sheet.addEventListener('drop', async e => {
    e.preventDefault(); sheet.classList.remove('dropping');
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    importSet(readSet(f ? await f.text() : e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')));
  });
}
$('setList').onclick = e => {
  const sh = e.target.closest('[data-setshare]');
  if (sh) { shareSet(S.subSets[+sh.dataset.setshare]); return; }
  const l = e.target.closest('[data-setload]'), d = e.target.closest('[data-setdel]');
  if (l) {
    snap(); const x = S.subSets[+l.dataset.setload]; S.subRules = x.rules.map(normRule).filter(Boolean); S.subSetName = x.name;
    subsChanged(true); $('setSheet').hidden = true; toast(`Set «${x.name}» carregat.`);
  }
  if (d) {
    if (!d.classList.contains('danger')) { d.classList.add('danger'); toast('Toca la paperera un altre cop per esborrar el set.'); return; }
    const x = S.subSets.splice(+d.dataset.setdel, 1)[0];
    if (x && x.name === S.subSetName) S.subSetName = '';
    saveS(); renderSubPane(); renderSets();
  }
};
$('subType').onchange = renderSubPane;
$('subDir').onchange = renderSubPane;
$('subDeg').onchange = () => { setMsel($('subWhere'), $('subDeg').value); renderSubPane(); };
/* Undo (⌘Z / Ctrl+Z): the chords, the substitutes edited by hand and the substitution rules, as they were before each change. */
const undoStack = [], redoStack = [];
const stateNow = () => JSON.stringify({ id: song.id, events: song.events, subEdits: song.subEdits || null, subRoleEdits: song.subRoleEdits || null, rules: S.subRules, setName: S.subSetName || '' });
function snap() {
  undoStack.push(stateNow()); redoStack.length = 0;
  if (undoStack.length > 60) undoStack.shift();
}
function restoreState(raw) {
  const x = JSON.parse(raw), sg = library.find(q => q.id === x.id);
  if (sg) {
    const sameShape = sg === song && sg.events.length === x.events.length;
    sg.events = x.events;
    if (x.subEdits) sg.subEdits = x.subEdits; else delete sg.subEdits;
    if (x.subRoleEdits) sg.subRoleEdits = x.subRoleEdits; else delete sg.subRoleEdits;
    if (sameShape) x.events.forEach((e, i) => { const E = seq.E[i]; if (E && E.label !== e.label) { E.label = e.label; E.chord = parseChord(e.label); } });
    else if (sg === song) loadSong(song.id);
  }
  S.subRules = x.rules; S.subSetName = x.setName;
  saveLib(); saveS(); closeChordEdit(); renderSubPane(); renderGrid();
  if (!P.playing) restAll();
}
function undo() {
  if (!undoStack.length) { toast('No hi ha res per desfer.'); return; }
  redoStack.push(stateNow()); restoreState(undoStack.pop()); toast('Desfet.');
}
function redo() {
  if (!redoStack.length) { toast('No hi ha res per refer.'); return; }
  undoStack.push(stateNow()); restoreState(redoStack.pop()); toast('Refet.');
}
document.addEventListener('keydown', e => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k !== 'z' && k !== 'y') return;
  if (e.target.closest && e.target.closest('input,textarea')) return;   // the text boxes keep their own undo
  e.preventDefault();
  if (k === 'y' || e.shiftKey) redo(); else undo();
});
$('subAdd').onclick = () => {
  const t = $('subType').value, ty = SUB_TYPES.find(x => x[0] === t);
  const r = { t, dir: ty[2] ? $('subDir').value : null, d: $('subDeg').value, w: $('subWhere').dataset.value };
  if (!S.subRules.some(x => x.t === r.t && x.dir === r.dir && x.d === r.d && x.w === r.w)) { snap(); S.subRules.push(r); S.subSetName = ''; saveS(); }
  renderSubPane(); renderGrid();
};
/* «On apareix»: a menu with the three chords of the ii–V–I, each ticked on its own (one, two or all three). It stays
   open while you tick; «Afegeix» (or a tap outside) closes it. */
const MSEL_ARROW = '<svg viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5"/></svg>';
const mselName = w => whereList(w).join(' + ');
function mselInner(w) {
  const on = whereList(w);
  return `<button type="button" class="mselbtn" aria-haspopup="true" aria-expanded="false"><span class="mselv">${mselName(w)}</span>${MSEL_ARROW}</button>`
    + `<div class="msellist" role="menu" hidden>${SUB_DEGREES.map(k => `<button type="button" role="menuitemcheckbox" data-o="${k}" aria-checked="${on.includes(k)}">${SUB_DEG_NAMES[k]}</button>`).join('')}</div>`;
}
function setMsel(el, w) { el.dataset.value = w; el.innerHTML = mselInner(w); }
const mselLabel = (f, w) => `<label class="where"><span>On apareix</span><div class="msel" data-f="${f}" data-value="${w}">${mselInner(w)}</div></label>`;
function closeMsels(except) {
  document.querySelectorAll('.msel.open').forEach(m => { if (m !== except) { m.classList.remove('open'); m.querySelector('.msellist').hidden = true; m.querySelector('.mselbtn').setAttribute('aria-expanded', 'false'); } });
}
document.addEventListener('click', e => {
  const m = e.target.closest('.msel');
  closeMsels(m);
  if (!m) return;
  e.preventDefault();
  const list = m.querySelector('.msellist');
  if (e.target.closest('.mselbtn')) {
    const open = list.hidden;
    list.hidden = !open; m.classList.toggle('open', open); m.querySelector('.mselbtn').setAttribute('aria-expanded', String(open));
    return;
  }
  const o = e.target.closest('[data-o]'); if (!o) return;
  const on = whereList(m.dataset.value), i = on.indexOf(o.dataset.o);
  if (i >= 0) { if (on.length === 1) return; on.splice(i, 1); } else on.push(o.dataset.o);   // at least one stays ticked
  const w = whereOf(on);
  m.dataset.value = w;
  m.querySelector('.mselv').textContent = mselName(w);
  m.querySelectorAll('[data-o]').forEach(b => b.setAttribute('aria-checked', String(whereList(w).includes(b.dataset.o))));
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.querySelector('.msel.open')) { e.stopPropagation(); closeMsels(); } }, true);
/* An active substitution, opened to change it by hand: the same menus as «Afegeix» (or the chord in C), filled in. */
function subEditForm(r, k) {
  const opt = (list, v) => list.map(([a, n]) => `<option value="${a}" ${a === v ? 'selected' : ''}>${n}</option>`).join('');
  const sel = (cls, lbl, list, v) => `<label class="${cls}"><span>${lbl}</span><select data-f="${cls}">${opt(list, v)}</select></label>`;
  const body = r.t === 'do'
    ? `<label class="wide"><span>Acord en Do</span><input data-f="chord" value="${esc(pretty(r.chord))}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>`
      + mselLabel('where', r.w)
    : sel('type', 'Substitució', SUB_TYPES.map(x => [x[0], x[1]]), r.t)
      + (SUB_TYPES.find(x => x[0] === r.t)[2] ? sel('dir', 'Direcció', SUB_DIRS, r.dir || 'up') : '')
      + sel('deg', 'De quin acord', SUB_DEGREES.map(d => [d, SUB_DEG_NAMES[d]]), r.d)
      + mselLabel('where', r.w);
  return `<div class="subitem editing" data-k="${k}"><div class="subform">${body}</div>`
    + `<div class="subeditbtns"><button class="secondary" data-subcancel>Cancel·la</button><button class="primary" data-subok="${k}">Desa</button></div></div>`;
}
/** The rule the open form describes (null if the chord in C can't be read). */
function readSubEdit(box, old) {
  const f = n => box.querySelector(`[data-f="${n}"]`);
  if (old.t === 'do') {
    const v = f('chord').value.trim().replace(/^[a-g]/, c => c.toUpperCase()).replace(/♭/g, 'b').replace(/♯/g, '#').replace(/Δ/g, '^').replace(/ø/g, 'h').replace(/°/g, 'o').replace(/−/g, '-').replace(/\s+/g, '');
    return parseChord(v) ? { t: 'do', chord: v, w: f('where').dataset.value } : null;
  }
  const t = f('type').value, ty = SUB_TYPES.find(x => x[0] === t);
  return { t, dir: ty[2] ? (f('dir') ? f('dir').value : 'up') : null, d: f('deg').value, w: f('where').dataset.value };
}
$('subList').onchange = e => {
  // changing the kind of substitution: the direction menu comes or goes (the tritone has none)
  const box = e.target.closest('.subitem.editing');
  if (!box || e.target.dataset.f !== 'type') return;
  const k = +box.dataset.k, r = readSubEdit(box, S.subRules[k]);
  box.outerHTML = subEditForm(r, k);
};
$('subList').onkeydown = e => {
  const box = e.target.closest('.subitem.editing'); if (!box) return;
  if (e.key === 'Enter') { e.preventDefault(); box.querySelector('[data-subok]').click(); }
  if (e.key === 'Escape') { UI.subEditK = null; renderSubPane(); }
};
$('subList').onclick = e => {
  // the whole box opens it (except the cross that removes it)
  const item = e.target.closest('.subitem:not(.editing)');
  const ed = e.target.closest('[data-subedit]') || (item && !e.target.closest('[data-subdel]') ? item.querySelector('[data-subedit]') : null);
  if (ed) { UI.subEditK = +ed.dataset.subedit; renderSubPane(); const f = $('subList').querySelector('.editing select, .editing input'); if (f) f.focus(); return; }
  if (e.target.closest('[data-subcancel]')) { UI.subEditK = null; renderSubPane(); return; }
  const ok = e.target.closest('[data-subok]');
  if (ok) {
    const k = +ok.dataset.subok, box = ok.closest('.subitem'), r = readSubEdit(box, S.subRules[k]);
    if (!r) { toast('No reconec aquest acord. Escriu-lo en Do, per exemple Fm7 o D♭7.', true); box.querySelector('[data-f="chord"]').focus(); return; }
    UI.subEditK = null;
    if (JSON.stringify(r) !== JSON.stringify(S.subRules[k])) { snap(); S.subRules[k] = r; subsChanged(); } else renderSubPane();
    return;
  }
  const b = e.target.closest('[data-subdel]'); if (!b) return;
  UI.subEditK = null;
  snap(); S.subRules.splice(+b.dataset.subdel, 1); S.subSetName = ''; saveS(); renderSubPane(); renderGrid();
};
$('subVary').onclick = e => {
  const v = e.target.closest('button')?.dataset.v; if (!v) return;
  S.subVary = v; UI.subLap = 1;
  if (v === 'lap' && (S.reps || 1) === 1) { S.reps = 3; renderReps(); }   // a new substitution each lap: three laps to start with
  saveS(); renderSubPane(); renderGrid();
};
const subEvery = d => { S.subEvery = Math.max(1, Math.min(16, (S.subEvery || 1) + d)); saveS(); renderSubPane(); };
$('subEveryMinus').onclick = () => subEvery(-1);
$('subEveryPlus').onclick = () => subEvery(1);
$('subAheadChk').onchange = e => { S.subAhead = e.target.checked; saveS(); };
$('subTwoChk').onchange = e => { S.subTwo = e.target.checked; saveS(); renderGrid(); };
const segVal = e => e.target.closest('button')?.dataset.v;
$('srcSeg').onclick = e => { const v = segVal(e); if (!v) return; S.source = v; saveS(); arpsChanged(); renderArpPane(); };
$('showAccChk').onchange = e => { S.showAcc = e.target.checked; saveS(); UI.tileW = 0; P.shownKey = null; renderRows(); paintDigits(); };
$('orderSeg').onclick = e => { const v = segVal(e); if (!v) return; S.order = v; saveS(); arpsChanged(); renderArpPane(); };
$('changeSeg').onclick = e => { const v = segVal(e); if (!v) return; S.change = v; saveS(); renderArpPane(); if (P.playing) seq.forceSlot = true; else restAll(); };
$('lapsSeg').onclick = e => { const v = segVal(e); if (!v) return; S.laps = v; saveS(); renderArpPane(); if (P.playing) P.plan = null; else restAll(); };
$('degChips').onclick = e => {
  const d = +e.target.closest('button')?.dataset.d; if (!d) return;
  S.degrees = S.degrees.includes(d) ? S.degrees.filter(x => x !== d) : [...S.degrees, d].sort((a, b) => a - b);
  if (S.degrees.length < 2) S.degrees = [1, 3];
  S.len = S.degrees.length; saveS(); renderArpPane(); arpsChanged();
};
$('lenMinus').onclick = () => { S.len = Math.max(2, S.len - 1); saveS(); renderArpPane(); arpsChanged(); };
$('lenPlus').onclick = () => { S.len = Math.min(12, S.len + 1); saveS(); renderArpPane(); arpsChanged(); };
function stepEvery(dir) {
  S.every[S.change] = Math.max(1, Math.min(S.change === 'beats' ? 32 : 16, S.every[S.change] + dir));
  saveS(); renderArpPane();
  if (P.playing) P.plan = null; else restAll();
}
$('everyMinus').onclick = () => stepEvery(-1);
$('everyPlus').onclick = () => stepEvery(1);
$('leadMinus').onclick = () => { S.leadBeats = Math.max(0, S.leadBeats - 0.5); saveS(); renderArpPane(); };
$('leadPlus').onclick = () => { S.leadBeats = Math.min(8, S.leadBeats + 0.5); saveS(); renderArpPane(); };
// pattern sets
const curSet = () => S.sets.find(x => x.id === S.setId) || S.sets[0];
$('setSel').onchange = e => { S.setId = e.target.value; saveS(); renderArpPane(); arpsChanged(); };
$('setNew').onclick = () => { const s = { id: uid(), name: 'Conjunt ' + (S.sets.length + 1), text: curSet().text }; S.sets.push(s); S.setId = s.id; saveS(); renderArpPane(); $('setName').focus(); $('setName').select(); };
$('setDel').onclick = e => {
  const b = e.currentTarget;
  if (S.sets.length <= 1) { b.textContent = 'És l\'únic'; setTimeout(() => { b.textContent = 'Esborra'; }, 1500); return; }
  if (!b.classList.contains('danger')) { b.classList.add('danger'); b.textContent = 'Segur?'; setTimeout(() => { b.classList.remove('danger'); b.textContent = 'Esborra'; }, 2500); return; }
  S.sets = S.sets.filter(x => x.id !== S.setId); S.setId = S.sets[0].id; saveS(); b.classList.remove('danger'); b.textContent = 'Esborra'; renderArpPane(); arpsChanged();
};
$('setName').oninput = e => { curSet().name = e.target.value || 'Sense nom'; saveS(); const o = $('setSel').selectedOptions[0]; if (o) o.textContent = curSet().name; };
let patT = 0;
$('patterns').oninput = e => { curSet().text = e.target.value; saveS(); clearTimeout(patT); patT = setTimeout(() => { arpsChanged(); renderArpPane(); }, 400); };
// sound
// each style starts with its usual harmony instrument: guitar for bossa, piano for the rest
const STYLE_HARMONY = { swing: 'piano', bossa: 'guitar', even: 'piano', ballad: 'piano' };
$('styleSeg').onclick = e => { const v = segVal(e); if (!v) return; prefs().style = v; if (v === 'even') S.harmonyPop = STYLE_HARMONY.even; else S.harmony = STYLE_HARMONY[v]; saveS(); renderSoPane(); renderHead(); if (audio.ctx) ensureSamples(); };
$('harmSeg').onclick = e => { const v = segVal(e); if (!v) return; if (isPop()) S.harmonyPop = v; else S.harmony = v; saveS(); setSeg('harmSeg', v); if (audio.ctx) ensureSamples(); renderSoundStatus(); };
$('countSeg').onclick = e => { const v = segVal(e); if (v == null) return; S.countBars = +v; saveS(); setSeg('countSeg', v); };
$('cxSeg').onclick = e => { const v = segVal(e); if (v == null) return; S.complexity = +v; saveS(); setSeg('cxSeg', v); };
$('mixer').oninput = e => { const k = e.target.dataset.k; if (!k) return; S.vol[k] = e.target.value / 100; $('o-' + k).textContent = e.target.value; audio.setVolumes(S.vol); saveS(); };
audio.setVolumes(S.vol);
// structure
$('meterSel').onchange = e => { stop(); song.meter = parseMeter(e.target.value); saveLib(); buildSeq(); restAll(); renderAll(); };
$('groupSel').onchange = e => { song.meter = { ...song.meter, groups: e.target.value.split(',').map(Number) }; saveLib(); if (seq) seq.song.meter = song.meter; renderHead(); };
$('bigBtn').onclick = () => { $('bigScore').hidden = false; renderGrid(); };
/* Editing the chords right on the chart: the pencil turns edit mode on; then tapping a chord opens a little box to
   change it (Enter or ✓ saves, Esc closes). The full editor (name, metre, bars…) stays one tap away in «Més opcions». */
function setEditMode(on) {
  UI.edit = on; closeChordEdit();
  $('editBtn').setAttribute('aria-pressed', String(on)); $('subEditBtn').setAttribute('aria-pressed', String(on));
  document.querySelectorAll('.score').forEach(x => x.classList.toggle('editing', on));
  if (on) toast('Toca l\'acord que vols canviar.');
}
$('editBtn').onclick = () => setEditMode(!UI.edit);
$('subEditBtn').onclick = () => setEditMode(!UI.edit);
const subHideTip = () => { const t = S.subHide ? 'Mostra les substitucions (tecla A)' : 'Amaga les substitucions (tecla A)'; $('subHideBtn').title = t; $('subHideBtn').setAttribute('aria-label', t); };
$('subHideBtn').onclick = () => { S.subHide = !S.subHide; saveS(); $('subHideBtn').setAttribute('aria-pressed', String(!!S.subHide)); subHideTip(); renderGrid(); };
subHideTip();
$('soloBtn').onclick = () => { S.solo = !S.solo; saveS(); $('soloBtn').setAttribute('aria-pressed', String(!!S.solo)); renderSoPane(); if (S.solo && audio.ctx) audio.load('jguitar'); };
$('soloBtn').setAttribute('aria-pressed', String(!!S.solo));
$('subHideBtn').setAttribute('aria-pressed', String(!!S.subHide));
function closeChordEdit() { const b = $('chordEd'); if (b) b.remove(); document.querySelectorAll('.score .cell.edcell').forEach(c => c.classList.remove('edcell')); }
function openChordEdit(i, cell) {
  closeChordEdit();
  const ev = song.events[i]; if (!ev) return;
  document.querySelectorAll(`.score .cell[data-i="${i}"]`).forEach(c => c.classList.add('edcell'));
  const box = document.createElement('div');
  box.id = 'chordEd'; box.className = 'chorded';
  const sub = S.mode === 'substi', curSub = sub ? currentSubs()[i] : null;
  box.innerHTML = `<form>${sub ? '<span class="edlbl">Acord</span>' : ''}<input id="chordIn" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Acord" value="${esc(ev.label ? pretty(tp(ev.label)) : '')}">`
    + (sub ? `<span class="edlbl">Substitució</span><input id="subIn" class="subin" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Substitució" placeholder="cap" value="${esc(curSub ? pretty(tp(curSub)) : '')}">` : '')
    + `<button class="pill round" type="submit" aria-label="Desa" title="Desa"><svg class="ico" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button></form>`
    + `<div class="chordmsg" hidden></div><button class="linkbtn" type="button" data-more>Més opcions</button>`;
  document.body.appendChild(box);
  const r = cell.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
  const x = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
  // below the chord when it is in the upper half of the screen, above it otherwise (the phone keyboard comes up from below)
  const below = r.top + r.height / 2 < window.innerHeight / 2 && r.bottom + 6 + h < window.innerHeight;
  const y = below ? r.bottom + 6 : Math.max(8, r.top - h - 6);
  box.style.left = x + 'px'; box.style.top = y + 'px';
  const inp = box.querySelector('input');
  // in substi mode the substitution is what you usually change: it is the one selected
  const first = box.querySelector('#subIn') || inp;
  first.focus(); first.select();
  box.querySelector('[data-more]').onclick = () => { closeChordEdit(); openEditor(song.id); };
  box.querySelector('form').onsubmit = e => {
    e.preventDefault();
    snap();
    const v = inp.value.trim();
    // the chart writes chords with symbols (B♭, Cø7, CΔ7); keep them in the plain form the rest of the app reads
    const plain = x => x.replace(/^[a-g]/, c => c.toUpperCase()).replace(/♭/g, 'b').replace(/♯/g, '#').replace(/Δ/g, '^').replace(/ø/g, 'h').replace(/°/g, 'o').replace(/−/g, '-').replace(/\s+/g, '');
    const bad = el => { const m = box.querySelector('.chordmsg'); m.hidden = false; m.textContent = 'No reconec aquest acord. Semidisminuït: Ch o Cm7b5.'; el.focus(); };
    const subIn = box.querySelector('#subIn');
    if (subIn) {
      // the substitute written by hand stays for this chord of this exercise (empty: none); back to the automatic one if it matches
      const sv0 = plain(subIn.value.trim()), sv = sv0 && parseChord(sv0) ? untp(sv0) : sv0;   // written as the player reads it
      if (sv && !parseChord(sv)) { bad(subIn); return; }
      // a repeated chord (%) belongs to the chord it repeats: with «the same for all» it changes that one, and all like it
      const fr = findRoles(seq.E.map(x => x.label)), role = fr.roles[fr.head[i]];
      if (sv !== (curSub || '') && S.subVary === 'same' && role) {
        // every key: the same interval from the chord, the same kind of chord
        const m = /^([A-G][b#]?)([^/]*)/.exec(sv), c0 = parseChord(ev.label);
        song.subRoleEdits ||= {};
        song.subRoleEdits[role] = sv ? { shift: (parseChord(sv).root - c0.root + 12) % 12, q: m[2] } : { q: null };
        if (song.subEdits) for (const [k] of Object.entries(song.subEdits)) if (fr.roles[fr.head[k]] === role) delete song.subEdits[k];
        saveLib();
      } else if (sv !== (curSub || '')) {
        song.subEdits ||= {};
        const auto = (() => { const e = song.subEdits[i]; delete song.subEdits[i]; const a = currentSubs()[i]; if (e !== undefined) song.subEdits[i] = e; return a; })();
        if ((auto || '') === sv) delete song.subEdits[i]; else song.subEdits[i] = sv;
        saveLib();
      }
    }
    if (ev.label && v === pretty(tp(ev.label))) { closeChordEdit(); renderGrid(); return; }
    const lab = untp(plain(v));
    const ch = parseChord(lab);
    if (!ch) { bad(inp); return; }
    ev.label = lab;
    // the chord that is playing (or the next one) changes at once, without stopping
    const E = seq.E[i]; if (E) { E.label = lab; E.chord = ch; }
    saveLib(); closeChordEdit(); renderGrid();
    if (!P.playing) restAll(); else { P.plan = null; renderHelp(); }
  };
  inp.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); closeChordEdit(); } };
}
document.addEventListener('pointerdown', e => { if ($('chordEd') && !e.target.closest('#chordEd') && !(UI.edit && e.target.closest('.score .cell'))) closeChordEdit(); }, true);
$('bigClose').onclick = () => { $('bigScore').hidden = true; };
$('bigDig').onclick = () => { S.bigDig = !S.bigDig; saveS(); renderGrid(); };
$('bigAll').onclick = () => { S.bigAll = !S.bigAll; saveS(); renderGrid(); };
const zoomBy = f => { S.bigZoom = Math.max(0.3, Math.min(1.8, (S.bigZoom || 1) * f)); saveS(); renderGrid(); };
$('zoomOut').onclick = () => zoomBy(1 / 1.15);
$('zoomIn').onclick = () => zoomBy(1.15);
/* "Escolta l'arpegi": five note values (drawn as notes: quarter, dotted eighth, eighth, dotted sixteenth, sixteenth;
   beats per note 1, 3/4, 1/2, 3/8, 1/4) and the eighth-note triplet (1/3 of a beat). Pressing one plays the arpeggios in it; pressing it again stops them. */
const noteSVG = (flags, dot, tri) => `<svg viewBox="0 0 20 28" aria-hidden="true">${tri ? '<text x="0.5" y="9.5" font-size="10" font-weight="700" font-family="system-ui,sans-serif">3</text>' : ''}<ellipse cx="7" cy="22.5" rx="4.7" ry="3.3" transform="rotate(-22 7 22.5)"/><rect x="10.3" y="3" width="1.5" height="19"/>`
  + Array.from({ length: flags }, (_, f) => `<path d="M11.8 ${3 + f * 5.5}c.4 3.6 5.6 4.4 4.4 10.2c-.3-3.4-2.2-4.6-4.4-5.2z"/>`).join('')
  + (dot ? '<circle cx="15.6" cy="23.2" r="1.7"/>' : '') + '</svg>';
const DURS = [[1, 'Negra', 0, 0], [0.75, 'Corxera amb punt', 1, 1], [0.5, 'Corxera', 1, 0], [1 / 3, 'Treset de corxeres', 1, 0, 1], [0.375, 'Semicorxera amb punt', 2, 1], [0.25, 'Semicorxera', 2, 0]];
function renderListen() {
  $('durSeg').innerHTML = DURS.map(([v, name, fl, dot, tri]) => `<button data-v="${v}" aria-pressed="${!!S.listen && S.arpDur === v}" aria-label="${name}" title="${name}">${noteSVG(fl, dot, tri)}</button>`).join('');
}
// a note value turns the arpeggio on in that value; pressing the one that is on turns it off
$('durSeg').onclick = e => {
  const v = segVal(e); if (!v) return;
  if (S.listen && S.arpDur === +v) S.listen = false; else { S.listen = true; S.arpDur = +v; if (audio.ctx) audio.load('vibes'); }
  saveS(); renderListen();
};
window.addEventListener('resize', () => { if (!$('bigScore').hidden) renderGrid(); else fitScore($('grid')); });

/* Chord grid gestures:
   tap → select the chord (shows a ▶ button that plays from there)
   double tap → leave the loop and stop if there is a range loop; otherwise play from that chord
   press-and-hold + drag (or mouse drag) → select a range, which loops straight away */
function playFrom(i) {
  if (UI.loop === 'range' && UI.range && (i < UI.range[0] || i > UI.range[1])) { UI.range = null; UI.loop = 'off'; renderLoop(); }
  UI.start = i; UI.sel = null; savePrefs();
  if (P.playing) stop();
  renderGrid();
  play();
}
const G = { down: null, timer: 0, dragging: false, a: -1, b: -1, lastTap: { i: -1, t: 0 } };
const cellAt = (x, y) => { const el = document.elementFromPoint(x, y); const c = el && el.closest('.score .cell'); return c ? +c.dataset.i : -1; };
function paintDrag() {
  const [a, b] = [Math.min(G.a, G.b), Math.max(G.a, G.b)];
  document.querySelectorAll('.score .cell').forEach(c => { const i = +c.dataset.i; c.classList.toggle('inrange', i >= a && i <= b); });
}
function startDrag() {
  G.dragging = true; document.querySelectorAll('.score').forEach(x => x.classList.add('dragging'));
  if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* ignore */ }
  paintDrag();
}
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('.score') || e.target.closest('.go')) return;
  const i = cellAt(e.clientX, e.clientY); if (i < 0) return;
  G.down = { x: e.clientX, y: e.clientY, id: e.pointerId, type: e.pointerType };
  G.a = G.b = i; G.dragging = false; G.cell = e.target.closest('.score .cell');
  clearTimeout(G.timer);
  if (UI.edit) return; // edit mode: a tap edits the chord; no range selection
  if (e.pointerType === 'mouse') { /* mouse: dragging starts as soon as it moves to another chord */ }
  else G.timer = setTimeout(() => { if (G.down) startDrag(); }, 320);
});
window.addEventListener('pointermove', e => {
  if (!G.down || e.pointerId !== G.down.id) return;
  const moved = Math.hypot(e.clientX - G.down.x, e.clientY - G.down.y);
  if (UI.edit) { if (moved > 10) G.down = null; return; }
  if (!G.dragging) {
    if (G.down.type === 'mouse') { const i = cellAt(e.clientX, e.clientY); if (i >= 0 && i !== G.a) startDrag(); else return; }
    else { if (moved > 10) { clearTimeout(G.timer); G.down = null; } return; } // a scroll, not a long press
  }
  const i = cellAt(e.clientX, e.clientY);
  if (i >= 0 && i !== G.b) { G.b = i; paintDrag(); }
});
// while dragging on touch screens, stop the page from scrolling
document.addEventListener('touchmove', e => { if (G.dragging) e.preventDefault(); }, { passive: false });
window.addEventListener('pointerup', e => {
  if (!G.down || e.pointerId !== G.down.id) return;
  clearTimeout(G.timer);
  const wasDrag = G.dragging;
  G.down = null; G.dragging = false; document.querySelectorAll('.score').forEach(x => x.classList.remove('dragging'));
  if (wasDrag) {
    const a = Math.min(G.a, G.b), b = Math.max(G.a, G.b);
    UI.range = [a, b]; UI.loop = 'range'; UI.start = a; UI.sel = null;
    savePrefs(); renderLoop(); renderGrid();
    if (!P.playing) restAll(); else { P.plan = null; renderHelp(); }
    return;
  }
  onTap(G.a);
});
window.addEventListener('pointercancel', () => { clearTimeout(G.timer); G.down = null; if (G.dragging) { G.dragging = false; document.querySelectorAll('.score').forEach(x => x.classList.remove('dragging')); renderGrid(); } });
/* The chord help: tapping a chord does what a tap on it in the chart does (it becomes the start, with its arpeggio). */
/** At rest, another chord as the start brings another arpeggio (not the one that was on screen). */
function newArpFor(i) {
  if (P.playing || i === UI.start) return;
  const old = arpAt(0).join(' ');
  for (let t = 0; t < 12; t++) { arps.reset(); if (arpAt(0).join(' ') !== old) break; }
}
function pickChord(i, j = 0) {
  // at rest, a chord further along brings the arpeggio it was going to have: it becomes the first one
  if (!P.playing && j > 0 && S.change === 'chord' && P.k === 0) { arpAt(j); arps.list.splice(0, j); arps.src.splice(0, j); }
  else newArpFor(i);
  UI.sel = i; UI.start = i; savePrefs();
  renderGrid();
  if (!P.playing) restAll();
}
$('chordView').onclick = e => {
  if (UI.chordDragged) { UI.chordDragged = false; return; }   // the end of a drag is not a tap
  const c = e.target.closest('[data-ci]'); if (c) pickChord(+c.dataset.ci, +c.dataset.cj);
};
/* Dragging the chord help (at rest) slides the chords along — the next ones come in from the right, or the earlier ones
   from the left — inside its box; letting go snaps to a chord, and the one on the left becomes the start. Stacked cards
   (phones) slide up and down. */
{
  const cv = $('chordView');
  let d = null;
  const card = (ix, w, vert) => {
    if (ix == null || ix < 0) return `<div class="c" style="${vert ? 'height' : 'width'}:${w}px"><div class="n">—</div></div>`;
    return `<div class="c${UI.hl === 1 && ix % 2 ? ' bl' : ''}" data-si="${ix}" style="${vert ? 'height' : 'width'}:${w}px;flex:none"><div class="n">${helpName(seq.E[ix].label)}</div></div>`;
  };
  const place = () => {
    const off = d.prev.length * d.size + d.delta - d.base;   // base: where the first chord already was, so nothing jumps
    d.track.style.transform = d.vert ? `translateY(${-off}px)` : `translateX(${-off}px)`;
    const k = Math.round(d.delta / d.size) + d.prev.length;   // the card on the left (or on top) is lit
    d.track.querySelectorAll('.c').forEach((c, j) => c.classList.toggle('cur', j === k));
  };
  cv.addEventListener('pointerdown', e => {
    if (P.playing || !seq || e.button || cv.classList.contains('strip')) return;
    const a = cv.children[0], b = cv.children[1];
    if (!a || !b) return;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(), vert = rb.top >= ra.bottom - 2;
    const size = vert ? rb.top - ra.top : rb.left - ra.left, cardW = vert ? rb.height : rb.width;
    const rc = cv.getBoundingClientRect(), base = vert ? ra.top - rc.top : ra.left - rc.left;
    d = { x: e.clientX, y: e.clientY, vert, size, cardW, base, from: (P.up || seq.upcoming(seq.startIndex(UI.start)))[0], delta: 0, moved: false, id: e.pointerId, box: cv.getBoundingClientRect() };
  });
  cv.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const delta = d.vert ? d.y - e.clientY : d.x - e.clientX;
    if (!d.moved) {
      if (Math.abs(delta) < 6) return;
      d.moved = true;
      try { cv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      // the strip: some chords before and many after, in a row that slides inside the box
      d.prev = []; for (let i = d.from - 1; i >= 0 && d.prev.length < 12; i--) d.prev.unshift(i);
      d.next = [d.from]; while (d.next.length < 40) { const nx = seq.nextIdx(d.next[d.next.length - 1]); if (nx == null || nx < 0) break; d.next.push(nx); }
      cv.style.height = d.box.height + 'px';
      cv.classList.add('strip', d.vert ? 'vert' : 'horiz');
      cv.innerHTML = `<div class="track">${[...d.prev, ...d.next].map(ix => card(ix, d.cardW, d.vert)).join('')}</div>`;
      d.track = cv.firstChild;
      d.track.style.gap = Math.max(0, d.size - d.cardW) + 'px';   // the same spacing as the chords at rest
      d.track.style.transition = 'none';
    }
    d.delta = Math.max(-d.prev.length * d.size, Math.min((d.next.length - 1) * d.size, delta));
    place();
  });
  const end = () => {
    if (!d) return;
    const was = d; d = null;
    if (!was.moved) return;
    UI.chordDragged = true; setTimeout(() => { UI.chordDragged = false; }, 60);
    const n = Math.max(-was.prev.length, Math.min(was.next.length - 1, Math.round(was.delta / was.size)));
    const first = n >= 0 ? was.next[n] : was.prev[was.prev.length + n];
    // snap smoothly to the chord, then it becomes the start
    was.delta = n * was.size;
    was.track.style.transition = 'transform .32s cubic-bezier(.2,.8,.25,1)';
    d = was; place(); d = null;
    setTimeout(() => {
      cv.classList.remove('strip', 'vert', 'horiz'); cv.style.height = '';
      if (first != null && first !== was.from) pickChord(first, n > 0 ? n : 0); else renderHelp();
    }, 340);
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
}
$('chordView').onkeydown = e => { const c = e.target.closest('[data-ci]'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); pickChord(+c.dataset.ci, +c.dataset.cj); } };
function onTap(i) {
  if (UI.edit) { const c = G.cell && +G.cell.dataset.i === i ? G.cell : document.querySelector(`.score .cell[data-i="${i}"]`); if (c) openChordEdit(i, c); return; }
  const now = performance.now();
  const dbl = G.lastTap.i === i && now - G.lastTap.t < 350;
  G.lastTap = { i, t: dbl ? 0 : now };
  if (dbl) {
    if (UI.loop === 'range' && UI.range) {
      UI.range = null; UI.loop = 'off'; UI.sel = null;
      savePrefs(); renderLoop(); stop(); renderGrid();
    } else playFrom(i);
    return;
  }
  newArpFor(i);
  UI.sel = i; UI.start = i; savePrefs();
  renderGrid();
  if (!P.playing) restAll();
}
document.addEventListener('click', e => { const g = e.target.closest('.score .go'); if (g) { e.stopPropagation(); playFrom(+g.dataset.go); } });
document.addEventListener('keydown', e => {
  const c = e.target.closest && e.target.closest('.score .cell'); if (!c) return;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (UI.edit) openChordEdit(+c.dataset.i, c); else playFrom(+c.dataset.i); }
});
document.addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,select') || !$('libSheet').hidden || !$('editSheet').hidden) return;
  if (e.key === 'Escape' && document.documentElement.classList.contains('scene')) { setScene(false); return; }
  if (e.code === 'Space') { e.preventDefault(); play(); }
  else if (e.key === 'Escape') stopToStart();
  else if ((e.key === 'f' || e.key === 'F') && S.mode !== 'substi' && !e.metaKey && !e.ctrlKey) setScene(!document.documentElement.classList.contains('scene'));
  else if (e.key === 'ArrowRight' && !P.playing) { e.preventDefault(); swipeChord(1); }
  else if (e.key === 'ArrowLeft' && !P.playing) { e.preventDefault(); swipeChord(-1); }
  else if (e.key === 'a' || e.key === 'A') { if (S.mode === 'substi') $('subHideBtn').click(); else toggleHelp(); }
  else if (e.key === 'r' || e.key === 'R') restart();
  else if (e.key === 'e' || e.key === 'E') setEditMode(!UI.edit);
  else if (e.key === 'ArrowUp') { e.preventDefault(); setTempo(tempo() + 1); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); setTempo(tempo() - 1); }
});

/* ---------------- library ---------------- */
const libF = { q: '', fam: null, level: null, std: false };
/* The jazz standards (the «Jazz 1460» playlist of iReal Pro): a folder in the exercise list, read only when it is opened
   or something is searched. Each entry is [title, composer, style, key, the song as it is in the iReal link]. */
let STD = null, stdLoading = null;
function loadStd() {
  if (STD || stdLoading) return stdLoading;
  stdLoading = fetch('standards.json').then(r => r.json()).then(a => { STD = a; renderLib(); }).catch(() => { stdLoading = null; });
  return stdLoading;
}
const stdNorm = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const stdHas = t => modeLib().find(s => s.std === t);
function stdRows(list) {
  return list.map(([t, c, st, k, , i]) => `<button class="stdrow" data-std="${i}"><span class="ttl">${esc(t)}${stdHas(t) ? ' <span class="have" title="Ja és als teus exercicis">✓</span>' : ''}</span>`
    + `<span class="meta">${esc([c, st, k ? 'en ' + keyLabel(k) : ''].filter(Boolean).join(' · '))}</span></button>`).join('');
}
function stdHTML(q) {
  const FOLDER = '<svg class="ico" viewBox="0 0 24 24"><path d="M3 6.5h6l2 2h10v10.5H3z"/></svg>';
  if (q) {   // searching: the standards that match, even with the folder closed
    if (!STD) { loadStd(); return '<div class="stdhead">Estàndards de jazz</div><div class="hint">Buscant…</div>'; }
    const nq = stdNorm(q);
    const hits = STD.map((x, i) => [...x.slice(0, 5), i]).filter(x => stdNorm(x[0] + ' ' + x[1]).includes(nq));
    if (!hits.length) return '';
    return `<div class="stdhead">Estàndards de jazz · ${hits.length}</div>` + stdRows(hits.slice(0, 60)) + (hits.length > 60 ? '<div class="hint">Afina la cerca per veure\'n més.</div>' : '');
  }
  const head = `<button class="stdfolder" data-stdfolder aria-expanded="${libF.std}">${FOLDER}<span class="ttl">Estàndards de jazz</span><span class="meta">${STD ? STD.length : 1460} temes · toca per ${libF.std ? 'tancar' : 'obrir'}</span><span class="chev">${libF.std ? '▾' : '▸'}</span></button>`;
  if (!libF.std) return head;
  if (!STD) { loadStd(); return head + '<div class="hint">Carregant…</div>'; }
  return head + `<div class="stdlist">${stdRows(STD.map((x, i) => [...x.slice(0, 5), i]))}</div>`;
}
function openStd(i) {
  const x = STD && STD[i]; if (!x) return;
  const have = stdHas(x[0]);
  if (have) loadSong(have.id);
  else {
    const s = parseIRealPart(x[4]); if (!s) { toast('No he pogut llegir aquest tema.', true); return; }
    s.std = x[0]; s.goals = ['estàndard'];
    addSongs([s]);
  }
  track('estàndard: ' + x[0], false);
  $('libSheet').hidden = true; window.scrollTo({ top: 0, behavior: 'smooth' });
}
function songFamilies(s) { return [...new Set(s.events.map(e => family(parseChord(e.label))).filter(f => f !== 'altres'))]; }
function renderLib() {
  const fams = ['major', 'dominant', 'menor', 'm7♭5', 'disminuït', 'sus'];
  $('libFilters').innerHTML = fams.map(f => `<button class="chip" data-fam="${f}" aria-pressed="${libF.fam === f}">${f}</button>`).join('')
    + BELTS.map(([id, col, name]) => `<button class="chip" data-level="${id}" aria-pressed="${libF.level === id}" title="Cinturó ${name}"><span class="belt" style="background:${col}"></span></button>`).join('');
  const active = (libF.fam ? 1 : 0) + (libF.level ? 1 : 0);
  $('filterCount').textContent = active ? String(active) : '';
  const q = libF.q.toLowerCase();
  const items = modeLib().filter(s => (!q || [s.title, s.key, ...(s.goals || [])].join(' ').toLowerCase().includes(q))
    && (!libF.fam || songFamilies(s).includes(libF.fam)) && (!libF.level || s.level === libF.level));
  const STYLE_NAMES = { swing: 'Swing', bossa: 'Bossa', even: 'Pop', ballad: 'Balada' };
  const PEN = '<svg class="ico" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
  const BIN = '<svg class="ico" viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>';
  $('libList').innerHTML = items.length ? items.map(s => {
    const belt = BELTS.find(b => b[0] === s.level);
    const meta = [`${s.events.length} acords`, meterStr(s.meter || { num: 4, den: 4 }), STYLE_NAMES[s.style] || '', s.key && s.key !== 'totes' ? `en ${keyLabel(s.key)}` : ''].filter(Boolean).join(' · ');
    const tags = (s.goals || []).filter(Boolean).map(g => `<span class="tag">${esc(g)}</span>`).join('');
    const cur = s.id === song.id;
    return `<div class="excard ${cur ? 'cur' : ''}"><span class="stripe" style="${belt ? `background:${belt[1]}` : ''}" title="${belt ? `Cinturó ${belt[2]}` : ''}"></span>`
      + `<button class="open" data-load="${s.id}">${cur ? '<span class="now">Ara practiques</span>' : ''}<span class="ttl">${esc(s.title)}</span><span class="meta">${esc(meta)}</span>${tags ? `<span class="tags">${tags}</span>` : ''}</button>`
      + `<span class="acts"><button class="iconbtn" data-edit="${s.id}" aria-label="Edita «${esc(s.title)}»" title="Edita">${PEN}</button><button class="iconbtn" data-del="${s.id}" aria-label="Esborra «${esc(s.title)}»" title="Esborra">${BIN}</button></span></div>`;
  }).join('') : `<div class="exempty">${modeLib().length ? 'Cap exercici coincideix amb la cerca.' : 'Encara no tens exercicis. Afegeix-ne un a «+ Afegeix».'}</div>`;
  // the standards folder: first in the list (with a search, the matching standards go after your exercises)
  const std = libF.fam || libF.level ? '' : stdHTML(libF.q.trim());
  if (libF.q.trim() && std && !items.length) $('libList').innerHTML = std;   // only standards match: no «nothing found»
  else if (libF.q.trim()) $('libList').insertAdjacentHTML('beforeend', std);
  else $('libList').insertAdjacentHTML('afterbegin', std);
}
function libTab(v) {
  setSeg('libTabs', v);
  $('libListPane').hidden = v !== 'list';
  $('libAddPane').hidden = v !== 'add';
}
const openLib = () => { renderLib(); libTab('list'); $('libSheet').hidden = false; $('importMsg').hidden = true; $('libMsg').hidden = true; };
$('libTabs').onclick = e => { const v = segVal(e); if (v) libTab(v); };
let toastT = 0;
/* The top bar is sticky: other sticky things (the panel tabs) sit just below it. */
{
  const top = document.querySelector('.top');
  const setH = () => document.documentElement.style.setProperty('--toph', (top.offsetParent ? top.offsetHeight : 0) + 'px');
  // (and the height of the panel tabs, for the chart icons that stay just under them)
  const tabs = document.querySelector('.tabs');
  const setT = () => document.documentElement.style.setProperty('--tabsh', tabs.offsetHeight + 'px');
  setH(); setT(); window.addEventListener('resize', () => { setH(); setT(); });
  if (window.ResizeObserver) { new ResizeObserver(setH).observe(top); new ResizeObserver(setT).observe(tabs); }
}
/* The transport bar's height, for the options drawer that ends above it (phones, substi mode). */
{
  const tr = document.querySelector('.transport');
  const setB = () => document.documentElement.style.setProperty('--transh', tr.offsetHeight + 'px');
  setB(); window.addEventListener('resize', setB);
  if (window.ResizeObserver) new ResizeObserver(setB).observe(tr);
}
/* Phones and tablets: the options are a drawer on the right. The tab on the edge opens and closes it, and a swipe to
   the right on it closes it too. */
{
  const PQ = '(orientation: portrait) and (max-width: 1100px) and (min-height: 701px)';
  const D = 300; // the tab, its arrow and the page scroll all take this long
  let anim = 0, closeT = 0;
  const scrollTo = (y, done) => {
    cancelAnimationFrame(anim);
    const y0 = window.scrollY, dy = y - y0;
    if (Math.abs(dy) < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) { window.scrollTo(0, y); if (done) done(); return; }
    const t0 = performance.now(), ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const step = now => {
      const t = Math.min(1, (now - t0) / D);
      window.scrollTo(0, y0 + dy * ease(t));
      if (t < 1) anim = requestAnimationFrame(step); else if (done) done();
    };
    anim = requestAnimationFrame(step);
  };
  const setOpts = open => {
    const html = document.documentElement, up = matchMedia(PQ).matches;
    $('optsTab').setAttribute('aria-expanded', String(open));
    $('optsTab').setAttribute('aria-label', open ? 'Amaga les opcions' : 'Mostra les opcions');
    clearTimeout(closeT);
    if (open) { html.classList.remove('optsclosing'); html.classList.add('optsopen', 'optsflip'); }
    else if (up && html.classList.contains('optsopen')) {
      // closing: the options slide down out of sight under the big box, which stays where it is; only what is under the tab bar shows while they go
      const pn = document.querySelector('.panel'), tb = pn.querySelector('.tabs');
      const off = Math.max(0, tb.getBoundingClientRect().top - pn.getBoundingClientRect().top);
      pn.style.clipPath = 'inset(' + off + 'px 0 0 0 round 18px 18px 0 0)';
      html.classList.add('optsclosing');
      closeT = setTimeout(() => {
        pn.style.clipPath = '';
        if ($('optsTab').getAttribute('aria-expanded') === 'true') return;
        html.classList.remove('optsopen', 'optsclosing', 'optsflip');
        window.scrollTo(0, 0);
      }, D);
    } else html.classList.remove('optsopen', 'optsclosing', 'optsflip');
  };
  $('optsTab').onclick = () => setOpts(!document.documentElement.classList.contains('optsopen'));
  const panel = document.querySelector('.panel');
  let x0 = null, y0 = 0;
  panel.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  panel.addEventListener('touchend', e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (dx > 70 && Math.abs(dy) < dx * 0.6) setOpts(false);
  }, { passive: true });
}
/* Side by side (wide screens), the stage card and the Arpegis panel share one height: the shorter one grows
   to match. Mix and Acords are much longer, so they are left alone. */
{
  const stage = document.querySelector('.stage'), panel = document.querySelector('.panel');
  let busy = false;
  const even = () => {
    if (busy) return; busy = true;
    stage.style.minHeight = panel.style.minHeight = '';
    const wide = window.matchMedia('(min-width:920px)').matches && !window.matchMedia('(orientation: portrait) and (max-width: 1100px) and (min-height: 701px)').matches;
    if (wide && !$('pane-arp').hidden) {
      const h = Math.max(stage.offsetHeight, panel.offsetHeight);
      stage.style.minHeight = panel.style.minHeight = h + 'px';
    }
    requestAnimationFrame(() => { busy = false; });
  };
  window.addEventListener('resize', even);
  document.querySelectorAll('[data-pane]').forEach(b => b.addEventListener('click', () => requestAnimationFrame(even)));
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => requestAnimationFrame(even)); [...stage.children].forEach(c => ro.observe(c)); ro.observe($('pane-arp')); }
  requestAnimationFrame(even);
}
/* Hidden signature: tap the logo five times in a row. */
{
  let taps = 0, tapT = 0;
  $('brand').addEventListener('click', () => {
    clearTimeout(tapT); tapT = setTimeout(() => { taps = 0; }, 700);
    if (++taps === 5) { taps = 0; toast('JazzDojo · fet per Edu Torné', false, 4000); }
  });
}
function toast(text, warn = false, ms = 3200) {
  const t = $('toast'); t.textContent = text; t.classList.toggle('warn', warn); t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms);
}
/** After importing or creating: confirm, close the list and go straight to practising it. */
function openPractice(text, warn = false) {
  $('libMsg').textContent = text + ' Obrint l\'exercici…';
  $('libMsg').classList.toggle('warn', warn); $('libMsg').hidden = false;
  setTimeout(() => {
    $('libSheet').hidden = true;
    showPane(mainPane());
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast(text, warn, warn ? 6000 : 3200);
  }, 900);
}
$('libBtn').onclick = openLib;
$('songBtn').onclick = openLib;
$('libClose').onclick = () => { $('libSheet').hidden = true; };
$('libSheet').onclick = e => { if (e.target === $('libSheet')) $('libSheet').hidden = true; };
$('libSearch').oninput = e => { libF.q = e.target.value; renderLib(); };
$('filterBtn').onclick = () => { const f = $('libFilters'); f.hidden = !f.hidden; $('filterBtn').setAttribute('aria-expanded', String(!f.hidden)); };
$('libFilters').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.fam) libF.fam = libF.fam === b.dataset.fam ? null : b.dataset.fam;
  if (b.dataset.level) libF.level = libF.level === b.dataset.level ? null : b.dataset.level;
  renderLib();
};
$('libList').onclick = e => {
  if (e.target.closest('[data-stdfolder]')) { libF.std = !libF.std; if (libF.std) loadStd(); renderLib(); return; }
  const sd = e.target.closest('[data-std]'); if (sd) { openStd(+sd.dataset.std); return; }
  const l = e.target.closest('[data-load]'), d = e.target.closest('[data-del]'), ed = e.target.closest('[data-edit]');
  if (l) { loadSong(l.dataset.load); track('exercici: ' + song.title, false); $('libSheet').hidden = true; window.scrollTo({ top: 0, behavior: 'smooth' }); }
  if (ed) openEditor(ed.dataset.edit);
  if (d) {
    if (!d.classList.contains('danger')) { d.classList.add('danger'); d.title = 'Toca un altre cop per esborrar'; toast('Toca la paperera un altre cop per esborrar l\'exercici.'); return; }
    if (modeLib().length <= 1) { toast('No pots esborrar l\'únic exercici.', true); return; }
    library = library.filter(s => s.id !== d.dataset.del); saveLib();
    if (song.id === d.dataset.del) loadSong(modeLib()[0].id);
    renderLib();
  }
};
function addSongs(list) {
  list.forEach(s => { s.id = uid(); s.level ||= 'blanc'; s.goals ||= []; if (S.mode === 'substi') { s.mode = 'substi'; s.events = barByBar(s.events); } });
  library = list.concat(library);
  saveLib(); loadSong(list[0].id); renderLib();
}
function importText(txt) {
  const msg = $('importMsg'); msg.hidden = false; msg.classList.remove('warn');
  if (!/irealb(ook)?:\/\//.test(txt)) {
    msg.textContent = 'No hi trobo cap cançó d\'iReal Pro. Tria el fitxer .html exportat o enganxa l\'enllaç irealb://. Per escriure acords a mà, fes servir «Escriu els acords».';
    msg.classList.add('warn'); return;
  }
  let songs = [];
  try { songs = parseIReal(txt); } catch (err) { songs = []; }
  if (!songs.length) { msg.textContent = 'He trobat un enllaç d\'iReal Pro però no n\'he pogut llegir els acords.'; msg.classList.add('warn'); return; }
  addSongs(songs);
  const bad = [...new Set(songs.flatMap(s => s.unknown))];
  msg.hidden = true;
  openPractice((songs.length === 1 ? `Importat amb èxit: «${songs[0].title}».` : `Importades amb èxit ${songs.length} cançons; obro «${songs[0].title}».`)
    + (bad.length ? ` Atenció: no reconec ${bad.slice(0, 6).join(', ')}, i sonaran com a silenci.` : ''), bad.length > 0);
}
function createFromText(txt) {
  const msg = $('textMsg'); msg.hidden = false; msg.classList.add('warn');
  if (/irealb(ook)?:\/\//.test(txt)) { msg.textContent = 'Això és un enllaç d\'iReal Pro: enganxa\'l a «Importa d\'iReal Pro».'; return; }
  const r = parseTextChords(txt);
  if (!r) { msg.textContent = 'Escriu almenys un acord.'; return; }
  if (r.unknown.length) { msg.textContent = 'No reconec aquests acords: ' + r.unknown.slice(0, 8).join(', ') + '. Corregeix-los i torna-ho a provar.'; return; }
  addSongs([r]);
  msg.hidden = true;
  $('textIn').value = '';
  openPractice(`Exercici creat amb èxit (${r.events.length} acords).`);
}
$('importBtn').onclick = () => importText($('pasteIn').value);
$('textBtn').onclick = () => createFromText($('textIn').value);
$('fileIn').onchange = e => { const f = e.target.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => importText(String(rd.result)); rd.readAsText(f); };
// generator
const gen = { quals: ['^9', '9', '-9'] };
$('genRoot').innerHTML = FLATS.map((n, i) => `<option value="${i}">${n.replace('b', '♭')}</option>`).join('');
$('genCycle').innerHTML = CYCLES.map(([st, name]) => `<option value="${st}">${name}</option>`).join('');
for (const id of ['meterSel', 'genMeter', 'edMeter']) $(id).innerHTML = METERS.map(m => `<option value="${m}">${m}</option>`).join('');
$('genMeter').value = '4/4';
function renderGen() {
  $('genQual').innerHTML = QUALS.map(([q, n]) => { const ix = gen.quals.indexOf(q); return `<button class="chip" data-q="${q}" aria-pressed="${ix >= 0}">${n}${ix >= 0 ? `<span class="o">${ix + 1}</span>` : ''}</button>`; }).join('');
  const step = +$('genCycle').value, r = +$('genRoot').value;
  const g = cycleRoots(step, r).map(x => FLATS[x].replace('b', '♭'));
  $('genPreview').textContent = gen.quals.length ? `${gen.quals.length * 12} acords. Fonamentals: ${g.join(' ')}` : 'Tria almenys un tipus d\'acord.';
}
$('genQual').onclick = e => { const q = e.target.closest('button')?.dataset.q; if (!q) return; gen.quals = gen.quals.includes(q) ? gen.quals.filter(x => x !== q) : [...gen.quals, q]; renderGen(); };
$('genCycle').onchange = renderGen;
$('genRoot').onchange = renderGen;
$('genBtn').onclick = () => {
  if (!gen.quals.length) return;
  const s = generateCycle(gen.quals, +$('genCycle').value, +$('genRoot').value, +$('genBars').value, parseMeter($('genMeter').value));
  s.goals = [+$('genCycle').value === 0 ? 'ordre aleatori' : (CYCLES.find(c => c[0] === +$('genCycle').value) || [0, ''])[1].toLowerCase()];
  s.key = 'totes';
  addSongs([s]);
  openPractice(`Exercici creat amb èxit: «${s.title}».`);
};
renderGen();
// editor
let editing = null;
function openEditor(id) {
  editing = library.find(s => s.id === id); if (!editing) return;
  $('edName').value = editing.title;
  $('edChords').value = eventsToText(editing.events);
  $('edMeter').value = meterStr(editing.meter || { num: 4, den: 4 });
  $('edKey').value = editing.key || '';
  $('edStyle').value = editing.style || 'swing';
  $('edGoals').value = (editing.goals || []).join(', ');
  $('edLevel').dataset.v = editing.level || 'blanc';
  renderLevels();
  $('editMsg').hidden = true;
  $('editSheet').hidden = false;
}
function renderLevels() {
  const v = $('edLevel').dataset.v;
  $('edLevel').innerHTML = BELTS.map(([id, col, name]) => `<button class="chip" data-l="${id}" aria-pressed="${v === id}"><span class="belt" style="background:${col}"></span>${name}</button>`).join('');
}
$('edLevel').onclick = e => { const b = e.target.closest('[data-l]'); if (!b) return; $('edLevel').dataset.v = b.dataset.l; renderLevels(); };
function readEditor() {
  let meter = parseMeter($('edMeter').value);
  if (editing.meter && meterStr(editing.meter) === meterStr(meter) && editing.meter.groups) meter = { ...meter, groups: editing.meter.groups };
  const r = parseTextChords($('edChords').value, meter);
  const m = $('editMsg');
  if (!r) { m.hidden = false; m.textContent = 'Escriu almenys un acord.'; return null; }
  if (r.unknown.length) { m.hidden = false; m.textContent = 'No reconec aquests acords: ' + r.unknown.slice(0, 8).join(', '); return null; }
  return {
    title: $('edName').value.trim() || 'Sense nom', events: r.events, meter, key: $('edKey').value.trim(),
    style: $('edStyle').value, level: $('edLevel').dataset.v, goals: $('edGoals').value.split(',').map(x => x.trim()).filter(Boolean),
  };
}
$('editSave').onclick = () => {
  const d = readEditor(); if (!d) return;
  Object.assign(editing, d); saveLib(); $('editSheet').hidden = true;
  if (editing.id === song.id) loadSong(song.id); else renderHead();
  renderLib();
};
$('editDup').onclick = () => {
  const d = readEditor(); if (!d) return;
  const copy = { ...editing, ...d, id: uid(), title: d.title === editing.title ? d.title + ' (còpia)' : d.title, src: 'text' };
  library.unshift(copy); saveLib(); $('editSheet').hidden = true; renderLib();
};
$('editClose').onclick = () => { $('editSheet').hidden = true; };
$('howBtn').onclick = () => { $('howBtn').classList.remove('nudge'); $('moreBtn').classList.remove('nudge'); $('howSheet').hidden = false; };
$('howClose').onclick = () => { $('howSheet').hidden = true; };
// "Has trobat un bug?": the description goes out as an e-mail to Edu, with the exercise and the device added at the end
const BUG_MAIL = 'etorne8@gmail.com';
// Formspree form that collects the messages (Edu's account: they reach his e-mail and stay in its dashboard).
// While it is empty, «Envia» opens the e-mail app instead.
const BUG_FORM = 'xrpkqzbz';
const BUG_WHERE = [
  ['iphone-home', 'iPhone: icona a la pantalla d\'inici'], ['iphone-safari', 'iPhone: Safari'], ['iphone-chrome', 'iPhone: Chrome'],
  ['ipad-home', 'iPad: icona a la pantalla d\'inici'], ['ipad', 'iPad: Safari'], ['android', 'Android'], ['mac-safari', 'Ordinador: Safari'], ['pc-chrome', 'Ordinador: Chrome'],
  ['pc-firefox', 'Ordinador: Firefox'], ['pc-edge', 'Ordinador: Edge'], ['other', 'Altre / no ho sé'],
];
/** Where the app is running, sent along with the message. */
function guessWhere() {
  const ua = navigator.userAgent, home = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (/iPhone|iPod/.test(ua)) return home ? 'iphone-home' : /CriOS/.test(ua) ? 'iphone-chrome' : 'iphone-safari';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return home ? 'ipad-home' : 'ipad';
  if (/Android/.test(ua)) return 'android';
  if (/Edg\//.test(ua)) return 'pc-edge';
  if (/Firefox\//.test(ua)) return 'pc-firefox';
  if (/Chrome\//.test(ua)) return 'pc-chrome';
  if (/Safari\//.test(ua)) return 'mac-safari';
  return 'other';
}
$('bugBtn').onclick = () => {
  $('bugSheet').hidden = false;
  try { $('bugName').value ||= localStorage.getItem('jd.bugName') || ''; } catch (e) { /* ignore */ }
  setTimeout(() => ($('bugName').value ? $('bugText') : $('bugName')).focus(), 50);
};
$('bugClose').onclick = () => { $('bugSheet').hidden = true; };
$('bugSheet').onclick = e => { if (e.target === $('bugSheet')) $('bugSheet').hidden = true; };
$('bugSend').onclick = async () => {
  const txt = $('bugText').value.trim(), name = $('bugName').value.trim();
  if (!txt) { toast('Escriu primer què ha passat.', true); $('bugText').focus(); return; }
  try { localStorage.setItem('jd.bugName', name); } catch (e) { /* ignore */ }
  // where it runs (iPhone home-screen icon, Safari, Chrome…) is worked out here, nobody has to say it
  const where = (BUG_WHERE.find(w => w[0] === guessWhere()) || ['', ''])[1];
  const body = `${txt}\n\n---\nNom: ${name || '—'}\nOn: ${where}\nExercici: ${song.title}\nAparell: ${navigator.userAgent}`;
  if (BUG_FORM) {
    const btn = $('bugSend'); btn.disabled = true;
    try {
      const r = await fetch(`https://formspree.io/f/${BUG_FORM}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ nom: name || '—', on: where, missatge: txt, exercici: song.title, aparell: navigator.userAgent, _subject: 'JazzDojo: bug o suggeriment' + (name ? ' (' + name + ')' : '') }),
      });
      if (!r.ok) throw new Error(r.status);
      $('bugText').value = ''; $('bugSheet').hidden = true;
      toast('Enviat! Moltes gràcies.');
    } catch (err) {
      toast('No s\'ha pogut enviar. Comprova la connexió i torna-ho a provar.', true);
    } finally { btn.disabled = false; }
    return;
  }
  const url = `mailto:${BUG_MAIL}?subject=${encodeURIComponent('JazzDojo: bug o suggeriment')}&body=${encodeURIComponent(body)}`;
  // inside another page (the embedded copy) the e-mail app is opened from a new window
  if (window.self !== window.top) window.open(url, '_blank'); else location.href = url;
};
$('howSheet').onclick = e => { if (e.target === $('howSheet')) $('howSheet').hidden = true; };
$('editSheet').onclick = e => { if (e.target === $('editSheet')) $('editSheet').hidden = true; };

/* ---------------- boot ---------------- */
applyTheme();
applyMode(false);
loadSong(S.mode === 'substi' ? S.subSongId : S.songId);
showPane(mainPane());
requestAnimationFrame(visLoop);
const LANG = getLang();
// language menu (names are written in their own language, so they are never translated)
$('langMenu').innerHTML = LANGS.map(l => `<button role="menuitemradio" data-lang="${l}" lang="${l}" aria-checked="${l === LANG}" translate="no">${LANG_NAMES[l]}</button>`).join('');
const langOpen = open => { $('langMenu').hidden = !open; $('langBtn').setAttribute('aria-expanded', String(open)); };
$('langBtn').onclick = e => { e.stopPropagation(); langOpen($('langMenu').hidden); };
$('langMenu').onclick = e => {
  const b = e.target.closest('[data-lang]'); if (!b) return;
  langOpen(false);
  if (b.dataset.lang !== LANG) { setLang(b.dataset.lang); location.reload(); }
};
document.addEventListener('click', e => { if (!e.target.closest('.langwrap')) langOpen(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') langOpen(false); });
startI18n(LANG);
/* Transposition: which instrument the chords are written for. */
{
  const items = () => '<div class="mlbl">Transporta</div>' + TRANSP.map(([v, n]) => `<button role="menuitemradio" data-tp="${v}" aria-checked="${(S.transp || 0) === v}"><b>${n}</b></button>`).join('');
  const paint = () => { const cur = TRANSP.find(x => x[0] === (S.transp || 0)); $('tpTxt').textContent = cur[1]; $('tpBtn').classList.toggle('on', !!S.transp); $('tpBtn').title = 'Transporta'; };
  const open = o => { if (o) $('tpMenu').innerHTML = items(); $('tpMenu').hidden = !o; $('tpBtn').setAttribute('aria-expanded', String(o)); };
  paint();
  $('tpBtn').onclick = e => { e.stopPropagation(); open($('tpMenu').hidden); };
  $('tpMenu').onclick = e => {
    const b = e.target.closest('[data-tp]'); if (!b) return;
    S.transp = +b.dataset.tp; saveS(); open(false); paint();
    closeChordEdit(); renderHead(); renderGrid(); renderHelp();
    if (!$('libSheet').hidden) renderLib();
    if (S.transp) track('transposa-' + S.transp);
  };
  document.addEventListener('click', e => { if (!e.target.closest('.tpwrap')) open(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') open(false); });
}
/* Phones: language, theme and the bug form in one «⋯» menu. */
{
  // phones: everything; tablets keep the rest in the top bar, so the menu only has the log and sharing
  const extra = () => `<button role="menuitem" data-act="log">Registre d'estudi</button>`
    + (S.mode !== 'substi' ? `<button role="menuitem" data-act="share">Comparteix l'exercici</button>` : '');
  const items = () => !matchMedia('(max-width:560px), (orientation: landscape) and (max-height: 520px)').matches ? extra() : `<div class="mlbl">Idioma</div>`
    + LANGS.map(l => `<button role="menuitemradio" data-lang="${l}" lang="${l}" aria-checked="${l === LANG}" translate="no">${LANG_NAMES[l]}</button>`).join('')
    + `<div class="sep"></div><button role="menuitem" data-act="log">Registre d'estudi</button>`
    + (S.mode !== 'substi' ? `<button role="menuitem" data-act="share">Comparteix l'exercici</button>` : '')
    + `<button role="menuitem" data-act="how">Com funciona?</button><button role="menuitem" data-act="theme">${effTheme() === 'dark' ? 'Tema clar' : 'Tema fosc'}</button>`
    + `<button role="menuitem" data-act="bug">Has trobat un bug?</button>`;
  const moreOpen = open => { if (open) $('moreMenu').innerHTML = items(); $('moreMenu').hidden = !open; $('moreBtn').setAttribute('aria-expanded', String(open)); };
  $('moreBtn').onclick = e => { e.stopPropagation(); moreOpen($('moreMenu').hidden); };
  $('moreMenu').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    moreOpen(false);
    if (b.dataset.lang) { if (b.dataset.lang !== LANG) { setLang(b.dataset.lang); location.reload(); } }
    else if (b.dataset.act === 'theme') $('themeBtn').click();
    else if (b.dataset.act === 'bug') $('bugBtn').click();
    else if (b.dataset.act === 'how') $('howBtn').click();
    else if (b.dataset.act === 'log') openLog();
    else if (b.dataset.act === 'share') shareEx();
  };
  document.addEventListener('click', e => { if (!e.target.closest('.morewrap')) moreOpen(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') moreOpen(false); });
}
/* ---------------- gestures on the digits ----------------
   At rest a swipe to the left goes on to the next chord (it becomes the start, with its arpeggio), to the right back to the
   previous one; a double tap plays or pauses, wherever you are (also in stage mode). */
function swipeChord(dir) {
  if (!seq || S.mode === 'substi') return;
  if (P.playing) { toast('Atura la música per canviar d\'acord.'); return; }
  const cur = seq.startIndex(UI.start), [a, b] = seq.region();
  const n = dir > 0 ? (cur >= b ? a : cur + 1) : (cur <= a ? b : cur - 1);
  if (n === cur) return;
  pickChord(n, dir > 0 ? 1 : 0);
  const r = $('rows'); r.classList.remove('swl', 'swr'); void r.offsetWidth; r.classList.add(dir > 0 ? 'swl' : 'swr');
  track('gest-llisca');
}
{
  const rows = $('rows');
  let g = null, lastTap = 0;
  rows.addEventListener('pointerdown', e => { if (e.button) return; g = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  rows.addEventListener('pointercancel', () => { g = null; });
  rows.addEventListener('pointerup', e => {
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y, dt = performance.now() - g.t; g = null;
    if (Math.abs(dx) > 45 && Math.abs(dy) < Math.abs(dx) * 0.6 && dt < 800) { lastTap = 0; swipeChord(dx < 0 ? 1 : -1); return; }
    if (Math.abs(dx) < 14 && Math.abs(dy) < 14 && dt < 400) {
      const now = performance.now();
      if (now - lastTap < 340) { lastTap = 0; if (S.mode !== 'substi') { play(); track('gest-doble-toc'); } } else lastTap = now;
    }
  });
}
/* ---------------- stage mode: only the digits and the chords, full screen ---------------- */
let sceneFS = false;
function setScene(on) {
  const h = document.documentElement;
  if (on === h.classList.contains('scene')) return;
  h.classList.toggle('scene', on);
  if (on) {
    track('escenari');
    const el = h;
    if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().then(() => { sceneFS = true; }).catch(() => {});
    if (!S.sceneSeen) { S.sceneSeen = true; saveS(); }
    toast('Doble toc al digitat: toca o fa pausa. Llisca: canvia d\'acord. ✕ o Esc per sortir.', false, 4500);
  } else if (document.fullscreenElement && sceneFS) { sceneFS = false; document.exitFullscreen().catch(() => {}); }
  window.dispatchEvent(new Event('resize'));
}
$('sceneBtn').onclick = () => setScene(true);
$('sceneX').onclick = () => setScene(false);
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && sceneFS) { sceneFS = false; setScene(false); } });

/* ---------------- practice log ----------------
   Every few seconds of music adds to today's time and to the exercise's (with its fastest tempo). It is kept under its
   own key, which no settings change or new version of the app touches; the browser is asked to keep it for good. */
let practice = normLog(store.get(LOG_KEY, null));
let askedKeep = false;
const LOG_STEP = 5;
setInterval(() => {
  if (!P.playing || P.paused || !song) return;
  practice = normLog(store.get(LOG_KEY, null));   // another tab may have added to it
  addTime(practice, { id: song.id, title: song.title, sec: LOG_STEP, bpm: tempo() });
  store.set(LOG_KEY, practice);
  if (!askedKeep) { askedKeep = true; try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch (e) { /* ignore */ } }
  if (!$('logSheet').hidden) renderLog();
}, LOG_STEP * 1000);
const fmtMin = sec => { const m = Math.round(sec / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
function renderLog() {
  practice = normLog(store.get(LOG_KEY, null));
  const st = streak(practice), wk = lastDays(practice, 7), all = total(practice);
  $('logStats').innerHTML = `<div class="st"><b>${st}</b><span>${st === 1 ? 'dia seguit' : 'dies seguits'}</span></div>`
    + `<div class="st"><b>${fmtMin(wk)}</b><span>els darrers 7 dies</span></div><div class="st"><b>${fmtMin(all)}</b><span>en total</span></div>`;
  const today = dayKey();
  $('logCal').innerHTML = calendar(practice, 16).map(d => {
    const l = d.future ? 'fut' : d.sec >= 1800 ? 'l3' : d.sec >= 600 ? 'l2' : d.sec >= 60 ? 'l1' : '';
    return `<i class="${l}${d.key === today ? ' today' : ''}" title="${d.key}: ${fmtMin(d.sec)}"></i>`;
  }).join('');
  const top = topExercises(practice, 7);
  $('logList').innerHTML = top.length ? top.slice(0, 12).map(x => `<div class="le"><span class="t">${esc(x.t || '—')}</span><span class="m">${fmtMin(x.sec)} · fins a ${x.bpm} bpm</span></div>`).join('')
    : '<div class="empty">Encara no hi ha res aquesta setmana. Prem ▶ i comença!</div>';
}
function openLog() { renderLog(); $('logSheet').hidden = false; track('registre'); }
$('logBtn').onclick = openLog;
$('logClose').onclick = () => { $('logSheet').hidden = true; };
$('logSheet').addEventListener('click', e => { if (e.target === $('logSheet')) $('logSheet').hidden = true; });
$('logSave').onclick = () => {
  const blob = new Blob([JSON.stringify(normLog(store.get(LOG_KEY, null)))], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `jazzdojo-registre-${dayKey()}.json`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('logFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const o = JSON.parse(await f.text());
    if (!o || typeof o.days !== 'object') throw new Error('no');
    practice = mergeLogs(store.get(LOG_KEY, null), o); store.set(LOG_KEY, practice); renderLog(); toast('Còpia recuperada i afegida al registre.');
  } catch (err) { toast('Aquest fitxer no és una còpia del registre de JazzDojo.', true); }
};

/* ---------------- sharing an exercise ----------------
   A link that carries the chords, the tempo and the arpeggio options. Whoever opens it gets the exercise added to their
   list, with those options. */
const EX_OPTS = ['degrees', 'len', 'source', 'order', 'change', 'every', 'laps', 'leadBeats', 'arpDur', 'countBars', 'reps'];
function exLink() {
  // the chords as short text («C^9 F^9 Bb7*0.5 …», *bars when not one bar), unless they carry anything else
  const plain = song.events.every(e => Object.keys(e).every(k => k === 'label' || k === 'bars' || k === 'chord') && !/[\s*]/.test(e.label));
  const ev = plain ? song.events.map(e => e.label + ((e.bars ?? 1) === 1 ? '' : '*' + e.bars)).join(' ') : song.events.map(e => { const o = { ...e }; delete o.chord; return o; });
  const x = { t: song.title, e: ev, m: song.meter, b: tempo(), y: style(), k: song.key, l: song.level, g: song.goals };
  const o = {}; EX_OPTS.forEach(k => { if (S[k] !== undefined) o[k] = S[k]; });
  if (S.source === 'patterns') { const set = S.sets.find(z => z.id === S.setId) || S.sets[0]; o.set = { name: set.name, text: set.text }; }
  return SHARE_BASE + '#ex=' + b64e(JSON.stringify({ v: 1, x, o }));
}
async function shareEx() {
  if (!song || S.mode === 'substi') { toast('Es pot compartir un exercici de Digitacions.'); return; }
  const url = exLink();
  track('comparteix-exercici');
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: `JazzDojo · ${song.title}`, text: `Exercici de JazzDojo: «${song.title}»`, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('Enllaç copiat. Qui l\'obri tindrà l\'exercici amb aquestes opcions.'); }
  catch (e) { window.prompt('Copia aquest enllaç:', url); }
}
$('shareBtn').onclick = shareEx;
function openSharedEx(code) {
  let d;
  try { d = JSON.parse(b64d(code)); } catch (e) { d = null; }
  const x = d && d.x;
  if (x && typeof x.e === 'string') x.e = x.e.trim().split(/\s+/).map(w => { const [label, bars] = w.split('*'); return { label, bars: bars ? +bars || 1 : 1 }; });
  if (!x || !Array.isArray(x.e) || !x.e.length || !x.e.every(e => e && typeof e.label === 'string')) { toast('Aquest enllaç no porta cap exercici de JazzDojo.', true); return; }
  if (S.mode === 'substi') $('modeSw').click();
  const labels = x.e.map(e => e.label).join(' ');
  let s = library.find(z => (z.mode || 'digi') === 'digi' && z.title === x.t && z.events.map(e => e.label).join(' ') === labels);
  const isNew = !s;
  if (!s) {
    s = { id: uid(), title: String(x.t || 'Exercici compartit').slice(0, 120), events: x.e.map(e => ({ ...e })), meter: x.m || { num: 4, den: 4 },
      bpm: +x.b || 120, style: x.y || 'swing', key: x.k || '', level: x.l || 'blanc', goals: Array.isArray(x.g) ? x.g : [], src: 'shared' };
    library.unshift(s); saveLib();
  }
  const o = d.o || {};
  EX_OPTS.forEach(k => { if (o[k] !== undefined) S[k] = o[k]; });
  if (o.set && o.set.text) {
    let set = S.sets.find(z => z.text === o.set.text);
    if (!set) { set = { id: 'set' + Date.now().toString(36), name: String(o.set.name || 'Compartit').slice(0, 40), text: String(o.set.text) }; S.sets.push(set); }
    S.setId = set.id;
  }
  S.songPrefs[s.id] = Object.assign(S.songPrefs[s.id] || {}, { tempo: +x.b || undefined, style: x.y || undefined });
  saveS(); arps.reset(); loadSong(s.id);
  toast(isNew ? `Exercici «${s.title}» afegit a la teva llista.` : `Ja tenies «${s.title}»: l'he obert amb les opcions de l'enllaç.`);
  track('obre-exercici-compartit');
}
/* Held upright (phones, tablets): the options tab hangs from the bottom edge of the big box and the options open under it. */
{
  const pq = window.matchMedia('(orientation: portrait) and (max-width: 1100px) and (min-height: 701px)');
  const placeTab = () => {
    const tab = $('optsTab'), stage = document.querySelector('.stage');
    if (pq.matches && !document.documentElement.classList.contains('substi')) { if (tab.parentElement !== stage) stage.append(tab); }
    else if (pq.matches) { if (tab.previousElementSibling !== stage) stage.after(tab); }
    else if (tab.parentElement !== document.body) document.body.append(tab);
  };
  placeTab();
  (pq.addEventListener ? pq.addEventListener('change', placeTab) : pq.addListener(placeTab));
  // how far the big box may go up under the top bar while it stays put: just its title, never the arpeggios
  const lift = () => {
    const st = document.querySelector('.stage'), rows = $('rows');
    const h = document.documentElement;
    let v = pq.matches && !h.classList.contains('substi') && !h.classList.contains('optsopen') ? Math.max(0, rows.offsetTop - 2) : 0;
    // with the options open the box pins exactly where it sits at the top of the page, so closing them never makes it jump
    if (pq.matches && !h.classList.contains('substi') && h.classList.contains('optsopen')) {
      const tph = parseFloat(getComputedStyle(h).getPropertyValue('--toph')) || 0;
      v = -Math.max(0, document.querySelector('.layout').getBoundingClientRect().top + window.scrollY - tph);
    }
    st.style.setProperty('--stagelift', v + 'px');
    const toph = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--toph')) || 0;
    document.documentElement.style.setProperty('--pinned', (pq.matches ? toph + Math.ceil(st.getBoundingClientRect().height) - v + (document.documentElement.classList.contains('substi') ? 18 : 3) : 0) + 'px');
  };
  lift(); window.addEventListener('resize', lift);
  // "stuck": the big box has reached its pinned place while the page scrolls
  const stuck = () => {
    const st = document.querySelector('.stage');
    const top = st.getBoundingClientRect().top;
    const on = pq.matches && window.scrollY > 0 && top <= parseFloat(getComputedStyle(st).top) + 0.5;
    document.documentElement.classList.toggle('stuck', on);
    // how much of the box is under the top bar: its round top corners are drawn at that edge, all the way through any scroll
    const barB = document.querySelector('header.top').getBoundingClientRect().bottom;   // where the top bar really ends now
    const cut = pq.matches ? Math.min(st.offsetHeight, Math.max(0, barB - top)) : 0;
    st.style.setProperty('--cut', cut + 'px');
    document.documentElement.classList.toggle('cut', cut > 0.5);
  };
  window.addEventListener('scroll', stuck, { passive: true }); stuck();
  new MutationObserver(() => { placeTab(); lift(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  if (window.ResizeObserver) new ResizeObserver(lift).observe(document.querySelector('.stage'));
}
/* Phone turned sideways: the exercise title (and, in substi, the sets button) move up into the top bar. */
{
  const lq = window.matchMedia('(orientation: landscape) and (max-height: 520px)');
  const place = () => {
    const top = document.querySelector('header.top'), stage = document.querySelector('.stage');
    const tools = document.querySelector('.subtools');
    if (lq.matches) { $('brand').after($('songBtn')); $('songBtn').after($('setsBtn')); $('setsBtn').after(tools); }
    else if ($('songBtn').parentElement !== stage) { stage.prepend($('songBtn'), $('setsBtn')); $('subWrap').before(tools); }
    void top;
  };
  place();
  (lq.addEventListener ? lq.addEventListener('change', place) : lq.addListener(place));
}
/* Phones: the metre and its grouping go to Mix, so the bar at the bottom is just the transport and the tempo. */
{
  const mq = window.matchMedia('(max-width: 640px)');
  const place = () => {
    const home = mq.matches ? $('meterHome') : document.querySelector('.transport .tempo');
    if ($('meterSel').parentElement !== home) home.prepend($('meterSel'), $('groupSel'));
    $('meterField').hidden = !mq.matches;
  };
  place();
  (mq.addEventListener ? mq.addEventListener('change', place) : mq.addListener(place));
}
/* The first time you open each mode, the help button asks to be tapped: it is highlighted and shakes three times. */
function nudgeHelp() {
  const seen = S.howSeen || (S.howSeen = {});
  if (seen[S.mode]) { $('howBtn').classList.remove('nudge'); $('moreBtn').classList.remove('nudge'); return; }
  seen[S.mode] = true; saveS();
  // on phones the help lives in the «⋯» menu, so that is the button that asks to be tapped
  const b = matchMedia('(max-width:560px), (orientation: landscape) and (max-height: 520px)').matches ? $('moreBtn') : $('howBtn'); b.classList.remove('nudge'); void b.offsetWidth; b.classList.add('nudge');
}
nudgeHelp();
if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) track('obert-com-a-app');
// offline mode only for the installed site (not when the page is embedded in another page)
$('updBtn').addEventListener('click', () => location.reload());
$('updX').addEventListener('click', () => { $('updBar').hidden = true; });
if ('serviceWorker' in navigator && location.protocol === 'https:' && window.self === window.top) {
  navigator.serviceWorker.register('sw.js').then(reg => {
    // look for a new version whenever the app comes back to the front (installed apps can stay open for days)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => { /* offline mode unavailable */ });
  // a new version has taken over: say so, and let them reload when it suits them (never in the middle of playing).
  // At most once a week, so a run of small updates does not nag; otherwise the new version simply loads next time.
  const hadSW = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadSW) return;
    const WEEK = 7 * 24 * 3600 * 1000;
    let last = 0;
    try { last = +localStorage.getItem('jd-upd-shown') || 0; } catch (e) { /* ignore */ }
    if (Date.now() - last < WEEK) return;
    try { localStorage.setItem('jd-upd-shown', String(Date.now())); } catch (e) { /* ignore */ }
    $('updBar').hidden = false;
  });
  // the rest of the sounds are cached for offline use later, when the page has what it needs
  const warmUp = () => navigator.serviceWorker.ready.then(r => r.active && r.active.postMessage('warm')).catch(() => {});
  window.addEventListener('load', () => setTimeout(warmUp, 15000));
  window.addEventListener('online', () => setTimeout(warmUp, 3000));   // back online: finish saving what is missing
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data === 'offline-ready' && !S.offlineSaid) { S.offlineSaid = true; saveS(); toast('JazzDojo ja funciona sense connexió.'); }
  });
}
window.__jd = { S, P, get seq() { return seq; }, arps, audio, get song() { return song; } };
// opening a shared link: the set is added, and the sets sheet shows it
{
  const mx = /#ex=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (mx) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ } openSharedEx(mx[1]); }
  const m = /#set=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (m) {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
    if (importSet(readSet(m[0]))) { if (S.mode !== 'substi') $('modeSw').click(); renderSets(); $('setSheet').hidden = false; }
  }
}
