import type { SubclassDesign } from '../src/design.js';

type Mechanics = NonNullable<SubclassDesign['features'][number]['mechanics']>;

const SKILL_ABBR: Record<string, string> = {
  Acrobatics: 'Acr', 'Animal Handling': 'Ani', Arcana: 'Arc', Athletics: 'Ath', Deception: 'Dec', History: 'His', Insight: 'Ins',
  Intimidation: 'Inti', Investigation: 'Inv', Medicine: 'Med', Nature: 'Nat', Perception: 'Perc', Performance: 'Perf',
  Persuasion: 'Pers', Religion: 'Rel', 'Sleight of Hand': 'Sle', Stealth: 'Ste', Survival: 'Sur',
};

/**
 * For each mechanic of a feature, pact or invocation: is it on the simulated sheet right now?
 * `owner` is its name, which the sheet uses in the source of everything it adds.
 */
export function mechanicsOnSheet(sim: any, owner: string, m: Mechanics, classLevel?: number): Record<string, boolean> {
  const fields: Record<string, string> = sim.fieldValues();
  const p = sim.profs();
  const has = (srcs: unknown) => (Array.isArray(srcs) ? srcs : srcs && typeof srcs === 'object' ? Object.keys(srcs) : []);
  const fromOwner = (srcs: unknown) => has(srcs).some((s) => String(s).includes(owner));
  const fieldWith = (prefix: RegExp, value: string) => Object.entries(fields).some(([k, v]) => prefix.test(k) && String(v) === value);
  const out: Record<string, boolean> = {};
  const RECOVERY_SHORT: Record<string, string> = { 'short rest': 'SR', 'long rest': 'LR', dawn: 'Dawn', day: 'Day' };
  /** The Limited Features row of a name: its number of uses and its recovery column. */
  const limitedRow = (name: string) => {
    const row = Object.entries(fields).find(([k, v]) => /^Limited Feature \d+$/.test(k) && (v === name || String(v).startsWith(`${name} (`)))?.[0].split(' ').pop();
    return row ? { name: fields[`Limited Feature ${row}`], max: fields[`Limited Feature Max Usages ${row}`], recovery: fields[`Limited Feature Recovery ${row}`] } : null;
  };
  const recoveryShown = (recovery: string, alt?: string) => (alt ? `${RECOVERY_SHORT[recovery] ?? recovery}/${alt}` : recovery);

  if (m.action) {
    const prefix = { action: /^Action \d+$/, 'bonus action': /^Bonus Action \d+$/, reaction: /^Reaction \d+$/ }[m.action];
    out[`${m.action}`] = fieldWith(prefix, m.uses?.name ?? owner);
  }
  if (m.uses) {
    const row = limitedRow(m.uses.name ?? owner);
    const alt = Array.isArray(m.uses.alsoWith) ? (classLevel ? m.uses.alsoWith[classLevel - 1] : undefined) : m.uses.alsoWith;
    const count = Array.isArray(m.uses.count) ? (classLevel ? m.uses.count[classLevel - 1] : undefined) : typeof m.uses.count === 'number' ? m.uses.count : undefined;
    out['uses'] = !!row && String(row.recovery) === recoveryShown(m.uses.recovery, alt || undefined) && (count === undefined || Number(row.max) === count);
  }
  for (const x of m.extraUses ?? []) {
    const row = limitedRow(x.name);
    out[`uses ${x.name}`] = !!row && String(row.recovery) === recoveryShown(x.recovery, x.alsoWith) && (!x.note || String(row.name) === `${x.name} (${x.note})`) && (typeof x.count !== 'number' || Number(row.max) === x.count);
  }
  for (const a of m.armor ?? []) out[`armor ${a}`] = fromOwner(p.armour?.[a === 'shields' ? 'shields' : a]);
  if (m.weapons?.simple) out['simple weapons'] = fromOwner(p.weapon?.simple);
  if (m.weapons?.martial) out['martial weapons'] = fromOwner(p.weapon?.martial);
  for (const s of m.skills ?? []) out[`skill ${s}`] = fromOwner(p.skill?.[SKILL_ABBR[s]]);
  // Expertise: the skill's source list carries the owner, and the sheet's expertise box for the skill is ticked
  for (const s of m.expertise ?? []) out[`expertise ${s}`] = fromOwner(p.skill?.[SKILL_ABBR[s]]) && !!sim.evaluate(`tDoc.getField(${JSON.stringify(`${SKILL_ABBR[s]} Exp`)}) ? tDoc.getField(${JSON.stringify(`${SKILL_ABBR[s]} Exp`)}).isBoxChecked(0) : false`);
  if (m.skillsText) out['skills text'] = Object.entries(p.skill?.descrTxt ?? {}).some(([k, v]) => k.includes(owner) && v === m.skillsText);
  for (const s of m.saves ?? []) out[`save ${s}`] = fromOwner(p.save?.[s]);
  for (const t of m.tools ?? []) out[`tool ${t}`] = fromOwner(p.tool?.[t.toLowerCase()]);
  for (const l of m.languages ?? []) out[`language ${l}`] = fromOwner(p.language?.[l.toLowerCase()]);
  for (const r of m.resistances ?? []) out[`resistance ${r}`] = fromOwner(p.resistance?.[r.toLowerCase()]?.src);
  for (const a of m.saveAdvantages ?? []) out[`advantage vs ${a}`] = fromOwner(p.savetxt?.adv_vs?.[a.toLowerCase()]?.src);
  for (const a of m.immunities ?? []) out[`immune to ${a}`] = fromOwner(p.savetxt?.immune?.[a.toLowerCase()]?.src);
  for (const a of m.saveNotes ?? []) out[`save note ${a}`] = fromOwner(p.savetxt?.text?.[a.toLowerCase()]?.src);
  for (const a of m.advantages ?? []) {
    const key = a.on === 'Initiative' ? 'Init' : a.on === 'Attack' ? 'Att' : (SKILL_ABBR as Record<string, string>)[a.on] ?? `${a.on} ST`;
    out[`${a.advantage ? 'advantage' : 'disadvantage'} on ${a.on}`] = Object.entries(p.advantage?.[key] ?? {}).some(([k, v]) => k.includes(owner) && v === a.advantage);
  }
  for (const x of m.modifiers ?? []) {
    const fld = x.to === 'initiative' ? 'Init Bonus' : x.to === 'all skills' ? 'All Skills Bonus' : x.to === 'all saves' ? 'All ST Bonus' : x.to === 'passive Perception' ? 'Passive Perception Bonus'
      : / save DC$/.test(x.to) ? null : / save$/.test(x.to) ? `${x.to.slice(0, 3)} ST Bonus` : `${SKILL_ABBR[x.to]} Bonus`;
    // A save DC modifier goes to the 1st page's ability save DC that uses that ability, if any
    const target = fld ?? Object.keys(fields).find((k) => /^Spell DC \d Mod$/.test(k) && String(fields[k]).includes(x.to.slice(0, 3)))?.replace('Mod', 'Bonus');
    out[`modifier on ${x.to}`] = !!target && String(fields[target] ?? '').includes(String(x.add));
  }
  for (const v of m.vision ?? []) {
    const ranges = p.vision?.[v.type.toLowerCase()]?.ranges ?? {};
    out[`vision ${v.type}`] = Object.entries(ranges).some(([k, r]) => k.includes(owner) && Number(r) === v.range);
  }
  for (const s of m.speed ?? []) {
    const spd = p.speed?.[s.mode]?.spd ?? {};
    out[`speed ${s.mode}`] = Object.entries(spd).some(([k, val]) => k.includes(owner) && String(val) === s.change);
  }
  if (m.armorClass) {
    out['armor class'] = Object.values(p.specialarmour ?? {}).some((x: any) => String(x.source).includes(owner) && x.mod === m.armorClass!.bonus);
  }
  if (m.carryingCapacity !== undefined) {
    out['carrying capacity'] = Object.entries(p.carryingcapacity ?? {}).some(([k, v]) => k.includes(owner) && v === m.carryingCapacity) && Number(fields['Carrying Capacity Multiplier']) === m.carryingCapacity;
  }
  if (m.extraHp) {
    const tip = sim.hitPoints().tooltip as string;
    const n = (m.extraHp.flat ?? 0) + (m.extraHp.perClassLevel ?? 0) * (classLevel ?? 0);
    out['extra hit points'] = tip.includes(`${classLevel ? `+ ${n} ` : ''}from ${owner}`);
  }
  if (m.abilityScores) {
    const stats = JSON.parse(sim.evaluate('JSON.stringify(CurrentStats)'));
    out['ability scores'] = Object.values(stats.txts ?? {}).some((t: any) => Object.keys(t).some((k) => k.includes(owner)));
  }
  for (const n of m.notes ?? []) {
    // A note from a later level is checked only once that level is reached
    if (n.fromLevel && classLevel !== undefined && classLevel < n.fromLevel) continue;
    const fld = Object.entries(fields).find(([k, v]) => (n.onThirdPage ? k === 'Extra.Notes' : /Notes\.(Left|Right)$/.test(k)) && String(v).includes(`#◆ ${n.name}#`));
    out[`note ${n.name}`] = !!fld;
  }
  return out;
}

