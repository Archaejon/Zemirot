import { describe, expect, it } from "vitest";
import { parseRoute, songHref } from "./useHashRoute";

describe("parseRoute", () => {
  it("reads library, song, setlist, and about routes", () => {
    expect(parseRoute("")).toEqual({ view: "library" });
    expect(parseRoute("#/?q=adon")).toEqual({ view: "library" });
    expect(parseRoute("#/song/23")).toEqual({ view: "song", id: 23, setId: null });
    expect(parseRoute("#/setlists")).toEqual({ view: "setlists", id: null });
    expect(parseRoute("#/setlists/favourites")).toEqual({ view: "setlists", id: "favourites" });
    expect(parseRoute("#/about")).toEqual({ view: "about" });
  });

  it("keeps the setlist a song was opened from", () => {
    expect(parseRoute("#/song/23?set=set-abc-1")).toEqual({ view: "song", id: 23, setId: "set-abc-1" });
    expect(parseRoute("#/song/23?set=favourites")).toMatchObject({ setId: "favourites" });
  });

  it("ignores malformed ids", () => {
    expect(parseRoute("#/song/abc")).toEqual({ view: "library" });
    expect(parseRoute("#/song/2.5")).toEqual({ view: "library" });
    expect(parseRoute("#/song/23?set=<script>")).toEqual({ view: "song", id: 23, setId: null });
    expect(parseRoute("#/setlists/bad id")).toEqual({ view: "setlists", id: null });
  });
});

describe("songHref", () => {
  it("adds the setlist only when there is one", () => {
    expect(songHref(23)).toBe("#/song/23");
    expect(songHref(23, null)).toBe("#/song/23");
    expect(songHref(23, "set-a")).toBe("#/song/23?set=set-a");
  });

  it("round-trips through parseRoute", () => {
    expect(parseRoute(songHref(51, "set-mwwhi3ad-m1c2s4"))).toEqual({
      view: "song",
      id: 51,
      setId: "set-mwwhi3ad-m1c2s4",
    });
  });
});
