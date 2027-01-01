import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { EntriesPage } from "@/components/stockbook-entries";
import { routeMeta } from "@/lib/stockbook";
export const Route = createFileRoute("/_authenticated/entries")({
  validateSearch: z.object({
    q: z.coerce.string().default(""),
    item: z.coerce.string().default(""),
    from: z.string().default(""),
    to: z.string().default(""),
    lr: z.string().default(""),
    kind: z.string().default("all"),
    status: z.string().default("active"),
    sort: z.string().default("newest"),
    page: z.number().default(1).catch(1),
  }),
  head: () => ({
    meta: routeMeta("Entries", "Record sales, purchases, payments, returns and stock adjustments."),
  }),
  component: EntriesRoute,
});
function EntriesRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <EntriesPage
      search={search}
      onSearchChange={(next) => void navigate({ search: (prev) => ({ ...prev, ...next }) })}
    />
  );
}
