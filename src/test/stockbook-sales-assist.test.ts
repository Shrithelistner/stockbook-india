import { describe, expect, it } from "vitest";
import type { AnalyticsEntry } from "@/lib/stockbook-analytics";
import {
  asSalesAssistSettings,
  customerActivity,
  itemBuyers,
  paymentDue,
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
  it("reminds about payment after the credit days", () => {
    const a = customerActivity(entries).get("c1")!;
    expect(paymentDue(a, 30, "2026-12-22")).toEqual({ waited: 47, allowed: 30 });
    expect(paymentDue(a, 60, "2026-12-22")).toBeNull();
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
