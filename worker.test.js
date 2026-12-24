// Run with `node --test`. Runs the worker in wrangler's local copy of Cloudflare, with its own
// bucket and a few files as the site.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { unstable_startWorker } from "wrangler";

let folder, server;

const get = async (path, headers = {}, method = "GET") =>
  server.fetch(`http://site.test${path}`, { method, headers });

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "worker-test-"));
  const site = join(folder, "site/media/2020/01");
  await mkdir(site, { recursive: true });
  await writeFile(join(site, "old.png"), "old png");
  await writeFile(join(site, "old.png.webp"), "old webp");
  await mkdir(join(folder, "site/assets/img"), { recursive: true });
  await writeFile(join(folder, "site/assets/img/social.jpeg"), "default picture");
  // Only the test can fill the bucket, or pretend that it's down.
  await writeFile(
    join(folder, "entry.js"),
    `import worker from ${JSON.stringify(join(import.meta.dirname, "worker.js"))};
      const down = async () => { throw new Error("down"); };
    export default {
      async fetch(request, env) {
        if (request.headers.has("Down")) return worker.fetch(request, { ...env, MEDIA: { get: down, head: down } });
        if (request.method !== "PUT") return worker.fetch(request, env);
        const contentType = request.headers.get("Content-Type");
        await env.MEDIA.put(new URL(request.url).pathname.slice(1), await request.arrayBuffer(), { httpMetadata: { contentType } });
        return new Response();
      },
    };`,
  );
  await writeFile(
    join(folder, "wrangler.json"),
    JSON.stringify({
      name: "test",
      main: "entry.js",
      compatibility_date: "2025-10-01",
      assets: { directory: "site", binding: "ASSETS", run_worker_first: ["/media/*"] },
      r2_buckets: [{ binding: "MEDIA", bucket_name: "media" }],
    }),
  );
  server = await unstable_startWorker({
    config: join(folder, "wrangler.json"),
    dev: { persist: false, server: { port: 0 }, inspector: false, logLevel: "error" },
  });
  const put = (path, body, type) =>
    server.fetch(`http://site.test/${path}`, { method: "PUT", body, headers: { "Content-Type": type } });
  await put("shares/abc/page.html", "a share", "text/html");
  await put("media/2026/12/new.jpeg", "new jpeg", "image/jpeg");
  await put("media/2026/12/new.jpeg.avif", "new avif", "image/avif");
  await put("media/og-img/00f10744.jpeg", "own picture", "image/jpeg");
  await put("media/2026/12/new.mp4", "0123456789", "video/mp4");
});
after(async () => {
  await server?.dispose();
  await rm(folder, { recursive: true });
});

const BROWSER = { Accept: "image/avif,image/webp,*/*" };

test("shares in the same bucket are not part of the site", async () => {
  for (const path of ["/shares/abc/page.html", "/media/shares/abc/page.html", "/media/..%2Fshares/abc/page.html"])
    assert.equal((await get(path)).status, 404, path);
});

test("new media comes from the bucket, in the best format", async () => {
  const small = await get("/media/2026/12/new.jpeg", BROWSER);
  assert.equal(await small.text(), "new avif");
  assert.equal(small.headers.get("Content-Type"), "image/avif");
  assert.match(small.headers.get("Cache-Control"), /immutable/);
  assert.equal(small.headers.get("X-Content-Type-Options"), "nosniff");
  const other = await get("/media/2026/12/new.jpeg", { Accept: "image/webp" });
  assert.equal(await other.text(), "new jpeg");
});

test("older media still comes from the site", async () => {
  assert.equal(await (await get("/media/2020/01/old.png", BROWSER)).text(), "old webp");
  const old = await get("/media/2020/01/old.png");
  assert.equal(await old.text(), "old png");
  assert.match(old.headers.get("Cache-Control"), /immutable/);
});

test("videos can be asked for in parts", async () => {
  for (const [range, body, part] of [
    ["bytes=0-", "0123456789", "0-9"],
    ["bytes=2-4", "234", "2-4"],
    ["bytes=7-", "789", "7-9"],
    ["bytes=-3", "789", "7-9"],
    ["bytes=8-99", "89", "8-9"],
    ["bytes=-99", "0123456789", "0-9"],
  ]) {
    const response = await get("/media/2026/12/new.mp4", { Range: range });
    assert.equal(response.status, 206, range);
    assert.equal(response.headers.get("Content-Range"), `bytes ${part}/10`, range);
    assert.equal(await response.text(), body, range);
  }
  const whole = await get("/media/2026/12/new.mp4");
  assert.equal(whole.status, 200);
  assert.equal(await whole.text(), "0123456789");
});

test("a range that makes no sense gets the whole file", async () => {
  for (const range of ["bytes=4-2", "bytes=-", "bytes=x", "bytes=0-1,4-5"]) {
    const response = await get("/media/2026/12/new.mp4", { Range: range });
    assert.equal(response.status, 200, range);
    assert.equal(await response.text(), "0123456789", range);
  }
});

test("a part past the end is refused", async () => {
  const past = await get("/media/2026/12/new.mp4", { Range: "bytes=50-60" });
  assert.equal(past.status, 416);
  assert.equal(past.headers.get("Content-Range"), "bytes */10");
});

test("a browser's copy is only sent again if it changed", async () => {
  const etag = (await get("/media/2026/12/new.mp4")).headers.get("ETag");
  assert.equal((await get("/media/2026/12/new.mp4", { "If-None-Match": etag })).status, 304);
  assert.equal((await get("/media/2026/12/new.mp4", { "If-None-Match": '"x"' })).status, 200);
});

test("HEAD answers without the file", async () => {
  const head = await get("/media/2026/12/new.mp4", {}, "HEAD");
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("Content-Type"), "video/mp4");
  assert.equal(await head.text(), "");
});

test("a page without its own picture gets the default, but not for long", async () => {
  const own = await get("/media/og-img/00f10744.jpeg", BROWSER);
  assert.equal(await own.text(), "own picture");
  assert.match(own.headers.get("Cache-Control"), /immutable/);
  for (const headers of [BROWSER, { Down: "1" }]) {
    const other = await get("/media/og-img/12345678.jpeg", headers);
    assert.equal(other.status, 200);
    assert.equal(other.headers.get("Content-Type"), "image/jpeg");
    assert.equal(other.headers.get("Cache-Control"), "no-store");
    assert.equal(await other.text(), "default picture");
  }
});

test("the old PNG address of a page's picture leads to the JPEG", async () => {
  const response = await server.fetch("http://site.test/media/og-img/00f10744.png", { redirect: "manual" });
  assert.equal(response.status, 301);
  assert.equal(new URL(response.headers.get("Location")).pathname, "/media/og-img/00f10744.jpeg");
});

test("a missing file isn't remembered as missing", async () => {
  const missing = await get("/media/2026/12/none.jpeg", BROWSER);
  assert.equal(missing.status, 404);
  assert.doesNotMatch(missing.headers.get("Cache-Control") ?? "", /immutable/);
});

test("without the bucket, older media works and new media isn't called missing", async () => {
  const old = await get("/media/2020/01/old.png", { Down: "1" });
  assert.equal(await old.text(), "old png");
  assert.equal((await get("/media/2026/12/new.jpeg", { Down: "1" })).status, 502);
});
