import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck } from "lucide-react";
import { toast } from "sonner";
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
import { SearchInput } from "@/components/search-input";
import { supabase } from "@/integrations/supabase/client";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { formatIndianNumber, formatRupees } from "@/lib/stockbook";
import { loadAccess } from "@/lib/stockbook-access";
import { financialYear } from "@/lib/stockbook-analytics";
import { indiaToday } from "@/lib/stockbook-entries";
import { fetchAllRows } from "@/lib/stockbook-fetch-all";
import {
  countAdjustments,
  countReasons,
  defaultReason,
  lossesByReason,
  type CountInput,
  type CountReason,
  type CountRow,
} from "@/lib/stockbook-stock-count";

const STAFF_PAGE = 25;

/** Every active item with its stock now and average cost (the stock function returns 25 at a time). */
async function loadStock() {
  const rows: {
    id: string;
    name: string;
    unit: string;
    current_stock: number;
    average_cost: number;
  }[] = [];
  for (let offset = 0; offset < 20_000; offset += STAFF_PAGE) {
    const r = await supabase.rpc("stockbook_stock", { p_query: "", p_offset: offset });
    if (r.error) throw r.error;
    rows.push(...r.data);
    if (r.data.length < STAFF_PAGE) break;
  }
  return rows;
}

