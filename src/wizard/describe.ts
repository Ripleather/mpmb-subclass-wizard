// What the sheet does by itself for a feature, in plain words, for the review screen. Written from the design, so it
// says exactly what the generated script automates; the builder reads it next to the sheet text.
import type { AttackEffect, SpellEffect, SubclassDesign } from '../design.js';
import type { Feature } from './draft.js';

export type Lang = 'nl' | 'en';
type Mech = NonNullable<Feature['mechanics']>;

const list = (xs: (string | number)[], lang: Lang) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${lang === 'nl' ? 'en' : 'and'} ${xs[xs.length - 1]}`);
const perLevelArr = (a: unknown[]) => {
  // "1 from level 3, 2 from level 9": the levels where the value changes
  const out: string[] = [];
  a.forEach((v, i) => {
    if (i === 0 ? v !== 0 && v !== '' : v !== a[i - 1]) out.push(`${v || '–'}@${i + 1}`);
  });
  return out;
};

export function describeFeature(f: Feature, lang: Lang): string[] {
  const T = (nl: string, en: string) => (lang === 'nl' ? nl : en);
  const out: string[] = [];
  const growing = (a: unknown[], unit = '') => list(perLevelArr(a).map((p) => { const [v, l] = p.split('@'); return T(`${v}${unit} vanaf level ${l}`, `${v}${unit} from level ${l}`); }), lang);
  const amount = (c: unknown): string => {
    if (typeof c === 'number') return String(c);
    if (c === 'proficiency bonus') return T('je proficiency bonus', 'your proficiency bonus');
    if (Array.isArray(c)) return growing(c);
    if (c && typeof c === 'object' && 'abilityModifier' in c) return T(`je ${(c as { abilityModifier: string }).abilityModifier} modifier`, `your ${(c as { abilityModifier: string }).abilityModifier} modifier`) + ('atLeast' in c && (c as { atLeast?: number }).atLeast !== undefined ? T(` (minstens ${(c as { atLeast: number }).atLeast})`, ` (at least ${(c as { atLeast: number }).atLeast})`) : '');
    return String(c);
  };
  const recovery = (r: string) => ({ 'short rest': T('per short rest', 'per short rest'), 'long rest': T('per long rest', 'per long rest'), dawn: T('per dag (bij dageraad)', 'per day (at dawn)'), day: T('per dag', 'per day') })[r] ?? r;

  if (f.additional) out.push(T(`Achter de naam staat: ${typeof f.additional === 'string' ? f.additional : growing(f.additional)}.`, `After the name: ${typeof f.additional === 'string' ? f.additional : growing(f.additional)}.`));
  for (const x of f.descriptionFromLevel ?? []) out.push(T(`Vanaf level ${x.level} staat er een andere tekst op de sheet.`, `From level ${x.level}, the sheet shows a different text.`));
  if (f.choicesFollow) out.push(T(`De keuze volgt vanzelf de keuze bij ${f.choicesFollow}, ook als de speler die later wijzigt.`, `The choice follows the choice of ${f.choicesFollow} by itself, also when the player changes it later.`));
  for (const s of f.spells ?? []) out.push(T(`Geeft de spell ${s.spell} (${s.frequency})${s.fromLevel ? ` vanaf level ${s.fromLevel}` : ''}.`, `Gives the spell ${s.spell} (${s.frequency})${s.fromLevel ? ` from level ${s.fromLevel}` : ''}.`));
  for (const s of f.spellChoices ?? []) out.push(T(`Laat spells kiezen: "${s.name}".`, `Lets the player choose spells: "${s.name}".`));
  for (const s of f.spellChanges ?? []) out.push(T(`Past de spell ${s.spell} aan: ${s.changes}`, `Changes the spell ${s.spell}: ${s.changes}`));
  out.push(...describeMechanics(f.mechanics, lang, amount, recovery, growing));
  out.push(...describeItems(f.items, lang));
  for (const [hook, c] of Object.entries(f.code ?? {})) {
    if (!c) continue;
    const checked = c.examples?.length ? T(`, nagerekend met ${c.examples.length} voorbeeld(en)`, `, checked with ${c.examples.length} example(s)`) : T(', niet nagerekend', ', not checked');
    out.push(T(`Eigen code (${hook}): ${c.explanation}${checked}.`, `Own code (${hook}): ${c.explanation}${checked}.`));
  }
  for (const c of f.creatures ?? []) out.push(T(`Brengt het wezen ${c.name} mee${c.addPage === false ? ' (in de keuzelijst van de companion-pagina)' : ', op een eigen companion-pagina'}.`, `Brings the creature ${c.name}${c.addPage === false ? ' (in the companion page list)' : ', on its own companion page'}.`));
  if (f.wildShapePage) out.push(T('Vult de kopregel van de Wild Shape-pagina.', 'Fills the header of the Wild Shape page.'));
  if (f.choices?.length) {
    out.push(T(`De speler kiest één van: ${list(f.choices.map((c) => c.name), lang)}.`, `The player chooses one of: ${list(f.choices.map((c) => c.name), lang)}.`));
    for (const c of f.choices) for (const l of describeFeature({ ...c, level: f.level } as Feature, lang)) out.push(`${c.name}: ${l}`);
  }
  if (f.extraChoices) {
    const x = f.extraChoices;
    const count = x.count === undefined ? '' : Array.isArray(x.count) ? ` (${growing(x.count)})` : ` (${x.count})`;
    out.push(T(`De speler kiest meerdere ${x.name}-opties${count}: ${list(x.options.map((o) => o.name), lang)}.`, `The player chooses several ${x.name} options${count}: ${list(x.options.map((o) => o.name), lang)}.`));
    for (const a of x.automatic ?? []) out.push(T(`${a.option} komt vanzelf${a.level ? ` vanaf level ${a.level}` : ''}.`, `${a.option} comes by itself${a.level ? ` from level ${a.level}` : ''}.`));
    for (const o of x.options) for (const l of describeFeature({ ...o, level: o.level ?? f.level } as Feature, lang)) out.push(`${o.name}: ${l}`);
  }
  return out;
}

function describeMechanics(m: Mech | undefined, lang: Lang, amount: (c: unknown) => string, recovery: (r: string) => string, growing: (a: unknown[], unit?: string) => string): string[] {
  if (!m) return [];
  const T = (nl: string, en: string) => (lang === 'nl' ? nl : en);
  const out: string[] = [];
  if (m.action) out.push(T(`Staat bij de ${m.action === 'action' ? 'acties' : m.action === 'bonus action' ? 'bonus actions' : 'reacties'} op pagina 1.`, `Listed under ${m.action === 'action' ? 'actions' : m.action === 'bonus action' ? 'bonus actions' : 'reactions'} on page 1.`));
  if (m.uses) out.push(T(`Gebruik: ${amount(m.uses.count)} ${recovery(m.uses.recovery)}${m.uses.alsoWith ? `, ook met ${typeof m.uses.alsoWith === 'string' ? m.uses.alsoWith : growing(m.uses.alsoWith)}` : ''} (Limited Features).`, `Uses: ${amount(m.uses.count)} ${recovery(m.uses.recovery)}${m.uses.alsoWith ? `, also with ${typeof m.uses.alsoWith === 'string' ? m.uses.alsoWith : growing(m.uses.alsoWith)}` : ''} (Limited Features).`));
  for (const u of m.extraUses ?? []) out.push(T(`Extra regel in Limited Features: ${u.name}, ${amount(u.count)} ${recovery(u.recovery)}.`, `Extra line in Limited Features: ${u.name}, ${amount(u.count)} ${recovery(u.recovery)}.`));
  const profs: string[] = [
    ...(m.armor ?? []),
    ...(m.weapons?.simple ? [T('simple weapons', 'simple weapons')] : []),
    ...(m.weapons?.martial ? [T('martial weapons', 'martial weapons')] : []),
    ...(m.weapons?.other ?? []),
    ...(m.skills ?? []),
    ...(m.saves ?? []).map((s) => `${s} saves`),
    ...(m.tools ?? []),
  ];
  if (profs.length) out.push(T(`Proficiency met ${profs.join(', ')}.`, `Proficiency with ${profs.join(', ')}.`));
  if (m.expertise?.length) out.push(T(`Expertise met ${m.expertise.join(', ')}.`, `Expertise with ${m.expertise.join(', ')}.`));
  if (m.skillsText) out.push(T(`Bij de skills: ${m.skillsText}`, `With the skills: ${m.skillsText}`));
  if (m.languages?.length) out.push(T(`Talen: ${m.languages.join(', ')}.`, `Languages: ${m.languages.join(', ')}.`));
  if (m.resistances?.length) out.push(T(`Resistance tegen ${m.resistances.join(', ')}.`, `Resistance to ${m.resistances.join(', ')}.`));
  if (m.immunities?.length) out.push(T(`Immuun voor ${m.immunities.join(', ')}.`, `Immune to ${m.immunities.join(', ')}.`));
  if (m.saveAdvantages?.length) out.push(T(`Advantage op saves tegen ${m.saveAdvantages.join(', ')}.`, `Advantage on saves against ${m.saveAdvantages.join(', ')}.`));
  for (const n of m.saveNotes ?? []) out.push(T(`Bij de saving throws: ${n}`, `With the saving throws: ${n}`));
  for (const a of m.advantages ?? []) out.push(T(`${a.advantage ? 'Advantage' : 'Disadvantage'} op ${a.on}.`, `${a.advantage ? 'Advantage' : 'Disadvantage'} on ${a.on}.`));
  for (const x of m.modifiers ?? []) out.push(T(`${typeof x.add === 'number' && x.add >= 0 ? '+' : ''}${x.add} op ${x.to} (${x.note}).`, `${typeof x.add === 'number' && x.add >= 0 ? '+' : ''}${x.add} to ${x.to} (${x.note}).`));
  for (const v of m.vision ?? []) out.push(T(`${v.type}${v.range ? ` ${v.range} ft` : ''}.`, `${v.type}${v.range ? ` ${v.range} ft` : ''}.`));
  for (const s of m.speed ?? []) out.push(T(`${s.mode} speed: ${s.change === 'walk' ? 'gelijk aan walking speed' : `${s.change} ft`}.`, `${s.mode} speed: ${s.change === 'walk' ? 'equal to walking speed' : `${s.change} ft`}.`));
  if (m.armorClass) out.push(T(`AC ${m.armorClass.bonus >= 0 ? '+' : ''}${m.armorClass.bonus} (${m.armorClass.note}).`, `AC ${m.armorClass.bonus >= 0 ? '+' : ''}${m.armorClass.bonus} (${m.armorClass.note}).`));
  if (m.carryingCapacity) out.push(T(`Draagvermogen ×${m.carryingCapacity}.`, `Carrying capacity ×${m.carryingCapacity}.`));
  if (m.extraHp) out.push(T(`Extra hit points: ${[m.extraHp.flat ? `${m.extraHp.flat}` : '', m.extraHp.perClassLevel ? `${m.extraHp.perClassLevel} per class level` : ''].filter(Boolean).join(' + ')}.`, `Extra hit points: ${[m.extraHp.flat ? `${m.extraHp.flat}` : '', m.extraHp.perClassLevel ? `${m.extraHp.perClassLevel} per class level` : ''].filter(Boolean).join(' + ')}.`));
  if (m.abilityScores) {
    const a = m.abilityScores;
    const six = (n: (number | string)[], plus = false) => ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'].map((k, i) => (n[i] ? `${k} ${plus && typeof n[i] === 'number' && (n[i] as number) > 0 ? '+' : ''}${n[i]}` : '')).filter(Boolean).join(', ');
    if (a.increase) out.push(T(`Ability scores omhoog: ${six(a.increase, true)}${a.increaseUpTo ? ` (tot ${six(a.increaseUpTo)})` : ''}.`, `Ability scores up: ${six(a.increase, true)}${a.increaseUpTo ? ` (up to ${six(a.increaseUpTo)})` : ''}.`));
    if (a.setTo) out.push(T(`Ability scores worden: ${six(a.setTo)}.`, `Ability scores become: ${six(a.setTo)}.`));
    if (a.maximum) out.push(T(`Maximum van ability scores: ${six(a.maximum)}.`, `Ability score maximums: ${six(a.maximum)}.`));
    if (a.text) out.push(T(`Bij de ability scores: ${a.text}`, `With the ability scores: ${a.text}`));
  }
  for (const a of m.attackEffects ?? []) out.push(describeAttackEffect(a, lang, amount, growing));
  for (const s of m.spellEffects ?? []) out.push(describeSpellEffect(s, lang, amount));
  for (const x of m.extraClassChoices ?? []) out.push(T(`${x.count} extra keuze(s) bij ${x.feature} (${x.className}${x.subclass ? `, ${x.subclass}` : ''}).`, `${x.count} extra pick(s) of ${x.feature} (${x.className}${x.subclass ? `, ${x.subclass}` : ''}).`));
  for (const n of m.notes ?? []) out.push(T(`Notitie "${n.name}" ${n.onThirdPage ? 'op pagina 3' : 'op een notes-pagina'}${n.fromLevel ? `, vanaf level ${n.fromLevel}` : ''}.`, `Note "${n.name}" ${n.onThirdPage ? 'on page 3' : 'on a notes page'}${n.fromLevel ? `, from level ${n.fromLevel}` : ''}.`));
  return out;
}

function describeAttackEffect(a: AttackEffect, lang: Lang, amount: (c: unknown) => string, growing: (a: unknown[], unit?: string) => string): string {
  const T = (nl: string, en: string) => (lang === 'nl' ? nl : en);
  const kinds: Record<AttackEffect['attacks'], [string, string]> = {
    weapons: ['wapens', 'weapons'], 'melee weapons': ['melee-wapens', 'melee weapons'], 'ranged weapons': ['ranged wapens', 'ranged weapons'], 'thrown weapons': ['werpwapens', 'thrown weapons'],
    'unarmed strike': ['unarmed strikes', 'unarmed strikes'], 'natural weapons': ['natural weapons', 'natural weapons'], spells: ['spells', 'spells'], cantrips: ['cantrips', 'cantrips'],
    'weapons and cantrips': ['wapens en cantrips', 'weapons and cantrips'], 'all attacks': ['alle aanvallen', 'all attacks'],
  };
  const which: string[] = [T(kinds[a.attacks][0], kinds[a.attacks][1])];
  if (a.weapons) which.push(`(${a.weapons.join(', ')})`);
  if (a.nameContains) which.push(T(`met "${a.nameContains.join('" of "')}" in de naam`, `with "${a.nameContains.join('" or "')}" in the name`));
  if (a.classSpellsOnly) which.push(T('van de eigen class', 'of the own class'));
  if (a.schools) which.push(T(`uit ${a.schools.join('/')}`, `of ${a.schools.join('/')}`));
  if (a.damageTypes) which.push(T(`met ${a.damageTypes.join('/')} damage`, `dealing ${a.damageTypes.join('/')} damage`));
  if (a.magicWeaponsOnly) which.push(T('die magisch zijn', 'that are magical'));
  if (a.notTwoHanded) which.push(T('behalve two-handed', 'except two-handed'));
  if (a.offHand) which.push(a.offHand === 'only' ? T('met de off-hand', 'with the off hand') : T('behalve off-hand', 'except off-hand'));
  if (a.notSaveAttacks) which.push(T('met een attack roll', 'with an attack roll'));
  const what: string[] = [];
  if (a.toHit !== undefined) what.push(T(`${amount(a.toHit)} op to hit`, `${amount(a.toHit)} to hit`));
  if (a.damage !== undefined) what.push(T(`${amount(a.damage)} op damage`, `${amount(a.damage)} to damage`));
  if (a.critRange) what.push(T(`critical hit vanaf ${a.critRange}`, `a critical hit from ${a.critRange}`));
  if (a.damageDie) what.push(T(`damage die ${typeof a.damageDie === 'string' ? a.damageDie : growing(a.damageDie)}`, `damage die ${typeof a.damageDie === 'string' ? a.damageDie : growing(a.damageDie)}`));
  if (a.damageType) what.push(T(`damage type ${a.damageType}`, `damage type ${a.damageType}`));
  if (a.range) what.push(T(`range ${a.range}`, `range ${a.range}`));
  if (a.ability) what.push(T(`${a.ability.use}${a.ability.onlyIfHigher ? ' als die hoger is' : ''}`, `${a.ability.use}${a.ability.onlyIfHigher ? ' if higher' : ''}`));
  if (a.countsAsMagical) what.push(T('telt als magisch', 'counts as magical'));
  if (a.abilityModToDamage) what.push(T('ability modifier op damage', 'ability modifier to damage'));
  if (a.saveHalfDamage) what.push(T('halve damage bij een geslaagde save', 'half damage on a successful save'));
  if (a.note) what.push(T(`notitie "${typeof a.note === 'string' ? a.note : a.note.find((n) => n) ?? ''}"${typeof a.note === 'string' ? '' : ' (per level)'}`, `note "${typeof a.note === 'string' ? a.note : a.note.find((n) => n) ?? ''}"${typeof a.note === 'string' ? '' : ' (per level)'}`));
  return T(`Aanvallen (${which.join(' ')}): ${what.join(', ')}.`, `Attacks (${which.join(' ')}): ${what.join(', ')}.`);
}

function describeSpellEffect(e: SpellEffect, lang: Lang, amount: (c: unknown) => string): string {
  const T = (nl: string, en: string) => (lang === 'nl' ? nl : en);
  const which: string[] = [e.spells === 'all spells' ? T('alle spells', 'all spells') : e.spells === 'cantrips' ? 'cantrips' : T('spells vanaf level 1', 'spells of 1st level and higher')];
  if (e.classSpellsOnly) which.push(T('van de eigen class', 'of the own class'));
  if (e.schools) which.push(T(`uit ${e.schools.join('/')}`, `of ${e.schools.join('/')}`));
  if (e.named) which.push(`(${e.named.join(', ')})`);
  const what: string[] = [];
  if (e.damage) what.push(T(`${e.damage.add !== undefined ? `${amount(e.damage.add)} op ${e.damage.oneRollOnly ? 'één damage roll' : 'de damage'}` : ''}${e.damage.maximize ? `${e.damage.add !== undefined ? ', ' : ''}maximale damage-dobbelstenen` : ''}${e.damage.types ? ` (${e.damage.types.join('/')})` : ''}`, `${e.damage.add !== undefined ? `${amount(e.damage.add)} to ${e.damage.oneRollOnly ? 'one damage roll' : 'the damage'}` : ''}${e.damage.maximize ? `${e.damage.add !== undefined ? ', ' : ''}maximized damage dice` : ''}${e.damage.types ? ` (${e.damage.types.join('/')})` : ''}`));
  if (e.healing) what.push(T(`${e.healing.add !== undefined ? `${amount(e.healing.add)} op de healing` : ''}${e.healing.maximize ? `${e.healing.add !== undefined ? ', ' : ''}maximale healing-dobbelstenen` : ''}`, `${e.healing.add !== undefined ? `${amount(e.healing.add)} to the healing` : ''}${e.healing.maximize ? `${e.healing.add !== undefined ? ', ' : ''}maximized healing dice` : ''}`));
  if (e.castingTime) what.push(T(`casting time ${e.castingTime.to}${e.castingTime.from ? ` (in plaats van ${e.castingTime.from})` : ''}`, `casting time ${e.castingTime.to}${e.castingTime.from ? ` (for ${e.castingTime.from})` : ''}`));
  if (e.range) what.push(`range ${e.range}`);
  if (e.note) what.push(T(`notitie "${e.note}"`, `note "${e.note}"`));
  return T(`Spells (${which.join(' ')}): ${what.join(', ')}.`, `Spells (${which.join(' ')}): ${what.join(', ')}.`);
}

function describeItems(i: Feature['items'], lang: Lang): string[] {
  if (!i) return [];
  const T = (nl: string, en: string) => (lang === 'nl' ? nl : en);
  const out: string[] = [];
  if (i.weapons?.length) out.push(T(`Eigen aanvallen: ${i.weapons.map((w) => w.name).join(', ')}.`, `Own attacks: ${i.weapons.map((w) => w.name).join(', ')}.`));
  if (i.armor?.length) out.push(T(`Eigen armor: ${i.armor.map((a) => a.name).join(', ')}.`, `Own armor: ${i.armor.map((a) => a.name).join(', ')}.`));
  if (i.ammo?.length) out.push(T(`Eigen ammunitie: ${i.ammo.map((a) => a.name).join(', ')}.`, `Own ammunition: ${i.ammo.map((a) => a.name).join(', ')}.`));
  if (i.addWeapons?.length) out.push(T(`Zet in een aanvalsregel: ${i.addWeapons.join(', ')}.`, `Puts in an attack line: ${i.addWeapons.join(', ')}.`));
  if (i.addArmor) out.push(T(`Trekt ${i.addArmor} aan als dat een hogere AC geeft.`, `Wears ${i.addArmor} when that gives a higher AC.`));
  if (i.shield) out.push(T(`Shield: ${i.shield.name} (+${i.shield.ac}).`, `Shield: ${i.shield.name} (+${i.shield.ac}).`));
  if (i.addAmmo?.length) out.push(T(`Ammunitie: ${i.addAmmo.map((a) => `${a.amount} ${a.name}`).join(', ')}.`, `Ammunition: ${i.addAmmo.map((a) => `${a.amount} ${a.name}`).join(', ')}.`));
  if (i.magicItems?.length) out.push(T(`Magic items: ${i.magicItems.map((m) => m.name).join(', ')}.`, `Magic items: ${i.magicItems.map((m) => m.name).join(', ')}.`));
  if (i.feats?.length) out.push(T(`Feats: ${i.feats.map((x) => `${x.name}${x.choice ? ` (${x.choice})` : ''}`).join(', ')}.`, `Feats: ${i.feats.map((x) => `${x.name}${x.choice ? ` (${x.choice})` : ''}`).join(', ')}.`));
  return out;
}

/** The subclass parts a conversion added or changed, in plain words. */
export function describeParts(d: SubclassDesign, keys: string[], lang: Lang): string[] {
  const T = (nl: string, en: string) => (lang === 'nl' ? nl : en);
  const out: string[] = [];
  for (const k of keys) {
    if (k === 'expandedSpells' && d.expandedSpells) out.push(T(`Uitgebreide spell list: ${d.expandedSpells.join(', ')}.`, `Expanded spell list: ${d.expandedSpells.join(', ')}.`));
    if (k === 'spellcasting' && d.spellcasting) out.push(T(`Spellcasting met ${d.spellcasting.ability}.`, `Spellcasting with ${d.spellcasting.ability}.`));
    if (k === 'pacts' && d.pacts?.length) out.push(T(`Pacts: ${d.pacts.map((p) => p.name).join(', ')}.`, `Pacts: ${d.pacts.map((p) => p.name).join(', ')}.`));
    if (k === 'invocations' && d.invocations?.length) out.push(T(`Invocations: ${d.invocations.map((p) => p.name).join(', ')}.`, `Invocations: ${d.invocations.map((p) => p.name).join(', ')}.`));
    if (k === 'newSpells' && d.newSpells?.length) out.push(T(`Nieuwe spells: ${d.newSpells.map((p) => p.name).join(', ')}.`, `New spells: ${d.newSpells.map((p) => p.name).join(', ')}.`));
    if (k === 'companionTemplates' && d.companionTemplates?.length) out.push(T(`Companion-regels: ${d.companionTemplates.map((p) => p.name).join(', ')}.`, `Companion rules: ${d.companionTemplates.map((p) => p.name).join(', ')}.`));
  }
  return out;
}

/** What the sheet does with one subclass part, in plain words. */
export function describePart(kind: string, value: unknown, lang: Lang): string[] {
  const T = (nl: string, en: string) => (lang === 'nl' ? nl : en);
  if (value === undefined || value === null) return [];
  if (kind === 'expandedSpells') return [T(`Voegt toe aan de spell list: ${(value as string[]).join(', ')}.`, `Adds to the spell list: ${(value as string[]).join(', ')}.`)];
  if (kind === 'spellcasting') {
    const s = value as NonNullable<SubclassDesign['spellcasting']>;
    return [T(`Maakt de class een spellcaster met ${s.ability}.`, `Makes the class a spellcaster with ${s.ability}.`), T(`Spell slots: ${s.slots.kind}.`, `Spell slots: ${s.slots.kind}.`)];
  }
  if (kind === 'pacts' || kind === 'invocations') return describeFeature({ ...(value as object), level: 1 } as Feature, lang);
  if (kind === 'newSpells') {
    const s = value as NonNullable<SubclassDesign['newSpells']>[number];
    return [T(`Nieuwe spell ${s.name}: level ${s.level}, ${s.school}, ${s.time}, ${s.range}, ${s.duration}.`, `New spell ${s.name}: level ${s.level}, ${s.school}, ${s.time}, ${s.range}, ${s.duration}.`), T(`Op de spell sheet: ${s.description}`, `On the spell sheet: ${s.description}`)];
  }
  if (kind === 'companionTemplates') {
    const c = value as NonNullable<SubclassDesign['companionTemplates']>[number];
    return [T(`Companion-regels "${c.name}" in het Companion Options-menu.`, `Companion rules "${c.name}" in the Companion Options menu.`)];
  }
  return [];
}
