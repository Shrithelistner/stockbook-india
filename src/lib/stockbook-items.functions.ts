import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { deleteUnusedItem } from "@/lib/stockbook-delete-item";

export const deleteItemForGood = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const membership = await context.supabase
      .from("user_roles")
      .select("role,enabled")
      .eq("user_id", context.userId)
      .single();
    if (membership.error || membership.data.role !== "owner" || !membership.data.enabled)
      throw new Error("Owner access required.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await deleteUnusedItem(context.supabase, supabaseAdmin, data.id);
    return { id: data.id };
  });
