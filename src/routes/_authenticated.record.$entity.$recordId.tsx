import { createFileRoute } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { StockbookRecordDetail } from "@/components/stockbook-record-detail";
import { routeMeta, type StockbookEntity } from "@/lib/stockbook";

const entityNames: readonly string[] = ["items", "customers", "suppliers", "salesmen"];

function isStockbookEntity(value: string): value is StockbookEntity {
  return entityNames.some((name) => name === value);
}

export const Route = createFileRoute("/_authenticated/record/$entity/$recordId")({
  head: () => ({
    meta: routeMeta("Record details", "Review a business record and its edit history."),
  }),
  component: RecordDetailPage,
});

function RecordDetailPage() {
  const { entity: rawEntity, recordId } = Route.useParams();
  const navigate = Route.useNavigate();
  if (!isStockbookEntity(rawEntity))
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-border bg-card p-7 text-center">
        <h1 className="font-display text-xl font-bold">This record type isn’t available.</h1>
        <Button className="mt-4" onClick={() => void navigate({ to: "/dashboard" })}>
          Back to overview
        </Button>
      </div>
    );

  const entity = rawEntity;
  const listSearch = {
    q: "",
    status: "all",
    category: "all",
    sort: "name",
    direction: "asc",
    page: 1,
    view: "cities",
  } as const;
  const navigateToList = (name?: string) => {
    const search = { ...listSearch, q: name ?? "" };
    if (entity === "items") return void navigate({ to: "/items", search });
    if (entity === "customers") return void navigate({ to: "/customers", search });
    if (entity === "suppliers") return void navigate({ to: "/suppliers", search });
    return void navigate({ to: "/salesmen", search });
  };

  return (
    <StockbookRecordDetail
      entity={entity}
      recordId={recordId}
      onBack={() => navigateToList()}
      onEdit={navigateToList}
    />
  );
}
