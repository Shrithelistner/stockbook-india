import { useQuery } from "@tanstack/react-query";
import { LrReminder } from "@/components/stockbook-lr";
import { TodaySummary } from "@/components/stockbook-today";
import { Link } from "@tanstack/react-router";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CirclePlus,
  Clock3,
  PackageCheck,
  Sparkles,
  UsersRound,
  WalletCards,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { activityLabel, withArticle } from "@/lib/stockbook-activity-label";
import { supabase } from "@/integrations/supabase/client";
import { formatIndianNumber, formatRupees, formatUnit } from "@/lib/stockbook";
import type { Tables } from "@/integrations/supabase/types";

type ItemRow = Tables<"items"> & { current_stock?: number };
type LogRow = Tables<"activity_log">;

async function loadOverview(userId: string) {
  const [
    statsResponse,
    itemsResponse,
    customersResponse,
    suppliersResponse,
    salesmenResponse,
    activityResponse,
    profileResponse,
  ] = await Promise.all([
    supabase.rpc("stockbook_item_stats"),
    supabase
      .from("items_catalogue")
      .select("*")
      .eq("is_low_stock", true)
      .is("deleted_at", null)
      // Lowest stock right now first (opening stock is only the starting figure).
      .order("current_stock")
      .order("id")
      .limit(5),
    supabase.from("customers").select("id", { count: "exact", head: true }).is("deleted_at", null),
    supabase.from("suppliers").select("id", { count: "exact", head: true }).is("deleted_at", null),
    supabase.from("salesmen").select("id", { count: "exact", head: true }).is("deleted_at", null),
    supabase.from("activity_log").select("*").order("created_at", { ascending: false }).limit(5),
    supabase.from("profiles").select("preferences").eq("user_id", userId).maybeSingle(),
  ]);
  const error =
    statsResponse.error ??
    itemsResponse.error ??
    customersResponse.error ??
    suppliersResponse.error ??
    salesmenResponse.error ??
    activityResponse.error ??
    profileResponse.error;
  if (error) throw error;
  const stats = statsResponse.data?.[0];
  return {
    itemCount: stats?.active_item_count ?? 0,
    lowStockCount: stats?.low_stock_count ?? 0,
    lowStock: (itemsResponse.data ?? []) as unknown as ItemRow[],
    stockValue: Number(stats?.opening_inventory_value ?? 0),
    customers: customersResponse.count ?? 0,
    suppliers: suppliersResponse.count ?? 0,
    salesmen: salesmenResponse.count ?? 0,
    activity: activityResponse.data ?? [],
    showTips:
      typeof profileResponse.data?.preferences === "object" &&
      profileResponse.data.preferences !== null &&
      !Array.isArray(profileResponse.data.preferences)
        ? profileResponse.data.preferences["show_helpful_tips"] !== false
        : true,
  };
}

