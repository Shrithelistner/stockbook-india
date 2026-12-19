import { createFileRoute } from "@tanstack/react-router";
import { CompanySettingsPage } from "@/components/stockbook-admin";
import { routeMeta } from "@/lib/stockbook";
export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: routeMeta(
      "Business settings",
      "Manage your company profile, GST and April-to-March financial year.",
    ),
  }),
  component: CompanySettingsPage,
});
