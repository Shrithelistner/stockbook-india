export const STOCKBOOK_UNITS = ["piece", "dozen", "kg", "packet", "bunch"] as const;
export const STOCKBOOK_CATEGORIES = ["Maala", "Plates", "Toran", "Ghanti", "Moti", "Ghungroo", "Plastic Beads", "Glass Beads", "Other"] as const;

export type StockbookUnit = (typeof STOCKBOOK_UNITS)[number];
export type StockbookEntity = "items" | "customers" | "suppliers" | "salesmen";

export const ENTITY_LABELS: Record<StockbookEntity, { singular: string; plural: string; eyebrow: string }> = {
  items: { singular: "Item", plural: "Items", eyebrow: "CATALOGUE" },
  customers: { singular: "Customer", plural: "Customers", eyebrow: "RELATIONSHIPS" },
  suppliers: { singular: "Supplier", plural: "Suppliers", eyebrow: "RELATIONSHIPS" },
  salesmen: { singular: "Salesman", plural: "Sales team", eyebrow: "PEOPLE" },
};

const indianNumber = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 2,
});

export function formatIndianNumber(value: number): string {
  return indianNumber.format(Number.isFinite(value) ? value : 0);
}

export function formatRupees(value: number): string {
  return `₹${formatIndianNumber(value)}`;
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
  return unit;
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
// Intl formatters are expensive to construct; build them once and reuse for every row.
const dateFormatters = {
  medium: new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }),
  long: new Intl.DateTimeFormat("en-IN", { dateStyle: "long" }),
  dateTime: new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }),
} as const;

export function formatIndianDate(value: string | number | Date, style: keyof typeof dateFormatters = "medium"): string {
  return dateFormatters[style].format(new Date(value));
}
