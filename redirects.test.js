// Run with `node --test redirects.test.js`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { feedUrl, oldUrls, redirectsOf } from "./redirects.js";

const site = "https://samwarnick.com";
const page = (url, oldUrl) => ({ url, data: { oldUrl } });
const lines = (...items) => redirectsOf(items).map(({ from, to }) => `${from} ${to}`);

test("one old address, or a list of them", () => {
  assert.deepEqual(oldUrls({}), []);
  assert.deepEqual(oldUrls({ oldUrl: "a" }), ["a"]);
  assert.deepEqual(oldUrls({ oldUrl: ["a", "b"] }), ["a", "b"]);
});

test("every old address leads to the new one, with and without a slash", () => {
  assert.deepEqual(lines(page("/blog/a/", `${site}/2022/11/a`), page("/now/")), ["/2022/11/a /blog/a/"]);
  assert.deepEqual(lines(page("/c/", [`${site}/a/`, `${site}/b/`])), [
    "/a/ /c/",
    "/a /c/",
    "/b/ /c/",
    "/b /c/",
  ]);
});

test("an address that is in use doesn't lead away", () => {
  // Moved back.
  assert.deepEqual(lines(page("/a/", [`${site}/a/`, `${site}/b/`])), ["/b/ /a/", "/b /a/"]);
  // Taken by something new.
  assert.deepEqual(lines(page("/b/", `${site}/a/`), page("/a/")), []);
});

test("what isn't on the site has no redirects", () => {
  assert.deepEqual(lines(page(false, `${site}/a/`)), []);
});

test("a post keeps its name in feeds when it moves", () => {
  assert.equal(feedUrl(page("/blog/a/")), "/blog/a/");
  assert.equal(feedUrl(page("/blog/a/", `${site}/2022/11/a`)), "/blog/a/");
  assert.equal(feedUrl(page("/blog/c/", [`${site}/2022/11/a`, `${site}/blog/a/`, `${site}/blog/b/`])), "/blog/a/");
});
