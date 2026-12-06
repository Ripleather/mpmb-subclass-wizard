// Checks a subclass in the simulated MPMB sheet (v14.2.0 with the WotC content loaded): every level 1 to 20 and back,
// every option of every choice, every pact, invocation and extra option.
//   npm run check-design -- <design.json | exported .js or .txt>
// Prints what it went through and every difference between the design and the sheet; exits with 1 if there is one.
import fs from 'node:fs';
import { fetchMpmb, fetchWotc, MPMB_TAG } from './fetch-mpmb.mjs';
import { readDesign } from '../src/render/mpmb.js';
import { checkDesign } from '../test/check-design.js';

const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run check-design -- <design.json | exported .js or .txt>');
  process.exit(2);
}
const text = fs.readFileSync(file, 'utf8');
const design = /\.json$/i.test(file) ? JSON.parse(text) : readDesign(text.replace(/\r\n?/g, '\n'));
if (!design) {
  console.error(`${file} holds no design: export it from the wizard or the generator, which put the design in the file.`);
  process.exit(2);
}
process.env.MPMB_DIR = fetchMpmb();
process.env.MPMB_SHEET_VERSION = MPMB_TAG.replace(/^v/, '');
process.env.MPMB_WOTC_FILE = fetchWotc();

// An exported file is checked as it is; a design is generated first
const report = checkDesign(design, /\.json$/i.test(file) ? {} : { script: text });
console.log(`Checked "${design.name}" (${design.className}) in MPMB ${MPMB_TAG} with the WotC content:`);
for (const r of report.runs) console.log(`  - ${r}`);
if (!report.problems.length) {
  console.log('No problems: the sheet does what the design says, on every level and for every option.');
} else {
  console.log(`${report.problems.length} problem(s):`);
  for (const p of report.problems) console.log(`  - ${p}`);
  process.exit(1);
}
