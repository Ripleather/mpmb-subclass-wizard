// The official subclasses' sheet text, for balance judgements that quote what they compare with.
//   npm run official -- find <words>          subclasses whose name, class or book matches all words
//   npm run official -- show "<subclass>"     every feature of one subclass, with its level and its sheet text
// Read from the sheet's own code and MPMB's WotC content (v14.2.0, WotC content v2.1.0); parsed, never run.
import fs from 'node:fs';
import path from 'node:path';
import { fetchMpmb, fetchWotc } from './fetch-mpmb.mjs';
import { officialSubclasses } from '../src/wizard/official.js';

const [command, ...words] = process.argv.slice(2);
const mpmb = fetchMpmb();
const scripts = [path.join(mpmb, '_variables', 'ListsClasses.js'), path.join(mpmb, '_variables', 'ListsSources.js'), fetchWotc()].map((f) => fs.readFileSync(f, 'utf8'));
const all = officialSubclasses(scripts);
const label = (s: (typeof all)[number]) => `${s.name} (${s.classLabel}, ${s.sourceName ?? s.source})`;
const matches = (s: (typeof all)[number], w: string) => `${s.name} ${s.classLabel} ${s.source} ${s.sourceName ?? ''}`.toLowerCase().includes(w.toLowerCase());

if (command === 'find' && words.length) {
  const hits = all.filter((s) => words.every((w) => matches(s, w)));
  for (const s of hits) console.log(label(s));
  if (!hits.length) console.log('No official subclass matches.');
} else if (command === 'show' && words.length) {
  const q = words.join(' ').toLowerCase().replace(/^the\s+/, '');
  const hits = all.filter((s) => s.name.toLowerCase().replace(/^the\s+/, '') === q || s.key === q);
  const pick = hits.length ? hits : all.filter((s) => s.name.toLowerCase().includes(q));
  if (pick.length !== 1) {
    console.log(pick.length ? `More than one fits: ${pick.map(label).join('; ')}` : 'No official subclass has that name; use find.');
    process.exit(1);
  }
  const s = pick[0];
  console.log(label(s));
  for (const f of s.features) {
    console.log(`\n[level ${f.level}] ${f.name}`);
    console.log(f.perLevel ? '  (the sheet composes this text per level; read it in the sheet or the book)' : f.text.split('\n').map((l) => `  ${l}`).join('\n'));
  }
} else {
  console.error('Usage: npm run official -- find <words> | npm run official -- show "<subclass>"');
  process.exit(2);
}
