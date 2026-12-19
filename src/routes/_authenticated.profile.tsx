import { createFileRoute } from "@tanstack/react-router";

import { ProfileWorkspace } from "@/components/stockbook-profile";
import { routeMeta } from "@/lib/stockbook";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: routeMeta(
      "Account settings",
      "Manage the name and preferences on your private StockBook profile.",
    ),
  }),
  component: ProfileWorkspace,
});
