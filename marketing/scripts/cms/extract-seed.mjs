#!/usr/bin/env node
/**
 * One-time migration to the site content API: reads a build of the pre-CMS
 * site and writes every page, post, setting and redirect as API documents.
 *
 *   node scripts/cms/extract-seed.mjs \
 *     --dist <dist of the old build> --store <its .astro data-store.json> \
 *     --orig <old marketing/src> --out seed.json
 *
 * Pages come from the built HTML (so the content is exactly what visitors
 * saw), posts from Astro's content store (their markdown and frontmatter as
 * loaded), settings from the old source modules. The result is checked by
 * scripts/cms/parity.mjs: a build from it must match the old build.
 */
import { readFile, writeFile, readdir, mkdir } from "node:fs/promises";
import path from "node:path";
import { parse } from "parse5";
import * as devalue from "devalue";
import { build } from "esbuild";

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const DIST = arg("dist");
const STORE = arg("store");
const ORIG = arg("orig");
const OUT = arg("out");
const TMP = arg("tmp") ?? path.join(path.dirname(OUT), "extract-tmp");
if (!DIST || !STORE || !ORIG || !OUT) {
  console.error("usage: extract-seed.mjs --dist <dir> --store <data-store.json> --orig <old src dir> --out <seed.json>");
  process.exit(1);
}

const SITE = "https://refocus.co.in";
const APP_URL = "https://dashboard.refocus.co.in";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const SRC = path.resolve(HERE, "../../src");

// ── TS module import (old source modules, new homepage defaults) ─────────
let n = 0;
async function importTs(entry) {
  await mkdir(TMP, { recursive: true });
  const outfile = path.join(TMP, `m${n++}.mjs`);
  await build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile,
    logLevel: "error",
    define: { "import.meta.env": "{}" },
  });
  return import(outfile);
}

const oldSeo = await importTs(path.join(ORIG, "lib/seo.ts"));
const oldCats = {
  en: await importTs(path.join(ORIG, "lib/categories.ts")),
  id: await importTs(path.join(ORIG, "lib/categories-id.ts")),
  fil: await importTs(path.join(ORIG, "lib/categories-fil.ts")),
  vi: await importTs(path.join(ORIG, "lib/categories-vi.ts")),
  de: await importTs(path.join(ORIG, "lib/categories-de.ts")),
};
const { homeDefaults } = await importTs(path.join(SRC, "components/homepage/content.ts"));

// ── HTML helpers ─────────────────────────────────────────────────────────
const isEl = (x) => typeof x.tagName === "string";
const kids = (x) => (x.content ?? x).childNodes ?? [];
const attr = (x, name) => x?.attrs?.find((a) => a.name === name)?.value;
const classes = (x) => (attr(x, "class") ?? "").split(/\s+/).filter(Boolean);
const has = (x, c) => isEl(x) && classes(x).includes(c);
function find(x, pred) {
  if (!x) return null;
  if (isEl(x) && pred(x)) return x;
  for (const c of kids(x)) {
    const r = find(c, pred);
    if (r) return r;
  }
  return null;
}
function findAll(x, pred, out = []) {
  if (isEl(x) && pred(x)) out.push(x);
  for (const c of kids(x)) findAll(c, pred, out);
  return out;
}
const text = (x) => (x.nodeName === "#text" ? x.value : kids(x).map(text).join(""));
const start = (x) => x.sourceCodeLocation.startOffset;
const end = (x) => x.sourceCodeLocation.endOffset;
const innerStart = (x) => x.sourceCodeLocation.startTag.endOffset;
const innerEnd = (x) => x.sourceCodeLocation.endTag.startOffset;
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let blockSeq = 0;
const id = () => `m${(blockSeq++).toString(36).padStart(4, "0")}`;

