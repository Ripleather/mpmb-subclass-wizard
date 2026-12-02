// The weapons, armor, ammunition, magic items and feats the sheet knows by name, so that a design that adds one of them
// by name can be checked. Read from the same sources as the official subclasses (the sheet's own lists and MPMB's WotC
// content add-on). The code is only parsed, never run.
import { parse } from 'acorn';
import { simple } from 'acorn-walk';
import type { SubclassDesign } from '../design.js';

export const SHEET_LISTS = ['weapons', 'armor', 'ammo', 'magicItems', 'feats'] as const;
export type SheetList = (typeof SHEET_LISTS)[number];

export interface SheetEntry {
  key: string;
  name: string;
  /** Other names the sheet recognizes (nameAlt). */
  otherNames?: string[];
  /** For feats with choices (e.g. Magic Initiate): the choices, in lower case. */
  choices?: string[];
}
export type SheetNames = Record<SheetList, SheetEntry[]>;

const LIST_OF: Record<string, SheetList> = {
  WeaponsList: 'weapons', Base_WeaponsList: 'weapons',
  ArmourList: 'armor', Base_ArmourList: 'armor',
  AmmoList: 'ammo', Base_AmmoList: 'ammo',
  MagicItemsList: 'magicItems', Base_MagicItemsList: 'magicItems',
  FeatsList: 'feats', Base_FeatsList: 'feats',
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type Node = any;
const keyName = (k: Node): string | undefined => (k?.type === 'Identifier' ? k.name : typeof k?.value === 'string' ? k.value : undefined);
const prop = (obj: Node, name: string): Node | undefined => obj?.properties?.find((p: Node) => keyName(p.key) === name)?.value;
const literal = (n: Node): string | undefined => (n?.type === 'Literal' && typeof n.value === 'string' ? n.value : undefined);
const strings = (n: Node): string[] => (n?.type === 'ArrayExpression' ? n.elements.map(literal).filter((x: string | undefined): x is string => !!x) : literal(n) ? [literal(n)!] : []);

function entryOf(key: string, obj: Node): SheetEntry | undefined {
  if (obj?.type !== 'ObjectExpression') return undefined;
  const name = literal(prop(obj, 'name'));
  if (!name) return undefined;
  const otherNames = strings(prop(obj, 'nameAlt'));
  const choices = strings(prop(obj, 'choices')).map((c) => c.toLowerCase());
  return { key, name, ...(otherNames.length ? { otherNames } : {}), ...(choices.length ? { choices } : {}) };
}

/** Reads the names from the sheet's and the add-on's code. A later file overrides an earlier one with the same key, as in the sheet. */
export function sheetNames(scripts: string[]): SheetNames {
  const maps = Object.fromEntries(SHEET_LISTS.map((l) => [l, new Map<string, SheetEntry>()])) as Record<SheetList, Map<string, SheetEntry>>;
  for (const code of scripts) {
    const ast = parse(code, { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowReserved: true });
    simple(ast, {
      // The sheet's own lists: var Base_WeaponsList = { "longsword": {...} }
      VariableDeclarator(n: Node) {
        const list = LIST_OF[n.id?.name];
        if (!list || n.init?.type !== 'ObjectExpression') return;
        for (const p of n.init.properties) {
          const key = keyName(p.key);
          const e = key && entryOf(key, p.value);
          if (e) maps[list].set(key!, e);
        }
      },
      // Add-on content: WeaponsList["longsword +1"] = {...}
      AssignmentExpression(n: Node) {
        const t = n.left;
        if (t?.type !== 'MemberExpression' || !t.computed) return;
        const list = LIST_OF[t.object?.name];
        const key = literal(t.property);
        const e = list && key && entryOf(key, n.right);
        if (e) maps[list!].set(key!, e);
      },
    });
  }
  return Object.fromEntries(SHEET_LISTS.map((l) => [l, [...maps[l].values()].sort((a, b) => a.name.localeCompare(b.name))])) as SheetNames;
}

/** Whether the sheet knows an entry of this name (or other name, or key), ignoring case. */
export function findSheetEntry(names: SheetNames, list: SheetList, name: string): SheetEntry | undefined {
  const n = name.trim().toLowerCase();
  return names[list].find((e) => e.key === n || e.name.toLowerCase() === n || e.otherNames?.some((o) => o.toLowerCase() === n));
}

export interface NameProblem {
  /** Where in the design, e.g. "features › 2 › items › feats › 0". */
  where: string;
  list: SheetList;
  name: string;
  message: string;
}

/**
 * The names a design adds from the sheet's lists that the sheet does not know. The sheet would add such a name as plain
 * text, without automation; a feat with an unknown key is not added at all. Names the design defines itself count as known.
 */
export function unknownSheetNames(design: SubclassDesign, names: SheetNames): NameProblem[] {
  const out: NameProblem[] = [];
  const owners: { path: (string | number)[]; items: NonNullable<SubclassDesign['features'][number]['items']> | undefined }[] = [
    ...design.features.flatMap((f, i) => [
      { path: ['features', i], items: f.items },
      ...(f.choices ?? []).map((c, j) => ({ path: ['features', i, 'choices', j], items: c.items })),
      ...(f.extraChoices?.options ?? []).map((c, j) => ({ path: ['features', i, 'extraChoices', 'options', j], items: c.items })),
    ]),
    ...(design.pacts ?? []).map((p, i) => ({ path: ['pacts', i], items: p.items })),
    ...(design.invocations ?? []).map((v, i) => ({ path: ['invocations', i], items: v.items })),
  ];
  const own = (list: 'weapons' | 'armor' | 'ammo') => new Set(owners.flatMap((o) => (o.items?.[list] ?? []).flatMap((x: { name: string; otherNames?: string[] }) => [x.name, ...(x.otherNames ?? [])].map((n) => n.toLowerCase()))));
  const ownWeapons = own('weapons');
  const ownArmor = own('armor');
  const ownAmmo = own('ammo');
  for (const { path, items } of owners) {
    if (!items) continue;
    const at = (...sub: (string | number)[]) => [...path, 'items', ...sub].join(' › ');
    const check = (list: SheetList, name: string, where: string, ownSet?: Set<string>) => {
      if (ownSet?.has(name.toLowerCase()) || findSheetEntry(names, list, name)) return;
      out.push({ where, list, name, message: `the sheet does not know "${name}"` });
    };
    items.addWeapons?.forEach((w, i) => check('weapons', w, at('addWeapons', i), ownWeapons));
    if (items.addArmor) check('armor', items.addArmor, at('addArmor'), ownArmor);
    items.addAmmo?.forEach((a, i) => check('ammo', a.name, at('addAmmo', i, 'name'), ownAmmo));
    items.magicItems?.forEach((m, i) => check('magicItems', m.name, at('magicItems', i, 'name')));
    items.weapons?.forEach((w, i) => { if (w.baseWeapon) check('weapons', w.baseWeapon, at('weapons', i, 'baseWeapon')); });
    items.feats?.forEach((f, i) => {
      const e = names.feats.find((x) => x.key === f.name.toLowerCase());
      if (!e) out.push({ where: at('feats', i, 'name'), list: 'feats', name: f.name, message: `the sheet has no feat "${f.name}" (by its key, e.g. "magic initiate")` });
      else if (f.choice && !e.choices?.includes(f.choice.toLowerCase())) out.push({ where: at('feats', i, 'choice'), list: 'feats', name: f.name, message: `"${f.choice}" is not a choice of ${e.name}${e.choices ? ` (${e.choices.join(', ')})` : ''}` });
    });
  }
  return out;
}
