/**
 * Owner analytics: profit = sales value − cost of the goods on the sale date (stockbook-sale-cost).
 * Pure functions so the numbers can be tested without the database.
 */

import { toPaise } from "@/lib/stockbook-round-off";
export type AnalyticsEntry = {
  id: string;
  kind: string;
  item_id: string | null;
  customer_id: string | null;
  supplier_id: string | null;
  quantity: number;
  total_amount: number | null;
  payment_amount: number;
  direction: string;
  created_at: string;
  /** Business date of the entry (YYYY-MM-DD). Older data may not have it. */
  entry_date?: string | null;
  salesman_id?: string | null;
  bill_no?: string | null;
  /** GST on a GST bill (sales and customer returns); 0 otherwise. Not part of profit. */
  gst_amount?: number | null;
  gst_rate?: number | null;
  with_gst?: boolean | null;
  charge_type?: string | null;
  is_opening?: boolean | null;
  notes?: string | null;
};

/**
 * Signed effect of a balance adjustment on what the other side owes.
 * Customer: positive = they owe you more. Supplier: positive = you owe them more.
 */
export function adjustmentEffect(
  e: Pick<AnalyticsEntry, "customer_id" | "direction" | "payment_amount">,
) {
  const amount = Number(e.payment_amount);
  if (e.customer_id) return e.direction === "out" ? amount : -amount;
  return e.direction === "in" ? amount : -amount;
}

/** Hamali or freight billed to the customer: the charge plus any GST on it. */
export function chargeAmount(e: Pick<AnalyticsEntry, "payment_amount" | "gst_amount">) {
  return Number(e.payment_amount) + Number(e.gst_amount ?? 0);
}

/** What the customer pays for a sale or gets back for a return: value plus any GST. */
export function billedAmount(e: Pick<AnalyticsEntry, "total_amount" | "gst_amount">) {
  return toPaise(Number(e.total_amount ?? 0) + Number(e.gst_amount ?? 0));
}

/** The day an entry belongs to: its entry date, else the India date it was recorded. */
export function entryDay(e: Pick<AnalyticsEntry, "entry_date" | "created_at">) {
  return e.entry_date || istDate(e.created_at);
}
/** One key per bill: the same bill number used for two customers is two bills. */
export const billKey = (e: Pick<AnalyticsEntry, "id" | "bill_no" | "customer_id">) =>
  e.bill_no ? `${e.customer_id}|${e.bill_no}` : e.id;
/** Sort key: business date, then the moment it was recorded. */
const entryOrder = (e: AnalyticsEntry) => `${entryDay(e)}|${e.created_at}|${e.id}`;

