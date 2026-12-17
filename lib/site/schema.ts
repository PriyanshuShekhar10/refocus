import { z } from "zod";
import {
  LIMITS,
  PAGE_STATUSES,
  PAGE_TEMPLATES,
  POST_STATUSES,
  RESERVED_PAGE_PREFIXES,
  SITE_LOCALES,
} from "./constants";
import { markdownProblems, sanitizeInlineHtml, sanitizeRichHtml } from "./sanitize";

/**
 * Every editable field of refocus.co.in, as zod schemas. The same schemas
 * validate API input and are published as JSON Schema at GET /api/site/schema,
 * so the API documents its own options.
 */

// ── Primitives ─────────────────────────────────────────────────────────────

export function isSafeHref(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  if (v.startsWith("//")) return false;
  if (/^[/#?]/.test(v)) return true;
  try {
    return ["http:", "https:", "mailto:", "tel:"].includes(new URL(v).protocol);
  } catch {
    return false;
  }
}

export function isSafeImageSrc(value: string): boolean {
  const v = value.trim();
  if (v.startsWith("/") && !v.startsWith("//")) return true;
  try {
    return new URL(v).protocol === "https:";
  } catch {
    return false;
  }
}

const text = (max: number) => z.string().trim().max(max);
const requiredText = (max: number) => z.string().trim().min(1).max(max);

export const Href = z
  .string()
  .trim()
  .max(2048)
  .refine(isSafeHref, "must be a relative path (/x, #x, ?x), or an http(s), mailto: or tel: URL");

export const ImageSrc = z
  .string()
  .trim()
  .max(2048)
  .refine(isSafeImageSrc, "must be a site path (/x.png) or an https URL");

export const InlineHtml = (max: number = LIMITS.inlineHtml) =>
  z.string().max(max).transform((v) => sanitizeInlineHtml(v));

export const RichHtml = z
  .string()
  .max(LIMITS.richHtml)
  .transform((v) => sanitizeRichHtml(v));

/** Space-separated CSS class names (must already exist in the site's stylesheet). */
export const ClassName = z
  .string()
  .trim()
  .max(300)
  .regex(/^[A-Za-z0-9_\- ]*$/, "class names may only use letters, digits, - and _");

export const Anchor = z
  .string()
  .trim()
  .max(80)
  .regex(/^[A-Za-z][A-Za-z0-9_\-:.]*$/, "anchor must start with a letter");

export const IsoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2})?)?$/, "use an ISO date like 2026-12-17");

export const Slug = z
  .string()
  .trim()
  .min(1)
  .max(LIMITS.slug)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug may only use a-z, 0-9 and single hyphens");

export const PagePath = z
  .string()
  .trim()
  .max(LIMITS.path)
  .regex(/^\/([a-z0-9-]+(\/[a-z0-9-]+)*)?$/, 'path looks like "/" or "/features" or "/guides/focus" (lowercase, no trailing slash)')
  .refine(
    (p) => !RESERVED_PAGE_PREFIXES.some((r) => p === r || p.startsWith(`${r}/`)),
    "that path belongs to the blog or a generated file",
  );

export const Locale = z.enum(SITE_LOCALES);

// ── Shared objects ─────────────────────────────────────────────────────────

export const Img = z
  .object({
    src: ImageSrc,
    alt: text(300).default(""),
    /** Purely decorative images may have empty alt text. */
    decorative: z.boolean().optional(),
    title: text(300).optional(),
    caption: InlineHtml(600).optional(),
    width: z.number().int().positive().max(12000).optional(),
    height: z.number().int().positive().max(12000).optional(),
    /** `sizes` attribute for responsive images. */
    sizes: text(300).optional(),
    /** Above-the-fold image: loads eagerly with high fetch priority. */
    priority: z.boolean().optional(),
  })
  .refine((i) => i.decorative || i.alt.length > 0, {
    message: "alt text is required (or set decorative: true)",
    path: ["alt"],
  });
export type Img = z.infer<typeof Img>;

export const LinkRel = z.enum(["nofollow", "noopener", "noreferrer", "sponsored", "ugc", "external", "me"]);

