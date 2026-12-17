import { NextResponse } from "next/server";
import type { Db } from "mongodb";
import type { SiteLocale, ApiScope } from "./constants";
import { requireSiteKey, type SiteCaller } from "./auth";
import { errorResponse, SiteError } from "./errors";
import {
  findBlock,
  insertBlock,
  moveBlock,
  removeBlock,
  reorderBlocks,
  updateBlock,
} from "./blocks";
import { deployAfterWrite } from "./deploy";
import {
  KINDS,
  commitContent,
  contentOf,
  createDoc,
  duplicateDoc,
  getRevision,
  hardDelete,
  isLive,
  listDocs,
  listRevisions,
  mergePatch,
  requireDoc,
  restoreDeleted,
  restoreRevision,
  serialize,
  siteDb,
  softDelete,
  type Kind,
  type StoredDoc,
  type WriteResult,
} from "./store";
import { expectedVersion, json, optionalLocale, parseLocale, readJson, writeFlags } from "./http";
import { Block, PagePath, Slug, formatZodError } from "./schema";

/**
 * Request handling shared by /api/site/posts/* and /api/site/pages/*.
 * Scopes: read (GET), write (drafts and edits), publish (anything that
 * changes what is live), delete, admin (permanent deletes).
 */

function hasScope(caller: SiteCaller, scope: ApiScope) {
  return caller.scopes.includes(scope);
}

function needScope(caller: SiteCaller, scope: ApiScope, why: string) {
  if (!hasScope(caller, scope)) throw new SiteError(403, `This key lacks the "${scope}" scope (${why})`);
}

function stripMeta(body: Record<string, unknown>) {
  const { version: _v, id: _id, url: _url, ...rest } = body;
  return rest;
}

async function respondWrite(kind: Kind, result: WriteResult & { redirect?: unknown }, req: Request, status = 200) {
  const flags = writeFlags(req);
  const body: Record<string, unknown> = { ok: true, [kind]: serialize(kind, result.doc) };
  if (result.renamed) body.renamed = result.renamed;
  if (result.redirect) body.redirect = result.redirect;
  if (result.dryRun) {
    body.dryRun = true;
    body.message = "Valid. Nothing was saved (dryRun).";
  } else {
    body.deploy = await deployAfterWrite(flags.deploy);
  }
  return json(body, status, result.dryRun ? undefined : result.doc.version);
}

/** Live before or after the change means the change affects the public site. */
function touchesLive(before: StoredDoc | null, after: StoredDoc) {
  return (before !== null && isLive(before)) || isLive(after);
}

// ── Collection: list + create ──────────────────────────────────────────────

export async function handleCollection(req: Request, kind: Kind): Promise<NextResponse> {
  const scope: ApiScope = req.method === "GET" ? "read" : "write";
  const auth = await requireSiteKey(req, scope);
  if (!auth.ok) return auth.response;
  try {
    const db = await siteDb();
    if (req.method === "GET") {
      const q = new URL(req.url).searchParams;
      const deleted = q.get("deleted");
      const result = await listDocs(db, kind, {
        locale: optionalLocale(q.get("locale")),
        status: q.get("status") ?? undefined,
        category: q.get("category") ?? undefined,
        tag: q.get("tag") ?? undefined,
        template: q.get("template") ?? undefined,
        q: q.get("q") ?? undefined,
        deleted: deleted === "only" || deleted === "include" ? deleted : "exclude",
        full: q.get("full") === "true" || q.get("full") === "1",
        page: Number(q.get("page") ?? 1) || 1,
        pageSize: Number(q.get("pageSize") ?? 50) || 50,
      });
      return json(result);
    }
    if (req.method === "POST") {
      const body = stripMeta(await readJson(req));
      const flags = writeFlags(req);
      const preview = await createDoc(db, kind, body, auth.caller, { dryRun: true });
      if (isLive(preview.doc)) needScope(auth.caller, "publish", "this would publish it immediately; send status: \"draft\" to save a draft");
      if (flags.dryRun) return respondWrite(kind, preview, req, 200);
      const result = await createDoc(db, kind, body, auth.caller);
      return respondWrite(kind, result, req, 201);
    }
    return json({ error: "Method not allowed" }, 405);
  } catch (err) {
    return errorResponse(err);
  }
}

