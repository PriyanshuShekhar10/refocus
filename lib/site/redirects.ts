import { ObjectId, type Db } from "mongodb";
import { COLLECTIONS } from "./constants";
import { RedirectFields, formatZodError } from "./schema";
import { SiteError } from "./errors";
import { normalizePath } from "./urls";

export type RedirectDoc = {
  _id: ObjectId;
  from: string;
  to: string;
  status: 301 | 302 | 307 | 308;
  note?: string;
  auto?: boolean;
  createdAt: Date;
  updatedAt: Date;
  createdBy?: string;
};

const SITE_ORIGIN = "https://refocus.co.in";

/** Internal destination path, or null for an external URL. */
export function internalPath(to: string): string | null {
  if (to.startsWith("/")) return normalizePath(to.split(/[?#]/)[0]);
  try {
    const u = new URL(to);
    if (u.origin === SITE_ORIGIN || u.origin === "https://www.refocus.co.in") return normalizePath(u.pathname);
  } catch {
    /* not a URL */
  }
  return null;
}

/**
 * Validate a new or changed redirect against the existing set:
 * - from and to can't be the same page
 * - following `to` through the other redirects must never come back to `from`
 * - a `to` that is itself redirected is collapsed to its final target
 * Returns the redirect to store (with `to` collapsed).
 */
export function planRedirect(
  next: { from: string; to: string },
  existing: { from: string; to: string }[],
): { from: string; to: string; collapsed: boolean } {
  const from = normalizePath(next.from);
  const map = new Map(existing.filter((r) => normalizePath(r.from) !== from).map((r) => [normalizePath(r.from), r.to]));
  let to = next.to;
  let collapsed = false;
  const seen = new Set<string>([from]);
  for (let i = 0; i < 20; i++) {
    const path = internalPath(to);
    if (path === null) break;
    if (seen.has(path)) {
      throw new SiteError(409, `Redirect loop: ${from} → … → ${path}`);
    }
    seen.add(path);
    const hop = map.get(path);
    if (!hop) break;
    to = hop;
    collapsed = true;
  }
  if (internalPath(to) === from) throw new SiteError(409, "A redirect can't point to itself");
  return { from, to, collapsed };
}

export async function listRedirects(db: Db): Promise<RedirectDoc[]> {
  return db.collection<RedirectDoc>(COLLECTIONS.redirects).find({}).sort({ from: 1 }).toArray();
}

/**
 * Create or replace the redirect for `from`. Other redirects that pointed at
 * `from` are re-pointed at the new target so there are no chains.
 */
export async function upsertRedirect(
  db: Db,
  input: unknown,
  opts: { by?: string; auto?: boolean; isLive?: (path: string) => Promise<boolean> } = {},
): Promise<{ redirect: RedirectDoc; collapsed: boolean }> {
  const parsed = RedirectFields.safeParse(input);
  if (!parsed.success) throw new SiteError(400, "Validation failed", formatZodError(parsed.error));
  const fields = parsed.data;
  const col = db.collection<RedirectDoc>(COLLECTIONS.redirects);
  const existing = await col.find({}, { projection: { from: 1, to: 1 } }).toArray();
  const plan = planRedirect(fields, existing);
  if (opts.isLive && (await opts.isLive(plan.from))) {
    throw new SiteError(409, `${plan.from} is a live page; unpublish or delete it before redirecting it`);
  }
  const now = new Date();
  await col.updateOne(
    { from: plan.from },
    {
      $set: { to: plan.to, status: fields.status, note: fields.note, auto: opts.auto ?? false, updatedAt: now },
      $setOnInsert: { from: plan.from, createdAt: now, createdBy: opts.by },
    },
    { upsert: true },
  );
  // Re-point anything that redirected to `from`.
  const pointing = existing.filter((r) => internalPath(r.to) === plan.from && normalizePath(r.from) !== plan.from);
  for (const r of pointing) {
    await col.updateOne({ from: r.from }, { $set: { to: plan.to, updatedAt: now } });
  }
  const redirect = (await col.findOne({ from: plan.from }))!;
  return { redirect, collapsed: plan.collapsed };
}

export async function deleteRedirect(db: Db, id: string): Promise<boolean> {
  if (!ObjectId.isValid(id)) return false;
  const res = await db.collection(COLLECTIONS.redirects).deleteOne({ _id: new ObjectId(id) });
  return res.deletedCount === 1;
}

/** A page or post now lives at `path`: drop any redirect that would shadow it. */
export async function clearRedirectFrom(db: Db, path: string): Promise<void> {
  await db.collection(COLLECTIONS.redirects).deleteMany({ from: normalizePath(path) });
}