export const Button = z.object({
  label: requiredText(160),
  href: Href,
  variant: z.enum(["primary", "white", "secondary", "link"]).default("primary"),
  newTab: z.boolean().optional(),
  rel: z.array(LinkRel).max(6).optional(),
  ariaLabel: text(200).optional(),
  /** Trailing arrow icon. */
  arrow: z.boolean().optional(),
});
export type Button = z.infer<typeof Button>;

export const Link = z.object({
  label: requiredText(160),
  href: Href,
  newTab: z.boolean().optional(),
  rel: z.array(LinkRel).max(6).optional(),
});

export const FaqItem = z.object({
  question: requiredText(400),
  answer: requiredText(4000),
});

const JsonValue: z.ZodType<unknown> = z.lazy(() =>
  z.union([z.string().max(20_000), z.number(), z.boolean(), z.null(), z.array(JsonValue).max(500), z.record(z.string().max(200), JsonValue)]),
);

export const JsonLdObject = z
  .record(z.string().max(200), JsonValue)
  .refine((o) => typeof o["@type"] === "string" || Array.isArray(o["@type"]) || Array.isArray(o["@graph"]), {
    message: 'each JSON-LD object needs an "@type" (or "@graph")',
  });

/**
 * Structured data generated from the page's own fields, so it never drifts
 * from what the page shows. Use these strings inside `seo.jsonLd`, in the
 * order the objects should appear.
 */
export const AUTO_JSON_LD = ["auto:breadcrumb", "auto:article", "auto:faq", "auto:organization"] as const;

export const Seo = z.object({
  /** Full <title>. Omit to use the template default ("<heading> — Refocus"). */
  title: text(LIMITS.title).optional(),
  description: text(LIMITS.description).optional(),
  /** Canonical path or URL; defaults to the page's own URL. */
  canonical: z.string().trim().max(2048).refine(isSafeHref).optional(),
  noindex: z.boolean().default(false),
  nofollow: z.boolean().default(false),
  /** Extra robots directives, e.g. "max-image-preview:large". */
  robotsExtra: text(200).optional(),
  ogTitle: text(LIMITS.title).optional(),
  ogDescription: text(LIMITS.description).optional(),
  ogType: z.enum(["website", "article", "profile"]).optional(),
  ogImage: ImageSrc.optional(),
  ogImageAlt: text(300).optional(),
  twitterCard: z.enum(["summary", "summary_large_image"]).optional(),
  keywords: z.array(text(80)).max(30).optional(),
  /**
   * Structured data, in order. Objects are emitted as-is; the strings
   * "auto:breadcrumb", "auto:article", "auto:faq" and "auto:organization" are
   * generated from the page's heading, dates, FAQ and organization settings.
   * Leave it out to use the template's defaults.
   */
  jsonLd: z.array(z.union([z.enum(AUTO_JSON_LD), JsonLdObject])).max(LIMITS.jsonLd).optional(),
  /** Override the hreflang alternates (otherwise derived from the site's language pairs). */
  hreflang: z.array(z.object({ hreflang: text(20), href: z.string().url() })).max(10).optional(),
});
export type Seo = z.infer<typeof Seo>;

// ── Blocks ─────────────────────────────────────────────────────────────────

const blockBase = {
  id: z.string().trim().max(40).regex(/^[A-Za-z0-9_-]+$/).optional(),
  /** Hide without deleting. */
  hidden: z.boolean().optional(),
};

const block = <T extends string, P extends z.ZodRawShape>(type: T, props: P) =>
  z.object({ ...blockBase, type: z.literal(type), props: z.object(props) });

const RichTextBlock = block("richText", {
  /** Sanitised HTML. `{{year}}` is replaced with the current year at build time. */
  html: RichHtml,
  /** Optional wrapper <div class="...">. */
  className: ClassName.optional(),
});

const MarkdownBlock = block("markdown", {
  /** Rendered by the site's markdown pipeline. No raw HTML; links must be safe. */
  markdown: z
    .string()
    .max(LIMITS.markdown)
    .superRefine((md, ctx) => {
      for (const message of markdownProblems(md)) ctx.addIssue({ code: "custom", message });
    }),
  className: ClassName.optional(),
});

const HeadingBlock = block("heading", {
  text: requiredText(300),
  level: z.number().int().min(1).max(6).default(2),
  anchor: Anchor.optional(),
  className: ClassName.optional(),
});

const ImageBlock = block("image", {
  image: Img,
  /** Wrap the image in a link. */
  link: Href.optional(),
  className: ClassName.optional(),
});

