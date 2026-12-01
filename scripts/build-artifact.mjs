// Builds the wizard for a Claude artifact: the web build plus the official content as files next to it,
// because an artifact may not fetch from other sites. Same releases as the tests (sheet v14.2.0, WotC v2.1.0).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const out = 'dist-artifact';
const sheet = '.cache/mpmb/v14.2.0/_variables';
const wotc = '.cache/wotc/v2.1.0/WotC 5e/all_WotC_5e_published.js';
for (const f of [`${sheet}/ListsClasses.js`, `${sheet}/ListsSources.js`, wotc]) {
  if (!fs.existsSync(f)) throw new Error(`${f} missing: run "npm run fetch-mpmb" first`);
}
execSync('npx vite build --outDir ' + out + ' --emptyOutDir', { stdio: 'inherit', env: { ...process.env, GITHUB_SHA: process.env.GITHUB_SHA ?? execSync('git rev-parse HEAD').toString().trim() } });
fs.mkdirSync(path.join(out, 'content'), { recursive: true });
fs.copyFileSync(`${sheet}/ListsClasses.js`, path.join(out, 'content/ListsClasses.js'));
fs.copyFileSync(`${sheet}/ListsSources.js`, path.join(out, 'content/ListsSources.js'));
fs.copyFileSync(wotc, path.join(out, 'content/all_WotC_5e_published.js'));
console.log(fs.readdirSync(out, { recursive: true }).join('\n'));
