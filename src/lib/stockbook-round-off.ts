import type { AnalyticsEntry } from "@/lib/stockbook-analytics";

/** To the nearest paisa. The tiny addition keeps exact halves (0.495) from slipping down. */
export const toPaise = (n: number) =>
  (Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-6)) / 100 || 0;

/** What is added to (or taken off) a bill so it comes to whole rupees, as on the printed bill. */
export const roundOffOf = (total: number) => toPaise(Math.round(toPaise(total)) - toPaise(total));

type BillRow = Pick<AnalyticsEntry, "id" | "kind" | "customer_id"> & {
  bill_no?: string | null;
  total_amount?: number | null;
  payment_amount: number;
  gst_amount?: number | null;
};

const ROUND_OFF_ID = ":round-off";
/** The saved entry a round-off belongs to; any other entry's own id. */
export const savedEntryId = (id: string) => id.replace(ROUND_OFF_ID, "");

/**
 * The bills in these rows with their round-off. One bill is a customer and a bill number, as on the
 * printed invoice and in the database's stockbook_customer_outstanding; no number is a bill alone.
 */
export function billRoundOffs<T extends BillRow>(rows: ReadonlyArray<T>) {
  const bills = new Map<string, { rows: T[]; total: number }>();
  for (const row of rows) {
    if (!row.customer_id || (row.kind !== "sales" && row.kind !== "sale_charges")) continue;
    const key = row.bill_no ? `${row.customer_id}|${row.bill_no}` : row.id;
    const value = Number((row.kind === "sales" ? row.total_amount : row.payment_amount) ?? 0);
    const bill = bills.get(key) ?? { rows: [], total: 0 };
    bill.rows.push(row);
    bill.total = toPaise(bill.total + toPaise(value + Number(row.gst_amount ?? 0)));
    bills.set(key, bill);
  }
  return [...bills.values()].map((b) => ({ ...b, roundOff: roundOffOf(b.total) }));
}

/**
 * Adds a round-off line to each bill that is not in whole rupees. The line is worked out, never
 * saved, so balances, statements and open bills all come to what the printed bill says.
 */
export function withRoundOffs<E extends AnalyticsEntry>(entries: ReadonlyArray<E>): E[] {
  const extra = billRoundOffs(entries)
    .filter((b) => b.roundOff)
    .map(({ rows, roundOff }) => {
      const last = rows.reduce((a, b) =>
        `${b.entry_date ?? ""}|${b.created_at}` > `${a.entry_date ?? ""}|${a.created_at}` ? b : a,
      );
      return {
        ...last,
        id: `${last.id}${ROUND_OFF_ID}`,
        kind: "sale_charges",
        charge_type: "round_off",
        item_id: null,
        quantity: 0,
        total_amount: 0,
        payment_amount: roundOff,
        with_gst: false,
        gst_rate: 0,
        gst_amount: 0,
        notes: "",
      };
    });
  return [...entries, ...extra];
}
