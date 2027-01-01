import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { formatRupees } from "@/lib/stockbook";
import { financialYear, istDate, periodOf } from "@/lib/stockbook-analytics";
import { statementForPeriod, whatsappLink, whatsappNumber } from "@/lib/stockbook-statement";
import { printStatement, supplierStatementLabels } from "@/lib/stockbook-statement-print";
import { loadSupplierLedger, supplierPeriodMessage } from "@/lib/stockbook-supplier-ledger";

const today = () => istDate(new Date().toISOString());
const niceDate = (d: string) => periodOf(d, "day").label;
const owe = (n: number) =>
  n < 0
    ? `${formatRupees(-n)} advance paid`
    : n === 0
      ? "Nothing due"
      : `${formatRupees(n)} you owe`;

export function SupplierLedgerSheet({
  supplier,
  onClose,
}: {
  supplier: { id: string; name: string } | null;
  onClose: () => void;
}) {
  return (
    <Sheet open={Boolean(supplier)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>{supplier?.name ?? "Supplier"} · Account</SheetTitle>
        </SheetHeader>
        {supplier && <SupplierLedger key={supplier.id} supplier={supplier} />}
      </SheetContent>
    </Sheet>
  );
}

function SupplierLedger({ supplier }: { supplier: { id: string; name: string } }) {
  const ledger = useQuery({
    queryKey: ["stockbook", "supplier-ledger", supplier.id],
    queryFn: () => loadSupplierLedger(supplier.id),
  });
  const details = useQuery({
    queryKey: ["stockbook", "supplier-phone", supplier.id],
    queryFn: async () => {
      const [s, c] = await Promise.all([
        supabase.from("suppliers").select("phone").eq("id", supplier.id).maybeSingle(),
        supabase.from("company_settings").select("company_name").maybeSingle(),
      ]);
      return { phone: s.data?.phone ?? "", company: c.data?.company_name ?? "" };
    },
  });
  const [from, setFrom] = useState(`${financialYear(today()).start}-04-01`);
  const [to, setTo] = useState(today());

  if (ledger.isLoading) return <p className="py-6 text-sm">Loading the account…</p>;
  if (ledger.isError || !ledger.data)
    return (
      <p role="alert" className="py-6 text-sm">
        This account could not load. Please try again.
      </p>
    );
  const lines = ledger.data;
  const balance = lines.at(-1)?.balance ?? 0;
  const period = statementForPeriod(lines, from, to);
  const phone = details.data?.phone ?? "";
  const company = details.data?.company ?? "";
  const canWhatsapp = Boolean(whatsappNumber(phone));
  const message = supplierPeriodMessage(
    supplier.name,
    company,
    niceDate(from),
    niceDate(to),
    period,
  );

  return (
    <div className="mt-4 space-y-5">
      <section className="rounded-xl bg-secondary p-4">
        <p className="text-xs text-muted-foreground">Balance today</p>
        <p className="font-display text-2xl font-bold">{owe(balance)}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Same as Supplier dues: purchase bills, opening balance and adjustments, less payments and
          goods returned. Freight and customs paid to others are not included.
        </p>
      </section>

      <section className="space-y-3 rounded-xl border p-4">
        <h3 className="font-semibold">Account for a period</h3>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="supplier-from" className="text-xs">
              From
            </Label>
            <Input
              id="supplier-from"
              type="date"
              value={from}
              max={to}
              onChange={(e) => setFrom(e.target.value)}
              className="w-40"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="supplier-to" className="text-xs">
              To
            </Label>
            <Input
              id="supplier-to"
              type="date"
              value={to}
              min={from}
              max={today()}
              onChange={(e) => setTo(e.target.value)}
              className="w-40"
            />
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-muted-foreground">Opening balance</dt>
            <dd className="font-medium tabular-nums">{formatRupees(period.opening)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Bills</dt>
            <dd className="font-medium tabular-nums">{formatRupees(period.billed)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Paid / returned</dt>
            <dd className="font-medium tabular-nums">{formatRupees(period.received)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Closing balance</dt>
            <dd className="font-semibold tabular-nums">{formatRupees(period.closing)}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() =>
              printStatement({
                party: { name: supplier.name, phone },
                company: { name: company },
                period,
                fromLabel: niceDate(from),
                toLabel: niceDate(to),
                labels: supplierStatementLabels,
              })
            }
          >
            <Printer className="size-3" /> Statement PDF
          </Button>
          {canWhatsapp ? (
            <Button asChild size="sm" variant="outline">
              <a href={whatsappLink(phone, message)} target="_blank" rel="noreferrer">
                <MessageCircle className="size-3" /> WhatsApp summary
              </a>
            </Button>
          ) : (
            <Button size="sm" variant="outline" disabled>
              <MessageCircle className="size-3" /> WhatsApp summary
            </Button>
          )}
        </div>
        {!canWhatsapp && (
          <p className="text-xs text-muted-foreground">
            Add a 10-digit mobile number to this supplier to use WhatsApp.
          </p>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold">
          Ledger{" "}
          <span className="text-xs font-normal text-muted-foreground">
            ({period.lines.length} entr{period.lines.length === 1 ? "y" : "ies"} in this period)
          </span>
        </h3>
        <div className="overflow-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-2 font-semibold">Date</th>
                <th className="p-2 font-semibold">Details</th>
                <th className="p-2 text-right font-semibold">Bills</th>
                <th className="p-2 text-right font-semibold">Paid</th>
                <th className="p-2 text-right font-semibold">You owe</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t italic text-muted-foreground">
                <td className="p-2 whitespace-nowrap">{niceDate(from)}</td>
                <td className="p-2">Opening balance (brought forward)</td>
                <td />
                <td />
                <td className="p-2 text-right tabular-nums">{formatRupees(period.opening)}</td>
              </tr>
              {period.lines.map((l, n) => (
                <tr key={n} className="border-t align-top">
                  <td className="p-2 whitespace-nowrap">{niceDate(l.date)}</td>
                  <td className="p-2">{l.description}</td>
                  <td className="p-2 text-right tabular-nums">
                    {l.debit ? formatRupees(l.debit) : ""}
                  </td>
                  <td className="p-2 text-right tabular-nums">
                    {l.credit ? formatRupees(l.credit) : ""}
                  </td>
                  <td className="p-2 text-right font-medium tabular-nums">
                    {formatRupees(l.balance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
