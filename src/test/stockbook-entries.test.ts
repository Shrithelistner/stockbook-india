import { describe, expect, it } from "vitest";
import { canChangeEntry, entryTotal } from "@/lib/stockbook-entries";
describe("Staff transaction rules", () => {
  it("permits only the creator to change an entry, on any day", () => {
    expect(canChangeEntry("staff", "staff", true, true)).toBe(true);
    expect(canChangeEntry("staff", "other", true, true)).toBe(false);
  });
  it("blocks disabled membership and missing edit/delete permission", () => {
    expect(canChangeEntry("staff", "staff", false, true)).toBe(false);
    expect(canChangeEntry("staff", "staff", true, false)).toBe(false);
  });
  it("uses the entered sale rate and includes landed expenses on purchases", () => {
    expect(entryTotal("sales", 4, 15, 20, 0)).toBe(60);
    expect(entryTotal("purchases", 4, 15, 20, 0)).toBe(80);
  });
  it("records payments without moving stock and adjustments without charging", () => {
    expect(entryTotal("payments", 0, 0, 0, 120)).toBe(120);
    expect(entryTotal("adjustments", 2, 50, 10, 0)).toBe(0);
  });
});
