/*
 * Audit-log helper. Single entry point for recording sensitive actions
 * (signin, account deletion, witness connect/disconnect, export, import).
 *
 * Sentry redaction strips the `meta` payload via the redactEvent hook —
 * keep `meta` to scalar values + arrays of scalars; never user-content prose.
 */
import { prisma } from "./prisma";

export type AuditKind =
  | "signin"
  | "signout"
  | "account_delete_request"
  | "account_delete_confirm"
  | "export"
  | "data_import"
  | "witness_connect"
  | "witness_disconnect"
  | "preference_change";

export async function logAudit(args: {
  userId: string | null;
  kind: AuditKind;
  meta?: Record<string, unknown>;
}): Promise<void> {
  await prisma.auditEvent.create({
    data: {
      userId: args.userId,
      kind: args.kind,
      meta: (args.meta ?? null) as never,
    },
  });
}
