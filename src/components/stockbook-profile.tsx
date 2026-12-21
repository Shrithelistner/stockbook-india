import { useEffect, useState, type FormEvent } from "react";
import { updatePreferences } from "@/lib/stockbook-preferences";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BadgeCheck,
  CircleUserRound,
  KeyRound,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { supabase } from "@/integrations/supabase/client";
import { formatIndianNumber } from "@/lib/stockbook";

type ProfileRow = {
  display_name: string;
  user_id: string;
  preferences: Record<string, unknown>;
  updated_at: string;
};

export function ProfileWorkspace() {
  const { user } = useStockbookAuth();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [showTips, setShowTips] = useState(true);
  const [busy, setBusy] = useState(false);
  const profile = useQuery({
    queryKey: ["stockbook", "profile", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("user_id,display_name,preferences,updated_at")
        .eq("user_id", user?.id ?? "")
        .maybeSingle();
      if (error) throw error;
      const row = data as ProfileRow | null;
      const initialName =
        row?.display_name ||
        (typeof user?.user_metadata["display_name"] === "string"
          ? user.user_metadata["display_name"]
          : "");
      return { row, initialName };
    },
  });
  useEffect(() => {
    if (profile.data) setShowTips(profile.data.row?.preferences?.["show_helpful_tips"] !== false);
  }, [profile.data]);
  const counts = useQuery({
    queryKey: ["stockbook", "profile-counts", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const results = await Promise.all([
        supabase.from("items").select("id", { count: "exact", head: true }).is("deleted_at", null),
        supabase
          .from("customers")
          .select("id", { count: "exact", head: true })
          .is("deleted_at", null),
        supabase
          .from("suppliers")
          .select("id", { count: "exact", head: true })
          .is("deleted_at", null),
      ]);
      const error = results.find((result) => result.error)?.error;
      if (error) throw error;
      return results.reduce((sum, result) => sum + (result.count ?? 0), 0);
    },
  });

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.id) return;
    setBusy(true);
    const cleanName = name.trim();
    // Merge, so the Analytics PIN and Sales Assist settings in preferences are kept.
    const error = await updatePreferences(
      user.id,
      (current) => ({ ...current, show_helpful_tips: showTips }),
      cleanName,
    ).then(
      () => null,
      (e: unknown) => e,
    );
    if (error) {
      setBusy(false);
      toast.error("We couldn't save that profile change. Please try again.");
      return;
    }
    const { error: authError } = await supabase.auth.updateUser({
      data: { display_name: cleanName },
    });
    setBusy(false);
    if (authError)
      toast.message("Your profile name was saved. The account menu may take a moment to refresh.");
    else toast.success("Your profile is up to date.");
    await queryClient.invalidateQueries({ queryKey: ["stockbook", "profile", user.id] });
    await queryClient.invalidateQueries({ queryKey: ["stockbook", "profile-counts", user.id] });
  }

  const currentName = profile.data?.initialName ?? "";
  const shownName = name || currentName;

  return (
    <div className="mx-auto max-w-[1080px]">
      <div className="mb-7 flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <CircleUserRound className="size-[21px]" />
        </span>
        <div>
          <p className="text-[10px] font-bold tracking-[0.15em] text-primary">YOUR SPACE</p>
          <h1 className="font-display text-2xl font-extrabold tracking-[-0.05em] sm:text-[30px]">
            Account settings
          </h1>
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(280px,0.8fr)]">
        <section className="stockbook-surface rounded-2xl border border-border bg-card p-5 sm:p-7">
          <div className="flex items-center gap-3 border-b border-border/70 pb-5">
            <span className="flex size-10 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
              <UserRound className="size-[18px]" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold">Your profile</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                The name your workspace greets you by.
              </p>
            </div>
          </div>
          {profile.isLoading ? (
            <div className="mt-6 space-y-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : profile.isError ? (
            <Alert className="mt-5">
              <AlertDescription>
                We couldn't load your profile. Refresh this page and try again.
              </AlertDescription>
            </Alert>
          ) : (
            <form className="mt-6 space-y-5" onSubmit={(event) => void saveProfile(event)}>
              <div className="space-y-2">
                <Label htmlFor="profile-display-name">Display name</Label>
                <Input
                  id="profile-display-name"
                  autoComplete="name"
                  maxLength={120}
                  required
                  value={name || currentName}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Your name"
                />
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Up to 120 characters. Your email stays your sign-in address.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="profile-email">Sign-in email</Label>
                <Input id="profile-email" type="email" disabled value={user?.email ?? ""} />
                <p className="text-[11px] text-muted-foreground">
                  Email changes aren’t available from this screen.
                </p>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-border px-3.5 py-3">
                <div>
                  <Label
                    htmlFor="profile-helpful-tips"
                    className="cursor-pointer text-xs font-semibold"
                  >
                    Show workspace shortcuts
                  </Label>
                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    Keep the getting-started links on your overview.
                  </p>
                </div>
                <Switch
                  id="profile-helpful-tips"
                  checked={showTips}
                  onCheckedChange={setShowTips}
                />
              </div>
              <Button
                type="submit"
                disabled={
                  busy ||
                  (shownName.trim() === currentName.trim() &&
                    showTips === (profile.data?.row?.preferences?.["show_helpful_tips"] !== false))
                }
              >
                {busy ? "Saving…" : "Save profile and preferences"}
              </Button>
            </form>
          )}
        </section>

        <div className="space-y-5">
          <section className="stockbook-surface rounded-2xl border border-border bg-card p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ShieldCheck className="size-[18px]" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold">Your private workspace</h2>
                <p className="text-[10px] text-muted-foreground">
                  Only your account can access these records.
                </p>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-secondary/60 p-3">
                <p className="text-[9px] font-semibold tracking-wider text-muted-foreground">
                  YOUR BUSINESS RECORDS
                </p>
                <p className="mt-1 font-display text-2xl font-bold">
                  {counts.isLoading ? "—" : formatIndianNumber(counts.data ?? 0)}
                </p>
                <p className="mt-1 text-[10px] text-muted-foreground">not counting archived</p>
              </div>
              <div className="rounded-xl bg-secondary/60 p-3">
                <p className="text-[9px] font-semibold tracking-wider text-muted-foreground">
                  CURRENCY
                </p>
                <p className="mt-1 font-display text-2xl font-bold">₹ INR</p>
                <p className="mt-1 text-[10px] text-muted-foreground">India number format</p>
              </div>
            </div>
            <div className="mt-4 flex gap-2 rounded-xl border border-border px-3 py-3">
              <BadgeCheck className="mt-0.5 size-4 shrink-0 text-primary" />
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                Every edit is kept in your private activity history. Archived records can be
                reviewed without being hard-deleted.
              </p>
            </div>
          </section>
          <section className="stockbook-surface rounded-2xl border border-border bg-card p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
                <KeyRound className="size-[17px]" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold">Password and sign-in</h2>
                <p className="text-[10px] text-muted-foreground">
                  Keep the door to your workspace yours.
                </p>
              </div>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              Need a new password? Sign out and choose{" "}
              <span className="font-semibold text-foreground">Forgot password</span> on the sign-in
              screen.
            </p>
          </section>
        </div>
      </div>
      <Button variant="ghost" size="sm" className="mt-5" onClick={() => window.history.back()}>
        <ArrowLeft className="size-3.5" /> Back to workspace
      </Button>
    </div>
  );
}
