// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListDetail } from "@/app/list/[id]/list-detail";
import { ShareView } from "@/app/list/[id]/share/share-view";
import { ListsIndex } from "@/app/lists-index";
import { Toaster } from "@/components/ui/sonner";
import type { List } from "@/types/list";
import { layout, makeItems, makeList } from "./fixtures";

const router = { push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

/** A pretend rankd server. Turn `down` on and nothing gets an answer. */
const server = { lists: new Map<string, List>(), down: false, books: [] as unknown[] };

async function answer(url: string, init?: RequestInit): Promise<Response> {
  if (server.down) throw new TypeError("Failed to fetch");
  if (url.startsWith("/api/stacks/search")) return Response.json({ books: server.books });
  const id = url.split("/")[3];
  if (!id) return Response.json([...server.lists.values()]);
  if (init?.method === "PUT") {
    const list = JSON.parse(String(init.body)) as List;
    server.lists.set(id, list);
    return Response.json(list);
  }
  if (init?.method === "DELETE") {
    server.lists.delete(id);
    return new Response(null, { status: 204 });
  }
  const list = server.lists.get(id);
  return list ? Response.json(list) : Response.json({ error: "List not found." }, { status: 404 });
}

/** What jsdom lacks. `matches: true` is a wide screen: dialogs, not drawers. */
function fakeBrowser() {
  vi.stubGlobal("fetch", vi.fn(answer));
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: media.includes("min-width"),
    media,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.assign(Element.prototype, { getAnimations: () => [] });
}

let list: List;
let user: ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  fakeBrowser();
  vi.spyOn(console, "error").mockReturnValue(undefined);
  user = userEvent.setup();
  list = makeList({ items: makeItems("S:Ramen", "Pho") });
  server.lists = new Map([[list.id, list]]);
  server.down = false;
  server.books = [];
  router.push.mockReset();
});
afterEach(cleanup);

const stored = () => server.lists.get(list.id)!;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const showList = (initial: List | null | undefined = list) =>
  render(
    <>
      <ListDetail id={list.id} initialList={initial} />
      <Toaster />
    </>,
  );
const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));

describe("the home page", () => {
  it("makes a new list and opens it", async () => {
    render(<ListsIndex initialLists={[]} />);
    await user.click(button("New list"));
    await user.click(button("Create list"));
    expect(await screen.findByText("Every ranking needs a name.")).toBeTruthy();
    await user.type(screen.getByLabelText("Title"), "Best pies");
    await user.click(button("Create list"));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    const made = [...server.lists.values()].find((candidate) => candidate.title === "Best pies");
    expect(router.push).toHaveBeenCalledWith(`/list/${made?.id}`);
  });

  it("says when the lists didn't load, and tries again", async () => {
    server.down = true;
    render(<ListsIndex />);
    expect((await screen.findByRole("alert")).textContent).toContain("Your lists didn't load");
    server.down = false;
    await user.click(button("Try again"));
    expect(await screen.findByText("Best soups")).toBeTruthy();
  });
});

