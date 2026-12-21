import { createFileRoute } from "@tanstack/react-router";
import { SalesAssistPage } from "@/components/stockbook-sales-assist";
import { OwnerLock } from "@/components/stockbook-owner-lock";
import { routeMeta } from "@/lib/stockbook";

export const Route = createFileRoute("/_authenticated/sales-assist")({
  head: () => ({
    meta: routeMeta(
      "Sales Assist",
      "Owner-only reorder reminders, customer history and item buyers.",
    ),
  }),
  component: () => (
    <OwnerLock title="Sales Assist">
      <SalesAssistPage />
    </OwnerLock>
  ),
});
