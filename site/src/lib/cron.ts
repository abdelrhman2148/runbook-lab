// 5-field cron parser + "next runs" calculator, in UTC (GitHub Actions evaluates schedules in UTC).
// No @daily-style macros: GitHub Actions does not accept them. Unit-tested in tests/cron.test.ts.

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

interface FieldSpec { name: string; min: number; max: number; names?: string[]; nameOffset?: number }
const SPECS: FieldSpec[] = [
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day of month', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12, names: MONTHS, nameOffset: 1 },
  { name: 'day of week', min: 0, max: 6, names: DAYS, nameOffset: 0 },
];

export interface ParsedCron {
  minutes: number[];
  hours: number[];
  doms: number[];
  months: number[];
  dows: number[];
  domRestricted: boolean;
  dowRestricted: boolean;
  fields: string[];
}

function parseValue(tok: string, spec: FieldSpec): number {
  const upper = tok.toUpperCase();
  if (spec.names) {
    const idx = spec.names.indexOf(upper);
    if (idx >= 0) return idx + (spec.nameOffset ?? 0);
  }
  if (!/^\d+$/.test(tok)) throw new Error(`${spec.name}: "${tok}" is not a number${spec.names ? ' or name' : ''}`);
  const n = Number(tok);
  if (n < spec.min || n > spec.max) {
    const extra = spec.name === 'day of week' && n === 7 ? ' (GitHub documents 0-6 or SUN-SAT; use 0 for Sunday)' : '';
    throw new Error(`${spec.name}: ${n} is outside ${spec.min}-${spec.max}${extra}`);
  }
  return n;
}

function parseField(text: string, spec: FieldSpec): { values: number[]; restricted: boolean } {
  const set = new Set<number>();
  let restricted = true;
  for (const part of text.split(',')) {
    if (part === '') throw new Error(`${spec.name}: empty item in list`);
    const [rangePart, stepPart, extra] = part.split('/');
    if (extra !== undefined) throw new Error(`${spec.name}: too many "/" in "${part}"`);
    let step = 1;
    if (stepPart !== undefined) {
      if (!/^\d+$/.test(stepPart) || Number(stepPart) < 1) throw new Error(`${spec.name}: step "${stepPart}" must be a positive number`);
      step = Number(stepPart);
    }
    let lo: number, hi: number;
    if (rangePart === '*') {
      lo = spec.min; hi = spec.max;
      if (stepPart === undefined) restricted = false;
    } else if (rangePart.includes('-')) {
      const [a, b, c] = rangePart.split('-');
      if (c !== undefined || a === '' || b === '') throw new Error(`${spec.name}: bad range "${rangePart}"`);
      lo = parseValue(a, spec); hi = parseValue(b, spec);
      if (lo > hi) throw new Error(`${spec.name}: range ${rangePart} goes backwards`);
    } else {
      lo = parseValue(rangePart, spec);
      hi = stepPart !== undefined ? spec.max : lo; // "5/15" means 5-max step 15
    }
    for (let v = lo; v <= hi; v += step) set.add(v);
  }
  return { values: [...set].sort((a, b) => a - b), restricted };
}

export function parseCron(expr: string): ParsedCron {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) throw new Error(`Expected 5 fields (minute hour day-of-month month day-of-week), got ${fields.length}`);
  const [mi, ho, dom, mo, dow] = fields.map((f, i) => parseField(f, SPECS[i]));
  return {
    minutes: mi.values, hours: ho.values, doms: dom.values, months: mo.values, dows: dow.values,
    domRestricted: dom.restricted, dowRestricted: dow.restricted, fields,
  };
}

function dayMatches(c: ParsedCron, y: number, m: number, d: number): boolean {
  if (!c.months.includes(m + 1)) return false;
  const dowOk = c.dows.includes(new Date(Date.UTC(y, m, d)).getUTCDay());
  const domOk = c.doms.includes(d);
  // Standard cron rule: if both day fields are restricted, a day matches when EITHER matches.
  if (c.domRestricted && c.dowRestricted) return domOk || dowOk;
  return domOk && dowOk;
}

