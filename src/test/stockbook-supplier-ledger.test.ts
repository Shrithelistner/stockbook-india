import { describe, expect, it } from "vitest";
import { supplierPeriodMessage, supplierStatement } from "@/lib/stockbook-supplier-ledger";
import { statementForPeriod } from "@/lib/stockbook-statement";

const at = (d: string) => `${d}T06:00:00Z`;
const entry = (x: Record<string, unknown> & { id: string; kind: string; entry_date: string }) => ({
  item_id: null,
  quantity: 0,
  rate: 0,
  total_amount: 0,
  payment_amount: 0,
  direction: "out",
  created_at: at(x.entry_date),
  notes: "",
  is_opening: false,
  ...x,
});

describe("supplier ledger", () => {
  const lines = supplierStatement(
    [
      {
        id: "p1",
        purchase_date: "2026-11-05",
        invoice_amount: 10000,
        purchase_type: "indian",
        currency: "INR",
        notes: "",
        created_at: at("2026-11-05"),
      },
      {
        id: "p2",
        purchase_date: "2026-12-02",
        invoice_amount: 25000,
        purchase_type: "import",
        currency: "CNY",
        notes: "Container 4",
        created_at: at("2026-12-02"),
      },
    ],
    [
      {
        id: "a1",
        purchase_id: "p1",
        amount: 6000,
        payment_date: "2026-11-20",
        notes: "NEFT",
        created_at: at("2026-11-20"),
      },
    ],
    [
      {
        purchase_id: "p1",
        item_name: "Maala",
        unit: "dozen",
        quantity: 100,
        rate: 100,
        position: 1,
      },
      { purchase_id: "p2", item_name: "Moti", unit: "kg", quantity: 1000, rate: 2.5, position: 1 },
    ],
    [
      entry({
        id: "o",
        kind: "balance_adjustments",
        direction: "in",
        payment_amount: 3000,
        entry_date: "2026-11-01",
        is_opening: true,
      }),
      entry({
        id: "r",
        kind: "returns",
        item_id: "maala",
        quantity: 5,
        rate: 100,
        total_amount: 500,
        entry_date: "2026-11-25",
      }),
      entry({
        id: "pay",
        kind: "payments",
        direction: "out",
        payment_amount: 4000,
        entry_date: "2026-12-10",
        notes: "Cash",
      }),
      entry({
        id: "adj",
        kind: "balance_adjustments",
        direction: "out",
        payment_amount: 100,
        entry_date: "2026-12-15",
        notes: "Rate difference",
      }),
    ],
    () => "Maala",
  );
  it("lists everything in date order with a running 'you owe' balance", () => {
    expect(lines.map((l) => [l.date, l.description, l.debit, l.credit, l.balance])).toEqual([
      ["2026-11-01", "Opening balance", 3000, 0, 3000],
      ["2026-11-05", "Purchase bill: Maala 100 dozen @ ₹100", 10000, 0, 13000],
      ["2026-11-20", "Payment made against bill of 05-11-2026 (NEFT)", 0, 6000, 7000],
      ["2026-11-25", "Goods returned: Maala 5 × ₹100", 0, 500, 6500],
      ["2026-12-02", "Import bill: Moti 1,000 kg @ CNY 2.5 (Container 4)", 25000, 0, 31500],
      ["2026-12-10", "Payment made: Cash", 0, 4000, 27500],
      ["2026-12-15", "Balance adjustment: Rate difference", 0, 100, 27400],
    ]);
  });
  it("closes at the same figure as Supplier dues", () => {
    // Supplier dues: invoices 35,000 − bill payments 6,000 + opening 3,000 − return 500 − payment 4,000 − adjustment 100
    expect(lines.at(-1)!.balance).toBe(35000 - 6000 + 3000 - 500 - 4000 - 100);
  });
  it("gives a period summary to send to the supplier", () => {
    const p = statementForPeriod(lines, "2026-12-01", "2026-12-31");
    expect(p).toMatchObject({ opening: 6500, billed: 25000, received: 4100, closing: 27400 });
    expect(
      supplierPeriodMessage("Shree Traders", "My Firm", "1 Dec 2026", "31 Dec 2026", p),
    ).toContain("Balance payable on 31 Dec 2026: ₹27,400");
  });
});
