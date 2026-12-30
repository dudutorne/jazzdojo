import test from 'node:test';
import assert from 'node:assert/strict';
import { normLog, addTime, streak, lastDays, total, topExercises, calendar, mergeLogs, dayKey } from '../src/log.js';

const D = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };

test('addTime adds to the day and the exercise, keeping the fastest tempo', () => {
  const log = normLog(null);
  addTime(log, { id: 'a', title: 'Cicle', sec: 30, bpm: 90 }, D('2026-12-30'));
  addTime(log, { id: 'a', title: 'Cicle', sec: 45, bpm: 120 }, D('2026-12-30'));
  addTime(log, { id: 'b', title: 'Blues', sec: 15, bpm: 100 }, D('2026-12-30'));
  const day = log.days['2026-12-30'];
  assert.equal(day.sec, 90);
  assert.deepEqual(day.ex.a, { t: 'Cicle', sec: 75, bpm: 120 });
  assert.equal(total(log), 90);
});

test('streak counts days in a row of at least a minute, and today not played yet does not break it', () => {
  const log = normLog(null);
  for (const k of ['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29']) addTime(log, { id: 'a', sec: 120 }, D(k));
  addTime(log, { id: 'a', sec: 20 }, D('2026-12-25'));   // too short to count
  assert.equal(streak(log, D('2026-12-30')), 4);
  addTime(log, { id: 'a', sec: 70 }, D('2026-12-30'));
  assert.equal(streak(log, D('2026-12-30')), 5);
  assert.equal(streak(log, D('2027-01-01')), 0);
});

test('lastDays and topExercises look back n days', () => {
  const log = normLog(null);
  addTime(log, { id: 'a', title: 'A', sec: 100, bpm: 80 }, D('2026-12-30'));
  addTime(log, { id: 'b', title: 'B', sec: 300, bpm: 140 }, D('2026-12-28'));
  addTime(log, { id: 'a', title: 'A', sec: 50, bpm: 96 }, D('2026-12-20'));
  assert.equal(lastDays(log, 7, D('2026-12-30')), 400);
  assert.deepEqual(topExercises(log, 7, D('2026-12-30')).map(x => [x.id, x.sec, x.bpm]), [['b', 300, 140], ['a', 100, 80]]);
});

test('calendar ends with the week of today, Monday first', () => {
  const cal = calendar(normLog(null), 2, D('2026-12-30'));   // a Wednesday
  assert.equal(cal.length, 14);
  assert.equal(cal[0].key, '2026-12-21');
  assert.equal(cal[9].key, '2026-12-30');
  assert.equal(cal[10].future, true);
});

test('normLog survives junk, and mergeLogs keeps the larger of each entry', () => {
  assert.deepEqual(normLog({ days: { nope: 1, '2026-12-30': { sec: 'x', ex: { a: { sec: 10 } } } } }).days, { '2026-12-30': { sec: 10, ex: { a: { t: '', sec: 10, bpm: 0 } } } });
  const a = normLog(null), b = normLog(null);
  addTime(a, { id: 'x', title: 'X', sec: 100, bpm: 90 }, D('2026-12-30'));
  addTime(b, { id: 'x', title: 'X', sec: 60, bpm: 120 }, D('2026-12-30'));
  addTime(b, { id: 'y', title: 'Y', sec: 30, bpm: 70 }, D('2026-12-29'));
  const m = mergeLogs(a, b);
  assert.deepEqual(m.days['2026-12-30'].ex.x, { t: 'X', sec: 100, bpm: 120 });
  assert.equal(m.days['2026-12-29'].sec, 30);
  assert.equal(dayKey(D('2026-01-05')), '2026-01-05');
});