// ── Locale UI defaults (mirror of src/lib/cms/content.ts PAGE_UI) ─────────
const UI = {
  en: { homeLabel: "Home", backLabel: "home", faqHeading: "Frequently asked questions", faqEyebrow: "faq" },
  id: { homeLabel: "Beranda", backLabel: "Beranda", faqHeading: "Pertanyaan umum", faqEyebrow: "faq" },
  fil: { homeLabel: "Home", backLabel: "Home", faqHeading: "Mga madalas itanong", faqEyebrow: "faq" },
  vi: { homeLabel: "Trang chủ", backLabel: "Trang chủ", faqHeading: "Câu hỏi thường gặp", faqEyebrow: "faq" },
  de: { homeLabel: "Start", backLabel: "Start", faqHeading: "Häufige Fragen", faqEyebrow: "faq" },
};
const DEFAULT_CTA = { title: "sit down. start the timer. get the thing done.", label: "start focusing", href: `${APP_URL}/auth/sign-up` };
const DEFAULT_OG_ALT = "Refocus — a virtual co-working room for deep work";
const PAIRED = new Set(["/", "/features", "/pricing", "/body-doubling", "/virtual-coworking", "/focus-room", "/study-with-me"]);

const pageUrl = (locale, p) => (locale === "en" ? p : p === "/" ? `/${locale}` : `/${locale}${p}`);
const distFile = (url) => path.join(DIST, url === "/" ? "index.html" : `${url.slice(1)}.html`);

function parseFaqSection(sec) {
  const items = findAll(sec, (x) => x.tagName === "details").map((d) => {
    const summary = find(d, (x) => x.tagName === "summary");
    const q = find(summary, (x) => x.tagName === "span");
    const a = find(d, (x) => x.tagName === "p");
    return { question: text(q), answer: text(a) };
  });
  const head = find(sec, (x) => has(x, "site-faq-head"));
  return {
    items,
    eyebrow: text(find(head, (x) => has(x, "blog-eyebrow"))),
    heading: text(find(head, (x) => x.tagName === "h2")),
    label: attr(sec, "aria-label"),
  };
}

/** Splits an element's children into blocks: a new richText block at each
 *  <h2>, FAQ lists as faq blocks. Concatenated, they are the original HTML. */
function splitBlocks(html, parent) {
  const nodes = kids(parent);
  const groups = [];
  let cur = null;
  for (const node of nodes) {
    if (isEl(node) && node.tagName === "section" && has(node, "site-faq")) {
      if (cur) groups.push(cur);
      cur = null;
      groups.push({ faq: node });
      continue;
    }
    if (!cur || (isEl(node) && node.tagName === "h2" && cur.content)) {
      if (cur) groups.push(cur);
      cur = { from: start(node), content: false };
    }
    if (isEl(node) || text(node).trim()) cur.content = true;
  }
  if (cur) groups.push(cur);
  const blocks = [];
  const parentEnd = innerEnd(parent);
  groups.forEach((g, i) => {
    if (g.faq) {
      const f = parseFaqSection(g.faq);
      const props = { items: f.items };
      if (f.eyebrow !== "faq") props.eyebrow = f.eyebrow;
      if (f.heading !== "Frequently asked questions") props.heading = f.heading;
      if (f.label !== "Frequently asked questions") props.label = f.label;
      blocks.push({ id: id(), type: "faq", props });
      return;
    }
    const next = groups[i + 1];
    const to = next ? (next.faq ? start(next.faq) : next.from) : parentEnd;
    const chunk = html.slice(g.from, to);
    if (chunk.trim()) blocks.push({ id: id(), type: "richText", props: { html: chunk } });
  });
  return blocks;
}

function readHead(doc) {
  const head = find(doc, (x) => x.tagName === "head");
  const meta = (k, v) => attr(find(head, (x) => x.tagName === "meta" && attr(x, k) === v), "content");
  return {
    lang: attr(find(doc, (x) => x.tagName === "html"), "lang"),
    title: text(find(head, (x) => x.tagName === "title")),
    description: meta("name", "description"),
    robots: meta("name", "robots"),
    canonical: attr(find(head, (x) => x.tagName === "link" && attr(x, "rel") === "canonical"), "href"),
    ogTitle: meta("property", "og:title"),
    ogDescription: meta("property", "og:description"),
    ogType: meta("property", "og:type"),
    ogImage: meta("property", "og:image"),
    ogImageAlt: meta("property", "og:image:alt"),
    jsonLd: findAll(head, (x) => x.tagName === "script" && attr(x, "type") === "application/ld+json").map((x) =>
      JSON.parse(text(x)),
    ),
  };
}

