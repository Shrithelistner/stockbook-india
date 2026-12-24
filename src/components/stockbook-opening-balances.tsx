import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SearchInput } from "@/components/search-input";
import { supabase } from "@/integrations/supabase/client";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { formatRupees } from "@/lib/stockbook";
import { loadAccess } from "@/lib/stockbook-access";
import { fetchAllRows } from "@/lib/stockbook-fetch-all";
import {
  openingSigned,
  planOpening,
  type ExistingOpening,
  type OpeningSide,
} from "@/lib/stockbook-opening";

const DEFAULT_DATE = "2026-03-31";

export function OpeningBalancesPage() {
  const { user } = useStockbookAuth();
  const access = useQuery({
    queryKey: ["stockbook", "access", user?.id],
    enabled: Boolean(user),
    queryFn: loadAccess,
  });
  if (access.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (access.data?.role !== "owner")
    return (
      <p role="alert" className="p-6">
        Only the owner can enter opening balances.
      </p>
    );
  return (
    <div className="space-y-5">
      <header>
        <p className="text-xs font-bold uppercase tracking-wide text-primary">Getting started</p>
        <h1 className="font-display text-3xl font-bold">Opening balances</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Type what each customer owed you and what you owed each supplier on the day you start
          using StockBook (for example 31 March). Use a minus sign for an advance. Item opening
          stock and cost are set on each item in Items.
        </p>
      </header>
      <Tabs defaultValue="customer">
        <TabsList>
          <TabsTrigger value="customer">Customers</TabsTrigger>
          <TabsTrigger value="supplier">Suppliers</TabsTrigger>
        </TabsList>
        <TabsContent value="customer" className="mt-4">
          <OpeningTable side="customer" />
        </TabsContent>
        <TabsContent value="supplier" className="mt-4">
          <OpeningTable side="supplier" />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function OpeningTable({ side }: { side: OpeningSide }) {
  const qc = useQueryClient();
  const table = side === "customer" ? "customers" : "suppliers";
  const parties = useQuery({
    queryKey: ["stockbook", "opening-parties", side],
    queryFn: () =>
      fetchAllRows<{ id: string; name: string }>((from, to) =>
        supabase
          .from(table)
          .select("id,name")
          .is("deleted_at", null)
          .order("name")
          .order("id")
          .range(from, to),
      ),
  });
  const existing = useQuery({
    queryKey: ["stockbook", "opening-existing", side],
    queryFn: async () => {
      const column = side === "customer" ? "customer_id" : "supplier_id";
      const rows = await fetchAllRows<{
        id: string;
        customer_id: string | null;
        supplier_id: string | null;
        payment_amount: number;
        direction: string;
        entry_date: string;
      }>((from, to) =>
        supabase
          .from("trading_entries")
          .select("id,customer_id,supplier_id,payment_amount,direction,entry_date")
          .eq("kind", "balance_adjustments")
          .eq("is_opening", true)
          .not(column, "is", null)
          .is("deleted_at", null)
          .order("id")
          .range(from, to),
      );
      const map = new Map<string, ExistingOpening>();
      for (const r of rows) {
        const party = (side === "customer" ? r.customer_id : r.supplier_id) ?? "";
        map.set(party, {
          id: r.id,
          amount: openingSigned(side, r.direction, Number(r.payment_amount)),
          date: r.entry_date,
        });
      }
      return map;
    },
  });
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [date, setDate] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const savedDate = existing.data?.values().next().value?.date;
  const asOn = date ?? savedDate ?? DEFAULT_DATE;

  const plan = useMemo(
    () => (existing.data ? planOpening(side, existing.data, typed, asOn) : null),
    [existing.data, typed, asOn, side],
  );
  const changes = plan ? plan.inserts.length + plan.updates.length + plan.removes.length : 0;
  const total = (parties.data ?? []).reduce((sum, p) => {
    const t = typed[p.id];
    const value =
      t !== undefined && t.trim() !== "" ? Number(t) || 0 : (existing.data?.get(p.id)?.amount ?? 0);
    return sum + value;
  }, 0);

  const save = useMutation({
    mutationFn: async () => {
      if (!plan) return 0;
      const stamp = new Date().toISOString();
      if (plan.inserts.length) {
        // All new opening balances in one request: saved together or not at all.
        const r = await supabase.from("trading_entries").insert(
          plan.inserts.map((i) => ({
            kind: "balance_adjustments",
            is_opening: true,
            entry_date: asOn,
            customer_id: side === "customer" ? i.partyId : null,
            supplier_id: side === "supplier" ? i.partyId : null,
            payment_amount: i.amount,
            direction: i.direction,
            quantity: 0,
            rate: 0,
            landed_expense: 0,
            notes: "Opening balance",
          })),
        );
        if (r.error) throw r.error;
      }
      for (const u of plan.updates) {
        const r = await supabase
          .from("trading_entries")
          .update({ payment_amount: u.amount, direction: u.direction, entry_date: asOn })
          .eq("id", u.id);
        if (r.error) throw r.error;
      }
      if (plan.removes.length) {
        const r = await supabase
          .from("trading_entries")
          .update({ deleted_at: stamp })
          .in("id", plan.removes);
        if (r.error) throw r.error;
      }
      return changes;
    },
    onSuccess: async (n) => {
      toast.success(`Opening balances saved (${n} change${n === 1 ? "" : "s"}).`);
      setTyped({});
      setDate(null);
      await qc.invalidateQueries({ queryKey: ["stockbook"] });
    },
    onError: (e) => toast.error(e.message),
  });

  if (parties.isLoading || existing.isLoading)
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (parties.isError || existing.isError)
    return <p role="alert">Could not load. Please refresh.</p>;

  const q = search.trim().toLowerCase();
  const rows = (parties.data ?? []).filter((p) => !q || p.name.toLowerCase().includes(q));
  const label = side === "customer" ? "Customer owes you" : "You owe the supplier";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor={`opening-date-${side}`} className="text-xs">
            Balances as on
          </Label>
          <Input
            id={`opening-date-${side}`}
            type="date"
            value={asOn}
            onChange={(e) => setDate(e.target.value)}
            className="w-44"
          />
        </div>
        <SearchInput
          aria-label={`Find ${side}`}
          placeholder={`Find ${side}…`}
          value={search}
          onCommit={setSearch}
          className="max-w-xs"
        />
      </div>
      <div className="overflow-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="border-b p-2 font-semibold">
                {side === "customer" ? "Customer" : "Supplier"}
              </th>
              <th className="border-b p-2 text-right font-semibold">Saved</th>
              <th className="border-b p-2 font-semibold">{label} (₹)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const old = existing.data?.get(p.id);
              return (
                <tr key={p.id} className="border-b last:border-0">
                  <td className="p-2 font-medium">{p.name}</td>
                  <td className="p-2 text-right tabular-nums text-muted-foreground">
                    {old ? formatRupees(old.amount) : "—"}
                  </td>
                  <td className="p-2">
                    <Input
                      aria-label={`${label}: ${p.name}`}
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      placeholder={old ? String(old.amount) : "0"}
                      value={typed[p.id] ?? ""}
                      onChange={(e) => setTyped((t) => ({ ...t, [p.id]: e.target.value }))}
                      className="h-8 w-40"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="sticky bottom-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3 shadow-sm md:bottom-4">
        <p className="text-sm">
          Total {side === "customer" ? "owed to you" : "you owe"}:{" "}
          <span className="font-semibold">{formatRupees(Math.round(total * 100) / 100)}</span>
          <span className="text-muted-foreground"> · {changes} change(s) to save</span>
        </p>
        <Button onClick={() => save.mutate()} disabled={!changes || save.isPending}>
          {save.isPending ? "Saving…" : "Save opening balances"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Leave a box empty to keep what is saved. Type 0 to remove an opening balance. Opening
        balances show first on statements and are paid off first in Overdue bills.
      </p>
    </div>
  );
}
