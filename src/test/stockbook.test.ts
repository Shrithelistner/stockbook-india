import { describe, expect, it } from "vitest";

import {
  calculateStockValue,
  formatIndianNumber,
  formatRupees,
  formatUnit,
  isLowStock,
  STOCKBOOK_CATEGORIES,
  STOCKBOOK_UNITS,
} from "@/lib/stockbook";

describe("StockBook trade calculations and display", () => {
  it("formats Indian number groups and Indian rupees", () => {
    expect(formatIndianNumber(125000)).toBe("1,25,000");
    expect(formatRupees(125000)).toBe("₹1,25,000");
  });

  it("values current stock at average cost, never a selling price", () => {
    expect(
      calculateStockValue([
        { opening_stock: 10, opening_cost: 35, current_stock: 12, average_cost: 40 },
        { opening_stock: 3, opening_cost: 125, current_stock: 3, average_cost: 125 },
      ]),
    ).toBe(855);
  });

  it("uses opening stock and opening cost until purchases provide current stock and average cost", () => {
    expect(calculateStockValue([{ opening_stock: 4, opening_cost: 12.5 }])).toBe(50);
  });

  it("uses one supported unit label for stock and selling price", () => {
    expect(STOCKBOOK_UNITS).toEqual(["piece", "dozen", "kg", "packet", "bunch"]);
    expect(formatUnit("piece", 2)).toBe("pieces");
    expect(formatUnit("dozen", 4)).toBe("dozen");
  });

  it("starts item categories with the trade groups named for StockBook", () => {
    expect(STOCKBOOK_CATEGORIES.slice(0, 8)).toEqual([
      "Maala",
      "Plates",
      "Toran",
      "Ghanti",
      "Moti",
      "Ghungroo",
      "Plastic Beads",
      "Glass Beads",
    ]);
  });

  it("flags stock at or below its configured alert, but leaves unconfigured alerts alone", () => {
    expect(isLowStock({ opening_stock: 5, low_stock_alert: 5 })).toBe(true);
    expect(isLowStock({ opening_stock: 6, low_stock_alert: 5 })).toBe(false);
    expect(isLowStock({ opening_stock: 0, low_stock_alert: 0 })).toBe(false);
  });
});
