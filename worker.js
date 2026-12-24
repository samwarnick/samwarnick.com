// The site's two dynamic behaviors. Everything else is an asset: a miss falls
// back to the asset layer (which also applies `_redirects`).
//
// - /random: 302 to a post picked from the built feed.json — the deploybot
//   "function" it used to be, inlined where it was always defined.
// - /media/*: Accept-header negotiation, ported from the Caddyfile — avif to
//   browsers that take it, webp next, the original otherwise, immutable
//   caching on all three. Files come from the R2 bucket, or from the site's
//   own copy when they aren't there.
// - /media/og-img/*: the pictures that go with links to pages. A page without
//   one gets a default, because its address is in the page either way.

const MEDIA_CACHE = "public, max-age=2592000, immutable";

const VARIANTS = [
  ["image/avif", ".avif"],
  ["image/webp", ".webp"],
];

const withMediaCache = (response) => {
  // A file that isn't there yet must not stay missing for a month.
  if (!response.ok && response.status !== 304) return response;
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", MEDIA_CACHE);
  headers.append("Vary", "Accept");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

/** One part of a file, as R2 takes it. Browsers get the whole file for anything else. */
const rangeOf = (request) => {
  const [, from, to] = request.headers.get("Range")?.match(/^bytes=(\d*)-(\d*)$/) ?? [];
  if (request.method !== "GET" || (!from && !to)) return undefined;
  if (!from) return { suffix: Number(to) };
  if (!to) return { offset: Number(from) };
  return to - from < 0 ? undefined : { offset: Number(from), length: to - from + 1 };
};

const pastTheEnd = (file) =>
  new Response(null, { status: 416, headers: { "Content-Range": `bytes */${file.size}` } });

/** The first of `keys` that is in the bucket, or null. */
const fromBucket = async (request, bucket, keys) => {
  const { headers: asked, method } = request;
  const range = rangeOf(request);
  // All at once, so a file that isn't here costs one round trip, not one per variant.
  const found = await Promise.all(
    keys.map((key) =>
      method === "HEAD"
        ? bucket.head(key)
        : bucket.get(key, { onlyIf: asked, range }),
    ),
  );
  const file = found.find(Boolean);
  if (!file) return null;
  for (const other of found) if (other !== file) other?.body?.cancel();

  const headers = new Headers({
    "Accept-Ranges": "bytes",
    ETag: file.httpEtag,
    // Text files stay text, whatever is in them.
    "X-Content-Type-Options": "nosniff",
  });
  file.writeHttpMetadata(headers);
  if (method === "HEAD") {
    headers.set("Content-Length", file.size);
    return new Response(null, { headers });
  }
  // R2 leaves the body out when the browser's copy is still good.
  if (!file.body) return new Response(null, { status: 304, headers });
  if (!range) return new Response(file.body, { headers });
  const start = range.offset ?? Math.max(0, file.size - range.suffix);
  const end = Math.min(file.size, start + (range.length ?? Infinity)) - 1;
  if (start > end) {
    file.body.cancel();
    return pastTheEnd(file);
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${file.size}`);
  return new Response(file.body, { status: 206, headers });
};

const serveMedia = async (request, env) => {
  const { origin, pathname } = new URL(request.url);
  const accept = request.headers.get("Accept") ?? "";
  const variants = VARIANTS.filter(([type]) => accept.includes(type)).map(([, ext]) => ext);

  let problem;
  if (request.method === "GET" || request.method === "HEAD") {
    // Nothing else in the bucket belongs to the site.
    const key = pathname.slice(1);
    try {
      const file = await fromBucket(request, env.MEDIA, [...variants.map((ext) => key + ext), key]);
      if (file) return file;
    } catch (error) {
      // R2 can also throw when asked for a part that is past the end.
      const file = rangeOf(request) && (await env.MEDIA.head(key).catch(() => null));
      if (file) return pastTheEnd(file);
      // Older media doesn't need the bucket.
      console.error(`${pathname}: ${error}`);
      problem = error;
    }
  }

  for (const ext of variants) {
    const variant = await env.ASSETS.fetch(new Request(`${origin}${pathname}${ext}`));
    if (variant.ok) return variant;
  }
  const original = await env.ASSETS.fetch(request);
  return problem && !original.ok
    ? new Response("Media unavailable", { status: 502 })
    : original;
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/random") {
      if (request.method !== "GET") {
        return new Response("Method not allowed", { status: 405 });
      }

      const feed = await env.ASSETS.fetch(new Request(`${url.origin}/feed.json`));
      if (!feed.ok) {
        return new Response("Feed unavailable", { status: 502 });
      }

      const data = await feed.json();
      const randomUrl = data.items[Math.floor(Math.random() * data.items.length)].url;
      console.log(randomUrl);
      return new Response(`Redirecting to ${randomUrl}...`, {
        status: 302,
        headers: {
          Location: randomUrl,
        },
      });
    }

    // They were PNG files once, and pages that link here can still have those addresses.
    const old = /^(\/media\/og-img\/[^/]+)\.png$/.exec(url.pathname);
    if (old) return Response.redirect(`${url.origin}${old[1]}.jpeg`, 301);

    if (url.pathname.startsWith("/media/")) {
      const response = await serveMedia(request, env);
      if (!response.ok && url.pathname.startsWith("/media/og-img/")) {
        const usual = await env.ASSETS.fetch(new Request(`${url.origin}/assets/img/social.jpeg`));
        // The page's own may still come.
        const headers = { "Content-Type": "image/jpeg", "Cache-Control": "no-store" };
        if (usual.ok) return new Response(usual.body, { headers });
      }
      return withMediaCache(response);
    }

    return env.ASSETS.fetch(request);
  },
};
