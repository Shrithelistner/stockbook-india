import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { indiaToday } from "@/lib/stockbook-entries";
import { daysAgoLabel, daysBetween, NO_LR } from "@/lib/stockbook-entry-bills";
import { loadLrPending } from "@/lib/stockbook-entry-data";

/** Reminder shown on opening the app: sales still waiting for an LR number. */
export function LrReminder({ className = "" }: { className?: string }) {
  const pending = useQuery({ queryKey: ["stockbook", "lr-pending"], queryFn: loadLrPending });
  const count = pending.data?.count ?? 0;
  if (!count) return null;
  const today = indiaToday();
  const oldest = (pending.data?.oldest ?? []).map((g) => {
    const row = g.rows[0]!;
    return `${row.names?.customer_name ?? "Customer"} (${daysAgoLabel(daysBetween(row.entry_date, today))})`;
  });
  return (
    <Link
      to="/entries"
      search={{ lr: "pending", sort: "oldest" }}
      className={`flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100 ${className}`}
    >
      <Truck className="size-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">
          {count === 1 ? "1 sale has" : `${count} sales have`} no LR no. yet
        </span>
        <span className="block text-xs">
          Ask the transport for: {oldest.join(", ")}
          {count > oldest.length && ` and ${count - oldest.length} more`}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0" />
    </Link>
  );
}

/** On a sale without an LR number: type it here, or mark that this sale will not have one. */
export function LrQuickAdd({
  ids,
  entryDate,
  canEdit,
}: {
  ids: string[];
  entryDate: string;
  canEdit: boolean;
}) {
  const qc = useQueryClient();
  const [lr, setLr] = useState("");
  const save = useMutation({
    mutationFn: async (bilty_no: string) => {
      const r = await supabase
        .from("trading_entries")
        .update({ bilty_no })
        .in("id", ids)
        .select("id");
      if (r.error) throw r.error;
      if (!r.data.length) throw new Error("Nothing was changed. You may not have permission.");
      return bilty_no;
    },
    onSuccess: async (bilty_no) => {
      toast.success(bilty_no === NO_LR ? "Marked as not needing an LR no." : "LR no. saved.");
      await qc.invalidateQueries({ queryKey: ["stockbook"] });
    },
    onError: (e) => toast.error(e.message),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    if (lr.trim()) save.mutate(lr.trim());
  }
  return (
    <div className="mt-3 rounded-lg bg-amber-50 p-3 text-amber-950 dark:bg-amber-950/50 dark:text-amber-100">
      <p className="text-xs font-semibold">
        LR no. not entered. Sold {daysAgoLabel(daysBetween(entryDate, indiaToday()))}.
        {!canEdit && " Ask the owner to enter it."}
      </p>
      {canEdit && (
        <form onSubmit={submit} className="mt-2 flex flex-wrap items-center gap-2">
          <Input
            aria-label="LR number"
            placeholder="LR no."
            value={lr}
            maxLength={40}
            onChange={(e) => setLr(e.target.value)}
            className="h-9 w-36 bg-background text-foreground"
          />
          <Button type="submit" size="sm" disabled={!lr.trim() || save.isPending}>
            Save
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={save.isPending}
            onClick={() => save.mutate(NO_LR)}
          >
            No LR for this sale
          </Button>
        </form>
      )}
    </div>
  );
}
