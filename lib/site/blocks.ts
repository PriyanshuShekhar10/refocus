import { randomBytes } from "crypto";

/**
 * Pure helpers for editing a block list. Blocks may be nested one level deep
 * (inside a `section`). Every block gets a stable `id` the API addresses it by.
 */

export type AnyBlock = { id?: string; type: string; hidden?: boolean; props?: Record<string, unknown> };

export class BlockError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export const newBlockId = () => `b${randomBytes(4).toString("hex")}`;

function children(block: AnyBlock): AnyBlock[] | null {
  if (block.type !== "section") return null;
  const props = (block.props ?? {}) as { blocks?: AnyBlock[] };
  return Array.isArray(props.blocks) ? props.blocks : null;
}

/** Give every block (and every block inside a section) an id; keeps existing ids. */
export function ensureBlockIds<T extends AnyBlock>(blocks: T[]): T[] {
  const seen = new Set<string>();
  const fix = (b: AnyBlock): AnyBlock => {
    let id = b.id && !seen.has(b.id) ? b.id : newBlockId();
    while (seen.has(id)) id = newBlockId();
    seen.add(id);
    const kids = children(b);
    return kids
      ? { ...b, id, props: { ...(b.props ?? {}), blocks: kids.map(fix) } }
      : { ...b, id };
  };
  return blocks.map(fix) as T[];
}

type Location = { parentId: string | null; index: number };

export function locateBlock(blocks: AnyBlock[], id: string): Location | null {
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].id === id) return { parentId: null, index: i };
    const kids = children(blocks[i]);
    if (kids) {
      const j = kids.findIndex((k) => k.id === id);
      if (j >= 0) return { parentId: blocks[i].id ?? null, index: j };
    }
  }
  return null;
}

export function findBlock(blocks: AnyBlock[], id: string): AnyBlock | null {
  const loc = locateBlock(blocks, id);
  if (!loc) return null;
  if (loc.parentId === null) return blocks[loc.index];
  const parent = blocks.find((b) => b.id === loc.parentId)!;
  return children(parent)![loc.index];
}

/** Apply `fn` to the list a block lives in (top level or a section's children). */
function withList(
  blocks: AnyBlock[],
  parentId: string | null,
  fn: (list: AnyBlock[]) => AnyBlock[],
): AnyBlock[] {
  if (parentId === null) return fn([...blocks]);
  const pi = blocks.findIndex((b) => b.id === parentId);
  if (pi < 0) throw new BlockError(`No block with id "${parentId}"`, 404);
  const parent = blocks[pi];
  const kids = children(parent);
  if (!kids) throw new BlockError(`Block "${parentId}" is not a section, so it can't hold blocks`);
  const out = [...blocks];
  out[pi] = { ...parent, props: { ...(parent.props ?? {}), blocks: fn([...kids]) } };
  return out;
}

export function insertBlock(
  blocks: AnyBlock[],
  block: AnyBlock,
  opts: { position?: number; parentId?: string | null; before?: string; after?: string } = {},
): AnyBlock[] {
  let parentId = opts.parentId ?? null;
  let position = opts.position;
  const anchor = opts.before ?? opts.after;
  if (anchor) {
    const loc = locateBlock(blocks, anchor);
    if (!loc) throw new BlockError(`No block with id "${anchor}"`, 404);
    parentId = loc.parentId;
    position = opts.before ? loc.index : loc.index + 1;
  }
  if (parentId !== null && block.type === "section") {
    throw new BlockError("Sections can't be nested inside sections");
  }
  return withList(blocks, parentId, (list) => {
    const at = position === undefined ? list.length : Math.max(0, Math.min(position, list.length));
    list.splice(at, 0, block);
    return list;
  });
}

/**
 * Change one block. `props` is merged shallowly into the existing props
 * (send the full value for nested arrays); `hidden` toggles visibility.
 * The block type can't change — delete and insert instead.
 */
export function updateBlock(
  blocks: AnyBlock[],
  id: string,
  patch: { props?: Record<string, unknown>; hidden?: boolean; type?: string },
): AnyBlock[] {
  const loc = locateBlock(blocks, id);
  if (!loc) throw new BlockError(`No block with id "${id}"`, 404);
  return withList(blocks, loc.parentId, (list) => {
    const current = list[loc.index];
    if (patch.type && patch.type !== current.type) {
      throw new BlockError(`A block's type can't change (it is "${current.type}"); delete it and insert a new one`);
    }
    const next: AnyBlock = { ...current };
    if (patch.props) next.props = { ...(current.props ?? {}), ...patch.props };
    if (patch.hidden !== undefined) next.hidden = patch.hidden;
    list[loc.index] = next;
    return list;
  });
}

export function removeBlock(blocks: AnyBlock[], id: string): AnyBlock[] {
  const loc = locateBlock(blocks, id);
  if (!loc) throw new BlockError(`No block with id "${id}"`, 404);
  return withList(blocks, loc.parentId, (list) => {
    list.splice(loc.index, 1);
    return list;
  });
}

/** Reorder a list: `order` must name every block id in it exactly once. */
export function reorderBlocks(blocks: AnyBlock[], order: string[], parentId: string | null = null): AnyBlock[] {
  return withList(blocks, parentId, (list) => {
    const ids = list.map((b) => b.id);
    const same = order.length === ids.length && new Set(order).size === order.length && order.every((o) => ids.includes(o));
    if (!same) {
      throw new BlockError(`order must list each of these ids exactly once: ${ids.join(", ")}`);
    }
    const byId = new Map(list.map((b) => [b.id, b]));
    return order.map((o) => byId.get(o)!);
  });
}

/** Move a block to another position or into/out of a section. */
export function moveBlock(
  blocks: AnyBlock[],
  id: string,
  to: { position?: number; parentId?: string | null; before?: string; after?: string },
): AnyBlock[] {
  const block = findBlock(blocks, id);
  if (!block) throw new BlockError(`No block with id "${id}"`, 404);
  if ((to.before ?? to.after) === id) throw new BlockError("A block can't move relative to itself");
  return insertBlock(removeBlock(blocks, id), block, to);
}
