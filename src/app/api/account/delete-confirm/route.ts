/*
 * GET /api/account/delete-confirm?token=...
 *
 * Validates the token, cascades deletes through every user-owned table
 * (Prisma onDelete: Cascade), writes an audit event referencing the
 * email-only (since the userId is gone), and signs the user out by clearing
 * the session cookie via the NextAuth handler chain.
 *
 * If the token is invalid/expired/used, redirects to /signin?error=invalid_token.
 *
 * NOTE: the audit row uses userId=null (set on cascade) but stores the
 * deleted email in `meta.email` so the deletion is traceable. Email is the
 * one piece of "PII" we keep in audit logs — it's the user's identity.
 */
import { NextResponse } from "next/server";
import { consumeDeleteToken, deleteUserCascade, getUserById, logAudit } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  if (!token) {
    return NextResponse.redirect(new URL("/signin?error=missing_token", req.url));
  }

  const userId = await consumeDeleteToken(token);
  if (!userId) {
    return NextResponse.redirect(new URL("/signin?error=invalid_token", req.url));
  }

  const user = await getUserById(userId);
  await deleteUserCascade(userId);
  // userId is now gone; pass null + record the email in meta.
  await logAudit({
    userId: null,
    kind: "account_delete_confirm",
    meta: { email: user?.email ?? null },
  });

  // Cookie scope: NextAuth uses authjs.session-token. Clear it so the user
  // is fully signed out post-deletion.
  const res = NextResponse.redirect(new URL("/account/delete-confirmed", req.url));
  res.cookies.set("authjs.session-token", "", { maxAge: 0, path: "/" });
  res.cookies.set("__Secure-authjs.session-token", "", { maxAge: 0, path: "/" });
  return res;
}
