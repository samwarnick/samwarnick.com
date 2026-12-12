// The site's two dynamic behaviors. Everything else is an asset: a miss falls
// back to the asset layer (which also applies `_redirects`).
//
// - /random: 302 to a post picked from the built feed.json — the deploybot
//   "function" it used to be, inlined where it was always defined.
// - /media/*: Accept-header negotiation, ported from the Caddyfile — avif to
//   browsers that take it, webp next, the original otherwise, immutable
//   caching on all three. og-img never has variants and is kept off this
//   handler by run_worker_first, so it serves straight from assets.

const MEDIA_CACHE = "public, max-age=2592000, immutable";

const withMediaCache = (response) => {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", MEDIA_CACHE);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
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

    if (url.pathname.startsWith("/media/")) {
      const accept = request.headers.get("Accept") ?? "";
      const variants = [
        ["image/avif", ".avif"],
        ["image/webp", ".webp"],
      ];

      for (const [type, ext] of variants) {
        if (!accept.includes(type)) continue;
        const variant = await env.ASSETS.fetch(
          new Request(`${url.origin}${url.pathname}${ext}`),
        );
        if (variant.ok) {
          return withMediaCache(variant);
        }
      }

      return withMediaCache(await env.ASSETS.fetch(request));
    }

    return env.ASSETS.fetch(request);
  },
};
