import { describe, expect, it } from "vitest";
import { datePreset, datesFor } from "@/lib/stockbook-entry-dates";
import {
  bestBillNo,
  billCharges,
  billSummary,
  chargesWithOldGst,
  groupEntries,
  NO_LR,
  planBillSave,
  type BillForm,
  type Entry,
} from "@/lib/stockbook-entry-bills";

const row = (id: string, over: Partial<Entry> = {}) =>
  ({
    id,
    kind: "sales",
    customer_id: "ramesh",
    bill_no: "45",
    created_at: "t1",
    deleted_at: null,
    entry_date: "2026-12-29",
    item_id: "maala",
    quantity: 10,
    rate: 100,
    total_amount: 1000,
    payment_amount: 0,
    gst_amount: 0,
    gst_rate: 0,
    with_gst: false,
    charge_type: null,
    transport_name: "",
    bilty_no: "",
    notes: "",
    ...over,
  }) as Entry;
const charge = (id: string, over: Partial<Entry> = {}) =>
  row(id, {
    kind: "sale_charges",
    item_id: null,
    quantity: 0,
    rate: 0,
    total_amount: 0,
    payment_amount: 60,
    charge_type: "hamali",
    ...over,
  });
const form = (over: Partial<BillForm> = {}): BillForm => ({
  entryDate: "2026-12-29",
  customer: "ramesh",
  salesman: "",
  bill: "46",
  withGst: false,
  transport: "",
  bilty: "",
  notes: "",
  notesBefore: "",
  lines: [{ id: "a", item_id: "maala", quantity: 10, rate: 100 }],
  hamali: 0,
  freight: 0,
  other: 0,
  otherNote: "",
  ...over,
});

describe("One bill, one entry", () => {
  const keys = (rows: Entry[]) => groupEntries(rows).map((g) => g.rows.map((r) => r.id).join(""));
  it("puts a bill's items and charges together and leaves other entries alone", () => {
    expect(
      keys([row("a"), charge("b"), row("p", { kind: "payments" }), row("c", { created_at: "t2" })]),
    ).toEqual(["abc", "p"]);
  });
  it("keeps a bill whole when only the sale's bill number was changed", () => {
    expect(keys([row("a"), charge("b", { bill_no: "S-291226-1111" })])).toEqual(["ab"]);
  });
  it("keeps the same bill number of two customers apart", () => {
    expect(keys([row("a"), row("b", { customer_id: "gupta" })])).toEqual(["a", "b"]);
  });
  it("does not mix an item removed earlier into a bill deleted later", () => {
    expect(keys([row("a", { deleted_at: "d1" }), row("b", { deleted_at: "d2" })])).toEqual([
      "a",
      "b",
    ]);
  });
  it("prefers the typed bill number over the made one", () => {
    expect(bestBillNo(["S-291226-1111", "45"])).toBe("45");
  });
  it("adds items, charges and GST, and knows when the LR number is missing", () => {
    const rows = [row("a", { gst_amount: 50, with_gst: true }), charge("b", { gst_amount: 3 })];
    expect(billSummary(rows)).toMatchObject({ total: 1113, gst: 53, lrPending: true });
    expect(billSummary([row("a", { bilty_no: "L1" }), charge("b")]).lrPending).toBe(false);
    expect(billSummary([row("a", { bilty_no: NO_LR })])).toMatchObject({
      lr: "",
      lrPending: false,
    });
  });
});

describe("Editing a bill", () => {
  let n = 0;
  const plan = (rows: Entry[], f: BillForm, canDelete = true) =>
    planBillSave(rows, f, () => `new${++n}`, canDelete);
  it("writes the new bill number on every row and keeps the rows", () => {
    const rows = [row("a"), charge("b")];
    const p = plan(rows, form({ ...billCharges(rows) }));
    expect(p.rows.map((r) => [r.id, r.bill_no])).toEqual([
      ["a", "46"],
      ["b", "46"],
    ]);
    expect(p.removeIds).toEqual([]);
  });
  it("sends the colours on every row, empty for charges", () => {
    const line = { ...form().lines[0]!, colours: [{ id: "r", qty: 4 }] };
    const p = plan([row("a")], form({ lines: [line, { ...line, id: undefined }], hamali: 50 }));
    expect(p.rows.map((r) => r.colours)).toEqual([line.colours, line.colours, []]);
  });
  it("removes a cleared charge and adds a new item", () => {
    const p = plan(
      [row("a"), charge("b")],
      form({ lines: [...form().lines, { item_id: "toran", quantity: 1, rate: 5 }] }),
    );
    expect(p.rows).toHaveLength(2);
    expect(p.removeIds).toEqual(["b"]);
  });
  it("replaces a line whose item changed, so it gets the new item's cost", () => {
    const changed = form({ lines: [{ id: "a", item_id: "toran", quantity: 1, rate: 5 }] });
    expect(plan([row("a")], changed).removeIds).toEqual(["a"]);
    expect(plan([row("a")], changed, false).rows[0]?.id).toBe("a");
  });
  it("finds charges whose GST rate no longer follows the largest item", () => {
    const rows = [
      row("a", { with_gst: true, gst_rate: 5, total_amount: 100 }),
      row("c", { with_gst: true, gst_rate: 18, total_amount: 900 }),
      charge("b", { with_gst: true, gst_rate: 5 }),
    ];
    expect(chargesWithOldGst(rows)).toEqual(["b"]);
  });
});

describe("Date search", () => {
  const today = "2027-01-01";
  it("recognises each choice from its own dates", () => {
    for (const p of ["any", "today", "yesterday"] as const) {
      const d = datesFor(p, today, { from: "", to: "" });
      expect(datePreset(d.from, d.to, today)).toBe(p);
    }
    expect(datePreset("2026-12-05", "2026-12-05", today)).toBe("one");
    expect(datePreset("2026-12-05", "2026-12-09", today)).toBe("between");
  });
});
