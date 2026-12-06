// The builder's approvals and the build of the sheet, for a design file (.json) or an exported file (.js or .txt).
//   npm run status -- <file>                    every part with its status: approved, proposal or changed since approval
//   npm run approve -- <file> "<part>" ...       records the approval of parts on their current content (key or label)
//   npm run build-sheet -- <file> [outDir]       only when every part is approved: generates the sheet file, checks it
//                                                in the simulated sheet on every level and for every option, and writes
//                                                it only when the check finds no problems
//   npm run save -- <file> [outDir]              the builder's file: the design in a .js file, with the sheet code once
//                                                every part is approved and the check is clean
//   npm run build-pdf -- <file> [outDir]         only when every part is approved and has its book text: the pdf in
//                                                the style of the published books (needs WeasyPrint)
import fs from 'node:fs';
import path from 'node:path';
import { readDesign, renderMpmb, replaceDesign } from '../src/render/mpmb.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { approvalStatus, approve } from '../src/approval.js';
import { CLASS_FRAMES } from '../src/classes.js';
import { bookProblems, renderBookHtml } from '../src/render/book.js';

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
} else if (command === 'save') {
  // The builder's file: the design in a .js file for the sheet. With every part approved and a clean check, the
  // file holds the full sheet code; until then it holds the design and a line saying it is not built yet.
  const d = read();
  const open = approvalStatus(d).filter((p) => p.status !== 'approved');
  const outDir = rest[0] ?? '.';
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `${CLASS_FRAMES[d.className].name} - ${d.name}.js`);
  let body = '';
  if (!open.length) {
    const { fetchMpmb, fetchWotc, MPMB_TAG } = await import('./fetch-mpmb.mjs');
    process.env.MPMB_DIR = fetchMpmb();
    process.env.MPMB_SHEET_VERSION = MPMB_TAG.replace(/^v/, '');
    process.env.MPMB_WOTC_FILE = fetchWotc();
    const { checkDesign } = await import('../test/check-design.js');
    const script = renderMpmb(d);
    if (!checkDesign(d, { script }).problems.length) body = script;
  }
  fs.writeFileSync(out, body || replaceDesign(`\n// Not built yet: ${open.length ? `${open.length} part(s) await the builder's approval` : 'the check found problems'}. Import this file in the sheet once it is built.\n`, d));
  console.log(`Saved ${out} (${body ? 'built: ready for the sheet' : 'design only, not built yet'}).`);
} else if (command === 'build-pdf') {
  // The pdf in the style of the published books, from the approved book texts
  const d = read();
  const open = approvalStatus(d).filter((p) => p.status !== 'approved');
  const missing = bookProblems(d);
  if (open.length || missing.length) {
    console.error('No pdf yet:');
    for (const p of open) console.error(`  [${p.status}] ${p.label}`);
    for (const m of missing) console.error(`  ${m}`);
    process.exit(1);
  }
  const { fetchMpmb, fetchWotc, MPMB_TAG } = await import('./fetch-mpmb.mjs');
  // @ts-expect-error plain JS module
  const { createMpmbSim } = await import('../test/sim/mpmb-sim.mjs');
  const { expectedSlots } = await import('../test/sheet-checks.js');
  const sim = createMpmbSim({ mpmbDir: fetchMpmb(), sheetVersion: MPMB_TAG.replace(/^v/, ''), withWotc: true, wotcFile: fetchWotc() });
  const html = renderBookHtml(d, {
    fontsDir: path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'assets', 'fonts'),
    spellLevel: (s) => sim.SpellsList[s.toLowerCase()]?.level,
    slots: d.spellcasting ? (l) => expectedSlots(d.spellcasting!.slots, l) : undefined,
  });
  const outDir = rest[0] ?? '.';
  fs.mkdirSync(outDir, { recursive: true });
  const base = path.join(outDir, d.name.replace(/^the\s+/i, (m) => m[0].toUpperCase() + m.slice(1)));
  fs.writeFileSync(`${base}.html`, html);
  const { execFileSync } = await import('node:child_process');
  try {
    execFileSync('python3', ['-c', 'import sys, weasyprint; weasyprint.HTML(sys.argv[1]).write_pdf(sys.argv[2])', `${base}.html`, `${base}.pdf`], { stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (e: any) {
    console.error(`The pdf could not be made (${String(e.stderr ?? e).trim().split('\n').pop()}). WeasyPrint is needed: pip install weasyprint`);
    process.exit(1);
  }
  console.log(`Built ${base}.pdf (and ${base}.html) from the approved book texts.`);
} else usage();
