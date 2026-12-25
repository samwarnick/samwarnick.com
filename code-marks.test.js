import assert from "node:assert/strict";
import { test } from "node:test";
import MarkdownIt from "markdown-it";
import Shiki from "@shikijs/markdown-it";
import {
  transformerNotationDiff,
  transformerNotationWordHighlight,
} from "@shikijs/transformers";
import { wholeMarks } from "./code-marks.js";

const markdown = MarkdownIt().use(
  await Shiki({
    theme: "rose-pine-moon",
    transformers: [
      wholeMarks,
      transformerNotationDiff(),
      transformerNotationWordHighlight(),
    ],
  }),
);
const render = (language, code) =>
  markdown.render(`\`\`\`${language}\n${code}\n\`\`\`\n`);

for (const [language, code] of [
  ["ts", "a(); // [!code ++]"],
  ["swift", "a() // [!code ++]"],
  ["bash", "ls # [!code ++]"],
  ["yml", "a: 1 # [!code ++]"],
  ["css", "a { color: red } /* [!code ++] */"],
  ["html", "<b>a</b> <!-- [!code ++] -->"],
]) {
  test(`a mark in ${language} colors its line and goes away`, () => {
    const html = render(language, code);
    assert.match(html, /class="line diff add"/);
    assert.doesNotMatch(html, /\[!code|\/\/|\/\*|\*\/|--&gt;/);
  });
}

test("a word is marked in the line below", () => {
  const html = render("js", "// [!code word:next]\nconst next = 1;");
  assert.match(html, /class="highlighted-word">next</);
});

test("other comments stay", () => {
  const html = render("js", "a(); // not a mark [x]");
  assert.match(html, /not a mark/);
});
