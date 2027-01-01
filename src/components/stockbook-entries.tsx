import { useState, type FormEvent } from "react";
import { RecordPicker } from "@/components/stockbook-record-picker";
import { Link } from "@tanstack/react-router";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SearchInput } from "@/components/search-input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Pencil, Archive, Printer, ReceiptText, Trash2 } from "lucide-react";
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
import { loadAccess } from "@/lib/stockbook-access";
import {
  canChangeEntry,
  cleanSearch,
  entryAmount,
  entryKindLabels,
  addableKinds,
  chargeLabels,
  entryKinds,
  entryTotal,
  gstSlabs,
  indiaToday,
  isMoneyOnly,
  newBillNumber,
  readBillLines,
  readPaymentDiscount,
  roundPaise,
  salesmanKinds,
  type BillLine,
  type EntryKind,
} from "@/lib/stockbook-entries";
import { periodOf } from "@/lib/stockbook-analytics";
import { fetchAllRows } from "@/lib/stockbook-fetch-all";
import { customerActivity } from "@/lib/stockbook-sales-assist";
import { printInvoice } from "@/lib/stockbook-invoice-print";
import { billGstPreview } from "@/lib/stockbook-invoice";
import { formatRupees, formatIndianNumber } from "@/lib/stockbook";
import type { Tables } from "@/integrations/supabase/types";

