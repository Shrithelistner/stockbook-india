import { createFileRoute } from "@tanstack/react-router";
import { StockInsightsPage } from "@/components/stockbook-stock-insights";
import { OwnerLock } from "@/components/stockbook-owner-lock";
import { routeMeta } from "@/lib/stockbook";

export const Route = createFileRoute("/_authenticated/stock-insights")({
  head: () => ({
    meta: routeMeta("Stock insights", "Purchase planner, slow-moving stock and low-margin items."),
  }),
  component: () => (
    <OwnerLock title="Stock insights">
      <StockInsightsPage />
    </OwnerLock>
  ),
});
