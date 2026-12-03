import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PRODUCTION_ORIGIN, absolutizeSocialMeta, resolveSiteUrl } from "../../vite.config";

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
});
