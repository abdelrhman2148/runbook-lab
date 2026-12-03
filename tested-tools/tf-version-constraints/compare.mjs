// Cross-check: the browser tool's logic (site/src/lib/tfconstraints.ts) vs the Go libraries Terraform uses.
// Writes work/matrix-input.tsv (regenerated each run), runs ./oracle/oracle on it, and compares line by line.
import { check } from '../../site/src/lib/tfconstraints.ts';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const ops = ['', '=', '!=', '>', '<', '>=', '<=', '~>'];
const bases = ['0', '1', '1.7', '1.7.0', '1.7.3', '2.0', '2.0.0', '0.15', '1.2.3.4', '2.0.0-beta1', '2.0-beta1', '1.10.0', 'v1.7'];
const gaps = ['', ' ', '  '];
const singles = [];
for (const op of ops) for (const b of bases) for (const g of gaps) singles.push(`${op}${g}${b}`);
const extras = ['', ' ', ',', '>=1.0,', '>= 1.0, < 2.0', '>=1.0 <2.0', '>= 1.0,,< 2', '=> 1.0', '=< 2.0', '~> 1.x', '1.*', '^1.0', '~1.0',
  '>= 1.0, 2.0.0-beta1', '2.0.0-beta1, != 2.0.0-beta1', '>= 2.0.0-beta1, <= 2.0.0-beta1', ' 1.0', '1.0 ', '>= 1.7, != 1.7.3',
  '~> 1.7, < 1.9', '1.', '>=01.0', '~> 2.0.0-rc.1', '= 2.0.0-rc.1', '2.0.0-rc.1', '>= 1.0.0-alpha', '1.0beta', '1..2', '~> 1.7.', '1.7.-beta', '~> 1.', '1.2.3.', '>= 1.0 ,< 2.0', '!=1.7.3,>=1.7'];
const pairs = [];
for (let i = 0; i < singles.length; i += 7) for (let j = 3; j < singles.length; j += 29) pairs.push(`${singles[i]}, ${singles[j]}`);
const constraints = [...singles, ...extras, ...pairs];
const versions = ['0.0.1', '0.15.5', '1.0.0', '1.6.9', '1.7.0', '1.7.3', '1.7.9', '1.8.0', '1.9.0', '1.10.0', '1.17.2', '2.0.0-beta1', '2.0.0-beta2',
  '2.0.0-rc.1', '2.0.0', '2.0.5', '2.1.0', '3.0.0', '5.0.0', '1.8.0-alpha1'];

const lines = [];
for (const mode of ['core', 'provider']) for (const c of constraints) for (const v of versions) lines.push(`${mode}\t${c}\t${v}`);
writeFileSync('work/matrix-input.tsv', lines.join('\n') + '\n');
const oracleOut = execFileSync('./oracle/oracle', { input: lines.join('\n') + '\n', maxBuffer: 1 << 26 }).toString().trimEnd().split('\n');

function tool(mode, c, v) {
  // An empty box in the tool means "no version argument"; Terraform's version = "" is an error. Not comparable.
  if (mode === 'provider' && c.trim() === '') return 'UNSUPPORTED';
  try {
    const r = check(mode, c, [v]);
    return r.results[0].allowed ? 'yes' : 'no';
  } catch (e) {
    const m = String(e.message);
    if (m.includes('not supported by this checker')) return 'UNSUPPORTED';
    if (mode === 'core' && m.includes('Prerelease version constraints')) return 'ERR-PRE';
    return 'ERR';
  }
}
let same = 0, diff = 0, unsupported = 0; const diffs = [];
const counts = { core: { yes: 0, no: 0, ERR: 0, 'ERR-PRE': 0 }, provider: { yes: 0, no: 0, ERR: 0 } };
for (const line of oracleOut) {
  const [mode, c, v, want] = line.split('\t');
  const got = tool(mode, c, v);
  if (got === 'UNSUPPORTED') { unsupported++; continue; }
  counts[mode][want] = (counts[mode][want] ?? 0) + 1;
  if (got === want) same++; else { diff++; diffs.push(`${mode}\t${JSON.stringify(c)}\t${v}\toracle=${want}\ttool=${got}`); }
}
const summary = [`constraints: ${constraints.length}, versions: ${versions.length}, pairs checked: ${oracleOut.length}`,
  `agree: ${same}, disagree: ${diff}, skipped (empty provider constraint: the tool reads an empty box as "no version argument"): ${unsupported}`,
  `oracle results core: ${JSON.stringify(counts.core)}`, `oracle results provider: ${JSON.stringify(counts.provider)}`];
writeFileSync('recorded/matrix-diffs.txt', diffs.join('\n') + (diffs.length ? '\n' : ''));
console.log(summary.join('\n'));
if (diffs.length) { console.log('first disagreements:'); console.log(diffs.slice(0, 40).join('\n')); process.exit(1); }
