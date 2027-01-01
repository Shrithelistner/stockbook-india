import { supabase } from "@/integrations/supabase/client";
import { formatIndianNumber } from "@/lib/stockbook";

/** A colour of an item, with how many are in stock now. */
export type ItemColour = { id: string; name: string; stock: number };
/** A colour on a saved bill line. */
export type LineColour = { id: string; name: string; qty: number };
/** What is typed per colour on a form: colour id → quantity. */
export type ColourInputs = Record<string, string>;
/** A colour row on the item form. `id` and `saved` are set for colours already on the item. */
export type ColourDraft = { id?: string; name: string; stock: string; saved?: string };

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const rows = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(
    (c): c is Record<string, unknown> => typeof c === "object" && c !== null,
  );

export const itemColoursOf = (value: unknown): ItemColour[] =>
  rows(value).map((c) => ({
    id: String(c["id"]),
    name: String(c["name"]),
    stock: Number(c["stock"] ?? 0),
  }));

export const lineColoursOf = (value: unknown): LineColour[] =>
  rows(value).map((c) => ({
    id: String(c["id"]),
    name: String(c["name"]),
    qty: Number(c["qty"] ?? 0),
  }));

/** "Red 4, Blue 6" */
export const colourText = (value: unknown) =>
  lineColoursOf(value)
    .map((c) => `${c.name} ${formatIndianNumber(c.qty)}`)
    .join(", ");

export const colourInputsOf = (value: unknown): ColourInputs =>
  Object.fromEntries(lineColoursOf(value).map((c) => [c.id, String(c.qty)]));

export const sumColourInputs = (inputs: ColourInputs) =>
  round3(Object.values(inputs).reduce((s, v) => s + (Number(v) || 0), 0));

/** Checks a line's colours and returns them as numbers, or an error in plain words. */
export function readColourInputs(inputs: ColourInputs, quantity: number) {
  const colours: { id: string; qty: number }[] = [];
  for (const [id, text] of Object.entries(inputs)) {
    const qty = Number(text || 0);
    if (!(qty >= 0)) return { error: "Colour quantities cannot be below 0." };
    if (qty > 0) colours.push({ id, qty });
  }
  if (sumColourInputs(inputs) > quantity)
    return { error: "The colours add up to more than the quantity." };
  return { colours };
}

/** Adds colours typed as "Red, Blue, Green", skipping names already there. */
export function addColourNames(drafts: ReadonlyArray<ColourDraft>, typed: string): ColourDraft[] {
  const out = [...drafts];
  for (const name of typed.split(/[,\n]/).map((n) => n.trim().slice(0, 30)))
    if (name && !out.some((d) => d.name.trim().toLowerCase() === name.toLowerCase()))
      out.push({ name, stock: "" });
  return out;
}

export const sumDrafts = (drafts: ReadonlyArray<ColourDraft>) =>
  round3(drafts.reduce((s, d) => s + (Number(d.stock) || 0), 0));

/**
 * What the item form sends. A count you did not touch is left out, so a sale saved while the form
 * was open is not undone.
 */
export const coloursToSave = (drafts: ReadonlyArray<ColourDraft>) =>
  drafts.map((d) => ({
    ...(d.id ? { id: d.id } : {}),
    name: d.name.trim(),
    ...(d.id && d.stock === d.saved ? {} : { stock: Number(d.stock || 0) }),
  }));

/** Items kept by colour, with each colour's stock now. Leave ids out for every item. */
export async function loadItemColours(ids?: string[]) {
  const r = await supabase.rpc("stockbook_item_colours", ids ? { p_ids: ids } : {});
  if (r.error) throw r.error;
  return new Map(r.data.map((i) => [i.id, itemColoursOf(i.colours)]));
}
