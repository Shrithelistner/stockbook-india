import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { countItemUses } from "@/lib/stockbook-delete-item";
import { deleteItemForGood } from "@/lib/stockbook-items.functions";

/** Delete button for an item: for good when it was never used, otherwise it offers to archive. */
export function DeleteItem({
  item,
  onArchive,
  onDeleted,
}: {
  item: { id: string; name: string; deleted_at: string | null };
  onArchive: () => void;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const deleteItem = useServerFn(deleteItemForGood);
  const uses = useQuery({
    queryKey: ["stockbook", "item-uses", item.id],
    enabled: open,
    queryFn: () => countItemUses(supabase, item.id),
    staleTime: 0,
  });
  const remove = useMutation({
    mutationFn: () => deleteItem({ data: { id: item.id } }),
    onSuccess: () => {
      toast.success(`${item.name} deleted.`);
      setOpen(false);
      onDeleted();
    },
    onError: (e) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: ["stockbook"] }),
  });
  const archived = item.deleted_at !== null;
  const count = uses.isFetching ? undefined : uses.data;
  return (
    <>
      <Button
        variant="ghost"
        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        onClick={() => setOpen(true)}
      >
        <Trash2 className="size-3.5" /> Delete
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {count ? `${item.name} cannot be deleted` : `Delete ${item.name}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {uses.isError
                ? "Could not check where this item is used. Please try again."
                : count === undefined
                  ? "Checking where this item is used…"
                  : count
                    ? `It is used in ${count} ${count === 1 ? "entry" : "entries"} (sales, purchases, returns or stock adjustments, including deleted ones you can still restore). Deleting it would spoil those bills, your stock and your profit. ${archived ? "It is already archived, so it stays out of your lists." : "Archive it instead: it goes out of your lists and your old bills stay right."}`
                    : "It was never used in any entry. It will be removed for good, with its opening stock and cost. This cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-wrap gap-2">
            <AlertDialogCancel>{count && archived ? "Close" : "Cancel"}</AlertDialogCancel>
            {Boolean(count) && !archived && (
              <Button
                onClick={() => {
                  setOpen(false);
                  onArchive();
                }}
              >
                Archive it
              </Button>
            )}
            {count === 0 && (
              <Button
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
              >
                {remove.isPending ? "Deleting…" : "Delete for good"}
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
