import { useState, type FormEvent } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Pencil, Archive, ReceiptText } from "lucide-react";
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
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { useDebouncedSearchText, useDebouncedValue } from "@/hooks/use-debounced-search";
import { loadAccess } from "@/lib/stockbook-access";
import { entryKinds, entryTotal, canChangeEntry, type EntryKind } from "@/lib/stockbook-entries";
import { formatRupees, formatIndianNumber, formatUnit } from "@/lib/stockbook";
import type { Tables } from "@/integrations/supabase/types";

type Entry = Tables<"trading_entries">;
// Names come from joined tables. Staff cannot read those tables directly, so they may be missing.
type EntryRow = Entry & {
  items?: { name: string; unit: string } | null;
  customers?: { name: string } | null;
  suppliers?: { name: string } | null;
};
const ENTRY_COLUMNS_WITH_NAMES = "*, items(name,unit), customers(name), suppliers(name)";
type EntrySearch = { q: string; kind: string; status: string; sort: string; page: number };
function RecordPicker({
  type,
  value,
  onChange,
}: {
  type: "item" | "customer" | "supplier";
  value: string;
  onChange: (value: string) => void;
}) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  // Wait for a pause in typing before asking the database; stock lookups are the heaviest call.
  const debouncedQ = useDebouncedValue(q, 300);
  const result = useQuery({
    queryKey: ["stockbook", "entry-picker", type, debouncedQ, page],
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: async () => {
      const args = { p_query: debouncedQ, p_offset: page * 25 };
      const r =
        type === "item"
          ? await supabase.rpc("stockbook_stock", args)
          : type === "customer"
            ? await supabase.rpc("stockbook_customer_balances", args)
            : await supabase.rpc("stockbook_supplier_names", args);
      if (r.error) throw r.error;
      return r.data;
    },
  });
  const label = type === "item" ? "Item" : type === "customer" ? "Customer" : "Supplier";
  return (
    <div className="space-y-2">
      <Label htmlFor={`entry-${type}`}>{label}</Label>
      <Input
        aria-label={`Find ${type}`}
        placeholder={`Find ${type} by name`}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(0);
        }}
      />
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={`entry-${type}`}>
          <SelectValue placeholder={`Choose ${type}`} />
        </SelectTrigger>
        <SelectContent>
          {result.data?.map((r) => (
            <SelectItem key={r.id} value={r.id}>
              {r.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {result.isError && <p className="text-xs text-destructive">Options could not load.</p>}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={page === 0}
          onClick={() => setPage(page - 1)}
        >
          Previous {type}s
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={(result.data?.length ?? 0) < 25}
          onClick={() => setPage(page + 1)}
        >
          More {type}s
        </Button>
      </div>
    </div>
  );
}
export function EntriesPage({
  search,
  onSearchChange,
}: {
  search: EntrySearch;
  onSearchChange: (next: Partial<EntrySearch>) => void;
}) {
  const { user } = useStockbookAuth();
  const qc = useQueryClient();
  const [searchText, setSearchText] = useDebouncedSearchText(search.q, (q) =>
    onSearchChange({ q, page: 1 }),
  );
  const access = useQuery({
    queryKey: ["stockbook", "access", user?.id],
    queryFn: loadAccess,
    staleTime: 60_000,
  });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [kind, setKind] = useState<EntryKind>("sales");
  const [item, setItem] = useState("");
  const [customer, setCustomer] = useState("");
  const [supplier, setSupplier] = useState("");
  const [party, setParty] = useState("customer");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [quantity, setQuantity] = useState("1");
  const [rate, setRate] = useState("");
  const [expense, setExpense] = useState("0");
  const [payment, setPayment] = useState("");
  const [notes, setNotes] = useState("");
  const permissions =
    access.data?.permissions &&
    typeof access.data.permissions === "object" &&
    !Array.isArray(access.data.permissions)
      ? access.data.permissions
      : {};
  const owner = access.data?.role === "owner";
  const permitted = entryKinds.filter((k) => owner || permissions[k] === true);
  const rows = useQuery({
    queryKey: ["stockbook", "entries", search],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const load = async (columns: string) => {
        let r = supabase.from("trading_entries").select(columns, { count: "exact" });
        r =
          search.status === "archived" ? r.not("deleted_at", "is", null) : r.is("deleted_at", null);
        if (entryKinds.includes(search.kind as EntryKind)) r = r.eq("kind", search.kind);
        if (search.q.trim()) r = r.ilike("notes", `%${search.q.replaceAll("%", "")}%`);
        const from = Math.max(0, search.page - 1) * 25;
        return r
          .order("created_at", { ascending: search.sort === "oldest" })
          .order("id")
          .range(from, from + 24);
      };
      // Try with item/customer/supplier names; if that is not allowed, still show the entries.
      let result = await load(ENTRY_COLUMNS_WITH_NAMES);
      if (result.error) result = await load("*");
      if (result.error) throw result.error;
      return { rows: result.data as unknown as EntryRow[], count: result.count ?? 0 };
    },
  });
  async function invalidate() {
    await qc.invalidateQueries({ queryKey: ["stockbook"] });
  }
  const save = useMutation({
    mutationFn: async () => {
      const hasItem = kind !== "payments";
      const usesParty = kind !== "adjustments";
      if (hasItem && !item) throw new Error("Choose an item.");
      const customerId =
        usesParty && (kind === "sales" || (kind !== "purchases" && party === "customer"))
          ? customer
          : null;
      const supplierId =
        usesParty && (kind === "purchases" || (kind !== "sales" && party === "supplier"))
          ? supplier
          : null;
      if (usesParty && !customerId && !supplierId)
        throw new Error("Choose a customer or supplier.");
      const data = {
        kind,
        item_id: hasItem ? item : null,
        customer_id: customerId,
        supplier_id: supplierId,
        quantity: hasItem ? Number(quantity) : 0,
        rate: hasItem ? Number(rate || 0) : 0,
        landed_expense: kind === "purchases" ? Number(expense) : 0,
        payment_amount: kind === "payments" ? Number(payment) : 0,
        direction: kind === "returns" ? (party === "customer" ? "in" : "out") : direction,
        notes,
      };
      const r = editing
        ? await supabase
            .from("trading_entries")
            .update(data)
            .eq("id", editing.id)
            .select("id")
            .single()
        : await supabase.from("trading_entries").insert(data).select("id").single();
      if (r.error) throw r.error;
      return r.data;
    },
    onSuccess: async () => {
      setOpen(false);
      toast.success("Entry saved. Stock and balances updated.");
      await invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const archive = useMutation({
    mutationFn: async (row: Entry) => {
      const r = await supabase
        .from("trading_entries")
        .update({ deleted_at: row.deleted_at ? null : new Date().toISOString() })
        .eq("id", row.id)
        .select("id")
        .single();
      if (r.error) throw r.error;
    },
    onSuccess: async () => {
      toast.success("Entry archive status updated.");
      await invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  function show(row: Entry | null) {
    setEditing(row);
    setKind((row?.kind as EntryKind) ?? permitted[0] ?? "sales");
    setItem(row?.item_id ?? "");
    setCustomer(row?.customer_id ?? "");
    setSupplier(row?.supplier_id ?? "");
    setParty(row?.supplier_id ? "supplier" : "customer");
    setDirection((row?.direction as "in" | "out") ?? "in");
    setQuantity(String(row?.quantity ?? 1));
    setRate(String(row?.rate ?? ""));
    setExpense(String(row?.landed_expense ?? 0));
    setPayment(String(row?.payment_amount ?? ""));
    setNotes(row?.notes ?? "");
    setOpen(true);
  }
  const total = entryTotal(
    kind,
    Number(quantity),
    Number(rate || 0),
    Number(expense || 0),
    Number(payment || 0),
  );
  function submit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }
  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-primary">
            <ReceiptText className="size-4" /> Daily trading
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold">Entries</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Sales, purchases, payments, returns and adjustments. Each stock entry records one item.
          </p>
        </div>
        <Button disabled={!permitted.length} onClick={() => show(null)}>
          <Plus className="size-4" /> Add entry
        </Button>
      </header>
      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <Input
          aria-label="Search entry notes"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Search entry notes"
        />
        <Select value={search.kind} onValueChange={(kind) => onSearchChange({ kind, page: 1 })}>
          <SelectTrigger aria-label="Filter entry type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All entry types</SelectItem>
            {entryKinds.map((k) => (
              <SelectItem key={k} value={k}>
                {k}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={search.status}
          onValueChange={(status) => onSearchChange({ status, page: 1 })}
        >
          <SelectTrigger aria-label="Entry status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Active entries</SelectItem>
            <SelectItem value="archived">Archived entries</SelectItem>
          </SelectContent>
        </Select>
        <Select value={search.sort} onValueChange={(sort) => onSearchChange({ sort, page: 1 })}>
          <SelectTrigger aria-label="Sort entries">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Newest first</SelectItem>
            <SelectItem value="oldest">Oldest first</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {rows.isError && <p role="alert">Entries could not be loaded.</p>}
      {rows.isLoading && <p>Loading entries…</p>}
      <div className="space-y-3">
        {rows.data?.rows.map((row) => {
          const own = user?.id === row.created_by;
          const allow = (key: string) =>
            owner ||
            canChangeEntry(
              user?.id ?? "",
              row.created_by,
              row.created_at,
              Boolean(access.data?.enabled),
              permissions[key] === true && permissions[row.kind] === true,
              Date.now(),
            );
          return (
            <section
              key={row.id}
              className="rounded-xl border bg-card p-4"
              aria-label={`Entry ${row.notes || row.id}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-primary">
                    {row.kind} · {own ? "Your entry" : "Workspace entry"}{" "}
                    {row.deleted_at ? "· Archived" : ""}
                  </p>
                  <p className="mt-2 font-semibold">
                    {[row.items?.name, row.customers?.name ?? row.suppliers?.name]
                      .filter(Boolean)
                      .join(" · ") ||
                      row.notes ||
                      "No notes"}
                  </p>
                  {row.notes && (row.items?.name || row.customers?.name || row.suppliers?.name) && (
                    <p className="mt-1 text-xs text-muted-foreground">{row.notes}</p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Date(row.created_at).toLocaleString("en-IN")} ·{" "}
                    {row.kind === "payments"
                      ? row.direction === "in"
                        ? "Received"
                        : "Paid"
                      : `${formatIndianNumber(row.quantity)} ${
                          row.items?.unit ? formatUnit(row.items.unit, row.quantity) : "units"
                        } · ${formatRupees(row.rate)} per unit`}
                  </p>
                  {row.kind === "purchases" && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Landed expense: {formatRupees(row.landed_expense)} · Landed cost per unit:{" "}
                      {formatRupees(row.rate + row.landed_expense / row.quantity)}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="mr-2 font-bold">{formatRupees(row.total_amount ?? 0)}</span>
                  {!row.deleted_at && allow("edit_own") && (
                    <Button variant="outline" size="sm" onClick={() => show(row)}>
                      <Pencil className="size-3" />
                      Edit
                    </Button>
                  )}
                  {allow("delete_own") && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={archive.isPending}
                      onClick={() => archive.mutate(row)}
                    >
                      <Archive className="size-3" />
                      {row.deleted_at ? "Restore" : "Archive"}
                    </Button>
                  )}
                </div>
              </div>
            </section>
          );
        })}
        {rows.data?.rows.length === 0 && (
          <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
            No entries match this view.
          </p>
        )}
      </div>
      <div className="mt-5 flex items-center gap-3">
        <Button
          variant="outline"
          disabled={search.page <= 1}
          onClick={() => onSearchChange({ page: search.page - 1 })}
        >
          Previous entries
        </Button>
        <span className="text-xs text-muted-foreground">{rows.data?.count ?? 0} entries</span>
        <Button
          variant="outline"
          disabled={search.page * 25 >= (rows.data?.count ?? 0)}
          onClick={() => onSearchChange({ page: search.page + 1 })}
        >
          Next entries
        </Button>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Staff can edit or archive only their own entries within 24 hours, when the owner permits it.
        Archives reverse their stock and balance effects.
      </p>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="overflow-y-auto p-6 sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{editing ? "Edit entry" : "Add entry"}</SheetTitle>
            <SheetDescription>
              Use the item's buying/selling unit. Enter the actual rate for this transaction.
            </SheetDescription>
          </SheetHeader>
          <form onSubmit={submit} className="mt-6 space-y-5">
            <div>
              <Label htmlFor="entry-kind">Entry type</Label>
              <Select
                value={kind}
                disabled={Boolean(editing)}
                onValueChange={(v) => setKind(v as EntryKind)}
              >
                <SelectTrigger id="entry-kind" className="mt-2">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {permitted.map((k) => (
                    <SelectItem key={k} value={k}>
                      {k}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {kind !== "payments" && <RecordPicker type="item" value={item} onChange={setItem} />}{" "}
            {(kind === "payments" || kind === "returns") && (
              <div>
                <Label htmlFor="entry-party">Party type</Label>
                <Select value={party} onValueChange={setParty}>
                  <SelectTrigger id="entry-party">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="customer">Customer</SelectItem>
                    <SelectItem value="supplier">Supplier</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {kind === "sales" ||
            ((kind === "payments" || kind === "returns") && party === "customer") ? (
              <RecordPicker type="customer" value={customer} onChange={setCustomer} />
            ) : kind === "purchases" ||
              ((kind === "payments" || kind === "returns") && party === "supplier") ? (
              <RecordPicker type="supplier" value={supplier} onChange={setSupplier} />
            ) : null}
            {(kind === "payments" || kind === "adjustments") && (
              <div>
                <Label htmlFor="entry-direction">Direction</Label>
                <Select value={direction} onValueChange={(v) => setDirection(v as "in" | "out")}>
                  <SelectTrigger id="entry-direction">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="in">
                      {kind === "payments" ? "Money received" : "Stock in"}
                    </SelectItem>
                    <SelectItem value="out">
                      {kind === "payments" ? "Money paid" : "Stock out"}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {kind !== "payments" && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="entry-quantity">Quantity</Label>
                  <Input
                    id="entry-quantity"
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    required
                    className="mt-2"
                  />
                </div>
                {kind !== "adjustments" && (
                  <div>
                    <Label htmlFor="entry-rate">
                      {kind === "purchases"
                        ? "Purchase cost per unit"
                        : "Transaction rate per unit"}
                    </Label>
                    <Input
                      id="entry-rate"
                      type="number"
                      min="0"
                      step="0.01"
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      required
                      className="mt-2"
                    />
                  </div>
                )}
              </div>
            )}
            {kind === "purchases" && (
              <div>
                <Label htmlFor="entry-expense">Total landed expense</Label>
                <Input
                  id="entry-expense"
                  type="number"
                  min="0"
                  step="0.01"
                  value={expense}
                  onChange={(e) => setExpense(e.target.value)}
                  required
                  className="mt-2"
                />
              </div>
            )}
            {kind === "payments" && (
              <div>
                <Label htmlFor="entry-payment">Payment amount</Label>
                <Input
                  id="entry-payment"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={payment}
                  onChange={(e) => setPayment(e.target.value)}
                  required
                  className="mt-2"
                />
              </div>
            )}
            <div>
              <Label htmlFor="entry-notes">Entry notes</Label>
              <Input
                id="entry-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-2"
              />
            </div>
            <div className="rounded-xl bg-secondary p-4">
              <p className="text-xs text-muted-foreground">
                {kind === "adjustments" ? "Stock movement only" : "Entry total"}
              </p>
              <p className="mt-1 font-display text-2xl font-bold">{formatRupees(total)}</p>
              {kind === "purchases" && Number(quantity) > 0 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Landed cost per unit:{" "}
                  {formatRupees(Number(rate || 0) + Number(expense || 0) / Number(quantity))}
                </p>
              )}
            </div>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save entry"}
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
}
