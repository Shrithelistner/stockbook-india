import { createFileRoute } from "@tanstack/react-router";

import { ActivityWorkspace } from "@/components/stockbook-activity";
import { routeMeta } from "@/lib/stockbook";
import { workspaceSearchSchema } from "@/lib/stockbook-search";

export const Route = createFileRoute("/_authenticated/activity")({
  validateSearch: workspaceSearchSchema,
  head: () => ({
    meta: routeMeta(
      "Activity log",
      "A clear, private history of changes made to your business records.",
    ),
  }),
  component: ActivityRoute,
});

function ActivityRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ActivityWorkspace
      search={search}
      onSearchChange={(next) => void navigate({ search: (previous) => ({ ...previous, ...next }) })}
    />
  );
}
