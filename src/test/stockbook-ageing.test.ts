import { describe, expect, it } from "vitest";
import type { AnalyticsEntry } from "@/lib/stockbook-analytics";
import { bucketOf, customerBills } from "@/lib/stockbook-ageing";

const e = (x: Partial<AnalyticsEntry> & { id: string; kind: string; entry_date: string }) => ({
  item_id: null,
  customer_id: "c1",
  supplier_id: null,
  quantity: 0,
  total_amount: 0,
  payment_amount: 0,
  direction: "out",
  created_at: `${x.entry_date}T06:00:00Z`,
  salesman_id: null,
  bill_no: null,
  ...x,
});

describe("bill ageing", () => {
  const entries = [
    e({ id: "1", kind: "sales", total_amount: 1000, bill_no: "B1", entry_date: "2026-09-01" }),
    e({ id: "2", kind: "sales", total_amount: 500, bill_no: "B1", entry_date: "2026-09-01" }),
    e({ id: "3", kind: "sales", total_amount: 800, bill_no: "B2", entry_date: "2026-11-20" }),
    e({ id: "4", kind: "sales", total_amount: 300, bill_no: "B3", entry_date: "2026-12-20" }),
    e({
      id: "5",
      kind: "payments",
      payment_amount: 1000,
      direction: "in",
      entry_date: "2026-10-01",
    }),
    e({
      id: "6",
      kind: "discounts",
      payment_amount: 100,
      direction: "in",
      bill_no: "B2",
      entry_date: "2026-11-25",
    }),
    e({
      id: "7",
      kind: "sales",
      customer_id: "other",
      total_amount: 999,
      entry_date: "2026-09-01",
    }),
  ];

  it("pays the oldest bill first and applies a bill's own discount to it", () => {
    const r = customerBills(entries, "c1", 15, "2026-12-23");
    expect(r.open.map((b) => [b.bill, b.open])).toEqual([
      ["B1", 500],
      ["B2", 700],
      ["B3", 300],
    ]);
    expect(r.totalOpen).toBe(1500);
    // B1 due 16 Sep → 98 days late; B2 due 5 Dec → 18 days; B3 due 4 Jan → not due.
    expect(r.open.map((b) => b.overdueDays)).toEqual([98, 18, -12]);
    expect(r.buckets).toEqual({ notDue: 300, d0_15: 0, d16_30: 700, d31_60: 0, d60: 500 });
    expect(r.overdue).toBe(1200);
    expect(r.oldestOverdueDays).toBe(98);
  });

  it("keeps extra money as an advance", () => {
    const r = customerBills(
      [
        ...entries,
        e({
          id: "8",
          kind: "payments",
          payment_amount: 2000,
          direction: "in",
          entry_date: "2026-12-22",
        }),
      ],
      "c1",
      15,
      "2026-12-23",
    );
    expect(r.open).toEqual([]);
    expect(r.advance).toBe(500);
  });

  it("buckets by days late", () => {
    expect([0, 1, 15, 16, 30, 31, 60, 61].map(bucketOf)).toEqual([
      "notDue",
      "d0_15",
      "d0_15",
      "d16_30",
      "d16_30",
      "d31_60",
      "d31_60",
      "d60",
    ]);
  });
});
