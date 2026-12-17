import { ObjectId, type Db, type Filter, type Document } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { COLLECTIONS, LIMITS, type SiteLocale, isProtectedPage } from "./constants";
import { ensureBlockIds } from "./blocks";
import { SiteError } from "./errors";
import type { SiteCaller } from "./auth";
import {
  PageCreate,
  PageFields,
  PostCreate,
  PostFields,
  SiteSettings,
  formatZodError,
} from "./schema";
import { postUrlPath, pageUrlPath } from "./urls";
import { clearRedirectFrom, upsertRedirect } from "./redirects";

/**
 * Versioned storage for posts, pages and settings. Every write:
 * - validates and sanitises the whole document,
 * - checks the caller's `version` (optimistic locking) unless forced,
 * - bumps `version` and stores a full revision snapshot (site_revisions).
 * Deletes are soft (restorable) unless hard-deleted afterwards.
 */

export type Kind = "post" | "page";
export type ExpectedVersion = number | "force";

type Meta = {
  _id: ObjectId;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  createdBy?: string;
  updatedBy?: string;
  /** Set once a scheduled post's go-live rebuild has been triggered. */
  scheduledBuiltAt?: Date | null;
};
export type StoredDoc = Document & Meta & { locale: SiteLocale };

const META_KEYS = new Set([
  "_id", "id", "version", "createdAt", "updatedAt", "deletedAt", "createdBy", "updatedBy", "scheduledBuiltAt", "url",
]);

export const KINDS = {
  post: {
    col: COLLECTIONS.posts,
    keyField: "slug",
    blocksField: "body",
    schema: PostCreate,
    fields: PostFields,
    url: (d: { locale: SiteLocale; slug?: unknown }) => postUrlPath(d.locale, String(d.slug)),
  },
  page: {
    col: COLLECTIONS.pages,
    keyField: "path",
    blocksField: "blocks",
    schema: PageCreate,
    fields: PageFields,
    url: (d: { locale: SiteLocale; path?: unknown }) => pageUrlPath(d.locale, String(d.path)),
  },
} as const;

let indexesReady: Promise<void> | null = null;
export function ensureSiteIndexes(db: Db): Promise<void> {
  if (!indexesReady) {
    indexesReady = (async () => {
      await Promise.all([
        db.collection(COLLECTIONS.posts).createIndex({ locale: 1, slug: 1 }, { unique: true }),
        db.collection(COLLECTIONS.posts).createIndex({ locale: 1, status: 1, pubDate: -1 }),
        db.collection(COLLECTIONS.pages).createIndex({ locale: 1, path: 1 }, { unique: true }),
        db.collection(COLLECTIONS.settings).createIndex({ locale: 1 }, { unique: true }),
        db.collection(COLLECTIONS.redirects).createIndex({ from: 1 }, { unique: true }),
        db.collection(COLLECTIONS.revisions).createIndex({ kind: 1, docId: 1, version: -1 }),
        db.collection(COLLECTIONS.keys).createIndex({ sha256: 1 }, { unique: true }),
        db.collection(COLLECTIONS.media).createIndex({ url: 1 }, { unique: true }),
      ]);
    })().catch((err) => {
      indexesReady = null;
      throw err;
    });
  }
  return indexesReady;
}

export async function siteDb(): Promise<Db> {
  const db = await getDb();
  await ensureSiteIndexes(db);
  return db;
}

// ── Pure helpers ───────────────────────────────────────────────────────────

/** The editable content of a stored document (no ids, versions or timestamps). */
export function contentOf(doc: Document): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc)) if (!META_KEYS.has(k)) out[k] = v;
  return out;
}

/** JSON-safe API representation. */
export function serialize(kind: Kind | "settings", doc: Document | null): Record<string, unknown> | null {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  const out: Record<string, unknown> = { id: String(_id), ...JSON.parse(JSON.stringify(rest)) };
  if (kind !== "settings") out.url = KINDS[kind].url(doc as StoredDoc);
  return out;
}

