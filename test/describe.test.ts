import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { SubclassDesignSchema, FeatureSchema } from '../src/design.js';
import { describeFeature, describeParts } from '../src/wizard/describe.js';
import { CLASS_KEYS } from '../src/classes.js';

const designs = CLASS_KEYS.map((k) => SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(new URL(`../examples/test-${k === 'warlock' ? 'patron' : k}.json`, import.meta.url), 'utf8'))));
const features = designs.flatMap((d) => d.features.flatMap((f) => [f, ...(f.choices ?? []).map((c) => ({ ...c, level: f.level })), ...(f.extraChoices?.options ?? []).map((o) => ({ ...o, level: f.level }))]));

describe('describing what the sheet does', () => {
  it('describes every part of a feature on its own, in both languages, without leftovers', () => {
    for (const f of features) {
      const parts: Record<string, unknown>[] = [
        ...Object.entries(f.mechanics ?? {}).map(([k, v]) => ({ mechanics: { [k]: v } })),
        ...Object.entries(f.items ?? {}).map(([k, v]) => ({ items: { [k]: v } })),
        ...Object.entries(f.code ?? {}).map(([k, v]) => ({ code: { [k]: v } })),
        ...(['additional', 'descriptionFromLevel', 'choicesFollow', 'spells', 'spellChoices', 'spellChanges', 'creatures', 'wildShapePage', 'choices', 'extraChoices'] as const).filter((k) => (f as any)[k] !== undefined).map((k) => ({ [k]: (f as any)[k] })),
      ];
      for (const p of parts) {
        for (const lang of ['nl', 'en'] as const) {
          const lines = describeFeature({ name: f.name, level: f.level, description: ['x'], ...p } as any, lang);
          expect(lines.length, `${f.name}: ${JSON.stringify(p).slice(0, 80)}`).toBeGreaterThan(0);
          for (const l of lines) expect(l, `${f.name}: ${l}`).not.toMatch(/undefined|\[object|NaN/);
        }
      }
    }
  });

  it('has fixtures for every kind of mechanics, so the test above sees each one', () => {
    const shape = (FeatureSchema.shape.mechanics as any).unwrap().shape as Record<string, unknown>;
    const used = new Set(features.flatMap((f) => Object.keys(f.mechanics ?? {})));
    expect(Object.keys(shape).filter((k) => !used.has(k))).toEqual([]);
  });

  it('describes the subclass parts a conversion brought along', () => {
    const patron = designs.find((d) => d.className === 'warlock')!;
    const lines = describeParts(patron, ['pacts', 'invocations', 'newSpells', 'companionTemplates', 'expandedSpells'], 'nl');
    expect(lines.length).toBeGreaterThanOrEqual(4);
    for (const l of lines) expect(l).not.toMatch(/undefined|\[object/);
  });

  it('reads as plain sentences', () => {
    const f = { name: 'X', level: 3, description: ['x'], mechanics: { action: 'bonus action', uses: { count: 'proficiency bonus', recovery: 'long rest' }, speed: [{ mode: 'fly', change: '30' }], attackEffects: [{ attacks: 'melee weapons', damage: { abilityModifier: 'Cha' }, note: 'Glows' }] } } as any;
    expect(describeFeature(f, 'nl')).toEqual([
      'Staat bij de bonus actions op pagina 1.',
      'Gebruik: je proficiency bonus per long rest (Limited Features).',
      'fly speed: 30 ft.',
      'Aanvallen (melee-wapens): je Cha modifier op damage, notitie "Glows".',
    ]);
  });
});
