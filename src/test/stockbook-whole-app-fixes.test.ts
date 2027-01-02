import { describe, expect, it } from "vitest";
import { activityLabel, withArticle } from "@/lib/stockbook-activity-label";
import {
  buildProfitLines,
  periodOf,
  summarise,
  withEmptyPeriods,
  type AnalyticsEntry,
} from "@/lib/stockbook-analytics";
import { entryRow, gstSlabs } from "@/lib/stockbook-entries";
import { saveProblem } from "@/lib/stockbook-save-problem";
import { formatIndianNumber, formatRupees } from "@/lib/stockbook";

const sale = (id: string, customer: string, billNo: string | null): AnalyticsEntry => ({
  id,
  kind: "sales",
  bill_no: billNo,
  item_id: "moti",
  customer_id: customer,
  supplier_id: null,
  quantity: 1,
  total_amount: 100,
  payment_amount: 0,
  direction: "in",
  created_at: "2026-05-01T06:00:00Z",
});

describe("rows of one bill saved together", () => {
  it("gives items, charges and discounts the same columns, so none is refused as missing", () => {
    const rows = [
      entryRow({ kind: "sales", item_id: "moti", quantity: 2, rate: 5, gst_rate_manual: true }),
      entryRow({ kind: "sale_charges", charge_type: "hamali", gst_rate: 12 }),
      entryRow({ kind: "discounts" }),
    ];
    const columns = rows.map((r) => Object.keys(r).sort());
    expect(columns[1]).toEqual(columns[0]);
    expect(columns[2]).toEqual(columns[0]);
    expect(rows[0]).toMatchObject({ quantity: 2, rate: 5, gst_rate_manual: true });
    expect(rows[1]).toMatchObject({ gst_rate_manual: false, gst_rate: 12, quantity: 0 });
  });
});

describe("Analytics", () => {
  const bills = (entries: AnalyticsEntry[]) =>
    summarise(buildProfitLines(entries, new Map()), () => ({ key: "all", label: "All" }))[0]?.bills;

  it("counts the same bill number for two customers as two bills", () => {
    expect(bills([sale("1", "ramesh", "45"), sale("2", "gupta", "45")])).toBe(2);
    expect(bills([sale("1", "ramesh", "45"), sale("2", "ramesh", "45")])).toBe(1);
  });

  it("lists months that have payments or purchases but no sales", () => {
    const may = periodOf("2026-05-01", "month");
    const june = periodOf("2026-06-01", "month");
    const rows = summarise(buildProfitLines([sale("1", "ramesh", "1")], new Map()), () => may);
    const all = withEmptyPeriods(rows, [june, may]);
    expect(all.map((r) => r.key)).toEqual([may.key, june.key]);
    expect(all[0]?.sales).toBe(100);
    expect(all[1]).toMatchObject({ sales: 0, profit: 0, bills: 0 });
  });
});

describe("wording and numbers", () => {
  it("shows grams in full but rupees to two places", () => {
    expect(formatIndianNumber(1.255)).toBe("1.255");
    expect(formatRupees(1228.27915)).toBe("₹1,228.28");
  });

  it("names changed records in plain words", () => {
    expect(withArticle(activityLabel("trading_entries"))).toBe("an entry");
    expect(withArticle(activityLabel("cities"))).toBe("a city");
  });

  it("says when a name is already used", () => {
    const twice = { code: "23505", message: "duplicate key value" };
    expect(saveProblem(twice, "customers", "customer")).toContain("name and phone number");
    expect(saveProblem(twice, "items", "item")).toBe("There is already an item with this name.");
    expect(saveProblem({ message: "No internet" }, "items", "item")).toBe("No internet");
  });
});

describe("GST rates offered", () => {
  it("includes 3% and 40%, and only rates the database accepts", () => {
    expect(gstSlabs).toEqual(expect.arrayContaining(["3", "40"]));
    const accepted = ["0", "0.25", "3", "5", "12", "18", "28", "40"];
    expect(gstSlabs.every((r) => accepted.includes(r))).toBe(true);
  });
});
