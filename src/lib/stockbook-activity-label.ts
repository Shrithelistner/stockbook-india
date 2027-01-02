const labels: Record<string, string> = {
  items: "item",
  customers: "customer",
  suppliers: "supplier",
  salesmen: "sales team member",
  cities: "city",
  states: "state",
  trading_entries: "entry",
  purchases: "purchase",
  purchase_lines: "purchase item",
  purchase_payments: "supplier payment",
  purchase_charge_additions: "purchase charge",
  saved_views: "saved view",
};

/** What kind of record changed, in plain words: "trading_entries" is an entry. */
export const activityLabel = (entityType: string) =>
  labels[entityType] ?? entityType.replaceAll("_", " ").replace(/s$/, "");

/** "an item", "a customer" */
export const withArticle = (label: string) => `${/^[aeiou]/.test(label) ? "an" : "a"} ${label}`;
