import { supabase } from "@/integrations/supabase/client";
import { STOCKBOOK_CATEGORIES, STOCKBOOK_UNITS } from "@/lib/stockbook";
import { fetchAllRows } from "@/lib/stockbook-fetch-all";

export type OptionKind = "unit" | "category";
export type ItemOptions = {
  unit: string[];
  category: string[];
  /** How many items use each name. */
  used: Record<OptionKind, ReadonlyMap<string, number>>;
};

const byName = (a: string, b: string) => a.localeCompare(b);

/** Your saved lists, or the starting lists (plus categories already in use) until you change them. */
export function itemOptions(
  saved: { item_units: string[] | null; item_categories: string[] | null } | null,
  items: ReadonlyArray<{ unit: string; category: string }>,
): ItemOptions {
  const used = { unit: new Map<string, number>(), category: new Map<string, number>() };
  for (const i of items)
    for (const kind of ["unit", "category"] as const)
      if (i[kind].trim()) used[kind].set(i[kind], (used[kind].get(i[kind]) ?? 0) + 1);
  return {
    unit: saved?.item_units ?? [...STOCKBOOK_UNITS],
    category: [
      ...(saved?.item_categories ?? new Set([...STOCKBOOK_CATEGORIES, ...used.category.keys()])),
    ].sort(byName),
    used,
  };
}

/** The list with a new name added, or an error in plain words. Units are kept in small letters. */
export function addOption(kind: OptionKind, list: ReadonlyArray<string>, typed: string) {
  const name = kind === "unit" ? typed.trim().toLowerCase() : typed.trim();
  const max = kind === "unit" ? 20 : 40;
  if (!name) return { error: `Type the ${kind} name.` };
  if (name.length > max) return { error: `Keep the name within ${max} letters.` };
  const existing = list.find((o) => o.toLowerCase() === name.toLowerCase());
  return existing ? { name: existing, list: [...list] } : { name, list: [...list, name] };
}

export async function loadItemOptions() {
  const [saved, items] = await Promise.all([
    supabase.from("company_settings").select("item_units,item_categories").maybeSingle(),
    fetchAllRows((from, to) =>
      supabase
        .from("items")
        .select("unit,category")
        .is("deleted_at", null)
        .order("id")
        .range(from, to),
    ),
  ]);
  if (saved.error) throw saved.error;
  return itemOptions(saved.data, items);
}

export async function saveItemOptions(ownerId: string, kind: OptionKind, list: string[]) {
  const r = await supabase.from("company_settings").upsert({
    owner_id: ownerId,
    ...(kind === "unit" ? { item_units: list } : { item_categories: list }),
  });
  if (r.error) throw r.error;
}

/** Moves every item in one category to another, before the old one is removed. */
export async function moveCategory(from: string, to: string) {
  const r = await supabase
    .from("items")
    .update({ category: to })
    .eq("category", from)
    .is("deleted_at", null);
  if (r.error) throw r.error;
}
