import { defineCollection, z } from "astro:content";
import type { Loader, LoaderContext } from "astro/loaders";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * All posts and pages come from the dashboard's site content API (MongoDB),
 * fetched once per build into src/generated/site-content.json by
 * scripts/cms/fetch-content.mjs. A failed fetch fails the build, so the live
 * site keeps its last good version instead of dropping content.
 *
 * Markdown is rendered here with Astro's own markdown pipeline, so posts look
 * exactly as they did when they were markdown files.
 */

type Block = { id?: string; type: string; hidden?: boolean; props: Record<string, unknown> };
type Img = { src: string; alt: string; decorative?: boolean; title?: string; caption?: string; width?: number; height?: number };
type Post = {
  slug: string;
  locale: string;
  title: string;
  description: string;
  category: string;
  tags: string[];
  author: string;
  pubDate: string;
  updatedDate?: string;
  coverImage?: Img;
  faq: { question: string; answer: string }[];
  body: Block[];
  translationKey?: string;
  seo?: Record<string, unknown>;
};
type Page = { locale: string; path: string; blocks: Block[]; [key: string]: unknown };
type Settings = { categories?: { id: string }[] } | null;
type Content = { posts: Post[]; pages: Page[]; settings: Record<string, Settings> };

const CONTENT_FILE = resolve(process.cwd(), "src/generated/site-content.json");

let cached: Content | undefined;
function content(): Content {
  if (!cached) {
    try {
      cached = JSON.parse(readFileSync(CONTENT_FILE, "utf8")) as Content;
    } catch (err) {
      throw new Error(
        `Site content missing (${CONTENT_FILE}). Run "node scripts/cms/fetch-content.mjs" first. ${(err as Error).message}`,
      );
    }
  }
  return cached;
}

function categoryIds(locale: string): [string, ...string[]] {
  const ids = (content().settings[locale]?.categories ?? []).map((c) => c.id);
  if (!ids.length) throw new Error(`No blog categories in the ${locale} site settings`);
  return ids as [string, ...string[]];
}

/** Renders every markdown block (also inside sections) to HTML in place. */
async function renderBlocks(ctx: LoaderContext, blocks: Block[]): Promise<Block[]> {
  const out: Block[] = [];
  for (const b of blocks) {
    if (b.hidden) continue;
    if (b.type === "markdown") {
      const rendered = await ctx.renderMarkdown(String(b.props.markdown ?? ""));
      out.push({ ...b, props: { ...b.props, html: rendered.html } });
    } else if (b.type === "section" && Array.isArray(b.props.blocks)) {
      out.push({ ...b, props: { ...b.props, blocks: await renderBlocks(ctx, b.props.blocks as Block[]) } });
    } else {
      out.push(b);
    }
  }
  return out;
}

/** Plain text of a post body, for reading time and llms-full.txt. */
function bodyText(blocks: Block[]): string {
  return blocks
    .filter((b) => !b.hidden)
    .map((b) => {
      if (b.type === "markdown") return String(b.props.markdown ?? "");
      if (b.type === "section") return bodyText((b.props.blocks as Block[]) ?? []);
      const p = b.props as Record<string, unknown>;
      const text = [p.text, p.html, p.title, p.heading]
        .filter((x): x is string => typeof x === "string")
        .join("\n");
      return text.replace(/<[^>]+>/g, " ");
    })
    .join("\n\n");
}

function postsLoader(locale: string): Loader {
  return {
    name: `site-posts-${locale}`,
    async load(ctx) {
      ctx.store.clear();
      const posts = content().posts.filter((p) => p.locale === locale);
      for (const p of posts) {
        const visible = p.body.filter((b) => !b.hidden);
        // A post that is one markdown block renders exactly like the old
        // markdown files did (<Content />); anything richer uses the blocks.
        const single = visible.length === 1 && visible[0].type === "markdown";
        const markdown = single ? String(visible[0].props.markdown ?? "") : bodyText(p.body);
        const data = await ctx.parseData({
          id: p.slug,
          data: {
            title: p.title,
            description: p.description,
            pubDate: p.pubDate,
            updatedDate: p.updatedDate,
            category: p.category,
            tags: p.tags,
            author: p.author,
            coverImage: p.coverImage?.src,
            coverImageAlt: p.coverImage?.alt,
            cover: p.coverImage,
            faq: p.faq.map((f) => ({ q: f.question, a: f.answer })),
            seo: p.seo ?? {},
            translationKey: p.translationKey,
            blocks: single ? undefined : await renderBlocks(ctx, p.body),
          },
        });
        ctx.store.set({
          id: p.slug,
          data,
          body: markdown,
          rendered: single ? await ctx.renderMarkdown(markdown) : undefined,
          digest: ctx.generateDigest(JSON.stringify(p)),
        });
      }
      ctx.logger.info(`${posts.length} ${locale} post(s)`);
    },
  };
}

const seo = z.record(z.string(), z.any()).default({});
const blocks = z.array(z.any()).optional();
const cover = z.any().optional();

function postSchema(locale: string, defaultAuthor: string) {
  return z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    category: z.enum(categoryIds(locale)),
    tags: z.array(z.string()).default([]),
    author: z.string().default(defaultAuthor),
    coverImage: z.string().optional(),
    coverImageAlt: z.string().optional(),
    /** The full cover image (alt, title, caption, size). */
    cover,
    /** Answer-first FAQ (also emitted as FAQPage structured data). */
    faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
    draft: z.boolean().default(false),
    seo,
    translationKey: z.string().optional(),
    /** Set when the body is more than one markdown block. */
    blocks,
    ...(locale === "en" ? {} : { locale: z.literal(locale).default(locale) }),
  });
}

const blog = defineCollection({ loader: postsLoader("en"), schema: postSchema("en", "Refocus Team") });
const blogId = defineCollection({ loader: postsLoader("id"), schema: postSchema("id", "Tim Refocus") });
const blogFil = defineCollection({ loader: postsLoader("fil"), schema: postSchema("fil", "Tim Refocus") });
const blogVi = defineCollection({ loader: postsLoader("vi"), schema: postSchema("vi", "Refocus Team") });
const blogDe = defineCollection({ loader: postsLoader("de"), schema: postSchema("de", "Refocus Team") });

/** Every page of the site (homepage, guides, legal pages, language hubs…). */
const pages = defineCollection({
  loader: {
    name: "site-pages",
    async load(ctx) {
      ctx.store.clear();
      for (const page of content().pages) {
        const id = `${page.locale}:${page.path}`;
        const data = await ctx.parseData({ id, data: { ...page, blocks: await renderBlocks(ctx, page.blocks ?? []) } });
        ctx.store.set({ id, data, digest: ctx.generateDigest(JSON.stringify(page)) });
      }
      ctx.logger.info(`${content().pages.length} page(s)`);
    },
  },
  schema: z
    .object({
      locale: z.enum(["en", "id", "fil", "vi", "de"]),
      path: z.string(),
      template: z.enum(["home", "landing", "content", "custom"]),
      blocks: z.array(z.any()),
    })
    .passthrough(),
});

export const collections = { blog, blogId, blogFil, blogVi, blogDe, pages };
