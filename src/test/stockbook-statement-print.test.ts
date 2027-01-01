import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { customerBills } from "@/lib/stockbook-ageing";
import { entryDay } from "@/lib/stockbook-analytics";
import {
  billWiseStatement,
  customerStatement,
  joinChargesToBills,
  statementForPeriod,
} from "@/lib/stockbook-statement";
import { customerStatementLabels, statementHtml } from "@/lib/stockbook-statement-print";

type Entry = Parameters<typeof billWiseStatement>[0][number];
let n = 0;
/** Invented entries. `at` is the save time; lines of one bill share it. */
const entry = (
  date: string,
  kind: string,
  over: Partial<Entry>,
  at = `${date}T06:00:00Z`,
): Entry => ({
  id: `e${String(++n).padStart(3, "0")}`,
  kind,
  item_id: null,
  customer_id: "c1",
  supplier_id: null,
  quantity: 0,
  rate: 0,
  total_amount: 0,
  payment_amount: 0,
  direction: kind === "sales" || kind === "sale_charges" ? "out" : "in",
  created_at: at,
  entry_date: date,
  bill_no: null,
  gst_amount: 0,
  gst_rate: 0,
  ...over,
});
const sale = (date: string, bill: string | null, item: string, q: number, rate: number, gst = 0) =>
  entry(date, "sales", {
    item_id: item,
    quantity: q,
    rate,
    total_amount: q * rate,
    bill_no: bill,
    gst_rate: gst,
    gst_amount: (q * rate * gst) / 100,
  });
const charge = (
  date: string,
  bill: string | null,
  type: string,
  amount: number,
  gst = 0,
  notes = "",
) =>
  entry(date, "sale_charges", {
    charge_type: type,
    payment_amount: amount,
    bill_no: bill,
    notes,
    gst_rate: gst,
    gst_amount: (amount * gst) / 100,
  });
const money = (date: string, kind: string, amount: number, over: Partial<Entry> = {}) =>
  entry(date, kind, { payment_amount: amount, ...over });

const items: Record<string, { name: string; unit: string }> = {
  maala: { name: "Moti Maala", unit: "dozen" },
  toran: { name: "Door Toran", unit: "piece" },
  beads: { name: "Glass Beads 8mm", unit: "packet" },
  ghanti: { name: "Brass Ghanti", unit: "kg" },
};
const info = (id: string | null) => items[id ?? ""] ?? { name: "Item", unit: "" };

const entries: Entry[] = [
  money("2026-03-31", "balance_adjustments", 12500, { direction: "out", is_opening: true }),
  sale("2026-10-06", "S-061026-2210", "maala", 20, 180, 5),
  charge("2026-10-06", "S-061026-2210", "hamali", 150, 5),
  sale("2026-10-06", "S-061026-2210", "toran", 50, 64, 5),
  money("2026-10-20", "payments", 15000),
  // The sale's bill number was corrected later; its freight kept the old one.
  sale("2026-11-09", "B-118", "beads", 120, 42.5),
  charge("2026-11-09", "S-091126-7781", "freight", 320),
  entry("2026-11-16", "returns", { item_id: "beads", quantity: 10, rate: 42.5, total_amount: 425 }),
  money("2026-11-25", "payments", 5000),
  money("2026-11-25", "discounts", 150, { bill_no: "S-061026-2210" }),
  sale("2026-12-12", null, "ghanti", 6, 720),
  sale("2026-12-24", "S-241226-4821", "maala", 12, 185, 5),
  sale("2026-12-24", "S-241226-4821", "beads", 60, 44, 18),
  charge("2026-12-24", "S-241226-4821", "hamali", 120, 18),
  charge("2026-12-24", "S-241226-4821", "other", 80, 18, "Packing"),
];

const documentFor = (from: string, to: string) => ({
  party: { name: "Sample Customer <Pune>", city: "Pune", phone: "90000 00000" },
  company: {
    name: "Sample Traders",
    address: "Shop 1, Sample Market, Bhiwandi, Maharashtra",
    phone: "90000 11111",
  },
  period: statementForPeriod(billWiseStatement(entries, "c1", info), from, to),
  openBills: customerBills(
    joinChargesToBills(entries.filter((e) => entryDay(e) <= to)),
    "c1",
    30,
    to,
  ),
  showDueDates: true,
  fromLabel: from,
  toLabel: to,
  labels: customerStatementLabels,
});