function parseDateLabel(label) {
  const d = new Date(`${label} 12:00 UTC`);
  if (Number.isNaN(+d)) throw new Error(`Unreadable date "${label}"`);
  return d.toISOString().slice(0, 10);
}

// ── Sitemap (page priorities) ────────────────────────────────────────────
const sitemapXml = await readFile(path.join(DIST, "sitemap.xml"), "utf8");
const sitemap = new Map();
for (const m of sitemapXml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
  const loc = m[1].match(/<loc>(.*?)<\/loc>/)[1];
  sitemap.set(new URL(loc).pathname, {
    lastmod: /<lastmod>/.test(m[1]) ? "build" : undefined,
    changefreq: m[1].match(/<changefreq>(.*?)<\/changefreq>/)[1],
    priority: Number(m[1].match(/<priority>(.*?)<\/priority>/)[1]),
  });
}

// ── Pages ────────────────────────────────────────────────────────────────
async function listPages(dir, rel = "") {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const r = path.join(rel, e.name);
    if (e.isDirectory()) {
      if (e.name !== "blog" && e.name !== "open-graph") out.push(...(await listPages(path.join(dir, e.name), r)));
    } else if (e.name.endsWith(".astro") && !e.name.includes("[")) {
      out.push(r.replace(/\.astro$/, ""));
    }
  }
  return out;
}

const pageFiles = (await listPages(path.join(ORIG, "pages"))).sort();
const footersByLocale = {};
const pages = [];

