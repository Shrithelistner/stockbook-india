import { describe, expect, it } from "vitest";
import {
  buildProfitLines,
  financialQuarter,
  financialYear,
  istDate,
  periodOf,
  summarise,
  toCsv,
  type AnalyticsEntry,
} from "@/lib/stockbook-analytics";
import { summarisePurchases } from "@/lib/stockbook-purchase-data";

const entry = (e: Partial<AnalyticsEntry> & { id: string; kind: string }): AnalyticsEntry => ({
  item_id: "moti",
  customer_id: "ramesh",
  supplier_id: null,
  quantity: 1,
  total_amount: 0,
  payment_amount: 0,
  direction: "out",
  created_at: "2026-05-01T06:00:00Z",
  ...e,
});

describe("Indian dates and financial year", () => {
  it("uses the India day, not the UTC day", () => {
    expect(istDate("2026-03-31T19:00:00Z")).toBe("2026-04-01");
    expect(istDate("2026-04-01")).toBe("2026-04-01");
  });
  it("runs April to March", () => {
    expect(financialYear("2026-04-01").label).toBe("FY 2026-27");
    expect(financialYear("2027-03-31").label).toBe("FY 2026-27");
    expect(financialYear("2026-03-31").label).toBe("FY 2025-26");
    expect(
      [4, 7, 10, 1].map((m) => financialQuarter(`2026-${String(m).padStart(2, "0")}-15`)),
    ).toEqual([1, 2, 3, 4]);
    expect(periodOf("2027-02-10", "quarter").label).toBe("Q4 FY 2026-27");
    expect(periodOf("2026-12-22", "month").label).toBe("Dec 2026");
  });
});

describe("profit", () => {
  it("uses the cost saved at the time of sale and takes back returns", () => {
    const entries = [
      entry({ id: "s1", kind: "sales", quantity: 10, total_amount: 1000 }),
      entry({
        id: "s2",
        kind: "sales",
        quantity: 10,
        total_amount: 1200,
        created_at: "2026-06-01T06:00:00Z",
      }),
      entry({
        id: "r1",
        kind: "returns",
        quantity: 2,
        total_amount: 240,
        direction: "in",
        created_at: "2026-06-02T06:00:00Z",
      }),
      entry({ id: "p1", kind: "payments", payment_amount: 500, direction: "in" }),
    ];
    const costs = new Map([
      ["s1", 60],
      ["s2", 70],
    ]);
    const lines = buildProfitLines(entries, costs);
    expect(lines).toHaveLength(3);
    // Return cost = average of Ramesh's Moti sales: (600 + 700) / 20 = 65 per unit
    expect(lines[2]!.cost).toBe(-130);
    const [total] = summarise(lines, () => ({ key: "all", label: "All" }));
    expect(total!.sales).toBe(2200);
    expect(total!.returns).toBe(240);
    expect(total!.netSales).toBe(1960);
    expect(total!.cost).toBe(1300 - 130);
    expect(total!.profit).toBe(1960 - 1170);
    expect(total!.bills).toBe(2);
    expect(total!.customers).toBe(1);
  });
  it("marks sales with no saved cost as estimated", () => {
    const lines = buildProfitLines(
      [entry({ id: "s1", kind: "sales", total_amount: 100 })],
      new Map(),
    );
    expect(lines[0]!.estimated).toBe(true);
  });
});

describe("CSV and purchase totals", () => {
  it("quotes cells", () => {
    expect(toCsv(["Name", "Profit"], [['Shah, "A"', 10.456]])).toBe(
      '"Name","Profit"\r\n"Shah, ""A""","10.46"',
    );
  });
  it("adds up purchase totals and overdue bills", () => {
    const t = summarisePurchases(
      [
        {
          invoice_amount: 1000,
          extra_total: 100,
          amount_paid: 400,
          pending_amount: 600,
          due_date: "2026-12-01",
        },
        {
          invoice_amount: 500,
          extra_total: 0,
          amount_paid: 500,
          pending_amount: 0,
          due_date: "2026-12-01",
        },
      ],
      "2026-12-22",
    );
    expect(t).toEqual({
      invoice_total: 1500,
      landed_total: 1600,
      paid_total: 900,
      pending_total: 600,
      overdue_count: 1,
    });
  });
});
