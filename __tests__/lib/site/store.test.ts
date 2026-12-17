import { describe, it, expect, vi } from "vitest";
import { ObjectId } from "mongodb";
import {
  commitContent,
  contentOf,
  createDoc,
  isLive,
  mergePatch,
  restoreRevision,
  softDelete,
  unknownFields,
  validateContent,
  writeSettings,
} from "@/lib/site/store";
import { buildExport } from "@/lib/site/export";
import { SiteError } from "@/lib/site/errors";

const caller = { keyName: "test", scopes: ["read", "write", "publish", "delete"] as never };
const post = {
  slug: "a-post",
  title: "A post",
  description: "A post about something.",
  category: "productivity",
  pubDate: "2026-12-01T00:00:00.000Z",
  body: [{ type: "markdown", props: { markdown: "Hello" } }],
};

const SETTINGS_EN = { locale: "en", categories: [{ id: "productivity" }, { id: "focus" }], version: 1 };

function fakeDb(overrides: Record<string, unknown> = {}, settings: Record<string, unknown> | null = SETTINGS_EN) {
  const settingsCol = {
    findOne: vi.fn().mockResolvedValue(settings),
    insertOne: vi.fn().mockResolvedValue({}),
    findOneAndReplace: vi.fn(async (_f: unknown, doc: unknown) => doc),
  };
  const col = {
    countDocuments: vi.fn().mockResolvedValue(0),
    findOne: vi.fn().mockResolvedValue(null),
    insertOne: vi.fn().mockResolvedValue({}),
    findOneAndReplace: vi.fn(async (_f: unknown, doc: unknown) => doc),
    deleteMany: vi.fn().mockResolvedValue({}),
    updateOne: vi.fn().mockResolvedValue({}),
    find: vi.fn(() => ({ sort: () => ({ skip: () => ({ toArray: async () => [] }) }), toArray: async () => [] })),
    ...overrides,
  };
  return { db: { collection: vi.fn((name: string) => (name === "site_settings" ? settingsCol : col)) } as never, col, settingsCol };
}

describe("pure helpers", () => {
  it("strips metadata from content", () => {
    expect(contentOf({ _id: 1, version: 3, slug: "x", updatedAt: new Date(), title: "T" })).toEqual({ slug: "x", title: "T" });
  });

  it("merges patches; null removes fields but hides the CTA", () => {
    expect(mergePatch({ a: 1, b: 2, cta: { title: "x" } }, { b: null, cta: null, c: 3 })).toEqual({ a: 1, cta: null, c: 3 });
  });

  it("knows what is live", () => {
    const now = new Date("2026-12-17T00:00:00Z");
    expect(isLive({ status: "published", deletedAt: null }, now)).toBe(true);
    expect(isLive({ status: "draft", deletedAt: null }, now)).toBe(false);
    expect(isLive({ status: "published", deletedAt: new Date() }, now)).toBe(false);
    expect(isLive({ status: "scheduled", publishAt: "2026-12-16T00:00:00Z", deletedAt: null }, now)).toBe(true);
    expect(isLive({ status: "scheduled", publishAt: "2026-12-18T00:00:00Z", deletedAt: null }, now)).toBe(false);
  });

  it("reports unknown top-level fields instead of dropping them", () => {
    expect(unknownFields("post", { titel: "x", title: "y", version: 2 })).toEqual(["titel"]);
    expect(() => validateContent("post", { ...post, titel: "x" })).toThrow(SiteError);
  });

  it("gives blocks ids and posts a pubDate", () => {
    const { pubDate: _p, ...noDate } = post;
    const c = validateContent("post", noDate);
    expect(typeof c.pubDate).toBe("string");
    expect((c.body as { id: string }[])[0].id).toMatch(/^b[0-9a-f]{8}$/);
  });
});

describe("writes", () => {
  it("creates version 1 and records a revision", async () => {
    const { db, col } = fakeDb();
    const res = await createDoc(db, "post", post, caller);
    expect(res.doc.version).toBe(1);
    expect(col.insertOne).toHaveBeenCalledTimes(2); // doc + revision
  });

  it("refuses to create over an existing or deleted post", async () => {
    const { db } = fakeDb({ findOne: vi.fn().mockResolvedValue({ deletedAt: new Date() }) });
    await expect(createDoc(db, "post", post, caller)).rejects.toThrow(/Restore it/);
  });

  const current = () => ({
    _id: new ObjectId(),
    ...validateContent("post", post),
    version: 4,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  }) as never;

  it("needs a version, rejects stale ones, accepts force", async () => {
    const { db } = fakeDb();
    await expect(commitContent(db, "post", current(), { ...post, title: "B" }, "update", caller, null)).rejects.toMatchObject({ status: 428 });
    await expect(commitContent(db, "post", current(), { ...post, title: "B" }, "update", caller, 3)).rejects.toMatchObject({ status: 409 });
    const ok = await commitContent(db, "post", current(), { ...post, title: "B" }, "update", caller, "force");
    expect(ok.doc.version).toBe(5);
    expect(ok.doc.title).toBe("B");
  });

  it("renaming a live post adds a 301 from the old URL", async () => {
    const { db, col } = fakeDb();
    const res = await commitContent(db, "post", current(), { ...post, slug: "new-slug" }, "update", caller, 4);
    expect(res.renamed).toEqual({ from: "/blog/a-post", to: "/blog/new-slug" });
    expect(col.updateOne).toHaveBeenCalledWith(
      { from: "/blog/a-post" },
      expect.objectContaining({ $set: expect.objectContaining({ to: "/blog/new-slug", status: 301 }) }),
      { upsert: true },
    );
  });

  it("can't change a post's language", async () => {
    const { db } = fakeDb();
    await expect(commitContent(db, "post", current(), { ...post, locale: "de" }, "update", caller, 4)).rejects.toThrow(/locale/);
  });

  it("soft delete keeps the document and can add a redirect", async () => {
    const { db, col } = fakeDb();
    const res = await softDelete(db, "post", current(), caller, 4, { redirectTo: "/blog" });
    expect(res.doc.deletedAt).toBeInstanceOf(Date);
    expect(col.updateOne).toHaveBeenCalledWith({ from: "/blog/a-post" }, expect.anything(), { upsert: true });
  });
});

