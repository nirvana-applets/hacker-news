import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const home = process.env.MOKSHA_HOME;
if (!home) throw Error('Set MOKSHA_HOME to the local SDK checkout.');
const service = resolve(process.env.MOKSHA_SERVELETS_DIR || '../../servelets', 'bookmarks');
if (execFileSync('git', ['status', '--porcelain', '--', '.'], { cwd: service, encoding: 'utf8' }).trim()) {
  throw Error('Build bookmarks from a clean checkout.');
}
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: service, encoding: 'utf8' }).trim();
if (head !== 'bd6ea259bb336ace86ea8847c95c15c44d6cce6f') throw Error('Unexpected bookmarks source revision.');
execFileSync(process.execPath, [resolve(home, 'cli/bin/moksha.mjs'), 'servelet', 'check', service],
  { stdio: 'inherit' });
const assets = resolve('android/build/generated/services/moksha-services');
mkdirSync(assets, { recursive: true });
const modulePath = resolve(service, 'dist/servelet.wasm');
const digest = createHash('sha256').update(readFileSync(modulePath)).digest('hex');
copyFileSync(modulePath, resolve(assets, 'library.wasm'));
writeFileSync(resolve(assets, 'library.wasm.sha256'), digest);
