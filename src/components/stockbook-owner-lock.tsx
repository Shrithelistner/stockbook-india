import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LockKeyhole } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { loadAccess } from "@/lib/stockbook-access";
import { loadPreferences, updatePreferences } from "@/lib/stockbook-preferences";
import {
  asPinRecord,
  checkPin,
  createPinRecord,
  extendUnlock,
  isUnlocked,
  isValidPin,
  lockNow,
} from "@/lib/stockbook-pin";

/** Shows children only to the owner, and only after the owner PIN is entered. */
export function OwnerLock({ title, children }: { title: string; children: ReactNode }) {
  const { user } = useStockbookAuth();
  const qc = useQueryClient();
  const access = useQuery({
    queryKey: ["stockbook", "access", user?.id],
    enabled: Boolean(user),
    queryFn: loadAccess,
  });
  const prefs = useQuery({
    queryKey: ["stockbook", "preferences", user?.id],
    enabled: Boolean(user) && access.data?.role === "owner",
    queryFn: () => loadPreferences(user?.id ?? ""),
  });
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const [resetting, setResetting] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => setUnlocked(isUnlocked()), []);

  // Any activity keeps it open; 5 minutes without activity locks it again.
  useEffect(() => {
    if (!unlocked) return;
    const bump = () => extendUnlock();
    const events = ["pointerdown", "keydown", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const timer = window.setInterval(() => {
      if (!isUnlocked()) setUnlocked(false);
    }, 15_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      window.clearInterval(timer);
    };
  }, [unlocked]);

  if (access.isLoading || (access.data?.role === "owner" && prefs.isLoading))
    return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;
  if (access.data?.role !== "owner")
    return (
      <p role="alert" className="p-6">
        Only the owner can open {title}.
      </p>
    );
  if (prefs.isError)
    return (
      <p role="alert" className="p-6">
        {title} could not load your settings. Please refresh.
      </p>
    );

  const record = asPinRecord(prefs.data?.["owner_pin"]);
  const creating = !record || resetting;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    setBusy(true);
    try {
      if (creating) {
        if (!isValidPin(pin)) throw new Error("Use 4 to 6 digits.");
        if (pin !== confirm) throw new Error("The two PINs don't match.");
        if (resetting) {
          // Changing a forgotten PIN needs the account password, checked by the login service.
          const { error } = await supabase.auth.signInWithPassword({
            email: user.email ?? "",
            password,
          });
          if (error) throw new Error("That login password is not right.");
        }
        const next = await createPinRecord(pin);
        await updatePreferences(user.id, (current) => ({ ...current, owner_pin: next }));
        await qc.invalidateQueries({ queryKey: ["stockbook", "preferences", user.id] });
        toast.success("Owner PIN saved.");
      } else if (!(await checkPin(pin, record))) {
        throw new Error("Wrong PIN.");
      }
      extendUnlock();
      setUnlocked(true);
      setResetting(false);
      setPin("");
      setConfirm("");
      setPassword("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (unlocked && !creating)
    return (
      <div>
        <div className="mb-3 flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              lockNow();
              setUnlocked(false);
            }}
          >
            <LockKeyhole className="size-3" /> Lock now
          </Button>
        </div>
        {children}
      </div>
    );

  return (
    <form
      onSubmit={submit}
      className="mx-auto mt-10 max-w-sm space-y-4 rounded-2xl border bg-card p-6"
    >
      <div className="flex items-center gap-2">
        <LockKeyhole className="size-5 text-primary" />
        <h1 className="font-display text-xl font-bold">{title}</h1>
      </div>
      <p className="text-sm text-muted-foreground">
        {creating
          ? "Set an owner PIN (4 to 6 digits). Analytics, Sales Assist and customer and supplier contact details ask for it, and lock again after 5 minutes without use."
          : "Enter your owner PIN."}
      </p>
      <div className="space-y-2">
        <Label htmlFor="owner-pin">{creating ? "New PIN" : "PIN"}</Label>
        <Input
          id="owner-pin"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
        />
      </div>
      {creating && (
        <div className="space-y-2">
          <Label htmlFor="owner-pin-confirm">Type the PIN again</Label>
          <Input
            id="owner-pin-confirm"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value.replace(/\D/g, ""))}
          />
        </div>
      )}
      {resetting && (
        <div className="space-y-2">
          <Label htmlFor="owner-login-password">Your login password</Label>
          <Input
            id="owner-login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
      )}
      <Button type="submit" className="w-full" disabled={busy}>
        {creating ? "Save PIN and open" : "Unlock"}
      </Button>
      {record && (
        <button
          type="button"
          className="text-xs font-semibold text-primary"
          onClick={() => setResetting(!resetting)}
        >
          {resetting ? "Back to PIN" : "Forgot PIN?"}
        </button>
      )}
    </form>
  );
}
