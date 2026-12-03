// Terraform version constraint checker.
// Terraform parses constraints with two different libraries:
//  - required_version (Terraform core): hashicorp/go-version. Terraform rejects prerelease
//    constraints there and compares only the core X.Y.Z of its own version.
//  - required_providers version: apparentlymart/go-versions (Ruby-style, comma-separated).
// The two disagree on some inputs (e.g. "~> 1", "v1.0", a trailing comma, prereleases).
// Cross-checked against both Go libraries in tested-tools/tf-version-constraints/.
// Build metadata ("+...") is out of scope and reported as unsupported.

export type Mode = 'core' | 'provider';

export interface Ver { nums: number[]; pre: string }
export interface Part { text: string; op: string; ver: Ver; specified: number; meaning: string }
export interface Result { version: string; allowed: boolean; note?: string }
export interface Report { mode: Mode; parts: Part[]; results: Result[]; selected?: string; warnings: string[] }

const fmt = (v: Ver) => v.nums.join('.') + (v.pre ? '-' + v.pre : '');
const pad3 = (n: number[]) => { const a = n.slice(); while (a.length < 3) a.push(0); return a; };

// ---------- shared semver-ish comparison (numbers, then prerelease per SemVer 2.0) ----------
function cmpPre(a: string, b: string): number {
  if (a === b) return 0;
  if (!a) return 1; if (!b) return -1;
  const pa = a.split('.'), pb = b.split('.');
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (i >= pa.length) return -1; if (i >= pb.length) return 1;
    const x = pa[i], y = pb[i];
    const xn = /^\d+$/.test(x), yn = /^\d+$/.test(y);
    if (xn && yn) { const d = Number(x) - Number(y); if (d) return d < 0 ? -1 : 1; continue; }
    if (xn) return -1; if (yn) return 1;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}
