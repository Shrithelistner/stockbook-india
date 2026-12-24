import { createFileRoute } from "@tanstack/react-router";
import { OpeningBalancesPage } from "@/components/stockbook-opening-balances";
import { routeMeta } from "@/lib/stockbook";

export const Route = createFileRoute("/_authenticated/opening-balances")({
  head: () => ({
    meta: routeMeta("Opening balances", "Customer and supplier balances on the day you start."),
  }),
  component: OpeningBalancesPage,
});
