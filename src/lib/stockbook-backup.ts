import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/stockbook-fetch-all";
import { toCsv } from "@/lib/stockbook-analytics";
import { makeZip } from "@/lib/stockbook-zip";

/** Every business table, including archived rows, so nothing is lost. Owner only (RLS). */
export const backupTables = [
  "items",
  "item_costs",
  "customers",
  "suppliers",
  "salesmen",
  "cities",
  "states",
  "trading_entries",
  "sale_cost_snapshots",
  "purchases",
  "purchase_lines",
  "purchase_charge_additions",
  "purchase_charge_splits",
  "purchase_payments",
  "company_settings",
  "user_roles",
  "profiles",
  "saved_views",
  "activity_log",
] as const;

/** The PIN is stored scrambled but is short enough to be guessed, so it never goes in the file. */
function withoutPin(row: Record<string, unknown>) {
  const preferences = row["preferences"];
  if (!preferences || typeof preferences !== "object" || Array.isArray(preferences)) return row;
  const kept = Object.fromEntries(Object.entries(preferences).filter(([k]) => k !== "owner_pin"));
  return { ...row, preferences: kept };
}

export function rowsToCsv(rows: ReadonlyArray<Record<string, unknown>>) {
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return toCsv(
    columns,
    rows.map((r) =>
      columns.map((c) => {
        const v = r[c];
        return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
      }),
    ),
  );
}

export async function buildBackup(onProgress?: (table: string) => void) {
  const files: { name: string; content: string }[] = [];
  const counts: Record<string, number> = {};
  for (const table of backupTables) {
    onProgress?.(table);
    // Order by the table's own key so paging is stable.
    const key =
      table === "item_costs"
        ? "item_id"
        : table === "sale_cost_snapshots"
          ? "entry_id"
          : table === "company_settings"
            ? "owner_id"
            : table === "user_roles" || table === "profiles"
              ? "user_id"
              : "id";
    const loaded = await fetchAllRows<Record<string, unknown>>(
      (from, to) => supabase.from(table).select("*").order(key).range(from, to),
      500_000,
    );
    const rows = table === "profiles" ? loaded.map(withoutPin) : loaded;
    counts[table] = rows.length;
    // BOM so Excel shows rupee symbols and Hindi names correctly.
    files.push({ name: `${table}.csv`, content: "\uFEFF" + rowsToCsv(rows) });
  }
  const stamp = new Date().toISOString();
  files.unshift({
    name: "README.txt",
    content: [
      "StockBook backup",
      `Made: ${stamp}`,
      "",
      "One CSV file per table. Open them in Excel or Google Sheets.",
      "Keep this file somewhere safe, such as Google Drive.",
      "Your owner PIN is not in this file, for safety.",
      "",
      ...Object.entries(counts).map(([t, n]) => `${t}: ${n} rows`),
    ].join("\r\n"),
  });
  return { blob: makeZip(files), counts };
}
