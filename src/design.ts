import { z } from 'zod';
import { CLASS_FRAMES } from './classes.js';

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

/** The design of a subclass, as the wizard collects it. This is also what gets embedded in the exported .js file. */
export const FeatureSchema = z.object({
  name: z.string().trim().min(1),
  level: z.number().int().min(1).max(20),
  description: z.array(z.string().trim().min(1)).min(1),
  spells: z.array(SpellGrantSchema).optional(),
});

/** A new pact boon that the subclass adds to the warlock's Pact Boon choices. */
export const PactSchema = z.object({
  name: z.string().trim().regex(/^Pact of /, 'a pact name starts with "Pact of "'),
  description: z.array(z.string().trim().min(1)).min(1),
});

/** Official pact boons a new invocation may require (2014 rules). */
export const OFFICIAL_PACTS = ['Pact of the Blade', 'Pact of the Chain', 'Pact of the Tome', 'Pact of the Talisman'] as const;

/** A new eldritch invocation, with the prerequisites the designer sets. */
export const InvocationSchema = z.object({
  name: z.string().trim().min(1),
  description: z.array(z.string().trim().min(1)).min(1),
  spells: z.array(SpellGrantSchema).optional(),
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
    className: z.enum(['warlock']),
    name: z.string().trim().min(1),
    source: z.object({
      name: z.string().trim().min(1),
      abbreviation: z.string().trim().regex(/^[A-Za-z0-9:]{1,12}$/, 'letters, digits or ":" only, at most 12'),
    }),
    expandedSpells: z.array(z.string().trim().min(1)).optional(),
    features: z.array(FeatureSchema).min(1),
    pacts: z.array(PactSchema).optional(),
    invocations: z.array(InvocationSchema).optional(),
  })
  .superRefine((d, ctx) => {
    const frame = CLASS_FRAMES[d.className];
    d.features.forEach((f, i) => {
      if (!frame.subclassFeatureLevels.includes(f.level)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['features', i, 'level'],
          message: `${frame.name} subclass features come at levels ${frame.subclassFeatureLevels.join(', ')}`,
        });
      }
    });
    if (d.expandedSpells && frame.expandedSpellCount !== undefined && d.expandedSpells.length !== frame.expandedSpellCount) {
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
    const names = [...(d.pacts ?? []).map((p) => p.name), ...(d.invocations ?? []).map((v) => v.name)].map((n) => n.toLowerCase());
    names.forEach((n, i) => {
      if (names.indexOf(n) !== i) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['invocations'], message: `"${n}" is used twice` });
    });
  });

export type SubclassDesign = z.infer<typeof SubclassDesignSchema>;
