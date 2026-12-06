import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { approvalStatus, approve, fingerprint, partsOf } from '../src/approval.js';
import { readDesign, renderMpmb } from '../src/render/mpmb.js';

const fresh = (): SubclassDesign => SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(new URL('../examples/test-patron.json', import.meta.url), 'utf8')));
const statusOf = (d: SubclassDesign, key: string) => approvalStatus(d).find((p) => p.key === key)!.status;
const approveAll = (d: SubclassDesign) => approve(d, partsOf(d).map((p) => p.key)).design;

describe('approval per part', () => {
  it('lists the subclass, every feature, the pacts, invocations, new spells and companion rules as parts', () => {
    const d = fresh();
    const keys = partsOf(d).map((p) => p.key);
    expect(keys[0]).toBe('subclass');
    for (const f of d.features) expect(keys).toContain(`features:${f.name.toLowerCase()}`);
    for (const x of [...d.pacts!.map((p) => `pacts:${p.name}`), ...d.invocations!.map((v) => `invocations:${v.name}`), ...d.newSpells!.map((s) => `newSpells:${s.name}`), ...d.companionTemplates!.map((t) => `companionTemplates:${t.name}`)]) {
      expect(keys).toContain(x.replace(/:(.*)$/, (_, n) => `:${n.toLowerCase()}`));
    }
    expect(approvalStatus(d).every((p) => p.status === 'proposal')).toBe(true);
  });

  it('approves a part by key, label or bare name, and refuses a name that is not one part', () => {
    const d = fresh();
    const r = approve(d, ['subclass', 'Feature Test Ward (level 6)', 'test gift', 'Nothing Like It']);
    expect(r.unknown).toEqual(['Nothing Like It']);
    for (const k of ['subclass', 'features:test ward', 'features:test gift']) expect(statusOf(r.design, k)).toBe('approved');
    expect(statusOf(r.design, 'features:test echo')).toBe('proposal');
  });

  it('lets an approval lapse when the part changes afterwards, and keeps it when only the wizard\'s notes change', () => {
    const d = approve(fresh(), ['Test Gift', 'Test Spark']).design;
    const notesOnly = { ...d, features: d.features.map((f) => (f.name === 'Test Gift' ? { ...f, wizard: { turns: [{ role: 'builder' as const, text: 'ok' }], confirmed: true } } : f)) };
    expect(statusOf(notesOnly, 'features:test gift')).toBe('approved');
    const edited = { ...d, features: d.features.map((f) => (f.name === 'Test Gift' ? { ...f, description: [...f.description.slice(0, -1), 'One word changed'] } : f)) };
    expect(statusOf(edited, 'features:test gift')).toBe('changed since approval');
    const inv = { ...d, invocations: d.invocations!.map((v) => (v.name === 'Test Spark' ? { ...v, prerequisites: { level: 7 } } : v)) };
    expect(statusOf(inv, 'invocations:test spark')).toBe('changed since approval');
    expect(statusOf(approve(edited, ['Test Gift']).design, 'features:test gift')).toBe('approved');
  });

  it('drops the approval of a part that is renamed, so the new name is a proposal', () => {
    const d = approve(fresh(), ['Test Gift']).design;
    const renamed = { ...d, features: d.features.map((f) => (f.name === 'Test Gift' ? { ...f, name: 'Patron Gift' } : f)) };
    expect(statusOf(renamed, 'features:patron gift')).toBe('proposal');
    expect(approve(renamed, ['subclass']).design.approvals).not.toHaveProperty('features:test gift');
  });

  it('gives the same fingerprint for the same content in any key order', () => {
    expect(fingerprint({ a: 1, b: [1, { c: 2, d: 3 }] })).toBe(fingerprint({ b: [1, { d: 3, c: 2 }], a: 1 }));
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }));
    expect(fingerprint('x')).toMatch(/^[0-9a-f]{28}$/);
  });

  it('keeps the approvals in the exported file', () => {
    const d = approve(fresh(), ['Test Gift']).design;
    expect(readDesign(renderMpmb(d))!.approvals).toEqual(d.approvals);
  });
});

describe('the build of the sheet', () => {
  const run = (...args: string[]) => {
    try {
      return { code: 0, out: execFileSync('npx', ['tsx', 'scripts/subclass.ts', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
    } catch (e: any) {
      return { code: e.status as number, out: `${e.stdout}${e.stderr}` };
    }
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-sheet-'));

  it('refuses while a part is not approved, and names it', () => {
    const file = path.join(dir, 'partly.json');
    const d = approveAll(fresh());
    const edited = { ...d, features: d.features.map((f) => (f.name === 'Test Ward' ? { ...f, description: ['A new text nobody approved'] } : f)) };
    fs.writeFileSync(file, JSON.stringify(edited));
    const r = run('build-sheet', file, dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain('[changed since approval] Feature Test Ward (level 6)');
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.js'))).toEqual([]);
  });

  it('builds and checks the sheet file once every part is approved', () => {
    const file = path.join(dir, 'approved.json');
    fs.writeFileSync(file, JSON.stringify(approveAll(fresh())));
    const r = run('build-sheet', file, dir);
    expect(r.out).toContain('the check found no problems');
    expect(r.code).toBe(0);
    const built = fs.readFileSync(path.join(dir, 'Warlock - The Test Patron.js'), 'utf8');
    expect(readDesign(built)!.approvals).toEqual(approveAll(fresh()).approvals);
  }, 300_000);

  it('records approvals in an exported file without touching its code', () => {
    const file = path.join(dir, 'export.js');
    const script = renderMpmb(fresh());
    fs.writeFileSync(file, script);
    expect(run('approve', file, 'Test Gift').code).toBe(0);
    const after = fs.readFileSync(file, 'utf8');
    expect(readDesign(after)!.approvals).toHaveProperty('features:test gift');
    const code = (s: string) => s.slice(s.indexOf('\n*/', s.indexOf('mpmb-subclass-wizard:design')));
    expect(code(after)).toBe(code(script));
  });
});
