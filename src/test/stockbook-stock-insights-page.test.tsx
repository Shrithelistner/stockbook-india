import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/use-stockbook-auth", () => ({ useStockbookAuth: () => ({ user: null }) }));
vi.mock("@/lib/stockbook-stock", () => ({
  loadStock: async () => [
    { id: "maala", name: "Maala", unit: "dozen", current_stock: 5, average_cost: 60 },
  ],
}));
vi.mock("@/lib/stockbook-owner-data", () => ({
  downloadCsv: () => undefined,
  ownerDataQuery: () => ({
    queryKey: ["owner-test"],
    queryFn: async () => ({
      entries: [],
      saleUnitCost: new Map(),
      customers: new Map(),
      items: new Map(),
      purchases: [],
      purchaseLines: [],
    }),
  }),
}));

import { StockInsightsPage } from "@/components/stockbook-stock-insights";

describe("Stock insights page", () => {
  it("opens with the purchase planner ", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <StockInsightsPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("heading", { name: "Stock insights" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Purchase planner" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Reorder list", selected: true })).toBeInTheDocument();
    expect(screen.getByText(/Nothing to order/)).toBeInTheDocument();
    expect(screen.getByLabelText("Keep stock for (days)")).toHaveValue(30);
    expect(screen.getByLabelText("Usual delivery (days)")).toHaveValue(15);
  });
});
