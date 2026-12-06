// The builder's approvals and the build of the sheet, for a design file (.json) or an exported file (.js or .txt).
//   npm run status -- <file>                    every part with its status: approved, proposal or changed since approval
//   npm run approve -- <file> "<part>" ...       records the approval of parts on their current content (key or label)
//   npm run build-sheet -- <file> [outDir]       only when every part is approved: generates the sheet file, checks it
//                                                in the simulated sheet on every level and for every option, and writes
//                                                it only when the check finds no problems
import fs from 'node:fs';
import path from 'node:path';
import { readDesign, renderMpmb, replaceDesign } from '../src/render/mpmb.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { approvalStatus, approve } from '../src/approval.js';
import { CLASS_FRAMES } from '../src/classes.js';

const [command, file, ...rest] = process.argv.slice(2);
const usage = () => {
  console.error('Usage: npm run status -- <file> | npm run approve -- <file> "<part>" ... | npm run build-sheet -- <file> [outDir]');
  process.exit(2);
};
if (!command || !file) usage();

const isJson = /\.json$/i.test(file);
const text = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
const read = (): SubclassDesign => {
  const d = isJson ? SubclassDesignSchema.parse(JSON.parse(text)) : readDesign(text);
  if (!d) { console.error(`${file} holds no design.`); process.exit(2); }
  return d!;
};
const write = (d: SubclassDesign) => fs.writeFileSync(file, isJson ? `${JSON.stringify(d, null, 2)}\n` : replaceDesign(text, d));
const printStatus = (d: SubclassDesign) => {
  for (const p of approvalStatus(d)) console.log(`  ${p.status === 'approved' ? '[approved]' : p.status === 'proposal' ? '[proposal]' : '[changed since approval]'} ${p.label}  (key: ${p.key})`);
};

if (command === 'status') {
  const d = read();
  printStatus(d);
  const open = approvalStatus(d).filter((p) => p.status !== 'approved').length;
  console.log(open ? `${open} part(s) still need the builder's approval.` : 'Every part is approved.');
} else if (command === 'approve') {
  if (!rest.length) usage();
  const { design, unknown } = approve(read(), rest);
  if (unknown.length) {
    console.error(`Not one part of this design: ${unknown.join(', ')}. Nothing was recorded. Use a key from this list:`);
    printStatus(read());
    process.exit(1);
  }
  write(design);
  console.log(`Approved: ${rest.join(', ')}`);
  printStatus(design);
} else if (command === 'build-sheet') {
  const d = read();
  const open = approvalStatus(d).filter((p) => p.status !== 'approved');
  if (open.length) {
    console.error('Not built: these parts are not approved on their current content:');
    for (const p of open) console.error(`  [${p.status}] ${p.label}`);
    process.exit(1);
  }
  const { fetchMpmb, fetchWotc, MPMB_TAG } = await import('./fetch-mpmb.mjs');
  process.env.MPMB_DIR = fetchMpmb();
  process.env.MPMB_SHEET_VERSION = MPMB_TAG.replace(/^v/, '');
  process.env.MPMB_WOTC_FILE = fetchWotc();
  const { checkDesign } = await import('../test/check-design.js');
  const script = renderMpmb(d);
  const report = checkDesign(d, { script });
  if (report.problems.length) {
    console.error(`Not built: the check in the simulated sheet found ${report.problems.length} problem(s):`);
    for (const p of report.problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  const outDir = rest[0] ?? '.';
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `${CLASS_FRAMES[d.className].name} - ${d.name}.js`);
  fs.writeFileSync(out, script);
  console.log(`Built ${out}: every part approved, and the check found no problems (${report.runs.length} runs, levels 1-20 and back, every option).`);
} else usage();
