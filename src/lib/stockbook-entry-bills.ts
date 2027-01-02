import type { Tables } from "@/integrations/supabase/types";
import { billRoundOffs, toPaise as round2 } from "@/lib/stockbook-round-off";
import { entryAmount } from "@/lib/stockbook-entries";

/**
 * A sales bill is stored as several rows (one per item, one each for hamali, freight and other
 * charges). These helpers put the rows back together so a bill is shown, edited and deleted as one.
 */
export type Entry = Tables<"trading_entries">;
export type BillKeyRow = Pick<
  Entry,
  "id" | "kind" | "bill_no" | "customer_id" | "created_at" | "deleted_at"
>;
export type EntryGroup<T extends BillKeyRow = Entry> = { key: string; isBill: boolean; rows: T[] };

export const billKinds = ["sales", "sale_charges"] as const;
export const isBillKind = (kind: string) => kind === "sales" || kind === "sale_charges";

/** Saved in the LR field of a bill that will never have one (local or hand delivery). */
export const NO_LR = "Not needed";

/**
 * Groups rows, keeping the order in which each group first appears. Rows belong to one bill when
 * they have the same customer and the same bill number, or were saved together in one go. The
 * second rule keeps a bill whole even if its number was changed on only some of its rows.
 * Deleted rows belong together only if they were deleted together, so restoring a bill does not
 * bring back an item that was taken off it earlier.
 */
export function groupEntries<T extends BillKeyRow>(rows: ReadonlyArray<T>): EntryGroup<T>[] {
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(id, root);
    return root;
  };
  const firstWith = new Map<string, string>();
  for (const row of rows) {
    parent.set(row.id, row.id);
    if (!isBillKind(row.kind)) continue;
    const owner = `${row.customer_id}|${row.deleted_at}`;
    const keys = [`t|${owner}|${row.created_at}`];
    if (row.bill_no) keys.push(`b|${owner}|${row.bill_no}`);
    for (const key of keys) {
      const other = firstWith.get(key);
      if (other) parent.set(find(row.id), find(other));
      else firstWith.set(key, row.id);
    }
  }
  const groups = new Map<string, EntryGroup<T>>();
  for (const row of rows) {
    const root = find(row.id);
    const group = groups.get(root);
    if (group) group.rows.push(row);
    else groups.set(root, { key: row.id, isBill: isBillKind(row.kind), rows: [row] });
  }
  return [...groups.values()];
}

/** What a bill card shows: its goods, charges, GST, total, number(s), transport and LR number. */
export function billSummary<T extends Entry>(rows: ReadonlyArray<T>) {
  const goods = rows.filter((r) => r.kind === "sales");
  const charges = rows.filter((r) => r.kind === "sale_charges");
  const sum = (list: ReadonlyArray<T>, value: (r: T) => number) =>
    round2(list.reduce((s, r) => s + value(r), 0));
  const lr = rows.find((r) => r.bilty_no.trim())?.bilty_no.trim() ?? "";
  const roundOff = round2(billRoundOffs(rows).reduce((s, b) => s + b.roundOff, 0));
  return {
    goods,
    charges,
    gst: sum(rows, (r) => Number(r.gst_amount)),
    withGst: rows.some((r) => r.with_gst),
    roundOff,
    total: round2(sum(rows, entryAmount) + roundOff),
    // The goods' number first: that is the one typed when a bill number was corrected.
    billNos: [...new Set([...goods, ...charges].map((r) => r.bill_no).filter((b) => b !== null))],
    transport: rows.find((r) => r.transport_name.trim())?.transport_name.trim() ?? "",
    lr: lr === NO_LR ? "" : lr,
    lrPending: goods.length > 0 && !lr,
  };
}

/** The number to keep when a bill's rows carry different ones: a typed number over a made one. */
export const bestBillNo = (billNos: ReadonlyArray<string>) =>
  billNos.find((b) => !/^S-\d{6}-\d{4}$/.test(b)) ?? billNos[0] ?? "";

/** Whole days between two dates (YYYY-MM-DD). */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

export const daysAgoLabel = (days: number) =>
  days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;

