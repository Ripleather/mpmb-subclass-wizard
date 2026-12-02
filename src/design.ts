import { z } from 'zod';
import { CLASS_FRAMES, CLASS_KEYS, classFrame, featureLevelAllowed } from './classes.js';

const ABILITY = z.enum(['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha']);
export const SKILLS = ['Acrobatics', 'Animal Handling', 'Arcana', 'Athletics', 'Deception', 'History', 'Insight', 'Intimidation', 'Investigation', 'Medicine', 'Nature', 'Perception', 'Performance', 'Persuasion', 'Religion', 'Sleight of Hand', 'Stealth', 'Survival'] as const;
export const DAMAGE_TYPES = ['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder'] as const;
const ABILITY_NAMES = { Str: 'Strength', Dex: 'Dexterity', Con: 'Constitution', Int: 'Intelligence', Wis: 'Wisdom', Cha: 'Charisma' } as const;
export { ABILITY_NAMES };

/** The everyday mechanics a feature, pact or invocation puts on the sheet. */
export const MechanicsSchema = z
  .object({
    /** What it takes to use, as listed in the sheet's action sections. */
    action: z.enum(['action', 'bonus action', 'reaction']).optional(),
    /** Limited uses, listed under Limited Features. */
    uses: z
      .object({
        count: z.union([z.number().int().min(1).max(20), z.literal('proficiency bonus'), z.object({ abilityModifier: ABILITY })]),
        recovery: z.enum(['short rest', 'long rest', 'dawn']),
      })
      .optional(),
    armor: z.array(z.enum(['light', 'medium', 'heavy', 'shields'])).optional(),
    weapons: z.object({ simple: z.boolean().optional(), martial: z.boolean().optional(), other: z.array(z.string().trim().min(1)).optional() }).optional(),
    skills: z.array(z.enum(SKILLS)).optional(),
    saves: z.array(ABILITY).optional(),
    tools: z.array(z.string().trim().min(1)).optional(),
    languages: z.array(z.string().trim().min(1)).optional(),
    resistances: z.array(z.enum(DAMAGE_TYPES)).optional(),
    /** Things the character has advantage on saving throws against, e.g. "charmed". */
    saveAdvantages: z.array(z.string().trim().min(1)).optional(),
    vision: z.array(z.object({ type: z.string().trim().min(1), range: z.number().int().min(0).max(1000) })).optional(),
    speed: z.array(z.object({ mode: z.enum(['walk', 'fly', 'swim', 'climb', 'burrow']), change: z.string().trim().regex(/^(\+\d+|\d+|walk)$/, '"+10", "30" or "walk"') })).optional(),
    armorClass: z.object({ bonus: z.number().int().min(-5).max(10), note: z.string().trim().min(1) }).optional(),
  })
  .optional();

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
} as const;
export type CodeHookName = keyof typeof CODE_HOOKS;

const CodeHookSchema = z.object({
  /** The body of the function MPMB calls. */
  code: z.string().trim().min(1),
  /** What the code does, in words; the sheet shows it to the player. */
  explanation: z.string().trim().min(1),
});