export function isLive(doc: Document, now = new Date()): boolean {
  if (doc.deletedAt) return false;
  if (doc.status === "published") return true;
  return doc.status === "scheduled" && typeof doc.publishAt === "string" && new Date(doc.publishAt) <= now;
}

/** Reject top-level fields the schema doesn't know (zod would drop them silently). */
export function unknownFields(kind: Kind | "settings", input: Record<string, unknown>): string[] {
  const shape =
    kind === "settings" ? SiteSettings.shape : kind === "post" ? PostFields.shape : PageFields.shape;
  return Object.keys(input).filter((k) => !(k in shape) && !META_KEYS.has(k));
}

/** Validate a full document; returns the sanitised content with block ids. */
export function validateContent(kind: Kind, input: Record<string, unknown>): Record<string, unknown> {
  const unknown = unknownFields(kind, input);
  if (unknown.length) {
    throw new SiteError(400, "Validation failed", unknown.map((k) => `${k}: unknown field`));
  }
  const parsed = KINDS[kind].schema.safeParse(input);
  if (!parsed.success) throw new SiteError(400, "Validation failed", formatZodError(parsed.error));
  const data = { ...(parsed.data as Record<string, unknown>) };
  const field = KINDS[kind].blocksField;
  data[field] = ensureBlockIds((data[field] as never[]) ?? []);
  if (kind === "post" && !data.pubDate) data.pubDate = new Date().toISOString();
  return data;
}

/** Merge a PATCH body into the current content. `null` removes a field (`cta: null` hides the CTA). */
export function mergePatch(current: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out = { ...current, ...patch };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null && k !== "cta") delete out[k];
  }
  return out;
}

// ── Reads ──────────────────────────────────────────────────────────────────

function keyFilter(kind: Kind, locale: SiteLocale, key: string): Filter<Document> {
  return { locale, [KINDS[kind].keyField]: key };
}

export async function getDoc(
  db: Db,
  kind: Kind,
  locale: SiteLocale,
  key: string,
  opts: { includeDeleted?: boolean } = {},
): Promise<StoredDoc | null> {
  const doc = (await db.collection(KINDS[kind].col).findOne(keyFilter(kind, locale, key))) as StoredDoc | null;
  if (!doc) return null;
  if (doc.deletedAt && !opts.includeDeleted) return null;
  return doc;
}

export async function requireDoc(
  db: Db,
  kind: Kind,
  locale: SiteLocale,
  key: string,
  opts: { includeDeleted?: boolean } = {},
): Promise<StoredDoc> {
  const doc = await getDoc(db, kind, locale, key, opts);
  if (!doc) throw new SiteError(404, `No ${kind} at ${KINDS[kind].url({ locale, slug: key, path: key })}`);
  return doc;
}

export type ListQuery = {
  locale?: SiteLocale;
  status?: string;
  category?: string;
  tag?: string;
  template?: string;
  q?: string;
  deleted?: "exclude" | "only" | "include";
  full?: boolean;
  page?: number;
  pageSize?: number;
};

export async function listDocs(db: Db, kind: Kind, query: ListQuery) {
  const filter: Filter<Document> = {};
  if (query.locale) filter.locale = query.locale;
  if (query.status) filter.status = query.status;
  if (query.category) filter.category = query.category;
  if (query.tag) filter.tags = query.tag;
  if (query.template) filter.template = query.template;
  if (query.deleted === "only") filter.deletedAt = { $ne: null };
  else if (query.deleted !== "include") filter.deletedAt = null;
  if (query.q) {
    const rx = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 100), "i");
    filter.$or = [{ title: rx }, { description: rx }, { [KINDS[kind].keyField]: rx }, { "header.heading": rx }, { "seo.title": rx }];
  }
  const pageSize = Math.min(Math.max(query.pageSize ?? 50, 1), LIMITS.pageSize);
  const page = Math.max(query.page ?? 1, 1);
  const projection = query.full ? {} : { [KINDS[kind].blocksField]: 0 };
  const sort: Record<string, 1 | -1> = kind === "post" ? { locale: 1, pubDate: -1, slug: 1 } : { locale: 1, path: 1 };
  const col = db.collection(KINDS[kind].col);
  const [items, total] = await Promise.all([
    col.find(filter, { projection }).sort(sort).skip((page - 1) * pageSize).limit(pageSize).toArray(),
    col.countDocuments(filter),
  ]);
  return { items: items.map((d) => serialize(kind, d)), total, page, pageSize };
}

