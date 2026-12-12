/*
 * GET /api/export — full user-state JSON download.
 *
 * Authenticated. Streams a JSON file matching the prototype's export shape so
 * the import path (Phase 12a) can round-trip. Logs an audit event on every
 * successful export.
 *
 * Response: Content-Disposition attachment with timestamped filename.
 */
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { buildUserExport, logAudit } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const data = await buildUserExport(session.user.id);
  await logAudit({ userId: session.user.id, kind: "export" });

  const filename = `disciplina-export-${new Date().toISOString().slice(0, 10)}.json`;
  return new NextResponse(JSON.stringify(data, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
