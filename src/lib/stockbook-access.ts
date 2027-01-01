import { supabase } from "@/integrations/supabase/client";
export const staffPermissions = [
  "sales",
  "purchases",
  "payments",
  "returns",
  "adjustments",
  "discounts",
  "write_offs",
  "balance_adjustments",
  "edit_own",
  "delete_own",
] as const;
export type StaffPermission = (typeof staffPermissions)[number];
/**
 * Staff look up one customer or supplier at a time. They never get the whole list, because that
 * shows how many customers and suppliers the business has. The owner can always browse everything.
 */
export function canListParties(owner: boolean, query: string) {
  return owner || query.trim().length >= 2;
}
export async function loadAccess() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  const result = await supabase
    .from("user_roles")
    .select("user_id,owner_id,role,enabled,permissions")
    .eq("user_id", user.id)
    .maybeSingle();
  if (result.error) throw result.error;
  return result.data;
}
export function financialYearLabel(start: number) {
  return `1 April ${start} – 31 March ${start + 1}`;
}
