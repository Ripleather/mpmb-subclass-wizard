import { z } from 'zod';
import { CLASS_FRAMES } from './classes.js';

/** The design of a subclass, as the wizard collects it. This is also what gets embedded in the exported .js file. */
export const FeatureSchema = z.object({
  name: z.string().trim().min(1),
  level: z.number().int().min(1).max(20),
  description: z.array(z.string().trim().min(1)).min(1),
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
  });

export type SubclassDesign = z.infer<typeof SubclassDesignSchema>;
