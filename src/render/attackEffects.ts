import type { AttackEffect } from '../design.js';

/** Code for one MPMB attack hook (calcChanges.atkAdd or atkCalc), with what the sheet shows about it. */
export interface HookCode {
  code: string;
  explanation: string;
}

const str = (s: string) => JSON.stringify(s);
const ABBR = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'] as const;
const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** The class level of the subclass's class, as the code reads it from the sheet. */
const LEVEL = 'var lvl = classes.known[__CLASS__] ? classes.known[__CLASS__].level : 0;';

/** A per-level value as code: one value, or the one for the current class level. */
function perLevel(v: string | number | (string | number)[]): string {
  if (!Array.isArray(v)) return typeof v === 'number' ? String(v) : str(v);
  return `[${v.map((x) => (typeof x === 'number' ? String(x) : str(x))).join(', ')}][Math.max(lvl, 1) - 1]`;
}

function amount(a: NonNullable<AttackEffect['toHit']>): string {
  if (a === 'proficiency bonus') return 'Number(How("Proficiency Bonus"))';
  if (typeof a === 'object' && !Array.isArray(a)) {
    const mod = `Number(What(${str(`${a.abilityModifier} Mod`)}))`;
    return a.atLeast !== undefined ? `Math.max(${a.atLeast}, ${mod})` : mod;
  }
  return perLevel(a);
}

const TWO_HANDED = '/((^|[^+-]\\b)2|\\btwo).?hand(ed)?s?\\b/i';
const OFF_HAND = '/^(?!.*(spell|cantrip))(?=.*(off.{0,3}hand|secondary)).*$/i';
const SPELL = 'v.thisWeapon[3] && SpellsList[v.thisWeapon[3]]';

/** The condition, as code, under which an effect changes an attack. */
function condition(a: AttackEffect, className: string): string {
  const cantrip = `(${SPELL} && SpellsList[v.thisWeapon[3]].level === 0)`;
  const kind: Record<AttackEffect['attacks'], string> = {
    weapons: 'v.isWeapon',
    'melee weapons': 'v.isMeleeWeapon',
    'ranged weapons': 'v.isRangedWeapon',
    'thrown weapons': 'v.isThrownWeapon',
    'unarmed strike': 'v.baseWeaponName == "unarmed strike"',
    'natural weapons': 'v.isNaturalWeapon',
    spells: 'v.isSpell',
    cantrips: cantrip,
    'weapons and cantrips': `(v.isWeapon || ${cantrip})`,
    'all attacks': '',
  };
  const parts = [kind[a.attacks]];
  if (a.weapons) parts.push(`${JSON.stringify(a.weapons.map((w) => w.toLowerCase()))}.indexOf(v.baseWeaponName) !== -1`);
  if (a.nameContains) parts.push(`/\\b(${a.nameContains.map((n) => escapeRx(n.toLowerCase()).replace(/ +/g, '.?')).join('|')})\\b/i.test(v.WeaponTextName)`);
  if (a.classSpellsOnly) parts.push(`${SPELL} && v.thisWeapon[4] && v.thisWeapon[4].indexOf(${str(className)}) !== -1`);
  if (a.schools) parts.push(`${SPELL} && ${JSON.stringify(a.schools)}.indexOf(SpellsList[v.thisWeapon[3]].school) !== -1`);
  // The first letters, so that the sheet's abbreviated damage types (such as "Bludg.") match too
  if (a.damageTypes) parts.push(`/\\b(${a.damageTypes.map((d) => d.toLowerCase().slice(0, 5)).join('|')})/i.test(fields.Damage_Type)`);
  if (a.magicWeaponsOnly) parts.push('(v.theWea.isMagicWeapon || v.thisWeapon[1])');
  if (a.notTwoHanded) parts.push(`!${TWO_HANDED}.test(fields.Description)`);
  if (a.offHand) parts.push(`${a.offHand === 'not' ? '!' : ''}${OFF_HAND}.test(v.WeaponText)`);
  if (a.notSaveAttacks) parts.push('!v.isDC');
  const c = parts.filter(Boolean).map((p) => (/ \|\| /.test(p) && !p.startsWith('(') ? `(${p})` : p));
  return c.length ? c.join(' && ') : 'true';
}

