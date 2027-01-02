import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ArrowLeft,
  Archive,
  BadgeCheck,
  Boxes,
  Clock3,
  MapPin,
  PackageOpen,
  ShieldCheck,
  Store,
  UsersRound,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ItemColourStock } from "@/components/stockbook-colours";
import { contactText } from "@/lib/stockbook-contacts";
import { useOwnerUnlocked } from "@/hooks/use-owner-unlocked";
import { useSalesAssistSettings } from "@/hooks/use-sales-assist-settings";
import { alertText } from "@/lib/stockbook-sales-assist";
import { ContactLockButton } from "@/components/stockbook-contact-lock";
import { supabase } from "@/integrations/supabase/client";
import {
  calculateStockValue,
  formatIndianNumber,
  formatRupees,
  formatUnit,
  type StockbookEntity,
} from "@/lib/stockbook";

type ActivityRow = {
  id: string;
  action: string;
  created_at: string;
  old_values: unknown;
  new_values: unknown;
};
type EntityRow = Record<string, unknown> & {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};
type DetailData = {
  record: EntityRow;
  history: ActivityRow[];
  cityName: string;
  stateName: string;
  salesmanName: string;
};
const database = supabase as unknown as SupabaseClient;

function valueText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function valueNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function optionalRupees(value: unknown): string {
  return value === null || value === undefined || value === ""
    ? "Not set"
    : formatRupees(valueNumber(value));
}

