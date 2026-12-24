import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, PhoneCall, Printer, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchInput } from "@/components/search-input";
import { ageingBuckets, customerBills } from "@/lib/stockbook-ageing";
import {
  buyersOf,
  newStockMessage,
  whatToOffer,
  winBack,
  type OfferRow,
} from "@/lib/stockbook-insights";
import { ownerDataQuery } from "@/lib/stockbook-owner-data";
import { supabase } from "@/integrations/supabase/client";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { formatIndianNumber, formatRupees } from "@/lib/stockbook";
import { financialYear, istDate, periodOf } from "@/lib/stockbook-analytics";
import { loadPreferences, updatePreferences } from "@/lib/stockbook-preferences";
import {
  asSalesAssistSettings,
  customerActivity,
  itemBuyers,
  MAX_NOTES_PER_CUSTOMER,
  reorderStatus,
  type SalesAssistSettings,
} from "@/lib/stockbook-sales-assist";
import {
  balanceMessage,
  periodMessage,
  statementForPeriod,
  customerStatement,
  whatsappLink,
  whatsappNumber,
} from "@/lib/stockbook-statement";

const today = () => istDate(new Date().toISOString());
/** Money owed, or "Advance" when the customer has paid more than billed. */
const balanceText = (n: number) => (n < 0 ? `Advance ${formatRupees(-n)}` : formatRupees(n));
const niceDate = (d: string | null) => (d ? periodOf(d, "day").label : "Never");

