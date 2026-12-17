import { describe, it, expect } from "vitest";
import {
  BlockError,
  ensureBlockIds,
  findBlock,
  insertBlock,
  moveBlock,
  removeBlock,
  reorderBlocks,
  updateBlock,
  type AnyBlock,
} from "@/lib/site/blocks";

const list = (): AnyBlock[] => [
  { id: "a", type: "heading", props: { text: "A" } },
  { id: "s", type: "section", props: { blocks: [{ id: "s1", type: "richText", props: { html: "<p>1</p>" } }] } },
  { id: "c", type: "divider", props: {} },
];

describe("block list editing", () => {
  it("assigns missing and duplicate ids, keeps existing ones", () => {
    const out = ensureBlockIds([
      { id: "x", type: "divider", props: {} },
      { type: "divider", props: {} },
      { id: "x", type: "divider", props: {} },
      { type: "section", props: { blocks: [{ type: "divider", props: {} }] } },
    ]);
    const ids = [out[0].id, out[1].id, out[2].id, out[3].id, (out[3].props!.blocks as AnyBlock[])[0].id];
    expect(ids[0]).toBe("x");
    expect(new Set(ids).size).toBe(5);
  });

  it("finds top-level and nested blocks", () => {
    expect(findBlock(list(), "s1")?.type).toBe("richText");
    expect(findBlock(list(), "nope")).toBeNull();
  });

  it("inserts at a position, before/after a block and inside a section", () => {
    const n = { id: "n", type: "divider", props: {} };
    expect(insertBlock(list(), n, { position: 0 }).map((b) => b.id)).toEqual(["n", "a", "s", "c"]);
    expect(insertBlock(list(), n, { after: "a" }).map((b) => b.id)).toEqual(["a", "n", "s", "c"]);
    const inSection = insertBlock(list(), n, { before: "s1" });
    expect((inSection[1].props!.blocks as AnyBlock[]).map((b) => b.id)).toEqual(["n", "s1"]);
    expect(insertBlock(list(), n).map((b) => b.id)).toEqual(["a", "s", "c", "n"]);
  });

  it("refuses sections inside sections", () => {
    expect(() => insertBlock(list(), { id: "z", type: "section", props: { blocks: [] } }, { parentId: "s" })).toThrow(BlockError);
  });

  it("merges props and toggles hidden without changing type", () => {
    const out = updateBlock(list(), "s1", { props: { html: "<p>2</p>" }, hidden: true });
    const b = findBlock(out, "s1")!;
    expect(b.props).toEqual({ html: "<p>2</p>" });
    expect(b.hidden).toBe(true);
    expect(() => updateBlock(list(), "a", { type: "image" })).toThrow(/type can't change/);
  });

  it("removes, reorders and moves", () => {
    expect(removeBlock(list(), "s1")[1].props!.blocks).toEqual([]);
    expect(reorderBlocks(list(), ["c", "a", "s"]).map((b) => b.id)).toEqual(["c", "a", "s"]);
    expect(() => reorderBlocks(list(), ["a", "s"])).toThrow(/exactly once/);
    const moved = moveBlock(list(), "a", { parentId: "s", position: 1 });
    expect(moved.map((b) => b.id)).toEqual(["s", "c"]);
    expect((moved[0].props!.blocks as AnyBlock[]).map((b) => b.id)).toEqual(["s1", "a"]);
  });

  it("404s on unknown ids", () => {
    expect(() => removeBlock(list(), "nope")).toThrow(BlockError);
  });
});
