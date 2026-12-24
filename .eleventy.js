import pluginRss from "@11ty/eleventy-plugin-rss";
import lightningCSS from "@11tyrocks/eleventy-plugin-lightningcss";
import { execSync } from "child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, sep } from "node:path";
import { DateTime } from "luxon";

import MarkdownIt from "markdown-it";
import MarkdownItFootnote from "markdown-it-footnote";
import MarkdownItGitHubAlerts from "markdown-it-github-alerts";
import MarkdownItAttrs from "markdown-it-attrs";
import { html5Media } from "markdown-it-html5-media";
import Shiki from "@shikijs/markdown-it";
import { transformerNotationFocus } from "@shikijs/transformers";
import { generateOgImages } from "./scripts/generate-og-images.js";

// The Worker asset layer caps a single file at 25 MiB. Anything over stays in
// the working copy but must not ride the upload — `.assetsignore` (gitignore
// semantics, honored by both alchemy and wrangler) excludes it, so a stray
// large file degrades to "not uploaded" instead of failing the deploy.
const ASSET_SIZE_CAP = 25 * 1024 * 1024;
function writeAssetsIgnore(siteDir) {
  const overCap = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === ".assetsignore") continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (statSync(full).size > ASSET_SIZE_CAP) {
        overCap.push(full.slice(siteDir.length + 1));
      }
    }
  };
  walk(siteDir);

  for (const file of overCap) {
    console.warn(
      `over the 25 MiB asset cap, excluded from upload: /${file}`,
    );
  }
  writeFileSync(
    join(siteDir, ".assetsignore"),
    `${[".DS_Store", ...overCap.map((file) => `/${file}`)].join("\n")}\n`,
  );
}

