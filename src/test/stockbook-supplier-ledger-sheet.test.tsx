import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => {
  const one = {
    maybeSingle: async () => ({ data: { phone: "9820012345", company_name: "My Firm" } }),
  };
  const q = { select: () => ({ eq: () => one, ...one }) };
  return { supabase: { from: () => q } };
});
vi.mock("@/lib/stockbook-supplier-ledger", async (orig) => ({
  ...(await orig<typeof import("@/lib/stockbook-supplier-ledger")>()),
  loadSupplierLedger: async () => [
    {
      date: "2026-04-10",
      description: "Purchase bill: Maala 100 dozen @ ₹100",
      debit: 10000,
      credit: 0,
      balance: 10000,
    },
    {
      date: "2026-05-01",
      description: "Payment made: NEFT",
      debit: 0,
      credit: 4000,
      balance: 6000,
    },
  ],
}));

import { SupplierLedgerSheet } from "@/components/stockbook-supplier-ledger";

describe("supplier account sheet", () => {
  it("shows the balance, the ledger and the statement buttons", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SupplierLedgerSheet
          supplier={{ id: "s1", name: "Shree Traders" }}
          onClose={() => undefined}
        />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("₹6,000 you owe")).toBeInTheDocument();
    expect(screen.getByText("Payment made: NEFT")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Statement PDF/ })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /WhatsApp summary/ })).toHaveAttribute(
      "href",
      expect.stringContaining("wa.me/919820012345"),
    );
  });
});
