import { expect, it } from "vitest";
import { financialYearLabel } from "@/lib/stockbook-access";
it("sets the financial year from April through March", () => {
  expect(financialYearLabel(2026)).toBe("1 April 2026 – 31 March 2027");
});
