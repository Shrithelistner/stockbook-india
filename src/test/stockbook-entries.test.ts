import { describe, expect, it } from "vitest";
import { canChangeEntry, entryTotal } from "@/lib/stockbook-entries";
describe("Staff transaction rules", () => {
  const date = "2026-12-19T00:00:00Z";
  const now = Date.parse(date);
  it("permits only the creator to change an entry within 24 hours", () => {
    expect(canChangeEntry("staff", "staff", date, true, true, now + 23 * 3600000)).toBe(true);
    expect(canChangeEntry("staff", "other", date, true, true, now + 1000)).toBe(false);
    expect(canChangeEntry("staff", "staff", date, true, true, now + 86400000)).toBe(false);
  });
  it("blocks disabled membership and missing edit/delete permission", () => {
    expect(canChangeEntry("staff", "staff", date, false, true, now + 1)).toBe(false);
    expect(canChangeEntry("staff", "staff", date, true, false, now + 1)).toBe(false);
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