function cmpNums(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0, y = b[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}
export function compare(a: Ver, b: Ver): number { return cmpNums(a.nums, b.nums) || cmpPre(a.pre, b.pre); }

// A version you type into the "versions to test" box: X.Y.Z with an optional -prerelease.
export function parseVersion(s: string): Ver {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(s.trim());
  if (!m) throw new Error(`"${s.trim()}" is not a version like 1.9.0 or 2.0.0-beta1`);
  return { nums: [+m[1], +m[2], +m[3]], pre: m[4] ?? '' };
}

// ---------- required_version: hashicorp/go-version rules ----------
const GO_VER = String.raw`v?([0-9]+(?:\.[0-9]+)*?)(-([0-9]+[0-9A-Za-z\-~]*(?:\.[0-9A-Za-z\-~]+)*)|(?:-?([A-Za-z\-~]+[0-9A-Za-z\-~]*(?:\.[0-9A-Za-z\-~]+)*)))?(\+([0-9A-Za-z\-~]+(?:\.[0-9A-Za-z\-~]+)*))??`;
const GO_CONSTRAINT = new RegExp(String.raw`^\s*(<=|>=|!=|~>|<|>|=|)\s*(` + GO_VER + String.raw`)\s*$`);

function parseCore(input: string): Part[] {
  return input.split(',').map((raw) => {
    const m = GO_CONSTRAINT.exec(raw);
    if (!m) throw new Error(`Terraform rejects this: "${raw.trim() || (input.trim() ? '(empty part after a comma)' : '(empty string)')}" is not a valid constraint (Invalid version constraint).`);
    if (m[7] !== undefined && m[7] !== '') throw new Error('Build metadata (+...) is not supported by this checker.');
    const pre = m[5] ?? m[6] ?? '';
    if (pre) throw new Error(`Terraform rejects prerelease parts in required_version ("${raw.trim()}"): "Prerelease version constraints are not supported".`);
    const segs = m[3].split('.').map(Number);
    if (segs.some((n) => !Number.isSafeInteger(n))) throw new Error(`Number too large in "${raw.trim()}".`);
    const op = m[1] || '=';
    const ver: Ver = { nums: pad3(segs), pre: '' };
    return { text: raw.trim(), op, ver, specified: segs.length, meaning: coreMeaning(op, ver, segs.length) };
  });
}

function coreMeaning(op: string, c: Ver, si: number): string {
  const v = c.nums.join('.');
  switch (op) {
    case '=': return `exactly ${v}`;
    case '!=': return `anything except ${v}`;
    case '~>': {
      if (si === 1) return `>= ${v} with NO upper bound (go-version treats a one-number "~>" like ">=")`;
      const upper = c.nums.slice(0, si - 1); upper[upper.length - 1]++;
      return `>= ${v} and < ${pad3(upper).join('.')}`;
    }
    default: return `${op} ${v}`;
  }
}

function coreCheck(p: Part, v: Ver): boolean {
  const c = p.ver, d = cmpNums(v.nums, c.nums);
  switch (p.op) {
    case '=': return d === 0;
    case '!=': return d !== 0;
    case '>': return d > 0;
    case '<': return d < 0;
    case '>=': return d >= 0;
    case '<=': return d <= 0;
    case '~>': {
      if (d < 0) return false;
      const cs = c.nums.length;
      if (cs > v.nums.length) return false;
      for (let i = 0; i < p.specified - 1; i++) if (v.nums[i] !== c.nums[i]) return false;
      return !(c.nums[cs - 1] > v.nums[cs - 1]);
    }
  }
  return false;
}

// ---------- required_providers: apparentlymart/go-versions Ruby-style rules ----------
function parseProvider(input: string): Part[] {
  const parts: Part[] = [];
  if (input.trim() === '') return parts; // treated as "no version argument" (see check())
  // Terraform first decodes the string with hashicorp/go-version (same syntax as required_version,
  // prereleases allowed), then re-parses it with go-versions. Both must accept it.
  for (const raw of input.split(',')) {
    const m = GO_CONSTRAINT.exec(raw);
    if (!m) throw new Error(`Terraform rejects this: "${raw.trim() || '(empty part after a comma)'}" is not a valid constraint (Invalid version constraint).`);
    if (m[7] !== undefined && m[7] !== '') throw new Error('Build metadata (+...) is not supported by this checker.');
  }
  let rest = input.trim();
  while (rest !== '') {
    const m = /^([^0-9\sA-Za-z.*]*)(\s*)((?:\d+|[*xX])(?:\.(?:\d+|[*xX]))*)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?/.exec(rest);
    if (!m || /^[^0-9\sA-Za-z.*]*\s*v/.test(rest)) {
      if (/^[^0-9\sA-Za-z.*]*\s*v/.test(rest)) throw new Error('Terraform rejects this: a "v" prefix should not be used in provider versions.');
      throw new Error(`Terraform rejects this: cannot parse "${rest}".`);
    }
    const [whole, op, sep, numStr, preRaw, meta] = m;
    if (meta) throw new Error('Build metadata (+...) is not supported by this checker.');
    if (!['', '=', '!=', '>', '>=', '<', '<=', '~>'].includes(op)) {
      const hint = op === '=<' ? ' (did you mean "<="?)' : op === '=>' ? ' (did you mean ">="?)' : '';
      throw new Error(`Terraform rejects the operator "${op}"${hint}.`);
    }
    if (sep !== '' && (op === '' || sep !== ' ')) throw new Error(op === '' ? 'Terraform rejects extra spaces at the start of a constraint.' : `Terraform rejects this: only one space is allowed after "${op}".`);
    const nums = numStr.split('.');
    if (nums.length > 3) throw new Error(`Terraform rejects "${whole.trim()}": only major.minor.patch (three numbers) are allowed.`);
    if (nums.some((n) => /^[*xX]$/.test(n))) throw new Error(`Terraform rejects wildcards ("${whole.trim()}"); leave the number out instead.`);
    const vals = nums.map(Number);
    if (vals.some((n) => !Number.isSafeInteger(n))) throw new Error(`Number too large in "${whole.trim()}".`);
    const ver: Ver = { nums: pad3(vals), pre: preRaw ? preRaw.slice(1) : '' };
    const eop = op === '' ? '=' : op;
    const opName = eop === '~>' ? (nums.length === 3 ? '~>patch' : '~>minor') : eop;
    parts.push({ text: whole.trim(), op: opName, ver, specified: nums.length, meaning: providerMeaning(opName, ver) });
    rest = rest.slice(whole.length).trim();
    if (rest !== '') {
      if (rest.startsWith('v')) throw new Error('Terraform rejects this: a "v" prefix should not be used in provider versions.');
      if (!rest.startsWith(',')) throw new Error(`Terraform rejects this: missing comma after "${whole.trim()}".`);
      rest = rest.slice(1).trim();
    }
  }
  return parts;
}

function upperOf(p: Part): Ver {
  const n = p.ver.nums.slice();
  if (p.op === '~>minor') return { nums: [n[0] + 1, 0, 0], pre: '' };
  return { nums: [n[0], n[1] + 1, 0], pre: '' };
}

function providerMeaning(op: string, c: Ver): string {
  const v = fmt(c);
  switch (op) {
    case '=': return `exactly ${v}`;
    case '!=': return `anything except ${v}`;
    case '~>minor': case '~>patch': {
      const u = upperOf({ text: '', op, ver: c, specified: 0, meaning: '' });
      return `>= ${v} and < ${fmt(u)}`;
    }
    default: return `${op} ${v}`;
  }
}

function providerInRange(p: Part, v: Ver): boolean {
  const d = compare(v, p.ver);
  switch (p.op) {
    case '=': return d === 0;
    case '!=': return d !== 0;
    case '>': return d > 0;
    case '<': return d < 0;
    case '>=': return d >= 0;
    case '<=': return d <= 0;
    case '~>minor': case '~>patch': return d >= 0 && compare(v, upperOf(p)) < 0;
  }
  return false;
}

function providerAllowed(parts: Part[], v: Ver): boolean {
  if (!parts.every((p) => providerInRange(p, v))) return false;
  if (!v.pre) return true;
  // A prerelease is only selectable when some "=" part names it exactly.
  return parts.some((p) => p.op === '=' && compare(p.ver, v) === 0);
}

// ---------- public API ----------
export function check(mode: Mode, constraint: string, versionsInput: string[]): Report {
  const parts = mode === 'core' ? parseCore(constraint) : parseProvider(constraint);
  const warnings = warn(mode, constraint, parts);
  const vers = versionsInput.map((s) => s.trim()).filter(Boolean).map((s) => ({ s, v: parseVersion(s) }));
  const results: Result[] = vers.map(({ s, v }) => {
    if (mode === 'core') {
      const core: Ver = { nums: v.nums, pre: '' };
      const ok = parts.every((p) => coreCheck(p, core));
      return { version: s, allowed: ok, note: v.pre ? `Terraform compares only ${fmt(core)} (prerelease part ignored)` : undefined };
    }
    const ok = providerAllowed(parts, v);
    const inRange = parts.every((p) => providerInRange(p, v));
    return { version: s, allowed: ok, note: v.pre && inRange && !ok ? 'prerelease: only selected when named exactly with "="' : undefined };
  });
  let selected: string | undefined;
  if (mode === 'provider') {
    const ok = vers.filter((x, i) => results[i].allowed).sort((a, b) => compare(b.v, a.v));
    selected = ok[0]?.s;
  }
  return { mode, parts, results, selected, warnings };
}

function warn(mode: Mode, input: string, parts: Part[]): string[] {
  const w: string[] = [];
  if (mode === 'core') {
    if (parts.some((p) => p.op === '~>' && p.specified === 1)) w.push('A one-number "~>" (like "~> 1") has no upper bound in required_version, so it also accepts Terraform 2.x. In a provider constraint the same string means < 2.0.0. Write "~> 1.0" (or ">= 1.0, < 2.0") if you want to stop at 2.0.');
    if (/(^|[\s,=<>~!])v\d/.test(input)) w.push('The "v" prefix works in required_version but Terraform rejects it in provider versions.');
  } else {
    if (parts.length === 0) w.push('Empty box = no version argument at all: any released version is allowed and terraform init picks the newest. (An explicit version = "" is an error.)');
    if (parts.some((p) => p.op !== '=' && p.op !== '!=' && p.ver.pre)) w.push('A prerelease in a range (">= 2.0.0-beta1", "~> 2.0.0-beta1") does not let any prerelease in, not even the one you wrote. Only an exact "= 2.0.0-beta1" selects a prerelease.');
    for (const p of parts.filter((x) => x.op === '=' && x.specified < 3 && !x.ver.pre)) {
      const n = p.ver.nums;
      w.push(`"${p.text}" means exactly ${fmt(p.ver)} for providers, not "any ${n[0]}.${n[1]}.x". Use "~> ${n[0]}.${n[1]}.0" for that.`);
    }
    if (parts.some((p) => p.op === '~>minor' && p.specified === 1)) w.push('"~> 1" means >= 1.0.0, < 2.0.0 here, but in required_version it has no upper bound.');
    if (!parts.some((p) => ['<', '<=', '=', '~>minor', '~>patch'].includes(p.op)) && parts.length) w.push('No upper bound: the next major version of the provider will be installed when it is released.');
  }
  return w;
}
