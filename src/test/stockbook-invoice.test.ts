import { describe, expect, it } from "vitest";
import { invoiceModel, rupeesInWords } from "@/lib/stockbook-invoice";

const line = (taxable: number, gstRate: number) => ({
  item: "Maala",
  hsn: "7117",
  unit: "dozen",
  quantity: 1,
  rate: taxable,
  taxable,
  gstRate,
  gstAmount: Math.round(taxable * gstRate) / 100,
});

describe("GST invoice", () => {
  it("splits CGST and SGST inside Maharashtra", () => {
    const m = invoiceModel([line(1000, 12), line(333, 5)], {
      companyStateId: "MH",
      customerStateId: "MH",
    });
    expect(m.title).toBe("Tax invoice");
    expect(m.interstate).toBe(false);
    expect(m.tax).toBe(136.65);
    expect(m.cgst + m.sgst).toBeCloseTo(136.65, 2);
    expect(m.igst).toBe(0);
    expect(m.grand).toBe(1469.65);
    expect(m.payable).toBe(1470);
    expect(m.roundOff).toBe(0.35);
    expect(m.byRate).toEqual([
      { rate: 5, taxable: 333, tax: 16.65 },
      { rate: 12, taxable: 1000, tax: 120 },
    ]);
  });
  it("uses IGST for another state", () => {
    const m = invoiceModel([line(1000, 18)], { companyStateId: "MH", customerStateId: "GJ" });
    expect(m.interstate).toBe(true);
    expect([m.cgst, m.sgst, m.igst]).toEqual([0, 0, 180]);
  });
  it("is a plain bill without GST", () => {
    const m = invoiceModel([line(500, 0)], { companyStateId: "MH", customerStateId: "MH" });
    expect(m.title).toBe("Bill");
    expect(m.payable).toBe(500);
  });
  it("writes amounts in Indian words", () => {
    expect(rupeesInWords(125000)).toBe("One Lakh Twenty Five Thousand Rupees Only");
    expect(rupeesInWords(1470)).toBe("One Thousand Four Hundred Seventy Rupees Only");
    expect(rupeesInWords(23456789)).toBe(
      "Two Crore Thirty Four Lakh Fifty Six Thousand Seven Hundred Eighty Nine Rupees Only",
    );
    expect(rupeesInWords(0)).toBe("Zero Rupees Only");
  });
});

import { gstSummary, type AnalyticsEntry } from "@/lib/stockbook-analytics";

describe("GST summary", () => {
  const e = (x: Partial<AnalyticsEntry> & { id: string; kind: string }): AnalyticsEntry => ({
    item_id: "i",
    customer_id: "mh",
    supplier_id: null,
    quantity: 1,
    total_amount: 1000,
    payment_amount: 0,
    direction: "out",
    created_at: "2026-12-10T06:00:00Z",
    entry_date: "2026-12-10",
    with_gst: true,
    gst_rate: 12,
    gst_amount: 120,
    ...x,
  });
  it("adds up tax by month, CGST/SGST at home and IGST outside", () => {
    const rows = gstSummary(
      [
        e({ id: "1", kind: "sales" }),
        e({
          id: "2",
          kind: "sales",
          customer_id: "gj",
          total_amount: 500,
          gst_amount: 90,
          gst_rate: 18,
        }),
        e({ id: "3", kind: "returns", direction: "in", total_amount: 100, gst_amount: 12 }),
        e({ id: "4", kind: "sales", with_gst: false, gst_amount: 0 }),
        e({ id: "5", kind: "sales", entry_date: "2027-01-05" }),
      ],
      (c) => (c === "gj" ? "GJ" : "MH"),
      "MH",
      "month",
    );
    expect(rows).toEqual([
      { key: "2026-12", label: "Dec 2026", taxable: 1400, cgst: 54, sgst: 54, igst: 90, tax: 198 },
      { key: "2027-01", label: "Jan 2027", taxable: 1000, cgst: 60, sgst: 60, igst: 0, tax: 120 },
    ]);
  });
});

import { billGstPreview } from "@/lib/stockbook-invoice";

describe("GST preview on the sales form", () => {
  it("shows GST in rupees per line and on hamali/freight", () => {
    const p = billGstPreview(
      [
        { value: 1000, gstRate: 12 },
        { value: 300, gstRate: 18 },
      ],
      150,
    );
    expect(p.perLine).toEqual([120, 54]);
    expect(p.chargeGst).toBe(18);
    expect(p.gst).toBe(192);
    expect(p.total).toBe(1642);
    expect(p.known).toBe(true);
  });
  it("says when a rate isn't known yet", () => {
    expect(billGstPreview([{ value: 100, gstRate: undefined }], 0).known).toBe(false);
  });
});