/** Custom code for what no ready-made attribute covers. Each hook's code must at least be valid JavaScript. */
export const CustomCodeSchema = z
  .object({ atkAdd: CodeHookSchema.optional(), atkCalc: CodeHookSchema.optional(), spellAdd: CodeHookSchema.optional(), spellCalc: CodeHookSchema.optional() })
  .superRefine((c, ctx) => {
    for (const hook of Object.keys(CODE_HOOKS) as CodeHookName[]) {
      const h = c[hook];
      if (!h) continue;
      try {
        new Function(...CODE_HOOKS[hook], h.code);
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
});

/** Spell schools, as the sheet abbreviates them. */
export const SPELL_SCHOOLS = ['Abjur', 'Conj', 'Div', 'Ench', 'Evoc', 'Illus', 'Necro', 'Trans'] as const;
const SPELL_CLASSES = ['bard', 'cleric', 'druid', 'paladin', 'ranger', 'sorcerer', 'warlock', 'wizard', 'artificer'] as const;

/**
 * A new spell the subclass brings. Short fields use the sheet's abbreviations
 * (time "1 a" / "1 bns" / "1 rea", range "60 ft" / "S:15-ft cone", duration "Conc, 1 min").
 */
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

/** A number that is the same at every class level, or one number per class level (20 entries, 0 before the feature counts). */
const PerLevel = (max: number) => z.union([z.number().int().min(0).max(max), z.array(z.number().int().min(0).max(max)).length(20)]);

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

/** One option of a feature the player chooses from, like a fighting style or a totem spirit. */
export const FeatureChoiceSchema = z.object({
  name: z.string().trim().min(1),
  description: z.array(z.string().trim().min(1)).min(1),
  spells: z.array(SpellGrantSchema).optional(),
  spellChoices: z.array(SpellChoiceSchema).optional(),
  spellChanges: z.array(SpellChangeSchema).optional(),
  mechanics: MechanicsSchema,
  code: CustomCodeSchema,
});

/** The design of a subclass, as the wizard collects it. This is also what gets embedded in the exported .js file. */
export const FeatureSchema = z.object({
  name: z.string().trim().min(1),
  level: z.number().int().min(1).max(20),
  description: z.array(z.string().trim().min(1)).min(1),
  /** Short text after the feature name on the sheet, the same at every level or one per class level (20 entries). */
  additional: z.union([z.string().trim().min(1), z.array(z.string()).length(20)]).optional(),
  spells: z.array(SpellGrantSchema).optional(),
  spellChoices: z.array(SpellChoiceSchema).optional(),
  spellChanges: z.array(SpellChangeSchema).optional(),
  mechanics: MechanicsSchema,
  code: CustomCodeSchema,
  /** Options the player chooses one of, with the "Choose Feature" button. */
  choices: z.array(FeatureChoiceSchema).min(2).optional(),
});

/** A new pact boon that the subclass adds to the warlock's Pact Boon choices. */
export const PactSchema = z.object({
  name: z.string().trim().regex(/^Pact of /, 'a pact name starts with "Pact of "'),
  description: z.array(z.string().trim().min(1)).min(1),
  mechanics: MechanicsSchema,
  code: CustomCodeSchema,
});

/** Official pact boons a new invocation may require (2014 rules). */
export const OFFICIAL_PACTS = ['Pact of the Blade', 'Pact of the Chain', 'Pact of the Tome', 'Pact of the Talisman'] as const;

/** A new eldritch invocation, with the prerequisites the designer sets. */
export const InvocationSchema = z.object({
  name: z.string().trim().min(1),
  description: z.array(z.string().trim().min(1)).min(1),
  spells: z.array(SpellGrantSchema).optional(),
  spellChoices: z.array(SpellChoiceSchema).optional(),
  spellChanges: z.array(SpellChangeSchema).optional(),
  mechanics: MechanicsSchema,
  code: CustomCodeSchema,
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
      const names = (f.choices ?? []).map((c) => c.name.toLowerCase());
      names.forEach((n, j) => {
        if (names.indexOf(n) !== j) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['features', i, 'choices', j, 'name'], message: `choice "${n}" appears twice in ${f.name}` });
      });
    });
    const spellNames = (d.newSpells ?? []).map((s) => s.name.toLowerCase());
    spellNames.forEach((n, i) => {
      if (spellNames.indexOf(n) !== i) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['newSpells', i, 'name'], message: `spell "${n}" is defined twice` });
    });
    const names = [...(d.pacts ?? []).map((p) => p.name), ...(d.invocations ?? []).map((v) => v.name)].map((n) => n.toLowerCase());
    names.forEach((n, i) => {
      if (names.indexOf(n) !== i) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['invocations'], message: `"${n}" is used twice` });
    });
  });

export type SubclassDesign = z.infer<typeof SubclassDesignSchema>;
