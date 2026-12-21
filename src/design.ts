import { z } from 'zod';
import { CLASS_FRAMES, CLASS_KEYS, classFrame, featureLevelAllowed } from './classes.js';

const ABILITY = z.enum(['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha']);
export const SKILLS = ['Acrobatics', 'Animal Handling', 'Arcana', 'Athletics', 'Deception', 'History', 'Insight', 'Intimidation', 'Investigation', 'Medicine', 'Nature', 'Perception', 'Performance', 'Persuasion', 'Religion', 'Sleight of Hand', 'Stealth', 'Survival'] as const;
export const DAMAGE_TYPES = ['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder'] as const;
const ABILITY_NAMES = { Str: 'Strength', Dex: 'Dexterity', Con: 'Constitution', Int: 'Intelligence', Wis: 'Wisdom', Cha: 'Charisma' } as const;
export { ABILITY_NAMES };

const RECOVERY = z.enum(['short rest', 'long rest', 'dawn', 'day']);
/** A count of uses: a number, one number per class level (20 entries), the proficiency bonus, or an ability modifier (min 1). */
const UsesCount = z.union([
  z.number().int().min(1).max(20),
  z.array(z.number().int().min(0).max(20)).length(20),
  z.literal('proficiency bonus'),
  z.object({ abilityModifier: ABILITY }),
]);
/** Another way to use it, shown with the recovery, e.g. "SS 2+" (a spell slot of 2nd level or higher) or "5 SP". */
const AltResource = z.union([z.string().trim().min(1), z.array(z.string()).length(20)]);

/** A modifier for the character in MPMB's notation: numbers, + - * / ( ), Str..Cha, Prof, min(a|b), max(a|b). */
const CHAR_MOD_TOKEN = /^(\d+|Str|Dex|Con|Int|Wis|Cha|Prof|min|max)$/;
export const CharModExpr = z
  .string()
  .trim()
  .min(1)
  .refine((s) => /^[A-Za-z0-9+\-*/()| ]+$/.test(s) && (s.match(/[A-Za-z]+|\d+/g) ?? []).every((t) => CHAR_MOD_TOKEN.test(t)), 'a modifier uses numbers, + - * / ( ), Str..Cha, Prof, min(a|b) or max(a|b)');

/** Where a modifier for the character goes (MPMB addMod). For AC use armorClass; for attacks and spells, custom code. */
export const CHAR_MOD_TARGETS = ['initiative', 'all skills', 'all saves', 'passive Perception', 'Str save', 'Dex save', 'Con save', 'Int save', 'Wis save', 'Cha save', 'Str save DC', 'Dex save DC', 'Con save DC', 'Int save DC', 'Wis save DC', 'Cha save DC', ...SKILLS] as const;

/** Six numbers, for Str, Dex, Con, Int, Wis and Cha. */
const SixNumbers = z.tuple([z.number().int(), z.number().int(), z.number().int(), z.number().int(), z.number().int(), z.number().int()]);
/** Six maximums: a number (0 for no change) or a change of the current maximum like "+2". */
const Maximum = z.union([z.number().int().min(0).max(30), z.string().regex(/^[+-]\d+$/, 'a number or a change like "+2"')]);
const SixMaximums = z.tuple([Maximum, Maximum, Maximum, Maximum, Maximum, Maximum]);

/** A weapon or attack the feature adds to the sheet's attack options (MPMB WeaponsList). */
export const WeaponSchema = z.object({
  name: z.string().trim().min(1),
  /** Other names the sheet recognizes it by when typed in an attack line. */
  otherNames: z.array(z.string().trim().min(1)).optional(),
  /** The proficiency it falls under: Simple, Martial, Natural (always proficient), Cantrip, Spell, Improvised, or a weapon type such as "Longsword". */
  type: z.string().trim().min(1),
  ability: z.enum(['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha', 'none']),
  damage: z.object({ dice: z.number().int().min(0).max(40), die: z.number().int().min(0).max(100), type: z.string().trim().min(1) }),
  /** E.g. "Melee", "Melee, 20/60 ft", "120 ft". */
  range: z.string().trim().min(1),
  description: z.string().trim().default(''),
  /** The list it is sorted under in the attack drop-down. */
  list: z.enum(['melee', 'ranged', 'spell', 'improvised', 'natural']).optional(),
  weight: z.number().min(0).max(1000).optional(),
  abilityToDamage: z.boolean().default(true),
  /** Extra to hit and damage, in MPMB's modifier notation. */
  toHit: z.union([z.number().int().min(-20).max(20), CharModExpr]).optional(),
  damageBonus: z.union([z.number().int().min(-20).max(20), CharModExpr]).optional(),
  /** A save instead of an attack roll: the to hit column shows the DC. */
  saveDC: z.boolean().optional(),
  /** Uses the character's best spellcasting ability, or the spell attack of this subclass's class. */
  spellcastingAbility: z.boolean().optional(),
  classSpellAttack: z.boolean().optional(),
  monkWeapon: z.boolean().optional(),
  magic: z.boolean().optional(),
  /** Not a weapon for features that work on weapons (e.g. an unarmed strike-like ability). */
  notAWeapon: z.boolean().optional(),
  /** Always proficient (true), or never (false); otherwise by type. */
  alwaysProficient: z.boolean().optional(),
  /** The ammunition it uses, e.g. "arrow". */
  ammo: z.string().trim().min(1).optional(),
  /** Also gets what features do for this existing weapon, e.g. "longsword". */
  baseWeapon: z.string().trim().min(1).optional(),
  /** Put it in a free attack line when the feature is gained (the default). */
  selectNow: z.boolean().default(true),
});

/** Armor the feature adds, e.g. an unarmored defense (MPMB ArmourList). */
export const ArmorSchema = z.object({
  name: z.string().trim().min(1),
  /** A number, or a number plus ability modifiers, e.g. "13" or "10+Con". The Dex modifier is added by type. */
  ac: z.union([z.number().int().min(0).max(30), z.string().trim().regex(/^\d+(\+(Str|Con|Int|Wis|Cha))*$/, 'like "10+Con"')]),
  /** light, medium or heavy armor, or none for unarmored. */
  type: z.enum(['light', 'medium', 'heavy', 'none']),
  /** The maximum Dex modifier added, or -10 to add none. */
  maxDex: z.number().int().min(-10).max(10).optional(),
  stealthDisadvantage: z.boolean().optional(),
  strengthRequired: z.number().int().min(0).max(30).optional(),
  weight: z.number().min(0).max(1000).optional(),
  magic: z.boolean().optional(),
  /** Its AC also counts in wild shape. */
  affectsWildShape: z.boolean().optional(),
  /** Wear it when the feature is gained, if it gives a higher AC (the default). */
  selectNow: z.boolean().default(true),
});

/** Ammunition the feature adds (MPMB AmmoList). */
export const AmmoSchema = z.object({
  name: z.string().trim().min(1),
  icon: z.enum(['Arrows', 'Axes', 'Bullets', 'Daggers', 'Flasks', 'Hammers', 'Javelins', 'Needles', 'Spears', 'Vials']),
  weight: z.number().min(0).max(100).optional(),
  magic: z.boolean().optional(),
  otherNames: z.array(z.string().trim().min(1)).optional(),
});

/** Items and feats a feature puts on the sheet: its own weapons, armor and ammunition, and things the sheet already knows by name. */
export const ItemsSchema = z
  .object({
    weapons: z.array(WeaponSchema).optional(),
    armor: z.array(ArmorSchema).optional(),
    ammo: z.array(AmmoSchema).optional(),
    /** Attacks the sheet knows, by name, put in a free attack line. */
    addWeapons: z.array(z.string().trim().min(1)).optional(),
    /** Armor the sheet knows, by name, worn if it gives a higher AC. */
    addArmor: z.string().trim().min(1).optional(),
    /** A shield, with its AC bonus and weight. */
    shield: z.object({ name: z.string().trim().min(1), ac: z.number().int().min(0).max(10), weight: z.number().min(0).max(100) }).optional(),
    /** Ammunition the sheet knows (or this feature adds), with an amount. */
    addAmmo: z.array(z.object({ name: z.string().trim().min(1), amount: z.number().int().min(1).max(999) })).optional(),
    /** Magic items the sheet knows, by name; overflow puts it on the overflow page. */
    magicItems: z.array(z.object({ name: z.string().trim().min(1), overflow: z.boolean().optional() })).optional(),
    /** Feats the sheet knows, by name, with a choice where the feat has them (e.g. Magic Initiate: "wizard"). */
    feats: z.array(z.object({ name: z.string().trim().min(1), choice: z.string().trim().min(1).optional() })).optional(),
  })
  .optional();
export type Items = z.infer<typeof ItemsSchema>;

/** A text that is the same at every class level, or one text per class level (20 entries). */
const PerLevelText = z.union([z.string().trim().min(1), z.array(z.string()).length(20)]);

/** A number that is the same at every class level, or one number per class level (20 entries, 0 before the feature counts). */
const PerLevel = (max: number) => z.union([z.number().int().min(0).max(max), z.array(z.number().int().min(0).max(max)).length(20)]);

