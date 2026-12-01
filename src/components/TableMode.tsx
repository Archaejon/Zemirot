import { useEffect, useMemo, useRef, useState } from "react";
import type { SongDetail } from "../lib/types";
import { DIALECTS, transliterate, type Dialect } from "../lib/translit";
import { alignedLines } from "../lib/lyrics";
import { joinClassNames, usePersistentState } from "../lib/format";
import { songHref } from "../lib/useHashRoute";
import type { PlayThrough } from "../lib/collections";
import { ArrowLeftIcon, ArrowRightIcon, CloseIcon, MinusIcon, PlusIcon } from "./Icons";

/** Text scale steps; index 2 is the default. */
export const TABLE_SIZES = [0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75] as const;
const DEFAULT_SIZE = 2;

type Show = "both" | "hebrew" | "reading";
const SHOW_OPTIONS: { id: Show; label: string }[] = [
  { id: "both", label: "Both" },
  { id: "hebrew", label: "Hebrew" },
  { id: "reading", label: "Reading" },
];

interface TableModeProps {
  /** Null while the next song loads. */
  song: SongDetail | null;
  error: string | null;
  dialect: Dialect;
  playThrough: PlayThrough | null;
  onClose: () => void;
}

function clampSize(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value)
    ? Math.min(TABLE_SIZES.length - 1, Math.max(0, value))
    : DEFAULT_SIZE;
}

/** Keep the screen on while table mode is open, re-acquiring after a tab switch. */
function useWakeLock(): boolean {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let active = true;
    let sentinel: WakeLockSentinel | null = null;

    const acquire = async () => {
      if (document.visibilityState !== "visible" || (sentinel && !sentinel.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (!active) {
          void next.release();
          return;
        }
        sentinel = next;
        setHeld(true);
        next.addEventListener("release", () => {
          if (active) setHeld(false);
        });
      } catch {
        // Refused (battery saver, no permission, page hidden): carry on without it.
      }
    };

    const onVisibility = () => void acquire();
    void acquire();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisibility);
      void sentinel?.release().catch(() => undefined);
    };
  }, []);

  return held;
}

/**
 * Full screen while open. Leaving full screen from the browser (Esc, F11)
 * also closes table mode, so the two never get out of step.
 */
