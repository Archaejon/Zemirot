import { describe, expect, it } from "vitest";
import {
  BACKUP_FORMAT,
  backupFileName,
  buildBackup,
  describeImport,
  mergeBackup,
  parseBackup,
  type BackupState,
} from "./backup";
import { buildCustomSong, CUSTOM_ID_MIN } from "./edition";
import type { Collections } from "./collections";

const NOW = new Date("2026-11-26T09:30:00.000Z");

function song(id: number, title: string) {
  return {
    ...buildCustomSong(
      { title, hebrew: "יָהּ רִבּוֹן", translation: "", occasion: "", tradition: "", notes: "" },
      new Set(),
    ),
    id,
  };
}

function lists(favourites: number[], ...setlists: [string, number[]][]): Collections {
  return {
    favourites,
    setlists: setlists.map(([id, songIds]) => ({
      id,
      name: id,
      songIds,
      createdAt: "",
      updatedAt: "",
    })),
  };
}

describe("buildBackup and parseBackup", () => {
  it("round-trips songs, lists, and preferences", () => {
    const state: BackupState = {
      customSongs: [song(CUSTOM_ID_MIN + 1, "Yah Ribon")],
      collections: lists([5, 7], ["set-a", [5, CUSTOM_ID_MIN + 1]]),
    };
    const backup = buildBackup(state, { dialect: "yemeni", theme: "dark" }, NOW);
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.exportedAt).toBe(NOW.toISOString());
    expect(parsed.backup.customSongs.map((s) => s.id)).toEqual([CUSTOM_ID_MIN + 1]);
    expect(parsed.backup.collections).toEqual(state.collections);
    expect(parsed.backup.preferences).toEqual({ dialect: "yemeni", theme: "dark" });
  });

  it("rejects files that are not backups", () => {
    expect(parseBackup("not json")).toEqual({ ok: false, error: "That file is not valid JSON." });
    expect(parseBackup("[]").ok).toBe(false);
    expect(parseBackup(JSON.stringify({ format: "something-else", version: 1 })).ok).toBe(false);
  });

  it("refuses a backup from a newer format version", () => {
    const parsed = parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 99 }));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(/newer version/);
  });

  it("drops malformed songs, archive ids, and unknown preferences", () => {
    const parsed = parseBackup(
      JSON.stringify({
        format: BACKUP_FORMAT,
        version: 1,
        customSongs: [song(CUSTOM_ID_MIN + 2, "Kept"), song(51, "Archive id"), { id: 3 }],
        collections: "nope",
        preferences: { dialect: "klingon", theme: "sepia" },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.customSongs.map((s) => s.titleEn)).toEqual(["Kept"]);
    expect(parsed.backup.collections).toEqual({ favourites: [], setlists: [] });
    expect(parsed.backup.preferences).toEqual({});
  });
});

describe("mergeBackup", () => {
  const current: BackupState = {
    customSongs: [song(CUSTOM_ID_MIN + 1, "Mine")],
    collections: lists([5], ["set-a", [5]]),
  };

  it("adds new items, keeps local copies of existing ones, and deletes nothing", () => {
    const incoming = buildBackup(
      {
        customSongs: [song(CUSTOM_ID_MIN + 1, "Theirs"), song(CUSTOM_ID_MIN + 2, "New")],
        collections: lists([7, 5], ["set-a", [9]], ["set-b", [7]]),
      },
      {},
    );
    const { state, summary } = mergeBackup(current, incoming);
    expect(state.customSongs.map((s) => s.titleEn)).toEqual(["Mine", "New"]);
    expect(state.collections.favourites).toEqual([5, 7]);
    expect(state.collections.setlists.map((s) => [s.id, s.songIds])).toEqual([
      ["set-a", [5]],
      ["set-b", [7]],
    ]);
    expect(summary).toEqual({ songsAdded: 1, setlistsAdded: 1, favouritesAdded: 1, skipped: 2 });
  });

  it("is a no-op when importing the same backup twice", () => {
    const backup = buildBackup(current, {});
    const { state, summary } = mergeBackup(current, backup);
    expect(state).toEqual(current);
    expect(summary).toEqual({ songsAdded: 0, setlistsAdded: 0, favouritesAdded: 0, skipped: 2 });
  });
});

describe("describeImport", () => {
  it("reads naturally", () => {
    expect(describeImport({ songsAdded: 1, setlistsAdded: 2, favouritesAdded: 0, skipped: 0 })).toBe(
      "Added 1 song, 2 setlists.",
    );
    expect(describeImport({ songsAdded: 0, setlistsAdded: 0, favouritesAdded: 0, skipped: 1 })).toBe(
      "Nothing new to add. 1 item was already here and left as it was.",
    );
  });
});

describe("backupFileName", () => {
  it("uses the local date", () => {
    expect(backupFileName(new Date(2026, 10, 26, 23, 0))).toBe("zemirot-studio-backup-2026-11-26.json");
  });
});
