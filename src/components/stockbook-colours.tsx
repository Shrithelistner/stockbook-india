import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatIndianNumber } from "@/lib/stockbook";
import {
  addColourNames,
  lineColoursOf,
  loadItemColours,
  sumColourInputs,
  sumDrafts,
  type ColourDraft,
  type ColourInputs,
} from "@/lib/stockbook-colours";

const clean = (n: number) => Math.round(n * 1000) / 1000;

function useItemColours(itemId: string) {
  return useQuery({
    queryKey: ["stockbook", "item-colours", itemId],
    enabled: Boolean(itemId),
    queryFn: async () => (await loadItemColours([itemId])).get(itemId) ?? [],
  });
}

/** Item form: the colours of one item and how many of each are in stock. */
export function ItemColourEditor({
  drafts,
  onChange,
  total,
  isNew,
  onUseSum,
}: {
  drafts: ColourDraft[];
  onChange: (drafts: ColourDraft[]) => void;
  /** Total stock of the item (new item: opening stock; otherwise stock now). */
  total: number;
  isNew: boolean;
  onUseSum: (sum: number) => void;
}) {
  const [typed, setTyped] = useState("");
  const sum = sumDrafts(drafts);
  const left = clean(total - sum);
  const set = (n: number, patch: Partial<ColourDraft>) =>
    onChange(drafts.map((d, i) => (i === n ? { ...d, ...patch } : d)));
  const add = () => {
    onChange(addColourNames(drafts, typed));
    setTyped("");
  };
  return (
    <section className="space-y-3 rounded-xl border p-3.5" aria-label="Colours">
      <div>
        <p className="text-xs font-semibold">
          Colours <span className="font-normal text-muted-foreground">(optional)</span>
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
          For one item that comes in many colours. Add the colours, then how many of each you have.
        </p>
      </div>
      <div className="flex gap-2">
        <Input
          aria-label="Add colours"
          placeholder="Red, Blue, Green"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            add();
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="h-10"
          disabled={!typed.trim()}
          onClick={add}
        >
          <Plus className="size-3.5" /> Add
        </Button>
      </div>
      {drafts.length > 0 && (
        <>
          <div className="space-y-2">
            {drafts.map((d, n) => (
              <div key={d.id ?? `new-${n}`} className="flex items-center gap-2">
                <Input
                  aria-label={`Colour ${n + 1} name`}
                  className="h-9 min-w-0 flex-1"
                  maxLength={30}
                  required
                  value={d.name}
                  onChange={(e) => set(n, { name: e.target.value })}
                />
                <Input
                  aria-label={`${d.name || `Colour ${n + 1}`} in stock`}
                  className="h-9 w-24 text-right"
                  type="number"
                  inputMode="decimal"
                  min={d.stock === d.saved ? undefined : "0"}
                  step="0.001"
                  placeholder="0"
                  value={d.stock}
                  onChange={(e) => set(n, { stock: e.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 shrink-0"
                  aria-label={`Remove ${d.name || `colour ${n + 1}`}`}
                  onClick={() => onChange(drafts.filter((_, i) => i !== n))}
                >
                  <X className="size-4" />
                </Button>
              </div>
            ))}
          </div>
          <div
            className={`rounded-lg p-2.5 text-xs ${left < 0 ? "bg-amber-50 text-amber-950 dark:bg-amber-950 dark:text-amber-100" : "bg-secondary"}`}
          >
            <p>
              {isNew ? "Opening stock" : "Stock now"} {formatIndianNumber(total)} · in colours{" "}
              {formatIndianNumber(sum)}
              {left > 0 && ` · ${formatIndianNumber(left)} without a colour`}
              {left === 0 && " · all split"}
            </p>
            {left < 0 && (
              <p className="mt-1 font-semibold">
                The colours add up to {formatIndianNumber(-left)} more than the total. Correct the
                colours{isNew ? " or the opening stock" : ""}.
              </p>
            )}
            {isNew && sum > 0 && left !== 0 && (
              <button
                type="button"
                className="mt-1 font-semibold text-primary underline"
                onClick={() => onUseSum(sum)}
              >
                Make opening stock {formatIndianNumber(sum)}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** Bill line: how many of each colour. Shows nothing for an item without colours. */
export function ColourSplit({
  itemId,
  value,
  quantity,
  saved,
  onChange,
}: {
  itemId: string;
  value: ColourInputs;
  quantity: number;
  /** Colours already on the saved line, so one later removed from the item still shows. */
  saved?: unknown;
  /** The quantity follows the colours as you type them. */
  onChange: (value: ColourInputs, quantity: number) => void;
}) {
  const colours = useItemColours(itemId);
  const known = colours.data ?? [];
  const all: { id: string; name: string; stock?: number }[] = [
    ...known,
    // One row per colour, even when several lines of the saved bill had it.
    ...new Map(
      lineColoursOf(saved)
        .filter((c) => c.id in value && !known.some((k) => k.id === c.id))
        .map((c) => [c.id, c]),
    ).values(),
  ];
  if (colours.isError)
    return (
      <p role="alert" className="text-xs text-destructive">
        This item&apos;s colours could not load. Please try again.
      </p>
    );
  if (!all.length) return null;
  const sum = sumColourInputs(value);
  const left = clean(quantity - sum);
  return (
    <div className="space-y-2 rounded-lg bg-secondary/60 p-3">
      <p className="text-xs font-semibold">How many of each colour</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {all.map((c) => (
          <label key={c.id} className="flex items-center gap-2 text-xs">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{c.name}</span>
              {c.stock !== undefined && (
                <span className="text-muted-foreground">
                  {formatIndianNumber(c.stock)} in stock
                </span>
              )}
            </span>
            <Input
              aria-label={`${c.name} quantity`}
              className="h-9 w-20 shrink-0 bg-card text-right"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.001"
              placeholder="0"
              value={value[c.id] ?? ""}
              onChange={(e) => {
                const next = { ...value, [c.id]: e.target.value };
                onChange(next, sumColourInputs(next));
              }}
            />
          </label>
        ))}
      </div>
      {sum > 0 && left !== 0 && (
        <p
          className={`text-xs ${left < 0 ? "font-semibold text-destructive" : "text-muted-foreground"}`}
        >
          {left < 0
            ? "The colours add up to more than the quantity."
            : `${formatIndianNumber(left)} of the quantity has no colour.`}
        </p>
      )}
      {sum === 0 && (
        <p className="text-xs text-muted-foreground">
          Leave blank if you don&apos;t know the colours. The total stock is still right.
        </p>
      )}
    </div>
  );
}

/** Read-only list of an item's colours and their stock. */
export function ItemColourStock({ itemId, total }: { itemId: string; total: number }) {
  const colours = useItemColours(itemId);
  if (!colours.data?.length) return null;
  const left = clean(total - colours.data.reduce((s, c) => s + c.stock, 0));
  return (
    <section className="rounded-xl border p-4" aria-label="Stock by colour">
      <p className="text-[10px] font-bold tracking-wider text-muted-foreground">STOCK BY COLOUR</p>
      <ul className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
        {colours.data.map((c) => (
          <li key={c.id} className="flex justify-between gap-2">
            <span className="truncate">{c.name}</span>
            <span
              className={`font-semibold tabular-nums ${c.stock <= 0 ? "text-destructive" : ""}`}
            >
              {formatIndianNumber(c.stock)}
            </span>
          </li>
        ))}
      </ul>
      {left !== 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          {left > 0
            ? `${formatIndianNumber(left)} in stock without a colour.`
            : `The colours add up to ${formatIndianNumber(-left)} more than the stock. Recount them and correct the item.`}
        </p>
      )}
    </section>
  );
}
