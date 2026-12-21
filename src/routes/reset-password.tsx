import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Boxes, KeyRound } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { routeMeta } from "@/lib/stockbook";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: routeMeta(
      "Choose a new password",
      "Securely set a new password for your StockBook account.",
    ),
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const recovery = window.location.hash.includes("type=recovery");
    setRecoveryReady(recovery);
    if (!recovery)
      toast.error(
        "That password reset link is missing or has expired. Request a new one to continue.",
      );
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Your password has been updated.");
    await navigate({ to: "/dashboard" });
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-12">
      <div className="w-full max-w-[420px] rounded-2xl border border-border bg-card p-7 shadow-lg sm:p-9">
        <Link to="/" className="mb-8 flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary">
            <Boxes className="size-5 text-primary-foreground" />
          </span>
          <span className="font-display text-lg font-extrabold tracking-[-0.05em]">StockBook</span>
        </Link>
        <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <KeyRound className="size-5" />
        </span>
        <h1 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.05em]">
          Choose a new password.
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Use at least eight characters to keep your workspace secure.
        </p>
        {recoveryReady ? (
          <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <Button className="w-full" disabled={busy}>
              {busy ? "Updating…" : "Update password"}
              <ArrowRight className="size-4" />
            </Button>
          </form>
        ) : (
          <Button asChild className="mt-6 w-full">
            <Link to="/auth">Back to sign in</Link>
          </Button>
        )}
      </div>
    </main>
  );
}
