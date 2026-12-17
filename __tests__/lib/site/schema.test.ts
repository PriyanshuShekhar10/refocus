import { describe, it, expect } from "vitest";
import {
  Block,
  BLOCK_TYPES,
  Img,
  PageCreate,
  PagePath,
  PostCreate,
  RedirectFields,
  SiteSettings,
  isSafeHref,
} from "@/lib/site/schema";
import { sanitizeInlineHtml, sanitizeRichHtml } from "@/lib/site/sanitize";

const md = { type: "markdown", props: { markdown: "## Hello\n\nSome text." } };

describe("sanitizer", () => {
  it("keeps prose, tables, links and SVG icons", () => {
    const html =
      '<p>A <a href="/x" rel="nofollow noopener" target="_blank">link</a> and <strong>bold</strong>.</p>' +
      '<div class="blog-table"><table><thead><tr><th>&nbsp;</th></tr></thead></table></div>' +
      '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8h10" stroke="currentColor"></path></svg>';
    const out = sanitizeRichHtml(html);
    expect(out).toContain('<a href="/x" rel="nofollow noopener" target="_blank">link</a>');
    expect(out).toContain('class="blog-table"');
    expect(out).toContain('viewBox="0 0 16 16"');
  });

  it("removes scripts, event handlers, iframes and javascript: links", () => {
    const out = sanitizeRichHtml(
      '<p onclick="x()">hi</p><script>alert(1)</script><iframe src="https://evil"></iframe><a href="javascript:alert(1)">x</a><img src="data:image/png;base64,AA" alt="">',
    );
    expect(out).not.toMatch(/onclick|<script|<iframe|javascript:|data:image/);
    expect(out).toContain("<p>hi</p>");
  });

  it("adds noopener to new-tab links and strips style with url()", () => {
    const out = sanitizeRichHtml('<a href="https://a.b" target="_blank">a</a><p style="background: url(https://x)">b</p><p style="margin-top: 1.5rem">c</p>');
    expect(out).toContain('rel="noopener"');
    expect(out).not.toContain("url(");
    expect(out).toMatch(/style="margin-top: ?1.5rem"/);
  });

  it("inline html drops block tags but keeps their text", () => {
    expect(sanitizeInlineHtml("<div><p>Read <a href=\"/a\">this</a></p></div>")).toBe('Read <a href="/a">this</a>');
  });
});

describe("primitives", () => {
  it("accepts relative, http(s), mailto and tel links only", () => {
    for (const ok of ["/a", "#x", "?q=1", "https://a.b", "http://a.b", "mailto:a@b.c", "tel:+1"]) expect(isSafeHref(ok)).toBe(true);
    for (const bad of ["javascript:alert(1)", "//evil.com", "data:text/html,x", "", "vbscript:x"]) expect(isSafeHref(bad)).toBe(false);
  });

  it("requires alt text unless an image is decorative", () => {
    expect(Img.safeParse({ src: "/a.png" }).success).toBe(false);
    expect(Img.safeParse({ src: "/a.png", decorative: true }).success).toBe(true);
    expect(Img.safeParse({ src: "/a.png", alt: "A chart" }).success).toBe(true);
    expect(Img.safeParse({ src: "http://a.b/x.png", alt: "x" }).success).toBe(false);
  });

  it("page paths are lowercase, slash-led, and can't take blog URLs", () => {
    expect(PagePath.safeParse("/").success).toBe(true);
    expect(PagePath.safeParse("/guides/focus").success).toBe(true);
    for (const bad of ["/Features", "/a/", "features", "/blog", "/blog/x", "/rss.xml"]) {
      expect(PagePath.safeParse(bad).success).toBe(false);
    }
  });
});

describe("blocks", () => {
  it("knows every block type", () => {
    expect(BLOCK_TYPES).toEqual(expect.arrayContaining(["richText", "markdown", "image", "button", "faq", "table", "section", "homeHero", "pricing", "video"]));
  });

  it("validates each block's own props", () => {
    expect(Block.safeParse({ type: "button", props: { button: { label: "Go", href: "/x" } } }).success).toBe(true);
    expect(Block.safeParse({ type: "button", props: { button: { label: "Go", href: "javascript:x" } } }).success).toBe(false);
    expect(Block.safeParse({ type: "nope", props: {} }).success).toBe(false);
    expect(Block.safeParse({ type: "image", props: { image: { src: "/a.png" } } }).success).toBe(false);
  });

  it("allows one level of sections", () => {
    const ok = Block.safeParse({ type: "section", props: { blocks: [md] } });
    expect(ok.success).toBe(true);
    const nested = Block.safeParse({ type: "section", props: { blocks: [{ type: "section", props: { blocks: [] } }] } });
    expect(nested.success).toBe(false);
  });

  it("sanitises rich text inside blocks", () => {
    const r = Block.parse({ type: "richText", props: { html: '<p>x</p><script>bad()</script>' } });
    expect((r.props as { html: string }).html).toBe("<p>x</p>");
  });
});