const GalleryBlock = block("gallery", {
  images: z.array(Img).min(1).max(24),
  columns: z.number().int().min(1).max(4).default(3),
  className: ClassName.optional(),
});

const ButtonBlock = block("button", {
  button: Button,
  align: z.enum(["left", "center", "right"]).default("left"),
  className: ClassName.optional(),
});

const ButtonGroupBlock = block("buttonGroup", {
  buttons: z.array(Button).min(1).max(6),
  align: z.enum(["left", "center", "right"]).default("left"),
  className: ClassName.optional(),
});

const CtaBlock = block("cta", {
  title: text(300).optional(),
  text: text(1000).optional(),
  /** Small line under the text (may contain links). */
  more: InlineHtml(600).optional(),
  label: text(120).optional(),
  href: Href.optional(),
});

const FaqBlock = block("faq", {
  items: z.array(FaqItem).min(1).max(LIMITS.faq),
  eyebrow: text(80).optional(),
  heading: text(200).optional(),
  label: text(200).optional(),
  /** Wrap in a full-width page section. */
  section: z.boolean().default(false),
});

const TableBlock = block("table", {
  caption: InlineHtml(300).optional(),
  /** Column headings (inline HTML). Leave the first one empty for a row-header table. */
  columns: z.array(InlineHtml(600)).max(12).default([]),
  rows: z
    .array(
      z.object({
        /** Optional row heading rendered as <th>. */
        header: InlineHtml(600).optional(),
        cells: z.array(InlineHtml(2000)).max(12),
      }),
    )
    .min(1)
    .max(200),
  className: ClassName.optional(),
});

const CardGridBlock = block("cardGrid", {
  title: text(200).optional(),
  titleStyle: z.enum(["title", "kicker"]).default("title"),
  sub: InlineHtml(2000).optional(),
  variant: z.enum(["default", "numbered"]).default("default"),
  cards: z
    .array(
      z.object({
        title: requiredText(200),
        text: InlineHtml(2000).default(""),
        href: Href.optional(),
        image: Img.optional(),
      }),
    )
    .min(1)
    .max(24),
});

const StepsBlock = block("steps", {
  items: z.array(InlineHtml(1000)).min(1).max(30),
  ordered: z.boolean().default(true),
});

const CalloutBlock = block("callout", {
  tone: z.enum(["info", "tip", "warning"]).default("info"),
  title: text(200).optional(),
  html: RichHtml,
});

const QuoteBlock = block("quote", {
  text: InlineHtml(2000),
  cite: text(200).optional(),
  citeHref: Href.optional(),
});

const VideoBlock = block("video", {
  provider: z.enum(["youtube", "vimeo"]),
  videoId: z.string().trim().regex(/^[A-Za-z0-9_-]{4,40}$/),
  title: requiredText(200),
  start: z.number().int().min(0).optional(),
});

const DividerBlock = block("divider", {});

const SpacerBlock = block("spacer", { size: z.enum(["sm", "md", "lg"]).default("md") });

const PostListBlock = block("postList", {
  heading: text(200).optional(),
  category: text(60).optional(),
  tag: text(60).optional(),
  limit: z.number().int().min(1).max(24).default(6),
});

