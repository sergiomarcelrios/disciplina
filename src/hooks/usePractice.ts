"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiEnvelope } from "@/lib/api/envelope";

export type PracticeData = Record<string, never>;

async function fetchPractice(): Promise<ApiEnvelope<PracticeData>> {
  const res = await fetch("/api/practice");
  if (!res.ok) throw new Error(`GET /api/practice failed: ${res.status}`);
  return res.json();
}

export function usePractice() {
  return useQuery({ queryKey: ["practice"], queryFn: fetchPractice });
}