describe("a list", () => {
  it("adds an item, and edits it", async () => {
    showList();
    await user.click(button("Add item"));
    await user.type(screen.getByLabelText("Title"), "Miso");
    await user.click(button("Add to list"));
    await waitFor(() => expect(layout(stored().items)).toBe("S:Ramen Pho Miso"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(button(/edit miso/i));
    await user.type(screen.getByLabelText(/^Notes/), "Good with rice");
    await user.click(button("Save"));
    await waitFor(() => expect(stored().items[2]?.notes).toBe("Good with rice"));
  });

  it("keeps the form open, with what was typed, when a save fails", async () => {
    showList();
    await user.click(button("Add item"));
    await user.type(screen.getByLabelText("Title"), "Miso");
    server.down = true;
    await user.click(button("Add to list"));
    expect(await screen.findByText("Couldn't save that item. Try again.")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Title").value).toBe("Miso");
    server.down = false;
    await user.click(button("Add to list"));
    await waitFor(() => expect(layout(stored().items)).toBe("S:Ramen Pho Miso"));
  });

  it("saves both a tier's new name and its move, made in one tap", async () => {
    showList();
    await user.click(button("Edit A tier"));
    const name = await screen.findByLabelText("Name");
    await user.clear(name);
    await user.type(name, "Great");
    await user.click(button("Move up"));
    await waitFor(() =>
      expect(
        stored()
          .tiers.slice(0, 2)
          .map((tier) => tier.label),
      ).toEqual(["Great", "S"]),
    );
  });

  it("asks before deleting a tier with items, then moves them to Unranked", async () => {
    showList();
    await user.click(button("Edit S tier"));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(stored().tiers).toHaveLength(6);
    await user.click(button("Delete tier"));
    await waitFor(() => expect(stored().tiers).toHaveLength(5));
    expect(layout(stored().items)).toBe("Ramen Pho");
  });

  it("puts the saved list back when a change can't be saved", async () => {
    showList();
    vi.mocked(fetch).mockImplementationOnce(() => Promise.reject(new TypeError("Failed to fetch")));
    await user.click(button("Linear"));
    expect(await screen.findByText("Couldn't save that change. The list was reloaded.")).toBeTruthy();
    expect(button("Tier").getAttribute("aria-pressed")).toBe("true");
  });

  it("says so when it can't even reload", async () => {
    showList();
    server.down = true;
    await user.click(button("Linear"));
    expect(await screen.findByText(/rankd isn't answering/)).toBeTruthy();
  });

  it("picks up another device's changes when you come back to it", async () => {
    showList();
    server.lists.set(list.id, { ...list, title: "Best stews" });
    comeBack();
    expect(await screen.findByRole("heading", { name: "Best stews" })).toBeTruthy();
  });

  it("stays on screen when it can't be refreshed", async () => {
    showList();
    server.down = true;
    comeBack();
    await waitFor(() => expect(console.error).toHaveBeenCalled());
    expect(screen.getByRole("heading", { name: "Best soups" })).toBeTruthy();
  });

  it("asks before it's deleted, then goes home", async () => {
    showList();
    await user.click(button("Edit list"));
    await user.click(button("Delete list"));
    const confirm = await screen.findByRole("alertdialog");
    expect(server.lists.size).toBe(1);
    await user.click(within(confirm).getByRole("button", { name: "Delete forever" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/"));
    expect(server.lists.size).toBe(0);
  });

  it("tells a missing list from one that didn't load", async () => {
    showList(null);
    expect(screen.getByText("That list doesn't exist.")).toBeTruthy();
    cleanup();
    server.down = true;
    render(<ListDetail id={list.id} />);
    expect((await screen.findByRole("alert")).textContent).toContain("This list didn't load");
    server.down = false;
    await user.click(button("Try again"));
    expect(await screen.findByRole("heading", { name: "Best soups" })).toBeTruthy();
  });
});

describe("a Books list", () => {
  const book = { id: 7, title: "Example Book", author: "Ada Example", coverUrl: null };

  it("adds a book from the shelf as a link to Stacks", async () => {
    server.books = [book];
    showList({ ...list, kind: "books" });
    await user.click(button("Add a book"));
    await user.click(await screen.findByRole("button", { name: /Example Book/ }));
    await waitFor(() => expect(stored().items).toHaveLength(3));
    expect(stored().items[2]).toMatchObject({ title: "Example Book", sourceRef: "stacks:book:7" });
  });

  it("says when Stacks can't be reached", async () => {
    showList({ ...list, kind: "books" });
    server.down = true;
    await user.click(button("Add a book"));
    expect(await screen.findByText(/Couldn't reach Stacks/)).toBeTruthy();
  });
});

describe("the share page", () => {
  it("shows the list in the image, without its empty tiers", async () => {
    render(<ShareView id={list.id} />);
    expect(await screen.findByRole("heading", { name: "Share image" })).toBeTruthy();
    expect(screen.getByText("S")).toBeTruthy();
    expect(screen.queryByText("A")).toBeNull();
    expect(button(/download/i)).toBeTruthy();
  });
});
