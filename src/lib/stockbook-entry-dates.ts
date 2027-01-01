export type DatePreset = "any" | "today" | "yesterday" | "month" | "one" | "between";

const dayBefore = (date: string) =>
  new Date(Date.parse(date) - 86400000).toISOString().slice(0, 10);

/** Which date choice the two dates amount to. */
export function datePreset(from: string, to: string, today: string): DatePreset {
  if (!from && !to) return "any";
  if (from === today && to === today) return "today";
  if (from === dayBefore(today) && to === from) return "yesterday";
  if (from === `${today.slice(0, 8)}01` && to === today) return "month";
  return from === to ? "one" : "between";
}

/** Dates to search for a choice; "one" and "between" start from the dates already chosen. */
export function datesFor(
  preset: DatePreset,
  today: string,
  now: { from: string; to: string },
): { from: string; to: string } {
  if (preset === "any") return { from: "", to: "" };
  if (preset === "today") return { from: today, to: today };
  if (preset === "yesterday") return { from: dayBefore(today), to: dayBefore(today) };
  if (preset === "month") return { from: `${today.slice(0, 8)}01`, to: today };
  if (preset === "one") return { from: now.to || today, to: now.to || today };
  return { from: now.from, to: now.to || today };
}
