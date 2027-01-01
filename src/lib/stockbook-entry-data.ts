import { supabase } from "@/integrations/supabase/client";
import { cleanSearch, entryKindLabels, entryKinds, type EntryKind } from "@/lib/stockbook-entries";
import {
  billKinds,
  billSummary,
  chargesWithOldGst,
  groupEntries,
  planBillSave,
  type BillForm,
  type BillKeyRow,
  type Entry,
  type EntryGroup,
} from "@/lib/stockbook-entry-bills";
import { fetchAllRows } from "@/lib/stockbook-fetch-all";

export type EntrySearch = {
  /** Customer, supplier, item, bill no., LR no., transport or notes. */
  q: string;
  /** Item sold. */
  item: string;
  /** Dates as YYYY-MM-DD; empty means no limit. */
  from: string;
  to: string;
  kind: string;
  status: string;
  sort: string;
  /** "pending": only sales still waiting for an LR number. */
  lr: string;
  page: number;
};
export type EntryNames = {
  item_name: string | null;
  item_unit: string | null;
  customer_name: string | null;
  supplier_name: string | null;
  salesman_name: string | null;
};
export type EntryWithNames = Entry & { names?: EntryNames | undefined };

export function entryNames(row: EntryWithNames) {
  const party = row.names?.customer_name ?? row.names?.supplier_name;
  return [row.names?.item_name, party].filter(Boolean).join(" · ");
}
export const kindLabel = (kind: string) => entryKindLabels[kind as EntryKind] ?? kind;

export const ENTRIES_PER_PAGE = 25;
const CHUNK = 500;
const MAX_NAMES = 150;
const KEY_COLUMNS = "id,kind,bill_no,customer_id,created_at,deleted_at,entry_date";
type KeyRow = BillKeyRow & Pick<Entry, "entry_date">;

const quoted = (values: ReadonlyArray<string>) => values.join(",");
const chunks = <T>(list: ReadonlyArray<T>, size: number) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, n) =>
    list.slice(n * size, (n + 1) * size),
  );

/**
 * Ids of the customers, suppliers or items whose name contains the text. Owners read the lists;
 * staff may not, so they use the name-only database functions.
 */
async function idsByName(type: "customers" | "suppliers" | "items", q: string, owner: boolean) {
  if (owner) {
    const r = await supabase
      .from(type)
      .select("id")
      .ilike("name", `%${q}%`)
      .order("id")
      .limit(MAX_NAMES + 1);
    if (r.error) throw r.error;
    return r.data.map((row) => row.id);
  }
  const ids: string[] = [];
  while (ids.length <= MAX_NAMES) {
    const args = { p_query: q, p_offset: ids.length };
    const r =
      type === "customers"
        ? await supabase.rpc("stockbook_staff_customers", args)
        : type === "suppliers"
          ? await supabase.rpc("stockbook_supplier_names", args)
          : await supabase.rpc("stockbook_staff_stock", args);
    if (r.error) throw r.error;
    ids.push(...r.data.map((row) => row.id));
    if (r.data.length < 25) break;
  }
  return ids;
}

/** Turns the search boxes into database filters. `none` means nothing can match. */
async function readFilters(search: EntrySearch, owner: boolean) {
  const q = cleanSearch(search.q);
  const item = cleanSearch(search.item);
  const [customers, suppliers, items, soldItems] = await Promise.all([
    q ? idsByName("customers", q, owner) : [],
    q ? idsByName("suppliers", q, owner) : [],
    q ? idsByName("items", q, owner) : [],
    item ? idsByName("items", item, owner) : [],
  ]);
  const tooMany = [customers, suppliers, items, soldItems].some((ids) => ids.length > MAX_NAMES);
  const text = q
    ? [
        ...["notes", "bill_no", "bilty_no", "transport_name"].map((c) => `${c}.ilike.%${q}%`),
        ...(
          [
            ["customer_id", customers],
            ["supplier_id", suppliers],
            ["item_id", items],
          ] as const
        )
          .filter(([, ids]) => ids.length)
          .map(([column, ids]) => `${column}.in.(${quoted(ids.slice(0, MAX_NAMES))})`),
      ].join(",")
    : "";
  return {
    text,
    soldItems: item ? soldItems.slice(0, MAX_NAMES) : null,
    none: Boolean(item) && !soldItems.length,
    tooMany,
  };
}
type Filters = Awaited<ReturnType<typeof readFilters>>;