export function SalesAssistPage() {
  const { user } = useStockbookAuth();
  const qc = useQueryClient();
  const owner = useQuery(ownerDataQuery());
  const prefs = useQuery({
    queryKey: ["stockbook", "preferences", user?.id],
    enabled: Boolean(user),
    queryFn: () => loadPreferences(user?.id ?? ""),
  });
  const company = useQuery({
    queryKey: ["stockbook", "company-name"],
    queryFn: async () => {
      const r = await supabase.from("company_settings").select("company_name").maybeSingle();
      if (r.error) throw r.error;
      return r.data?.company_name ?? "";
    },
  });
  const settings = asSalesAssistSettings(prefs.data?.["sales_assist"]);
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [itemId, setItemId] = useState("");

  const saveSettings = useMutation({
    mutationFn: async (change: (s: SalesAssistSettings) => SalesAssistSettings) => {
      if (!user) return;
      await updatePreferences(user.id, (current) => ({
        ...current,
        sales_assist: change(asSalesAssistSettings(current["sales_assist"])),
      }));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["stockbook", "preferences", user?.id] }),
    onError: () => toast.error("That setting could not be saved. Please try again."),
  });

  const data = owner.data;
  const now = today();
  const rows = useMemo(() => {
    if (!data) return [];
    const activity = customerActivity(data.entries);
    return [...data.customers.values()]
      .map((c) => {
        const a = activity.get(c.id);
        const status = reorderStatus(a, settings.customers[c.id], settings.default_days, now);
        return {
          customer: c,
          city: data.cities.get(c.city_id) ?? "",
          activity: a,
          status,
          ageing: customerBills(data.entries, c.id, c.credit_days, now),
        };
      })
      .sort((x, y) => x.customer.name.localeCompare(y.customer.name));
  }, [data, settings, now]);

  if (owner.isLoading || prefs.isLoading)
    return <p className="text-sm text-muted-foreground">Loading customers…</p>;
  if (owner.isError || !data)
    return <p role="alert">Sales Assist could not load. Please refresh.</p>;

  // One search (name or city) and one city filter, used on every tab.
  const q = search.trim().toLowerCase();
  const cities = [...new Set(rows.map((r) => r.city).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
  const matches = rows.filter(
    (r) =>
      (!q || r.customer.name.toLowerCase().includes(q) || r.city.toLowerCase().includes(q)) &&
      (city === "all" || r.city === city),
  );
  const toCall = matches
    .filter((r) => r.status.overdue)
    .sort(
      (a, b) => (b.status.since ?? 0) - b.status.limit - ((a.status.since ?? 0) - a.status.limit),
    );
  const dues = matches
    .filter((r) => r.ageing.overdue > 0)
    .sort((a, b) => b.ageing.overdue - a.ageing.overdue);
  const winBackRows = winBack(data.entries, now).filter((w) =>
    matches.some((m) => m.customer.id === w.customer_id),
  );
  const dueTotals = Object.fromEntries(
    ageingBuckets.map((b) => [b.key, dues.reduce((sum, r) => sum + r.ageing.buckets[b.key], 0)]),
  );
  const items = [...data.items.values()].sort((a, b) => a.name.localeCompare(b.name));
  const buyers = itemId ? itemBuyers(data.entries, itemId) : [];
  const chosen = selected ? rows.find((r) => r.customer.id === selected) : undefined;

  const Card = ({ r }: { r: (typeof rows)[number] }) => (
    <button
      type="button"
      onClick={() => setSelected(r.customer.id)}
      className={`w-full rounded-xl border-2 bg-card p-4 text-left transition-colors hover:bg-accent ${r.status.overdue ? "border-red-500" : "border-border"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{r.customer.name}</p>
          <p className="text-xs text-muted-foreground">{r.city || "No city"}</p>
        </div>
        {r.status.overdue && (
          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800 dark:bg-red-950 dark:text-red-200">
            {r.status.since} days, no order
          </span>
        )}
        {r.status.paused && <span className="text-[11px] text-muted-foreground">Paused</span>}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <div>
          <dt className="text-muted-foreground">Last order</dt>
          <dd className="font-medium">{niceDate(r.activity?.lastOrder ?? null)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Usually orders every</dt>
          <dd className="font-medium">
            {r.activity?.averageGap != null ? `${Math.round(r.activity.averageGap)} days` : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Balance</dt>
          <dd className="font-medium">{balanceText(r.activity?.outstanding ?? 0)}</dd>
        </div>
      </dl>
    </button>
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-primary">Owner only</p>
          <h1 className="font-display text-3xl font-bold">Sales Assist</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {toCall.length} customer(s) to call · {dues.length} customer(s) with overdue bills
          </p>
        </div>
        <DefaultDays
          value={settings.default_days}
          onSave={(days) => saveSettings.mutate((s) => ({ ...s, default_days: days }))}
        />
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          aria-label="Search customers by name or city"
          placeholder="Search by customer name or city…"
          value={search}
          onCommit={setSearch}
          className="max-w-sm"
        />
        <Select value={city} onValueChange={setCity}>
          <SelectTrigger aria-label="Filter by city" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All cities</SelectItem>
            {cities.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(q || city !== "all") && (
          <span className="text-xs text-muted-foreground">
            {matches.length} of {rows.length} customers
          </span>
        )}
      </div>

      <Tabs defaultValue="call">
        <TabsList className="flex-wrap">
          <TabsTrigger value="call">To call today ({toCall.length})</TabsTrigger>
          <TabsTrigger value="payments">Overdue bills ({dues.length})</TabsTrigger>
          <TabsTrigger value="all">All customers ({matches.length})</TabsTrigger>
          <TabsTrigger value="item">Who bought this item</TabsTrigger>
          <TabsTrigger value="winback">Win back ({winBackRows.length})</TabsTrigger>
          <TabsTrigger value="newstock">New stock alert</TabsTrigger>
        </TabsList>

        <TabsContent value="call" className="mt-4">
          {toCall.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nobody is past their reorder limit. 🎉</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {toCall.map((r) => (
                <Card key={r.customer.id} r={r} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="payments" className="mt-4 space-y-3">
          <p className="text-xs text-muted-foreground">
            Payments, returns, discounts and write-offs pay the oldest bill first (or the bill they
            name). A bill is due on its date plus the customer&apos;s credit days. Click a customer
            to see their open bills.
          </p>
          {dues.length === 0 ? (
            <p className="text-sm text-muted-foreground">No overdue bills. 🎉</p>
          ) : (
            <div className="overflow-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="border-b p-2 font-semibold">Customer</th>
                    <th className="border-b p-2 text-right font-semibold">Overdue</th>
                    {ageingBuckets.slice(1).map((b) => (
                      <th key={b.key} className="border-b p-2 text-right font-semibold">
                        {b.label} late
                      </th>
                    ))}
                    <th className="border-b p-2 text-right font-semibold">Not yet due</th>
                  </tr>
                </thead>
                <tbody>
                  {dues.map((r) => (
                    <tr key={r.customer.id} className="border-b last:border-0">
                      <td className="p-2">
                        <button
                          type="button"
                          className="font-medium text-primary"
                          onClick={() => setSelected(r.customer.id)}
                        >
                          {r.customer.name}
                        </button>
                        <span className="block text-xs text-muted-foreground">
                          oldest {r.ageing.oldestOverdueDays} days late
                        </span>
                      </td>
                      <td className="p-2 text-right font-semibold tabular-nums">
                        {formatRupees(r.ageing.overdue)}
                      </td>
                      {ageingBuckets.slice(1).map((b) => (
                        <td
                          key={b.key}
                          className={`p-2 text-right tabular-nums ${b.key === "d60" && r.ageing.buckets.d60 > 0 ? "font-semibold text-red-700 dark:text-red-300" : ""}`}
                        >
                          {r.ageing.buckets[b.key] ? formatRupees(r.ageing.buckets[b.key]) : "—"}
                        </td>
                      ))}
                      <td className="p-2 text-right tabular-nums text-muted-foreground">
                        {r.ageing.buckets.notDue ? formatRupees(r.ageing.buckets.notDue) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="font-semibold">
                  <tr>
                    <td className="p-2">Total</td>
                    <td className="p-2 text-right tabular-nums">
                      {formatRupees(dues.reduce((s, r) => s + r.ageing.overdue, 0))}
                    </td>
                    {ageingBuckets.slice(1).map((b) => (
                      <td key={b.key} className="p-2 text-right tabular-nums">
                        {formatRupees(dueTotals[b.key] ?? 0)}
                      </td>
                    ))}
                    <td className="p-2 text-right tabular-nums">
                      {formatRupees(dueTotals["notDue"] ?? 0)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="all" className="mt-4 space-y-3">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {matches.map((r) => (
              <Card key={r.customer.id} r={r} />
            ))}
          </div>
        </TabsContent>

        <TabsContent value="winback" className="mt-4 space-y-3">
          <p className="text-xs text-muted-foreground">
            Customers who bought at least ₹5,000 in the 9 months before and have bought at least
            half less in the last 90 days. Call them before they move to another supplier.
          </p>
          {winBackRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No customers are buying much less. 🎉</p>
          ) : (
            <div className="overflow-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    {["Customer", "Usual per 90 days", "Last 90 days", "Drop", "Last order"].map(
                      (h, i) => (
                        <th
                          key={h}
                          className={`border-b p-2 font-semibold ${i ? "text-right" : ""}`}
                        >
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {winBackRows.map((w) => (
                    <tr key={w.customer_id} className="border-b last:border-0">
                      <td className="p-2">
                        <button
                          type="button"
                          className="font-medium text-primary"
                          onClick={() => setSelected(w.customer_id)}
                        >
                          {data.customers.get(w.customer_id)?.name ?? "Unknown"}
                        </button>
                      </td>
                      <td className="p-2 text-right tabular-nums">
                        {formatRupees(Math.round(w.before))}
                      </td>
                      <td className="p-2 text-right tabular-nums">
                        {formatRupees(Math.round(w.recent))}
                      </td>
                      <td className="p-2 text-right font-semibold tabular-nums text-red-700 dark:text-red-300">
                        −{formatIndianNumber(Math.round(w.dropPct))}%
                      </td>
                      <td className="p-2 text-right">{niceDate(w.lastOrder)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="newstock" className="mt-4 space-y-3">
          <NewStockAlert
            items={items}
            entries={data.entries}
            customers={data.customers}
            companyName={company.data ?? ""}
            visible={(id) => matches.some((m) => m.customer.id === id)}
          />
        </TabsContent>

        <TabsContent value="item" className="mt-4 space-y-3">
          <Select value={itemId} onValueChange={setItemId}>
            <SelectTrigger aria-label="Choose item" className="max-w-sm">
              <SelectValue placeholder="Choose an item" />
            </SelectTrigger>
            <SelectContent>
              {items.map((i) => (
                <SelectItem key={i.id} value={i.id}>
                  {i.name} ({i.unit})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {itemId && buyers.length === 0 && (
            <p className="text-sm text-muted-foreground">Nobody has bought this item yet.</p>
          )}
          {buyers.length > 0 && (
            <div className="overflow-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    {["Customer", "Last bought", "Last rate", "Last qty", "Total qty", "Times"].map(
                      (h, i) => (
                        <th
                          key={h}
                          className={`border-b p-2 font-semibold ${i ? "text-right" : ""}`}
                        >
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {buyers.map((b) => (
                    <tr key={b.customer_id} className="border-b last:border-0">
                      <td className="p-2">
                        <button
                          className="font-medium text-primary"
                          onClick={() => setSelected(b.customer_id)}
                        >
                          {data.customers.get(b.customer_id)?.name ?? "Unknown"}
                        </button>
                      </td>
                      <td className="p-2 text-right">{niceDate(b.lastDate)}</td>
                      <td className="p-2 text-right tabular-nums">{formatRupees(b.lastRate)}</td>
                      <td className="p-2 text-right tabular-nums">
                        {formatIndianNumber(b.lastQuantity)}
                      </td>
                      <td className="p-2 text-right tabular-nums">
                        {formatIndianNumber(b.totalQuantity)}
                      </td>
                      <td className="p-2 text-right tabular-nums">{b.times}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Sheet open={Boolean(chosen)} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {chosen && (
            <CustomerPanel
              key={chosen.customer.id}
              row={chosen}
              settings={settings}
              companyName={company.data ?? ""}
              statement={customerStatement(data.entries, chosen.customer.id, (id) =>
                id ? (data.items.get(id)?.name ?? "Item") : "Item",
              )}
              offers={whatToOffer(data.entries, chosen.customer.id, now)
                .slice(0, 12)
                .map((o) => ({
                  ...o,
                  name: data.items.get(o.item_id)?.name ?? "Item",
                  unit: data.items.get(o.item_id)?.unit ?? "",
                }))}
              saving={saveSettings.isPending}
              onSave={(change) => saveSettings.mutate(change)}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function DefaultDays({ value, onSave }: { value: number; onSave: (days: number) => void }) {
  const [days, setDays] = useState(String(value));
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const n = Math.round(Number(days));
        if (n > 0) onSave(n);
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="default-days" className="text-xs">
          Remind me when a customer hasn't ordered for (days)
        </Label>
        <Input
          id="default-days"
          type="number"
          min={1}
          value={days}
          onChange={(e) => setDays(e.target.value)}
          className="w-28"
        />
      </div>
      <Button type="submit" variant="outline" size="sm">
        Save
      </Button>
    </form>
  );
}

type Row = {
  customer: { id: string; name: string; phone: string; credit_days: number; credit_limit: number };
  city: string;
  activity: ReturnType<typeof customerActivity> extends Map<string, infer A>
    ? A | undefined
    : never;
  status: ReturnType<typeof reorderStatus>;
  ageing: ReturnType<typeof customerBills>;
};

function CustomerPanel({
  row,
  settings,
  companyName,
  statement,
  offers,
  saving,
  onSave,
}: {
  row: Row;
  settings: SalesAssistSettings;
  companyName: string;
  statement: ReturnType<typeof customerStatement>;
  offers: ReadonlyArray<OfferRow & { name: string; unit: string }>;
  saving: boolean;
  onSave: (change: (s: SalesAssistSettings) => SalesAssistSettings) => void;
}) {
  const id = row.customer.id;
  const alert = settings.customers[id] ?? {};
  const notes = settings.feedback[id] ?? [];
  const [days, setDays] = useState(alert.days ? String(alert.days) : "");
  const [note, setNote] = useState("");
  const [tag, setTag] = useState("");
  const [rating, setRating] = useState(0);
  const balance = statement.at(-1)?.balance ?? 0;
  // Statement period: this financial year so far, unless changed.
  const [from, setFrom] = useState(`${financialYear(today()).start}-04-01`);
  const [to, setTo] = useState(today());
  const period = statementForPeriod(statement, from, to);
  const periodText = periodMessage(
    row.customer.name,
    companyName,
    niceDate(from),
    niceDate(to),
    period,
  );
  const message = balanceMessage(
    row.customer.name,
    companyName,
    balance,
    periodOf(today(), "day").label,
  );
  const canWhatsapp = Boolean(whatsappNumber(row.customer.phone));
  const sales = statement.filter((l) => l.description.startsWith("Sale")).reverse();

  const setAlert = (next: { days?: number | undefined; paused?: boolean }) =>
    onSave((s) => ({ ...s, customers: { ...s.customers, [id]: { ...s.customers[id], ...next } } }));

  return (
    <div className="space-y-6 pb-8">
      <SheetHeader>
        <SheetTitle>{row.customer.name}</SheetTitle>
        <p className="text-sm text-muted-foreground">
          {row.city || "No city"} · Last order {niceDate(row.activity?.lastOrder ?? null)} ·{" "}
          {row.activity?.orderDays ?? 0} order day(s)
        </p>
      </SheetHeader>

      <section className="space-y-3 rounded-xl border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">Balance {balanceText(balance)}</p>
          <div className="flex gap-2">
            {row.customer.phone && (
              <Button asChild variant="outline" size="sm">
                <a href={`tel:${row.customer.phone}`}>
                  <PhoneCall className="size-3" /> Call
                </a>
              </Button>
            )}
            {canWhatsapp ? (
              <Button asChild size="sm">
                <a
                  href={whatsappLink(row.customer.phone, message)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle className="size-3" /> WhatsApp balance
                </a>
              </Button>
            ) : (
              <Button size="sm" disabled>
                <MessageCircle className="size-3" /> WhatsApp balance
              </Button>
            )}
          </div>
        </div>
        {!canWhatsapp && (
          <p className="text-xs text-muted-foreground">
            Add a 10-digit mobile number to this customer to use WhatsApp.
          </p>
        )}
      </section>

      <section className="space-y-3 rounded-xl border p-4">
        <h3 className="font-semibold">Statement for a period</h3>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="statement-from" className="text-xs">
              From
            </Label>
            <Input
              id="statement-from"
              type="date"
              value={from}
              max={to}
              onChange={(e) => setFrom(e.target.value)}
              className="w-40"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="statement-to" className="text-xs">
              To
            </Label>
            <Input
              id="statement-to"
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
            <dt className="text-xs text-muted-foreground">Paid / returned / discount</dt>
            <dd className="font-medium tabular-nums">{formatRupees(period.received)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Closing balance</dt>
            <dd className="font-semibold tabular-nums">{formatRupees(period.closing)}</dd>
          </div>
        </dl>
        <p className="text-xs text-muted-foreground">
          {period.lines.length} entr{period.lines.length === 1 ? "y" : "ies"} in this period: every
          item bought (quantity and rate), payment, return, discount, hamali and freight.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() =>
              printStatement(row.customer.name, companyName, period, niceDate(from), niceDate(to))
            }
          >
            <Printer className="size-3" /> Statement PDF
          </Button>
          {canWhatsapp ? (
            <Button asChild size="sm" variant="outline">
              <a
                href={whatsappLink(row.customer.phone, periodText)}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle className="size-3" /> WhatsApp summary
              </a>
            </Button>
          ) : (
            <Button size="sm" variant="outline" disabled>
              <MessageCircle className="size-3" /> WhatsApp summary
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          To send the full statement: tap Statement PDF, choose &quot;Save as PDF&quot;, then attach
          that file in WhatsApp after sending the summary.
        </p>
      </section>

      <section className="space-y-2 rounded-xl border p-4">
        <h3 className="font-semibold">
          Open bills{" "}
          <span className="text-xs font-normal text-muted-foreground">
            (credit {row.customer.credit_days} days
            {row.customer.credit_limit > 0 &&
              `, limit ${formatRupees(row.customer.credit_limit)}${balance > row.customer.credit_limit ? " — over the limit" : ""}`}
            )
          </span>
        </h3>
        {row.ageing.open.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Nothing pending.
            {row.ageing.advance > 0 && ` Advance received: ${formatRupees(row.ageing.advance)}.`}
          </p>
        ) : (
          <ul className="divide-y text-sm">
            {row.ageing.open.map((b) => (
              <li key={`${b.bill}-${b.date}`} className="flex justify-between gap-3 py-2">
                <span>
                  <span className="font-medium">{b.bill}</span>{" "}
                  <span className="text-muted-foreground">
                    · {niceDate(b.date)} · due {niceDate(b.due)}
                  </span>
                  {b.overdueDays > 0 && (
                    <span className="ml-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800 dark:bg-red-950 dark:text-red-200">
                      {b.overdueDays} days late
                    </span>
                  )}
                </span>
                <span className="text-right tabular-nums">
                  {formatRupees(b.open)}
                  {b.open !== b.amount && (
                    <span className="block text-[11px] text-muted-foreground">
                      of {formatRupees(b.amount)}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded-xl border p-4">
        <h3 className="font-semibold">Reorder reminder</h3>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="alert-days" className="text-xs">
              Days without order (blank = {settings.default_days})
            </Label>
            <Input
              id="alert-days"
              type="number"
              min={1}
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="w-28"
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={saving}
            onClick={() =>
              setAlert({ days: Number(days) > 0 ? Math.round(Number(days)) : undefined })
            }
          >
            Save
          </Button>
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={Boolean(alert.paused)}
              onCheckedChange={(paused) => setAlert({ paused })}
            />
            Paused
          </label>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border p-4">
        <h3 className="font-semibold">Feedback</h3>
        <Textarea
          placeholder="What did the customer say?"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Input
            placeholder="Tag (optional), e.g. price, quality"
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            className="max-w-52"
          />
          <div className="flex" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`${n} star`}
                onClick={() => setRating(n === rating ? 0 : n)}
              >
                <Star
                  className={`size-5 ${n <= rating ? "fill-amber-400 text-amber-500" : "text-muted-foreground"}`}
                />
              </button>
            ))}
          </div>
          <Button
            size="sm"
            disabled={saving || !note.trim()}
            onClick={() => {
              const entry = {
                date: today(),
                note: note.trim(),
                tag: tag.trim(),
                rating: rating || null,
              };
              onSave((s) => ({
                ...s,
                feedback: {
                  ...s.feedback,
                  [id]: [entry, ...(s.feedback[id] ?? [])].slice(0, MAX_NOTES_PER_CUSTOMER),
                },
              }));
              setNote("");
              setTag("");
              setRating(0);
            }}
          >
            Add note
          </Button>
        </div>
        {notes.length === 0 && <p className="text-xs text-muted-foreground">No notes yet.</p>}
        <ul className="space-y-2">
          {notes.map((n, i) => (
            <li key={i} className="rounded-lg bg-muted/50 p-2 text-sm">
              <p>{n.note}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {niceDate(n.date)}
                {n.tag && ` · ${n.tag}`}
                {n.rating && ` · ${"★".repeat(n.rating)}`}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2 rounded-xl border p-4">
        <h3 className="font-semibold">What to offer</h3>
        <p className="text-xs text-muted-foreground">
          Items this customer bought before. &quot;Due&quot; means it&apos;s longer than usual since
          they last ordered it.
        </p>
        {offers.length === 0 ? (
          <p className="text-xs text-muted-foreground">No sales yet.</p>
        ) : (
          <ul className="divide-y text-sm">
            {offers.map((o) => (
              <li
                key={o.item_id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span>
                  <span className="font-medium">{o.name}</span>
                  {o.due && (
                    <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-100">
                      Due
                    </span>
                  )}
                  <span className="block text-xs text-muted-foreground">
                    Last {niceDate(o.lastDate)} ({o.daysSince} days ago)
                    {o.usualGap !== null && ` · usually every ${o.usualGap} days`} · bought{" "}
                    {o.times} time{o.times === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="text-right text-xs tabular-nums">
                  {formatIndianNumber(o.lastQty)} {o.unit} @ {formatRupees(o.lastRate)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold">Order history ({sales.length})</h3>
        {sales.length === 0 && <p className="text-xs text-muted-foreground">No sales yet.</p>}
        <ul className="divide-y rounded-xl border">
          {sales.slice(0, 100).map((l, i) => (
            <li key={i} className="flex justify-between gap-3 p-2 text-sm">
              <span>
                <span className="text-muted-foreground">{niceDate(l.date)}</span> ·{" "}
                {l.description.replace("Sale: ", "")}
              </span>
              <span className="tabular-nums">{formatRupees(l.debit)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Opens a plain printable statement; the browser's print dialog can save it as PDF. */
function printStatement(
  customer: string,
  company: string,
  period: ReturnType<typeof statementForPeriod>,
  fromLabel: string,
  toLabel: string,
) {
  const esc = (x: string) =>
    x.replace(
      /[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c,
    );
  const money = (n: number) => (n ? formatRupees(n) : "");
  const body = period.lines
    .map(
      (l) =>
        `<tr><td>${esc(niceDate(l.date))}</td><td>${esc(l.description)}</td><td class=n>${money(l.debit)}</td><td class=n>${money(l.credit)}</td><td class=n>${formatRupees(l.balance)}</td></tr>`,
    )
    .join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Statement - ${esc(customer)} - ${esc(fromLabel)} to ${esc(toLabel)}</title>
<style>body{font-family:system-ui,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0}p{margin:4px 0 16px;color:#555}
table{width:100%;border-collapse:collapse;font-size:12px}th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left}.n{text-align:right;font-variant-numeric:tabular-nums}
.open td{font-style:italic;color:#444}tfoot td{font-weight:700;border-top:2px solid #111}
.sum{display:flex;gap:24px;margin:0 0 14px;font-size:12px}.sum b{display:block;font-size:14px}</style></head><body>
<h1>${esc(company || "Statement of account")}</h1>
<p>Statement for <b>${esc(customer)}</b> · ${esc(fromLabel)} to ${esc(toLabel)}</p>
<div class=sum><div>Opening balance<b>${formatRupees(period.opening)}</b></div><div>Bills<b>${formatRupees(period.billed)}</b></div>
<div>Payments, returns, discounts<b>${formatRupees(period.received)}</b></div><div>Closing balance<b>${formatRupees(period.closing)}</b></div></div>
<table><thead><tr><th>Date</th><th>Details</th><th class=n>Debit</th><th class=n>Credit</th><th class=n>Balance</th></tr></thead>
<tbody><tr class=open><td>${esc(fromLabel)}</td><td>Opening balance (brought forward)</td><td></td><td></td><td class=n>${formatRupees(period.opening)}</td></tr>${body}</tbody>
<tfoot><tr><td colspan=2>Totals for the period</td><td class=n>${formatRupees(period.billed)}</td><td class=n>${formatRupees(period.received)}</td><td></td></tr>
<tr><td colspan=4>Balance due on ${esc(toLabel)}</td><td class=n>${formatRupees(period.closing)}</td></tr></tfoot></table>
<script>window.onload=()=>window.print()</script></body></html>`;
  const w = window.open("", "_blank");
  if (!w) {
    toast.error("Allow pop-ups to print the statement.");
    return;
  }
  w.document.write(html);
  w.document.close();
}

/** Pick items that just arrived; message every customer who bought them before. */
function NewStockAlert({
  items,
  entries,
  customers,
  companyName,
  visible,
}: {
  items: ReadonlyArray<{ id: string; name: string; unit: string }>;
  entries: Parameters<typeof buyersOf>[0];
  customers: ReadonlyMap<string, { id: string; name: string; phone: string }>;
  companyName: string;
  visible: (customerId: string) => boolean;
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [find, setFind] = useState("");
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const names = chosen.map((id) => items.find((i) => i.id === id)?.name ?? "");
  const buyers = chosen.length
    ? buyersOf(entries, new Set(chosen)).filter((b) => visible(b.customer_id))
    : [];
  const q = find.trim().toLowerCase();
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Tick the items that just arrived. Everyone who bought them before is listed with a WhatsApp
        message ready; tap to open it, check it and send.
      </p>
      <Input
        aria-label="Find item"
        placeholder="Find item…"
        value={find}
        onChange={(e) => setFind(e.target.value)}
        className="max-w-sm"
      />
      <div className="flex max-h-48 flex-wrap gap-2 overflow-auto rounded-xl border bg-card p-3">
        {items
          .filter((i) => !q || i.name.toLowerCase().includes(q) || chosen.includes(i.id))
          .map((i) => (
            <label
              key={i.id}
              className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-sm ${chosen.includes(i.id) ? "border-primary bg-primary/10" : ""}`}
            >
              <input
                type="checkbox"
                checked={chosen.includes(i.id)}
                onChange={(e) =>
                  setChosen((c) => (e.target.checked ? [...c, i.id] : c.filter((x) => x !== i.id)))
                }
              />
              {i.name}
            </label>
          ))}
      </div>
      {chosen.length > 0 && (
        <>
          <p className="text-sm font-medium">
            {buyers.length} customer(s) bought {names.join(", ")} before
          </p>
          <ul className="divide-y rounded-xl border bg-card">
            {buyers.map((b) => {
              const c = customers.get(b.customer_id);
              const phone = c?.phone ?? "";
              const ok = Boolean(whatsappNumber(phone));
              return (
                <li
                  key={b.customer_id}
                  className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
                >
                  <span>
                    <span className="font-medium">{c?.name ?? "Unknown"}</span>
                    <span className="block text-xs text-muted-foreground">
                      Last bought {niceDate(b.lastDate)} · {b.times} time{b.times === 1 ? "" : "s"}
                    </span>
                  </span>
                  {ok ? (
                    <Button asChild size="sm" variant={sent[b.customer_id] ? "outline" : "default"}>
                      <a
                        href={whatsappLink(
                          phone,
                          newStockMessage(c?.name ?? "", names, companyName),
                        )}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => setSent((s) => ({ ...s, [b.customer_id]: true }))}
                      >
                        <MessageCircle className="size-3" />{" "}
                        {sent[b.customer_id] ? "Opened" : "WhatsApp"}
                      </a>
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">No mobile number</span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
