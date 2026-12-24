import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatIndianNumber, formatRupees as formatExact } from "@/lib/stockbook";
import { periodOf, toCsv } from "@/lib/stockbook-analytics";
import { indiaToday } from "@/lib/stockbook-entries";
import {
  addDays,
  itemMargins,
  lastYear,
  purchasePlanner,
  slowMoving,
} from "@/lib/stockbook-insights";
import { downloadCsv, ownerDataQuery } from "@/lib/stockbook-owner-data";
import { loadStock } from "@/lib/stockbook-stock";

const formatRupees = (n: number) => formatExact(Math.round(n));
const niceDate = (d: string | null) => (d ? periodOf(d, "day").label : "Never");

function Table({
  head,
  rows,
  highlight,
}: {
  head: ReadonlyArray<string>;
  rows: ReadonlyArray<ReadonlyArray<string>>;
  highlight?: (index: number) => boolean;
}) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">Nothing to show.</p>;
  return (
    <div className="max-h-[560px] overflow-auto rounded-xl border bg-card">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
          <tr>
            {head.map((h, i) => (
              <th key={h} className={`border-b p-2 font-semibold ${i ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, n) => (
            <tr
              key={n}
              className={`border-b last:border-0 ${highlight?.(n) ? "bg-red-50 dark:bg-red-950/40" : ""}`}
            >
              {r.map((c, i) => (
                <td key={i} className={`p-2 ${i ? "text-right tabular-nums" : "font-medium"}`}>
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

export function StockInsightsPage() {
  const owner = useQuery(ownerDataQuery());
  const stock = useQuery({ queryKey: ["stockbook", "stock-count-items"], queryFn: loadStock });
  const today = indiaToday();

  // Purchase planner period: defaults to this month, one year ago.
  const [mode, setMode] = useState<"month" | "next30" | "next60" | "custom">("month");
  const monthStart = `${today.slice(0, 8)}01`;
  const monthEnd = addDays(`${addDays(monthStart, 32).slice(0, 8)}01`, -1);
  const [customFrom, setCustomFrom] = useState(lastYear(monthStart));
  const [customTo, setCustomTo] = useState(lastYear(monthEnd));
  const period =
    mode === "month"
      ? { from: lastYear(monthStart), to: lastYear(monthEnd) }
      : mode === "next30"
        ? { from: lastYear(today), to: lastYear(addDays(today, 30)) }
        : mode === "next60"
          ? { from: lastYear(today), to: lastYear(addDays(today, 60)) }
          : { from: customFrom, to: customTo };
  const [slowDays, setSlowDays] = useState("60");
  const [marginDays, setMarginDays] = useState("90");
  const [minMargin, setMinMargin] = useState("10");

  const data = owner.data;
  const planner = useMemo(
    () =>
      data && stock.data ? purchasePlanner(data.entries, stock.data, period.from, period.to) : [],
    [data, stock.data, period.from, period.to],
  );
  const slow = useMemo(
    () => (data && stock.data ? slowMoving(data.entries, stock.data, today, Number(slowDays)) : []),
    [data, stock.data, today, slowDays],
  );
  const margins = useMemo(
    () =>
      data && stock.data
        ? itemMargins(
            data.entries,
            data.saleUnitCost,
            stock.data,
            addDays(today, -Number(marginDays)),
          )
        : [],
    [data, stock.data, today, marginDays],
  );

  if (owner.isLoading || stock.isLoading)
    return <p className="text-sm text-muted-foreground">Working it out…</p>;
  if (owner.isError || stock.isError || !data)
    return <p role="alert">Stock insights could not load. Please refresh.</p>;

  const lowLimit = Number(minMargin) || 0;
  const stuck = slow.reduce((s, r) => s + r.value, 0);

  return (
    <div className="space-y-5">
      <header>
        <p className="text-xs font-bold uppercase tracking-wide text-primary">Owner only</p>
        <h1 className="font-display text-3xl font-bold">Stock insights</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          What to buy, what isn&apos;t selling, and where margins are thin.
        </p>
      </header>
      <Tabs defaultValue="planner">
        <TabsList className="flex-wrap">
          <TabsTrigger value="planner">Purchase planner</TabsTrigger>
          <TabsTrigger value="slow">Slow-moving stock</TabsTrigger>
          <TabsTrigger value="margin">Low-margin items</TabsTrigger>
        </TabsList>

        <TabsContent value="planner" className="mt-4 space-y-3">
          <p className="text-sm text-muted-foreground">
            What you sold in the same period last year, against your stock now. &quot;Suggested
            buy&quot; is last year&apos;s quantity less what you have, so stock covers the same
            demand. Adjust for how this year is going.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Compare with last year</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
                <SelectTrigger aria-label="Period last year" className="w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="month">This month, last year</SelectItem>
                  <SelectItem value="next30">Next 30 days, last year</SelectItem>
                  <SelectItem value="next60">Next 60 days, last year</SelectItem>
                  <SelectItem value="custom">Choose dates</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {mode === "custom" && (
              <>
                <div className="space-y-1">
                  <Label htmlFor="planner-from" className="text-xs">
                    From
                  </Label>
                  <Input
                    id="planner-from"
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="w-40"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="planner-to" className="text-xs">
                    To
                  </Label>
                  <Input
                    id="planner-to"
                    type="date"
                    value={customTo}
                    min={customFrom}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="w-40"
                  />
                </div>
              </>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                downloadCsv(
                  `stockbook-purchase-planner-${period.from}-to-${period.to}.csv`,
                  toCsv(
                    [
                      "Item",
                      "Unit",
                      "Sold then",
                      "Sales value",
                      "Customers",
                      "Stock now",
                      "Suggested buy",
                    ],
                    planner.map((r) => [
                      r.name,
                      r.unit,
                      r.soldQty,
                      r.soldValue,
                      r.customers,
                      r.currentStock,
                      r.suggested,
                    ]),
                  ),
                )
              }
            >
              <Download className="size-3" /> CSV
            </Button>
          </div>
          <p className="text-sm font-medium">
            {niceDate(period.from)} to {niceDate(period.to)}
          </p>
          <Table
            head={["Item", "Sold then", "Sales value", "Customers", "Stock now", "Suggested buy"]}
            rows={planner.map((r) => [
              r.name,
              `${formatIndianNumber(r.soldQty)} ${r.unit}`,
              formatRupees(r.soldValue),
              String(r.customers),
              `${formatIndianNumber(r.currentStock)} ${r.unit}`,
              r.suggested ? `${formatIndianNumber(r.suggested)} ${r.unit}` : "Enough",
            ])}
          />
          {planner.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No sales in that period yet. This fills up once you have a year of sales in the app.
            </p>
          )}
        </TabsContent>

        <TabsContent value="slow" className="mt-4 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <p className="max-w-xl text-sm text-muted-foreground">
              Items in stock that haven&apos;t sold for a while. Money stuck at average cost:{" "}
              <b className="text-foreground">{formatRupees(stuck)}</b>. Clear them early with an
              offer, before they become a loss.
            </p>
            <Select value={slowDays} onValueChange={setSlowDays}>
              <SelectTrigger aria-label="Not sold for" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["30", "60", "90", "180"].map((d) => (
                  <SelectItem key={d} value={d}>
                    Not sold for {d}+ days
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Table
            head={["Item", "In stock", "Money stuck", "Last sold", "Days"]}
            rows={slow.map((r) => [
              r.name,
              `${formatIndianNumber(r.stock)} ${r.unit}`,
              formatRupees(r.value),
              niceDate(r.lastSale),
              r.daysSince === null ? "Never sold" : String(r.daysSince),
            ])}
          />
        </TabsContent>

        <TabsContent value="margin" className="mt-4 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <p className="max-w-xl text-sm text-muted-foreground">
              Average selling rate against cost, for sales in the chosen period. Red rows are below
              your minimum margin, either at the cost when sold or at today&apos;s cost. Raise the
              rate, or find a cheaper supplier.
            </p>
            <div className="space-y-1">
              <Label className="text-xs">Sales in the last</Label>
              <Select value={marginDays} onValueChange={setMarginDays}>
                <SelectTrigger aria-label="Sales in the last" className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["30", "90", "180", "365"].map((d) => (
                    <SelectItem key={d} value={d}>
                      {d} days
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="min-margin" className="text-xs">
                Minimum margin %
              </Label>
              <Input
                id="min-margin"
                type="number"
                min="0"
                value={minMargin}
                onChange={(e) => setMinMargin(e.target.value)}
                className="w-28"
              />
            </div>
          </div>
          <Table
            head={[
              "Item",
              "Sold",
              "Avg rate",
              "Cost when sold",
              "Margin",
              "Cost today",
              "Margin at today's cost",
            ]}
            rows={margins.map((r) => [
              r.name,
              `${formatIndianNumber(r.qty)} ${r.unit}`,
              formatExact(r.avgRate),
              formatExact(r.avgCost),
              `${formatIndianNumber(r.marginPct)}%`,
              formatExact(r.currentCost),
              `${formatIndianNumber(r.marginNowPct)}%`,
            ])}
            highlight={(n) => Math.min(margins[n]!.marginPct, margins[n]!.marginNowPct) < lowLimit}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