const PricingBlock = block("pricing", {
  tiers: z
    .array(
      z.object({
        name: requiredText(80),
        badge: text(60).optional(),
        price: requiredText(40),
        period: text(40).optional(),
        note: text(200).optional(),
        features: z.array(text(200)).max(30).default([]),
        button: Button.optional(),
        sticker: text(80).optional(),
        highlighted: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(4),
  updated: IsoDate.optional(),
});

const StatsBlock = block("stats", {
  items: z.array(z.object({ value: requiredText(40), label: requiredText(120) })).min(1).max(8),
});

const TestimonialsBlock = block("testimonials", {
  heading: text(200).optional(),
  items: z
    .array(
      z.object({
        quote: requiredText(1200),
        name: requiredText(120),
        role: text(120).optional(),
        avatar: Img.optional(),
      }),
    )
    .min(1)
    .max(12),
});

// Homepage sections. Each carries every word, link and image of that section.
const HomeHeroBlock = block("homeHero", {
  wordmark: text(40).default("refocus"),
  /** Tooltip on the mascot. */
  mascotTitle: text(120).optional(),
  title: requiredText(200),
  sub: requiredText(600),
  primary: Button,
  /** Small sticker next to the main button. */
  sticker: text(80).optional(),
  signIn: Link.optional(),
  /** The two people in the hero collage: their photo/GIF and current task. */
  people: z
    .array(
      z.object({
        name: requiredText(40),
        image: ImageSrc,
        alt: text(300).optional(),
        /** Name as shown on the task card ("lin is working on…"). */
        taskName: requiredText(40),
        task: requiredText(120),
      }),
    )
    .length(2),
  dashboard: z.object({
    /** Site asset rendered through the image optimiser (default: the real dashboard screenshot). */
    image: ImageSrc.optional(),
    alt: requiredText(300),
    label: text(80).default("refocus · dashboard"),
  }),
});

const HomeSessionsBlock = block("homeSessions", {
  title: requiredText(200),
  lengths: z
    .array(z.object({ minutes: z.number().int().min(5).max(240), name: requiredText(60), recommended: z.boolean().optional() }))
    .min(1)
    .max(5),
  defaultMinutes: z.number().int().min(5).max(240),
  badge: text(40).default("recommended"),
  unit: text(10).default("min"),
  /** `{minutes}` is replaced with the selected length. */
  ctaLabel: requiredText(120),
  /** `{minutes}` is replaced with the selected length. */
  ctaHref: Href,
  radioLabel: text(80).default("Session length"),
});

const HomeModesBlock = block("homeModes", {
  title: requiredText(200),
  sub: text(400).optional(),
  timers: z.object({ title: requiredText(120), body: requiredText(400) }),
  friends: z.object({
    title: requiredText(120),
    body: requiredText(400),
    people: z
      .array(
        z.object({
          name: requiredText(40),
          status: requiredText(80),
          bg: z.string().regex(/^#[0-9A-Fa-f]{3,8}$/),
          ink: z.string().regex(/^#[0-9A-Fa-f]{3,8}$/),
          canInvite: z.boolean().optional(),
        }),
      )
      .max(6),
    inviteLabel: text(40).default("invite"),
  }),
  chat: z.object({
    title: requiredText(120),
    body: requiredText(400),
    messages: z.array(z.object({ who: requiredText(40), text: requiredText(200) })).max(8),
  }),
});

const HomeWhyBlock = block("homeWhyItWorks", {
  eyebrow: text(80).optional(),
  title: requiredText(200),
  reasons: z
    .array(
      z.object({
        num: requiredText(8),
        title: requiredText(120),
        text: requiredText(600),
        href: Href.optional(),
        bg: z.string().regex(/^#[0-9A-Fa-f]{3,8}$/),
        shadow: z.string().regex(/^#[0-9A-Fa-f]{3,8}$/),
      }),
    )
    .min(1)
    .max(6),
});

const HomeFaqBlock = block("homeFaq", {
  eyebrow: text(80).optional(),
  title: requiredText(200),
  items: z.array(FaqItem).min(1).max(LIMITS.faq),
});

const HomeFinalCtaBlock = block("homeFinalCta", {
  title: requiredText(200),
  button: Button,
  mascotTitle: text(120).optional(),
});

const HomeFooterBlock = block("homeFooter", {
  /** The link columns come from settings (footerColumns); this overrides the small meta line. */
  meta: text(200).optional(),
});

/** Blocks allowed inside a `section`. */
export const CONTENT_BLOCKS = [
  RichTextBlock,
  MarkdownBlock,
  HeadingBlock,
  ImageBlock,
  GalleryBlock,
  ButtonBlock,
  ButtonGroupBlock,
  CtaBlock,
  FaqBlock,
  TableBlock,
  CardGridBlock,
  StepsBlock,
  CalloutBlock,
  QuoteBlock,
  VideoBlock,
  DividerBlock,
  SpacerBlock,
  PostListBlock,
  PricingBlock,
  StatsBlock,
  TestimonialsBlock,
] as const;

export const HOME_BLOCKS = [
  HomeHeroBlock,
  HomeSessionsBlock,
  HomeModesBlock,
  HomeWhyBlock,
  HomeFaqBlock,
  HomeFinalCtaBlock,
  HomeFooterBlock,
] as const;

export const ContentBlock = z.discriminatedUnion("type", [...CONTENT_BLOCKS]);

const SectionBlock = block("section", {
  /** Adds the thin top rule between sections. */
  rule: z.boolean().default(false),
  wide: z.boolean().default(false),
  anchor: Anchor.optional(),
  ariaLabel: text(200).optional(),
  className: ClassName.optional(),
  blocks: z.array(ContentBlock).max(LIMITS.blocks),
});

export const Block = z.discriminatedUnion("type", [...CONTENT_BLOCKS, ...HOME_BLOCKS, SectionBlock]);
export type Block = z.infer<typeof Block>;
export type BlockInput = z.input<typeof Block>;

export const BLOCK_TYPES = Block.options.map((o) => o.shape.type.value) as string[];

export const Blocks = z.array(Block).max(LIMITS.blocks);

// ── Posts ──────────────────────────────────────────────────────────────────

export const PostFields = z.object({
  slug: Slug,
  locale: Locale.default("en"),
  status: z.enum(POST_STATUSES).default("published"),
  /** Required when status is "scheduled". */
  publishAt: IsoDate.optional(),
  title: requiredText(LIMITS.title),
  description: requiredText(LIMITS.description),
  category: requiredText(60),
  tags: z.array(text(60)).max(LIMITS.tags).default([]),
  author: requiredText(120).default("Refocus Team"),
  pubDate: IsoDate,
  updatedDate: IsoDate.optional(),
  coverImage: Img.optional(),
  /** FAQ shown as structured data (FAQPage). */
  faq: z.array(FaqItem).max(LIMITS.faq).default([]),
  body: Blocks.min(1),
  /** Posts sharing a key are linked with hreflang across languages. */
  translationKey: text(120).optional(),
  seo: Seo.partial().default({}),
});
export type PostFields = z.infer<typeof PostFields>;

export const PostCreate = PostFields.extend({
  pubDate: IsoDate.optional(),
}).superRefine((p, ctx) => {
  if (p.status === "scheduled" && !p.publishAt) {
    ctx.addIssue({ code: "custom", path: ["publishAt"], message: 'publishAt is required when status is "scheduled"' });
  }
});

/** Fields of a post that PATCH may change (everything except identity). */
export const PostPatch = PostFields.omit({ locale: true }).partial();

// ── Pages ──────────────────────────────────────────────────────────────────

export const PageHeader = z.object({
  eyebrow: text(120).optional(),
  heading: requiredText(300),
  /** Intro paragraph under the heading (inline HTML). */
  lead: InlineHtml(3000).optional(),
  /** Shown as "Last updated <date>". */
  updated: IsoDate.optional(),
  backLabel: text(80).optional(),
  backHref: Href.optional(),
});

export const PageCta = z.object({
  title: text(300).optional(),
  text: text(1000).optional(),
  more: InlineHtml(600).optional(),
  label: text(120).optional(),
  href: Href.optional(),
});

export const PageFields = z.object({
  path: PagePath,
  locale: Locale.default("en"),
  status: z.enum(PAGE_STATUSES).default("published"),
  /**
   * home: the homepage sections. landing: guide/comparison layout with header,
   * FAQ and CTA. content: plain article layout. custom: just the navbar,
   * your blocks and the footer.
   */
  template: z.enum(PAGE_TEMPLATES),
  header: PageHeader.optional(),
  blocks: Blocks.default([]),
  /** FAQ section (landing template) and FAQPage structured data. */
  faqs: z.array(FaqItem).max(LIMITS.faq).default([]),
  faqSection: z.object({ eyebrow: text(80).optional(), heading: text(200).optional(), label: text(200).optional() }).optional(),
  /** Blue call-to-action band before the footer; null hides it. */
  cta: PageCta.nullable().optional(),
  /** site: the blue link footer. simple: one line of links (footerLinks or the language's simpleFooter). */
  footer: z.enum(["site", "simple", "none"]).default("site"),
  /** Links of this page's simple footer (default: settings.simpleFooter). */
  footerLinks: z.array(Link).max(20).optional(),
  /** Pages sharing a key are linked with hreflang across languages. */
  translationKey: text(120).optional(),
  seo: Seo.default({ noindex: false, nofollow: false }),
  /** sitemap.xml entry. Noindex pages are always left out. */
  sitemap: z
    .object({
      include: z.boolean().default(true),
      priority: z.number().min(0).max(1).optional(),
      changefreq: z.enum(["always", "hourly", "daily", "weekly", "monthly", "yearly", "never"]).optional(),
      /** ISO date, or "build" for the time of each build. */
      lastmod: z.union([z.literal("build"), IsoDate]).optional(),
    })
    .optional(),
});
export type PageFields = z.infer<typeof PageFields>;

const HOME_BLOCK_TYPES = new Set(["homeHero", "homeSessions", "homeModes", "homeWhyItWorks", "homeFaq", "homeFinalCta", "homeFooter"]);

/** Rules that need several fields at once (create and every update). */
export function checkPage(p: { locale?: string; path?: string; template?: string; header?: unknown; blocks?: { type: string }[] }): string[] {
  const errors: string[] = [];
  const isHome = (p.locale ?? "en") === "en" && p.path === "/";
  if ((p.template === "landing" || p.template === "content") && !p.header) {
    errors.push(`header: required for the ${p.template} template`);
  }
  if (isHome && p.template !== "home") errors.push('template: the English homepage must use the "home" template');
  if (!isHome && p.template === "home") errors.push('template: "home" is only for the English homepage (path "/")');
  (p.blocks ?? []).forEach((b, i) => {
    const home = HOME_BLOCK_TYPES.has(b.type);
    if (p.template === "home" && !home) errors.push(`blocks.${i}: the homepage only takes home* blocks`);
    if (p.template !== "home" && home) errors.push(`blocks.${i}: ${b.type} only works on the homepage`);
  });
  return errors;
}

export const PageCreate = PageFields.superRefine((p, ctx) => {
  for (const message of checkPage(p)) ctx.addIssue({ code: "custom", path: [], message });
});
export const PagePatch = PageFields.omit({ locale: true }).partial();

// ── Settings ───────────────────────────────────────────────────────────────

export const CategorySettings = z.object({
  id: Slug,
  label: requiredText(80),
  description: requiredText(400),
  intro: requiredText(3000),
  pillar: z.object({ path: Href, label: requiredText(120) }),
});

export const SiteSettings = z.object({
  locale: Locale,
  /** Blog categories for this language. */
  categories: z.array(CategorySettings).max(40).default([]),
  /** Footer link columns (blue site footer + homepage footer). */
  footerColumns: z
    .array(z.object({ head: requiredText(60), links: z.array(Link).max(20) }))
    .max(8)
    .default([]),
  footerMeta: text(200).optional(),
  /** Small text footer used by the language pages. */
  simpleFooter: z.array(Link).max(20).default([]),
  /** Top navigation links. */
  navLinks: z.array(Link).max(12).default([]),
  /** Default blue call-to-action band. */
  defaultCta: PageCta.optional(),
  organization: z
    .object({
      name: requiredText(120),
      logo: ImageSrc.optional(),
      email: z.string().email().optional(),
      sameAs: z.array(z.string().url()).max(20).default([]),
    })
    .optional(),
  /** Blog UI strings for this language (headings, labels, pagination…). */
  blogUi: z.record(z.string().max(60), text(2000)).optional(),
  /** Page UI strings: homeLabel, backLabel, faqHeading, faqEyebrow, updatedLabel. */
  pageUi: z.record(z.string().max(60), text(300)).optional(),
});
export type SiteSettings = z.infer<typeof SiteSettings>;
export const SiteSettingsPatch = SiteSettings.omit({ locale: true }).partial();

// ── Redirects ──────────────────────────────────────────────────────────────

export const RedirectFields = z.object({
  from: z
    .string()
    .trim()
    .max(LIMITS.path)
    .regex(/^\/[^\s?#]*$/, 'from must be a site path like "/old-page"'),
  to: Href,
  status: z.union([z.literal(301), z.literal(302), z.literal(307), z.literal(308)]).default(301),
  note: text(300).optional(),
});
export type RedirectFields = z.infer<typeof RedirectFields>;

// ── Helpers ────────────────────────────────────────────────────────────────

/** Turn a zod error into readable "path: message" strings. */
export function formatZodError(err: z.ZodError): string[] {
  return err.issues.map((i) => {
    const path = i.path.length ? i.path.join(".") : "(body)";
    return `${path}: ${i.message}`;
  });
}
