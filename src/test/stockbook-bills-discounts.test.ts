import { describe, expect, it } from "vitest";
import {
  buildProfitLines,
  entryDay,
  summarise,
  type AnalyticsEntry,
} from "@/lib/stockbook-analytics";
import { customerActivity } from "@/lib/stockbook-sales-assist";
import { customerStatement } from "@/lib/stockbook-statement";
import {
  cleanSearch,
  entryAmount,
  indiaToday,
  newBillNumber,
  readBillLines,
} from "@/lib/stockbook-entries";

const e = (x: Partial<AnalyticsEntry & { rate: number }> & { id: string; kind: string }) => ({
  item_id: "maala",
  customer_id: "c1",
  supplier_id: null,
  quantity: 0,
  rate: 0,
  total_amount: 0,
  payment_amount: 0,
  direction: "out",
  created_at: "2026-12-22T06:00:00Z",
  entry_date: null,
  salesman_id: "ravi",
  bill_no: null,
  ...x,
});

// One bill with two items, entered today but dated 10 Dec, then a discount on that bill.
const entries = [
  e({
    id: "a",
    kind: "sales",
    quantity: 10,
    rate: 100,
    total_amount: 1000,
    entry_date: "2026-12-10",
    bill_no: "B-1",
  }),
  e({
    id: "b",
    kind: "sales",
    item_id: "plate",
    quantity: 5,
    rate: 40,
    total_amount: 200,
    entry_date: "2026-12-10",
    bill_no: "B-1",
  }),
  e({ id: "c", kind: "sales", quantity: 2, rate: 100, total_amount: 200, salesman_id: "amit" }),
  e({
    id: "d",
    kind: "discounts",
    item_id: null,
    payment_amount: 50,
    direction: "in",
    bill_no: "B-1",
  }),
  e({
    id: "w",
    kind: "write_offs",
    item_id: null,
    payment_amount: 30,
    direction: "in",
    salesman_id: null,
  }),
  e({
    id: "p",
    kind: "payments",
    item_id: null,
    payment_amount: 500,
    direction: "in",
    salesman_id: null,
  }),
];
const costs = new Map([
  ["a", 60],
  ["b", 25],
  ["c", 60],
]);

describe("bills, dates and discounts", () => {
  it("uses the bill date, not the day it was typed in", () => {
    expect(entryDay(entries[0]!)).toBe("2026-12-10");
    expect(entryDay(entries[2]!)).toBe("2026-12-22");
  });
  it("counts a bill once and takes discounts off profit", () => {
    const lines = buildProfitLines(entries, costs);
    const bySalesman = summarise(lines, (l) => ({
      key: l.salesman_id ?? "-",
      label: l.salesman_id ?? "-",
    }));
    const ravi = bySalesman.find((r) => r.key === "ravi")!;
    expect(ravi.bills).toBe(1);
    expect(ravi.sales).toBe(1200);
    expect(ravi.discounts).toBe(50);
    expect(ravi.netSales).toBe(1150);
    expect(ravi.cost).toBe(600 + 125);
    expect(ravi.profit).toBe(1150 - 725);
    expect(bySalesman.find((r) => r.key === "amit")!.bills).toBe(1);
  });
  it("discounts and write-offs reduce what the customer owes", () => {
    const a = customerActivity(entries).get("c1")!;
    expect(a.outstanding).toBe(1400 - 50 - 30 - 500);
    expect(a.lastOrder).toBe("2026-12-22");
    const lines = customerStatement(entries, "c1", (id) => id ?? "");
    expect(lines.at(-1)!.balance).toBe(820);
    expect(lines.map((l) => l.description)).toContain("Discount allowed (bill B-1)");
    expect(lines.map((l) => l.description)).toContain("Bad debt written off");
    expect(lines[0]!.date).toBe("2026-12-10");
  });
  it("shows the amount of a discount", () => {
    expect(entryAmount({ kind: "discounts", total_amount: 0, payment_amount: 50 })).toBe(50);
    expect(entryAmount({ kind: "sales", total_amount: 120, payment_amount: 0 })).toBe(120);
  });
});

describe("entry form helpers", () => {
  it("checks every bill line", () => {
    expect(readBillLines([{ item: "x", quantity: "2", rate: "10" }])).toEqual({
      lines: [{ item_id: "x", quantity: 2, rate: 10 }],
    });
    expect(
      readBillLines([
        { item: "x", quantity: "2", rate: "10" },
        { item: "", quantity: "1", rate: "5" },
      ]),
    ).toEqual({
      error: "Choose the item on line 2.",
    });
    expect(readBillLines([{ item: "x", quantity: "0", rate: "10" }])).toEqual({
      error: "Enter a quantity above 0 on line 1.",
    });
  });
  it("uses the India date and makes bill numbers", () => {
    expect(indiaToday(Date.parse("2026-12-21T19:00:00Z"))).toBe("2026-12-22");
    expect(newBillNumber("2026-12-22", 0)).toBe("S-221226-1000");
    expect(cleanSearch("B-1, (x)%")).toBe("B-1   x");
  });
});

