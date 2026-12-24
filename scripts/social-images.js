// Draws the picture of every page, for when the site moves to another bucket:
//
//   node scripts/social-images.js <folder>
//
// Perfect CMS makes one post's when it publishes it.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import Eleventy from "@11ty/eleventy";
import { socialImage, socialImageName } from "./social-image.js";

const [folder] = process.argv.slice(2);
await mkdir(folder, { recursive: true });
const pages = new Map();
const site = new Eleventy("src", "_site", {
  configPath: ".eleventy.js",
  quietMode: true,
  dryRun: true,
  config: (config) =>
    config.addCollection("socialImages", (all) => {
      for (const { data } of all.getAll()) {
        pages.set(socialImageName(data.title, data.ogImage), data);
      }
      return [];
    }),
});
await site.toJSON();
let failed = 0;
for (const [name, { title, ogImage }] of pages) {
  try {
    await writeFile(join(folder, `${name}.png`), await socialImage(title, ogImage));
  } catch (error) {
    failed++;
    console.error(`${title}: ${error.message}`);
  }
}
console.log(`${pages.size - failed} of ${pages.size}`);
process.exit(failed ? 1 : 0);
