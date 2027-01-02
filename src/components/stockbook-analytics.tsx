import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchSelect } from "@/components/search-select";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatIndianNumber, formatRupees as formatExact } from "@/lib/stockbook";

/** Reports show whole rupees; CSV exports keep paise. */
const formatRupees = (n: number) => formatExact(Math.round(n));
const pct = (n: number) => `${formatIndianNumber(Math.round(n * 10) / 10)}%`;
import {
  buildProfitLines,
  financialYear,
  gstSummary,
  entryDay,
  periodOf,
  summarise,
  withEmptyPeriods,
  toCsv,
  type Grain,
  type ProfitLine,
  type Summary,
} from "@/lib/stockbook-analytics";
import { downloadCsv, ownerDataQuery, type OwnerData } from "@/lib/stockbook-owner-data";

type GroupBy = "customer" | "item" | "category" | "city" | "state" | "salesman";
const ALL = "all";
const groupLabels: Record<GroupBy, string> = {
  customer: "Customer",
  item: "Item",
  category: "Category",
  city: "City",
  state: "State",
  salesman: "Salesman",
};

function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel = "All",
  searchable = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
  allLabel?: string;
  /** Long lists of names get a box to type in. */
  searchable?: boolean;
}) {
  if (searchable)
    return (
      <div className="min-w-0 space-y-1">
        <Label className="text-xs">{label}</Label>
        <SearchSelect
          label={label}
          value={value}
          onChange={onChange}
          options={[{ value: ALL, label: allLabel }, ...options]}
          className="h-9 px-3 text-xs"
        />
      </div>
    );
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label} className="h-9 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{allLabel}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold">{value}</p>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

const byName = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);

/** Labels each profit line with names, so it can be filtered and grouped. */
function describe(data: OwnerData, line: ProfitLine) {
  const customer = line.customer_id ? data.allCustomers.get(line.customer_id) : undefined;
  const item = line.item_id ? data.allItems.get(line.item_id) : undefined;
  return {
    customer: { key: line.customer_id ?? "-", label: customer?.name ?? "Unknown customer" },
    item: { key: line.item_id ?? "-", label: item?.name ?? "Unknown item" },
    category: { key: item?.category || "-", label: item?.category || "Uncategorised" },
    city: {
      key: customer?.city_id ?? "-",
      label: (customer && data.cities.get(customer.city_id)) || "No city",
    },
    state: {
      key: customer?.state_id ?? "-",
      label: (customer && data.states.get(customer.state_id)) || "No state",
    },
    salesman: {
      key: line.salesman_id ?? "-",
      label: (line.salesman_id && data.salesmen.get(line.salesman_id)) || "No salesman",
    },
  };
}

