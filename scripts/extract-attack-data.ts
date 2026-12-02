// Writes the data the attack calculator needs (weapons, spells, class weapon proficiencies, source dates) as JSON.
import fs from 'node:fs';
import path from 'node:path';
import { sheetData } from '../src/calc/sheetData.js';

const [out, ...files] = process.argv.slice(2);
const data = sheetData(files.map((f) => fs.readFileSync(f, 'utf8')));
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(data));
console.log(`${Object.keys(data.weapons).length} weapons, ${Object.keys(data.spells).length} spells, ${Object.keys(data.classWeapons).length} classes`);