/** Which attacks an attack effect changes: the kind of attack, narrowed down by each further condition that is given. */
export const ATTACK_KINDS = ['weapons', 'melee weapons', 'ranged weapons', 'thrown weapons', 'unarmed strike', 'natural weapons', 'spells', 'cantrips', 'weapons and cantrips', 'all attacks'] as const;
const SPELL_KINDS = new Set<string>(['spells', 'cantrips', 'weapons and cantrips', 'all attacks']);
const WEAPON_KINDS = new Set<string>(['weapons', 'melee weapons', 'ranged weapons', 'thrown weapons', 'unarmed strike', 'natural weapons', 'weapons and cantrips', 'all attacks']);

/** An amount added to attack or damage rolls: fixed, one per class level (20 entries), the proficiency bonus or an ability modifier. */
const AttackAmount = z.union([
  z.number().int().min(-10).max(20),
  z.array(z.number().int().min(-10).max(20)).length(20),
  z.literal('proficiency bonus'),
  z.object({ abilityModifier: z.enum(['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha']), atLeast: z.number().int().min(0).max(5).optional() }),
]);

/**
 * A change to attacks in the sheet's attack section, as official subclasses do with their own code (MPMB
 * calcChanges.atkAdd and atkCalc), e.g. Divine Strike, Improved Critical, Radiant Soul or Hex Warrior.
 * The generator writes the code; the conditions and effects are what the feature says.
 */
export const AttackEffectSchema = z
  .object({
    attacks: z.enum(ATTACK_KINDS),
    /** Only these weapons, by the sheet's name of the (base) weapon, e.g. "longsword". */
    weapons: z.array(z.string().trim().min(1)).min(1).optional(),
    /** Only attacks whose name contains one of these words, e.g. "Sacred Weapon": the player switches the effect on by naming the attack. */
    nameContains: z.array(z.string().trim().min(1)).min(1).optional(),
    /** Only spells of this class's spell list (as the sheet records them for the attack). */
    classSpellsOnly: z.boolean().optional(),
    /** Only spells of these schools. */
    schools: z.array(z.enum(['Abjur', 'Conj', 'Div', 'Ench', 'Evoc', 'Illus', 'Necro', 'Trans'])).min(1).optional(),
    /** Only attacks that deal one of these damage types. */
    damageTypes: z.array(z.enum(['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder'])).min(1).optional(),
    /** Only magic weapons. */
    magicWeaponsOnly: z.boolean().optional(),
    /** Not for two-handed weapons. */
    notTwoHanded: z.boolean().optional(),
    /** Only off-hand attacks, or none. */
    offHand: z.enum(['only', 'not']).optional(),
    /** Not for attacks that use a saving throw instead of an attack roll. */
    notSaveAttacks: z.boolean().optional(),

    /** A note in the attack's description, e.g. "Once per turn +1d8 radiant damage"; one per class level if it grows. */
    note: PerLevelText.optional(),
    /** Added to attack rolls. */
    toHit: AttackAmount.optional(),
    /** Added to damage rolls. */
    damage: AttackAmount.optional(),
    /** Critical hits from this roll on, e.g. 19 for "19-20". */
    critRange: z.number().int().min(15).max(19).optional(),
    /** The damage die becomes this, e.g. "1d10"; one per class level if it grows. */
    damageDie: PerLevelText.optional(),
    /** The damage type becomes this. */
    damageType: z.string().trim().min(1).optional(),
    /** The range becomes this, e.g. "Melee (15 ft reach)". */
    range: z.string().trim().min(1).optional(),
    /** The attack uses this ability, or only when that ability's modifier is higher than the one it uses. */
    ability: z.object({ use: z.enum(['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha']), onlyIfHigher: z.boolean() }).optional(),
    /** The attack counts as magical (for overcoming resistance and immunity). */
    countsAsMagical: z.boolean().optional(),
    /** The ability modifier is added to the damage, also for off-hand attacks. */
    abilityModToDamage: z.boolean().optional(),
    /** A creature that succeeds on its save still takes half damage (for spells and cantrips). */
    saveHalfDamage: z.boolean().optional(),
    /** What the sheet shows in its list of things that change attacks; written from the effect when left out. */
    explanation: z.string().trim().min(1).optional(),
  })
  .superRefine((a, ctx) => {
    const effects = ['note', 'toHit', 'damage', 'critRange', 'damageDie', 'damageType', 'range', 'ability', 'countsAsMagical', 'abilityModToDamage', 'saveHalfDamage'] as const;
    if (!effects.some((k) => a[k] !== undefined && a[k] !== false)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'an attack effect changes something' });
    const onlyFor = (keys: (keyof typeof a)[], kinds: Set<string>, what: string) => {
      for (const k of keys) if (a[k] !== undefined && a[k] !== false && !kinds.has(a.attacks)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [k], message: `${k} only applies to ${what}, and these are ${a.attacks}` });
    };
    onlyFor(['classSpellsOnly', 'schools', 'saveHalfDamage'], SPELL_KINDS, 'spells');
    onlyFor(['weapons', 'magicWeaponsOnly', 'notTwoHanded', 'countsAsMagical', 'critRange'], WEAPON_KINDS, 'weapons');
  });
export type AttackEffect = z.infer<typeof AttackEffectSchema>;

/** An amount added to a spell's damage or healing: a fixed number, dice such as "1d8", or an ability modifier (only when positive). */
const SpellAmount = z.union([
  z.number().int().min(1).max(20),
  z.string().trim().regex(/^\d*d\d+$/i, 'dice such as "1d8"'),
  z.object({ abilityModifier: z.enum(['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha']), atLeast: z.number().int().min(1).max(5).optional() }),
]);

/**
 * A change to spells as the sheet lists them on the spell sheet, as official subclasses do with their own code
 * (MPMB calcChanges.spellAdd), e.g. Elemental Affinity, Potent Spellcasting or Supreme Healing. For one named spell
 * that always changes the same way, spellChanges is the simpler choice.
 */
export const SpellEffectSchema = z
  .object({
    spells: z.enum(['all spells', 'cantrips', 'spells of 1st level and higher']),
    /** Only spells this class casts (its own list of spells on the sheet). */
    classSpellsOnly: z.boolean().optional(),
    /** Only spells of these schools. */
    schools: z.array(z.enum(['Abjur', 'Conj', 'Div', 'Ench', 'Evoc', 'Illus', 'Necro', 'Trans'])).min(1).optional(),
    /** Only these spells, by the sheet's name (lowercase), e.g. "misty step". */
    named: z.array(z.string().trim().min(1)).min(1).optional(),

    /** Added to the spell's damage. */
    damage: z
      .object({
        add: SpellAmount.optional(),
        /** Only damage of these types; any type when left out. */
        types: z.array(z.enum(['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder'])).min(1).optional(),
        /** To one damage roll of the spell, as most features say ("to one damage roll of the spell"). */
        oneRollOnly: z.boolean().optional(),
        /** Only when the damage is rolled with dice. */
        diceRollsOnly: z.boolean().optional(),
        /** The dice deal their maximum. */
        maximize: z.boolean().optional(),
      })
      .refine((d) => d.add !== undefined || d.maximize, 'damage adds something or maximizes the dice')
      .optional(),
    /** Added to the hit points the spell restores. */
    healing: z
      .object({ add: SpellAmount.optional(), oneRollOnly: z.boolean().optional(), diceRollsOnly: z.boolean().optional(), maximize: z.boolean().optional() })
      .refine((d) => d.add !== undefined || d.maximize, 'healing adds something or maximizes the dice')
      .optional(),
    /** The casting time becomes this, e.g. "1 bns"; when from is given, only spells with that casting time, e.g. "1 a". */
    castingTime: z.object({ from: z.string().trim().min(1).optional(), to: z.string().trim().min(1) }).optional(),
    /** The range becomes this, e.g. "60 ft". */
    range: z.string().trim().min(1).optional(),
    /** A note added to the spell's description, e.g. "+30 temp HP". */
    note: z.string().trim().min(1).optional(),
    /** What the sheet shows in its list of things that change spells; written from the effect when left out. */
    explanation: z.string().trim().min(1).optional(),
  })
  .superRefine((e, ctx) => {
    if (!e.damage && !e.healing && !e.castingTime && !e.range && !e.note) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'a spell effect changes something' });
  });
export type SpellEffect = z.infer<typeof SpellEffectSchema>;

