import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { SearchInput } from "@/components/search-input";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Archive,
  ArrowDown,
  ArrowDownWideNarrow,
  ArrowUp,
  ArrowUpDown,
  BadgeCheck,
  Boxes,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  Clock3,
  Eye,
  Filter,
  MapPin,
  PackageOpen,
  Pencil,
  Phone,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Store,
  Tag,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { gstSlabs } from "@/lib/stockbook-entries";
import { saveProblem } from "@/lib/stockbook-save-problem";
import { contactText } from "@/lib/stockbook-contacts";
import { useOwnerUnlocked } from "@/hooks/use-owner-unlocked";
import { useSalesAssistSettings } from "@/hooks/use-sales-assist-settings";
import { ContactLockButton } from "@/components/stockbook-contact-lock";
import { supabase } from "@/integrations/supabase/client";
import { updatePreferences } from "@/lib/stockbook-preferences";
import {
  alertText,
  asSalesAssistSettings,
  ownAlertDays,
  withAlertDays,
  type SalesAssistSettings,
} from "@/lib/stockbook-sales-assist";
import {
  calculateStockValue,
  formatIndianNumber,
  formatRupees,
  formatUnit,
  type StockbookEntity,
  ENTITY_LABELS,
} from "@/lib/stockbook";
import { ItemColourEditor, ItemColourStock } from "@/components/stockbook-colours";
import { DeleteItem } from "@/components/stockbook-delete-item";
import { ItemOptionField } from "@/components/stockbook-item-options";
import {
  coloursToSave,
  loadItemColours,
  sumDrafts,
  type ColourDraft,
} from "@/lib/stockbook-colours";
import { fetchAllRows } from "@/lib/stockbook-fetch-all";
import { loadItemOptions } from "@/lib/stockbook-item-options";
import { defaultWorkspaceSearch, type WorkspaceSearch } from "@/lib/stockbook-search";
import type { Json } from "@/integrations/supabase/types";

type EntityRecord = Record<string, unknown> & {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};
type FormValues = Record<string, string | boolean>;
type LocationOptions = {
  states: { id: string; name: string }[];
  cities: { id: string; name: string; state_id: string }[];
  salesmen: { id: string; name: string }[];
};
export type SavedView = {
  id: string;
  name: string;
  filters: Json;
  sort_by: string;
  sort_direction: string;
};
type Props = {
  entity: StockbookEntity;
  search: WorkspaceSearch;
  onSearchChange: (next: Partial<WorkspaceSearch>) => void;
  onOpenDetail: (recordId: string) => void;
};

const database = supabase as unknown as SupabaseClient;
const PAGE_SIZE = 25;

const titleIcons: Record<StockbookEntity, ReactNode> = {
  items: <Boxes className="size-[21px]" />,
  customers: <UsersRound className="size-[21px]" />,
  suppliers: <Store className="size-[21px]" />,
  salesmen: <BadgeCheck className="size-[21px]" />,
};

const fieldLabels: Record<string, string> = {
  name: "Name",
  phone: "Phone number",
  category: "Category",
  unit: "Selling unit",
  selling_price: "Reference price (optional)",
  opening_cost: "Opening cost per unit",
  opening_stock: "Opening stock",
  low_stock_alert: "Low-stock alert",
  hsn_code: "HSN code (optional)",
  gst_rate: "GST rate",
  state_id: "State",
  city_id: "City",
  gstin: "GSTIN (optional)",
  credit_days: "Credit days",
  credit_limit: "Credit limit (₹, 0 = no limit)",
  reminder_days: "Remind me if no order for (days)",
  default_salesman: "Default salesman",
  notes: "Notes",
};

function makeSearchTerm(value: string) {
  return value.trim().replace(/[%_,()]/g, "");
}

function asNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function optionalNumber(value: unknown): number | null {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === ""))
    return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function formatOptionalRupees(value: unknown): string {
  return value === null || value === undefined || value === ""
    ? "Not set"
    : formatRupees(asNumber(value));
}

function defaultsFor(entity: StockbookEntity, record?: EntityRecord | null): FormValues {
  const shared: FormValues = { name: record?.name ?? "", phone: asText(record?.["phone"]) };
  if (entity === "items")
    return {
      ...shared,
      category: asText(record?.["category"]),
      unit: asText(record?.["unit"]) || "piece",
      selling_price: String(record?.["selling_price"] ?? ""),
      opening_cost: String(record?.["opening_cost"] ?? ""),
      opening_stock: String(record?.["opening_stock"] ?? ""),
      low_stock_alert: String(record?.["low_stock_alert"] ?? ""),
      is_active: record?.["is_active"] !== false,
    };
  if (entity === "customers")
    return {
      ...shared,
      state_id: asText(record?.["state_id"]),
      city_id: asText(record?.["city_id"]),
      gstin: asText(record?.["gstin"]),
      credit_days: String(record?.["credit_days"] ?? "0"),
      credit_limit: String(record?.["credit_limit"] ?? "0"),
      default_salesman: asText(record?.["default_salesman"]),
      notes: asText(record?.["notes"]),
    };
  if (entity === "suppliers")
    return {
      ...shared,
      state_id: asText(record?.["state_id"]),
      city_id: asText(record?.["city_id"]),
      gstin: asText(record?.["gstin"]),
      notes: asText(record?.["notes"]),
    };
  return { ...shared, is_active: record?.["is_active"] !== false };
}

function payloadFor(entity: StockbookEntity, values: FormValues): Record<string, unknown> {
  const name = asText(values["name"]).trim();
  if (entity === "items")
    return {
      name,
      category: asText(values["category"]).trim(),
      unit: asText(values["unit"]),
      selling_price: optionalNumber(values["selling_price"]),
      opening_cost: asNumber(values["opening_cost"]),
      opening_stock: asNumber(values["opening_stock"]),
      low_stock_alert: asNumber(values["low_stock_alert"]),
      is_active: values["is_active"] === true,
      // Sent only once loaded, so saving before they load never wipes the saved HSN or GST rate.
      ...(values["hsn_code"] !== undefined ? { hsn_code: asText(values["hsn_code"]).trim() } : {}),
      ...(values["gst_rate"] !== undefined ? { gst_rate: asNumber(values["gst_rate"]) } : {}),
    };
  const common = { name, phone: asText(values["phone"]).trim() };
  if (entity === "customers")
    return {
      ...common,
      state_id: asText(values["state_id"]),
      city_id: asText(values["city_id"]),
      gstin: asText(values["gstin"]).trim() || null,
      credit_days: asNumber(values["credit_days"]),
      credit_limit: asNumber(values["credit_limit"]),
      default_salesman:
        asText(values["default_salesman"]) === "none"
          ? null
          : asText(values["default_salesman"]) || null,
      notes: asText(values["notes"]).trim(),
    };
  if (entity === "suppliers")
    return {
      ...common,
      state_id: asText(values["state_id"]),
      city_id: asText(values["city_id"]),
      gstin: asText(values["gstin"]).trim() || null,
      notes: asText(values["notes"]).trim(),
    };
  return { ...common, is_active: values["is_active"] === true };
}

function sortOptions(entity: StockbookEntity) {
  const common = [
    { value: "name:asc", label: "Name · A to Z" },
    { value: "name:desc", label: "Name · Z to A" },
    { value: "created_at:desc", label: "Recently added" },
    { value: "created_at:asc", label: "Oldest first" },
  ];
  if (entity === "items")
    return [
      { value: "selling_price:asc", label: "Reference price · low to high" },
      { value: "selling_price:desc", label: "Reference price · high to low" },
      { value: "opening_stock:asc", label: "Stock · low to high" },
      ...common,
    ];
  return common;
}