// ── Revisions ──────────────────────────────────────────────────────────────

const MAX_REVISIONS = 200;

async function recordRevision(db: Db, kind: Kind | "settings", doc: Document, action: string, caller: SiteCaller) {
  const col = db.collection(COLLECTIONS.revisions);
  await col.insertOne({
    kind,
    docId: doc._id,
    locale: doc.locale,
    key: kind === "settings" ? doc.locale : doc[KINDS[kind].keyField],
    version: doc.version,
    action,
    by: caller.keyName,
    at: new Date(),
    snapshot: { ...contentOf(doc), deletedAt: doc.deletedAt ?? null },
  });
  const old = await col
    .find({ kind, docId: doc._id }, { projection: { _id: 1 } })
    .sort({ version: -1 })
    .skip(MAX_REVISIONS)
    .toArray();
  if (old.length) await col.deleteMany({ _id: { $in: old.map((o) => o._id) } });
}

export async function listRevisions(db: Db, kind: Kind | "settings", docId: ObjectId) {
  const revs = await db
    .collection(COLLECTIONS.revisions)
    .find({ kind, docId }, { projection: { snapshot: 0 } })
    .sort({ version: -1 })
    .toArray();
  return revs.map(({ _id, docId: _d, ...r }) => ({ id: String(_id), ...r }));
}

export async function getRevision(db: Db, kind: Kind | "settings", docId: ObjectId, version: number) {
  return db.collection(COLLECTIONS.revisions).findOne({ kind, docId, version });
}

// ── Writes ─────────────────────────────────────────────────────────────────

export type WriteOpts = { dryRun?: boolean };
export type WriteResult = { doc: StoredDoc; dryRun?: boolean; renamed?: { from: string; to: string } };

function requireVersion(expected: ExpectedVersion | null): ExpectedVersion {
  if (expected === null) {
    throw new SiteError(
      428,
      'Send the version you are editing (If-Match header, ?version=N or "version" in the body) so concurrent edits are not lost. Use ?force=true to overwrite regardless.',
    );
  }
  return expected;
}

/**
 * A post's category has to be one of its language's categories (settings), or
 * the site build would reject it. Checked here so the API says so up front.
 */
async function checkPostCategory(db: Db, kind: Kind, content: Record<string, unknown>) {
  if (kind !== "post") return;
  const settings = await getSettings(db, content.locale as SiteLocale);
  const ids = ((settings?.categories as { id: string }[] | undefined) ?? []).map((c) => c.id);
  if (!ids.includes(String(content.category))) {
    throw new SiteError(400, "Validation failed", [
      ids.length
        ? `category: "${content.category}" is not a ${content.locale} category. Use one of: ${ids.join(", ")} (or add it in /api/site/settings/${content.locale}).`
        : `category: ${content.locale} has no categories yet; add them in /api/site/settings/${content.locale} first.`,
    ]);
  }
}

export async function createDoc(
  db: Db,
  kind: Kind,
  input: Record<string, unknown>,
  caller: SiteCaller,
  opts: WriteOpts = {},
): Promise<WriteResult> {
  const content = validateContent(kind, input);
  await checkPostCategory(db, kind, content);
  const k = KINDS[kind];
  const locale = content.locale as SiteLocale;
  const key = String(content[k.keyField]);
  const existing = await db.collection(k.col).findOne(keyFilter(kind, locale, key));
  if (existing) {
    throw new SiteError(
      409,
      existing.deletedAt
        ? `A deleted ${kind} already uses ${k.url({ locale, slug: key, path: key })}. Restore it (POST …/restore) or delete it permanently first.`
        : `A ${kind} already exists at ${k.url({ locale, slug: key, path: key })}. Edit it with PUT/PATCH, or choose another ${k.keyField}.`,
    );
  }
  const now = new Date();
  const doc = {
    _id: new ObjectId(),
    ...content,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    createdBy: caller.keyName,
    updatedBy: caller.keyName,
  } as StoredDoc;
  if (opts.dryRun) return { doc, dryRun: true };
  try {
    await db.collection(k.col).insertOne(doc);
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new SiteError(409, `A ${kind} already exists at that address`);
    throw err;
  }
  await recordRevision(db, kind, doc, "create", caller);
  if (isLive(doc)) await clearRedirectFrom(db, k.url(doc));
  return { doc };
}

