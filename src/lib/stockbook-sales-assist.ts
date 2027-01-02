import { toPaise } from "@/lib/stockbook-round-off";
import {
  adjustmentEffect,
  billKey,
  billedAmount,
  chargeAmount,
  entryDay,
  type AnalyticsEntry,
} from "@/lib/stockbook-analytics";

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
    const amount = billedAmount(e);
    if (e.kind === "sales") {
      a.days.add(date);
      a.salesValue += Number(e.total_amount ?? 0);
      a.outstanding += amount;
    } else if (e.kind === "returns" && e.direction === "in") a.outstanding -= amount;
    else if (e.kind === "sale_charges") a.outstanding += chargeAmount(e);
    else if (e.kind === "balance_adjustments") a.outstanding += adjustmentEffect(e);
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
    a.outstanding = toPaise(a.outstanding);
    result.set(a.customer_id, a);
  }
  return result;
}

/** The customer's own reminder days as typed in a form; blank means the common setting is used. */
export function ownAlertDays(settings: SalesAssistSettings, customerId: string): string {
  const days = settings.customers[customerId]?.days;
  return days && days > 0 ? String(days) : "";
}

/** Saves a customer's own reminder days. Blank goes back to the common setting. */
export function withAlertDays(
  settings: SalesAssistSettings,
  customerId: string,
  typed: string,
): SalesAssistSettings {
  const n = Math.round(Number(typed));
  return {
    ...settings,
    customers: {
      ...settings.customers,
      [customerId]: { ...settings.customers[customerId], days: n > 0 ? n : undefined },
    },
  };
}

/** Plain words for a customer's details, e.g. "After 15 days". */
export function alertText(settings: SalesAssistSettings, customerId: string): string {
  if (settings.customers[customerId]?.paused) return "Paused";
  const own = ownAlertDays(settings, customerId);
  return own ? `After ${own} days` : `After ${settings.default_days} days (common setting)`;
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

/** The Dashboard's "Today" numbers. */
export function todaySummary(
  entries: ReadonlyArray<AnalyticsEntry>,
  customers: ReadonlyArray<{ id: string; credit_days: number }>,
  settings: SalesAssistSettings,
  today: string,
  overdueFor: (customerId: string, creditDays: number) => number,
) {
  let sales = 0;
  let collected = 0;
  const bills = new Set<string>();
  for (const e of entries) {
    if (entryDay(e) !== today) continue;
    if (e.kind === "sales") {
      sales += billedAmount(e);
      bills.add(billKey(e));
    } else if (e.kind === "sale_charges") sales += chargeAmount(e);
    else if (e.kind === "payments" && e.direction === "in" && e.customer_id)
      collected += Number(e.payment_amount);
  }
  const activity = customerActivity(entries);
  let toCall = 0;
  let overdue = 0;
  let overdueCustomers = 0;
  for (const c of customers) {
    if (
      reorderStatus(activity.get(c.id), settings.customers[c.id], settings.default_days, today)
        .overdue
    )
      toCall += 1;
    const o = overdueFor(c.id, c.credit_days);
    if (o > 0) {
      overdue += o;
      overdueCustomers += 1;
    }
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    sales: r2(sales),
    bills: bills.size,
    collected: r2(collected),
    toCall,
    overdue: r2(overdue),
    overdueCustomers,
  };
}
