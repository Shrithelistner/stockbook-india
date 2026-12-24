import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { formatRupees } from "@/lib/stockbook";
import { customerBills } from "@/lib/stockbook-ageing";
import { indiaToday } from "@/lib/stockbook-entries";
import { ownerDataQuery } from "@/lib/stockbook-owner-data";
import { loadPreferences } from "@/lib/stockbook-preferences";
import { asSalesAssistSettings, todaySummary } from "@/lib/stockbook-sales-assist";

/** Owner's "Today" strip on the Dashboard: sales, money in, customers to call, overdue. */
export function TodaySummary() {
  const { user } = useStockbookAuth();
  const owner = useQuery(ownerDataQuery());
  const prefs = useQuery({
    queryKey: ["stockbook", "preferences", user?.id],
    enabled: Boolean(user),
    queryFn: () => loadPreferences(user?.id ?? ""),
  });
  if (owner.isLoading || prefs.isLoading)
    return <div className="mb-7 h-[92px] animate-pulse rounded-2xl border bg-card" />;
  if (!owner.data) return null;
  const data = owner.data;
  const today = indiaToday();
  const s = todaySummary(
    data.entries,
    [...data.customers.values()],
    asSalesAssistSettings(prefs.data?.["sales_assist"]),
    today,
    (id, creditDays) => customerBills(data.entries, id, creditDays, today).overdue,
  );
  const tiles = [
    {
      label: "Sales today",
      value: formatRupees(s.sales),
      note: `${s.bills} bill(s)`,
      to: "/entries",
    },
    {
      label: "Money received today",
      value: formatRupees(s.collected),
      note: "from customers",
      to: "/entries",
    },
    {
      label: "Customers to call",
      value: String(s.toCall),
      note: "no order for a while",
      to: "/sales-assist",
    },
    {
      label: "Overdue",
      value: formatRupees(s.overdue),
      note: `${s.overdueCustomers} customer(s)`,
      to: "/sales-assist",
    },
  ] as const;
  return (
    <section aria-label="Today" className="mb-7">
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
        Today
      </h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <Link
            key={t.label}
            to={t.to}
            className="rounded-2xl border bg-card p-4 transition-colors hover:bg-secondary/45"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t.label}
            </p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">{t.value}</p>
            <p className="text-xs text-muted-foreground">{t.note}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
