# Site content API (refocus.co.in)

Every page and blog post on refocus.co.in, in every language (`en`, `id`, `fil`, `vi`, `de`), is stored in MongoDB. This API is how you create, edit, publish, unpublish, delete and restore them. It also covers navigation, the footer, categories, redirects and images.

The site stays a static Astro build. When a change affects something live, the API starts the "Deploy marketing site" workflow. Astro rebuilds every page as plain HTML, optimizes images, and the change is live in about 2–3 minutes. Pages you don't change come out of the build exactly the same.

Base URL: `https://dashboard.refocus.co.in`

```bash
export API=https://dashboard.refocus.co.in/api/site
export KEY=rfk_...   # your API key
```

## Keys

Every call except `GET /export` needs a key:

```bash
curl -H "Authorization: Bearer $KEY" $API/posts
# or: -H "x-api-key: $KEY"
```

Each key has **scopes**:

| Scope | Allows |
|---|---|
| `read` | All GET endpoints |
| `write` | Create and edit drafts, edit blocks, duplicate, roll back |
| `publish` | Anything that changes what is live: publishing, editing live content, settings, redirects, rebuilds |
| `delete` | Delete and undelete content, delete redirects and images |
| `media` | Upload images and edit their alt, title and caption |
| `admin` | Permanent deletes (`?hard=true`) |

### Creating and revoking keys

Keys are shown once and only their SHA-256 is stored. You can manage them from the command line:

```bash
node --env-file=.env scripts/site/run.cjs scripts/site/keys.ts create "Content team" read,write,publish,media,delete
node --env-file=.env scripts/site/run.cjs scripts/site/keys.ts list
node --env-file=.env scripts/site/run.cjs scripts/site/keys.ts revoke "Content team"
```

Or, from the browser console while signed in to the dashboard as an admin:

```js
await (await fetch("/api/site/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Content team", scopes: ["read", "write", "publish", "media", "delete"] }) })).json()
// list keys: GET /api/site/keys
// revoke one: DELETE /api/site/keys/{id}
```

The old `BLOG_PUBLISH_KEY` keeps working with every scope.

## Discover every option

```bash
curl -H "Authorization: Bearer $KEY" $API/schema
```

This returns every block type, field, enum, limit and locale as JSON Schema, plus the endpoint list. Treat it as the source of truth; this document is a guide.

## Rules for every write

- **Versions.** Each post, page and settings document has a `version`. When you change an existing item, send the version you last read. Any of these works:
  - `If-Match: "4"` header
  - `?version=4`
  - `"version": 4` in the body

  If someone else saved in between, you get `409` with the current version and content. `?force=true` skips the check.
- **`?dryRun=true`** validates the request and returns the result without saving.
- **`?deploy=false`** saves without rebuilding. Use it to batch several edits, then call `POST /rebuild`.
- **Errors** come back as `{ "error": "...", "details": [...] }`. The status is 400 for validation, 401 for no or a bad key, 403 for a missing scope, 404 for not found and 409 for conflicts. Unknown fields are rejected, not ignored, so typos are caught.
- **Response.** Every write returns the saved item (`post` or `page`, including the new `version`) and a `deploy` object saying whether the site is rebuilding.
- **Dates.** `pubDate` and `updated` change only when you send them. Nothing is re-dated automatically.

## Posts

The URL is `/blog/{slug}` for English and `/{locale}/blog/{slug}` for other languages.