/** Write new content over an existing document (PUT/PATCH/block edits/restores). */
export async function commitContent(
  db: Db,
  kind: Kind,
  current: StoredDoc,
  nextContent: Record<string, unknown>,
  action: string,
  caller: SiteCaller,
  expected: ExpectedVersion | null,
  opts: WriteOpts = {},
): Promise<WriteResult> {
  if (kind === "page" && isProtectedPage(current.locale, String(current.path))) {
    if (nextContent.path !== undefined && nextContent.path !== current.path) {
      throw new SiteError(409, `${current.path} (${current.locale}) can't be moved; every build needs it. Edit it in place.`);
    }
    if (nextContent.status !== undefined && nextContent.status !== "published") {
      throw new SiteError(409, `${current.path} (${current.locale}) can't be unpublished; every build needs it.`);
    }
  }
  const want = requireVersion(expected);
  const k = KINDS[kind];
  if (nextContent.locale !== undefined && nextContent.locale !== current.locale) {
    throw new SiteError(400, "locale can't change; use POST …/duplicate with a locale to make a translation");
  }
  const content = validateContent(kind, { ...nextContent, locale: current.locale });
  await checkPostCategory(db, kind, content);
  const oldKey = String(current[k.keyField]);
  const newKey = String(content[k.keyField]);
  const renamed = oldKey !== newKey;
  if (renamed) {
    const clash = await db.collection(k.col).findOne(keyFilter(kind, current.locale, newKey));
    if (clash) throw new SiteError(409, `Another ${kind} already uses ${k.url({ locale: current.locale, slug: newKey, path: newKey })}`);
  }
  if (want !== "force" && want !== current.version) {
    throw new SiteError(409, `Version conflict: you sent version ${want} but the ${kind} is at version ${current.version}`, {
      currentVersion: current.version,
      current: serialize(kind, current),
    });
  }
  const now = new Date();
  const next = {
    _id: current._id,
    ...content,
    version: current.version + 1,
    createdAt: current.createdAt,
    updatedAt: now,
    deletedAt: current.deletedAt ?? null,
    createdBy: current.createdBy,
    updatedBy: caller.keyName,
    scheduledBuiltAt: content.status === "scheduled" && content.publishAt === current.publishAt ? current.scheduledBuiltAt ?? null : null,
  } as StoredDoc;
  const fromUrl = k.url(current);
  const toUrl = k.url(next);
  if (opts.dryRun) return { doc: next, dryRun: true, ...(renamed ? { renamed: { from: fromUrl, to: toUrl } } : {}) };

  const res = await db
    .collection(k.col)
    .findOneAndReplace({ _id: current._id, version: current.version }, next, { returnDocument: "after" });
  if (!res) {
    const latest = await db.collection(k.col).findOne({ _id: current._id });
    throw new SiteError(409, `Version conflict: the ${kind} changed while you were saving`, {
      currentVersion: latest?.version,
      current: serialize(kind, latest),
    });
  }
  const saved = res as StoredDoc;
  await recordRevision(db, kind, saved, action, caller);
  if (renamed && isLive(current)) {
    await upsertRedirect(db, { from: fromUrl, to: toUrl, status: 301, note: `renamed ${kind}` }, { auto: true, by: caller.keyName });
  }
  if (isLive(saved)) await clearRedirectFrom(db, toUrl);
  return { doc: saved, ...(renamed ? { renamed: { from: fromUrl, to: toUrl } } : {}) };
}

