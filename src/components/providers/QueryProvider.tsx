"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

/*
 * TanStack Query provider for all /app/* routes.
 *
 * Defaults per TASKS 2.7: retry 3 for GET, 0 for mutations; gcTime 5m;
 * staleTime 30s (keeps freshly-fetched data considered-fresh for 30s so
 * quick tab hops don't refetch).
 *
 * The QueryClient is created once per mount via lazy `useState` so it
 * survives strict-mode double-render and doesn't reset on parent re-render.
 */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 3,
            gcTime: 5 * 60 * 1000,
            staleTime: 30_000,
          },
          mutations: {
            retry: 0,
          },
        },
      }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
