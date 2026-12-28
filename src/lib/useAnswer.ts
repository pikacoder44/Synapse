import { useCallback, useEffect, useRef, useState } from "react";

/** What the server last answered in this visit. Memory only. */
const answers = new Map<string, unknown>();

export const hasAnswer = (key: string) => answers.has(key);

interface Answer<T> {
  key: string | null;
  data?: T;
  error?: unknown;
}

/**
 * Data of a page. One seen before in this visit opens with its last content while it asks again, so the placeholder
 * shows on the first visit only. A failed refresh keeps the content.
 * The key of personal data must contain the session; `null` asks nothing.
 */
export function useAnswer<T>(key: string | null, load: () => Promise<T>) {
  const known = (k: string | null): Answer<T> => ({ key: k, data: k === null ? undefined : (answers.get(k) as T | undefined) });
  const [state, setState] = useState(() => known(key));
  const [refreshing, setRefreshing] = useState(false);
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });

  const ask = useCallback(async (isCurrent: () => boolean = () => true) => {
    if (key === null) return;
    try {
      const data = await loader.current();
      answers.set(key, data);
      if (isCurrent()) setState({ key, data });
    } catch (error) {
      if (isCurrent()) setState({ key, data: answers.get(key) as T | undefined, error });
    }
  }, [key]);

  useEffect(() => {
    let ignore = false;
    void ask(() => !ignore);
    return () => {
      ignore = true;
    };
  }, [ask]);

  const refresh = async () => {
    setRefreshing(true);
    await ask();
    setRefreshing(false);
  };

  const { data, error } = state.key === key ? state : known(key);
  const status: "loading" | "ready" | "error" = data !== undefined || key === null ? "ready" : error ? "error" : "loading";
  return { data, error, status, refreshing, refresh };
}
