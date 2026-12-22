import { entryDay, type AnalyticsEntry } from "@/lib/stockbook-analytics";
import { formatIndianNumber, formatRupees } from "@/lib/stockbook";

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
        ["sales", "returns", "payments", "discounts", "write_offs"].includes(e.kind),
    )
    .sort(
      (a, b) =>
        entryDay(a).localeCompare(entryDay(b)) ||
        a.created_at.localeCompare(b.created_at) ||
        a.id.localeCompare(b.id),
    );
  let balance = 0;
  return rows.map((e) => {
    const qty = `${formatIndianNumber(Number(e.quantity))} × ${formatRupees(Number(e.rate))}`;
    let debit = 0;
    let credit = 0;
    let description = "";
    if (e.kind === "sales") {
      debit = Number(e.total_amount ?? 0);
      description = `Sale: ${itemName(e.item_id)} ${qty}${e.bill_no ? ` (bill ${e.bill_no})` : ""}`;
    } else if (e.kind === "returns") {
      credit = Number(e.total_amount ?? 0);
      description = `Return: ${itemName(e.item_id)} ${qty}`;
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
