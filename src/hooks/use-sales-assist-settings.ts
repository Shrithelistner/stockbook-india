import { useQuery } from "@tanstack/react-query";

import { useStockbookAuth } from "@/hooks/use-stockbook-auth";
import { loadPreferences } from "@/lib/stockbook-preferences";
import { asSalesAssistSettings } from "@/lib/stockbook-sales-assist";

/** The owner's reminder settings, or undefined until they have loaded. */
export function useSalesAssistSettings(enabled: boolean) {
  const { user } = useStockbookAuth();
  const prefs = useQuery({
    queryKey: ["stockbook", "preferences", user?.id],
    enabled: enabled && Boolean(user),
    queryFn: () => loadPreferences(user?.id ?? ""),
  });
  return {
    userId: user?.id,
    settings: prefs.data ? asSalesAssistSettings(prefs.data["sales_assist"]) : undefined,
  };
}
