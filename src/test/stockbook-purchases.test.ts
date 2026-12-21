import { describe, it, expect } from "vitest";
import { allocatePurchase, replayInventory, type InventoryEvent } from "@/lib/stockbook-purchases";
const lines = [
  { item_id: "a", quantity: 10, rate: 10, manual_extra: 0 },
  { item_id: "b", quantity: 5, rate: 40, manual_extra: 0 },
];
describe("Purchase landed costs", () => {
  it("converts import invoice to rupees and splits extras by value by default", () => {
    const p = allocatePurchase(lines, 12, 360, "value");
    expect(p.invoice).toBe(3600);
    expect(p.lines.map((l) => l.allocated_extra)).toEqual([120, 240]);
    expect(p.lines.map((l) => l.landed_unit)).toEqual([132, 528]);
  });
  it("supports quantity and exact manual splits", () => {
    expect(allocatePurchase(lines, 1, 150, "quantity").lines.map((l) => l.allocated_extra)).toEqual(
      [100, 50],
    );
    expect(
      allocatePurchase(
        [
          { ...lines[0]!, manual_extra: 120 },
          { ...lines[1]!, manual_extra: 30 },
        ],
        1,
        150,
        "manual",
      ).lines.map((l) => l.landed_unit),
    ).toEqual([22, 46]);
    expect(() => allocatePurchase(lines, 1, 150, "manual")).toThrow("Manual split");
  });
  it("keeps rounding remainder so all allocated paise equal the bill", () => {
    const p = allocatePurchase(
      Array.from({ length: 3 }, () => ({ item_id: "a", quantity: 1, rate: 1, manual_extra: 0 })),
      1,
      1,
      "value",
    );
    expect(p.lines.map((l) => l.allocated_extra)).toEqual([0.33, 0.33, 0.34]);
  });
  it("rejects zero quantities, invalid exchange rates and unsupported zero-value weighting", () => {
    expect(() => allocatePurchase([{ ...lines[0]!, quantity: 0 }], 1, 0, "value")).toThrow();
    expect(() => allocatePurchase(lines, 0, 0, "value")).toThrow();
    expect(() => allocatePurchase([{ ...lines[0]!, rate: 0 }], 1, 20, "value")).toThrow(
      "quantity split",
    );
  });
});
describe("Date-ordered weighted average inventory", () => {
  const purchase: InventoryEvent = {
    id: "p",
    date: "2026-12-02",
    kind: "purchase",
    quantity: 10,
    amount: 300,
  };
  const sale: InventoryEvent = {
    id: "s",
    date: "2026-12-03",
    kind: "sale",
    quantity: 5,
    amount: 0,
  };
  it("replays backdated purchases in date order", () => {
    const p = replayInventory(10, 10, [
      sale,
      purchase,
      { id: "b", date: "2026-12-01", kind: "purchase", quantity: 10, amount: 200 },
    ]);
    expect(p.stock).toBe(25);
    expect(p.cost).toBe(20);
    expect(p.value).toBe(500);
  });
  it("late charges change remaining-stock cost but not the earlier sale cost", () => {
    const p = replayInventory(10, 10, [
      purchase,
      sale,
      { id: "c", date: "2026-12-10", kind: "charge", quantity: 0, amount: 150 },
    ]);
    expect(p.stock).toBe(15);
    expect(p.cost).toBe(30);
    expect(p.value).toBe(450);
    expect(p.saleCosts["s"]).toBe(20);
  });
  it("computes stock from opening, purchases, sales, returns and signed adjustments", () => {
    const p = replayInventory(10, 10, [
      purchase,
      sale,
      { id: "r", date: "2026-12-04", kind: "return_in", quantity: 2, amount: 0 },
      { id: "o", date: "2026-12-05", kind: "return_out", quantity: 1, amount: 0 },
      { id: "a", date: "2026-12-06", kind: "adjustment_out", quantity: 3, amount: 0 },
      { id: "i", date: "2026-12-07", kind: "adjustment_in", quantity: 1, amount: 0 },
    ]);
    expect(p.stock).toBe(14);
    expect(p.value).toBe(280);
  });
  it("does not capitalize late charges into zero remaining stock", () => {
    const p = replayInventory(0, 10, [
      { ...purchase, quantity: 10, amount: 100 },
      { ...sale, quantity: 10 },
      { id: "c", date: "2026-12-10", kind: "charge", quantity: 0, amount: 100 },
    ]);
    expect(p.stock).toBe(0);
    expect(p.value).toBe(0);
    expect(p.saleCosts["s"]).toBe(10);
  });
});
