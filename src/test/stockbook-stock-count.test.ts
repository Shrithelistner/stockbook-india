import { describe, expect, it } from "vitest";
import { adjustmentReason, countAdjustments, lossesByReason } from "@/lib/stockbook-stock-count";

describe("stock count", () => {
  const rows = [
    { id: "a", name: "Maala", unit: "dozen", system: 40 },
    { id: "b", name: "Ghanti", unit: "packet", system: 10 },
    { id: "c", name: "Toran", unit: "piece", system: 5 },
    { id: "d", name: "Moti", unit: "kg", system: 2.5 },
  ];
  it("records only the differences, with the reason", () => {
    const out = countAdjustments(rows, {
      a: { counted: "37", reason: "Breakage", note: "" },
      b: { counted: "10", reason: "Other", note: "" },
      c: { counted: "6", reason: "Found extra", note: "behind shelf" },
      d: { counted: "", reason: "Other", note: "" },
    });
    expect(out).toEqual([
      { item_id: "a", quantity: 3, direction: "out", notes: "Stock count: Breakage" },
      {
        item_id: "c",
        quantity: 1,
        direction: "in",
        notes: "Stock count: Found extra – behind shelf",
      },
    ]);
  });
  it("handles decimals without rounding errors", () => {
    expect(
      countAdjustments(rows, { d: { counted: "2.3", reason: "Missing or theft", note: "" } })[0],
    ).toMatchObject({
      quantity: 0.2,
      direction: "out",
    });
  });
  it("groups losses by reason and values them at average cost", () => {
    expect(adjustmentReason("Stock count: Damaged – rain")).toBe("Damaged");
    expect(adjustmentReason("moved to godown")).toBe("Other adjustment");
    const losses = lossesByReason(
      [
        { item_id: "a", quantity: 3, direction: "out", notes: "Stock count: Breakage" },
        { item_id: "a", quantity: 1, direction: "out", notes: "Stock count: Breakage" },
        { item_id: "b", quantity: 2, direction: "out", notes: "sample given" },
        { item_id: "c", quantity: 1, direction: "in", notes: "Stock count: Found extra" },
      ],
      new Map([
        ["a", 50],
        ["b", 20],
      ]),
    );
    expect(losses).toEqual([
      { reason: "Breakage", quantity: 4, value: 200, entries: 2 },
      { reason: "Other adjustment", quantity: 2, value: 40, entries: 1 },
    ]);
  });
});
