import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
export type PurchaseSearch = {
  q: string;
  type: string;
  status: string;
  sort: string;
  page: number;
  tab: string;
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
      if (search.status === "overdue")
        r = r.gt("pending_amount", 0).lt("due_date", new Date().toISOString().slice(0, 10));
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
