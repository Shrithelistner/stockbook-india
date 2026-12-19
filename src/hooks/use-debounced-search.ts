import { useEffect, useRef, useState } from "react";

/**
 * Keeps a text box responsive while only pushing the value to `onCommit`
 * (for example the URL search params, which trigger a database query) once
 * the user pauses typing.
 *
 * `external` is the committed value held elsewhere. If it changes for any
 * reason other than our own commit (for example "Clear filters"), the box
 * follows it.
 */
export function useDebouncedSearchText(
  external: string,
  onCommit: (value: string) => void,
  delay = 300,
) {
  const [text, setText] = useState(external);
  const lastCommitted = useRef(external);
  const commit = useRef(onCommit);
  commit.current = onCommit;

  useEffect(() => {
    if (external !== lastCommitted.current) {
      lastCommitted.current = external;
      setText(external);
    }
  }, [external]);

  useEffect(() => {
    if (text === lastCommitted.current) return;
    const timer = setTimeout(() => {
      lastCommitted.current = text;
      commit.current(text);
    }, delay);
    return () => clearTimeout(timer);
  }, [text, delay]);

  return [text, setText] as const;
}

/** Returns `value` only after it has stopped changing for `delay` ms. */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
