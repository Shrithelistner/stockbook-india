export const entryKinds = ["sales", "purchases", "payments", "returns", "adjustments"] as const;
export type EntryKind = (typeof entryKinds)[number];
export function entryTotal(
  kind: EntryKind,
  quantity: number,
  rate: number,
  expense: number,
  payment: number,
) {
  return kind === "payments"
    ? payment
    : kind === "adjustments"
      ? 0
      : quantity * rate + (kind === "purchases" ? expense : 0);
}
export function canChangeEntry(
  userId: string,
  creatorId: string,
  createdAt: string,
  enabled: boolean,
  permitted: boolean,
  now: number,
) {
  const age = now - Date.parse(createdAt);
  return enabled && permitted && userId === creatorId && age >= 0 && age < 86400000;
}