export function StockCountPage() {
  const { user } = useStockbookAuth();
  const qc = useQueryClient();
  const access = useQuery({
    queryKey: ["stockbook", "access", user?.id],
    enabled: Boolean(user),
    queryFn: loadAccess,
  });
  const owner = access.data?.role === "owner";
  const permissions = (access.data?.permissions ?? {}) as Record<string, unknown>;
  const canAdjust = owner || (access.data?.enabled === true && permissions["adjustments"] === true);
  const stock = useQuery({ queryKey: ["stockbook", "stock-count-items"], queryFn: loadStock });
  const [inputs, setInputs] = useState<Record<string, CountInput>>({});
  const [date, setDate] = useState(indiaToday());
  const [search, setSearch] = useState("");
  const [onlyCounted, setOnlyCounted] = useState(false);

  const rows: CountRow[] = useMemo(
    () =>
      (stock.data ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        unit: s.unit,
        system: Number(s.current_stock),
      })),
    [stock.data],
  );
  const cost = useMemo(
    () => new Map((stock.data ?? []).map((s) => [s.id, Number(s.average_cost)])),
    [stock.data],
  );
  const changes = countAdjustments(rows, inputs);
  const changeValue = changes.reduce(
    (sum, c) => sum + (c.direction === "out" ? -1 : 1) * c.quantity * (cost.get(c.item_id) ?? 0),
    0,
  );

  const save = useMutation({
    mutationFn: async () => {
      if (!user || !access.data) throw new Error("Please sign in again.");
      if (!changes.length) throw new Error("No differences to save.");
      if (!date || date > indiaToday())
        throw new Error("Choose a count date that is not in the future.");
      // One request: all differences are saved together or not at all.
      const r = await supabase.from("trading_entries").insert(
        changes.map((c) => ({
          kind: "adjustments",
          entry_date: date,
          item_id: c.item_id,
          quantity: c.quantity,
          rate: 0,
          landed_expense: 0,
          payment_amount: 0,
          direction: c.direction,
          notes: c.notes,
        })),
      );
      if (r.error) throw r.error;
      return changes.length;
    },
    onSuccess: async (n) => {
      toast.success(`Stock count saved: ${n} item(s) adjusted.`);
      setInputs({});
      await qc.invalidateQueries({ queryKey: ["stockbook"] });
    },
    onError: (e) => toast.error(e.message),
  });

  if (access.isLoading || stock.isLoading)
    return <p className="text-sm text-muted-foreground">Loading stock…</p>;
  if (stock.isError) return <p role="alert">Stock could not load. Please refresh.</p>;

  const q = search.trim().toLowerCase();
  const visible = rows.filter(
    (r) => (!q || r.name.toLowerCase().includes(q)) && (!onlyCounted || inputs[r.id]?.counted),
  );
  const setInput = (id: string, patch: Partial<CountInput>) =>
    setInputs((all) => {
      const current: CountInput = all[id] ?? { counted: "", note: "" };
      return { ...all, [id]: { ...current, ...patch } };
    });

  const countTab = (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Type what you actually counted. Only items where your count differs are saved, as stock
        adjustments with the reason you choose. Leave an item blank to skip it.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="count-date" className="text-xs">
            Count date
          </Label>
          <Input
            id="count-date"
            type="date"
            max={indiaToday()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-44"
          />
        </div>
        <SearchInput
          aria-label="Find item"
          placeholder="Find item…"
          value={search}
          onCommit={setSearch}
          className="max-w-xs"
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={onlyCounted}
            onChange={(e) => setOnlyCounted(e.target.checked)}
          />
          Show only counted items
        </label>
      </div>
      <div className="overflow-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="border-b p-2 font-semibold">Item</th>
              <th className="border-b p-2 text-right font-semibold">In the app</th>
              <th className="border-b p-2 font-semibold">Counted</th>
              <th className="border-b p-2 text-right font-semibold">Difference</th>
              <th className="border-b p-2 font-semibold">Reason</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => {
              const input = inputs[r.id];
              const diff =
                input?.counted && Number.isFinite(Number(input.counted))
                  ? Math.round((Number(input.counted) - r.system) * 1000) / 1000
                  : null;
              return (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="p-2 font-medium">
                    {r.name} <span className="text-xs text-muted-foreground">({r.unit})</span>
                  </td>
                  <td className="p-2 text-right tabular-nums">{formatIndianNumber(r.system)}</td>
                  <td className="p-2">
                    <Input
                      aria-label={`Counted ${r.name}`}
                      type="number"
                      min="0"
                      step="0.001"
                      inputMode="decimal"
                      value={input?.counted ?? ""}
                      onChange={(e) => setInput(r.id, { counted: e.target.value })}
                      className="h-8 w-28"
                    />
                  </td>
                  <td
                    className={`p-2 text-right font-semibold tabular-nums ${diff && diff < 0 ? "text-red-700 dark:text-red-300" : diff && diff > 0 ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground"}`}
                  >
                    {diff === null
                      ? ""
                      : diff === 0
                        ? "Matches"
                        : `${diff > 0 ? "+" : ""}${formatIndianNumber(diff)}`}
                  </td>
                  <td className="p-2">
                    {diff !== null && diff !== 0 && (
                      <div className="flex flex-wrap gap-2">
                        <Select
                          value={input?.reason ?? defaultReason(diff)}
                          onValueChange={(v) => setInput(r.id, { reason: v as CountReason })}
                        >
                          <SelectTrigger
                            aria-label={`Reason for ${r.name}`}
                            className="h-8 w-40 text-xs"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {countReasons.map((reason) => (
                              <SelectItem key={reason} value={reason}>
                                {reason}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Input
                          aria-label={`Note for ${r.name}`}
                          placeholder="Note (optional)"
                          value={input?.note ?? ""}
                          onChange={(e) => setInput(r.id, { note: e.target.value })}
                          className="h-8 w-40 text-xs"
                        />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="sticky bottom-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3 shadow-sm md:bottom-4">
        <p className="text-sm">
          {changes.length} item(s) differ
          {changes.length > 0 && (
            <span className="text-muted-foreground">
              {" "}
              · value {changeValue < 0 ? "lost" : "gained"}{" "}
              {formatRupees(Math.abs(Math.round(changeValue)))} at average cost
            </span>
          )}
        </p>
        <Button
          onClick={() => save.mutate()}
          disabled={!canAdjust || !changes.length || save.isPending}
        >
          <ClipboardCheck className="size-4" />
          {save.isPending ? "Saving…" : "Save stock count"}
        </Button>
      </div>
      {!canAdjust && (
        <p role="alert" className="text-xs text-muted-foreground">
          You need permission to enter adjustments. Ask the owner to switch it on.
        </p>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      <header>
        <p className="text-xs font-bold uppercase tracking-wide text-primary">Godown</p>
        <h1 className="font-display text-3xl font-bold">Stock count</h1>
      </header>
      {owner ? (
        <Tabs defaultValue="count">
          <TabsList>
            <TabsTrigger value="count">Count stock</TabsTrigger>
            <TabsTrigger value="losses">Losses report</TabsTrigger>
          </TabsList>
          <TabsContent value="count" className="mt-4">
            {countTab}
          </TabsContent>
          <TabsContent value="losses" className="mt-4">
            <LossesReport averageCost={cost} />
          </TabsContent>
        </Tabs>
      ) : (
        countTab
      )}
    </div>
  );
}

function LossesReport({ averageCost }: { averageCost: ReadonlyMap<string, number> }) {
  const [fy, setFy] = useState(String(financialYear(indiaToday()).start));
  const adjustments = useQuery({
    queryKey: ["stockbook", "losses", fy],
    queryFn: () =>
      fetchAllRows((from, to) => {
        let r = supabase
          .from("trading_entries")
          .select("item_id,quantity,direction,notes,entry_date")
          .eq("kind", "adjustments")
          .eq("direction", "out")
          .is("deleted_at", null);
        if (fy !== "all")
          r = r.gte("entry_date", `${fy}-04-01`).lte("entry_date", `${Number(fy) + 1}-03-31`);
        return r.order("id").range(from, to);
      }),
  });
  const thisYear = financialYear(indiaToday()).start;
  const years = [thisYear, thisYear - 1, thisYear - 2];
  const losses = lossesByReason(adjustments.data ?? [], averageCost);
  const total = losses.reduce((s, l) => s + l.value, 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          Stock that went out through adjustments (stock counts and manual &quot;stock out&quot;),
          by reason. Valued at each item&apos;s current average cost.
        </p>
        <Select value={fy} onValueChange={setFy}>
          <SelectTrigger aria-label="Financial year" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {years.map((y) => (
              <SelectItem key={y} value={String(y)}>
                {financialYear(`${y}-04-01`).label}
              </SelectItem>
            ))}
            <SelectItem value="all">All years</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {adjustments.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : losses.length === 0 ? (
        <p className="text-sm text-muted-foreground">No losses recorded in this period.</p>
      ) : (
        <div className="overflow-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="border-b p-2 font-semibold">Reason</th>
                <th className="border-b p-2 text-right font-semibold">Entries</th>
                <th className="border-b p-2 text-right font-semibold">Quantity</th>
                <th className="border-b p-2 text-right font-semibold">Value</th>
              </tr>
            </thead>
            <tbody>
              {losses.map((l) => (
                <tr key={l.reason} className="border-b last:border-0">
                  <td className="p-2 font-medium">{l.reason}</td>
                  <td className="p-2 text-right tabular-nums">{l.entries}</td>
                  <td className="p-2 text-right tabular-nums">{formatIndianNumber(l.quantity)}</td>
                  <td className="p-2 text-right tabular-nums">
                    {formatRupees(Math.round(l.value))}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="p-2" colSpan={3}>
                  Total
                </td>
                <td className="p-2 text-right tabular-nums">{formatRupees(Math.round(total))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
