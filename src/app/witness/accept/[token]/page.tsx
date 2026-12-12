import { redirect } from "next/navigation";

import { AcceptInviteClient } from "@/components/practice/AcceptInviteClient";
import { requireAuthContext } from "@/lib/api/server";

/*
 * /witness/accept/[token] (task 11e.1)
 *
 * Public route intentionally — we want the invite link to be openable
 * even when the recipient isn't signed in. The auth check here
 * redirects to /signin with callbackUrl set to THIS path so signin
 * bounces back and the acceptance can complete in a single flow.
 *
 * Once authenticated, the client component POSTs /api/witness/accept
 * and renders the outcome (success / already accepted / expired /
 * revoked / self). Success redirects to /practice after a beat.
 */

interface PageProps {
  params: Promise<{ token: string }>;
}

export default async function AcceptInvitePage({ params }: PageProps) {
  const { token } = await params;
  const auth = await requireAuthContext();
  if (!auth) {
    redirect(`/signin?callbackUrl=${encodeURIComponent(`/witness/accept/${token}`)}`);
  }
  return <AcceptInviteClient token={token} />;
}
