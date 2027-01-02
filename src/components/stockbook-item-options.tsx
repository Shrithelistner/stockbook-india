import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import {
  addOption,
  loadItemOptions,
  moveCategory,
  saveItemOptions,
  type OptionKind,
} from "@/lib/stockbook-item-options";

const words = {
  unit: { label: "Selling unit", plural: "units", example: "e.g. line" },
  category: { label: "Category", plural: "categories", example: "e.g. Kalash" },
} as const;
const itemCount = (n: number) => `${n} item${n === 1 ? "" : "s"}`;

/** Choose a selling unit or category, and add or delete the choices without leaving the item. */
export function ItemOptionField({
  kind,
  value,
  onChange,
}: {
  kind: OptionKind;
  value: string;
  onChange: (value: string) => void;
}) {
  const { user } = useStockbookAuth();
  const qc = useQueryClient();
  const options = useQuery({ queryKey: ["stockbook", "item-options"], queryFn: loadItemOptions });
  const [managing, setManaging] = useState(false);
  const [typed, setTyped] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const text = words[kind];
  const list = options.data?.[kind] ?? [];
  // An item keeps its own unit or category even after it was deleted from the list.
  const choices = value && !list.includes(value) ? [...list, value] : list;
  const uses = removing ? (options.data?.used[kind].get(removing) ?? 0) : 0;

  const change = useMutation({
    mutationFn: async (next: { list: string[]; move?: { from: string; to: string } }) => {
      if (!user) throw new Error("Please sign in again.");
      if (next.move) await moveCategory(next.move.from, next.move.to);
      await saveItemOptions(user.id, kind, next.list);
    },
    // Also after a failure: items may have moved even if the list could not be saved.
    onSettled: () => qc.invalidateQueries({ queryKey: ["stockbook"] }),
    onError: (e) => toast.error(e.message),
  });

  function add() {
    const next = addOption(kind, list, typed);
    if ("error" in next) return void toast.error(next.error);
    change.mutate(
      { list: next.list },
      {
        onSuccess: () => {
          setTyped("");
          onChange(next.name);
        },
      },
    );
  }
  function remove(name: string, to = "") {
    const left = list.filter((o) => o !== name);
    change.mutate(
      { list: left, ...(to ? { move: { from: name, to } } : {}) },
      {
        onSuccess: () => {
          setRemoving(null);
          setMoveTo("");
          if (value === name) {
            if (to) onChange(to);
            else if (!options.data?.used[kind].get(name))
              onChange(kind === "unit" ? (left[0] ?? "") : "");
          }
        },
      },
    );
  }

  return (
    <div className="relative space-y-2">
      <div className="flex items-center justify-between">
        <Label htmlFor={`record-${kind}`}>{text.label}</Label>
        <button
          type="button"
          className="text-[11px] font-semibold text-primary hover:underline"
          aria-expanded={managing}
          onClick={() => setManaging((m) => !m)}
        >
          {managing ? "Done" : `Add or delete ${text.plural}`}
        </button>
      </div>
      <Select value={value} onValueChange={onChange} required>
        <SelectTrigger id={`record-${kind}`} className="h-10">
          <SelectValue placeholder={options.isLoading ? "Loading…" : `Choose a ${kind}`} />
        </SelectTrigger>
        <SelectContent>
          {choices.map((o) => (
            <SelectItem key={o} value={o}>
              {o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {options.isError && (
        <p role="alert" className="text-xs text-destructive">
          Your {text.plural} could not load. Please refresh.
        </p>
      )}
      {managing && options.data && (
        <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
          <div className="flex gap-2">
            <Input
              aria-label={`New ${kind}`}
              placeholder={text.example}
              maxLength={kind === "unit" ? 20 : 40}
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
              size="sm"
              className="h-10"
              disabled={change.isPending}
              onClick={add}
            >
              <Plus className="size-3.5" /> Add
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {list.map((o) => (
              <span
                key={o}
                className="flex items-center gap-1 rounded-full border bg-card py-1 pl-3 pr-1 text-xs"
              >
                {o}
                <button
                  type="button"
                  aria-label={`Delete ${o}`}
                  className="rounded-full p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                  disabled={change.isPending || (kind === "unit" && list.length === 1)}
                  onClick={() => {
                    setMoveTo("");
                    if (options.data.used[kind].get(o)) setRemoving(o);
                    else remove(o);
                  }}
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
          {removing && (
            <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">
              <p>
                <b>{removing}</b> is used by {itemCount(uses)}.{" "}
                {kind === "unit"
                  ? "They keep it, so their stock and old bills stay right. It is only taken off the list for new items."
                  : "Move them to another category, or leave them as they are."}
              </p>
              {kind === "category" && (
                <Select value={moveTo} onValueChange={setMoveTo}>
                  <SelectTrigger aria-label="Move items to" className="bg-card text-foreground">
                    <SelectValue placeholder="Move items to…" />
                  </SelectTrigger>
                  <SelectContent>
                    {list
                      .filter((o) => o !== removing)
                      .map((o) => (
                        <SelectItem key={o} value={o}>
                          {o}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={change.isPending}
                  onClick={() => remove(removing, moveTo)}
                >
                  {moveTo ? `Move ${itemCount(uses)} and delete` : "Delete from list only"}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setRemoving(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