export async function softDelete(
  db: Db,
  kind: Kind,
  current: StoredDoc,
  caller: SiteCaller,
  expected: ExpectedVersion | null,
  opts: WriteOpts & { redirectTo?: string; redirectStatus?: number } = {},
): Promise<WriteResult & { redirect?: unknown }> {
  if (kind === "page" && isProtectedPage(current.locale, String(current.path))) {
    throw new SiteError(409, `${current.path} (${current.locale}) can't be deleted; every build needs it. Edit it instead.`);
  }
  const want = requireVersion(expected);
  if (want !== "force" && want !== current.version) {
    throw new SiteError(409, `Version conflict: you sent version ${want} but the ${kind} is at version ${current.version}`, {
      currentVersion: current.version,
    });
  }
  const k = KINDS[kind];
  const url = k.url(current);
  const next = { ...current, deletedAt: new Date(), version: current.version + 1, updatedAt: new Date(), updatedBy: caller.keyName } as StoredDoc;
  if (opts.dryRun) return { doc: next, dryRun: true };
  const res = await db.collection(k.col).findOneAndReplace({ _id: current._id, version: current.version }, next, { returnDocument: "after" });
  if (!res) throw new SiteError(409, `Version conflict: the ${kind} changed while you were deleting it`);
  await recordRevision(db, kind, res, "delete", caller);
  let redirect: unknown;
  if (opts.redirectTo) {
    redirect = (
      await upsertRedirect(
        db,
        { from: url, to: opts.redirectTo, status: opts.redirectStatus ?? 301, note: `deleted ${kind}` },
        { auto: true, by: caller.keyName },
      )
    ).redirect;
  }
  return { doc: res as StoredDoc, redirect };
}

export async function restoreDeleted(db: Db, kind: Kind, current: StoredDoc, caller: SiteCaller): Promise<WriteResult> {
  if (!current.deletedAt) throw new SiteError(409, `That ${kind} isn't deleted`);
  const k = KINDS[kind];
  const next = { ...current, deletedAt: null, version: current.version + 1, updatedAt: new Date(), updatedBy: caller.keyName } as StoredDoc;
  const res = await db.collection(k.col).findOneAndReplace({ _id: current._id, version: current.version }, next, { returnDocument: "after" });
  if (!res) throw new SiteError(409, `The ${kind} changed while restoring; try again`);
  await recordRevision(db, kind, res, "restore", caller);
  if (isLive(res)) await clearRedirectFrom(db, k.url(res as StoredDoc));
  return { doc: res as StoredDoc };
}

export async function hardDelete(db: Db, kind: Kind, current: StoredDoc): Promise<void> {
  if (!current.deletedAt) {
    throw new SiteError(409, `Delete the ${kind} first (soft delete), then delete it permanently with ?hard=true`);
  }
  await db.collection(KINDS[kind].col).deleteOne({ _id: current._id, deletedAt: { $ne: null } });
}

/** Restore the content of an earlier version as a new version. */
export async function restoreRevision(
  db: Db,
  kind: Kind,
  current: StoredDoc,
  version: number,
  caller: SiteCaller,
  expected: ExpectedVersion | null,
  opts: WriteOpts = {},
): Promise<WriteResult> {
  const rev = await getRevision(db, kind, current._id, version);
  if (!rev) throw new SiteError(404, `No revision ${version}`);
  // Roll back the content only. The address (slug/path) and whether it is
  // live stay as they are now; change those explicitly if you mean to.
  const k = KINDS[kind];
  const content = contentOf(rev.snapshot as Document);
  delete content.deletedAt;
  content[k.keyField] = current[k.keyField];
  content.status = current.status;
  if (current.publishAt !== undefined) content.publishAt = current.publishAt;
  else delete content.publishAt;
  return commitContent(db, kind, current, content, `restore-revision-${version}`, caller, expected, opts);
}

