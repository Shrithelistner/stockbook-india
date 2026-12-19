import { useEffect, useRef, useState, type ComponentProps } from "react";

import { Input } from "@/components/ui/input";

type Props = Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: string;
  onCommit: (value: string) => void;
  delay?: number;
};

/**
 * A search box that types instantly but only commits (URL update + database query)
 * once the user pauses, instead of on every keystroke.
 */
export function DebouncedSearchInput({ value, onCommit, delay = 300, ...props }: Props) {
  const [draft, setDraft] = useState(value);
  const committed = useRef(value);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  // Follow outside changes (clear filters, saved views, back button).
  useEffect(() => {
    if (value !== committed.current) {
      committed.current = value;
      setDraft(value);
    }
  }, [value]);

  useEffect(() => {
    if (draft === committed.current) return;
    const timer = setTimeout(() => {
      committed.current = draft;
      commitRef.current(draft);
    }, delay);
    return () => clearTimeout(timer);
  }, [draft, delay]);

  return <Input {...props} value={draft} onChange={(event) => setDraft(event.target.value)} />;
}
