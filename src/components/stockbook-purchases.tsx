import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { fetchAllRows } from "@/lib/stockbook-fetch-all";
import { SearchInput } from "@/components/search-input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  Plus,
  ArrowUpRight,
  ReceiptText,
  PackageCheck,
  Wallet,
  Clock3,
  Archive,
  Pencil,
  Truck,
  Globe2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { SupplierLedgerSheet } from "@/components/stockbook-supplier-ledger";
import type { Tables, Json } from "@/integrations/supabase/types";
import { canListParties, loadAccess } from "@/lib/stockbook-access";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { formatIndianNumber, formatRupees } from "@/lib/stockbook";
import {
  allocatePurchase,
  chargeFields,
  roundMoney,
  type AllocationMethod,
  type PurchaseType,
  type PurchaseLineInput,
} from "@/lib/stockbook-purchases";
import {
  purchaseQueryOptions,
  summarisePurchases,
  type PurchaseSearch,
  type PurchaseTotalsRow,
} from "@/lib/stockbook-purchase-data";
import { ColourSplit } from "@/components/stockbook-colours";
import {
  colourInputsOf,
  colourText,
  lineColoursOf,
  readColourInputs,
  type LineColour,
} from "@/lib/stockbook-colours";
import { canChangeEntry } from "@/lib/stockbook-entries";

