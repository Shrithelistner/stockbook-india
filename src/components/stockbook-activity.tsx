import { useState } from "react";
import { SearchInput } from "@/components/search-input";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Clock3,
  History,
  Search,
  Sparkles,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { formatIndianNumber } from "@/lib/stockbook";
import { activityLabel } from "@/lib/stockbook-activity-label";
import { kindLabel } from "@/lib/stockbook-entry-data";
import type { WorkspaceSearch } from "@/lib/stockbook-search";
import { SavedViews } from "@/components/stockbook-workspace";
import type { SavedView } from "@/components/stockbook-workspace";

const PAGE_SIZE = 30;
type ActivityProps = {
  search: WorkspaceSearch;
  onSearchChange: (next: Partial<WorkspaceSearch>) => void;
};

function applyActivityView(view: SavedView, onSearchChange: ActivityProps["onSearchChange"]) {
  const filters =
    typeof view.filters === "object" && view.filters !== null && !Array.isArray(view.filters)
      ? view.filters
      : {};
  onSearchChange({
    q: typeof filters["q"] === "string" ? filters["q"] : "",
    status: typeof filters["status"] === "string" ? filters["status"] : "all",
    category: typeof filters["category"] === "string" ? filters["category"] : "all",
    sort: view.sort_by,
    direction: view.sort_direction,
    page: 1,
  });
}

export function ActivityWorkspace({ search, onSearchChange }: ActivityProps) {
  const [saveOpen, setSaveOpen] = useState(false);
  const savedViews = useQuery({
    queryKey: ["stockbook", "saved-views", "activity"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("saved_views")
        .select("id,name,filters,sort_by,sort_direction")
        .eq("entity_type", "activity")
        .is("deleted_at", null)
        .order("name")
        .limit(100);
      if (error) throw error;
      return (data ?? []) as SavedView[];
    },
  });
  const history = useQuery({
    queryKey: ["stockbook", "activity", search],
    queryFn: async () => {
      let request = supabase.from("activity_log").select("*", { count: "exact" });
      if (search.category !== "all") request = request.eq("entity_type", search.category);
      if (search.status !== "all") request = request.eq("action", search.status);
      if (search.q.trim())
        request = request.ilike("entity_type", `%${search.q.trim().replace(/[%_,()]/g, "")}%`);
      request = request
        .order("created_at", { ascending: search.direction === "asc" })
        .order("id", { ascending: true });
      const page = Math.max(1, Math.min(999, search.page));
      const { data, error, count } = await request.range(
        (page - 1) * PAGE_SIZE,
        page * PAGE_SIZE - 1,
      );
      if (error) throw error;
      return { rows: data ?? [], count: count ?? 0 };
    },
  });

  return (
    <div className="mx-auto max-w-[1260px]">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-[10px] font-bold tracking-[0.18em] text-primary">
            YOUR RECORD, KEPT CLEAR
          </p>
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <History className="size-[21px]" />
            </span>
            <div>
              <h1 className="font-display text-[28px] font-extrabold tracking-[-0.06em] sm:text-[32px]">
                Activity log
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground">
                A private history of every record you’ve added or changed.
              </p>
            </div>
          </div>
        </div>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Clock3 className="size-4" />
          </span>
          <div>
            <p className="text-[9px] font-bold tracking-wider text-muted-foreground">
              RECORDED CHANGES
            </p>
            <p className="font-display text-lg font-bold">
              {history.isLoading ? "—" : formatIndianNumber(history.data?.count ?? 0)}
            </p>
          </div>
        </div>
        <div className="col-span-1 flex items-center gap-3 rounded-xl border border-border bg-card p-3 sm:col-span-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
            <Sparkles className="size-4" />
          </span>
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            Your activity belongs to your workspace. Other StockBook accounts can’t see it.
          </p>
        </div>
      </div>

      <section className="stockbook-surface overflow-hidden rounded-2xl border border-border bg-card">
        <div className="grid gap-3 border-b border-border/75 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-5">
          <label className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <SearchInput
              className="h-10 pl-9 text-xs"
              placeholder="Search record type…"
              aria-label="Search activity by record type"
              value={search.q}
              onCommit={(q) => onSearchChange({ q: q, page: 1 })}
            />
          </label>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <Select
              value={search.category}
              onValueChange={(value) => onSearchChange({ category: value, page: 1 })}
            >
              <SelectTrigger
                aria-label="Filter by record type"
                className="h-9 text-[11px] sm:w-[155px]"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All record types</SelectItem>
                <SelectItem value="trading_entries">Entries</SelectItem>
                <SelectItem value="purchases">Purchases</SelectItem>
                <SelectItem value="items">Items</SelectItem>
                <SelectItem value="customers">Customers</SelectItem>
                <SelectItem value="suppliers">Suppliers</SelectItem>
                <SelectItem value="salesmen">Sales team</SelectItem>
                <SelectItem value="cities">Cities</SelectItem>
                <SelectItem value="states">States</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={search.status}
              onValueChange={(value) => onSearchChange({ status: value, page: 1 })}
            >
              <SelectTrigger aria-label="Filter by change" className="h-9 text-[11px] sm:w-[145px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All changes</SelectItem>
                <SelectItem value="create">Records added</SelectItem>
                <SelectItem value="update">Records updated</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              className="col-span-2 h-9 sm:col-span-1"
              onClick={() =>
                onSearchChange({ direction: search.direction === "asc" ? "desc" : "asc", page: 1 })
              }
            >
              {search.direction === "asc" ? (
                <ChevronLeft className="size-3.5" />
              ) : (
                <ChevronRight className="size-3.5" />
              )}
              <span className="text-[10px]">
                {search.direction === "asc" ? "Oldest first" : "Newest first"}
              </span>
            </Button>
            <div className="col-span-2 flex justify-end sm:col-span-1">
              <SavedViews
                entity="activity"
                savedViews={savedViews.data ?? []}
                loading={savedViews.isLoading}
                search={search}
                onApply={(view) => applyActivityView(view, onSearchChange)}
                onSaved={() => void savedViews.refetch()}
                open={saveOpen}
                onOpenChange={setSaveOpen}
              />
            </div>
          </div>
        </div>
        {history.isLoading ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-14 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : history.isError ? (
          <Alert className="m-5">
            <AlertDescription>
              Your activity history couldn't load just now. Refresh to try again.
            </AlertDescription>
          </Alert>
        ) : history.data?.rows.length ? (
          <div className="divide-y divide-border/70">
            {history.data.rows.map((entry) => (
              <ActivityRow key={entry.id} entry={entry} />
            ))}
          </div>
        ) : (
          <div className="flex min-h-[300px] flex-col items-center justify-center px-6 text-center">
            <span className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
              <History className="size-5" />
            </span>
            <p className="font-display text-base font-bold">A clean slate.</p>
            <p className="mt-2 max-w-xs text-xs leading-relaxed text-muted-foreground">
              When a record is added or updated, you’ll find a clear entry here.
            </p>
          </div>
        )}
        {history.data?.count ? (
          <div className="flex items-center justify-between border-t border-border/70 px-4 py-3 sm:px-6">
            <p className="text-[10px] text-muted-foreground">
              Showing {formatIndianNumber((search.page - 1) * PAGE_SIZE + 1)}–
              {formatIndianNumber(Math.min(search.page * PAGE_SIZE, history.data.count))} of{" "}
              {formatIndianNumber(history.data.count)}
            </p>
            <div className="flex gap-1.5">
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Previous page"
                disabled={search.page <= 1}
                onClick={() => onSearchChange({ page: Math.max(1, search.page - 1) })}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Next page"
                disabled={search.page >= Math.ceil(history.data.count / PAGE_SIZE)}
                onClick={() =>
                  onSearchChange({
                    page: Math.min(Math.ceil(history.data.count / PAGE_SIZE), search.page + 1),
                  })
                }
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        ) : null}
      </section>
      <p className="mt-3 text-center text-[10px] text-muted-foreground">
        This history is private to your business account.
      </p>
    </div>
  );
}