/** Next `count` run times strictly after `from` (UTC). Looks ahead at most ~8 years. */
export function nextRuns(expr: string, from: Date, count = 5): Date[] {
  const c = parseCron(expr);
  const out: Date[] = [];
  const start = new Date(from.getTime());
  start.setUTCSeconds(0, 0);
  let y = start.getUTCFullYear(), m = start.getUTCMonth(), d = start.getUTCDate();
  const limit = Date.UTC(y + 8, m, d);
  while (out.length < count && Date.UTC(y, m, d) <= limit) {
    if (dayMatches(c, y, m, d)) {
      for (const h of c.hours) for (const mi of c.minutes) {
        const t = Date.UTC(y, m, d, h, mi);
        if (t > from.getTime() && out.length < count) out.push(new Date(t));
      }
    }
    const next = new Date(Date.UTC(y, m, d + 1));
    y = next.getUTCFullYear(); m = next.getUTCMonth(); d = next.getUTCDate();
  }
  return out;
}

/** Smallest gap in minutes between two consecutive runs within a day (0..1439), or null if once a day or less. */
export function minGapMinutes(expr: string): number | null {
  const c = parseCron(expr);
  const times: number[] = [];
  for (const h of c.hours) for (const mi of c.minutes) times.push(h * 60 + mi);
  if (times.length < 2) return null;
  let min = Infinity;
  for (let i = 1; i < times.length; i++) min = Math.min(min, times[i] - times[i - 1]);
  return min;
}

export function warnings(expr: string): string[] {
  const w: string[] = [];
  const c = parseCron(expr);
  const gap = minGapMinutes(expr);
  if (gap !== null && gap < 5) w.push('GitHub documents 5 minutes as the shortest interval for scheduled workflows. Runs closer together than that may not behave as written.');
  if (c.domRestricted && c.dowRestricted) w.push('Both day-of-month and day-of-week are set. Standard cron runs on days matching EITHER, not both. This surprises people.');
  w.push('Times are UTC. Scheduled runs can be delayed when GitHub is busy, only use the default branch, and in public repos GitHub disables schedules after 60 days without repo activity.');
  return w;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const fmtUtc = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC (${DAYS[d.getUTCDay()]})`;

/** Short human description. Intentionally simple; the next-runs list is the source of truth. */
export function describe(expr: string): string {
  const c = parseCron(expr);
  const list = (v: number[], f: (n: number) => string) => (v.length <= 6 ? v.map(f).join(', ') : `${v.length} values`);
  const t = (h: number, mi: number) => `${pad(h)}:${pad(mi)}`;
  let time: string;
  if (c.minutes.length === 60 && c.hours.length === 24) time = 'every minute';
  else if (c.hours.length === 24) time = c.minutes.length === 1 ? `at minute ${c.minutes[0]} of every hour` : `at minutes ${list(c.minutes, String)} of every hour`;
  else if (c.minutes.length * c.hours.length <= 4) time = 'at ' + c.hours.flatMap((h) => c.minutes.map((mi) => t(h, mi))).join(', ');
  else time = `at minutes ${list(c.minutes, String)} past hours ${list(c.hours, String)}`;
  const days: string[] = [];
  if (c.domRestricted) days.push(`on day-of-month ${list(c.doms, String)}`);
  if (c.dowRestricted) days.push(`on ${list(c.dows, (n) => DAYS[n])}`);
  const joiner = c.domRestricted && c.dowRestricted ? ' OR ' : ' and ';
  const dayText = days.length ? ' ' + days.join(joiner) : ' every day';
  const monthText = c.months.length === 12 ? '' : ` in ${list(c.months, (n) => MONTHS[n - 1])}`;
  return `Runs ${time}${dayText}${monthText} (UTC).`;
}
