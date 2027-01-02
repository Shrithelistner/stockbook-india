/**
 * Owner insights to sell more and lose less, worked out from entries already in the app.
 * All dates are India dates (YYYY-MM-DD); quantities are in each item's own unit.
 */
import { entryDay, istDate, type AnalyticsEntry } from "@/lib/stockbook-analytics";
import { daysBetween } from "@/lib/stockbook-sales-assist";

type Entry = AnalyticsEntry & { rate?: number };
type StockRow = {
  id: string;
  name: string;
  unit: string;
  current_stock: number;
  average_cost: number;
};
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Same dates one year earlier (29 Feb becomes 28 Feb). */
export function lastYear(date: string) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const day = m === 2 && d === 29 ? 28 : d;
  return `${y - 1}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The day each item was first in stock: its first entry or purchase in the app, or the day it was
 * added if it was added with opening stock.
 */
export function firstStocked(
  entries: ReadonlyArray<Entry>,
  bought: ReadonlyArray<Pick<BoughtLine, "item_id" | "date">>,
  openings: ReadonlyArray<{ id: string; opening_stock: number; created_at: string }>,
): Map<string, string> {
  const first = new Map<string, string>();
  const seen = (id: string, day: string) => {
    const known = first.get(id);
    if (day && (!known || day < known)) first.set(id, day);
  };
  for (const e of entries) if (e.item_id) seen(e.item_id, entryDay(e));
  for (const b of bought) seen(b.item_id, b.date);
  for (const o of openings) if (Number(o.opening_stock) > 0) seen(o.id, istDate(o.created_at));
  return first;
}

export type PlannerRow = {
  item_id: string;
  name: string;
  unit: string;
  soldQty: number;
  soldValue: number;
  customers: number;
  currentStock: number;
  /** What to buy so stock covers last year's sales for the period. */
  suggested: number;
};

/**
 * Purchase planner: what sold in a past period (e.g. the same month last year), against stock now.
 * Customer returns in the period are taken off.
 */
export function purchasePlanner(
  entries: ReadonlyArray<Entry>,
  stock: ReadonlyArray<StockRow>,
  from: string,
  to: string,
): PlannerRow[] {
  const sold = new Map<string, { qty: number; value: number; customers: Set<string> }>();
  for (const e of entries) {
    if (!e.item_id) continue;
    const day = entryDay(e);
    if (day < from || day > to) continue;
    const sign = e.kind === "sales" ? 1 : e.kind === "returns" && e.direction === "in" ? -1 : 0;
    if (!sign) continue;
    const row = sold.get(e.item_id) ?? { qty: 0, value: 0, customers: new Set<string>() };
    row.qty += sign * Number(e.quantity);
    row.value += sign * Number(e.total_amount ?? 0);
    if (sign > 0 && e.customer_id) row.customers.add(e.customer_id);
    sold.set(e.item_id, row);
  }
  return stock
    .map((s) => {
      const x = sold.get(s.id);
      const soldQty = r2(x?.qty ?? 0);
      const currentStock = Number(s.current_stock);
      return {
        item_id: s.id,
        name: s.name,
        unit: s.unit,
        soldQty,
        soldValue: r2(x?.value ?? 0),
        customers: x?.customers.size ?? 0,
        currentStock,
        suggested: r2(Math.max(0, soldQty - Math.max(0, currentStock))),
      };
    })
    .filter((r) => r.soldQty > 0)
    .sort((a, b) => b.soldValue - a.soldValue);
}

export type SlowRow = {
  item_id: string;
  name: string;
  unit: string;
  stock: number;
  value: number;
  lastSale: string | null;
  daysSince: number | null;
};

/**
 * Items with stock but no sale for `days` days, biggest money stuck first. An item never sold
 * counts from the day it was first in stock, so goods that just arrived are not called slow.
 */
export function slowMoving(
  entries: ReadonlyArray<Entry>,
  stock: ReadonlyArray<StockRow>,
  today: string,
  days: number,
  stockedSince: ReadonlyMap<string, string> = new Map(),
): SlowRow[] {
  const last = new Map<string, string>();
  for (const e of entries) {
    if (e.kind !== "sales" || !e.item_id) continue;
    const d = entryDay(e);
    if (d > (last.get(e.item_id) ?? "")) last.set(e.item_id, d);
  }
  return stock
    .filter((s) => Number(s.current_stock) > 0)
    .map((s) => {
      const lastSale = last.get(s.id) ?? null;
      return {
        item_id: s.id,
        name: s.name,
        unit: s.unit,
        stock: Number(s.current_stock),
        value: r2(Number(s.current_stock) * Number(s.average_cost)),
        lastSale,
        daysSince: lastSale ? daysBetween(lastSale, today) : null,
      };
    })
    .filter((r) => {
      if (r.daysSince !== null) return r.daysSince >= days;
      const since = stockedSince.get(r.item_id);
      return !since || daysBetween(since, today) >= days;
    })
    .sort((a, b) => b.value - a.value);
}

export type MarginRow = {
  item_id: string;
  name: string;
  unit: string;
  qty: number;
  avgRate: number;
  avgCost: number;
  /** Null when the cost is not known, so it is never shown as a 100% margin. */
  marginPct: number | null;
  currentCost: number;
  /** Margin if sold at the recent average rate against today's average cost. Null as above. */
  marginNowPct: number | null;
};

/**
 * Margin per item over recent sales (from `from`): average selling rate against the cost of
 * each sale, and against today's cost. Sales with no known cost are left out of the margin.
 * Items with a cost missing come first, then the lowest margin.
 */
export function itemMargins(
  entries: ReadonlyArray<Entry>,
  saleUnitCost: ReadonlyMap<string, number>,
  stock: ReadonlyArray<StockRow>,
  from: string,
): MarginRow[] {
  type Sums = { qty: number; value: number; costedQty: number; costedValue: number; cost: number };
  const agg = new Map<string, Sums>();
  for (const e of entries) {
    if (e.kind !== "sales" || !e.item_id || entryDay(e) < from) continue;
    const unit = saleUnitCost.get(e.id);
    if (unit === undefined) continue;
    const a = agg.get(e.item_id) ?? { qty: 0, value: 0, costedQty: 0, costedValue: 0, cost: 0 };
    a.qty += Number(e.quantity);
    a.value += Number(e.total_amount ?? 0);
    if (unit > 0) {
      a.costedQty += Number(e.quantity);
      a.costedValue += Number(e.total_amount ?? 0);
      a.cost += unit * Number(e.quantity);
    }
    agg.set(e.item_id, a);
  }
  const pct = (rate: number, cost: number) =>
    cost > 0 ? (rate > 0 ? r2(((rate - cost) / rate) * 100) : 0) : null;
  const lowest = (r: MarginRow) => Math.min(r.marginPct ?? -Infinity, r.marginNowPct ?? -Infinity);
  return stock
    .filter((s) => agg.has(s.id))
    .map((s) => {
      const a = agg.get(s.id)!;
      const avgRate = a.qty ? a.value / a.qty : 0;
      const avgCost = a.costedQty ? a.cost / a.costedQty : 0;
      return {
        item_id: s.id,
        name: s.name,
        unit: s.unit,
        qty: r2(a.qty),
        avgRate: r2(avgRate),
        avgCost: r2(avgCost),
        marginPct: pct(a.costedQty ? a.costedValue / a.costedQty : 0, avgCost),
        currentCost: r2(Number(s.average_cost)),
        marginNowPct: pct(avgRate, Number(s.average_cost)),
      };
    })
    .sort((a, b) => {
      const x = lowest(a);
      const y = lowest(b);
      return x === y ? 0 : x - y; // two missing costs are equal; -Infinity minus itself is not a number
    });
}

export type OfferRow = {
  item_id: string;
  times: number;
  lastDate: string;
  lastRate: number;
  lastQty: number;
  /** Usual days between this customer's orders of the item, or null if bought once. */
  usualGap: number | null;
  daysSince: number;
  due: boolean;
};

/**
 * What to offer a customer: items they bought before, most "due" first. An item is due when it is
 * longer than usual since they last bought it (or over 30 days for something bought only once).
 */
export function whatToOffer(entries: ReadonlyArray<Entry>, customerId: string, today: string) {
  const byItem = new Map<
    string,
    { days: Set<string>; lastAt: string; lastRate: number; lastQty: number }
  >();
  for (const e of entries) {
    if (e.kind !== "sales" || e.customer_id !== customerId || !e.item_id) continue;
    const day = entryDay(e);
    const at = `${day}|${e.created_at}`;
    const x = byItem.get(e.item_id) ?? {
      days: new Set<string>(),
      lastAt: "",
      lastRate: 0,
      lastQty: 0,
    };
    x.days.add(day);
    if (at > x.lastAt) {
      x.lastAt = at;
      x.lastRate = Number(e.rate ?? Number(e.total_amount ?? 0) / Number(e.quantity || 1));
      x.lastQty = Number(e.quantity);
    }
    byItem.set(e.item_id, x);
  }
  const rows: OfferRow[] = [];
  for (const [item_id, x] of byItem) {
    const days = [...x.days].sort();
    const lastDate = days[days.length - 1]!;
    const usualGap =
      days.length > 1 ? Math.round(daysBetween(days[0]!, lastDate) / (days.length - 1)) : null;
    const daysSince = daysBetween(lastDate, today);
    rows.push({
      item_id,
      times: days.length,
      lastDate,
      lastRate: r2(x.lastRate),
      lastQty: x.lastQty,
      usualGap,
      daysSince,
      due: daysSince > (usualGap ?? 30),
    });
  }
  return rows.sort(
    (a, b) => Number(b.due) - Number(a.due) || b.times - a.times || b.daysSince - a.daysSince,
  );
}

export type WinBackRow = {
  customer_id: string;
  recent: number;
  before: number;
  dropPct: number;
  lastOrder: string | null;
};

/**
 * Customers buying much less than before: sales in the last 90 days against their average for a
 * 90-day stretch over the 270 days before that. Only customers who bought at least `minBefore`.
 */
export function winBack(
  entries: ReadonlyArray<Entry>,
  today: string,
  minDropPct = 50,
  minBefore = 5000,
): WinBackRow[] {
  const recentFrom = addDays(today, -90);
  const beforeFrom = addDays(today, -360);
  const map = new Map<string, { recent: number; before: number; last: string | null }>();
  for (const e of entries) {
    if (e.kind !== "sales" || !e.customer_id) continue;
    const d = entryDay(e);
    if (d < beforeFrom || d > today) continue;
    const x = map.get(e.customer_id) ?? { recent: 0, before: 0, last: null };
    const value = Number(e.total_amount ?? 0);
    if (d >= recentFrom) x.recent += value;
    else x.before += value;
    if (!x.last || d > x.last) x.last = d;
    map.set(e.customer_id, x);
  }
  const rows: WinBackRow[] = [];
  for (const [customer_id, x] of map) {
    const usual = x.before / 3; // three 90-day stretches before the recent one
    if (x.before < minBefore || usual <= 0) continue;
    const dropPct = r2(((usual - x.recent) / usual) * 100);
    if (dropPct >= minDropPct)
      rows.push({
        customer_id,
        recent: r2(x.recent),
        before: r2(usual),
        dropPct,
        lastOrder: x.last,
      });
  }
  return rows.sort((a, b) => b.before - b.recent - (a.before - a.recent));
}

/** Customers who bought any of these items (or, if asked, the same categories), latest buyer first. */
export function buyersOf(
  entries: ReadonlyArray<Entry>,
  itemIds: ReadonlySet<string>,
): { customer_id: string; lastDate: string; times: number }[] {
  const map = new Map<string, { lastDate: string; days: Set<string> }>();
  for (const e of entries) {
    if (e.kind !== "sales" || !e.customer_id || !e.item_id || !itemIds.has(e.item_id)) continue;
    const d = entryDay(e);
    const x = map.get(e.customer_id) ?? { lastDate: d, days: new Set<string>() };
    if (d > x.lastDate) x.lastDate = d;
    x.days.add(d);
    map.set(e.customer_id, x);
  }
  return [...map]
    .map(([customer_id, x]) => ({ customer_id, lastDate: x.lastDate, times: x.days.size }))
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate));
}

export function newStockMessage(customer: string, items: ReadonlyArray<string>, company: string) {
  const list = items.join(", ");
  return `Namaste ${customer}, new stock of ${list} has arrived${company ? ` at ${company}` : ""}. Tell us if you'd like us to keep some aside for you. Thank you.`;
}

