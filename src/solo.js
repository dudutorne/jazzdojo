// "Let me solo": a bebop line made up beat by beat. Pure, no DOM.
// The recipe is the common practice of the style. Mostly swung eighths with a chord tone on every beat, and between them:
//   · passing tones of the scale, and the chromatic one of the bebop scales where two chord tones are a tone apart
//     (8–7–♭7 on a dominant), so the chord tones keep falling on the beats;
//   · guide tones (3rd, 7th) when the chord changes, sometimes played an eighth early and held over the bar line;
//   · the arpeggio from the 3rd up to the 9th (3–5–7–9), with the ♭9 on a dominant that resolves a fourth up, the 9th
//     then falling by step into the next chord tone;
//   · now and then a triplet arpeggio answered by a line that comes back, or an enclosure of the target from the scale;
//   · phrases of four bars: in the fourth one the line breathes (a long note or a rest, then a pickup into the next
//     phrase); it may run on through one of those bar lines, never through two in a row. The phrase ends on a long note
//     or on the short accented upbeat that gave the style its name;
//   · articulation, the way a guitarist would: most notes picked and joined, steps often slurred (hammered on or
//     pulled off, above all into the beat, so the picked upbeats carry the accent) or reached by sliding up a fret, some
//     upbeats short and accented, some swallowed (ghost notes), long notes sometimes begun with a slide from below,
//     now and then a note held for a beat and a half before the line goes on.
// Over a substitute chord the line stays plain: eighths through the scale, so the colour of the chord is easy to hear.
import { degreeInterval } from './theory.js';

const LO = 58, HI = 82;
const pc = m => ((m % 12) + 12) % 12;
const iv = (c, d) => degreeInterval(c, d, { sharp11: false });
const pcsOf = (chord, degs) => degs.map(d => (chord.root + iv(chord, d)) % 12);
const tones = c => pcsOf(c, [1, 3, 5, 7]);
const guides = c => pcsOf(c, [3, 7]);
const restTones = c => pcsOf(c, [3, 1, 5]);
const scale = c => pcsOf(c, [1, 9, 3, 11, 5, 13, 7]);
const isDom = c => iv(c, 3) === 4 && iv(c, 7) === 10;
// triplets played a little behind the beat, relaxed rather than exact
const T2 = 0.37, T3 = 0.71;