/** The everyday mechanics a feature, pact or invocation puts on the sheet. */
export const MechanicsSchema = z
  .object({
    /** What it takes to use, as listed in the sheet's action sections. */
    action: z.enum(['action', 'bonus action', 'reaction']).optional(),
    /** Limited uses, listed under Limited Features. */
    uses: z
      .object({
        count: UsesCount,
        recovery: RECOVERY,
        alsoWith: AltResource.optional(),
        /** The name in Limited Features, when it differs from the feature's name. */
        name: z.string().trim().min(1).optional(),
        /** Add the uses to an existing Limited Features row of the same name, instead of replacing its number. */
        addToExisting: z.boolean().optional(),
      })
      .optional(),
    /** More rows in Limited Features, each with its own uses (not dependent on the level). */
    extraUses: z
      .array(
        z.object({
          name: z.string().trim().min(1),
          count: z.union([z.number().int().min(1).max(20), z.literal('proficiency bonus'), z.object({ abilityModifier: ABILITY })]),
          recovery: RECOVERY,
          /** Short note after the name, e.g. "2d8". */
          note: z.string().trim().min(1).optional(),
          alsoWith: z.string().trim().min(1).optional(),
          addToExisting: z.boolean().optional(),
        }),
      )
      .min(1)
      .optional(),
    armor: z.array(z.enum(['light', 'medium', 'heavy', 'shields'])).optional(),
    weapons: z.object({ simple: z.boolean().optional(), martial: z.boolean().optional(), other: z.array(z.string().trim().min(1)).optional() }).optional(),
    skills: z.array(z.enum(SKILLS)).optional(),
    /** Expertise in a skill: the sheet sets proficiency and expertise (doubled proficiency bonus) for it. */
    expertise: z.array(z.enum(SKILLS)).optional(),
    /** Skill proficiencies with a choice, as the sheet explains them, e.g. "Choose one from Arcana or History". */
    skillsText: z.string().trim().min(1).optional(),
    saves: z.array(ABILITY).optional(),
    tools: z.array(z.string().trim().min(1)).optional(),
    languages: z.array(z.string().trim().min(1)).optional(),
    resistances: z.array(z.enum(DAMAGE_TYPES)).optional(),
    /** Things the character has advantage on saving throws against, e.g. "charmed". */
    saveAdvantages: z.array(z.string().trim().min(1)).optional(),
    /** Things the character is immune to, e.g. "poison" or "disease"; "(conditional)" in brackets. */
    immunities: z.array(z.string().trim().min(1)).optional(),
    /** Other lines in the saving throws section of the 1st page, e.g. "Magic can't put me to sleep". */
    saveNotes: z.array(z.string().trim().min(1)).optional(),
    /** Advantage (true) or disadvantage (false) on a skill, an ability's saves, initiative or attacks. */
    advantages: z.array(z.object({ on: z.enum([...SKILLS, 'Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha', 'Initiative', 'Attack']), advantage: z.boolean() })).optional(),
    /** Modifiers in MPMB's notation, e.g. the Wisdom modifier on initiative. */
    modifiers: z.array(z.object({ to: z.enum(CHAR_MOD_TARGETS), add: z.union([z.number().int().min(-20).max(20), CharModExpr]), note: z.string().trim().min(1) })).optional(),
    vision: z.array(z.object({ type: z.string().trim().min(1), range: z.number().int().min(0).max(1000) })).optional(),
    speed: z.array(z.object({ mode: z.enum(['walk', 'fly', 'swim', 'climb', 'burrow']), change: z.string().trim().regex(/^(\+\d+|\d+|walk)$/, '"+10", "30" or "walk"') })).optional(),
    armorClass: z.object({ bonus: z.number().int().min(-5).max(10), note: z.string().trim().min(1) }).optional(),
    /** Multiplies the carrying capacity, e.g. 2. */
    carryingCapacity: z.number().int().min(0).max(10).optional(),
    /** Extra hit points: a fixed number plus a number per class level. */
    extraHp: z.object({ flat: z.number().int().min(0).max(100).optional(), perClassLevel: z.number().int().min(0).max(10).optional() }).refine((h) => h.flat || h.perClassLevel, 'add a fixed number, a number per level or both').optional(),
    /** Ability scores: increases, a fixed value ("becomes at least"), maximums and increases up to a maximum, plus a text for choices. */
    abilityScores: z
      .object({
        increase: SixNumbers.optional(),
        /** The increase only goes up to these maximums (0 for no limit of its own). */
        increaseUpTo: SixMaximums.optional(),
        setTo: SixNumbers.optional(),
        maximum: SixMaximums.optional(),
        /** For choices, e.g. "+1 to an ability score of my choice". */
        text: z.string().trim().min(1).optional(),
      })
      .refine((a) => a.increase || a.setTo || a.maximum || a.text, 'set an increase, a fixed value, a maximum or a text')
      .refine((a) => !a.increaseUpTo || a.increase, 'increaseUpTo needs an increase')
      .optional(),
    /** Changes to attacks in the attack section, such as extra damage, a note or a wider critical range. */
    attackEffects: z.array(AttackEffectSchema).min(1).optional(),
    /** Changes to spells on the spell sheet, such as extra damage or healing, or a shorter casting time. */
    spellEffects: z.array(SpellEffectSchema).min(1).optional(),
    /** More picks from a class feature's list of options, e.g. one more eldritch invocation (MPMB bonusClassExtrachoices). */
    extraClassChoices: z
      .array(z.object({
        className: z.enum(['artificer', 'barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin', 'ranger', 'rogue', 'sorcerer', 'warlock', 'wizard']),
        /** The sheet's key of the official subclass the feature belongs to, if any, e.g. "fighter-battle master". */
        subclass: z.string().trim().min(1).optional(),
        /** The sheet's key of the feature, e.g. "eldritch invocations" or "subclassfeature3". */
        feature: z.string().trim().min(1),
        count: z.number().int().min(1).max(10),
      }))
      .min(1)
      .optional(),
    /**
     * Entries for the Notes section of a notes page (or of the 3rd page), e.g. a table the feature uses or a long text
     * the Class Features section refers to ("Full text: see Notes on the 3rd page"). With fromLevel (features only), the
     * note appears from that class level on, e.g. the text a feature gets at a later level.
     */
    notes: z.array(z.object({
      name: z.string().trim().min(1),
      lines: z.array(z.string()).min(1),
      onThirdPage: z.boolean().optional(),
      fromLevel: z.number().int().min(2).max(20).optional(),
    })).optional(),
  })
  .optional();

/** Attribute names of an MPMB class feature: a choice with one of these names (lowercase) would overwrite the attribute. */
const FEATURE_ATTRIBUTES = new Set([
  'name', 'source', 'minlevel', 'description', 'additional', 'choices', 'extrachoices', 'extraname', 'extratimes', 'autoselectextrachoices',
  'usages', 'recovery', 'action', 'eval', 'removeeval', 'changeeval', 'calcchanges', 'spellcastingbonus', 'weaponoptions', 'armoroptions',
  'creatureoptions', 'creaturesadd', 'toNotesPage'.toLowerCase(), 'savetxt', 'skills', 'limfeaname', 'altresource', 'prereqeval', 'submenu',
]);

/** The parameters MPMB passes to each kind of custom code (its calcChanges hooks). */
export const CODE_HOOKS = {
  /** Changes what an attack entry shows, e.g. its description or damage die. */
  atkAdd: ['fields', 'v'],
  /** Changes how an attack's to-hit and damage are calculated. */
  atkCalc: ['fields', 'v', 'output'],
  /** Changes a spell when it is put on the spell sheet. */
  spellAdd: ['spellKey', 'spellObj', 'spName', 'isDuplicate'],
  /** Adds to spell attacks, spell save DCs or the number of prepared spells. */
  spellCalc: ['type', 'spellcasters', 'ability', 'spell'],
  /** Changes a wild shape on the Wild Shape page whenever it is (re)calculated, e.g. an extra AC option. */
  wildshapeCallback: ['prefix', 'fieldNo', 'oWildshape', 'sCrea'],
  /** Changes which spells a spell list includes or excludes, e.g. adding a school to the class's list. */
  spellList: ['spList', 'spName', 'spType'],
  /** Changes a companion page when a creature is put on it or taken off (bAdd false: undo the change). */
  creatureCallback: ['prefix', 'oCrea', 'bAdd'],
  /** Changes a companion page when it gets special companion rules or loses them (bAdd false: undo the change). */
  companionCallback: ['prefix', 'oCrea', 'bAdd', 'sCompType'],
} as const;

/**
 * General code that runs when the feature is gained (eval), lost (removeeval) or the level changes (changeeval), with
 * lvl = [old level, new level] and chc = [old choice, new choice, kind of change]. For what nothing else covers.
 */
export const GENERAL_CODE = { eval: ['lvl', 'chc'], removeeval: ['lvl', 'chc'], changeeval: ['lvl', 'chc'] } as const;
export type GeneralCodeName = keyof typeof GENERAL_CODE;
export type CodeHookName = keyof typeof CODE_HOOKS;

/**
 * An example of what own attack code does (atkAdd, atkCalc): an attack as the player types it, the character, and
 * what the attack row then shows compared with the same row without this code. The wizard checks each example with
 * its attack calculator.
 */
