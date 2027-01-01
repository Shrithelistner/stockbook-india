import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { SearchSelect } from "@/components/search-select";
import { RecordPicker } from "@/components/stockbook-record-picker";
import { readPaymentDiscount } from "@/lib/stockbook-entries";

describe("Discount typed with a payment", () => {
  it("takes the typed amount, up to what is left to pay", () => {
    expect(readPaymentDiscount("150", 9800, 10000)).toEqual({ discount: 150 });
    expect(readPaymentDiscount("200", 9800, 10000)).toEqual({ discount: 200 });
    expect(readPaymentDiscount("0.1", 0.2, 0.3)).toEqual({ discount: 0.1 });
    expect(readPaymentDiscount("0", 9800, undefined)).toEqual({ discount: 0 });
  });
  it("stops wrong amounts", () => {
    expect(readPaymentDiscount("201", 9800, 10000)).toHaveProperty("error");
    expect(readPaymentDiscount("1", 12000, 10000)).toHaveProperty("error");
    expect(readPaymentDiscount("-5", 9800, 10000)).toHaveProperty("error");
    expect(readPaymentDiscount("abc", 9800, 10000)).toHaveProperty("error");
    expect(readPaymentDiscount("50", 9800, undefined)).toHaveProperty("error");
  });
});

describe("Search boxes", () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    Element.prototype.scrollIntoView ??= () => undefined;
  });

  it("filters a loaded list as you type and picks a name", async () => {
    const onChange = vi.fn();
    render(
      <SearchSelect
        label="Item"
        value=""
        onChange={onChange}
        options={[
          { value: "1", label: "Maala" },
          { value: "2", label: "Glass Beads" },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Item" }));
    fireEvent.change(screen.getByPlaceholderText("Type a name…"), { target: { value: "bead" } });
    expect(screen.queryByText("Maala")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Glass Beads"));
    expect(onChange).toHaveBeenCalledWith("2");
  });

  it("shows the saved name of a record chosen earlier", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RecordPicker
          type="item"
          label="Item 2"
          value="x"
          selectedLabel="Old Toran"
          onChange={vi.fn()}
        />
      </QueryClientProvider>,
    );
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Item 2" })).toHaveTextContent("Old Toran"),
    );
  });
});
