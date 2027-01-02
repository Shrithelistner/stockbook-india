import { daysBetween } from "@/lib/stockbook-sales-assist";
import {
  adjustmentEffect,
  billedAmount,
  chargeAmount,
  entryDay,
  type AnalyticsEntry,
} from "@/lib/stockbook-analytics";
import { savedEntryId } from "@/lib/stockbook-round-off";

/**
 * Matches what a customer has paid (and returns, discounts, write-offs) against their bills.
 * Money tagged with a bill number goes to that bill first; everything else pays the oldest bill first.
 * A bill is due on its date plus the customer's credit days.
 */

export type OpenBill = {
  bill: string;
  date: string;
  due: string;
  amount: number;
  open: number;
  /** Days past the due date; 0 or less means not yet due. */
  overdueDays: number;
};

export const ageingBuckets = [
  { key: "notDue", label: "Not yet due" },
  { key: "d0_15", label: "0–15 days" },
  { key: "d16_30", label: "16–30 days" },
  { key: "d31_60", label: "31–60 days" },
  { key: "d60", label: "60+ days" },
] as const;
export type BucketKey = (typeof ageingBuckets)[number]["key"];

export function bucketOf(overdueDays: number): BucketKey {
  if (overdueDays <= 0) return "notDue";
  if (overdueDays <= 15) return "d0_15";
  if (overdueDays <= 30) return "d16_30";
  if (overdueDays <= 60) return "d31_60";
  return "d60";
}

function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

const round = (n: number) => Math.round(n * 100) / 100;

function billLabel(key: string) {
  if (key.startsWith("entry:")) return "No bill no.";
  if (key.startsWith("refund:")) return "Refund";
  if (key.startsWith("opening:")) return "Opening balance";
  if (key.startsWith("adjust:")) return "Balance adjustment";
  return key;
}

export function customerBills(
  entries: ReadonlyArray<AnalyticsEntry>,
  customerId: string,
  creditDays: number,
  today: string,
) {
  const mine = entries
    .filter((e) => e.customer_id === customerId)
    .sort(
      (a, b) =>
        entryDay(a).localeCompare(entryDay(b)) ||
        a.created_at.localeCompare(b.created_at) ||
        a.id.localeCompare(b.id),
    );
  const bills = new Map<string, { bill: string; date: string; amount: number; open: number }>();
  let unallocated = 0; // money received that has no bill left to pay (an advance)
  const credits: { bill: string | null; amount: number }[] = [];

  for (const e of mine) {
    if (e.kind === "balance_adjustments") {
      // Opening balance or a manual increase is treated like a bill; a decrease is like a payment.
      const effect = adjustmentEffect(e);
      if (effect > 0) {
        const key = `${e.is_opening ? "opening" : "adjust"}:${e.id}`;
        bills.set(key, { bill: key, date: entryDay(e), amount: effect, open: effect });
      } else credits.push({ bill: null, amount: -effect });
      continue;
    }
    if (
      e.kind === "sales" ||
      e.kind === "sale_charges" ||
      (e.kind === "payments" && e.direction === "out")
    ) {
      // A refund paid to the customer is money they owe back, treated like a small bill.
      const key =
        e.kind === "payments" ? `refund:${e.id}` : e.bill_no || `entry:${savedEntryId(e.id)}`;
      const amount =
        e.kind === "sales"
          ? billedAmount(e)
          : e.kind === "sale_charges"
            ? chargeAmount(e)
            : Number(e.payment_amount);
      const b = bills.get(key) ?? { bill: key, date: entryDay(e), amount: 0, open: 0 };
      b.amount += amount;
      b.open += amount;
      bills.set(key, b);
    } else if (e.kind === "returns" && e.direction === "in") {
      credits.push({ bill: e.bill_no ?? null, amount: billedAmount(e) });
    } else if (
      (e.kind === "payments" && e.direction === "in") ||
      e.kind === "discounts" ||
      e.kind === "write_offs"
    ) {
      credits.push({ bill: e.bill_no ?? null, amount: Number(e.payment_amount) });
    }
  }

  // Bills are all known first, so a payment made before a later bill can still pay it (as an advance).
  const ordered = [...bills.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.bill.localeCompare(b.bill),
  );
  for (const c of credits) {
    let left = c.amount;
    const target = c.bill ? bills.get(c.bill) : undefined;
    if (target) {
      const used = Math.min(left, Math.max(0, target.open));
      target.open -= used;
      left -= used;
    }
    for (const b of ordered) {
      if (left <= 0) break;
      if (b.open <= 0) continue;
      const used = Math.min(left, b.open);
      b.open -= used;
      left -= used;
    }
    unallocated += left;
  }

  const open: OpenBill[] = ordered
    .filter((b) => round(b.open) > 0)
    .map((b) => {
      const due = addDays(b.date, Math.max(0, creditDays));
      return {
        bill: billLabel(b.bill),
        date: b.date,
        due,
        amount: round(b.amount),
        open: round(b.open),
        overdueDays: daysBetween(due, today),
      };
    });
  const buckets = Object.fromEntries(ageingBuckets.map((b) => [b.key, 0])) as Record<
    BucketKey,
    number
  >;
  for (const b of open) buckets[bucketOf(b.overdueDays)] += b.open;
  for (const k of Object.keys(buckets) as BucketKey[]) buckets[k] = round(buckets[k]);
  const totalOpen = round(open.reduce((s, b) => s + b.open, 0));
  const overdue = round(totalOpen - buckets.notDue);
  return {
    open,
    buckets,
    totalOpen,
    overdue,
    advance: round(unallocated),
    oldestOverdueDays: open.reduce((m, b) => Math.max(m, b.overdueDays), 0),
  };
}
