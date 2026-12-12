import { redirect } from "next/navigation";

/*
 * Root entry point — bounces straight to /today. Middleware enforces auth
 * (sends unauthenticated traffic to /signin?callbackUrl=/today), so this
 * page never has to care about the session state itself.
 *
 * The earlier "DISCIPLINA / quieting." splash had no link out and stranded
 * users on the root URL; this redirect is the right behavior for an app
 * with no marketing surface.
 */
export default function Home() {
  redirect("/today");
}
