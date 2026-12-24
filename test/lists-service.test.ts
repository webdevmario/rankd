import { beforeEach, describe, expect, it } from "vitest";
import { ListService } from "@/lib/lists";
import type { StorageAdapter } from "@/lib/storage/types";
import type { List } from "@/types/list";
import { idOf, layout, makeItems, makeList } from "./fixtures";

/** Storage that answers late, and like the API gives back a saved list without its authors. */
class SlowStorage implements StorageAdapter {
  lists = new Map<string, List>();
  failNextSave = false;

  private wait = () => new Promise((resolve) => setTimeout(resolve, Math.random() * 5));

  async getLists() {
    await this.wait();
    return [...this.lists.values()];
  }
  async getList(id: string) {
    const list = this.lists.get(id);
    await this.wait();
    return list ?? null;
  }
  async saveList(list: List) {
    await new Promise((resolve) => setTimeout(resolve, 10)); // slower than anything else
    if (this.failNextSave) {
      this.failNextSave = false;
      throw new Error("no answer");
    }
    this.lists.set(list.id, list);
    return { ...list, items: list.items.map(({ author: _author, ...item }) => item) };
  }
  async deleteList(id: string) {
    await this.wait();
    this.lists.delete(id);
  }
}

let storage: SlowStorage;
let service: ListService;
let list: List;

beforeEach(() => {
  storage = new SlowStorage();
  service = new ListService(storage);
  list = makeList({ items: makeItems("a", "b", "c") });
  storage.lists.set(list.id, list);
});

const saved = () => storage.lists.get(list.id)!;

describe("changes made close together", () => {
  it("are all kept, in the order they were made", async () => {
    await Promise.all([
      service.moveItemToTier(list.id, idOf(list.items, "a"), "S", 0),
      service.moveItemToTier(list.id, idOf(list.items, "b"), "S", 0),
      service.updateItem(list.id, idOf(list.items, "c"), { notes: "salty" }),
      service.addItem(list.id, { title: "d" }),
      service.updateList(list.id, { title: "Soups" }),
    ]);
    expect(layout(saved().items)).toBe("S:b S:a c d");
    expect(saved().items[2]?.notes).toBe("salty");
    expect(saved().title).toBe("Soups");
  });

  it("carry on after one of them fails", async () => {
    storage.failNextSave = true;
    const failed = service.moveItemToTier(list.id, idOf(list.items, "a"), "S", 0);
    const next = service.moveItemToTier(list.id, idOf(list.items, "b"), "A", 0);
    await expect(failed).rejects.toThrow("no answer");
    await next;
    expect(layout(saved().items)).toBe("A:b a c");
  });

  it("are waited for by the next read", async () => {
    void service.removeItem(list.id, idOf(list.items, "a"));
    expect(layout((await service.getList(list.id))!.items)).toBe("b c");
  });

  it("can't bring back a list deleted right after", async () => {
    const change = service.updateList(list.id, { title: "Soups" });
    await Promise.all([change, service.deleteList(list.id)]);
    expect(storage.lists.size).toBe(0);
  });
});

describe("saving", () => {
  it("keeps a book's author, which only Stacks knows, on the list it returns", async () => {
    const items = list.items.map((item) => ({ ...item, author: "Ada Example" }));
    storage.lists.set(list.id, { ...list, items });
    const next = await service.updateItem(list.id, items[0]!.id, { notes: "again" });
    expect(next.items[0]).toMatchObject({ author: "Ada Example", notes: "again" });
  });

  it("refuses an empty title or a board with no tiers", async () => {
    await expect(service.createList({ title: " " })).rejects.toThrow("title is required");
    await expect(service.updateList(list.id, { title: "" })).rejects.toThrow("title is required");
    await expect(service.setTiers(list.id, [])).rejects.toThrow("at least one tier");
    expect(saved()).toEqual(list);
  });

  it("starts a new list with the classic rows", async () => {
    const created = await service.createList({ title: " Pies ", description: " " });
    expect(created).toMatchObject({ title: "Pies", kind: "anything", rankingMode: "tier", items: [] });
    expect(created.description).toBeUndefined();
    expect(created.tiers.map((tier) => tier.label).join("")).toBe("SABCDF");
  });
});
