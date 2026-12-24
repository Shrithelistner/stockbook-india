import { useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  ArrowUpRight,
  Boxes,
  Building2,
  ClipboardCheck,
  ChartNoAxesCombined,
  ChevronRight,
  CircleHelp,
  Home,
  MapPinned,
  MoreHorizontal,
  Package2,
  Settings2,
  Scale,
  Lightbulb,
  Store,
  Target,
  UsersRound,
  LogOut,
  PanelLeft,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadAccess } from "@/lib/stockbook-access";
import { useNavigate } from "@tanstack/react-router";

const navigation = [
  { title: "Overview", to: "/dashboard", icon: Home, section: "WORKSPACE" },
  { title: "Entries", to: "/entries", icon: Activity, section: "WORKSPACE" },
  { title: "Purchases", to: "/purchases", icon: Store, section: "WORKSPACE" },
  { title: "Stock count", to: "/stock-count", icon: ClipboardCheck, section: "CATALOGUE" },
  { title: "Items", to: "/items", icon: Package2, section: "CATALOGUE" },
  { title: "Customers", to: "/customers", icon: UsersRound, section: "RELATIONSHIPS" },
  { title: "Suppliers", to: "/suppliers", icon: Store, section: "RELATIONSHIPS" },
  { title: "Sales team", to: "/salesmen", icon: Building2, section: "PEOPLE" },
  { title: "Analytics", to: "/analytics", icon: ChartNoAxesCombined, section: "OWNER" },
  { title: "Sales Assist", to: "/sales-assist", icon: Target, section: "OWNER" },
  { title: "Stock insights", to: "/stock-insights", icon: Lightbulb, section: "OWNER" },
  { title: "Opening balances", to: "/opening-balances", icon: Scale, section: "OWNER" },
] as const;

const footerLinks = [
  { title: "Locations", to: "/locations", icon: MapPinned },
  { title: "Activity log", to: "/activity", icon: Activity },
  { title: "Users", to: "/users", icon: UsersRound },
  { title: "Business settings", to: "/settings", icon: Settings2 },
] as const;

