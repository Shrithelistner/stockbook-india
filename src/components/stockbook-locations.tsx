import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowDownWideNarrow,
  ArrowUp,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  MapPinned,
  Pencil,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { useDebouncedSearchText } from "@/hooks/use-debounced-search";
import { formatIndianNumber } from "@/lib/stockbook";
import type { WorkspaceSearch } from "@/lib/stockbook-search";
import type { Json } from "@/integrations/supabase/types";

const PAGE_SIZE = 30;
type LocationKind = "cities" | "states";
type StateRow = {
  id: string;
  name: string;
  is_system: boolean;
  created_at: string;
  deleted_at: string | null;
};
type CityRow = {
  id: string;
  name: string;
  state_id: string;
  created_at: string;
  deleted_at: string | null;
};
type LocationSavedView = {
  id: string;
  name: string;
  filters: Json;
  sort_by: string;
  sort_direction: string;
};
type LocationProps = {
  search: WorkspaceSearch;
  onSearchChange: (next: Partial<WorkspaceSearch>) => void;
};

export function LocationsWorkspace({ search, onSearchChange }: LocationProps) {
  const [searchText, setSearchText] = useDebouncedSearchText(search.q, (q) =>
    onSearchChange({ q, page: 1 }),
  );
  const kind: LocationKind = search.view === "states" ? "states" : "cities";
  const queryClient = useQueryClient();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editRow, setEditRow] = useState<CityRow | StateRow | null>(null);
  const [name, setName] = useState("");
  const [stateId, setStateId] = useState("");
  const [saveOpen, setSaveOpen] = useState(false);
  const [savedName, setSavedName] = useState("");

  const states = useQuery({
    queryKey: [
      "stockbook",
      "states",
      search.q,
      search.status,
      search.sort,
      search.direction,
      search.page,
    ],
    queryFn: async () => {
      let request = supabase
        .from("states")
        .select("id,name,is_system,created_at,deleted_at", { count: "exact" });
      request =
        search.status === "archived"
          ? request.not("deleted_at", "is", null)
          : request.is("deleted_at", null);
      const term = search.q.trim().replace(/[%_,()]/g, "");
      if (term) request = request.ilike("name", `%${term}%`);
      if (search.status === "custom") request = request.eq("is_system", false);
      if (search.status === "system") request = request.eq("is_system", true);
      const ascending = search.direction !== "desc";
      request = request
        .order(search.sort === "created_at" ? "created_at" : "name", { ascending })
        .order("id", { ascending: true });
      const page = Math.max(1, Math.min(999, search.page));
      const { data, error, count } = await request.range(
        (page - 1) * PAGE_SIZE,
        page * PAGE_SIZE - 1,
      );
      if (error) throw error;
      return { rows: (data ?? []) as StateRow[], count: count ?? 0 };
    },
  });

  const cities = useQuery({
    queryKey: [
      "stockbook",
      "cities",
      search.q,
      search.status,
      search.category,
      search.sort,
      search.direction,
      search.page,
    ],
    enabled: kind === "cities",
    queryFn: async () => {
      let request = supabase
        .from("cities")
        .select("id,name,state_id,created_at,deleted_at", { count: "exact" });
      request =
        search.status === "archived"
          ? request.not("deleted_at", "is", null)
          : request.is("deleted_at", null);
      const term = search.q.trim().replace(/[%_,()]/g, "");
      if (term) request = request.ilike("name", `%${term}%`);
      if (search.category !== "all") request = request.eq("state_id", search.category);
      const ascending = search.direction !== "desc";
      request = request
        .order(search.sort === "created_at" ? "created_at" : "name", { ascending })
        .order("id", { ascending: true });
      const page = Math.max(1, Math.min(999, search.page));
      const { data, error, count } = await request.range(
        (page - 1) * PAGE_SIZE,
        page * PAGE_SIZE - 1,
      );
      if (error) throw error;
      return { rows: (data ?? []) as CityRow[], count: count ?? 0 };
    },
  });

  const allStates = useQuery({
    queryKey: ["stockbook", "states", "location-options"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("states")
        .select("id,name,is_system")
        .is("deleted_at", null)
        .order("name")
        .limit(500);
      if (error) throw error;
      return (data ?? []) as { id: string; name: string; is_system: boolean }[];
    },
  });

  const cityCount = useQuery({
    queryKey: ["stockbook", "cities", "all-count"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("cities")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null);
      if (error) throw error;
      return count ?? 0;
    },
  });

  const savedViews = useQuery({
    queryKey: ["stockbook", "saved-views", kind],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("saved_views")
        .select("id,name,filters,sort_by,sort_direction")
        .eq("entity_type", kind)
        .is("deleted_at", null)
        .order("name")
        .limit(100);
      if (error) throw error;
      return (data ?? []) as LocationSavedView[];
    },
  });

  const archive = useMutation({
    mutationFn: async (record: CityRow | StateRow) => {
      const table = kind === "cities" ? "cities" : "states";
      const { error } = await supabase
        .from(table)
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", record.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success(
        `${kind === "cities" ? "City" : "State"} archived. It has not been permanently deleted.`,
      );
      setDrawerOpen(false);
      setEditRow(null);
      await queryClient.invalidateQueries({ queryKey: ["stockbook", kind] });
      await queryClient.invalidateQueries({ queryKey: ["stockbook", "locations"] });
    },
    onError: () => toast.error("We couldn't archive this location. Please try again."),
  });

  const restore = useMutation({
    mutationFn: async (record: CityRow | StateRow) => {
      const table = kind === "cities" ? "cities" : "states";
      const { error } = await supabase
        .from(table)
        .update({ deleted_at: null, deleted_by: null })
        .eq("id", record.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Location restored to your dropdowns.");
      setDrawerOpen(false);
      setEditRow(null);
      await queryClient.invalidateQueries({ queryKey: ["stockbook", kind] });
      await queryClient.invalidateQueries({ queryKey: ["stockbook", "locations"] });
    },
    onError: () => toast.error("We couldn't restore this location. Please try again."),
  });

  const rows = kind === "cities" ? cities.data?.rows : states.data?.rows;
  const total = kind === "cities" ? (cities.data?.count ?? 0) : (states.data?.count ?? 0);
  const loading = kind === "cities" ? cities.isLoading : states.isLoading;
  const error = kind === "cities" ? cities.isError : states.isError;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const stateNames = new Map((allStates.data ?? []).map((state) => [state.id, state.name]));
  const customStateCount = (allStates.data ?? []).filter((state) => !state.is_system).length;

  function beginCreate() {
    setEditRow(null);
    setName("");
    setStateId(kind === "cities" ? (allStates.data?.[0]?.id ?? "") : "");
    setDrawerOpen(true);
  }

  function beginEdit(record: CityRow | StateRow) {
    setEditRow(record);
    setName(record.name);
    setStateId("state_id" in record ? record.state_id : "");
    setDrawerOpen(true);
  }

  async function submitLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    if (editRow) {
      let saveError: Error | null = null;
      if (kind === "cities") {
        const result = await supabase
          .from("cities")
          .update({ name: cleanName, state_id: stateId })
          .eq("id", editRow.id);
        saveError = result.error;
      } else {
        const result = await supabase
          .from("states")
          .update({ name: cleanName })
          .eq("id", editRow.id);
        saveError = result.error;
      }
      if (saveError) {
        toast.error(
          "That location couldn't be updated. Check that the name is not already in use.",
        );
        return;
      }
      toast.success("Location updated.");
    } else if (kind === "cities") {
      const { error: saveError } = await supabase
        .from("cities")
        .insert({ name: cleanName, state_id: stateId });
      if (saveError) {
        toast.error("That city couldn't be added. Check its name and state, then try again.");
        return;
      }
      toast.success(`${cleanName} added to your city dropdowns.`);
    } else {
      const { error: saveError } = await supabase
        .from("states")
        .insert({ name: cleanName, is_system: false });
      if (saveError) {
        toast.error("That state couldn't be added. It may already be on the managed list.");
        return;
      }
      toast.success(`${cleanName} added to your state dropdowns.`);
    }
    setDrawerOpen(false);
    setEditRow(null);
    await queryClient.invalidateQueries({ queryKey: ["stockbook", kind] });
    await queryClient.invalidateQueries({ queryKey: ["stockbook", "states"] });
    await queryClient.invalidateQueries({ queryKey: ["stockbook", "locations"] });
    await queryClient.invalidateQueries({ queryKey: ["stockbook", "activity"] });
  }

  async function saveView(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const sortBits = search.sort.includes(":")
      ? search.sort.split(":")
      : [search.sort, search.direction];
    const { error: saveError } = await supabase.from("saved_views").insert({
      entity_type: kind,
      name: savedName.trim(),
      filters: { q: search.q, status: search.status, category: search.category },
      sort_by: sortBits[0] ?? "name",
      sort_direction: sortBits[1] === "desc" ? "desc" : "asc",
    });
    if (saveError) {
      toast.error("This saved view couldn't be created. Please use a different name.");
      return;
    }
    toast.success("Your location view is saved.");
    setSavedName("");
    setSaveOpen(false);
    await queryClient.invalidateQueries({ queryKey: ["stockbook", "saved-views", kind] });
  }

  async function archiveView(view: LocationSavedView) {
    const { error: saveError } = await supabase
      .from("saved_views")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", view.id);
    if (saveError) toast.error("We couldn't remove that saved view.");
    else {
      toast.success("Saved view removed.");
      await queryClient.invalidateQueries({ queryKey: ["stockbook", "saved-views", kind] });
    }
  }

  function applyView(view: LocationSavedView) {
    const filters =
      typeof view.filters === "object" && view.filters !== null && !Array.isArray(view.filters)
        ? view.filters
        : {};
    onSearchChange({
      view: kind,
      q: typeof filters["q"] === "string" ? filters["q"] : "",
      status: typeof filters["status"] === "string" ? filters["status"] : "all",
      category: typeof filters["category"] === "string" ? filters["category"] : "all",
      sort: view.sort_by,
      direction: view.sort_direction,
      page: 1,
    });
  }

  const statusOptions: Array<[string, string]> =
    kind === "cities"
      ? [
          ["all", "All cities"],
          ["archived", "Archived"],
        ]
      : [
          ["all", "All states"],
          ["archived", "Archived"],
          ["system", "Indian states & UTs"],
          ["custom", "Your additions"],
        ];
  const formTitle = editRow
    ? `Edit ${kind === "cities" ? "city" : "state"}`
    : kind === "cities"
      ? "Add a city"
      : "Add a state";
  const editIsSystem = kind === "states" && (editRow as StateRow | null)?.is_system === true;

  return (
    <div className="mx-auto max-w-[1260px]">
      <div className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:flex sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-2 text-[10px] font-bold tracking-[0.18em] text-primary">
            YOUR LISTS, YOUR WAY
          </p>
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <MapPinned className="size-[21px]" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate font-display text-[27px] font-extrabold tracking-[-0.06em] sm:text-[32px]">
                Managed locations
              </h1>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                Accurate city and state dropdowns, all in one place.
              </p>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="hidden h-10 sm:inline-flex"
            onClick={() =>
              onSearchChange({ view: "states", status: "all", category: "all", page: 1 })
            }
          >
            <Building2 className="size-3.5" /> State list
          </Button>
          <Button size="sm" className="h-10" onClick={beginCreate}>
            <Plus className="size-3.5" />
            <span className="hidden sm:inline">Add {kind === "cities" ? "city" : "state"}</span>
            <span className="sm:hidden">Add</span>
          </Button>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <LocationStat
          label="MANAGED CITIES"
          value={cityCount.isLoading ? "—" : formatIndianNumber(cityCount.data ?? 0)}
          icon={<MapPinned className="size-4" />}
        />
        <LocationStat
          label="INDIAN STATES & UTs"
          value="36"
          icon={<Building2 className="size-4" />}
        />
        <LocationStat
          label="YOUR STATE ADDITIONS"
          value={formatIndianNumber(customStateCount)}
          icon={<Sparkles className="size-4" />}
        />
      </div>

      <section className="stockbook-surface overflow-hidden rounded-2xl border border-border bg-card">
        <div className="border-b border-border/75 p-4 sm:p-5">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="inline-flex w-fit items-center gap-1 rounded-xl bg-secondary/75 p-1">
              <button
                type="button"
                aria-pressed={kind === "cities"}
                onClick={() =>
                  onSearchChange({ view: "cities", q: "", status: "all", category: "all", page: 1 })
                }
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${kind === "cities" ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                Cities
              </button>
              <button
                type="button"
                aria-pressed={kind === "states"}
                onClick={() =>
                  onSearchChange({ view: "states", q: "", status: "all", category: "all", page: 1 })
                }
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${kind === "states" ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                States
              </button>
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 px-2.5 text-[10px]">
                    <ArrowDownWideNarrow className="size-3.5" />
                    <span className="hidden sm:inline">Saved views</span>
                    <ChevronDown className="size-3" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[230px]">
                  <div className="px-2 py-1.5 text-[10px] font-bold tracking-wider text-muted-foreground">
                    YOUR {kind.toUpperCase()} VIEWS
                  </div>
                  {(savedViews.data ?? []).length ? (
                    savedViews.data?.map((view) => (
                      <div key={view.id} className="flex items-center gap-1">
                        <DropdownMenuItem
                          className="min-w-0 flex-1"
                          onSelect={() => applyView(view)}
                        >
                          {view.name}
                        </DropdownMenuItem>
                        <button
                          type="button"
                          aria-label={`Remove ${view.name}`}
                          className="mr-1 rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => void archiveView(view)}
                        >
                          <Archive className="size-3.5" />
                        </button>
                      </div>
                    ))
                  ) : (
                    <DropdownMenuItem disabled>No saved views yet</DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setSaveOpen(true)}>
                    <CirclePlus className="mr-1 size-4" /> Save current filters
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
                <DialogTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label="Save current view"
                    className="h-9 px-2.5 text-[10px]"
                  >
                    <Sparkles className="size-3.5" />
                    <span className="hidden sm:inline">Save view</span>
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <form onSubmit={(event) => void saveView(event)}>
                    <DialogHeader>
                      <DialogTitle>Save this location view</DialogTitle>
                      <DialogDescription>
                        Keep these search, filters and sorting ready for next time.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="mt-5 space-y-2">
                      <Label htmlFor="location-view-name">View name</Label>
                      <Input
                        id="location-view-name"
                        autoFocus
                        maxLength={80}
                        required
                        placeholder="e.g. Cities in Maharashtra"
                        value={savedName}
                        onChange={(event) => setSavedName(event.target.value)}
                      />
                    </div>
                    <DialogFooter className="mt-6">
                      <Button variant="outline" type="button" onClick={() => setSaveOpen(false)}>
                        Cancel
                      </Button>
                      <Button type="submit">Save view</Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            </div>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <label className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-10 pl-9 text-xs"
                aria-label={`Search ${kind}`}
                placeholder={`Search ${kind}…`}
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
              />
            </label>
            {kind === "cities" ? (
              <Select
                value={search.category}
                onValueChange={(value) => onSearchChange({ category: value, page: 1 })}
              >
                <SelectTrigger
                  aria-label="Filter by state"
                  className="h-10 text-[11px] sm:w-[185px]"
                >
                  <SelectValue placeholder="All states" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All states</SelectItem>
                  {(allStates.data ?? []).map((state) => (
                    <SelectItem key={state.id} value={state.id}>
                      {state.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span className="hidden sm:block" />
            )}
            <Select
              value={search.status}
              onValueChange={(value) => onSearchChange({ status: value, page: 1 })}
            >
              <SelectTrigger
                aria-label="Filter locations"
                className="h-10 text-[11px] sm:w-[175px]"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statusOptions.map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              className="col-span-1 h-9 sm:hidden"
              onClick={() =>
                onSearchChange({
                  sort: "name",
                  direction: search.direction === "asc" ? "desc" : "asc",
                  page: 1,
                })
              }
            >
              <ArrowDownWideNarrow className="size-3.5" /> Sort{" "}
              {search.direction === "asc" ? "A–Z" : "Z–A"}
            </Button>
            <Select
              value={search.sort.includes(":") ? search.sort : `${search.sort}:${search.direction}`}
              onValueChange={(value) => {
                const [sort, direction] = value.split(":");
                onSearchChange({ sort: sort ?? "name", direction: direction ?? "asc", page: 1 });
              }}
            >
              <SelectTrigger
                aria-label="Sort locations"
                className="hidden h-10 text-[11px] sm:flex sm:w-[170px]"
              >
                <ArrowDownWideNarrow className="mr-1.5 size-3.5" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="name:asc">Name · A to Z</SelectItem>
                <SelectItem value="name:desc">Name · Z to A</SelectItem>
                <SelectItem value="created_at:desc">Recently added</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-12 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : error ? (
          <Alert className="m-5">
            <AlertDescription>
              We couldn't load the managed locations. Refresh to try again.
            </AlertDescription>
          </Alert>
        ) : rows?.length ? (
          <>
            <Table>
              <TableHeader>
                <TableRow className="bg-secondary/30 hover:bg-secondary/30">
                  <TableHead className="pl-5 text-[9px] font-bold tracking-[0.13em] sm:pl-6">
                    {kind === "cities" ? "CITY" : "STATE / UNION TERRITORY"}
                  </TableHead>
                  {kind === "cities" ? (
                    <TableHead className="text-[9px] font-bold tracking-[0.13em]">STATE</TableHead>
                  ) : (
                    <TableHead className="text-[9px] font-bold tracking-[0.13em]">LIST</TableHead>
                  )}
                  <TableHead className="text-[9px] font-bold tracking-[0.13em]">USAGE</TableHead>
                  <TableHead className="pr-5 text-right text-[9px] font-bold tracking-[0.13em] sm:pr-6">
                    ADDED
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((record) => {
                  const isSystem = "is_system" in record && record.is_system;
                  const stateName =
                    "state_id" in record ? stateNames.get(record.state_id) : undefined;
                  return (
                    <TableRow
                      key={record.id}
                      className="group cursor-pointer"
                      onClick={() => beginEdit(record)}
                    >
                      <TableCell className="pl-5 font-semibold sm:pl-6">
                        <span className="flex items-center gap-2.5 text-xs">
                          <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            {kind === "cities" ? (
                              <MapPinned className="size-4" />
                            ) : (
                              <Building2 className="size-4" />
                            )}
                          </span>
                          {record.name}
                          {isSystem && <BadgeMini>Default list</BadgeMini>}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {kind === "cities"
                          ? (stateName ?? "—")
                          : isSystem
                            ? "Indian states & UTs"
                            : "Your addition"}
                      </TableCell>
                      <TableCell className="text-xs">
                        {record.deleted_at ? (
                          <span className="text-muted-foreground">Archived</span>
                        ) : (
                          <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[9px] font-semibold text-primary">
                            Available in forms
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="pr-5 text-right text-[10px] text-muted-foreground sm:pr-6">
                        {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(
                          new Date(record.created_at),
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <div className="flex items-center justify-between border-t border-border/70 px-4 py-3 sm:px-6">
              <p className="text-[10px] text-muted-foreground">
                Showing {formatIndianNumber((search.page - 1) * PAGE_SIZE + 1)}–
                {formatIndianNumber(Math.min(search.page * PAGE_SIZE, total))} of{" "}
                {formatIndianNumber(total)}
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
                  disabled={search.page >= pageCount}
                  onClick={() => onSearchChange({ page: Math.min(pageCount, search.page + 1) })}
                >
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex min-h-[280px] flex-col items-center justify-center text-center">
            <span className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              {kind === "cities" ? (
                <MapPinned className="size-5" />
              ) : (
                <Building2 className="size-5" />
              )}
            </span>
            <p className="font-display text-sm font-bold">
              {kind === "cities"
                ? "Your city list is ready to grow."
                : "Your state list is ready to grow."}
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
              {kind === "cities"
                ? "Add the cities you trade in. They’ll appear in every customer and supplier form."
                : "Indian states and union territories are already included. Add a private state option if your business needs one."}
            </p>
            <Button size="sm" className="mt-4" onClick={beginCreate}>
              <Plus className="size-3.5" /> Add {kind === "cities" ? "city" : "state"}
            </Button>
          </div>
        )}
      </section>
      <div className="mt-3 flex items-center justify-center gap-2 text-[10px] text-muted-foreground">
        <span className="size-1.5 rounded-full bg-primary" /> Customer and supplier forms use
        dropdowns only — never free text.
      </div>

      <Sheet
        open={drawerOpen}
        onOpenChange={(open) => {
          setDrawerOpen(open);
          if (!open) setEditRow(null);
        }}
      >
        <SheetContent side="right" className="flex w-full max-w-[500px] flex-col p-0">
          <SheetHeader className="border-b border-border/70 px-5 pb-4 pt-6 sm:px-7">
            <p className="text-[10px] font-bold tracking-[0.16em] text-primary">
              {editRow ? "MANAGED LIST" : "ADD TO YOUR LISTS"}
            </p>
            <SheetTitle className="font-display text-xl font-extrabold tracking-[-0.05em]">
              {editIsSystem ? (editRow as StateRow).name : formTitle}
            </SheetTitle>
            <SheetDescription className="text-xs leading-relaxed">
              {editIsSystem
                ? "Indian states and union territories are provided as shared defaults."
                : kind === "cities"
                  ? "This city becomes a dropdown option for your customers and suppliers."
                  : "This is a private state option for your business."}
            </SheetDescription>
          </SheetHeader>
          {editIsSystem ? (
            <div className="p-6">
              <Alert>
                <AlertDescription>
                  The default Indian state list is shared and read-only. Add a separate private
                  option if you need one.
                </AlertDescription>
              </Alert>
            </div>
          ) : (
            <form
              onSubmit={(event) => void submitLocation(event)}
              className="flex-1 space-y-5 px-5 py-5 sm:px-7"
            >
              <div className="space-y-2">
                <Label htmlFor="managed-location-name">
                  {kind === "cities" ? "City name" : "State name"}
                </Label>
                <Input
                  id="managed-location-name"
                  autoFocus
                  maxLength={100}
                  required
                  placeholder={
                    kind === "cities" ? "Enter a city name" : "Enter a state or territory name"
                  }
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              {kind === "cities" && (
                <div className="space-y-2">
                  <Label htmlFor="managed-location-state">State</Label>
                  <Select value={stateId} onValueChange={setStateId} required>
                    <SelectTrigger id="managed-location-state">
                      <SelectValue placeholder="Select a state" />
                    </SelectTrigger>
                    <SelectContent>
                      {(allStates.data ?? []).map((state) => (
                        <SelectItem key={state.id} value={state.id}>
                          {state.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="rounded-xl bg-secondary/60 p-3.5">
                <p className="text-xs font-semibold">A tidy, managed dropdown</p>
                <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
                  Your customers and suppliers can only choose locations you’ve added here.
                </p>
              </div>
              <div className="pt-1">
                <Button type="submit" className="w-full">
                  {editRow ? "Save changes" : `Add ${kind === "cities" ? "city" : "state"}`}
                  <ArrowUp className="size-3.5" />
                </Button>
              </div>
            </form>
          )}
          {editRow && !editIsSystem && (
            <SheetFooter className="border-t border-border/70 p-4 sm:px-7">
              {editRow.deleted_at ? (
                <Button
                  className="sm:mr-auto"
                  onClick={() => restore.mutate(editRow)}
                  disabled={restore.isPending}
                >
                  <ArrowUp className="size-3.5" /> Restore
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  className="sm:mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => archive.mutate(editRow)}
                  disabled={archive.isPending}
                >
                  <Archive className="size-3.5" /> Archive location
                </Button>
              )}
            </SheetFooter>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function LocationStat({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
        {icon}
      </span>
      <div>
        <p className="text-[9px] font-bold tracking-[0.12em] text-muted-foreground">{label}</p>
        <p className="font-display text-lg font-bold">{value}</p>
      </div>
    </div>
  );
}

function BadgeMini({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full bg-secondary px-2 py-0.5 text-[8px] font-medium text-muted-foreground">
      {children}
    </span>
  );
}
