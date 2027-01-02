import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/stockbook-fetch-all";
import type { AnalyticsEntry } from "@/lib/stockbook-analytics";
import { withRoundOffs } from "@/lib/stockbook-round-off";
import { saleUnitCosts } from "@/lib/stockbook-sale-cost";

/**
 * Everything the owner-only Analytics and Sales Assist screens need, in one load.
 * Every table here is owner-readable only (RLS), so staff get errors or empty results.
 */
export type OwnerData = Awaited<ReturnType<typeof loadOwnerData>>;

export async function loadOwnerData() {
  const [
    entries,
    snapshots,
    customers,
    items,
    cities,
    states,
    purchases,
    purchaseLines,
    salesmen,
    company,
    itemOpenings,
    itemCosts,
    lateCharges,
    lateChargeSplits,
  ] = await Promise.all([
    fetchAllRows<AnalyticsEntry & { rate: number; landed_expense: number; notes: string }>(
      (from, to) =>
        supabase
          .from("trading_entries")
          .select(
            "id,kind,item_id,customer_id,supplier_id,quantity,rate,landed_expense,total_amount,payment_amount,direction,created_at,notes,entry_date,salesman_id,bill_no,with_gst,gst_rate,gst_amount,charge_type,is_opening",
          )
          .is("deleted_at", null)
          .order("id")
          .range(from, to),
    ),
    fetchAllRows<{ entry_id: string; unit_cost: number }>((from, to) =>
      supabase
        .from("sale_cost_snapshots")
        .select("entry_id,unit_cost")
        .order("entry_id")
        .range(from, to),
    ),
    fetchAllRows<{
      id: string;
      name: string;
      phone: string;
      city_id: string;
      state_id: string;
      credit_days: number;
      credit_limit: number;
      deleted_at: string | null;
    }>((from, to) =>
      supabase
        .from("customers")
        .select("id,name,phone,city_id,state_id,credit_days,credit_limit,deleted_at")
        .order("id")
        .range(from, to),
    ),
    fetchAllRows<{
      id: string;
      name: string;
      category: string;
      unit: string;
      deleted_at: string | null;
    }>((from, to) =>
      supabase.from("items").select("id,name,category,unit,deleted_at").order("id").range(from, to),
    ),
    fetchAllRows<{ id: string; name: string }>((from, to) =>
      supabase.from("cities").select("id,name").order("id").range(from, to),
    ),
    fetchAllRows<{ id: string; name: string }>((from, to) =>
      supabase.from("states").select("id,name").order("id").range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from("purchase_summary")
        .select(
          "id,purchase_date,created_at,invoice_amount,extra_total,supplier_id,supplier_name,purchase_type",
        )
        .is("deleted_at", null)
        .order("id")
        .range(from, to),
    ),
    fetchAllRows<{
      id: string;
      purchase_id: string;
      item_id: string;
      base_amount: number;
      allocated_extra: number;
      quantity: number;
      rate: number;
    }>((from, to) =>
      supabase
        .from("purchase_lines")
        .select("id,purchase_id,item_id,base_amount,allocated_extra,quantity,rate")
        .is("deleted_at", null)
        .order("id")
        .range(from, to),
    ),
    fetchAllRows<{ id: string; name: string }>((from, to) =>
      supabase.from("salesmen").select("id,name").order("id").range(from, to),
    ),
    supabase.from("company_settings").select("state_id").maybeSingle(),
    // For the cost of each sale. Deleted items stay in, because their old sales still count.
    fetchAllRows<{ id: string; opening_stock: number; created_at: string }>((from, to) =>
      supabase.from("items").select("id,opening_stock,created_at").order("id").range(from, to),
    ),
    fetchAllRows<{ item_id: string; opening_cost: number }>((from, to) =>
      supabase.from("item_costs").select("item_id,opening_cost").order("item_id").range(from, to),
    ),
    fetchAllRows<{ id: string; created_at: string }>((from, to) =>
      supabase
        .from("purchase_charge_additions")
        .select("id,created_at")
        .is("deleted_at", null)
        .order("id")
        .range(from, to),
    ),
    fetchAllRows<{ id: string; addition_id: string; line_id: string; amount: number }>((from, to) =>
      supabase
        .from("purchase_charge_splits")
        .select("id,addition_id,line_id,amount")
        .order("id")
        .range(from, to),
    ),
  ]);
  if (company.error) throw company.error;
  return {
    entries: withRoundOffs(entries),
    saleUnitCost: saleUnitCosts(
      {
        entries,
        items: itemOpenings,
        itemCosts,
        purchases,
        purchaseLines,
        lateCharges,
        lateChargeSplits,
      },
      new Map(snapshots.map((s) => [s.entry_id, Number(s.unit_cost)])),
    ),
    customers: new Map(customers.filter((c) => !c.deleted_at).map((c) => [c.id, c])),
    items: new Map(items.filter((i) => !i.deleted_at).map((i) => [i.id, i])),
    // With archived ones: their old sales still need a name, and a state for CGST/SGST or IGST.
    allCustomers: new Map(customers.map((c) => [c.id, c])),
    allItems: new Map(items.map((i) => [i.id, i])),
    cities: new Map(cities.map((c) => [c.id, c.name])),
    states: new Map(states.map((s) => [s.id, s.name])),
    salesmen: new Map(salesmen.map((m) => [m.id, m.name])),
    companyStateId: company.data?.state_id ?? null,
    purchases,
    purchaseLines,
    itemOpenings,
  };
}

export function downloadCsv(filename: string, csv: string) {
  // BOM so Excel opens rupee symbols and Hindi names correctly.
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Shared by Analytics and Sales Assist so the data loads once. */
export function ownerDataQuery() {
  return { queryKey: ["stockbook", "owner-data"], queryFn: loadOwnerData, staleTime: 60_000 };
}
