import {
  adjustmentEffect,
  billedAmount,
  chargeAmount,
  entryDay,
  type AnalyticsEntry,
} from "@/lib/stockbook-analytics";
import { savedEntryId } from "@/lib/stockbook-round-off";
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
    return e.charge_type === "hamali"
      ? 1
      : e.charge_type === "freight"
        ? 2
        : e.charge_type === "round_off"
          ? 3.5
          : 3;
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
            : e.charge_type === "round_off"
              ? "Round off"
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

/** ₹1,250 or ₹1,250.50: paise only when there are any, and no minus sign. */
export const statementRupees = (n: number) =>
  `₹${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/**
 * Lines of one bill are saved together. If the bill number was later changed on the sale only, its
 * hamali, freight and other charges still carry the old number. This gives them the sale's number,
 * as long as just one bill was saved for that customer at that moment.
 */
export function joinChargesToBills<E extends AnalyticsEntry>(entries: ReadonlyArray<E>): E[] {
  const billKey = (e: AnalyticsEntry) => `${e.customer_id}|${e.bill_no}`;
  const savedAt = (e: AnalyticsEntry) => `${e.customer_id}|${entryDay(e)}|${e.created_at}`;
  const sales = entries.filter((e) => e.kind === "sales");
  const withGoods = new Set(sales.map(billKey));
  const savedThen = new Map<string, Set<string | null>>();
  for (const e of sales) {
    const bills = savedThen.get(savedAt(e)) ?? new Set<string | null>();
    savedThen.set(savedAt(e), bills.add(e.bill_no ?? null));
  }
  return entries.map((e) => {
    if (e.kind !== "sale_charges" || withGoods.has(billKey(e))) return e;
    const [bill, ...others] = savedThen.get(savedAt(e)) ?? [];
    return bill && !others.length ? { ...e, bill_no: bill } : e;
  });
}

/** One row of the statement sent to a customer. A bill is one row, with what it is made of in `details`. */
export type BillWiseLine = StatementLine & { details: { label: string; amount: number }[] };

/**
 * The customer statement with one row per bill: its items, hamali, freight, other charges and GST
 * are listed inside the row, and the row's amount is the whole bill.
 * Ends on the same balance as customerStatement, for any date.
 */
export function billWiseStatement(
  entries: ReadonlyArray<AnalyticsEntry & { rate: number }>,
  customerId: string,
  itemInfo: (id: string | null) => { name: string; unit: string },
): BillWiseLine[] {
  const onBill = (e: AnalyticsEntry) => e.kind === "sales" || e.kind === "sale_charges";
  const groups = new Map<string, (AnalyticsEntry & { rate: number })[]>();
  for (const e of joinChargesToBills(entries.filter((x) => x.customer_id === customerId))) {
    const key =
      onBill(e) && e.bill_no ? `bill:${entryDay(e)}:${e.bill_no}` : `entry:${savedEntryId(e.id)}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }

  const r2 = (n: number) => Math.round(n * 100) / 100;
  const rows = [...groups.values()].flatMap((group) => {
    const list = [...group].sort(
      (a, b) =>
        lineOrder(a) - lineOrder(b) ||
        a.created_at.localeCompare(b.created_at) ||
        a.id.localeCompare(b.id),
    );
    const first = list[0]!;
    // Wording and amounts of single entries come from the line-by-line statement.
    const lines = customerStatement(list, customerId, (id) => itemInfo(id).name);
    if (!lines.length) return [];
    const row = {
      date: entryDay(first),
      at: list.reduce((m, e) => (e.created_at < m ? e.created_at : m), first.created_at),
      order: lineOrder(first),
      id: first.id,
      debit: r2(lines.reduce((s, l) => s + l.debit, 0)),
      credit: r2(lines.reduce((s, l) => s + l.credit, 0)),
      description: lines[0]!.description,
      details: [] as BillWiseLine["details"],
    };
    if (first.kind === "write_offs") row.description = "Balance adjustment";
    if (!onBill(first) && first.kind !== "returns") return [row];

    const goods = first.kind === "returns" ? "Goods returned" : "Sale";
    const billNo = list.find((e) => e.kind === "sales")?.bill_no ?? first.bill_no;
    row.description =
      first.kind === "returns"
        ? `${goods}${billNo ? ` (bill ${billNo})` : ""}`
        : billNo
          ? `Bill ${billNo}`
          : first.kind === "sales"
            ? goods
            : "Charges";
    row.details = list.map((e) => {
      if (e.kind === "sale_charges")
        return {
          label:
            e.charge_type === "hamali"
              ? "Hamali"
              : e.charge_type === "freight"
                ? "Freight"
                : e.charge_type === "round_off"
                  ? "Round off"
                  : e.notes
                    ? `Other charges: ${e.notes}`
                    : "Other charges",
          amount: Number(e.payment_amount),
        };
      const item = itemInfo(e.item_id);
      return {
        label: `${item.name}, ${formatIndianNumber(Number(e.quantity))}${item.unit ? ` ${item.unit}` : ""} × ${statementRupees(Number(e.rate))}`,
        amount: Number(e.total_amount ?? 0),
      };
    });
    const taxed = list.filter((e) => Number(e.gst_amount ?? 0));
    if (taxed.length) {
      const rates = [...new Set(taxed.map((e) => Number(e.gst_rate ?? 0)))];
      row.details.push({
        label: rates.length === 1 ? `GST ${formatIndianNumber(rates[0]!)}%` : "GST",
        amount: r2(taxed.reduce((s, e) => s + Number(e.gst_amount ?? 0), 0)),
      });
    }
    // Last, as on the printed bill: it is worked out on the total with GST.
    const isRoundOff = (d: { label: string }) => d.label === "Round off";
    row.details = [...row.details.filter((d) => !isRoundOff(d)), ...row.details.filter(isRoundOff)];
    return [row];
  });
  rows.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.at.localeCompare(b.at) ||
      a.order - b.order ||
      a.id.localeCompare(b.id),
  );
  let balance = 0;
  return rows.map(({ date, description, debit, credit, details }) => {
    balance = r2(balance + debit - credit);
    return { date, description, debit, credit, balance, details };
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
export function statementForPeriod<L extends StatementLine>(
  lines: ReadonlyArray<L>,
  from: string,
  to: string,
) {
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
