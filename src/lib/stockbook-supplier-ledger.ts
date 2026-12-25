import { supabase } from "@/integrations/supabase/client";
import { formatIndianNumber, formatRupees } from "@/lib/stockbook";
import type { StatementLine } from "@/lib/stockbook-statement";

/**
 * A supplier's account, like the customer statement but from your side:
 * "Bills" (debit column) = what you owe more (purchase bills, opening balance, adjustments),
 * "Paid" (credit column) = what you owe less (payments, goods returned). Balance = you owe.
 * Matches the Supplier dues balance (stockbook_supplier_balances).
 */
export type SupplierPurchase = {
  id: string;
  purchase_date: string;
  invoice_amount: number;
  purchase_type: string;
  currency: string;
  notes: string;
  created_at: string;
};
export type SupplierPayment = {
  id: string;
  purchase_id: string;
  amount: number;
  payment_date: string;
  notes: string;
  created_at: string;
};
export type SupplierPurchaseLine = {
  purchase_id: string;
  item_name: string;
  unit: string;
  quantity: number;
  rate: number;
  position: number;
};
export type SupplierEntry = {
  id: string;
  kind: string;
  item_id: string | null;
  quantity: number;
  rate: number;
  total_amount: number | null;
  payment_amount: number;
  direction: string;
  entry_date: string;
  created_at: string;
  notes: string;
  is_opening: boolean | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (n: unknown) => Number(n ?? 0) || 0;

export function supplierStatement(
  purchases: ReadonlyArray<SupplierPurchase>,
  payments: ReadonlyArray<SupplierPayment>,
  lines: ReadonlyArray<SupplierPurchaseLine>,
  entries: ReadonlyArray<SupplierEntry>,
  itemName: (id: string | null) => string,
): StatementLine[] {
  const linesOf = new Map<string, SupplierPurchaseLine[]>();
  for (const l of lines) linesOf.set(l.purchase_id, [...(linesOf.get(l.purchase_id) ?? []), l]);
  const billDate = new Map(purchases.map((p) => [p.id, p.purchase_date]));
  type Row = {
    date: string;
    order: number;
    at: string;
    description: string;
    debit: number;
    credit: number;
  };
  const rows: Row[] = [];
  for (const p of purchases) {
    const items = [...(linesOf.get(p.id) ?? [])].sort((a, b) => a.position - b.position);
    const foreign = p.purchase_type === "import" ? `${p.currency} ` : "₹";
    const detail = items
      .map(
        (l) =>
          `${l.item_name} ${formatIndianNumber(num(l.quantity))} ${l.unit} @ ${foreign}${formatIndianNumber(num(l.rate))}`,
      )
      .join(", ");
    rows.push({
      date: p.purchase_date,
      order: 1,
      at: p.created_at,
      description: `${p.purchase_type === "import" ? "Import bill" : "Purchase bill"}${detail ? `: ${detail}` : ""}${p.notes ? ` (${p.notes})` : ""}`,
      debit: num(p.invoice_amount),
      credit: 0,
    });
  }
  for (const a of payments) {
    const on = billDate.get(a.purchase_id);
    rows.push({
      date: a.payment_date,
      order: 2,
      at: a.created_at,
      description: `Payment made${on ? ` against bill of ${on.split("-").reverse().join("-")}` : ""}${a.notes ? ` (${a.notes})` : ""}`,
      debit: 0,
      credit: num(a.amount),
    });
  }
  for (const e of entries) {
    const amount = num(e.payment_amount);
    const note = e.notes ? `: ${e.notes}` : "";
    let debit = 0;
    let credit = 0;
    let description = "";
    if (e.kind === "purchases") {
      debit = num(e.total_amount);
      description = `Purchase: ${itemName(e.item_id)} ${formatIndianNumber(num(e.quantity))} × ${formatRupees(num(e.rate))}`;
    } else if (e.kind === "returns") {
      credit = num(e.total_amount);
      description = `Goods returned: ${itemName(e.item_id)} ${formatIndianNumber(num(e.quantity))} × ${formatRupees(num(e.rate))}`;
    } else if (e.kind === "payments") {
      if (e.direction === "out") {
        credit = amount;
        description = `Payment made${note}`;
      } else {
        debit = amount;
        description = `Refund received from supplier${note}`;
      }
    } else if (e.kind === "balance_adjustments") {
      if (e.direction === "in") debit = amount;
      else credit = amount;
      description = e.is_opening ? "Opening balance" : `Balance adjustment${note}`;
    } else continue;
    rows.push({
      date: e.entry_date,
      order: e.is_opening ? 0 : 3,
      at: e.created_at,
      description,
      debit: r2(debit),
      credit: r2(credit),
    });
  }
  rows.sort(
    (a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.at.localeCompare(b.at),
  );
  let balance = 0;
  return rows.map((r) => {
    balance = r2(balance + r.debit - r.credit);
    return { date: r.date, description: r.description, debit: r.debit, credit: r.credit, balance };
  });
}

const chunks = <T>(list: ReadonlyArray<T>, size: number) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, i * size + size),
  );

