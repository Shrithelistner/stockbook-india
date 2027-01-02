import { describe, expect, it } from "vitest";
import {
  addDays,
  buyersOf,
  firstStocked,
  itemMargins,
  lastYear,
  newStockMessage,
  purchasePlanner,
  reorderPlan,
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

describe("reorder list", () => {
  const bought = [
    {
      item_id: "maala",
      date: "2027-09-01",
      supplier_id: "s1",
      supplier_name: "Shree Traders",
      import: false,
      quantity: 100,
      rate: 55,
      landed: 6000,
    },
  ];
  // Records go back far enough to judge speed and season.
  const old = [
    e({ id: "o1", kind: "sales", quantity: 1, entry_date: "2026-06-01" }),
    e({ id: "o2", kind: "sales", item_id: "toran", quantity: 1, entry_date: "2026-06-01" }),
  ];
  it("orders enough for the coming days from recent speed, less stock", () => {
    // 90 dozen in the last 90 days = 1 a day; keep 30 + 15 days = 45; have 20 → order 25.
    const rows = reorderPlan(
      [...old, e({ id: "1", kind: "sales", quantity: 90, entry_date: "2027-11-20" })],
      stock,
      bought,
      "2027-12-01",
      30,
      15,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      item_id: "maala",
      perMonth: 30,
      expected: 45,
      order: 25,
      supplier_name: "Shree Traders",
      lastRate: 55,
      landedCost: 60,
      value: 1500,
      seasonPct: null,
    });
  });
  it("raises the order when last year this season was busier", () => {
    const rows = reorderPlan(
      [
        ...old,
        e({ id: "1", kind: "sales", quantity: 90, entry_date: "2027-11-20" }),
        // last year: 90 in the 90 days before, then 90 in the next 45 days (2x speed)
        e({ id: "2", kind: "sales", quantity: 90, entry_date: "2026-10-01" }),
        e({ id: "3", kind: "sales", quantity: 90, entry_date: "2026-12-10" }),
      ],
      stock,
      bought,
      "2027-12-01",
      30,
      15,
    );
    expect(rows[0]).toMatchObject({ seasonPct: 100, expected: 90, order: 70 });
  });
  it("uses last year's season for an item that sold nothing lately, and skips items with enough stock", () => {
    const rows = reorderPlan(
      [
        e({ id: "1", item_id: "ghanti", kind: "sales", quantity: 12, entry_date: "2026-12-05" }),
        e({ id: "2", item_id: "toran", kind: "sales", quantity: 9, entry_date: "2027-11-01" }),
      ],
      stock,
      [],
      "2027-12-01",
      30,
      15,
    );
    expect(rows.map((r) => [r.item_id, r.order, r.supplier_name])).toEqual([
      ["ghanti", 12, "No supplier yet"],
    ]);
  });
  it("uses each supplier's own delivery days", () => {
    const rows = reorderPlan(
      [...old, e({ id: "1", kind: "sales", quantity: 90, entry_date: "2027-11-20" })],
      stock,
      bought,
      "2027-12-01",
      30,
      (supplier) => (supplier === "s1" ? 60 : 3),
    );
    // 1 a day × (30 + 60) = 90, less 20 in stock
    expect(rows[0]).toMatchObject({ leadDays: 60, order: 70 });
  });

  const daily = (from: string, to: string) => {
    const rows = [];
    for (let d = from; d <= to; d = addDays(d, 1))
      rows.push(e({ id: d, kind: "sales", quantity: 10, entry_date: d }));
    return rows;
  };
  const have = (n: number) => [{ ...stock[0]!, current_stock: n }];
  const order = (entries: ReturnType<typeof daily>, n: number, since?: Map<string, string>) =>
    reorderPlan(entries, have(n), [], "2027-12-01", 30, 15, since)[0];

  it("judges speed on the days recorded when there are fewer than 90", () => {
    // 10 a day for 20 days: 45 days need 450, less 50 in stock.
    expect(order(daily("2027-11-12", "2027-12-01"), 50)).toMatchObject({
      perMonth: 300,
      order: 400,
    });
    // In stock for 90+ days but sold only lately: that really is a slower item.
    expect(
      order([...old, ...daily("2027-11-12", "2027-12-01")], 50, new Map([["maala", "2027-06-01"]])),
    ).toMatchObject({ expected: 100, order: 50 });
    // One big bill today is not a daily habit: 140 over 14 days = 10 a day.
    expect(
      order([e({ id: "1", kind: "sales", quantity: 140, entry_date: "2027-12-01" })], 0),
    ).toMatchObject({ order: 450 });
  });
  it("ignores the season when last year's records had only just begun", () => {
    expect(order(daily("2026-11-21", "2027-12-01"), 50)).toMatchObject({
      seasonPct: null,
      order: 400,
    });
    expect(order(daily("2026-06-01", "2027-12-01"), 50)).toMatchObject({
      seasonPct: 0,
      order: 400,
    });
  });
  it("does not order one extra from rounding", () => {
    const sale = e({ id: "1", kind: "sales", quantity: 29, entry_date: "2027-11-20" });
    expect(reorderPlan([...old, sale], have(0), [], "2027-12-01", 90, 0)[0]!.order).toBe(29);
  });
});

describe("first day in stock", () => {
  it("uses the first entry or purchase, and the day added only with opening stock", () => {
    const first = firstStocked(
      [e({ id: "1", kind: "sales", entry_date: "2027-03-05" })],
      [{ item_id: "maala", date: "2027-03-01" }],
      [
        { id: "maala", opening_stock: 0, created_at: "2027-01-01T06:00:00Z" },
        { id: "toran", opening_stock: 5, created_at: "2027-01-01T20:00:00Z" },
      ],
    );
    expect([...first]).toEqual([
      ["maala", "2027-03-01"],
      ["toran", "2027-01-02"],
    ]);
  });
  it("keeps goods that just arrived out of slow-moving stock", () => {
    const names = (since: string) =>
      slowMoving([], [stock[0]!], "2027-03-10", 60, new Map([["maala", since]])).map((r) => r.name);
    expect(names("2027-03-09")).toEqual([]);
    expect(names("2027-01-09")).toEqual(["Maala"]);
  });
});

describe("margins with no cost entered", () => {
  it("says the cost is missing instead of 100%, and lists it first", () => {
    const sale = (id: string, item_id: string) =>
      e({ id, item_id, kind: "sales", quantity: 1, total_amount: 100, entry_date: "2026-12-01" });
    const rows = itemMargins(
      [sale("1", "maala"), sale("2", "maala"), sale("3", "toran"), sale("4", "ghanti")],
      new Map([
        ["1", 60],
        ["2", 0],
        ["3", 0],
        ["4", 0],
      ]),
      stock.map((s) => (s.id === "maala" ? s : { ...s, average_cost: 0 })),
      "2026-10-01",
    );
    expect(rows.map((r) => [r.name, r.marginPct, r.marginNowPct])).toEqual([
      ["Toran", null, null],
      ["Ghanti", null, null],
      ["Maala", 40, 40],
    ]);
  });
});
