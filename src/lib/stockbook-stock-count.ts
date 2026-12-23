/** Physical stock count: compare what's on the shelf with the app, and record the difference. */

export const countReasons = [
  "Breakage",
  "Damaged",
  "Missing or theft",
  "Counting error",
  "Found extra",
  "Other",
] as const;
export type CountReason = (typeof countReasons)[number];

const PREFIX = "Stock count: ";

export type CountRow = { id: string; name: string; unit: string; system: number };
/** reason is left empty until chosen; then a shortage defaults to Breakage and extra stock to Found extra. */
export type CountInput = { counted: string; reason?: CountReason | undefined; note: string };

export const defaultReason = (diff: number): CountReason => (diff > 0 ? "Found extra" : "Breakage");

/** Adjustment entries for every item whose count differs from the app's stock. */
export function countAdjustments(
  rows: ReadonlyArray<CountRow>,
  inputs: Readonly<Record<string, CountInput | undefined>>,
) {
  const out: {
    item_id: string;
    quantity: number;
    direction: "in" | "out";
    notes: string;
  }[] = [];
  for (const row of rows) {
    const input = inputs[row.id];
    if (!input || input.counted.trim() === "") continue;
    const counted = Number(input.counted);
    if (!Number.isFinite(counted) || counted < 0) continue;
    const diff = Math.round((counted - row.system) * 1000) / 1000;
    if (diff === 0) continue;
    out.push({
      item_id: row.id,
      quantity: Math.abs(diff),
      direction: diff > 0 ? "in" : "out",
      notes: `${PREFIX}${input.reason ?? defaultReason(diff)}${input.note.trim() ? ` – ${input.note.trim()}` : ""}`,
    });
  }
  return out;
}

/** Reason saved on an adjustment, or "Other adjustment" for ones not made by a stock count. */
export function adjustmentReason(notes: string) {
  if (!notes.startsWith(PREFIX)) return "Other adjustment";
  const rest = notes.slice(PREFIX.length);
  return countReasons.find((r) => rest.startsWith(r)) ?? "Other";
}

export type LossEntry = {
  item_id: string | null;
  quantity: number;
  direction: string;
  notes: string;
};

/** Stock that went out through adjustments, by reason, valued at each item's average cost. */
export function lossesByReason(
  entries: ReadonlyArray<LossEntry>,
  averageCost: ReadonlyMap<string, number>,
) {
  const map = new Map<
    string,
    { reason: string; quantity: number; value: number; entries: number }
  >();
  for (const e of entries) {
    if (e.direction !== "out" || !e.item_id) continue;
    const reason = adjustmentReason(e.notes);
    const row = map.get(reason) ?? { reason, quantity: 0, value: 0, entries: 0 };
    row.quantity += Number(e.quantity);
    row.value += Number(e.quantity) * (averageCost.get(e.item_id) ?? 0);
    row.entries += 1;
    map.set(reason, row);
  }
  return [...map.values()].sort((a, b) => b.value - a.value);
}
