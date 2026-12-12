import Link from "next/link";
import { redirect } from "next/navigation";

/*
 * After a user submits their email on /signin we redirect here with the
 * email in the query string. The user receives an email containing an
 * 8-digit OTP code (see src/lib/auth/send-verification.ts); this page
 * renders a plain HTML form that submits that code straight to the
 * NextAuth Resend callback as a GET request.
 *
 * Why GET and a plain HTML form:
 *   - NextAuth's email callback handler reads `token`, `email`, and
 *     `callbackUrl` from query params — the same shape the link in the
 *     email uses. A GET form reuses that handler exactly, so there's no
 *     second code path to maintain, no CSRF dance, and the form works
 *     with JavaScript disabled.
 *   - Keeping everything in the PWA's WebKit context matters on iOS —
 *     the whole reason for the OTP flow is that magic-link URLs in the
 *     user's Mail app open in Safari, which has a different cookie jar
 *     than the installed PWA. A same-origin form submission writes the
 *     session cookie inside the PWA.
 *
 * If `email` is missing from the query (user deep-linked here) we bounce
 * back to /signin rather than rendering a form that can't complete.
 */

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function CheckEmail({ searchParams }: PageProps) {
  const search = await searchParams;
  const rawEmail = search.email;
  const email = (Array.isArray(rawEmail) ? rawEmail[0] : rawEmail)?.trim().toLowerCase();
  if (!email) redirect("/signin");

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <div className="mono-label text-accent">DISCIPLINA</div>
        <h1 className="serif text-text mt-6 text-3xl leading-tight font-light tracking-tight italic">
          A code is on its way.
        </h1>
        <p className="serif text-text-muted mt-3 text-base italic">
          Check your inbox for an 8-digit code. Enter it below — it expires in ten minutes.
        </p>

        <form method="get" action="/api/auth/callback/resend" className="mt-10 flex flex-col gap-4">
          <input type="hidden" name="callbackUrl" value="/today" />
          <input type="hidden" name="email" value={email} />
          <label htmlFor="token" className="mono-label text-text-faint">
            CODE
          </label>
          <input
            id="token"
            name="token"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            pattern="[0-9]{8}"
            maxLength={8}
            placeholder="12345678"
            className="border-rule text-text serif focus:border-accent w-full border-b bg-transparent px-0 py-3 text-2xl font-light tracking-widest transition-colors outline-none"
          />
          <button
            type="submit"
            className="border-accent text-accent hover:bg-accent hover:text-bg mt-4 self-start border px-6 py-2 text-sm tracking-wide uppercase transition-colors"
          >
            Sign in
          </button>
        </form>

        <p className="serif text-text-faint mt-10 text-sm italic">
          Didn&rsquo;t get it?{" "}
          <Link className="underline" href="/signin">
            Try a different email
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