export const AttackExampleSchema = z.object({
  attack: z.string().trim().min(1),
  /** The class level of the character. */
  level: z.number().int().min(1).max(20),
  /** Ability scores; the ones left out are 10. */
  scores: z.object({ Str: z.number(), Dex: z.number(), Con: z.number(), Int: z.number(), Wis: z.number(), Cha: z.number() }).partial().optional(),
  /** Spells and cantrips the class has chosen, by the sheet's name (lowercase), e.g. "fire bolt". */
  spells: z.array(z.string().trim().min(1)).optional(),
  /** Options the player picked in features with choices. */
  choices: z.array(z.string().trim().min(1)).optional(),
  expect: z
    .object({
      /** The code changes nothing on this row. */
      unchanged: z.literal(true).optional(),
      /** The description then contains this text. */
      description: z.string().trim().min(1).optional(),
      /** To hit is this much higher (lower when negative) than without the code. */
      toHitChange: z.number().int().optional(),
      /** The fixed part of the damage is this much higher (lower when negative) than without the code. */
      damageBonusChange: z.number().int().optional(),
      /** The whole damage then reads this, e.g. "1d10+3". */
      damage: z.string().trim().min(1).optional(),
      damageType: z.string().trim().min(1).optional(),
      range: z.string().trim().min(1).optional(),
      /** The ability the attack then uses. */
      ability: z.enum(['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha']).optional(),
    })
    .refine((e) => Object.keys(e).length > 0, 'an example expects something'),
});
export type AttackExample = z.infer<typeof AttackExampleSchema>;

const CodeHookSchema = z.object({
  /** The body of the function MPMB calls. */
  code: z.string().trim().min(1),
  /** What the code does, in words; the sheet shows it to the player. */
  explanation: z.string().trim().min(1),
  /** Examples of what the code does to attacks; only for attack code (atkAdd, atkCalc). */
  examples: z.array(AttackExampleSchema).min(1).optional(),
});

/** Custom code for what no ready-made attribute covers. Each hook's code must at least be valid JavaScript. */
export const CustomCodeSchema = z
  .object({
    atkAdd: CodeHookSchema.optional(), atkCalc: CodeHookSchema.optional(), spellAdd: CodeHookSchema.optional(), spellCalc: CodeHookSchema.optional(),
    wildshapeCallback: CodeHookSchema.optional(), spellList: CodeHookSchema.optional(), creatureCallback: CodeHookSchema.optional(), companionCallback: CodeHookSchema.optional(),
    eval: CodeHookSchema.optional(), removeeval: CodeHookSchema.optional(), changeeval: CodeHookSchema.optional(),
  })
  .superRefine((c, ctx) => {
    const all: Record<string, readonly string[]> = { ...CODE_HOOKS, ...GENERAL_CODE };
    for (const hook of Object.keys(all) as (CodeHookName | GeneralCodeName)[]) {
      const h = c[hook];
      if (!h) continue;
      if (h.examples && hook !== 'atkAdd' && hook !== 'atkCalc') ctx.addIssue({ code: z.ZodIssueCode.custom, path: [hook, 'examples'], message: `examples can only be checked for attack code (atkAdd, atkCalc), not for ${hook}` });
      try {
        new Function(...all[hook], h.code);
      } catch (e) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [hook, 'code'], message: `${hook} code is not valid JavaScript: ${(e as Error).message}` });
      }
    }
  })
  .optional();

/** How often a granted spell can be cast, and how the sheet marks it in the first column of the spell list. */
export const SPELL_FREQUENCIES = {
  'at will': 'atwill',
  'once per short rest': 'oncesr',
  'once per long rest': 'oncelr',
  'always prepared': 'markedbox',
  'known': null,
} as const;

/** A spell that a feature or invocation grants, outside the expanded spell list. */
export const SpellGrantSchema = z.object({
  spell: z.string().trim().min(1),
  frequency: z.enum(Object.keys(SPELL_FREQUENCIES) as [keyof typeof SPELL_FREQUENCIES, ...(keyof typeof SPELL_FREQUENCIES)[]]),
  /** The class level from which the spell is given, when that is later than its feature, option or invocation. */
  fromLevel: z.number().int().min(2).max(20).optional(),
});

/** Spell schools, as the sheet abbreviates them. */
export const SPELL_SCHOOLS = ['Abjur', 'Conj', 'Div', 'Ench', 'Evoc', 'Illus', 'Necro', 'Trans'] as const;
const SPELL_CLASSES = ['bard', 'cleric', 'druid', 'paladin', 'ranger', 'sorcerer', 'warlock', 'wizard', 'artificer'] as const;

/**
 * A new spell the subclass brings. Short fields use the sheet's abbreviations
 * (time "1 a" / "1 bns" / "1 rea", range "60 ft" / "S:15-ft cone", duration "Conc, 1 min").
 */
/**
 * A block of the subclass's text for the pdf, in the style of the published books ("you", full sentences):
 * a paragraph, a flavour paragraph (set in italics), or a table. A paragraph may start with a lead in bold italics,
 * written as ***Lead.***, and use *italics* for spell names.
 */
export const BookBlockSchema = z.union([
  z.string().trim().min(1),
  z.object({ flavour: z.string().trim().min(1) }),
  z.object({
    table: z.object({
      caption: z.string().trim().min(1).optional(),
      header: z.array(z.string().trim()).min(1),
      rows: z.array(z.array(z.string().trim())).min(1),
    }).refine((t) => t.rows.every((r) => r.length === t.header.length), 'every row has as many cells as the header'),
  }),
]);
/** The text for the pdf of a part: one or more blocks. */
export const BookTextSchema = z.array(BookBlockSchema).min(1);

export const NewSpellSchema = z.object({
  name: z.string().trim().min(1),
  level: z.number().int().min(0).max(9),
  school: z.enum(SPELL_SCHOOLS),
  time: z.string().trim().min(1),
  range: z.string().trim().min(1),
  components: z.string().trim().regex(/^(V|S|M|M\u0192|M\u2020)(,(V|S|M|M\u0192|M\u2020))*$/u, 'components like "V,S,M" without spaces').optional(),
  compMaterial: z.string().trim().min(1).optional(),
  duration: z.string().trim().min(1),
  save: z.enum(['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha']).optional(),
  ritual: z.boolean().optional(),
  /** The short line that fits on the spell sheet. */
  description: z.string().trim().min(1),
  /** The full text, shown in the spell's tooltip and pop-up. */
  descriptionFull: z.array(z.string().trim().min(1)).optional(),
  /** Classes whose spell list includes this spell; empty means only through this subclass. */
  classes: z.array(z.enum(SPELL_CLASSES)).default([]),
  /** The spell's text in the pdf; without it, the pdf uses descriptionFull. */
  book: BookTextSchema.optional(),
});

/** Spell list a class or feature draws from (MPMB's common spell list object). All parts narrow the list, except `spells` and `extraSpells`. */
export const SpellListSchema = z
  .object({
    /** Class spell lists to draw from; "any" means every class list. */
    classes: z.array(z.enum([...SPELL_CLASSES, 'any'])).min(1).optional(),
    schools: z.array(z.enum(SPELL_SCHOOLS)).min(1).optional(),
    /** Lowest and highest spell level, 0 for cantrips. */
    levels: z.tuple([z.number().int().min(0).max(9), z.number().int().min(0).max(9)]).refine(([lo, hi]) => lo <= hi, 'the lowest level comes first').optional(),
    /** Only these spells (they must still meet the other parts). */
    spells: z.array(z.string().trim().min(1)).min(1).optional(),
    /** Spells added on top, whatever the class lists and schools say. */
    extraSpells: z.array(z.string().trim().min(1)).min(1).optional(),
    /** Spells taken out. */
    notSpells: z.array(z.string().trim().min(1)).min(1).optional(),
    /** Only rituals (true) or no rituals (false). */
    ritual: z.boolean().optional(),
    /** Only spells with a spell attack (true) or without (false). */
    attackOnly: z.boolean().optional(),
  })
  .refine((l) => l.classes || l.spells || l.extraSpells, 'a spell list names class lists or spells');


/**
 * Spells the player picks from a list, e.g. "one wizard spell of any school" or "a druid cantrip".
 * Shown in the "Bonus Spells" section of the sheet's spell selection.
 */
export const SpellChoiceSchema = z.object({
  /** The label in the spell selection, e.g. "From any school". */
  name: z.string().trim().min(1),
  from: SpellListSchema,
  /** How many spells, overall or per class level. */
  count: PerLevel(20).default(1),
  frequency: z.enum(Object.keys(SPELL_FREQUENCIES) as [keyof typeof SPELL_FREQUENCIES, ...(keyof typeof SPELL_FREQUENCIES)[]]).optional(),
});

/** Spell slot progression of a subclass that makes a class without spellcasting into a caster. */
const SpellSlotsSchema = z.discriminatedUnion('kind', [
  /**
   * The multiclass spellcaster table, at class level / factor: 3 for a one-third caster (Eldritch Knight),
   * 2 for a half caster, 1 for a full caster. With `roundUpWhenMulticlassing`, a multiclassed character rounds up.
   */
  z.object({ kind: z.literal('standard'), factor: z.number().int().min(1).max(20), roundUpWhenMulticlassing: z.boolean().optional() }),
  /** The warlock's Pact Magic table, at class level / factor. */
  z.object({ kind: z.literal('pact'), factor: z.number().int().min(1).max(20) }),
  /**
   * An own table: for class levels 0 to 20, the slots of spell levels 1 to 9. When the character also has
   * another class with spell slots, the sheet uses the multiclass table at class level / `multiclassFactor` instead.
   */
  z.object({
    kind: z.literal('own'),
    table: z.array(z.array(z.number().int().min(0).max(9)).length(9)).length(21),
    multiclassFactor: z.number().int().min(1).max(20),
  }),
]);

