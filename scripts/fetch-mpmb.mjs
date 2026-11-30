// Downloads the document-level JavaScript of MPMB's Character Record Sheet at a pinned tag.
// The code is GPL-3.0 licensed, so it is fetched into .cache/ for testing and never committed here.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const MPMB_REPO = 'https://github.com/morepurplemorebetter/MPMBs-Character-Record-Sheet';
export const MPMB_TAG = process.env.MPMB_TAG || 'v13.2.3';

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
}