function titleCase(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function EntityWorkspace({ entity, search, onSearchChange, onOpenDetail }: Props) {
  const party = entity === "customers" || entity === "suppliers";
  const unlocked = useOwnerUnlocked();
  const showContacts = !party || unlocked;
  const queryClient = useQueryClient();
  const meta = ENTITY_LABELS[entity];
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selected, setSelected] = useState<EntityRecord | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<FormValues>(() => defaultsFor(entity));
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const reminders = useSalesAssistSettings(entity === "customers");

  // Kept with the Sales Assist settings, not on the customer, so both screens change one number.
  // The customer is already saved by now, so a problem here must not look like a failed save:
  // pressing Add again would make the customer twice.
  async function saveReminderDays(customerId: string, typed: string | boolean | undefined) {
    if (entity !== "customers" || typeof typed !== "string" || !reminders.userId) return;
    if (reminders.settings && typed.trim() === ownAlertDays(reminders.settings, customerId)) return;
    try {
      await updatePreferences(reminders.userId, (current) => ({
        ...current,
        sales_assist: withAlertDays(
          asSalesAssistSettings(current["sales_assist"]),
          customerId,
          typed,
        ),
      }));
    } catch {
      toast.error("The customer is saved, but the reminder days are not. Edit them to try again.");
    }
  }

  const list = useQuery({
    queryKey: ["stockbook", "records", entity, search],
    queryFn: async () => {
      const table = entity === "items" ? "items_catalogue" : entity;
      let request = database.from(table).select("*", { count: "exact" });
      if (search.status === "archived") request = request.not("deleted_at", "is", null);
      else request = request.is("deleted_at", null);
      const term = makeSearchTerm(search.q);
      if (term) request = request.ilike("name", `%${term}%`);
      if (search.status !== "archived" && entity === "items") {
        if (search.status === "active") request = request.eq("is_active", true);
        if (search.status === "inactive") request = request.eq("is_active", false);
        if (search.status === "low") request = request.eq("is_low_stock", true);
        if (search.category !== "all") request = request.eq("category", search.category);
      } else if (search.status !== "archived" && entity === "salesmen") {
        if (search.status === "active") request = request.eq("is_active", true);
        if (search.status === "inactive") request = request.eq("is_active", false);
      } else if (search.status !== "archived" && search.status === "with_gstin")
        request = request.not("gstin", "is", null);
      else if (search.status !== "archived" && search.status === "without_gstin")
        request = request.is("gstin", null);
      if (
        search.status !== "archived" &&
        (entity === "customers" || entity === "suppliers") &&
        search.category !== "all"
      )
        request = request.eq("state_id", search.category);

      const [sortColumn, sortDirection] = search.sort.includes(":")
        ? search.sort.split(":")
        : [search.sort, search.direction];
      const permittedSorts =
        entity === "items"
          ? ["name", "created_at", "selling_price", "opening_stock"]
          : ["name", "created_at"];
      const safeSort = permittedSorts.includes(sortColumn ?? "") ? (sortColumn ?? "name") : "name";
      const safeDirection = sortDirection === "desc" ? false : true;
      request = request
        .order(entity === "items" && safeSort === "opening_stock" ? "current_stock" : safeSort, {
          ascending: safeDirection,
        })
        .order("id", { ascending: true });
      const page = Math.max(1, Math.min(999, search.page));
      const { data, error, count } = await request.range(
        (page - 1) * PAGE_SIZE,
        page * PAGE_SIZE - 1,
      );
      if (error) throw error;
      return { rows: (data ?? []) as unknown as EntityRecord[], count: count ?? 0 };
    },
  });

  const locationOptions = useQuery({
    queryKey: ["stockbook", "locations", "form-options"],
    enabled: entity === "customers" || entity === "suppliers",
    queryFn: async (): Promise<LocationOptions> => {
      const [states, cities, salesmen] = await Promise.all([
        database.from("states").select("id,name").is("deleted_at", null).order("name").limit(250),
        fetchAllRows<LocationOptions["cities"][number]>((from, to) =>
          database
            .from("cities")
            .select("id,name,state_id")
            .is("deleted_at", null)
            .order("name")
            .order("id")
            .range(from, to),
        ),
        database
          .from("salesmen")
          .select("id,name")
          .is("deleted_at", null)
          .eq("is_active", true)
          .order("name")
          .limit(250),
      ]);
      const error = states.error ?? salesmen.error;
      if (error) throw error;
      return {
        states: states.data ?? [],
        cities,
        salesmen: salesmen.data ?? [],
      };
    },
  });

  const categories = useQuery({
    queryKey: ["stockbook", "item-categories"],
    enabled: entity === "items",
    queryFn: async () => {
      const data = await fetchAllRows<{ category: string }>((from, to) =>
        database
          .from("items")
          .select("category")
          .is("deleted_at", null)
          .order("id")
          .range(from, to),
      );
      return [
        ...new Set(
          data.map((row) => row.category).filter((value): value is string => Boolean(value.trim())),
        ),
      ].sort((a, b) => a.localeCompare(b));
    },
  });

  const savedViews = useQuery({
    queryKey: ["stockbook", "saved-views", entity],
    queryFn: async () => {
      const { data, error } = await database
        .from("saved_views")
        .select("id,name,filters,sort_by,sort_direction")
        .eq("entity_type", entity)
        .is("deleted_at", null)
        .order("name")
        .limit(100);
      if (error) throw error;
      return (data ?? []) as SavedView[];
    },
  });

  const lowStockCount = useQuery({
    queryKey: ["stockbook", "low-stock-count"],
    enabled: entity === "items",
    queryFn: async () => {
      const { count, error } = await database
        .from("items_catalogue")
        .select("id", { count: "exact", head: true })
        .eq("is_low_stock", true)
        .is("deleted_at", null);
      if (error) throw error;
      return count ?? 0;
    },
  });

  // Colours of the item being added or edited; null until loaded.
  const [colours, setColours] = useState<ColourDraft[] | null>(null);
  const itemOptions = useQuery({
    queryKey: ["stockbook", "item-options"],
    enabled: entity === "items",
    queryFn: loadItemOptions,
  });

  const saveRecord = useMutation({
    mutationFn: async ({ values, record }: { values: FormValues; record: EntityRecord | null }) => {
      const payload = payloadFor(entity, values);
      if (entity === "items") {
        const { opening_cost, ...item } = payload;
        const result = await database.rpc("stockbook_save_item", {
          p_id: record?.id ?? null,
          // Colours are sent only once loaded, so a failed load never wipes them.
          p_item: { ...item, ...(colours ? { colours: coloursToSave(colours) } : {}) } as Json,
          p_cost: asNumber(opening_cost),
        });
        if (result.error) throw result.error;
        return { id: result.data };
      }
      if (record) {
        const { data, error } = await database
          .from(entity)
          .update(payload)
          .eq("id", record.id)
          .select("id")
          .single();
        if (error) throw error;
        await saveReminderDays(record.id, values["reminder_days"]);
        return data;
      }
      const { data, error } = await database.from(entity).insert(payload).select("id").single();
      if (error) throw error;
      await saveReminderDays(data.id, values["reminder_days"]);
      return data;
    },
    onSuccess: async (_data, variables) => {
      toast.success(
        variables.record ? `${meta.singular} updated.` : `${meta.singular} added to your records.`,
      );
      // Everything that shows this record: pickers, balances, Overview, Analytics and so on.
      await queryClient.invalidateQueries({ queryKey: ["stockbook"] });
      if (variables.record) {
        const updatedRecord = {
          ...variables.record,
          ...payloadFor(entity, variables.values),
        } as EntityRecord;
        if (entity === "items") {
          const fresh = await database
            .from("items_catalogue")
            .select("*")
            .eq("id", variables.record.id)
            .single();
          if (!fresh.error && fresh.data) Object.assign(updatedRecord, fresh.data);
        }
        setSelected(updatedRecord);
        setEditing(false);
      } else setDrawerOpen(false);
    },
    onError: (error) => toast.error(saveProblem(error, entity, meta.singular.toLowerCase())),
  });

  const archiveRecord = useMutation({
    mutationFn: async (record: EntityRecord) => {
      const { error } = await database
        .from(entity)
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", record.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success(
        `${meta.singular} archived, not permanently deleted.` +
          (entity === "customers" || entity === "suppliers"
            ? " Any money still due is left out of your totals until you restore it."
            : entity === "items"
              ? " Any stock left is not counted in stock value until you restore it."
              : ""),
      );
      setDrawerOpen(false);
      setSelected(null);
      await queryClient.invalidateQueries({ queryKey: ["stockbook"] });
    },
    onError: () =>
      toast.error(`We couldn't archive this ${meta.singular.toLowerCase()}. Please try again.`),
  });

  const restoreRecord = useMutation({
    mutationFn: async (record: EntityRecord) => {
      const { error } = await database
        .from(entity)
        .update({ deleted_at: null, deleted_by: null })
        .eq("id", record.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success(`${meta.singular} restored to your active records.`);
      setDrawerOpen(false);
      setSelected(null);
      await queryClient.invalidateQueries({ queryKey: ["stockbook"] });
    },
    onError: (error) => toast.error(saveProblem(error, entity, meta.singular.toLowerCase())),
  });

  const pageCount = Math.max(1, Math.ceil((list.data?.count ?? 0) / PAGE_SIZE));
  const shownRange = list.data?.count
    ? `${formatIndianNumber((search.page - 1) * PAGE_SIZE + 1)}–${formatIndianNumber(Math.min(search.page * PAGE_SIZE, list.data.count))}`
    : "0";
  const locationData = locationOptions.data;
  const cityNames = useMemo(
    () => new Map((locationData?.cities ?? []).map((city) => [city.id, city.name])),
    [locationData?.cities],
  );
  const stateNames = useMemo(
    () => new Map((locationData?.states ?? []).map((state) => [state.id, state.name])),
    [locationData?.states],
  );
  const activeFilters =
    Number(Boolean(search.q)) + Number(search.status !== "all") + Number(search.category !== "all");

  function setField(key: string, value: string | boolean) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  // "piece" to start with, unless you deleted it from your units.
  const units = itemOptions.data?.unit;
  const firstUnit = !units || units.includes("piece") ? "piece" : (units[0] ?? "piece");

  async function loadColours(id: string) {
    setColours(null);
    if (entity !== "items") return;
    try {
      const saved = (await loadItemColours([id])).get(id) ?? [];
      setColours(
        saved.map((c) => ({
          id: c.id,
          name: c.name,
          stock: String(c.stock),
          saved: String(c.stock),
        })),
      );
    } catch {
      toast.error("This item's colours could not load. Your other changes can still be saved.");
    }
  }

  function startCreate() {
    setSelected(null);
    setEditing(true);
    setForm(
      entity === "items"
        ? { ...defaultsFor(entity), unit: firstUnit, hsn_code: "", gst_rate: "0" }
        : defaultsFor(entity),
    );
    setColours([]);
    setDrawerOpen(true);
  }

  // The item list doesn't carry HSN and GST rate, so read them from the item itself.
  async function loadItemTax(id: string) {
    if (entity !== "items") return;
    const r = await database.from("items").select("hsn_code,gst_rate").eq("id", id).maybeSingle();
    if (!r.error && r.data) {
      const tax = r.data;
      setForm((f) => ({ ...f, hsn_code: tax.hsn_code, gst_rate: String(tax.gst_rate) }));
    }
  }

  function openRecord(record: EntityRecord) {
    setSelected(record);
    setEditing(false);
    setForm(defaultsFor(entity, record));
    setDrawerOpen(true);
  }

  function startEdit() {
    if (!selected) return;
    setForm(defaultsFor(entity, selected));
    setEditing(true);
    void loadItemTax(selected.id);
    void loadColours(selected.id);
  }

  function submitRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      entity === "items" &&
      !selected &&
      sumDrafts(colours ?? []) > asNumber(form["opening_stock"])
    )
      return void toast.error("The colours add up to more than the opening stock.");
    saveRecord.mutate({ values: form, record: selected });
  }

  function applySavedView(view: SavedView) {
    const raw =
      typeof view.filters === "object" && view.filters !== null && !Array.isArray(view.filters)
        ? view.filters
        : {};
    const next: Partial<WorkspaceSearch> = {};
    if (typeof raw["q"] === "string") next.q = raw["q"];
    if (typeof raw["status"] === "string") next.status = raw["status"];
    if (typeof raw["category"] === "string") next.category = raw["category"];
    next.sort = view.sort_by;
    next.direction = view.sort_direction;
    next.page = 1;
    onSearchChange(next);
  }

  const statusOptions: Array<[string, string]> =
    entity === "items"
      ? [
          ["all", "All items"],
          ["active", "Active"],
          ["inactive", "Inactive"],
          ["low", "Low stock"],
          ["archived", "Archived records"],
        ]
      : entity === "salesmen"
        ? [
            ["all", "All team members"],
            ["active", "Active"],
            ["inactive", "Inactive"],
            ["archived", "Archived records"],
          ]
        : [
            ["all", `All ${meta.plural.toLowerCase()}`],
            ["with_gstin", "With GSTIN"],
            ["without_gstin", "Without GSTIN"],
            ["archived", "Archived records"],
          ];
  const detailTitle = selected?.name ?? meta.singular;

  return (
    <div className="mx-auto max-w-[1320px]">
      <div className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4 sm:flex sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-2 text-[10px] font-bold tracking-[0.18em] text-primary">
            {meta.eyebrow}
          </p>
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              {titleIcons[entity]}
            </span>
            <div className="min-w-0">
              <h1 className="truncate font-display text-[28px] font-extrabold tracking-[-0.06em] sm:text-[32px]">
                {meta.plural}
              </h1>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {entity === "items"
                  ? "Your catalogue, at a glance."
                  : entity === "customers"
                    ? "The people and businesses you trade with."
                    : entity === "suppliers"
                      ? "The trusted sources behind your catalogue."
                      : "The people who represent your business."}
              </p>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:ml-auto sm:flex-row">
          {party && <ContactLockButton compact className="h-10" />}
          <Button onClick={startCreate} className="h-10 shrink-0 rounded-lg px-3.5 sm:px-4">
            <Plus className="size-4" />
            <span className="hidden sm:inline">Add {meta.singular.toLowerCase()}</span>
            <span className="sm:hidden">Add</span>
          </Button>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat
          label={`${meta.singular.toUpperCase()} RECORDS`}
          value={list.isLoading ? "—" : formatIndianNumber(list.data?.count ?? 0)}
          icon={<UsersRound className="size-4" />}
        />
        {entity === "items" && (
          <MiniStat
            label="LOW-STOCK ITEMS"
            value={lowStockCount.isLoading ? "—" : formatIndianNumber(lowStockCount.data ?? 0)}
            icon={<PackageOpen className="size-4" />}
            warning
          />
        )}
        {(entity === "customers" || entity === "suppliers") && (
          <MiniStat
            label="MANAGED CITIES"
            value={formatIndianNumber(locationData?.cities.length ?? 0)}
            icon={<MapPin className="size-4" />}
          />
        )}
        {entity === "items" && (
          <MiniStat
            label="ON THIS PAGE"
            value={list.isLoading ? "—" : formatIndianNumber(list.data?.rows.length ?? 0)}
            icon={<Boxes className="size-4" />}
          />
        )}
        {entity === "salesmen" && (
          <MiniStat
            label="ACTIVE ON TEAM"
            value={
              list.isLoading
                ? "—"
                : formatIndianNumber(
                    list.data?.rows.filter((row) => row["is_active"] === true).length ?? 0,
                  )
            }
            icon={<BadgeCheck className="size-4" />}
          />
        )}
      </div>

      <section className="stockbook-surface overflow-hidden rounded-2xl border border-border bg-card">
        <div className="border-b border-border/75 p-4 sm:p-5">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 lg:flex lg:items-center lg:justify-between">
            <label className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <SearchInput
                className="h-10 w-full pl-9 text-xs sm:w-[min(100%,290px)]"
                placeholder={`Search ${meta.plural.toLowerCase()} by name…`}
                aria-label={`Search ${meta.plural.toLowerCase()} by name`}
                value={search.q}
                onCommit={(q) => onSearchChange({ q: q, page: 1 })}
              />
            </label>
            <div className="flex min-w-0 items-center justify-end gap-2">
              <SavedViews
                entity={entity}
                savedViews={savedViews.data ?? []}
                loading={savedViews.isLoading}
                search={search}
                onApply={applySavedView}
                onSaved={() =>
                  void queryClient.invalidateQueries({
                    queryKey: ["stockbook", "saved-views", entity],
                  })
                }
                open={saveViewOpen}
                onOpenChange={setSaveViewOpen}
              />
              <span className="hidden text-[10px] font-medium text-muted-foreground xl:inline">
                {activeFilters
                  ? `${activeFilters} filter${activeFilters > 1 ? "s" : ""} on`
                  : "All records"}
              </span>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <div className="flex items-center gap-1.5">
              <Filter className="hidden size-3.5 text-muted-foreground sm:block" />
              <Select
                value={search.status}
                onValueChange={(value) => onSearchChange({ status: value, page: 1 })}
              >
                <SelectTrigger
                  aria-label="Filter records"
                  className="h-9 min-w-0 text-[11px] sm:w-[168px]"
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
            </div>
            {entity === "items" && (
              <Select
                value={search.category}
                onValueChange={(value) => onSearchChange({ category: value, page: 1 })}
              >
                <SelectTrigger
                  aria-label="Filter by category"
                  className="h-9 min-w-0 text-[11px] sm:w-[164px]"
                >
                  <Tag className="mr-1.5 size-3.5 text-muted-foreground" />
                  <SelectValue placeholder="All categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  {(categories.data ?? []).map((category) => (
                    <SelectItem key={category} value={category}>
                      {category}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {(entity === "customers" || entity === "suppliers") && (
              <Select
                value={search.category}
                onValueChange={(value) => onSearchChange({ category: value, page: 1 })}
              >
                <SelectTrigger
                  aria-label="Filter by state"
                  className="h-9 min-w-0 text-[11px] sm:w-[164px]"
                >
                  <MapPin className="mr-1.5 size-3.5 text-muted-foreground" />
                  <SelectValue placeholder="All states" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All states</SelectItem>
                  {(locationData?.states ?? []).map((state) => (
                    <SelectItem key={state.id} value={state.id}>
                      {state.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <div className="col-span-2 flex min-w-0 items-center gap-1.5 sm:ml-auto sm:col-span-1">
              <SlidersHorizontal className="hidden size-3.5 shrink-0 text-muted-foreground sm:block" />
              <Select
                value={
                  search.sort.includes(":") ? search.sort : `${search.sort}:${search.direction}`
                }
                onValueChange={(value) => {
                  const [sort, direction] = value.split(":");
                  onSearchChange({ sort: sort ?? "name", direction: direction ?? "asc", page: 1 });
                }}
              >
                <SelectTrigger
                  aria-label="Sort records"
                  className="h-9 min-w-0 text-[11px] sm:w-[190px]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {sortOptions(entity).map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {activeFilters > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-9 text-[11px]"
                onClick={() =>
                  onSearchChange({
                    q: "",
                    status: "all",
                    category: "all",
                    sort: "name",
                    direction: "asc",
                    page: 1,
                  })
                }
              >
                Clear filters
              </Button>
            )}
          </div>
        </div>

        {list.isLoading ? (
          <div className="space-y-3 p-5">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-12 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : list.isError ? (
          <Alert className="m-5">
            <AlertDescription>
              We couldn't load this list. Your records are still safe; refresh to try again.
            </AlertDescription>
          </Alert>
        ) : list.data?.rows.length ? (
          <>
            <Table>
              <TableHeader>
                <TableRow className="bg-secondary/30 hover:bg-secondary/30">
                  <TableHead className="min-w-[220px] pl-5 text-[9px] font-bold tracking-[0.13em] sm:pl-6">
                    {entity === "items"
                      ? "ITEM"
                      : entity === "salesmen"
                        ? "TEAM MEMBER"
                        : "ACCOUNT"}
                  </TableHead>
                  {entity === "items" ? (
                    <>
                      <TableHead className="text-[9px] font-bold tracking-[0.13em]">
                        CATEGORY
                      </TableHead>
                      <TableHead className="text-[9px] font-bold tracking-[0.13em]">
                        REFERENCE PRICE
                      </TableHead>
                      <TableHead className="text-[9px] font-bold tracking-[0.13em]">
                        CURRENT STOCK
                      </TableHead>
                      <TableHead className="text-[9px] font-bold tracking-[0.13em]">
                        STOCK VALUE
                      </TableHead>
                      <TableHead className="text-[9px] font-bold tracking-[0.13em]">
                        STATUS
                      </TableHead>
                    </>
                  ) : (
                    <>
                      <TableHead className="text-[9px] font-bold tracking-[0.13em]">
                        {entity === "salesmen" ? "PHONE" : "LOCATION"}
                      </TableHead>
                      {entity !== "salesmen" && (
                        <TableHead className="text-[9px] font-bold tracking-[0.13em]">
                          {entity === "customers" ? "CREDIT" : "GSTIN"}
                        </TableHead>
                      )}
                      <TableHead className="text-[9px] font-bold tracking-[0.13em]">
                        STATUS
                      </TableHead>
                    </>
                  )}
                  <TableHead className="pr-5 text-right text-[9px] font-bold tracking-[0.13em] sm:pr-6">
                    ADDED
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.rows.map((record) => (
                  <TableRow
                    key={record.id}
                    className={`group cursor-pointer ${entity === "items" && record["is_low_stock"] === true ? "bg-gold-soft/40 hover:bg-gold-soft/60" : ""}`}
                    tabIndex={0}
                    aria-label={`Open ${record.name}`}
                    onClick={() => openRecord(record)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openRecord(record);
                      }
                    }}
                  >
                    <TableCell className="pl-5 sm:pl-6">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar className="size-9 shrink-0 rounded-xl">
                          <AvatarFallback className="rounded-xl bg-primary/10 text-[11px] font-bold text-primary">
                            {record.name.slice(0, 1).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold group-hover:text-primary">
                            {record.name}
                          </p>
                          <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                            {entity === "items"
                              ? `${formatIndianNumber(asNumber(record["current_stock"] ?? record["opening_stock"]))} ${formatUnit(asText(record["unit"]), asNumber(record["current_stock"] ?? record["opening_stock"]))}`
                              : entity === "salesmen"
                                ? "Sales team"
                                : contactText(record["phone"], showContacts, "No phone added")}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    {entity === "items" ? (
                      <>
                        <TableCell>
                          <span className="rounded-full bg-secondary px-2.5 py-1 text-[10px] font-medium">
                            {asText(record["category"]) || "Uncategorised"}
                          </span>
                        </TableCell>
                        <TableCell className="text-xs font-semibold">
                          {formatOptionalRupees(record["selling_price"])}
                          {record["selling_price"] !== null &&
                            record["selling_price"] !== undefined && (
                              <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                                / {formatUnit(asText(record["unit"]))}
                              </span>
                            )}
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-semibold">
                            {formatIndianNumber(
                              asNumber(record["current_stock"] ?? record["opening_stock"]),
                            )}{" "}
                            <span className="font-normal text-muted-foreground">
                              {formatUnit(
                                asText(record["unit"]),
                                asNumber(record["current_stock"] ?? record["opening_stock"]),
                              )}
                            </span>
                          </div>
                          {asNumber(record["low_stock_alert"]) > 0 && (
                            <p className="mt-0.5 text-[9px] text-muted-foreground">
                              Alert at {formatIndianNumber(asNumber(record["low_stock_alert"]))}
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="text-xs font-semibold">
                          {formatRupees(
                            calculateStockValue([
                              {
                                opening_stock: asNumber(record["opening_stock"]),
                                opening_cost: asNumber(record["opening_cost"]),
                                current_stock: asNumber(
                                  record["current_stock"] ?? record["opening_stock"],
                                ),
                                average_cost: asNumber(
                                  record["average_cost"] ?? record["opening_cost"],
                                ),
                              },
                            ]),
                          )}
                        </TableCell>
                        <TableCell>
                          {record["is_low_stock"] === true ? (
                            <Badge variant="destructive" className="rounded-full text-[9px]">
                              Low stock
                            </Badge>
                          ) : (
                            <Badge
                              variant={record["is_active"] ? "default" : "secondary"}
                              className="rounded-full text-[9px]"
                            >
                              {record["is_active"] ? "Active" : "Inactive"}
                            </Badge>
                          )}
                        </TableCell>
                      </>
                    ) : (
                      <>
                        <TableCell className="text-xs">
                          <span className="block max-w-[190px] truncate">
                            {entity === "salesmen"
                              ? asText(record["phone"]) || "No phone"
                              : `${cityNames.get(asText(record["city_id"])) ?? "—"}${stateNames.has(asText(record["state_id"])) ? `, ${stateNames.get(asText(record["state_id"]))}` : ""}`}
                          </span>
                        </TableCell>
                        {entity !== "salesmen" && (
                          <TableCell className="text-[11px]">
                            {entity === "customers"
                              ? `${asText(record["credit_days"])} days`
                              : contactText(record["gstin"], showContacts, "Not added")}
                          </TableCell>
                        )}
                        <TableCell>
                          <Badge
                            variant={record["is_active"] === false ? "secondary" : "default"}
                            className="rounded-full text-[9px]"
                          >
                            {record["is_active"] === false ? "Inactive" : "Active"}
                          </Badge>
                        </TableCell>
                      </>
                    )}
                    <TableCell className="pr-5 text-right text-[10px] text-muted-foreground sm:pr-6">
                      {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(
                        new Date(record.created_at),
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex items-center justify-between border-t border-border/70 px-4 py-3 sm:px-6">
              <p className="text-[10px] text-muted-foreground">
                Showing <span className="font-semibold text-foreground">{shownRange}</span> of{" "}
                <span className="font-semibold text-foreground">
                  {formatIndianNumber(list.data.count)}
                </span>
              </p>
              <div className="flex items-center gap-1.5">
                <span className="mr-2 hidden text-[10px] text-muted-foreground sm:inline">
                  Page {search.page} of {pageCount}
                </span>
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
          <div className="flex min-h-[310px] flex-col items-center justify-center px-6 py-10 text-center">
            <span className="mb-4 flex size-[52px] items-center justify-center rounded-[17px] bg-primary/10 text-primary">
              {search.q || activeFilters ? (
                <Search className="size-5" />
              ) : (
                <PackageOpen className="size-5" />
              )}
            </span>
            <h2 className="font-display text-base font-bold">
              {search.q || activeFilters
                ? "No records match those filters."
                : `Your ${meta.plural.toLowerCase()} start here.`}
            </h2>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-muted-foreground">
              {search.q || activeFilters
                ? "Try a different search or clear a filter to see more."
                : entity === "items"
                  ? "Build a catalogue that feels easy to scan, with the right unit, opening cost, and stock alert for every item."
                  : entity === "customers" || entity === "suppliers"
                    ? "Keep contacts and locations together. Cities and states are selected from your managed dropdown lists."
                    : "Add the people who help your business get where it needs to go."}
            </p>
            <Button
              variant={search.q || activeFilters ? "outline" : "default"}
              size="sm"
              className="mt-5"
              onClick={
                search.q || activeFilters
                  ? () => onSearchChange({ ...defaultWorkspaceSearch })
                  : startCreate
              }
            >
              {search.q || activeFilters ? (
                "Clear filters"
              ) : (
                <>
                  <Plus className="size-3.5" /> Add your first {meta.singular.toLowerCase()}
                </>
              )}
            </Button>
            {(entity === "customers" || entity === "suppliers") && !search.q && !activeFilters && (
              <p className="mt-3 text-[10px] text-muted-foreground">
                Need a city?{" "}
                <Link to="/locations" className="font-semibold text-primary hover:underline">
                  Add it to your managed locations
                </Link>
              </p>
            )}
          </div>
        )}
      </section>

      <div className="mt-3 flex items-center justify-center gap-1.5 text-[10px] text-muted-foreground">
        <Clock3 className="size-3" /> Edits are recorded. Archived records are kept for your
        history.
      </div>

      <Sheet
        open={drawerOpen}
        onOpenChange={(open) => {
          setDrawerOpen(open);
          if (!open) {
            setEditing(false);
            setSelected(null);
          }
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full max-w-[560px] flex-col overflow-y-auto p-0"
        >
          <SheetHeader className="border-b border-border/70 px-5 pb-4 pt-6 sm:px-7">
            <p className="text-[10px] font-bold tracking-[0.16em] text-primary">
              {editing ? (selected ? "EDIT RECORD" : "NEW RECORD") : "RECORD DETAILS"}
            </p>
            <SheetTitle className="truncate pr-8 font-display text-xl font-extrabold tracking-[-0.05em]">
              {editing
                ? selected
                  ? `Edit ${meta.singular.toLowerCase()}`
                  : `Add ${meta.singular.toLowerCase()}`
                : detailTitle}
            </SheetTitle>
            <SheetDescription className="text-xs leading-relaxed">
              {editing
                ? `Add the details you need. Fields marked optional can be left blank.`
                : `Added ${selected ? new Intl.DateTimeFormat("en-IN", { dateStyle: "long" }).format(new Date(selected.created_at)) : ""}`}
            </SheetDescription>
            {party && selected && <ContactLockButton className="self-center sm:self-start" />}
          </SheetHeader>
          {editing ? (
            <form
              onSubmit={submitRecord}
              className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-7"
            >
              {renderEntityForm(
                entity,
                form,
                setField,
                locationData,
                selected !== null,
                showContacts || selected === null,
                entity === "customers" && (
                  <ReminderDaysField
                    settings={reminders.settings}
                    customerId={selected?.id}
                    typed={form["reminder_days"]}
                    onChange={(value) => setField("reminder_days", value)}
                  />
                ),
              )}
              {entity === "items" && colours && (
                <ItemColourEditor
                  drafts={colours}
                  onChange={setColours}
                  isNew={!selected}
                  total={
                    asNumber(form["opening_stock"]) +
                    (selected
                      ? asNumber(selected["current_stock"]) - asNumber(selected["opening_stock"])
                      : 0)
                  }
                  onUseSum={(sum) => setField("opening_stock", String(sum))}
                />
              )}
              {entity === "items" && <ItemValuePreview form={form} />}
              <div className="pb-6 pt-2">
                <Button type="submit" disabled={saveRecord.isPending} className="w-full">
                  {saveRecord.isPending
                    ? "Saving…"
                    : selected
                      ? "Save changes"
                      : `Add ${meta.singular.toLowerCase()}`}
                  <ArrowUp className="size-3.5" />
                </Button>
                {selected && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="mt-2 w-full"
                    onClick={() => setEditing(false)}
                  >
                    Cancel editing
                  </Button>
                )}
              </div>
            </form>
          ) : selected ? (
            <>
              <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-7">
                <div className="flex items-center gap-3 rounded-xl bg-secondary/55 p-4">
                  <Avatar className="size-12 rounded-2xl">
                    <AvatarFallback className="rounded-2xl bg-primary/10 text-sm font-bold text-primary">
                      {selected.name.slice(0, 1).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-bold">{selected.name}</p>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {selected.deleted_at
                        ? "Archived record"
                        : entity === "items"
                          ? asText(selected["category"]) || "Uncategorised"
                          : contactText(selected["phone"], showContacts, "No phone number")}
                    </p>
                  </div>
                </div>
                {entity === "items" && (
                  <div className="grid grid-cols-2 gap-3">
                    <DetailMetric
                      label="REFERENCE PRICE (OPTIONAL)"
                      value={formatOptionalRupees(selected["selling_price"])}
                    />
                    <DetailMetric
                      label="CURRENT STOCK"
                      value={`${formatIndianNumber(asNumber(selected["current_stock"] ?? selected["opening_stock"]))} ${formatUnit(asText(selected["unit"]), asNumber(selected["current_stock"] ?? selected["opening_stock"]))}`}
                    />
                    <DetailMetric
                      label="OPENING COST / UNIT"
                      value={formatRupees(asNumber(selected["opening_cost"]))}
                    />
                    <DetailMetric
                      label="STOCK VALUE"
                      value={formatRupees(
                        calculateStockValue([
                          {
                            opening_stock: asNumber(selected["opening_stock"]),
                            opening_cost: asNumber(selected["opening_cost"]),
                            current_stock: asNumber(
                              selected["current_stock"] ?? selected["opening_stock"],
                            ),
                            average_cost: asNumber(
                              selected["average_cost"] ?? selected["opening_cost"],
                            ),
                          },
                        ]),
                      )}
                    />
                    <DetailMetric
                      label="SELLING UNIT"
                      value={formatUnit(asText(selected["unit"]))}
                    />
                    <DetailMetric
                      label="LOW-STOCK ALERT"
                      value={
                        asNumber(selected["low_stock_alert"])
                          ? `${formatIndianNumber(asNumber(selected["low_stock_alert"]))} ${formatUnit(asText(selected["unit"]), asNumber(selected["low_stock_alert"]))}`
                          : "Not set"
                      }
                    />
                  </div>
                )}
                {entity === "items" && (
                  <ItemColourStock
                    itemId={selected.id}
                    total={asNumber(selected["current_stock"] ?? selected["opening_stock"])}
                  />
                )}
                <div className="overflow-hidden rounded-xl border border-border">
                  {[
                    ...detailRows(entity, selected, cityNames, stateNames, showContacts),
                    ...(reminders.settings
                      ? [["No-order reminder", alertText(reminders.settings, selected.id)] as const]
                      : []),
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="grid grid-cols-[minmax(0,0.65fr)_minmax(0,1fr)] gap-4 border-b border-border/70 px-4 py-3 last:border-0"
                    >
                      <span className="text-[10px] text-muted-foreground">{label}</span>
                      <span className="break-words text-right text-[11px] font-medium">
                        {value || "—"}
                      </span>
                    </div>
                  ))}
                </div>
                {asText(selected["notes"]) && (
                  <div>
                    <p className="mb-2 text-[10px] font-bold tracking-wider text-muted-foreground">
                      NOTES
                    </p>
                    <p className="whitespace-pre-wrap rounded-xl bg-secondary/50 p-4 text-xs leading-relaxed">
                      {asText(selected["notes"])}
                    </p>
                  </div>
                )}
                <p className="text-[10px] text-muted-foreground">
                  Last updated{" "}
                  {new Intl.DateTimeFormat("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(selected.updated_at))}
                </p>
              </div>
              <SheetFooter className="border-t border-border/70 p-4 sm:px-7">
                {selected.deleted_at ? (
                  <>
                    <Button
                      variant="outline"
                      className="sm:mr-auto"
                      onClick={() => onOpenDetail(selected.id)}
                    >
                      <Eye className="size-3.5" /> Full details
                    </Button>
                    {entity === "items" && (
                      <DeleteItem
                        item={selected}
                        onArchive={() => archiveRecord.mutate(selected)}
                        onDeleted={() => {
                          setDrawerOpen(false);
                          setSelected(null);
                        }}
                      />
                    )}
                    <Button
                      onClick={() => restoreRecord.mutate(selected)}
                      disabled={restoreRecord.isPending}
                    >
                      <ArrowUp className="size-3.5" />{" "}
                      {restoreRecord.isPending ? "Restoring…" : "Restore"}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="outline" className="sm:mr-auto" onClick={startEdit}>
                      <Pencil className="size-3.5" /> Edit record
                    </Button>
                    <Button variant="ghost" onClick={() => onOpenDetail(selected.id)}>
                      <Eye className="size-3.5" /> Full details
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => archiveRecord.mutate(selected)}
                      disabled={archiveRecord.isPending}
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Archive className="size-3.5" /> Archive
                    </Button>
                    {entity === "items" && (
                      <DeleteItem
                        item={selected}
                        onArchive={() => archiveRecord.mutate(selected)}
                        onDeleted={() => {
                          setDrawerOpen(false);
                          setSelected(null);
                        }}
                      />
                    )}
                  </>
                )}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function MiniStat({
  label,
  value,
  icon,
  warning = false,
}: {
  label: string;
  value: string;
  icon: ReactNode;
  warning?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border/80 bg-card px-3 py-3 sm:px-4">
      <span
        className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${warning ? "bg-gold-soft text-gold-deep" : "bg-secondary text-muted-foreground"}`}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="truncate text-[8px] font-bold tracking-[0.12em] text-muted-foreground sm:text-[9px]">
          {label}
        </p>
        <p className="mt-0.5 font-display text-lg font-bold tracking-tight">{value}</p>
      </div>
    </div>
  );
}

/** A customer's own "hasn't ordered" days. Nothing is saved unless the owner types here. */
function ReminderDaysField({
  settings,
  customerId,
  typed,
  onChange,
}: {
  settings: SalesAssistSettings | undefined;
  customerId: string | undefined;
  typed: string | boolean | undefined;
  onChange: (value: string) => void;
}) {
  const saved = settings && customerId ? ownAlertDays(settings, customerId) : "";
  const paused = Boolean(customerId && settings?.customers[customerId]?.paused);
  return (
    <div className="space-y-2">
      <Label htmlFor="record-reminder_days">{fieldLabels["reminder_days"]}</Label>
      <Input
        id="record-reminder_days"
        type="number"
        min="1"
        step="1"
        disabled={!settings}
        placeholder={settings ? String(settings.default_days) : "Loading…"}
        value={typeof typed === "string" ? typed : saved}
        onChange={(event) => onChange(event.target.value)}
      />
      <p className="text-[10px] text-muted-foreground">
        {paused
          ? "Reminders for this customer are paused in Sales Assist."
          : `Blank uses your common setting${settings ? ` (${settings.default_days} days)` : ""}.`}
      </p>
    </div>
  );
}

function renderEntityForm(
  entity: StockbookEntity,
  form: FormValues,
  setField: (key: string, value: string | boolean) => void,
  options: LocationOptions | undefined,
  editing: boolean,
  showContacts = true,
  reminderDays: ReactNode = null,
) {
  const textField = (
    key: string,
    props: {
      type?: string;
      placeholder?: string;
      required?: boolean;
      min?: string;
      step?: string;
      maxLength?: number;
      autoComplete?: string;
    } = {},
  ) => (
    <div className="space-y-2" key={key}>
      <Label htmlFor={`record-${key}`}>
        {fieldLabels[key] ?? titleCase(key)}
        {props.required === false &&
          !(fieldLabels[key] ?? "").toLowerCase().includes("optional") && (
            <span className="ml-1 text-[10px] font-normal text-muted-foreground">Optional</span>
          )}
      </Label>
      <Input
        id={`record-${key}`}
        type={props.type ?? "text"}
        placeholder={props.placeholder}
        required={props.required !== false}
        min={props.min}
        step={props.step}
        maxLength={props.maxLength}
        autoComplete={props.autoComplete}
        value={asText(form[key])}
        onChange={(event) => setField(key, event.target.value)}
      />
    </div>
  );
  const selectField = (
    key: string,
    choices: { value: string; label: string }[],
    placeholder: string,
    required = true,
    disabled = false,
  ) => (
    // relative: keeps the browser's "please select" message beside this box.
    <div className="relative space-y-2" key={key}>
      <Label htmlFor={`record-${key}`}>{fieldLabels[key] ?? titleCase(key)}</Label>
      <Select
        value={asText(form[key])}
        onValueChange={(value) => {
          setField(key, value);
          if (key === "state_id") setField("city_id", "");
        }}
        disabled={disabled}
        required={required}
      >
        <SelectTrigger id={`record-${key}`} className="h-10">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {choices.map((choice) => (
            <SelectItem key={choice.value} value={choice.value}>
              {choice.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
  const notesField = (
    <div className="space-y-2">
      <Label htmlFor="record-notes">
        Notes <span className="ml-1 text-[10px] font-normal text-muted-foreground">Optional</span>
      </Label>
      <textarea
        id="record-notes"
        rows={4}
        maxLength={3000}
        placeholder="A detail you’ll want to remember…"
        value={asText(form["notes"])}
        onChange={(event) => setField("notes", event.target.value)}
        className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm leading-relaxed placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      />
    </div>
  );
  const activeSwitch = (
    <div className="flex items-center justify-between rounded-xl border border-border px-3.5 py-3">
      <div>
        <Label htmlFor="record-active" className="cursor-pointer text-xs font-semibold">
          Active record
        </Label>
        <p className="mt-0.5 text-[10px] text-muted-foreground">
          Keep this record available in your working lists.
        </p>
      </div>
      <Switch
        id="record-active"
        checked={form["is_active"] === true}
        onCheckedChange={(checked) => setField("is_active", checked)}
      />
    </div>
  );

  if (entity === "items")
    return (
      <>
        <div className="grid gap-4 sm:grid-cols-2">
          {textField("name", { placeholder: "e.g. Red bead maala" })}
          <ItemOptionField
            kind="category"
            value={asText(form["category"])}
            onChange={(value) => setField("category", value)}
          />
        </div>
        <div className="rounded-xl border border-primary/15 bg-primary/5 p-3.5">
          <div className="flex gap-2.5">
            <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
            <div>
              <p className="text-xs font-semibold">One clear selling unit</p>
              <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
                Every item has one unit. That same unit is used when you buy and when you sell.
              </p>
            </div>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <ItemOptionField
            kind="unit"
            value={asText(form["unit"])}
            onChange={(value) => setField("unit", value)}
          />
          {textField("opening_stock", {
            type: "number",
            min: "0",
            step: "0.001",
            placeholder: "0",
          })}
          {textField("opening_cost", {
            type: "number",
            min: "0",
            step: "0.01",
            placeholder: "0.00",
          })}
          {textField("selling_price", {
            type: "number",
            min: "0",
            step: "0.01",
            placeholder: "e.g. 125.00",
            required: false,
          })}
          {textField("low_stock_alert", {
            type: "number",
            min: "0",
            step: "0.001",
            placeholder: "0",
          })}
          {textField("hsn_code", { placeholder: "e.g. 7117", maxLength: 8, required: false })}
          <div className="space-y-2">
            <Label htmlFor="record-gst_rate">{fieldLabels["gst_rate"]}</Label>
            <Select
              value={form["gst_rate"] === undefined ? "" : asText(form["gst_rate"])}
              onValueChange={(v) => setField("gst_rate", v)}
              disabled={form["gst_rate"] === undefined}
            >
              <SelectTrigger id="record-gst_rate">
                <SelectValue placeholder="Loading…" />
              </SelectTrigger>
              <SelectContent>
                {gstSlabs.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r === "0" ? "No GST (0%)" : `${r}%`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <p className="-mt-2 text-[10px] leading-relaxed text-muted-foreground">
          The reference price is only a guide. Enter the actual rate on each sale.
        </p>
        {activeSwitch}
      </>
    );

  if (entity === "customers" || entity === "suppliers") {
    const states = (options?.states ?? []).map((state) => ({ value: state.id, label: state.name }));
    const stateId = asText(form["state_id"]);
    const cities = (options?.cities ?? [])
      .filter((city) => city.state_id === stateId)
      .map((city) => ({ value: city.id, label: city.name }));
    const fields = (
      <>
        {textField("name", {
          placeholder: entity === "customers" ? "Business or contact name" : "Supplier name",
        })}
        {showContacts ? (
          textField("phone", {
            type: "tel",
            placeholder: "+91",
            required: false,
            maxLength: 20,
            autoComplete: "tel",
          })
        ) : (
          <p className="rounded-lg bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
            Phone number and GSTIN are hidden and stay as they are. Tap Show contact details above
            to change them.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {selectField("state_id", states, "Select a state")}
          {selectField(
            "city_id",
            cities,
            stateId
              ? cities.length
                ? "Select a city"
                : "No cities for this state yet"
              : "Choose state first",
            true,
            !stateId || cities.length === 0,
          )}
        </div>
        <p className="-mt-1 text-[10px] text-muted-foreground">
          City and state come from your managed lists.{" "}
          <Link to="/locations" className="font-semibold text-primary hover:underline">
            Manage locations
          </Link>
        </p>
        {showContacts &&
          textField("gstin", { placeholder: "15-character GSTIN", required: false, maxLength: 15 })}
      </>
    );
    if (entity === "customers")
      return (
        <>
          {fields}
          <div className="grid gap-4 sm:grid-cols-2">
            {textField("credit_days", { type: "number", min: "0", step: "1", placeholder: "0" })}
            {textField("credit_limit", { type: "number", min: "0", step: "1", placeholder: "0" })}
            {reminderDays}
            {selectField(
              "default_salesman",
              [
                { value: "none", label: "No default salesman" },
                ...(options?.salesmen ?? []).map((person) => ({
                  value: person.id,
                  label: person.name,
                })),
              ],
              "Choose a default",
              false,
            )}
          </div>
          {notesField}
        </>
      );
    return (
      <>
        {fields}
        {notesField}
      </>
    );
  }

  return (
    <>
      {textField("name", { placeholder: "Team member name" })}
      {textField("phone", {
        type: "tel",
        placeholder: "+91",
        required: false,
        maxLength: 20,
        autoComplete: "tel",
      })}
      {activeSwitch}
      {editing && (
        <p className="text-[10px] text-muted-foreground">
          Name and phone number are shown in your private team records.
        </p>
      )}
    </>
  );
}

function detailRows(
  entity: StockbookEntity,
  record: EntityRecord,
  cities: Map<string, string>,
  states: Map<string, string>,
  showContacts: boolean,
): [string, string][] {
  if (entity === "items")
    return [
      ["Category", asText(record["category"]) || "Uncategorised"],
      ["Status", record["is_active"] ? "Active" : "Inactive"],
    ];
  const contact =
    entity === "salesmen"
      ? []
      : ([
          ["City", cities.get(asText(record["city_id"])) ?? "—"],
          ["State", states.get(asText(record["state_id"])) ?? "—"],
          ["GSTIN", contactText(record["gstin"], showContacts, "Not added")],
        ] as [string, string][]);
  if (entity === "customers")
    return [
      ["Phone", contactText(record["phone"], showContacts, "Not added")],
      ...contact,
      ["Credit terms", `${asText(record["credit_days"])} days`],
      [
        "Credit limit",
        Number(record["credit_limit"] ?? 0) > 0
          ? formatRupees(Number(record["credit_limit"]))
          : "No limit",
      ],
      ["Status", record["is_active"] === false ? "Inactive" : "Active"],
    ];
  if (entity === "suppliers")
    return [
      ["Phone", contactText(record["phone"], showContacts, "Not added")],
      ...contact,
      ["Status", "Active"],
    ];
  return [
    ["Phone", contactText(record["phone"], showContacts, "Not added")],
    ["Status", record["is_active"] ? "Active" : "Inactive"],
  ];
}

function DetailMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3.5">
      <p className="text-[9px] font-bold tracking-[0.12em] text-muted-foreground">{label}</p>
      <p className="mt-1.5 break-words font-display text-base font-bold tracking-tight">{value}</p>
    </div>
  );
}

function ItemValuePreview({ form }: { form: FormValues }) {
  const total = calculateStockValue([
    {
      opening_stock: asNumber(form["opening_stock"]),
      opening_cost: asNumber(form["opening_cost"]),
    },
  ]);
  const unit = asText(form["unit"]);
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-primary/15 bg-primary/5 px-4 py-3">
      <div>
        <p className="text-[10px] font-bold tracking-wider text-primary">OPENING STOCK VALUE</p>
        <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
          Opening stock × opening cost. Current stock value updates after you save.
        </p>
      </div>
      <p className="shrink-0 text-right font-display text-base font-bold tracking-tight">
        {formatRupees(total)}
        <span className="mt-0.5 block text-[9px] font-normal text-muted-foreground">
          {unit
            ? `at ${formatRupees(asNumber(form["opening_cost"]))} / ${formatUnit(unit)}`
            : "estimated value"}
        </span>
      </p>
    </div>
  );
}

export function SavedViews({
  entity,
  savedViews,
  loading,
  search,
  onApply,
  onSaved,
  open,
  onOpenChange,
}: {
  entity: StockbookEntity | "activity";
  savedViews: SavedView[];
  loading: boolean;
  search: WorkspaceSearch;
  onApply: (view: SavedView) => void;
  onSaved: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);

  async function saveView(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    setPending(true);
    const sortBits = search.sort.includes(":")
      ? search.sort.split(":")
      : [search.sort, search.direction];
    const filters = { q: search.q, status: search.status, category: search.category };
    const { error } = await supabase.from("saved_views").insert({
      entity_type: entity,
      name: cleanName,
      filters,
      sort_by: sortBits[0] ?? "name",
      sort_direction: sortBits[1] === "desc" ? "desc" : "asc",
    });
    setPending(false);
    if (error) {
      toast.error("That view couldn't be saved. Check its name and try again.");
      return;
    }
    toast.success(`“${cleanName}” is saved for next time.`);
    setName("");
    onOpenChange(false);
    onSaved();
  }

  async function archiveView(view: SavedView) {
    const { error } = await supabase
      .from("saved_views")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", view.id);
    if (error) toast.error("We couldn't remove that saved view.");
    else {
      toast.success("Saved view removed.");
      onSaved();
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-9 px-2.5 text-[10px] sm:px-3">
            <ArrowDownWideNarrow className="size-3.5" />
            <span className="hidden sm:inline">Saved views</span>
            {savedViews.length > 0 && (
              <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[9px]">
                {savedViews.length}
              </span>
            )}
            <ChevronDown className="size-3 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[230px]">
          <div className="px-2 py-1.5 text-[10px] font-bold tracking-wider text-muted-foreground">
            YOUR SAVED VIEWS
          </div>
          {loading ? (
            <DropdownMenuItem disabled>Loading views…</DropdownMenuItem>
          ) : savedViews.length ? (
            savedViews.map((view) => (
              <div key={view.id} className="flex items-center gap-1">
                <DropdownMenuItem className="min-w-0 flex-1" onSelect={() => onApply(view)}>
                  <span className="truncate">{view.name}</span>
                </DropdownMenuItem>
                <button
                  type="button"
                  aria-label={`Remove ${view.name}`}
                  onClick={() => void archiveView(view)}
                  className="mr-1 rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                >
                  <Archive className="size-3.5" />
                </button>
              </div>
            ))
          ) : (
            <DropdownMenuItem disabled>No saved views yet</DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => onOpenChange(true)}>
            <CirclePlus className="mr-1 size-4" /> Save current filters
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            aria-label="Save current view"
            className="h-9 px-2.5 text-[10px] sm:px-3"
          >
            <Sparkles className="size-3.5" />
            <span className="hidden sm:inline">Save view</span>
          </Button>
        </DialogTrigger>
        <DialogContent>
          <form onSubmit={(event) => void saveView(event)}>
            <DialogHeader>
              <DialogTitle className="font-display">Save this view</DialogTitle>
              <DialogDescription>
                Keep these search, filters and sorting ready for next time.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-5 space-y-2">
              <Label htmlFor="saved-view-name">View name</Label>
              <Input
                id="saved-view-name"
                autoFocus
                placeholder="e.g. Active seasonal items"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                required
              />
            </div>
            <DialogFooter className="mt-6">
              <Button variant="outline" type="button" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save view"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
