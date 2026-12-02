import { checkHeaders } from '../../site/src/lib/headers.ts';
import { readFileSync } from 'node:fs';
const sev = { error: 0, warn: 1, info: 2, ok: 3 };
for (const f of checkHeaders(readFileSync(process.argv[2], 'utf8')).sort((a, b) => sev[a.severity] - sev[b.severity])) console.log(`[${f.severity}] ${f.header}: ${f.message}`);
