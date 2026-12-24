import { describe, expect, it } from "vitest";
import {
  buyersOf,
  itemMargins,
  lastYear,
  newStockMessage,
  purchasePlanner,
  slowMoving,
  whatToOffer,
  winBack,
} from "@/lib/stockbook-insights";

const e = (x: Record<string, unknown> & { id: string; kind: string; entry_date: string }) => ({
  item_id: "maala",
  customer_id: "c1",
  supplier_id: null,
  quantity: 1,
  rate: 100,
  total_amount: 100,
  payment_amount: 0,
  direction: "out",
  created_at: `${x.entry_date}T06:00:00Z`,
  ...x,
});
const stock = [
  { id: "maala", name: "Maala", unit: "dozen", current_stock: 20, average_cost: 60 },
  { id: "toran", name: "Toran", unit: "piece", current_stock: 50, average_cost: 100 },
  { id: "ghanti", name: "Ghanti", unit: "packet", current_stock: 0, average_cost: 40 },
];

describe("purchase planner", () => {
  it("shows last year's same month against stock now", () => {
    expect(lastYear("2027-12-01")).toBe("2026-12-01");
    expect(lastYear("2028-02-29")).toBe("2027-02-28");
    const rows = purchasePlanner(
      [
        e({ id: "1", kind: "sales", quantity: 50, total_amount: 5000, entry_date: "2026-12-05" }),
        e({
          id: "2",
          kind: "sales",
          quantity: 30,
          total_amount: 3300,
          entry_date: "2026-12-20",
          customer_id: "c2",
        }),
        e({
          id: "3",
          kind: "returns",
          quantity: 5,
          total_amount: 500,
          direction: "in",
          entry_date: "2026-12-22",
        }),
        e({
          id: "4",
          kind: "sales",
          item_id: "ghanti",
          quantity: 10,
          total_amount: 600,
          entry_date: "2026-12-10",
        }),
        e({ id: "5", kind: "sales", quantity: 99, total_amount: 9900, entry_date: "2026-11-30" }),
      ],
      stock,
      "2026-12-01",
      "2026-12-31",
    );
    expect(rows).toEqual([
      {
        item_id: "maala",
        name: "Maala",
        unit: "dozen",
        soldQty: 75,
        soldValue: 7800,
        customers: 2,
        currentStock: 20,
        suggested: 55,
      },
      {
        item_id: "ghanti",
        name: "Ghanti",
        unit: "packet",
        soldQty: 10,
        soldValue: 600,
        customers: 1,
        currentStock: 0,
        suggested: 10,
      },
    ]);
  });
});

describe("slow-moving stock", () => {
  it("lists stock not sold for 60 days, most money stuck first", () => {
    const rows = slowMoving(
      [
        e({ id: "1", kind: "sales", entry_date: "2026-12-20" }),
        e({ id: "2", kind: "sales", item_id: "toran", entry_date: "2026-09-01" }),
      ],
      stock,
      "2026-12-25",
      60,
    );
    expect(rows.map((r) => [r.name, r.value, r.daysSince])).toEqual([["Toran", 5000, 115]]);
  });
});

describe("item margins", () => {
  it("compares selling rate with cost at sale and cost now", () => {
    const rows = itemMargins(
      [
        e({ id: "1", kind: "sales", quantity: 10, total_amount: 700, entry_date: "2026-12-01" }),
        e({
          id: "2",
          kind: "sales",
          item_id: "toran",
          quantity: 2,
          total_amount: 300,
          entry_date: "2026-12-01",
        }),
      ],
      new Map([
        ["1", 60],
        ["2", 100],
      ]),
      stock,
      "2026-10-01",
    );
    expect(rows[0]).toMatchObject({
      name: "Maala",
      avgRate: 70,
      avgCost: 60,
      marginPct: 14.29,
      marginNowPct: 14.29,
    });
    expect(rows[1]).toMatchObject({ name: "Toran", marginPct: 33.33 });
  });
});

describe("what to offer", () => {
  it("puts items that are overdue for this customer first", () => {
    const rows = whatToOffer(
      [
        e({ id: "1", kind: "sales", entry_date: "2026-09-01", rate: 95 }),
        e({ id: "2", kind: "sales", entry_date: "2026-10-01", rate: 98 }),
        e({ id: "3", kind: "sales", entry_date: "2026-10-31", rate: 100, quantity: 12 }),
        e({ id: "4", kind: "sales", item_id: "toran", entry_date: "2026-12-20" }),
      ],
      "c1",
      "2026-12-25",
    );
    expect(rows[0]).toMatchObject({
      item_id: "maala",
      times: 3,
      usualGap: 30,
      daysSince: 55,
      due: true,
      lastRate: 100,
      lastQty: 12,
    });
    expect(rows[1]).toMatchObject({ item_id: "toran", due: false });
  });
});

describe("win-back", () => {
  it("finds customers buying much less than before", () => {
    const rows = winBack(
      [
        e({ id: "1", kind: "sales", total_amount: 30000, entry_date: "2026-04-10" }),
        e({ id: "2", kind: "sales", total_amount: 30000, entry_date: "2026-07-10" }),
        e({ id: "3", kind: "sales", total_amount: 2000, entry_date: "2026-11-10" }),
        e({
          id: "4",
          kind: "sales",
          customer_id: "c2",
          total_amount: 20000,
          entry_date: "2026-07-10",
        }),
        e({
          id: "5",
          kind: "sales",
          customer_id: "c2",
          total_amount: 7000,
          entry_date: "2026-12-10",
        }),
      ],
      "2026-12-25",
    );
    expect(rows).toEqual([
      { customer_id: "c1", recent: 2000, before: 20000, dropPct: 90, lastOrder: "2026-11-10" },
    ]);
  });
});

describe("new stock alerts", () => {
  it("finds earlier buyers and writes the message", () => {
    const b = buyersOf(
      [
        e({ id: "1", kind: "sales", entry_date: "2026-10-01" }),
        e({ id: "2", kind: "sales", customer_id: "c2", entry_date: "2026-11-01" }),
        e({
          id: "3",
          kind: "sales",
          customer_id: "c3",
          item_id: "toran",
          entry_date: "2026-12-01",
        }),
      ],
      new Set(["maala"]),
    );
    expect(b.map((x) => x.customer_id)).toEqual(["c2", "c1"]);
    expect(newStockMessage("Shah", ["Maala", "Toran"], "Shree Traders")).toContain(
      "new stock of Maala, Toran has arrived at Shree Traders",
    );
  });
});
