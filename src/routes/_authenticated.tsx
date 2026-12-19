import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";
import { accessQueryOptions } from "@/lib/stockbook-access";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location, context }) => {
    // getSession() reads the locally stored (auto-refreshed) session instead of calling the
    // auth server on every navigation. The membership query below runs with that JWT, so an
    // invalid session still fails at the database and redirects to sign-in.
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) throw redirect({ to: "/auth" });
    const membership = await context.queryClient
      .ensureQueryData(accessQueryOptions(user.id))
      .catch(() => null);
    if (!membership?.enabled) throw redirect({ to: "/auth" });
    if (membership.role === "staff" && !["/staff", "/entries"].includes(location.pathname))
      throw redirect({ to: "/staff" });
    if (membership.role === "owner" && location.pathname === "/staff")
      throw redirect({ to: "/dashboard" });
    return { signedInUserId: user.id };
  },
  component: () => <Outlet />,
});
