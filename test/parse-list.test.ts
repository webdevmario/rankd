import { describe, expect, it } from "vitest";
import { InvalidListError, parseList } from "@/lib/server/parse-list";
import { MAX_TIERS } from "@/types/list";
import { layout, makeItems, makeList } from "./fixtures";

const row = (id: string) => ({ id, label: id, color: "red" });

describe("a list sent to the API", () => {
  it("comes back as it was sent", () => {
    const list = makeList({ description: "By warmth", items: makeItems("S:a", "b") });
    expect(parseList(structuredClone(list))).toEqual(list);
  });

  it.each([
    ["not an object", null, /list must be an object/],
    ["no title", makeList({ title: "  " }), /title is required/],
    ["an id that isn't a UUID", makeList({ id: "7" }), /id must be a UUID/],
    ["an unknown ranking mode", { ...makeList(), rankingMode: "stars" }, /rankingMode must be one of/],
    ["no items", { ...makeList(), items: undefined }, /items must be an array/],
    ["a bad date", makeList({ updatedAt: "yesterday" }), /updatedAt must be an ISO timestamp/],
    ["no tiers", makeList({ tiers: [] }), /tiers must be an array of 1 to/],
    ["two tiers with one id", { ...makeList(), tiers: [row("x"), row("x")] }, /must be unique/],
    ["a tier called unranked", { ...makeList(), tiers: [row("unranked")] }, /must be unique and not/],
    ["a long tier name", { ...makeList(), tiers: [{ ...row("x"), label: "x".repeat(21) }] }, /at most 20/],
    [
      "too many tiers",
      { ...makeList(), tiers: Array.from({ length: MAX_TIERS + 1 }, (_, i) => row(`t${i}`)) },
      /1 to 20 rows/,
    ],
  ])("is refused with %s", (_name, input, message) => {
    expect(() => parseList(input)).toThrow(InvalidListError);
    expect(() => parseList(input)).toThrow(message);
  });

  it("is refused with a link that isn't a Stacks book", () => {
    const items = makeItems("a").map((item) => ({ ...item, sourceRef: "https://example.com" }));
    expect(() => parseList(makeList({ items }))).toThrow(/stacks:book:123/);
  });

  it("has its ranks repaired, and an unknown tier dropped", () => {
    const items = makeItems("a", "gone:b").map((item) => ({ ...item, rank: 5 }));
    const parsed = parseList(makeList({ items }));
    expect(parsed.items.map((item) => item.rank)).toEqual([1, 2]);
    expect(layout(parsed.items)).toBe("a b");
  });

  it("gets the classic rows and kind when an old page leaves them out", () => {
    const parsed = parseList({ ...makeList(), tiers: undefined, kind: undefined });
    expect(parsed.tiers.map((tier) => tier.label).join("")).toBe("SABCDF");
    expect(parsed.kind).toBe("anything");
  });
});
