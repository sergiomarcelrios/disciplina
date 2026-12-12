/*
 * POST /api/account/delete-request
 *
 * Sends a confirmation email to the authenticated user with a tokenized link.
 * The actual delete happens at /api/account/delete-confirm?token=... — never
 * via this endpoint, to prevent CSRF or accidental deletion.
 */
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { auth } from "@/auth";
import { isSameOrigin } from "@/lib/csrf";
import { env } from "@/lib/env";
import { createDeleteToken, logAudit } from "@/lib/db";

export const runtime = "nodejs";

const resend = new Resend(env.RESEND_API_KEY);

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const session = await auth();
  if (!session?.user?.id || !session.user.email) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const token = await createDeleteToken(session.user.id);
  const url = `${env.NEXTAUTH_URL}/api/account/delete-confirm?token=${encodeURIComponent(token)}`;

  await resend.emails.send({
    from: env.EMAIL_FROM,
    to: session.user.email,
    subject: "Confirm account deletion",
    text: [
      "Someone (you, presumably) asked to delete your Disciplina account.",
      "",
      "Click the link below within 30 minutes to confirm:",
      url,
      "",
      "If this wasn't you, ignore this email — nothing happens.",
    ].join("\n"),
  });

  await logAudit({
    userId: session.user.id,
    kind: "account_delete_request",
  });

  return NextResponse.json({ ok: true });
}