export type BoughtLine = {
  item_id: string;
  date: string;
  supplier_id: string | null;
  supplier_name: string;
  import: boolean;
  quantity: number;
  rate: number;
  landed: number;
};

export type ReorderRow = {
  item_id: string;
  name: string;
  unit: string;
  stock: number;
  perMonth: number;
  seasonPct: number | null;
  expected: number;
  order: number;
  leadDays: number;
  supplier_id: string | null;
  supplier_name: string;
  lastRate: number | null;
  lastImport: boolean;
  landedCost: number;
  value: number;
};

const MIN_SPEED_DAYS = 14;

/**
 * What to order now, judged from past sales.
 * Speed = net quantity sold in the last 90 days, per day. An item (or an app) with fewer days of
 * records uses the days it has, but at least MIN_SPEED_DAYS so one big bill does not look like a
 * daily habit. Season = how last year's same coming period compared with the 90 days before it
 * (kept between half and 3 times), only if the records cover all of those 90 days. An item that sold
 * nothing lately but sold in this season last year uses last year's quantity.
 * Need = speed × season × (days of stock to keep + days the supplier takes); order = need − stock.
 */
export function reorderPlan(
  entries: ReadonlyArray<Entry>,
  stock: ReadonlyArray<StockRow>,
  bought: ReadonlyArray<BoughtLine>,
  today: string,
  coverDays: number,
  /** Days to delivery: one number, or per supplier (null = no supplier yet). */
  leadDays: number | ((supplierId: string | null) => number),
  stockedSince: ReadonlyMap<string, string> = firstStocked(entries, bought, []),
): ReorderRow[] {
  const ly = lastYear(today);
  let firstSale = today; // when sales began in the app
  const sold = new Map<string, Array<[string, number]>>();
  for (const e of entries) {
    if (!e.item_id || e.is_opening) continue;
    const sign = e.kind === "sales" ? 1 : e.kind === "returns" && e.direction === "in" ? -1 : 0;
    if (!sign) continue;
    const list = sold.get(e.item_id) ?? [];
    const day = entryDay(e);
    if (sign > 0 && day < firstSale) firstSale = day;
    list.push([day, sign * Number(e.quantity)]);
    sold.set(e.item_id, list);
  }
  const lastBuy = new Map<string, BoughtLine>();
  for (const b of bought) {
    const prev = lastBuy.get(b.item_id);
    if (!prev || b.date >= prev.date) lastBuy.set(b.item_id, b);
  }
  const sum = (list: ReadonlyArray<[string, number]>, from: string, to: string) =>
    list.reduce((t, [d, q]) => (d >= from && d <= to ? t + q : t), 0);
  return stock
    .map((s) => {
      const last = lastBuy.get(s.id);
      const supplierId = last?.supplier_id ?? null;
      const lead = Math.max(0, typeof leadDays === "number" ? leadDays : leadDays(supplierId));
      const horizon = Math.max(1, coverDays + lead);
      const list = sold.get(s.id) ?? [];
      const stocked = stockedSince.get(s.id) ?? firstSale;
      const recordsFrom = stocked > firstSale ? stocked : firstSale;
      const speedDays = Math.min(90, Math.max(MIN_SPEED_DAYS, daysBetween(recordsFrom, today) + 1));
      const recent = Math.max(0, sum(list, addDays(today, -89), today));
      const lyPrior = sum(list, addDays(ly, -90), addDays(ly, -1));
      const lyNext = sum(list, ly, addDays(ly, horizon - 1));
      let season: number | null = null;
      if (lyPrior > 0 && lyNext > 0 && recordsFrom <= addDays(ly, -90))
        season = Math.min(3, Math.max(0.5, lyNext / horizon / (lyPrior / 90)));
      let expected = (recent / speedDays) * horizon * (season ?? 1);
      if (recent === 0 && lyNext > 0) expected = lyNext;
      const have = Math.max(0, Number(s.current_stock));
      const order = Math.max(0, Math.ceil(Math.round((expected - have) * 1e6) / 1e6));
      const landedCost =
        last && last.quantity > 0 ? last.landed / last.quantity : Number(s.average_cost);
      return {
        item_id: s.id,
        name: s.name,
        unit: s.unit,
        stock: Number(s.current_stock),
        perMonth: r2((recent / speedDays) * 30),
        seasonPct: season === null ? null : Math.round((season - 1) * 100),
        expected: r2(expected),
        order,
        leadDays: lead,
        supplier_id: supplierId,
        supplier_name: last?.supplier_name || "No supplier yet",
        lastRate: last ? Number(last.rate) : null,
        lastImport: last?.import ?? false,
        landedCost: r2(landedCost),
        value: r2(order * landedCost),
      };
    })
    .filter((r) => r.order > 0)
    .sort((a, b) => a.supplier_name.localeCompare(b.supplier_name) || b.value - a.value);
}