```bash
# List posts. Filters: locale, status (draft|published|scheduled), category, tag, q,
# deleted (only|include), full=1 (with bodies), page, pageSize
curl -H "Authorization: Bearer $KEY" "$API/posts?locale=en&category=adhd&page=1"

# Read one post
curl -H "Authorization: Bearer $KEY" $API/posts/en/my-post

# Create a post. status defaults to "published"; send "draft" to keep it private.
curl -X POST $API/posts -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" -d '{
  "slug": "deep-work-with-a-partner",
  "locale": "en",
  "status": "draft",
  "title": "Deep work with a partner",
  "description": "Why working next to someone helps you start, and how to set it up.",
  "category": "productivity",
  "tags": ["deep work", "body doubling"],
  "author": "Refocus Team",
  "coverImage": { "src": "https://….public.blob.vercel-storage.com/cover.png", "alt": "Two people working at a desk", "width": 1600, "height": 900 },
  "faq": [{ "question": "Is it free?", "answer": "Yes, Refocus is free." }],
  "body": [
    { "type": "markdown", "props": { "markdown": "Starting is the hard part.\n\n## Why it works\n\n…" } },
    { "type": "button", "props": { "button": { "label": "Start a session", "href": "https://dashboard.refocus.co.in/auth/sign-up", "arrow": true } } }
  ],
  "seo": { "title": "Deep work with a partner | Refocus", "keywords": ["deep work"], "ogImage": "https://…/og.png" }
}'

# Change some fields (PATCH merges; null removes a field)
curl -X PATCH "$API/posts/en/deep-work-with-a-partner" -H "Authorization: Bearer $KEY" \
  -H 'If-Match: "1"' -H "Content-Type: application/json" -d '{ "title": "Deep work, together" }'

# Replace the whole post (PUT): send every field. A different slug renames it and adds a 301.
curl -X PUT "$API/posts/en/deep-work-with-a-partner" -H "Authorization: Bearer $KEY" \
  -H 'If-Match: "2"' -H "Content-Type: application/json" -d @post.json

# Publish now, or schedule
curl -X POST $API/posts/en/deep-work-with-a-partner/publish -H "Authorization: Bearer $KEY" -H 'If-Match: "3"'
curl -X POST $API/posts/en/deep-work-with-a-partner/publish -H "Authorization: Bearer $KEY" -H 'If-Match: "3"' \
  -H "Content-Type: application/json" -d '{ "publishAt": "2026-12-24T06:00:00Z" }'

# Unpublish (back to draft; the URL stops working)
curl -X POST $API/posts/en/deep-work-with-a-partner/unpublish -H "Authorization: Bearer $KEY" -H 'If-Match: "4"'

# Copy, e.g. to start a translation (linked by translationKey, so hreflang connects them)
curl -X POST $API/posts/en/deep-work-with-a-partner/duplicate -H "Authorization: Bearer $KEY" \
  -H "Content-Type: application/json" -d '{ "slug": "kerja-fokus-bersama", "locale": "id" }'

# Delete. It can be restored, and ?redirectTo adds a 301 from the old URL.
curl -X DELETE "$API/posts/en/deep-work-with-a-partner?redirectTo=/blog" -H "Authorization: Bearer $KEY" -H 'If-Match: "5"'
curl -X POST $API/posts/en/deep-work-with-a-partner/restore -H "Authorization: Bearer $KEY"
# Permanent delete (admin scope, only after a normal delete)
curl -X DELETE "$API/posts/en/deep-work-with-a-partner?hard=true" -H "Authorization: Bearer $KEY"

# History and rollback. A rollback restores an old version's content as a new version;
# the current slug and publish status stay as they are.
curl -H "Authorization: Bearer $KEY" $API/posts/en/deep-work-with-a-partner/revisions
curl -H "Authorization: Bearer $KEY" $API/posts/en/deep-work-with-a-partner/revisions/2
curl -X POST $API/posts/en/deep-work-with-a-partner/revisions/2/restore -H "Authorization: Bearer $KEY" -H 'If-Match: "6"'
```

A post's `category` must be one of its language's categories (see Settings).

## Pages

Pages are addressed by language and path, with the path as a query parameter, so `/` and nested paths work: `/pages/en?path=/features`, `/pages/id?path=/`.

Templates:

| `template` | Use |
|---|---|
| `home` | The English homepage only, built from `home*` blocks |
| `landing` | Feature, alternative and use-case pages: header, blocks, FAQ, blue CTA, blue footer |
| `content` | Legal, help and other text pages: header, blocks, simple footer |
| `custom` | Free layout: only your blocks, between the navbar and the footer |

Page fields:

- `header`: `{ eyebrow, heading*, lead, updated, backLabel, backHref }`. Required for `landing` and `content`.
- `blocks`
- `faqs`: `[{ question, answer }]`
- `faqSection`: `{ eyebrow, heading, label }`
- `cta`: `{ title, text, more, label, href }` (`null` hides it)
- `footer`: `site`, `simple` or `none`
- `footerLinks`
- `translationKey`
- `seo`
- `sitemap`: `{ include, priority, changefreq, lastmod }`

```bash
curl -H "Authorization: Bearer $KEY" "$API/pages?locale=en"
curl -H "Authorization: Bearer $KEY" "$API/pages/en?path=/pricing"

curl -X POST $API/pages -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" -d '{
  "path": "/guides/focus", "locale": "en", "template": "landing", "status": "draft",
  "header": { "eyebrow": "Guide", "heading": "How to focus", "lead": "A short guide.", "updated": "2026-12-17" },
  "blocks": [{ "type": "richText", "props": { "html": "<p>Intro…</p>" } }],
  "faqs": [{ "question": "Is it free?", "answer": "Yes." }],
  "cta": { "title": "Try a session", "label": "Start free", "href": "https://dashboard.refocus.co.in/auth/sign-up" },
  "seo": { "title": "How to focus | Refocus", "description": "…" }
}'

curl -X PATCH "$API/pages/en?path=/pricing" -H "Authorization: Bearer $KEY" -H 'If-Match: "1"' \
  -H "Content-Type: application/json" -d '{ "header": { "heading": "Pricing", "updated": "2026-12-17" } }'

# The same actions as posts, with ?path=
curl -X POST "$API/pages/en/publish?path=/guides/focus" -H "Authorization: Bearer $KEY" -H 'If-Match: "1"'
curl -X POST "$API/pages/en/unpublish?path=/guides/focus" …
curl -X POST "$API/pages/en/duplicate?path=/guides/focus" -d '{ "path": "/panduan-fokus", "locale": "id" }' …
curl -X DELETE "$API/pages/en?path=/guides/focus&redirectTo=/features" …
curl -X POST "$API/pages/en/restore?path=/guides/focus" …
curl "$API/pages/en/revisions?path=/guides/focus" …
```