describe("customer statement with one row per bill", () => {
  const rows = billWiseStatement(entries, "c1", info);

  it("puts items, charges and GST of a bill in one row", () => {
    const bill = rows.find((r) => r.description === "Bill S-241226-4821")!;
    expect(bill.details).toEqual([
      { label: "Moti Maala, 12 dozen × ₹185", amount: 2220 },
      { label: "Glass Beads 8mm, 60 packet × ₹44", amount: 2640 },
      { label: "Hamali", amount: 120 },
      { label: "Other charges: Packing", amount: 80 },
      { label: "GST", amount: 622.2 },
    ]);
    expect(bill.debit).toBe(5682.2);
    expect(rows.filter((r) => r.date === "2026-10-06")).toHaveLength(1);
  });

  it("keeps charges with their bill when only the sale's bill number was changed", () => {
    const day = rows.filter((r) => r.date === "2026-11-09");
    expect(day.map((r) => [r.description, r.debit])).toEqual([["Bill B-118", 5420]]);
    const open = documentFor("2026-04-01", "2027-01-01").openBills.open;
    expect(open.find((b) => b.bill === "B-118")?.amount).toBe(5420);
    expect(open.some((b) => b.bill === "S-091126-7781")).toBe(false);
  });

  it("does not guess when two bills were saved at the same moment", () => {
    const two = [
      sale("2026-12-01", "A", "maala", 1, 100),
      sale("2026-12-01", "B", "maala", 1, 200),
      charge("2026-12-01", "C", "hamali", 10),
    ];
    expect(billWiseStatement(two, "c1", info).map((r) => r.description)).toEqual([
      "Bill A",
      "Bill B",
      "Bill C",
    ]);
  });

  it("gives the same totals as the line-by-line statement for any period", () => {
    const byLine = customerStatement(entries, "c1", (id) => info(id).name);
    for (const [from, to] of [
      ["2026-04-01", "2027-01-01"],
      ["2026-11-01", "2026-11-30"],
      ["2026-10-06", "2026-10-06"],
    ] as const) {
      const a = statementForPeriod(rows, from, to);
      const b = statementForPeriod(byLine, from, to);
      expect([a.opening, a.billed, a.received, a.closing]).toEqual([
        b.opening,
        b.billed,
        b.received,
        b.closing,
      ]);
    }
  });
});

describe("statement page", () => {
  it("shows the balance, the unpaid bills and every bill once", () => {
    const html = statementHtml(documentFor("2026-04-01", "2027-01-01"));
    expect(html).toContain("Sample Customer &lt;Pune&gt;");
    expect(html).toContain("Bills still to be paid");
    expect(html.match(/<b>Bill S-241226-4821<\/b>/g)).toHaveLength(1);
    if (process.env["STATEMENT_SAMPLE"]) {
      mkdirSync(process.env["STATEMENT_SAMPLE"], { recursive: true });
      const doc = {
        ...documentFor("2026-04-01", "2027-01-01"),
        party: { name: "Sample Customer", city: "Pune", phone: "90000 00000" },
        fromLabel: "1 Apr 2026",
        toLabel: "1 Jan 2027",
      };
      writeFileSync(`${process.env["STATEMENT_SAMPLE"]}/statement.html`, statementHtml(doc));
    }
  });

  it("calls a balance below zero an advance and hides unpaid bills", () => {
    const paid = [sale("2026-12-01", "A", "maala", 1, 100), money("2026-12-02", "payments", 150)];
    const html = statementHtml({
      ...documentFor("2026-04-01", "2027-01-01"),
      period: statementForPeriod(billWiseStatement(paid, "c1", info), "2026-04-01", "2027-01-01"),
      openBills: customerBills(paid, "c1", 30, "2027-01-01"),
    });
    expect(html).toContain("Advance with us<b>₹50</b>");
    expect(html).not.toContain("Bills still to be paid");
    expect(html).not.toContain("₹-");
  });
});
