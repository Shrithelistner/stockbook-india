import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useState, type FormEvent } from "react";
import { BackupCard } from "@/components/stockbook-backup";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ShieldCheck, UserPlus, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { staffPermissions, financialYearLabel } from "@/lib/stockbook-access";
import { createStaffLogin } from "@/lib/stockbook-users.functions";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import type { Json, Tables } from "@/integrations/supabase/types";

const permissionLabels = {
  sales: "Enter sales",
  purchases: "Enter purchases",
  payments: "Enter payments",
  returns: "Enter returns",
  adjustments: "Enter adjustments",
  discounts: "Enter discounts allowed",
  write_offs: "Enter bad debt write-offs",
  balance_adjustments: "Adjust customer and supplier balances",
  edit_own: "Edit own entries within 24 hours",
  delete_own: "Delete own entries within 24 hours",
};
function Header({ title, description }: { title: string; description: string }) {
  return (
    <header className="mb-7">
      <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-primary">
        <ShieldCheck className="size-4" /> Owner only
      </p>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
    </header>
  );
}
export function UsersPage() {
  const queryClient = useQueryClient();
  const create = useServerFn(createStaffLogin);
  const [open, setOpen] = useState(false);
  const [typed, setQ] = useState("");
  const q = useDebouncedValue(typed);
  const [page, setPage] = useState(0);
  const users = useQuery({
    queryKey: ["stockbook", "users", q, page],
    queryFn: async () => {
      const result = await supabase
        .from("user_roles")
        .select("*")
        .ilike("display_name", `%${q.replaceAll("%", "")}%`)
        .order("created_at")
        .order("user_id")
        .range(page * 25, page * 25 + 24);
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const add = useMutation({
    mutationFn: create,
    onSuccess: async () => {
      toast.success("Staff login created. Share the temporary password securely.");
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["stockbook", "users"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const update = useMutation({
    mutationFn: async ({
      id,
      enabled,
      permissions,
    }: {
      id: string;
      enabled: boolean;
      permissions: NonNullable<Json>;
    }) => {
      const result = await supabase
        .from("user_roles")
        .update({ enabled, permissions })
        .eq("user_id", id)
        .select("user_id")
        .single();
      if (result.error) throw result.error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["stockbook", "users"] });
      toast.success("Staff access updated.");
    },
    onError: (e) => toast.error(e.message),
  });
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    add.mutate({
      data: {
        email: String(form.get("email")),
        name: String(form.get("name")),
        password: String(form.get("password")),
      },
    });
  }
  return (
    <div className="mx-auto max-w-5xl">
      <Header
        title="Users"
        description="Create staff logins and control what each person can do. Sales Assist, Analytics, profit and margin reports remain owner-only."
      />
      <div className="mb-5 flex flex-wrap justify-between gap-3">
        <Input
          aria-label="Search users"
          value={typed}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(0);
          }}
          placeholder="Search users by name"
          className="max-w-sm"
        />
        <Button onClick={() => setOpen(true)}>
          <UserPlus className="size-4" /> Add staff
        </Button>
      </div>
      <div className="space-y-4">
        {users.isError && <p role="alert">Users could not be loaded.</p>}
        {users.isLoading && <p>Loading users…</p>}
        {users.data?.map((user) => {
          const permissions =
            user.permissions &&
            typeof user.permissions === "object" &&
            !Array.isArray(user.permissions)
              ? user.permissions
              : {};
          return (
            <section
              key={user.user_id}
              className="stockbook-surface rounded-2xl border bg-card p-5"
            >
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-bold">{user.display_name || user.email}</h2>
                  <p className="text-xs text-muted-foreground">
                    {user.email} ·{" "}
                    {user.role === "owner"
                      ? "Owner"
                      : user.enabled
                        ? "Staff · Enabled"
                        : "Staff · Disabled"}
                  </p>
                </div>
                {user.role === "staff" && (
                  <div className="flex items-center gap-2">
                    <Label htmlFor={`enabled-${user.user_id}`}>Login enabled</Label>
                    <Switch
                      id={`enabled-${user.user_id}`}
                      checked={user.enabled}
                      disabled={update.isPending}
                      onCheckedChange={(enabled) =>
                        update.mutate({ id: user.user_id, enabled, permissions: user.permissions })
                      }
                    />
                  </div>
                )}
              </div>
              {user.role === "staff" && (
                <div className="mt-5 grid gap-4 border-t pt-5 sm:grid-cols-2">
                  {staffPermissions.map((key) => (
                    <div key={key} className="flex items-center justify-between gap-3">
                      <Label htmlFor={`${user.user_id}-${key}`}>{permissionLabels[key]}</Label>
                      <Switch
                        id={`${user.user_id}-${key}`}
                        checked={permissions[key] === true}
                        disabled={update.isPending}
                        onCheckedChange={(checked) =>
                          update.mutate({
                            id: user.user_id,
                            enabled: user.enabled,
                            permissions: { ...permissions, [key]: checked },
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <div className="mt-4 flex gap-2">
        <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
          Previous
        </Button>
        <Button
          variant="outline"
          disabled={(users.data?.length ?? 0) < 25}
          onClick={() => setPage(page + 1)}
        >
          Next
        </Button>
      </div>
      <p className="mt-5 text-xs text-muted-foreground">
        Disabling access blocks data immediately, including existing signed-in sessions. Staff can
        see purchase cost, landed cost and stock value. Entry permissions never grant access to
        Sales Assist, Analytics, profit or margin reports.
      </p>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="overflow-y-auto p-6">
          <SheetHeader>
            <SheetTitle>Create staff login</SheetTitle>
            <SheetDescription>
              Set a temporary password of at least 12 characters and share it directly with your
              staff member.
            </SheetDescription>
          </SheetHeader>
          <form onSubmit={submit} className="mt-6 space-y-5">
            {[
              ["name", "Staff name", "text"],
              ["email", "Staff email", "email"],
              ["password", "Temporary password", "password"],
            ].map(([name, label, type]) => (
              <div key={name}>
                <Label htmlFor={`staff-${name}`}>{label}</Label>
                <Input
                  id={`staff-${name}`}
                  name={name}
                  type={type}
                  required
                  minLength={name === "password" ? 12 : 1}
                  autoComplete={name === "password" ? "new-password" : "off"}
                  className="mt-2"
                />
              </div>
            ))}
            <Button type="submit" disabled={add.isPending}>
              {add.isPending ? "Creating…" : "Create staff login"}
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
}
export function CompanySettingsPage() {
  const { user } = useStockbookAuth();
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: ["stockbook", "company"],
    queryFn: async () => {
      const result = await supabase.from("company_settings").select("*").maybeSingle();
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const save = useMutation({
    mutationFn: async (
      // Units and categories are kept on the item form, so this page leaves them alone.
      data: Omit<Tables<"company_settings">, "updated_at" | "item_units" | "item_categories">,
    ) => {
      const result = await supabase
        .from("company_settings")
        .upsert({ ...data, updated_at: new Date().toISOString() });
      if (result.error) throw result.error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["stockbook", "company"] });
      toast.success("Company settings saved.");
    },
    onError: (e) => toast.error(e.message),
  });
  const [gst, setGst] = useState<boolean | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [stateId, setStateId] = useState<string | null>(null);
  const states = useQuery({
    queryKey: ["stockbook", "states-list"],
    queryFn: async () => {
      const r = await supabase
        .from("states")
        .select("id,name")
        .is("deleted_at", null)
        .order("name");
      if (r.error) throw r.error;
      return r.data;
    },
  });
  const initial = settings.data;
  const currentYear = year ?? initial?.financial_year_start ?? 2026;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user) return;
    const form = new FormData(e.currentTarget);
    save.mutate({
      owner_id: user.id,
      company_name: String(form.get("company_name")),
      gst_enabled: gst ?? initial?.gst_enabled ?? false,
      gstin: String(form.get("gstin")),
      address: String(form.get("address")),
      phone: String(form.get("phone")),
      email: String(form.get("email")),
      financial_year_start: currentYear,
      state_id: stateId ?? initial?.state_id ?? null,
    });
  }
  return (
    <div className="mx-auto max-w-3xl">
      <Header
        title="Business settings"
        description="Your company profile, GST preference and April-to-March financial year."
      />
      {settings.isLoading ? (
        <p>Loading settings…</p>
      ) : settings.isError ? (
        <p role="alert">Settings could not be loaded.</p>
      ) : (
        <form
          key={initial?.updated_at ?? "new"}
          onSubmit={submit}
          className="stockbook-surface space-y-6 rounded-2xl border bg-card p-6"
        >
          <h2 className="flex items-center gap-2 font-bold">
            <Building2 className="size-5 text-primary" /> Company profile
          </h2>
          <div className="grid gap-5 sm:grid-cols-2">
            {[
              ["company_name", "Company name"],
              ["gstin", "GSTIN"],
              ["address", "Company address"],
              ["phone", "Company phone"],
              ["email", "Company email"],
            ].map(([name, label]) => (
              <div key={name}>
                <Label htmlFor={`company-${name}`}>{label}</Label>
                <Input
                  id={`company-${name}`}
                  name={name}
                  type={name === "email" ? "email" : "text"}
                  defaultValue={String(initial?.[name as keyof Tables<"company_settings">] ?? "")}
                  className="mt-2"
                />
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between border-t pt-5">
            <div>
              <Label htmlFor="gst-enabled">GST enabled</Label>
              <p className="mt-1 text-xs text-muted-foreground">
                Stores your GST preference for future transaction calculations.
              </p>
            </div>
            <Switch
              id="gst-enabled"
              checked={gst ?? initial?.gst_enabled ?? false}
              onCheckedChange={setGst}
            />
          </div>
          <div>
            <Label htmlFor="financial-year">Financial year start</Label>
            <Input
              id="financial-year"
              type="number"
              min={2000}
              max={2100}
              value={currentYear}
              onChange={(e) => setYear(Number(e.target.value))}
              className="mt-2 max-w-40"
              required
            />
            <p className="mt-2 text-sm text-muted-foreground">{financialYearLabel(currentYear)}</p>
          </div>
          <div>
            <Label htmlFor="company-state">GST registered state</Label>
            <Select value={stateId ?? initial?.state_id ?? ""} onValueChange={(v) => setStateId(v)}>
              <SelectTrigger id="company-state" className="mt-2 max-w-72">
                <SelectValue placeholder="Choose your state" />
              </SelectTrigger>
              <SelectContent>
                {states.data?.map((st) => (
                  <SelectItem key={st.id} value={st.id}>
                    {st.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-2 text-sm text-muted-foreground">
              Invoices to customers in this state show CGST + SGST; other states show IGST.
            </p>
          </div>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save settings"}
          </Button>
        </form>
      )}
      <BackupCard />
    </div>
  );
}