// ── Item: get / put / patch / delete ───────────────────────────────────────

export async function handleItem(req: Request, kind: Kind, localeRaw: string, key: string): Promise<NextResponse> {
  const scope: ApiScope =
    req.method === "GET" ? "read" : req.method === "DELETE" ? "delete" : "write";
  const auth = await requireSiteKey(req, scope);
  if (!auth.ok) return auth.response;
  try {
    const locale = parseLocale(localeRaw);
    const db = await siteDb();
    const q = new URL(req.url).searchParams;
    const flags = writeFlags(req);

    if (req.method === "GET") {
      const doc = await requireDoc(db, kind, locale, key, { includeDeleted: q.get("deleted") === "true" });
      return json({ [kind]: serialize(kind, doc) }, 200, doc.version);
    }

    if (req.method === "PUT" || req.method === "PATCH") {
      const raw = await readJson(req);
      const expected = expectedVersion(req, raw);
      const current = await requireDoc(db, kind, locale, key);
      const body = stripMeta(raw);
      const next = req.method === "PUT" ? body : mergePatch(contentOf(current), body);
      const preview = await commitContent(db, kind, current, next, req.method === "PUT" ? "replace" : "update", auth.caller, expected, { dryRun: true });
      if (touchesLive(current, preview.doc)) needScope(auth.caller, "publish", "this changes live content");
      if (flags.dryRun) return respondWrite(kind, preview, req);
      const result = await commitContent(db, kind, current, next, req.method === "PUT" ? "replace" : "update", auth.caller, expected);
      return respondWrite(kind, result, req);
    }

    if (req.method === "DELETE") {
      const raw = await readJson(req).catch(() => ({}) as Record<string, unknown>);
      if (q.get("hard") === "true" || q.get("hard") === "1") {
        needScope(auth.caller, "admin", "permanent delete");
        const current = await requireDoc(db, kind, locale, key, { includeDeleted: true });
        if (flags.dryRun) return json({ ok: true, dryRun: true, message: "Would delete permanently." });
        await hardDelete(db, kind, current);
        return json({ ok: true, deleted: "permanently", message: `The ${kind} was deleted permanently. Its revisions are kept.` });
      }
      const current = await requireDoc(db, kind, locale, key);
      if (isLive(current)) needScope(auth.caller, "publish", "this takes a live page down");
      const redirectTo = (q.get("redirectTo") ?? (raw.redirectTo as string | undefined)) || undefined;
      const redirectStatus = Number(q.get("redirectStatus") ?? raw.redirectStatus ?? 301);
      const result = await softDelete(db, kind, current, auth.caller, expectedVersion(req, raw), {
        dryRun: flags.dryRun,
        redirectTo,
        redirectStatus,
      });
      return respondWrite(kind, result, req);
    }
    return json({ error: "Method not allowed" }, 405);
  } catch (err) {
    return errorResponse(err);
  }
}

// ── Item actions ───────────────────────────────────────────────────────────

const ACTION_SCOPE: Record<string, ApiScope> = {
  publish: "publish",
  unpublish: "publish",
  duplicate: "write",
  restore: "delete",
  revisions: "read",
  blocks: "write",
};

