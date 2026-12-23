import { describe, expect, it } from "vitest";
import { crc32, makeZipBytes } from "@/lib/stockbook-zip";
import { rowsToCsv } from "@/lib/stockbook-backup";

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
});
