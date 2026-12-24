import { describe, expect, it } from "vitest";
import { openingDirection, openingSigned, planOpening } from "@/lib/stockbook-opening";

describe("opening balances", () => {
  it("uses the right direction for customers and suppliers", () => {
    expect(openingDirection("customer", 25000)).toBe("out");
    expect(openingDirection("customer", -500)).toBe("in");
    expect(openingDirection("supplier", 40000)).toBe("in");
    expect(openingSigned("supplier", "out", 300)).toBe(-300);
    expect(openingSigned("customer", "out", 25000)).toBe(25000);
  });
  it("adds new ones, changes edited ones and removes zeros", () => {
    const existing = new Map([
      ["a", { id: "ea", amount: 1000, date: "2026-03-31" }],
      ["b", { id: "eb", amount: 2000, date: "2026-03-31" }],
      ["c", { id: "ec", amount: 3000, date: "2026-03-31" }],
    ]);
    const plan = planOpening(
      "customer",
      existing,
      { a: "1500", b: "0", c: "", d: "-200", e: "" },
      "2026-03-31",
    );
    expect(plan).toEqual({
      inserts: [{ partyId: "d", amount: 200, direction: "in" }],
      updates: [{ id: "ea", amount: 1500, direction: "out" }],
      removes: ["eb"],
    });
  });
  it("moves every opening balance when the date changes", () => {
    const plan = planOpening(
      "supplier",
      new Map([["s", { id: "es", amount: 900, date: "2026-03-31" }]]),
      {},
      "2026-04-01",
    );
    expect(plan.updates).toEqual([{ id: "es", amount: 900, direction: "in" }]);
  });
});
