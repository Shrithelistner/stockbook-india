import { describe, expect, it } from "vitest";
import { deleteUnusedItem } from "@/lib/stockbook-delete-item";

type Row = Record<string, unknown>;
type Client = Parameters<typeof deleteUnusedItem>[0];

/** A tiny in-memory stand-in for the two database logins. */
function fakeDb(tables: Record<string, Row[]>, blockItemDelete = false) {
  const client = {
    from(table: string) {
      const rows = (tables[table] ??= []);
      let action = "read";
      let patch: Row = {};
      let match = (_: Row) => true;
      const run = () => {
        const hit = rows.filter(match);
        if (action === "update") hit.forEach((r) => Object.assign(r, patch));
        if (action === "delete") {
          if (table === "items" && blockItemDelete)
            return { data: null, count: 0, error: { message: "still used" } };
          tables[table] = rows.filter((r) => !match(r));
        }
        return { data: hit.map((r) => ({ ...r })), count: hit.length, error: null };
      };
      const q = {
        select: () => q,
        limit: () => q,
        eq: (k: string, v: unknown) => ((match = (r) => r[k] === v), q),
        update: (p: Row) => ((action = "update"), (patch = p), q),
        delete: () => ((action = "delete"), q),
        insert: async (r: Row) => (rows.push(r), { error: null }),
        maybeSingle: async () => {
          const r = run();
          return { ...r, data: r.data?.[0] ?? null };
        },
        then: (done: (r: unknown) => unknown) => Promise.resolve(run()).then(done),
      };
      return q;
    },
  };
  return client as unknown as Client;
}

const start = () => ({
  items: [{ id: "a", name: "Moti", deleted_at: null, created_by: "owner" }] as Row[],
  item_costs: [{ item_id: "a", opening_cost: 10 }] as Row[],
  trading_entries: [] as Row[],
  purchase_lines: [] as Row[],
  activity_log: [] as Row[],
});

describe("deleting an item for good", () => {
  it("removes an unused item with its cost and keeps an Activity line", async () => {
    const t = start();
    const db = fakeDb(t);
    await deleteUnusedItem(db, db, "a");
    expect(t.items).toEqual([]);
    expect(t.item_costs).toEqual([]);
    expect(t.activity_log[0]).toMatchObject({
      new_values: { name: "Moti", deleted_forever: true },
    });
  });

  it.each(["trading_entries", "purchase_lines"] as const)(
    "refuses an item named in %s, even a deleted one",
    async (table) => {
      const t = start();
      t[table].push({ id: "e", item_id: "a", deleted_at: "2027-01-01" });
      const db = fakeDb(t);
      await expect(deleteUnusedItem(db, db, "a")).rejects.toThrow("Archive it instead");
      expect(t.items[0]).toMatchObject({ deleted_at: null });
      expect(t.item_costs).toHaveLength(1);
    },
  );

  it("puts everything back when the database refuses the delete", async () => {
    const t = start();
    const db = fakeDb(t, true);
    await expect(deleteUnusedItem(db, db, "a")).rejects.toThrow("Nothing was changed");
    expect(t.items[0]).toMatchObject({ deleted_at: null });
    expect(t.item_costs).toEqual([{ item_id: "a", opening_cost: 10 }]);
  });
});
