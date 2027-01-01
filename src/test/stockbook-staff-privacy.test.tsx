import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ role: "staff", calls: [] as string[] }));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@/hooks/use-stockbook-auth", () => ({
  useStockbookAuth: () => ({ user: { id: "u1" }, ready: true }),
}));
vi.mock("@/lib/stockbook-access", async (orig) => ({
  ...(await orig<typeof import("@/lib/stockbook-access")>()),
  loadAccess: async () => ({
    user_id: "u1",
    owner_id: "o1",
    role: state.role,
    enabled: true,
    permissions: { purchases: true },
  }),
}));
vi.mock("@/lib/stockbook-purchase-data", async (orig) => ({
  ...(await orig<typeof import("@/lib/stockbook-purchase-data")>()),
  purchaseQueryOptions: () => ({
    queryKey: ["stockbook", "purchases"],
    queryFn: async () => ({ rows: [], count: 0 }),
  }),
}));
vi.mock("@/integrations/supabase/client", () => {
  const totals = {
    invoice_amount: 5000,
    extra_total: 0,
    amount_paid: 1000,
    pending_amount: 4000,
    due_date: null,
  };
  const table = (name: string) => {
    const result = { data: name === "purchase_summary" ? [totals] : [], error: null };
    const q: Record<string, unknown> = {
      then: (done: (r: typeof result) => unknown) => Promise.resolve(result).then(done),
    };
    for (const m of ["select", "eq", "is", "order", "range", "limit"]) q[m] = () => q;
    return q;
  };
  const replies: Record<string, unknown[]> = {
    stockbook_customer_balances: [{ id: "c1", name: "Ramesh Stores", outstanding: 700 }],
    stockbook_supplier_balances: [
      {
        id: "s1",
        name: "Shree Traders",
        next_due: null,
        invoice_amount: 5000,
        amount_paid: 1000,
        pending_amount: 4000,
      },
    ],
  };
  return {
    supabase: {
      from: (name: string) => {
        state.calls.push(name);
        return table(name);
      },
      rpc: async (name: string) => {
        state.calls.push(name);
        return { data: replies[name] ?? [], error: null };
      },
    },
  };
});

import { PurchasesPage } from "@/components/stockbook-purchases";
import { StaffWorkspace } from "@/components/stockbook-staff";

const show = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const purchases = (tab: string, q = "") => (
  <PurchasesPage
    search={{ q, type: "all", status: "active", sort: "newest", page: 1, tab }}
    onSearchChange={() => undefined}
  />
);

describe("business numbers are hidden from staff", () => {
  beforeEach(() => {
    state.role = "staff";
    state.calls = [];
  });

  it("staff get no purchase totals but can still add a purchase", async () => {
    show(purchases("purchases"));
    expect(await screen.findByRole("button", { name: /New purchase/ })).toBeInTheDocument();
    expect(screen.queryByText("Landed total")).not.toBeInTheDocument();
    expect(screen.queryByText("Amount paid")).not.toBeInTheDocument();
    expect(state.calls).not.toContain("purchase_summary");
  });

  it("the owner still sees purchase totals and every supplier", async () => {
    state.role = "owner";
    show(purchases("suppliers"));
    expect(await screen.findByText("Landed total")).toBeInTheDocument();
    expect(await screen.findByText("Shree Traders")).toBeInTheDocument();
  });

  it("staff must search before any supplier is listed", async () => {
    const view = show(purchases("suppliers"));
    expect(await screen.findByText(/2 letters of the supplier/)).toBeInTheDocument();
    expect(state.calls).not.toContain("stockbook_supplier_balances");
    view.unmount();
    show(purchases("suppliers", "shree"));
    expect(await screen.findByText("Shree Traders")).toBeInTheDocument();
  });

  it("staff must search before any customer is listed", async () => {
    show(<StaffWorkspace />);
    expect(await screen.findByText(/2 letters of the customer/)).toBeInTheDocument();
    expect(state.calls).not.toContain("stockbook_customer_balances");
    fireEvent.change(screen.getByLabelText("Search stock and customers"), {
      target: { value: "ram" },
    });
    await waitFor(() => expect(screen.getByText("Ramesh Stores")).toBeInTheDocument());
  });
});
