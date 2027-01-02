import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { asPreferences, loadPreferences, updatePreferences } from "@/lib/stockbook-preferences";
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
  firstStocked,
  itemMargins,
  lastYear,
  purchasePlanner,
  reorderPlan,
  slowMoving,
  type BoughtLine,
} from "@/lib/stockbook-insights";
import { downloadCsv, ownerDataQuery } from "@/lib/stockbook-owner-data";
import { loadStock } from "@/lib/stockbook-stock";

const formatRupees = (n: number) => formatExact(Math.round(n));

/** Reorder settings kept in the owner's preferences: days of stock to keep and delivery days. */
type ReorderSettings = { cover_days: number; default_lead: number; lead: Record<string, number> };
function asReorderSettings(value: unknown): ReorderSettings {
  const v = asPreferences(value);
  const lead = asPreferences(v["lead"]);
  const n = (x: unknown, d: number) =>
    x !== undefined && x !== null && Number.isFinite(Number(x)) && Number(x) >= 0 ? Number(x) : d;
  return {
    cover_days: n(v["cover_days"], 30),
    default_lead: n(v["default_lead"], 15),
    lead: Object.fromEntries(
      Object.entries(lead)
        .filter(([, d]) => Number.isFinite(Number(d)) && Number(d) >= 0)
        .map(([k, d]) => [k, Number(d)]),
    ),
  };
}

