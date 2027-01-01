import { describe, expect, it } from "vitest";
import { buildProfitLines, summarise, type AnalyticsEntry } from "@/lib/stockbook-analytics";
import { saleUnitCosts, type CostEntry, type CostRecords } from "@/lib/stockbook-sale-cost";

const entry = (e: Partial<AnalyticsEntry & CostEntry> & { id: string }) => ({
  kind: "sales",
  item_id: "moti",
  customer_id: "ramesh",
  supplier_id: null,
  quantity: 1,
  rate: 0,
  landed_expense: 0,
  total_amount: 0,
  payment_amount: 0,
  direction: "out",
  entry_date: "2026-12-10",
  created_at: "2026-12-10T08:00:00+00:00",
  ...e,
});
const purchase = (
  id: string,
  rate: number,
  quantity = 10,
  day = "2026-12-01",
  at = `${day}T06:00:00+00:00`,
) => ({
  purchases: [{ id, purchase_date: day, created_at: at }],
  purchaseLines: [
    {
      id: `${id}-line`,
      purchase_id: id,
      item_id: "moti",
      quantity,
      base_amount: rate * quantity,
      allocated_extra: 0,
    },
  ],
});
const records = (r: Partial<CostRecords>): CostRecords => ({
  entries: [],
  items: [{ id: "moti", opening_stock: 0 }],
  itemCosts: [],
  purchases: [],
  purchaseLines: [],
  lateCharges: [],
  lateChargeSplits: [],
  ...r,
});

describe("cost of a sale", () => {
  it("corrects profit from ₹40 to ₹30 when the purchase rate is corrected", () => {
    const sale = entry({ id: "s1", total_amount: 100 });
    const saved = new Map([["s1", 60]]);
    const profit = (rate: number) => {
      const costs = saleUnitCosts(records({ entries: [sale], ...purchase("p1", rate) }), saved);
      return summarise(buildProfitLines([sale], costs), () => ({ key: "all", label: "All" }))[0]!
        .profit;
    };
    expect(profit(60)).toBe(40);
    expect(profit(70)).toBe(30);
  });

  it("follows a corrected opening cost", () => {
    const costs = saleUnitCosts(
      records({
        entries: [entry({ id: "s1" })],
        items: [{ id: "moti", opening_stock: 5 }],
        itemCosts: [{ item_id: "moti", opening_cost: 70 }],
      }),
      new Map([["s1", 60]]),
    );
    expect(costs.get("s1")).toBe(70);
  });

  it("averages earlier purchases and ignores goods bought after the sale date", () => {
    const a = purchase("p1", 60);
    const b = purchase("p2", 80, 10, "2026-12-05");
    const c = purchase("p3", 500, 10, "2026-12-20");
    const costs = saleUnitCosts(
      records({
        entries: [entry({ id: "s1" })],
        purchases: [...a.purchases, ...b.purchases, ...c.purchases],
        purchaseLines: [...a.purchaseLines, ...b.purchaseLines, ...c.purchaseLines],
      }),
      new Map(),
    );
    expect(costs.get("s1")).toBe(70);
  });

  it("handles a wrong bill deleted and entered again after the sale, on the same day", () => {
    const costs = saleUnitCosts(
      records({
        entries: [entry({ id: "s1" })],
        ...purchase("p2", 70, 10, "2026-12-10", "2026-12-10T12:00:00+00:00"),
      }),
      new Map([["s1", 60]]),
    );
    expect(costs.get("s1")).toBe(70);
  });

  it("does not use a later purchase that day when there was enough stock", () => {
    const a = purchase("p1", 60);
    const b = purchase("p2", 80, 10, "2026-12-10", "2026-12-10T12:00:00+00:00");
    const costs = saleUnitCosts(
      records({
        entries: [entry({ id: "s1" })],
        purchases: [...a.purchases, ...b.purchases],
        purchaseLines: [...a.purchaseLines, ...b.purchaseLines],
      }),
      new Map(),
    );
    expect(costs.get("s1")).toBe(60);
  });

  it("keeps the saved cost when no purchase is left to work from", () => {
    const saved = new Map([["s1", 60]]);
    expect(saleUnitCosts(records({ entries: [entry({ id: "s1" })] }), saved).get("s1")).toBe(60);
    expect(
      saleUnitCosts(records({ entries: [entry({ id: "s1" })], items: [] }), saved).get("s1"),
    ).toBe(60);
  });

  it("adds later charges only to sales made after them", () => {
    const costs = saleUnitCosts(
      records({
        entries: [
          entry({ id: "s1", quantity: 5 }),
          entry({ id: "s2", entry_date: "2026-12-15", created_at: "2026-12-15T08:00:00+00:00" }),
        ],
        ...purchase("p1", 60),
        lateCharges: [{ id: "c1", created_at: "2026-12-12T08:00:00+00:00" }],
        lateChargeSplits: [{ id: "x1", addition_id: "c1", line_id: "p1-line", amount: 50 }],
      }),
      new Map(),
    );
    expect(costs.get("s1")).toBe(60);
    expect(costs.get("s2")).toBe(70);
  });
});
