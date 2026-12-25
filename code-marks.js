const START = /^\s*(?:\/\/|\/\*|<!--|#|--)\s*$/;
const END = /^\s*(?:\*\/|-->)\s*$/;

/**
 * Makes one piece of a comment such as `// [!code ++]`. The theme colors its slashes apart from the rest, and
 * Shiki's own transformers only look for a mark within one piece. Goes before them.
 */
export const wholeMarks = {
  name: "whole-marks",
  tokens(lines) {
    for (const line of lines) {
      const at = line.findIndex(({ content }) => /^\s*\[!code /.test(content));
      if (at < 1 || !START.test(line[at - 1].content)) continue;
      const count = line[at + 1] && END.test(line[at + 1].content) ? 3 : 2;
      const parts = line.slice(at - 1, at - 1 + count);
      const content = parts.map((part) => part.content).join("");
      line.splice(at - 1, count, {
        ...parts[1],
        content,
        offset: parts[0].offset,
      });
    }
  },
};
