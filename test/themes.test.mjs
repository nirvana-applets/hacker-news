// How a theme choice resolves to a token block, and how a stored choice is read.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_CHOICE, mergeChoice, resolveTheme } from "../src/ui/themes.ts";

test("each choice resolves to its token block on a light and on a dark phone", () => {
  const cases = [
    [{ theme: "solarized", solarized: "auto" }, "solarized-light", "solarized-dark"],
    [{ theme: "solarized", solarized: "light" }, "solarized-light", "solarized-light"],
    [{ theme: "solarized", solarized: "dark" }, "solarized-dark", "solarized-dark"],
    [{ theme: "white", solarized: "auto" }, "white", "white"],
    [{ theme: "black", solarized: "auto" }, "black", "black"],
    [{ theme: "white", solarized: "dark" }, "white", "white"],
  ];
  for (const [choice, light, dark] of cases) {
    assert.equal(resolveTheme(choice, false), light);
    assert.equal(resolveTheme(choice, true), dark);
  }
});

test("Auto is light when the phone's mode cannot be read", () => {
  assert.equal(resolveTheme(DEFAULT_CHOICE), "solarized-light");
});

test("nothing stored, or a damaged document, is Solarized Auto", () => {
  assert.deepEqual(DEFAULT_CHOICE, { theme: "solarized", solarized: "auto" });
  for (const stored of [undefined, null, "black", 3, [], {}, { theme: "dusk", solarized: "dim" }]) {
    assert.deepEqual(mergeChoice(stored), DEFAULT_CHOICE);
  }
});

test("a stored choice is kept field by field", () => {
  assert.deepEqual(mergeChoice({ theme: "black", solarized: "dark" }), { theme: "black", solarized: "dark" });
  assert.deepEqual(mergeChoice({ theme: "white" }), { theme: "white", solarized: "auto" });
  assert.deepEqual(mergeChoice({ theme: "light", solarized: "light" }), { theme: "solarized", solarized: "light" });
  assert.deepEqual(mergeChoice({ theme: "black", solarized: "auto", extra: 1 }), { theme: "black", solarized: "auto" });
});
