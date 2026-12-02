// Runs the site's own DMARC checker (site/src/lib/emailauth.ts) over each rollout stage. Needs Node >= 22.18 (type stripping).
import { checkDmarc } from '../../site/src/lib/emailauth.ts';
const stages = [
  ['1 monitor', 'v=DMARC1; p=none; rua=mailto:dmarc@company.test'],
  ['2 quarantine, testing (RFC 9989 t=y)', 'v=DMARC1; p=quarantine; t=y; rua=mailto:dmarc@company.test'],
  ['2b quarantine, legacy ramp (RFC 7489 pct)', 'v=DMARC1; p=quarantine; pct=25; rua=mailto:dmarc@company.test'],
  ['3 quarantine, full', 'v=DMARC1; p=quarantine; rua=mailto:dmarc@company.test'],
  ['4 reject + np', 'v=DMARC1; p=reject; np=reject; rua=mailto:dmarc@company.test'],
];
for (const [name, rec] of stages) {
  console.log(`## ${name}\n${rec}`);
  for (const f of checkDmarc(rec).findings) console.log(`  [${f.severity}] ${f.message}`);
}
