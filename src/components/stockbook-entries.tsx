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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, ReceiptText, Trash2 } from "lucide-react";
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
  billNumberKinds,
  entryRow,
} from "@/lib/stockbook-entries";
import { fetchAllRows } from "@/lib/stockbook-fetch-all";
import { customerActivity } from "@/lib/stockbook-sales-assist";
import { roundOffOf } from "@/lib/stockbook-round-off";
import { billGstPreview } from "@/lib/stockbook-invoice";
import { ColourSplit } from "@/components/stockbook-colours";
import { colourInputsOf } from "@/lib/stockbook-colours";
import { formatRupees, formatIndianNumber } from "@/lib/stockbook";
import { EntryCard } from "@/components/stockbook-entry-card";
import { EntryFilters } from "@/components/stockbook-entry-filters";
import { LrReminder } from "@/components/stockbook-lr";
import {
  bestBillNo,
  billCharges,
  billSummary,
  type Entry,
  type EntryGroup,
} from "@/lib/stockbook-entry-bills";
import {
  entryNames,
  kindLabel,
  loadEntryPage,
  saveBill,
  setDeleted,
  type EntrySearch,
  type EntryWithNames,
} from "@/lib/stockbook-entry-data";

let lineCount = 0;
const newLine = (): BillLine => ({
  key: `new-${++lineCount}`,
  item: "",
  quantity: "1",
  rate: "",
});
/** One line for the delete question, e.g. "Payment · Ramesh · ₹500." */
function describe(group: EntryGroup<EntryWithNames>) {
  const row = group.rows[0]!;
  const bill = group.isBill ? billSummary(group.rows) : null;
  return `${[
    bill?.goods.length ? "Sale" : kindLabel(row.kind),
    bill && bestBillNo(bill.billNos),
    bill ? row.names?.customer_name : entryNames(row),
    formatRupees(bill ? bill.total : entryAmount(row)),
  ]
    .filter(Boolean)
    .join(" · ")}.`;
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
  const access = useQuery({ queryKey: ["stockbook", "access", user?.id], queryFn: loadAccess });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EntryWithNames | null>(null);
  const editingNames = editing?.names;
  // Every row of the sales bill being edited (empty for other entries and new ones).
  const [billRows, setBillRows] = useState<EntryWithNames[]>([]);
  const savedLine = (line: BillLine) =>
    line.id ? (billRows.find((r) => r.id === line.id) ?? editing ?? undefined) : undefined;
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
  const [lines, setLines] = useState<BillLine[]>([newLine()]);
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
    queryFn: () => loadEntryPage(search, owner),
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
      const hamaliAmount = kind === "sales" ? Number(hamali || 0) : 0;
      const freightAmount = kind === "sales" ? Number(freight || 0) : 0;
      const otherAmount = kind === "sales" ? Number(other || 0) : 0;
      if (hamaliAmount < 0 || freightAmount < 0 || otherAmount < 0)
        throw new Error("Hamali, freight and other charges cannot be negative.");
      const hasCharges = hamaliAmount > 0 || freightAmount > 0 || otherAmount > 0;
      // A number typed before the entry type was changed must not stay on, say, a payment unseen.
      const typedBill = editing || billNumberKinds.includes(kind) ? billNo.trim() : "";
      const bill =
        typedBill ||
        (kind === "sales" && (read.lines.length > 1 || hasCharges) ? newBillNumber(entryDate) : "");
      if (editing && kind === "sales") {
        const { linkedFailed } = await saveBill(
          billRows,
          {
            entryDate,
            customer: customerId ?? "",
            salesman,
            bill,
            withGst,
            transport: transport.trim(),
            bilty: bilty.trim(),
            notes,
            notesBefore: editing.notes,
            lines: read.lines.map((l, n) => ({
              ...l,
              item_id: l.item_id ?? "",
              id: lines[n]?.id,
            })),
            hamali: hamaliAmount,
            freight: freightAmount,
            other: otherAmount,
            otherNote: otherNote.trim().slice(0, 60),
          },
          billRows.every((row) => mayChange(row, "delete_own")),
        );
        if (linkedFailed)
          toast.warning("A return or discount for this bill still has the old bill no.");
        return { count: read.lines.length, bill, discountAmount: 0 };
      }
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
        charge_type: editing?.charge_type ?? null,
      };
      const rowsToSave: Record<string, unknown>[] = read.lines.map((l) =>
        entryRow({ ...base, ...l }),
      );
      // Hamali, freight and other charges go on the same bill, billed to the customer.
      const charge = (type: "hamali" | "freight" | "other", value: number, note = "") =>
        entryRow({
          ...base,
          kind: "sale_charges",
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
        rowsToSave.push(
          entryRow({
            ...base,
            kind: "discounts",
            direction: "in",
            payment_amount: discountAmount,
            notes: notes ? `Discount with payment: ${notes}` : "Discount with payment",
          }),
        );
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
          : kind === "sales" && bill
            ? `Bill ${bill} saved.`
            : "Entry saved. Stock and balances updated.",
      );
      await invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  // Delete hides the entry and reverses its stock and balance effect; it can be restored later.
  const archive = useMutation({
    mutationFn: async ({ ids, restoring }: { ids: string[]; restoring: boolean }) => {
      const r = await setDeleted(ids, restoring ? null : new Date().toISOString());
      if (r.error) throw r.error;
      if (!r.data.length) throw new Error("Nothing was changed. You may not have permission.");
      return restoring;
    },
    onSuccess: async (restoring) => {
      setConfirm(null);
      toast.success(
        restoring
          ? "Entry restored."
          : 'Entry deleted. Stock and balances updated. You can restore it from "Deleted entries".',
      );
      await invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const fixBillNo = useMutation({
    mutationFn: async ({ ids, billNo }: { ids: string[]; billNo: string }) => {
      const r = await supabase.from("trading_entries").update({ bill_no: billNo }).in("id", ids);
      if (r.error) throw r.error;
      return billNo;
    },
    onSuccess: async (billNo) => {
      toast.success(`The whole bill is now number ${billNo}.`);
      await invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const [confirm, setConfirm] = useState<EntryGroup<EntryWithNames> | null>(null);
  // A payment that cleared the balance has a discount saved with it; offer to delete both.
  const confirmPayment = confirm?.rows[0]?.kind === "payments" ? confirm.rows[0] : null;
  const discountWithPayment = useQuery({
    queryKey: ["stockbook", "payment-discount", confirmPayment?.id],
    enabled: Boolean(confirmPayment?.customer_id),
    queryFn: async () => {
      const r = await supabase
        .from("trading_entries")
        .select("*")
        .eq("kind", "discounts")
        .eq("created_at", confirmPayment?.created_at ?? "")
        .eq("customer_id", confirmPayment?.customer_id ?? "")
        .is("deleted_at", null);
      if (r.error) throw r.error;
      return r.data.find((row) => mayChange(row, "delete_own")) ?? null;
    },
  });
  const settledDiscount = confirmPayment ? discountWithPayment.data : null;
  function deleteGroup(withDiscount: boolean) {
    if (!confirm) return;
    const ids = confirm.rows.map((r) => r.id);
    if (withDiscount && settledDiscount) ids.push(settledDiscount.id);
    archive.mutate({ ids, restoring: false });
  }
  function mayChange(row: Entry, key: string) {
    return (
      owner ||
      canChangeEntry(
        user?.id ?? "",
        row.created_by,
        Boolean(access.data?.enabled),
        permissions[key] === true &&
          permissions[row.kind === "sale_charges" ? "sales" : row.kind] === true,
      )
    );
  }
  function show(group: EntryGroup<EntryWithNames> | null) {
    // A sales bill opens whole: all its items and charges.
    const goods = group?.rows.filter((r) => r.kind === "sales") ?? [];
    const row = goods[0] ?? group?.rows[0] ?? null;
    const bill = goods.length && group ? billSummary(group.rows) : null;
    const charges = billCharges(goods.length && group ? group.rows : []);
    setEditing(row);
    setBillRows(goods.length && group ? group.rows : []);
    setKind((row?.kind as EntryKind) ?? permitted[0] ?? "sales");
    setEntryDate(row?.entry_date ?? indiaToday());
    setSalesman(row?.salesman_id ?? "");
    setBillNo(bill ? bestBillNo(bill.billNos) : (row?.bill_no ?? ""));
    setWithGst(row?.with_gst ?? false);
    setTransport(bill ? bill.transport : (row?.transport_name ?? ""));
    setBilty(group?.rows.find((r) => r.bilty_no.trim())?.bilty_no.trim() ?? row?.bilty_no ?? "");
    setHamali(charges.hamali ? String(charges.hamali) : "");
    setFreight(charges.freight ? String(charges.freight) : "");
    setOther(charges.other ? String(charges.other) : "");
    setOtherNote(charges.otherNote);
    setDiscount("");
    setLines(
      row
        ? (goods.length ? goods : [row]).map((r) => ({
            id: r.id,
            key: r.id,
            item: r.item_id ?? "",
            quantity: String(r.quantity || 1),
            rate: String(r.rate),
            gst: r.gst_rate_manual ? String(r.gst_rate) : "",
            colours: colourInputsOf(r.colours),
          }))
        : [newLine()],
    );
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
  // A saved line keeps the rate it was billed at, even if the item's GST rate changed since.
  function lineGstRate(line: BillLine) {
    if (line.gst) return Number(line.gst);
    const saved = savedLine(line);
    if (saved?.with_gst && !saved.gst_rate_manual && saved.item_id === line.item)
      return Number(saved.gst_rate);
    return line.item ? itemRates.data?.get(line.item) : undefined;
  }
  const gstPreview =
    withGst && (kind === "sales" || kind === "returns") && owner
      ? billGstPreview(
          lines.map((l) => ({
            value: Number(l.quantity || 0) * Number(l.rate || 0),
            gstRate: lineGstRate(l),
          })),
          kind === "sales" ? Number(hamali || 0) + Number(freight || 0) + Number(other || 0) : 0,
        )
      : null;
  const billTotal = lines.reduce(
    (sum, l) => sum + Number(l.quantity || 0) * Number(l.rate || 0),
    0,
  );
  const firstLine = lines[0] ?? { item: "", quantity: "0", rate: "0" };
  const total =
    kind === "sales"
      ? billTotal + Number(hamali || 0) + Number(freight || 0) + Number(other || 0)
      : kind === "returns"
        ? billTotal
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
  const shownTotal = gstPreview?.known ? gstPreview.total : total;
  // A sale comes to whole rupees, as on the printed bill.
  const roundOff = kind === "sales" && (!withGst || gstPreview?.known) ? roundOffOf(shownTotal) : 0;
  const afterBill = outstandingNow + shownTotal + roundOff;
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
            Sales bills, payments, returns, adjustments, discounts and write-offs. Each bill is one
            entry, with its items and charges inside.
          </p>
        </div>
        <Button disabled={!permitted.length} onClick={() => show(null)}>
          <Plus className="size-4" /> Add entry
        </Button>
      </header>
      {search.lr !== "pending" && <LrReminder className="mb-5" />}
      <EntryFilters search={search} onSearchChange={onSearchChange} />
      {rows.data?.tooMany && (
        <p className="mb-3 text-xs text-muted-foreground">
          Many names match, so some entries may be missing. Type more letters to narrow it down.
        </p>
      )}
      {rows.isError && <p role="alert">Entries could not be loaded.</p>}
      {rows.isLoading && <p>Loading entries…</p>}
      <div className="space-y-3">
        {rows.data?.groups.map((group) => {
          // Staff may change a bill only when every part of it is their own and recent.
          const allow = (key: string) => group.rows.every((row) => mayChange(row, key));
          return (
            <EntryCard
              key={group.key}
              group={group}
              own={group.rows.every((row) => user?.id === row.created_by)}
              canEdit={allow("edit_own")}
              canDelete={allow("delete_own")}
              canEnterLr={owner || permissions["sales"] === true}
              busy={archive.isPending || fixBillNo.isPending}
              onEdit={() => show(group)}
              onDelete={() => setConfirm(group)}
              onRestore={() =>
                archive.mutate({ ids: group.rows.map((r) => r.id), restoring: true })
              }
              onUseBillNo={(billNo) =>
                fixBillNo.mutate({ ids: group.rows.map((r) => r.id), billNo })
              }
            />
          );
        })}
        {rows.data?.groups.length === 0 && (
          <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
            {search.lr === "pending"
              ? "Every sale here has its LR no."
              : "No entries match this search."}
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
        <span className="text-xs text-muted-foreground">Page {search.page}</span>
        <Button
          variant="outline"
          disabled={!rows.data?.hasNext}
          onClick={() => onSearchChange({ page: search.page + 1 })}
        >
          Next entries
        </Button>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Staff can edit or delete only their own entries, when the owner permits it. Deleting
        reverses an entry's stock and balance effect; deleted entries can be restored.
      </p>
      <AlertDialog open={Boolean(confirm)} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.isBill ? "Delete this whole bill?" : "Delete this entry?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm && describe(confirm)} Its effect on stock and balances is reversed. You can
              bring it back later from &quot;Deleted entries&quot;.
              {confirm?.isBill &&
                confirm.rows.length > 1 &&
                " To remove only one item, use Edit instead."}
              {settledDiscount &&
                ` A discount of ${formatRupees(settledDiscount.payment_amount)} was recorded with this payment.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-wrap gap-2">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            {settledDiscount && (
              <Button
                variant="outline"
                disabled={archive.isPending}
                onClick={() => deleteGroup(false)}
              >
                Delete payment only
              </Button>
            )}
            <Button
              variant="destructive"
              disabled={archive.isPending || discountWithPayment.isLoading}
              onClick={() => deleteGroup(true)}
            >
              {settledDiscount
                ? "Delete payment and discount"
                : confirm?.isBill
                  ? "Delete bill"
                  : "Delete"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="overflow-y-auto p-6 sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>
              {editing ? (kind === "sales" ? "Edit bill" : "Edit entry") : "Add entry"}
            </SheetTitle>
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
                onValueChange={(v) => {
                  setKind(v as EntryKind);
                  if (v === "payments") setDirection(party === "supplier" ? "out" : "in");
                }}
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
                Entering an old bill? Enter the <b>purchases</b> for that period too. Profit uses
                the average cost of stock bought up to the sale date, and updates when you add or
                correct a purchase.
              </p>
            )}
            {(kind === "payments" || kind === "returns" || kind === "balance_adjustments") && (
              <div>
                <Label htmlFor="entry-party">Party type</Label>
                <Select
                  value={party}
                  onValueChange={(v) => {
                    setParty(v);
                    // You pay suppliers and receive from customers; refunds can still be chosen.
                    if (kind === "payments") setDirection(v === "supplier" ? "out" : "in");
                  }}
                >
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
                <fieldset key={line.key ?? n} className="space-y-3 rounded-xl border p-3">
                  <legend className="px-1 text-xs font-semibold text-muted-foreground">
                    {lines.length > 1 ? `Item ${n + 1}` : "Item"}
                  </legend>
                  <RecordPicker
                    type="item"
                    value={line.item}
                    selectedLabel={savedLine(line)?.names?.item_name}
                    onChange={(item) => updateLine(n, { item, colours: {} })}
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
                  <ColourSplit
                    itemId={line.item}
                    value={line.colours ?? {}}
                    quantity={Number(line.quantity || 0)}
                    saved={savedLine(line)?.colours}
                    onChange={(colours, sum) =>
                      updateLine(n, { colours, ...(sum > 0 ? { quantity: String(sum) } : {}) })
                    }
                  />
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
            {kind === "sales" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setLines((all) => [...all, newLine()])}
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
            {kind === "sales" && (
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
                {formatRupees(shownTotal + roundOff)}
              </p>
              {roundOff !== 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatRupees(shownTotal)}, round off {roundOff < 0 && "−"}
                  {formatRupees(Math.abs(roundOff))}
                </p>
              )}
              {gstPreview?.known && (
                <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                  <p>Goods value {formatRupees(gstPreview.goods)}</p>
                  {lines.map((l, n) =>
                    l.item && gstPreview.perLine[n] ? (
                      <p key={n}>
                        {lines.length > 1 ? `Item ${n + 1}: ` : ""}GST{" "}
                        {formatIndianNumber(lineGstRate(l) ?? 0)}% ={" "}
                        {formatRupees(gstPreview.perLine[n]!)}
                      </p>
                    ) : null,
                  )}
                  {kind === "sales" &&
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
