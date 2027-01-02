import { roundOffOf, toPaise as round2 } from "@/lib/stockbook-round-off";

/** Tax invoice / bill of supply maths: CGST + SGST inside the company's state, IGST outside it. */

export type InvoiceLineInput = {
  item: string;
  /** Small line under the item name, such as its colours. */
  detail?: string;
  hsn: string;
  unit: string;
  quantity: number;
  rate: number;
  /** Value before GST (quantity × rate). */
  taxable: number;
  gstRate: number;
  gstAmount: number;
};

export function invoiceModel(
  lines: ReadonlyArray<InvoiceLineInput>,
  opts: { companyStateId: string | null; customerStateId: string | null },
) {
  const withGst = lines.some((l) => l.gstAmount > 0 || l.gstRate > 0);
  // Inter-state supply when both states are known and differ; otherwise treat as within the state.
  const interstate = Boolean(
    opts.companyStateId && opts.customerStateId && opts.companyStateId !== opts.customerStateId,
  );
  const rows = lines.map((l) => {
    // Split the stored tax so CGST + SGST always adds back to exactly the tax that was charged.
    const half = round2(l.gstAmount / 2);
    return {
      ...l,
      cgst: interstate ? 0 : half,
      sgst: interstate ? 0 : round2(l.gstAmount - half),
      igst: interstate ? l.gstAmount : 0,
      total: round2(l.taxable + l.gstAmount),
    };
  });
  const sum = (k: "taxable" | "cgst" | "sgst" | "igst" | "gstAmount" | "total") =>
    round2(rows.reduce((s, r) => s + r[k], 0));
  const grand = sum("total");
  const roundOff = roundOffOf(grand);
  const rounded = Math.round(grand + roundOff);
  // GST summary by rate, as tax invoices usually show.
  const byRate = new Map<number, { rate: number; taxable: number; tax: number }>();
  for (const r of rows) {
    const b = byRate.get(r.gstRate) ?? { rate: r.gstRate, taxable: 0, tax: 0 };
    b.taxable = round2(b.taxable + r.taxable);
    b.tax = round2(b.tax + r.gstAmount);
    byRate.set(r.gstRate, b);
  }
  return {
    title: withGst ? "Tax invoice" : "Bill",
    withGst,
    interstate,
    rows,
    taxable: sum("taxable"),
    cgst: sum("cgst"),
    sgst: sum("sgst"),
    igst: sum("igst"),
    tax: sum("gstAmount"),
    grand,
    roundOff,
    payable: rounded,
    byRate: [...byRate.values()].sort((a, b) => a.rate - b.rate),
    words: rupeesInWords(rounded),
  };
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowHundred(n: number) {
  return n < 20 ? ONES[n]! : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}
function belowThousand(n: number) {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", rest ? belowHundred(rest) : ""].filter(Boolean).join(" ");
}

/** Indian system: crore, lakh, thousand. 125000 → "One Lakh Twenty Five Thousand Rupees Only". */
export function rupeesInWords(amount: number) {
  let n = Math.round(Math.abs(amount));
  if (n === 0) return "Zero Rupees Only";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore)
    parts.push(
      `${crore < 1000 ? belowThousand(crore) : rupeesInWords(crore).replace(" Rupees Only", "")} Crore`,
    );
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (n) parts.push(belowThousand(n));
  return `${parts.join(" ")} Rupees Only`;
}

/**
 * GST preview for the sales form, using the same rules as the database:
 * each line at its item's rate; hamali and freight at the rate of the largest line.
 */
export function billGstPreview(
  lines: ReadonlyArray<{ value: number; gstRate: number | undefined }>,
  charges: number,
) {
  const r2 = round2;
  const known = lines.every((l) => l.gstRate !== undefined);
  const perLine = lines.map((l) => r2((l.value * (l.gstRate ?? 0)) / 100));
  const largest = [...lines].sort((a, b) => b.value - a.value)[0];
  const chargeRate = largest?.gstRate ?? 0;
  const chargeGst = r2((charges * chargeRate) / 100);
  const goods = r2(lines.reduce((s, l) => s + l.value, 0));
  const gst = r2(perLine.reduce((s, g) => s + g, 0) + chargeGst);
  return { known, perLine, chargeGst, chargeRate, goods, gst, total: r2(goods + charges + gst) };
}
