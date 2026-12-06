import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = 'skills/mpmb-subclass-builder';
const read = (f: string) => fs.readFileSync(f, 'utf8');
const skillFiles = () => [path.join(dir, 'SKILL.md'), ...fs.readdirSync(path.join(dir, 'references')).map((f) => path.join(dir, 'references', f))];

describe('the subclass-builder skill', () => {
  it('has a valid SKILL.md: its name, and a description Claude can match on', () => {
    const md = read(path.join(dir, 'SKILL.md'));
    const front = /^---\nname: (.+)\ndescription: (.+)\n---\n/.exec(md);
    expect(front, 'frontmatter').toBeTruthy();
    expect(front![1]).toBe('mpmb-subclass-builder');
    expect(front![2].length).toBeLessThanOrEqual(1024);
    expect(front![2]).not.toMatch(/[<>]/);
  });

  it('points to every reference file, and every reference it names exists', () => {
    const md = read(path.join(dir, 'SKILL.md'));
    const named = new Set([...skillFiles().flatMap((f) => [...read(f).matchAll(/`(?:references\/)?([\w-]+\.md)`/g)].map((m) => m[1]))]);
    const present = fs.readdirSync(path.join(dir, 'references'));
    for (const n of named) expect(present, n).toContain(n);
    for (const p of present) expect(md, `SKILL.md names ${p}`).toContain(`references/${p}`);
  });

  it('uses only commands the repository has', () => {
    const scripts = Object.keys(JSON.parse(read('package.json')).scripts);
    const used = new Set(skillFiles().flatMap((f) => [...read(f).matchAll(/npm run (?:-s )?([\w:-]+)/g)].map((m) => m[1])));
    expect(used.size).toBeGreaterThan(5);
    for (const u of used) expect(scripts, `npm run ${u}`).toContain(u);
  });

  it('has a setup script that is valid shell and passes its own checks here', () => {
    execFileSync('bash', ['-n', path.join(dir, 'scripts/setup.sh')]);
    const out = execFileSync('bash', [path.join(dir, 'scripts/setup.sh'), '--check-only'], { encoding: 'utf8' });
    expect(out).toContain('READY (checks only)');
  }, 120_000);

  it('packs into a ZIP with the skill folder at the top, its version and an executable setup script', () => {
    execFileSync('node', ['scripts/package-skill.mjs', 'v9.9.9-test']);
    const listing = execFileSync('python3', ['-c', 'import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); [print(i.filename, oct(i.external_attr >> 16)) for i in z.infolist()]; print(z.read("mpmb-subclass-builder/VERSION").decode())', 'dist/mpmb-subclass-builder.zip'], { encoding: 'utf8' });
    expect(listing).toContain('mpmb-subclass-builder/SKILL.md');
    expect(listing).toMatch(/mpmb-subclass-builder\/scripts\/setup\.sh 0o100755/);
    expect(listing).toContain('v9.9.9-test');
    for (const l of listing.split('\n').filter((x) => x.includes('/'))) expect(l.startsWith('mpmb-subclass-builder/'), l).toBe(true);
    fs.rmSync('dist', { recursive: true, force: true });
  });

  it('has the manual in English and Dutch, each linking to the other, and the README links both', () => {
    const en = read('docs/subclass-builder.md');
    const nl = read('docs/subclass-builder.nl.md');
    expect(en).toContain('](subclass-builder.nl.md)');
    expect(nl).toContain('](subclass-builder.md)');
    const readme = read('README.md');
    expect(readme).toContain('(docs/subclass-builder.md)');
    expect(readme).toContain('(docs/subclass-builder.nl.md)');
  });
});
