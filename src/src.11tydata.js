import { socialImageName } from "../scripts/social-image.js";

export default {
  layout: "layouts/base.njk",
  eleventyComputed: {
    hash: (data) => socialImageName(data.title, data.ogImage, data.ogImageTitle !== false),
  },
};
