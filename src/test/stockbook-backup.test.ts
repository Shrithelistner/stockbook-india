import { describe, expect, it, vi } from "vitest";
import { crc32, makeZipBytes } from "@/lib/stockbook-zip";
import { backupTables, buildBackup, rowsToCsv } from "@/lib/stockbook-backup";

const db = vi.hoisted(() => ({
  rows: {} as Record<string, Record<string, unknown>[]>,
  orderedBy: {} as Record<string, string>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({
        order: (key: string) => {
          db.orderedBy[table] = key;
          return { range: async () => ({ data: db.rows[table] ?? [], error: null }) };
        },
      }),
    }),
  },
}));

describe("backup", () => {
  it("computes the standard ZIP checksum", () => {
    expect(crc32(new TextEncoder().encode("123456789")).toString(16)).toBe("cbf43926");
  });
  it("writes a ZIP with every file", () => {
    const bytes = makeZipBytes([
      { name: "a.csv", content: "x,y\r\n1,2" },
      { name: "b.csv", content: "₹ नमस्ते" },
    ]);
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
  });
  it("turns rows into CSV, keeping JSON readable", () => {
    expect(
      rowsToCsv([
        { id: 1, permissions: { sales: true } },
        { id: 2, note: "a" },
      ]),
    ).toBe('"id","permissions","note"\r\n"1","{""sales"":true}",""\r\n"2","","a"');
  });
  it("includes the profile and saved views, but never the owner PIN", async () => {
    db.rows = {
      profiles: [
        {
          user_id: "u1",
          display_name: "Lak",
          preferences: { owner_pin: { hash: "SECRETHASH", salt: "SECRETSALT" }, lead_days: 12 },
        },
      ],
      saved_views: [{ id: "v1", name: "Low stock maala", filters: { category: "Maala" } }],
    };
    const { blob, counts } = await buildBackup();
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    expect(counts).toMatchObject({ profiles: 1, saved_views: 1 });
    expect(Object.keys(counts)).toEqual([...backupTables]);
    expect(db.orderedBy).toMatchObject({ profiles: "user_id", saved_views: "id" });
    expect(text).toContain("profiles.csv");
    expect(text).toContain('{""lead_days"":12}');
    expect(text).toContain("Low stock maala");
    expect(text).not.toMatch(/owner_pin|SECRET/);
  });
});