/** The same keys, all set to one value: what the sheet should show when the owner is (not) active. */
export const all = (r: Record<string, boolean>, v: boolean) => Object.fromEntries(Object.keys(r).map((k) => [k, v]));

type SpellList = NonNullable<SubclassDesign['features'][number]['spellChoices']>[number]['from'];
type SpellChoice = NonNullable<SubclassDesign['features'][number]['spellChoices']>[number];

/**
 * The spells the sheet offers for a spell list object, checked against what the design asked for:
 * every spell on it meets the class lists, schools, levels and ritual setting, taken-out spells are gone,
 * added spells are there. Returns the problems found (none means the list is right) and the list itself.
 */
export function spellListProblems(sim: any, listObj: unknown, from: SpellList): { problems: string[]; spells: string[] } {
  const spells: string[] = JSON.parse(sim.evaluate(`JSON.stringify(CreateSpellList(${JSON.stringify(listObj)}))`));
  const problems: string[] = [];
  if (!spells.length) problems.push('the list is empty');
  const low = (xs?: string[]) => (xs ?? []).map((x) => x.toLowerCase());
  for (const k of [...low(from.spells), ...low(from.extraSpells), ...low(from.notSpells)]) if (!sim.SpellsList[k]) problems.push(`${k} is not a spell the sheet knows`);
  const extra = low(from.extraSpells);
  const only = low(from.spells);
  for (const key of spells) {
    const sp = sim.SpellsList[key];
    if (!sp) { problems.push(`${key} is not a spell`); continue; }
    if (from.levels && (sp.level < from.levels[0] || sp.level > from.levels[1])) problems.push(`${key} has level ${sp.level}`);
    // As the sheet documents it: ritual and school only narrow spells of level 1 and up, unless the list holds cantrips only
    const cantripOnlyList = !!from.levels && from.levels[1] === 0;
    if (from.ritual !== undefined && sp.level > 0 && !!sp.ritual !== from.ritual) problems.push(`${key} ritual is ${!!sp.ritual}`);
    if (extra.includes(key)) continue;
    if (only.length && !only.includes(key)) problems.push(`${key} is not one of the chosen spells`);
    if (from.classes && !from.classes.includes('any') && !from.classes.some((c) => (sp.classes ?? []).includes(c))) problems.push(`${key} is on no chosen class list`);
    if (from.schools && (sp.level > 0 || cantripOnlyList) && !from.schools.includes(sp.school)) problems.push(`${key} is ${sp.school}`);
  }
  for (const k of low(from.notSpells)) if (spells.includes(k)) problems.push(`${k} was taken out but is still there`);
  for (const k of extra) {
    const lvl = sim.SpellsList[k]?.level;
    if (!from.levels || (lvl >= from.levels[0] && lvl <= from.levels[1])) if (!spells.includes(k)) problems.push(`${k} was added but is missing`);
  }
  return { problems, spells };
}

