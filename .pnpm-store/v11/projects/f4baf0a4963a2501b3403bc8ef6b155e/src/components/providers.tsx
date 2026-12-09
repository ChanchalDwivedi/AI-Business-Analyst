"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { observeAppearance, useAppearance } from "@/lib/appearance";
import { useAccount } from "@/lib/account";
import { cleanTemporaryDashboardStorage } from "@/lib/dashboards";
import { LocaleProvider } from "@/lib/locale";

function AccountAppearance() {
  const preference = useAccount().data?.account?.appearance ?? null;
  useEffect(() => {
    if (useAppearance.getState().accountAppearance !== preference) {
      useAppearance.getState().setAccountAppearance(preference);
    }
  }, [preference]);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient());
  useEffect(observeAppearance, []);
  useEffect(() => {
    cleanTemporaryDashboardStorage();
    const timer = window.setInterval(cleanTemporaryDashboardStorage, 60_000);
    document.addEventListener("visibilitychange", cleanTemporaryDashboardStorage);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", cleanTemporaryDashboardStorage);
    };
  }, []);

  return <QueryClientProvider client={client}><LocaleProvider><AccountAppearance />{children}</LocaleProvider></QueryClientProvider>;
}
