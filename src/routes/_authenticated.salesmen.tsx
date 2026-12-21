import { createFileRoute } from "@tanstack/react-router";

import { EntityWorkspace } from "@/components/stockbook-workspace";
import { routeMeta } from "@/lib/stockbook";
import { workspaceSearchSchema } from "@/lib/stockbook-search";

export const Route = createFileRoute("/_authenticated/salesmen")({
  validateSearch: workspaceSearchSchema,
  head: () => ({
    meta: routeMeta("Sales team", "Manage the people who represent your business and customers."),
  }),
  component: SalesmenRoute,
});

function SalesmenRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <EntityWorkspace
      entity="salesmen"
      search={search}
      onSearchChange={(next) => void navigate({ search: (previous) => ({ ...previous, ...next }) })}
      onOpenDetail={(recordId) =>
        void navigate({ to: "/record/$entity/$recordId", params: { entity: "salesmen", recordId } })
      }
    />
  );
}