for (const file of pageFiles) {
  const segs = file.split("/");
  const locale = ["id", "fil", "vi", "de"].includes(segs[0]) && segs.length > 1 ? segs[0] : "en";
  const rest = locale === "en" ? segs : segs.slice(1);
  const p = rest.join("/") === "index" ? "/" : `/${rest.join("/").replace(/\/index$/, "")}`;
  const url = pageUrl(locale, p);
  const html = await readFile(distFile(url), "utf8");
  const doc = parse(html, { sourceCodeLocationInfo: true });
  const h = readHead(doc);
  if ((h.lang ?? "en") !== locale) throw new Error(`${url}: lang ${h.lang} ≠ ${locale}`);
  const body = find(doc, (x) => x.tagName === "body");
  const ui = UI[locale];
  const homePath = pageUrl(locale, "/");

  const page = { path: p, locale, status: "published", blocks: [], faqs: [], footer: "none", seo: {} };
  if (PAIRED.has(p) && (locale === "en" || locale === "id")) page.translationKey = p === "/" ? "home" : p.slice(1);

  if (locale === "en" && p === "/") {
    page.template = "home";
    const d = homeDefaults(APP_URL);
    page.blocks = [
      { id: id(), type: "homeHero", props: d.hero },
      { id: id(), type: "homeSessions", props: d.sessions },
      { id: id(), type: "homeModes", props: d.modes },
      { id: id(), type: "homeWhyItWorks", props: d.why },
      { id: id(), type: "homeFaq", props: d.faq },
      { id: id(), type: "homeFinalCta", props: d.finalCta },
      { id: id(), type: "homeFooter", props: {} },
    ];
  } else {
    const wrap = find(body, (x) => x.tagName === "div" && has(x, "blog"));
    if (!wrap) throw new Error(`${url}: no div.blog`);
    // Article pages that match the landing/content layout exactly use those
    // templates; anything else (e.g. /free) becomes a custom page.
    let article = find(wrap, (x) => x.tagName === "article" && has(x, "blog-article"));
    if (article) {
      const parts = kids(article).filter(isEl);
      const hdr = parts[0];
      const fits =
        parts.length === 3 &&
        hdr.tagName === "header" &&
        has(hdr, "blog-header") &&
        parts[1].tagName === "hr" &&
        has(parts[2], "blog-prose") &&
        !(find(hdr, (x) => has(x, "blog-eyebrow")) && find(hdr, (x) => has(x, "blog-back")));
      if (!fits) article = null;
    }
    const prose = article && find(article, (x) => has(x, "blog-prose"));
    page.template = article ? (has(prose, "blog-prose--guide") ? "landing" : "content") : "custom";

    if (article) {
      const hdr = find(article, (x) => x.tagName === "header" && has(x, "blog-header"));
      const header = { heading: text(find(hdr, (x) => x.tagName === "h1")) };
      const eyebrow = find(hdr, (x) => has(x, "blog-eyebrow"));
      const back = find(hdr, (x) => has(x, "blog-back"));
      if (eyebrow) header.eyebrow = text(eyebrow);
      if (back) {
        const label = text(back).replace(/^←\s*/, "");
        if (label !== ui.backLabel) header.backLabel = label;
        if (attr(back, "href") !== homePath) header.backHref = attr(back, "href");
      }
      const lede = find(hdr, (x) => has(x, "blog-lede"));
      if (lede) {
        const lead = html.slice(innerStart(lede), innerEnd(lede));
        if (lead || page.template === "content") header.lead = lead;
      }
      const metaEl = find(hdr, (x) => has(x, "blog-meta"));
      if (metaEl) header.updated = parseDateLabel(text(metaEl).replace(/^Last updated\s+/, ""));
      page.header = header;
      page.blocks = splitBlocks(html, prose);
    }

    for (const el of kids(wrap).filter(isEl)) {
      if (el.tagName === "astro-island" || el.tagName === "style" || el.tagName === "script" || el === article) continue;
      if (el.tagName === "footer") {
        if (has(el, "site-foot")) page.footer = "site";
        else if (has(el, "blog-foot")) {
          page.footer = "simple";
          page.footerLinks = findAll(el, (x) => x.tagName === "a").map((a) => ({ label: text(a), href: attr(a, "href") }));
          (footersByLocale[locale] ??= []).push(page);
        } else throw new Error(`${url}: unknown footer`);
        continue;
      }
      if (el.tagName === "section" && has(el, "site-cta")) {
        const cta = {};
        const t = text(find(el, (x) => x.tagName === "h2"));
        const tx = find(el, (x) => has(x, "site-cta-text"));
        const more = find(el, (x) => has(x, "site-cta-more"));
        const a = find(el, (x) => x.tagName === "a" && has(x, "site-btn"));
        if (t !== DEFAULT_CTA.title) cta.title = t;
        if (tx) cta.text = text(tx);
        if (more) cta.more = html.slice(innerStart(more), innerEnd(more));
        if (text(a) !== DEFAULT_CTA.label) cta.label = text(a);
        if (attr(a, "href") !== DEFAULT_CTA.href) cta.href = attr(a, "href");
        page.cta = cta;
        continue;
      }
      if (article) {
        // After the article: the FAQ section of the landing template.
        const faq = find(el, (x) => x.tagName === "section" && has(x, "site-faq"));
        if (!faq) throw new Error(`${url}: unexpected <${el.tagName} class="${attr(el, "class")}"> after the article`);
        const f = parseFaqSection(faq);
        page.faqs = f.items;
        const fs = {};
        if (f.eyebrow !== ui.faqEyebrow) fs.eyebrow = f.eyebrow;
        if (f.heading !== ui.faqHeading) fs.heading = f.heading;
        if (f.label !== (fs.heading ?? ui.faqHeading)) fs.label = f.label;
        if (Object.keys(fs).length) page.faqSection = fs;
        continue;
      }
      if (el.tagName === "section" && has(el, "site-section")) {
        const inner = find(el, (x) => has(x, "site-section-inner"));
        const extra = classes(el).filter((c) => c !== "site-section" && c !== "site-section--rule");
        const props = { rule: has(el, "site-section--rule"), wide: has(inner, "site-section-inner--wide"), blocks: splitBlocks(html, inner) };
        if (extra.length) props.className = extra.join(" ");
        if (attr(el, "id")) props.anchor = attr(el, "id");
        if (attr(el, "aria-label")) props.ariaLabel = attr(el, "aria-label");
        page.blocks.push({ id: id(), type: "section", props });
        continue;
      }
      page.blocks.push({ id: id(), type: "richText", props: { html: html.slice(start(el), end(el)) } });
    }
  }

  // SEO
  const absUrl = url === "/" ? `${SITE}/` : `${SITE}${url}`;
  const seo = { title: h.title, description: h.description };
  if (h.canonical !== absUrl) seo.canonical = new URL(h.canonical).pathname;
  if (h.ogTitle !== h.title) seo.ogTitle = h.ogTitle;
  if (h.ogDescription !== h.description) seo.ogDescription = h.ogDescription;
  const defaultOgType = page.template === "landing" ? "article" : "website";
  if (h.ogType !== defaultOgType) seo.ogType = h.ogType;
  if (h.ogImage !== `${SITE}/opengraph-image.png`) seo.ogImage = new URL(h.ogImage).pathname;
  if (h.ogImageAlt !== DEFAULT_OG_ALT) seo.ogImageAlt = h.ogImageAlt;
  if (h.robots) {
    const r = h.robots.split(/\s*,\s*/);
    if (r.includes("noindex")) seo.noindex = true;
    if (r.includes("nofollow")) seo.nofollow = true;
  }

  // Structured data: generated ("auto:*") where the page's fields reproduce
  // it exactly, verbatim otherwise.
  const canonicalPath = seo.canonical ?? url;
  const headline = seo.ogTitle ?? seo.title;
  const faqs = page.faqs.length
    ? page.faqs
    : page.blocks.flatMap((b) =>
        b.type === "faq" || b.type === "homeFaq"
          ? b.props.items
          : b.type === "section"
            ? b.props.blocks.filter((x) => x.type === "faq").flatMap((x) => x.props.items)
            : [],
      );
  const candidates = {
    "auto:breadcrumb": oldSeo.breadcrumbJsonLd([
      { name: ui.homeLabel, path: homePath },
      { name: page.header?.heading ?? headline, path: canonicalPath },
    ]),
    "auto:faq": faqs.length ? oldSeo.faqJsonLd(faqs) : null,
    "auto:organization": oldSeo.organizationJsonLd(),
  };
  if (page.header?.updated) {
    candidates["auto:article"] = oldSeo.articleJsonLd({
      headline,
      description: seo.description,
      path: canonicalPath,
      dateModified: page.header.updated,
      ...(seo.ogImage ? { image: seo.ogImage } : {}),
    });
  }
  const jsonLd = h.jsonLd.map((obj) => Object.keys(candidates).find((k) => candidates[k] && sameJson(candidates[k], obj)) ?? obj);
  const defaults =
    page.template === "landing"
      ? ["auto:breadcrumb", ...(page.header?.updated ? ["auto:article"] : []), ...(faqs.length ? ["auto:faq"] : [])]
      : page.template === "content"
        ? ["auto:breadcrumb"]
        : page.template === "home"
          ? ["auto:organization", ...(faqs.length ? ["auto:faq"] : [])]
          : [];
  if (!sameJson(jsonLd, defaults)) seo.jsonLd = jsonLd;
  page.seo = seo;

  const sm = sitemap.get(url);
  page.sitemap = sm
    ? { priority: sm.priority, changefreq: sm.changefreq, ...(sm.lastmod ? { lastmod: sm.lastmod } : {}) }
    : { include: false };
  if (locale === "en" && (p === "/404" || p === "/500")) delete page.sitemap;
  pages.push(page);
}