describe("GST in amounts", () => {
  it("shows a GST sale with its tax", () => {
    expect(
      entryAmount({ kind: "sales", total_amount: 1200, payment_amount: 0, gst_amount: 144 }),
    ).toBe(1344);
  });
});

import { customerBills } from "@/lib/stockbook-ageing";

describe("hamali and freight", () => {
  const base = {
    item_id: null,
    customer_id: "c9",
    supplier_id: null,
    quantity: 0,
    rate: 0,
    total_amount: 0,
    payment_amount: 0,
    direction: "out",
    created_at: "2026-12-01T06:00:00Z",
    entry_date: "2026-12-01",
    salesman_id: null,
    gst_amount: 0,
    gst_rate: 0,
  };
  const bill = [
    {
      ...base,
      id: "s",
      kind: "sales",
      item_id: "i",
      quantity: 10,
      rate: 100,
      total_amount: 1000,
      gst_amount: 120,
      gst_rate: 12,
      bill_no: "B-9",
    },
    {
      ...base,
      id: "h",
      kind: "sale_charges",
      payment_amount: 150,
      gst_amount: 18,
      gst_rate: 12,
      bill_no: "B-9",
      charge_type: "hamali",
    },
    {
      ...base,
      id: "f",
      kind: "sale_charges",
      payment_amount: 200,
      bill_no: "B-9",
      charge_type: "freight",
    },
  ];
  it("adds charges to what the customer owes, on the same bill", () => {
    expect(customerActivity(bill).get("c9")!.outstanding).toBe(1488);
    const lines = customerStatement(bill, "c9", () => "Maala");
    expect(lines.map((l) => l.description)).toEqual([
      "Sale: Maala 10 × ₹100 + GST 12% (bill B-9)",
      "Hamali + GST 12% (bill B-9)",
      "Freight (bill B-9)",
    ]);
    const ageing = customerBills(bill, "c9", 15, "2026-12-23");
    expect(ageing.open).toHaveLength(1);
    expect(ageing.open[0]).toMatchObject({ bill: "B-9", amount: 1488, open: 1488, overdueDays: 7 });
  });
  it("shows a charge's amount with its GST", () => {
    expect(
      entryAmount({ kind: "sale_charges", total_amount: 0, payment_amount: 150, gst_amount: 18 }),
    ).toBe(168);
  });
});

describe("opening balances and adjustments", () => {
  const b = {
    item_id: null,
    customer_id: "c7",
    supplier_id: null,
    quantity: 0,
    rate: 0,
    total_amount: 0,
    payment_amount: 0,
    direction: "out",
    created_at: "2026-12-20T06:00:00Z",
    entry_date: "2026-04-01",
    salesman_id: null,
    bill_no: null,
  };
  const rows = [
    {
      ...b,
      id: "o",
      kind: "balance_adjustments",
      payment_amount: 25000,
      direction: "out",
      is_opening: true,
      entry_date: "2026-03-31",
    },
    {
      ...b,
      id: "s",
      kind: "sales",
      item_id: "i",
      quantity: 10,
      rate: 100,
      total_amount: 1000,
      bill_no: "B-1",
      entry_date: "2026-05-01",
    },
    {
      ...b,
      id: "a",
      kind: "balance_adjustments",
      payment_amount: 500,
      direction: "in",
      notes: "Rate difference",
      entry_date: "2026-06-01",
    },
    {
      ...b,
      id: "p",
      kind: "payments",
      payment_amount: 20000,
      direction: "in",
      entry_date: "2026-07-01",
    },
  ];
  it("counts the opening balance first and the adjustment as a credit", () => {
    expect(customerActivity(rows).get("c7")!.outstanding).toBe(5500);
    const lines = customerStatement(rows, "c7", () => "Maala");
    expect(lines.map((l) => [l.description, l.balance])).toEqual([
      ["Opening balance", 25000],
      ["Sale: Maala 10 × ₹100 (bill B-1)", 26000],
      ["Balance adjustment: Rate difference", 25500],
      ["Payment received", 5500],
    ]);
  });
  it("pays off the opening balance first in overdue bills", () => {
    const r = customerBills(rows, "c7", 30, "2026-12-24");
    expect(r.open.map((x) => [x.bill, x.open])).toEqual([
      ["Opening balance", 4500],
      ["B-1", 1000],
    ]);
  });
  it("reads a GST rate chosen on a line", () => {
    expect(readBillLines([{ item: "x", quantity: "1", rate: "100", gst: "5" }])).toEqual({
      lines: [{ item_id: "x", quantity: 1, rate: 100, gst_rate_manual: true, gst_rate: 5 }],
    });
  });
});
