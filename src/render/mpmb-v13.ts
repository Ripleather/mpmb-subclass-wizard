import { SubclassDesignSchema, type SubclassDesign } from '../design.js';
import { CLASS_FRAMES } from '../classes.js';

/** Marks the block in the exported file that holds the design, so the wizard can reopen it. */
export const DESIGN_MARKER = 'mpmb-subclass-wizard:design';

const STOPWORDS = new Set(['the', 'of', 'a', 'an', 'and']);

const str = (s: string) => JSON.stringify(s);
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** A search pattern that finds the subclass in the sheet's class field, e.g. "Test Patron Warlock 6". */
export function subclassSearchPattern(design: SubclassDesign): string {
  const words = design.name
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}'-]/gu, ''))
    .filter((w) => w && !STOPWORDS.has(w));
  const parts = (words.length ? words : [design.name.toLowerCase()]).map((w) => `(?=.*${escapeRegex(w)})`);
  return `/^${parts.join('')}(?=.*${design.className}).*$/i`;
}

function featureKeys(design: SubclassDesign): string[] {
  const seen = new Map<number, number>();
  return design.features.map((f) => {
    const n = seen.get(f.level) ?? 0;
    seen.set(f.level, n + 1);
    return n === 0 ? `subclassfeature${f.level}` : `subclassfeature${f.level}.${n}`;
  });
}

function designBlock(design: SubclassDesign): string {
  // JSON may not contain the comment terminator; "\/" is a valid JSON escape for "/".
  const json = JSON.stringify(design, null, 2).replace(/\*\//g, '*\\/');
  return `/* ${DESIGN_MARKER}\n${json}\n*/`;
}

/** Reads the design back from an exported file. */
export function readDesign(script: string): SubclassDesign | null {
  const start = script.indexOf(`/* ${DESIGN_MARKER}\n`);
  if (start === -1) return null;
  const from = start + `/* ${DESIGN_MARKER}\n`.length;
  const end = script.indexOf('\n*/', from);
  if (end === -1) return null;
  return SubclassDesignSchema.parse(JSON.parse(script.slice(from, end)));
}

/** Renders a subclass design to an MPMB v13 add-on script (2014 rules). */
export function renderMpmbV13(input: SubclassDesign, today = new Date()): string {
  const design = SubclassDesignSchema.parse(input);
  const frame = CLASS_FRAMES[design.className];
  const src = design.source.abbreviation.toUpperCase();
  const date = today.toISOString().slice(0, 10).replace(/-/g, '/');
  const keys = featureKeys(design);

  const features = design.features
    .map((f, i) =>
      [
        `\t\t${str(keys[i])} : {`,
        `\t\t\tname : ${str(f.name)},`,
        `\t\t\tsource : [[${str(src)}, 0]],`,
        `\t\t\tminlevel : ${f.level},`,
        `\t\t\tdescription : desc([`,
        f.description.map((line) => `\t\t\t\t${str(line)}`).join(',\n'),
        `\t\t\t])`,
        `\t\t}`,
      ].join('\n'),
    )
    .join(',\n');

  const lines = [
    `/*\t-INFORMATION-`,
    `\tSubject:\tSubclass`,
    `\tEffect:\t\tAdds the ${frame.name} subclass "${design.name}" to MPMB's Character Record Sheet (2014 rules)`,
    `\tGenerated:\tby mpmb-subclass-wizard`,
    `*/`,
    ``,
    designBlock(design),
    ``,
    `var iFileName = ${str(`${frame.name} - ${design.name}.js`)};`,
    `RequiredSheetVersion("13");`,
    ``,
    `SourceList[${str(src)}] = {`,
    `\tname : ${str(design.source.name)},`,
    `\tabbreviation : ${str(src)},`,
    `\tgroup : "Homebrew",`,
    `\tdate : ${str(date)}`,
    `};`,
    ``,
    `AddSubClass(${str(design.className)}, ${str(design.name.toLowerCase())}, {`,
    `\tregExpSearch : ${subclassSearchPattern(design)},`,
    `\tsubname : ${str(design.name)},`,
    `\tfullname : ${str(`${frame.name}: ${design.name}`)},`,
    `\tsource : [[${str(src)}, 0]],`,
    ...(design.expandedSpells
      ? [`\tspellcastingExtra : [${design.expandedSpells.map((s) => str(s.toLowerCase())).join(', ')}],`]
      : []),
    `\tfeatures : {`,
    features,
    `\t}`,
    `});`,
    ``,
  ];
  return lines.join('\n');
}