export type Grain = "day" | "month" | "quarter" | "year";

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Calendar date in India (YYYY-MM-DD). Times are stored in UTC; a sale at 1 am IST belongs to that IST day. */
export function istDate(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso; // already a plain date (purchase_date)
  return new Date(Date.parse(iso) + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Indian financial year, April to March. 2027-02-10 → start 2026, label "FY 2026-27". */
export function financialYear(date: string) {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const start = month >= 4 ? year : year - 1;
  return { start, label: `FY ${start}-${String((start + 1) % 100).padStart(2, "0")}` };
}

/** Q1 = Apr–Jun, Q2 = Jul–Sep, Q3 = Oct–Dec, Q4 = Jan–Mar. */
export function financialQuarter(date: string) {
  const month = Number(date.slice(5, 7));
  return Math.floor(((month + 8) % 12) / 3) + 1;
}

/** Sortable key plus a readable label for a period. */
export function periodOf(date: string, grain: Grain): { key: string; label: string } {
  const fy = financialYear(date);
  if (grain === "day") {
    const [y, m, d] = date.split("-");
    return { key: date, label: `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}` };
  }
  if (grain === "month") {
    const [y, m] = date.split("-");
    return { key: `${y}-${m}`, label: `${MONTHS[Number(m) - 1]} ${y}` };
  }
  if (grain === "quarter") {
    const q = financialQuarter(date);
    return { key: `${fy.start}-Q${q}`, label: `Q${q} ${fy.label}` };
  }
  return { key: String(fy.start), label: fy.label };
}

export type ProfitLine = {
  entry_id: string;
  kind: "sale" | "return" | "discount";
  salesman_id: string | null;
  /** Identifies the bill. Two customers can have the same bill number, so it includes the customer. */
  bill: string;
  date: string;
  customer_id: string | null;
  item_id: string | null;
  quantity: number;
  revenue: number;
  cost: number;
  /** True when no cost snapshot was found, so cost is an estimate. */
  estimated: boolean;
};

/**
 * Turns sales and customer returns into profit lines.
 * A customer return takes back revenue and the cost of the goods coming back. Its cost uses the
 * average cost of that customer's earlier sales of that item, else the item's average sale
 * cost, so profit on the original sale is not changed.
 */
export function buildProfitLines(
  entries: ReadonlyArray<AnalyticsEntry>,
  saleUnitCost: ReadonlyMap<string, number>,
): ProfitLine[] {
  const sorted = [...entries].sort((a, b) => entryOrder(a).localeCompare(entryOrder(b)));
  const byPair = new Map<string, { qty: number; cost: number }>();
  const byItem = new Map<string, { qty: number; cost: number }>();
  const add = (
    map: Map<string, { qty: number; cost: number }>,
    key: string,
    q: number,
    c: number,
  ) => {
    const v = map.get(key) ?? { qty: 0, cost: 0 };
    v.qty += q;
    v.cost += c;
    map.set(key, v);
  };
  const lines: ProfitLine[] = [];
  for (const e of sorted) {
    const quantity = Number(e.quantity) || 0;
    if (e.kind === "sales") {
      const unit = saleUnitCost.get(e.id);
      const cost = (unit ?? 0) * quantity;
      if (e.item_id) {
        add(byItem, e.item_id, quantity, cost);
        add(byPair, `${e.customer_id}|${e.item_id}`, quantity, cost);
      }
      lines.push({
        entry_id: e.id,
        kind: "sale",
        salesman_id: e.salesman_id ?? null,
        bill: billKey(e),
        date: entryDay(e),
        customer_id: e.customer_id,
        item_id: e.item_id,
        quantity,
        revenue: Number(e.total_amount ?? 0),
        cost,
        estimated: unit === undefined,
      });
    } else if (e.kind === "returns" && e.customer_id && e.direction === "in") {
      const ref =
        byPair.get(`${e.customer_id}|${e.item_id}`) ??
        (e.item_id ? byItem.get(e.item_id) : undefined);
      const unit = ref && ref.qty > 0 ? ref.cost / ref.qty : 0;
      lines.push({
        entry_id: e.id,
        kind: "return",
        salesman_id: e.salesman_id ?? null,
        bill: billKey(e),
        date: entryDay(e),
        customer_id: e.customer_id,
        item_id: e.item_id,
        quantity: -quantity,
        revenue: -Number(e.total_amount ?? 0),
        cost: -unit * quantity,
        estimated: !ref,
      });
    } else if (e.kind === "discounts" && e.customer_id) {
      // Discount allowed: less money for goods already sold, so it comes straight off profit.
      lines.push({
        entry_id: e.id,
        kind: "discount",
        salesman_id: e.salesman_id ?? null,
        bill: billKey(e),
        date: entryDay(e),
        customer_id: e.customer_id,
        item_id: null,
        quantity: 0,
        revenue: -Number(e.payment_amount),
        cost: 0,
        estimated: false,
      });
    }
  }
  return lines;
}

export type Summary = {
  key: string;
  label: string;
  sales: number;
  returns: number;
  discounts: number;
  netSales: number;
  cost: number;
  profit: number;
  margin: number;
  bills: number;
  quantity: number;
  customers: number;
};

/** Adds up profit lines into one row per group, in key order. */
export function summarise(
  lines: ReadonlyArray<ProfitLine>,
  group: (line: ProfitLine) => { key: string; label: string },
): Summary[] {
  const rows = new Map<string, Summary & { customerSet: Set<string>; billSet: Set<string> }>();
  for (const line of lines) {
    const g = group(line);
    let row = rows.get(g.key);
    if (!row) {
      row = {
        ...g,
        sales: 0,
        returns: 0,
        discounts: 0,
        netSales: 0,
        cost: 0,
        profit: 0,
        margin: 0,
        bills: 0,
        quantity: 0,
        customers: 0,
        customerSet: new Set(),
        billSet: new Set(),
      };
      rows.set(g.key, row);
    }
    if (line.kind === "sale") {
      row.sales += line.revenue;
      row.billSet.add(line.bill);
      if (line.customer_id) row.customerSet.add(line.customer_id);
    } else if (line.kind === "return") row.returns += -line.revenue;
    else row.discounts += -line.revenue;
    row.netSales += line.revenue;
    row.cost += line.cost;
    row.quantity += line.quantity;
  }
  return [...rows.values()]
    .map(({ customerSet, billSet, ...row }) => ({
      ...row,
      bills: billSet.size,
      profit: row.netSales - row.cost,
      margin: row.netSales ? ((row.netSales - row.cost) / row.netSales) * 100 : 0,
      customers: customerSet.size,
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

/** Adds a row of zeros for each period that has money movements but no sales, in period order. */
export function withEmptyPeriods(
  rows: ReadonlyArray<Summary>,
  periods: Iterable<{ key: string; label: string }>,
): Summary[] {
  const have = new Set(rows.map((r) => r.key));
  const empty = [...periods].filter((p) => !have.has(p.key));
  const zero = {
    sales: 0,
    returns: 0,
    discounts: 0,
    netSales: 0,
    cost: 0,
    profit: 0,
    margin: 0,
    bills: 0,
    quantity: 0,
    customers: 0,
  };
  return [...rows, ...empty.map((p) => ({ ...p, ...zero }))].sort((a, b) =>
    a.key.localeCompare(b.key),
  );
}

/** CSV with a header row; quotes every cell so commas in names are safe. */
export function toCsv(header: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<unknown>>) {
  const cell = (v: unknown) => {
    const s = typeof v === "number" ? String(Math.round(v * 100) / 100) : String(v ?? "");
    return `"${s.replaceAll('"', '""')}"`;
  };
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

export type GstRow = {
  key: string;
  label: string;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  tax: number;
};

/**
 * Output GST by period from GST bills, less customer returns on GST.
 * Inside the company's state the tax splits into CGST and SGST; other states are IGST.
 */
export function gstSummary(
  entries: ReadonlyArray<AnalyticsEntry>,
  customerState: (customerId: string) => string | null | undefined,
  companyStateId: string | null,
  grain: Grain,
): GstRow[] {
  const rows = new Map<string, GstRow>();
  for (const e of entries) {
    if (!e.with_gst || !e.customer_id) continue;
    const sign =
      e.kind === "sales" || e.kind === "sale_charges"
        ? 1
        : e.kind === "returns" && e.direction === "in"
          ? -1
          : 0;
    if (!sign) continue;
    const p = periodOf(entryDay(e), grain);
    const row = rows.get(p.key) ?? { ...p, taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0 };
    const tax = sign * Number(e.gst_amount ?? 0);
    const state = customerState(e.customer_id);
    const interstate = Boolean(companyStateId && state && state !== companyStateId);
    row.taxable +=
      sign * (e.kind === "sale_charges" ? Number(e.payment_amount) : Number(e.total_amount ?? 0));
    row.tax += tax;
    if (interstate) row.igst += tax;
    else {
      const half = Math.round((tax / 2) * 100) / 100;
      row.cgst += half;
      row.sgst += tax - half;
    }
    rows.set(p.key, row);
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return [...rows.values()]
    .map((r) => ({
      ...r,
      taxable: r2(r.taxable),
      cgst: r2(r.cgst),
      sgst: r2(r.sgst),
      igst: r2(r.igst),
      tax: r2(r.tax),
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}
