import { supabase } from "@/integrations/supabase/client";
import { formatIndianNumber } from "@/lib/stockbook";
import { colourText } from "@/lib/stockbook-colours";
import { periodOf } from "@/lib/stockbook-analytics";
import { NO_LR } from "@/lib/stockbook-entry-bills";
import { invoiceModel } from "@/lib/stockbook-invoice";

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
/** Invoices always show paise: ₹34.20, and a minus sign before the rupee: −₹0.40. */
const money = (n: number) =>
  `${n < 0 ? "−" : ""}₹${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Owner only: opens a printable tax invoice (or plain bill) for every line of a sales bill.
 * The window is opened straight away so the browser does not block it, then filled in.
 */
type InvoiceLine = {
  kind: string;
  quantity: number;
  rate: number;
  total_amount: number | null;
  payment_amount: number;
  gst_rate: number;
  gst_amount: number;
  charge_type: string | null;
  entry_date: string;
  bill_no: string | null;
  transport_name: string;
  bilty_no: string;
  item_name: string | null;
  item_unit: string | null;
  hsn_code: string | null;
  colours?: unknown;
};
type InvoiceParty = {
  name?: string;
  phone?: string;
  gstin?: string | null;
  state_id?: string | null;
  state_name?: string | null;
  city_name?: string | null;
  company_name?: string;
  address?: string;
  email?: string;
};
type InvoiceData = { lines: InvoiceLine[]; customer: InvoiceParty; company: InvoiceParty };

export async function printInvoice(entry: {
  id: string;
  bill_no: string | null;
  customer_id: string | null;
}) {
  const w = window.open("", "_blank");
  if (!w) throw new Error("Allow pop-ups to print the invoice.");
  w.document.write("<p style='font-family:system-ui;padding:24px'>Preparing invoice…</p>");
  try {
    // One database call returns the bill's lines, the customer and your company details. It works
    // for staff too, without giving them access to the customer or item lists.
    const r = await supabase.rpc("stockbook_invoice_data", { p_entry: entry.id });
    if (r.error) throw r.error;
    const data = r.data as unknown as InvoiceData;
    if (!data.lines.length) throw new Error("This bill has no sale lines.");
    const lines = { data: data.lines };
    const customer = { data: data.customer };
    const company = { data: data.company };
    const stateName = (id: string | null | undefined) =>
      id && id === data.customer.state_id
        ? (data.customer.state_name ?? "")
        : id && id === data.company.state_id
          ? (data.company.state_name ?? "")
          : "";
    const cityName = data.customer.city_name ?? "";

    const model = invoiceModel(
      // Goods first, then hamali / freight on the same bill.
      [
        ...lines.data.filter((l) => l.kind === "sales"),
        ...lines.data.filter((l) => l.kind !== "sales"),
      ].map((l) => {
        if (l.kind === "sale_charges")
          return {
            item:
              l.charge_type === "freight"
                ? "Freight"
                : l.charge_type === "hamali"
                  ? "Hamali (loading charges)"
                  : "Other charges",
            hsn: "",
            unit: "",
            quantity: 1,
            rate: Number(l.payment_amount),
            taxable: Number(l.payment_amount),
            gstRate: Number(l.gst_rate),
            gstAmount: Number(l.gst_amount),
          };
        const it = {
          name: l.item_name ?? "Item",
          unit: l.item_unit ?? "",
          hsn_code: l.hsn_code ?? "",
        };
        return {
          item: it?.name ?? "Item",
          detail: colourText(l.colours),
          hsn: it?.hsn_code ?? "",
          unit: it?.unit ?? "",
          quantity: Number(l.quantity),
          rate: Number(l.rate),
          taxable: Number(l.total_amount ?? 0),
          gstRate: Number(l.gst_rate),
          gstAmount: Number(l.gst_amount),
        };
      }),
      {
        companyStateId: company.data?.state_id ?? null,
        customerStateId: customer.data?.state_id ?? null,
      },
    );
    const c = company.data;
    const first = lines.data.find((l) => l.kind === "sales") ?? lines.data[0]!;
    const transport = lines.data.find(
      (l) => l.transport_name || (l.bilty_no && l.bilty_no !== NO_LR),
    );
    const date = periodOf(first.entry_date, "day").label;
    const taxHead = model.withGst
      ? model.interstate
        ? "<th class=n>GST %</th><th class=n>IGST</th>"
        : "<th class=n>GST %</th><th class=n>CGST</th><th class=n>SGST</th>"
      : "";
    const body = model.rows
      .map(
        (
          r,
          n,
        ) => `<tr><td>${n + 1}</td><td>${esc(r.item)}${r.detail ? `<div class=muted>${esc(r.detail)}</div>` : ""}</td>${model.withGst ? `<td>${esc(r.hsn)}</td>` : ""}
