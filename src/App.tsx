import { useEffect, useMemo, useRef, useState } from "react";
import type { Library, LibrarySong, SongDetail } from "./lib/types";
import type { Dialect } from "./lib/translit";
import type { SearchFilters } from "./lib/search";
import { initialLibraryState, libraryHash, parseLibraryHash } from "./lib/libraryLink";
import { useHashRoute } from "./lib/useHashRoute";
import { displayTitle, joinClassNames, usePersistentState } from "./lib/format";
import {
  buildCustomSong,
  CUSTOM_SONGS_KEY,
  isCustomId,
  loadCustomSongs,
  persistCustomSongs,
  toLibrarySong,
  withAllLibraryReadings,
  type CustomSongInput,
} from "./lib/edition";
import { LibraryPage } from "./components/LibraryPage";
import { SongPage } from "./components/SongPage";
import { SetlistsPage } from "./components/SetlistsPage";
import {
  COLLECTIONS_KEY,
  findList,
  forgetSong,
  positionInList,
  loadCollections,
  persistCollections,
  saveSongSetlists,
  toggleFavourite,
  type Collections,
  type PlayThrough,
} from "./lib/collections";
import { AboutPage } from "./components/AboutPage";
import {
  buildBackup,
  mergeBackup,
  type Backup,
  type ImportSummary,
  type Theme,
} from "./lib/backup";
import { AddSongDialog } from "./components/AddSongDialog";
import { DialectSwitch } from "./components/DialectSwitch";
import { MoonIcon, PlusIcon, SunIcon } from "./components/Icons";

function LoadingScreen() {
  return (
    <div className="status-screen" role="status" aria-live="polite">
      <div className="status-mark" aria-hidden="true">
        ז
      </div>
      <p className="eyebrow">Opening the library</p>
      <h1>Gathering the songs…</h1>
      <div className="skeleton skeleton--status" />
    </div>
  );
}

function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="status-screen" role="alert">
      <p className="eyebrow">Something went wrong</p>
      <h1>The library could not be loaded.</h1>
      <p className="muted">{message}</p>
      <button type="button" className="button button--primary" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

