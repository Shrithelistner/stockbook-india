import { readColourInputs, type ColourInputs } from "@/lib/stockbook-colours";
import { formatRupees } from "@/lib/stockbook";

export const entryKinds = [
  "sales",
  "purchases",
  "payments",
  "returns",
  "adjustments",
  "discounts",
  "write_offs",
  "sale_charges",
  "balance_adjustments",
] as const;
export type EntryKind = (typeof entryKinds)[number];

export const entryKindLabels: Record<EntryKind, string> = {
  sales: "Sale",
  purchases: "Purchase",
  payments: "Payment",
  returns: "Return",
  adjustments: "Stock adjustment",
  discounts: "Discount allowed",
  write_offs: "Bad debt write-off",
  sale_charges: "Bill charges",
  balance_adjustments: "Balance adjustment",
};

/** Types you pick when adding an entry. Hamali and freight are added on the sales bill itself. */
export const addableKinds = entryKinds.filter((k) => k !== "sale_charges");

export const chargeLabels: Record<string, string> = {
  hamali: "Hamali",
  freight: "Freight",
  other: "Other charges",
};

/** Entries that move money only (amount in payment_amount, no item). */
export const moneyOnlyKinds: ReadonlyArray<EntryKind> = [
  "payments",
  "discounts",
  "write_offs",
  "sale_charges",
  "balance_adjustments",
];
export const isMoneyOnly = (kind: EntryKind) => moneyOnlyKinds.includes(kind);
/** Entries that may carry a salesman (database rule). */
export const salesmanKinds: ReadonlyArray<EntryKind> = ["sales", "returns", "discounts"];

/** Entries with a "Bill no." box on the form. */
export const billNumberKinds: ReadonlyArray<EntryKind> = [
  "sales",
  "returns",
  "discounts",
  "write_offs",
];

/**
 * A row ready to save, with every column filled in. Rows saved together must all have the same
 * columns: the database fills a column that only some rows have with "nothing" on the others, and
 * then refuses the whole bill.
 */
export function entryRow(row: Record<string, unknown>): Record<string, unknown> {
  return {
    item_id: null,
    quantity: 0,
    rate: 0,
    charge_type: null,
    gst_rate_manual: false,
    gst_rate: 0,
    colours: [],
    ...row,
  };
}

export function entryTotal(
  kind: EntryKind,
  quantity: number,
  rate: number,
  expense: number,
  payment: number,
) {
  return isMoneyOnly(kind)
    ? payment
    : kind === "adjustments"
      ? 0
      : quantity * rate + (kind === "purchases" ? expense : 0);
}

/** Amount an entry moves: total_amount for stock entries, payment_amount for discounts and write-offs. */
export function entryAmount(row: {
  kind: string;
  total_amount: number | null;
  payment_amount: number;
  gst_amount?: number | null;
}) {
  if (row.kind === "discounts" || row.kind === "write_offs" || row.kind === "balance_adjustments")
    return Number(row.payment_amount);
  if (row.kind === "sale_charges") return Number(row.payment_amount) + Number(row.gst_amount ?? 0);
  return Number(row.total_amount ?? 0) + Number(row.gst_amount ?? 0);
}

/** Staff may change their own entries, on any day, when the owner permits it. */
export function canChangeEntry(
  userId: string,
  creatorId: string,
  enabled: boolean,
  permitted: boolean,
) {
  return enabled && permitted && userId === creatorId;
}

/** Today's date in India (YYYY-MM-DD), whatever the device's time zone. */
export function indiaToday(now = Date.now()) {
  return new Date(now + 330 * 60 * 1000).toISOString().slice(0, 10);
}

/** A readable bill number for a bill with several items, e.g. S-221226-4821. */
export function newBillNumber(date: string, random = Math.random()) {
  const [y, m, d] = date.split("-");
  return `S-${d}${m}${y!.slice(2)}-${String(Math.floor(random * 9000) + 1000)}`;
}

/** colours: how many of each colour, for items kept by colour. gst: "" uses the item's GST rate; otherwise a GST % chosen for this line. */
export type BillLine = {
  item: string;
  quantity: string;
  rate: string;
  gst?: string;
  colours?: ColourInputs;
  /** The saved row this line came from, when editing a bill. */
  id?: string;
  /** Keeps each line's picker with its own line when another line is removed. */
  key?: string;
};

export const gstSlabs = ["0", "3", "5", "12", "18", "28", "40"] as const;

/** Checks bill lines and returns them as numbers, or an error message in plain words. */
export function readBillLines(lines: ReadonlyArray<BillLine>) {
  const out: {
    item_id: string;
    quantity: number;
    rate: number;
    gst_rate_manual?: boolean;
    gst_rate?: number;
    colours?: { id: string; qty: number }[];
  }[] = [];
  for (const [n, line] of lines.entries()) {
    const quantity = Number(line.quantity);
    const rate = Number(line.rate || 0);
    if (!line.item) return { error: `Choose the item on line ${n + 1}.` };
    if (!(quantity > 0)) return { error: `Enter a quantity above 0 on line ${n + 1}.` };
    if (!(rate >= 0)) return { error: `Enter a rate on line ${n + 1}.` };
    const colours = readColourInputs(line.colours ?? {}, quantity);
    if ("error" in colours) return { error: `${colours.error} (line ${n + 1})` };
    const split = line.colours ? { colours: colours.colours } : {};
    out.push(
      line.gst
        ? {
            item_id: line.item,
            quantity,
            rate,
            gst_rate_manual: true,
            gst_rate: Number(line.gst),
            ...split,
          }
        : { item_id: line.item, quantity, rate, ...split },
    );
  }
  if (!out.length) return { error: "Add at least one item." };
  return { lines: out };
}

/** Removes characters that would break a PostgREST or() filter. */
export function cleanSearch(q: string) {
  return q.replace(/[%,()*\\"]/g, " ").trim();
}

export const roundPaise = (value: number) => Math.round(value * 100) / 100;

/** Checks the discount typed with a customer's payment. It can never be more than what is left to pay. */
export function readPaymentDiscount(typed: string, payment: number, due: number | undefined) {
  const discount = roundPaise(Number(typed));
  if (!Number.isFinite(discount) || discount < 0)
    return { error: "Enter the discount as an amount, 0 or more." };
  if (discount === 0) return { discount };
  if (due === undefined)
    return { error: "The customer's balance has not loaded yet. Please try again." };
  const left = Math.max(0, roundPaise(due - payment));
  if (discount > left)
    return {
      error: `The discount is more than what is left to pay (${formatRupees(left)}).`,
    };
  return { discount };
}
