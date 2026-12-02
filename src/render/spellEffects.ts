import type { SpellEffect } from '../design.js';
import type { HookCode } from './attackEffects.js';

const str = (s: string) => JSON.stringify(s);

/**
 * How spell descriptions on the sheet write each damage type (as a regular expression for MPMB's
 * genericSpellDmgEdit): the spells abbreviate some, such as "Bludg." and "Lightn.".
 */
const DAMAGE_TYPE_RX: Record<string, string> = {
  Acid: 'acid', Bludgeoning: 'bludg\\.?|bludgeoning', Cold: 'cold', Fire: 'fire', Force: 'force', Lightning: 'lightn\\.?|lightning',
  Necrotic: 'necro\\.?|necrotic', Piercing: 'pierc\\.?|piercing', Poison: 'poison', Psychic: 'psych\\.?|psychic', Radiant: 'radiant',
  Slashing: 'slash\\.?|slashing', Thunder: 'thund\\.?|thunder',
};

/** An amount as MPMB's genericSpellDmgEdit takes it: a number, dice, or an ability abbreviation (only added when positive). */
function amount(a: NonNullable<NonNullable<SpellEffect['damage']>['add']> | undefined): string {
  if (a === undefined) return 'false';
  if (typeof a === 'number') return String(a);
  if (typeof a === 'string') return str(a.toLowerCase());
  return a.atLeast !== undefined ? `Math.max(${a.atLeast}, Number(What(${str(`${a.abilityModifier} Mod`)})))` : str(a.abilityModifier);
}

function condition(e: SpellEffect, className: string): string {
  const parts: string[] = [];
  if (e.spells === 'cantrips') parts.push('spellObj.level === 0');
  if (e.spells === 'spells of 1st level and higher') parts.push('spellObj.level > 0');
  if (e.classSpellsOnly) parts.push(`spName === ${str(className)}`);
  if (e.schools) parts.push(`${JSON.stringify(e.schools)}.indexOf(spellObj.school) !== -1`);
  if (e.named) parts.push(`${JSON.stringify(e.named.map((n) => n.toLowerCase()))}.indexOf(spellKey) !== -1`);
  return parts.length ? parts.join(' && ') : 'true';
}

function statements(e: SpellEffect): string[] {
  const s: string[] = [];
  if (e.damage) {
    const d = e.damage;
    const rx = d.types ? d.types.map((t) => DAMAGE_TYPE_RX[t]).join('|') : '\\w+\\.?';
    s.push(`if (genericSpellDmgEdit(spellKey, spellObj, ${str(rx)}, ${amount(d.add)}, ${!!d.oneRollOnly}, ${!!d.diceRollsOnly}, ${!!d.maximize})) changed = true;`);
  }
  if (e.healing) {
    const h = e.healing;
    s.push(`if (genericSpellDmgEdit(spellKey, spellObj, "heal", ${amount(h.add)}, ${!!h.oneRollOnly}, ${!!h.diceRollsOnly}, ${!!h.maximize})) changed = true;`);
  }
  if (e.castingTime) {
    const t = e.castingTime;
    s.push(`if (${t.from ? `spellObj.time === ${str(t.from)}` : `spellObj.time !== ${str(t.to)}`}) { spellObj.time = ${str(t.to)}; changed = true; }`);
  }
  if (e.range) s.push(`if (spellObj.range !== ${str(e.range)}) { spellObj.range = ${str(e.range)}; changed = true; }`);
  if (e.note) s.push(`spellObj.description += (spellObj.description ? "; " : "") + ${str(e.note)};`, 'changed = true;');
  return s;
}

function amountText(a: NonNullable<NonNullable<SpellEffect['damage']>['add']>): string {
  if (typeof a === 'number') return `+${a}`;
  if (typeof a === 'string') return `+${a}`;
  return `my ${a.abilityModifier} modifier${a.atLeast !== undefined ? ` (min ${a.atLeast})` : ''}`;
}

/** What the sheet shows about an effect, written from the effect itself. */
export function spellEffectText(e: SpellEffect): string {
  if (e.explanation) return e.explanation;
  const what: string[] = [];
  if (e.damage) {
    const d = e.damage;
    const parts = [d.add !== undefined ? `${amountText(d.add)} to ${d.oneRollOnly ? 'one damage roll' : 'the damage'}` : '', d.maximize ? 'maximized damage dice' : ''].filter(Boolean);
    what.push(`${parts.join(' and ')}${d.types ? ` (${d.types.join('/').toLowerCase()})` : ''}`);
  }
  if (e.healing) what.push([e.healing.add !== undefined ? `${amountText(e.healing.add)} to the healing` : '', e.healing.maximize ? 'maximized healing dice' : ''].filter(Boolean).join(' and '));
  if (e.castingTime) what.push(`a casting time of ${e.castingTime.to}`);
  if (e.range) what.push(`a range of ${e.range}`);
  if (e.note) what.push(`the note "${e.note}"`);
  const which: string[] = [e.spells];
  if (e.classSpellsOnly) which.push('of my class');
  if (e.schools) which.push(`of the ${e.schools.join('/')} school`);
  if (e.named) which.push(`(${e.named.join(', ')})`);
  if (e.castingTime?.from) which.push(`with a casting time of ${e.castingTime.from}`);
  return `${which.join(' ')}: ${what.join(', ')}.`;
}

/** The code for MPMB's spellAdd hook of a feature's spell effects. */
export function spellEffectHook(effects: SpellEffect[] | undefined, className: string, owner: string): HookCode | undefined {
  if (!effects?.length) return undefined;
  const code = [
    'if (spellObj.psionic) return;',
    'var changed = false;',
    ...effects.flatMap((e) => [`if (${condition(e, className)}) {`, ...statements(e).map((l) => `\t${l}`), '}']),
    'return changed;',
  ];
  return { code: code.join('\n'), explanation: `${owner}: ${effects.map(spellEffectText).join(' ')}` };
}
