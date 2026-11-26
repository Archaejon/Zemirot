import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COLLECTIONS_KEY,
  cleanSetlistName,
  createSetlist,
  deleteSetlist,
  emptyCollections,
  findList,
  forgetSong,
  moveInSetlist,
  newSetlistId,
  loadCollections,
  normalizeCollections,
  persistCollections,
  placeInSetlist,
  positionInList,
  removeFromSetlist,
  renameSetlist,
  saveSongSetlists,
  setSongSetlists,
  setlistsContaining,
  toggleFavourite,
  type Collections,
} from "./collections";

const NOW = new Date("2026-11-25T12:00:00.000Z");

function withList(songIds: number[], id = "set-a"): Collections {
  return {
    favourites: [],
    setlists: [{ id, name: "Friday night", songIds, createdAt: "", updatedAt: "" }],
  };
}

const order = (c: Collections, id = "set-a") => c.setlists.find((s) => s.id === id)?.songIds;

describe("normalizeCollections", () => {
  it("returns empty collections for anything that is not an object", () => {
    for (const value of [null, undefined, 3, "x", []]) {
      expect(normalizeCollections(value)).toEqual(emptyCollections());
    }
  });

  it("keeps well-formed entries and drops the rest", () => {
    const result = normalizeCollections({
      favourites: [3, 3, -1, 2.5, "7", 9],
      setlists: [
        { id: "set-a", name: "  Shabbat   table ", songIds: [1, 1, 0, 2], createdAt: "c", updatedAt: 5 },
        { id: "set-a", name: "Duplicate id" },
        { id: "", name: "No id" },
        { id: "set-b", name: "   " },
        null,
      ],
    });
    expect(result).toEqual({
      favourites: [3, 9],
      setlists: [{ id: "set-a", name: "Shabbat table", songIds: [1, 2], createdAt: "c", updatedAt: "" }],
    });
  });
});

describe("names and ids", () => {
  it("collapses whitespace and caps names at 60 characters", () => {
    expect(cleanSetlistName("  a \n b  ")).toBe("a b");
    expect(cleanSetlistName("x".repeat(80))).toHaveLength(60);
  });

  it("makes ids that fit the setlist route", () => {
    expect(newSetlistId(1_700_000_000_000, 0.123456789)).toMatch(/^set-[a-z0-9]+-[a-z0-9]+$/);
    expect(newSetlistId(1, 0)).toBe("set-1-list");
  });
});

describe("favourites", () => {
  it("adds newest first and removes on a second toggle", () => {
    let c = toggleFavourite(emptyCollections(), 5);
    c = toggleFavourite(c, 7);
    expect(c.favourites).toEqual([7, 5]);
    expect(toggleFavourite(c, 5).favourites).toEqual([7]);
  });
});

describe("setlist editing", () => {
  it("creates a setlist with an optional first song, and refuses an empty name", () => {
    const made = createSetlist(emptyCollections(), " Seudah ", 12, NOW);
    expect(made.id).not.toBeNull();
    expect(made.collections.setlists[0]).toMatchObject({
      name: "Seudah",
      songIds: [12],
      createdAt: NOW.toISOString(),
    });
    const refused = createSetlist(emptyCollections(), "  ");
    expect(refused.id).toBeNull();
    expect(refused.collections.setlists).toEqual([]);
  });

  it("renames, but ignores a blank name", () => {
    const c = withList([1]);
    expect(renameSetlist(c, "set-a", "Pesach", NOW).setlists[0].name).toBe("Pesach");
    expect(renameSetlist(c, "set-a", "  ")).toBe(c);
  });

  it("deletes a setlist and removes a song from one", () => {
    expect(deleteSetlist(withList([1]), "set-a").setlists).toEqual([]);
    expect(order(removeFromSetlist(withList([1, 2, 3]), "set-a", 2))).toEqual([1, 3]);
  });

  it("moves a song up or down, ignoring moves past either end", () => {
    const c = withList([1, 2, 3]);
    expect(order(moveInSetlist(c, "set-a", 3, -1))).toEqual([1, 3, 2]);
    expect(order(moveInSetlist(c, "set-a", 1, 1))).toEqual([2, 1, 3]);
    expect(order(moveInSetlist(c, "set-a", 1, -1))).toEqual([1, 2, 3]);
    expect(order(moveInSetlist(c, "set-a", 3, 1))).toEqual([1, 2, 3]);
  });

  it("places a dragged song before or after another", () => {
    const c = withList([1, 2, 3, 4]);
    expect(order(placeInSetlist(c, "set-a", 4, 2, "before"))).toEqual([1, 4, 2, 3]);
    expect(order(placeInSetlist(c, "set-a", 1, 3, "after"))).toEqual([2, 3, 1, 4]);
    expect(placeInSetlist(c, "set-a", 1, 2, "before")).toBe(c);
    expect(placeInSetlist(c, "set-a", 2, 2, "after")).toBe(c);
    expect(placeInSetlist(c, "set-a", 9, 2, "after")).toBe(c);
  });
});

