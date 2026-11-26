/**
 * Backups: one JSON file holding everything the app keeps on this computer
 * that cannot be fetched again — songs you added, favourites, setlists, and
 * the reading and theme you chose.
 *
 * Importing merges into what is already here and never deletes: an item whose
 * id already exists keeps the local copy, favourites are combined, and
 * malformed entries are dropped by the same normalisers used for storage.
 */
import type { SongDetail } from "./types";
import { DIALECT_IDS, type Dialect } from "./translit";
import { normalizeCustomSongs } from "./edition";
import { normalizeCollections, type Collections } from "./collections";

export const BACKUP_FORMAT = "zemirot-studio-backup";
export const BACKUP_VERSION = 1;

export type Theme = "light" | "dark";

export interface BackupPreferences {
  dialect?: Dialect;
  theme?: Theme;
}

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  customSongs: SongDetail[];
  collections: Collections;
  preferences: BackupPreferences;
}

export interface BackupState {
  customSongs: SongDetail[];
  collections: Collections;
}

export interface ImportSummary {
  songsAdded: number;
  setlistsAdded: number;
  favouritesAdded: number;
  /** Items in the file that already existed here and were left as they are. */
  skipped: number;
}

export function buildBackup(
  state: BackupState,
  preferences: BackupPreferences,
  now = new Date(),
): Backup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    customSongs: state.customSongs,
    collections: state.collections,
    preferences,
  };
}

/** `zemirot-studio-backup-2026-11-26.json`, in local time. */
export function backupFileName(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `zemirot-studio-backup-${date}.json`;
}

function normalizePreferences(value: unknown): BackupPreferences {
  if (!value || typeof value !== "object") return {};
  const raw = value as Record<string, unknown>;
  const preferences: BackupPreferences = {};
  if (typeof raw.dialect === "string" && (DIALECT_IDS as readonly string[]).includes(raw.dialect)) {
    preferences.dialect = raw.dialect as Dialect;
  }
  if (raw.theme === "light" || raw.theme === "dark") preferences.theme = raw.theme;
  return preferences;
}

export type ParsedBackup = { ok: true; backup: Backup } | { ok: false; error: string };

/** Read a backup file's text; never throws. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "That file is not a Zemirot Studio backup." };
  }
  const value = raw as Record<string, unknown>;
  if (value.format !== BACKUP_FORMAT) {
    return { ok: false, error: "That file is not a Zemirot Studio backup." };
  }
  if (typeof value.version !== "number" || value.version > BACKUP_VERSION) {
    return {
      ok: false,
      error: "This backup was made by a newer version of Zemirot Studio. Update the app and try again.",
    };
  }
  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      version: value.version,
      exportedAt: typeof value.exportedAt === "string" ? value.exportedAt : "",
      customSongs: normalizeCustomSongs(value.customSongs),
      collections: normalizeCollections(value.collections),
      preferences: normalizePreferences(value.preferences),
    },
  };
}

/** Merge a backup into the current state without removing anything. */
export function mergeBackup(
  current: BackupState,
  incoming: Backup,
): { state: BackupState; summary: ImportSummary } {
  let skipped = 0;

  const songIds = new Set(current.customSongs.map((song) => song.id));
  const newSongs = incoming.customSongs.filter((song) => {
    if (songIds.has(song.id)) {
      skipped += 1;
      return false;
    }
    songIds.add(song.id);
    return true;
  });

  const listIds = new Set(current.collections.setlists.map((setlist) => setlist.id));
  const newLists = incoming.collections.setlists.filter((setlist) => {
    if (listIds.has(setlist.id)) {
      skipped += 1;
      return false;
    }
    listIds.add(setlist.id);
    return true;
  });

  const favouriteIds = new Set(current.collections.favourites);
  const newFavourites = incoming.collections.favourites.filter((id) => {
    if (favouriteIds.has(id)) return false;
    favouriteIds.add(id);
    return true;
  });

  return {
    state: {
      // Added songs are listed newest first, so imported ones go after the
      // ones already here; favourites keep the same order rule.
      customSongs: [...current.customSongs, ...newSongs],
      collections: {
        favourites: [...current.collections.favourites, ...newFavourites],
        setlists: [...current.collections.setlists, ...newLists],
      },
    },
    summary: {
      songsAdded: newSongs.length,
      setlistsAdded: newLists.length,
      favouritesAdded: newFavourites.length,
      skipped,
    },
  };
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** A one-line account of what an import did. */
export function describeImport(summary: ImportSummary): string {
  const parts = [
    summary.songsAdded && plural(summary.songsAdded, "song", "songs"),
    summary.setlistsAdded && plural(summary.setlistsAdded, "setlist", "setlists"),
    summary.favouritesAdded && plural(summary.favouritesAdded, "favourite", "favourites"),
  ].filter(Boolean);
  const added = parts.length > 0 ? `Added ${parts.join(", ")}.` : "Nothing new to add.";
  const skipped =
    summary.skipped > 0
      ? ` ${plural(summary.skipped, "item was", "items were")} already here and left as ${
          summary.skipped === 1 ? "it was" : "they were"
        }.`
      : "";
  return added + skipped;
}
