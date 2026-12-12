// No-op shim for `server-only` under vitest. The real module throws at
// build time if imported by a client component; in unit tests we're always
// on the server side, so the guard is redundant and shouldn't block tests.
export {};
