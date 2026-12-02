// The data the attack calculator needs from the sheet and its WotC content: weapons (with cantrips used as attacks),
// spells (level, school, save) and the dates of the sources. Like the official subclasses, it is read from the code
// of those releases at build time: the code is only parsed, never run, and only plain values are kept.
import { parse } from 'acorn';
import { simple } from 'acorn-walk';

type Node = any;

/** A regular expression as plain data, so it survives JSON. */
export interface RegexData {
  re: string;
  flags: string;
}
export type Plain = string | number | boolean | null | RegexData | Plain[] | { [k: string]: Plain };

/** A weapon (or attack cantrip) as the sheet's WeaponsList holds it; only the attributes with plain values. */
export interface WeaponData {
  regExpSearch?: RegexData;
  name: string;
  source?: Plain;
  ability?: number;
  type?: string;
  damage: [number | string, number | string, string];
  range?: string;
  description?: string;
  abilitytodamage?: boolean;
  dc?: boolean;
  modifiers?: (number | string)[];
  baseWeapon?: string;
  isNotWeapon?: boolean;
  useSpellMod?: string;
  useSpellcastingAbility?: boolean;
  SpellsList?: string;
  list?: string;
  [k: string]: Plain | undefined;
}

export interface SpellData {
  name: string;
  level: number;
  school?: string;
  save?: string;
}

export interface SheetData {
  weapons: Record<string, WeaponData>;
  /** The weapon proficiencies a class gives (its primary ones): simple, martial and other weapons. */
  classWeapons: Record<string, { simple: boolean; martial: boolean; other: string[] }>;
  spells: Record<string, SpellData>;
  /** Source abbreviation → date as a number (YYYYMMDD), as the sheet compares them; null for a source without a date. */
  sourceDates: Record<string, number | null>;
}

/** The plain value of a node: literals, arrays and objects of them; undefined for anything else (functions, calls). */
function plain(n: Node): Plain | undefined {
  switch (n.type) {
    case 'Literal':
      if (n.regex) return { re: n.regex.pattern, flags: n.regex.flags };
      return n.value as Plain;
    case 'TemplateLiteral':
      return n.expressions.length ? undefined : n.quasis.map((q: Node) => q.value.cooked).join('');
    case 'UnaryExpression':
      if (n.operator === '-' && n.argument.type === 'Literal' && typeof n.argument.value === 'number') return -n.argument.value;
      return undefined;
    case 'BinaryExpression': {
      // string concatenation of literals, as in long descriptions
      if (n.operator !== '+') return undefined;
      const l = plain(n.left);
      const r = plain(n.right);
      const prim = (x: unknown) => typeof x === 'string' || typeof x === 'number';
      if (!prim(l) || !prim(r)) return undefined;
      return typeof l === 'number' && typeof r === 'number' ? l + r : String(l) + String(r);
    }
    case 'ArrayExpression': {
      const out: Plain[] = [];
      for (const e of n.elements) {
        const v = e ? plain(e) : null;
        if (v === undefined) return undefined;
        out.push(v);
      }
      return out;
    }
    case 'ObjectExpression': {
      const out: Record<string, Plain> = {};
      for (const p of n.properties) {
        if (p.type !== 'Property' || p.computed) continue;
        const key = p.key.type === 'Identifier' ? p.key.name : String(p.key.value);
        const v = plain(p.value);
        if (v !== undefined) out[key] = v;
      }
      return out;
    }
    default:
      return undefined;
  }
}

const keyOf = (n: Node): string | undefined => (n.type === 'Literal' ? String(n.value) : n.type === 'Identifier' ? n.name : undefined);

/** All entries of a list, both from `var Base_<List> = {...}` and from `<List>["key"] = {...}`. */
function entries(code: string, list: string): Record<string, Record<string, Plain>> {
  const out: Record<string, Record<string, Plain>> = {};
  const ast = parse(code, { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowReserved: true });
  const addAll = (obj: Node) => {
    for (const p of obj.properties) {
      const key = p.type === 'Property' ? keyOf(p.key) : undefined;
      if (key && p.value.type === 'ObjectExpression') out[key] = plain(p.value) as Record<string, Plain>;
    }
  };
  simple(ast, {
    VariableDeclarator(n: Node) {
      if (n.id.type === 'Identifier' && (n.id.name === `Base_${list}` || n.id.name === list) && n.init?.type === 'ObjectExpression') addAll(n.init);
    },
    AssignmentExpression(n: Node) {
      const l = n.left;
      if (l.type === 'MemberExpression' && l.object.type === 'Identifier' && l.object.name === list && n.right.type === 'ObjectExpression') {
        const key = l.computed ? keyOf(l.property) : l.property.name;
        if (key) out[key] = plain(n.right) as Record<string, Plain>;
      }
    },
  });
  return out;
}

/** Reads the attack data from the sheet's and the WotC content's code (in load order: later entries replace earlier ones). */
export function sheetData(scripts: string[]): SheetData {
  const data: SheetData = { weapons: {}, classWeapons: {}, spells: {}, sourceDates: {} };
  for (const code of scripts) {
    for (const [k, w] of Object.entries(entries(code, 'WeaponsList'))) if (w.name && Array.isArray(w.damage)) data.weapons[k] = w as unknown as WeaponData;
    for (const [k, s] of Object.entries(entries(code, 'SpellsList'))) {
      if (typeof s.name !== 'string' || typeof s.level !== 'number') continue;
      data.spells[k] = { name: s.name, level: s.level, ...(typeof s.school === 'string' ? { school: s.school } : {}), ...(typeof s.save === 'string' ? { save: s.save } : {}) };
    }
    for (const [k, c] of Object.entries(entries(code, 'ClassList'))) {
      const p = (c.weaponProfs as Record<string, Plain> | undefined)?.primary;
      if (Array.isArray(p)) data.classWeapons[k] = { simple: p[0] === true, martial: p[1] === true, other: Array.isArray(p[2]) ? (p[2] as Plain[]).map(String) : [] };
    }
    for (const [k, s] of Object.entries(entries(code, 'SourceList'))) {
      data.sourceDates[k] = typeof s.date === 'string' ? Number(s.date.replace(/\D/g, '')) : null;
    }
  }
  return data;
}