async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const r = await page(from, from + 999);
    if (r.error) throw r.error;
    out.push(...(r.data ?? []));
    if ((r.data?.length ?? 0) < 1000) return out;
  }
}

/** Everything on one supplier's account (readable by owner and staff of the business). */
export async function loadSupplierLedger(supplierId: string) {
  const [purchases, entries] = await Promise.all([
    allRows<SupplierPurchase>((from, to) =>
      supabase
        .from("purchases")
        .select("id,purchase_date,invoice_amount,purchase_type,currency,notes,created_at")
        .eq("supplier_id", supplierId)
        .is("deleted_at", null)
        .order("id")
        .range(from, to),
    ),
    allRows<SupplierEntry>((from, to) =>
      supabase
        .from("trading_entries")
        .select(
          "id,kind,item_id,quantity,rate,total_amount,payment_amount,direction,entry_date,created_at,notes,is_opening",
        )
        .eq("supplier_id", supplierId)
        .is("deleted_at", null)
        .order("id")
        .range(from, to),
    ),
  ]);
  const ids = purchases.map((p) => p.id);
  const payments: SupplierPayment[] = [];
  const lines: SupplierPurchaseLine[] = [];
  for (const part of chunks(ids, 100)) {
    const [pay, line] = await Promise.all([
      allRows<SupplierPayment>((from, to) =>
        supabase
          .from("purchase_payments")
          .select("id,purchase_id,amount,payment_date,notes,created_at")
          .in("purchase_id", part)
          .is("deleted_at", null)
          .order("id")
          .range(from, to),
      ),
      allRows<SupplierPurchaseLine>((from, to) =>
        supabase
          .from("purchase_lines")
          .select("purchase_id,item_name,unit,quantity,rate,position")
          .in("purchase_id", part)
          .is("deleted_at", null)
          .order("id")
          .range(from, to),
      ),
    ]);
    payments.push(...pay);
    lines.push(...line);
  }
  const itemIds = [
    ...new Set(entries.map((e) => e.item_id).filter((x): x is string => Boolean(x))),
  ];
  const names = new Map<string, string>();
  for (const part of chunks(itemIds, 100)) {
    const r = await supabase.from("items").select("id,name").in("id", part);
    if (r.error) throw r.error;
    for (const i of r.data) names.set(i.id, i.name);
  }
  return supplierStatement(purchases, payments, lines, entries, (id) =>
    id ? (names.get(id) ?? "Item") : "Item",
  );
}

export function supplierPeriodMessage(
  supplier: string,
  company: string,
  fromLabel: string,
  toLabel: string,
  p: { opening: number; billed: number; received: number; closing: number },
) {
  const from = company ? ` from ${company}` : "";
  return [
    `Namaste ${supplier}, our account with you${from}, ${fromLabel} to ${toLabel}:`,
    `Opening balance: ${formatRupees(p.opening)}`,
    `Your bills: ${formatRupees(p.billed)}`,
    `Paid and returned: ${formatRupees(p.received)}`,
    `Balance payable on ${toLabel}: ${formatRupees(p.closing)}`,
    "Please confirm this matches your books. Thank you.",
  ].join("\n");
}
