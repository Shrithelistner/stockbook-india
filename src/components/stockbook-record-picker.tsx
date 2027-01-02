import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { formatIndianNumber, formatRupees } from "@/lib/stockbook";
import { roundPaise } from "@/lib/stockbook-entries";

type PickerType = "item" | "customer" | "supplier";
type Option = { id: string; name: string; detail: string };

/** "owes ₹500", or "advance ₹500" when the customer has paid more than billed. */
function owesText(outstanding: number) {
  const n = roundPaise(outstanding);
  return n > 0 ? `owes ${formatRupees(n)}` : n < 0 ? `advance ${formatRupees(-n)}` : "";
}

async function search(type: PickerType, q: string): Promise<Option[]> {
  const args = { p_query: q, p_offset: 0 };
  if (type === "item") {
    const r = await supabase.rpc("stockbook_stock", args);
    if (r.error) throw r.error;
    return r.data.map((i) => ({
      id: i.id,
      name: i.name,
      detail: `${formatIndianNumber(Number(i.current_stock))} ${i.unit} in stock`,
    }));
  }
  if (type === "customer") {
    const r = await supabase.rpc("stockbook_customer_balances", args);
    if (r.error) throw r.error;
    return r.data.map((c) => ({
      id: c.id,
      name: c.name,
      detail: owesText(Number(c.outstanding)),
    }));
  }
  const r = await supabase.rpc("stockbook_supplier_names", args);
  if (r.error) throw r.error;
  return r.data.map((s) => ({ id: s.id, name: s.name, detail: "" }));
}

/** Name of a record that was filled in for you (e.g. "Buy more"), before anyone searched for it. */
async function findName(type: PickerType, id: string): Promise<string> {
  const table = type === "item" ? "items" : type === "customer" ? "customers" : "suppliers";
  const own = await supabase.from(table).select("name").eq("id", id).maybeSingle();
  if (own.data?.name) return own.data.name;
  // Staff cannot read these tables, so look through the lists they are allowed to see.
  const fn =
    type === "item"
      ? "stockbook_stock"
      : type === "customer"
        ? "stockbook_customer_balances"
        : "stockbook_supplier_names";
  for (let offset = 0; offset < 1000; offset += 25) {
    const r = await supabase.rpc(fn, { p_query: "", p_offset: offset });
    if (r.error) throw r.error;
    const hit = r.data.find((x) => x.id === id);
    if (hit) return hit.name;
    if (r.data.length < 25) break;
  }
  return "";
}

/**
 * One box to search and pick an item, customer or supplier. Type a few letters, tap the name.
 * Customers can also be added from here without leaving the bill.
 */
