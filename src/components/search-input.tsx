import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { useDebouncedSearch } from "@/hooks/use-debounced-value";

type SearchInputProps = Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: string;
  /** Called once typing pauses, not on every keystroke. */
  onCommit: (value: string) => void;
};

export function SearchInput({ value, onCommit, ...props }: SearchInputProps) {
  const [text, setText] = useDebouncedSearch(value, onCommit);
  return <Input {...props} value={text} onChange={(event) => setText(event.target.value)} />;
}
