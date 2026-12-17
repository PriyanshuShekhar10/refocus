/** Human-readable endpoint list, returned by GET /api/site/schema. */
export const SITE_API_ENDPOINTS = [
  { method: "GET", path: "/api/site/schema", scope: "read", does: "Every option, block type and field as JSON Schema" },

  { method: "GET", path: "/api/site/posts", scope: "read", does: "List posts (?locale&status&category&tag&q&deleted=only|include&full=1&page&pageSize)" },
  { method: "POST", path: "/api/site/posts", scope: "write (+publish if live)", does: "Create a post" },
  { method: "GET", path: "/api/site/posts/{locale}/{slug}", scope: "read", does: "Get a post (?deleted=true to see a deleted one)" },
  { method: "PUT", path: "/api/site/posts/{locale}/{slug}", scope: "write (+publish if live)", does: "Replace a post (send every field; a new slug renames it with a 301)" },
  { method: "PATCH", path: "/api/site/posts/{locale}/{slug}", scope: "write (+publish if live)", does: "Change some fields; null removes a field" },
  { method: "DELETE", path: "/api/site/posts/{locale}/{slug}", scope: "delete", does: "Delete (restorable). ?redirectTo=/x adds a 301. ?hard=true (admin) purges a deleted post" },
  { method: "POST", path: "/api/site/posts/{locale}/{slug}/publish", scope: "publish", does: 'Publish now, or schedule with { "publishAt": ISO }' },
  { method: "POST", path: "/api/site/posts/{locale}/{slug}/unpublish", scope: "publish", does: "Back to draft (the URL stops working)" },
  { method: "POST", path: "/api/site/posts/{locale}/{slug}/duplicate", scope: "write", does: '{ "slug", "locale"?, "status"? } copy, e.g. to start a translation' },
  { method: "POST", path: "/api/site/posts/{locale}/{slug}/restore", scope: "delete", does: "Undo a delete" },
  { method: "GET", path: "/api/site/posts/{locale}/{slug}/revisions", scope: "read", does: "Version history" },
  { method: "GET", path: "/api/site/posts/{locale}/{slug}/revisions/{version}", scope: "read", does: "One old version's content" },
  { method: "POST", path: "/api/site/posts/{locale}/{slug}/revisions/{version}/restore", scope: "write", does: "Roll back to an old version's content (saved as a new version; the current slug/path and publish status are kept)" },
  { method: "GET", path: "/api/site/posts/{locale}/{slug}/blocks[/{blockId}]", scope: "read", does: "The body blocks, or one block" },
  { method: "POST", path: "/api/site/posts/{locale}/{slug}/blocks", scope: "write", does: '{ "block", "position"? | "before"? | "after"?, "parentId"? } insert a block' },
  { method: "PATCH", path: "/api/site/posts/{locale}/{slug}/blocks/{blockId}", scope: "write", does: '{ "props"?, "hidden"? } edit one block (props merge)' },
  { method: "PUT", path: "/api/site/posts/{locale}/{slug}/blocks/{blockId}", scope: "write", does: '{ "block" } replace one block in place' },
  { method: "DELETE", path: "/api/site/posts/{locale}/{slug}/blocks/{blockId}", scope: "write", does: "Remove one block" },
  { method: "POST", path: "/api/site/posts/{locale}/{slug}/blocks/{blockId}/move", scope: "write", does: '{ "position"? | "before"? | "after"?, "parentId"? }' },
  { method: "POST", path: "/api/site/posts/{locale}/{slug}/blocks/reorder", scope: "write", does: '{ "order": [ids], "parentId"? }' },

  { method: "GET", path: "/api/site/pages", scope: "read", does: "List pages (?locale&status&template&q&deleted&full&page&pageSize)" },
  { method: "POST", path: "/api/site/pages", scope: "write (+publish if live)", does: "Create a page" },
  { method: "GET|PUT|PATCH|DELETE", path: "/api/site/pages/{locale}?path=/x", scope: "as for posts", does: "One page; same rules as posts (use ?path=/ for the homepage)" },
  { method: "…", path: "/api/site/pages/{locale}/{publish|unpublish|duplicate|restore|revisions|blocks…}?path=/x", scope: "as for posts", does: "Same actions as posts" },

  { method: "GET", path: "/api/site/settings/{locale}", scope: "read", does: "Categories, footer, navigation, default CTA, organization, blog UI text" },
  { method: "PUT|PATCH", path: "/api/site/settings/{locale}", scope: "publish", does: "Replace or change settings" },

  { method: "GET", path: "/api/site/redirects", scope: "read", does: "All redirects" },
  { method: "POST", path: "/api/site/redirects", scope: "publish", does: '{ "from", "to", "status"? } create/replace (loops refused, chains collapsed)' },
  { method: "PATCH|DELETE", path: "/api/site/redirects/{id}", scope: "publish / delete", does: "Change or remove a redirect" },

  { method: "GET", path: "/api/site/media", scope: "read", does: "Uploaded images (?q&page&pageSize)" },
  { method: "POST", path: "/api/site/media", scope: "media", does: 'Upload (multipart "file", ≤4 MB) or import { "url" } (≤10 MB); returns src, width, height' },
  { method: "GET|PATCH|DELETE", path: "/api/site/media/{id}", scope: "read / media / delete", does: "Details and usage, edit alt/title/caption, delete (refused while used unless ?force=true)" },

  { method: "POST", path: "/api/site/rebuild", scope: "publish", does: "Rebuild the site now" },
  { method: "GET", path: "/api/site/build-status", scope: "read", does: "Recent builds and their result" },

  { method: "GET", path: "/api/site/export", scope: "public", does: "Published content as the site build reads it" },
  { method: "GET|POST", path: "/api/site/keys", scope: "dashboard admin session", does: "List or create API keys" },
  { method: "DELETE", path: "/api/site/keys/{id}", scope: "dashboard admin session", does: "Revoke a key" },
] as const;

export const SITE_API_COMMON = {
  auth: "Authorization: Bearer <key> (or x-api-key: <key>)",
  versioning:
    'Writes to an existing item need the version you edited: If-Match: "<version>", ?version=N or "version" in the body. 409 = someone else saved first. ?force=true skips the check.',
  flags: "?dryRun=true validates and shows the result without saving. ?deploy=false saves without rebuilding (then POST /api/site/rebuild).",
  publishing: "Changes to live content rebuild refocus.co.in automatically (about 2–3 minutes).",
};