export function StockbookShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (router) => router.location.pathname });
  const { user, ready } = useStockbookAuth();
  const [collapsed, setCollapsed] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const access = useQuery({
    queryKey: ["stockbook", "access", user?.id],
    enabled: Boolean(user),
    queryFn: loadAccess,
  });
  const currentTitle =
    [...navigation, ...footerLinks].find((item) => pathname.startsWith(item.to))?.title ??
    "StockBook";

  if (pathname === "/" || pathname === "/auth" || pathname === "/reset-password")
    return <>{children}</>;

  const displayName =
    typeof user?.user_metadata["display_name"] === "string"
      ? user.user_metadata["display_name"]
      : (user?.email?.split("@")[0] ?? "Your account");

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    const { error } = await supabase.auth.signOut();
    if (error) return;
    await navigate({ to: "/auth" });
  }

  if (!access.data || access.isLoading)
    return (
      <div className="min-h-screen bg-background p-8">
        <p>
          {access.isLoading
            ? "Checking workspace access…"
            : "Your workspace access is disabled or not assigned. Contact the owner."}
        </p>
        <button className="mt-4 text-primary" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
    );
  if (access.data.role === "staff")
    return (
      <div className="min-h-screen bg-background">
        <header className="flex items-center justify-between border-b bg-card px-6 py-4">
          <Link to="/staff" className="font-display text-lg font-bold">
            StockBook · Staff
          </Link>
          <div className="flex gap-4">
            <Link to="/entries" className="text-sm font-semibold text-primary">
              Entries
            </Link>
            <Link to="/purchases" className="text-sm font-semibold text-primary">
              Purchases
            </Link>
            <Link to="/stock-count" className="text-sm font-semibold text-primary">
              Stock count
            </Link>
          </div>
          <button onClick={() => void signOut()} className="text-sm font-semibold text-primary">
            Sign out
          </button>
        </header>
        <main className="p-6">{children}</main>
      </div>
    );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 lg:flex ${collapsed ? "w-[76px]" : "w-[252px]"}`}
      >
        <div
          className={`flex h-[88px] items-center ${collapsed ? "justify-center px-2" : "gap-3 px-6"}`}
        >
          <BrandMark />
          {!collapsed && (
            <div>
              <div className="font-display text-[18px] font-extrabold tracking-[-0.06em] text-sidebar-foreground">
                StockBook
              </div>
              <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-sidebar-foreground/55">
                TRADE, IN ORDER
              </div>
            </div>
          )}
        </div>

        {!collapsed ? (
          <div className="mx-4 mb-5 rounded-xl border border-sidebar-border bg-sidebar-accent/70 px-3 py-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.17em] text-sidebar-foreground/55">
                Your workspace
              </span>
              <ChevronRight className="size-3.5 text-sidebar-foreground/45" />
            </div>
            <div className="mt-1.5 truncate text-sm font-semibold text-sidebar-foreground">
              Trading desk
            </div>
            <div className="mt-1 text-[11px] text-sidebar-foreground/55">India · INR</div>
          </div>
        ) : (
          <div className="mb-5 flex justify-center">
            <span
              aria-label="India, Indian rupees"
              className="flex size-10 items-center justify-center rounded-xl border border-sidebar-border bg-sidebar-accent/70 text-[11px] font-semibold text-sidebar-foreground/70"
            >
              ₹
            </span>
          </div>
        )}

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-5" aria-label="Main navigation">
          {(["WORKSPACE", "CATALOGUE", "RELATIONSHIPS", "PEOPLE", "OWNER"] as const).map(
            (section) => {
              const links = navigation.filter((item) => item.section === section);
              if (links.length === 0) return null;
              return (
                <div key={section}>
                  {!collapsed && (
                    <p className="mb-1.5 px-3 text-[10px] font-bold tracking-[0.18em] text-sidebar-foreground/40">
                      {section}
                    </p>
                  )}
                  <div className="space-y-1">
                    {links.map(({ title, to, icon: Icon }) => {
                      const active = pathname.startsWith(to);
                      return (
                        <Link
                          key={to}
                          to={to}
                          aria-current={active ? "page" : undefined}
                          aria-label={collapsed ? title : undefined}
                          title={collapsed ? title : undefined}
                          className={`group flex h-10 items-center rounded-lg text-[13px] font-medium transition-colors ${collapsed ? "justify-center px-1" : "gap-3 px-3"} ${active ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-sm" : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground"}`}
                        >
                          <Icon
                            className={`size-[17px] shrink-0 ${active ? "" : "opacity-75 group-hover:opacity-100"}`}
                            strokeWidth={1.8}
                          />
                          {!collapsed && <span className="flex-1">{title}</span>}
                          {active && !collapsed && (
                            <span className="size-1.5 rounded-full bg-current opacity-65" />
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            },
          )}

          <div>
            {!collapsed && (
              <p className="mb-1.5 px-3 text-[10px] font-bold tracking-[0.18em] text-sidebar-foreground/40">
                SETTINGS
              </p>
            )}
            <div className="space-y-1">
              {footerLinks.map(({ title, to, icon: Icon }) => {
                const active = pathname.startsWith(to);
                return (
                  <Link
                    key={to}
                    to={to}
                    aria-label={collapsed ? title : undefined}
                    title={collapsed ? title : undefined}
                    className={`flex h-10 items-center rounded-lg text-[13px] font-medium transition-colors ${collapsed ? "justify-center px-1" : "gap-3 px-3"} ${active ? "bg-sidebar-primary text-sidebar-primary-foreground" : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground"}`}
                  >
                    <Icon className="size-[17px] shrink-0 opacity-80" strokeWidth={1.8} />
                    {!collapsed && title}
                  </Link>
                );
              })}
            </div>
          </div>
        </nav>

        {!collapsed && (
          <div className="m-3 rounded-xl border border-sidebar-border bg-sidebar-accent/50 p-3.5">
            <div className="mb-2 flex size-8 items-center justify-center rounded-lg bg-sidebar-primary/15 text-sidebar-primary">
              <CircleHelp className="size-4" />
            </div>
            <p className="text-xs font-semibold">A little help goes a long way</p>
            <p className="mt-1 text-[11px] leading-relaxed text-sidebar-foreground/55">
              Keep your catalogue tidy and the rest follows.
            </p>
            <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-sidebar-primary">
              Getting started <ArrowUpRight className="size-3" />
            </span>
          </div>
        )}
      </aside>

      <div
        className={`min-h-screen transition-[padding] duration-200 ${collapsed ? "lg:pl-[76px]" : "lg:pl-[252px]"}`}
      >
        <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between border-b border-border/70 bg-background/90 px-4 backdrop-blur-md sm:px-7 lg:px-9">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <button
              type="button"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-pressed={collapsed}
              onClick={() => setCollapsed((value) => !value)}
              className="hidden size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring lg:flex"
            >
              <PanelLeft className="size-4" />
            </button>
            <span className="truncate text-muted-foreground">Workspace</span>
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/50" />
            <span className="truncate font-semibold text-foreground">{currentTitle}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  aria-label="More workspace options"
                  className="flex size-9 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
                >
                  <MoreHorizontal className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onSelect={() => void navigate({ to: "/stock-count" })}>
                  <ClipboardCheck className="mr-2 size-4" /> Stock count
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate({ to: "/opening-balances" })}>
                  <Scale className="mr-2 size-4" /> Opening balances
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate({ to: "/stock-insights" })}>
                  <Lightbulb className="mr-2 size-4" /> Stock insights
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate({ to: "/analytics" })}>
                  <ChartNoAxesCombined className="mr-2 size-4" /> Analytics
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate({ to: "/sales-assist" })}>
                  <Target className="mr-2 size-4" /> Sales Assist
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void navigate({ to: "/locations" })}>
                  <MapPinned className="mr-2 size-4" /> Managed locations
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate({ to: "/activity" })}>
                  <Activity className="mr-2 size-4" /> Activity log
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate({ to: "/users" })}>
                  Users
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate({ to: "/settings" })}>
                  Business settings
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate({ to: "/profile" })}>
                  <Settings2 className="mr-2 size-4" /> Account settings
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <span className="hidden rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground sm:inline-flex">
              INDIA · ₹ INR
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  aria-label="Open account menu"
                  className="flex size-9 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground transition-transform hover:scale-[1.03] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {(displayName.charAt(0) || "S").toUpperCase()}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="px-2 py-2">
                  <p className="truncate text-sm font-semibold">
                    {ready ? displayName : "Loading account…"}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void navigate({ to: "/profile" })}>
                  Account settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => void signOut()}
                  className="text-destructive focus:text-destructive"
                >
                  <LogOut className="mr-2 size-4" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="mx-auto min-h-[calc(100vh-68px)] max-w-[1600px] px-4 pb-28 pt-6 sm:px-7 sm:pt-8 lg:px-10 lg:pb-10">
          {children}
        </main>
      </div>

      <nav
        className="mobile-tab-shadow fixed inset-x-0 bottom-0 z-40 grid grid-cols-7 border-t border-border/80 bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg lg:hidden"
        aria-label="Mobile navigation"
      >
        {navigation
          .filter((item) => item.section !== "OWNER" && item.to !== "/stock-count")
          .map(({ title, to, icon: Icon }) => {
            const active = pathname.startsWith(to);
            return (
              <Link
                key={to}
                to={to}
                className={`flex min-h-[60px] flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${active ? "text-primary" : "text-muted-foreground"}`}
              >
                <span
                  className={`flex size-8 items-center justify-center rounded-xl ${active ? "bg-primary/10" : ""}`}
                >
                  <Icon className="size-[18px]" strokeWidth={active ? 2.2 : 1.8} />
                </span>
                <span>
                  {title === "Overview" ? "Home" : title === "Sales team" ? "Team" : title}
                </span>
              </Link>
            );
          })}
      </nav>
    </div>
  );
}

function BrandMark() {
  return (
    <span className="relative flex size-10 shrink-0 items-center justify-center rounded-[13px] bg-sidebar-primary shadow-sm">
      <Boxes className="size-[21px] text-sidebar-primary-foreground" strokeWidth={1.8} />
    </span>
  );
}