export async function duplicateDoc(
  db: Db,
  kind: Kind,
  current: StoredDoc,
  target: { key: string; locale?: SiteLocale; status?: string },
  caller: SiteCaller,
  opts: WriteOpts = {},
): Promise<WriteResult> {
  const k = KINDS[kind];
  const content = contentOf(current);
  const copy: Record<string, unknown> = {
    ...content,
    [k.keyField]: target.key,
    locale: target.locale ?? current.locale,
    status: target.status ?? "draft",
    translationKey: (content.translationKey as string | undefined) ?? `${current.locale}:${String(current[k.keyField])}`,
  };
  delete copy.publishAt;
  // Fresh block ids so the copy's blocks are addressed independently.
  const blocks = (copy[k.blocksField] as { id?: string }[]) ?? [];
  copy[k.blocksField] = stripIds(blocks);
  const res = await createDoc(db, kind, copy, caller, opts);
  // Link the original to the same translation group.
  if (!opts.dryRun && !content.translationKey && copy.locale !== current.locale) {
    await db.collection(k.col).updateOne({ _id: current._id }, { $set: { translationKey: copy.translationKey } });
  }
  return res;
}

function stripIds<T extends { id?: string; type?: string; props?: { blocks?: unknown } }>(blocks: T[]): T[] {
  return blocks.map((b) => {
    const { id: _id, ...rest } = b;
    if (b.type === "section" && Array.isArray(b.props?.blocks)) {
      return { ...rest, props: { ...b.props, blocks: stripIds(b.props.blocks as T[]) } } as T;
    }
    return rest as T;
  });
}

// ── Settings ───────────────────────────────────────────────────────────────

export async function getSettings(db: Db, locale: SiteLocale) {
  return db.collection(COLLECTIONS.settings).findOne({ locale });
}

export async function writeSettings(
  db: Db,
  locale: SiteLocale,
  input: Record<string, unknown>,
  caller: SiteCaller,
  expected: ExpectedVersion | null,
  opts: WriteOpts = {},
) {
  const unknown = unknownFields("settings", input);
  if (unknown.length) throw new SiteError(400, "Validation failed", unknown.map((k) => `${k}: unknown field`));
  const parsed = SiteSettings.safeParse({ ...input, locale });
  if (!parsed.success) throw new SiteError(400, "Validation failed", formatZodError(parsed.error));
  const col = db.collection(COLLECTIONS.settings);
  const current = await col.findOne({ locale });
  const currentVersion = current?.version ?? 0;
  // A category can't be removed while posts still use it (the build would fail).
  const keptIds = new Set(parsed.data.categories.map((c) => c.id));
  const removed = ((current?.categories as { id: string }[] | undefined) ?? []).map((c) => c.id).filter((id) => !keptIds.has(id));
  for (const id of removed) {
    const inUse = await db.collection(COLLECTIONS.posts).countDocuments({ locale, category: id, deletedAt: null });
    if (inUse) {
      throw new SiteError(409, `Category "${id}" is used by ${inUse} ${locale} post(s). Move them to another category first.`, {
        category: id,
        posts: inUse,
      });
    }
  }
  const want = current ? requireVersion(expected) : expected ?? 0;
  if (want !== "force" && want !== currentVersion) {
    throw new SiteError(409, `Version conflict: you sent version ${want} but settings are at version ${currentVersion}`, {
      currentVersion,
    });
  }
  const now = new Date();
  const next = {
    _id: current?._id ?? new ObjectId(),
    ...parsed.data,
    version: currentVersion + 1,
    createdAt: current?.createdAt ?? now,
    updatedAt: now,
    updatedBy: caller.keyName,
  };
  if (opts.dryRun) return { doc: next, dryRun: true };
  if (current) {
    const res = await col.findOneAndReplace({ _id: current._id, version: currentVersion }, next, { returnDocument: "after" });
    if (!res) throw new SiteError(409, "Version conflict: settings changed while you were saving");
  } else {
    await col.insertOne(next);
  }
  await recordRevision(db, "settings", next, current ? "update" : "create", caller);
  return { doc: next };
}

export function asObjectId(id: unknown): ObjectId {
  if (id instanceof ObjectId) return id;
  if (typeof id === "string" && ObjectId.isValid(id)) return new ObjectId(id);
  throw new SiteError(400, "Invalid id");
}
