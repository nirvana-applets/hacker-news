import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  suite: { type: "string" }, device: { type: "string" }, application: { type: "string" },
}});
const { MOKSHA_HOME: home, ANDROID_HOME: sdk, ANDROID_SERIAL: serial } = process.env;
if (!home || !sdk || !serial || !/^emulator-\d+$/.test(serial) || values.device !== serial ||
    values.application !== "computer.nirvana.moksha.dev" || values.suite !== "hn") {
  throw Error("Use the assigned emulator, Dev application, hn suite and local SDK paths.");
}
const run = (file, args) => execFileSync(file, args, { stdio: "inherit" });
const fixture = "app.moksha.a0c2ab77babcbf67947cc.fixture.dev";
function requireEmptySlots() {
  const packages = execFileSync(resolve(sdk, "platform-tools/adb"),
    ["-s", serial, "shell", "pm", "list", "packages", fixture], { encoding: "utf8" }).trim();
  if (packages) throw Error("The fixture slots are occupied. Refusing to alter an existing install.");
}
requireEmptySlots();
for (const script of ["verify:source", "build"]) run("npm", ["run", script]);
const metadata = JSON.parse(readFileSync("android/build/outputs/apk/developer/output-metadata.json", "utf8"));
if (metadata.applicationId !== "app.moksha.a0c2ab77babcbf67947cc.dev" || metadata.elements[0].versionName !== "0.7.0")
  throw Error("Unexpected applet identity or version.");
const apk = resolve("android/build/outputs/apk/developer", metadata.elements[0].outputFile);
const asset = name => execFileSync("unzip", ["-p", apk, "assets/moksha-services/" + name], { maxBuffer: 32 * 1024 * 1024 });
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const checked = hash(readFileSync("android/build/generated/services/moksha-services/library.wasm"));
if (hash(asset("library.wasm")) !== checked || asset("library.wasm.sha256").toString() !== checked)
  throw Error("The APK must include the checked service and its digest.");
requireEmptySlots();
run(resolve(home, "android/gradlew"), ["-p", "android", "--max-workers=2", "connectedFixtureAndroidTest"]);
requireEmptySlots();