describe("export", () => {
  it("includes only live content, in a fixed order", async () => {
    const docs: Record<string, unknown[]> = {
      site_posts: [
        { _id: 1, locale: "en", slug: "b", pubDate: "2026-01-01", status: "published", deletedAt: null, version: 1 },
        { _id: 2, locale: "en", slug: "a", pubDate: "2026-02-01", status: "published", deletedAt: null, version: 1 },
        { _id: 3, locale: "de", slug: "c", pubDate: "2026-03-01", status: "draft", deletedAt: null, version: 1 },
        { _id: 4, locale: "de", slug: "d", pubDate: "2026-03-01", status: "scheduled", publishAt: "2026-01-01T00:00:00Z", deletedAt: null, version: 1 },
      ],
      site_pages: [
        { _id: 5, locale: "en", path: "/z", status: "published", deletedAt: null },
        { _id: 6, locale: "en", path: "/", status: "published", deletedAt: null },
      ],
      site_settings: [{ _id: 7, locale: "en", version: 2, navLinks: [] }],
      site_redirects: [{ from: "/y", to: "/z", status: 301 }, { from: "/a", to: "/b", status: 301 }],
    };
    const db = { collection: (n: string) => ({ find: () => ({ toArray: async () => docs[n] }) }) } as never;
    const out = await buildExport(db, new Date("2026-12-17"));
    expect(out.posts.map((p) => `${p.locale}:${p.slug}`)).toEqual(["de:d", "en:a", "en:b"]);
    expect(out.posts[0].status).toBe("published");
    expect(out.pages.map((p) => p.path)).toEqual(["/", "/z"]);
    expect(out.settings.en).toEqual({ locale: "en", navLinks: [] });
    expect(out.settings.de).toBeNull();
    expect(out.redirects.map((r) => r.from)).toEqual(["/a", "/y"]);
  });
});

describe("protected pages", () => {
  const home = () =>
    ({
      _id: new ObjectId(),
      ...validateContent("page", { path: "/", template: "home", blocks: [] }),
      version: 2,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    }) as never;

  it("can't be deleted, moved or unpublished, but can be edited", async () => {
    const { db } = fakeDb();
    await expect(softDelete(db, "page", home(), caller, 2)).rejects.toMatchObject({ status: 409 });
    await expect(
      commitContent(db, "page", home(), { path: "/home", template: "home", blocks: [] }, "update", caller, 2),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      commitContent(db, "page", home(), { path: "/", template: "home", blocks: [], status: "draft" }, "update", caller, 2),
    ).rejects.toMatchObject({ status: 409 });
    const ok = await commitContent(
      db,
      "page",
      home(),
      { path: "/", template: "home", blocks: [], seo: { title: "New" } },
      "update",
      caller,
      2,
    );
    expect(ok.doc.version).toBe(3);
  });
});

describe("categories", () => {
  it("only lets posts use their language's categories", async () => {
    const { db } = fakeDb();
    await expect(createDoc(db, "post", { ...post, category: "nope" }, caller)).rejects.toMatchObject({
      status: 400,
      details: [expect.stringMatching(/Use one of: productivity, focus/)],
    });
    const { db: empty } = fakeDb({}, null);
    await expect(createDoc(empty, "post", post, caller)).rejects.toMatchObject({
      details: [expect.stringMatching(/no categories yet/)],
    });
  });

  it("won't remove a category that posts still use", async () => {
    const { db, col } = fakeDb();
    col.countDocuments.mockResolvedValue(3);
    await expect(
      writeSettings(db, "en", { categories: [{ id: "productivity", label: "P", description: "d", intro: "i", pillar: { path: "/", label: "x" } }] }, caller, 1),
    ).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/"focus" is used by 3 en post/) });
  });
});

describe("revision rollback", () => {
  it("restores old content but keeps the current slug and status", async () => {
    const old = { ...validateContent("post", { ...post, slug: "old-slug", status: "draft", title: "Old title" }), version: 1 };
    const { db } = fakeDb({ findOne: vi.fn().mockResolvedValue({ snapshot: old }) });
    const now = {
      _id: new ObjectId(),
      ...validateContent("post", { ...post, title: "New title" }),
      version: 5,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    } as never;
    const res = await restoreRevision(db, "post", now, 1, caller, 5);
    expect(res.doc).toMatchObject({ title: "Old title", slug: "a-post", status: "published", version: 6 });
    expect(res.renamed).toBeUndefined();
  });
});
