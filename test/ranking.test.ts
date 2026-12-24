import { describe, expect, it } from "vitest";
import { appendItem, moveItem, normalizeRanks, patchItem, removeItem } from "@/lib/ranking";
import {
  applyTiers,
  assignInitialTiers,
  defaultTiers,
  moveToTier,
  newTier,
  ratingFromText,
  tierCounts,
  tierFromRating,
  UNRANKED,
} from "@/lib/tiers";
import { MAX_TIERS, TIER_COLORS } from "@/types/list";
import { idOf, layout, makeItems } from "./fixtures";

const ranks = (items: { rank: number }[]) => items.map((item) => item.rank);

describe("a numbered list", () => {
  it("moves an item down and up into the other item's place", () => {
    const items = makeItems("a", "b", "c", "d");
    const down = moveItem(items, idOf(items, "a"), idOf(items, "c"));
    expect(layout(down)).toBe("b c a d");
    expect(ranks(down)).toEqual([1, 2, 3, 4]);
    expect(layout(moveItem(items, idOf(items, "d"), idOf(items, "b")))).toBe("a d b c");
  });

  it("leaves the order alone when either item is gone", () => {
    const items = makeItems("a", "b");
    expect(layout(moveItem(items, "gone", idOf(items, "a")))).toBe("a b");
    expect(layout(moveItem(items, idOf(items, "a"), "gone"))).toBe("a b");
  });

  it("closes the gap after a removal and adds at the bottom", () => {
    const items = makeItems("a", "b", "c");
    const removed = removeItem(items, idOf(items, "b"));
    expect(ranks(removed)).toEqual([1, 2]);
    const added = appendItem(removed, { id: "new", title: "d", rank: 0 });
    expect(layout(added)).toBe("a c d");
    expect(ranks(added)).toEqual([1, 2, 3]);
  });

  it("repairs gaps and duplicates, keeping the order", () => {
    const [a, b, c] = makeItems("a", "b", "c");
    const fixed = normalizeRanks([
      { ...c!, rank: 9 },
      { ...a!, rank: 2 },
      { ...b!, rank: 2 },
    ]);
    expect(layout(fixed)).toBe("a b c");
    expect(ranks(fixed)).toEqual([1, 2, 3]);
  });

  it("changes only the item it's asked to", () => {
    const items = makeItems("a", "b");
    expect(patchItem(items, idOf(items, "b"), { title: "z" }).map((item) => item.title)).toEqual(["a", "z"]);
  });
});

describe("a tier board", () => {
  const tiers = defaultTiers();

  it("places an item at a position in a tier and re-ranks the whole board", () => {
    const items = makeItems("S:a", "A:b", "A:c", "d");
    const moved = moveToTier(items, tiers, idOf(items, "d"), "A", 1);
    expect(layout(moved)).toBe("S:a A:b A:d A:c");
    expect(ranks(moved)).toEqual([1, 2, 3, 4]);
  });

  it("reorders inside one tier, and clamps a position past the end", () => {
    const items = makeItems("S:a", "S:b", "S:c");
    expect(layout(moveToTier(items, tiers, idOf(items, "a"), "S", 1))).toBe("S:b S:a S:c");
    expect(layout(moveToTier(items, tiers, idOf(items, "a"), "S", 99))).toBe("S:b S:c S:a");
  });

  it("takes the tier off an item moved to Unranked", () => {
    const items = makeItems("S:a", "b");
    const moved = moveToTier(items, tiers, idOf(items, "a"), UNRANKED, 0);
    expect(layout(moved)).toBe("a b");
    expect(moved.some((item) => "tier" in item)).toBe(false);
  });

  it("changes nothing for an item or a tier that isn't there", () => {
    const items = makeItems("S:a", "b");
    expect(layout(moveToTier(items, tiers, "gone", "S", 0))).toBe("S:a b");
    expect(layout(moveToTier(items, tiers, idOf(items, "a"), "gone", 0))).toBe("S:a b");
  });

  it("drops a deleted tier's items to the top of Unranked", () => {
    const items = makeItems("S:a", "A:b", "c");
    const rows = tiers.filter((tier) => tier.id !== "S");
    expect(layout(applyTiers(items, rows))).toBe("A:b a c");
  });

  it("follows the rows when they change places", () => {
    const items = makeItems("S:a", "A:b");
    const [s, a, ...rest] = tiers;
    expect(layout(applyTiers(items, [a!, s!, ...rest]))).toBe("A:b S:a");
  });

  it("counts each tier, and a tier the list no longer has as unranked", () => {
    expect(tierCounts(makeItems("S:a", "S:b", "gone:c", "d"), tiers)).toMatchObject({
      S: 2,
      A: 0,
      unranked: 2,
    });
  });
});

describe("a new tier row", () => {
  it("continues the letters, with a colour the board isn't using", () => {
    const tiers = defaultTiers();
    const created = newTier(tiers, tiers.length);
    expect(created.label).toBe("G");
    expect(tiers.map((tier) => tier.color)).not.toContain(created.color);
  });

  it("is called New when the next letter is taken or there's no letter to follow", () => {
    expect(newTier(defaultTiers(), 2).label).toBe("New"); // after A, and B exists
    expect(newTier(defaultTiers(), 0).label).toBe("New");
  });

  it("falls back to grey once every colour is used", () => {
    const full = Array.from({ length: MAX_TIERS - 1 }, (_, i) => ({
      id: String(i),
      label: `Row ${i}`,
      color: TIER_COLORS[i % TIER_COLORS.length]!,
    }));
    expect(newTier(full, full.length).color).toBe("grey");
  });
});

describe("ratings in old notes", () => {
  it("reads X/10 and nothing else", () => {
    expect(ratingFromText("Loved it, 9/10")).toBe(9);
    expect(ratingFromText("10 / 10")).toBe(10);
    expect(ratingFromText("Read 8/2023")).toBeUndefined();
    expect(ratingFromText(undefined)).toBeUndefined();
  });

  it.each([
    [10, "S"],
    [9, "S"],
    [8, "A"],
    [7, "B"],
    [6, "C"],
    [5, "D"],
    [4, "F"],
    [0, "F"],
  ])("puts %i in %s", (rating, tier) => expect(tierFromRating(rating)).toBe(tier));

  it("prefers the notes over the description", () => {
    const [a, b] = makeItems("a", "b");
    const placed = assignInitialTiers([{ ...a!, description: "2/10", notes: "8/10" }, b!]);
    expect(layout(placed)).toBe("A:a b");
  });
});
