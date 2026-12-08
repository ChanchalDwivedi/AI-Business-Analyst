"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { observeAppearance } from "@/lib/appearance";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient());
  useEffect(observeAppearance, []);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