describe("posts and pages", () => {
  const post = {
    slug: "deep-work-basics",
    title: "Deep work basics",
    description: "What deep work is and how to start.",
    category: "productivity",
    body: [md],
  };

  it("applies defaults to a minimal post", () => {
    const p = PostCreate.parse(post);
    expect(p).toMatchObject({ locale: "en", status: "published", author: "Refocus Team", tags: [], faq: [] });
  });

  it("needs publishAt for scheduled posts and a body", () => {
    expect(PostCreate.safeParse({ ...post, status: "scheduled" }).success).toBe(false);
    expect(PostCreate.safeParse({ ...post, status: "scheduled", publishAt: "2027-01-01T09:00:00Z" }).success).toBe(true);
    expect(PostCreate.safeParse({ ...post, body: [] }).success).toBe(false);
  });

  it("needs a header for landing and content pages", () => {
    expect(PageCreate.safeParse({ path: "/x", template: "landing" }).success).toBe(false);
    expect(PageCreate.safeParse({ path: "/x", template: "landing", header: { heading: "X" } }).success).toBe(true);
    expect(PageCreate.safeParse({ path: "/x", template: "custom" }).success).toBe(true);
  });

  it("rejects JSON-LD without a type", () => {
    const base = { path: "/x", template: "custom" };
    expect(PageCreate.safeParse({ ...base, seo: { jsonLd: [{ name: "x" }] } }).success).toBe(false);
    expect(PageCreate.safeParse({ ...base, seo: { jsonLd: [{ "@type": "Thing", name: "x" }] } }).success).toBe(true);
  });
});

describe("settings and redirects", () => {
  it("validates settings", () => {
    expect(SiteSettings.safeParse({ locale: "en", navLinks: [{ label: "Blog", href: "/blog" }] }).success).toBe(true);
    expect(SiteSettings.safeParse({ locale: "xx" }).success).toBe(false);
  });

  it("validates redirects", () => {
    expect(RedirectFields.parse({ from: "/old", to: "/new" }).status).toBe(301);
    expect(RedirectFields.safeParse({ from: "old", to: "/new" }).success).toBe(false);
    expect(RedirectFields.safeParse({ from: "/old", to: "javascript:x" }).success).toBe(false);
  });
});

describe("page rules", () => {
  it("keeps the home template to the English homepage, and home blocks to it", async () => {
    const { checkPage } = await import("@/lib/site/schema");
    expect(checkPage({ locale: "en", path: "/", template: "custom" })).toEqual([
      'template: the English homepage must use the "home" template',
    ]);
    expect(checkPage({ locale: "id", path: "/", template: "home" })[0]).toMatch(/only for the English homepage/);
    expect(checkPage({ locale: "en", path: "/x", template: "custom", blocks: [{ type: "homeHero" }] })[0]).toMatch(/only works on the homepage/);
    expect(checkPage({ locale: "en", path: "/", template: "home", blocks: [{ type: "richText" }] })[0]).toMatch(/only takes home/);
    expect(checkPage({ locale: "en", path: "/", template: "home", blocks: [{ type: "homeFaq" }] })).toEqual([]);
  });

  it("keeps English pages out of the language sections", () => {
    for (const bad of ["/id", "/de/x", "/fil", "/vi/a"]) expect(PagePath.safeParse(bad).success).toBe(false);
    expect(PagePath.safeParse("/identity").success).toBe(true);
  });

  it("accepts sitemap settings and per-page footer links", () => {
    const ok = PageCreate.safeParse({
      path: "/x",
      template: "custom",
      footer: "simple",
      footerLinks: [{ label: "Home", href: "/" }],
      sitemap: { priority: 0.7, changefreq: "weekly", lastmod: "build" },
    });
    expect(ok.success).toBe(true);
    expect(PageCreate.safeParse({ path: "/x", template: "custom", sitemap: { priority: 2 } }).success).toBe(false);
  });

  it("takes auto structured-data tokens in order with objects", () => {
    const r = PageCreate.parse({
      path: "/x",
      template: "custom",
      seo: { jsonLd: ["auto:breadcrumb", { "@type": "Thing" }, "auto:faq"] },
    });
    expect(r.seo.jsonLd).toEqual(["auto:breadcrumb", { "@type": "Thing" }, "auto:faq"]);
    expect(PageCreate.safeParse({ path: "/x", template: "custom", seo: { jsonLd: ["auto:nope"] } }).success).toBe(false);
  });
});

describe("markdown safety", () => {
  it("refuses raw HTML and unsafe link schemes outside code", async () => {
    const { markdownProblems } = await import("@/lib/site/sanitize");
    expect(markdownProblems("## Hi\n\nSome **bold** [link](/x) and [mail](mailto:a@b.c) <https://refocus.co.in>")).toEqual([]);
    expect(markdownProblems("Use `<div>` like this:\n\n```html\n<script>alert(1)</script>\n```\n")).toEqual([]);
    expect(markdownProblems("hi <script>alert(1)</script>")[0]).toMatch(/raw HTML \(<script>\)/);
    expect(markdownProblems('<img src=x onerror="alert(1)">')[0]).toMatch(/raw HTML/);
    expect(markdownProblems("[x](javascript:alert(1))")[0]).toMatch(/link target/);
    expect(markdownProblems("[x](java&#115;cript:alert(1))")[0]).toMatch(/link target/);
    expect(markdownProblems("![x](data:image/svg+xml;base64,AAAA)")[0]).toMatch(/link target/);
    expect(markdownProblems("[x]: vbscript:msgbox")[0]).toMatch(/link target/);
    expect(markdownProblems("a < b and 3 > 2")).toEqual([]);
  });

  it("applies to markdown blocks", () => {
    const r = PostCreate.safeParse({
      slug: "x",
      title: "X",
      description: "X",
      category: "productivity",
      body: [{ type: "markdown", props: { markdown: "<iframe src=//evil></iframe>" } }],
    });
    expect(r.success).toBe(false);
  });
});
