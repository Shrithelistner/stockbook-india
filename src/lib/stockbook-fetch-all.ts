/** The database returns at most 1,000 rows per request, so totals and reports page through. */
export const PAGE_SIZE = 1000;

type PageResult<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/**
 * Loads every row by asking for one page at a time.
 * `page(from, to)` must return the rows in a stable order (always add `.order("id")`).
 */
export async function fetchAllRows<T>(
  page: (from: number, to: number) => PageResult<T>,
  maxRows = 1_000_000,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < maxRows; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return rows;
}
