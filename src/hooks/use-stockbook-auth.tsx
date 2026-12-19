import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";

type StockbookAuthValue = {
  user: User | null;
  ready: boolean;
};

const StockbookAuthContext = createContext<StockbookAuthValue | null>(null);

export function StockbookAuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setUser(data.session?.user ?? null);
      setReady(true);
    });
    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      setReady(true);
      if (event === "SIGNED_OUT") {
        void (async () => {
          await queryClient.cancelQueries();
          queryClient.clear();
          await router.invalidate();
        })();
      } else if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        void queryClient.invalidateQueries();
        void router.invalidate();
      }
    });
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [queryClient, router]);

  const value = useMemo(() => ({ user, ready }), [user, ready]);
  return <StockbookAuthContext.Provider value={value}>{children}</StockbookAuthContext.Provider>;
}

export function useStockbookAuth(): StockbookAuthValue {
  const context = useContext(StockbookAuthContext);
  if (!context) throw new Error("StockBook auth is not available outside its provider.");
  return context;
}