/** Spellcasting for a subclass of a class that has none of its own (Barbarian, Fighter, Monk, Rogue). */
export const SpellcastingSchema = z
  .object({
    ability: z.enum(['Int', 'Wis', 'Cha']),
    slots: SpellSlotsSchema,
    known: z
      .object({
        cantrips: PerLevel(20).optional(),
        /** Spells known (a number), or "list" (prepares from the whole list) or "book" (a spellbook). */
        spells: z.union([PerLevel(50), z.enum(['list', 'book'])]).optional(),
        /** Prepares spells: true for ability modifier + class level / factor, or a number per class level. */
        prepared: z.union([z.literal(true), z.array(z.number().int().min(0).max(50)).length(20)]).optional(),
        /** Offer to show all cantrips, prepared like spells (sheet v14 and newer). */
        cantripsPrepare: z.boolean().optional(),
      })
      .refine((k) => k.cantrips !== undefined || k.spells !== undefined, 'spellcasting knows cantrips, spells or both')
      .refine((k) => (k.spells !== 'list' && k.spells !== 'book') || k.prepared, 'preparing from the list or a spellbook needs "prepared"'),
    list: SpellListSchema,
  });

/** How a feature or invocation changes an existing spell for this warlock. */
export const SpellChangeSchema = z
  .object({
    spell: z.string().trim().min(1),
    /** What changed, in words; the sheet adds this to the spell's tooltip. */
    changes: z.string().trim().min(1),
    time: z.string().trim().min(1).optional(),
    range: z.string().trim().min(1).optional(),
    duration: z.string().trim().min(1).optional(),
    components: z.string().trim().min(1).optional(),
    save: z.enum(['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha']).optional(),
    description: z.string().trim().min(1).optional(),
  })
  .refine((c) => c.time || c.range || c.duration || c.components || c.save || c.description, 'a spell change changes at least one of time, range, duration, components, save or description');

/** Creature sizes, as the companion page's size field lists them (MPMB numbers them 0 to 5, largest first). */
export const CREATURE_SIZES = ['Gargantuan', 'Huge', 'Large', 'Medium', 'Small', 'Tiny'] as const;
const CreatureSize = z.enum(CREATURE_SIZES);

/**
 * A modifier in MPMB's notation for the companion page: whole numbers, + - * / and brackets, the creature's own
 * ability modifiers (Str, Dex, Con, Int, Wis, Cha) and proficiency bonus (Prof), the same of its master with an
 * "o" in front (oInt, oProf), and min(a|b) / max(a|b). Examples: "oProf", "max(oWis|1)", "2".
 */
const MOD_TOKEN = /^(\d+|Str|Dex|Con|Int|Wis|Cha|Prof|oStr|oDex|oCon|oInt|oWis|oCha|oProf|min|max)$/;
export const ModExpr = z
  .string()
  .trim()
  .min(1)
  .refine((s) => /^[A-Za-z0-9+\-*/()| ]+$/.test(s) && (s.match(/[A-Za-z]+|\d+/g) ?? []).every((t) => MOD_TOKEN.test(t)), 'a modifier uses numbers, + - * / ( ), Str..Cha, Prof, oStr..oCha, oProf, min(a|b) or max(a|b)');

/** Where a companion-page modifier goes (MPMB addMod on a creature). */
export const CREATURE_MOD_TARGETS = ['AC', 'initiative', 'all skills', 'all saves', 'passive Perception', 'Str save', 'Dex save', 'Con save', 'Int save', 'Wis save', 'Cha save', ...SKILLS] as const;

const CreatureModSchema = z.object({
  to: z.enum(CREATURE_MOD_TARGETS),
  add: z.union([z.number().int().min(-20).max(20), ModExpr]),
  /** Why, shown when the player clicks the modifier field. */
  note: z.string().trim().min(1),
});

/** An attack of a creature, in the attack rows of its companion page. */
export const CreatureAttackSchema = z.object({
  name: z.string().trim().min(1),
  /** The creature's ability used for to hit (and damage), or "none". */
  ability: z.enum(['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha', 'none']),
  damage: z.object({ dice: z.number().int().min(0).max(40), die: z.number().int().min(0).max(100), type: z.string().trim().min(1) }),
  /** E.g. "Melee (5 ft)" or "Ranged (60/240 ft)". */
  range: z.string().trim().min(1),
  description: z.string().trim().default(''),
  /** Extra to hit and damage, in modifier notation, e.g. "Prof" or "oInt". */
  toHit: ModExpr.optional(),
  damageBonus: ModExpr.optional(),
  /** Whether the ability modifier is added to the damage (the default) or not. */
  abilityToDamage: z.boolean().default(true),
  /** Use the master's spell attack (and save DC) of this subclass's class instead of the creature's own. */
  masterSpellAttack: z.boolean().optional(),
  /** A save instead of an attack roll: the to hit column shows the DC. */
  saveDC: z.boolean().optional(),
  /** Only in the attack rows from this class level on (only for the first three attacks, which fill the rows). */
  fromLevel: z.number().int().min(2).max(20).optional(),
});

/** A text block on the companion page, from a class level on. Modifiers in it count from that level on too. */
const CreatureTextSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().trim().min(1),
  minlevel: z.number().int().min(1).max(20).optional(),
  modifiers: z.array(CreatureModSchema).optional(),
  /** On the Wild Shape page: a shorter text, or false to leave it out there. */
  wildShapeText: z.union([z.string().trim().min(1), z.literal(false)]).optional(),
});

/**
 * How the creature changes from a class level on. Each entry describes the state from that level on;
 * an attack note replaces the note of an earlier level for the same attack.
 */
const CreatureLevelChangeSchema = z
  .object({
    level: z.number().int().min(2).max(20),
    size: CreatureSize.optional(),
    /** The full speed from this level on, e.g. "40 ft, fly 40 ft". */
    speed: z.string().trim().min(1).optional(),
    attacksPerAction: z.number().int().min(1).max(10).optional(),
    attackNotes: z.array(z.object({ attack: z.string().trim().min(1), note: z.string().trim().min(1) })).min(1).optional(),
  })
  .refine((c) => c.size || c.speed || c.attacksPerAction || c.attackNotes, 'a level change changes the size, speed, attacks per action or an attack note');

/** Special companion rules the sheet knows (MPMB CompanionList keys). */
export const COMPANION_RULES = { familiar: 'familiar', 'pact of the chain familiar': 'pact_of_the_chain', 'find steed mount': 'mount', 'find greater steed mount': 'steed', "ranger's companion": 'companion' } as const;
/** Special companion rules: one the sheet knows, or the name of companion rules this subclass defines. */
const CompanionRule = z.string().trim().min(1);

const CHALLENGE_RATING = z.string().trim().regex(/^(0|1\/8|1\/4|1\/2|[1-9]|[12]\d|30)$/, 'a challenge rating like "1/4" or "2"');

/**
 * Companion rules that the player applies to a creature of their choice on a companion page, like the Beast Master's
 * Ranger's Companion (MPMB CompanionList). The sheet offers them in each companion page's Companion Options menu,
 * with the creatures that are eligible. Level-dependent parts follow the class level of this subclass's class.
 */
export const CompanionTemplateSchema = z.object({
  name: z.string().trim().min(1),
  /** The rules as the pdf shows them. */
  book: BookTextSchema.optional(),
  /** The subclass feature that grants these rules; the sheet shows it as their origin. */
  feature: z.string().trim().min(1),
  /** Which creatures the menu offers; without it, none are listed, but the player can still change any creature on a page into one. */
  eligible: z
    .object({
      types: z.array(z.string().trim().min(1)).min(1).optional(),
      /** No larger than this size. */
      maxSize: CreatureSize.optional(),
      maxChallengeRating: CHALLENGE_RATING.optional(),
    })
    .refine((e) => e.types || e.maxSize || e.maxChallengeRating, 'say which creatures are eligible')
    .optional(),
  /** The one word at the top left of the companion page. */
  header: z.string().trim().regex(/^\S{1,12}$/, 'one word of at most 12 characters').optional(),
  /** Added to the actions on the 1st page, e.g. commanding the companion. */
  actions: z.array(z.object({ type: z.enum(['action', 'bonus action', 'reaction']), name: z.string().trim().min(1) })).optional(),
  /** Rules shown in the companion page's notes, from a class level on, with their modifiers. */
  notes: z.array(CreatureTextSchema).min(1),
  /** Added to the to hit and damage of all its attacks, e.g. "oProf". */
  attackBonus: z.object({ toHit: ModExpr.optional(), damage: ModExpr.optional() }).refine((b) => b.toHit || b.damage, 'add to the to hit, the damage or both').optional(),
  /** Added to every saving throw and skill it is proficient in, e.g. "oProf". */
  proficientBonus: ModExpr.optional(),
  /** Max HP: the higher of its own and base + perClassLevel × class level ("at least"), or its own plus that ("plus"). */
  hp: z.object({ kind: z.enum(['at least', 'plus']), base: z.number().int().min(0).max(999), perClassLevel: z.number().int().min(0).max(50) }).optional(),
  /** Changes from a class level on: attacks per Attack action, and a note on every attack. */
  levelChanges: z
    .array(
      z
        .object({ level: z.number().int().min(2).max(20), attacksPerAction: z.number().int().min(1).max(10).optional(), attackNote: z.string().trim().min(1).optional() })
        .refine((c) => c.attacksPerAction || c.attackNote, 'a level change changes the attacks per action or the attack note'),
    )
    .optional(),
});
export type CompanionTemplate = z.infer<typeof CompanionTemplateSchema>;