// ── Settings ─────────────────────────────────────────────────────────────
const settings = {};
const aboutHtml = await readFile(distFile("/about"), "utf8");
const footEl = find(parse(aboutHtml), (x) => x.tagName === "footer" && has(x, "site-foot"));
const footerColumns = findAll(footEl, (x) => has(x, "site-foot-col")).map((c) => ({
  head: text(find(c, (x) => has(x, "site-foot-head"))),
  links: findAll(c, (x) => x.tagName === "a").map((a) => ({ label: text(a), href: attr(a, "href") })),
}));
const footerMeta = text(find(footEl, (x) => has(x, "site-foot-meta"))).trim();

for (const locale of ["en", "id", "fil", "vi", "de"]) {
  const mod = oldCats[locale];
  const map = locale === "en" ? mod.CATEGORIES : mod[`CATEGORIES_${locale.toUpperCase()}`];
  const order = locale === "en" ? mod.CATEGORY_IDS : Object.keys(map);
  const s = {
    locale,
    categories: order.map((cid) => {
      const c = map[cid];
      return { id: cid, label: c.label, description: c.description, intro: c.intro, pillar: { path: c.pillar.path, label: c.pillar.label } };
    }),
  };
  if (locale === "en") {
    s.footerColumns = footerColumns;
    s.footerMeta = footerMeta;
    s.navLinks = ["features", "free", "pricing", "blog", "about"].map((x) => ({ label: x, href: `/${x}` }));
    s.defaultCta = { ...DEFAULT_CTA };
    s.organization = { name: oldSeo.SITE_NAME, logo: "/icon1.png", email: oldSeo.ORG_EMAIL, sameAs: oldSeo.SAME_AS };
  }
  // The most common simple footer of the language becomes its default.
  const withFooter = footersByLocale[locale] ?? [];
  if (withFooter.length) {
    const counts = new Map();
    for (const pg of withFooter) counts.set(JSON.stringify(pg.footerLinks), (counts.get(JSON.stringify(pg.footerLinks)) ?? 0) + 1);
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    s.simpleFooter = JSON.parse(best);
    for (const pg of withFooter) if (JSON.stringify(pg.footerLinks) === best) delete pg.footerLinks;
  }
  settings[locale] = s;
}

