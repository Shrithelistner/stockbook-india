import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const createStaffLogin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      email: z.string().email(),
      password: z.string().min(12).max(128),
      name: z.string().trim().min(1).max(120),
    }),
  )
  .handler(async ({ data, context }) => {
    const membership = await context.supabase
      .from("user_roles")
      .select("role,enabled")
      .eq("user_id", context.userId)
      .single();
    if (membership.error || membership.data.role !== "owner" || !membership.data.enabled)
      throw new Error("Owner access required.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { display_name: data.name },
    });
    if (result.error || !result.data.user)
      throw new Error(result.error?.message ?? "Could not create staff login.");
    const assigned = await supabaseAdmin
      .from("user_roles")
      .insert({
        user_id: result.data.user.id,
        owner_id: context.userId,
        role: "staff",
        email: data.email,
        display_name: data.name,
      });
    if (assigned.error) {
      await supabaseAdmin.auth.admin.deleteUser(result.data.user.id);
      throw new Error("Could not assign staff access. The login was not retained.");
    }
    return { id: result.data.user.id };
  });