/**
 * A creature that a feature brings, with its own stat block, for the companion pages (MPMB creatureOptions).
 * Its level-dependent parts follow the class level of this subclass's class.
 */
export const CreatureSchema = z.object({
  name: z.string().trim().min(1),
  size: CreatureSize,
  type: z.string().trim().min(1),
  subtype: z.string().trim().min(1).optional(),
  alignment: z.string().trim().min(1),
  /** A number, or a number plus a modifier, e.g. "13+Prof" or "13+oProf". */
  ac: z.union([
    z.number().int().min(0).max(40),
    z.string().trim().refine((s) => /^\d+\s*\+\s*\S/.test(s) && ModExpr.safeParse(s.replace(/^\d+\s*\+\s*/, '')).success, 'a number plus a modifier, like "13+Prof"'),
  ]),
  /** Its normal hit points, and its hit dice. */
  hp: z.number().int().min(1).max(999),
  hitDice: z.object({ count: z.number().int().min(1).max(40), die: z.number().int().min(4).max(20) }),
  /** Hit dice count = class level of the master. */
  hitDiceFollowClassLevel: z.boolean().optional(),
  /** Max HP worked out from the master: base + perClassLevel × class level (+ an ability modifier of the master). */
  hpFormula: z
    .object({
      base: z.number().int().min(0).max(999),
      perClassLevel: z.number().int().min(0).max(50),
      plusAbilityModifier: ABILITY.optional(),
      /** Use the creature's normal HP when that is higher. */
      atLeastNormal: z.boolean().optional(),
    })
    .optional(),
  speed: z.string().trim().min(1),
  scores: z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]).refine((s) => s.every((n) => Number.isInteger(n) && n >= 1 && n <= 30), 'ability scores 1 to 30'),
  /** Saving throw totals that differ from the ability modifier, e.g. { Dex: 3 }. */
  saves: z.record(ABILITY, z.number().int().min(-10).max(30)).optional(),
  /** Saving throws equal to the master's (MPMB savesLinked). */
  savesFollowMaster: z.boolean().optional(),
  /** Skill totals that differ from the ability modifier, e.g. { Perception: 4 }. */
  skills: z.record(z.enum(SKILLS), z.number().int().min(-10).max(30)).optional(),
  senses: z.string().trim().min(1).optional(),
  passivePerception: z.number().int().min(0).max(40).optional(),
  damageVulnerabilities: z.string().trim().min(1).optional(),
  damageResistances: z.string().trim().min(1).optional(),
  damageImmunities: z.string().trim().min(1).optional(),
  conditionImmunities: z.string().trim().min(1).optional(),
  languages: z.string().trim().min(1).optional(),
  challengeRating: CHALLENGE_RATING,
  proficiencyBonus: z.number().int().min(2).max(9),
  /** Proficiency bonus equal to the master's. */
  proficiencyFollowsMaster: z.boolean().optional(),
  attacksPerAction: z.number().int().min(1).max(10),
  attacks: z.array(CreatureAttackSchema).max(12).default([]),
  features: z.array(CreatureTextSchema).optional(),
  actions: z.array(CreatureTextSchema).optional(),
  traits: z.array(CreatureTextSchema).optional(),
  notes: z.array(CreatureTextSchema).optional(),
  /** Modifiers on the companion page from the start, e.g. the master's proficiency bonus on all saves. */
  modifiers: z.array(CreatureModSchema).optional(),
  levelChanges: z.array(CreatureLevelChangeSchema).optional(),
  /** The one word at the top left of the companion page, e.g. "Construct" or "Summon" (default "Companion"). */
  header: z.string().trim().regex(/^\S{1,12}$/, 'one word of at most 12 characters').optional(),
  /** Always gets these special companion rules (e.g. a familiar's). */
  companionRules: CompanionRule.optional(),
  /** Also a form on the Wild Shape page, listed under this submenu (default: its type). */
  wildShape: z.object({ submenu: z.string().trim().min(1).optional() }).optional(),
  /** The whole "Traits & Features" text of the form on the Wild Shape page, when the full texts do not fit there. */
  wildShapeText: z.string().trim().min(1).optional(),
  /** Put it on a companion page when the feature is gained (the default); otherwise only offered in the page's race list. */
  addPage: z.boolean().default(true),
  /** When the feature is lost, delete its companion page instead of only clearing it. */
  removePageWhenLost: z.boolean().optional(),
});
export type Creature = z.infer<typeof CreatureSchema>;

/** One option of a feature the player chooses from, like a fighting style or a totem spirit. */
export const FeatureChoiceSchema = z.object({
  name: z.string().trim().min(1),
  description: z.array(z.string().trim().min(1)).min(1),
  /**
   * Text that replaces the description from a class level on, e.g. a feature that works differently from 6th level.
   * Each entry holds the complete text from its level; the last entry whose level is reached is shown.
   */
  descriptionFromLevel: z.array(z.object({ level: z.number().int().min(2).max(20), description: z.array(z.string().trim().min(1)).min(1) })).min(1).optional(),
  spells: z.array(SpellGrantSchema).optional(),
  spellChoices: z.array(SpellChoiceSchema).optional(),
  spellChanges: z.array(SpellChangeSchema).optional(),
  mechanics: MechanicsSchema,
  items: ItemsSchema,
  code: CustomCodeSchema,
  creatures: z.array(CreatureSchema).optional(),
});

/** The design of a subclass, as the wizard collects it. This is also what gets embedded in the exported .js file. */
/**
 * The wizard's own notes on a feature: the conversation with Claude about it and whether the builder confirmed it.
 * The sheet does not use them; they travel in the design so a reopened file continues where the builder was.
 */
export const FeatureWizardSchema = z.object({
  turns: z.array(z.object({ role: z.enum(['builder', 'claude']), text: z.string() })),
  /** The sheet lines as Claude wrote them in the last conversion, to see whether the builder edited them since. */
  convertedText: z.array(z.string()).optional(),
  confirmed: z.boolean().optional(),
});
export type FeatureWizard = z.infer<typeof FeatureWizardSchema>;

/**
 * One remark of Claude on the balance of the subclass at a class level: clearly stronger or clearly weaker than the
 * common middle of published material, with the comparison it rests on and advice. Never binding.
 */
export const BalanceFindingSchema = z.object({
  level: z.number().int().min(1).max(20),
  verdict: z.enum(['strong', 'weak']),
  /** What is too strong or too weak, in the builder's language. */
  finding: z.string().trim().min(1),
  /** The published material it is compared with, by name, and how it compares. */
  comparison: z.string().trim().min(1),
  /** Concrete advice to fix it; the builder decides. */
  advice: z.string().trim().min(1),
});
export type BalanceFinding = z.infer<typeof BalanceFindingSchema>;

/** A balance check as it was done: what it was based on, what it was compared with, and what Claude remarked. */
export const BalanceCheckSchema = z.object({
  /** Fingerprint of everything the character has up to this level; when that changes, the check has lapsed. */
  basis: z.string(),
  /** The published subclasses it was compared with, as the sheet names them. */
  comparedWith: z.array(z.string()),
  /** Published subclasses Claude left out of the yardstick as outliers. */
  outliers: z.array(z.string()).optional(),
  findings: z.array(BalanceFindingSchema),
});
export type BalanceCheck = z.infer<typeof BalanceCheckSchema>;

