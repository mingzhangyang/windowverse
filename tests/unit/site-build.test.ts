import { describe, it, expect } from "vitest";
import { build } from "vite";
import { BLUEPRINT_THEMES } from "../../src/engine/city/city";

// The repo ships no @types/node; vitest runs this in Node.
declare const process: { env: Record<string, string | undefined> };

type Out = { fileName: string; type: string; source?: string | Uint8Array };

/** Run the real production build in memory with `siteUrl` as SITE_URL. */
async function buildWith(siteUrl: string | undefined): Promise<Map<string, string>> {
  const before = process.env.SITE_URL;
  if (siteUrl === undefined) delete process.env.SITE_URL;
  else process.env.SITE_URL = siteUrl;
  try {
    const result = await build({ configFile: "vite.config.ts", logLevel: "silent", build: { write: false } });
    const outputs = (Array.isArray(result) ? result : [result]) as { output: Out[] }[];
    const files = new Map<string, string>();
    for (const o of outputs[0]!.output) {
      if (o.type === "asset" && /\.(html|txt|xml|js)$/.test(o.fileName) && !o.fileName.startsWith("assets/")) files.set(o.fileName, String(o.source));
      if (o.type === "asset" && /^assets\/.*\.(jpg|webp)$/.test(o.fileName)) files.set(o.fileName, String(o.source?.length ?? 0));
    }
    return files;
  } finally {
    if (before === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = before;
  }
}

describe("site origin in the production build", () => {
  it("uses one SITE_URL override for canonical, social meta, robots.txt and sitemap.xml", async () => {
    const files = await buildWith("https://staging.example.dev/");
    const html = files.get("index.html")!;
    expect(html).toContain('<link rel="canonical" href="https://staging.example.dev/"/>');
    expect(html).toContain('<meta property="og:url" content="https://staging.example.dev/"/>');
    expect(html).toContain('<meta property="og:image" content="https://staging.example.dev/og-image.jpg"/>');
    expect(files.get("robots.txt")).toContain("Sitemap: https://staging.example.dev/sitemap.xml");
    expect(files.get("sitemap.xml")).toContain("<loc>https://staging.example.dev/</loc>");
    for (const [name, text] of files) expect(text, name).not.toContain("skyletter.orangely.xyz");
  }, 60_000);

  it("defaults every artifact to the production origin", async () => {
    const files = await buildWith(undefined);
    expect(files.get("index.html")).toContain('<link rel="canonical" href="https://skyletter.orangely.xyz/"/>');
    expect(files.get("robots.txt")).toContain("Sitemap: https://skyletter.orangely.xyz/sitemap.xml");
    expect(files.get("sitemap.xml")).toContain("<loc>https://skyletter.orangely.xyz/</loc>");
    const covers = [...files.keys()].filter((name) => /^assets\/skyletter-theme-.*\.jpg$/.test(name));
    expect(covers).toHaveLength(8);
    for (const theme of Object.values(BLUEPRINT_THEMES)) {
      const world = [...files.keys()].filter(name => name.startsWith("assets/" + theme + "-") && name.endsWith(".jpg"));
      expect(world, theme).toHaveLength(1);
      covers.push(...world);
    }
    for (const cover of covers) {
      expect(Number(files.get(cover))).toBeGreaterThan(1000);
      expect(Number(files.get(cover))).toBeLessThanOrEqual(40 * 1024);
      expect(files.get("sw-build.js")).toContain("/" + cover);
    }
    // Nothing inline runs (the CSP blocks it); the boot script comes ahead of
    // the styles and knows the built names of the stills.
    const html = files.get("index.html")!;
    expect(html.match(/<script(?![^>]*\ssrc=)/g)).toBeNull();
    const boot = /<script src="\/(assets\/boot-[^"]+\.js)" data-tall="\/([^"]+)" data-wide="\/([^"]+)"><\/script>/.exec(html)!;
    expect(boot.index).toBeLessThan(html.indexOf("<style>"));
    expect(files.has(boot[2]!) && files.has(boot[3]!)).toBe(true);
    expect(files.get("sw-build.js")).toContain("/" + boot[1]);
    expect(/<style>[\s\S]*?<\/style>/.exec(html)![0]).not.toContain("/*");
    // The two landing stills load on demand; recipients never fetch them.
    const stills = [...files.keys()].filter((name) => name.startsWith("assets/landing-"));
    expect(stills).toHaveLength(2);
    for (const still of stills) expect(Number(files.get(still))).toBeLessThanOrEqual(200 * 1024);
    expect(files.get("sw-build.js")).not.toContain("landing-");
  }, 60_000);

  it("fails the build on an invalid override", async () => {
    await expect(buildWith("https://staging.example.dev?preview=1")).rejects.toThrow(/SITE_URL must be a bare http\(s\) origin/);
  }, 60_000);
});