export function DashboardPage() {
  const { user } = useStockbookAuth();
  const overview = useQuery({
    queryKey: ["stockbook", "overview", user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => loadOverview(user?.id ?? ""),
  });
  const name =
    typeof user?.user_metadata["display_name"] === "string"
      ? user.user_metadata["display_name"].split(" ")[0]
      : "there";
  const error =
    overview.error instanceof Error
      ? overview.error.message
      : "Your overview couldn't load just now.";

  return (
    <div className="mx-auto max-w-[1320px]">
      <div className="relative mb-7 overflow-hidden rounded-[24px] border border-primary/10 stockbook-dashboard-wash px-5 py-6 sm:px-7 sm:py-7 lg:px-9">
        <div className="absolute -right-10 -top-20 size-64 rounded-full border border-primary/10" />
        <div className="absolute -right-1 top-3 size-36 rounded-full border border-primary/10" />
        <div className="relative grid grid-cols-[minmax(0,1fr)_auto] items-end gap-5 sm:flex sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-primary/15 bg-card/60 px-2.5 py-1 text-[9px] font-bold tracking-[0.16em] text-primary">
              <Sparkles className="size-3" /> YOUR TRADING DESK
            </div>
            <h1 className="truncate font-display text-[28px] font-extrabold tracking-[-0.06em] sm:text-[34px]">
              A good day, {name}.
            </h1>
            <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
              A little more order for the business you’re building. Here’s where things stand today.
            </p>
          </div>
          <Link
            to="/items"
            className="hidden items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 sm:inline-flex"
          >
            Explore catalogue <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </div>

      <LrReminder className="mb-5" />
      <TodaySummary />

      {overview.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((tile) => (
            <div
              key={tile}
              className="h-[140px] animate-pulse rounded-2xl border border-border bg-card"
            />
          ))}
        </div>
      ) : overview.isError ? (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/20 bg-destructive/5 p-5 text-sm text-destructive"
        >
          {error}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="ACTIVE ITEMS"
            value={formatIndianNumber(overview.data?.itemCount ?? 0)}
            note="In your catalogue"
            icon={<Boxes className="size-[18px]" />}
            tone="green"
            href="/items"
          />
          <StatCard
            label="STOCK VALUE"
            value={formatRupees(overview.data?.stockValue ?? 0)}
            note="Current stock × average cost"
            icon={<WalletCards className="size-[18px]" />}
            tone="gold"
            href="/items"
          />
          <StatCard
            label="LOW-STOCK ITEMS"
            value={formatIndianNumber(overview.data?.lowStockCount ?? 0)}
            note={overview.data?.lowStockCount ? "Worth a closer look" : "Looking comfortable"}
            icon={<PackageCheck className="size-[18px]" />}
            tone={overview.data?.lowStockCount ? "rose" : "green"}
            href="/items"
          />
          <StatCard
            label="TRADING RELATIONSHIPS"
            value={formatIndianNumber(
              (overview.data?.customers ?? 0) + (overview.data?.suppliers ?? 0),
            )}
            note={`${formatIndianNumber(overview.data?.customers ?? 0)} customers · ${formatIndianNumber(overview.data?.suppliers ?? 0)} suppliers`}
            icon={<UsersRound className="size-[18px]" />}
            tone="blue"
            href="/customers"
          />
        </div>
      )}

      <div
        className={`mt-6 grid gap-5 ${overview.data?.showTips === false ? "xl:grid-cols-1" : "xl:grid-cols-[minmax(0,1.55fr)_minmax(270px,0.8fr)]"}`}
      >
        <section className="stockbook-surface overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border/75 px-5 py-4 sm:px-6">
            <div>
              <p className="text-[10px] font-bold tracking-[0.15em] text-muted-foreground">
                KEEP AN EYE ON
              </p>
              <h2 className="mt-1 font-display text-base font-bold tracking-tight">
                Your low-stock shelf
              </h2>
            </div>
            <Link
              to="/items"
              search={{
                q: "",
                status: "low",
                category: "all",
                sort: "name",
                direction: "asc",
                page: 1,
                view: "cities",
              }}
              className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              View catalogue <ArrowRight className="size-3" />
            </Link>
          </div>
          {overview.isLoading ? (
            <div className="space-y-3 p-5">
              {[1, 2, 3].map((row) => (
                <div key={row} className="h-12 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : overview.data?.lowStockCount ? (
            <div className="divide-y divide-border/70">
              {overview.data.lowStock.map((item: ItemRow) => (
                <LowStockRow key={item.id} item={item} />
              ))}
            </div>
          ) : (
            <div className="flex min-h-[190px] flex-col items-center justify-center px-6 py-8 text-center">
              <span className="mb-3 flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                <PackageCheck className="size-5" />
              </span>
              <p className="text-sm font-semibold">No low-stock items to chase.</p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                Set an alert on the items that need your attention and we’ll keep them close.
              </p>
              <Button asChild size="sm" variant="outline" className="mt-4">
                <Link to="/items">
                  Open catalogue <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </div>
          )}
        </section>

        {overview.data?.showTips !== false && (
          <section className="stockbook-surface overflow-hidden rounded-2xl border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border/75 px-5 py-4">
              <div>
                <p className="text-[10px] font-bold tracking-[0.15em] text-muted-foreground">
                  YOUR BUSINESS, AT A GLANCE
                </p>
                <h2 className="mt-1 font-display text-base font-bold tracking-tight">
                  A few good shortcuts
                </h2>
              </div>
              <span className="flex size-8 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                <Clock3 className="size-4" />
              </span>
            </div>
            <div className="space-y-1 p-3">
              <QuickLink
                href="/items"
                icon={<Boxes className="size-[17px]" />}
                label="Add a catalogue item"
                detail="Unit, opening cost and stock alert"
              />
              <QuickLink
                href="/customers"
                icon={<UsersRound className="size-[17px]" />}
                label="Add a customer"
                detail="Keep terms and contacts together"
              />
              <QuickLink
                href="/suppliers"
                icon={<CirclePlus className="size-[17px]" />}
                label="Add a supplier"
                detail="Keep your sources close at hand"
              />
              <QuickLink
                href="/locations"
                icon={<ArrowUpRight className="size-[17px]" />}
                label="Manage your locations"
                detail="Add cities to your dropdowns"
              />
            </div>
            <div className="mx-4 mb-4 rounded-xl bg-secondary/70 px-4 py-3.5">
              <p className="text-[10px] font-bold tracking-[0.12em] text-muted-foreground">
                THE PEOPLE BEHIND IT
              </p>
              <div className="mt-2 flex items-center justify-between gap-3">
                <p className="text-xs leading-relaxed">Your team makes the day run smoother.</p>
                <Link
                  to="/salesmen"
                  className="shrink-0 rounded-full border border-border bg-card px-3 py-1.5 text-[10px] font-semibold"
                >
                  {formatIndianNumber(overview.data?.salesmen ?? 0)} on team
                </Link>
              </div>
            </div>
          </section>
        )}
      </div>

      <section className="stockbook-surface mt-5 overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border/75 px-5 py-4 sm:px-6">
          <div>
            <p className="text-[10px] font-bold tracking-[0.15em] text-muted-foreground">
              RECENT CHANGES
            </p>
            <h2 className="mt-1 font-display text-base font-bold tracking-tight">
              A clear record of what changed
            </h2>
          </div>
          <Link
            to="/activity"
            className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            Full activity log <ArrowRight className="size-3" />
          </Link>
        </div>
        {overview.data?.activity.length ? (
          <div className="divide-y divide-border/70">
            {overview.data.activity.map((entry: LogRow) => (
              <ActivityPreview key={entry.id} entry={entry} />
            ))}
          </div>
        ) : (
          <div className="px-6 py-8 text-center text-xs text-muted-foreground">
            Your record changes will appear here, with a clear audit trail.
          </div>
        )}
      </section>

      {overview.error && <p className="mt-4 text-xs text-destructive">{error}</p>}
    </div>
  );
}

function StatCard({
  label,
  value,
  note,
  icon,
  tone,
  href,
}: {
  label: string;
  value: string;
  note: string;
  icon: React.ReactNode;
  tone: "green" | "gold" | "rose" | "blue";
  href: "/items" | "/customers";
}) {
  const tones = {
    green: "bg-primary/10 text-primary",
    gold: "bg-gold-soft text-gold-deep",
    rose: "bg-destructive/10 text-destructive",
    blue: "bg-blue-soft text-blue-deep",
  };
  return (
    <Link
      to={href}
      className="stockbook-surface group rounded-2xl border border-border bg-card p-4 transition-transform hover:-translate-y-0.5 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <span className={`flex size-9 items-center justify-center rounded-xl ${tones[tone]}`}>
          {icon}
        </span>
        <ArrowUpRight className="size-4 text-muted-foreground/50 transition-colors group-hover:text-primary" />
      </div>
      <p className="mt-4 text-[9px] font-bold tracking-[0.14em] text-muted-foreground sm:text-[10px]">
        {label}
      </p>
      <p className="mt-1 font-display text-[25px] font-extrabold tracking-[-0.055em] sm:text-[28px]">
        {value}
      </p>
      <p className="mt-1 truncate text-[10px] text-muted-foreground sm:text-[11px]">{note}</p>
    </Link>
  );
}

function LowStockRow({ item }: { item: ItemRow }) {
  const percentage =
    item.low_stock_alert > 0
      ? Math.min(
          100,
          Math.round(((item.current_stock ?? item.opening_stock) / item.low_stock_alert) * 100),
        )
      : 100;
  return (
    <div className="flex items-center gap-2 pr-3 transition-colors hover:bg-secondary/45 sm:pr-4">
      <Link
        to="/items"
        search={{
          q: item.name,
          status: "all",
          category: "all",
          sort: "name",
          direction: "asc",
          page: 1,
          view: "cities",
        }}
        className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3 pl-5 sm:pl-6"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gold-soft text-gold-deep">
            <ArrowDownRight className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold">{item.name}</p>
            <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
              {item.category || "Uncategorised"} · Alert at{" "}
              {formatIndianNumber(item.low_stock_alert)}{" "}
              {formatUnit(item.unit, item.low_stock_alert)}
            </p>
          </div>
        </div>
        <div className="min-w-[88px] text-right">
          <p className="text-xs font-bold">
            {formatIndianNumber(item.current_stock ?? item.opening_stock)}{" "}
            <span className="font-normal text-muted-foreground">
              {formatUnit(item.unit, item.current_stock ?? item.opening_stock)}
            </span>
          </p>
          <div className="mt-1.5 h-1 w-[88px] overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full ${percentage <= 40 ? "bg-destructive" : "stockbook-stock-fill"}`}
              style={{ width: `${percentage}%` }}
            />
          </div>
        </div>
      </Link>
      {/* Restock: opens a new purchase with this item already filled in. */}
      <Link
        to="/purchases"
        search={{
          q: "",
          type: "all",
          status: "active",
          sort: "newest",
          page: 1,
          tab: "purchases",
          restock: item.id,
        }}
        className="shrink-0 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold text-primary hover:bg-card"
      >
        Buy more
      </Link>
    </div>
  );
}

function QuickLink({
  href,
  icon,
  label,
  detail,
}: {
  href: "/items" | "/customers" | "/suppliers" | "/locations";
  icon: React.ReactNode;
  label: string;
  detail: string;
}) {
  return (
    <Link
      to={href}
      className="group flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-secondary/75"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-primary transition-colors group-hover:border-primary/20 group-hover:bg-primary/5">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold">{label}</span>
        <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">{detail}</span>
      </span>
      <ArrowRight className="size-3.5 shrink-0 text-muted-foreground/50 group-hover:text-primary" />
    </Link>
  );
}

function ActivityPreview({ entry }: { entry: LogRow }) {
  const action = entry.action === "create" ? "added" : "updated";
  const label = withArticle(activityLabel(entry.entity_type));
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3 sm:px-6">
      <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-primary">
        <CirclePlus className="size-4" />
      </span>
      <p className="min-w-0 truncate text-xs">
        <span className="font-semibold">{action.charAt(0).toUpperCase() + action.slice(1)}</span>{" "}
        {label}
      </p>
      <time className="shrink-0 text-[10px] text-muted-foreground">
        {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(
          new Date(entry.created_at),
        )}
      </time>
    </div>
  );
}