export async function handleAction(
  req: Request,
  kind: Kind,
  localeRaw: string,
  key: string,
  segments: string[],
): Promise<NextResponse> {
  const [action, arg, sub] = segments;
  const base = ACTION_SCOPE[action];
  if (!base) return json({ error: `Unknown action "${action}"` }, 404);
  const scope: ApiScope = req.method === "GET" ? "read" : base;
  const auth = await requireSiteKey(req, scope);
  if (!auth.ok) return auth.response;
  try {
    const locale = parseLocale(localeRaw);
    const db = await siteDb();
    const flags = writeFlags(req);
    const caller = auth.caller;

    switch (action) {
      case "publish":
      case "unpublish": {
        if (req.method !== "POST") break;
        const raw = await readJson(req);
        const current = await requireDoc(db, kind, locale, key);
        const next = { ...contentOf(current) } as Record<string, unknown>;
        if (action === "unpublish") {
          next.status = "draft";
          delete next.publishAt;
        } else if (typeof raw.publishAt === "string" && new Date(raw.publishAt) > new Date()) {
          if (kind !== "post") throw new SiteError(400, "Only posts can be scheduled");
          next.status = "scheduled";
          next.publishAt = raw.publishAt;
        } else {
          next.status = "published";
          delete next.publishAt;
          if (kind === "post" && raw.pubDate === "now") next.pubDate = new Date().toISOString();
        }
        const result = await commitContent(db, kind, current, next, action, caller, expectedVersion(req, raw) ?? "force", { dryRun: flags.dryRun });
        return respondWrite(kind, result, req);
      }

      case "duplicate": {
        if (req.method !== "POST") break;
        const raw = await readJson(req);
        const targetLocale = raw.locale ? parseLocale(String(raw.locale)) : locale;
        const newKey = String(raw[KINDS[kind].keyField] ?? "");
        const keyCheck = (kind === "post" ? Slug : PagePath).safeParse(newKey);
        if (!keyCheck.success) throw new SiteError(400, "Validation failed", formatZodError(keyCheck.error).map((e) => `${KINDS[kind].keyField}: ${e}`));
        const status = typeof raw.status === "string" ? raw.status : "draft";
        if (status !== "draft") needScope(caller, "publish", "the copy would be live");
        const current = await requireDoc(db, kind, locale, key);
        const result = await duplicateDoc(db, kind, current, { key: keyCheck.data, locale: targetLocale, status }, caller, { dryRun: flags.dryRun });
        return respondWrite(kind, result, req, flags.dryRun ? 200 : 201);
      }

      case "restore": {
        if (req.method !== "POST") break;
        const current = await requireDoc(db, kind, locale, key, { includeDeleted: true });
        if (isLive({ ...current, deletedAt: null })) needScope(caller, "publish", "restoring puts it back live");
        if (flags.dryRun) return json({ ok: true, dryRun: true, message: "Would restore." });
        const result = await restoreDeleted(db, kind, current, caller);
        return respondWrite(kind, result, req);
      }

      case "revisions": {
        const current = await requireDoc(db, kind, locale, key, { includeDeleted: true });
        if (req.method === "GET" && !arg) {
          return json({ current: current.version, revisions: await listRevisions(db, kind, current._id) });
        }
        const version = Number(arg);
        if (!Number.isInteger(version)) throw new SiteError(400, "Revision version must be a number");
        if (req.method === "GET" && !sub) {
          const rev = await getRevision(db, kind, current._id, version);
          if (!rev) throw new SiteError(404, `No revision ${version}`);
          return json({ revision: { version: rev.version, action: rev.action, by: rev.by, at: rev.at, snapshot: rev.snapshot } });
        }
        if (req.method === "POST" && sub === "restore") {
          needScope(caller, "write", "restoring a revision edits the content");
          const raw = await readJson(req);
          if (current.deletedAt) throw new SiteError(409, `Restore the deleted ${kind} first (POST …/restore)`);
          const preview = await restoreRevision(db, kind, current, version, caller, expectedVersion(req, raw), { dryRun: true });
          if (touchesLive(current, preview.doc)) needScope(caller, "publish", "this changes live content");
          if (flags.dryRun) return respondWrite(kind, preview, req);
          const result = await restoreRevision(db, kind, current, version, caller, expectedVersion(req, raw));
          return respondWrite(kind, result, req);
        }
        break;
      }

      case "blocks":
        return await handleBlocks(req, db, kind, locale, key, caller, arg, sub);
    }
    return json({ error: "Method not allowed for this action" }, 405);
  } catch (err) {
    return errorResponse(err);
  }
}

