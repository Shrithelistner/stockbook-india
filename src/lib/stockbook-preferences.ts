import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

/**
 * Per-user settings kept in profiles.preferences (readable and writable only by that user, by RLS).
 * Always merge: other screens keep their own keys here (tips, Analytics PIN, Sales Assist).
 */
export type Preferences = Record<string, unknown>;

export function asPreferences(value: unknown): Preferences {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Preferences)
    : {};
}

export async function loadPreferences(userId: string): Promise<Preferences> {
  const { data, error } = await supabase
    .from("profiles")
    .select("preferences")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return asPreferences(data?.preferences);
}

/** Reads the latest preferences, applies `change`, and saves the merged result. */
export async function updatePreferences(
  userId: string,
  change: (current: Preferences) => Preferences,
  displayName?: string,
): Promise<Preferences> {
  const current = await loadPreferences(userId);
  const next = change(current);
  const row: { user_id: string; preferences: NonNullable<Json>; display_name?: string } = {
    user_id: userId,
    preferences: next as NonNullable<Json>,
  };
  if (displayName !== undefined) row.display_name = displayName;
  const { error } = await supabase.from("profiles").upsert(row, { onConflict: "user_id" });
  if (error) throw error;
  return next;
}