<td class=n>${formatIndianNumber(r.quantity)} ${esc(r.unit)}</td><td class=n>${money(r.rate)}</td><td class=n>${money(r.taxable)}</td>
${model.withGst ? `<td class=n>${formatIndianNumber(r.gstRate)}%</td>${model.interstate ? `<td class=n>${money(r.igst)}</td>` : `<td class=n>${money(r.cgst)}</td><td class=n>${money(r.sgst)}</td>`}` : ""}
<td class=n>${money(r.total)}</td></tr>`,
      )
      .join("");
    const span = model.withGst ? (model.interstate ? 8 : 9) : 5;
    const totals = [
      model.withGst ? ["Taxable value", money(model.taxable)] : null,
      model.withGst && !model.interstate ? ["CGST", money(model.cgst)] : null,
      model.withGst && !model.interstate ? ["SGST", money(model.sgst)] : null,
      model.withGst && model.interstate ? ["IGST", money(model.igst)] : null,
      model.roundOff ? ["Round off", money(model.roundOff)] : null,
      ["Amount payable", money(model.payable)],
    ]
      .filter((x): x is string[] => x !== null)
      .map(([k, v]) => `<tr><td colspan=${span}>${k}</td><td class=n>${v}</td></tr>`)
      .join("");
    const rates = model.withGst
      ? `<table class=small><thead><tr><th>GST rate</th><th class=n>Taxable value</th><th class=n>Tax</th></tr></thead><tbody>${model.byRate
          .map(
            (b) =>
              `<tr><td>${formatIndianNumber(b.rate)}%</td><td class=n>${money(b.taxable)}</td><td class=n>${money(b.tax)}</td></tr>`,
          )
          .join("")}</tbody></table>`
      : "";
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(model.title)} ${esc(first.bill_no ?? "")}</title>
<style>body{font-family:system-ui,sans-serif;margin:28px;color:#111;font-size:12px}h1{font-size:18px;margin:0}.muted{color:#555}
.top{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #111;padding-bottom:10px;margin-bottom:12px}
.parties{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:12px}.box{border:1px solid #ccc;padding:8px;border-radius:6px}
table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #ddd;padding:5px;text-align:left;vertical-align:top}.n{text-align:right;font-variant-numeric:tabular-nums}
tfoot td{font-weight:600}tfoot tr:last-child td{border-top:2px solid #111;font-size:14px}.small{width:auto;margin-top:12px}.words{margin-top:10px}
.sign{margin-top:48px;text-align:right}@media print{body{margin:12mm}}</style></head><body>
<div class=top><div><h1>${esc(c?.company_name || "Your company")}</h1><div class=muted>${esc(c?.address ?? "")}</div>
<div class=muted>${esc([c?.phone, c?.email].filter(Boolean).join(" · "))}</div>
${c?.gstin ? `<div><b>GSTIN:</b> ${esc(c.gstin)}</div>` : ""}${stateName(c?.state_id) ? `<div class=muted>State: ${esc(stateName(c?.state_id))}</div>` : ""}</div>
<div style="text-align:right"><h1>${esc(model.title)}</h1><div><b>No.</b> ${esc(first.bill_no ?? "—")}</div><div><b>Date</b> ${esc(date)}</div></div></div>
<div class=parties><div class=box><div class=muted>Bill to</div><b>${esc(customer.data?.name ?? "")}</b>
<div>${esc([cityName, stateName(customer.data?.state_id)].filter(Boolean).join(", "))}</div>
${customer.data?.gstin ? `<div>GSTIN: ${esc(customer.data.gstin)}</div>` : ""}${customer.data?.phone ? `<div>${esc(customer.data.phone)}</div>` : ""}</div>
<div class=box><div class=muted>Place of supply</div><b>${esc(stateName(customer.data?.state_id) || "—")}</b>
${model.withGst ? `<div class=muted>${model.interstate ? "Inter-state supply (IGST)" : "Within state (CGST + SGST)"}</div>` : ""}
${transport ? `<div style="margin-top:6px">Transport: <b>${esc(transport.transport_name || "—")}</b>${transport.bilty_no && transport.bilty_no !== NO_LR ? ` · Bilty ${esc(transport.bilty_no)}` : ""}</div>` : ""}</div></div>
<table><thead><tr><th>#</th><th>Item</th>${model.withGst ? "<th>HSN</th>" : ""}<th class=n>Qty</th><th class=n>Rate</th><th class=n>Value</th>${taxHead}<th class=n>Total</th></tr></thead>
<tbody>${body}</tbody><tfoot>${totals}</tfoot></table>${rates}
<div class=words><b>In words:</b> ${esc(model.words)}</div>
<div class=sign>For ${esc(c?.company_name || "")}<br><br><br>Authorised signatory</div>
<script>window.onload=()=>window.print()</script></body></html>`;
    w.document.open();
    w.document.write(html);
    w.document.close();
  } catch (e) {
    w.close();
    throw e;
  }
}