export const FeatureSchema = z.object({
  name: z.string().trim().min(1),
  level: z.number().int().min(1).max(20),
  /** The wizard's notes (conversation, confirmation); not for the sheet. */
  wizard: FeatureWizardSchema.optional(),
  description: z.array(z.string().trim().min(1)).min(1),
  /** The feature as the pdf shows it, options included, in the style of the published books. */
  book: BookTextSchema.optional(),
  /**
   * Text that replaces the description from a class level on, e.g. a feature that works differently from 6th level.
   * Each entry holds the complete text from its level; the last entry whose level is reached is shown.
   */
  descriptionFromLevel: z.array(z.object({ level: z.number().int().min(2).max(20), description: z.array(z.string().trim().min(1)).min(1) })).min(1).optional(),
  /** Short text after the feature name on the sheet, the same at every level or one per class level (20 entries). */
  additional: z.union([z.string().trim().min(1), z.array(z.string()).length(20)]).optional(),
  spells: z.array(SpellGrantSchema).optional(),
  spellChoices: z.array(SpellChoiceSchema).optional(),
  spellChanges: z.array(SpellChangeSchema).optional(),
  mechanics: MechanicsSchema,
  items: ItemsSchema,
  code: CustomCodeSchema,
  /** Creatures with their own stat block, for the companion pages. */
  creatures: z.array(CreatureSchema).optional(),
  /** Options the player chooses one of, with the "Choose Feature" button. */
  choices: z.array(FeatureChoiceSchema).min(2).optional(),
  /**
   * The name of an earlier feature of this subclass whose choice also sets the choice of this feature, e.g. an aspect
   * chosen at 1st level that a 6th-level feature builds on. Both features have options with the same names; the
   * sheet then selects the same option here, also when the player changes the earlier choice later.
   */
  choicesFollow: z.string().trim().min(1).optional(),
  /**
   * Options the player chooses several of, like maneuvers: the sheet lists the chosen ones on the 3rd page.
   * A level makes an option available from that class level on; options can also be given automatically from a level.
   */
  extraChoices: z
    .object({
      /** What one option is called, e.g. "Maneuver". */
      name: z.string().trim().min(1),
      /** How many the player may choose: the same at every level, or one number per class level (20 entries). */
      count: z.union([z.number().int().min(0).max(30), z.array(z.number().int().min(0).max(30)).length(20)]).optional(),
      options: z.array(FeatureChoiceSchema.extend({ level: z.number().int().min(1).max(20).optional() })).min(1),
      /** Options the sheet gives automatically from a class level on; the player cannot choose these in the menu. */
      automatic: z.array(z.object({ option: z.string().trim().min(1), level: z.number().int().min(1).max(20).optional() })).optional(),
    })
    .optional(),
  /**
   * The header of the Wild Shape page while the character has this feature: how often, how long, which limits.
   * Each the same at every level, or one per class level (20 entries).
   */
  wildShapePage: z
    .object({ uses: PerLevelText.optional(), duration: PerLevelText.optional(), limitations: PerLevelText.optional() })
    .refine((w) => w.uses || w.duration || w.limitations, 'set the uses, duration or limitations')
    .optional(),
});

/** A new pact boon that the subclass adds to the warlock's Pact Boon choices. */
export const PactSchema = z.object({
  name: z.string().trim().regex(/^Pact of /, 'a pact name starts with "Pact of "'),
  description: z.array(z.string().trim().min(1)).min(1),
  /** The pact as the pdf shows it. */
  book: BookTextSchema.optional(),
  mechanics: MechanicsSchema,
  items: ItemsSchema,
  code: CustomCodeSchema,
  creatures: z.array(CreatureSchema).optional(),
});

/** Official pact boons a new invocation may require (2014 rules). */
export const OFFICIAL_PACTS = ['Pact of the Blade', 'Pact of the Chain', 'Pact of the Tome', 'Pact of the Talisman'] as const;

/** A new eldritch invocation, with the prerequisites the designer sets. */
export const InvocationSchema = z.object({
  name: z.string().trim().min(1),
  description: z.array(z.string().trim().min(1)).min(1),
  /** The invocation as the pdf shows it, without its prerequisite line, which the pdf writes from the prerequisites. */
  book: BookTextSchema.optional(),
  spells: z.array(SpellGrantSchema).optional(),
  spellChoices: z.array(SpellChoiceSchema).optional(),
  spellChanges: z.array(SpellChangeSchema).optional(),
  mechanics: MechanicsSchema,
  items: ItemsSchema,
  code: CustomCodeSchema,
  creatures: z.array(CreatureSchema).optional(),
  prerequisites: z
    .object({
      /** Minimum warlock level; invocations are first gained at level 2. */
      level: z.number().int().min(3).max(20).optional(),
      /** Name of a pact boon: one this subclass adds, or an official one. */
      pact: z.string().trim().min(1).optional(),
      /** Only warlocks with this subclass as their patron can take it. */
      thisPatronOnly: z.boolean().optional(),
    })
    .optional(),
});

