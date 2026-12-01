// Downloads the document-level JavaScript of MPMB's Character Record Sheet at a pinned tag.
// The code is GPL-3.0 licensed, so it is fetched into .cache/ for testing and never committed here.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const MPMB_REPO = 'https://github.com/morepurplemorebetter/MPMBs-Character-Record-Sheet';
export const MPMB_TAG = process.env.MPMB_TAG || 'v14.2.0';

// MPMB's add-on script with all published WotC content (PHB, XGtE, TCoE, ...), as a user loads it into the sheet.
// Each release of the imports repository targets one sheet version.
export const WOTC_REPO = 'https://github.com/safety-orange/Imports-for-MPMB-s-Character-Sheet';
export const WOTC_FOR_SHEET = {
  'v13.2.3': { tag: 'v1.10.1', file: 'WotC material/all_WotC_published.js' },
  'v14.2.0': { tag: 'v2.1.0', file: 'WotC 5e/all_WotC_5e_published.js' },
};

export function fetchWotc(sheetTag = MPMB_TAG) {
  const target = WOTC_FOR_SHEET[sheetTag];
  if (!target) throw new Error(`No WotC content release mapped for sheet ${sheetTag}`);
  const dir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '.cache', 'wotc', target.tag);
  const file = path.join(dir, target.file);
  if (fs.existsSync(file)) return file;
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'inherit' });
  git('init', '-q');
  git('remote', 'add', 'origin', WOTC_REPO);
  git('sparse-checkout', 'set', '--no-cone', target.file);
  git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', 'tag', target.tag);
  git('checkout', '-q', 'FETCH_HEAD');
  return file;
}

export function mpmbDir(tag = MPMB_TAG) {
  return path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '.cache', 'mpmb', tag);
}

export function fetchMpmb(tag = MPMB_TAG) {
  const dir = mpmbDir(tag);
  if (fs.existsSync(path.join(dir, '_functions', 'FunctionsImport.js'))) return dir;
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'inherit' });
  git('init', '-q');
  git('remote', 'add', 'origin', MPMB_REPO);
  git('sparse-checkout', 'set', '_functions', '_variables', 'additional content/Subclasses');
  git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', 'tag', tag);
  git('checkout', '-q', 'FETCH_HEAD');
  return dir;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  console.log('MPMB code available in', fetchMpmb());
  console.log('WotC content available in', fetchWotc());
}
