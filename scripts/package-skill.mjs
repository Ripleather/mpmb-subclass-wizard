// Packs the subclass-builder skill as a ZIP to upload in Claude (Customize > Skills), for a release.
//   npm run package-skill -- <release tag>     e.g. v1.0.0; the skill then sets up the repository at that tag
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tag = process.argv[2] ?? 'main';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-'));
const dest = path.join(tmp, 'mpmb-subclass-builder');
fs.cpSync(path.join(root, 'skills', 'mpmb-subclass-builder'), dest, { recursive: true });
fs.writeFileSync(path.join(dest, 'VERSION'), `${tag}\n`);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const zip = path.join(root, 'dist', 'mpmb-subclass-builder.zip');
fs.rmSync(zip, { force: true });
execFileSync('python3', ['-c', `
import os, sys, zipfile
src, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for d, _, files in os.walk(src):
        for f in sorted(files):
            p = os.path.join(d, f)
            info = zipfile.ZipInfo.from_file(p, os.path.relpath(p, os.path.dirname(src)))
            if f.endswith('.sh'): info.external_attr = 0o100755 << 16
            with open(p, 'rb') as fh: z.writestr(info, fh.read(), zipfile.ZIP_DEFLATED)
`, dest, zip]);
console.log(`Wrote ${path.relative(root, zip)} (repository at ${tag})`);
