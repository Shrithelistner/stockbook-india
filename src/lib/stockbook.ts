export const STOCKBOOK_UNITS = ["piece", "dozen", "kg", "packet", "bunch"] as const;
export const STOCKBOOK_CATEGORIES = [
  "Maala",
  "Plates",
  "Toran",
  "Ghanti",
  "Moti",
  "Ghungroo",
  "Plastic Beads",
  "Glass Beads",
  "Other",
] as const;

/** Plurals for common units you may add yourself; any other unit is shown just as you typed it. */
const UNIT_PLURALS: Record<string, string> = {
  line: "lines",
  box: "boxes",
  roll: "rolls",
  set: "sets",
  pair: "pairs",
  bag: "bags",
  carton: "cartons",
  bundle: "bundles",
  strip: "strips",
  string: "strings",
  card: "cards",
  metre: "metres",
  meter: "meters",
};

export type StockbookEntity = "items" | "customers" | "suppliers" | "salesmen";

export const ENTITY_LABELS: Record<
  StockbookEntity,
  { singular: string; plural: string; eyebrow: string }
> = {
  items: { singular: "Item", plural: "Items", eyebrow: "CATALOGUE" },
  customers: { singular: "Customer", plural: "Customers", eyebrow: "RELATIONSHIPS" },
  suppliers: { singular: "Supplier", plural: "Suppliers", eyebrow: "RELATIONSHIPS" },
  salesmen: { singular: "Salesman", plural: "Sales team", eyebrow: "PEOPLE" },
};

/** Quantities keep 3 decimals, because 1.255 kg must not show as 1.26 kg on a bill. */
const indianNumber = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
const indianMoney = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export function formatIndianNumber(value: number): string {
  return indianNumber.format(Number.isFinite(value) ? value : 0);
}

export function formatRupees(value: number): string {
  return `₹${indianMoney.format(Number.isFinite(value) ? value : 0)}`;
}

export function calculateStockValue(
  items: ReadonlyArray<{
    opening_stock: number;
    opening_cost: number;
    current_stock?: number | null;
    average_cost?: number | null;
  }>,
): number {
  return items.reduce((total, item) => {
    const currentStock = item.current_stock ?? item.opening_stock;
    const averageCost = item.average_cost ?? item.opening_cost;
    return total + currentStock * averageCost;
  }, 0);
}

export function isLowStock(item: { opening_stock: number; low_stock_alert: number }): boolean {
  return item.low_stock_alert > 0 && item.opening_stock <= item.low_stock_alert;
}

export function formatUnit(unit: string, quantity?: number): string {
  const count = quantity ?? 1;
  if (unit === "piece") return count === 1 ? "piece" : "pieces";
  if (unit === "dozen") return count === 1 ? "dozen" : "dozen";
  if (unit === "kg") return "kg";
  if (unit === "packet") return count === 1 ? "packet" : "packets";
  if (unit === "bunch") return count === 1 ? "bunch" : "bunches";
  return count === 1 ? unit : (UNIT_PLURALS[unit.toLowerCase()] ?? unit);
}

export function routeMeta(title: string, description: string) {
  return [
    { title: `${title} — StockBook` },
    { name: "description", content: description },
    { property: "og:title", content: `${title} — StockBook` },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ];
}
