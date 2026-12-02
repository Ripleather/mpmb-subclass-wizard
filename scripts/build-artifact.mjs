// Builds the wizard for a Claude artifact: the web build plus the official subclasses as one JSON file next to it,
// because an artifact may not fetch from other sites. The list is extracted at build time, with the same code the
// wizard uses, from the releases the tests use (sheet v14.2.0, WotC content v2.1.0).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const out = 'dist-artifact';
const sheet = '.cache/mpmb/v14.2.0/_variables';
const wotc = '.cache/wotc/v2.1.0/WotC 5e/all_WotC_5e_published.js';
const sources = [`${sheet}/ListsClasses.js`, `${sheet}/ListsSources.js`, wotc];
for (const f of sources) if (!fs.existsSync(f)) throw new Error(`${f} missing: run "npm run fetch-mpmb" first`);

const sha = process.env.GITHUB_SHA ?? execSync('git rev-parse HEAD').toString().trim();
execSync(`npx vite build --outDir ${out} --emptyOutDir`, { stdio: 'inherit', env: { ...process.env, GITHUB_SHA: sha } });
execSync(`npx tsx scripts/extract-official.ts ${out}/content/official.json ${sources.map((s) => JSON.stringify(s)).join(' ')}`, { stdio: 'inherit' });
// The attack calculator's data (to check examples of own attack code), from the same releases
const attackSources = ['ListsSources.js', 'ListsClasses.js', 'ListsGear.js', 'ListsSpells.js'].map((f) => `${sheet}/${f}`).concat(wotc);
execSync(`npx tsx scripts/extract-attack-data.ts ${out}/content/attack-data.json ${attackSources.map((s) => JSON.stringify(s)).join(' ')}`, { stdio: 'inherit' });
console.log(fs.readdirSync(out, { recursive: true }).map((f) => `${f}  ${fs.statSync(path.join(out, String(f))).size}`).join('\n'));
