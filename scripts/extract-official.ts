// Writes the official subclasses (names, classes, books and sheet text of their features) as JSON.
import fs from 'node:fs';
import path from 'node:path';
import { officialSubclasses } from '../src/wizard/official.js';

const [out, ...files] = process.argv.slice(2);
const list = officialSubclasses(files.map((f) => fs.readFileSync(f, 'utf8'))).map(({ code: _code, ...s }) => s);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(list));
console.log(`${list.length} subclasses, ${list.reduce((n, s) => n + s.features.length, 0)} features`);
