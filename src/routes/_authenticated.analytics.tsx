import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsPage } from "@/components/stockbook-analytics";
import { OwnerLock } from "@/components/stockbook-owner-lock";
import { routeMeta } from "@/lib/stockbook";

export const Route = createFileRoute("/_authenticated/analytics")({
  head: () => ({
    meta: routeMeta("Analytics", "Owner-only profit by customer, item, city, state and period."),
  }),
  component: () => (
    <OwnerLock title="Analytics">
      <AnalyticsPage />
    </OwnerLock>
  ),
});
