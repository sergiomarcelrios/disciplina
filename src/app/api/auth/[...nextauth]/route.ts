/*
 * NextAuth catch-all route handler.
 * GET handles signin, callback, session, providers, csrf endpoints.
 * POST handles signin form submits + callback logic.
 */
import { handlers } from "@/auth";

export const { GET, POST } = handlers;

// Force Node runtime (Prisma adapter, Resend SDK).
export const runtime = "nodejs";
