---
title: Pulling up the Drawbridge
date: '2026-12-12T10:35'
published: true
summary: >-
  After hearing Dave Smith talk about moving to managed hosting, I moved my
  public projects off my homelab and onto Cloudflare Workers.
tags:
  - Self-hosting
  - Projects
---
In a recent episode of [Developing Perspective](https://developingperspective.com/2026/12/07/234/), Dave Smith talks about how with all the recent security incidents, he has decided to move many services from being self-hosted to managed hosting like Cloudflare Workers and Laravel Cloud. I've been having similar thoughts. This episode gave me the kick I needed to actually do it.

I had several public projects hosted on servers in my closet. I already moved a couple to Railway a few months ago because I didn't want my home internet going down and preventing access. I still had a few static sites on a VM. They were only accessible through a Cloudflare Tunnel. I locked things down as best I knew how, but like Dave Smith says, I am not a Linux system admin. I am a hobbyist homelabber with limited time. Maybe it's an overreaction, but I decided to cut off all public access to my homelab and move the remaining sites to Cloudflare Workers. Maybe I shouldn't, but I trust Cloudflare and Railway to handle security of their systems more than I trust myself to handle the security of my homelab.

It wasn't too much work. A couple sites had functions that I had to adjust to work with Workers instead of my custom Deploybot function runner. All of the domains and workers are managed through my [Alchemy](https://alchemy.run) code. Calling this will make sure the Worker exists, make sure the DNS and routing is correct, and build and upload the site on a deploy:

```ts
const blogDomain = yield* publicDomain("samwarnick.com");

const blogDir = fileURLToPath(
  new URL("../samwarnick.com", import.meta.url),
);
const blog = yield* StaticWorkerSite(blogDomain, {
  build: { dir: blogDir },
  main: `${blogDir}/worker.js`,
  assets: {
    notFoundHandling: "404-page",
    runWorkerFirst: ["/media/*", "!/media/og-img/*", "/random"],
  },
});
```

Deploybot still runs and deploys my internal apps. Those are only accessible if you are on my Tailnet. The only change I made there was removing the Cloudflare Tunnel that was used by GitHub to trigger new deploys. Instead, I just have a simple cron that checks if there are new changes that need to be deployed. Less immediate deploys, but no inbound traffic.

Here is a picture of a field to make sure all my media stuff still works 🤞🏻

![Sunlit green field with scattered round hay bales, low trees on the horizon, and a bright sun flare from the upper right under a pale sky.](/media/2026/12/2026-12-12-pulling-up-the-drawbridge1.jpeg)