// ── Posts ────────────────────────────────────────────────────────────────
const store = devalue.unflatten(JSON.parse(await readFile(STORE, "utf8")));
const COLLECTIONS = { blog: "en", blogId: "id", blogFil: "fil", blogVi: "vi", blogDe: "de" };
const iso = (d) => new Date(d).toISOString();
const posts = [];
for (const [col, locale] of Object.entries(COLLECTIONS)) {
  for (const e of store.get(col).values()) {
    const d = e.data;
    if ((e.rendered?.metadata?.localImagePaths ?? e.rendered?.metadata?.imagePaths ?? []).length) {
      throw new Error(`${col}/${e.id} uses local images; move them to public/ first`);
    }
    posts.push({
      slug: e.id,
      locale,
      status: d.draft ? "draft" : "published",
      title: d.title,
      description: d.description,
      category: d.category,
      tags: d.tags ?? [],
      author: d.author,
      pubDate: iso(d.pubDate),
      ...(d.updatedDate ? { updatedDate: iso(d.updatedDate) } : {}),
      ...(d.coverImage ? { coverImage: { src: d.coverImage, alt: d.coverImageAlt ?? d.title } } : {}),
      faq: (d.faq ?? []).map((f) => ({ question: f.q, answer: f.a })),
      body: [{ id: id(), type: "markdown", props: { markdown: e.body ?? "" } }],
    });
  }
}

// ── Redirects (content redirects from the old redirects.template) ─────────
const redirects = [
  { from: "/career", to: "/", status: 301 },
  { from: "/study-together", to: "/study-with-me", status: 301, note: "Brand SERP for Study Together" },
  ...[
    "batching-shallow-work-deep-focus",
    "body-doubling-task-initiation-adhd",
    "pomodoro-vs-longer-focus-blocks",
    "protect-first-focus-hour-waking-up",
    "virtual-coworking-vs-zoom-discord-focus",
  ].map((s) => ({ from: `/blog/${s}-2`, to: `/blog/${s}`, status: 301, note: "Near-duplicate post" })),
];

await writeFile(OUT, JSON.stringify({ pages, posts, settings, redirects }, null, 2));
const byTemplate = pages.reduce((m, p) => ((m[p.template] = (m[p.template] ?? 0) + 1), m), {});
console.log(
  `${pages.length} pages ${JSON.stringify(byTemplate)}, ${posts.length} posts, ${Object.keys(settings).length} settings, ${redirects.length} redirects → ${OUT}`,
);
