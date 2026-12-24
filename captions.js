const MEDIA = ["image", "video", "audio"];

/** Shows a title, as in `![Alt text](/media/cat.jpeg "The caption")`, below the photo or video. */
export function captions(md) {
  md.core.ruler.push("captions", ({ tokens, Token }) => {
    for (let i = tokens.length - 3; i >= 0; i--) {
      const [open, inline] = tokens.slice(i);
      // In a list without empty lines, paragraphs are hidden.
      if (open.type !== "paragraph_open" || open.hidden) continue;
      const media = inline.children.filter(({ type }) => MEDIA.includes(type));
      const isOnlyMedia = inline.children.every(
        (child) =>
          MEDIA.includes(child.type) ||
          /^(soft|hard)break$/.test(child.type) ||
          (child.type === "text" && !child.content.trim()),
      );
      if (!isOnlyMedia || !media.some((one) => one.attrGet("title"))) continue;

      const block = (type, tag, nesting) =>
        Object.assign(new Token(type, tag, nesting), { block: true });
      const line = (child) =>
        Object.assign(block("inline", "", 0), {
          content: child.content,
          children: [child],
        });
      const parts = media.flatMap((one) => {
        const title = one.attrGet("title");
        const [type, tag] = title ? ["figure", "figure"] : ["paragraph", "p"];
        const start = block(`${type}_open`, tag, 1);
        start.attrs = open.attrs;
        const end = block(`${type}_close`, tag, -1);
        if (!title) return [start, line(one), end];
        // Or it would show twice, as pointing at the photo shows its title.
        one.attrs = one.attrs.filter(([name]) => name !== "title");
        const text = new Token("text", "", 0);
        text.content = title;
        return [
          start,
          line(one),
          block("figcaption_open", "figcaption", 1),
          line(text),
          block("figcaption_close", "figcaption", -1),
          end,
        ];
      });
      tokens.splice(i, 3, ...parts);
    }
  });
}
