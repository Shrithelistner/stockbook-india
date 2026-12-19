import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
export const staffPermissions = [
  "sales",
  "purchases",
  "payments",
  "returns",
  "adjustments",
  "edit_own",
  "delete_own",
] as const;
export type StaffPermission = (typeof staffPermissions)[number];

async function loadAccessFor(userId: string) {
  const result = await supabase
    .from("user_roles")
    .select("user_id,owner_id,role,enabled,permissions")
    .eq("user_id", userId)
    .maybeSingle();
  if (result.error) throw result.error;
  return result.data;
}

/**
 * Shared, cached membership lookup. The route guard, the shell and the entries page all
 * read the same cache entry, so a navigation no longer costs extra auth or database
 * round trips. Row-level security still enforces access on every data request.
 */
export function accessQueryOptions(userId: string | undefined) {
  return queryOptions({
    queryKey: ["stockbook", "access", userId] as const,
    enabled: Boolean(userId),
    staleTime: 60_000,
    queryFn: () => loadAccessFor(userId ?? ""),
  });
}

export async function loadAccess() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return loadAccessFor(user.id);
}
export function financialYearLabel(start: number) {
  return `1 April ${start} – 31 March ${start + 1}`;
}
