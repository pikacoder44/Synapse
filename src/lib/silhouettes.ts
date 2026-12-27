import { useEffect, useState, useSyncExternalStore } from "react";

export interface PathData {
  d: string;
  viewBox: string;
}

const cache = new Map<string, Promise<PathData>>();

/** Fetches a catalogue silhouette (one evenodd path). Cached per URL; failures are not. */
export function loadSilhouette(url: string): Promise<PathData> {
  let pending = cache.get(url);
  if (!pending) {
    pending = fetch(url).then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const doc = new DOMParser().parseFromString(await res.text(), "image/svg+xml");
      const path = doc.querySelector("path");
      const viewBox = doc.documentElement.getAttribute("viewBox");
      const d = path?.getAttribute("d");
      if (!d || !viewBox) throw new Error("not a silhouette");
      return { d, viewBox };
    });
    pending.catch(() => cache.delete(url));
    cache.set(url, pending);
  }
  return pending;
}

// Retrying must reach every mounted copy of a failed silhouette, so the counter is shared
let attempt = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
export function retrySilhouettes() {
  attempt += 1;
  listeners.forEach((fn) => fn());
}

export function useSilhouette(url: string | undefined) {
  const version = useSyncExternalStore(subscribe, () => attempt);
  const [state, setState] = useState<{ key: string; data: PathData | null } | null>(null);
  const key = `${url}#${version}`;

  useEffect(() => {
    if (!url) return;
    let ignore = false;
    loadSilhouette(url).then(
      (data) => !ignore && setState({ key, data }),
      () => !ignore && setState({ key, data: null }),
    );
    return () => {
      ignore = true;
    };
  }, [url, key]);

  // A loaded path stays valid across retries of other files
  const current = state && (state.key === key || (state.data && state.key.startsWith(`${url}#`))) ? state : null;
  return { data: current?.data ?? null, failed: !!current && !current.data };
}