/** @param {import('@11ty/eleventy/src/UserConfig').default} eleventyConfig */
export default async function (eleventyConfig) {
  const collectionData = {};

  eleventyConfig.setServerPassthroughCopyBehavior("passthrough");

  const siteZone = "America/New_York";

  eleventyConfig.addDateParsing(function (dateValue) {
    if (!dateValue) {
      return;
    }

    // Interpret dates without an explicit offset as wall-clock time in the
    // site's timezone, regardless of the machine/CI timezone. `setZone` only
    // changes the zone of an instant, so it would shift naive dates by the
    // build machine's offset (e.g. 13:16 becomes 13:16 UTC on CI).
    if (dateValue instanceof Date) {
      return DateTime.fromJSDate(dateValue, { zone: siteZone });
    }

    return DateTime.fromISO(dateValue, { zone: siteZone });
  });

  const options = {
    html: true,
    breaks: true,
    linkify: true,
  };

  let markdownLib = MarkdownIt(options)
    .use(
      await Shiki({
        theme: "rose-pine-moon",
        transformers: [transformerNotationFocus()],
      }),
    )
    .use(MarkdownItGitHubAlerts)
    .use(MarkdownItFootnote)
    .use(html5Media)
    .use(MarkdownItAttrs);

  markdownLib.renderer.rules.footnote_anchor = (
    tokens,
    idx,
    options,
    env,
    slf,
  ) => {
    var id = slf.rules.footnote_anchor_name(tokens, idx, options, env, slf);

    if (tokens[idx].meta.subId > 0) {
      id += ":" + tokens[idx].meta.subId;
    }

    return ' <a href="#fnref' + id + '">&#10558;</a>';
  };

  eleventyConfig.setLibrary("md", markdownLib);

  eleventyConfig.addPlugin(lightningCSS);
  eleventyConfig.addPlugin(pluginRss);

  eleventyConfig.addShortcode("timestamp", function () {
    return Date.now();
  });
  eleventyConfig.addShortcode("year", function () {
    return new Date().getFullYear();
  });
  eleventyConfig.addShortcode("youtube", function (url) {
    const youtubeRegex =
      /https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)(?<id>[a-zA-Z0-9_-]{11})(?:.*[?&]t=(?<timestamp>\d+))?/;
    const match = url.match(youtubeRegex);
    if (match) {
      const { id, timestamp } = match.groups;
      return `<lite-youtube videoId="${id}" videoStartAt="${timestamp ?? 0}" posterquality="maxresdefault">
				<a href="${url}" rel="noopener noreferrer">Watch this video on YouTube</a>
			</lite-youtube>`;
    }
  });
  eleventyConfig.addShortcode("tcg-card", function (src, alt, style) {
    return `<tcg-card src="${src}" alt="${alt}" style="${style ?? "width: 300px; margin-inline: auto;"}">
				<img src="${src}" alt="${alt}" style="${style ?? "width: 300px; margin-inline: auto;"}"></img>
				<p>(You're viewing this post somewhere that does not support JS, like RSS. Load this page with JS to interact.)</p>
			</tcg-card>`;
  });
  eleventyConfig.addFilter("replaceWebComponents", function (content) {
    return (
      content
        // Replace lite-youtube with iframe
        .replace(
          /<lite-youtube\s+videoId="([^"]+)"(?:\s+videoStartAt="([^"]+)")?[^>]*>.*?<\/lite-youtube>/gs,
          (match, videoId, startTime) => {
            const startParam = startTime ? `&start=${startTime}` : "";
            return `<iframe src="https://www.youtube.com/embed/${videoId}?feature=oembed${startParam}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
          },
        )
    );
  });
  eleventyConfig.addFilter("toDate", function (value) {
    return new Date(value);
  });
  eleventyConfig.addFilter("formattedDate", function (date) {
    return DateTime.fromJSDate(date, { zone: siteZone }).toLocaleString(
      DateTime.DATE_MED,
    );
  });
  eleventyConfig.addFilter("getAllTags", function (collection) {
    let tagSet = new Set();
    for (let item of collection) {
      (item.data.tags || []).forEach((tag) => tagSet.add(tag));
    }
    return Array.from(tagSet);
  });
  eleventyConfig.addFilter("removeSite", function (url) {
    return url.replace("https://samwarnick.com", "");
  });
  eleventyConfig.addFilter("toGitHub", function (inputPath) {
    return `https://github.com/samwarnick/samwarnick.com/blob/main${inputPath.substring(1)}`;
  });
  eleventyConfig.addFilter("dateToRfc822WithCorrectTz", function (date) {
    return DateTime.fromJSDate(date, { zone: siteZone }).toRFC2822();
  });

  eleventyConfig.addPassthroughCopy("src/assets/fonts");
  eleventyConfig.addPassthroughCopy("src/assets/favicon");
  eleventyConfig.addPassthroughCopy("src/assets/js");
  eleventyConfig.addPassthroughCopy("src/assets/img");
  eleventyConfig.addPassthroughCopy("src/media/og-img-bg");
  eleventyConfig.addPassthroughCopy("src/media/backgrounds");

  if (process.env.ELEVENTY_RUN_MODE !== "build") {
    // Git ignores drafts, but they are worth seeing here.
    eleventyConfig.setUseGitIgnore(false);
    // Copy media to preview drafts correctly
    eleventyConfig.addPassthroughCopy({
      "src/content/blog/_drafts/media": "media",
    });
    // Published media is in R2, where the site's Worker finds it. There is no Worker here, so
    // what isn't on this computer comes from the site.
    const mediaFolders = ["media", "src/media", "src/content/blog/_drafts/media"];
    eleventyConfig.addTransform("media", function (content) {
      if (!String(this.page.outputPath).endsWith(".html")) return content;
      return content.replace(
        /(?<=\s(?:src|srcset|href|poster)=")\/media\/([^"#?]+)/g,
        (link, file) =>
          mediaFolders.some((folder) => existsSync(join(folder, file)))
            ? link
            : `https://samwarnick.com${link}`,
      );
    });
  }

  eleventyConfig.addCollection("posts", function (collectionApi) {
    return collectionApi.getFilteredByGlob("src/content/blog/**/*.md");
  });
  eleventyConfig.addCollection("currentProjects", function (collectionApi) {
    return collectionApi.getFilteredByGlob("src/content/projects/**/*.md");
  });
  eleventyConfig.addCollection("postsByYear", function (collectionApi) {
    const posts = collectionApi.getFilteredByGlob("src/content/blog/**/*.md");
    const yearOf = (post) =>
      DateTime.fromJSDate(post.date, { zone: siteZone }).year;
    const years = posts.map(yearOf);
    const uniqueYears = [...new Set(years)];

    const postByYear = uniqueYears.reduce((acc, year) => {
      const filteredPosts = posts.filter((post) => yearOf(post) === year);

      return [...acc, { year, posts: filteredPosts }];
    }, []);

    return postByYear;
  });
  eleventyConfig.addCollection("Devlog", function (collectionApi) {
    const posts = collectionApi.getFilteredByGlob("src/content/blog/**/*.md");

    return posts.filter((post) => post.data.tags.includes("Devlog"));
  });

  eleventyConfig.addCollection("ogImageData", function (collectionApi) {
    collectionData.ogImageData = collectionApi.getAll().map(({ data }) => ({
      title: data.title,
      // The generator embeds this as the image behind the title.
      backgroundImage: data.ogImage,
      hash: data.hash,
    }));
    return [];
  });

  eleventyConfig.on("eleventy.after", async ({ directories }) => {
    // Published media rides the asset layer: the repo-root tree is the source
    // of truth and `_site/media` is built from it — the seed deploybot used to
    // do on the host, in build order instead of rsync order. Eleventy's
    // passthrough copy can't reach outside the input dir, so this is an
    // explicit copy. It has to land before og-image generation (post media
    // doubles as `ogImage` backgrounds) and before the cap scan below.
    // `_unused` holds retired media kept only in the working copy, so it never
    // ships.
    // `_site/media` mirrors `media/` (minus `_unused`), so clear last build's
    // copy first: renamed or retired media would otherwise be uploaded forever.
    // Keep Eleventy's passthrough dirs (from `src/media`) and the generated og
    // images, which live in the same tree but are not part of the media copy.
    const passthroughMedia = new Set(
      readdirSync("src/media", { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name),
    );
    const builtMedia = join("_site", "media");
    mkdirSync(builtMedia, { recursive: true });
    for (const entry of readdirSync(builtMedia)) {
      if (
        entry === ".DS_Store" ||
        entry === "og-img" ||
        passthroughMedia.has(entry)
      ) {
        continue;
      }
      rmSync(join(builtMedia, entry), { recursive: true, force: true });
    }
    cpSync("media", builtMedia, {
      recursive: true,
      filter: (src) => !src.split(sep).includes("_unused"),
    });
    execSync(`npx pagefind --site _site`, { encoding: "utf-8" });
    await generateOgImages(collectionData.ogImageData);
    writeAssetsIgnore("_site");
    // The worker sets the immutable header on everything it serves, but
    // og-img is deliberately left to the asset layer (no variants to
    // negotiate), and the asset layer sets no Cache-Control of its own.
    // `_headers` restores what the Caddyfile gave every /media response;
    // the platform ignores the file for worker-generated responses, so
    // the two mechanisms never fight.
    writeFileSync(
      join("_site", "_headers"),
      `/media/*\n  Cache-Control: public, max-age=2592000, immutable\n`,
    );
  });

  eleventyConfig.watchIgnores.add("./cli/**");

  return {
    dir: {
      input: "src",
    },
  };
}