export function AnalyticsPage() {
  const owner = useQuery(ownerDataQuery());
  const [fy, setFy] = useState(ALL);
  const [grain, setGrain] = useState<Grain>("month");
  const [groupBy, setGroupBy] = useState<GroupBy>("customer");
  const [filters, setFilters] = useState<Record<GroupBy, string>>({
    customer: ALL,
    item: ALL,
    category: ALL,
    city: ALL,
    state: ALL,
    salesman: ALL,
  });

  const data = owner.data;
  const lines = useMemo(
    () => (data ? buildProfitLines(data.entries, data.saleUnitCost) : []),
    [data],
  );
  const fyOptions = useMemo(() => {
    const years = new Map<string, string>();
    const dates = [
      ...(data?.entries ?? []).map(entryDay),
      ...(data?.purchases ?? []).flatMap((p) => p.purchase_date ?? []),
    ];
    for (const date of dates) {
      const y = financialYear(date);
      years.set(String(y.start), y.label);
    }
    return [...years]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => b.value.localeCompare(a.value));
  }, [data]);

  const options = useMemo(() => {
    if (!data) return null;
    const list = (m: Map<string, string>) =>
      [...m].map(([value, label]) => ({ value, label })).sort(byName);
    return {
      customer: list(new Map([...data.allCustomers.values()].map((c) => [c.id, c.name]))),
      item: list(new Map([...data.allItems.values()].map((i) => [i.id, i.name]))),
      category: list(
        new Map(
          [...data.allItems.values()]
            .filter((i) => i.category)
            .map((i) => [i.category, i.category]),
        ),
      ),
      city: list(data.cities),
      state: list(data.states),
      salesman: list(data.salesmen),
    };
  }, [data]);

  const inYear = (date: string) => fy === ALL || String(financialYear(date).start) === fy;
  const dimensionFiltered = Object.values(filters).some((v) => v !== ALL);

  const view = useMemo(() => {
    if (!data) return null;
    const kept = lines.filter((l) => {
      if (!inYear(l.date)) return false;
      const d = describe(data, l);
      return (Object.keys(filters) as GroupBy[]).every(
        (k) => filters[k] === ALL || d[k].key === filters[k],
      );
    });
    const groups = summarise(kept, (l) => describe(data, l)[groupBy]).sort(
      (a, b) => b.profit - a.profit,
    );
    const [total] = summarise(kept, () => ({ key: "all", label: "All" }));

    // Money received from customers, and purchases (stock bought, with charges), per period.
    const keptCustomers = new Set(kept.map((l) => l.customer_id));
    const collected = new Map<string, number>();
    const purchased = new Map<string, number>();
    const moneyPeriods = new Map<string, { key: string; label: string }>();
    let collectedTotal = 0;
    let purchasedTotal = 0;
    let badDebts = 0;
    for (const e of data.entries) {
      const date = entryDay(e);
      if (!inYear(date)) continue;
      const entryPeriod = periodOf(date, grain);
      const key = entryPeriod.key;
      if (e.kind === "payments" && e.direction === "in" && e.customer_id) {
        if (dimensionFiltered && !keptCustomers.has(e.customer_id)) continue;
        moneyPeriods.set(key, entryPeriod);
        collected.set(key, (collected.get(key) ?? 0) + Number(e.payment_amount));
        collectedTotal += Number(e.payment_amount);
      }
      if (e.kind === "write_offs" && e.customer_id) {
        if (!dimensionFiltered || keptCustomers.has(e.customer_id))
          badDebts += Number(e.payment_amount);
      }
      if (e.kind === "purchases" && !dimensionFiltered) {
        moneyPeriods.set(key, entryPeriod);
        purchased.set(key, (purchased.get(key) ?? 0) + Number(e.total_amount ?? 0));
        purchasedTotal += Number(e.total_amount ?? 0);
      }
    }
    if (!dimensionFiltered)
      for (const p of data.purchases) {
        if (!p.purchase_date || !inYear(p.purchase_date)) continue;
        const amount = Number(p.invoice_amount ?? 0) + Number(p.extra_total ?? 0);
        const purchasePeriod = periodOf(p.purchase_date, grain);
        const key = purchasePeriod.key;
        moneyPeriods.set(key, purchasePeriod);
        purchased.set(key, (purchased.get(key) ?? 0) + amount);
        purchasedTotal += amount;
      }
    // A month with only payments or purchases is listed too, so the table adds up to the totals.
    const periods = withEmptyPeriods(
      summarise(kept, (l) => periodOf(l.date, grain)),
      moneyPeriods.values(),
    );
    const estimated = kept.filter((l) => l.estimated).length;
    const gst = gstSummary(
      data.entries.filter((e) => inYear(entryDay(e))),
      (id) => data.allCustomers.get(id)?.state_id,
      data.companyStateId,
      grain,
    );
    const bySalesman = summarise(kept, (l) => describe(data, l).salesman).sort(
      (a, b) => b.netSales - a.netSales,
    );
    return {
      periods,
      groups,
      total,
      collected,
      purchased,
      collectedTotal,
      purchasedTotal,
      badDebts,
      estimated,
      bySalesman,
      gst,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, lines, fy, grain, groupBy, filters]);

  if (owner.isLoading)
    return <p className="text-sm text-muted-foreground">Adding up your sales…</p>;
  if (owner.isError || !view || !options)
    return (
      <p role="alert">
        Analytics could not load.{" "}
        {owner.error instanceof Error ? owner.error.message : "Please refresh."}
      </p>
    );

  const t: Summary | undefined = view.total;
  const setFilter = (k: GroupBy, v: string) => setFilters((f) => ({ ...f, [k]: v }));
  const chartData = view.periods.map((p) => ({
    label: p.label,
    Sales: Math.round(p.netSales),
    Profit: Math.round(p.profit),
  }));
  const yearLabel =
    fy === ALL
      ? "all-years"
      : (fyOptions.find((o) => o.value === fy)?.label ?? fy).replace(/\s/g, "-");

  function exportPeriods() {
    downloadCsv(
      `stockbook-profit-by-${grain}-${yearLabel}.csv`,
      toCsv(
        [
          "Period",
          "Sales",
          "Returns",
          "Discounts",
          "Net sales",
          "Cost",
          "Profit",
          "Margin %",
          "Bills",
          "Money collected",
          "Purchases",
        ],
        view!.periods.map((p) => [
          p.label,
          p.sales,
          p.returns,
          p.discounts,
          p.netSales,
          p.cost,
          p.profit,
          p.margin,
          p.bills,
          view!.collected.get(p.key) ?? 0,
          dimensionFiltered ? "" : (view!.purchased.get(p.key) ?? 0),
        ]),
      ),
    );
  }
  function exportGst() {
    downloadCsv(
      `stockbook-gst-by-${grain}-${yearLabel}.csv`,
      toCsv(
        ["Period", "Taxable value", "CGST", "SGST", "IGST", "Total GST"],
        view!.gst.map((g) => [g.label, g.taxable, g.cgst, g.sgst, g.igst, g.tax]),
      ),
    );
  }
  function exportSalesmen() {
    downloadCsv(
      `stockbook-salesmen-${yearLabel}.csv`,
      toCsv(
        [
          "Salesman",
          "Net sales",
          "Bills",
          "Average bill",
          "Profit",
          "Discounts",
          "Returns",
          "Customers",
        ],
        view!.bySalesman.map((g) => [
          g.label,
          g.netSales,
          g.bills,
          g.bills ? g.sales / g.bills : 0,
          g.profit,
          g.discounts,
          g.returns,
          g.customers,
        ]),
      ),
    );
  }
  function exportGroups() {
    downloadCsv(
      `stockbook-profit-by-${groupBy}-${yearLabel}.csv`,
      toCsv(
        [
          groupLabels[groupBy],
          "Net sales",
          "Cost",
          "Profit",
          "Margin %",
          "Bills",
          "Quantity",
          "Returns",
        ],
        view!.groups.map((g) => [
          g.label,
          g.netSales,
          g.cost,
          g.profit,
          g.margin,
          g.bills,
          g.quantity,
          g.returns,
        ]),
      ),
    );
  }

  return (
    <div className="space-y-5">
      <header>
        <p className="text-xs font-bold uppercase tracking-wide text-primary">Owner only</p>
        <h1 className="font-display text-3xl font-bold">Analytics</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Profit = sales minus the average cost of the goods on the sale date. Correcting a purchase
          rate corrects the profit too. Customer returns are taken off. Financial year runs April to
          March.
        </p>
      </header>

      <div className="grid grid-cols-2 gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-4 lg:grid-cols-8">
        <FilterSelect
          label="Financial year"
          value={fy}
          onChange={setFy}
          options={fyOptions}
          allLabel="All years"
        />
        <div className="space-y-1">
          <Label className="text-xs">Show by</Label>
          <Select value={grain} onValueChange={(v) => setGrain(v as Grain)}>
            <SelectTrigger aria-label="Show by" className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="day">Day</SelectItem>
              <SelectItem value="month">Month</SelectItem>
              <SelectItem value="quarter">Quarter</SelectItem>
              <SelectItem value="year">Financial year</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {(Object.keys(groupLabels) as GroupBy[]).map((k) => (
          <FilterSelect
            key={k}
            label={groupLabels[k]}
            value={filters[k]}
            onChange={(v) => setFilter(k, v)}
            options={options[k]}
            searchable
          />
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Tile
          label="Net sales"
          value={formatRupees(t?.netSales ?? 0)}
          note={`${formatIndianNumber(t?.bills ?? 0)} bills · returns ${formatRupees(t?.returns ?? 0)} · discounts ${formatRupees(t?.discounts ?? 0)}`}
        />
        <Tile label="Cost of goods sold" value={formatRupees(t?.cost ?? 0)} />
        <Tile
          label="Profit"
          value={formatRupees(t?.profit ?? 0)}
          note={
            view.badDebts
              ? `${pct(t?.margin ?? 0)} margin · ${formatRupees((t?.profit ?? 0) - view.badDebts)} after ${formatRupees(view.badDebts)} bad debts`
              : `${pct(t?.margin ?? 0)} margin · no bad debts`
          }
        />
        <Tile
          label="Money collected"
          value={formatRupees(view.collectedTotal)}
          note="Payments received from customers"
        />
        <Tile
          label="Purchases"
          value={dimensionFiltered ? "—" : formatRupees(view.purchasedTotal)}
          note={dimensionFiltered ? "Clear the filters to see purchases" : "Goods plus charges"}
        />
      </div>

      {view.estimated > 0 && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          {view.estimated} sale or return line(s) had no saved cost, so their cost is counted as ₹0
          and profit there is too high. Check those entries.
        </p>
      )}

      <section className="rounded-2xl border bg-card p-4 [--series-1:#257de0] [--series-2:#f47230] dark:[--series-1:#338ced] dark:[--series-2:#e76624]">
        <h2 className="mb-3 font-semibold">Net sales and profit</h2>
        {chartData.length === 0 ? (
          <p className="text-sm text-muted-foreground">No sales in this view yet.</p>
        ) : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} barGap={2} margin={{ left: 8, right: 8 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  width={72}
                  tickFormatter={(v: number) => formatRupees(v)}
                />
                <Tooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                  formatter={(v) => formatRupees(Number(v))}
                  contentStyle={{
                    background: "var(--card)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Sales" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar
                  dataKey="Profit"
                  fill="var(--series-2)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <section className="rounded-2xl border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">By period</h2>
          <Button variant="outline" size="sm" onClick={exportPeriods}>
            <Download className="size-3" /> CSV
          </Button>
        </div>
        <ReportTable
          head={[
            "Period",
            "Net sales",
            "Cost",
            "Profit",
            "Margin",
            "Sales",
            "Collected",
            ...(dimensionFiltered ? [] : ["Purchases"]),
          ]}
          rows={[...view.periods]
            .reverse()
            .map((p) => [
              p.label,
              formatRupees(p.netSales),
              formatRupees(p.cost),
              formatRupees(p.profit),
              pct(p.margin),
              formatIndianNumber(p.bills),
              formatRupees(view.collected.get(p.key) ?? 0),
              ...(dimensionFiltered ? [] : [formatRupees(view.purchased.get(p.key) ?? 0)]),
            ])}
        />
      </section>

      <section className="rounded-2xl border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold">Profit by</h2>
            <Select value={groupBy} onValueChange={(v) => setGroupBy(v as GroupBy)}>
              <SelectTrigger aria-label="Profit by" className="h-8 w-36 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(groupLabels) as GroupBy[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {groupLabels[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" size="sm" onClick={exportGroups}>
            <Download className="size-3" /> CSV
          </Button>
        </div>
        <ReportTable
          head={[
            groupLabels[groupBy],
            "Net sales",
            "Cost",
            "Profit",
            "Margin",
            "Sales",
            "Quantity",
            "Returns",
          ]}
          rows={view.groups.map((g) => [
            g.label,
            formatRupees(g.netSales),
            formatRupees(g.cost),
            formatRupees(g.profit),
            pct(g.margin),
            formatIndianNumber(g.bills),
            formatIndianNumber(g.quantity),
            formatRupees(g.returns),
          ])}
        />
      </section>

      {view.gst.length > 0 && (
        <section className="rounded-2xl border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">GST collected on sales</h2>
              <p className="text-xs text-muted-foreground">
                From GST bills, less returns. Not part of profit. Check with your accountant before
                filing.
                {!data?.companyStateId &&
                  " Set your GST state in Settings to split CGST/SGST and IGST correctly."}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={exportGst}>
              <Download className="size-3" /> CSV
            </Button>
          </div>
          <ReportTable
            head={["Period", "Taxable value", "CGST", "SGST", "IGST", "Total GST"]}
            rows={[...view.gst]
              .reverse()
              .map((g) => [
                g.label,
                formatExact(g.taxable),
                formatExact(g.cgst),
                formatExact(g.sgst),
                formatExact(g.igst),
                formatExact(g.tax),
              ])}
          />
        </section>
      )}

      <section className="rounded-2xl border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Salesman comparison</h2>
            <p className="text-xs text-muted-foreground">
              Payments are not linked to a salesman, so money collected is not split here.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={exportSalesmen}>
            <Download className="size-3" /> CSV
          </Button>
        </div>
        <ReportTable
          head={[
            "Salesman",
            "Net sales",
            "Bills",
            "Average bill",
            "Profit",
            "Discounts",
            "Returns",
            "Customers",
          ]}
          rows={view.bySalesman.map((g) => [
            g.label,
            formatRupees(g.netSales),
            formatIndianNumber(g.bills),
            formatRupees(g.bills ? g.sales / g.bills : 0),
            formatRupees(g.profit),
            formatRupees(g.discounts),
            formatRupees(g.returns),
            formatIndianNumber(g.customers),
          ])}
        />
      </section>

      <p className="text-xs text-muted-foreground">
        Entries count on their bill date. Discounts allowed come off profit; bad debt write-offs are
        shown separately. Sales entered before 22 Dec 2026 have no salesman unless you edit them.
      </p>
    </div>
  );
}

function ReportTable({
  head,
  rows,
}: {
  head: ReadonlyArray<string>;
  rows: ReadonlyArray<ReadonlyArray<string>>;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Nothing to show.</p>;
  return (
    <div className="max-h-[480px] overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
          <tr>
            {head.map((h, i) => (
              <th key={h} className={`border-b py-2 pr-3 font-semibold ${i ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, n) => (
            <tr key={n} className="border-b last:border-0">
              {r.map((c, i) => (
                <td
                  key={i}
                  className={`py-2 pr-3 ${i ? "text-right tabular-nums" : "font-medium"}`}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
