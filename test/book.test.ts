import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { SubclassDesignSchema, type SubclassDesign } from '../src/design.js';
import { bookProblems, ordinal, renderBookHtml } from '../src/render/book.js';
import { approve, partsOf } from '../src/approval.js';

const fresh = (): SubclassDesign => SubclassDesignSchema.parse(JSON.parse(fs.readFileSync(new URL('../examples/test-patron.json', import.meta.url), 'utf8')));
const fontsDir = path.resolve('assets/fonts');
const html = (d: SubclassDesign) => renderBookHtml(d, { fontsDir, spellLevel: (s) => ({ 'faerie fire': 1, hex: 1, blur: 2, darkness: 2 } as Record<string, number>)[s] });
// The pdf needs WeasyPrint (Python) and, for the font check, pdffonts (poppler); CI installs both
const hasWeasyPrint = (() => { try { execFileSync('python3', ['-c', 'import weasyprint']); execFileSync('pdffonts', ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } })();

describe('the subclass as a book document', () => {
  it('needs a book text for the subclass and every part, and names what is missing', () => {
    const d = fresh();
    expect(bookProblems(d)).toEqual([]);
    const { bookIntro: _, ...noIntro } = d;
    const bare = { ...noIntro, features: d.features.map((f, i) => (i === 2 ? { ...f, book: undefined } : f)), invocations: d.invocations!.map((v, i) => (i === 0 ? { ...v, book: undefined } : v)) };
    expect(bookProblems(bare as SubclassDesign)).toEqual(['the subclass has no opening text (bookIntro)', 'feature Test Ward has no book text', 'invocation Test Bond has no book text']);
  });

  it('opens with the name, the flavour and the features table, then every feature with its level line and its creatures', () => {
    const d = fresh();
    const h = html(d);
    expect(h).toContain('<h1>The Test Patron</h1>');
    expect(h).toContain('<caption>Test Patron Features</caption>');
    expect(h).toContain('<td class="c">6th</td><td>Test Ward, Test Echo</td>');
    let at = h.indexOf('<h1>');
    for (const f of d.features) {
      const i = h.indexOf(`<h3>${f.name}</h3>\n<div class="level">${ordinal(f.level)}-level Test Patron feature</div>`);
      expect(i, f.name).toBeGreaterThan(at);
      at = i;
    }
    expect(h).toContain('<h4>Test Shade</h4>');
    expect(h).toContain('<caption>Test Patron Expanded Spells</caption>');
    expect(h).toContain('<td class="c">2nd</td><td><i>blur</i>, <i>darkness</i></td>');
  });

  it('puts the class options after the subclass: pacts, invocations with their prerequisites, spells and companion rules', () => {
    const h = html(fresh());
    const order = ['Pact Boon Option', '<h2>Pact of the Test</h2>', 'Eldritch Invocation Options', 'Prerequisite: 5th level, Pact of the Test', 'Prerequisite: The Test Patron patron', 'Spells', '<div class="level">1st-level evocation</div>', 'Companion Rules', '<h3>Test Thrall</h3>'];
    let at = h.indexOf('<h3>Test Mastery</h3>');
    for (const o of order) { const i = h.indexOf(o, at); expect(i, o).toBeGreaterThan(at); at = i; }
  });

  it('sets leads, italics and flavour as in the books, and escapes the rest', () => {
    const h = html(fresh());
    expect(h).toContain('<p><span class="lead">Dawn.</span> You gain proficiency with Persuasion.</p>');
    expect(h).toContain('<p class="flavour">Every test begins with a gift.</p>');
    expect(h).toContain('<i>thorough</i>');
    expect(h).toContain('odd &lt; &gt; &amp; characters');
  });

  it.skipIf(!hasWeasyPrint)('makes the pdf only when every part is approved and has its book text, with the fonts of the repository', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'book-'));
    const run = (file: string) => { try { return { code: 0, out: execFileSync('npx', ['tsx', 'scripts/subclass.ts', 'build-pdf', file, dir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; } catch (e: any) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };
    const d = fresh();
    const partly = path.join(dir, 'partly.json');
    fs.writeFileSync(partly, JSON.stringify(approve(d, ['subclass']).design));
    const refused = run(partly);
    expect(refused.code).toBe(1);
    expect(refused.out).toContain('[proposal] Feature Test Gift (level 1)');
    const full = path.join(dir, 'full.json');
    fs.writeFileSync(full, JSON.stringify(approve(d, partsOf(d).map((p) => p.key)).design));
    const r = run(full);
    expect(r.out).toContain('Built');
    const pdf = fs.readFileSync(path.join(dir, 'The Test Patron.pdf'));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    // Only the two fonts of the repository, embedded; no fallback font from the machine
    const fonts = execFileSync('pdffonts', [path.join(dir, 'The Test Patron.pdf')], { encoding: 'utf8' }).split('\n').slice(2).filter(Boolean).map((l) => l.split(/\s+/)[0].replace(/^[A-Z]{6}\+/, ''));
    expect(fonts.length).toBeGreaterThan(0);
    expect(fonts.every((f) => /^(Body|Head)(-|$)/.test(f)), fonts.join(', ')).toBe(true);
  }, 300_000);
});