export const SubclassDesignSchema = z
  .object({
    schemaVersion: z.literal(1),
    edition: z.literal('2014'),
    className: z.enum(CLASS_KEYS),
    name: z.string().trim().min(1),
    /** Step 1 of the wizard: concept and theme, in the builder's own language. Never put on the sheet. */
    concept: z.string().trim().optional(),
    /** The opening of the subclass in the pdf: its flavour paragraphs, as in the published books. */
    bookIntro: z.array(z.string().trim().min(1)).min(1).optional(),
    /** Step 2 of the wizard: the official subclass the builder chose as a reference. Absent when skipped. */
    reference: z.object({ key: z.string().trim().min(1), name: z.string().trim().min(1) }).optional(),
    source: z.object({
      name: z.string().trim().min(1),
      abbreviation: z.string().trim().regex(/^[A-Za-z0-9:]{1,12}$/, 'letters, digits or ":" only, at most 12'),
    }),
    expandedSpells: z.array(z.string().trim().min(1)).optional(),
    /** Makes a class without spellcasting of its own into a caster once the subclass is chosen. */
    spellcasting: SpellcastingSchema.optional(),
    features: z.array(FeatureSchema).min(1),
    pacts: z.array(PactSchema).optional(),
    invocations: z.array(InvocationSchema).optional(),
    newSpells: z.array(NewSpellSchema).optional(),
    /** Companion rules the player applies to a creature of their choice, like the Beast Master's. */
    companionTemplates: z.array(CompanionTemplateSchema).optional(),
    /**
     * The wizard's notes on the subclass parts (conversation, confirmation, and the feature a part came from), keyed by
     * the part ("expandedSpells", "spellcasting") or the part and the item's name in lowercase ("invocations:test spark").
     * The sheet does not use them.
     */
    wizardParts: z.record(FeatureWizardSchema.extend({ origin: z.string().optional() })).optional(),
    /**
     * Claude's balance feedback (see src/wizard/balance.ts): per class level the last check after the builder confirmed
     * a feature, and the check of the whole progression before the download. The sheet does not use it.
     */
    balance: z.object({ levels: z.record(BalanceCheckSchema).optional(), whole: BalanceCheckSchema.optional() }).optional(),
    /**
     * The builder's approvals, by part (see src/approval.ts): the fingerprint of each part as it was when the builder
     * approved it. A part whose content changed since then counts as a proposal again. The sheet does not use them.
     */
    approvals: z.record(z.string()).optional(),
  })
  .superRefine((d, ctx) => {
    const frame = CLASS_FRAMES[d.className];
    d.features.forEach((f, i) => {
      if (!featureLevelAllowed(d.className, f.level)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['features', i, 'level'],
          message: `${frame.name} subclass features come from level ${frame.subclassFeatureLevels[0]} up to 20`,
        });
      }
    });
    // Pact boons and invocations are warlock class options
    if (d.className !== 'warlock') {
      for (const key of ['pacts', 'invocations'] as const) {
        if (d[key]?.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: `only a warlock subclass can add ${key === 'pacts' ? 'pact boons' : 'invocations'}` });
      }
    }
    if (d.spellcasting && classFrame(d.className).spellcaster) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['spellcasting'], message: `the ${frame.name} has spellcasting of its own; only a subclass of a class without it can add spellcasting` });
    }
    if (d.expandedSpells && 'expandedSpellCount' in frame && d.expandedSpells.length !== frame.expandedSpellCount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expandedSpells'],
        message: `${frame.name} expanded spell lists have ${frame.expandedSpellCount} spells`,
      });
    }
    const ownPacts = (d.pacts ?? []).map((p) => p.name.toLowerCase());
    const knownPacts = [...ownPacts, ...OFFICIAL_PACTS.map((p) => p.toLowerCase())];
    d.invocations?.forEach((inv, i) => {
      const pact = inv.prerequisites?.pact;
      if (pact && !knownPacts.includes(pact.toLowerCase())) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['invocations', i, 'prerequisites', 'pact'],
          message: `"${pact}" is neither a pact of this subclass nor an official pact (${OFFICIAL_PACTS.join(', ')})`,
        });
      }
    });
    d.features.forEach((f, i) => {
      const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['features', i, ...path], message });
      const checkFromLevel = (xs: { level: number }[] | undefined, path: (string | number)[]) => {
        xs?.forEach((x, j) => {
          if (x.level <= f.level) issue([...path, j, 'level'], `${f.name} starts at level ${f.level}, so a text from level ${x.level} would never show; use a later level`);
          if (j > 0 && x.level <= xs[j - 1].level) issue([...path, j, 'level'], 'put the levels in increasing order, each once');
        });
      };
      checkFromLevel(f.descriptionFromLevel, ['descriptionFromLevel']);
      f.choices?.forEach((c, j) => checkFromLevel(c.descriptionFromLevel, ['choices', j, 'descriptionFromLevel']));
      f.extraChoices?.options.forEach((c, j) => checkFromLevel(c.descriptionFromLevel, ['extraChoices', 'options', j, 'descriptionFromLevel']));
      f.mechanics?.notes?.forEach((n, j) => {
        if (n.fromLevel !== undefined && n.fromLevel <= f.level) issue(['mechanics', 'notes', j, 'fromLevel'], `${f.name} starts at level ${f.level}; leave fromLevel out for a note from that level, or use a later level`);
      });
      for (const [path, m] of [
        ...(f.choices ?? []).map((c, j) => [['choices', j], c.mechanics] as const),
        ...(f.extraChoices?.options ?? []).map((c, j) => [['extraChoices', 'options', j], c.mechanics] as const),
      ]) {
        m?.notes?.forEach((n, k) => { if (n.fromLevel !== undefined) issue([...path, 'mechanics', 'notes', k, 'fromLevel'], 'a note from a later level can only belong to a feature itself, not to one of its options'); });
      }
      for (const [path, xs] of [
        [['spells'], f.spells],
        ...(f.choices ?? []).map((c, j) => [['choices', j, 'spells'], c.spells] as const),
        ...(f.extraChoices?.options ?? []).map((c, j) => [['extraChoices', 'options', j, 'spells'], c.spells] as const),
      ] as const) {
        xs?.forEach((g, k) => { if (g.fromLevel !== undefined && g.fromLevel <= f.level) issue([...path, k, 'fromLevel'], `${f.name} starts at level ${f.level}; leave fromLevel out for a spell from that level, or use a later level`); });
      }
      if (f.choicesFollow) {
        const src = d.features.find((x) => x.name.toLowerCase() === f.choicesFollow!.toLowerCase());
        const mine = (f.choices ?? []).map((c) => c.name.toLowerCase()).sort();
        const theirs = (src?.choices ?? []).map((c) => c.name.toLowerCase()).sort();
        if (!src) issue(['choicesFollow'], `"${f.choicesFollow}" is not a feature of this subclass`);
        else if (src === f) issue(['choicesFollow'], 'a feature cannot follow its own choice');
        else if (!f.choices?.length) issue(['choicesFollow'], `${f.name} has no options to follow the choice of ${src.name}`);
        else if (!src.choices?.length) issue(['choicesFollow'], `${src.name} has no options to follow`);
        else if (src.level > f.level) issue(['choicesFollow'], `${src.name} comes at level ${src.level}, after ${f.name}; a feature can only follow an earlier or same-level choice`);
        else if (mine.join('|') !== theirs.join('|')) issue(['choicesFollow'], `${f.name} and ${src.name} need options with the same names (${f.name}: ${mine.join(', ')}; ${src.name}: ${theirs.join(', ')})`);
        else if (src.choicesFollow) issue(['choicesFollow'], `${src.name} follows another feature itself; let ${f.name} follow that feature directly`);
      }
      // Choices and extra choices become attributes of the feature object, under their lowercase name
      const named = [
        ...(f.choices ?? []).map((c, j) => ({ n: c.name.toLowerCase(), path: ['features', i, 'choices', j, 'name'] })),
        ...(f.extraChoices?.options ?? []).map((c, j) => ({ n: c.name.toLowerCase(), path: ['features', i, 'extraChoices', 'options', j, 'name'] })),
      ];
      named.forEach(({ n, path }, j) => {
        if (named.findIndex((x) => x.n === n) !== j) ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: `option "${n}" appears twice in ${f.name}` });
        else if (FEATURE_ATTRIBUTES.has(n)) ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: `"${n}" is a name the sheet uses for a feature attribute; choose another name` });
      });
      const x = f.extraChoices;
      if (!x) return;
      const optionNames = x.options.map((o) => o.name.toLowerCase());
      x.options.forEach((o, j) => {
        if (o.level && o.level < f.level) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['features', i, 'extraChoices', 'options', j, 'level'], message: `${f.name} starts at level ${f.level}, so its options cannot start earlier` });
      });
      x.automatic?.forEach((a, j) => {
        if (!optionNames.includes(a.option.toLowerCase())) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['features', i, 'extraChoices', 'automatic', j, 'option'], message: `"${a.option}" is not an option of ${f.name}` });
        if (a.level && a.level < f.level) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['features', i, 'extraChoices', 'automatic', j, 'level'], message: `${f.name} starts at level ${f.level}, so its options cannot come earlier` });
      });
    });
    for (const key of ['pacts', 'invocations'] as const) {
      d[key]?.forEach((x, i) => x.mechanics?.notes?.forEach((n, j) => {
        if (n.fromLevel !== undefined) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key, i, 'mechanics', 'notes', j, 'fromLevel'], message: 'a note from a later level can only belong to a feature of the subclass' });
      }));
    }
    const spellNames = (d.newSpells ?? []).map((s) => s.name.toLowerCase());
    spellNames.forEach((n, i) => {
      if (spellNames.indexOf(n) !== i) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['newSpells', i, 'name'], message: `spell "${n}" is defined twice` });
    });
    // Creatures: unique names across the subclass, and internal references that resolve
    const owners: { path: (string | number)[]; creatures?: Creature[] }[] = [
      ...d.features.flatMap((f, i) => [
        { path: ['features', i], creatures: f.creatures },
        ...(f.choices ?? []).map((c, j) => ({ path: ['features', i, 'choices', j], creatures: c.creatures })),
        ...(f.extraChoices?.options ?? []).map((c, j) => ({ path: ['features', i, 'extraChoices', 'options', j], creatures: c.creatures })),
      ]),
      ...(d.pacts ?? []).map((p, i) => ({ path: ['pacts', i], creatures: p.creatures })),
      ...(d.invocations ?? []).map((v, i) => ({ path: ['invocations', i], creatures: v.creatures })),
    ];
    const creatureNames: string[] = [];
    const canCast = !!classFrame(d.className).spellcaster || !!d.spellcasting;
    for (const { path, creatures } of owners) {
      creatures?.forEach((c, k) => {
        const at = [...path, 'creatures', k];
        const issue = (sub: (string | number)[], message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [...at, ...sub], message });
        if (creatureNames.includes(c.name.toLowerCase())) issue(['name'], `creature "${c.name}" is defined twice`);
        creatureNames.push(c.name.toLowerCase());
        const attackNames = c.attacks.map((a) => a.name.toLowerCase());
        attackNames.forEach((n, j) => { if (attackNames.indexOf(n) !== j) issue(['attacks', j, 'name'], `attack "${n}" appears twice`); });
        c.attacks.forEach((a, j) => {
          if (a.fromLevel && j > 2) issue(['attacks', j, 'fromLevel'], 'only the first three attacks fill the attack rows, so only they can start at a later level');
          if (a.masterSpellAttack && !canCast) issue(['attacks', j, 'masterSpellAttack'], `the ${frame.name} has no spell attack to use`);
        });
        const levels = (c.levelChanges ?? []).map((x) => x.level);
        levels.forEach((l, j) => { if (levels.indexOf(l) !== j) issue(['levelChanges', j, 'level'], `level ${l} appears twice; put all changes of one level together`); });
        (c.levelChanges ?? []).forEach((x, j) => x.attackNotes?.forEach((n, m) => {
          if (!attackNames.includes(n.attack.toLowerCase())) issue(['levelChanges', j, 'attackNotes', m, 'attack'], `"${n.attack}" is not an attack of ${c.name}`);
          else if (attackNames.indexOf(n.attack.toLowerCase()) > 2) issue(['levelChanges', j, 'attackNotes', m, 'attack'], 'only the first three attacks are in the attack rows');
        }));
        const known = [...Object.keys(COMPANION_RULES), ...(d.companionTemplates ?? []).map((t) => t.name.toLowerCase())];
        if (c.companionRules && !known.includes(c.companionRules.toLowerCase())) issue(['companionRules'], `"${c.companionRules}" is neither companion rules of the sheet (${Object.keys(COMPANION_RULES).join(', ')}) nor of this subclass`);
      });
    }

    const templateNames = (d.companionTemplates ?? []).map((t) => t.name.toLowerCase());
    d.companionTemplates?.forEach((t, i) => {
      if (templateNames.indexOf(t.name.toLowerCase()) !== i) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['companionTemplates', i, 'name'], message: `companion rules "${t.name}" are defined twice` });
      if (Object.keys(COMPANION_RULES).includes(t.name.toLowerCase())) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['companionTemplates', i, 'name'], message: `"${t.name}" is the name of companion rules the sheet has` });
      if (!d.features.some((f) => f.name.toLowerCase() === t.feature.toLowerCase())) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['companionTemplates', i, 'feature'], message: `"${t.feature}" is not a feature of this subclass` });
      const lv = (t.levelChanges ?? []).map((x) => x.level);
      lv.forEach((l, j) => { if (lv.indexOf(l) !== j) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['companionTemplates', i, 'levelChanges', j, 'level'], message: `level ${l} appears twice` }); });
    });

    const names = [...(d.pacts ?? []).map((p) => p.name), ...(d.invocations ?? []).map((v) => v.name)].map((n) => n.toLowerCase());
    names.forEach((n, i) => {
      if (names.indexOf(n) !== i) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['invocations'], message: `"${n}" is used twice` });
    });
  });

export type SubclassDesign = z.infer<typeof SubclassDesignSchema>;
