import { describe, expect, it } from "vitest";
import type { AnalyticsEntry } from "@/lib/stockbook-analytics";
import {
  asSalesAssistSettings,
  customerActivity,
  itemBuyers,
  reorderStatus,
} from "@/lib/stockbook-sales-assist";

const e = (x: Partial<AnalyticsEntry & { rate: number }> & { id: string; kind: string }) => ({
  item_id: "maala",
  customer_id: "c1",
  supplier_id: null,
  quantity: 1,
  rate: 0,
  total_amount: 0,
  payment_amount: 0,
  direction: "out",
  created_at: "2026-10-01T06:00:00Z",
  ...x,
});

const entries = [
  e({
    id: "1",
    kind: "sales",
    quantity: 5,
    rate: 100,
    total_amount: 500,
    created_at: "2026-10-01T06:00:00Z",
  }),
  e({
    id: "2",
    kind: "sales",
    quantity: 2,
    rate: 110,
    total_amount: 220,
    created_at: "2026-10-01T09:00:00Z",
  }),
  e({
    id: "3",
    kind: "sales",
    quantity: 3,
    rate: 120,
    total_amount: 360,
    created_at: "2026-11-01T06:00:00Z",
  }),
  e({
    id: "4",
    kind: "returns",
    quantity: 1,
    total_amount: 120,
    direction: "in",
    created_at: "2026-11-02T06:00:00Z",
  }),
  e({
    id: "5",
    kind: "payments",
    payment_amount: 700,
    direction: "in",
    created_at: "2026-11-05T06:00:00Z",
  }),
  e({
    id: "6",
    kind: "sales",
    customer_id: "c2",
    quantity: 4,
    rate: 95,
    total_amount: 380,
    created_at: "2026-12-01T06:00:00Z",
  }),
];

describe("Sales Assist", () => {
  it("summarises orders and balance per customer", () => {
    const a = customerActivity(entries).get("c1")!;
    expect(a.orderDays).toBe(2); // two sales on 1 Oct count as one order day
    expect(a.lastOrder).toBe("2026-11-01");
    expect(a.averageGap).toBe(31);
    expect(a.outstanding).toBe(500 + 220 + 360 - 120 - 700);
    expect(a.lastPayment).toBe("2026-11-05");
  });
  it("flags customers who have not ordered within their limit, unless paused", () => {
    const a = customerActivity(entries).get("c1");
    expect(reorderStatus(a, undefined, 30, "2026-12-22").overdue).toBe(true);
    expect(reorderStatus(a, { days: 60 }, 30, "2026-12-22").overdue).toBe(false);
    expect(reorderStatus(a, { paused: true }, 30, "2026-12-22").overdue).toBe(false);
  });
  it("lists who bought an item with the last price", () => {
    const b = itemBuyers(entries, "maala");
    expect(b.map((x) => x.customer_id)).toEqual(["c2", "c1"]);
    expect(b[1]).toMatchObject({ lastRate: 120, lastQuantity: 3, totalQuantity: 10, times: 3 });
  });
  it("reads saved settings safely", () => {
    expect(asSalesAssistSettings(null).default_days).toBe(30);
    expect(asSalesAssistSettings({ default_days: 45 }).default_days).toBe(45);
  });
});

import {
  balanceMessage,
  customerStatement,
  whatsappLink,
  whatsappNumber,
} from "@/lib/stockbook-statement";

describe("customer statement", () => {
  it("keeps a running balance", () => {
    const lines = customerStatement(entries, "c1", () => "Maala");
    expect(lines.map((l) => l.balance)).toEqual([500, 720, 1080, 960, 260]);
    expect(lines[0]!.description).toBe("Sale: Maala 5 × ₹100");
  });
  it("builds a WhatsApp link for Indian numbers", () => {
    expect(whatsappNumber("098200 12345")).toBe("919820012345");
    expect(whatsappNumber("+91 98200-12345")).toBe("919820012345");
    expect(whatsappLink("9820012345", "Hi ₹")).toBe(
      "https://wa.me/919820012345?text=Hi%20%E2%82%B9",
    );
    expect(balanceMessage("Shah", "Shree Traders", 1250, "22 Dec 2026")).toContain("₹1,250");
  });
});

