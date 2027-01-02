import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => ({ updates: [] as Record<string, unknown>[] }));
const pin = "4321";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@/hooks/use-stockbook-auth", () => ({
  useStockbookAuth: () => ({ user: { id: "o1", email: "" }, ready: true }),
}));
vi.mock("@/lib/stockbook-access", async (orig) => ({
  ...(await orig<typeof import("@/lib/stockbook-access")>()),
  loadAccess: async () => ({ user_id: "o1", owner_id: "o1", role: "owner", enabled: true }),
}));
vi.mock("@/lib/stockbook-preferences", async (orig) => {
  const { createPinRecord } = await import("@/lib/stockbook-pin");
  return {
    ...(await orig<typeof import("@/lib/stockbook-preferences")>()),
    loadPreferences: async () => ({ owner_pin: await createPinRecord("4321") }),
  };
});
vi.mock("@/integrations/supabase/client", () => {
  const customer = {
    id: "c1",
    name: "Ramesh Stores",
    phone: "9820012345",
    gstin: "27ABCDE1234F1Z5",
    city_id: "ci",
    state_id: "st",
    credit_days: 30,
    credit_limit: 0,
    notes: "",
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    deleted_at: null,
  };
  const rows: Record<string, unknown[]> = {
    customers: [customer],
    states: [{ id: "st", name: "Maharashtra" }],
    cities: [{ id: "ci", name: "Bhiwandi", state_id: "st" }],
  };
  const from = (name: string) => {
    const data = rows[name] ?? [];
    const q: Record<string, unknown> = {
      then: (done: (r: unknown) => unknown) =>
        Promise.resolve({ data, count: data.length, error: null }).then(done),
      single: async () => ({ data: data[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: data[0] ?? null, error: null }),
      update: (values: Record<string, unknown>) => {
        saved.updates.push(values);
        return q;
      },
    };
    for (const m of ["select", "eq", "is", "not", "or", "ilike", "order", "range", "limit"])
      q[m] = () => q;
    return q;
  };
  return { supabase: { from, rpc: async () => ({ data: [], error: null }) } };
});

import { EntityWorkspace } from "@/components/stockbook-workspace";
import { StockbookRecordDetail } from "@/components/stockbook-record-detail";
import { defaultWorkspaceSearch } from "@/lib/stockbook-search";
import { lockNow } from "@/lib/stockbook-pin";

const show = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const list = (
  <EntityWorkspace
    entity="customers"
    search={{ ...defaultWorkspaceSearch }}
    onSearchChange={() => undefined}
    onOpenDetail={() => undefined}
  />
);

describe("customer and supplier contact details", () => {
  beforeEach(() => {
    lockNow();
    saved.updates = [];
  });

  it("are hidden in the list until the PIN is entered, and hide again", async () => {
    show(list);
    expect(await screen.findByText("Ramesh Stores")).toBeInTheDocument();
    expect(screen.queryByText("9820012345")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show contact details" }));
    fireEvent.change(await screen.findByLabelText("PIN"), { target: { value: pin } });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    expect(await screen.findByText("9820012345")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Hide contact details" }));
    await waitFor(() => expect(screen.queryByText("9820012345")).not.toBeInTheDocument());
  });

  it("stay unchanged when a record is edited while hidden", async () => {
    show(list);
    fireEvent.click(await screen.findByText("Ramesh Stores"));
    expect(screen.queryByText("27ABCDE1234F1Z5")).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: /Edit record/ }));
    expect(screen.queryByDisplayValue("9820012345")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Save changes/ }));
    await waitFor(() => expect(saved.updates).toHaveLength(1));
    expect(saved.updates[0]).toMatchObject({ phone: "9820012345", gstin: "27ABCDE1234F1Z5" });
  });

  it("are hidden on the full details page", async () => {
    show(
      <StockbookRecordDetail
        entity="customers"
        recordId="c1"
        onBack={() => undefined}
        onEdit={() => undefined}
      />,
    );
    expect(await screen.findByRole("heading", { name: "Ramesh Stores" })).toBeInTheDocument();
    expect(screen.getAllByText("Hidden").length).toBeGreaterThan(1);
    expect(await screen.findByText("After 30 days (common setting)")).toBeInTheDocument();
    expect(screen.queryByText("9820012345")).not.toBeInTheDocument();
  });
});
