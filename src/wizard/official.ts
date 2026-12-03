// The official subclasses a builder can pick as a reference in step 2.
// They come live from the sources the sheet itself uses: the SRD subclasses built into MPMB's sheet,
// and MPMB's WotC content add-on. The code is only parsed, never run, and nothing is copied into this repository.
import { parse } from 'acorn';
import { simple } from 'acorn-walk';

/** The sheet release the wizard reads, and the WotC content release that belongs to it. Same pairs as the tests. */
export const OFFICIAL_SOURCES = {
  sheet: {
    label: "MPMB's Character Record Sheet v14.2.0",
    page: 'https://github.com/morepurplemorebetter/MPMBs-Character-Record-Sheet/tree/v14.2.0',
    files: [
      'https://raw.githubusercontent.com/morepurplemorebetter/MPMBs-Character-Record-Sheet/v14.2.0/_variables/ListsClasses.js',
      'https://raw.githubusercontent.com/morepurplemorebetter/MPMBs-Character-Record-Sheet/v14.2.0/_variables/ListsSources.js',
      // weapons and spells, for the attack calculator
      'https://raw.githubusercontent.com/morepurplemorebetter/MPMBs-Character-Record-Sheet/v14.2.0/_variables/ListsGear.js',
      'https://raw.githubusercontent.com/morepurplemorebetter/MPMBs-Character-Record-Sheet/v14.2.0/_variables/ListsSpells.js',
    ],
  },
  wotc: {
    label: 'Imports for MPMB\'s Character Sheet v2.1.0 (WotC content)',
    page: 'https://github.com/safety-orange/Imports-for-MPMB-s-Character-Sheet/tree/v2.1.0',
    files: ['https://raw.githubusercontent.com/safety-orange/Imports-for-MPMB-s-Character-Sheet/v2.1.0/WotC%205e/all_WotC_5e_published.js'],
  },
} as const;

/** The 13 classes of version 1, with the names the sheet uses. Other ClassList entries (such as sidekicks) are left out. */
export const STANDARD_CLASSES = {
  artificer: 'Artificer', barbarian: 'Barbarian', bard: 'Bard', cleric: 'Cleric', druid: 'Druid', fighter: 'Fighter', monk: 'Monk',
  paladin: 'Paladin', ranger: 'Ranger', rogue: 'Rogue', sorcerer: 'Sorcerer', warlock: 'Warlock', wizard: 'Wizard',
} as const;

export interface OfficialSubclass {
  /** MPMB's key, e.g. "warlock-the hexblade". */
  key: string;
  className: string;
  /** The class as the sheet names it, e.g. "Warlock". */
  classLabel: string;
  /** As the sheet names it, e.g. "the Hexblade". */
  name: string;
  /** Abbreviation of the book it comes from, e.g. "X". */
  source: string;
  /** Full name of that book, when known. */
  sourceName?: string;
  /** Its features as the sheet shows them, in level order. */
  features: OfficialFeature[];
  /** The subclass's own MPMB code, as text. Kept for examples later on; never run. */
  code?: string;
}

