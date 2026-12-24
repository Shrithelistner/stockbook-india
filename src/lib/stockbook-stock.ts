import { supabase } from "@/integrations/supabase/client";

const STAFF_PAGE = 25;

/** Every active item with its stock now and average cost (the stock function returns 25 at a time). */
export async function loadStock() {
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