/** For each spell choice: the sheet's "Bonus Spells" entry with that name, or undefined when it is not there. */
export function spellChoiceEntries(sim: any, classKey: string, choices: SpellChoice[]): Record<string, any> {
  const bonus = Object.values(sim.bonusSpells(classKey)).flat() as any[];
  return Object.fromEntries(choices.map((c) => [c.name, bonus.find((b) => b.name === c.name)]));
}

/** The multiclass spellcaster table (PHB 2014, p. 165): spell slots of levels 1-9 per caster level 0-20. */
export const MULTICLASS_SLOTS: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 0, 0, 0, 0, 0, 0], [3, 0, 0, 0, 0, 0, 0, 0, 0], [4, 2, 0, 0, 0, 0, 0, 0, 0], [4, 3, 0, 0, 0, 0, 0, 0, 0],
  [4, 3, 2, 0, 0, 0, 0, 0, 0], [4, 3, 3, 0, 0, 0, 0, 0, 0], [4, 3, 3, 1, 0, 0, 0, 0, 0], [4, 3, 3, 2, 0, 0, 0, 0, 0],
  [4, 3, 3, 3, 1, 0, 0, 0, 0], [4, 3, 3, 3, 2, 0, 0, 0, 0], [4, 3, 3, 3, 2, 1, 0, 0, 0], [4, 3, 3, 3, 2, 1, 0, 0, 0],
  [4, 3, 3, 3, 2, 1, 1, 0, 0], [4, 3, 3, 3, 2, 1, 1, 0, 0], [4, 3, 3, 3, 2, 1, 1, 1, 0], [4, 3, 3, 3, 2, 1, 1, 1, 0],
  [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

/** The warlock's Pact Magic (PHB 2014, p. 106): [number of slots, slot level] per warlock level 0-20. */
const PACT_MAGIC: [number, number][] = [
  [0, 0], [1, 1], [2, 1], [2, 2], [2, 2], [2, 3], [2, 3], [2, 4], [2, 4], [2, 5], [2, 5],
  [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [4, 5], [4, 5], [4, 5], [4, 5],
];

type Slots = NonNullable<SubclassDesign['spellcasting']>['slots'];

/** The spell slots of levels 1-9 a single-class character of this class level has, worked out from the rules, apart from the sheet. */
export function expectedSlots(slots: Slots, classLevel: number): number[] {
  if (slots.kind === 'own') return slots.table[classLevel];
  const casterLevel = Math.ceil(classLevel / slots.factor);
  if (slots.kind === 'standard') return MULTICLASS_SLOTS[casterLevel];
  const [count, level] = PACT_MAGIC[casterLevel];
  return Array.from({ length: 9 }, (_, i) => (i + 1 === level ? count : 0));
}

/** The spell slots of levels 1-9 the simulated sheet shows. */
export function slotsOnSheet(sim: any): number[] {
  const f = sim.fieldValues();
  return Array.from({ length: 9 }, (_, i) => Number(f[`SpellSlots.CheckboxesSet.lvl${i + 1}`] ?? 0));
}

// ---------------------------------------------------------------------------------------------------------------
// Creatures on companion pages

type Creature = import('../src/design.js').Creature;
const SIZE_NUMBER: Record<string, number> = { Gargantuan: 0, Huge: 1, Large: 2, Medium: 3, Small: 4, Tiny: 5 };
const ABIS = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'] as const;

/** The proficiency bonus of a single-class character of this level (PHB 2014). */
export const profBonus = (level: number) => Math.ceil(level / 4) + 1;

/**
 * Works out a modifier in MPMB's companion notation (see ModExpr in design.ts) from the rules, apart from the sheet:
 * the creature's own ability modifiers and proficiency bonus, and its master's ("o").
 */
export function evalMod(expr: string | number | undefined, own: { mods: number[]; prof: number }, master: { mods: Record<string, number>; prof: number }): number {
  if (expr === undefined || expr === '') return 0;
  if (typeof expr === 'number') return expr;
  let s = expr.replace(/o(Str|Dex|Con|Int|Wis|Cha)/g, (_, a) => `(${master.mods[a] ?? 0})`).replace(/oProf/g, `(${master.prof})`);
  s = s.replace(/\b(Str|Dex|Con|Int|Wis|Cha)\b/g, (_, a) => `(${own.mods[ABIS.indexOf(a)]})`).replace(/\bProf\b/g, `(${own.prof})`);
  s = s.replace(/(max|min)\(([^()]*)\)/g, (_, f, args) => `Math.${f}(${args.split('|').join(',')})`);
  return Math.floor(Number(new Function(`return (${s});`)()));
}

const atLevel = <T,>(c: Creature, level: number, base: T, pick: (x: NonNullable<Creature['levelChanges']>[number]) => T | undefined): T => {
  let v = base;
  for (const x of [...(c.levelChanges ?? [])].sort((a, b) => a.level - b.level)) if (x.level <= level && pick(x) !== undefined) v = pick(x) as T;
  return v;
};

/**
 * Everything the design says the companion page of a creature shows at a class level, checked against the page:
 * size, speed, attacks per action, proficiency bonus, hit dice, max HP, AC, the attack rows (which attacks, their
 * notes, to hit and damage), modifiers, header and texts. `master` holds the ability modifiers of the character.
 * Returns the problems found; none means the page is right.
 */
export function creatureProblems(page: { fields: Record<string, any>; ac: number }, c: Creature, classLevel: number, master: { mods: Record<string, number>; spellAbility?: string; dcBonus?: number }): string[] {
  const f = page.fields;
  const problems: string[] = [];
  const expect = (what: string, seen: unknown, want: unknown) => { if (String(seen ?? '') !== String(want ?? '')) problems.push(`${what}: sheet shows "${seen ?? ''}", design says "${want ?? ''}"`); };
  const masterProf = profBonus(classLevel);
  const prof = c.proficiencyFollowsMaster ? masterProf : c.proficiencyBonus;
  const mods = c.scores.map((s) => Math.floor((s - 10) / 2));
  const own = { mods, prof };
  const m = { mods: master.mods, prof: masterProf };

  expect('creature', f['Comp.Race'], c.name);
  expect('size', f['Comp.Desc.Size'], SIZE_NUMBER[atLevel(c, classLevel, c.size, (x) => x.size)]);
  expect('speed', f['Comp.Use.Speed'], atLevel(c, classLevel, c.speed, (x) => x.speed));
  expect('attacks per action', f['Comp.Use.Attack.perAction'], atLevel(c, classLevel, c.attacksPerAction, (x) => x.attacksPerAction));
  expect('proficiency bonus', f['Comp.Use.Proficiency Bonus'], prof);
  expect('hit dice', `${f['Comp.Use.HD.Level']}d${f['Comp.Use.HD.Die']}`, `${c.hitDiceFollowClassLevel ? classLevel : c.hitDice.count}d${c.hitDice.die}`);
  if (c.hpFormula) {
    const h = c.hpFormula;
    let hp = h.base + h.perClassLevel * classLevel + (h.plusAbilityModifier ? master.mods[h.plusAbilityModifier] ?? 0 : 0);
    if (h.atLeastNormal) hp = Math.max(hp, c.hp);
    expect('max HP', f['Comp.Use.HP.Max'], hp);
  }
  if (c.header) expect('header', f['Comp.Type'], c.header);

  const activeText = (xs?: { minlevel?: number }[]) => (xs ?? []).filter((x) => (x.minlevel ?? 1) <= classLevel);
  const allMods = [...(c.modifiers ?? []), ...[c.features, c.actions, c.traits, c.notes].flatMap((xs) => activeText(xs as any).flatMap((x: any) => x.modifiers ?? []))];
  const acBase = typeof c.ac === 'number' ? c.ac : Number(c.ac.match(/^\d+/)![0]) + evalMod(c.ac.replace(/^\d+\s*\+\s*/, ''), own, m);
  const acMods = allMods.filter((x) => x.to === 'AC').reduce((s, x) => s + evalMod(x.add, own, m), 0);
  expect('AC', page.ac, acBase + acMods);
  const modField: Record<string, string> = {
    initiative: 'Comp.Use.Combat.Init.Bonus', 'all skills': 'BlueText.Comp.Use.Skills.All.Bonus', 'all saves': 'BlueText.Comp.Use.Ability.All.ST.Bonus',
    'passive Perception': 'BlueText.Comp.Use.Skills.Perc.Pass.Bonus',
  };
  for (const x of allMods.filter((y) => y.to !== 'AC')) {
    const fld = modField[x.to] ?? (/ save$/.test(x.to) ? `BlueText.Comp.Use.Ability.${x.to.slice(0, 3)}.ST.Bonus` : undefined);
    if (fld && !String(f[fld] ?? '').includes(String(x.add))) problems.push(`modifier ${x.add} on ${x.to} is missing (${fld} = "${f[fld] ?? ''}")`);
  }

  const traits = String(f['Comp.Use.Traits'] ?? '') + String(f['Comp.Use.Features'] ?? '') + String(f['Cnote.Left'] ?? '');
  for (const xs of [c.features, c.actions, c.traits, c.notes]) {
    for (const x of xs ?? []) {
      const shown = traits.includes(x.name);
      if (shown !== (x.minlevel ?? 1) <= classLevel) problems.push(`text "${x.name}" ${shown ? 'shown' : 'missing'} at level ${classLevel}`);
    }
  }

  c.attacks.slice(0, 3).forEach((a, i) => {
    const row = `Comp.Use.Attack.${i + 1}`;
    const on = !a.fromLevel || a.fromLevel <= classLevel;
    expect(`attack row ${i + 1}`, f[`${row}.Weapon Selection`], on ? a.name : '');
    if (!on) return;
    const note = atLevel(c, classLevel, '', (x) => x.attackNotes?.find((n) => n.attack.toLowerCase() === a.name.toLowerCase())?.note);
    expect(`${a.name} description`, f[`${row}.Description`], [a.description, note].filter(Boolean).join('; '));
    const abiMod = a.masterSpellAttack ? master.mods[master.spellAbility!] ?? 0 : a.ability === 'none' ? 0 : mods[ABIS.indexOf(a.ability)];
    const hitProf = a.masterSpellAttack ? masterProf : prof;
    // The sheet counts a creature as proficient with all its attacks, also those without an ability
    const toHit = abiMod + hitProf + evalMod(a.toHit, own, m);
    if (a.saveDC) expect(`${a.name} save DC`, f[`${row}.To Hit`], `DC ${8 + toHit + (a.masterSpellAttack ? master.dcBonus ?? 0 : 0)}`);
    else expect(`${a.name} to hit`, f[`${row}.To Hit`], `${toHit < 0 ? '-' : '+'}${Math.abs(toHit)}`);
    const bonus = (a.abilityToDamage ? abiMod : 0) + evalMod(a.damageBonus, own, m);
    const dice = a.damage.dice && a.damage.die ? `${a.damage.dice}d${a.damage.die}` : '';
    expect(`${a.name} damage`, f[`${row}.Damage`], `${dice}${bonus ? `${bonus < 0 ? '-' : '+'}${Math.abs(bonus)}` : ''}` || '0');
  });
  return problems;
}