export function RecordPicker({
  type,
  value,
  onChange,
  selectedLabel,
  label: customLabel,
}: {
  type: PickerType;
  value: string;
  onChange: (id: string) => void;
  /** Name to show for an already chosen record (e.g. when editing an entry). */
  selectedLabel?: string | null | undefined;
  /** Heading above the box, when "Item", "Customer" or "Supplier" is not enough. */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const q = useDebouncedValue(typed);
  const [names, setNames] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const result = useQuery({
    queryKey: ["stockbook", "entry-picker", type, q],
    enabled: open,
    queryFn: () => search(type, q),
  });
  const boxId = useId();
  const label =
    customLabel ?? (type === "item" ? "Item" : type === "customer" ? "Customer" : "Supplier");
  const known = value ? names[value] || selectedLabel || "" : "";
  const found = useQuery({
    queryKey: ["stockbook", "picker-name", type, value],
    enabled: Boolean(value) && !known,
    queryFn: () => findName(type, value),
  });
  const shown = known || (value ? (found.data ?? "") : "");
  const pick = (id: string, name: string) => {
    setNames((n) => ({ ...n, [id]: name }));
    onChange(id);
    setOpen(false);
    setTyped("");
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={boxId}>{label}</Label>
      {/* modal: without it the list cannot be scrolled inside a side panel. */}
      <Popover modal open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={boxId}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="h-10 w-full justify-between font-normal"
          >
            <span className={shown ? "truncate" : "truncate text-muted-foreground"}>
              {shown || (value ? `Chosen ${type}` : `Search and choose ${type}`)}
            </span>
            <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput
              placeholder={`Type ${type} name…`}
              value={typed}
              onValueChange={setTyped}
            />
            <CommandList>
              {result.isLoading ? (
                <p className="p-3 text-sm text-muted-foreground">Searching…</p>
              ) : result.isError ? (
                <p className="p-3 text-sm text-destructive">Could not load. Try again.</p>
              ) : (
                <>
                  <CommandEmpty>No {type} found.</CommandEmpty>
                  <CommandGroup>
                    {result.data?.map((o) => (
                      <CommandItem key={o.id} value={o.id} onSelect={() => pick(o.id, o.name)}>
                        <Check
                          className={`size-4 ${o.id === value ? "opacity-100" : "opacity-0"}`}
                        />
                        <span className="flex-1 truncate">{o.name}</span>
                        {o.detail && (
                          <span className="text-xs text-muted-foreground">{o.detail}</span>
                        )}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                  {(result.data?.length ?? 0) >= 25 && (
                    <p className="px-3 pb-2 text-xs text-muted-foreground">
                      Showing the first 25. Type more letters to narrow it down.
                    </p>
                  )}
                </>
              )}
            </CommandList>
          </Command>
          {type === "customer" && (
            <button
              type="button"
              className="flex w-full items-center gap-2 border-t px-3 py-2.5 text-sm font-semibold text-primary hover:bg-accent"
              onClick={() => {
                setOpen(false);
                setAdding(true);
              }}
            >
              <UserPlus className="size-4" /> New customer
            </button>
          )}
        </PopoverContent>
      </Popover>
      {adding && (
        <QuickAddCustomer
          initialName={typed}
          onCancel={() => setAdding(false)}
          onAdded={(id, name) => {
            setAdding(false);
            pick(id, name);
          }}
        />
      )}
    </div>
  );
}

function QuickAddCustomer({
  initialName,
  onAdded,
  onCancel,
}: {
  initialName: string;
  onAdded: (id: string, name: string) => void;
  onCancel: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [gstin, setGstin] = useState("");
  const [busy, setBusy] = useState(false);
  const cities = useQuery({
    queryKey: ["stockbook", "city-options"],
    queryFn: async () => {
      const r = await supabase.rpc("stockbook_city_options");
      if (r.error) throw r.error;
      return r.data;
    },
  });

  async function save() {
    if (!name.trim()) {
      toast.error("Enter the customer name.");
      return;
    }
    if (!city) {
      toast.error("Choose the city.");
      return;
    }
    setBusy(true);
    const r = await supabase.rpc("stockbook_quick_add_customer", {
      p_name: name.trim(),
      p_phone: phone.trim(),
      p_city: city,
      p_gstin: gstin.trim(),
    });
    setBusy(false);
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    toast.success(`${name.trim()} added.`);
    await qc.invalidateQueries({ queryKey: ["stockbook", "entry-picker", "customer"] });
    onAdded(r.data, name.trim());
  }

  return (
    <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
      <p className="text-sm font-semibold">New customer</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="quick-name" className="text-xs">
            Name
          </Label>
          <Input id="quick-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="quick-phone" className="text-xs">
            Mobile (optional)
          </Label>
          <Input
            id="quick-phone"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="quick-city" className="text-xs">
            City
          </Label>
          <Select value={city} onValueChange={setCity}>
            <SelectTrigger id="quick-city">
              <SelectValue placeholder={cities.isLoading ? "Loading…" : "Choose city"} />
            </SelectTrigger>
            <SelectContent>
              {cities.data?.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}, {c.state_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="quick-gstin" className="text-xs">
            GSTIN (optional)
          </Label>
          <Input
            id="quick-gstin"
            maxLength={15}
            value={gstin}
            onChange={(e) => setGstin(e.target.value.toUpperCase())}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        City not in the list? The owner can add it under Locations. Other details can be filled in
        later under Customers.
      </p>
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={() => void save()}>
          {busy ? "Adding…" : "Add customer"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
