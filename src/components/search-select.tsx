import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const MAX_SHOWN = 50;

/**
 * Same look and feel as RecordPicker (type a few letters, tap the name), for lists the page has
 * already loaded.
 */
export function SearchSelect({
  label,
  value,
  onChange,
  options,
  placeholder = "Search and choose",
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
  placeholder?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const q = typed.trim().toLowerCase();
  const matches = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  const chosen = options.find((o) => o.value === value)?.label;
  return (
    <Popover
      modal
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setTyped("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          className={cn("h-10 w-full justify-between font-normal", className)}
        >
          <span className={chosen ? "truncate" : "truncate text-muted-foreground"}>
            {chosen ?? placeholder}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Type a name…" value={typed} onValueChange={setTyped} />
          <CommandList>
            <CommandEmpty>Nothing found.</CommandEmpty>
            <CommandGroup>
              {matches.slice(0, MAX_SHOWN).map((o) => (
                <CommandItem
                  key={o.value}
                  value={o.value}
                  onSelect={() => {
                    onChange(o.value);
                    setOpen(false);
                    setTyped("");
                  }}
                >
                  <Check className={`size-4 ${o.value === value ? "opacity-100" : "opacity-0"}`} />
                  <span className="flex-1 truncate">{o.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            {matches.length > MAX_SHOWN && (
              <p className="px-3 pb-2 text-xs text-muted-foreground">
                Showing the first {MAX_SHOWN}. Type more letters to narrow it down.
              </p>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
