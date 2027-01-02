import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type TeamMember = { user_id: string; name: string; role: string };
export type TeamNames = ReadonlyMap<string, TeamMember>;

/** Names of the owner and staff. Staff may not read user_roles, so this is a name-only function. */
export async function loadTeamNames(): Promise<TeamMember[]> {
  // Cast: the generated types learn about this function only after the database is updated.
  const r = await (supabase as unknown as SupabaseClient).rpc("stockbook_team_names");
  if (r.error) throw r.error;
  return r.data as TeamMember[];
}

type Added = { created_by: string | null; created_at: string | null };

/**
 * Who added an entry, e.g. "you" or "Ravi". A bill can have items added later by someone else, so
 * everyone is named, first person first. Empty while the names are not known.
 */
export function addedByText(rows: ReadonlyArray<Added>, team: TeamNames, userId: string) {
  if (!team.size) return "";
  const people = [...rows]
    .sort((a, b) => Date.parse(a.created_at ?? "") - Date.parse(b.created_at ?? ""))
    .map((row) => row.created_by)
    .filter((id): id is string => Boolean(id));
  return [...new Set(people)]
    .map((id) => {
      if (id === userId) return "you";
      const member = team.get(id);
      return member?.name || (member?.role === "owner" ? "the owner" : "a staff member");
    })
    .join(" and ");
}

export function addedAtText(createdAt: string) {
  return new Date(createdAt).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
