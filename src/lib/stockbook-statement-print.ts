import { toast } from "sonner";
import { periodOf } from "@/lib/stockbook-analytics";
import type { customerBills } from "@/lib/stockbook-ageing";
import {
  statementRupees as rupees,
  type StatementLine,
  type statementForPeriod,
} from "@/lib/stockbook-statement";

export type StatementLabels = {
  forWhom: string;
  billed: string;
  received: string;
  debit: string;
  credit: string;
  closing: string;
  advance: string;
};

export const customerStatementLabels: StatementLabels = {
  forWhom: "Customer",
  billed: "Bills",
  received: "Paid, returned, discount",
  debit: "Billed",
  credit: "Paid / less",
  closing: "Balance to pay",
  advance: "Advance with us",
};

export const supplierStatementLabels: StatementLabels = {
  forWhom: "Our account with",
  billed: "Your bills",
  received: "Paid and returned",
  debit: "Bills",
  credit: "Paid",
  closing: "Balance payable",
  advance: "Advance paid",
};

export type StatementParty = {
  name: string;
  city?: string;
  address?: string;
  phone?: string;
  email?: string;
  gstin?: string;
};

export type StatementDocument = {
  party: StatementParty;
  company: StatementParty;
  period: ReturnType<
    typeof statementForPeriod<
      StatementLine & { details?: ReadonlyArray<{ label: string; amount: number }> }
    >
  >;
  /** Bills not fully paid on the last day of the period. Leave out to hide the section. */
  openBills?: Pick<ReturnType<typeof customerBills>, "open" | "totalOpen" | "advance">;
  showDueDates?: boolean;
  fromLabel: string;
  toLabel: string;
  labels: StatementLabels;
};

const esc = (x: string) =>
  x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
/** A balance below zero is money paid in advance, so say that instead of showing a minus. */
const balanceOf = (n: number) => (n < 0 ? `${rupees(n)}<span class=adv>advance</span>` : rupees(n));
const day = (d: string) => periodOf(d, "day").label;

const css = `@page{size:A4;margin:12mm 12mm 16mm;@bottom-right{content:"Page " counter(page) " of " counter(pages);font:10px system-ui,sans-serif;color:#555}}
*{box-sizing:border-box}body{font-family:system-ui,"Noto Sans",sans-serif;margin:0 auto;padding:24px;max-width:800px;color:#111;font-size:13px;line-height:1.4;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font-size:22px;line-height:1.2;margin:0}h2{font-size:15px;margin:22px 0 6px}.muted{color:#555}
.top{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #111;padding-bottom:12px}.top>div:last-child{text-align:right;flex:none}.kind{font-size:15px;font-weight:700}
.head{display:flex;justify-content:space-between;align-items:stretch;gap:16px;margin:14px 0}.party{font-size:13px}.party b{display:block;font-size:17px}
.due{border:2px solid #111;border-radius:8px;padding:8px 16px;text-align:right;flex:none}.due b{display:block;font-size:26px;line-height:1.2}
.sum{display:grid;grid-template-columns:repeat(4,1fr);background:#f3f3f3;border-radius:8px}.sum div{padding:8px 12px;color:#555;font-size:12px}.sum b{display:block;font-size:15px;color:#111}
table{width:100%;border-collapse:collapse}thead{display:table-header-group}tfoot{display:table-row-group}tr{break-inside:avoid}
th{background:#f3f3f3;font-size:12px;text-align:left;padding:7px 8px}td{border-bottom:1px solid #ddd;padding:7px 8px;vertical-align:top}
.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.d{white-space:nowrap}.w{width:100%}
.item{display:flex;justify-content:space-between;gap:12px;color:#444;font-size:12px}.item span:last-child{white-space:nowrap;font-variant-numeric:tabular-nums}
.adv{display:block;font-size:11px;font-weight:400;color:#555}.open td{color:#555}tfoot td{font-weight:700;border-top:2px solid #111;border-bottom:0}
h2,.keep{break-after:avoid}.foot{margin-top:20px;color:#555;font-size:12px}
.bar{text-align:right;margin-bottom:16px}.bar button{font:600 15px system-ui,sans-serif;padding:10px 18px;border:0;border-radius:8px;background:#111;color:#fff}
@media print{body{padding:0;max-width:none}.bar{display:none}}`;

