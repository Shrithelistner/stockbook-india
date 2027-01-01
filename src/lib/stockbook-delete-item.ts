import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Client = SupabaseClient<Database>;

/**
 * How many sale, purchase, return and adjustment lines name this item. Deleted entries count too:
 * they can be restored, so their item must stay.
 */
export async function countItemUses(db: Client, itemId: string) {
  const [entries, purchases] = await Promise.all([
    db.from("trading_entries").select("id", { count: "exact" }).eq("item_id", itemId).limit(1),
    db.from("purchase_lines").select("id", { count: "exact" }).eq("item_id", itemId).limit(1),
  ]);
  if (entries.error) throw entries.error;
  if (purchases.error) throw purchases.error;
  return (entries.count ?? 0) + (purchases.count ?? 0);
}

/**
 * Removes an unused item for good. `user` is the signed-in owner (row rules apply); `admin` is the
 * server's key, because nobody may delete rows with their own login. Call only after checking that
 * the person is an active owner.
 */
export async function deleteUnusedItem(user: Client, admin: Client, itemId: string) {
  // Read with the owner's own login, so another business's item is never found.
  const item = await user.from("items").select("*").eq("id", itemId).maybeSingle();
  if (item.error) throw new Error(item.error.message);
  if (!item.data) throw new Error("This item is not there any more.");
  const used = "This item is used in your entries, so it cannot be deleted. Archive it instead.";
  if (await countItemUses(user, itemId)) throw new Error(used);

  const setArchived = async (deleted_at: string | null) => {
    const r = await user.from("items").update({ deleted_at }).eq("id", itemId);
    if (r.error) throw new Error(r.error.message);
  };
  // Archive first: the database accepts no new entry for an archived item, so nobody can start
  // using it between the check and the delete.
  const wasArchived = item.data.deleted_at !== null;
  if (!wasArchived) await setArchived(new Date().toISOString());
  if (await countItemUses(user, itemId)) {
    if (!wasArchived) await setArchived(null);
    throw new Error(used);
  }

  const cost = await admin.from("item_costs").delete().eq("item_id", itemId).select("*");
  if (cost.error) throw new Error(cost.error.message);
  const gone = await admin.from("items").delete().eq("id", itemId).select("id");
  if (gone.error || !gone.data.length) {
    // Put the opening cost back, so an item that stays keeps its cost.
    if (cost.data[0]) await user.from("item_costs").insert(cost.data[0]);
    if (!wasArchived) await setArchived(null);
    throw new Error("The item could not be deleted. Nothing was changed.");
  }
  // Keep a line in Activity. The item is already gone, so a failure here is not shown as an error.
  await admin.from("activity_log").insert({
    entity_type: "items",
    record_id: itemId,
    action: "update",
    actor_id: item.data.created_by,
    record_owner_id: item.data.created_by,
    created_by: item.data.created_by,
    old_values: item.data,
    new_values: { ...item.data, deleted_forever: true },
  });
}
