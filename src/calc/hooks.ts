// The attack code a subclass has at a class level: the functions of its features' calcChanges (atkAdd, atkCalc,
// spellCalc) and their own weapons (weaponOptions), read from the generated script. The functions are made from the
// exact code that goes to the sheet, and run with a stand-in for the sheet's environment (sheetEnv).
import { parse } from 'acorn';
import type { CalcHooks, NamedHook } from './attack.js';
import { sheetData, type WeaponData } from './sheetData.js';

type Node = any;

export interface ActiveCode {
  hooks: CalcHooks;
  /** The subclass's own weapons at this level, keyed as the sheet keys them. */
  weapons: Record<string, WeaponData>;
  /** Code that could not be made into a function (it would not load on the sheet either). */
  errors: string[];
}

const keyOf = (p: Node): string | undefined => (p.key.type === 'Identifier' ? p.key.name : p.key.type === 'Literal' ? String(p.key.value) : undefined);
const prop = (obj: Node, name: string): Node | undefined => obj?.properties?.find((p: Node) => p.type === 'Property' && keyOf(p) === name)?.value;
const num = (n: Node | undefined) => (n?.type === 'Literal' && typeof n.value === 'number' ? n.value : undefined);
const strings = (n: Node | undefined): string[] => (n?.type === 'ArrayExpression' ? n.elements.filter((e: Node) => e?.type === 'Literal').map((e: Node) => String(e.value)) : []);

/**
 * The attack code of the subclass in the script at a class level. Choices are the names of the options the player
 * picked (for features with choices or extra choices). env is the stand-in for the sheet the code runs with.
 */
export function activeCode(script: string, level: number, choices: string[], env: Record<string, unknown>): ActiveCode {
  const ast = parse(script, { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowReserved: true });
  const out: ActiveCode = { hooks: { atkAdd: [], atkCalc: [], spellCalc: [] }, weapons: {}, errors: [] };
  const picked = new Set(choices.map((c) => c.toLowerCase()));
  // The weapons of a feature: parsed as the plain values the sheet would get
  const ownWeapons = (owner: string, obj: Node) => {
    const w = prop(obj, 'weaponOptions');
    if (!w) return;
    const parsed = sheetData([`var Base_WeaponsList = { ${(w.type === 'ArrayExpression' ? w.elements : [w]).map((e: Node, i: number) => `"${i}" : ${script.slice(e.start, e.end)}`).join(', ')} };`]);
    for (const weapon of Object.values(parsed.weapons)) out.weapons[`${owner.toLowerCase()}-${weapon.name.toLowerCase()}`] = weapon;
  };
  const collect = (owner: string, obj: Node, level: number) => {
    ownWeapons(owner, obj);
    const cc = prop(obj, 'calcChanges');
    if (!cc) return;
    for (const hook of ['atkAdd', 'atkCalc', 'spellCalc'] as const) {
      const h = prop(cc, hook);
      if (!h) continue;
      const fnNode = h.type === 'ArrayExpression' ? h.elements[0] : h;
      if (!fnNode || fnNode.type !== 'FunctionExpression') continue;
      const src = script.slice(fnNode.start, fnNode.end);
      try {
        const fn = Function('__env', `with (__env) { return (${src}); }`)(env) as NamedHook['fn'];
        out.hooks[hook].push({ name: owner, level, fn });
      } catch (e) {
        out.errors.push(`${owner} (${hook}): ${(e as Error).message}`);
      }
    }
  };
  for (const stmt of ast.body) {
    const call: Node = stmt.type === 'ExpressionStatement' ? stmt.expression : undefined;
    const callee = call?.type === 'CallExpression' ? (call.callee as Node).name : undefined;
    // A pact boon or invocation of a warlock subclass counts when the player picked it (by its name, without the prerequisite)
    if (callee === 'AddWarlockPactBoon' || callee === 'AddWarlockInvocation') {
      const name = String((call.arguments[0] as Node).value ?? '');
      if (picked.has(name.toLowerCase()) || picked.has(name.replace(/\s*\(prereq.*$/i, '').toLowerCase())) collect(name.replace(/\s*\(prereq.*$/i, ''), call.arguments[1], callee === 'AddWarlockPactBoon' ? 3 : 2);
      continue;
    }
    if (callee !== 'AddSubClass') continue;
    const features = prop(call.arguments[2], 'features');
    for (const f of features?.properties ?? []) {
      const fo = f.value;
      if (fo.type !== 'ObjectExpression' || (num(prop(fo, 'minlevel')) ?? 99) > level) continue;
      const name = String(prop(fo, 'name')?.value ?? keyOf(f));
      const minlevel = num(prop(fo, 'minlevel')) ?? 0;
      collect(name, fo, minlevel);
      for (const option of [...strings(prop(fo, 'choices')), ...strings(prop(fo, 'extrachoices'))]) {
        const oo = prop(fo, option.toLowerCase());
        if (!oo || !picked.has(option.toLowerCase()) || (num(prop(oo, 'minlevel')) ?? 0) > level) continue;
        collect(`${name}: ${option}`, oo, minlevel);
      }
    }
  }
  return out;
}
