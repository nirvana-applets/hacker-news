// How the applet opens outside links and names their sites.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openableUrl } from "../src/model.ts";

test("a plain http link opens as https, and every other link as it is", () => {
  assert.equal(openableUrl("http://example.com/about?x=1#top"), "https://example.com/about?x=1#top");
  assert.equal(openableUrl("HTTP://example.com/"), "https://example.com/");
  assert.equal(openableUrl("https://example.com/"), "https://example.com/");
  assert.equal(openableUrl("https://news.ycombinator.com/item?id=1"), "https://news.ycombinator.com/item?id=1");
  assert.equal(openableUrl("mailto:someone@example.com"), "mailto:someone@example.com");
});
