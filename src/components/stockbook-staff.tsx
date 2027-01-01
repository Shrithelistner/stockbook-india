import { useQuery } from "@tanstack/react-query";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { loadItemColours } from "@/lib/stockbook-colours";
import { LrReminder } from "@/components/stockbook-lr";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { canListParties } from "@/lib/stockbook-access";
import { formatIndianNumber, formatRupees } from "@/lib/stockbook";
export function StaffWorkspace() {
  const [typed, setQ] = useState("");
  const q = useDebouncedValue(typed);
  const [page, setPage] = useState(0);
  const stock = useQuery({
    queryKey: ["stockbook", "staff-stock", q, page],
    queryFn: async () => {
      const r = await supabase.rpc("stockbook_stock", { p_query: q, p_offset: page * 25 });
      if (r.error) throw r.error;
      return r.data;
    },
  });
  const stockIds = stock.data?.map((i) => i.id) ?? [];
  const colours = useQuery({
    queryKey: ["stockbook", "staff-item-colours", stockIds],
    enabled: stockIds.length > 0,
    queryFn: () => loadItemColours(stockIds),
  });
  const showCustomers = canListParties(false, q);
  const customers = useQuery({
    queryKey: ["stockbook", "staff-customers", q, page],
    enabled: showCustomers,
    queryFn: async () => {
      const r = await supabase.rpc("stockbook_customer_balances", {
        p_query: q,
        p_offset: page * 25,
      });
      if (r.error) throw r.error;
      return r.data;
    },
  });
  return (
    <div className="mx-auto max-w-5xl">
      <p className="text-xs font-bold uppercase tracking-widest text-primary">Staff workspace</p>
      <h1 className="mt-2 font-display text-3xl font-extrabold">Stock & customers</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Stock quantities and cost-based stock value. Search a customer to see what they owe.
      </p>
      <Button asChild className="mt-5">
        <Link to="/entries">Open entries</Link>
      </Button>
      <LrReminder className="mt-5" />
      <Input
        aria-label="Search stock and customers"
        placeholder="Search stock and customers"
        value={typed}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(0);
        }}
        className="my-6 max-w-sm"
      />
      {(stock.isError || customers.isError) && (
        <p role="alert">Your access may have changed. Refresh or contact the owner.</p>
      )}
      <div className="grid gap-5 md:grid-cols-2">
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="mb-4 font-bold">Stock quantities & value</h2>
          {stock.data?.map((item) => (
            <div key={item.id} className="flex justify-between gap-3 border-t py-3 text-sm">
              <span>
                {item.name}
                {(colours.data?.get(item.id)?.length ?? 0) > 0 && (
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {colours.data
                      ?.get(item.id)
                      ?.map((c) => `${c.name} ${formatIndianNumber(c.stock)}`)
                      .join(", ")}
                  </span>
                )}
              </span>
              <span className="shrink-0 font-semibold">
                {formatIndianNumber(item.current_stock)} {item.unit}
                <span className="mt-1 block text-xs font-normal text-muted-foreground">
                  Average cost {formatRupees(item.average_cost)} · Value{" "}
                  {formatRupees(item.stock_value)}
                </span>
              </span>
            </div>
          ))}
          {stock.data?.length === 0 && (
            <p className="text-sm text-muted-foreground">No items found.</p>
          )}
        </section>
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="mb-4 font-bold">Customers</h2>
          {!showCustomers && (
            <p className="text-sm text-muted-foreground">
              Type at least 2 letters of the customer's name in the search box above.
            </p>
          )}
          {showCustomers && customers.isLoading && (
            <p className="text-sm text-muted-foreground">Searching…</p>
          )}
          {customers.data?.map((customer) => (
            <p key={customer.id} className="flex justify-between gap-3 border-t py-3 text-sm">
              <span>{customer.name}</span>
              <span className="font-semibold">{formatRupees(customer.outstanding)}</span>
            </p>
          ))}
          {customers.data?.length === 0 && (
            <p className="text-sm text-muted-foreground">No customers found.</p>
          )}
          <p className="mt-4 text-xs text-muted-foreground">
            Outstanding = sales − customer returns − receipts + refunds.
          </p>
        </section>
      </div>
      <div className="mt-4 flex gap-2">
        <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
          Previous
        </Button>
        <Button
          variant="outline"
          disabled={(stock.data?.length ?? 0) < 25 && (customers.data?.length ?? 0) < 25}
          onClick={() => setPage(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
