import {
  adjustmentEffect,
  billedAmount,
  chargeAmount,
  entryDay,
  type AnalyticsEntry,
} from "@/lib/stockbook-analytics";
import { formatIndianNumber, formatRupees } from "@/lib/stockbook";

/** Lines saved together on one bill: goods first, then hamali, freight, other charges, then the rest. */
const lineOrder = (e: {
  kind: string;
  charge_type?: string | null;
  is_opening?: boolean | null;
}) => {
  if (e.is_opening) return -1;
  if (e.kind === "sales") return 0;
  if (e.kind === "sale_charges")
    return e.charge_type === "hamali" ? 1 : e.charge_type === "freight" ? 2 : 3;
  return 4;
};

export type StatementLine = {
  date: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
};

/** Running customer ledger: sales and refunds add; returns, payments, discounts and write-offs reduce. */
export function customerStatement(
  entries: ReadonlyArray<AnalyticsEntry & { rate: number }>,
  customerId: string,
  itemName: (id: string | null) => string,
): StatementLine[] {
  const rows = entries
    .filter(
      (e) =>
        e.customer_id === customerId &&
        [
          "sales",
          "returns",
          "payments",
          "discounts",
          "write_offs",
          "sale_charges",
          "balance_adjustments",
        ].includes(e.kind),
    )
    .sort(
      (a, b) =>
        entryDay(a).localeCompare(entryDay(b)) ||
        a.created_at.localeCompare(b.created_at) ||
        lineOrder(a) - lineOrder(b) ||
        a.id.localeCompare(b.id),
    );
  let balance = 0;
  return rows.map((e) => {
    const gst = Number(e.gst_amount ?? 0)
      ? ` + GST ${formatIndianNumber(Number(e.gst_rate ?? 0))}%`
      : "";
    const qty = `${formatIndianNumber(Number(e.quantity))} × ${formatRupees(Number(e.rate))}${gst}`;
    let debit = 0;
    let credit = 0;
    let description = "";
    if (e.kind === "sales") {
      debit = billedAmount(e);
      description = `Sale: ${itemName(e.item_id)} ${qty}${e.bill_no ? ` (bill ${e.bill_no})` : ""}`;
    } else if (e.kind === "returns") {
      credit = billedAmount(e);
      description = `Return: ${itemName(e.item_id)} ${qty}`;
    } else if (e.kind === "balance_adjustments") {
      const effect = adjustmentEffect(e);
      debit = effect > 0 ? effect : 0;
      credit = effect < 0 ? -effect : 0;
      description = e.is_opening
        ? "Opening balance"
        : `Balance adjustment${e.notes ? `: ${e.notes}` : ""}`;
    } else if (e.kind === "sale_charges") {
      debit = chargeAmount(e);
      const name =
        e.charge_type === "freight"
          ? "Freight"
          : e.charge_type === "hamali"
            ? "Hamali"
            : e.notes
              ? `Other charges: ${e.notes}`
              : "Other charges";
      description = `${name}${Number(e.gst_amount ?? 0) ? ` + GST ${Number(e.gst_rate ?? 0)}%` : ""}${e.bill_no ? ` (bill ${e.bill_no})` : ""}`;
    } else if (e.kind === "discounts") {
      credit = Number(e.payment_amount);
      description = e.bill_no ? `Discount allowed (bill ${e.bill_no})` : "Discount allowed";
    } else if (e.kind === "write_offs") {
      credit = Number(e.payment_amount);
      description = "Bad debt written off";
    } else if (e.direction === "in") {
      credit = Number(e.payment_amount);
      description = "Payment received";
    } else {
      debit = Number(e.payment_amount);
      description = "Refund paid";
    }
    balance = Math.round((balance + debit - credit) * 100) / 100;
    return { date: entryDay(e), description, debit, credit, balance };
  });
}

/** Indian mobile number for a wa.me link: digits only, with 91 in front of a 10-digit number. */
export function whatsappNumber(phone: string) {
  const digits = phone.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 10) return `91${digits}`;
  return digits.length >= 11 ? digits : "";
}

export function balanceMessage(customer: string, company: string, balance: number, date: string) {
  const from = company ? ` with ${company}` : "";
  return balance > 0
    ? `Namaste ${customer}, your outstanding balance${from} is ${formatRupees(balance)} as on ${date}. Kindly arrange the payment. Thank you.`
    : `Namaste ${customer}, your account${from} is clear as on ${date}. Thank you for your business.`;
}

export function whatsappLink(phone: string, message: string) {
  const number = whatsappNumber(phone);
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

/**
 * Statement for a date range: balance brought forward, the lines in the range, and totals.
 * Dates are YYYY-MM-DD and both ends are included.
 */
export function statementForPeriod(lines: ReadonlyArray<StatementLine>, from: string, to: string) {
  const before = lines.filter((l) => l.date < from);
  const inRange = lines.filter((l) => l.date >= from && l.date <= to);
  const opening = before.at(-1)?.balance ?? 0;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const billed = r2(inRange.reduce((s, l) => s + l.debit, 0));
  const received = r2(inRange.reduce((s, l) => s + l.credit, 0));
  return { opening, lines: inRange, billed, received, closing: r2(opening + billed - received) };
}

/** Short WhatsApp summary for a period: opening, bills, payments and closing balance. */
export function periodMessage(
  customer: string,
  company: string,
  fromLabel: string,
  toLabel: string,
  p: ReturnType<typeof statementForPeriod>,
) {
  const from = company ? ` with ${company}` : "";
  return [
    `Namaste ${customer}, your account${from} from ${fromLabel} to ${toLabel}:`,
    `Opening balance: ${formatRupees(p.opening)}`,
    `Bills: ${formatRupees(p.billed)}`,
    `Payments, returns and discounts: ${formatRupees(p.received)}`,
    `Balance due on ${toLabel}: ${formatRupees(p.closing)}`,
    "Detailed statement attached. Thank you.",
  ].join("\n");
}