describe("song membership", () => {
  const two: Collections = {
    favourites: [5],
    setlists: [
      { id: "set-a", name: "A", songIds: [5, 6], createdAt: "", updatedAt: "" },
      { id: "set-b", name: "B", songIds: [6], createdAt: "", updatedAt: "" },
    ],
  };

  it("lists the setlists that hold a song", () => {
    expect(setlistsContaining(two, 6)).toEqual(["set-a", "set-b"]);
    expect(setlistsContaining(two, 5)).toEqual(["set-a"]);
  });

  it("adds to and removes from exactly the chosen setlists", () => {
    const result = setSongSetlists(two, 5, ["set-b"], NOW);
    expect(order(result, "set-a")).toEqual([6]);
    expect(order(result, "set-b")).toEqual([6, 5]);
  });

  it("can also start a new setlist holding the song", () => {
    const result = saveSongSetlists(two, 7, ["set-a"], "Wedding", NOW);
    expect(order(result, "set-a")).toEqual([5, 6, 7]);
    expect(result.setlists[2]).toMatchObject({ name: "Wedding", songIds: [7] });
  });

  it("forgets a deleted song everywhere", () => {
    const result = forgetSong(two, 6);
    expect(result.setlists.map((s) => s.songIds)).toEqual([[5], []]);
    expect(forgetSong(two, 5).favourites).toEqual([]);
  });
});

describe("storage", () => {
  function fakeStorage() {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: vi.fn((key: string, value: string) => void data.set(key, value)),
    };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("round-trips through localStorage", () => {
    const storage = fakeStorage();
    vi.stubGlobal("window", { localStorage: storage });
    const value = withList([3, 1]);
    expect(persistCollections(value)).toBe(true);
    expect(loadCollections()).toEqual(value);
  });

  it("skips the write when storage already holds the same value", () => {
    const storage = fakeStorage();
    vi.stubGlobal("window", { localStorage: storage });
    persistCollections(withList([1]));
    persistCollections(withList([1]));
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    persistCollections(withList([1, 2]));
    expect(storage.setItem).toHaveBeenCalledTimes(2);
  });

  it("falls back to empty collections when storage holds junk", () => {
    const storage = fakeStorage();
    storage.data.set(COLLECTIONS_KEY, "{not json");
    vi.stubGlobal("window", { localStorage: storage });
    expect(loadCollections()).toEqual(emptyCollections());
  });
});

describe("playing through a list", () => {
  it("finds favourites and named setlists by route id", () => {
    const c: Collections = { ...withList([4, 5]), favourites: [9, 8] };
    expect(findList(c, "favourites")).toEqual({ id: "favourites", name: "Favourites", songIds: [9, 8] });
    expect(findList(c, "set-a")).toEqual({ id: "set-a", name: "Friday night", songIds: [4, 5] });
    expect(findList(c, "set-gone")).toBeNull();
  });

  it("gives the position with previous and next songs", () => {
    expect(positionInList([1, 2, 3], 1)).toEqual({ index: 0, total: 3, previousId: null, nextId: 2 });
    expect(positionInList([1, 2, 3], 2)).toEqual({ index: 1, total: 3, previousId: 1, nextId: 3 });
    expect(positionInList([1, 2, 3], 3)).toEqual({ index: 2, total: 3, previousId: 2, nextId: null });
    expect(positionInList([1, 2, 3], 7)).toBeNull();
  });

  it("skips songs the library no longer has", () => {
    expect(positionInList([1, 2, 3], 3, (id) => id !== 2)).toEqual({
      index: 1,
      total: 2,
      previousId: 1,
      nextId: null,
    });
  });
});