export class Soloist {
  constructor(rand = Math.random) { this.rand = rand; this.reset(); }
  reset() { this.last = 67; this.dir = 1; this.target = null; this.rest = 0; this.inPhrase = 0; this.queue = null; this.tie = false; this.hold = false; this.ranOn = false; this.unit = -1; this.endAt = 1; this.breathed = false; this.prev = null; this.clock = 0; }
  pick(list) { return list[Math.floor(this.rand() * list.length)]; }
  clamp(m) { return Math.max(LO - 2, Math.min(HI + 2, m)); }
  /** A note of the pitch classes `pcs` near `from`: `min`…`max` semitones away in the line's direction when there is one. */
  near(pcs, from, min, max) {
    const all = [];
    for (let m = Math.max(LO, from - 9); m <= Math.min(HI, from + 9); m++) if (pcs.includes(pc(m))) all.push(m);
    const want = all.filter(m => { const d = (m - from) * this.dir; return d >= min && d <= max; });
    if (want.length) return this.pick(want.slice(0, 2));
    const other = all.filter(m => m !== from).sort((a, b) => Math.abs(a - from) - Math.abs(b - from));
    return other.length ? other[0] : from;
  }
  /** The step of the chord's scale next to `m`, above (`d` = 1) or below (`d` = -1). */
  step(chord, m, d) { return scale(chord).includes(pc(m + d)) ? m + d : m + 2 * d; }
  /**
   * The notes of one beat.
   * @param chord      the chord this beat is played over (the substitute, when there is one)
   * @param nextChord  the chord of the next beat
   * @param changeNext the next beat starts another chord
   * @param lastBar    this beat is in the last bar: the line comes to rest on a chord tone and stops
   * @param firstOfLast it is the first beat of that bar
   * @param beatsLeft  beats to the end of the lap, this one included
   * @param simple     the chord is a substitute: plain eighths through its scale
   * @param changeIn   beats until the chord changes, this one included (1 = it changes on the next beat)
   * @param thenChord  the chord that follows this one
   * @param bar, beatInBar, bpb  where the beat is: bar of the lap (from 0), beat in the bar (from 0), beats in a bar
   * @returns [{off, midi, dur, v, art, damp}]  off and dur in beats (dur is the written length: the player cuts a
   *   'stac' short); art is 'pick', 'slur', 'slide', 'grace', 'stac' or 'ghost'; damp: the string is stopped after it
   */
  beat(at) { return this.articulate(this.line(at)); }
  /** How each note is played: picked, slurred from the one before, slid into, begun with a grace slide… */
  articulate(notes) {
    const at = this.clock++;
    for (const n of notes) {
      const start = at + n.off, p = this.prev;
      const joined = !!p && Math.abs(p.end - start) < 0.02 && p.art !== 'stac' && p.art !== 'ghost';
      const step = p ? n.midi - p.midi : 0;
      if (!n.art) {
        if (joined && step !== 0 && Math.abs(step) <= 2 && this.rand() < (n.off === 0 ? 0.45 : 0.22)) n.art = step === 1 && this.rand() < 0.4 ? 'slide' : 'slur';
        else if (!joined && n.dur >= 1 && this.rand() < 0.5) n.art = 'grace';
        else n.art = 'pick';
      }
      this.prev = { midi: n.midi, end: start + n.dur, art: n.art };
    }
    return notes;
  }
  line({ chord, nextChord, changeNext, lastBar, firstOfLast, beatsLeft = 4, simple = false, changeIn = 1, thenChord = null, bar = 0, beatInBar = 0, bpb = 4 }) {
    if (!chord) { this.target = null; this.queue = null; this.tie = false; this.hold = false; return []; }
    nextChord ||= chord;
    if (lastBar) {
      this.queue = null; this.tie = false; this.hold = false;
      if (!firstOfLast) return [];
      // the line comes to rest on the 3rd, the root or the 5th nearest to where it was heading
      const from = this.target ?? this.last, rt = restTones(chord);
      let m = from;
      if (!rt.includes(pc(from))) for (let k = 1; k < 7; k++) { if (rt.includes(pc(from - k)) && from - k >= LO) { m = from - k; break; } if (rt.includes(pc(from + k)) && from + k <= HI) { m = from + k; break; } }
      this.last = m; this.target = null; this.rest = 99;
      return [{ off: 0, midi: m, dur: Math.max(1, Math.min(3, beatsLeft - 0.5)), v: 0.82, damp: true }];
    }
    if (this.last > HI - 6) this.dir = -1; else if (this.last < LO + 6) this.dir = 1; else if (this.rand() < 0.12) this.dir = -this.dir;
    const plain = beatsLeft <= 8 || simple;                  // near the end and over substitutes: eighths only
    // the fourth bar of each four: the line breathes there, unless it ran on through the last one and may again now
    const fourth = bar % 4 === 3;
    if (fourth && this.unit !== bar) {
      this.unit = bar; this.breathed = false;
      this.mustBreathe = this.ranOn || this.rand() < 0.6;
      this.endAt = Math.min(bpb - 1, 1 + Math.floor(this.rand() * 2));    // the second or the third beat
    }
    if (!fourth && this.unit >= 0 && bar === this.unit + 1 && beatInBar === 0) { this.ranOn = !this.breathed; this.unit = -2; }
    const breathe = fourth && this.mustBreathe && !this.breathed && beatInBar >= this.endAt && this.rest === 0;
    if (this.rest > 0) {
      if (fourth) this.breathed = true;
      this.rest--;
      if (this.rest > 0) return [];
      // the phrase starts again on the next beat, with a pickup into it: mostly a step of the scale, sometimes a half step below
      this.inPhrase = 0;
      const T = this.target = this.near(changeNext ? guides(nextChord) : tones(nextChord), this.last, 0, 5);
      const pick = !simple && this.rand() < 0.2 ? T - 1 : this.step(nextChord, T, this.rand() < 0.6 ? -1 : 1);
      this.last = pick;
      return [{ off: 0.5, midi: pick, dur: 0.5, v: 0.62 }];
    }
    // a held note goes on through this beat, and an eighth leads into the next one
    if (this.hold) {
      this.hold = false;
      const T = this.target = this.near(changeNext ? guides(nextChord) : tones(nextChord), this.last, 1, 4);
      const lead = !simple && this.rand() < 0.25 ? T - 1 : this.step(nextChord, T, T > this.last ? -1 : 1);
      this.last = lead === this.last ? T + 1 : lead;
      return [{ off: 0.5, midi: this.last, dur: 0.5, v: 0.68 }];
    }
    // the second half of a figure that takes two beats
    if (this.queue) {
      const q = this.queue; this.queue = null; this.inPhrase++;
      this.dir = -1; this.last = q.last;
      this.target = this.near(tones(nextChord), q.last, 1, 3);   // the 9th falls by step into a chord tone
      return q.notes;
    }
    const tied = this.tie; this.tie = false;                 // this beat's note was played an eighth early and is still sounding
    const n1 = this.target ?? this.near(tones(chord), this.last, 0, 5);
    this.inPhrase++;
    const vOn = 0.72 + this.rand() * 0.06;
    // the end of a phrase, then a breath until the pickup into the next bar (sometimes a beat longer)
    if (breathe && !tied) {
      this.breathed = true;
      this.target = null; this.rest = Math.max(1, bpb - 1 - beatInBar) + (this.rand() < 0.3 ? 1 : 0);
      this.last = n1;
      if (this.rand() < 0.5) {                               // "be-bop": two eighths, the last one short and accented, on a chord tone below
        this.dir = -1;
        const m = this.near(tones(chord), n1, 3, 7);
        if (m < n1) { this.last = m; return [{ off: 0, midi: n1, dur: 0.5, v: vOn }, { off: 0.5, midi: m, dur: 0.5, v: 0.86, art: 'stac' }]; }
      }
      return [{ off: 0, midi: n1, dur: this.rest + 0.5, v: 0.78, damp: true }];   // a long note, left to ring through the breath
    }
    // where the next beat lands: a guide tone of the new chord when it changes, else the next chord tone along the line
    const aim = (min, max) => this.near(changeNext ? guides(nextChord) : tones(nextChord), n1, min, max);
    if (!plain && !tied && this.inPhrase > 1) {
      // from the 3rd up to the 9th
      const third = iv(chord, 3), top = n1 - third + 12 + iv(chord, 9);
      if (changeIn >= 2 && !(fourth && this.mustBreathe && !this.breathed) && pc(n1) === pc(chord.root + third) && top <= HI + 1 && this.rand() < 0.55) {
        const R = n1 - third, flat9 = isDom(chord) && changeIn === 2 && thenChord && pc(thenChord.root) === pc(chord.root + 5);
        const nin = flat9 ? R + 13 : top;
        this.queue = { notes: [{ off: 0, midi: R + iv(chord, 7), dur: 0.5, v: vOn }, { off: 0.5, midi: nin, dur: 0.5, v: 0.74 }], last: nin };
        this.last = R + iv(chord, 5);
        return [{ off: 0, midi: n1, dur: 0.5, v: vOn }, { off: 0.5, midi: this.last, dur: 0.5, v: 0.66 }];
      }
      const r = this.rand(), pArp = changeNext ? 0.08 : 0.16, pEncl = changeNext ? 0.24 : 0.12;
      if (changeIn >= 3 && !changeNext && this.rand() < 0.1) {   // a note held for a beat and a half
        if (fourth) this.breathed = true;
        this.hold = true; this.last = n1; this.target = null;
        return [{ off: 0, midi: n1, dur: 1.5, v: vOn + 0.04 }];
      }
      if (r < pArp) return this.arpeggio(chord, nextChord, changeNext, n1);
      if (r < pArp + pEncl) { const e = this.enclosure(nextChord, n1, aim(1, 4)); if (e) return e; }
      else if (r < pArp + pEncl + 0.06 && !changeNext) {          // a quarter note lets the line breathe without stopping
        this.target = aim(2, 5); this.last = n1;
        return this.rand() < 0.3 ? [{ off: 0, midi: n1, dur: 1, v: vOn + 0.06, art: 'stac' }] : [{ off: 0, midi: n1, dur: 1, v: vOn }];
      }
    }
    const out = this.eighths(chord, nextChord, n1, aim(changeNext ? 1 : 2, changeNext ? 3 : 5), simple, vOn);
    // the new chord's note an eighth early, held over the bar line
    if (changeNext && !plain && !tied && !(fourth && this.mustBreathe && !this.breathed) && this.rand() < 0.16) {
      out[1].midi = this.target; out[1].dur = 1; out[1].v = 0.8;
      this.last = this.target; this.tie = true;
    }
    return tied ? out.slice(1) : out;
  }
  // triplets up (or down) the chord, then the line turns round
  arpeggio(chord, nextChord, changeNext, n1) {
    const up = n1 < 68 || (n1 < 76 && this.rand() < 0.6);
    this.dir = up ? 1 : -1;
    const a = this.near(tones(chord), n1, 2, 5), b = this.near(tones(chord), a, 2, 5);
    this.dir = -this.dir;
    this.target = this.near(changeNext ? guides(nextChord) : tones(nextChord), b, 1, 4);
    this.last = b;
    return [{ off: 0, midi: n1, dur: T2, v: 0.76 }, { off: T2, midi: a, dur: T3 - T2, v: 0.64 }, { off: T3, midi: b, dur: 1 - T3, v: 0.7 }];
  }
  // triplets that close in on the target from the scale around it: mostly the step below then the step above, so the
  // note that leads in comes from above; a chromatic note only now and then, as the last one, from below
  enclosure(nextChord, n1, T) {
    const above = this.step(nextChord, T, 1);
    let below = this.step(nextChord, T, -1);
    if (above === n1 || below === n1) return null;           // no room to go round the target: the caller plays eighths
    const fromAbove = this.rand() < 0.7;
    if (!fromAbove && T - 1 !== n1 && this.rand() < 0.3) below = T - 1;
    const [x, y] = fromAbove ? [below, above] : [above, below];
    this.target = T; this.last = y;
    return [{ off: 0, midi: n1, dur: T2, v: 0.76 }, { off: T2, midi: this.clamp(x), dur: T3 - T2, v: 0.62 }, { off: T3, midi: this.clamp(y), dur: 1 - T3, v: 0.66 }];
  }
  // two eighths: the chord tone, then the note that leads to the next one
  eighths(chord, nextChord, n1, T, simple = false, vOn = 0.74) {
    this.target = T;
    const gap = Math.abs(T - n1), d = Math.sign(T - n1), opts = [];
    if (gap >= 3) {                                          // room for a passing tone of the scale
      const sc = scale(chord), lo = Math.min(T, n1), hi = Math.max(T, n1), mid = [];
      for (let m = lo + 1; m < hi; m++) if (sc.includes(pc(m))) mid.push(m);
      if (mid.length) opts.push(mid[Math.floor(mid.length / 2)]);
    } else if (gap === 2 && !simple && this.rand() < 0.6) opts.push(n1 + d);   // the chromatic passing tone of the bebop scales
    else if (!simple && this.rand() < 0.25) opts.push(T - 1);                  // a half step from below
    // else a step of the scale next to the target: over it when the line climbs, under it when the line falls
    const up = this.step(nextChord, T, 1), dn = this.step(nextChord, T, -1);
    opts.push(...(n1 < T ? [up, dn] : [dn, up]), T - 1, T + 1);
    const n2 = opts.find(m => m !== n1 && m !== T);
    this.last = n2;
    // some upbeats short and accented, some swallowed; now and then a short note on the beat
    const a = this.rand(), b = this.rand();
    const second = a < 0.18 ? { v: 0.84, art: 'stac' } : a < 0.31 ? { v: 0.44, art: 'ghost' } : { v: 0.64 + this.rand() * 0.08 };
    return [{ off: 0, midi: n1, dur: 0.5, v: vOn, ...(b < 0.08 ? { art: 'stac' } : {}) }, { off: 0.5, midi: this.clamp(n2), dur: 0.5, ...second }];
  }
}