export function StockbookRecordDetail({
  entity,
  recordId,
  onBack,
  onEdit,
}: {
  entity: StockbookEntity;
  recordId: string;
  onBack: () => void;
  onEdit: (name: string) => void;
}) {
  const party = entity === "customers" || entity === "suppliers";
  const unlocked = useOwnerUnlocked();
  const reminders = useSalesAssistSettings(entity === "customers").settings;
  const showContacts = !party || unlocked;
  const detail = useQuery({
    queryKey: ["stockbook", "detail", entity, recordId],
    queryFn: async (): Promise<DetailData | null> => {
      const { data: rawRecord, error: recordError } = await database
        .from(entity === "items" ? "items_catalogue" : entity)
        .select("*")
        .eq("id", recordId)
        .maybeSingle();
      if (recordError) throw recordError;
      if (!rawRecord) return null;
      const record = rawRecord as unknown as EntityRow;
      const [historyResult, cityResult, stateResult, salesmanResult] = await Promise.all([
        supabase
          .from("activity_log")
          .select("id,action,created_at,old_values,new_values")
          .eq("entity_type", entity)
          .eq("record_id", recordId)
          .order("created_at", { ascending: false })
          .limit(10),
        entity === "customers" || entity === "suppliers"
          ? supabase
              .from("cities")
              .select("name")
              .eq("id", valueText(record["city_id"]))
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        entity === "customers" || entity === "suppliers"
          ? supabase
              .from("states")
              .select("name")
              .eq("id", valueText(record["state_id"]))
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        entity === "customers" && valueText(record["default_salesman"])
          ? supabase
              .from("salesmen")
              .select("name")
              .eq("id", valueText(record["default_salesman"]))
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);
      const error =
        historyResult.error ?? cityResult.error ?? stateResult.error ?? salesmanResult.error;
      if (error) throw error;
      return {
        record,
        history: historyResult.data ?? [],
        cityName: valueText(cityResult.data?.name),
        stateName: valueText(stateResult.data?.name),
        salesmanName: valueText(salesmanResult.data?.name),
      };
    },
  });

  const record = detail.data?.record;
  const cityName = detail.data?.cityName ?? "";
  const stateName = detail.data?.stateName ?? "";
  const salesmanName = detail.data?.salesmanName ?? "";
  const history = detail.data?.history ?? [];
  const title =
    entity === "items"
      ? "Item details"
      : entity === "customers"
        ? "Customer details"
        : entity === "suppliers"
          ? "Supplier details"
          : "Sales team details";
  const icon =
    entity === "items" ? (
      <Boxes className="size-5" />
    ) : entity === "customers" ? (
      <UsersRound className="size-5" />
    ) : entity === "suppliers" ? (
      <Store className="size-5" />
    ) : (
      <BadgeCheck className="size-5" />
    );
  const stockValue =
    entity === "items" && record
      ? calculateStockValue([
          {
            opening_stock: valueNumber(record["opening_stock"]),
            opening_cost: valueNumber(record["opening_cost"]),
            current_stock: valueNumber(record["current_stock"]),
            average_cost: valueNumber(record["average_cost"]),
          },
        ])
      : 0;
  const isActive =
    entity === "items" || entity === "salesmen" ? record?.["is_active"] !== false : true;

  return (
    <div className="mx-auto max-w-[1080px]">
      <Button variant="ghost" size="sm" className="mb-5" onClick={onBack}>
        <ArrowLeft className="size-3.5" /> Back to {entity === "salesmen" ? "sales team" : entity}
      </Button>
      {detail.isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[1, 2, 3, 4].map((tile) => (
              <Skeleton className="h-24" key={tile} />
            ))}
          </div>
          <Skeleton className="h-48 w-full rounded-2xl" />
        </div>
      ) : detail.isError ? (
        <Alert>
          <AlertDescription>
            This record’s details couldn’t be loaded. Return to the list and try again.
          </AlertDescription>
        </Alert>
      ) : !record ? (
        <div className="stockbook-surface rounded-2xl border border-border bg-card p-8 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
            <PackageOpen className="size-5" />
          </span>
          <h1 className="mt-4 font-display text-xl font-bold">This record isn’t available.</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            It may have been archived or may belong to a different workspace.
          </p>
        </div>
      ) : (
        <>
          <header className="stockbook-surface flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5 sm:p-7">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                {icon}
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold tracking-[0.15em] text-primary">
                  {title.toUpperCase()}
                </p>
                <h1 className="mt-1 truncate font-display text-2xl font-extrabold tracking-[-0.05em] sm:text-[30px]">
                  {record.name}
                </h1>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {entity === "items"
                    ? valueText(record["category"]) || "Uncategorised"
                    : contactText(record["phone"], showContacts, "No phone number added")}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              {party && <ContactLockButton compact />}
              {record.deleted_at ? (
                <Badge variant="secondary" className="rounded-full">
                  <Archive className="mr-1 size-3" /> Archived
                </Badge>
              ) : (
                <Badge variant={isActive ? "default" : "secondary"} className="rounded-full">
                  <ShieldCheck className="mr-1 size-3" /> {isActive ? "Active" : "Inactive"}
                </Badge>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => onEdit(record.name)}
                className="hidden sm:inline-flex"
              >
                Edit from list
              </Button>
            </div>
          </header>

          {entity === "items" && (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <SummaryCard
                label="REFERENCE PRICE (OPTIONAL)"
                value={optionalRupees(record["selling_price"])}
                icon={<span className="text-sm font-bold">₹</span>}
              />
              <SummaryCard
                label="CURRENT STOCK"
                value={`${formatIndianNumber(valueNumber(record["current_stock"]))} ${formatUnit(valueText(record["unit"]), valueNumber(record["current_stock"]))}`}
                icon={<PackageOpen className="size-4" />}
              />
              <SummaryCard
                label="OPENING COST / UNIT"
                value={formatRupees(valueNumber(record["opening_cost"]))}
                icon={<Boxes className="size-4" />}
              />
              <SummaryCard
                label="STOCK VALUE"
                value={formatRupees(stockValue)}
                icon={<BadgeCheck className="size-4" />}
              />
            </div>
          )}

          {entity === "items" && (
            <div className="mt-4 empty:hidden">
              <ItemColourStock itemId={recordId} total={valueNumber(record["current_stock"])} />
            </div>
          )}

          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(280px,0.85fr)]">
            <section className="stockbook-surface overflow-hidden rounded-2xl border border-border bg-card">
              <div className="border-b border-border/70 px-5 py-4">
                <p className="text-[10px] font-bold tracking-[0.14em] text-muted-foreground">
                  RECORD INFORMATION
                </p>
                <h2 className="mt-1 font-display text-base font-bold">Everything in its place</h2>
              </div>
              <div className="divide-y divide-border/70">
                {entity === "items" && (
                  <>
                    <DetailLine
                      label="Category"
                      value={valueText(record["category"]) || "Uncategorised"}
                    />
                    <DetailLine label="Unit" value={formatUnit(valueText(record["unit"]))} />
                    <DetailLine
                      label="Average cost"
                      value={`${formatRupees(valueNumber(record["average_cost"]))} / ${formatUnit(valueText(record["unit"]))}`}
                    />
                    <DetailLine
                      label="Stock valuation"
                      value="Current stock × average cost; opening cost is used until purchases exist"
                    />
                    <DetailLine
                      label="Low-stock alert"
                      value={
                        valueNumber(record["low_stock_alert"])
                          ? `${formatIndianNumber(valueNumber(record["low_stock_alert"]))} ${formatUnit(valueText(record["unit"]), valueNumber(record["low_stock_alert"]))}`
                          : "Not set"
                      }
                    />
                    <DetailLine
                      label="Availability"
                      value={record["is_active"] ? "Active" : "Inactive"}
                    />
                  </>
                )}
                {entity === "customers" && (
                  <>
                    <DetailLine
                      label="Phone"
                      value={contactText(record["phone"], showContacts, "Not added")}
                    />
                    <DetailLine
                      label="Location"
                      value={[cityName, stateName].filter(Boolean).join(", ") || "Not added"}
                    />
                    <DetailLine
                      label="GSTIN"
                      value={contactText(record["gstin"], showContacts, "Not added")}
                    />
                    <DetailLine
                      label="Credit terms"
                      value={`${formatIndianNumber(valueNumber(record["credit_days"]))} days`}
                    />
                    {reminders && (
                      <DetailLine
                        label="No-order reminder"
                        value={alertText(reminders, recordId)}
                      />
                    )}
                    <DetailLine label="Default salesman" value={salesmanName || "Not assigned"} />
                  </>
                )}
                {entity === "suppliers" && (
                  <>
                    <DetailLine
                      label="Phone"
                      value={contactText(record["phone"], showContacts, "Not added")}
                    />
                    <DetailLine
                      label="Location"
                      value={[cityName, stateName].filter(Boolean).join(", ") || "Not added"}
                    />
                    <DetailLine
                      label="GSTIN"
                      value={contactText(record["gstin"], showContacts, "Not added")}
                    />
                  </>
                )}
                {entity === "salesmen" && (
                  <>
                    <DetailLine
                      label="Phone"
                      value={contactText(record["phone"], showContacts, "Not added")}
                    />
                    <DetailLine
                      label="Availability"
                      value={record["is_active"] ? "Active" : "Inactive"}
                    />
                  </>
                )}
                <DetailLine
                  label="Created"
                  value={new Intl.DateTimeFormat("en-IN", { dateStyle: "long" }).format(
                    new Date(record.created_at),
                  )}
                />
                <DetailLine
                  label="Last updated"
                  value={new Intl.DateTimeFormat("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(record.updated_at))}
                />
              </div>
              {valueText(record["notes"]) && (
                <div className="border-t border-border/70 p-5">
                  <p className="text-[10px] font-bold tracking-[0.14em] text-muted-foreground">
                    NOTES
                  </p>
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed">
                    {valueText(record["notes"])}
                  </p>
                </div>
              )}
            </section>

            <section className="stockbook-surface overflow-hidden rounded-2xl border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
                <div>
                  <p className="text-[10px] font-bold tracking-[0.14em] text-muted-foreground">
                    RECORD HISTORY
                  </p>
                  <h2 className="mt-1 font-display text-base font-bold">A clear trail</h2>
                </div>
                <Clock3 className="size-4 text-muted-foreground" />
              </div>
              {history.length ? (
                <div className="divide-y divide-border/70">
                  {history.map((entry) => (
                    <div key={entry.id} className="flex gap-3 px-5 py-4">
                      <span className="mt-1 size-2 shrink-0 rounded-full bg-primary" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold">
                          {entry.action === "create" ? "Record added" : "Record updated"}
                        </p>
                        <time className="mt-1 block text-[10px] text-muted-foreground">
                          {new Intl.DateTimeFormat("en-IN", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(new Date(entry.created_at))}
                        </time>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-9 text-center">
                  <p className="text-xs font-semibold">No history to show yet.</p>
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    New edits to this record will appear here.
                  </p>
                </div>
              )}
            </section>
          </div>
          <div className="mt-4 flex items-center gap-2 text-[10px] text-muted-foreground">
            <MapPin className="size-3.5" />{" "}
            {entity === "items"
              ? "This record, its costs, and its edit history are private to your workspace."
              : "This record and its edit history are private to your workspace."}
          </div>
        </>
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="stockbook-surface rounded-xl border border-border bg-card p-4">
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
        {icon}
      </span>
      <p className="mt-3 text-[9px] font-bold tracking-[0.12em] text-muted-foreground">{label}</p>
      <p className="mt-1 break-words font-display text-base font-bold">{value}</p>
    </div>
  );
}

function DetailLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,0.55fr)_minmax(0,1fr)] items-start gap-4 px-5 py-3.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="break-words text-right text-xs font-medium">{value || "—"}</span>
    </div>
  );
}
