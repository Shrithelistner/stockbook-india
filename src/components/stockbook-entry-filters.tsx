import { useState } from "react";
import { X } from "lucide-react";
import { SearchInput } from "@/components/search-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { entryKindLabels, entryKinds, indiaToday } from "@/lib/stockbook-entries";
import { datePreset, datesFor, type DatePreset } from "@/lib/stockbook-entry-dates";
import type { EntrySearch } from "@/lib/stockbook-entry-data";

/** Search boxes and filters above the Entries list. */
export function EntryFilters({
  search,
  onSearchChange,
}: {
  search: EntrySearch;
  onSearchChange: (next: Partial<EntrySearch>) => void;
}) {
  const today = indiaToday();
  // "One date" and "Between dates" look the same once both dates are equal, so remember the choice.
  const [chosen, setChosen] = useState<DatePreset | null>(null);
  const preset = chosen ?? datePreset(search.from, search.to, today);
  const change = (next: Partial<EntrySearch>) => onSearchChange({ ...next, page: 1 });
  const filtered =
    search.q || search.item || search.from || search.to || search.kind !== "all" || search.lr;
  return (
    <div className="mb-5 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <SearchInput
          aria-label="Search by name, bill number or LR number"
          value={search.q}
          onCommit={(q) => change({ q })}
          placeholder="Customer, supplier, bill no. or LR no."
        />
        <SearchInput
          aria-label="Search by item"
          value={search.item}
          onCommit={(item) => change({ item })}
          placeholder="Item, e.g. Maala"
        />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Select
          value={preset}
          onValueChange={(v) => {
            const next = v as DatePreset;
            setChosen(next === "one" || next === "between" ? next : null);
            change(datesFor(next, today, search));
          }}
        >
          <SelectTrigger aria-label="Filter by date">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any date</SelectItem>
            <SelectItem value="today">Today</SelectItem>
            <SelectItem value="yesterday">Yesterday</SelectItem>
            <SelectItem value="month">This month</SelectItem>
            <SelectItem value="one">One date</SelectItem>
            <SelectItem value="between">Between dates</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={search.lr === "pending" ? "lr" : search.kind}
          onValueChange={(kind) =>
            change(
              kind === "lr" ? { kind: "all", status: "active", lr: "pending" } : { kind, lr: "" },
            )
          }
        >
          <SelectTrigger aria-label="Filter entry type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All entry types</SelectItem>
            <SelectItem value="lr">Sales without LR no.</SelectItem>
            {entryKinds
              .filter((k) => k !== "sale_charges")
              .map((k) => (
                <SelectItem key={k} value={k}>
                  {entryKindLabels[k]}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <Select
          value={search.status}
          onValueChange={(status) =>
            change(status === "archived" ? { status, lr: "" } : { status })
          }
        >
          <SelectTrigger aria-label="Entry status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Active entries</SelectItem>
            <SelectItem value="archived">Deleted entries</SelectItem>
          </SelectContent>
        </Select>
        <Select value={search.sort} onValueChange={(sort) => change({ sort })}>
          <SelectTrigger aria-label="Sort entries">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Newest first</SelectItem>
            <SelectItem value="oldest">Oldest first</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {preset === "one" && (
        <div className="max-w-52">
          <Label htmlFor="entries-date">Date</Label>
          <Input
            id="entries-date"
            type="date"
            max={today}
            value={search.from}
            onChange={(e) => change({ from: e.target.value, to: e.target.value })}
            className="mt-1"
          />
        </div>
      )}
      {preset === "between" && (
        <div className="grid max-w-md grid-cols-2 gap-3">
          <div>
            <Label htmlFor="entries-from">From</Label>
            <Input
              id="entries-from"
              type="date"
              max={search.to || today}
              value={search.from}
              onChange={(e) => change({ from: e.target.value })}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="entries-to">To</Label>
            <Input
              id="entries-to"
              type="date"
              min={search.from || undefined}
              max={today}
              value={search.to}
              onChange={(e) => change({ to: e.target.value })}
              className="mt-1"
            />
          </div>
        </div>
      )}
      {filtered && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setChosen(null);
            change({ q: "", item: "", from: "", to: "", kind: "all", lr: "" });
          }}
        >
          <X className="size-3" /> Clear search
        </Button>
      )}
    </div>
  );
}
