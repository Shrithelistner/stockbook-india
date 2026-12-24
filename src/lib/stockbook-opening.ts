/**
 * Opening balances: what each customer owed you, and what you owed each supplier, on the day you
 * start using StockBook. Stored as balance adjustments marked as opening.
 * Customer: positive = they owe you (direction out); negative = advance they paid you (in).
 * Supplier: positive = you owe them (direction in); negative = advance you paid them (out).
 */

export type OpeningSide = "customer" | "supplier";
export type ExistingOpening = { id: string; amount: number; date: string };

export function openingSigned(side: OpeningSide, direction: string, amount: number) {
  const owedToOrByThem = side === "customer" ? direction === "out" : direction === "in";
  return owedToOrByThem ? amount : -amount;
}

export function openingDirection(side: OpeningSide, signed: number) {
  if (side === "customer") return signed >= 0 ? "out" : "in";
  return signed >= 0 ? "in" : "out";
}

export type OpeningPlan = {
  inserts: { partyId: string; amount: number; direction: string }[];
  updates: { id: string; amount: number; direction: string }[];
  removes: string[];
};

/**
 * Works out what to save. `typed` holds what was typed per party ("" = leave as it is);
 * a typed 0 removes an existing opening balance. A changed date updates every existing one.
 */
export function planOpening(
  side: OpeningSide,
  existing: ReadonlyMap<string, ExistingOpening>,
  typed: Readonly<Record<string, string>>,
  date: string,
): OpeningPlan {
  const plan: OpeningPlan = { inserts: [], updates: [], removes: [] };
  const touched = new Set<string>();
  for (const [partyId, text] of Object.entries(typed)) {
    if (text.trim() === "") continue;
    const signed = Math.round(Number(text) * 100) / 100;
    if (!Number.isFinite(signed)) continue;
    touched.add(partyId);
    const old = existing.get(partyId);
    if (signed === 0) {
      if (old) plan.removes.push(old.id);
      continue;
    }
    const row = { amount: Math.abs(signed), direction: openingDirection(side, signed) };
    if (!old) plan.inserts.push({ partyId, ...row });
    else if (old.amount !== signed || old.date !== date) plan.updates.push({ id: old.id, ...row });
  }
  for (const [partyId, old] of existing) {
    if (!touched.has(partyId) && old.date !== date)
      plan.updates.push({
        id: old.id,
        amount: Math.abs(old.amount),
        direction: openingDirection(side, old.amount),
      });
  }
  return plan;
}