export default function App() {
  const { route, hash } = useHashRoute();
  const [library, setLibrary] = useState<Library | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [dialect, setDialect] = usePersistentState<Dialect>("zs-dialect", "modern");
  const [theme, setTheme] = usePersistentState<Theme>("zs-theme", () => {
    if (typeof window === "undefined") return "light";
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  const [query, setQuery] = useState(() => initialLibraryState(window.location.hash).query);
  const [filters, setFilters] = useState<SearchFilters>(
    () => initialLibraryState(window.location.hash).filters,
  );
  const [customSongs, setCustomSongs] = useState<SongDetail[]>(() => loadCustomSongs());
  const [addOpen, setAddOpen] = useState(false);
  const [collections, setCollections] = useState<Collections>(() => loadCollections());

  const libraryScroll = useRef(0);
  const previousView = useRef(route.view);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // A link or bookmark that carries a search (#/?q=…) replaces the current one.
  // A bare #/ (the Library link, or Back from a song) keeps what was there.
  useEffect(() => {
    if (route.view !== "library") return;
    const fromLink = parseLibraryHash(hash);
    if (!fromLink) return;
    setQuery(fromLink.query);
    setFilters(fromLink.filters);
  }, [hash, route.view]);

  // Mirror the search into the address bar without adding history entries, so
  // the current view can be bookmarked or shared and Back still leaves the page.
  useEffect(() => {
    if (route.view !== "library") return;
    const next = libraryHash({ query, filters });
    if ((window.location.hash || "#/") !== next) {
      window.history.replaceState(null, "", next);
    }
  }, [query, filters, route.view, hash]);

  useEffect(() => {
    let active = true;
    setError(null);
    const base = import.meta.env.BASE_URL;
    Promise.all([
      fetch(`${base}data/library.json`).then((response) => {
        if (!response.ok) throw new Error(`Library request failed (${response.status})`);
        return response.json() as Promise<Library>;
      }),
      fetch(`${base}data/baqashot/library.json`).then((response) => {
        if (!response.ok) throw new Error(`Baqashot request failed (${response.status})`);
        return response.json() as Promise<{ songs: LibrarySong[] }>;
      }),
    ])
      .then(([archive, baqashot]) => {
        if (!active) return;
        setLibrary({
          meta: archive.meta,
          songs: [...archive.songs, ...baqashot.songs],
        });
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(reason instanceof Error ? reason.message : "Unknown error");
      });
    return () => {
      active = false;
    };
  }, [retryToken]);

  useEffect(() => {
    if (previousView.current === "library" && route.view !== "library") {
      libraryScroll.current = window.scrollY;
    }
    if (route.view === "library" && previousView.current !== "library") {
      requestAnimationFrame(() => {
        window.scrollTo({ top: libraryScroll.current, behavior: "instant" as ScrollBehavior });
      });
    }
    if (route.view === "about") {
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    }
    previousView.current = route.view;
  }, [route.view]);

  const toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");

  const songs = useMemo(
    () =>
      library
        ? [...library.songs.map(withAllLibraryReadings), ...customSongs.map(toLibrarySong)]
        : [],
    [library, customSongs],
  );

  const meta = useMemo(
    () => (library ? { ...library.meta, songCount: songs.length } : null),
    [library, songs.length],
  );

  const saveCustomSong = (input: CustomSongInput): string | null => {
    const song = buildCustomSong(input, new Set(customSongs.map((item) => item.id)));
    const next = [song, ...customSongs];
    if (!persistCustomSongs(next)) {
      return "The browser refused to save this song locally. Check that storage is available and try again.";
    }
    setCustomSongs(next);
    setAddOpen(false);
    window.location.hash = `#/song/${song.id}`;
    return null;
  };

  // Functional updates, so two quick clicks never compute from the same
  // stale value; the effect below saves whatever the latest value is.
  const updateCollections = (change: Collections | ((current: Collections) => Collections)) => {
    setCollections((current) => (typeof change === "function" ? change(current) : change));
  };

  useEffect(() => {
    persistCollections(collections);
  }, [collections]);

  // Keep lists and added songs in step with other windows of the app.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return;
      if (event.key === null || event.key === COLLECTIONS_KEY) setCollections(loadCollections());
      if (event.key === null || event.key === CUSTOM_SONGS_KEY) setCustomSongs(loadCustomSongs());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const exportBackup = (): Backup =>
    buildBackup({ customSongs, collections }, { dialect, theme });

  const importBackup = (backup: Backup): ImportSummary => {
    const { state, summary } = mergeBackup({ customSongs, collections }, backup);
    if (summary.songsAdded > 0) {
      persistCustomSongs(state.customSongs);
      setCustomSongs(state.customSongs);
    }
    updateCollections(state.collections);
    if (backup.preferences.dialect) setDialect(backup.preferences.dialect);
    if (backup.preferences.theme) setTheme(backup.preferences.theme);
    return summary;
  };

  const saveSetlists = (songId: number, memberIds: string[], newName: string) => {
    updateCollections((current) => saveSongSetlists(current, songId, memberIds, newName));
  };

  const deleteCustomSong = (id: number) => {
    if (!isCustomId(id)) return;
    const next = customSongs.filter((song) => song.id !== id);
    persistCustomSongs(next);
    setCustomSongs(next);
    updateCollections((current) => forgetSong(current, id));
    window.location.hash = "#/";
  };

  const customSong = route.view === "song" ? customSongs.find((song) => song.id === route.id) : undefined;

  const songById = useMemo(() => new Map(songs.map((song) => [song.id, song])), [songs]);

  // A song opened from a setlist (#/song/23?set=…) can step to its neighbours.
  const playThrough = useMemo((): PlayThrough | null => {
    if (route.view !== "song" || !route.setId) return null;
    const list = findList(collections, route.setId);
    if (!list) return null;
    const position = positionInList(list.songIds, route.id, (id) => songById.has(id));
    if (!position) return null;
    const step = (id: number | null) => {
      const card = id === null ? undefined : songById.get(id);
      return card ? { id: card.id, title: displayTitle(card, dialect) } : null;
    };
    return {
      listId: list.id,
      name: list.name,
      index: position.index,
      total: position.total,
      previous: step(position.previousId),
      next: step(position.nextId),
    };
  }, [route, collections, songById, dialect]);

  return (
    <div className="app">
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          // The app routes on the hash, so a plain fragment link would leave
          // the current song page. Move focus without touching the route.
          event.preventDefault();
          const target = document.getElementById("main-content");
          target?.focus();
          target?.scrollIntoView({ block: "start" });
        }}
      >
        Skip to content
      </a>

      <header className="site-header">
        <div className="site-header-inner">
          <a className="brand" href="#/" aria-label="Zemirot Studio home">
            <span className="brand-mark" aria-hidden="true">
              ז
            </span>
            <span className="brand-text">
              <span className="brand-name">Zemirot</span>
              <span className="brand-sub">Studio</span>
            </span>
          </a>

          <nav className="site-nav" aria-label="Main navigation">
            <a
              href="#/"
              className={joinClassNames(route.view === "library" && "is-current")}
            >
              Library
            </a>
            <a
              href="#/setlists"
              className={joinClassNames(route.view === "setlists" && "is-current")}
            >
              Setlists
            </a>
            <a
              href="#/about"
              className={joinClassNames(route.view === "about" && "is-current")}
            >
              About
            </a>
          </nav>

          <div className="header-tools">
            <button
              type="button"
              className="button add-song-button"
              aria-label="Add a song"
              title="Add a song"
              onClick={() => setAddOpen(true)}
            >
              <PlusIcon width={15} height={15} />
              <span className="add-song-button-text">Add a song</span>
            </button>
            <DialectSwitch value={dialect} onChange={setDialect} compact />
            <button
              type="button"
              className="icon-button theme-toggle"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              title={theme === "dark" ? "Light theme" : "Dark theme"}
            >
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        {route.view === "library" &&
          (library && meta ? (
            <LibraryPage
              songs={songs}
              meta={meta}
              dialect={dialect}
              query={query}
              onQueryChange={setQuery}
              filters={filters}
              onFiltersChange={setFilters}
              favourites={collections.favourites}
              setlists={collections.setlists}
              onToggleFavourite={(id) => updateCollections((current) => toggleFavourite(current, id))}
              onSaveSetlists={saveSetlists}
            />
          ) : error ? (
            <ErrorScreen message={error} onRetry={() => setRetryToken((token) => token + 1)} />
          ) : (
            <LoadingScreen />
          ))}

        {route.view === "song" && (
          <SongPage
            id={route.id}
            dialect={dialect}
            onDialectChange={setDialect}
            customSong={customSong}
            onDeleteCustom={deleteCustomSong}
            favourite={collections.favourites.includes(route.id)}
            onToggleFavourite={() => updateCollections((current) => toggleFavourite(current, route.id))}
            setlists={collections.setlists}
            onSaveSetlists={saveSetlists}
            playThrough={playThrough}
          />
        )}

        {route.view === "setlists" &&
          (library ? (
            <SetlistsPage
              setId={route.id}
              collections={collections}
              songs={songs}
              customSongs={customSongs}
              dialect={dialect}
              onChange={updateCollections}
              onExportBackup={exportBackup}
              onImportBackup={importBackup}
            />
          ) : error ? (
            <ErrorScreen message={error} onRetry={() => setRetryToken((token) => token + 1)} />
          ) : (
            <LoadingScreen />
          ))}

        {route.view === "about" && <AboutPage songs={songs} />}
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <div>
            <p className="footer-brand">Zemirot Studio</p>
            <p className="footer-note">
              An independent reading interface for the{" "}
              <a href="https://www.zemirotdatabase.org/" target="_blank" rel="noreferrer">
                Zemirot Database
              </a>
              . Not affiliated with the archive.
            </p>
            <p className="footer-note footer-legal">
              The{" "}
              <a
                href="https://github.com/Archaejon/Zemirot/blob/main/LICENSE"
                target="_blank"
                rel="noreferrer"
              >
                MIT licence
              </a>{" "}
              covers the code, not the songs.{" "}
              <a
                href="https://github.com/Archaejon/Zemirot"
                target="_blank"
                rel="noreferrer"
              >
                Source on GitHub
              </a>
              .
            </p>
          </div>
          <div className="footer-right">
            <p className="footer-note">
              Song texts, translations, and recordings belong to their
              contributors.{" "}
              <a href="#/about">Read the method &amp; copyright notes</a>.
            </p>
            {library && meta && (
              <p className="footer-meta">
                {meta.songCount} songs · data refreshed{" "}
                {new Date(library.meta.generatedAt).toLocaleDateString("en", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </p>
            )}
            <button
              type="button"
              className="footer-top"
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            >
              Back to top ↑
            </button>
          </div>
        </div>
      </footer>

      <AddSongDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onSave={saveCustomSong}
        dialect={dialect}
        onDialectChange={setDialect}
      />
    </div>
  );
}

