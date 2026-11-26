import { useEffect, useState } from "react";

const LIST_ID = /^[a-z0-9-]+$/i;

export type Route =
  | { view: "library" }
  /** `setId` is the setlist (or "favourites") the song was opened from, if any. */
  | { view: "song"; id: number; setId: string | null }
  /** `id` is a setlist id or "favourites"; null for the overview. */
  | { view: "setlists"; id: string | null }
  | { view: "about" };

export function parseRoute(hash: string): Route {
  const [path, query = ""] = hash.replace(/^#\/?/, "").split("?");
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "song") {
    const id = Number(parts[1]);
    if (!Number.isInteger(id) || id <= 0) return { view: "library" };
    const set = new URLSearchParams(query).get("set");
    return { view: "song", id, setId: set && LIST_ID.test(set) ? set : null };
  }
  if (parts[0] === "setlists") {
    const id = parts[1] && LIST_ID.test(parts[1]) ? parts[1] : null;
    return { view: "setlists", id };
  }
  if (parts[0] === "about") return { view: "about" };
  return { view: "library" };
}

/** Link to a song, optionally keeping the setlist it is being played from. */
export function songHref(id: number, setId?: string | null): string {
  return setId ? `#/song/${id}?set=${encodeURIComponent(setId)}` : `#/song/${id}`;
}

export interface HashLocation {
  route: Route;
  /** The raw hash, including any library query string after the route. */
  hash: string;
}

function readLocation(): HashLocation {
  const hash = window.location.hash;
  return { route: parseRoute(hash), hash };
}

export function useHashRoute(): HashLocation {
  const [location, setLocation] = useState<HashLocation>(readLocation);

  useEffect(() => {
    const onChange = () => setLocation(readLocation());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  return location;
}

export function navigate(path: string): void {
  if (window.location.hash === path) return;
  window.location.hash = path;
}
