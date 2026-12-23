import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";
import { loadAccess } from "@/lib/stockbook-access";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) throw redirect({ to: "/auth" });
    const membership = await loadAccess();
    if (!membership?.enabled) throw redirect({ to: "/auth" });
    if (
      membership.role === "staff" &&
      !["/staff", "/entries", "/purchases", "/stock-count"].includes(location.pathname)
    )
      throw redirect({ to: "/staff" });
    if (membership.role === "owner" && location.pathname === "/staff")
      throw redirect({ to: "/dashboard" });
    return { signedInUserId: user.id };
  },
  component: () => <Outlet />,
});
