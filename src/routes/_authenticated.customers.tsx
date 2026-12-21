import { createFileRoute } from "@tanstack/react-router";

import { EntityWorkspace } from "@/components/stockbook-workspace";
import { routeMeta } from "@/lib/stockbook";
import { workspaceSearchSchema } from "@/lib/stockbook-search";

export const Route = createFileRoute("/_authenticated/customers")({
  validateSearch: workspaceSearchSchema,
  head: () => ({
    meta: routeMeta(
      "Customers",
      "Keep customer contacts, tax details, credit terms, and account notes in one place.",
    ),
  }),
  component: CustomersRoute,
});

function CustomersRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <EntityWorkspace
      entity="customers"
      search={search}
      onSearchChange={(next) => void navigate({ search: (previous) => ({ ...previous, ...next }) })}
      onOpenDetail={(recordId) =>
        void navigate({
          to: "/record/$entity/$recordId",
          params: { entity: "customers", recordId },
        })
      }
    />
  );
}