Some pages can be edited but not moved, unpublished or deleted, because every build needs them: the English `/`, `/404` and `/500`. English pages can't use paths under `/id`, `/fil`, `/vi` or `/de`. Those sections belong to the other languages.

## Blocks

Post bodies (`body`) and page `blocks` are lists of blocks: `{ "id", "type", "hidden"?, "props" }`. `id` is assigned automatically. `hidden: true` keeps a block saved but off the page.

You can edit one block without sending the whole document. For pages, use `$API/pages/en/blocks…?path=/x`.

```bash
curl -H "Authorization: Bearer $KEY" $API/posts/en/my-post/blocks
# Insert at a position (or "before"/"after" a block id; "parentId" to insert inside a section)
curl -X POST $API/posts/en/my-post/blocks -H "Authorization: Bearer $KEY" -H 'If-Match: "3"' -H "Content-Type: application/json" \
  -d '{ "position": 2, "block": { "type": "image", "props": { "image": { "src": "https://…/chart.png", "alt": "Sessions per week", "width": 1200, "height": 800, "caption": "Weekly sessions" } } } }'
# Edit (props merge)
curl -X PATCH $API/posts/en/my-post/blocks/b1a2b3c4d -H "Authorization: Bearer $KEY" -H 'If-Match: "4"' -H "Content-Type: application/json" -d '{ "props": { "align": "center" } }'
# Replace, remove, move, reorder
curl -X PUT    $API/posts/en/my-post/blocks/b1a2b3c4d -d '{ "block": { … } }' …
curl -X DELETE $API/posts/en/my-post/blocks/b1a2b3c4d …
curl -X POST   $API/posts/en/my-post/blocks/b1a2b3c4d/move -d '{ "after": "b9f8e7d6c" }' …
curl -X POST   $API/posts/en/my-post/blocks/reorder -d '{ "order": ["b…", "b…", "b…"] }' …
```

### Block types

Fields marked * are required.

| Type | Props |
|---|---|
| `markdown` | `markdown`*, `className`. Rendered by the site's markdown pipeline. No raw HTML; links must be relative, http(s), mailto or tel. |
| `richText` | `html`*, `className`. HTML is sanitised: safe tags and attributes only, no scripts or event handlers. `{{year}}` becomes the current year. |
| `heading` | `text`*, `level` (1–6, default 2), `anchor` |
| `image` | `image`* (Image), `link` |
| `gallery` | `images`* (Image[]), `columns` (1–4, default 3) |
| `button` | `button`* (Button), `align` (left, center, right) |
| `buttonGroup` | `buttons`* (Button[]), `align` |
| `cta` | Blue call-to-action band: `title`, `text`, `more`, `label`, `href` |
| `faq` | `items`* (`[{question, answer}]`), `eyebrow`, `heading`, `label`, `section`. On pages, adds FAQ structured data through `auto:faq`. Posts use the post's `faq` field for that. |
| `table` | `columns`, `rows`* (`[{header, cells[]}]`), `caption` |
| `cardGrid` | `title`, `titleStyle` (title, kicker), `sub`, `variant` (default, numbered), `cards`* (`[{title, text, href, image}]`) |
| `steps` | `items`*, `ordered` |
| `callout` | `tone` (info, tip, warning), `title`, `html`* |
| `quote` | `text`*, `cite`, `citeHref` |
| `video` | `provider`* (youtube, vimeo), `videoId`*, `title`*, `start` |
| `divider`, `spacer` | `spacer` takes `size` (sm, md, lg) |
| `postList` | Latest posts: `heading`, `category`, `tag`, `limit` |
| `pricing` | `tiers`* (`[{name, price, period, badge, note, features[], button, sticker, highlighted}]`), `updated` |
| `stats` | `items`* (`[{value, label}]`) |
| `testimonials` | `heading`, `items`* (`[{quote, name, role, avatar}]`) |
| `section` | A wrapper with its own blocks: `blocks`*, `rule`, `wide`, `anchor`, `ariaLabel`, `className` |
| `homeHero`, `homeSessions`, `homeModes`, `homeWhyItWorks`, `homeFaq`, `homeFinalCta`, `homeFooter` | The homepage sections. Every text, button and image on the homepage is a prop here; see `/schema`. |

