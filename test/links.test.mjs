// How the applet opens outside links and names their sites.
import assert from "node:assert/strict";
import { test } from "node:test";
import { hostOf, openableUrl } from "../src/model.ts";

test("a plain http link opens as https, and every other link as it is", () => {
  assert.equal(openableUrl("http://example.com/about?x=1#top"), "https://example.com/about?x=1#top");
  assert.equal(openableUrl("HTTP://example.com/"), "https://example.com/");
  assert.equal(openableUrl("https://example.com/"), "https://example.com/");
  assert.equal(openableUrl("https://news.ycombinator.com/item?id=1"), "https://news.ycombinator.com/item?id=1");
  assert.equal(openableUrl("mailto:someone@example.com"), "mailto:someone@example.com");
});

test("the bare host drops www and reads nothing from a bad address", () => {
  assert.equal(hostOf("https://www.github.com/someone/thing"), "github.com");
  assert.equal(hostOf("http://blog.example.com/a"), "blog.example.com");
  assert.equal(hostOf(null), null);
  assert.equal(hostOf("not a url"), null);
});