function ActivityRow({
  entry,
}: {
  entry: {
    id: string;
    entity_type: string;
    action: string;
    actor_id: string;
    old_values: unknown;
    new_values: unknown;
    created_at: string;
  };
}) {
  const values =
    entry.new_values !== null &&
    typeof entry.new_values === "object" &&
    !Array.isArray(entry.new_values)
      ? (entry.new_values as Record<string, unknown>)
      : {};
  // Entries have a type instead of a name; purchases have a supplier or item name.
  const named = [values["name"], values["supplier_name"], values["item_name"]].find(
    (v) => typeof v === "string",
  );
  const name =
    typeof named === "string"
      ? named
      : entry.entity_type === "trading_entries" && typeof values["kind"] === "string"
        ? kindLabel(values["kind"])
        : "";
  const entityTitle = activityLabel(entry.entity_type);
  const created = entry.action === "create";
  const deleted = values["deleted_forever"] === true;
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 sm:px-6">
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${created ? "bg-primary/10 text-primary" : "bg-gold-soft text-gold-deep"}`}
      >
        {created ? <CirclePlusIcon /> : <ArrowUp className="size-4" />}
      </span>
      <div className="min-w-0">
        <p className="truncate text-xs">
          <span className="font-semibold">
            {created ? "Added" : deleted ? "Deleted" : "Updated"}
          </span>{" "}
          <span className="text-muted-foreground">{entityTitle}</span>{" "}
          <span className="font-medium">{name}</span>
        </p>
        <p className="mt-1 truncate text-[10px] text-muted-foreground">
          {created
            ? "New record added to your workspace"
            : deleted
              ? "Removed for good"
              : "Record details changed"}
        </p>
      </div>
      <time className="shrink-0 text-right text-[9px] leading-relaxed text-muted-foreground sm:text-[10px]">
        {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(
          new Date(entry.created_at),
        )}
      </time>
    </div>
  );
}

function CirclePlusIcon() {
  return (
    <span className="flex size-4 items-center justify-center rounded-full border border-current text-[11px] font-bold">
      +
    </span>
  );
}
