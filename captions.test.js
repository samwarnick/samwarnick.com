// Run with `node --test captions.test.js`.
import assert from "node:assert/strict";
import { test } from "node:test";
import MarkdownIt from "markdown-it";
import MarkdownItAttrs from "markdown-it-attrs";
import { html5Media } from "markdown-it-html5-media";
import { captions } from "./captions.js";

const md = MarkdownIt({ html: true, breaks: true })
  .use(html5Media)
  .use(MarkdownItAttrs)
  .use(captions);
const html = (text) => md.render(text).replaceAll(/>\s+</g, "><").trim();

test("a caption goes below its photo, and keeps its size", () => {
  assert.equal(
    html('![A cat](/a.jpeg "Tom & <b>Jerry</b>"){width=350}'),
    '<figure><img src="/a.jpeg" alt="A cat" width="350"><figcaption>Tom &amp; &lt;b&gt;Jerry&lt;/b&gt;</figcaption></figure>',
  );
});

test("a video has one too, with its class", () => {
  const video = html('![A cat](/a.mp4 "Tom"){.narrow}');
  assert.match(video, /^<figure class="narrow"><video src="\/a.mp4" controls/);
  assert.match(video, /<figcaption>Tom<\/figcaption><\/figure>$/);
});

test("photos in one paragraph each have their own", () => {
  assert.equal(
    html('![](/a.png "One")\n![](/b.png)\n![](/c.png "Three")'),
    '<figure><img src="/a.png" alt=""><figcaption>One</figcaption></figure>' +
      '<p><img src="/b.png" alt=""></p>' +
      '<figure><img src="/c.png" alt=""><figcaption>Three</figcaption></figure>',
  );
});

test("anything else stays as it was", () => {
  const without = MarkdownIt({ html: true, breaks: true })
    .use(html5Media)
    .use(MarkdownItAttrs);
  for (const text of [
    "![A cat](/a.jpeg)",
    'See ![A cat](/a.jpeg "Tom") here',
    '- ![A cat](/a.jpeg "Tom")',
    '[Link](/a "Title")',
  ]) {
    assert.equal(md.render(text), without.render(text));
  }
});
