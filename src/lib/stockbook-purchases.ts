import type { ColourInputs } from "@/lib/stockbook-colours";

export type AllocationMethod = "value" | "quantity" | "manual";
export type PurchaseType = "indian" | "import";
export type PurchaseLineInput = {
  item_id: string;
  quantity: number;
  rate: number;
  manual_extra: number;
  /** How many of each colour, for items kept by colour. */
  colours?: ColourInputs;
};
export const chargeFields = {
  indian: [
    { key: "transport", label: "Transport" },
    { key: "hamali", label: "Hamali" },
    { key: "packing", label: "Packing" },
    { key: "other", label: "Other" },
  ],
  import: [
    { key: "freight", label: "Freight" },
    { key: "customs", label: "Customs" },
    { key: "commission", label: "Agent commission" },
    { key: "other", label: "Other" },
  ],
} as const;
export function roundMoney(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
export function allocatePurchase(
  lines: ReadonlyArray<PurchaseLineInput>,
  exchange: number,
  extra: number,
  method: AllocationMethod,
) {
  if (!Number.isFinite(exchange) || exchange <= 0 || !Number.isFinite(extra) || extra < 0)
    throw new Error("Enter a positive exchange rate and nonnegative charges.");
  if (
    !lines.length ||
    lines.some(
      (l) =>
        !Number.isFinite(l.quantity) || l.quantity <= 0 || !Number.isFinite(l.rate) || l.rate < 0,
    )
  )
    throw new Error("Every line needs a positive quantity and nonnegative rate.");
  const base = lines.map((l) => roundMoney(l.quantity * l.rate * exchange));
  const invoice = roundMoney(base.reduce((a, b) => a + b, 0));
  const quantity = lines.reduce((a, l) => a + l.quantity, 0);
  const target = roundMoney(extra);
  if (
    method === "manual" &&
    (lines.some((l) => !Number.isFinite(l.manual_extra) || l.manual_extra < 0) ||
      roundMoney(lines.reduce((a, l) => a + roundMoney(l.manual_extra), 0)) !== target)
  )
    throw new Error("Manual split must equal total extra charges.");
  if (method === "value" && invoice === 0 && extra > 0)
    throw new Error("Use quantity split for zero-value goods.");
  let assigned = 0;
  const result = lines.map((l, n) => {
    const weight =
      method === "quantity" ? l.quantity / quantity : invoice ? (base[n] ?? 0) / invoice : 0;
    const allocated =
      method === "manual"
        ? roundMoney(l.manual_extra)
        : n === lines.length - 1
          ? roundMoney(target - assigned)
          : Math.floor((target * weight + Number.EPSILON) * 100) / 100;
    assigned = roundMoney(assigned + allocated);
    const amount = base[n] ?? 0;
    return {
      ...l,
      base_amount: amount,
      allocated_extra: allocated,
      landed_total: roundMoney(amount + allocated),
      landed_unit: (amount + allocated) / l.quantity,
    };
  });
  return { lines: result, invoice, extra: target, total: roundMoney(invoice + target) };
}
// Accounting test model: purchases are date ordered; sales reduce quantity, later bills revalue only positive remaining stock.
export type InventoryEvent = {
  date: string;
  id: string;
  kind:
    | "purchase"
    | "sale"
    | "return_in"
    | "return_out"
    | "adjustment_in"
    | "adjustment_out"
    | "charge";
  quantity: number;
  amount: number;
};
export function replayInventory(
  openingStock: number,
  openingCost: number,
  events: ReadonlyArray<InventoryEvent>,
) {
  let stock = openingStock,
    cost = openingCost;
  const saleCosts: Record<string, number> = {};
  for (const e of [...events].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  )) {
    if (e.kind === "charge") {
      if (stock > 0) cost = Math.max(0, cost + e.amount / stock);
    } else if (["purchase", "return_in", "adjustment_in"].includes(e.kind)) {
      const incoming = e.kind === "purchase" ? e.amount : e.quantity * cost;
      cost = (Math.max(stock, 0) * cost + incoming) / (Math.max(stock, 0) + e.quantity);
      stock += e.quantity;
    } else {
      if (e.kind === "sale") saleCosts[e.id] = cost;
      stock -= e.quantity;
    }
  }
  return { stock, cost, value: stock * cost, saleCosts };
}
