/**
 * Owner analytics: profit = sales value − cost at the time of sale (sale_cost_snapshots).
 * Pure functions so the numbers can be tested without the database.
 */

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
};

/** The day an entry belongs to: its entry date, else the India date it was recorded. */
export function entryDay(e: Pick<AnalyticsEntry, "entry_date" | "created_at">) {
  return e.entry_date || istDate(e.created_at);
}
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
 * average snapshot cost of that customer's earlier sales of that item, else the item's average sale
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
        bill: e.bill_no || e.id,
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
        bill: e.bill_no || e.id,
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
        bill: e.bill_no || e.id,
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

/** CSV with a header row; quotes every cell so commas in names are safe. */
export function toCsv(header: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<unknown>>) {
  const cell = (v: unknown) => {
    const s = typeof v === "number" ? String(Math.round(v * 100) / 100) : String(v ?? "");
    return `"${s.replaceAll('"', '""')}"`;
  };
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}