function DaysBox({
  label,
  value,
  onSave,
  id,
}: {
  label: string;
  value: number;
  onSave: (days: number) => void;
  id: string;
}) {
  const [text, setText] = useState(String(value));
  const commit = () => {
    const d = Math.round(Number(text));
    if (text.trim() === "" || !Number.isFinite(d) || d < 0 || d > 365) {
      setText(String(value));
      return;
    }
    if (d !== value) onSave(d);
  };
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        min="0"
        max="365"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
        }}
        className="w-28"
      />
    </div>
  );
}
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

  // Purchase planner period: defaults to what is left of this month, one year ago.
  const [mode, setMode] = useState<"month" | "next30" | "next60" | "custom">("month");
  const monthStart = `${today.slice(0, 8)}01`;
  const monthEnd = addDays(`${addDays(monthStart, 32).slice(0, 8)}01`, -1);
  const [customFrom, setCustomFrom] = useState(lastYear(monthStart));
  const [customTo, setCustomTo] = useState(lastYear(monthEnd));
  const period =
    mode === "month"
      ? { from: lastYear(today), to: lastYear(monthEnd) }
      : mode === "next30"
        ? { from: lastYear(today), to: lastYear(addDays(today, 29)) }
        : mode === "next60"
          ? { from: lastYear(today), to: lastYear(addDays(today, 59)) }
          : { from: customFrom, to: customTo };
  const [slowDays, setSlowDays] = useState("60");
  const [marginDays, setMarginDays] = useState("90");
  const [minMargin, setMinMargin] = useState("10");

  const { user } = useStockbookAuth();
  const qc = useQueryClient();
  const prefs = useQuery({
    queryKey: ["stockbook", "preferences", user?.id],
    enabled: Boolean(user),
    queryFn: () => loadPreferences(user?.id ?? ""),
  });
  const reorderSettings = asReorderSettings(prefs.data?.["reorder"]);
  const settingsKey = JSON.stringify(reorderSettings);
  const saveReorder = useMutation({
    mutationFn: async (change: (s: ReorderSettings) => ReorderSettings) => {
      if (!user) return;
      await updatePreferences(user.id, (current) => ({
        ...current,
        reorder: change(asReorderSettings(current["reorder"])),
      }));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["stockbook", "preferences", user?.id] }),
    onError: () => toast.error("That setting could not be saved. Please try again."),
  });
  const data = owner.data;
  const bought = useMemo<BoughtLine[]>(() => {
    if (!data) return [];
    const head = new Map(data.purchases.map((p) => [p.id, p]));
    return data.purchaseLines.flatMap((l) => {
      const p = head.get(l.purchase_id);
      if (!p || !l.item_id) return [];
      return [
        {
          item_id: l.item_id,
          date: String(p.purchase_date ?? ""),
          supplier_id: p.supplier_id ?? null,
          supplier_name: p.supplier_name ?? "",
          import: p.purchase_type === "import",
          quantity: Number(l.quantity),
          rate: Number(l.rate),
          landed: Number(l.base_amount) + Number(l.allocated_extra),
        },
      ];
    });
  }, [data]);
  const stockedSince = useMemo(
    () => (data ? firstStocked(data.entries, bought, data.itemOpenings) : new Map()),
    [data, bought],
  );
  const reorder = useMemo(
    () =>
      data && stock.data
        ? reorderPlan(
            data.entries,
            stock.data,
            bought,
            today,
            reorderSettings.cover_days,
            (supplier) =>
              (supplier ? reorderSettings.lead[supplier] : undefined) ??
              reorderSettings.default_lead,
            stockedSince,
          )
        : [],
    // reorderSettings is rebuilt each render; settingsKey changes only when the values do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, stock.data, bought, stockedSince, today, settingsKey],
  );
  const bySupplier = useMemo(() => {
    const groups = new Map<string, typeof reorder>();
    for (const r of reorder) {
      const key = r.supplier_id ?? "";
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    return [...groups.entries()];
  }, [reorder]);
  const planner = useMemo(
    () =>
      data && stock.data ? purchasePlanner(data.entries, stock.data, period.from, period.to) : [],
    [data, stock.data, period.from, period.to],
  );
  const slow = useMemo(
    () =>
      data && stock.data
        ? slowMoving(data.entries, stock.data, today, Number(slowDays), stockedSince)
        : [],
    [data, stock.data, today, slowDays, stockedSince],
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
      <Tabs defaultValue="reorder">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="reorder">Reorder list</TabsTrigger>
          <TabsTrigger value="planner">Purchase planner</TabsTrigger>
          <TabsTrigger value="slow">Slow-moving stock</TabsTrigger>
          <TabsTrigger value="margin">Low-margin items</TabsTrigger>
        </TabsList>

        <TabsContent value="reorder" className="mt-4 space-y-4">
          <p className="max-w-3xl text-sm text-muted-foreground">
            What to order now, judged from your sales. The app takes how fast each item sold in the
            last 3 months (or since you started selling it, if that is later) and adjusts for the
            season using last year (for example a busier Diwali month). It then covers the days you
            choose plus the supplier&apos;s delivery time, less the stock you have. Check the
            quantities and change them if you know better. Set each supplier&apos;s delivery days
            next to their name; the rest use the usual delivery days.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <DaysBox
              key={`cover-${reorderSettings.cover_days}`}
              id="cover-days"
              label="Keep stock for (days)"
              value={reorderSettings.cover_days}
              onSave={(d) => saveReorder.mutate((r) => ({ ...r, cover_days: d }))}
            />
            <DaysBox
              key={`lead-${reorderSettings.default_lead}`}
              id="default-lead"
              label="Usual delivery (days)"
              value={reorderSettings.default_lead}
              onSave={(d) => saveReorder.mutate((r) => ({ ...r, default_lead: d }))}
            />
            <Button
              variant="outline"
              size="sm"
              disabled={!reorder.length}
              onClick={() =>
                downloadCsv(
                  `stockbook-reorder-list-${today}.csv`,
                  toCsv(
                    [
                      "Supplier",
                      "Item",
                      "Unit",
                      "Sells per month",
                      "Season vs usual %",
                      "Stock now",
                      "Order",
                      "Last rate",
                      "Approx cost",
                    ],
                    reorder.map((r) => [
                      r.supplier_name,
                      r.name,
                      r.unit,
                      r.perMonth,
                      r.seasonPct ?? "",
                      r.stock,
                      r.order,
                      r.lastRate ?? "",
                      r.value,
                    ]),
                  ),
                )
              }
            >
              <Download className="size-3" /> CSV
            </Button>
          </div>
          {reorder.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing to order: your stock covers the coming days, or there are no sales yet to
              judge from.
            </p>
          ) : (
            <>
              <p className="text-sm font-medium">
                {reorder.length} item(s) to order, about{" "}
                {formatRupees(reorder.reduce((s, r) => s + r.value, 0))} at last landed cost
              </p>
              {bySupplier.map(([supplierId, rows]) => (
                <section key={supplierId || "none"} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">
                      {rows[0]!.supplier_name}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        ({rows.length} item{rows.length === 1 ? "" : "s"}, about{" "}
                        {formatRupees(rows.reduce((s, r) => s + r.value, 0))})
                      </span>
                    </h3>
                    <div className="flex flex-wrap items-end gap-2">
                      {supplierId && (
                        <DaysBox
                          key={`${supplierId}-${rows[0]!.leadDays}`}
                          id={`lead-${supplierId}`}
                          label="Delivers in (days)"
                          value={rows[0]!.leadDays}
                          onSave={(d) =>
                            saveReorder.mutate((r) => ({
                              ...r,
                              lead: { ...r.lead, [supplierId]: d },
                            }))
                          }
                        />
                      )}
                      <Button asChild size="sm">
                        <Link
                          to="/purchases"
                          search={(prev) => ({
                            ...prev,
                            restock: rows
                              .map(
                                (r) =>
                                  `${r.item_id}:${r.order}:${r.lastImport ? 0 : (r.lastRate ?? 0)}`,
                              )
                              .join(","),
                            restock_supplier: supplierId || undefined,
                          })}
                        >
                          Make purchase
                        </Link>
                      </Button>
                    </div>
                  </div>
                  <Table
                    head={[
                      "Item",
                      "Sells per month",
                      "Season",
                      "Stock now",
                      "Order",
                      "Last rate",
                      "Approx cost",
                    ]}
                    rows={rows.map((r) => [
                      r.name,
                      `${formatIndianNumber(r.perMonth)} ${r.unit}`,
                      r.seasonPct === null
                        ? "—"
                        : r.seasonPct === 0
                          ? "Usual"
                          : `${r.seasonPct > 0 ? "+" : ""}${r.seasonPct}%`,
                      `${formatIndianNumber(r.stock)} ${r.unit}`,
                      `${formatIndianNumber(r.order)} ${r.unit}`,
                      r.lastRate === null
                        ? "—"
                        : r.lastImport
                          ? `${formatIndianNumber(r.lastRate)} (import)`
                          : formatExact(r.lastRate),
                      formatRupees(r.value),
                    ])}
                  />
                </section>
              ))}
              <p className="text-xs text-muted-foreground">
                &quot;Make purchase&quot; opens a new purchase bill with these items and quantities
                filled in. Nothing is saved until you check it and press Save.
              </p>
            </>
          )}
        </TabsContent>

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
                  <SelectItem value="month">Rest of this month, last year</SelectItem>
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
              rate, or find a cheaper supplier. &quot;No cost&quot; means the item&apos;s cost is
              not entered, so its margin cannot be worked out. Discounts given on payments are not
              counted here.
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
              r.marginPct === null ? "No cost" : formatExact(r.avgCost),
              r.marginPct === null ? "—" : `${formatIndianNumber(r.marginPct)}%`,
              r.marginNowPct === null ? "No cost" : formatExact(r.currentCost),
              r.marginNowPct === null ? "—" : `${formatIndianNumber(r.marginNowPct)}%`,
            ])}
            highlight={(n) => {
              const { marginPct, marginNowPct } = margins[n]!;
              return (
                marginPct === null ||
                marginNowPct === null ||
                Math.min(marginPct, marginNowPct) < lowLimit
              );
            }}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
