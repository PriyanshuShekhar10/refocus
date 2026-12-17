/**
 * Loads the site content seed (from the marketing repo's
 * scripts/cms/extract-seed.mjs) through the same validation as the API.
 *
 *   node scripts/site/run.cjs scripts/site/seed.ts --in seed.json --export out.json
 *     Validate everything and write what GET /api/site/export would return
 *     after an import (for a local parity build). Touches no database.
 *
 *   node scripts/site/run.cjs scripts/site/seed.ts --in seed.json --import
 *     Write it to MongoDB. Idempotent: documents that were already edited
 *     through the API (version > 1) are never overwritten.
 */
import { readFile, writeFile } from "node:fs/promises";
import { ObjectId, type Db } from "mongodb";
import { COLLECTIONS, SITE_LOCALES } from "@/lib/site/constants";
import { RedirectFields, SiteSettings, formatZodError } from "@/lib/site/schema";
import { KINDS, contentOf, ensureSiteIndexes, isLive, validateContent, type Kind } from "@/lib/site/store";

type Seed = {
  pages: Record<string, unknown>[];
  posts: Record<string, unknown>[];
  settings: Record<string, Record<string, unknown>>;
  redirects: Record<string, unknown>[];
};

const MIGRATION = "migration";
const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

function validateAll(seed: Seed) {
  const errors: string[] = [];
  const check = <T>(label: string, fn: () => T): T | null => {
    try {
      return fn();
    } catch (err) {
      const e = err as { message: string; details?: unknown };
      errors.push(`${label}: ${e.message} ${e.details ? JSON.stringify(e.details) : ""}`);
      return null;
    }
  };
  const posts = seed.posts.map((p) => check(`post ${p.locale}/${p.slug}`, () => validateContent("post", p)));
  const pages = seed.pages.map((p) => check(`page ${p.locale}${p.path}`, () => validateContent("page", p)));
  const settings = Object.fromEntries(
    SITE_LOCALES.map((l) => {
      const parsed = SiteSettings.safeParse({ ...(seed.settings[l] ?? {}), locale: l });
      if (!parsed.success) errors.push(`settings ${l}: ${formatZodError(parsed.error).join("; ")}`);
      return [l, parsed.success ? parsed.data : null];
    }),
  );
  const redirects = seed.redirects.map((r) => {
    const parsed = RedirectFields.safeParse(r);
    if (!parsed.success) errors.push(`redirect ${r.from}: ${formatZodError(parsed.error).join("; ")}`);
    return parsed.success ? parsed.data : null;
  });
  if (errors.length) {
    console.error(errors.join("\n"));
    throw new Error(`${errors.length} invalid document(s)`);
  }
  return {
    posts: posts as Record<string, unknown>[],
    pages: pages as Record<string, unknown>[],
    settings: settings as Record<string, Record<string, unknown>>,
    redirects: redirects as Record<string, unknown>[],
  };
}

const byString = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Same shape and order as lib/site/export.ts buildExport. */
function asExport(v: ReturnType<typeof validateAll>) {
  const clean = (d: Record<string, unknown>) => JSON.parse(JSON.stringify(contentOf(d)));
  return {
    schemaVersion: 1,
    posts: v.posts
      .filter((p) => isLive(p))
      .map((p) => ({ ...clean(p), status: "published" }))
      .sort(
        (a, b) =>
          byString(a.locale, b.locale) || byString(String(b.pubDate), String(a.pubDate)) || byString(a.slug, b.slug),
      ),
    pages: v.pages
      .filter((p) => isLive(p))
      .map(clean)
      .sort((a, b) => byString(a.locale, b.locale) || byString(a.path, b.path)),
    settings: Object.fromEntries(SITE_LOCALES.map((l) => [l, v.settings[l] ? clean(v.settings[l]) : null])),
    redirects: v.redirects
      .map((r) => ({ from: r.from as string, to: r.to as string, status: r.status as number }))
      .sort((a, b) => byString(a.from, b.from)),
  };
}

async function upsertMigrated(db: Db, col: string, filter: Record<string, unknown>, content: Record<string, unknown>, kind: Kind | "settings") {
  const c = db.collection(col);
  const existing = await c.findOne(filter);
  if (existing && (existing.version > 1 || existing.createdBy !== MIGRATION)) return "kept";
  const now = new Date();
  const doc = {
    _id: existing?._id ?? new ObjectId(),
    ...content,
    version: 1,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    ...(kind === "settings" ? {} : { deletedAt: null }),
    createdBy: MIGRATION,
    updatedBy: MIGRATION,
  };
  await c.replaceOne({ _id: doc._id }, doc, { upsert: true });
  await db.collection(COLLECTIONS.revisions).deleteMany({ kind, docId: doc._id });
  await db.collection(COLLECTIONS.revisions).insertOne({
    kind,
    docId: doc._id,
    locale: content.locale,
    key: kind === "settings" ? content.locale : content[KINDS[kind as Kind].keyField],
    version: 1,
    action: "create",
    by: MIGRATION,
    at: now,
    snapshot: { ...content, deletedAt: null },
  });
  return existing ? "replaced" : "created";
}

async function main() {
  const input = arg("in");
  if (!input) throw new Error("--in seed.json is required");
  const seed = JSON.parse(await readFile(input, "utf8")) as Seed;
  const valid = validateAll(seed);
  console.log(`valid: ${valid.posts.length} posts, ${valid.pages.length} pages, ${Object.keys(valid.settings).length} settings, ${valid.redirects.length} redirects`);

  const out = arg("export");
  if (out) {
    await writeFile(out, JSON.stringify(asExport(valid)));
    console.log(`export → ${out}`);
  }

  if (process.argv.includes("--import")) {
    const { getDb } = await import("@/lib/mongodb");
    const db = await getDb();
    await ensureSiteIndexes(db);
    const tally: Record<string, number> = {};
    const count = (k: string) => (tally[k] = (tally[k] ?? 0) + 1);
    for (const p of valid.posts) count(`posts ${await upsertMigrated(db, COLLECTIONS.posts, { locale: p.locale, slug: p.slug }, p, "post")}`);
    for (const p of valid.pages) count(`pages ${await upsertMigrated(db, COLLECTIONS.pages, { locale: p.locale, path: p.path }, p, "page")}`);
    for (const [l, s] of Object.entries(valid.settings)) {
      if (s) count(`settings ${await upsertMigrated(db, COLLECTIONS.settings, { locale: l }, s, "settings")}`);
    }
    for (const r of valid.redirects) {
      const res = await db.collection(COLLECTIONS.redirects).updateOne(
        { from: r.from },
        { $setOnInsert: { ...r, createdAt: new Date(), createdBy: MIGRATION } },
        { upsert: true },
      );
      count(`redirects ${res.upsertedCount ? "created" : "kept"}`);
    }
    console.log(tally);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