/** One chunk of matching rows (only what is needed to group them), in list order. */
function keyRows(search: EntrySearch, filters: Filters, from: number, size: number) {
  let r = supabase.from("trading_entries").select(KEY_COLUMNS);
  r = search.status === "archived" ? r.not("deleted_at", "is", null) : r.is("deleted_at", null);
  if (search.lr === "pending") r = r.eq("kind", "sales").eq("bilty_no", "");
  else if (search.kind === "sales" || search.kind === "sale_charges") r = r.in("kind", billKinds);
  else if ((entryKinds as readonly string[]).includes(search.kind)) r = r.eq("kind", search.kind);
  if (search.from) r = r.gte("entry_date", search.from);
  if (search.to) r = r.lte("entry_date", search.to);
  if (filters.text) r = r.or(filters.text);
  if (filters.soldItems) r = r.in("item_id", filters.soldItems);
  const ascending = search.sort === "oldest";
  return r
    .order("entry_date", { ascending })
    .order("created_at", { ascending })
    .order("id")
    .range(from, from + size - 1);
}

/** Every row of the given groups, including bill rows that the search itself did not match. */
async function completeGroups(
  groups: ReadonlyArray<EntryGroup<BillKeyRow>>,
  archived: boolean,
): Promise<EntryGroup<Entry>[]> {
  const load = (column: "id" | "created_at" | "bill_no", values: string[], billsOnly: boolean) =>
    fetchAllRows((from, to) => {
      let r = supabase.from("trading_entries").select("*").in(column, values);
      if (billsOnly) r = r.in("kind", billKinds);
      r = archived ? r.not("deleted_at", "is", null) : r.is("deleted_at", null);
      return r.order("created_at").order("id").range(from, to);
    });
  const unique = (values: (string | null)[]) => [
    ...new Set(values.filter((v): v is string => Boolean(v))),
  ];
  const billRows = groups.filter((g) => g.isBill).flatMap((g) => g.rows);
  const requests = [
    ...chunks(
      unique(groups.filter((g) => !g.isBill).flatMap((g) => g.rows.map((r) => r.id))),
      60,
    ).map((v) => load("id", v, false)),
    ...chunks(unique(billRows.map((r) => r.created_at)), 60).map((v) =>
      load("created_at", v, true),
    ),
    ...chunks(unique(billRows.map((r) => r.bill_no)), 60).map((v) => load("bill_no", v, true)),
  ];
  const all = new Map((await Promise.all(requests)).flat().map((row) => [row.id, row]));
  const byRow = new Map<string, EntryGroup<Entry>>();
  for (const group of groupEntries([...all.values()]))
    for (const row of group.rows) byRow.set(row.id, group);
  const found = groups.map((g) => byRow.get(g.rows[0]!.id)).filter((g) => g !== undefined);
  return [...new Set(found)];
}

async function addNames(groups: EntryGroup<Entry>[]): Promise<EntryGroup<EntryWithNames>[]> {
  const ids = groups.flatMap((g) => g.rows.map((r) => r.id));
  const results = await Promise.all(
    chunks(ids, 200).map((p_ids) => supabase.rpc("stockbook_entry_names", { p_ids })),
  );
  const names = new Map(results.flatMap((r) => r.data ?? []).map((n) => [n.id, n]));
  return groups.map((g) => ({ ...g, rows: g.rows.map((r) => ({ ...r, names: names.get(r.id) })) }));
}

/** One page of the Entries list: each sales bill is one entry, whatever its number of items. */
export async function loadEntryPage(search: EntrySearch, owner: boolean) {
  const filters = await readFilters(search, owner);
  const archived = search.status === "archived";
  const page = Math.max(1, search.page);
  const end = page * ENTRIES_PER_PAGE;
  if (filters.none) return { groups: [], hasNext: false, tooMany: false };
  if (search.lr === "pending") {
    const pending = await lrPendingGroups(search, filters);
    return {
      groups: await addNames(pending.slice(end - ENTRIES_PER_PAGE, end)),
      hasNext: pending.length > end,
      tooMany: filters.tooMany,
    };
  }
  // Read rows in chunks until there are enough bills and entries for this page and the next.
  const rows: KeyRow[] = [];
  let groups: EntryGroup<KeyRow>[] = [];
  for (;;) {
    const r = await keyRows(search, filters, rows.length, CHUNK);
    if (r.error) throw r.error;
    rows.push(...r.data);
    groups = groupEntries(rows);
    if (r.data.length < CHUNK || groups.length > end) break;
  }
  const complete = await completeGroups(groups.slice(end - ENTRIES_PER_PAGE, end), archived);
  return {
    groups: await addNames(complete),
    hasNext: groups.length > end,
    tooMany: filters.tooMany,
  };
}

