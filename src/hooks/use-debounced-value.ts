import { useEffect, useRef, useState } from "react";

export const SEARCH_DELAY_MS = 300;

/** Returns `value` only after it has stopped changing for `delay` ms. */
export function useDebouncedValue<T>(value: T, delay = SEARCH_DELAY_MS): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/**
 * Keeps a search box's text locally and reports it to `onCommit` only after typing pauses,
 * so a URL-backed search runs one query per pause instead of one per keystroke.
 * Outside changes to `value` (clearing filters, opening a saved view) are picked up.
 */
export function useDebouncedSearch(
  value: string,
  onCommit: (next: string) => void,
  delay = SEARCH_DELAY_MS,
) {
  const [text, setText] = useState(value);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  const lastCommitted = useRef(value);

  useEffect(() => {
    if (value !== lastCommitted.current) {
      lastCommitted.current = value;
      setText(value);
    }
  }, [value]);

  useEffect(() => {
    if (text === lastCommitted.current) return;
    const timer = setTimeout(() => {
      lastCommitted.current = text;
      commitRef.current(text);
    }, delay);
    return () => clearTimeout(timer);
  }, [text, delay]);

  return [text, setText] as const;
}
