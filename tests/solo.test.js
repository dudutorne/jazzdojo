import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Soloist } from '../src/solo.js';
import { parseChord, degreeInterval } from '../src/theory.js';

const pcs = (c, degs) => degs.map(d => (c.root + degreeInterval(c, d, { sharp11: false })) % 12);
function rng(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

/** Plays a progression of 4/4 bars ([label, substitute?]) the way the app does and returns every beat with its notes. */
function play(S, bars) {
  const prog = bars.map(([l, sub]) => ({ chord: parseChord(l), sub: !!sub })), N = prog.length, out = [];
  const same = (a, b) => a.root === b.root && a.q === b.q;
  for (let bar = 0; bar < N; bar++) for (let beat = 0; beat < 4; beat++) {
    const { chord, sub } = prog[bar], left = (N - bar) * 4 - beat, lastBar = bar === N - 1;
    const nextChord = beat === 3 ? prog[Math.min(N - 1, bar + 1)].chord : chord;
    let changeIn = 4 - beat, thenChord = null;
    for (let j = bar + 1; j < N && !thenChord; j++) { if (same(prog[j].chord, chord)) changeIn += 4; else thenChord = prog[j].chord; }
    changeIn = Math.min(changeIn, left - 4);
    const notes = S.beat({ chord, nextChord, changeNext: !same(nextChord, chord), lastBar, firstOfLast: lastBar && beat === 0, beatsLeft: left,
      simple: sub && !lastBar, changeIn, thenChord, bar, beatInBar: beat, bpb: 4 });
    out.push({ bar, beat, chord, sub, lastBar, notes });
  }
  return out;
}
const TUNE = [['D-7'], ['G7'], ['C^7'], ['C^7'], ['D-7'], ['Db7', true], ['C^7'], ['A7'], ['D-7'], ['G7'], ['C^7'], ['C^7']];

test('chord tones on every beat, in range, and a resolved long note in the last bar', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const beats = play(new Soloist(rng(seed)), TUNE);
    for (const { chord, lastBar, beat, notes } of beats) {
      for (const n of notes) {
        assert.ok(n.midi >= 50 && n.midi <= 90, 'range ' + n.midi);
        assert.ok(n.off === 0 || n.off === 0.5 || (n.off > 0.3 && n.off < 0.75), 'eighths and triplets only: ' + n.off);
        if (n.off === 0 && !lastBar) assert.ok(pcs(chord, [1, 3, 5, 7]).includes(n.midi % 12), `seed ${seed}: chord tone on the beat`);
      }
      assert.ok(new Set(notes.map(n => n.off)).size === notes.length, 'one note at a time');
      if (lastBar && beat > 0) assert.equal(notes.length, 0);
    }
    const last = beats[beats.length - 4];
    assert.equal(last.notes.length, 1);
    assert.ok(last.notes[0].dur >= 1);
    assert.ok(pcs(last.chord, [1, 3, 5]).includes(last.notes[0].midi % 12), 'resolves on the 3rd, the root or the 5th');
  }
});

test('over a substitution: plain eighths, all notes from the scale', () => {
  for (let seed = 1; seed <= 60; seed++) {
    for (const { chord, sub, notes } of play(new Soloist(rng(seed)), TUNE)) {
      if (!sub) continue;
      const sc = pcs(chord, [1, 9, 3, 11, 5, 13, 7]);
      for (const n of notes) {
        assert.ok(n.off === 0 || n.off === 0.5, 'eighths only');
        if (n.off === 0) assert.ok(sc.includes(n.midi % 12), 'in the scale ' + n.midi);
      }
    }
  }
});

test('bebop vocabulary turns up: 3 to flat 9 on the dominant, anticipations, upbeat endings', () => {
  let flat9 = 0, held = 0, bop = 0, trip = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const beats = play(new Soloist(rng(seed)), TUNE);
    beats.forEach(({ chord, notes }, i) => {
      const nx = beats[i + 1];
      // B D | F Ab over G7 into C
      if (chord.label === 'G7' && nx && nx.chord.label === 'G7' && notes.length === 2 && nx.notes.length === 2
        && [notes[0], notes[1], nx.notes[0], nx.notes[1]].map(n => n.midi % 12).join() === '11,2,5,8') flat9++;
      if (notes.some(n => n.off === 0.5 && n.dur === 1)) { held++; assert.ok(!nx.notes.some(n => n.off === 0), 'the held note is not played again'); }
      if (notes.length === 2 && notes[1].art === 'stac') bop++;
      if (notes.length === 3) trip++;
    });
  }
  assert.ok(flat9 > 5, '3–5–♭7–♭9: ' + flat9);
  assert.ok(held > 20, 'anticipations: ' + held);
  assert.ok(bop > 20, 'upbeat endings: ' + bop);
  assert.ok(trip > 50, 'triplets: ' + trip);
});

test('phrases of four bars: a breath in the fourth bar, never two of them run through', () => {
  const LONG = [...TUNE, ...TUNE, ['D-7'], ['G7'], ['C^7'], ['C^7']];   // 28 bars
  let ranOn = 0, total = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const beats = play(new Soloist(rng(seed)), LONG);
    // a bar breathes when a beat in it starts no note, or a note is held a beat and a half or more
    const breathes = bar => beats.filter(x => x.bar === bar).some(x => !x.notes.some(n => n.off === 0) || x.notes.some(n => n.dur >= 1.4));
    let prev = true;
    for (let bar = 3; bar < LONG.length - 1; bar += 4) {
      const b = breathes(bar); total++;
      if (!b) { ranOn++; assert.ok(prev, `seed ${seed}: ran on through bars ${bar - 3} and ${bar + 1}`); }
      prev = b;
    }
  }
  assert.ok(ranOn > total * 0.15 && ranOn < total * 0.5, `runs on now and then: ${ranOn}/${total}`);
});

test('articulation: every way of playing a note turns up, and most notes are picked', () => {
  const count = {}; let total = 0;
  for (let seed = 1; seed <= 100; seed++) {
    let prev = null;
    for (const { notes } of play(new Soloist(rng(seed)), TUNE)) for (const n of notes) {
      count[n.art] = (count[n.art] || 0) + 1; total++;
      assert.ok(['pick', 'slur', 'slide', 'grace', 'stac', 'ghost'].includes(n.art), 'art ' + n.art);
      if (n.art === 'slur' || n.art === 'slide') assert.ok(prev && Math.abs(n.midi - prev.midi) <= 2 && n.midi !== prev.midi, 'slurs are steps');
      if (n.art === 'slide') assert.equal(n.midi - prev.midi, 1, 'a slide comes up from the fret below');
      prev = n;
    }
  }
  const share = k => (count[k] || 0) / total;
  assert.ok(share('pick') > 0.5, 'picked ' + share('pick'));
  assert.ok(share('slur') > 0.08, 'slurred ' + share('slur'));
  assert.ok(share('stac') > 0.05, 'short ' + share('stac'));
  assert.ok(share('ghost') > 0.03, 'ghost ' + share('ghost'));
  assert.ok(share('slide') > 0.004 && share('grace') > 0.004, `slides ${share('slide')} ${share('grace')}`);
});
