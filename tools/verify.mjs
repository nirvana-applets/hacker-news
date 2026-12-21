import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  suite: { type: 'string' }, device: { type: 'string' }, application: { type: 'string' },
  runtime: { type: 'string' }, release: { type: 'boolean' },
}});
const { MOKSHA_HOME: home, ANDROID_HOME: sdk, ANDROID_SERIAL: serial } = process.env;
if (!home || !sdk || !serial || !/^emulator-\d+$/.test(serial) || values.device !== serial ||
    values.application !== 'computer.nirvana.moksha.dev' || values.suite !== 'hn') {
  throw Error('Use the assigned emulator, Dev application, hn suite and local SDK paths.');
}
const { runtimeMatrix } = await import(pathToFileURL(resolve(home, 'packages/cli/tools/applet/runtime-matrix.mjs')));
const modes = runtimeMatrix({ supported: ['embedded', 'shared'],
  purpose: values.release ? 'release' : 'development', runtime: values.runtime });
const run = (file, args) => execFileSync(file, args, { stdio: 'inherit' });
const adb = (...args) => execFileSync(resolve(sdk, 'platform-tools/adb'), ['-s', serial, ...args],
  { encoding: 'utf8', timeout: 120000 }).trim();
const service = 'computer.nirvana.moksha.runtime.dev';
function requireEmpty(...ids) {
  const packages = adb('shell', 'pm', 'list', 'packages', '-u').split(/\r?\n/);
  if (!packages.includes('package:android') || ids.some(id => packages.includes('package:' + id)))
    throw Error('The fixture slots are occupied or unavailable. Refusing to alter an existing install.');
}
run('npm', ['run', 'verify:source']);
const runtime = modes.length === 2 ? 'all' : modes[0];
run('npm', ['run', 'build', '--', '--runtime', runtime]);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const checked = hash(readFileSync('android/build/generated/services/moksha-services/library.wasm'));
const tests = [...readFileSync('android/src/androidTest/java/applet/InteractionTest.kt', 'utf8')
  .matchAll(/@Test\s+fun\s+(\w+)\(/g)].map(match => match[1]).sort();
if (!tests.length) throw Error('No product interaction tests found');
for (const mode of modes) {
  const shared = mode === 'shared';
  const flavor = shared ? 'lite' : 'standalone';
  const id = 'app.moksha.a0c2ab77babcbf67947cc' + (shared ? '.lite' : '');
  const fixture = id + '.fixture.dev';
  const folder = resolve('android/build/outputs/apk', flavor, 'developer');
  const metadata = JSON.parse(readFileSync(resolve(folder, 'output-metadata.json')));
  if (metadata.applicationId !== id + '.dev' || metadata.elements.length !== 1 ||
      metadata.elements[0].versionName !== '0.7.0') throw Error('Unexpected applet identity or version');
  const apk = resolve(folder, metadata.elements[0].outputFile);
  const asset = name => execFileSync('unzip', ['-p', apk, 'assets/moksha-services/' + name], { maxBuffer: 32 * 1024 * 1024 });
  if (hash(asset('library.wasm')) !== checked || asset('library.wasm.sha256').toString() !== checked)
    throw Error('The APK must include the checked service and its digest');
  requireEmpty(fixture, fixture + '.test', ...(shared ? [service] : []));
  if (shared) {
    const runtimeApk = resolve(home, 'android/runtime-service/build/outputs/apk/developer/runtime-service-developer.apk');
    const actual = execFileSync(resolve(sdk, 'cmdline-tools/latest/bin/apkanalyzer'),
      ['manifest', 'application-id', runtimeApk], { encoding: 'utf8' }).trim();
    if (actual !== service || !adb('install', '--no-incremental', '-R', runtimeApk).endsWith('Success'))
      throw Error('Could not install the disposable runtime');
  }
  try {
    const start = Date.now();
    run(resolve(home, 'android/gradlew'), ['-p', 'android', '--max-workers=2',
      'connected' + (shared ? 'Lite' : 'Standalone') + 'FixtureAndroidTest']);
    const results = 'android/build/outputs/androidTest-results/connected';
    const files = readdirSync(results, { recursive: true }).filter(name => name.endsWith('.xml') &&
      name.includes('TEST-') && statSync(resolve(results, name)).mtimeMs >= start);
    if (files.length !== 1) throw Error('Expected one fresh fixture report');
    const report = readFileSync(resolve(results, files[0]), 'utf8');
    const cases = [...report.matchAll(/<testcase\b[^>]*?\bname="([^"]+)"/g)].map(match => match[1]).sort();
    if (cases.join() !== tests.join() || /<(failure|error|skipped)\b/.test(report)) throw Error('Incomplete fixture run');
    console.log(JSON.stringify({ mode, cases }));
  } finally {
    if (shared && !adb('uninstall', service).endsWith('Success')) throw Error('Runtime cleanup failed');
  }
  requireEmpty(fixture, fixture + '.test');
}
if (values.release) run('npm', ['run', 'build', '--', '--release']);
