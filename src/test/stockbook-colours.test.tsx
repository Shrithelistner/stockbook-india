import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  settings: null as { item_units: string[] | null; item_categories: string[] | null } | null,
  calls: [] as unknown[][],
}));
vi.mock("@/hooks/use-stockbook-auth", () => ({ useStockbookAuth: () => ({ user: { id: "me" } }) }));
vi.mock("@/integrations/supabase/client", () => {
  const items = {
    is: () => items,
    eq: () => items,
    order: () => items,
    range: async () => ({
      data: [{ unit: "dozen", category: "Moti" }],
      error: null,
    }),
    then: (ok: (v: unknown) => void) => ok({ error: null }),
  };
  return {
    supabase: {
      rpc: async () => ({
        data: [
          {
            id: "pipe",
            colours: [
              { id: "r", name: "Red", stock: 40 },
              { id: "b", name: "Blue", stock: 35 },
            ],
          },
        ],
        error: null,
      }),
      from: (table: string) => ({
        select: () =>
          table === "items"
            ? items
            : { maybeSingle: async () => ({ data: db.settings, error: null }) },
        update: (v: unknown) => {
          db.calls.push([table, "update", v]);
          return items;
        },
        upsert: async (v: typeof db.settings) => {
          db.calls.push([table, "upsert", v]);
          db.settings = { item_units: null, item_categories: null, ...db.settings, ...v };
          return { error: null };
        },
      }),
    },
  };
});

import { ColourSplit } from "@/components/stockbook-colours";
import { ItemOptionField } from "@/components/stockbook-item-options";
import { addColourNames, coloursToSave, colourText } from "@/lib/stockbook-colours";
import { readBillLines } from "@/lib/stockbook-entries";
import { addOption, itemOptions } from "@/lib/stockbook-item-options";
import { formatUnit } from "@/lib/stockbook";

const wrap = (ui: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
beforeEach(() => {
  db.settings = null;
  db.calls = [];
});

describe("units and categories", () => {
  it("starts with the built-in lists plus categories in use, then follows your own list", () => {
    const used = [{ unit: "dozen", category: "Kalash" }];
    expect(itemOptions(null, used).category).toContain("Kalash");
    const own = itemOptions({ item_units: ["line"], item_categories: [] }, used);
    expect(own.unit).toEqual(["line"]);
    expect(own.category).toEqual([]);
    expect(own.used.unit.get("dozen")).toBe(1);
  });
  it("adds a name once, whatever the capitals", () => {
    expect(addOption("unit", ["kg"], " Line ")).toEqual({ name: "line", list: ["kg", "line"] });
    expect(addOption("category", ["Moti"], "moti")).toEqual({ name: "Moti", list: ["Moti"] });
    expect(addOption("unit", [], " ")).toHaveProperty("error");
    expect(formatUnit("line", 5)).toBe("lines");
    expect(formatUnit("ladi", 5)).toBe("ladi");
  });
  it("adds a unit from the item form and picks it", async () => {
    const onChange = vi.fn();
    wrap(<ItemOptionField kind="unit" value="piece" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Add or delete units/ }));
    fireEvent.change(await screen.findByLabelText("New unit"), { target: { value: "line" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith("line"));
    expect(db.settings?.item_units).toEqual(["piece", "dozen", "kg", "packet", "bunch", "line"]);
  });
  it("deletes an unused category at once, and asks first when items use it", async () => {
    wrap(<ItemOptionField kind="category" value="" onChange={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: /Add or delete categories/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete Toran" }));
    await vi.waitFor(() => expect(db.settings?.item_categories).not.toContain("Toran"));
    fireEvent.click(await screen.findByRole("button", { name: "Delete Moti" }));
    expect(await screen.findByText(/is used by 1 item\./)).toBeInTheDocument();
    expect(db.settings?.item_categories).toContain("Moti");
  });
});

describe("colours", () => {
  it("takes several names at once and skips repeats", () => {
    expect(
      addColourNames([{ name: "Red", stock: "4" }], "red, Blue,, Green").map((d) => d.name),
    ).toEqual(["Red", "Blue", "Green"]);
  });
  it("sends only the counts that were changed", () => {
    expect(
      coloursToSave([
        { id: "r", name: "Red", stock: "40", saved: "40" },
        { id: "b", name: "Navy", stock: "30", saved: "35" },
        { name: "Gold", stock: "" },
      ]),
    ).toEqual([
      { id: "r", name: "Red" },
      { id: "b", name: "Navy", stock: 30 },
      { name: "Gold", stock: 0 },
    ]);
  });
  it("puts the split on the bill line and stops one that is too big", () => {
    const line = { item: "pipe", quantity: "10", rate: "5", colours: { r: "4", b: "" } };
    expect(readBillLines([line])).toEqual({
      lines: [{ item_id: "pipe", quantity: 10, rate: 5, colours: [{ id: "r", qty: 4 }] }],
    });
    expect(readBillLines([{ ...line, quantity: "3" }])).toHaveProperty("error");
    expect(colourText([{ id: "r", name: "Red", qty: 4 }])).toBe("Red 4");
    expect(colourText(null)).toBe("");
  });
  it("adds up the quantity as colours are typed", async () => {
    function Line() {
      const [v, setV] = useState<Record<string, string>>({});
      const [q, setQ] = useState(1);
      return (
        <>
          <output>{q}</output>
          <ColourSplit
            itemId="pipe"
            value={v}
            quantity={q}
            onChange={(c, sum) => {
              setV(c);
              setQ(sum);
            }}
          />
        </>
      );
    }
    wrap(<Line />);
    fireEvent.change(await screen.findByLabelText("Red quantity"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Blue quantity"), { target: { value: "6" } });
    expect(screen.getByRole("status")).toHaveTextContent("10");
  });
});
