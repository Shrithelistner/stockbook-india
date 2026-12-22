import { entryDay, type AnalyticsEntry } from "@/lib/stockbook-analytics";

export type FeedbackNote = { date: string; note: string; tag: string; rating: number | null };
export type CustomerAlert = { days?: number | undefined; paused?: boolean };
export type SalesAssistSettings = {
  default_days: number;
  customers: Record<string, CustomerAlert>;
  feedback: Record<string, FeedbackNote[]>;
};

export const DEFAULT_ALERT_DAYS = 30;
export const MAX_NOTES_PER_CUSTOMER = 100;

export function asSalesAssistSettings(value: unknown): SalesAssistSettings {
  const v = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const days = Number(v["default_days"]);
  const obj = (x: unknown) =>
    typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, never>) : {};
  return {
    default_days: Number.isFinite(days) && days > 0 ? days : DEFAULT_ALERT_DAYS,
    customers: obj(v["customers"]),
    feedback: obj(v["feedback"]),
  };
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

export type CustomerActivity = {
  customer_id: string;
  firstOrder: string | null;
  lastOrder: string | null;
  orderDays: number;
  /** Average days between order days, or null with fewer than two order days. */
  averageGap: number | null;
  salesValue: number;
  outstanding: number;
  lastPayment: string | null;
};

/**
 * Per-customer order and money summary.
 * Outstanding = sales − customer returns − payments received − discounts − write-offs + refunds paid
 * (same rule as the database's customer balances).
 * Several sale entries on one day count as one order day.
 */
export function customerActivity(entries: ReadonlyArray<AnalyticsEntry>) {
  const map = new Map<string, CustomerActivity & { days: Set<string> }>();
  const get = (id: string) => {
    let a = map.get(id);
    if (!a) {
      a = {
        customer_id: id,
        firstOrder: null,
        lastOrder: null,
        orderDays: 0,
        averageGap: null,
        salesValue: 0,
        outstanding: 0,
        lastPayment: null,
        days: new Set(),
      };
      map.set(id, a);
    }
    return a;
  };
  for (const e of entries) {
    if (!e.customer_id) continue;
    const a = get(e.customer_id);
    const date = entryDay(e);
    const amount = Number(e.total_amount ?? 0);
    if (e.kind === "sales") {
      a.days.add(date);
      a.salesValue += amount;
      a.outstanding += amount;
    } else if (e.kind === "returns" && e.direction === "in") a.outstanding -= amount;
    else if (e.kind === "discounts" || e.kind === "write_offs")
      a.outstanding -= Number(e.payment_amount);
    else if (e.kind === "payments") {
      const pay = Number(e.payment_amount);
      if (e.direction === "in") {
        a.outstanding -= pay;
        if (!a.lastPayment || date > a.lastPayment) a.lastPayment = date;
      } else a.outstanding += pay;
    }
  }
  const result = new Map<string, CustomerActivity>();
  for (const { days, ...a } of map.values()) {
    const sorted = [...days].sort();
    a.orderDays = sorted.length;
    a.firstOrder = sorted[0] ?? null;
    a.lastOrder = sorted[sorted.length - 1] ?? null;
    a.averageGap =
      sorted.length > 1
        ? daysBetween(sorted[0]!, sorted[sorted.length - 1]!) / (sorted.length - 1)
        : null;
    a.outstanding = Math.round(a.outstanding * 100) / 100;
    result.set(a.customer_id, a);
  }
  return result;
}

/** Whether a customer has gone quiet: no order for more than their alert days. */
export function reorderStatus(
  activity: CustomerActivity | undefined,
  alert: CustomerAlert | undefined,
  defaultDays: number,
  today: string,
) {
  const limit = alert?.days && alert.days > 0 ? alert.days : defaultDays;
  const since = activity?.lastOrder ? daysBetween(activity.lastOrder, today) : null;
  const overdue = !alert?.paused && since !== null && since > limit;
  return { limit, since, overdue, paused: Boolean(alert?.paused) };
}

/**
 * Payment reminder: money is owed and nothing has been received for longer than the credit days.
 * Without bill numbers this is an estimate; it counts from the last payment, or the first order.
 */
export function paymentDue(activity: CustomerActivity, creditDays: number, today: string) {
  if (activity.outstanding <= 0) return null;
  const from = activity.lastPayment ?? activity.firstOrder;
  if (!from) return null;
  const waited = daysBetween(from, today);
  const allowed = creditDays > 0 ? creditDays : DEFAULT_ALERT_DAYS;
  return waited > allowed ? { waited, allowed } : null;
}

export type ItemBuyer = {
  customer_id: string;
  lastDate: string;
  lastRate: number;
  lastQuantity: number;
  totalQuantity: number;
  times: number;
};

/** Every customer who bought an item, newest buyer first. */
export function itemBuyers(
  entries: ReadonlyArray<AnalyticsEntry & { rate: number }>,
  itemId: string,
): ItemBuyer[] {
  const map = new Map<string, ItemBuyer & { lastAt: string }>();
  for (const e of entries) {
    if (e.kind !== "sales" || e.item_id !== itemId || !e.customer_id) continue;
    const b = map.get(e.customer_id);
    const q = Number(e.quantity);
    if (!b) {
      map.set(e.customer_id, {
        customer_id: e.customer_id,
        lastAt: `${entryDay(e)}|${e.created_at}`,
        lastDate: entryDay(e),
        lastRate: Number(e.rate),
        lastQuantity: q,
        totalQuantity: q,
        times: 1,
      });
      continue;
    }
    b.totalQuantity += q;
    b.times += 1;
    const at = `${entryDay(e)}|${e.created_at}`;
    if (at > b.lastAt) {
      b.lastAt = at;
      b.lastDate = entryDay(e);
      b.lastRate = Number(e.rate);
      b.lastQuantity = q;
    }
  }
  return [...map.values()]
    .map(({ lastAt: _lastAt, ...b }) => b)
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate));
}
