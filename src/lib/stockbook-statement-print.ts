import { toast } from "sonner";
import { formatRupees } from "@/lib/stockbook";
import { periodOf } from "@/lib/stockbook-analytics";
import type { statementForPeriod } from "@/lib/stockbook-statement";

export type StatementLabels = {
  forWhom: string;
  billed: string;
  received: string;
  debit: string;
  credit: string;
  closing: string;
};

export const customerStatementLabels: StatementLabels = {
  forWhom: "Statement for",
  billed: "Bills",
  received: "Payments, returns, discounts",
  debit: "Debit",
  credit: "Credit",
  closing: "Balance due on",
};

export const supplierStatementLabels: StatementLabels = {
  forWhom: "Our account with",
  billed: "Your bills",
  received: "Paid and returned",
  debit: "Bills",
  credit: "Paid",
  closing: "Balance payable on",
};

/** Opens a plain printable statement; the browser's print dialog can save it as PDF. */
export function printStatement(
  party: string,
  company: string,
  period: ReturnType<typeof statementForPeriod>,
  fromLabel: string,
  toLabel: string,
  labels: StatementLabels,
) {
  const esc = (x: string) =>
    x.replace(
      /[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c,
    );
  const money = (n: number) => (n ? formatRupees(n) : "");
  const day = (d: string) => periodOf(d, "day").label;
  const body = period.lines
    .map(
      (l) =>
        `<tr><td>${esc(day(l.date))}</td><td>${esc(l.description)}</td><td class=n>${money(l.debit)}</td><td class=n>${money(l.credit)}</td><td class=n>${formatRupees(l.balance)}</td></tr>`,
    )
    .join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Statement - ${esc(party)} - ${esc(fromLabel)} to ${esc(toLabel)}</title>
<style>body{font-family:system-ui,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0}p{margin:4px 0 16px;color:#555}
table{width:100%;border-collapse:collapse;font-size:12px}th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left}.n{text-align:right;font-variant-numeric:tabular-nums}
.open td{font-style:italic;color:#444}tfoot td{font-weight:700;border-top:2px solid #111}
.sum{display:flex;gap:24px;margin:0 0 14px;font-size:12px}.sum b{display:block;font-size:14px}</style></head><body>
<h1>${esc(company || "Statement of account")}</h1>
<p>${esc(labels.forWhom)} <b>${esc(party)}</b> · ${esc(fromLabel)} to ${esc(toLabel)}</p>
<div class=sum><div>Opening balance<b>${formatRupees(period.opening)}</b></div><div>${esc(labels.billed)}<b>${formatRupees(period.billed)}</b></div>
<div>${esc(labels.received)}<b>${formatRupees(period.received)}</b></div><div>Closing balance<b>${formatRupees(period.closing)}</b></div></div>
<table><thead><tr><th>Date</th><th>Details</th><th class=n>${esc(labels.debit)}</th><th class=n>${esc(labels.credit)}</th><th class=n>Balance</th></tr></thead>
<tbody><tr class=open><td>${esc(fromLabel)}</td><td>Opening balance (brought forward)</td><td></td><td></td><td class=n>${formatRupees(period.opening)}</td></tr>${body}</tbody>
<tfoot><tr><td colspan=2>Totals for the period</td><td class=n>${formatRupees(period.billed)}</td><td class=n>${formatRupees(period.received)}</td><td></td></tr>
<tr><td colspan=4>${esc(labels.closing)} ${esc(toLabel)}</td><td class=n>${formatRupees(period.closing)}</td></tr></tfoot></table>
<script>window.onload=()=>window.print()</script></body></html>`;
  const w = window.open("", "_blank");
  if (!w) {
    toast.error("Allow pop-ups to print the statement.");
    return;
  }
  w.document.write(html);
  w.document.close();
}