async function handleBlocks(
  req: Request,
  db: Db,
  kind: Kind,
  locale: SiteLocale,
  key: string,
  caller: SiteCaller,
  blockId: string | undefined,
  sub: string | undefined,
): Promise<NextResponse> {
  const field = KINDS[kind].blocksField;
  const current = await requireDoc(db, kind, locale, key);
  const blocks = (current[field] as never[]) ?? [];

  if (req.method === "GET") {
    if (!blockId) return json({ blocks, version: current.version }, 200, current.version);
    const block = findBlock(blocks, blockId);
    if (!block) throw new SiteError(404, `No block with id "${blockId}"`);
    return json({ block, version: current.version }, 200, current.version);
  }

  const raw = await readJson(req);
  const expected = expectedVersion(req, raw);
  let next: never[];
  let action: string;

  if (req.method === "POST" && !blockId) {
    const parsed = Block.safeParse(raw.block);
    if (!parsed.success) throw new SiteError(400, "Validation failed", formatZodError(parsed.error).map((e) => `block.${e}`));
    next = insertBlock(blocks, raw.block as never, {
      position: typeof raw.position === "number" ? raw.position : undefined,
      parentId: typeof raw.parentId === "string" ? raw.parentId : null,
      before: typeof raw.before === "string" ? raw.before : undefined,
      after: typeof raw.after === "string" ? raw.after : undefined,
    }) as never[];
    action = "block-insert";
  } else if (req.method === "POST" && blockId === "reorder") {
    if (!Array.isArray(raw.order)) throw new SiteError(400, 'Send { "order": ["blockId", …] }');
    next = reorderBlocks(blocks, raw.order as string[], typeof raw.parentId === "string" ? raw.parentId : null) as never[];
    action = "block-reorder";
  } else if (req.method === "POST" && blockId && sub === "move") {
    next = moveBlock(blocks, blockId, {
      position: typeof raw.position === "number" ? raw.position : undefined,
      parentId: raw.parentId === null || typeof raw.parentId === "string" ? (raw.parentId as string | null) : undefined,
      before: typeof raw.before === "string" ? raw.before : undefined,
      after: typeof raw.after === "string" ? raw.after : undefined,
    }) as never[];
    action = "block-move";
  } else if ((req.method === "PATCH" || req.method === "PUT") && blockId) {
    if (req.method === "PUT") {
      const existing = findBlock(blocks, blockId);
      if (!existing) throw new SiteError(404, `No block with id "${blockId}"`);
      const replacement = { ...(raw.block as object), id: blockId } as never;
      const parsed = Block.safeParse(replacement);
      if (!parsed.success) throw new SiteError(400, "Validation failed", formatZodError(parsed.error).map((e) => `block.${e}`));
      next = insertBlock(removeBlock(blocks, blockId), replacement, locateAfterRemoval(blocks, blockId)) as never[];
    } else {
      next = updateBlock(blocks, blockId, {
        props: raw.props && typeof raw.props === "object" ? (raw.props as Record<string, unknown>) : undefined,
        hidden: typeof raw.hidden === "boolean" ? raw.hidden : undefined,
        type: typeof raw.type === "string" ? raw.type : undefined,
      }) as never[];
    }
    action = "block-update";
  } else if (req.method === "DELETE" && blockId) {
    next = removeBlock(blocks, blockId) as never[];
    action = "block-delete";
  } else {
    return json({ error: "Method not allowed for blocks" }, 405);
  }

  const flags = writeFlags(req);
  const content = { ...contentOf(current), [field]: next };
  const preview = await commitContent(db, kind, current, content, action, caller, expected, { dryRun: true });
  if (touchesLive(current, preview.doc)) needScope(caller, "publish", "this changes live content");
  if (flags.dryRun) return respondWrite(kind, preview, req);
  const result = await commitContent(db, kind, current, content, action, caller, expected);
  return respondWrite(kind, result, req);
}

/** Where a block sits, so a PUT can put its replacement in the same place. */
function locateAfterRemoval(blocks: never[], id: string) {
  const list = blocks as { id?: string; type?: string; props?: { blocks?: { id?: string }[] } }[];
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) return { position: i, parentId: null };
    const kids = list[i].type === "section" ? list[i].props?.blocks : undefined;
    const j = kids?.findIndex((k) => k.id === id) ?? -1;
    if (j >= 0) return { position: j, parentId: list[i].id ?? null };
  }
  return {};
}
