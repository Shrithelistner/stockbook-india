import { createFileRoute } from "@tanstack/react-router";

import { DashboardPage } from "@/components/stockbook-dashboard";
import { routeMeta } from "@/lib/stockbook";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: routeMeta(
      "Overview",
      "A clear overview of your catalogue, stock, and trading relationships.",
    ),
  }),
  component: DashboardPage,
});
