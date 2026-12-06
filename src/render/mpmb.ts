import { attackEffectHooks, type HookCode } from './attackEffects.js';
import { spellEffectHook } from './spellEffects.js';
import { ABILITY_NAMES, CODE_HOOKS, GENERAL_CODE, type GeneralCodeName, type Items, type CodeHookName, COMPANION_RULES, type Creature, OFFICIAL_PACTS, SPELL_FREQUENCIES, SubclassDesignSchema, type SubclassDesign } from '../design.js';
import { CLASS_FRAMES, classFrame } from '../classes.js';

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

export function featureKeys(design: SubclassDesign): string[] {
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

/** The file with its design block replaced by this design; the code stays as it is. */
export function replaceDesign(script: string, design: SubclassDesign): string {
  const start = script.indexOf(`/* ${DESIGN_MARKER}\n`);
  const end = start === -1 ? -1 : script.indexOf('\n*/', start);
  if (end === -1) return `${designBlock(design)}\n${script}`;
  return script.slice(0, start) + designBlock(design) + script.slice(end + '\n*/'.length);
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

type Invocation = NonNullable<SubclassDesign['invocations']>[number];

/** The pact name as the design wrote it, with an official pact's own capitalisation. */
function pactLabel(pact: string): string {
  return OFFICIAL_PACTS.find((p) => p.toLowerCase() === pact.toLowerCase()) ?? pact;
}

/** The invocation as it appears in the sheet's menu, with its prerequisites in the official style. */
function invocationMenuName(inv: Invocation, design: SubclassDesign): string {
  const p = inv.prerequisites ?? {};
  const parts = [
    ...(p.level ? [`level ${p.level} warlock`] : []),
    ...(p.pact ? [pactLabel(p.pact)] : []),
    ...(p.thisPatronOnly ? [`${design.name} patron`] : []),
  ];
  return parts.length ? `${inv.name} (prereq: ${parts.join(', ')})` : inv.name;
}

/** The submenu that groups the invocation in the sheet's menu, following the official grouping. */
function invocationSubmenu(inv: Invocation, design: SubclassDesign): string | null {
  const p = inv.prerequisites ?? {};
  if (p.pact) return `[improves ${pactLabel(p.pact)}]`;
  if (p.thisPatronOnly) return `[${design.name} only]`;
  if (p.level) return `[warlock level ${String(p.level).padStart(2, ' ')}+]`;
  return null;
}

/** The prerequisite check MPMB runs when it builds the menu; a false result greys the invocation out. */
function invocationPrereqeval(inv: Invocation, design: SubclassDesign): string | null {
  const p = inv.prerequisites ?? {};
  const checks = [
    ...(p.level ? [`classes.known.warlock.level >= ${p.level}`] : []),
    ...(p.pact ? [`GetFeatureChoice("class", "warlock", "pact boon").indexOf(${str(p.pact.toLowerCase())}) !== -1`] : []),
    ...(p.thisPatronOnly ? [`classes.known.warlock.subclass === ${str(`${design.className}-${design.name.toLowerCase()}`)}`] : []),
  ];
  return checks.length ? `function (v) { return ${checks.join(' && ')}; }` : null;
}

type SpellGrant = NonNullable<SubclassDesign['features'][number]['spells']>[number];
type SpellChoice = NonNullable<SubclassDesign['features'][number]['spellChoices']>[number];
type SpellList = SpellChoice['from'];

const ABILITY_NUMBER = { Str: 1, Dex: 2, Con: 3, Int: 4, Wis: 5, Cha: 6 } as const;
const lower = (xs: string[]) => `[${xs.map((x) => str(x.toLowerCase())).join(', ')}]`;

/** The attributes of MPMB's common spell list object. */
function spellListAttrs(l: SpellList): string[] {
  return [
    ...(l.classes ? [`"class" : ${lower(l.classes)}`] : []),
    ...(l.schools ? [`school : [${l.schools.map(str).join(', ')}]`] : []),
    ...(l.levels ? [`level : [${l.levels.join(', ')}]`] : []),
    ...(l.spells ? [`spells : ${lower(l.spells)}`] : []),
    ...(l.extraSpells ? [`extraspells : ${lower(l.extraSpells)}`] : []),
    ...(l.notSpells ? [`notspells : ${lower(l.notSpells)}`] : []),
    ...(l.ritual !== undefined ? [`ritual : ${l.ritual}`] : []),
    ...(l.attackOnly !== undefined ? [`attackOnly : ${l.attackOnly}`] : []),
  ];
}

const perLevel = (v: number | number[]) => (Array.isArray(v) ? `[${v.join(', ')}]` : String(v));

/** Granted spells and spells to pick go to the "Bonus Spells" section of the sheet's spell selection, one entry each. */
function spellcastingBonusLines(owner: string, spells: SpellGrant[] | undefined, choices: SpellChoice[] | undefined, indent: string): string[] {
  if (!spells?.length && !choices?.length) return [];
  const fixed = (spells ?? []).map((g) => {
    const name = g.spell.toLowerCase();
    const col = SPELL_FREQUENCIES[g.frequency];
    // From a later level: no spell (times 0) before that class level
    const times = g.fromLevel ? `, times : [${Array.from({ length: 20 }, (_, i) => (i + 1 < g.fromLevel! ? 0 : 1)).join(', ')}]` : '';
    return `${indent}	{ name : ${str(owner)}, spells : [${str(name)}], selection : [${str(name)}]${times}${col ? `, firstCol : ${str(col)}` : ''} }`;
  });
  const picks = (choices ?? []).map((c) => {
    const col = c.frequency ? SPELL_FREQUENCIES[c.frequency] : null;
    // A list of exactly one spell leaves nothing to choose: the sheet selects it (as for the Coven's Scrying)
    const only = Object.keys(c.from).length === 1 && c.from.spells?.length === 1 ? c.from.spells[0].toLowerCase() : null;
    const list = spellListAttrs(c.from);
    const attrs = [
      `name : ${str(c.name)}`,
      ...(only ? [...list, `selection : [${str(only)}]`] : list),
      ...(c.count !== 1 ? [`times : ${perLevel(c.count)}`] : []),
      ...(col ? [`firstCol : ${str(col)}`] : []),
    ];
    return `${indent}	{ ${attrs.join(', ')} }`;
  });
  return [`${indent}spellcastingBonus : [`, [...fixed, ...picks].join(',\n'), `${indent}],`];
}

type Spellcasting = NonNullable<SubclassDesign['spellcasting']>;

/** The subclass attributes that make a class without spellcasting into a caster. */
function spellcastingLines(sc: Spellcasting, className: SubclassDesign['className']): string[] {
  const n = ABILITY_NUMBER[sc.ability];
  const slots = sc.slots;
  const k = sc.known;
  const known = [
    ...(k.cantrips !== undefined ? [`\t\tcantrips : ${perLevel(k.cantrips)}`] : []),
    ...(k.spells !== undefined ? [`\t\tspells : ${typeof k.spells === 'string' ? str(k.spells) : perLevel(k.spells)}`] : []),
    ...(k.prepared !== undefined ? [`\t\tprepared : ${k.prepared === true ? 'true' : perLevel(k.prepared)}`] : []),
    ...(k.cantripsPrepare ? [`\t\tcantripsPrepare : true`] : []),
  ];
  return [
    // The class's own save DC on the 1st page stays; a class without one shows the spell save DC there, as the Eldritch Knight does.
    ...(classFrame(className).abilitySave ? [] : [`\tabilitySave : ${n},`]),
    `\tspellcastingAbility : ${n},`,
    slots.kind === 'standard'
      ? `\tspellcastingFactor : ${slots.factor},`
      : slots.kind === 'pact'
        ? `\tspellcastingFactor : ${str(`warlock${slots.factor}`)},`
        : `\tspellcastingFactor : ${slots.multiclassFactor},`,
    ...(slots.kind === 'standard' && slots.roundUpWhenMulticlassing ? [`\tspellcastingFactorRoundupMulti : true,`] : []),
    ...(slots.kind === 'own' ? [`\tspellcastingTable : [`, slots.table.map((row, lvl) => `\t\t[${row.join(', ')}]${lvl < 20 ? ',' : ''} // class level ${lvl}`).join('\n'), `\t],`] : []),
    `\tspellcastingKnown : {`,
    known.join(',\n'),
    `\t},`,
    `\tspellcastingList : { ${spellListAttrs(sc.list).join(', ')} },`,
  ];
}

type SpellChange = NonNullable<SubclassDesign['features'][number]['spellChanges']>[number];

/** Changes to existing spells, which the sheet applies to this class's spell sheet and explains in the tooltip. */
function spellChangesLines(changes: SpellChange[] | undefined, indent: string): string[] {
  if (!changes?.length) return [];
  const entries = changes.map((c) => {
    const attrs = (['time', 'range', 'duration', 'components', 'save', 'description'] as const)
      .filter((k) => c[k] !== undefined)
      .map((k) => `${indent}\t\t${k} : ${str(c[k]!)},`);
    return [`${indent}\t${str(c.spell.toLowerCase())} : {`, ...attrs, `${indent}\t\tchanges : ${str(c.changes)}`, `${indent}\t}`].join('\n');
  });
  return [`${indent}spellChanges : {`, entries.join(',\n'), `${indent}},`];
}

type Mechanics = NonNullable<SubclassDesign['features'][number]['mechanics']>;

/** How MPMB writes a count of uses: the usages attribute and, for a calculated count, the field calculation. */
function usesCount(c: NonNullable<Mechanics['uses']>['count']): { usages: string; calc?: string } {
  if (typeof c === 'number') return { usages: String(c) };
  if (Array.isArray(c)) return { usages: `[${c.join(', ')}]` };
  if (c === 'proficiency bonus') return { usages: str('Proficiency bonus per '), calc: "event.value = How('Proficiency Bonus');" };
  return { usages: str(`${ABILITY_NAMES[c.abilityModifier]} modifier per `), calc: `event.value = Math.max(1, What('${c.abilityModifier} Mod'));` };
}

const ADVANTAGE_ON: Record<string, string> = { Initiative: 'Initiative', Attack: 'Attack', Str: 'Strength', Dex: 'Dexterity', Con: 'Constitution', Int: 'Intelligence', Wis: 'Wisdom', Cha: 'Charisma' };

/** A modifier for the character as MPMB addMod: the type and field the sheet expects for each target. */
function charAddMod(x: NonNullable<Mechanics['modifiers']>[number]): string {
  const [type, fld] =
    x.to === 'initiative' ? ['skill', 'Init']
      : x.to === 'all skills' ? ['skill', 'all']
        : x.to === 'all saves' ? ['save', 'all']
          : x.to === 'passive Perception' ? ['skill', 'pass']
            : / save DC$/.test(x.to) ? ['dc', x.to.slice(0, 3)]
              : / save$/.test(x.to) ? ['save', x.to.slice(0, 3)]
                : ['skill', x.to];
  return `{ type : ${str(type)}, field : ${str(fld)}, mod : ${typeof x.add === 'number' ? x.add : str(x.add)}, text : ${str(x.note)} }`;
}

/** The sheet attributes for the everyday mechanics of a feature, pact or invocation. */
type Note = NonNullable<Mechanics['notes']>[number];
const toNotesPage = (notes: Note[]) => `[${notes.map((n) => `{ name : ${str(n.name)}, note : [${n.lines.map(str).join(', ')}]${n.onThirdPage ? ', page3notes : true' : ''} }`).join(', ')}]`;

function mechanicsLines(m: Mechanics | undefined, indent: string): string[] {
  if (!m) return [];
  const out: string[] = [];
  const line = (attr: string, value: string) => out.push(`${indent}${attr} : ${value},`);
  const list = (xs: string[]) => `[${xs.map(str).join(', ')}]`;
  const textOrLevels = (v: string | string[]) => (Array.isArray(v) ? list(v) : str(v));
  if (m.action) line('action', `[[${str(m.action)}, ""]]`);
  if (m.uses) {
    const u = usesCount(m.uses.count);
    line('usages', u.usages);
    if (u.calc) line('usagescalc', str(u.calc));
    line('recovery', str(m.uses.recovery));
    if (m.uses.alsoWith) line('altResource', textOrLevels(m.uses.alsoWith));
    if (m.uses.name) line('limfeaname', str(m.uses.name));
    if (m.uses.addToExisting) line('limfeaAddToExisting', 'true');
  }
  if (m.extraUses?.length) {
    const rows = m.extraUses.map((x) => {
      const u = usesCount(x.count);
      return `{ ${[
        `name : ${str(x.name)}`, `usages : ${u.usages}`, ...(u.calc ? [`usagescalc : ${str(u.calc)}`] : []), `recovery : ${str(x.recovery)}`,
        ...(x.note ? [`additional : ${str(x.note)}`] : []), ...(x.alsoWith ? [`altResource : ${str(x.alsoWith)}`] : []), ...(x.addToExisting ? ['addToExisting : true'] : []),
      ].join(', ')} }`;
    });
    line('extraLimitedFeatures', `[${rows.join(', ')}]`);
  }
  if (m.armor?.length) line('armorProfs', `[${(['light', 'medium', 'heavy', 'shields'] as const).map((a) => m.armor!.includes(a)).join(', ')}]`);
  if (m.weapons) line('weaponProfs', `[${!!m.weapons.simple}, ${!!m.weapons.martial}${m.weapons.other?.length ? `, ${list(m.weapons.other)}` : ''}]`);
  // Expertise is MPMB's [skill, "full"]: proficiency and expertise in one
  const expert = new Set(m.expertise ?? []);
  const skills = [...(m.skills ?? []).filter((x) => !expert.has(x)).map(str), ...[...expert].map((x) => `[${str(x)}, "full"]`)];
  if (skills.length) line('skills', `[${skills.join(', ')}]`);
  if (m.skillsText) line('skillstxt', str(m.skillsText));
  if (m.saves?.length) line('saves', list(m.saves));
  if (m.tools?.length) line('toolProfs', list(m.tools));
  if (m.languages?.length) line('languageProfs', list(m.languages));
  if (m.resistances?.length) line('dmgres', list(m.resistances));
  if (m.saveAdvantages?.length || m.immunities?.length || m.saveNotes?.length) {
    line('savetxt', `{ ${[
      ...(m.saveNotes?.length ? [`text : ${list(m.saveNotes)}`] : []),
      ...(m.immunities?.length ? [`immune : ${list(m.immunities)}`] : []),
      ...(m.saveAdvantages?.length ? [`adv_vs : ${list(m.saveAdvantages)}`] : []),
    ].join(', ')} }`);
  }
  if (m.advantages?.length) line('advantages', `[${m.advantages.map((a) => `[${str(ADVANTAGE_ON[a.on] ?? a.on)}, ${a.advantage}]`).join(', ')}]`);
  if (m.modifiers?.length) line('addMod', `[${m.modifiers.map(charAddMod).join(', ')}]`);
  if (m.vision?.length) line('vision', `[${m.vision.map((v) => `[${str(v.type)}, ${v.range}]`).join(', ')}]`);
  if (m.speed?.length) line('speed', `{ ${m.speed.map((s) => `${s.mode} : { spd : ${str(s.change)}, enc : ${str(s.change)} }`).join(', ')} }`);
  if (m.armorClass) line('extraAC', `[{ mod : ${m.armorClass.bonus}, text : ${str(m.armorClass.note)} }]`);
  if (m.carryingCapacity !== undefined) line('carryingCapacity', String(m.carryingCapacity));
  const a = m.abilityScores;
  if (a) {
    const six = (xs: (number | string)[]) => `[${xs.map((x) => (typeof x === 'number' ? x : str(x))).join(', ')}]`;
    if (a.increase) line('scores', six(a.increase));
    if (a.increaseUpTo) line('scoresMaxLimited', six(a.increaseUpTo));
    if (a.setTo) line('scoresOverride', six(a.setTo));
    if (a.maximum) line('scoresMaximum', six(a.maximum));
    if (a.text) line('scorestxt', str(a.text));
  }
  if (m.extraClassChoices?.length) {
    line('bonusClassExtrachoices', `[${m.extraClassChoices.map((x) => `{ "class" : ${str(x.className)}, ${x.subclass ? `subclass : ${str(x.subclass.toLowerCase())}, ` : ''}feature : ${str(x.feature.toLowerCase())}, bonus : ${x.count} }`).join(', ')}]`);
  }
  const notes = (m.notes ?? []).filter((n) => n.fromLevel === undefined);
  if (notes.length) line('toNotesPage', toNotesPage(notes));
  return out;
}

type ItemsDesign = NonNullable<Items>;

/**
 * A regular expression that recognizes a name typed in a field: all its words, in any order, ignoring case.
 * With other names, any of them is recognized (the sheet lists those too and requires the expression to match them).
 */
function namePattern(...names: string[]): string {
  const one = (name: string) => (name.toLowerCase().match(/[a-z0-9']+/g) ?? [name.toLowerCase()]).map((w) => `(?=.*\\b${w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\b)`).join('');
  return names.length === 1 ? `/^${one(names[0])}.*$/i` : `/^(${names.map(one).join('|')}).*$/i`;
}

/** The sheet attributes for a feature's own weapons, armor and ammunition, and the items and feats it adds by name. */
function itemsLines(it: Items | undefined, src: string, className: string, indent: string): string[] {
  if (!it) return [];
  const out: string[] = [];
  const line = (attr: string, value: string) => out.push(`${indent}${attr} : ${value},`);
  const mod = (x: number | string | undefined) => (x === undefined ? '""' : typeof x === 'number' ? String(x) : str(x));
  if (it.weapons?.length) {
    line('weaponOptions', `[${it.weapons.map((w) => `{ ${[
      `name : ${str(w.name)}`, `source : [[${str(src)}, 0]]`, `regExpSearch : ${namePattern(w.name, ...(w.otherNames ?? []))}`,
      ...(w.otherNames?.length ? [`nameAlt : [${w.otherNames.map(str).join(', ')}]`] : []),
      `type : ${str(w.type)}`, `ability : ${w.ability === 'none' ? 0 : ABILITY_NUMBER[w.ability]}`, `abilitytodamage : ${w.abilityToDamage}`,
      `damage : [${w.damage.dice || '""'}, ${w.damage.die || '""'}, ${str(w.damage.type.toLowerCase())}]`, `range : ${str(w.range)}`, `description : ${str(w.description)}`,
      ...(w.list ? [`list : ${str(w.list)}`] : []), ...(w.weight !== undefined ? [`weight : ${w.weight}`] : []),
      ...(w.toHit !== undefined || w.damageBonus !== undefined ? [`modifiers : [${mod(w.toHit)}, ${mod(w.damageBonus)}]`] : []),
      ...(w.saveDC ? ['dc : true'] : []), ...(w.spellcastingAbility ? ['useSpellcastingAbility : true'] : []), ...(w.classSpellAttack ? [`useSpellMod : ${str(className)}`] : []),
      ...(w.monkWeapon ? ['monkweapon : true'] : []), ...(w.magic ? ['isMagicWeapon : true'] : []), ...(w.notAWeapon ? ['isNotWeapon : true'] : []),
      ...(w.alwaysProficient !== undefined ? [`isAlwaysProf : ${w.alwaysProficient}`] : []), ...(w.ammo ? [`ammo : ${str(w.ammo.toLowerCase())}`] : []),
      ...(w.baseWeapon ? [`baseWeapon : ${str(w.baseWeapon.toLowerCase())}`] : []), ...(w.selectNow ? ['selectNow : true'] : []),
    ].join(', ')} }`).join(', ')}]`);
  }
  if (it.armor?.length) {
    line('armorOptions', `[${it.armor.map((a) => `{ ${[
      `name : ${str(a.name)}`, `source : [[${str(src)}, 0]]`, `regExpSearch : ${namePattern(a.name)}`,
      `ac : ${typeof a.ac === 'number' ? a.ac : str(a.ac)}`, ...(a.type !== 'none' ? [`type : ${str(a.type)}`] : []),
      ...(a.maxDex !== undefined ? [`dex : ${a.maxDex}`] : []), ...(a.stealthDisadvantage ? ['stealthdis : true'] : []),
      ...(a.strengthRequired ? [`strReq : ${a.strengthRequired}`] : []), ...(a.weight !== undefined ? [`weight : ${a.weight}`] : []),
      ...(a.magic ? ['isMagicArmor : true'] : []), ...(a.affectsWildShape ? ['affectsWildShape : true'] : []), ...(a.selectNow ? ['selectNow : true'] : []),
    ].join(', ')} }`).join(', ')}]`);
  }
  if (it.ammo?.length) {
    line('ammoOptions', `[${it.ammo.map((a) => `{ ${[
      `name : ${str(a.name)}`, `source : [[${str(src)}, 0]]`, `icon : ${str(a.icon)}`, ...(a.weight !== undefined ? [`weight : ${a.weight}`] : []),
      ...(a.magic ? ['isMagicAmmo : true'] : []), ...(a.otherNames?.length ? [`alternatives : ${lower(a.otherNames)}`] : []),
    ].join(', ')} }`).join(', ')}]`);
  }
  if (it.addWeapons?.length) line('weaponsAdd', `{ select : [${it.addWeapons.map(str).join(', ')}] }`);
  if (it.addArmor) line('armorAdd', `{ select : ${str(it.addArmor)} }`);
  if (it.shield) line('shieldAdd', `[${str(it.shield.name)}, ${it.shield.ac}, ${it.shield.weight}]`);
  if (it.addAmmo?.length) line('ammoAdd', `[${it.addAmmo.map((a) => `[${str(a.name)}, ${a.amount}]`).join(', ')}]`);
  if (it.magicItems?.length) line('magicitemsAdd', `[${it.magicItems.map((m) => (m.overflow ? `[${str(m.name)}, true]` : str(m.name))).join(', ')}]`);
  if (it.feats?.length) line('featsAdd', `[${it.feats.map((f) => (f.choice ? `{ key : ${str(f.name.toLowerCase())}, choice : ${str(f.choice.toLowerCase())} }` : `{ key : ${str(f.name.toLowerCase())} }`)).join(', ')}]`);
  return out;
}

type CustomCode = NonNullable<SubclassDesign['features'][number]['code']>;

/** Custom code as MPMB calcChanges: each hook a function with the parameters MPMB passes, plus its explanation. */
function codeLines(c: CustomCode | undefined, indent: string, hp?: { m: Mechanics | undefined; className: string; owner: string }): string[] {

  const extra = hp?.m?.extraHp;
  const hpLines = extra
    ? [[
        `${indent}\thp : function (totalHD, HDobj, prefix) {`,
        `${indent}\t\tif (prefix || !classes.known[${str(hp!.className)}]) return;`,
        `${indent}\t\treturn [${extra.flat ?? 0} + ${extra.perClassLevel ?? 0} * classes.known[${str(hp!.className)}].level, ${str(hp!.owner)}];`,
        `${indent}\t}`,
      ].join('\n')]
    : [];
  // General code (eval, removeeval, changeeval) sits on the feature itself; the explanation goes along as a comment
  const general = c
    ? (Object.keys(GENERAL_CODE) as GeneralCodeName[]).filter((g) => c[g]).flatMap((g) => [
        `${indent}// ${c[g]!.explanation.replace(/\*\//g, '* /').replace(/[\r\n]+/g, ' ')}`,
        `${indent}${g} : function (${GENERAL_CODE[g].join(', ')}) {`,
        ...c[g]!.code.split('\n').map((l) => `${indent}\t${l}`),
        `${indent}},`,
      ])
    : [];
  // Code the generator writes for attack effects comes first; own code for the same hook follows in its own scope
  const generated: Partial<Record<CodeHookName, HookCode>> = hp
    ? { ...attackEffectHooks(hp.m?.attackEffects, hp.className, hp.owner), spellAdd: spellEffectHook(hp.m?.spellEffects, hp.className, hp.owner) }
    : {};
  const parts = (h: CodeHookName): HookCode[] => [generated[h], c?.[h]].filter((x): x is HookCode => !!x);
  const used = (Object.keys(CODE_HOOKS) as CodeHookName[]).filter((h) => parts(h).length);

  if (!used.length && !hpLines.length) return general;
  if (!used.length) return [`${indent}calcChanges : {`, hpLines.join(',\n'), `${indent}},`, ...general];
  const body = used.map((h) => {
    const p = parts(h);
    // Several parts each run in their own scope; for spellAdd, the spell counts as changed when any part changed it
    const scoped = (x: HookCode) => ['(function () {', ...x.code.split('\n').map((l) => `\t${l}`), '})()'];
    const lines =
      p.length === 1 ? p[0].code.split('\n')
        : h === 'spellAdd' ? ['var changed = false;', ...p.flatMap((x) => { const b = scoped(x); return [`if (${b[0]}`, ...b.slice(1, -1), `${b[b.length - 1]}) changed = true;`]; }), 'return changed;']
          : p.flatMap((x) => { const b = scoped(x); b[b.length - 1] += ';'; return b; });
    const code = lines.map((l) => `${indent}\t\t\t${l}`).join('\n');
    return [`${indent}\t${h} : [`, `${indent}\t\tfunction (${CODE_HOOKS[h].join(', ')}) {`, code, `${indent}\t\t},`, `${indent}\t\t${str(p.map((x) => x.explanation).join(' '))}`, `${indent}\t]`].join('\n');
  });
  return [`${indent}calcChanges : {`, [...body, ...hpLines].join(',\n'), `${indent}},`, ...general];
}

const SIZE_NUMBER: Record<Creature['size'], number> = { Gargantuan: 0, Huge: 1, Large: 2, Medium: 3, Small: 4, Tiny: 5 };
const SAVE_ORDER = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'] as const;

type CreatureMod = NonNullable<Creature['modifiers']>[number];

/** A companion-page modifier as MPMB addMod: the type and field the sheet expects for each target. */
function creatureAddMod(m: CreatureMod): string {
  const [type, fld] =
    m.to === 'AC' ? ['', 'Comp.Use.AC']
      : m.to === 'initiative' ? ['skill', 'Init']
        : m.to === 'all skills' ? ['skill', 'all']
          : m.to === 'all saves' ? ['save', 'all']
            : m.to === 'passive Perception' ? ['skill', 'pass']
              : / save$/.test(m.to) ? ['save', m.to.slice(0, 3)]
                : ['skill', m.to];
  return `{ type : ${str(type)}, field : ${str(fld)}, mod : ${typeof m.add === 'number' ? m.add : str(m.add)}, text : ${str(m.note)} }`;
}

type CreatureText = NonNullable<Creature['traits']>[number];

function creatureTextLines(attr: string, entries: CreatureText[] | undefined, extra: string[], indent: string): string[] {
  const items = [
    ...(entries ?? []).map((e) => {
      const parts = [
        `name : ${str(e.name)}`,
        ...(e.minlevel && e.minlevel > 1 ? [`minlevel : ${e.minlevel}`] : []),
        `description : ${str(e.description)}`,
        ...(e.modifiers?.length ? [`addMod : [${e.modifiers.map(creatureAddMod).join(', ')}]`] : []),
        ...(e.wildShapeText !== undefined ? [`wildshapeShow : ${e.wildShapeText === false ? 'false' : str(e.wildShapeText)}`] : []),
      ];
      return `${indent}\t{ ${parts.join(', ')} }`;
    }),
    ...extra.map((x) => `${indent}\t${x}`),
  ];
  return items.length ? [`${indent}${attr} : [`, items.join(',\n'), `${indent}],`] : [];
}

/**
 * The code that applies a creature's level changes. It works out the state at the new class level from the design,
 * compares it with the state at the old level, and only touches what differs, so it is right in any order of levelling
 * and leaves the player's own edits alone otherwise. MPMB runs it when the creature is added and at every level change.
 */
function creatureChangeeval(c: Creature, indent: string): string[] {
  const changes = [...(c.levelChanges ?? [])].sort((a, b) => a.level - b.level);
  const table = <T,>(base: T, pick: (x: (typeof changes)[number]) => T | undefined): [number, T][] => {
    const rows: [number, T][] = [[0, base]];
    for (const x of changes) {
      const v = pick(x);
      if (v !== undefined) rows.push([x.level, v]);
    }
    return rows;
  };
  const body: string[] = [];
  const tbl = (rows: [number, string | number][]) => `[${rows.map(([l, v]) => `[${l}, ${typeof v === 'number' ? v : str(v)}]`).join(', ')}]`;
  const sizes = table<number>(SIZE_NUMBER[c.size], (x) => (x.size ? SIZE_NUMBER[x.size] : undefined));
  if (sizes.length > 1) body.push(`var sz = ${tbl(sizes)};`, `if (changed(sz)) PickDropdown(prefix + "Comp.Desc.Size", at(n, sz));`);
  const speeds = table<string>(c.speed, (x) => x.speed);
  if (speeds.length > 1) {
    body.push(
      `var spd = ${tbl(speeds)};`,
      `if (changed(spd)) { var s = at(n, spd); if (What("Unit System") === "metric") s = ConvertToMetric(s, 0.5); Value(prefix + "Comp.Use.Speed", s); }`,
    );
  }
  const apa = table<number>(c.attacksPerAction, (x) => x.attacksPerAction);
  if (apa.length > 1) body.push(`var apa = ${tbl(apa)};`, `if (changed(apa)) Value(prefix + "Comp.Use.Attack.perAction", at(n, apa));`);
  c.attacks.slice(0, 3).forEach((a, i) => {
    const row = `prefix + "Comp.Use.Attack.${i + 1}`;
    if (a.fromLevel) {
      body.push(`var row${i + 1} = [[0, ""], [${a.fromLevel}, ${str(a.name)}]];`, `if (changed(row${i + 1})) Value(${row}.Weapon Selection", at(n, row${i + 1}));`);
    }
    const notes = table<string>('', (x) => x.attackNotes?.find((nt) => nt.attack.toLowerCase() === a.name.toLowerCase())?.note);
    if (notes.length > 1) {
      body.push(
        `var note${i + 1} = ${tbl(notes)};`,
        `if (changed(note${i + 1}) && What(${row}.Weapon Selection")) {`,
        `\tvar fld = ${row}.Description";`,
        `\tvar d = What(fld);`,
        `\tfor (var k = 1; k < note${i + 1}.length; k++) d = d.replace("; " + note${i + 1}[k][1], "").replace(note${i + 1}[k][1], "");`,
        `\tValue(fld, d.replace(/^; /, ""));`,
        `\tif (at(n, note${i + 1})) AddString(fld, at(n, note${i + 1}), "; ");`,
        `}`,
      );
    }
  });
  if (!body.length) return [];
  return [
    `${indent}changeeval : function (prefix, lvl) {`,
    `${indent}\tvar o = lvl[0], n = lvl[1];`,
    `${indent}\tvar at = function (l, t) { var v = t[0][1]; for (var i = 0; i < t.length; i++) if (l >= t[i][0]) v = t[i][1]; return v; };`,
    `${indent}\tvar changed = function (t) { return o === 0 || at(o, t) !== at(n, t); };`,
    ...body.map((l) => `${indent}\t${l}`),
    `${indent}},`,
  ];
}

/** A creature as an MPMB CreatureList object (creatureOptions), linked to the class level of the subclass's class. */
function creatureLines(c: Creature, src: string, className: string, ruleKey: (r: string) => string, indent: string): string[] {
  const i2 = `${indent}\t`;
  const cls = str(className);
  const saves = SAVE_ORDER.map((a) => (c.saves?.[a] !== undefined ? String(c.saves[a]) : '""'));
  const attacks = c.attacks.map((a) => {
    const parts = [
      `name : ${str(a.name)}`,
      `ability : ${a.ability === 'none' ? 0 : ABILITY_NUMBER[a.ability]}`,
      `damage : [${a.damage.dice || '""'}, ${a.damage.die || '""'}, ${str(a.damage.type.toLowerCase())}]`,
      `range : ${str(a.range)}`,
      `description : ${str(a.description)}`,
      ...(a.toHit || a.damageBonus ? [`modifiers : [${str(a.toHit ?? '')}, ${str(a.damageBonus ?? '')}]`] : []),
      `abilitytodamage : ${a.abilityToDamage}`,
      ...(a.masterSpellAttack ? [`useSpellMod : ${cls}`] : []),
      ...(a.saveDC ? ['dc : true'] : []),
    ];
    return `${i2}\t{ ${parts.join(', ')} }`;
  });
  const hp = c.hpFormula;
  const hpLines = hp
    ? [
        `${i2}calcChanges : {`,
        `${i2}\thp : function (totalHD, HDobj, prefix) {`,
        `${i2}\t\tif (!classes.known[${cls}]) return;`,
        `${i2}\t\tvar lvl = classes.known[${cls}].level;`,
        `${i2}\t\tvar total = ${hp.base} + ${hp.perClassLevel} * lvl;`,
        `${i2}\t\tvar expl = " = ${hp.base} as a base\\n + ${hp.perClassLevel} \\xD7 " + lvl + " from its master's ${className} level (" + (${hp.perClassLevel} * lvl) + ")";`,
        ...(hp.plusAbilityModifier
          ? [
              `${i2}\t\tvar mod = Number(What(${str(`${hp.plusAbilityModifier} Mod`)}));`,
              `${i2}\t\ttotal += mod;`,
              `${i2}\t\texpl += "\\n + " + mod + " from its master's ${ABILITY_NAMES[hp.plusAbilityModifier]} modifier";`,
            ]
          : []),
        ...(hp.atLeastNormal
          ? [
              `${i2}\t\tvar normal = CurrentCompRace[prefix] && CurrentCompRace[prefix].hp ? CurrentCompRace[prefix].hp : 0;`,
              `${i2}\t\tif (normal > total) { total = normal; expl = " = " + normal + ", its normal hit points, as that is higher"; }`,
            ]
          : []),
        `${i2}\t\tHDobj.alt.push(total);`,
        `${i2}\t\tHDobj.altStr.push(expl);`,
        `${i2}\t},`,
        `${i2}\tsetAltHp : true,`,
        `${i2}\thpForceRecalc : true`,
        `${i2}},`,
      ]
    : [];
  return [
    `${indent}{`,
    `${i2}name : ${str(c.name)},`,
    `${i2}source : [[${str(src)}, 0]],`,
    `${i2}size : ${SIZE_NUMBER[c.size]},`,
    `${i2}type : ${str(c.type)},`,
    ...(c.subtype ? [`${i2}subtype : ${str(c.subtype)},`] : []),
    ...(c.companionRules ? [`${i2}companionApply : ${str(ruleKey(c.companionRules))},`] : []),
    `${i2}alignment : ${str(c.alignment)},`,
    `${i2}ac : ${typeof c.ac === 'number' ? c.ac : str(c.ac.replace(/\s+/g, ''))},`,
    `${i2}hp : ${c.hp},`,
    `${i2}hd : [${c.hitDice.count}, ${c.hitDice.die}],`,
    ...(c.hitDiceFollowClassLevel ? [`${i2}hdLinked : [${cls}],`] : []),
    `${i2}minlevelLinked : [${cls}],`,
    `${i2}speed : ${str(c.speed)},`,
    `${i2}scores : [${c.scores.join(', ')}],`,
    ...(c.saves ? [`${i2}saves : [${saves.join(', ')}],`] : []),
    ...(c.savesFollowMaster ? [`${i2}savesLinked : true,`] : []),
    ...(c.skills ? [`${i2}skills : { ${Object.entries(c.skills).map(([k, v]) => `${str(k.toLowerCase())} : ${v}`).join(', ')} },`] : []),
    ...(c.senses ? [`${i2}senses : ${str(c.senses)},`] : []),
    ...(c.passivePerception !== undefined ? [`${i2}passivePerception : ${c.passivePerception},`] : []),
    ...(c.damageVulnerabilities ? [`${i2}damage_vulnerabilities : ${str(c.damageVulnerabilities)},`] : []),
    ...(c.damageResistances ? [`${i2}damage_resistances : ${str(c.damageResistances)},`] : []),
    ...(c.damageImmunities ? [`${i2}damage_immunities : ${str(c.damageImmunities)},`] : []),
    ...(c.conditionImmunities ? [`${i2}condition_immunities : ${str(c.conditionImmunities)},`] : []),
    ...(c.languages ? [`${i2}languages : ${str(c.languages)},`] : []),
    `${i2}challengeRating : ${str(c.challengeRating)},`,
    `${i2}proficiencyBonus : ${c.proficiencyBonus},`,
    ...(c.proficiencyFollowsMaster ? [`${i2}proficiencyBonusLinked : true,`] : []),
    `${i2}attacksAction : ${c.attacksPerAction},`,
    `${i2}attacks : [`,
    attacks.join(',\n'),
    `${i2}],`,
    ...creatureTextLines('features', c.features, [], i2),
    ...creatureTextLines('actions', c.actions, [], i2),
    ...creatureTextLines('traits', c.traits, [], i2),
    ...creatureTextLines('notes', c.notes, [], i2),
    ...(c.modifiers?.length ? [`${i2}addMod : [${c.modifiers.map(creatureAddMod).join(', ')}],`] : []),
    ...(c.header ? [`${i2}header : ${str(c.header)},`] : []),
    ...(c.wildShape ? [`${i2}forceWildshapeOption : ${c.wildShape.submenu ? str(c.wildShape.submenu) : 'true'},`] : []),
    ...(c.wildShapeText ? [`${i2}wildshapeString : ${str(c.wildShapeText)},`] : []),
    ...hpLines,
    ...creatureChangeeval(c, i2),
    `${indent}}`,
  ];
}

/** The CompanionList key of companion rules: the sheet's own, or this subclass's (unique across the sheet). */
export function companionRuleKey(design: SubclassDesign, rule: string): string {
  const builtIn = COMPANION_RULES[rule.toLowerCase() as keyof typeof COMPANION_RULES];
  if (builtIn) return builtIn;
  const own = (design.companionTemplates ?? []).find((t) => t.name.toLowerCase() === rule.toLowerCase());
  return `${design.className}-${design.name}-${own ? own.name : rule}`.toLowerCase();
}

type Template = NonNullable<SubclassDesign['companionTemplates']>[number];

/**
 * Companion rules as an MPMB CompanionList object. The eligibility filter, the bonuses to attacks, saves and skills,
 * the HP rule and the level changes are fixed code patterns; the bonus to proficient saves and skills follows the
 * sheet's own Ranger's Companion.
 */
function companionTemplateLines(t: Template, design: SubclassDesign, src: string): string[] {
  const cls = str(design.className);
  const feature = design.features.find((f) => f.name.toLowerCase() === t.feature.toLowerCase())!;
  const key = companionRuleKey(design, t.name);
  const e = t.eligible;
  const checks = [
    ...(e?.types ? [`(isArray(objCrea.type) ? objCrea.type : [objCrea.type]).some(function (x) { return ${lower(e.types)}.indexOf(String(x).toLowerCase()) !== -1; })`] : []),
    ...(e?.maxSize ? [`Math.max.apply(Math, isArray(objCrea.size) ? objCrea.size : [objCrea.size]) >= ${SIZE_NUMBER[e.maxSize]}`] : []),
    ...(e?.maxChallengeRating ? [`iCreaCR <= ${e.maxChallengeRating}`] : []),
  ];
  const changes = [...(t.levelChanges ?? [])].sort((a, b) => a.level - b.level);
  const table = <T,>(base: T, pick: (x: (typeof changes)[number]) => T | undefined): [number, T][] => [[0, base], ...changes.filter((x) => pick(x) !== undefined).map((x) => [x.level, pick(x)!] as [number, T])];
  const tbl = (rows: [number, string | number | null][]) => `[${rows.map(([l, v]) => `[${l}, ${typeof v === 'number' ? v : v === null ? 'null' : str(v)}]`).join(', ')}]`;
  const apa = table<number | null>(null, (x) => x.attacksPerAction);
  const notes = table<string>('', (x) => x.attackNote);
  const ce: string[] = [];
  if (t.proficientBonus) {
    ce.push(
      `// Add ${t.proficientBonus} to the saving throws and skills it is proficient in, and remove it where it no longer is`,
      `var sNm = ${str(t.name)}, sExpl = ${str(`${t.name} adds ${t.proficientBonus} to the saving throws and skills the creature is proficient in.`)};`,
      `var processFld = function (sType, sFld, sModFld) {`,
      `\tvar bIsProf = sType === "skill" && !typePF ? What(sFld) !== "nothing" : tDoc.getField(sFld).isBoxChecked(0);`,
      `\tvar bHas = What(sModFld).indexOf(${str(t.proficientBonus)}) !== -1;`,
      `\tif (bIsProf !== bHas) AddToModFld(sModFld, ${str(t.proficientBonus)}, !bIsProf, sNm, sExpl);`,
      `};`,
      `for (var i = 0; i < AbilityScores.abbreviations.length; i++) {`,
      `\tvar sFld = prefix + "Comp.Use.Ability." + AbilityScores.abbreviations[i] + ".ST.Prof";`,
      `\tif (tDoc.getField(sFld)) processFld("save", sFld, prefix + "BlueText.Comp.Use.Ability." + AbilityScores.abbreviations[i] + ".ST.Bonus");`,
      `}`,
      `for (var i = 0; i < SkillsList.abbreviations.length; i++) {`,
      `\tvar sFld = prefix + (typePF ? "" : "Text.") + "Comp.Use.Skills." + SkillsList.abbreviations[i] + ".Prof";`,
      `\tif (tDoc.getField(sFld)) processFld("skill", sFld, prefix + "BlueText.Comp.Use.Skills." + SkillsList.abbreviations[i] + ".Bonus");`,
      `}`,
    );
  }
  if (apa.length > 1) {
    ce.push(
      `var apa = ${tbl(apa)}; // null: the creature's own number`,
      `var own = CurrentCompRace[prefix] && CurrentCompRace[prefix].attacksAction ? CurrentCompRace[prefix].attacksAction : 1;`,
      `if (changed(apa)) Value(prefix + "Comp.Use.Attack.perAction", at(n, apa) === null ? own : at(n, apa));`,
    );
  }
  if (notes.length > 1) {
    ce.push(
      `var note = ${tbl(notes)};`,
      `if (changed(note)) for (var r = 1; r <= 3; r++) {`,
      `\tif (!What(prefix + "Comp.Use.Attack." + r + ".Weapon Selection")) continue;`,
      `\tvar fld = prefix + "Comp.Use.Attack." + r + ".Description";`,
      `\tvar d = What(fld);`,
      `\tfor (var k = 1; k < note.length; k++) d = d.replace("; " + note[k][1], "").replace(note[k][1], "");`,
      `\tValue(fld, d.replace(/^; /, ""));`,
      `\tif (at(n, note)) AddString(fld, at(n, note), "; ");`,
      `}`,
    );
  }
  const ab = t.attackBonus;
  const hp = t.hp;
  return [
    `CompanionList[${str(key)}] = {`,
    `\tname : ${str(t.name)},`,
    `\tnameTooltip : ${str(`${design.name}: ${t.name}`)},`,
    `\tnameOrigin : ${str(`${design.name} ${feature.level}`)},`,
    `\tnameMenu : ${str(`${t.name} (${design.name} feature)`)},`,
    `\tsource : [[${str(src)}, 0]],`,
    ...(checks.length ? [`\tincludeCheck : function (sCrea, objCrea, iCreaCR) {`, `\t\treturn ${checks.join(' &&\n\t\t\t')};`, `\t},`] : []),
    ...(t.actions?.length ? [`\taction : [${t.actions.map((a) => `[${str(a.type)}, ${str(a.name)}]`).join(', ')}],`] : []),
    ...creatureTextLines('notes', t.notes, [], '\t'),
    `\tattributesAdd : {`,
    ...(t.header ? [`\t\theader : ${str(t.header)},`] : []),
    `\t\tminlevelLinked : [${cls}]`,
    `\t},`,
    ...(ab
      ? [
          `\tattributesChange : function (sCrea, objCrea) {`,
          `\t\tif (!objCrea.attacks) return;`,
          `\t\tfor (var i = 0; i < objCrea.attacks.length; i++) {`,
          `\t\t\tvar oAtk = objCrea.attacks[i];`,
          `\t\t\t// Set abilitytodamage to what the attack means (an old-style third modifier, else true), as sheet versions differ on a missing one`,
          `\t\t\tif (oAtk.abilitytodamage === undefined) oAtk.abilitytodamage = oAtk.modifiers && oAtk.modifiers.length > 2 && oAtk.modifiers[2] !== "" ? !!oAtk.modifiers[2] : true;`,
          `\t\t\tif (!oAtk.modifiers) oAtk.modifiers = ["", ""];`,
          ...(ab.toHit ? [`\t\t\toAtk.modifiers[0] = oAtk.modifiers[0] ? oAtk.modifiers[0] + "+" + ${str(ab.toHit)} : ${str(ab.toHit)};`] : []),
          ...(ab.damage ? [`\t\t\toAtk.modifiers[1] = oAtk.modifiers[1] ? oAtk.modifiers[1] + "+" + ${str(ab.damage)} : ${str(ab.damage)};`] : []),
          `\t\t}`,
          `\t},`,
        ]
      : []),
    ...(ce.length
      ? [
          `\tchangeeval : function (prefix, lvl) {`,
          `\t\tvar o = lvl[0], n = lvl[1];`,
          `\t\tvar at = function (l, t) { var v = t[0][1]; for (var i = 0; i < t.length; i++) if (l >= t[i][0]) v = t[i][1]; return v; };`,
          `\t\tvar changed = function (t) { return o === 0 || at(o, t) !== at(n, t); };`,
          ...ce.map((l) => `\t\t${l}`),
          `\t},`,
        ]
      : []),
    ...(hp
      ? [
          `\tcalcChanges : {`,
          `\t\thp : function (totalHD, HDobj, prefix) {`,
          `\t\t\tif (!classes.known[${cls}]) return;`,
          `\t\t\tvar lvl = classes.known[${cls}].level;`,
          `\t\t\tvar extra = ${hp.base} + ${hp.perClassLevel} * lvl;`,
          `\t\t\tvar normal = CurrentCompRace[prefix] && CurrentCompRace[prefix].hp ? CurrentCompRace[prefix].hp : 0;`,
          hp.kind === 'at least'
            ? `\t\t\tHDobj.alt.push(Math.max(normal, extra));\n\t\t\tHDobj.altStr.push(" = the highest of its normal HP (" + normal + ") and ${hp.base} + ${hp.perClassLevel} \\xD7 its master's ${design.className} level (" + extra + ")");`
            : `\t\t\tHDobj.alt.push(normal + extra);\n\t\t\tHDobj.altStr.push(" = its normal HP (" + normal + ") + ${hp.base} + ${hp.perClassLevel} \\xD7 its master's ${design.className} level (" + extra + ")");`,
          `\t\t},`,
          `\t\tsetAltHp : true,`,
          `\t\thpForceRecalc : true`,
          `\t},`,
        ]
      : []),
    `};`,
    ``,
  ];
}

/** The options a player can pick from the menu: all but those the sheet gives automatically. */
function extraChoicesMenu(x: NonNullable<SubclassDesign['features'][number]['extraChoices']>): string[] {
  const auto = new Set((x.automatic ?? []).map((a) => a.option.toLowerCase()));
  const inMenu = x.options.filter((o) => !auto.has(o.name.toLowerCase()));
  return inMenu.length ? [`\t\t\textrachoices : [${inMenu.map((o) => str(o.name)).join(', ')}],`] : [];
}

/** The attributes that bring creatures: their stat blocks (creatureOptions) and the companion pages to fill (creaturesAdd). */
function creaturesLines(creatures: Creature[] | undefined, src: string, design: SubclassDesign, indent: string): string[] {
  if (!creatures?.length) return [];
  const add = creatures.filter((c) => c.addPage);
  return [
    `${indent}creatureOptions : [`,
    creatures.map((c) => creatureLines(c, src, design.className, (r) => companionRuleKey(design, r), `${indent}\t`).join('\n')).join(',\n'),
    `${indent}],`,
    ...(add.length ? [`${indent}creaturesAdd : [${add.map((c) => `[${str(c.name)}${c.removePageWhenLost ? ', true' : ''}]`).join(', ')}],`] : []),
  ];
}

type NewSpell = NonNullable<SubclassDesign['newSpells']>[number];

function newSpellLines(s: NewSpell, src: string): string[] {
  return [
    `SpellsList[${str(s.name.toLowerCase())}] = {`,
    `\tname : ${str(s.name)},`,
    `\tclasses : [${s.classes.map(str).join(', ')}],`,
    `\tsource : [[${str(src)}, 0]],`,
    `\tlevel : ${s.level},`,
    `\tschool : ${str(s.school)},`,
    `\ttime : ${str(s.time)},`,
    `\trange : ${str(s.range)},`,
    ...(s.components ? [`\tcomponents : ${str(s.components)},`] : []),
    ...(s.compMaterial ? [`\tcompMaterial : ${str(s.compMaterial)},`] : []),
    `\tduration : ${str(s.duration)},`,
    ...(s.save ? [`\tsave : ${str(s.save)},`] : []),
    ...(s.ritual ? [`\tritual : true,`] : []),
    ...(s.descriptionFull ? [`\tdescriptionFull : ${str(s.descriptionFull.join('\n   '))},`] : []),
    `\tdescription : ${str(s.description)}`,
    `};`,
    ``,
  ];
}

const descLines = (lines: string[], indent: string) => [`${indent}description : desc([`, lines.map((l) => `${indent}\t${str(l)}`).join(',\n'), `${indent}])`];

/**
 * The description of a feature or option. With text from later levels, MPMB's description per class level (one per
 * level 1-20): the sheet shows the text of the current level and replaces it when the level changes.
 */
function descriptionLines(base: string[], fromLevel: { level: number; description: string[] }[] | undefined, extra: string[], indent: string): string[] {
  if (!fromLevel?.length) return descLines([...base, ...extra], indent);
  const stages = [{ level: 1, description: base }, ...fromLevel];
  const block = (lines: string[]) => [`${indent}\t\tdesc([`, [...lines, ...extra].map((l) => `${indent}\t\t\t${str(l)}`).join(',\n'), `${indent}\t\t])`];
  return [
    `${indent}// One text per class level: ${stages.map((x) => `from ${x.level}`).join(', ')}`,
    `${indent}description : (function () {`,
    `${indent}\tvar d = [`,
    stages.map((x) => block(x.description).join('\n')).join(',\n'),
    `${indent}\t];`,
    `${indent}\tvar from = [${stages.map((x) => x.level).join(', ')}];`,
    `${indent}\treturn levels.map(function (n) { var t = d[0]; for (var i = 0; i < from.length; i++) if (n >= from[i]) t = d[i]; return t; });`,
    `${indent}})()`,
  ];
}

/**
 * A druid already has a Wild Shape feature that sets the Wild Shape page, and when two features do, the sheet does not
 * reliably pick the subclass's one. So a druid subclass replaces the class's Wild Shape feature, as the official
 * Circle of the Moon does: a copy of it, made in the sheet, with the subclass's uses, duration and limitations from
 * each feature's level on (the class's own before that), and the note after its name kept in line with them.
 */
function druidWildShapeLines(design: SubclassDesign): string {
  if (design.className !== 'druid') return '';
  const parts = design.features.filter((f) => f.wildShapePage).sort((a, b) => a.level - b.level);
  if (!parts.length) return '';
  const val = (v: string | string[]) => (Array.isArray(v) ? `[${v.map(str).join(', ')}]` : str(v));
  const ours = parts.map((f) => `[${f.level}, { ${(['uses', 'duration', 'limitations'] as const).filter((k) => f.wildShapePage![k] !== undefined).map((k) => `${k} : ${val(f.wildShapePage![k]!)}`).join(', ')} }]`);
  return [
    `,`,
    `\t\t"subclassfeature2.wild shape" : (function () {`,
    `\t\t\t// The class's Wild Shape, with the Wild Shape page header of this subclass (see the design's features)`,
    `\t\t\tvar src = ClassList.druid.features["subclassfeature2.wild shape"];`,
    `\t\t\tvar f = {};`,
    `\t\t\tfor (var k in src) f[k] = src[k];`,
    `\t\t\tvar base = src.wildshapePageInfo || {};`,
    `\t\t\tvar ours = [${ours.join(', ')}];`,
    `\t\t\tvar get = function (v, n) { return isArray(v) ? v[Math.min(n, v.length) - 1] : v; };`,
    `\t\t\tvar pick = function (key, n) { var v; for (var i = 0; i < ours.length; i++) if (ours[i][0] <= n && ours[i][1][key] !== undefined) v = get(ours[i][1][key], n); return v; };`,
    `\t\t\tvar info = {};`,
    `\t\t\t["uses", "duration", "limitations"].forEach(function (key) {`,
    `\t\t\t\tinfo[key] = levels.map(function (n) { var v = pick(key, n); return v !== undefined ? v : get(base[key], n); });`,
    `\t\t\t});`,
    `\t\t\tf.wildshapePageInfo = info;`,
    `\t\t\tf.additional = levels.map(function (n) {`,
    `\t\t\t\tif (n < 2) return "";`,
    `\t\t\t\tif (pick("limitations", n) === undefined && pick("duration", n) === undefined) return get(src.additional, n);`,
    `\t\t\t\treturn info.limitations[n - 1] + "; " + info.duration[n - 1];`,
    `\t\t\t});`,
    `\t\t\treturn f;`,
    `\t\t})()`,
  ].join('\n');
}

/** Renders a subclass design to an MPMB add-on script for sheet v14 (2014 rules). */
export function renderMpmb(input: SubclassDesign, today = new Date()): string {
  const design = SubclassDesignSchema.parse(input);
  const frame = CLASS_FRAMES[design.className];
  const src = design.source.abbreviation.toUpperCase();
  const date = today.toISOString().slice(0, 10).replace(/-/g, '/');
  const keys = featureKeys(design);

  const features = design.features
    .map((f, i) => {
      const choiceNames = (f.choices ?? []).map((c) => c.name);
      // The line that tells how to choose, unless the text already says it
      const saysHow = [...f.description, ...(f.descriptionFromLevel ?? []).flatMap((x) => x.description)].some((l) => /"Choose Feature" button/i.test(l));
      const howToChoose = choiceNames.length && !saysHow
        ? [`Choose ${choiceNames.slice(0, -1).join(', ')} or ${choiceNames[choiceNames.length - 1]} using the "Choose Feature" button above`]
        : [];
      // Later features that follow this feature's choice (MPMB choiceDependencies)
      const followers = design.features.map((g, j) => (g.choicesFollow?.toLowerCase() === f.name.toLowerCase() ? keys[j] : null)).filter((k): k is string => !!k);
      const lines = [
        `\t\t${str(keys[i])} : {`,
        `\t\t\tname : ${str(f.name)},`,
        `\t\t\tsource : [[${str(src)}, 0]],`,
        `\t\t\tminlevel : ${f.level},`,
        ...(f.additional ? [`\t\t\tadditional : ${Array.isArray(f.additional) ? `[${f.additional.map(str).join(', ')}]` : str(f.additional)},`] : []),
        ...spellcastingBonusLines(f.name, f.spells, f.spellChoices, '\t\t\t'),
        ...spellChangesLines(f.spellChanges, '\t\t\t'),
        ...mechanicsLines(f.mechanics, '\t\t\t'),
        ...itemsLines(f.items, src, design.className, '\t\t\t'),
        ...codeLines(f.code, '\t\t\t', { m: f.mechanics, className: design.className, owner: f.name }),
        ...creaturesLines(f.creatures, src, design, '\t\t\t'),
        ...(f.wildShapePage && design.className !== 'druid'
          ? [
              `\t\t\twildshapePageInfo : {`,
              (['uses', 'duration', 'limitations'] as const)
                .filter((k) => f.wildShapePage![k] !== undefined)
                .map((k) => { const v = f.wildShapePage![k]!; return `\t\t\t\t${k} : ${Array.isArray(v) ? `[${v.map(str).join(', ')}]` : str(v)}`; })
                .join(',\n'),
              `\t\t\t},`,
            ]
          : []),
        ...(choiceNames.length ? [`\t\t\tchoices : [${choiceNames.map(str).join(', ')}],`] : []),
        ...(followers.length ? [`\t\t\tchoiceDependencies : [${followers.map((k) => `{ feature : ${str(k)} }`).join(', ')}],`] : []),
        ...(f.extraChoices
          ? [
              ...extraChoicesMenu(f.extraChoices),
              `\t\t\textraname : ${str(f.extraChoices.name)},`,
              ...(f.extraChoices.count !== undefined ? [`\t\t\textraTimes : ${Array.isArray(f.extraChoices.count) ? `[${f.extraChoices.count.join(', ')}]` : f.extraChoices.count},`] : []),
              ...(f.extraChoices.automatic?.length
                ? [`\t\t\tautoSelectExtrachoices : [${f.extraChoices.automatic.map((a) => `{ extrachoice : ${str(a.option.toLowerCase())}${a.level ? `, minlevel : ${a.level}` : ''} }`).join(', ')}],`]
                : []),
              ...f.extraChoices.options.flatMap((o) => [
                `\t\t\t${str(o.name.toLowerCase())} : {`,
                `\t\t\t\tname : ${str(o.name)},`,
                `\t\t\t\tsource : [[${str(src)}, 0]],`,
                ...(o.level && o.level > f.level ? [`\t\t\t\tminlevel : ${o.level},`] : []),
                ...spellcastingBonusLines(o.name, o.spells, o.spellChoices, '\t\t\t\t'),
                ...spellChangesLines(o.spellChanges, '\t\t\t\t'),
                ...mechanicsLines(o.mechanics, '\t\t\t\t'),
                ...itemsLines(o.items, src, design.className, '\t\t\t\t'),
                ...codeLines(o.code, '\t\t\t\t', { m: o.mechanics, className: design.className, owner: o.name }),
                ...creaturesLines(o.creatures, src, design, '\t\t\t\t'),
                ...descriptionLines(o.description, o.descriptionFromLevel, [], '\t\t\t\t'),
                `\t\t\t},`,
              ]),
            ]
          : []),
        ...(f.choices ?? []).flatMap((c) => [
          `\t\t\t${str(c.name.toLowerCase())} : {`,
          // The sheet shows the chosen option under the name of its feature, e.g. "Witch's Aspect: Maiden"
          `\t\t\t\tname : ${str(`${f.name}: ${c.name}`)},`,
          // Its line in Limited Features and among the actions keeps the option's own name
          ...(!c.mechanics?.uses?.name && (c.mechanics?.uses || c.mechanics?.action) ? [`\t\t\t\tlimfeaname : ${str(c.name)},`] : []),
          ...spellcastingBonusLines(c.name, c.spells, c.spellChoices, '\t\t\t\t'),
          ...spellChangesLines(c.spellChanges, '\t\t\t\t'),
          ...mechanicsLines(c.mechanics, '\t\t\t\t'),
        ...itemsLines(c.items, src, design.className, '\t\t\t\t'),
          ...codeLines(c.code, '\t\t\t\t', { m: c.mechanics, className: design.className, owner: c.name }),
          ...creaturesLines(c.creatures, src, design, '\t\t\t\t'),
          ...descriptionLines(c.description, c.descriptionFromLevel, [], '\t\t\t\t'),
          `\t\t\t},`,
        ]),
        ...descriptionLines(f.description, f.descriptionFromLevel, howToChoose, '\t\t\t'),
        `\t\t}`,
      ];
      // Notes from a later level: a feature of their own from that level, without text in the Class Features section,
      // so the sheet adds and removes the note itself when the level changes
      const lateNotes = [...new Set((f.mechanics?.notes ?? []).map((n) => n.fromLevel).filter((l): l is number => l !== undefined))].sort((a, b) => a - b);
      const helpers = lateNotes.map((lvl) => [
        `\t\t${str(`${keys[i]}.notes from ${lvl}`)} : {`,
        `\t\t\t// The note(s) of ${f.name.replace(/\*\//g, '* /')} from level ${lvl}; no description, so nothing shows in the Class Features section`,
        `\t\t\tname : ${str(f.name)},`,
        `\t\t\tsource : [[${str(src)}, 0]],`,
        `\t\t\tminlevel : ${lvl},`,
        `\t\t\ttoNotesPage : ${toNotesPage(f.mechanics!.notes!.filter((n) => n.fromLevel === lvl))}`,
        `\t\t}`,
      ].join('\n'));
      return [lines.join('\n'), ...helpers].join(',\n');
    })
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
    `RequiredSheetVersion("14.2.0");`,
    ``,
    `SourceList[${str(src)}] = {`,
    `\tname : ${str(design.source.name)},`,
    `\tabbreviation : ${str(src)},`,
    `\tgroup : "Homebrew",`,
    `\tdate : ${str(date)}`,
    `};`,
    ``,
    ...(design.newSpells ?? []).flatMap((s) => newSpellLines(s, src)),
    ...(design.companionTemplates ?? []).flatMap((t) => companionTemplateLines(t, design, src)),
    `AddSubClass(${str(design.className)}, ${str(design.name.toLowerCase())}, {`,
    `\tregExpSearch : ${subclassSearchPattern(design)},`,
    `\tsubname : ${str(design.name)},`,
    `\tfullname : ${str(`${frame.name}: ${design.name}`)},`,
    `\tsource : [[${str(src)}, 0]],`,
    ...(design.spellcasting ? spellcastingLines(design.spellcasting, design.className) : []),
    ...(design.expandedSpells
      ? [`\tspellcastingExtra : [${design.expandedSpells.map((s) => str(s.toLowerCase())).join(', ')}],`]
      : []),
    `\tfeatures : {`,
    features + druidWildShapeLines(design),
    `\t}`,
    `});`,
    ``,
    ...(design.pacts ?? []).flatMap((pact) => [
      `AddWarlockPactBoon(${str(pact.name)}, {`,
      `\tname : ${str(pact.name)},`,
      `\tsource : [[${str(src)}, 0]],`,
      ...mechanicsLines(pact.mechanics, '\t'),
        ...itemsLines(pact.items, src, design.className, '\t'),
      ...codeLines(pact.code, '\t', { m: pact.mechanics, className: design.className, owner: pact.name }),
      ...creaturesLines(pact.creatures, src, design, '\t'),
      ...descLines(pact.description, '\t'),
      `});`,
      ``,
    ]),
    ...(design.invocations ?? []).flatMap((inv) => {
      const submenu = invocationSubmenu(inv, design);
      const prereq = invocationPrereqeval(inv, design);
      return [
        `AddWarlockInvocation(${str(invocationMenuName(inv, design))}, {`,
        `\tname : ${str(inv.name)},`,
        `\tsource : [[${str(src)}, 0]],`,
        ...(submenu ? [`\tsubmenu : ${str(submenu)},`] : []),
        ...(prereq ? [`\tprereqeval : ${prereq},`] : []),
        ...spellcastingBonusLines(inv.name, inv.spells, inv.spellChoices, '\t'),
        ...spellChangesLines(inv.spellChanges, '\t'),
        ...mechanicsLines(inv.mechanics, '\t'),
        ...itemsLines(inv.items, src, design.className, '\t'),
        ...codeLines(inv.code, '\t', { m: inv.mechanics, className: design.className, owner: inv.name }),
        ...creaturesLines(inv.creatures, src, design, '\t'),
        ...descLines(inv.description, '\t'),
        `});`,
        ``,
      ];
    }),
  ];
  return lines.join('\n');
}
