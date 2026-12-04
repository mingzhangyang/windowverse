import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PRODUCTION_ORIGIN, absolutizeSocialMeta, resolveSiteUrl, robotsTxt, sitemapXml } from "../../vite.config";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

describe("social meta (release)", () => {
  it("points og:image and twitter:image at the compressed JPEG", () => {
    expect(html).toContain('<meta property="og:image" content="/og-image.jpg"/>');
    expect(html).toContain('<meta name="twitter:image" content="/og-image.jpg"/>');
    expect(html).toContain('<meta property="og:image:type" content="image/jpeg"/>');
  });

  it("links every icon the release ships", () => {
    expect(html).toContain('<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48"/>');
    expect(html).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml"/>');
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png"/>');
  });

  it("leaves paths root-relative without a valid SITE_URL", () => {
    expect(absolutizeSocialMeta(html, undefined)).toBe(html);
    expect(absolutizeSocialMeta(html, "")).toBe(html);
    expect(absolutizeSocialMeta(html, "skyletter.orangely.xyz")).toBe(html);
    expect(absolutizeSocialMeta(html, 'https://x.dev/"><script>')).toBe(html);
  });

  it("absolutizes image URLs and adds og:url with SITE_URL", () => {
    const out = absolutizeSocialMeta(html, "https://skyletter.orangely.xyz/");
    expect(out).toContain('<meta property="og:image" content="https://skyletter.orangely.xyz/og-image.jpg"/>');
    expect(out).toContain('<meta name="twitter:image" content="https://skyletter.orangely.xyz/og-image.jpg"/>');
    expect(out).toContain('<meta property="og:url" content="https://skyletter.orangely.xyz/"/>');
    expect(out.match(/og:url/g)).toHaveLength(1);
    expect(out).toContain('<link rel="canonical" href="https://skyletter.orangely.xyz/"/>');
    expect(out.match(/rel="canonical"/g)).toHaveLength(1);
    // Icons and the manifest stay root-relative (same-origin by definition).
    expect(out).toContain('<link rel="manifest" href="/manifest.webmanifest"/>');
  });

  it("defaults the build's site URL to the production origin", () => {
    expect(PRODUCTION_ORIGIN).toBe("https://skyletter.orangely.xyz");
    expect(resolveSiteUrl({})).toBe(PRODUCTION_ORIGIN);
    expect(resolveSiteUrl({ SITE_URL: "" })).toBe(PRODUCTION_ORIGIN);
    expect(resolveSiteUrl({ SITE_URL: "https://staging.example.dev" })).toBe("https://staging.example.dev");
  });

  it("rejects SITE_URL values that are not a bare http(s) origin", () => {
    for (const bad of [
      "https://staging.example.dev?preview=1",
      "https://staging.example.dev#c=example",
      "https://staging.example.dev:invalid",
      "https://staging.example.dev/sub",
      "https://user:pw@staging.example.dev",
      "ftp://staging.example.dev",
      "staging.example.dev",
    ]) {
      expect(() => resolveSiteUrl({ SITE_URL: bad }), bad).toThrow(/SITE_URL/);
      expect(absolutizeSocialMeta(html, bad), bad).toBe(html);
    }
    // A trailing slash and an explicit default port normalize to the origin.
    expect(resolveSiteUrl({ SITE_URL: "https://staging.example.dev/" })).toBe("https://staging.example.dev");
    expect(resolveSiteUrl({ SITE_URL: "https://staging.example.dev:443" })).toBe("https://staging.example.dev");
    expect(resolveSiteUrl({ SITE_URL: "http://localhost:8080" })).toBe("http://localhost:8080");
  });
});

describe("pages.dev host (release)", () => {
  const headers = readFileSync(new URL("../../public/_headers", import.meta.url), "utf8");
  it("marks the project's pages.dev host noindex; the custom domain stays indexable", () => {
    expect(headers).toMatch(/^https:\/\/:project\.pages\.dev\/\*\n {2}X-Robots-Tag: noindex$/m);
    expect(headers).not.toMatch(/^\/\*[^\n]*\n(?: {2}[^\n]*\n)*? {2}X-Robots-Tag/m);
  });
  it("generates robots.txt and sitemap.xml for the resolved origin", () => {
    expect(robotsTxt(PRODUCTION_ORIGIN)).toMatch(/^User-agent: \*$/m);
    expect(robotsTxt(PRODUCTION_ORIGIN)).toContain("Sitemap: https://skyletter.orangely.xyz/sitemap.xml");
    expect(sitemapXml("https://staging.example.dev")).toContain("<loc>https://staging.example.dev/</loc>");
  });
});