export type BillForm = {
  entryDate: string;
  customer: string;
  salesman: string;
  bill: string;
  withGst: boolean;
  transport: string;
  bilty: string;
  notes: string;
  /** Notes as shown when the form opened; lines with their own different note keep it. */
  notesBefore: string;
  lines: {
    /** Row this line already has in the database, if any. */
    id?: string | undefined;
    item_id: string;
    quantity: number;
    rate: number;
    gst_rate?: number;
    colours?: { id: string; qty: number }[];
  }[];
  hamali: number;
  freight: number;
  other: number;
  otherNote: string;
};

const chargeTypes = ["hamali", "freight", "other"] as const;

/** What the bill form starts from: one amount per charge type. */
export function billCharges(rows: ReadonlyArray<Entry>) {
  const of = (type: string) =>
    rows.filter((r) => r.kind === "sale_charges" && r.charge_type === type);
  const total = (type: string) =>
    round2(of(type).reduce((s, r) => s + Number(r.payment_amount), 0));
  return {
    hamali: total("hamali"),
    freight: total("freight"),
    other: total("other"),
    otherNote: of("other")
      .map((r) => r.notes)
      .filter(Boolean)
      .join(", ")
      .slice(0, 60),
  };
}

/**
 * Turns an edited bill into the rows to save and the rows to delete. Goods come before charges,
 * because the database takes a charge's GST rate from the goods already saved on the bill.
 * A line whose item changed becomes a new row, so that its cost is worked out for the new item.
 */
export function planBillSave(
  existing: ReadonlyArray<Entry>,
  form: BillForm,
  newId: () => string,
  canDelete = true,
) {
  const base = {
    entry_date: form.entryDate,
    bill_no: form.bill || null,
    with_gst: form.withGst,
    customer_id: form.customer,
    supplier_id: null,
    landed_expense: 0,
    transport_name: form.transport,
    bilty_no: form.bilty,
  };
  const byId = new Map(existing.map((r) => [r.id, r]));
  const kept = new Set<string>();
  const goods = form.lines.map((line) => {
    const row = line.id ? byId.get(line.id) : undefined;
    const reuse = row && (row.item_id === line.item_id || !canDelete) ? row : undefined;
    if (reuse) kept.add(reuse.id);
    return {
      ...base,
      id: reuse?.id ?? newId(),
      kind: "sales",
      salesman_id: form.salesman || null,
      item_id: line.item_id as string | null,
      quantity: line.quantity,
      rate: line.rate,
      payment_amount: 0,
      direction: "in",
      charge_type: null as string | null,
      notes: row && row.notes !== form.notesBefore ? row.notes : form.notes,
      gst_rate_manual: form.withGst && line.gst_rate !== undefined,
      gst_rate: form.withGst ? (line.gst_rate ?? 0) : 0,
      colours: line.colours ?? [],
    };
  });
  const charges = chargeTypes
    .filter((type) => form[type] > 0)
    .map((type) => {
      const row = existing.find((r) => r.kind === "sale_charges" && r.charge_type === type);
      if (row) kept.add(row.id);
      return {
        ...base,
        id: row?.id ?? newId(),
        kind: "sale_charges",
        salesman_id: null,
        item_id: null,
        quantity: 0,
        rate: 0,
        payment_amount: form[type],
        direction: "out",
        charge_type: type,
        notes: type === "other" ? form.otherNote : (row?.notes ?? ""),
        gst_rate_manual: false,
        gst_rate: 0,
        // Every row of one save needs the same columns.
        colours: [],
      };
    });
  return {
    rows: [...goods, ...charges],
    removeIds: existing.filter((r) => !kept.has(r.id)).map((r) => r.id),
  };
}

/** Charges whose GST rate no longer matches the bill's largest GST item (the database's rule). */
export function chargesWithOldGst(
  saved: ReadonlyArray<Pick<Entry, "id" | "kind" | "with_gst" | "gst_rate" | "total_amount">>,
) {
  const largest = saved
    .filter((r) => r.kind === "sales" && r.with_gst)
    .sort((a, b) => Number(b.total_amount) - Number(a.total_amount))[0];
  if (!largest) return [];
  return saved
    .filter(
      (r) =>
        r.kind === "sale_charges" && r.with_gst && Number(r.gst_rate) !== Number(largest.gst_rate),
    )
    .map((r) => r.id);
}
