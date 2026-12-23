import { createFileRoute } from "@tanstack/react-router";
import { StockCountPage } from "@/components/stockbook-stock-count";
import { routeMeta } from "@/lib/stockbook";

export const Route = createFileRoute("/_authenticated/stock-count")({
  head: () => ({
    meta: routeMeta(
      "Stock count",
      "Count stock on the shelf and record differences with a reason.",
    ),
  }),
  component: StockCountPage,
});
