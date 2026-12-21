import { createFileRoute } from "@tanstack/react-router";

import { LocationsWorkspace } from "@/components/stockbook-locations";
import { routeMeta } from "@/lib/stockbook";
import { workspaceSearchSchema } from "@/lib/stockbook-search";

export const Route = createFileRoute("/_authenticated/locations")({
  validateSearch: workspaceSearchSchema,
  head: () => ({
    meta: routeMeta(
      "Managed locations",
      "Keep your customer and supplier city and state dropdowns accurate.",
    ),
  }),
  component: LocationsRoute,
});

function LocationsRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <LocationsWorkspace
      search={search}
      onSearchChange={(next) => void navigate({ search: (previous) => ({ ...previous, ...next }) })}
    />
  );
}
