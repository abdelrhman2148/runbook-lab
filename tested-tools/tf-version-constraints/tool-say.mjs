// Prints what the browser tool says for one constraint, so run.sh can put it next to Terraform's real answer.
// usage: node tool-say.mjs <core|provider> <constraint> <version>[,<version>...]
import { check } from '../../site/src/lib/tfconstraints.ts';
const [mode, c, vs] = process.argv.slice(2);
try {
  const r = check(mode, c, vs.split(','));
  if (mode === 'core') console.log(r.results.map((x) => `${x.version}: ${x.allowed ? 'allowed' : 'rejected'}`).join(', '));
  else console.log(`selected: ${r.selected ?? '(none matches)'}`);
  for (const w of r.warnings) console.log(`tool warning: ${w}`);
} catch (e) { console.log(`error: ${e.message}`); }
