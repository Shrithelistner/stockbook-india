import { useState } from "react";
import { Eye, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { OwnerLock } from "@/components/stockbook-owner-lock";
import { useOwnerUnlocked } from "@/hooks/use-owner-unlocked";
import { lockNow } from "@/lib/stockbook-pin";

/** Shows or hides customer and supplier phone numbers and GSTINs. Showing them asks for the PIN. */
export function ContactLockButton({
  className,
  compact = false,
}: {
  className?: string;
  /** Shorter text on phones, where the button shares a row with others. */
  compact?: boolean;
}) {
  const unlocked = useOwnerUnlocked();
  const [asking, setAsking] = useState(false);
  const label = unlocked ? "Hide contact details" : "Show contact details";
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={className}
        aria-label={label}
        onClick={() => (unlocked ? lockNow() : setAsking(true))}
      >
        {unlocked ? <LockKeyhole className="size-3.5" /> : <Eye className="size-3.5" />}
        {compact ? (
          <>
            <span className="sm:hidden">Contacts</span>
            <span className="hidden sm:inline">{label}</span>
          </>
        ) : (
          label
        )}
      </Button>
      <Dialog open={asking && !unlocked} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Contact details are hidden</DialogTitle>
            <DialogDescription>
              Phone numbers and GSTINs open with your owner PIN.
            </DialogDescription>
          </DialogHeader>
          <OwnerLock title="Contact details">{null}</OwnerLock>
        </DialogContent>
      </Dialog>
    </>
  );
}
