// The picture that goes with a link to a page. Perfect CMS makes a post's when it publishes it:
//
//   node scripts/social-image.js <folder> <title> [background] [no-title]
//
// writes <folder>/<name>.png and prints the name. The background is a path under /media. In a post
// it's `ogImage`, and `ogImageTitle: false` leaves the title off it.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";

const root = join(import.meta.dirname, "..");
const metadata = JSON.parse(await readFile(join(root, "src/_data/metadata.json"), "utf8"));
const FONT = join(root, "src/assets/fonts/LeagueSpartan-ExtraBold.ttf");
const MEDIA = ["src/media", "src/content/blog/_drafts/media", "media"];
const DEFAULT_BACKGROUNDS = 14;

// Raise it when the picture changes for the same title and background.
const VERSION = 2;

/** The same title and background always have the same name, and look the same. */
export const socialImageName = (title, background, showsTitle = true) =>
  createHash("sha256")
    .update(
      // The stock backgrounds are nothing without a title.
      showsTitle || !background
        ? `${VERSION}-${title}-${background}`
        : `${VERSION}-only-${background}`,
    )
    .digest("hex")
    .slice(0, 8);

const html = (strings, ...values) => String.raw({ raw: strings }, ...values);

function wrapText(text, maxWidth = 1040, fontSize = 100) {
  const words = text.split(" ");
  const lines = [];
  let currentLine = "";

  // Rough estimation: ~0.6 * fontSize per character for Calistoga
  const charWidth = fontSize * 0.6;

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    const testWidth = testLine.length * charWidth;

    if (testWidth > maxWidth && currentLine) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = testLine;
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines;
}

function escapeXml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Only the picture, for one that says enough by itself. */
const plainSvg = (dataUrl) => `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
  <rect width="1200" height="630" fill="#faf4ed" />
  <image href="${dataUrl}" width="1200" height="630" preserveAspectRatio="xMidYMid slice" />
</svg>`;

function generateSvg(title, dataUrl) {
  let fontSize = 90;
  let lines = wrapText(title, 1040, fontSize);

  while (lines.length > 2 && fontSize > 60) {
    fontSize -= 5;
    lines = wrapText(title, 1040, fontSize);
  }

  const lineHeight = fontSize * 1.1;
  const totalHeight = lines.length * lineHeight;
  const startY = 630 - 80 - totalHeight + fontSize; // 80px bottom padding

  const tspans = lines
    .map((line, i) => {
      const y = startY + i * lineHeight;
      return `<tspan x="80" y="${y}">${escapeXml(line)}</tspan>`;
    })
    .join("\n    ");

  return html`<?xml version="1.0" encoding="UTF-8"?>
    <svg
      width="1200"
      height="630"
      xmlns="http://www.w3.org/2000/svg"
      xmlns:xlink="http://www.w3.org/1999/xlink"
    >
      <defs>
        <linearGradient id="gradient" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" style="stop-color:transparent;stop-opacity:0" />
          <stop offset="70%" style="stop-color:transparent;stop-opacity:0" />
          <stop offset="100%" style="stop-color:black;stop-opacity:1" />
        </linearGradient>
        <filter id="textShadow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="12" />
          <feOffset dx="0" dy="0" result="offsetblur" />
          <feComponentTransfer>
            <feFuncA type="linear" slope="1" />
          </feComponentTransfer>
          <feMerge>
            <feMergeNode />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <image
        href="${dataUrl}"
        width="1200"
        height="630"
        preserveAspectRatio="xMidYMid slice"
      />

      <rect
        width="1200"
        height="630"
        fill="#575279"
        opacity="0.5"
        style="mix-blend-mode: overlay"
      />

      <rect width="1200" height="630" fill="url(#gradient)" />

      <text
        font-family="Calistoga"
        font-size="${fontSize}"
        fill="#faf4ed"
        filter="url(#textShadow)"
      >
        ${tspans}
      </text>
    </svg>`;
}

async function readMedia(path) {
  for (const folder of MEDIA) {
    const file = await readFile(join(root, folder, path)).catch(() => null);
    if (file) return file;
  }
  // Published media is in R2, and the site has it.
  const response = await fetch(`${metadata.url}/media/${path}`);
  if (!response.ok) throw new Error(`There is no /media/${path}`);
  return Buffer.from(await response.arrayBuffer());
}

export async function socialImage(title, background, showsTitle = true) {
  const number =
    (Number.parseInt(socialImageName(title, background), 16) %
      DEFAULT_BACKGROUNDS) +
    1;
  const path =
    background?.replace(/^\/media\//, "") ?? `og-img-bg/${number}-half.jpg`;
  const type = extname(path).slice(1).toLowerCase().replace("jpg", "jpeg");
  const data = (await readMedia(path)).toString("base64");
  // Here, because the site's build only needs the name.
  const { Resvg } = await import("@resvg/resvg-js");
  const dataUrl = `data:image/${type};base64,${data}`;
  const picture = new Resvg(
    showsTitle || !background ? generateSvg(title, dataUrl) : plainSvg(dataUrl),
    {
      font: { fontFiles: [FONT], loadSystemFonts: false },
    },
  );
  return picture.render().asPng();
}

if (import.meta.main) {
  const [folder, title, background, noTitle] = process.argv.slice(2);
  const showsTitle = noTitle !== "no-title";
  const name = socialImageName(title, background, showsTitle);
  await writeFile(
    join(folder, `${name}.png`),
    await socialImage(title, background, showsTitle),
  );
  console.log(name);
}
