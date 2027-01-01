/** A phone number or GSTIN as shown on screen: "Hidden" until the owner PIN is entered. */
export function contactText(value: unknown, visible: boolean, empty: string) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return empty;
  return visible ? text : "Hidden";
}