export interface OfficialFeature {
  name: string;
  level: number;
  /** The text the sheet puts in the class features, one line per paragraph. Empty when the sheet composes it per level. */
  text: string;
  /** True when the sheet composes the text per level with code; it can then only be read in the sheet or the book. */
  perLevel?: boolean;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Node = any;

const keyName = (k: Node): string | undefined => (k?.type === 'Identifier' ? k.name : typeof k?.value === 'string' ? k.value : undefined);
const prop = (obj: Node, name: string): Node | undefined => obj?.properties?.find((p: Node) => keyName(p.key) === name)?.value;
const literal = (n: Node): string | undefined => (n?.type === 'Literal' && typeof n.value === 'string' ? n.value : undefined);

/** The first book in an MPMB source attribute, skipping the SRD when a book is also listed. */
function firstSource(src: Node): string {
  const books: string[] = (src?.elements ?? []).map((e: Node) => literal(e?.elements?.[0])).filter(Boolean);
  return books.find((b) => b !== 'SRD') ?? books[0] ?? '';
}

/** Text that is written out in the code: strings, joined strings, arrays of lines and desc([...]). Anything computed gives undefined. */
function staticText(n: Node): string | undefined {
  if (!n) return undefined;
  if (n.type === 'Literal' && typeof n.value === 'string') return n.value;
  if (n.type === 'TemplateLiteral' && n.expressions.length === 0) return n.quasis[0].value.cooked;
  if (n.type === 'BinaryExpression' && n.operator === '+') {
    const l = staticText(n.left);
    const r = staticText(n.right);
    return l !== undefined && r !== undefined ? l + r : undefined;
  }
  if (n.type === 'ArrayExpression') {
    const parts = n.elements.map(staticText);
    return parts.every((p: string | undefined) => p !== undefined) ? parts.join('\n') : undefined;
  }
  if (n.type === 'CallExpression' && n.callee?.type === 'Identifier' && n.callee.name === 'desc' && n.arguments.length === 1) return staticText(n.arguments[0]);
  return undefined;
}

/** desc() puts a bullet before each line on the sheet; here every line starts on its own. */
const cleanText = (t: string) =>
  t
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');

function featuresOf(obj: Node): OfficialFeature[] {
  const feats = prop(obj, 'features');
  const out: OfficialFeature[] = [];
  for (const p of feats?.properties ?? []) {
    const f = p.value;
    const name = literal(prop(f, 'name'));
    const level = prop(f, 'minlevel')?.value;
    if (!name || typeof level !== 'number') continue;
    const text = staticText(prop(f, 'description')) ?? staticText(prop(f, 'descriptionFull'));
    out.push(text !== undefined ? { name, level, text: cleanText(text) } : { name, level, text: '', perLevel: true });
  }
  return out.sort((a, b) => a.level - b.level);
}

function parseScript(code: string): Node {
  return parse(code, { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowReserved: true });
}

interface Collected {
  subclasses: Map<string, OfficialSubclass>;
  sources: Map<string, string>;
}

function collect(code: string, into: Collected): void {
  const ast = parseScript(code);
  const addSubclass = (key: string, className: string, obj: Node) => {
    const name = literal(prop(obj, 'subname'));
    if (!name || obj?.type !== 'ObjectExpression') return;
    into.subclasses.set(key, { key, className, classLabel: '', name, source: firstSource(prop(obj, 'source')), features: featuresOf(obj), code: code.slice(obj.start, obj.end) });
  };
  const addSources = (obj: Node) => {
    for (const p of obj?.properties ?? []) {
      const abbr = keyName(p.key);
      const name = literal(prop(p.value, 'name'));
      if (abbr && name) into.sources.set(abbr, name);
    }
  };
  simple(ast, {
    // The sheet's own SRD content: var Base_ClassSubList = { "warlock-the fiend": {...} } and var Base_SourceList = {...}
    VariableDeclarator(n: Node) {
      if (n.id?.name === 'Base_ClassSubList') {
        for (const p of n.init?.properties ?? []) {
          const key = keyName(p.key);
          if (key?.includes('-')) addSubclass(key, key.slice(0, key.indexOf('-')), p.value);
        }
      }
      if (n.id?.name === 'Base_SourceList') addSources(n.init);
    },
    // Add-on content: AddSubClass("warlock", "the hexblade", {...})
    CallExpression(n: Node) {
      if (n.callee?.type !== 'Identifier' || n.callee.name !== 'AddSubClass') return;
      const [cls, sub, obj] = n.arguments;
      const className = literal(cls)?.toLowerCase();
      const subKey = literal(sub)?.toLowerCase();
      if (className && subKey) addSubclass(`${className}-${subKey}`, className, obj);
    },
    // SourceList["X"] = {...} or SourceList.X = {...}
    AssignmentExpression(n: Node) {
      const t = n.left;
      if (t?.type !== 'MemberExpression' || t.object?.name !== 'SourceList') return;
      const abbr = t.computed ? literal(t.property) : t.property?.name;
      const name = literal(prop(n.right, 'name'));
      if (abbr && name) into.sources.set(abbr, name);
    },
  });
}

/**
 * Reads the official subclasses of the 13 standard classes from the sheet's and the add-on's code, without running it.
 * Balance is judged across classes, so a builder may take a reference from any class.
 * Pass a class to get only its subclasses. Sorted by name; a later file overrides an earlier one with the same key, as in the sheet.
 */
const parsed = new WeakMap<string[], Collected>();

export function officialSubclasses(scripts: string[], className?: string): OfficialSubclass[] {
  let all = parsed.get(scripts);
  if (!all) {
    all = { subclasses: new Map(), sources: new Map() };
    for (const s of scripts) collect(s, all);
    parsed.set(scripts, all);
  }
  const sources = all.sources;
  const sortName = (s: string) => s.replace(/^the\s+/i, '').toLowerCase();
  return [...all.subclasses.values()]
    .filter((s): s is OfficialSubclass & { className: keyof typeof STANDARD_CLASSES } => s.className in STANDARD_CLASSES && (!className || s.className === className))
    .map((s) => ({ ...s, classLabel: STANDARD_CLASSES[s.className], sourceName: sources.get(s.source) }))
    .sort((a, b) => sortName(a.name).localeCompare(sortName(b.name)) || a.classLabel.localeCompare(b.classLabel));
}

let cache: Promise<string[]> | null = null;

/** Downloads the sheet's and the add-on's code. Kept for the rest of the session; a failure can be retried. */
export function loadOfficialScripts(fetchFn: typeof fetch = fetch): Promise<string[]> {
  if (!cache) {
    const urls = [...OFFICIAL_SOURCES.sheet.files, ...OFFICIAL_SOURCES.wotc.files];
    cache = Promise.all(
      urls.map(async (url) => {
        const res = await fetchFn(url);
        if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
        return res.text();
      }),
    ).catch((e) => {
      cache = null;
      throw e;
    });
  }
  return cache;
}
