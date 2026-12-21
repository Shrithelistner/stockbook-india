import { createFileRoute } from "@tanstack/react-router";

import { EntityWorkspace } from "@/components/stockbook-workspace";
import { routeMeta } from "@/lib/stockbook";
import { workspaceSearchSchema } from "@/lib/stockbook-search";

export const Route = createFileRoute("/_authenticated/items")({
  validateSearch: workspaceSearchSchema,
  head: () => ({
    meta: routeMeta(
      "Items",
      "Manage your wholesale catalogue, optional reference prices, opening costs, stock value, and low-stock alerts.",
    ),
  }),
  component: ItemsRoute,
});

function ItemsRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <EntityWorkspace
      entity="items"
      search={search}
      onSearchChange={(next) => void navigate({ search: (previous) => ({ ...previous, ...next }) })}
      onOpenDetail={(recordId) =>
        void navigate({ to: "/record/$entity/$recordId", params: { entity: "items", recordId } })
      }
    />
  );
}
