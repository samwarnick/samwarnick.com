import crypto from "node:crypto";

// Bump when the rendered og image changes for the same title/background, so
// files already in `_site/media/og-img` regenerate instead of being reused.
const OG_IMAGE_VERSION = 2;

function hash(title, backgroundImage) {
  const hash = crypto.createHash("sha256");
  hash.update(`${OG_IMAGE_VERSION}-${title}-${backgroundImage}`);
  return hash.digest("hex").substring(0, 8);
}

export default {
  layout: "layouts/base.njk",
  eleventyComputed: {
    hash: (data) => {
      return hash(data.title, data.ogImage);
    },
  },
};
