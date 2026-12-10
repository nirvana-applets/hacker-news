// The per-discussion count of shown thread parts that Back restores.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createPartCounts } from "../src/data/parts.ts";

test("a discussion keeps the parts it showed, and an unknown one starts at the first", () => {
  const counts = createPartCounts(3);
  assert.equal(counts.get("item?id=1"), 1);
  assert.equal(counts.get(null), 1);
  counts.set("item?id=1", 4);
  assert.equal(counts.get("item?id=1"), 4);
  counts.set("item?id=1", 1);
  assert.equal(counts.get("item?id=1"), 1);
});

test("only the most recently shown discussions keep a count", () => {
  const counts = createPartCounts(2);
  counts.set("a", 2);
  counts.set("b", 3);
  counts.set("a", 5);
  counts.set("c", 2);
  assert.equal(counts.get("b"), 1);
  assert.equal(counts.get("a"), 5);
  assert.equal(counts.get("c"), 2);
  counts.clear();
  assert.equal(counts.get("a"), 1);
});
