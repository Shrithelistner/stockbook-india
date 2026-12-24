import { createFileRoute, type ErrorComponentProps } from "@tanstack/react-router";
import { z } from "zod";
import { PurchasesPage } from "@/components/stockbook-purchases";
import { purchaseQueryOptions } from "@/lib/stockbook-purchase-data";
import { routeMeta } from "@/lib/stockbook";
export const Route = createFileRoute("/_authenticated/purchases")({
  validateSearch: z.object({
    q: z.string().default(""),
    type: z.string().default("all"),
    status: z.string().default("active"),
    sort: z.string().default("newest"),
    page: z.number().default(1).catch(1),
    tab: z.string().default("purchases"),
    /**
     * Start a new purchase with these lines: "itemId" or "itemId:qty:rate", comma separated
     * (from "Buy more" on a low-stock item, or the reorder list).
     */
    restock: z.string().optional(),
    /** Supplier for that new purchase (from the reorder list). */
    restock_supplier: z.string().optional(),
  }),
  loaderDeps: ({ search: { restock: _restock, restock_supplier: _supplier, ...search } }) => search,
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(purchaseQueryOptions(deps)).then(() => undefined),
  head: () => ({
    meta: routeMeta(
      "Purchases",
      "Indian and Import purchases, landed costs, supplier dues and automatic stock valuation.",
    ),
  }),
  errorComponent: ({ error }: ErrorComponentProps) => (
    <div role="alert" className="p-6">
      Purchases could not load. {error instanceof Error ? error.message : "Please try again."}
    </div>
  ),
  notFoundComponent: () => <p>Purchase not found.</p>,
  component: PurchaseRoute,
});
function PurchaseRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <PurchasesPage
      search={search}
      onSearchChange={(next) => void navigate({ search: (prev) => ({ ...prev, ...next }) })}
    />
  );
}
