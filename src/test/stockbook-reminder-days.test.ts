import { describe, expect, it } from "vitest";

import {
  alertText,
  asSalesAssistSettings,
  customerActivity,
  ownAlertDays,
  reorderStatus,
  withAlertDays,
} from "@/lib/stockbook-sales-assist";

const base = asSalesAssistSettings({
  default_days: 30,
  customers: { c1: { paused: true } },
  feedback: { c1: [{ date: "2026-12-01", note: "ok", tag: "", rating: null }] },
});

describe("a customer's own reminder days", () => {
  it("win over the common setting, and blank goes back to it", () => {
    const activity = customerActivity([
      {
        id: "e1",
        kind: "sales",
        customer_id: "c2",
        item_id: "i1",
        quantity: 1,
        total_amount: 100,
        payment_amount: 0,
        created_at: "2026-12-10T10:00:00Z",
        entry_date: "2026-12-10",
      } as never,
    ]).get("c2");
    const overdue = (s: typeof base) =>
      reorderStatus(activity, s.customers["c2"], s.default_days, "2026-12-30").overdue;
    expect(overdue(base)).toBe(false);
    const own = withAlertDays(base, "c2", "15");
    expect(overdue(own)).toBe(true);
    expect(ownAlertDays(own, "c2")).toBe("15");
    expect(alertText(own, "c2")).toBe("After 15 days");
    const blank = withAlertDays(own, "c2", "");
    expect(overdue(blank)).toBe(false);
    expect(alertText(blank, "c2")).toBe("After 30 days (common setting)");
  });

  it("keep the pause, the notes and other customers as they were", () => {
    const next = withAlertDays(withAlertDays(base, "c2", "7"), "c1", "60");
    expect(next.customers["c1"]).toEqual({ paused: true, days: 60 });
    expect(ownAlertDays(next, "c2")).toBe("7");
    expect(next.feedback).toEqual(base.feedback);
  });
});