**Image**:

- `src`*: an https URL or a site path such as `/dashboard.png`
- `alt`: required unless `decorative: true`
- `title`, `caption`
- `width`, `height`: prevents layout shift
- `sizes`
- `priority`: loads it eagerly, for images above the fold

At build time, Astro turns uploaded and remote images into optimized AVIF/WebP `<picture>` elements.

**Button**:

- `label`*, `href`*
- `variant`: primary, white, secondary or link
- `newTab`, `rel`, `ariaLabel`
- `arrow`

## SEO

Every post and page has `seo`. All fields are optional and fall back to sensible defaults (title, description, canonical URL and the default OG image):

| Field | |
|---|---|
| `title`, `description` | The `<title>` and meta description |
| `canonical` | Canonical URL override |
| `noindex`, `nofollow`, `robotsExtra` | Robots meta. `noindex` also drops the URL from the sitemap and hreflang. |
| `ogTitle`, `ogDescription`, `ogType`, `ogImage`, `ogImageAlt`, `twitterCard` | Social cards |
| `keywords` | Meta keywords |
| `hreflang` | Override the language alternates (normally derived from `translationKey`) |
| `jsonLd` | Structured data: your own schema.org objects and/or the tokens `auto:breadcrumb`, `auto:article`, `auto:faq` and `auto:organization`, which are generated from the content. Leave it out to keep the template's defaults. |

Posts and pages in different languages that share a `translationKey` are linked with hreflang automatically. Pages also take `sitemap: { include, priority, changefreq, lastmod }`.

## Images (media)

```bash
# Upload (up to 4 MB); returns { image: { src, width, height } } ready to use in a block
curl -X POST $API/media -H "Authorization: Bearer $KEY" -F file=@chart.png -F "alt=Sessions per week"
# Import from a URL (up to 10 MB)
curl -X POST $API/media -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" -d '{ "url": "https://example.com/photo.jpg", "alt": "…" }'
curl -H "Authorization: Bearer $KEY" "$API/media?q=chart"
curl -X PATCH $API/media/{id} -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" -d '{ "alt": "Better alt text" }'
curl -X DELETE $API/media/{id} -H "Authorization: Bearer $KEY"   # refused while a page or post uses it (?force=true overrides)
```

## Settings (per language)

```bash
curl -H "Authorization: Bearer $KEY" $API/settings/en
curl -X PATCH $API/settings/en -H "Authorization: Bearer $KEY" -H 'If-Match: "1"' -H "Content-Type: application/json" \
  -d '{ "navLinks": [{ "label": "features", "href": "/features" }, { "label": "blog", "href": "/blog" }] }'
```

| Field | |
|---|---|
| `categories` | Blog categories: `{ id, label, description, intro, pillar: { path, label } }`. A category can't be removed while posts use it. |
| `navLinks` | The top navigation |
| `footerColumns`, `footerMeta` | The blue site footer |
| `simpleFooter` | The one-line footer of content pages |
| `defaultCta` | The default blue CTA band |
| `organization` | Name, email, logo and `sameAs` (social profiles), used in structured data |
| `blogUi`, `pageUi` | Interface text, such as "Read →", "Last updated" and pagination |

## Redirects

```bash
curl -H "Authorization: Bearer $KEY" $API/redirects
curl -X POST $API/redirects -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" -d '{ "from": "/old", "to": "/new", "status": 301 }'
curl -X PATCH  $API/redirects/{id} -H "Authorization: Bearer $KEY" -d '{ "to": "/newer" }' …
curl -X DELETE $API/redirects/{id} -H "Authorization: Bearer $KEY"
```

Renaming a slug or path, or deleting with `redirectTo`, adds a redirect automatically. Redirect loops are refused. Chains are collapsed so every old URL goes straight to the final one.

## Builds

```bash
curl -X POST $API/rebuild -H "Authorization: Bearer $KEY"        # rebuild now (e.g. after ?deploy=false edits)
curl -H "Authorization: Bearer $KEY" $API/build-status           # recent builds and their result
curl $API/export                                                 # public: the published content the build reads
```

Scheduled posts go live through an hourly cron job that rebuilds the site once their `publishAt` has passed, so a post appears within about two hours of its time (Vercel Hobby runs each hourly job at some point within its hour).

Every deploy saves the content it was built from as a GitHub Actions artifact named `site-content-<run id>`, kept for 90 days. If the export can't be fetched, the build fails and the live site keeps its last good version.

## Safety notes

- Nothing on the live site changes unless you change it through this API. Unedited pages build to the same HTML.
- Every saved version is kept as a revision, so any edit or delete can be rolled back.
- Drafts, scheduled posts before their time and deleted content are never in `/export`, the sitemap, RSS or hreflang.
