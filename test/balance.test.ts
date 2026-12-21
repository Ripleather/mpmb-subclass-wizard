import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { officialSubclasses } from '../src/wizard/official.js';
import { basisAt, checkAt, judgeFrom, judgePrompt, judgeWhole, levelsFrom, parseFindings, parseSelection, selectPrompt, wholeCheck } from '../src/wizard/balance.js';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';

const mpmbDir = process.env.MPMB_DIR!;
const official = officialSubclasses([
  fs.readFileSync(path.join(mpmbDir, '_variables/ListsClasses.js'), 'utf8'),
  fs.readFileSync(path.join(mpmbDir, '_variables/ListsSources.js'), 'utf8'),
  fs.readFileSync(process.env.MPMB_WOTC_FILE!, 'utf8'),
]);
const design: SubclassDesign = { ...JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../examples/test-patron.json'), 'utf8')), reference: { key: 'warlock-the genie', name: 'the Genie' } };
const KEYS = ['warlock-the hexblade', 'warlock-the fiend', 'rogue-swashbuckler', 'ranger-gloom stalker', 'druid-circle of the stars', 'paladin-oath of vengeance'];
const finding = (level: number) => ({ level, verdict: 'weak', finding: 'f', comparison: 'c', advice: 'a' });

describe('balance feedback', () => {
  it('asks Claude to pick across classes, from the published subclasses, with the reference', () => {
    const p = selectPrompt(design, official);
    expect(p).toContain('The builder chose the Genie as a reference');
    expect(p).toContain('cleric-twilight domain | Twilight Domain | Cleric');
    // no books in the list, and the rule that every book counts the same
    expect(p).not.toMatch(/\| Cleric \|/);
    expect(p).toContain('Every published book counts the same');
    expect(p).toContain('do not stay within the Warlock');
    for (const f of design.features) expect(p).toContain(`Level ${f.level}, ${f.name}`);
  });

  it('keeps only published subclasses, always with the reference, without the outliers, at most ten', () => {
    const sel = parseSelection(JSON.stringify({ keys: [...KEYS, 'made-up subclass', 'cleric-twilight domain'], outliers: ['cleric-twilight domain', 'Peace Domain'] }), design, official)!;
    expect(sel.subclasses.map((s) => s.key)).toEqual(['warlock-the genie', ...KEYS]);
    expect(sel.outliers[0]).toContain('Twilight Domain (Cleric');
    expect(sel.outliers[1]).toBe('Peace Domain');
    const many = official.slice(0, 30).map((s) => s.key);
    expect(parseSelection(JSON.stringify({ keys: many }), design, official)!.subclasses).toHaveLength(10);
    // too few to compare with, or no JSON: unusable
    expect(parseSelection(JSON.stringify({ keys: KEYS.slice(0, 3) }), design, official)).toBeNull();
    expect(parseSelection('I would compare it with the Hexblade.', design, official)).toBeNull();
  });

  it('gives Claude the real sheet text of the selection and the decided yardstick', () => {
    const sel = parseSelection(JSON.stringify({ keys: KEYS, outliers: ['cleric-twilight domain'] }), design, official)!;
    const p = judgePrompt(design, sel, [6, 10, 14], 'nl', false);
    expect(p).toContain("## the Genie (Warlock) (the builder's reference)");
    expect(p).toContain('Do not mention books in the feedback.');
    expect(p).not.toContain("## the Hexblade (Warlock, Xanathar");
    const hex = official.find((s) => s.key === 'warlock-the hexblade')!;
    for (const f of hex.features.filter((x) => !x.perLevel)) expect(p).toContain(f.text.replace(/\n/g, ' / '));
    expect(p).toContain('Unearthed Arcana does not count');
    expect(p).toContain('Only speak when you are sure');
    expect(p).toContain('Left out as outliers, not part of the yardstick: Twilight Domain');
    expect(p).toContain('Judge these levels only: 6, 10, 14.');
    expect(judgePrompt(design, sel, [1, 6, 10, 14], 'en', true)).toContain('Judge the whole progression from level 1 to 20');
  });

  it('takes findings for the levels asked only, and refuses a malformed answer', () => {
    expect(parseFindings(JSON.stringify({ findings: [finding(1), finding(10), finding(6)] }), [6, 10], false)!.map((f) => f.level)).toEqual([6, 10]);
    expect(parseFindings(JSON.stringify({ findings: [finding(7)] }), [1, 6], true)!.map((f) => f.level)).toEqual([7]);
    expect(parseFindings('{"findings": []}', [1], false)).toEqual([]);
    expect(parseFindings(JSON.stringify({ findings: [{ level: 6, verdict: 'fine', finding: 'f', comparison: 'c', advice: 'a' }] }), [6], false)).toBeNull();
    expect(parseFindings(JSON.stringify({ findings: [{ level: 6, verdict: 'strong', finding: 'f' }] }), [6], false)).toBeNull();
    expect(parseFindings('It looks fine to me.', [6], false)).toBeNull();
  });

  it('judges a level and every level above it, leaves lower levels alone, and lets changed levels lapse', async () => {
    const levels = levelsFrom(design, 1);
    const from = levels[1];
    const asked: string[] = [];
    const ask = async (p: string) => {
      asked.push(p);
      return p.includes('First pick') ? JSON.stringify({ keys: KEYS }) : JSON.stringify({ findings: [finding(from), finding(levels[0])] });
    };
    const out = await judgeFrom(design, from, official, ask, 'en', () => design);
    if (!out.ok) throw new Error('no outcome');
    expect(asked).toHaveLength(2);
    expect(Object.keys(out.draft.balance!.levels!).map(Number)).toEqual(levels.slice(1));
    expect(checkAt(out.draft, from)!.findings).toHaveLength(1);
    expect(checkAt(out.draft, levels[0])).toBeUndefined();
    expect(checkAt(out.draft, levels[2])!.findings).toEqual([]);
    // the design with the checks in it still fits the schema, and the checks do not count as a change of the design
    expect(SubclassDesignSchema.safeParse(out.draft).success).toBe(true);
    expect(basisAt(out.draft, 20)).toBe(basisAt(design, 20));
    // a change at a level makes the checks of that level and up lapse; the levels below keep theirs
    const i = out.draft.features.findIndex((f) => f.level === levels[2]);
    const changed = { ...out.draft, features: out.draft.features.map((f, n) => (n === i ? { ...f, description: [...f.description, 'One more rule'] } : f)) };
    expect(checkAt(changed, from)).toBeDefined();
    expect(checkAt(changed, levels[2])).toBeUndefined();
    // the conversation notes are no change
    const noted = { ...out.draft, features: out.draft.features.map((f) => ({ ...f, wizard: { turns: [], confirmed: true } })) };
    expect(checkAt(noted, levels[2])).toBeDefined();
  });

  it('checks the whole progression in one go, and reports an unusable answer', async () => {
    const ask = async (p: string) => (p.includes('First pick') ? JSON.stringify({ keys: KEYS }) : JSON.stringify({ findings: [finding(7)] }));
    const out = await judgeWhole(design, official, ask, 'nl', () => design);
    if (!out.ok) throw new Error('no outcome');
    expect(wholeCheck(out.draft)!.findings.map((f) => f.level)).toEqual([7]);
    expect(wholeCheck(out.draft)!.comparedWith[0]).toContain('the Genie');
    expect(wholeCheck({ ...out.draft, expandedSpells: ['fireball'] })).toBeUndefined();
    expect((await judgeWhole(design, official, async () => 'Sorry.', 'nl', () => design)).ok).toBe(false);
  });
});
