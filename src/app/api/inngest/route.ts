import { serve } from "inngest/next";

import { inngest } from "@/lib/inngest/client";
import { functions } from "@/lib/inngest/functions";

/*
 * Inngest webhook endpoint. Serves GET + POST + PUT per the Inngest
 * protocol:
 *   - GET:  introspection — Inngest reads function manifest here
 *   - PUT:  sync — Inngest pushes function updates to our app
 *   - POST: execute — Inngest invokes a specific function step
 *
 * Node runtime (not Edge) because our functions reach Prisma, the
 * Anthropic SDK, and sharp — all of which need Node-only APIs.
 */
export const runtime = "nodejs";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions,
  // Signing key auth is picked up from INNGEST_SIGNING_KEY in the env.
});