type Entry = Tables<"trading_entries">;
type EntryNames = {
  item_name: string | null;
  item_unit: string | null;
  customer_name: string | null;
  supplier_name: string | null;
  salesman_name: string | null;
};
type EntryWithNames = Entry & { names?: EntryNames | undefined };
function entryNames(row: EntryWithNames) {
  const party = row.names?.customer_name ?? row.names?.supplier_name;
  return [row.names?.item_name, party].filter(Boolean).join(" · ");
}
const dateLabel = (date: string) => periodOf(date, "day").label;
type EntrySearch = { q: string; kind: string; status: string; sort: string; page: number };
export function EntriesPage({
  search,
  onSearchChange,
}: {
  search: EntrySearch;
  onSearchChange: (next: Partial<EntrySearch>) => void;
}) {
  const { user } = useStockbookAuth();
  const qc = useQueryClient();
  const access = useQuery({ queryKey: ["stockbook", "access", user?.id], queryFn: loadAccess });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EntryWithNames | null>(null);
  const editingNames = editing?.names;
  const [kind, setKind] = useState<EntryKind>("sales");
  const [entryDate, setEntryDate] = useState(indiaToday());
  const [salesman, setSalesman] = useState("");
  const [billNo, setBillNo] = useState("");
  const [withGst, setWithGst] = useState(false);
  const [transport, setTransport] = useState("");
  const [bilty, setBilty] = useState("");
  const [hamali, setHamali] = useState("");
  const [freight, setFreight] = useState("");
  const [other, setOther] = useState("");
  const [otherNote, setOtherNote] = useState("");
  const [discount, setDiscount] = useState("");
  const [lines, setLines] = useState<BillLine[]>([{ item: "", quantity: "1", rate: "" }]);
  const [customer, setCustomer] = useState("");
  const [supplier, setSupplier] = useState("");
  const [party, setParty] = useState("customer");
  const [direction, setDirection] = useState<"in" | "out">("in");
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
  // Purchases are entered on the Purchases page (with charges and supplier bills), not here.
  const permitted = addableKinds.filter(
    (k) => k !== "purchases" && (owner || permissions[k] === true),
  );
  const canDiscount = owner || permissions["discounts"] === true;
  const rows = useQuery({
    queryKey: ["stockbook", "entries", search],
    enabled: access.isSuccess,
    queryFn: async () => {
      let r = supabase.from("trading_entries").select("*", { count: "exact" });
      r = search.status === "archived" ? r.not("deleted_at", "is", null) : r.is("deleted_at", null);
      if (entryKinds.includes(search.kind as EntryKind)) r = r.eq("kind", search.kind);
      const q = cleanSearch(search.q);
      if (q) r = r.or(`notes.ilike.%${q}%,bill_no.ilike.%${q}%`);
      const ascending = search.sort === "oldest";
      const result = await r
        .order("entry_date", { ascending })
        .order("created_at", { ascending })
        .order("id")
        .range(Math.max(0, search.page - 1) * 25, Math.max(0, search.page - 1) * 25 + 24);
      if (result.error) throw result.error;
      // Names come from a database function that staff may use too (no phone or other details).
      const ids = result.data.map((row) => row.id);
      const names = ids.length ? await supabase.rpc("stockbook_entry_names", { p_ids: ids }) : null;
      const byId = new Map((names?.data ?? []).map((n) => [n.id, n]));
      return {
        rows: result.data.map((row): EntryWithNames => ({ ...row, names: byId.get(row.id) })),
        count: result.count ?? 0,
      };
    },
  });
  const salesmen = useQuery({
    queryKey: ["stockbook", "salesman-names"],
    enabled: access.isSuccess,
    queryFn: async () => {
      const r = await supabase.rpc("stockbook_salesman_names");
      if (r.error) throw r.error;
      return r.data;
    },
  });
  // What the chosen customer owes now, for payments (worked out from their entries).
  const balance = useQuery({
    queryKey: ["stockbook", "customer-balance", customer],
    enabled: open && kind === "payments" && party === "customer" && Boolean(customer),
    queryFn: async () => {
      const all = await fetchAllRows((from, to) =>
        supabase
          .from("trading_entries")
          .select(
            "id,kind,item_id,customer_id,supplier_id,quantity,total_amount,payment_amount,direction,created_at,entry_date,bill_no,gst_amount,gst_rate,with_gst,charge_type",
          )
          .eq("customer_id", customer)
          .is("deleted_at", null)
          .order("id")
          .range(from, to),
      );
      return customerActivity(all).get(customer)?.outstanding ?? 0;
    },
  });
  const takesDiscount =
    !editing && canDiscount && kind === "payments" && party === "customer" && direction === "in";
  const balanceAfter = roundPaise(
    (balance.data ?? 0) - Number(payment || 0) - (takesDiscount ? Number(discount || 0) : 0),
  );
  async function invalidate() {
    await qc.invalidateQueries({ queryKey: ["stockbook"] });
  }
  const save = useMutation({
    mutationFn: async () => {
      const hasItem = !isMoneyOnly(kind);
      const usesParty = kind !== "adjustments";
      const customerOnly =
        kind === "sales" ||
        kind === "discounts" ||
        kind === "write_offs" ||
        kind === "sale_charges";
      const customerId =
        usesParty && (customerOnly || (kind !== "purchases" && party === "customer"))
          ? customer
          : null;
      const supplierId =
        usesParty && !customerOnly && (kind === "purchases" || party === "supplier")
          ? supplier
          : null;
      if (usesParty && !customerId && !supplierId)
        throw new Error(customerOnly ? "Choose a customer." : "Choose a customer or supplier.");
      if (kind === "balance_adjustments" && notes.trim().length < 3)
        throw new Error("Write the reason for this adjustment in the notes.");
      if (!entryDate || entryDate > indiaToday())
        throw new Error("Choose a date that is not in the future.");
      const read = hasItem
        ? readBillLines(lines)
        : { lines: [{ item_id: null, quantity: 0, rate: 0 }] };
      if ("error" in read) throw new Error(read.error);
      const amount = Number(payment);
      if (!hasItem && !(amount > 0)) throw new Error("Enter an amount above 0.");
      const takesSalesman =
        salesmanKinds.includes(kind) && (kind !== "returns" || party === "customer");
      const takesGst =
        kind === "sales" || kind === "sale_charges" || (kind === "returns" && party === "customer");
      const hamaliAmount = kind === "sales" && !editing ? Number(hamali || 0) : 0;
      const freightAmount = kind === "sales" && !editing ? Number(freight || 0) : 0;
      const otherAmount = kind === "sales" && !editing ? Number(other || 0) : 0;
      if (hamaliAmount < 0 || freightAmount < 0 || otherAmount < 0)
        throw new Error("Hamali, freight and other charges cannot be negative.");
      const hasCharges = hamaliAmount > 0 || freightAmount > 0 || otherAmount > 0;
      const bill =
        billNo.trim() ||
        (!editing && kind === "sales" && (read.lines.length > 1 || hasCharges)
          ? newBillNumber(entryDate)
          : "");
      const transportFields =
        kind === "sales" || kind === "sale_charges"
          ? { transport_name: transport.trim(), bilty_no: bilty.trim() }
          : { transport_name: "", bilty_no: "" };
      const base = {
        kind,
        entry_date: entryDate,
        salesman_id: takesSalesman && salesman ? salesman : null,
        bill_no: bill || null,
        // The database adds GST at each item's rate when this is on (sales and customer returns).
        with_gst: takesGst && withGst,
        customer_id: customerId,
        supplier_id: supplierId,
        landed_expense: kind === "purchases" ? Number(expense) : 0,
        payment_amount: hasItem ? 0 : amount,
        direction:
          kind === "returns"
            ? party === "customer"
              ? "in"
              : "out"
            : kind === "discounts" || kind === "write_offs"
              ? "in"
              : kind === "sale_charges"
                ? "out"
                : direction,
        notes,
        ...transportFields,
      };
      const rowsToSave: Record<string, unknown>[] = read.lines.map((l) => ({ ...base, ...l }));
      // Hamali, freight and other charges go on the same bill, billed to the customer.
      const charge = (type: "hamali" | "freight" | "other", value: number, note = "") => ({
        ...base,
        kind: "sale_charges",
        item_id: null,
        quantity: 0,
        rate: 0,
        payment_amount: value,
        direction: "out",
        salesman_id: null,
        charge_type: type,
        notes: note,
      });
      if (hamaliAmount > 0) rowsToSave.push(charge("hamali", hamaliAmount));
      if (freightAmount > 0) rowsToSave.push(charge("freight", freightAmount));
      if (otherAmount > 0)
        rowsToSave.push(charge("other", otherAmount, otherNote.trim().slice(0, 60)));
      // A discount typed with the payment is its own entry, saved together with it.
      let discountAmount = 0;
      if (takesDiscount && discount.trim()) {
        const read = readPaymentDiscount(discount, amount, balance.data);
        if ("error" in read) throw new Error(read.error);
        discountAmount = read.discount;
      }
      if (discountAmount > 0)
        rowsToSave.push({
          ...base,
          kind: "discounts",
          direction: "in",
          payment_amount: discountAmount,
          notes: notes ? `Discount with payment: ${notes}` : "Discount with payment",
        });
      // All lines of a bill go in one request, so they are saved together or not at all.
      const r = editing
        ? await supabase
            .from("trading_entries")
            .update(rowsToSave[0] as never)
            .eq("id", editing.id)
            .select("id")
        : await supabase
            .from("trading_entries")
            .insert(rowsToSave as never)
            .select("id");
      if (r.error) throw r.error;
      return { count: read.lines.length, bill, discountAmount };
    },
    onSuccess: async ({ count, bill, discountAmount }) => {
      setOpen(false);
      toast.success(
        discountAmount > 0
          ? `Payment saved, with ${formatRupees(discountAmount)} discount.`
          : count > 1 || bill
            ? `Bill ${bill} saved.`
            : "Entry saved. Stock and balances updated.",
      );
      await invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  // Delete hides the entry and reverses its stock and balance effect; it can be restored later.
  const archive = useMutation({
    mutationFn: async ({ row, wholeBill }: { row: Entry; wholeBill: boolean }) => {
      const restoring = Boolean(row.deleted_at);
      const stamp = restoring ? null : new Date().toISOString();
      let q = supabase.from("trading_entries").update({ deleted_at: stamp });
      if (wholeBill && row.bill_no) {
        // A whole bill: its goods and its hamali / freight, for the same customer.
        q = q.eq("bill_no", row.bill_no).in("kind", ["sales", "sale_charges"]);
        if (row.customer_id) q = q.eq("customer_id", row.customer_id);
        q = restoring ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
      } else {
        q = q.eq("id", row.id);
      }
      const r = await q.select("id");
      if (r.error) throw r.error;
      if (!r.data.length) throw new Error("Nothing was changed. You may not have permission.");
      return { restoring, count: r.data.length };
    },
    onSuccess: async ({ restoring, count }) => {
      setConfirm(null);
      toast.success(
        restoring
          ? `${count > 1 ? `${count} entries` : "Entry"} restored.`
          : `${count > 1 ? `${count} entries` : "Entry"} deleted. Stock and balances updated. You can restore from "Deleted entries".`,
      );
      await invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const [confirm, setConfirm] = useState<EntryWithNames | null>(null);
  function show(row: EntryWithNames | null) {
    setEditing(row);
    setKind((row?.kind as EntryKind) ?? permitted[0] ?? "sales");
    setEntryDate(row?.entry_date ?? indiaToday());
    setSalesman(row?.salesman_id ?? "");
    setBillNo(row?.bill_no ?? "");
    setWithGst(row?.with_gst ?? false);
    setTransport(row?.transport_name ?? "");
    setBilty(row?.bilty_no ?? "");
    setHamali("");
    setFreight("");
    setOther("");
    setOtherNote("");
    setDiscount("");
    setLines([
      {
        item: row?.item_id ?? "",
        quantity: String(row?.quantity || 1),
        rate: row ? String(row.rate) : "",
        gst: row?.gst_rate_manual ? String(row.gst_rate) : "",
      },
    ]);
    setCustomer(row?.customer_id ?? "");
    setSupplier(row?.supplier_id ?? "");
    setParty(row?.supplier_id ? "supplier" : "customer");
    setDirection((row?.direction as "in" | "out") ?? "in");
    setExpense(String(row?.landed_expense ?? 0));
    setPayment(row && isMoneyOnly(row.kind as EntryKind) ? String(row.payment_amount) : "");
    setNotes(row?.notes ?? "");
    setOpen(true);
  }
  // Pre-fill the customer's usual salesman when none is chosen yet.
  async function chooseCustomer(id: string) {
    setCustomer(id);
    setDiscount("");
    if (!id) return;
    // A new sale is a GST bill when the customer has a GSTIN; you can still switch it.
    if (!editing && (kind === "sales" || kind === "returns")) {
      const g = await supabase.rpc("stockbook_customer_has_gstin", { p_customer: id });
      if (!g.error) setWithGst(g.data === true);
    }
    if (salesman) return;
    const r = await supabase.rpc("stockbook_customer_salesman", { p_customer: id });
    if (!r.error && r.data) setSalesman(r.data);
  }
  const updateLine = (n: number, patch: Partial<BillLine>) =>
    setLines((all) => all.map((l, i) => (i === n ? { ...l, ...patch } : l)));
  // Item GST rates for the preview. Only the owner can read items; staff see GST after saving.
  const lineItemIds = [...new Set(lines.map((l) => l.item).filter(Boolean))].sort();
  const itemRates = useQuery({
    queryKey: ["stockbook", "item-gst-rates", lineItemIds],
    enabled: open && owner && withGst && lineItemIds.length > 0,
    queryFn: async () => {
      const r = await supabase.from("items").select("id,gst_rate").in("id", lineItemIds);
      if (r.error) throw r.error;
      return new Map(r.data.map((i) => [i.id, Number(i.gst_rate)]));
    },
  });
  const gstPreview =
    withGst && (kind === "sales" || kind === "returns") && owner
      ? billGstPreview(
          lines.map((l) => ({
            value: Number(l.quantity || 0) * Number(l.rate || 0),
            gstRate: l.gst ? Number(l.gst) : l.item ? itemRates.data?.get(l.item) : undefined,
          })),
          kind === "sales" && !editing
            ? Number(hamali || 0) + Number(freight || 0) + Number(other || 0)
            : 0,
        )
      : null;
  const billTotal = lines.reduce(
    (sum, l) => sum + Number(l.quantity || 0) * Number(l.rate || 0),
    0,
  );
  const firstLine = lines[0] ?? { item: "", quantity: "0", rate: "0" };
  const total =
    kind === "sales"
      ? billTotal + (editing ? 0 : Number(hamali || 0) + Number(freight || 0) + Number(other || 0))
      : entryTotal(
          kind,
          Number(firstLine.quantity),
          Number(firstLine.rate || 0),
          Number(expense || 0),
          Number(payment || 0),
        );
  const credit = useQuery({
    queryKey: ["stockbook", "customer-credit", customer],
    enabled: kind === "sales" && Boolean(customer) && !editing,
    queryFn: async () => {
      const r = await supabase.rpc("stockbook_customer_credit", { p_customer: customer });
      if (r.error) throw r.error;
      return r.data[0] ?? null;
    },
  });
  const creditLimit = Number(credit.data?.credit_limit ?? 0);
  const outstandingNow = Number(credit.data?.outstanding ?? 0);
  const afterBill = outstandingNow + (gstPreview?.known ? gstPreview.total : total);
  const overLimit =
    kind === "sales" && !editing && creditLimit > 0 && total > 0 && afterBill > creditLimit;
  const showSalesman = salesmanKinds.includes(kind) && (kind !== "returns" || party === "customer");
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
            Sales bills (one or more items), purchases, payments, returns, adjustments, discounts
            and write-offs.
          </p>
        </div>
        <Button disabled={!permitted.length} onClick={() => show(null)}>
          <Plus className="size-4" /> Add entry
        </Button>
      </header>
      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <SearchInput
          aria-label="Search notes or bill number"
          value={search.q}
          onCommit={(q) => onSearchChange({ q: q, page: 1 })}
          placeholder="Search notes or bill no."
        />
        <Select value={search.kind} onValueChange={(kind) => onSearchChange({ kind, page: 1 })}>
          <SelectTrigger aria-label="Filter entry type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All entry types</SelectItem>
            {entryKinds.map((k) => (
              <SelectItem key={k} value={k}>
                {entryKindLabels[k]}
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
            <SelectItem value="archived">Deleted entries</SelectItem>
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
                    {entryKindLabels[row.kind as EntryKind] ?? row.kind} ·{" "}
                    {own ? "Your entry" : "Workspace entry"} {row.deleted_at ? "· Deleted" : ""}
                  </p>
                  {entryNames(row) && <p className="mt-2 font-semibold">{entryNames(row)}</p>}
                  <p className={entryNames(row) ? "mt-1 text-sm" : "mt-2 font-semibold"}>
                    {row.notes || "No notes"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {dateLabel(row.entry_date)}
                    {row.bill_no && ` · Bill ${row.bill_no}`}
                    {row.kind === "sale_charges" &&
                      ` · ${chargeLabels[row.charge_type ?? ""] ?? "Charge"}`}
                    {row.transport_name && ` · ${row.transport_name}`}
                    {row.bilty_no && ` · Bilty ${row.bilty_no}`}
                    {row.with_gst &&
                      ` · incl. GST ${formatIndianNumber(row.gst_rate)}% (${formatRupees(row.gst_amount)})`}
                    {row.names?.salesman_name && ` · ${row.names.salesman_name}`} ·{" "}
                    {isMoneyOnly(row.kind as EntryKind)
                      ? row.kind === "payments"
                        ? row.direction === "in"
                          ? "Received"
                          : "Paid"
                        : row.kind === "sale_charges"
                          ? "Added to what the customer owes"
                          : row.kind === "balance_adjustments"
                            ? `${row.is_opening ? "Opening balance" : "Adjustment"}: ${
                                row.customer_id
                                  ? row.direction === "out"
                                    ? "customer owes more"
                                    : "customer owes less"
                                  : row.direction === "in"
                                    ? "you owe the supplier more"
                                    : "you owe the supplier less"
                              }`
                            : "Reduces what the customer owes"
                      : `${formatIndianNumber(row.quantity)} ${row.names?.item_unit ?? "units"} · ${formatRupees(row.rate)} per ${row.names?.item_unit ?? "unit"}`}
                  </p>
                  {row.entry_date !== indiaToday(Date.parse(row.created_at)) && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Recorded {new Date(row.created_at).toLocaleString("en-IN")}
                    </p>
                  )}
                  {row.kind === "purchases" && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Landed expense: {formatRupees(row.landed_expense)} · Landed cost per unit:{" "}
                      {formatRupees(row.rate + row.landed_expense / row.quantity)}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="mr-2 font-bold">{formatRupees(entryAmount(row))}</span>
                  {(row.kind === "sales" || row.kind === "sale_charges") && !row.deleted_at && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void printInvoice(row).catch((e: unknown) =>
                          toast.error(e instanceof Error ? e.message : "Invoice could not open."),
                        )
                      }
                    >
                      <Printer className="size-3" />
                      Invoice
                    </Button>
                  )}
                  {!row.deleted_at && allow("edit_own") && (
                    <Button variant="outline" size="sm" onClick={() => show(row)}>
                      <Pencil className="size-3" />
                      Edit
                    </Button>
                  )}
                  {allow("delete_own") &&
                    (row.deleted_at ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={archive.isPending}
                        onClick={() => archive.mutate({ row, wholeBill: false })}
                      >
                        <Archive className="size-3" />
                        Restore
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={archive.isPending}
                        onClick={() => setConfirm(row)}
                      >
                        <Trash2 className="size-3" />
                        Delete
                      </Button>
                    ))}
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
        Staff can edit or delete only their own entries within 24 hours, when the owner permits it.
        Deleting reverses an entry's stock and balance effect; deleted entries can be restored.
      </p>
      <AlertDialog open={Boolean(confirm)} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm
                ? `${entryKindLabels[confirm.kind as EntryKind] ?? confirm.kind}${entryNames(confirm) ? ` · ${entryNames(confirm)}` : ""} · ${formatRupees(entryAmount(confirm))}. `
                : ""}
              Its stock and balance effect is reversed. You can restore it later from &quot;Deleted
              entries&quot;.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-wrap gap-2">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            {confirm?.bill_no && (confirm.kind === "sales" || confirm.kind === "sale_charges") && (
              <Button
                variant="outline"
                disabled={archive.isPending}
                onClick={() => confirm && archive.mutate({ row: confirm, wholeBill: true })}
              >
                Delete whole bill {confirm.bill_no}
              </Button>
            )}
            <Button
              variant="destructive"
              disabled={archive.isPending}
              onClick={() => confirm && archive.mutate({ row: confirm, wholeBill: false })}
            >
              {confirm?.bill_no ? "Delete this line only" : "Delete"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
                  {(kind === "sale_charges" || kind === "purchases"
                    ? [...permitted, kind]
                    : permitted
                  ).map((k) => (
                    <SelectItem key={k} value={k}>
                      {entryKindLabels[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="entry-date">Date</Label>
                <Input
                  id="entry-date"
                  type="date"
                  max={indiaToday()}
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  required
                  className="mt-2"
                />
              </div>
              {(kind === "sales" ||
                kind === "discounts" ||
                kind === "write_offs" ||
                kind === "returns") && (
                <div>
                  <Label htmlFor="entry-bill">Bill no. (optional)</Label>
                  <Input
                    id="entry-bill"
                    value={billNo}
                    maxLength={40}
                    onChange={(e) => setBillNo(e.target.value)}
                    placeholder={
                      kind === "sales" && lines.length > 1 ? "Made for you if blank" : ""
                    }
                    className="mt-2"
                  />
                </div>
              )}
            </div>
            {kind === "sales" && !editing && entryDate < indiaToday() && (
              <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">
                Entering an old bill? Enter the <b>purchases</b> for that period first. A
                sale&apos;s cost is fixed when you save it, using the stock bought up to its date
                that is already in the app.
              </p>
            )}
            {(kind === "payments" || kind === "returns" || kind === "balance_adjustments") && (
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
            kind === "sale_charges" ||
            kind === "discounts" ||
            kind === "write_offs" ||
            ((kind === "payments" || kind === "returns" || kind === "balance_adjustments") &&
              party === "customer") ? (
              <RecordPicker
                type="customer"
                value={customer}
                selectedLabel={editingNames?.customer_name}
                onChange={(id) => void chooseCustomer(id)}
              />
            ) : kind === "purchases" ||
              ((kind === "payments" || kind === "returns" || kind === "balance_adjustments") &&
                party === "supplier") ? (
              <RecordPicker
                type="supplier"
                value={supplier}
                selectedLabel={editingNames?.supplier_name}
                onChange={setSupplier}
              />
            ) : null}
            {showSalesman && (
              <div>
                <Label htmlFor="entry-salesman">Salesman</Label>
                <Select
                  value={salesman || "none"}
                  onValueChange={(v) => setSalesman(v === "none" ? "" : v)}
                >
                  <SelectTrigger id="entry-salesman" className="mt-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No salesman</SelectItem>
                    {salesmen.data?.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {(kind === "sales" || (kind === "returns" && party === "customer")) && (
              <label className="flex items-start gap-3 rounded-xl border p-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={withGst}
                  onChange={(e) => setWithGst(e.target.checked)}
                />
                <span>
                  <span className="font-semibold">GST bill</span>
                  <span className="block text-xs text-muted-foreground">
                    GST is added on top of the rate, at each item&apos;s GST rate. Ticked
                    automatically when the customer has a GSTIN.
                  </span>
                </span>
              </label>
            )}
            {kind === "balance_adjustments" && (
              <div>
                <Label htmlFor="entry-balance-direction">Adjustment</Label>
                <Select value={direction} onValueChange={(v) => setDirection(v as "in" | "out")}>
                  <SelectTrigger id="entry-balance-direction" className="mt-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {party === "customer" ? (
                      <>
                        <SelectItem value="out">Customer owes more (debit)</SelectItem>
                        <SelectItem value="in">Customer owes less (credit)</SelectItem>
                      </>
                    ) : (
                      <>
                        <SelectItem value="in">I owe the supplier more (credit)</SelectItem>
                        <SelectItem value="out">I owe the supplier less (debit)</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-xs text-muted-foreground">
                  Write the reason in the notes below (required). For balances from before you
                  started using the app, use Opening balances instead.
                </p>
              </div>
            )}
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
            {!isMoneyOnly(kind) &&
              lines.map((line, n) => (
                <fieldset key={n} className="space-y-3 rounded-xl border p-3">
                  <legend className="px-1 text-xs font-semibold text-muted-foreground">
                    {lines.length > 1 ? `Item ${n + 1}` : "Item"}
                  </legend>
                  <RecordPicker
                    type="item"
                    value={line.item}
                    selectedLabel={n === 0 ? editingNames?.item_name : undefined}
                    onChange={(item) => updateLine(n, { item })}
                  />
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor={`entry-quantity-${n}`}>Quantity</Label>
                      <Input
                        id={`entry-quantity-${n}`}
                        type="number"
                        min="0.001"
                        step="0.001"
                        value={line.quantity}
                        onChange={(e) => updateLine(n, { quantity: e.target.value })}
                        required
                        className="mt-2"
                      />
                    </div>
                    {kind !== "adjustments" && (
                      <div>
                        <Label htmlFor={`entry-rate-${n}`}>
                          {kind === "purchases" ? "Purchase cost per unit" : "Rate per unit"}
                        </Label>
                        <Input
                          id={`entry-rate-${n}`}
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.rate}
                          onChange={(e) => updateLine(n, { rate: e.target.value })}
                          required
                          className="mt-2"
                        />
                      </div>
                    )}
                  </div>
                  {withGst &&
                    (kind === "sales" || (kind === "returns" && party === "customer")) && (
                      <div>
                        <Label htmlFor={`entry-gst-${n}`}>GST rate for this item</Label>
                        <Select
                          value={line.gst || "item"}
                          onValueChange={(v) => updateLine(n, { gst: v === "item" ? "" : v })}
                        >
                          <SelectTrigger id={`entry-gst-${n}`} className="mt-2">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="item">Item&apos;s saved GST rate</SelectItem>
                            {gstSlabs.map((r) => (
                              <SelectItem key={r} value={r}>
                                {r}%
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  {lines.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setLines((all) => all.filter((_, i) => i !== n))}
                    >
                      <Trash2 className="size-3" /> Remove item {n + 1}
                    </Button>
                  )}
                </fieldset>
              ))}
            {kind === "sales" && !editing && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setLines((all) => [...all, { item: "", quantity: "1", rate: "" }])}
              >
                <Plus className="size-3" /> Add another item to this bill
              </Button>
            )}
            {kind === "adjustments" && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">
                <p className="font-semibold">Bought new goods?</p>
                <p className="mt-1">
                  Use <b>Purchases → New purchase</b> instead. It asks the price, transport, hamali
                  and other charges, and updates your average cost. A stock adjustment is only for
                  corrections (found stock, breakage) and uses the current average cost.
                </p>
                <Link
                  to="/purchases"
                  search={{
                    q: "",
                    type: "all",
                    status: "active",
                    sort: "newest",
                    page: 1,
                    tab: "purchases",
                  }}
                  className="mt-2 inline-block font-semibold text-primary underline"
                  onClick={() => setOpen(false)}
                >
                  Go to Purchases
                </Link>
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
            {isMoneyOnly(kind) && (
              <div>
                <Label htmlFor="entry-payment">
                  {kind === "payments"
                    ? "Payment amount"
                    : kind === "discounts"
                      ? "Discount amount"
                      : kind === "sale_charges"
                        ? `${chargeLabels[editing?.charge_type ?? ""] ?? "Charge"} amount`
                        : kind === "balance_adjustments"
                          ? "Adjustment amount"
                          : "Amount written off"}
                </Label>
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
                {(kind === "discounts" || kind === "write_offs") && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Reduces what the customer owes{kind === "discounts" ? " and your profit" : ""}.
                  </p>
                )}
              </div>
            )}
            {(kind === "sales" || kind === "sale_charges") && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="entry-transport">Transport company</Label>
                  <Input
                    id="entry-transport"
                    value={transport}
                    maxLength={80}
                    placeholder="e.g. VRL Logistics"
                    onChange={(e) => setTransport(e.target.value)}
                    className="mt-2"
                  />
                </div>
                <div>
                  <Label htmlFor="entry-bilty">Bilty / LR no.</Label>
                  <Input
                    id="entry-bilty"
                    value={bilty}
                    maxLength={40}
                    onChange={(e) => setBilty(e.target.value)}
                    className="mt-2"
                  />
                </div>
              </div>
            )}
            {kind === "sales" && !editing && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="entry-hamali">Hamali (customer pays)</Label>
                  <Input
                    id="entry-hamali"
                    type="number"
                    min="0"
                    step="0.01"
                    value={hamali}
                    placeholder="0"
                    onChange={(e) => setHamali(e.target.value)}
                    className="mt-2"
                  />
                </div>
                <div>
                  <Label htmlFor="entry-freight">Freight (if you charge it)</Label>
                  <Input
                    id="entry-freight"
                    type="number"
                    min="0"
                    step="0.01"
                    value={freight}
                    placeholder="0"
                    onChange={(e) => setFreight(e.target.value)}
                    className="mt-2"
                  />
                </div>
                <div>
                  <Label htmlFor="entry-other">Other charges</Label>
                  <Input
                    id="entry-other"
                    type="number"
                    min="0"
                    step="0.01"
                    value={other}
                    placeholder="0"
                    onChange={(e) => setOther(e.target.value)}
                    className="mt-2"
                  />
                </div>
                <div>
                  <Label htmlFor="entry-other-note">What for</Label>
                  <Input
                    id="entry-other-note"
                    value={otherNote}
                    maxLength={60}
                    placeholder="e.g. Packing, cartons"
                    onChange={(e) => setOtherNote(e.target.value)}
                    className="mt-2"
                  />
                </div>
                {withGst && (Number(hamali) > 0 || Number(freight) > 0 || Number(other) > 0) && (
                  <p className="col-span-2 text-xs text-muted-foreground">
                    On a GST bill, hamali, freight and other charges get GST at the rate of the
                    bill&apos;s largest item.
                  </p>
                )}
              </div>
            )}
            {kind === "payments" && party === "customer" && direction === "in" && customer && (
              <div className="space-y-2 rounded-xl border p-3 text-sm">
                <p>
                  Balance due:{" "}
                  <span className="font-semibold">
                    {balance.isLoading
                      ? "…"
                      : balance.isError
                        ? "—"
                        : formatRupees(balance.data ?? 0)}
                  </span>
                </p>
                {balance.isError && (
                  <p role="alert" className="text-destructive">
                    The balance could not be loaded.
                  </p>
                )}
                {!editing && canDiscount && (
                  <div>
                    <Label htmlFor="entry-discount">Discount given (₹, optional)</Label>
                    <Input
                      id="entry-discount"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={discount}
                      placeholder="0"
                      onChange={(e) => setDiscount(e.target.value)}
                      className="mt-2"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      If the customer paid short, type the amount you are letting go. It reduces
                      your profit.
                    </p>
                  </div>
                )}
                {!editing && balance.data !== undefined && Number(payment) > 0 && (
                  <p>
                    {balanceAfter < 0 ? "Advance after this" : "Still due after this"}:{" "}
                    <span className="font-semibold">{formatRupees(Math.abs(balanceAfter))}</span>
                  </p>
                )}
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
                {kind === "adjustments"
                  ? "Stock movement only"
                  : gstPreview?.known
                    ? "Total with GST"
                    : withGst && (kind === "sales" || kind === "returns")
                      ? "Total before GST (GST is added at each item's rate when saved)"
                      : "Entry total"}
              </p>
              <p className="mt-1 font-display text-2xl font-bold">
                {formatRupees(gstPreview?.known ? gstPreview.total : total)}
              </p>
              {gstPreview?.known && (
                <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                  <p>Goods value {formatRupees(gstPreview.goods)}</p>
                  {lines.map((l, n) =>
                    l.item && gstPreview.perLine[n] ? (
                      <p key={n}>
                        {lines.length > 1 ? `Item ${n + 1}: ` : ""}GST{" "}
                        {formatIndianNumber(
                          l.gst ? Number(l.gst) : (itemRates.data?.get(l.item) ?? 0),
                        )}
                        % = {formatRupees(gstPreview.perLine[n]!)}
                      </p>
                    ) : null,
                  )}
                  {kind === "sales" &&
                    !editing &&
                    Number(hamali || 0) + Number(freight || 0) + Number(other || 0) > 0 && (
                      <p>
                        Charges{" "}
                        {formatRupees(
                          Number(hamali || 0) + Number(freight || 0) + Number(other || 0),
                        )}
                      </p>
                    )}
                  {gstPreview.chargeGst > 0 && (
                    <p>
                      GST on charges {formatIndianNumber(gstPreview.chargeRate)}% ={" "}
                      {formatRupees(gstPreview.chargeGst)}
                    </p>
                  )}
                  <p className="font-semibold text-foreground">
                    Total GST {formatRupees(gstPreview.gst)}
                  </p>
                </div>
              )}
              {kind === "purchases" && Number(firstLine.quantity) > 0 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Landed cost per unit:{" "}
                  {formatRupees(
                    Number(firstLine.rate || 0) + Number(expense || 0) / Number(firstLine.quantity),
                  )}
                </p>
              )}
            </div>
            {overLimit && (
              <div
                role="alert"
                className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100"
              >
                <p className="font-semibold">Over this customer&apos;s credit limit</p>
                <p className="mt-1 text-xs">
                  Already owes {formatRupees(outstandingNow)}. With this bill:{" "}
                  {formatRupees(afterBill)}, against a limit of {formatRupees(creditLimit)} (
                  {formatRupees(afterBill - creditLimit)} over). Ask for a payment first, or save if
                  you are happy to give more credit.
                </p>
              </div>
            )}
            <Button type="submit" disabled={save.isPending}>
              {save.isPending
                ? "Saving…"
                : kind === "sales" && lines.length > 1
                  ? `Save bill (${lines.length} items)`
                  : "Save entry"}
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
}