/** The statements of an effect that run when the attack is put on the sheet (atkAdd). */
function addStatements(a: AttackEffect): string[] {
  const s: string[] = [];
  const addNote = (expr: string) => s.push(`var note = ${expr};`, 'if (note) fields.Description += (fields.Description ? "; " : "") + note;');
  if (a.damageDie) s.push(`var die = ${perLevel(a.damageDie)};`, 'if (die) fields.Damage_Die = die;');
  if (a.damageType) s.push(`fields.Damage_Type = ${str(a.damageType)};`);
  if (a.range) s.push(`fields.Range = ${str(a.range)};`);
  if (a.ability) {
    const idx = ABBR.indexOf(a.ability.use) + 1;
    if (a.ability.onlyIfHigher) {
      s.push(
        `var current = fields.Mod >= 1 && fields.Mod <= 6 ? Number(What(AbilityScores.abbreviations[fields.Mod - 1] + " Mod")) : -99;`,
        `if (Number(What(${str(`${a.ability.use} Mod`)})) > current) fields.Mod = ${idx};`,
      );
    } else s.push(`fields.Mod = ${idx};`);
  }
  if (a.critRange) {
    const n = a.critRange;
    s.push(
      `if (!v.isSpell && !v.isDC && (!v.CritChance || v.CritChance > ${n})) {`,
      `\tif (v.CritChance) fields.Description = fields.Description.replace("Crit on " + v.CritChance + "-20", "Crit on ${n}-20");`,
      `\telse fields.Description += (fields.Description ? "; " : "") + "Crit on ${n}-20";`,
      `\tv.CritChance = ${n};`,
      '}',
    );
  }
  if (a.countsAsMagical) {
    s.push('if (!v.thisWeapon[1] && !v.theWea.isMagicWeapon && !/counts as( a)? magical/i.test(fields.Description)) fields.Description += (fields.Description ? "; " : "") + "Counts as magical";');
  }
  if (a.saveHalfDamage) s.push('if (v.isDC) fields.Description = fields.Description.replace(/success - no( damage|thing)/i, "success - half damage");');
  if (a.note) addNote(perLevel(a.note));
  return s;
}

/** The statements of an effect that run when the attack's numbers are calculated (atkCalc). */
function calcStatements(a: AttackEffect): string[] {
  const s: string[] = [];
  if (a.toHit !== undefined) s.push(`output.extraHit += ${amount(a.toHit)};`);
  if (a.damage !== undefined) s.push(`output.extraDmg += ${amount(a.damage)};`);
  if (a.abilityModToDamage) s.push('output.modToDmg = true;');
  return s;
}

function amountText(a: NonNullable<AttackEffect['toHit']>): string {
  if (a === 'proficiency bonus') return 'my proficiency bonus';
  if (typeof a === 'number') return `${a >= 0 ? '+' : ''}${a}`;
  if (Array.isArray(a)) return 'a bonus that grows with my level';
  return `my ${a.abilityModifier} modifier${a.atLeast !== undefined ? ` (min ${a.atLeast})` : ''}`;
}

/** What the sheet shows about an effect, written from the effect itself. */
export function attackEffectText(a: AttackEffect): string {
  if (a.explanation) return a.explanation;
  const what: string[] = [];
  if (a.toHit !== undefined) what.push(`${amountText(a.toHit)} to hit`);
  if (a.damage !== undefined) what.push(`${amountText(a.damage)} to damage`);
  if (a.critRange) what.push(`a critical hit on ${a.critRange}-20`);
  if (a.damageDie) what.push(typeof a.damageDie === 'string' ? `a ${a.damageDie} damage die` : 'a larger damage die as I gain levels');
  if (a.damageType) what.push(`${a.damageType.toLowerCase()} damage`);
  if (a.range) what.push(`a range of ${a.range}`);
  if (a.ability) what.push(`${a.ability.use}${a.ability.onlyIfHigher ? ' if that is higher' : ''} for the attack`);
  if (a.countsAsMagical) what.push('counting as magical');
  if (a.abilityModToDamage) what.push('the ability modifier added to damage');
  if (a.saveHalfDamage) what.push('half damage on a successful save');
  if (a.note) what.push(typeof a.note === 'string' ? `the note "${a.note}"` : 'a note');
  const which: string[] = [a.attacks];
  if (a.weapons) which.push(`(${a.weapons.join(', ')})`);
  if (a.nameContains) which.push(`with "${a.nameContains.join('" or "')}" in the name`);
  if (a.classSpellsOnly) which.push('from my class list');
  if (a.schools) which.push(`of the ${a.schools.join('/')} school`);
  if (a.damageTypes) which.push(`dealing ${a.damageTypes.join('/').toLowerCase()} damage`);
  if (a.magicWeaponsOnly) which.push('that are magical');
  if (a.notTwoHanded) which.push('that are not two-handed');
  if (a.offHand) which.push(a.offHand === 'only' ? 'made with my off hand' : 'that are not off-hand attacks');
  if (a.notSaveAttacks) which.push('that use an attack roll');
  return `${which.join(' ')}: ${what.join(', ')}.`;
}

/** The code for the attack hooks of a feature's attack effects; a hook nothing needs is left out. */
export function attackEffectHooks(effects: AttackEffect[] | undefined, className: string, owner: string): { atkAdd?: HookCode; atkCalc?: HookCode } {
  if (!effects?.length) return {};
  const block = (a: AttackEffect, statements: string[]) => (statements.length ? [`if (${condition(a, className)}) {`, ...statements.map((l) => `\t${l}`), '}'] : []);
  const usesLevel = (code: string[]) => code.some((l) => /\blvl\b/.test(l));
  const hook = (make: (a: AttackEffect) => string[]): HookCode | undefined => {
    const parts = effects.map((a) => ({ a, code: block(a, make(a)) })).filter((p) => p.code.length);
    if (!parts.length) return undefined;
    const code = parts.flatMap((p) => p.code);
    return {
      code: [...(usesLevel(code) ? [LEVEL.replace(/__CLASS__/g, str(className))] : []), ...code].join('\n'),
      explanation: `${owner}: ${parts.map((p) => attackEffectText(p.a)).join(' ')}`,
    };
  };
  return { atkAdd: hook(addStatements), atkCalc: hook(calcStatements) };
}
