/*
 * Signin page. Resend-based: we send both a magic-link URL and an 8-digit
 * OTP code (see src/lib/auth/send-verification.ts for why both). After
 * triggering the email we redirect to `/signin/check-email?email=…` so
 * the OTP form on the next page can prefill the email and know which
 * identifier to submit alongside the code.
 *
 * We bypass NextAuth's default verify-request redirect (it doesn't carry
 * the email through) by passing `redirect: false` to `signIn` and calling
 * Next's `redirect` ourselves. When `redirect: false` is set, `signIn`
 * returns the URL NextAuth would have redirected to — which is either the
 * verify-request page (success) or the error page (e.g. Resend rejected
 * the send). We propagate error URLs unchanged so the user sees
 * `?error=Configuration` on `/signin` instead of being stranded on the
 * OTP form with no token row to match against.
 */
import { redirect } from "next/navigation";

import { signIn } from "@/auth";

async function signInAction(formData: FormData): Promise<void> {
  "use server";
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!email) return;

  const result = await signIn("resend", {
    email,
    redirectTo: "/today",
    redirect: false,
  });
  const resultUrl = typeof result === "string" ? result : null;
  if (resultUrl?.includes("error=")) {
    redirect(resultUrl);
  }
  redirect(`/signin/check-email?email=${encodeURIComponent(email)}`);
}

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/*
 * Copy for the error banner. NextAuth surfaces a small set of error slugs
 * via the query string when its own flow fails. We only render a helpful
 * line for the two the user is likely to see during the email flow;
 * anything else falls through to a generic message so no failure is
 * silent.
 */
const ERROR_COPY: Record<string, string> = {
  Configuration:
    "That email couldn't be sent. Double-check the address — if you're using a non-owner address on the sandbox Resend project, it will be rejected.",
  Verification: "That code has expired or was already used. Request a fresh one.",
};

export default async function SignIn({ searchParams }: PageProps) {
  const search = await searchParams;
  const rawError = search.error;
  const errorSlug = Array.isArray(rawError) ? rawError[0] : rawError;
  const errorMessage =
    errorSlug && (ERROR_COPY[errorSlug] ?? "Something went wrong signing in. Try again.");

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <div className="mono-label text-accent">DISCIPLINA</div>
        <h1 className="serif text-text mt-6 text-3xl leading-tight font-light tracking-tight italic">
          Begin again.
        </h1>
        <p className="serif text-text-muted mt-3 text-base italic">
          Enter your email. We&rsquo;ll send a one-tap link and a code.
        </p>

        {errorMessage ? (
          <p
            role="alert"
            className="border-danger text-danger serif mt-6 border-l-2 py-2 pl-3 text-sm italic"
          >
            {errorMessage}
          </p>
        ) : null}

        <form action={signInAction} className="mt-10 flex flex-col gap-4">
          <label htmlFor="email" className="mono-label text-text-faint">
            EMAIL
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoFocus
            autoComplete="email"
            className="border-rule text-text serif focus:border-accent w-full border-b bg-transparent px-0 py-3 text-lg italic transition-colors outline-none"
            placeholder="you@example.com"
          />
          <button
            type="submit"
            className="border-accent text-accent hover:bg-accent hover:text-bg mt-4 self-start border px-6 py-2 text-sm tracking-wide uppercase transition-colors"
          >
            Send link
          </button>
        </form>
      </div>
    </main>
  );
}
