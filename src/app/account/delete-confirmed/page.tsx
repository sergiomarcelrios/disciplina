/*
 * Landing page after a successful account deletion. Public — no auth needed
 * (the account no longer exists). Editorial voice.
 */
export default function DeleteConfirmed() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <div className="mono-label text-accent">DISCIPLINA</div>
        <h1 className="serif text-text mt-6 text-3xl leading-tight font-light tracking-tight italic">
          Done.
        </h1>
        <p className="serif text-text-muted mt-3 text-base italic">
          Your account and everything in it has been removed. Take care.
        </p>
      </div>
    </main>
  );
}