/** Sales bills with no LR number on any of their rows. */
async function lrPendingGroups(search: EntrySearch, filters: Filters) {
  const rows = await fetchAllRows<KeyRow>((from, to) =>
    keyRows({ ...search, status: "active", lr: "pending" }, filters, from, to - from + 1),
  );
  const groups = await completeGroups(groupEntries(rows), false);
  return groups.filter((g) => billSummary(g.rows).lrPending);
}

/** For the reminder: how many sales wait for an LR number, and the oldest few. */
export async function loadLrPending() {
  const search: EntrySearch = {
    q: "",
    item: "",
    from: "",
    to: "",
    kind: "all",
    status: "active",
    sort: "oldest",
    lr: "pending",
    page: 1,
  };
  const groups = await lrPendingGroups(search, {
    text: "",
    soldItems: null,
    none: false,
    tooMany: false,
  });
  return { count: groups.length, oldest: await addNames(groups.slice(0, 3)) };
}

/** Saves an edited bill: all its items and charges, with one bill number on every row. */
export async function saveBill(existing: ReadonlyArray<Entry>, form: BillForm, canDelete: boolean) {
  const ids = new Set(existing.map((r) => r.id));
  const oldNumbers = [
    ...new Set(existing.map((r) => r.bill_no).filter((b): b is string => Boolean(b))),
  ];
  const oldCustomer = existing[0]?.customer_id ?? "";
  if (form.bill && (!oldNumbers.includes(form.bill) || form.customer !== oldCustomer)) {
    const used = await supabase
      .from("trading_entries")
      .select("id")
      .eq("bill_no", form.bill)
      .eq("customer_id", form.customer)
      .in("kind", billKinds)
      .is("deleted_at", null);
    if (used.error) throw used.error;
    if (used.data.some((r) => !ids.has(r.id)))
      throw new Error(`This customer already has another bill with number ${form.bill}.`);
  }
  const plan = planBillSave(existing, form, () => crypto.randomUUID(), canDelete);
  if (plan.removeIds.length && !canDelete)
    throw new Error("You do not have permission to remove an item or charge from a bill.");
  // One request, so the whole bill is updated together or not at all.
  const saved = await supabase
    .from("trading_entries")
    .upsert(plan.rows as never)
    .select("id,kind,with_gst,gst_rate,total_amount");
  if (saved.error) throw saved.error;
  if (plan.removeIds.length) {
    const removed = await setDeleted(plan.removeIds, new Date().toISOString());
    if (removed.error)
      throw new Error("The bill was saved, but the removed item is still on it. Please try again.");
  }
  // The database fixes a charge's GST rate when GST is switched on, so switch it off and on again
  // when a different item is now the largest on the bill.
  const stale = chargesWithOldGst(saved.data);
  if (stale.length)
    for (const with_gst of [false, true]) {
      const r = await supabase.from("trading_entries").update({ with_gst }).in("id", stale);
      if (r.error)
        throw new Error("The bill was saved, but GST on its charges was not updated. Save again.");
    }
  // Returns and discounts that name this bill follow its new number.
  const changed = oldNumbers.filter((b) => b !== form.bill);
  let linkedFailed = false;
  if (form.bill && changed.length && form.customer === oldCustomer) {
    const r = await supabase
      .from("trading_entries")
      .update({ bill_no: form.bill })
      .in("bill_no", changed)
      .eq("customer_id", oldCustomer)
      .in("kind", ["returns", "discounts", "write_offs"])
      .is("deleted_at", null);
    linkedFailed = Boolean(r.error);
  }
  return { linkedFailed };
}

/** Deletes (with a time) or restores (with null) the given rows together. */
export function setDeleted(ids: string[], deleted_at: string | null) {
  return supabase.from("trading_entries").update({ deleted_at }).in("id", ids).select("id");
}
