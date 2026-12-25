import pluginRss from "@11ty/eleventy-plugin-rss";
import lightningCSS from "@11tyrocks/eleventy-plugin-lightningcss";
import { execSync } from "child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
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
import { captions } from "./captions.js";
import { wholeMarks } from "./code-marks.js";
import { feedUrl, oldUrls, redirectsOf } from "./redirects.js";
import {
  transformerNotationDiff,
  transformerNotationErrorLevel,
  transformerNotationFocus,
  transformerNotationHighlight,
  transformerNotationWordHighlight,
} from "@shikijs/transformers";

const metadata = JSON.parse(readFileSync("src/_data/metadata.json", "utf8"));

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
    console.warn(`over the 25 MiB asset cap, excluded from upload: /${file}`);
  }
  writeFileSync(
    join(siteDir, ".assetsignore"),
    `${[".DS_Store", ...overCap.map((file) => `/${file}`)].join("\n")}\n`,
  );
}

/** @param {import('@11ty/eleventy/src/UserConfig').default} eleventyConfig */
export default async function (eleventyConfig) {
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
        // Comments such as `// [!code ++]`, which Perfect CMS can write.
        transformers: [
          wholeMarks,
          transformerNotationFocus(),
          transformerNotationHighlight(),
          transformerNotationDiff(),
          transformerNotationErrorLevel(),
          transformerNotationWordHighlight(),
        ],
      }),
    )
    .use(MarkdownItGitHubAlerts)
    .use(MarkdownItFootnote)
    .use(html5Media)
    .use(MarkdownItAttrs)
    .use(captions);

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
  eleventyConfig.addFilter("redirects", redirectsOf);
  eleventyConfig.addFilter("oldUrls", oldUrls);
  eleventyConfig.addFilter("feedUrl", feedUrl);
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
    const mediaFolders = [
      "media",
      "src/media",
      "src/content/blog/_drafts/media",
    ];
    eleventyConfig.addTransform("media", function (content) {
      if (!String(this.page.outputPath).endsWith(".html")) return content;
      return content.replace(
        /(?<=\s(?:src|srcset|href|poster)=")\/media\/([^"#?]+)/g,
        (link, file) =>
          mediaFolders.some((folder) => existsSync(join(folder, file)))
            ? link
            : metadata.url + link,
      );
    });
  }

  eleventyConfig.addCollection("posts", function (collectionApi) {
    return collectionApi.getFilteredByGlob("src/content/blog/**/*.md");
  });
  eleventyConfig.addCollection("currentProjects", function (collectionApi) {
    // As they are dragged in Perfect CMS. A new one goes first until it has a place.
    return collectionApi
      .getFilteredByGlob("src/content/projects/**/*.md")
      .sort(
        (a, b) =>
          (a.data.order ?? 0) - (b.data.order ?? 0) ||
          String(a.data.title).localeCompare(String(b.data.title)),
      );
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

  eleventyConfig.on("eleventy.after", () => {
    // Media from before it lived in R2, where this computer has it. Last build's copy goes first,
    // or renamed files would be uploaded forever.
    const builtMedia = join("_site", "media");
    mkdirSync(builtMedia, { recursive: true });
    for (const entry of readdirSync(builtMedia)) {
      if (entry !== "backgrounds")
        rmSync(join(builtMedia, entry), { recursive: true, force: true });
    }
    if (existsSync("media")) {
      cpSync("media", builtMedia, {
        recursive: true,
        // Retired media, kept only in the working copy.
        filter: (src) => !src.split(sep).includes("_unused"),
      });
    }
    execSync(`npx pagefind --site _site`, { encoding: "utf-8" });
    // Perfect CMS waits for this one to be on the site.
    const commit = execSync("git rev-parse HEAD", { encoding: "utf-8" }).trim();
    writeFileSync(join("_site", "version.txt"), commit);
    writeAssetsIgnore("_site");
  });

  eleventyConfig.watchIgnores.add("./cli/**");

  return {
    dir: {
      input: "src",
    },
  };
}
