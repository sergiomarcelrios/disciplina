"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiEnvelope } from "@/lib/api/envelope";

export type FocusData = Record<string, never>;

async function fetchFocus(): Promise<ApiEnvelope<FocusData>> {
  const res = await fetch("/api/focus");
  if (!res.ok) throw new Error(`GET /api/focus failed: ${res.status}`);
  return res.json();
}

export function useFocus() {
  return useQuery({ queryKey: ["focus"], queryFn: fetchFocus });
}
