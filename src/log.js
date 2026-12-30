// Practice log: how long you played, day by day and exercise by exercise. Pure, no DOM.
// It lives under its own storage key, apart from the settings, so no settings migration and no new version of the
// app ever touches it; a copy can be saved to a file and merged back in.

export const LOG_KEY = 'jd.log';

/** The local calendar day of a date, as YYYY-MM-DD. */
export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };

/** A log as read from storage or a file: always { v, days: { YYYY-MM-DD: { sec, ex: { id: { t, sec, bpm } } } } }. */
export function normLog(o) {
  const out = { v: 1, days: {} };
  const days = o && typeof o === 'object' && o.days && typeof o.days === 'object' ? o.days : {};
  for (const [k, d] of Object.entries(days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !d || typeof d !== 'object') continue;
    const ex = {};
    for (const [id, e] of Object.entries(d.ex || {})) {
      if (!e || typeof e !== 'object') continue;
      ex[id] = { t: String(e.t || '').slice(0, 120), sec: Math.max(0, +e.sec || 0), bpm: Math.max(0, +e.bpm || 0) };
    }
    const sum = Object.values(ex).reduce((a, e) => a + e.sec, 0);
    out.days[k] = { sec: Math.max(+d.sec || 0, sum), ex };
  }
  return out;
}

/** Adds some playing time to today (or the given date): to the day and to the exercise, keeping its fastest tempo. */
export function addTime(log, { id, title, sec, bpm }, d = new Date()) {
  if (!(sec > 0)) return log;
  const k = dayKey(d);
  const day = log.days[k] || (log.days[k] = { sec: 0, ex: {} });
  day.sec += sec;
  const e = day.ex[id] || (day.ex[id] = { t: title || '', sec: 0, bpm: 0 });
  if (title) e.t = title;
  e.sec += sec;
  e.bpm = Math.max(e.bpm || 0, bpm || 0);
  return log;
}

/** A day counts once you have played at least this long. */
export const MIN_DAY = 60;
const played = (log, d) => ((log.days[dayKey(d)] || {}).sec || 0) >= MIN_DAY;

/** Days in a row with practice, up to today; today not played yet does not break it (it still counts from yesterday). */
export function streak(log, d = new Date()) {
  let x = played(log, d) ? d : addDays(d, -1), n = 0;
  while (played(log, x)) { n++; x = addDays(x, -1); }
  return n;
}

/** Seconds played over the last n days, today included. */
export function lastDays(log, n, d = new Date()) {
  let s = 0;
  for (let i = 0; i < n; i++) s += (log.days[dayKey(addDays(d, -i))] || {}).sec || 0;
  return s;
}

export const total = log => Object.values(log.days).reduce((a, x) => a + (x.sec || 0), 0);

/** The exercises of the last n days, most played first: { id, t, sec, bpm }. */
export function topExercises(log, n, d = new Date()) {
  const m = {};
  for (let i = 0; i < n; i++) {
    const day = log.days[dayKey(addDays(d, -i))];
    if (!day) continue;
    for (const [id, e] of Object.entries(day.ex)) {
      const x = m[id] || (m[id] = { id, t: e.t, sec: 0, bpm: 0 });
      x.sec += e.sec; x.bpm = Math.max(x.bpm, e.bpm); if (!x.t) x.t = e.t;
    }
  }
  return Object.values(m).sort((a, b) => b.sec - a.sec);
}

/** Seconds per day for the last `weeks` whole weeks (Monday first), oldest first, ending with the week of today. */
export function calendar(log, weeks, d = new Date()) {
  const dow = (d.getDay() + 6) % 7;   // Monday = 0
  const start = addDays(d, -dow - 7 * (weeks - 1));
  const out = [];
  for (let i = 0; i < weeks * 7; i++) {
    const x = addDays(start, i);
    out.push({ key: dayKey(x), sec: (log.days[dayKey(x)] || {}).sec || 0, future: x > d });
  }
  return out;
}

/** Two logs (this device's and a saved copy) as one: for each day and exercise, the larger of the two. */
export function mergeLogs(a, b) {
  const A = normLog(a), B = normLog(b);
  for (const [k, d] of Object.entries(B.days)) {
    const day = A.days[k] || (A.days[k] = { sec: 0, ex: {} });
    for (const [id, e] of Object.entries(d.ex)) {
      const x = day.ex[id];
      if (!x) day.ex[id] = { ...e };
      else { x.sec = Math.max(x.sec, e.sec); x.bpm = Math.max(x.bpm, e.bpm); if (!x.t) x.t = e.t; }
    }
    const sum = Object.values(day.ex).reduce((s, e) => s + e.sec, 0);
    day.sec = Math.max(day.sec, d.sec, sum);
  }
  return A;
}
