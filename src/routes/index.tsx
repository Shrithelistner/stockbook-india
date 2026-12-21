import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  Boxes,
  ChartNoAxesCombined,
  CircleCheck,
  Layers3,
  PackageCheck,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { routeMeta } from "@/lib/stockbook";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: routeMeta(
      "Wholesale, without the busywork",
      "Keep your catalogue, customers, and suppliers together in one beautifully organized trading workspace.",
    ),
  }),
  component: Index,
});

function Index() {
  const { user, ready } = useStockbookAuth();
  return (
    <div className="min-h-screen overflow-hidden bg-background">
      <header className="relative z-10 mx-auto flex max-w-[1320px] items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Link to="/" className="flex items-center gap-3" aria-label="StockBook home">
          <span className="flex size-10 items-center justify-center rounded-[13px] bg-primary shadow-lg shadow-primary/15">
            <Boxes className="size-5 text-primary-foreground" />
          </span>
          <span>
            <span className="block font-display text-[18px] font-extrabold tracking-[-0.06em]">
              StockBook
            </span>
            <span className="block text-[9px] font-semibold tracking-[0.2em] text-muted-foreground">
              TRADE, IN ORDER
            </span>
          </span>
        </Link>
        <div className="flex items-center gap-3">
          <span className="hidden text-xs font-medium text-muted-foreground sm:block">
            Built for the way India trades
          </span>
          <Button asChild size="sm" className="rounded-full px-5">
            <Link to={user ? "/dashboard" : "/auth"}>
              {user ? "Open workspace" : "Sign in"}
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </div>
      </header>

      <main className="relative mx-auto max-w-[1320px] px-5 pb-20 sm:px-8 lg:px-12">
        <div className="pointer-events-none absolute -right-36 top-14 size-[550px] rounded-full landing-glow-sun" />
        <div className="pointer-events-none absolute -left-40 top-[390px] size-[460px] rounded-full landing-glow-leaf" />
        <section className="relative grid items-center gap-10 pb-16 pt-12 lg:grid-cols-[1.02fr_0.98fr] lg:gap-14 lg:pb-24 lg:pt-20">
          <div className="relative z-10 max-w-[650px]">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary/15 bg-card/80 px-3.5 py-2 text-[11px] font-semibold tracking-wide text-primary shadow-sm">
              <Sparkles className="size-3.5" /> THE WHOLESALE DESK, REIMAGINED
            </div>
            <h1 className="max-w-[620px] font-display text-[clamp(2.8rem,5.1vw,5.2rem)] font-extrabold leading-[1.02] tracking-[-0.07em] text-foreground">
              A clearer way to{" "}
              <span className="relative whitespace-nowrap text-primary">
                keep trade.
                <span className="absolute -bottom-1 left-0 -z-10 h-3 w-full rounded-full bg-gold-soft/40" />
              </span>
            </h1>
            <p className="mt-6 max-w-[530px] text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
              Your catalogue, your customers, your suppliers — all in one calm, considered workspace
              made for the rhythm of Indian wholesale.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button
                asChild
                size="lg"
                className="h-12 rounded-full px-6 shadow-lg shadow-primary/15"
              >
                <Link to={user ? "/dashboard" : "/auth"}>
                  {user ? "Go to your workspace" : "Get started"}
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <span className="flex items-center gap-2 px-2 text-xs font-medium text-muted-foreground">
                <BadgeCheck className="size-4 text-primary" /> Private to your business
              </span>
            </div>
            <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 border-t border-border/70 pt-6 text-[12px] font-medium text-muted-foreground">
              <span className="flex items-center gap-2">
                <CircleCheck className="size-4 text-primary" /> Rupees, the Indian way
              </span>
              <span className="flex items-center gap-2">
                <CircleCheck className="size-4 text-primary" /> No spreadsheet grids
              </span>
              <span className="flex items-center gap-2">
                <CircleCheck className="size-4 text-primary" /> Your records stay yours
              </span>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[570px] lg:ml-auto">
            <div className="absolute -inset-6 rounded-[38px] landing-hero-halo blur-2xl" />
            <div className="stockbook-grid relative overflow-hidden rounded-[26px] border border-border/90 bg-card p-5 landing-preview-shadow sm:p-7">
              <div className="flex items-center justify-between border-b border-border/80 pb-5">
                <div>
                  <p className="text-[10px] font-bold tracking-[0.18em] text-primary">
                    YOUR TRADING DESK
                  </p>
                  <p className="mt-1 font-display text-xl font-bold tracking-[-0.04em]">
                    Everything, in its place.
                  </p>
                </div>
                <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <ChartNoAxesCombined className="size-5" />
                </span>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <PreviewCard
                  icon={<Layers3 className="size-4" />}
                  label="Your catalogue"
                  value="Every item, one unit"
                  tone="green"
                />
                <PreviewCard
                  icon={<PackageCheck className="size-4" />}
                  label="Stock on hand"
                  value="Low-stock, at a glance"
                  tone="gold"
                />
                <PreviewCard
                  icon={<Boxes className="size-4" />}
                  label="Customers"
                  value="Accounts, all together"
                  tone="gold"
                />
                <PreviewCard
                  icon={<BadgeCheck className="size-4" />}
                  label="Suppliers"
                  value="Your trusted sources"
                  tone="green"
                />
              </div>
              <div className="mt-4 flex items-center justify-between rounded-xl bg-primary px-4 py-4 text-primary-foreground">
                <div>
                  <p className="text-[10px] font-semibold tracking-[0.15em] opacity-70">
                    A LITTLE MORE CLARITY
                  </p>
                  <p className="mt-1 text-sm font-semibold">Made for your way of doing business</p>
                </div>
                <span className="flex size-9 items-center justify-center rounded-full bg-primary-foreground/10">
                  <ArrowRight className="size-4" />
                </span>
              </div>
              <div className="absolute right-3 top-32 flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 shadow-lg sm:right-5">
                <span className="size-2 shrink-0 rounded-full bg-primary" />
                <span className="text-[11px] font-semibold">A good day to get organized</span>
              </div>
            </div>
            <div className="absolute -bottom-5 -left-4 hidden items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-xl sm:flex">
              <span className="flex size-9 items-center justify-center rounded-xl bg-gold-soft text-gold-deep">
                <PackageCheck className="size-4" />
              </span>
              <span>
                <span className="block text-xs font-bold">Thoughtful, not complicated</span>
                <span className="mt-0.5 block text-[10px] text-muted-foreground">
                  A workspace that works like you do
                </span>
              </span>
            </div>
          </div>
        </section>
        <section className="relative grid gap-4 border-t border-border/70 py-7 text-sm sm:grid-cols-3 sm:gap-8 lg:py-8">
          <div>
            <p className="font-display font-bold tracking-tight">Your catalogue, finally clear.</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Maala, Toran, beads and all the details that matter.
            </p>
          </div>
          <div>
            <p className="font-display font-bold tracking-tight">The people behind every order.</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Customers, suppliers and the team you trust.
            </p>
          </div>
          <div>
            <p className="font-display font-bold tracking-tight">Thoughtful by design.</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Clear lists, considered details and room to breathe.
            </p>
          </div>
        </section>
        <p className="pb-4 text-center text-[10px] text-muted-foreground/75">
          {ready ? "StockBook · India" : "A thoughtful workspace for everyday trade"}
        </p>
      </main>
    </div>
  );
}

function PreviewCard({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone: "green" | "gold";
}) {
  return (
    <div className="rounded-xl border border-border/80 bg-card/90 p-3.5">
      <span
        className={`mb-3 flex size-8 items-center justify-center rounded-lg ${tone === "green" ? "bg-primary/10 text-primary" : "bg-gold-soft text-gold-deep"}`}
      >
        {icon}
      </span>
      <p className="text-[10px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-[12px] font-semibold leading-snug">{value}</p>
    </div>
  );
}