function useFullscreen(onExit: () => void) {
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;

  useEffect(() => {
    const root = document.documentElement;
    let entered = false;

    const onChange = () => {
      if (document.fullscreenElement) entered = true;
      else if (entered) onExitRef.current();
    };
    document.addEventListener("fullscreenchange", onChange);
    if (!document.fullscreenElement && root.requestFullscreen) {
      root.requestFullscreen().catch(() => undefined);
    }

    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);
}

/** A large-type, distraction-free reading view for singing at the table. */
export function TableMode({ song, error, dialect, playThrough, onClose }: TableModeProps) {
  const [storedSize, setStoredSize] = usePersistentState<number>("zs-table-size", DEFAULT_SIZE);
  const [storedShow, setShow] = usePersistentState<Show>("zs-table-show", "both");
  const size = clampSize(storedSize);
  const show: Show = SHOW_OPTIONS.some((option) => option.id === storedShow) ? storedShow : "both";
  const dialog = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const awake = useWakeLock();
  useFullscreen(onClose);

  const dialectLabel = DIALECTS.find((item) => item.id === dialect)?.label ?? "Modern";
  const hasReading = !!song && song.language !== "yi" && song.hebrew.trim().length > 0;
  const effectiveShow: Show = hasReading ? show : "hebrew";

  const rows = useMemo(() => {
    if (!song || !song.hebrew.trim()) return [];
    const reading = hasReading
      ? transliterate(song.vocalizedHe || song.hebrew, dialect, { capitalize: "sentence" })
      : "";
    return alignedLines(song.hebrew, reading);
  }, [song, dialect, hasReading]);

  const go = (target: { id: number } | null) => {
    if (target && playThrough) window.location.hash = songHref(target.id, playThrough.listId);
  };

  // Lock the page behind the overlay and take focus for the keyboard.
  useEffect(() => {
    document.body.classList.add("no-scroll");
    dialog.current?.focus({ preventScroll: true });
    return () => document.body.classList.remove("no-scroll");
  }, []);

  // A new song starts at its first line.
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [song?.id]);

  const keyState = useRef({ playThrough, size, onClose });
  keyState.current = { playThrough, size, onClose };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const { playThrough: list, size: current, onClose: close } = keyState.current;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      } else if (event.key === "ArrowRight" && list?.next) {
        event.preventDefault();
        window.location.hash = songHref(list.next.id, list.listId);
      } else if (event.key === "ArrowLeft" && list?.previous) {
        event.preventDefault();
        window.location.hash = songHref(list.previous.id, list.listId);
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        setStoredSize(Math.min(TABLE_SIZES.length - 1, current + 1));
      } else if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        setStoredSize(Math.max(0, current - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setStoredSize]);

  const title = song ? song.titleEn || song.titleHe : "";
  const showHebrew = effectiveShow !== "reading";
  const showReading = hasReading && effectiveShow !== "hebrew";

  return (
    <div
      ref={dialog}
      className="table-mode"
      role="dialog"
      aria-modal="true"
      aria-label={title ? `Table mode: ${title}` : "Table mode"}
      tabIndex={-1}
    >
      <header className="table-mode-bar">
        <div className="table-mode-titles">
          <p className="eyebrow">
            {playThrough
              ? `${playThrough.name} · ${playThrough.index + 1} of ${playThrough.total}`
              : "Table mode"}
          </p>
          <h1>{title || " "}</h1>
          {song?.titleEn && song.titleHe && (
            <p className="table-mode-title-he" lang="he" dir="rtl">
              {song.titleHe}
            </p>
          )}
        </div>

        <div className="table-mode-controls">
          {hasReading && (
            <div className="table-mode-segmented" role="group" aria-label="Show">
              {SHOW_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={joinClassNames(show === option.id && "is-selected")}
                  aria-pressed={show === option.id}
                  onClick={() => setShow(option.id)}
                >
                  {option.id === "reading" ? dialectLabel : option.label}
                </button>
              ))}
            </div>
          )}
          <div className="table-mode-segmented" role="group" aria-label="Text size">
            <button
              type="button"
              aria-label="Smaller text"
              disabled={size === 0}
              onClick={() => setStoredSize(size - 1)}
            >
              <MinusIcon width={16} height={16} />
            </button>
            <button
              type="button"
              aria-label="Larger text"
              disabled={size === TABLE_SIZES.length - 1}
              onClick={() => setStoredSize(size + 1)}
            >
              <PlusIcon width={16} height={16} />
            </button>
          </div>
          {playThrough && (
            <div className="table-mode-segmented" role="group" aria-label="Songs in this list">
              <button
                type="button"
                aria-label={
                  playThrough.previous ? `Previous: ${playThrough.previous.title}` : "No previous song"
                }
                disabled={!playThrough.previous}
                onClick={() => go(playThrough.previous)}
              >
                <ArrowLeftIcon width={16} height={16} />
              </button>
              <button
                type="button"
                aria-label={playThrough.next ? `Next: ${playThrough.next.title}` : "No next song"}
                disabled={!playThrough.next}
                onClick={() => go(playThrough.next)}
              >
                <ArrowRightIcon width={16} height={16} />
              </button>
            </div>
          )}
          <button
            type="button"
            className="table-mode-close"
            aria-label="Leave table mode"
            title="Leave table mode (Esc)"
            onClick={onClose}
          >
            <CloseIcon width={18} height={18} />
          </button>
        </div>
      </header>

      <div
        ref={body}
        className={joinClassNames(
          "table-mode-body",
          showHebrew && showReading && "is-both",
        )}
        style={{ ["--table-scale" as string]: TABLE_SIZES[size] }}
      >
        {error ? (
          <p className="table-mode-message">{error}</p>
        ) : !song ? (
          <p className="table-mode-message" role="status">
            Opening the next song…
          </p>
        ) : rows.length === 0 ? (
          <p className="table-mode-message">This song has no text to show.</p>
        ) : (
          <div className="table-mode-lines">
            {rows.map((row, index) =>
              row.gap ? (
                <div className="table-mode-gap" key={index} aria-hidden="true" />
              ) : (
                <div className="table-mode-line" key={index}>
                  {showHebrew && (
                    <p className="table-mode-he" lang="he" dir="rtl">
                      {row.he || " "}
                    </p>
                  )}
                  {showReading && <p className="table-mode-tr">{row.tr || " "}</p>}
                </div>
              ),
            )}
          </div>
        )}

        {song && playThrough?.next && (
          <button type="button" className="table-mode-next" onClick={() => go(playThrough.next)}>
            Next: {playThrough.next.title} <ArrowRightIcon width={18} height={18} />
          </button>
        )}
      </div>

      <footer className="table-mode-foot">
        <span>
          {playThrough ? "← → change song · " : ""}+ − text size · Esc to leave
        </span>
        {awake && <span className="table-mode-awake">Screen kept on</span>}
      </footer>
    </div>
  );
}
