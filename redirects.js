// Something that moved has its old address in `oldUrl`, or a list of them, oldest first.

const SITE = "https://samwarnick.com";

export const oldUrls = ({ oldUrl }) => [oldUrl ?? []].flat();

const pathOf = (url) => url.replace(SITE, "");
const withoutSlash = (path) => path.replace(/(?<=.)\/$/, "");

/** From where to where, for everything that moved. */
export function redirectsOf(items) {
  const live = new Set(items.filter((item) => item.url).map((item) => withoutSlash(item.url)));
  const redirects = new Map();
  for (const { url, data } of items) {
    if (!url) continue;
    for (const from of oldUrls(data).map(pathOf)) {
      // It can move back, or something new can take its old place. A redirect would go first.
      if (live.has(withoutSlash(from))) continue;
      // Pages answer with and without the slash, so their old addresses do too.
      for (const path of new Set([from, withoutSlash(from)])) {
        if (!redirects.has(path)) redirects.set(path, url);
      }
    }
  }
  return [...redirects].map(([from, to]) => ({ from, to }));
}

/**
 * What a post is called in a feed that uses addresses for that. It stays the same when the post moves, or
 * readers would see it as new. Addresses from before /blog were never used.
 */
export const feedUrl = ({ url, data }) =>
  oldUrls(data).map(pathOf).find((path) => path.startsWith("/blog/")) ?? url;
