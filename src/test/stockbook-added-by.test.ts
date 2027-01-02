import { describe, expect, it } from "vitest";
import { addedAtText, addedByText } from "@/lib/stockbook-added-by";

const team = new Map(
  [
    { user_id: "o", name: "Lak", role: "owner" },
    { user_id: "s", name: "Ravi", role: "staff" },
    { user_id: "n", name: "", role: "staff" },
  ].map((m) => [m.user_id, m]),
);
const row = (created_by: string, created_at = "2027-01-02T05:00:00Z") => ({
  created_by,
  created_at,
});

describe("who added an entry", () => {
  it("names the other person, and says you for your own", () => {
    expect(addedByText([row("s")], team, "o")).toBe("Ravi");
    expect(addedByText([row("o")], team, "s")).toBe("Lak");
    expect(addedByText([row("s"), row("s")], team, "s")).toBe("you");
  });
  it("names everyone on a bill, first person first", () => {
    const rows = [row("o", "2027-01-03T05:00:00Z"), row("s")];
    expect(addedByText(rows, team, "o")).toBe("Ravi and you");
  });
  it("never leaves a known entry unnamed, and stays quiet until names are loaded", () => {
    expect(addedByText([row("n")], team, "o")).toBe("a staff member");
    expect(addedByText([row("gone")], team, "o")).toBe("a staff member");
    expect(addedByText([row("s")], new Map(), "o")).toBe("");
  });
  it("shows the time in India", () => {
    expect(addedAtText("2027-01-01T20:00:00Z")).toMatch(/2 Jan 2027.*1:30/);
  });
});
