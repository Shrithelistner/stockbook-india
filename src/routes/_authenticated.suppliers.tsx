import { createFileRoute } from "@tanstack/react-router";

import { EntityWorkspace } from "@/components/stockbook-workspace";
import { routeMeta } from "@/lib/stockbook";
import { workspaceSearchSchema } from "@/lib/stockbook-search";

export const Route = createFileRoute("/_authenticated/suppliers")({
  validateSearch: workspaceSearchSchema,
  head: () => ({
    meta: routeMeta(
      "Suppliers",
      "Keep your supplier contacts, locations, GST details, and notes close at hand.",
    ),
  }),
  component: SuppliersRoute,
});

function SuppliersRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <EntityWorkspace
      entity="suppliers"
      search={search}
      onSearchChange={(next) => void navigate({ search: (previous) => ({ ...previous, ...next }) })}
      onOpenDetail={(recordId) =>
        void navigate({
          to: "/record/$entity/$recordId",
          params: { entity: "suppliers", recordId },
        })
      }
    />
  );
}
