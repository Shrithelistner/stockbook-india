import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/use-stockbook-auth", () => ({ useStockbookAuth: () => ({ user: null }) }));
// A sale today of an item that has no cost entered.
const sale = vi.hoisted(() => {
  const now = new Date().toISOString();
  return {
    id: "s1",
    kind: "sales",
    item_id: "moti",
    customer_id: "c1",
    supplier_id: null,
    quantity: 1,
    rate: 100,
    total_amount: 100,
    payment_amount: 0,
    direction: "out",
    created_at: now,
    entry_date: null,
  };
});
vi.mock("@/lib/stockbook-stock", () => ({
  loadStock: async () => [
    { id: "maala", name: "Maala", unit: "dozen", current_stock: 5, average_cost: 60 },
    { id: "moti", name: "Moti", unit: "kg", current_stock: 500, average_cost: 0 },
  ],
}));
vi.mock("@/lib/stockbook-owner-data", () => ({
  downloadCsv: () => undefined,
  ownerDataQuery: () => ({
    queryKey: ["owner-test"],
    queryFn: async () => ({
      entries: [sale],
      saleUnitCost: new Map([["s1", 0]]),
      customers: new Map(),
      items: new Map(),
      purchases: [],
      purchaseLines: [],
      itemOpenings: [],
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

  it("shows a missing cost in red instead of a 100% margin", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <StockInsightsPage />
      </QueryClientProvider>,
    );
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Low-margin items" }));
    const row = (await screen.findByText("Moti")).closest("tr")!;
    expect(row).toHaveTextContent("No cost");
    expect(row).not.toHaveTextContent("100%");
    expect(row.className).toContain("bg-red-50");
  });
});
