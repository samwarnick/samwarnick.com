import { readFileSync } from "node:fs";

import { Octokit } from "@octokit/core";
import { AssetCache } from "@11ty/eleventy-fetch";

export default async function () {
  let asset = new AssetCache("github_issues");

  if (asset.isCacheValid("6h")) {
    return asset.getCachedValue();
  }

  let data;
  try {
    const octokit = new Octokit({
      auth: process.env.GITHUB_TOKEN,
    });
    ({ data } = await octokit.request("GET /repos/{owner}/{repo}/issues", {
      owner: "samwarnick",
      repo: "samwarnick.com",
      headers: {
        "X-GitHub-Api-Version": "2022-11-28",
      },
    }));
  } catch (error) {
    // GitHub limits how often a computer can ask, and Cloudflare's are shared. The list from the
    // last build will do, and isn't worth stopping this one.
    console.warn(`GitHub's issues: ${error.message}`);
    return lastBuilt();
  }
  await asset.save(data, "json");
  return data;
}

/** `issues.njk` puts it on the site. */
async function lastBuilt() {
  try {
    const { url } = JSON.parse(readFileSync("src/_data/metadata.json", "utf8"));
    const response = await fetch(`${url}/issues.json`, { signal: AbortSignal.timeout(5000) });
    return response.ok ? await response.json() : [];
  } catch {
    return [];
  }
}
