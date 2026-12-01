import fs from 'node:fs';
import path from 'node:path';
import { renderMpmbV13 } from '../render/mpmb-v13.js';
import { SubclassDesignSchema } from '../design.js';

const [designFile, outDir = 'out'] = process.argv.slice(2);
if (!designFile) {
  console.error('Usage: npm run generate -- <design.json> [outDir]');
  process.exit(1);
}
const design = SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(designFile, 'utf8')));
fs.mkdirSync(outDir, { recursive: true });
const file = path.join(outDir, `${design.className} - ${design.name}.js`);
fs.writeFileSync(file, renderMpmbV13(design));
console.log('Wrote', file);