import { periodMessage, statementForPeriod } from "@/lib/stockbook-statement";

describe("statement for a date range", () => {
  const lines = customerStatement(entries, "c1", () => "Maala");
  it("brings forward the balance and totals the period", () => {
    const p = statementForPeriod(lines, "2026-10-15", "2026-11-30");
    // Before 15 Oct: two sales on 1 Oct = 720. In range: sale 360 (1 Nov), return 120 (2 Nov), payment 700 (5 Nov)
    expect(p.opening).toBe(720);
    expect(p.lines.map((l) => l.date)).toEqual(["2026-11-01", "2026-11-02", "2026-11-05"]);
    expect(p.billed).toBe(360);
    expect(p.received).toBe(820);
    expect(p.closing).toBe(260);
    expect(p.closing).toBe(lines.at(-1)!.balance);
  });
  it("writes a WhatsApp summary", () => {
    const p = statementForPeriod(lines, "2026-10-15", "2026-11-30");
    expect(periodMessage("Shah", "Shree Traders", "15 Oct 2026", "30 Nov 2026", p)).toContain(
      "Balance due on 30 Nov 2026: ₹260",
    );
  });
});

import { asSalesAssistSettings as settingsOf, todaySummary } from "@/lib/stockbook-sales-assist";

describe("today on the dashboard", () => {
  it("adds up today's bills, money in, customers to call and overdue", () => {
    const today = "2026-12-24";
    const rows = [
      e({
        id: "t1",
        kind: "sales",
        quantity: 2,
        rate: 100,
        total_amount: 200,
        created_at: `${today}T06:00:00Z`,
      }),
      {
        ...e({
          id: "t2",
          kind: "sales",
          quantity: 1,
          rate: 50,
          total_amount: 50,
          created_at: `${today}T06:00:00Z`,
        }),
        bill_no: "B-7",
      },
      {
        ...e({
          id: "t3",
          kind: "sale_charges",
          payment_amount: 30,
          created_at: `${today}T06:00:00Z`,
        }),
        bill_no: "B-7",
      },
      e({
        id: "t4",
        kind: "payments",
        payment_amount: 400,
        direction: "in",
        created_at: `${today}T08:00:00Z`,
      }),
      e({
        id: "t5",
        kind: "sales",
        customer_id: "c2",
        quantity: 1,
        rate: 10,
        total_amount: 10,
        created_at: "2026-10-01T06:00:00Z",
      }),
    ];
    const s = todaySummary(
      rows,
      [
        { id: "c1", credit_days: 0 },
        { id: "c2", credit_days: 0 },
      ],
      settingsOf({}),
      today,
      (id) => (id === "c2" ? 10 : 0),
    );
    expect(s).toEqual({
      sales: 280,
      bills: 2,
      collected: 400,
      toCall: 1,
      overdue: 10,
      overdueCustomers: 1,
    });
  });
});

describe("other charges on a bill", () => {
  it("adds them to the balance after hamali and freight, with their description", () => {
    const at = "2026-12-20T06:00:00Z";
    const lines = customerStatement(
      [
        e({
          id: "o",
          kind: "sale_charges",
          charge_type: "other",
          payment_amount: 150,
          total_amount: 150,
          direction: "out",
          notes: "Packing",
          bill_no: "B1",
          created_at: at,
        }),
        e({
          id: "h",
          kind: "sale_charges",
          charge_type: "hamali",
          payment_amount: 100,
          total_amount: 100,
          direction: "out",
          notes: "",
          bill_no: "B1",
          created_at: at,
        }),
        e({
          id: "s",
          kind: "sales",
          quantity: 10,
          rate: 100,
          total_amount: 1000,
          bill_no: "B1",
          created_at: at,
        }),
      ],
      "c1",
      () => "Maala",
    );
    expect(lines.map((l) => [l.description, l.balance])).toEqual([
      ["Sale: Maala 10 × ₹100 (bill B1)", 1000],
      ["Hamali (bill B1)", 1100],
      ["Other charges: Packing (bill B1)", 1250],
    ]);
  });
});
