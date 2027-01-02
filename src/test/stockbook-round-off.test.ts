import { describe, expect, it } from "vitest";
import { customerBills } from "@/lib/stockbook-ageing";
import type { AnalyticsEntry } from "@/lib/stockbook-analytics";
import { roundOffOf, toPaise, withRoundOffs } from "@/lib/stockbook-round-off";
import { customerActivity } from "@/lib/stockbook-sales-assist";
import { billWiseStatement, customerStatement } from "@/lib/stockbook-statement";

type Row = AnalyticsEntry & { rate: number };
const row = (e: Partial<Row> & { id: string; kind: string }): Row => ({
  item_id: null,
  customer_id: "ramesh",
  supplier_id: null,
  quantity: 0,
  rate: 0,
  total_amount: 0,
  payment_amount: 0,
  gst_amount: 0,
  direction: "in",
  created_at: "2026-05-01T06:00:00Z",
  entry_date: "2026-05-01",
  ...e,
});
const bill = [
  row({ id: "a", kind: "sales", bill_no: "45", total_amount: 418.32915, gst_amount: 50.2 }),
  row({ id: "b", kind: "sales", bill_no: "45", total_amount: 255, gst_amount: 12.75 }),
  row({ id: "c", kind: "sale_charges", bill_no: "45", payment_amount: 75, gst_amount: 9 }),
];
const info = () => ({ name: "Moti", unit: "kg" });

describe("bills in whole rupees", () => {
  it("rounds to the nearest rupee and paisa, halves up", () => {
    expect(roundOffOf(820.28)).toBe(-0.28);
    expect(roundOffOf(820.5)).toBe(0.5);
    expect(roundOffOf(820)).toBe(0);
    expect(toPaise(1.005)).toBe(1.01);
    expect(toPaise(-0.28)).toBe(-0.28);
  });

  it("leaves nothing due once the printed amount is paid, on every screen", () => {
    const entries = withRoundOffs([
      ...bill,
      row({ id: "p", kind: "payments", payment_amount: 820, entry_date: "2026-05-02" }),
    ]);
    expect(customerActivity(entries).get("ramesh")?.outstanding).toBe(0);
    expect(customerStatement(entries, "ramesh", () => "Moti").at(-1)?.balance).toBe(0);
    const ageing = customerBills(entries, "ramesh", 0, "2026-06-01");
    expect(ageing.open).toEqual([]);
    expect(ageing.advance).toBe(0);
    const lines = billWiseStatement(entries, "ramesh", info);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ debit: 820, credit: 0, balance: 820 });
    expect(lines[0]?.details.at(-1)).toEqual({ label: "Round off", amount: -0.28 });
    expect(lines[1]?.balance).toBe(0);
  });

  it("rounds a sale without a bill number on its own row, and skips whole-rupee bills", () => {
    const entries = withRoundOffs([
      row({ id: "x", kind: "sales", total_amount: 99.6 }),
      row({ id: "y", kind: "sales", bill_no: "46", total_amount: 100 }),
    ]);
    expect(entries).toHaveLength(3);
    const lines = billWiseStatement(entries, "ramesh", info);
    expect(lines.map((l) => l.debit).sort()).toEqual([100, 100]);
    expect(customerBills(entries, "ramesh", 0, "2026-05-01").open.map((b) => b.amount)).toEqual([
      100, 100,
    ]);
  });

  it("keeps the same bill number of two customers apart", () => {
    const entries = withRoundOffs([
      row({ id: "x", kind: "sales", bill_no: "1", total_amount: 10.4 }),
      row({ id: "y", kind: "sales", bill_no: "1", total_amount: 10.4, customer_id: "gupta" }),
    ]);
    expect(customerActivity(entries).get("ramesh")?.outstanding).toBe(10);
    expect(customerActivity(entries).get("gupta")?.outstanding).toBe(10);
  });
});
