import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRoles, substitute, subCandidates, pickSubs, ruleShifts, normRule, ruleName, randomRules, whereOf, whereName } from '../src/subs.js';

test('finds ii–V–I in major and minor', () => {
  assert.deepEqual(findRoles(['D-7', 'G7', 'C^7', 'G-7', 'C7', 'F^7']).roles, ['ii', 'V', 'I', 'ii', 'V', 'I']);
  assert.deepEqual(findRoles(['D-7', 'G7', 'C^7', 'G-7', 'C7', 'F^7']).group, [0, 0, 0, 1, 1, 1]);
  assert.deepEqual(findRoles(['D-7b5', 'G7b9', 'C-6']).roles, ['ii', 'V', 'I']);
  assert.deepEqual(findRoles(['C#-7', 'F#7', 'B^7']).roles, ['ii', 'V', 'I']);
});

test('a ii–V without its I, and chords outside any ii–V', () => {
  assert.deepEqual(findRoles(['D-7', 'G7', 'Eb^7']).roles, ['ii', 'V', null]);
  const r = findRoles(['C^7', 'A7', 'F^7']);
  assert.deepEqual(r.roles, [null, null, null]);
  assert.deepEqual(r.kinds, ['I', 'V', 'I']);
});

test('substitutes keep the kind of chord', () => {
  assert.equal(substitute('G7', 6), 'Db7');
  assert.equal(substitute('G7b9', 6), 'Db7b9');
  assert.equal(substitute('D-7', 6), 'Ab-7');
  assert.equal(substitute('G7', 3), 'Bb7');
});

test('rules: directions, all of them, older rules', () => {
  assert.deepEqual(ruleShifts({ t: 'm3', dir: 'all' }), [3, 6, 9]);
  assert.deepEqual(ruleShifts({ t: 'tri' }), [6]);
  assert.deepEqual(normRule({ t: 'hdn', d: 'V', w: 'iivi' }), { t: 'st', dir: 'dn', d: 'V', w: 'V' });
  assert.equal(ruleName({ t: 'st', dir: 'up' }), 'half up');
  assert.equal(ruleName({ t: 'm3', dir: 'dn' }), '3m ↓');
  const L = ['D-7', 'G7', 'C^7'];
  assert.deepEqual(subCandidates(L, [{ t: 'm3', dir: 'all', d: 'ii', w: 'ii' }])[0].list, ['F-7', 'Ab-7', 'B-7']);
});

test('candidates: from one degree, written under another', () => {
  const L = ['D-7', 'G7', 'C^7', 'A7'];
  assert.deepEqual(subCandidates(L, [{ t: 'tri', d: 'V', w: 'V' }]).map(c => c.list), [[], ['Db7'], [], []]);
  assert.deepEqual(subCandidates(L, [{ t: 'tri', d: 'V', w: 'I' }]).map(c => c.list), [[], [], ['Db7'], []]);
  assert.deepEqual(subCandidates(L, [{ t: 'tri', d: 'V', w: 'all' }]).map(c => c.list), [['Db7'], ['Db7'], ['Db7'], []]);
});

test('picks: the same everywhere, or per key', () => {
  const L = ['D-7', 'G7', 'C^7', 'G-7', 'C7', 'F^7', 'C-7', 'F7', 'Bb^7', 'F-7', 'Bb7', 'Eb^7'];
  const c = subCandidates(L, [{ t: 'tri', d: 'V', w: 'V' }, { t: 'm3', dir: 'up', d: 'V', w: 'V' }]);
  const same = pickSubs(c, 'same').filter(Boolean);
  assert.equal(new Set(same.map(s => substitute(s, 6) === null)).size, 1);
  const kinds = same.map((s, k) => s === substitute(['G7', 'C7', 'F7', 'Bb7'][k], 6));
  assert.equal(new Set(kinds).size, 1);          // every V gets the same kind of substitution
  const key = pickSubs(c, 'key').filter(Boolean);
  assert.equal(key.length, 4);
});

test('do mòbil: written in C, moved to every key', () => {
  const L = ['D-7', 'G7', 'C^7', 'G-7', 'C7', 'F^7'];
  const c = subCandidates(L, [{ t: 'do', chord: 'F-7', w: 'ii' }]);
  assert.deepEqual(c.map(x => x.list), [['F-7'], [], [], ['Bb-7'], [], []]);
  assert.equal(ruleName({ t: 'do', chord: 'F-7', w: 'ii' }), '3m ↑');
  assert.equal(ruleName({ t: 'do', chord: 'Db7', w: 'V' }), 'Tritò');
});

test('varied picks: no same root three times when there is a choice', () => {
  const L = ['D-7', 'G7', 'C^7'];
  const c = subCandidates(L, [{ t: 'do', chord: 'Ab-7', w: 'ii' }, { t: 'do', chord: 'Bb-7', w: 'ii' }, { t: 'do', chord: 'Ab7', w: 'V' }, { t: 'do', chord: 'Db7', w: 'V' }, { t: 'do', chord: 'Ab^7', w: 'I' }, { t: 'do', chord: 'E-7', w: 'I' }]);
  for (let seed = 0; seed < 20; seed++) {
    const p = pickSubs(c, 'key', seed);
    const roots = p.map(x => x.replace(/[-^7]+$/, ''));
    assert.ok(new Set(roots).size === 3, p.join(' '));
  }
});

test('random rules: one to three valid ones, each under a different chord', () => {
  let seed = 7; const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const sizes = new Set();
  for (let k = 0; k < 200; k++) {
    const rules = randomRules(rand);
    sizes.add(rules.length);
    assert.ok(rules.length >= 1 && rules.length <= 3);
    assert.equal(new Set(rules.map(r => r.w)).size, rules.length);
    for (const r of rules) {
      assert.deepEqual(normRule(r), r);
      assert.ok(ruleShifts(r).length > 0);
      assert.ok(subCandidates(['D-7', 'G7', 'C^7'], [r]).some(c => c.list.length), 'writes something');
    }
  }
  assert.deepEqual([...sizes].sort(), [1, 2, 3]);
});

test('a rule can write its substitute under two chords of the ii–V–I', () => {
  const labels = ['D-7', 'G7', 'C^7'];
  const c = subCandidates(labels, [{ t: 'tri', dir: null, d: 'V', w: 'ii+V' }]);
  assert.deepEqual(c.map(x => x.list), [['Db7'], ['Db7'], []]);
  const d = subCandidates(labels, [{ t: 'do', chord: 'Fm7', w: 'V+I' }]);
  assert.deepEqual(d.map(x => x.list), [[], ['Fm7'], ['Fm7']]);
  assert.equal(whereOf(['I', 'ii']), 'ii+I');
  assert.equal(whereOf(['V', 'I', 'ii']), 'all');
  assert.deepEqual(normRule({ t: 'tri', d: 'V', w: 'I+V' }), { t: 'tri', dir: null, d: 'V', w: 'V+I' });
  assert.equal(whereName('ii+V'), 'ii + V');
});

test('a chord repeated in the next bar belongs to the same ii–V–I', () => {
  const r = findRoles(['D-7', 'D-7', 'G7', 'C^7', 'C^7']);
  assert.deepEqual(r.roles, ['ii', null, 'V', 'I', null]);
  assert.deepEqual(r.head, [0, 0, 2, 3, 3]);
});
