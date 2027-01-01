/**
 * Cost of each sale, worked out from today's records, so correcting a purchase rate (or an item's
 * opening cost) also corrects the profit on goods already sold.
 *
 * Same weighted-average method and order as the database's stockbook_inventory_replay_at, which
 * still saves a cost with every sale (sale_cost_snapshots). That saved cost is now only a fallback.
 * Pure functions so the numbers can be tested without the database.
 */
import { entryDay, istDate, type AnalyticsEntry } from "@/lib/stockbook-analytics";

export type CostEntry = Pick<
  AnalyticsEntry,
  "id" | "kind" | "item_id" | "quantity" | "direction" | "created_at" | "entry_date"
> & { rate: number; landed_expense: number };

export type CostRecords = {
  /** Not deleted. */
  entries: ReadonlyArray<CostEntry>;
  /** Includes deleted items, because their old sales still count. */
  items: ReadonlyArray<{ id: string; opening_stock: number }>;
  itemCosts: ReadonlyArray<{ item_id: string; opening_cost: number }>;
  /** Not deleted. */
  purchases: ReadonlyArray<{
    id: string | null;
    purchase_date: string | null;
    created_at: string | null;
  }>;
  /** Not deleted. */
  purchaseLines: ReadonlyArray<{
    id: string;
    purchase_id: string;
    item_id: string;
    quantity: number;
    base_amount: number;
    allocated_extra: number;
  }>;
  /** Charges added to a purchase later. Not deleted. */
  lateCharges: ReadonlyArray<{ id: string; created_at: string }>;
  lateChargeSplits: ReadonlyArray<{
    id: string;
    addition_id: string;
    line_id: string;
    amount: number;
  }>;
};

type StockEvent = {
  id: string;
  day: string;
  at: string;
  type: "sale" | "purchase" | "in" | "out" | "late_charge";
  quantity: number;
  amount: number;
};

/** Plain text comparison: localeCompare skips punctuation, which misorders timestamps. */
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function saleUnitCosts(
  records: CostRecords,
  savedCost: ReadonlyMap<string, number>,
): Map<string, number> {
  const events = new Map<string, StockEvent[]>();
  const add = (itemId: string, event: StockEvent) => {
    const list = events.get(itemId);
    if (list) list.push(event);
    else events.set(itemId, [event]);
  };

  for (const e of records.entries) {
    if (!e.item_id || !["sales", "purchases", "returns", "adjustments"].includes(e.kind)) continue;
    const quantity = Number(e.quantity);
    add(e.item_id, {
      id: e.id,
      day: entryDay(e),
      at: e.created_at,
      type:
        e.kind === "sales"
          ? "sale"
          : e.kind === "purchases"
            ? "purchase"
            : e.direction === "in"
              ? "in"
              : "out",
      quantity,
      amount: Number(e.rate) * quantity + Number(e.landed_expense),
    });
  }
  const purchases = new Map(records.purchases.map((p) => [p.id, p]));
  const lineItem = new Map<string, string>();
  for (const l of records.purchaseLines) {
    const p = purchases.get(l.purchase_id);
    if (!p?.purchase_date || !p.created_at) continue;
    lineItem.set(l.id, l.item_id);
    add(l.item_id, {
      id: l.id,
      day: p.purchase_date,
      at: p.created_at,
      type: "purchase",
      quantity: Number(l.quantity),
      amount: Number(l.base_amount) + Number(l.allocated_extra),
    });
  }
  // Charges added later count from the day they were added, so earlier sales keep their cost.
  const chargeTime = new Map(records.lateCharges.map((c) => [c.id, c.created_at]));
  for (const s of records.lateChargeSplits) {
    const at = chargeTime.get(s.addition_id);
    const itemId = lineItem.get(s.line_id);
    if (!at || !itemId) continue;
    add(itemId, {
      id: s.id,
      day: istDate(at),
      at,
      type: "late_charge",
      quantity: 0,
      amount: Number(s.amount),
    });
  }

  const openingStock = new Map(records.items.map((i) => [i.id, Number(i.opening_stock)]));
  const openingCost = new Map(records.itemCosts.map((c) => [c.item_id, Number(c.opening_cost)]));
  const result = new Map(savedCost);

  for (const [itemId, list] of events) {
    const opening = openingStock.get(itemId);
    if (opening === undefined) continue; // item not loaded: keep the saved cost
    list.sort((a, b) => compare(a.day, b.day) || compare(a.at, b.at) || compare(a.id, b.id));
    let stock = opening;
    let cost = openingCost.get(itemId) ?? 0;
    let costKnown = opening > 0 || cost > 0;
    const taken = new Set<StockEvent>();
    const receive = (quantity: number, unitCost: number) => {
      const held = Math.max(stock, 0);
      if (held + quantity > 0) cost = (held * cost + quantity * unitCost) / (held + quantity);
      stock += quantity;
    };
    const buy = (e: StockEvent) => {
      taken.add(e);
      if (e.quantity <= 0) return;
      receive(e.quantity, e.amount / e.quantity);
      costKnown = true;
    };

    list.forEach((e, index) => {
      if (taken.has(e)) return;
      if (e.type === "purchase") buy(e);
      else if (e.type === "in") receive(e.quantity, cost);
      else if (e.type === "out") stock -= e.quantity;
      else if (e.type === "late_charge") {
        if (stock > 0) cost = Math.max(0, cost + e.amount / stock);
      } else {
        // More sold than was in stock: the goods came from a purchase typed in later that day, for
        // example a wrong bill that was deleted and entered again.
        for (let i = index + 1; stock < e.quantity && list[i]?.day === e.day; i++) {
          const later = list[i]!;
          if (later.type === "purchase" && !taken.has(later)) buy(later);
        }
        // Nothing bought by this date: the cost saved with the sale is the best we have.
        result.set(e.id, costKnown ? cost : (savedCost.get(e.id) ?? cost));
        stock -= e.quantity;
      }
    });
  }
  return result;
}