type Purchase = Tables<"purchase_summary">;
type PurchaseLine = Tables<"purchase_lines">;
const today = () => new Date().toISOString().slice(0, 10);
const dateText = (date: string | null) =>
  date
    ? new Date(`${date}T12:00:00`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Not set";
const num = (value: number | null) => Number(value ?? 0);
const errorMessage = (e: unknown) =>
  e instanceof Error
    ? e.message
    : typeof e === "object" && e && "message" in e
      ? String(e.message)
      : "Please try again.";
function Choice({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: ReadonlyArray<readonly [string, string]>;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([v, n]) => (
            <SelectItem key={v} value={v}>
              {n}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
function Metric({
  label,
  value,
  note,
  icon: Icon,
}: {
  label: string;
  value: string;
  note: string;
  icon: typeof Wallet;
}) {
  return (
    <div className="stockbook-surface rounded-2xl border bg-card p-5">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
          {label}
        </p>
        <Icon className="size-4 text-primary" />
      </div>
      <p className="mt-3 font-display text-2xl font-extrabold tracking-tight">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </div>
  );
}
function PurchasePicker({
  type,
  value,
  onChange,
  label,
}: {
  type: "item" | "supplier";
  value: string;
  onChange: (id: string) => void;
  label: string;
}) {
  const [typed, setQ] = useState("");
  const q = useDebouncedValue(typed);
  const [offset, setOffset] = useState(0);
  const result = useQuery({
    queryKey: ["stockbook", "purchase-picker", type, q, offset],
    queryFn: async () => {
      const args = { p_query: q, p_offset: offset };
      const r =
        type === "item"
          ? await supabase.rpc("stockbook_stock", args)
          : await supabase.rpc("stockbook_supplier_names", args);
      if (r.error) throw r.error;
      return r.data;
    },
  });
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Input
        aria-label={`Find ${label.toLowerCase()}`}
        placeholder={`Search ${type} names…`}
        value={typed}
        onChange={(e) => {
          setQ(e.target.value);
          setOffset(0);
        }}
      />
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label}>
          <SelectValue placeholder={`Choose ${type}`} />
        </SelectTrigger>
        <SelectContent>
          {result.data?.map((i) => (
            <SelectItem key={i.id} value={i.id}>
              {i.name}
              {"unit" in i ? ` · ${i.unit}` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {result.isError && (
        <p role="alert" className="text-xs text-destructive">
          Options could not load.
        </p>
      )}
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={offset === 0}
          onClick={() => setOffset(Math.max(0, offset - 25))}
        >
          Previous options
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={(result.data?.length ?? 0) < 25}
          onClick={() => setOffset(offset + (result.data?.length ?? 0))}
        >
          More options
        </Button>
      </div>
    </div>
  );
}
function Charges({
  type,
  values,
  onChange,
  prefix = "",
}: {
  type: PurchaseType;
  values: Record<string, number>;
  onChange: (k: string, n: number) => void;
  prefix?: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-4">
      {chargeFields[type].map((f) => (
        <Field key={f.key} label={`${prefix}${f.label} (₹)`}>
          <Input
            aria-label={`${prefix}${f.label} (₹)`}
            type="number"
            min="0"
            step="0.01"
            value={values[f.key] ?? 0}
            onChange={(e) => onChange(f.key, Number(e.target.value))}
          />
        </Field>
      ))}
    </div>
  );
}
function totalCharges(values: Record<string, number>) {
  return roundMoney(Object.values(values).reduce((s, n) => s + roundMoney(n), 0));
}

export function PurchasesPage({
  search,
  onSearchChange,
}: {
  search: PurchaseSearch;
  onSearchChange: (s: Partial<PurchaseSearch>) => void;
}) {
  const { user } = useStockbookAuth();
  const qc = useQueryClient();
  const rows = useSuspenseQuery(purchaseQueryOptions(search));
  const access = useQuery({ queryKey: ["stockbook", "access", user?.id], queryFn: loadAccess });
  const owner = access.data?.role === "owner";
  const perms = access.data?.permissions;
  const permitted = (p: string) =>
    owner ||
    Boolean(perms && typeof perms === "object" && !Array.isArray(perms) && perms[p] === true);
  const canChange = (p: Purchase, action: string) =>
    owner ||
    canChangeEntry(
      user?.id ?? "",
      p.created_by ?? "",
      p.created_at ?? "",
      Boolean(access.data?.enabled),
      permitted(action) && permitted("purchases"),
      Date.now(),
    );
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Purchase | null>(null);
  const [selected, setSelected] = useState<Purchase | null>(null);
  const [mode, setMode] = useState<"details" | "charges" | "payment">("details");
  const [type, setType] = useState<PurchaseType>("indian");
  const [currency, setCurrency] = useState("CNY");
  const [fx, setFx] = useState(1);
  const [date, setDate] = useState(today());
  const [due, setDue] = useState("");
  const [supplier, setSupplier] = useState("");
  const [ledgerFor, setLedgerFor] = useState<{ id: string; name: string } | null>(null);
  const [notes, setNotes] = useState("");
  const [method, setMethod] = useState<AllocationMethod>("value");
  const [charges, setCharges] = useState<Record<string, number>>({});
  const [lines, setLines] = useState<PurchaseLineInput[]>([
    { item_id: "", quantity: 1, rate: 0, manual_extra: 0 },
  ]);
  // Colours on the bill being edited, so one later removed from the item still shows.
  const [savedColours, setSavedColours] = useState<LineColour[]>([]);
  const [lateCharges, setLateCharges] = useState<Record<string, number>>({});
  const [lateMethod, setLateMethod] = useState<AllocationMethod>("value");
  const [manual, setManual] = useState<Record<string, number>>({});
  const [lateNotes, setLateNotes] = useState("");
  const [payDate, setPayDate] = useState(today());
  const [payAmount, setPayAmount] = useState(0);
  const [payNotes, setPayNotes] = useState("");
  const [viewOpen, setViewOpen] = useState(false);
  const [viewName, setViewName] = useState("");
  const stats = useQuery({
    queryKey: ["stockbook", "purchase-stats"],
    enabled: owner,
    // Totals are added up here from purchase_summary, so they work without a database function.
    queryFn: async () => {
      const rows = await fetchAllRows<PurchaseTotalsRow>((from, to) =>
        supabase
          .from("purchase_summary")
          .select("invoice_amount,extra_total,amount_paid,pending_amount,due_date")
          .is("deleted_at", null)
          .order("id")
          .range(from, to),
      );
      return summarisePurchases(rows, new Date().toISOString().slice(0, 10));
    },
  });
  const showSuppliers = canListParties(owner, search.q);
  const suppliers = useQuery({
    queryKey: ["stockbook", "supplier-balances", search.q, search.page],
    enabled: search.tab === "suppliers" && showSuppliers,
    queryFn: async () => {
      const r = await supabase.rpc("stockbook_supplier_balances", {
        p_query: search.q,
        p_offset: (Math.max(1, search.page) - 1) * 25,
      });
      if (r.error) throw r.error;
      return r.data;
    },
  });
  const views = useQuery({
    queryKey: ["stockbook", "purchase-views"],
    enabled: owner,
    queryFn: async () => {
      const r = await supabase
        .from("saved_views")
        .select("id,name,filters")
        .eq("entity_type", "purchases")
        .is("deleted_at", null)
        .order("name")
        .order("id")
        .limit(100);
      if (r.error) throw r.error;
      return r.data;
    },
  });
  const detail = useQuery({
    queryKey: ["stockbook", "purchase-detail", selected?.id],
    enabled: Boolean(selected?.id),
    queryFn: async () => {
      const id = selected?.id ?? "";
      const [p, l, c, z, a] = await Promise.all([
        supabase.from("purchase_summary").select("*").eq("id", id).single(),
        supabase
          .from("purchase_lines")
          .select("*")
          .eq("purchase_id", id)
          .is("deleted_at", null)
          .order("position")
          .order("id"),
        supabase
          .from("purchase_charge_additions")
          .select("*")
          .eq("purchase_id", id)
          .is("deleted_at", null)
          .order("created_at")
          .order("id")
          .limit(200),
        supabase
          .from("purchase_charge_splits")
          .select("*,purchase_charge_additions!inner(purchase_id,deleted_at)")
          .eq("purchase_charge_additions.purchase_id", id)
          .is("purchase_charge_additions.deleted_at", null)
          .limit(10000),
        supabase
          .from("purchase_payments")
          .select("*")
          .eq("purchase_id", id)
          .order("payment_date")
          .order("id")
          .limit(200),
      ]);
      if (p.error || l.error || c.error || z.error || a.error)
        throw p.error ?? l.error ?? c.error ?? z.error ?? a.error;
      return { purchase: p.data, lines: l.data, charges: c.data, splits: z.data, payments: a.data };
    },
  });
  const active = detail.data?.purchase ?? selected;
  let preview: ReturnType<typeof allocatePurchase> | null = null;
  let previewError = "";
  try {
    preview = allocatePurchase(lines, type === "indian" ? 1 : fx, totalCharges(charges), method);
  } catch (e) {
    previewError = errorMessage(e);
  }
  async function invalidate() {
    await qc.invalidateQueries({ queryKey: ["stockbook"] });
  }
  const save = useMutation({
    mutationFn: async () => {
      if (!preview) throw new Error(previewError);
      if (lines.some((l) => !l.item_id)) throw new Error("Choose an item for every line.");
      if (!supplier) throw new Error("Choose a supplier.");
      const r = await supabase.rpc("stockbook_save_purchase_colours", {
        p_id: editing?.id ?? (null as unknown as string),
        p_data: {
          purchase_date: date,
          due_date: due,
          supplier_id: supplier,
          purchase_type: type,
          currency: type === "indian" ? "INR" : currency,
          exchange_rate: type === "indian" ? 1 : fx,
          notes,
          allocation_method: method,
          charges,
        },
        p_lines: lines.map((l, n) => {
          const split = readColourInputs(l.colours ?? {}, l.quantity);
          if ("error" in split) throw new Error(`${split.error} (line ${n + 1})`);
          return { ...l, colours: split.colours };
        }),
      });
      if (r.error) throw r.error;
      return r.data;
    },
    onSuccess: async () => {
      setFormOpen(false);
      setSelected(null);
      toast.success("Purchase saved. Stock and supplier dues updated.");
      await invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const archive = useMutation({
    mutationFn: async (p: Purchase) => {
      const r = await supabase.rpc("stockbook_archive_purchase", {
        p_id: p.id ?? "",
        p_restore: Boolean(p.deleted_at),
      });
      if (r.error) throw r.error;
    },
    onSuccess: async (_, p) => {
      setSelected(null);
      toast.success(
        p.deleted_at ? "Purchase restored." : "Purchase deleted. You can restore it from Deleted.",
      );
      await invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const addCharges = useMutation({
    mutationFn: async () => {
      const r = await supabase.rpc("stockbook_add_purchase_charges", {
        p_id: selected?.id ?? "",
        p_charges: lateCharges,
        p_method: lateMethod,
        p_manual: manual,
        p_notes: lateNotes,
      });
      if (r.error) throw r.error;
    },
    onSuccess: async () => {
      setMode("details");
      toast.success("Charges added. Remaining-stock cost updated; past sale costs unchanged.");
      await invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const payment = useMutation({
    mutationFn: async () => {
      const r = await supabase.rpc("stockbook_purchase_payment", {
        p_id: selected?.id ?? "",
        p_date: payDate,
        p_amount: payAmount,
        p_notes: payNotes,
      });
      if (r.error) throw r.error;
    },
    onSuccess: async () => {
      setMode("details");
      toast.success("Payment recorded.");
      await invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const archivePayment = useMutation({
    mutationFn: async (p: Tables<"purchase_payments">) => {
      const r = await supabase.rpc("stockbook_archive_purchase_payment", {
        p_id: p.id,
        p_restore: Boolean(p.deleted_at),
      });
      if (r.error) throw r.error;
    },
    onSuccess: invalidate,
    onError: (e) => toast.error(errorMessage(e)),
  });
  const saveView = useMutation({
    mutationFn: async () => {
      const r = await supabase.from("saved_views").insert({
        entity_type: "purchases",
        name: viewName.trim(),
        filters: search,
        sort_by: search.sort,
        sort_direction: "desc",
      });
      if (r.error) throw r.error;
    },
    onSuccess: async () => {
      setViewOpen(false);
      setViewName("");
      toast.success("View saved.");
      await invalidate();
    },
    onError: (e) =>
      toast.error(
        errorMessage(e).includes("saved_views_entity_type_check")
          ? "Saving views on Purchases needs a small database update in Lovable. Your filters still work."
          : errorMessage(e),
      ),
  });
  function fresh() {
    setSavedColours([]);
    setEditing(null);
    setType("indian");
    setCurrency("CNY");
    setFx(1);
    setDate(today());
    setDue("");
    setSupplier("");
    setNotes("");
    setMethod("value");
    setCharges({});
    setLines([{ item_id: "", quantity: 1, rate: 0, manual_extra: 0 }]);
    setFormOpen(true);
  }
  // "Buy more" from a low-stock item: open a new purchase with that item on the first line.
  useEffect(() => {
    if (!search.restock) return;
    fresh();
    setLines(
      search.restock.split(",").map((part) => {
        const [item_id = "", qty, rate] = part.split(":");
        return {
          item_id,
          quantity: Math.max(1, Number(qty) || 1),
          rate: Math.max(0, Number(rate) || 0),
          manual_extra: 0,
        };
      }),
    );
    if (search.restock_supplier) setSupplier(search.restock_supplier);
    onSearchChange({ restock: undefined, restock_supplier: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.restock]);
  function edit() {
    if (!active || !detail.data) return;
    setEditing(active);
    setType(active.purchase_type === "import" ? "import" : "indian");
    setCurrency(active.currency ?? "CNY");
    setFx(num(active.exchange_rate));
    setDate(active.purchase_date ?? today());
    setDue(active.due_date ?? "");
    setSupplier(active.supplier_id ?? "");
    setNotes(active.notes ?? "");
    setMethod(active.allocation_method as AllocationMethod);
    const values: Record<string, number> = {};
    if (active.charges && typeof active.charges === "object" && !Array.isArray(active.charges))
      for (const [k, v] of Object.entries(active.charges)) values[k] = Number(v);
    setCharges(values);
    setLines(
      detail.data.lines.map((l) => ({
        item_id: l.item_id,
        quantity: l.quantity,
        rate: l.rate,
        manual_extra: l.allocated_extra,
        colours: colourInputsOf(l.colours),
      })),
    );
    setSavedColours(detail.data.lines.flatMap((l) => lineColoursOf(l.colours)));
    setSelected(null);
    setFormOpen(true);
  }
  function updateLine(n: number, key: keyof PurchaseLineInput, value: string | number) {
    setLines((prev) => prev.map((l, i) => (i === n ? { ...l, [key]: value } : l)));
  }
  const patchLine = (n: number, patch: Partial<PurchaseLineInput>) =>
    setLines((prev) => prev.map((l, i) => (i === n ? { ...l, ...patch } : l)));
  function openDetails(p: Purchase) {
    setSelected(p);
    setMode("details");
    setLateCharges({});
    setLateMethod((p.allocation_method ?? "value") as AllocationMethod);
    setManual({});
    setLateNotes("");
    setPayAmount(Math.max(0, num(p.pending_amount)));
    setPayNotes("");
    setPayDate(today());
  }
  const change = (s: Partial<PurchaseSearch>) => onSearchChange({ ...s, page: 1 });
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">
            BUYING · LANDED IN ORDER
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight">Purchases</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            From invoice to inventory. Every rupee, accounted for.
          </p>
        </div>
        {permitted("purchases") && (
          <Button onClick={fresh}>
            <Plus className="size-4" />
            New purchase
          </Button>
        )}
      </div>
      {/* Business totals are for the owner only. */}
      {owner && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Metric
            label="Invoice value"
            value={formatRupees(num(stats.data?.invoice_total ?? 0))}
            note="Active purchases · goods only"
            icon={ReceiptText}
          />
          <Metric
            label="Landed total"
            value={formatRupees(num(stats.data?.landed_total ?? 0))}
            note="Invoice + all extra charges"
            icon={PackageCheck}
          />
          <Metric
            label="Amount paid"
            value={formatRupees(num(stats.data?.paid_total ?? 0))}
            note="Payments linked to purchases"
            icon={Wallet}
          />
          <Metric
            label="Pending invoices"
            value={formatRupees(num(stats.data?.pending_total ?? 0))}
            note={`${stats.data?.overdue_count ?? 0} overdue invoices`}
            icon={Clock3}
          />
        </div>
      )}
      {stats.isError && (
        <p role="alert" className="text-sm text-destructive">
          Purchase totals could not load.
        </p>
      )}
      <div className="flex gap-2 border-b pb-3">
        <Button
          variant={search.tab !== "suppliers" ? "default" : "ghost"}
          size="sm"
          onClick={() => change({ tab: "purchases" })}
        >
          Purchase invoices
        </Button>
        <Button
          variant={search.tab === "suppliers" ? "default" : "ghost"}
          size="sm"
          onClick={() => change({ tab: "suppliers" })}
        >
          Supplier dues
        </Button>
      </div>
      <div className="stockbook-surface rounded-2xl border bg-card p-4">
        <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(180px,1fr)_150px_160px_150px_auto]">
          <Field label="Search purchases">
            <SearchInput
              aria-label="Search purchases"
              placeholder="Supplier or notes…"
              value={search.q}
              onCommit={(q) => change({ q: q })}
            />
          </Field>
          <Choice
            label="Purchase filter"
            value={search.type}
            onChange={(v) => change({ type: v })}
            options={[
              ["all", "All types"],
              ["indian", "Indian"],
              ["import", "Import"],
            ]}
          />
          <Choice
            label="Payment status"
            value={search.status}
            onChange={(v) => change({ status: v })}
            options={[
              ["active", "All active"],
              ["pending", "Pending"],
              ["paid", "Paid / credit"],
              ["overdue", "Overdue"],
              ["archived", "Deleted"],
            ]}
          />
          <Choice
            label="Sort purchases"
            value={search.sort}
            onChange={(v) => change({ sort: v })}
            options={[
              ["newest", "Newest first"],
              ["oldest", "Oldest first"],
              ["due", "Due date"],
              ["amount", "Highest invoice"],
            ]}
          />
          {owner && (
            <Button variant="outline" onClick={() => setViewOpen(true)}>
              Save view
            </Button>
          )}
        </div>
        {owner && Boolean(views.data?.length) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {views.data?.map((v) => (
              <Button
                key={v.id}
                variant="secondary"
                size="sm"
                onClick={() => {
                  const f = v.filters as Record<string, Json>;
                  onSearchChange({
                    q: typeof f["q"] === "string" ? f["q"] : "",
                    type: typeof f["type"] === "string" ? f["type"] : "all",
                    status: typeof f["status"] === "string" ? f["status"] : "active",
                    sort: typeof f["sort"] === "string" ? f["sort"] : "newest",
                    tab: typeof f["tab"] === "string" ? f["tab"] : "purchases",
                    page: 1,
                  });
                }}
              >
                {v.name}
              </Button>
            ))}
          </div>
        )}
        {search.tab === "suppliers" && (
          <p className="mt-3 text-xs text-muted-foreground">
            Supplier dues use the search above; invoice type, payment filters and invoice sorting
            apply only to Purchase invoices. Includes earlier Entries payments and returns.
          </p>
        )}
      </div>
      {search.tab === "suppliers" ? (
        <div className="rounded-2xl border bg-card p-5">
          <h2 className="font-display text-lg font-bold">Supplier balances</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Goods invoice value only. Freight, customs and extra charges do not increase supplier
            dues.
          </p>
          {access.isSuccess && !showSuppliers && (
            <p className="py-6 text-sm text-muted-foreground">
              Type at least 2 letters of the supplier's name in the search box above.
            </p>
          )}
          {suppliers.isError && <p role="alert">Supplier balances could not load.</p>}
          {suppliers.isLoading && <p className="py-6">Loading supplier balances…</p>}
          {suppliers.data?.map((s) => (
            <button
              type="button"
              key={s.id}
              onClick={() => setLedgerFor({ id: s.id, name: s.name })}
              className="mt-4 grid w-full gap-3 border-t pt-4 text-left transition-colors hover:bg-muted/40 sm:grid-cols-[minmax(0,1fr)_repeat(3,130px)]"
            >
              <div>
                <p className="font-semibold text-primary underline-offset-2 hover:underline">
                  {s.name}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Next due {dateText(s.next_due)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Invoice value</p>
                <p className="font-semibold">{formatRupees(s.invoice_amount)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Paid</p>
                <p className="font-semibold">{formatRupees(s.amount_paid)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Pending / credit</p>
                <p className="font-semibold text-primary">{formatRupees(s.pending_amount)}</p>
              </div>
            </button>
          ))}
          <p className="mt-4 text-xs text-muted-foreground">
            Tap a supplier to see their full account: every bill, payment and return, with a running
            balance and a statement to send them.
          </p>
          <SupplierLedgerSheet supplier={ledgerFor} onClose={() => setLedgerFor(null)} />
          {suppliers.data?.length === 0 && (
            <p className="py-8 text-center text-muted-foreground">No suppliers found.</p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {rows.data.rows.map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() => openDetails(p)}
              className="stockbook-surface group grid w-full gap-4 rounded-2xl border bg-card p-5 text-left transition-colors hover:border-primary/40 md:grid-cols-[minmax(0,1fr)_130px_130px_130px_24px]"
            >
              <div className="flex min-w-0 gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  {p.purchase_type === "import" ? (
                    <Globe2 className="size-5" />
                  ) : (
                    <Truck className="size-5" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-semibold">{p.supplier_name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {dateText(p.purchase_date)} ·{" "}
                    {p.purchase_type === "import" ? `Import · ${p.currency}` : "Indian · INR"}
                  </p>
                  {p.notes && (
                    <p className="mt-2 truncate text-xs text-muted-foreground">{p.notes}</p>
                  )}
                </div>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Landed total
                </p>
                <p className="mt-1 font-semibold">
                  {formatRupees(num(p.invoice_amount) + num(p.extra_total))}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Paid · pending
                </p>
                <p className="mt-1 text-sm font-semibold">
                  {formatRupees(num(p.amount_paid))} · {formatRupees(num(p.pending_amount))}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">Due {dateText(p.due_date)}</p>
                <Badge
                  className="mt-2"
                  variant={
                    p.deleted_at
                      ? "secondary"
                      : num(p.pending_amount) <= 0
                        ? "default"
                        : p.due_date && p.due_date < today()
                          ? "destructive"
                          : "secondary"
                  }
                >
                  {p.deleted_at
                    ? "Deleted"
                    : num(p.pending_amount) <= 0
                      ? "Paid / credit"
                      : p.due_date && p.due_date < today()
                        ? "Overdue"
                        : "Pending"}
                </Badge>
              </div>
              <ArrowUpRight className="size-4 text-muted-foreground group-hover:text-primary" />
            </button>
          ))}
          {rows.data.rows.length === 0 && (
            <div className="rounded-2xl border border-dashed bg-card px-6 py-16 text-center">
              <ReceiptText className="mx-auto size-9 text-primary/50" />
              <h2 className="mt-4 font-display text-xl font-bold">No purchases here yet</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
                Record an Indian or Import invoice and let StockBook calculate its landed cost.
              </p>
              {permitted("purchases") && (
                <Button variant="outline" className="mt-5" onClick={fresh}>
                  Create a purchase
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          {search.tab === "suppliers"
            ? "Supplier balances"
            : `${rows.data.count} purchase invoices`}{" "}
          · Page {search.page}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={search.page <= 1}
            onClick={() => onSearchChange({ page: search.page - 1 })}
          >
            Previous page
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={
              search.tab === "suppliers"
                ? (suppliers.data?.length ?? 0) < 25
                : search.page * 25 >= rows.data.count
            }
            onClick={() => onSearchChange({ page: search.page + 1 })}
          >
            Next page
          </Button>
        </div>
      </div>
      <div className="rounded-xl border border-primary/15 bg-primary/5 p-4 text-xs leading-relaxed text-muted-foreground">
        <span className="font-semibold text-primary">Stock stays automatic.</span> Opening stock +
        purchases − sales + returns ± adjustments. Backdated purchases replay in date order; later
        bills revalue remaining stock without rewriting earlier sale costs.
      </div>
      <Sheet open={formOpen} onOpenChange={setFormOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>{editing ? "Edit purchase" : "New purchase"}</SheetTitle>
            <SheetDescription>
              One invoice, multiple items. Rates use the invoice currency; every landed cost is
              calculated in rupees.
            </SheetDescription>
          </SheetHeader>
          <form
            className="space-y-6 p-5"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              save.mutate();
            }}
          >
            <div className="grid grid-cols-2 gap-4">
              <Field label="Purchase date">
                <Input
                  aria-label="Purchase date"
                  type="date"
                  required
                  max={today()}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </Field>
              <Field label="Due date">
                <Input
                  aria-label="Due date"
                  type="date"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </Field>
            </div>
            <PurchasePicker
              type="supplier"
              value={supplier}
              onChange={setSupplier}
              label="Supplier"
            />
            <Choice
              label="Purchase type"
              value={type}
              onChange={(v) => {
                setType(v as PurchaseType);
                setCharges({});
              }}
              options={[
                ["indian", "Indian"],
                ["import", "Import"],
              ]}
            />
            {type === "import" && (
              <div className="grid grid-cols-2 gap-4">
                <Choice
                  label="Invoice currency"
                  value={currency}
                  onChange={setCurrency}
                  options={[
                    ["CNY", "CNY · Chinese yuan"],
                    ["USD", "USD · US dollar"],
                  ]}
                />
                <Field label="Exchange rate (₹ per currency unit)">
                  <Input
                    aria-label="Exchange rate (₹ per currency unit)"
                    type="number"
                    required
                    min="0.000001"
                    step="any"
                    value={fx}
                    onChange={(e) => setFx(Number(e.target.value))}
                  />
                </Field>
              </div>
            )}
            <div>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">Invoice items</h3>
                <p className="text-xs text-muted-foreground">
                  Rates in {type === "indian" ? "INR" : currency}
                </p>
              </div>
              <div className="mt-3 space-y-4">
                {lines.map((l, n) => (
                  <fieldset key={n} className="rounded-xl border bg-secondary/20 p-4">
                    <div className="mb-3 flex justify-between">
                      <legend className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Line {n + 1}
                      </legend>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove line ${n + 1}`}
                        disabled={lines.length === 1}
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== n))}
                      >
                        <X className="size-4" />
                      </Button>
                    </div>
                    <PurchasePicker
                      type="item"
                      value={l.item_id}
                      onChange={(v) => patchLine(n, { item_id: v, colours: {} })}
                      label={`Item ${n + 1}`}
                    />
                    <div className="mt-4 grid grid-cols-2 gap-4">
                      <Field label={`Quantity ${n + 1}`}>
                        <Input
                          aria-label={`Quantity ${n + 1}`}
                          type="number"
                          min="0.000001"
                          step="any"
                          required
                          value={l.quantity}
                          onChange={(e) => updateLine(n, "quantity", Number(e.target.value))}
                        />
                      </Field>
                      <Field label={`Rate ${n + 1} (${type === "indian" ? "INR" : currency})`}>
                        <Input
                          aria-label={`Rate ${n + 1}`}
                          type="number"
                          min="0"
                          step="any"
                          required
                          value={l.rate}
                          onChange={(e) => updateLine(n, "rate", Number(e.target.value))}
                        />
                      </Field>
                    </div>
                    <div className="mt-4 empty:hidden">
                      <ColourSplit
                        itemId={l.item_id}
                        value={l.colours ?? {}}
                        quantity={l.quantity}
                        saved={savedColours}
                        onChange={(colours, sum) =>
                          patchLine(n, { colours, ...(sum > 0 ? { quantity: sum } : {}) })
                        }
                      />
                    </div>
                    {method === "manual" && (
                      <div className="mt-4">
                        <Field label={`Extra split ${n + 1} (₹)`}>
                          <Input
                            aria-label={`Extra split ${n + 1} (₹)`}
                            type="number"
                            min="0"
                            step="0.01"
                            required
                            value={l.manual_extra}
                            onChange={(e) => updateLine(n, "manual_extra", Number(e.target.value))}
                          />
                        </Field>
                      </div>
                    )}
                    {preview?.lines[n] && (
                      <div className="mt-4 flex flex-wrap justify-between gap-2 rounded-lg bg-primary/5 p-3 text-xs">
                        <span>
                          Goods {formatRupees(preview.lines[n].base_amount)} · Extras{" "}
                          {formatRupees(preview.lines[n].allocated_extra)}
                        </span>
                        <span className="font-bold text-primary">
                          Landed / unit {formatRupees(preview.lines[n].landed_unit)}
                        </span>
                      </div>
                    )}
                  </fieldset>
                ))}
              </div>
              <Button
                className="mt-3"
                type="button"
                variant="outline"
                disabled={lines.length >= 100}
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    { item_id: "", quantity: 1, rate: 0, manual_extra: 0 },
                  ])
                }
              >
                <Plus className="size-4" />
                Add line
              </Button>
            </div>
            <section className="space-y-4">
              <h3 className="font-semibold">Extra charges · rupees</h3>
              <Charges
                type={type}
                values={charges}
                onChange={(k, n) => setCharges((prev) => ({ ...prev, [k]: n }))}
              />
              <Choice
                label="Spread charges by"
                value={method}
                onChange={(v) => setMethod(v as AllocationMethod)}
                options={[
                  ["value", "Value · default"],
                  ["quantity", "Quantity"],
                  ["manual", "Manual split"],
                ]}
              />
              <p className="text-xs text-muted-foreground">
                Value uses each line’s rupee goods value. Quantity uses the number of units, even
                across different item units. Manual splits must total{" "}
                {formatRupees(totalCharges(charges))}.
              </p>
            </section>
            <Field label="Purchase notes">
              <Textarea
                aria-label="Purchase notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Invoice reference, shipment details…"
              />
            </Field>
            <div className="rounded-xl border bg-primary/5 p-4">
              <div className="flex justify-between text-sm">
                <span>Goods invoice</span>
                <span>{formatRupees(preview?.invoice ?? 0)}</span>
              </div>
              <div className="mt-2 flex justify-between text-sm">
                <span>Extra charges</span>
                <span>{formatRupees(totalCharges(charges))}</span>
              </div>
              <div className="mt-3 flex justify-between border-t pt-3 font-bold">
                <span>Total landed value</span>
                <span data-testid="purchase-landed-preview">
                  {formatRupees(preview?.total ?? 0)}
                </span>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Supplier dues = goods invoice only. Extra charges are not payable to this supplier.
              </p>
            </div>
            {previewError && (
              <p role="alert" className="text-sm text-destructive">
                {previewError}
              </p>
            )}
            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={save.isPending || !preview}>
                {save.isPending ? "Saving purchase…" : "Save purchase"}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
      <Sheet
        open={Boolean(selected)}
        onOpenChange={(v) => {
          if (!v) setSelected(null);
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>
              {mode === "charges"
                ? "Add later charges"
                : mode === "payment"
                  ? "Record supplier payment"
                  : (active?.supplier_name ?? "Purchase details")}
            </SheetTitle>
            <SheetDescription>
              {mode === "details"
                ? `${dateText(active?.purchase_date ?? null)} · ${active?.purchase_type === "import" ? "Import" : "Indian"} purchase`
                : mode === "charges"
                  ? "Late bills are added to remaining stock now, not to past sale costs."
                  : "Payment reduces this invoice’s pending amount."}
            </SheetDescription>
          </SheetHeader>
          {detail.isError && (
            <p role="alert" className="p-5">
              Purchase details could not load.
            </p>
          )}
          {detail.isLoading && <p className="p-5">Loading purchase details…</p>}
          {active && detail.data && (
            <div className="space-y-5 p-5">
              {mode === "details" ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-secondary p-4">
                      <p className="text-xs text-muted-foreground">Goods invoice</p>
                      <p className="mt-1 font-bold">{formatRupees(num(active.invoice_amount))}</p>
                    </div>
                    <div className="rounded-xl bg-primary/5 p-4">
                      <p className="text-xs text-muted-foreground">Landed value</p>
                      <p className="mt-1 font-bold text-primary">
                        {formatRupees(num(active.invoice_amount) + num(active.extra_total))}
                      </p>
                    </div>
                    <div className="rounded-xl border p-4">
                      <p className="text-xs text-muted-foreground">Paid</p>
                      <p className="mt-1 font-bold">{formatRupees(num(active.amount_paid))}</p>
                    </div>
                    <div className="rounded-xl border p-4">
                      <p className="text-xs text-muted-foreground">Pending / credit</p>
                      <p className="mt-1 font-bold" data-testid="purchase-pending">
                        {formatRupees(num(active.pending_amount))}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Due {dateText(active.due_date)} · {active.currency} × ₹
                    {formatIndianNumber(num(active.exchange_rate))} · Split by{" "}
                    {active.allocation_method}
                  </p>
                  {active.notes && (
                    <p className="whitespace-pre-wrap rounded-xl border p-4 text-sm">
                      {active.notes}
                    </p>
                  )}
                  <h3 className="font-semibold">Landed cost per item</h3>
                  {detail.data.lines.map((l) => {
                    const later = detail.data.splits
                      .filter((z) => z.line_id === l.id)
                      .reduce((s, z) => s + z.amount, 0);
                    return (
                      <div key={l.id} className="rounded-xl border p-4">
                        <p className="font-semibold">{l.item_name}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatIndianNumber(l.quantity)} {l.unit} × {formatIndianNumber(l.rate)}{" "}
                          {active.currency}
                        </p>
                        {colourText(l.colours) && (
                          <p className="mt-1 text-xs">{colourText(l.colours)}</p>
                        )}
                        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                          <p>Goods {formatRupees(l.base_amount)}</p>
                          <p>Initial extras {formatRupees(l.allocated_extra)}</p>
                          <p>Later extras {formatRupees(later)}</p>
                          <p className="font-bold text-primary">
                            Landed / unit{" "}
                            {formatRupees((l.base_amount + l.allocated_extra + later) / l.quantity)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                  <section className="space-y-3">
                    <h3 className="font-semibold">Charge history</h3>
                    <div className="rounded-xl bg-secondary/30 p-3 text-xs">
                      Initial charges {formatRupees(num(active.initial_extra))}
                      {active.charges &&
                        typeof active.charges === "object" &&
                        !Array.isArray(active.charges) &&
                        Object.entries(active.charges).map(([k, v]) => (
                          <p key={k} className="mt-1 capitalize">
                            {k}: {formatRupees(Number(v))}
                          </p>
                        ))}
                    </div>
                    {detail.data.charges.map((c) => (
                      <div key={c.id} className="rounded-xl border p-3 text-xs">
                        <p className="font-semibold">
                          {formatRupees(c.amount)} ·{" "}
                          {new Date(c.created_at).toLocaleDateString("en-IN")} ·{" "}
                          {c.allocation_method}
                        </p>
                        <p className="mt-1">{c.notes || "Later bill"}</p>
                      </div>
                    ))}
                  </section>
                  <section className="space-y-3">
                    <h3 className="font-semibold">Payment history</h3>
                    {detail.data.payments.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        No payments recorded for this invoice.
                      </p>
                    )}
                    {detail.data.payments.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-3 rounded-xl border p-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold">
                            {formatRupees(p.amount)} · {dateText(p.payment_date)}
                            {p.deleted_at ? " · Deleted" : ""}
                          </p>
                          <p className="mt-1 text-muted-foreground">{p.notes}</p>
                        </div>
                        {(owner ||
                          canChangeEntry(
                            user?.id ?? "",
                            p.created_by,
                            p.created_at,
                            Boolean(access.data?.enabled),
                            permitted("payments") && permitted("delete_own"),
                            Date.now(),
                          )) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={archivePayment.isPending}
                            onClick={() => archivePayment.mutate(p)}
                          >
                            {p.deleted_at ? "Restore payment" : "Delete payment"}
                          </Button>
                        )}
                      </div>
                    ))}
                  </section>
                  <p className="rounded-xl bg-primary/5 p-4 text-xs leading-relaxed text-muted-foreground">
                    Invoice landed cost above is the full purchase cost per original unit. Current
                    item average cost also includes opening stock and other purchases. Later charges
                    increase positive remaining-stock value; when stock is zero, charges are
                    recorded but not capitalized. Correcting a rate here also corrects the profit on
                    goods already sold.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {!active.deleted_at && canChange(active, "edit_own") && (
                      <>
                        <Button
                          variant="outline"
                          onClick={edit}
                          disabled={detail.data.charges.length > 0}
                        >
                          <Pencil className="size-4" />
                          Edit purchase
                        </Button>
                        <Button variant="outline" onClick={() => setMode("charges")}>
                          Add charges
                        </Button>
                      </>
                    )}
                    {!active.deleted_at && permitted("payments") && (
                      <Button onClick={() => setMode("payment")}>Record payment</Button>
                    )}
                    {canChange(active, "delete_own") && (
                      <Button
                        variant="outline"
                        disabled={archive.isPending}
                        onClick={() => archive.mutate(active)}
                      >
                        <Archive className="size-4" />
                        {active.deleted_at ? "Restore purchase" : "Delete purchase"}
                      </Button>
                    )}
                  </div>
                  {detail.data.charges.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      Invoice lines are locked after later bills. Add charges without changing the
                      original invoice.
                    </p>
                  )}
                </>
              ) : mode === "charges" ? (
                <form
                  className="space-y-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addCharges.mutate();
                  }}
                >
                  <Charges
                    type={active.purchase_type === "import" ? "import" : "indian"}
                    values={lateCharges}
                    onChange={(k, n) => setLateCharges((prev) => ({ ...prev, [k]: n }))}
                    prefix="Later "
                  />
                  <Choice
                    label="Later charge split"
                    value={lateMethod}
                    onChange={(v) => setLateMethod(v as AllocationMethod)}
                    options={[
                      ["value", "Value"],
                      ["quantity", "Quantity"],
                      ["manual", "Manual split"],
                    ]}
                  />
                  {lateMethod === "manual" &&
                    detail.data.lines.map((l) => (
                      <Field key={l.id} label={`${l.item_name} split (₹)`}>
                        <Input
                          aria-label={`${l.item_name} split (₹)`}
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          value={manual[l.id] ?? 0}
                          onChange={(e) =>
                            setManual((prev) => ({ ...prev, [l.id]: Number(e.target.value) }))
                          }
                        />
                      </Field>
                    ))}
                  <Field label="Later charge notes">
                    <Textarea
                      aria-label="Later charge notes"
                      value={lateNotes}
                      onChange={(e) => setLateNotes(e.target.value)}
                    />
                  </Field>
                  <p className="rounded-xl bg-primary/5 p-4 font-bold">
                    Additional charges {formatRupees(totalCharges(lateCharges))}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    The full allocated bill increases the value of positive remaining stock now;
                    earlier sales keep their cost. Supplier dues are unchanged.
                  </p>
                  <div className="flex gap-3">
                    <Button type="button" variant="outline" onClick={() => setMode("details")}>
                      Back to details
                    </Button>
                    <Button
                      type="submit"
                      disabled={addCharges.isPending || totalCharges(lateCharges) <= 0}
                    >
                      Save charges
                    </Button>
                  </div>
                </form>
              ) : (
                <form
                  className="space-y-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    payment.mutate();
                  }}
                >
                  <Field label="Payment date">
                    <Input
                      aria-label="Payment date"
                      type="date"
                      required
                      max={today()}
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                    />
                  </Field>
                  <Field label="Amount paid (₹)">
                    <Input
                      aria-label="Amount paid (₹)"
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(Number(e.target.value))}
                    />
                  </Field>
                  <Field label="Payment notes">
                    <Textarea
                      aria-label="Payment notes"
                      value={payNotes}
                      onChange={(e) => setPayNotes(e.target.value)}
                    />
                  </Field>
                  <p className="text-xs text-muted-foreground">
                    Pending invoice {formatRupees(num(active.pending_amount))}. An overpayment is
                    shown as supplier credit. Do not record this payment again in Entries.
                  </p>
                  <div className="flex gap-3">
                    <Button type="button" variant="outline" onClick={() => setMode("details")}>
                      Back to details
                    </Button>
                    <Button type="submit" disabled={payment.isPending}>
                      Save payment
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
      <Dialog open={viewOpen} onOpenChange={setViewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save purchase view</DialogTitle>
            <DialogDescription>
              Keep this search, filters, tab and sorting ready for next time.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveView.mutate();
            }}
          >
            <Field label="View name">
              <Input
                aria-label="View name"
                required
                maxLength={80}
                value={viewName}
                onChange={(e) => setViewName(e.target.value)}
              />
            </Field>
            <Button type="submit" disabled={saveView.isPending || !viewName.trim()}>
              Save named view
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
