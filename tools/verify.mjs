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
const { MOKSHA_RUNTIME_APK: runtimeApk, ANDROID_HOME: sdk, ANDROID_SERIAL: serial } = process.env;
const cli = resolve('node_modules/@nirvanacp/cli');
if (!sdk || !serial || !/^emulator-\d+$/.test(serial) || values.device !== serial ||
    values.application !== 'computer.nirvana.moksha.dev' || values.suite !== 'hn') {
  throw Error('Use the assigned emulator, Dev application, hn suite and Android SDK path.');
}
const { runtimeMatrix } = await import(pathToFileURL(resolve(cli, 'tools/applet/runtime-matrix.mjs')));
const modes = runtimeMatrix({ supported: ['embedded', 'shared'],
  purpose: values.release ? 'release' : 'development', runtime: values.runtime });
if (modes.includes('shared') && !runtimeApk) throw Error('Set MOKSHA_RUNTIME_APK to the matching Moksha (Dev) APK');
if (values.release && !/^[0-9a-f]{64}$/.test(process.env.MOKSHA_RUNTIME_RELEASE_SHA256 ?? ''))
  throw Error('Set MOKSHA_RUNTIME_RELEASE_SHA256 to 64 lowercase hexadecimal digits without separators');
const run = (file, args) => execFileSync(file, args, { stdio: 'inherit' });
const adb = (...args) => execFileSync(resolve(sdk, 'platform-tools/adb'), ['-s', serial, ...args],
  { encoding: 'utf8', timeout: 120000 }).trim();
const service = 'computer.nirvana.moksha.dev';
function requireEmpty(...ids) {
  const packages = adb('shell', 'pm', 'list', 'packages', '-u').split(/\r?\n/);
  if (!packages.includes('package:android') || ids.some(id => packages.includes('package:' + id)))
    throw Error('The fixture slots are occupied or unavailable. Refusing to alter an existing install.');
}
run('npm', ['run', 'verify:source']);
const runtime = modes.length === 2 ? 'all' : modes[0];
run('npm', ['run', 'build', '--', '--runtime', runtime]);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function inspect(flavor, id, buildType, artifact) {
  const checked = hash(readFileSync('android/build/generated/services/moksha-services/library.wasm'));
  const folder = resolve('android/build/outputs/apk', flavor, buildType);
  const metadata = JSON.parse(readFileSync(resolve(folder, 'output-metadata.json')));
  if (metadata.applicationId !== id + ({ developer: '.dev', fixture: '.fixture.dev', release: '' })[buildType] || metadata.elements.length !== 1 ||
      metadata.elements[0].versionCode !== 1 || metadata.elements[0].versionName !== '0.7.1') throw Error('Unexpected applet identity or version');
  const apk = resolve(folder, metadata.elements[0].outputFile);
  const asset = name => execFileSync('unzip', ['-p', apk, 'assets/moksha-services/' + name], { maxBuffer: 32 * 1024 * 1024 });
  if (hash(asset('library.wasm')) !== checked || asset('library.wasm.sha256').toString() !== checked)
    throw Error('The APK must include the checked service and its digest');
  if (artifact && (artifact.apk !== apk || artifact.sha256 !== hash(readFileSync(apk)) ||
      artifact.applicationId !== id || artifact.buildType !== buildType ||
      artifact.runtimeCertificateSha256 !== (flavor === 'lite' ? process.env.MOKSHA_RUNTIME_RELEASE_SHA256 : null))) throw Error('Release report and APK differ');
}
const tests = [...readFileSync('android/src/androidTest/java/applet/InteractionTest.kt', 'utf8')
  .matchAll(/@Test\s+fun\s+(\w+)\(/g)].map(match => match[1]).sort();
if (!tests.length) throw Error('No product interaction tests found');
for (const mode of modes) {
  const shared = mode === 'shared';
  const flavor = shared ? 'lite' : 'standalone';
  const id = 'app.moksha.a0c2ab77babcbf67947cc' + (shared ? '.lite' : '');
  const fixture = id + '.fixture.dev';
  inspect(flavor, id, 'developer');
  requireEmpty(fixture, fixture + '.test', ...(shared ? [service] : []));
  if (shared) {
    const actual = execFileSync(resolve(sdk, 'cmdline-tools/latest/bin/apkanalyzer'),
      ['manifest', 'application-id', runtimeApk], { encoding: 'utf8' }).trim();
    if (actual !== service || !adb('install', '--no-incremental', '-R', runtimeApk).endsWith('Success'))
      throw Error('Could not install the disposable Moksha (Dev)');
  }
  let failure;
  try {
    const start = Date.now();
    run(resolve(cli, 'android/gradlew'), ['-p', 'android', '--max-workers=2',
      'connected' + (shared ? 'Lite' : 'Standalone') + 'FixtureAndroidTest']);
    inspect(flavor, id, 'fixture');
    const results = 'android/build/outputs/androidTest-results/connected';
    const files = readdirSync(results, { recursive: true }).filter(name => name.endsWith('.xml') &&
      name.includes('TEST-') && statSync(resolve(results, name)).mtimeMs >= start);
    if (files.length !== 1) throw Error('Expected one fresh fixture report');
    const report = readFileSync(resolve(results, files[0]), 'utf8');
    const cases = [...report.matchAll(/<testcase\b[^>]*?\bname="([^"]+)"/g)].map(match => match[1]).sort();
    if (cases.join() !== tests.join() || /<(failure|error|skipped)\b/.test(report)) throw Error('Incomplete fixture run');
    console.log(JSON.stringify({ mode, cases }));
  } catch (error) {
    failure = error;
  } finally {
    if (shared) {
      try {
        if (!adb('uninstall', service).endsWith('Success')) throw Error('Moksha (Dev) cleanup failed');
      } catch (error) {
        if (failure) throw new AggregateError([failure, error], 'Fixture and cleanup both failed');
        throw error;
      }
    }
  }
  if (failure) throw failure;
  requireEmpty(fixture, fixture + '.test');
}
if (values.release) {
  run('npm', ['run', 'prebuild']);
  const output = execFileSync(process.execPath, [resolve(cli, 'bin/moksha.mjs'),
    'applet', 'build', 'android', '--release', '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  const { artifacts } = JSON.parse(output).result;
  if (artifacts.length !== modes.length) throw Error('Wrong release artifact count');
  for (const mode of modes) {
    const artifact = artifacts.find(item => item.runtime === mode);
    if (!artifact) throw Error('Missing release APK for ' + mode);
    const lite = mode === 'shared';
    inspect(lite ? 'lite' : 'standalone', 'app.moksha.a0c2ab77babcbf67947cc' + (lite ? '.lite' : ''), 'release', artifact);
  }
}
