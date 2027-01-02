/** Why a customer, supplier, item or salesman could not be saved, in words the owner can act on. */
export function saveProblem(error: unknown, entity: string, label: string) {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === "23505")
    return entity === "customers" || entity === "suppliers"
      ? `There is already a ${label} with this name and phone number.`
      : `There is already ${/^[aeiou]/.test(label) ? "an" : "a"} ${label} with this name.`;
  return message || `We couldn't save that ${label}. Please try again.`;
}
