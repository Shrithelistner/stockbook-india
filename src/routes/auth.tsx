import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { routeMeta } from "@/lib/stockbook";
import { supabase } from "@/integrations/supabase/client";
import { loadAccess } from "@/lib/stockbook-access";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: routeMeta("Sign in", "Sign in to your private StockBook trading workspace."),
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { user } = useStockbookAuth();
  const [mode, setMode] = useState<"signin" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user)
      void loadAccess().then((access) => {
        if (access?.enabled)
          void navigate({ to: access.role === "staff" ? "/staff" : "/dashboard" });
      });
  }, [navigate, user]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        toast.success("If that email belongs to an account, a reset link is on its way.");
        setMode("signin");
        return;
      }
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      const access = await loadAccess();
      if (!access?.enabled) {
        await supabase.auth.signOut();
        throw new Error("Your access is disabled or not assigned. Contact the owner.");
      }
      await navigate({ to: access.role === "staff" ? "/staff" : "/dashboard" });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "We couldn't complete that. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "forgot" ? "Let’s get you back in." : "Welcome back to work.";
  const description =
    mode === "forgot"
      ? "Enter your account email and we’ll send a secure password reset link."
      : "Sign in to pick up right where you left off.";

  return (
    <main className="relative grid min-h-screen overflow-hidden bg-background lg:grid-cols-[1.02fr_0.98fr]">
      <div className="pointer-events-none absolute -left-36 -top-32 size-[520px] rounded-full landing-glow-sun" />
      <section className="relative hidden flex-col justify-between overflow-hidden bg-sidebar px-10 py-9 text-sidebar-foreground lg:flex xl:px-16 xl:py-12">
        <div className="absolute inset-0 stockbook-grid opacity-25" />
        <div className="absolute -bottom-48 -left-36 size-[500px] rounded-full landing-glow-leaf" />
        <Link to="/" className="relative z-10 flex w-fit items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-[13px] bg-sidebar-primary">
            <Boxes className="size-5 text-sidebar-primary-foreground" />
          </span>
          <span>
            <span className="block font-display text-lg font-extrabold tracking-[-0.06em]">
              StockBook
            </span>
            <span className="block text-[9px] tracking-[0.2em] text-sidebar-foreground/55">
              TRADE, IN ORDER
            </span>
          </span>
        </Link>
        <div className="relative z-10 my-10 max-w-lg">
          <p className="mb-5 text-[10px] font-bold tracking-[0.2em] text-sidebar-primary">
            YOUR BUSINESS, IN BETTER ORDER
          </p>
          <h1 className="font-display text-5xl font-extrabold leading-[1.08] tracking-[-0.07em] xl:text-6xl">
            Trade has enough moving parts.
            <br />
            <span className="text-sidebar-primary">Your records don’t.</span>
          </h1>
          <p className="mt-6 max-w-md text-sm leading-7 text-sidebar-foreground/65">
            A thoughtful space for the catalogue and relationships that keep your wholesale business
            moving.
          </p>
          <div className="mt-8 flex items-center gap-3 rounded-xl border border-sidebar-border bg-sidebar-accent/70 px-4 py-3.5">
            <ShieldCheck className="size-5 shrink-0 text-sidebar-primary" />
            <p className="text-xs leading-relaxed text-sidebar-foreground/80">
              Your workspace is private. Your business details stay yours.
            </p>
          </div>
        </div>
        <p className="relative z-10 text-[10px] tracking-wide text-sidebar-foreground/45">
          Made for everyday trade across India · ₹ INR
        </p>
        <div className="absolute right-8 top-[27%] grid size-32 place-items-center rounded-[32px] border border-sidebar-border/80 bg-sidebar-accent/30 rotate-12">
          <Boxes className="size-12 text-sidebar-primary/40" />
        </div>
      </section>

      <section className="relative flex min-h-screen items-center justify-center px-5 py-12 sm:px-9">
        <div className="absolute left-5 top-6 lg:hidden">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary">
              <Boxes className="size-[18px] text-primary-foreground" />
            </span>
            <span className="font-display text-base font-extrabold tracking-[-0.05em]">
              StockBook
            </span>
          </Link>
        </div>
        <div className="w-full max-w-[420px]">
          <div className="mb-8 inline-flex size-12 items-center justify-center rounded-2xl border border-border bg-card text-primary shadow-sm">
            {mode === "forgot" ? <KeyRound className="size-5" /> : <Mail className="size-5" />}
          </div>
          <>
            {mode !== "forgot" && (
              <p className="mb-3 text-[10px] font-bold tracking-[0.17em] text-primary">
                A LITTLE MORE CLARITY, EVERY DAY
              </p>
            )}
            <h2 className="font-display text-[32px] font-extrabold leading-tight tracking-[-0.06em]">
              {title}
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
            <form className="mt-7 space-y-4" onSubmit={(event) => void submit(event)}>
              <div className="space-y-2">
                <Label htmlFor="email">Email address</Label>
                <Input
                  id="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="you@yourbusiness.in"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </div>
              {mode !== "forgot" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    {mode === "signin" && (
                      <button
                        type="button"
                        className="text-xs font-semibold text-primary hover:underline"
                        onClick={() => setMode("forgot")}
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="At least 8 characters"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                      minLength={8}
                      className="pr-11"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>
              )}
              <Button type="submit" disabled={busy} className="mt-2 h-11 w-full rounded-lg">
                {busy ? "One moment…" : mode === "forgot" ? "Send reset link" : "Sign in"}
                {!busy && <ArrowRight className="size-4" />}
              </Button>
            </form>
            <div className="mt-6 border-t border-border pt-5 text-center text-xs text-muted-foreground">
              {mode === "forgot" ? (
                <button
                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                  onClick={() => setMode("signin")}
                >
                  <ArrowLeft className="size-3" /> Back to sign in
                </button>
              ) : (
                "Staff accounts are created by the business owner. Contact your owner for access."
              )}
            </div>
            <p className="mt-5 text-center text-[10px] leading-relaxed text-muted-foreground/80">
              By continuing, you agree to keep your account details accurate and your sign-in
              secure.
            </p>
          </>
        </div>
      </section>
    </main>
  );
}
