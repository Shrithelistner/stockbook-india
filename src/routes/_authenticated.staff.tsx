import { createFileRoute } from "@tanstack/react-router";
import { StaffWorkspace } from "@/components/stockbook-staff";
import { routeMeta } from "@/lib/stockbook";
export const Route = createFileRoute("/_authenticated/staff")({
  head: () => ({
    meta: routeMeta(
      "Staff workspace",
      "Stock quantities and customer names for your trading team.",
    ),
  }),
  component: StaffWorkspace,
});
