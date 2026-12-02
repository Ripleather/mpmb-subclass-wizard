import { ABILITY_NAMES, CODE_HOOKS, type CodeHookName, OFFICIAL_PACTS, SPELL_FREQUENCIES, SubclassDesignSchema, type SubclassDesign } from '../design.js';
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
    return `${indent}	{ name : ${str(owner)}, spells : [${str(name)}], selection : [${str(name)}]${col ? `, firstCol : ${str(col)}` : ''} }`;
  });
  const picks = (choices ?? []).map((c) => {
    const col = c.frequency ? SPELL_FREQUENCIES[c.frequency] : null;
    const attrs = [
      `name : ${str(c.name)}`,
      ...spellListAttrs(c.from),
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

/** The sheet attributes for the everyday mechanics of a feature, pact or invocation. */
function mechanicsLines(m: Mechanics | undefined, indent: string): string[] {
  if (!m) return [];
  const out: string[] = [];
  const line = (attr: string, value: string) => out.push(`${indent}${attr} : ${value},`);
  const list = (xs: string[]) => `[${xs.map(str).join(', ')}]`;
  if (m.action) line('action', `[[${str(m.action)}, ""]]`);
  if (m.uses) {
    const c = m.uses.count;
    if (typeof c === 'number') line('usages', String(c));
    else if (c === 'proficiency bonus') {
      line('usages', str('Proficiency bonus per '));
      line('usagescalc', str("event.value = How('Proficiency Bonus');"));
    } else {
      line('usages', str(`${ABILITY_NAMES[c.abilityModifier]} modifier per `));
      line('usagescalc', str(`event.value = Math.max(1, What('${c.abilityModifier} Mod'));`));
    }
    line('recovery', str(m.uses.recovery));
  }
  if (m.armor?.length) line('armorProfs', `[${(['light', 'medium', 'heavy', 'shields'] as const).map((a) => m.armor!.includes(a)).join(', ')}]`);
  if (m.weapons) line('weaponProfs', `[${!!m.weapons.simple}, ${!!m.weapons.martial}${m.weapons.other?.length ? `, ${list(m.weapons.other)}` : ''}]`);
  if (m.skills?.length) line('skills', list(m.skills));
  if (m.saves?.length) line('saves', list(m.saves));
  if (m.tools?.length) line('toolProfs', list(m.tools));
  if (m.languages?.length) line('languageProfs', list(m.languages));
  if (m.resistances?.length) line('dmgres', list(m.resistances));
  if (m.saveAdvantages?.length) line('savetxt', `{ adv_vs : ${list(m.saveAdvantages)} }`);
  if (m.vision?.length) line('vision', `[${m.vision.map((v) => `[${str(v.type)}, ${v.range}]`).join(', ')}]`);
  if (m.speed?.length) line('speed', `{ ${m.speed.map((s) => `${s.mode} : { spd : ${str(s.change)}, enc : ${str(s.change)} }`).join(', ')} }`);
  if (m.armorClass) line('extraAC', `[{ mod : ${m.armorClass.bonus}, text : ${str(m.armorClass.note)} }]`);
  return out;
}

type CustomCode = NonNullable<SubclassDesign['features'][number]['code']>;

/** Custom code as MPMB calcChanges: each hook a function with the parameters MPMB passes, plus its explanation. */
function codeLines(c: CustomCode | undefined, indent: string): string[] {
  if (!c) return [];
  const hooks = (Object.keys(CODE_HOOKS) as CodeHookName[]).filter((h) => c[h]);
  if (!hooks.length) return [];
  const body = hooks.map((h) => {
    const code = c[h]!.code.split('\n').map((l) => `${indent}\t\t\t${l}`).join('\n');
    return [`${indent}\t${h} : [`, `${indent}\t\tfunction (${CODE_HOOKS[h].join(', ')}) {`, code, `${indent}\t\t},`, `${indent}\t\t${str(c[h]!.explanation)}`, `${indent}\t]`].join('\n');
  });
  return [`${indent}calcChanges : {`, body.join(',\n'), `${indent}},`];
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

/** Renders a subclass design to an MPMB v13 add-on script (2014 rules). */
export function renderMpmbV13(input: SubclassDesign, today = new Date()): string {
  const design = SubclassDesignSchema.parse(input);
  const frame = CLASS_FRAMES[design.className];
  const src = design.source.abbreviation.toUpperCase();
  const date = today.toISOString().slice(0, 10).replace(/-/g, '/');
  const keys = featureKeys(design);

  const features = design.features
    .map((f, i) => {
      const choiceNames = (f.choices ?? []).map((c) => c.name);
      const howToChoose = choiceNames.length
        ? [`Choose ${choiceNames.slice(0, -1).join(', ')} or ${choiceNames[choiceNames.length - 1]} using the "Choose Feature" button above`]
        : [];
      const lines = [
        `\t\t${str(keys[i])} : {`,
        `\t\t\tname : ${str(f.name)},`,
        `\t\t\tsource : [[${str(src)}, 0]],`,
        `\t\t\tminlevel : ${f.level},`,
        ...(f.additional ? [`\t\t\tadditional : ${Array.isArray(f.additional) ? `[${f.additional.map(str).join(', ')}]` : str(f.additional)},`] : []),
        ...spellcastingBonusLines(f.name, f.spells, f.spellChoices, '\t\t\t'),
        ...spellChangesLines(f.spellChanges, '\t\t\t'),
        ...mechanicsLines(f.mechanics, '\t\t\t'),
        ...codeLines(f.code, '\t\t\t'),
        ...(choiceNames.length ? [`\t\t\tchoices : [${choiceNames.map(str).join(', ')}],`] : []),
        ...(f.choices ?? []).flatMap((c) => [
          `\t\t\t${str(c.name.toLowerCase())} : {`,
          `\t\t\t\tname : ${str(c.name)},`,
          ...spellcastingBonusLines(c.name, c.spells, c.spellChoices, '\t\t\t\t'),
          ...spellChangesLines(c.spellChanges, '\t\t\t\t'),
          ...mechanicsLines(c.mechanics, '\t\t\t\t'),
          ...codeLines(c.code, '\t\t\t\t'),
          ...descLines(c.description, '\t\t\t\t'),
          `\t\t\t},`,
        ]),
        `\t\t\tdescription : desc([`,
        [...f.description, ...howToChoose].map((line) => `\t\t\t\t${str(line)}`).join(',\n'),
        `\t\t\t])`,
        `\t\t}`,
      ];
      return lines.join('\n');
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
    `RequiredSheetVersion("13");`,
    ``,
    `SourceList[${str(src)}] = {`,
    `\tname : ${str(design.source.name)},`,
    `\tabbreviation : ${str(src)},`,
    `\tgroup : "Homebrew",`,
    `\tdate : ${str(date)}`,
    `};`,
    ``,
    ...(design.newSpells ?? []).flatMap((s) => newSpellLines(s, src)),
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
    features,
    `\t}`,
    `});`,
    ``,
    ...(design.pacts ?? []).flatMap((pact) => [
      `AddWarlockPactBoon(${str(pact.name)}, {`,
      `\tname : ${str(pact.name)},`,
      `\tsource : [[${str(src)}, 0]],`,
      ...mechanicsLines(pact.mechanics, '\t'),
      ...codeLines(pact.code, '\t'),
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
        ...codeLines(inv.code, '\t'),
        ...descLines(inv.description, '\t'),
        `});`,
        ``,
      ];
    }),
  ];
  return lines.join('\n');
}
