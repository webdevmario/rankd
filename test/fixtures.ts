import { createId } from "@/lib/id";
import { defaultTiers } from "@/lib/tiers";
import type { Item, List } from "@/types/list";

/** Items titled a, b, c… ranked in the order given. "S:a" puts a in tier S; plain "a" is unranked. */
export function makeItems(...specs: string[]): Item[] {
  return specs.map((spec, index) => {
    const [title, tier] = spec.split(":").reverse();
    return { id: createId(), title: title!, rank: index + 1, ...(tier ? { tier } : {}) };
  });
}

export function makeList(patch: Partial<List> = {}): List {
  return {
    id: createId(),
    title: "Best soups",
    itemSourceType: "manual",
    kind: "anything",
    rankingMode: "tier",
    tiers: defaultTiers(),
    createdAt: "2026-01-02T03:04:05.000Z",
    updatedAt: "2026-01-02T03:04:05.000Z",
    items: [],
    ...patch,
  };
}

/** The board as text, in rank order: "S:a b c". */
export function layout(items: readonly Item[]): string {
  return [...items]
    .sort((a, b) => a.rank - b.rank)
    .map((item) => (item.tier ? `${item.tier}:${item.title}` : item.title))
    .join(" ");
}

export function idOf(items: readonly Item[], title: string): string {
  const item = items.find((candidate) => candidate.title === title);
  if (!item) throw new Error(`No item titled ${title}.`);
  return item.id;
}
