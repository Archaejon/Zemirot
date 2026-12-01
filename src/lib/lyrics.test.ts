import { describe, expect, it } from "vitest";
import { alignedLines } from "./lyrics";

describe("alignedLines", () => {
  it("pairs lines by position", () => {
    expect(alignedLines("א\nב", "a\nb")).toEqual([
      { he: "א", tr: "a" },
      { he: "ב", tr: "b" },
    ]);
  });

  it("collapses blank runs into one stanza break and trims the edges", () => {
    expect(alignedLines("\nא\n\n\nב\n\n", "\na\n\n\nb\n\n")).toEqual([
      { he: "א", tr: "a" },
      { he: "", tr: "", gap: true },
      { he: "ב", tr: "b" },
    ]);
  });

  it("keeps a line when only one side has text", () => {
    expect(alignedLines("א\nב", "a")).toEqual([
      { he: "א", tr: "a" },
      { he: "ב", tr: "" },
    ]);
    expect(alignedLines("א", "")).toEqual([{ he: "א", tr: "" }]);
  });
});