/** The printable statement as a web page. Kept apart from printing so it can be tested. */
export function statementHtml(doc: StatementDocument) {
  const { party, company, period, openBills, labels, fromLabel, toLabel } = doc;
  const small = (parts: ReadonlyArray<string | undefined>) => {
    const text = parts.filter(Boolean).join(" · ");
    return text ? `<div class=muted>${esc(text)}</div>` : "";
  };
  const rows = period.lines
    .map((l) => {
      const details = l.details ?? [];
      const inside = details
        .map(
          (x) =>
            `<div class=item><span>${esc(x.label)}</span>${details.length > 1 ? `<span>${x.amount < 0 ? "−" : ""}${rupees(x.amount)}</span>` : ""}</div>`,
        )
        .join("");
      const title = details.length ? `<b>${esc(l.description)}</b>` : esc(l.description);
      return `<tr><td class=d>${esc(day(l.date))}</td><td class=w>${title}${inside}</td><td class=n>${l.debit ? rupees(l.debit) : ""}</td><td class=n>${l.credit ? rupees(l.credit) : ""}</td><td class=n>${balanceOf(l.balance)}</td></tr>`;
    })
    .join("");
  const broughtForward = period.opening
    ? `<tr class=open><td class=d>${esc(fromLabel)}</td><td>Balance brought forward</td><td></td><td></td><td class=n>${balanceOf(period.opening)}</td></tr>`
    : "";
  const none =
    rows || broughtForward
      ? ""
      : `<tr><td colspan=5 class=muted>No entries in this period.</td></tr>`;

  // Only shown when it adds up to the closing balance, so a customer never sees two different totals.
  const agrees =
    openBills &&
    openBills.open.length > 0 &&
    Math.abs(openBills.totalOpen - openBills.advance - period.closing) < 0.05;
  const pending = agrees
    ? `<h2>Bills still to be paid</h2><table><thead><tr><th>Date</th><th>Bill</th>${doc.showDueDates ? "<th>Pay by</th>" : ""}<th class=n>Bill amount</th><th class=n>Already paid</th><th class=n>To pay</th></tr></thead><tbody>${openBills.open
        .map(
          (b) =>
            `<tr><td class=d>${esc(day(b.date))}</td><td class=w>${esc(b.bill === "No bill no." ? "Sale" : b.bill)}</td>${doc.showDueDates ? `<td class=d>${esc(day(b.due))}</td>` : ""}<td class=n>${rupees(b.amount)}</td><td class=n>${b.amount - b.open > 0.004 ? rupees(Math.round((b.amount - b.open) * 100) / 100) : ""}</td><td class=n>${rupees(b.open)}</td></tr>`,
        )
        .join(
          "",
        )}</tbody><tfoot><tr><td colspan=${doc.showDueDates ? 5 : 4}>Total to pay</td><td class=n>${rupees(openBills.totalOpen)}</td></tr></tfoot></table>
<div class=muted style="font-size:12px;margin-top:4px">Payments are counted against the oldest bill first, unless given for a particular bill.</div>`
    : "";

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=800"><title>Statement - ${esc(party.name)} - ${esc(fromLabel)} to ${esc(toLabel)}</title>
<style>${css}</style></head><body>
<div class=bar><button type=button onclick="window.print()">Save as PDF / Print</button></div>
<div class=top><div><h1>${esc(company.name || "Statement of account")}</h1>${small([company.address])}${small([company.phone, company.email])}${small([company.gstin ? `GSTIN: ${company.gstin}` : ""])}</div>
<div>${company.name ? "<div class=kind>Statement of account</div>" : ""}<div>${esc(fromLabel)} to ${esc(toLabel)}</div></div></div>
<div class=head><div class=party><span class=muted>${esc(labels.forWhom)}</span><b>${esc(party.name)}</b>${small([party.city, party.phone])}</div>
<div class=due>${esc(period.closing < 0 ? labels.advance : labels.closing)}<b>${rupees(period.closing)}</b><span class=muted>as on ${esc(toLabel)}</span></div></div>
<div class=sum><div>Opening balance<b>${balanceOf(period.opening)}</b></div><div>+ ${esc(labels.billed)}<b>${rupees(period.billed)}</b></div><div>− ${esc(labels.received)}<b>${rupees(period.received)}</b></div><div>= Closing balance<b>${balanceOf(period.closing)}</b></div></div>
${pending}
<h2>All entries</h2>
<table><thead><tr><th>Date</th><th>Details</th><th class=n>${esc(labels.debit)}</th><th class=n>${esc(labels.credit)}</th><th class=n>Balance</th></tr></thead>
<tbody>${broughtForward}${rows}${none}</tbody>
<tfoot><tr><td colspan=2>Total for the period</td><td class=n>${rupees(period.billed)}</td><td class=n>${rupees(period.received)}</td><td class=n>${balanceOf(period.closing)}</td></tr></tfoot></table>
<div class=foot>Please tell us if anything here does not match your books. Thank you.</div>
<script>window.onload=()=>window.print()</script></body></html>`;
}

/** Opens the printable statement; the browser's print dialog can save it as PDF. */
export function printStatement(doc: StatementDocument) {
  const w = window.open("", "_blank");
  if (!w) {
    toast.error("Allow pop-ups to print the statement.");
    return;
  }
  w.document.write(statementHtml(doc));
  w.document.close();
}
