import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { indiaToday } from "@/lib/stockbook-entries";
export type PurchaseSearch = {
  q: string;
  type: string;
  status: string;
  sort: string;
  page: number;
  tab: string;
  restock?: string | undefined;
  restock_supplier?: string | undefined;
};
export function purchaseQueryOptions(search: PurchaseSearch) {
  return queryOptions({
    queryKey: ["stockbook", "purchases", search],
    queryFn: async () => {
      let r = supabase.from("purchase_summary").select("*", { count: "exact" });
      r = search.status === "archived" ? r.not("deleted_at", "is", null) : r.is("deleted_at", null);
      if (search.type === "indian" || search.type === "import")
        r = r.eq("purchase_type", search.type);
      const q = search.q.replace(/[%,()\\]/g, "").trim();
      if (q) r = r.or(`supplier_name.ilike.%${q}%,notes.ilike.%${q}%`);
      if (search.status === "pending") r = r.gt("pending_amount", 0);
      if (search.status === "paid") r = r.lte("pending_amount", 0);
      if (search.status === "overdue") r = r.gt("pending_amount", 0).lt("due_date", indiaToday());
      r = r
        .order(
          search.sort === "due"
            ? "due_date"
            : search.sort === "amount"
              ? "invoice_amount"
              : "purchase_date",
          { ascending: search.sort === "oldest" || search.sort === "due", nullsFirst: false },
        )
        .order("created_at", { ascending: false })
        .order("id");
      const page = Math.max(1, Math.floor(search.page));
      const result = await r.range((page - 1) * 25, page * 25 - 1);
      if (result.error) throw result.error;
      return { rows: result.data, count: result.count ?? 0 };
    },
  });
}

export type PurchaseTotalsRow = {
  invoice_amount: number | null;
  extra_total: number | null;
  amount_paid: number | null;
  pending_amount: number | null;
  due_date: string | null;
};

/** Same totals the (never applied) stockbook_purchase_stats function was meant to return. */
export function summarisePurchases(rows: ReadonlyArray<PurchaseTotalsRow>, today: string) {
  let invoice_total = 0,
    landed_total = 0,
    paid_total = 0,
    pending_total = 0,
    overdue_count = 0;
  for (const r of rows) {
    const invoice = Number(r.invoice_amount ?? 0);
    const pending = Number(r.pending_amount ?? 0);
    invoice_total += invoice;
    landed_total += invoice + Number(r.extra_total ?? 0);
    paid_total += Number(r.amount_paid ?? 0);
    pending_total += pending;
    if (r.due_date && r.due_date < today && pending > 0) overdue_count += 1;
  }
  return { invoice_total, landed_total, paid_total, pending_total, overdue_count };
}
