-- CreateTable
CREATE TABLE "WitnessInvite" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "inviterUserId" TEXT NOT NULL,
    "accepterUserId" TEXT,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(6),
    "revokedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WitnessInvite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WitnessInvite_token_key" ON "WitnessInvite"("token");

-- CreateIndex
CREATE INDEX "WitnessInvite_inviterUserId_idx" ON "WitnessInvite"("inviterUserId");

-- CreateIndex
CREATE INDEX "WitnessInvite_expiresAt_idx" ON "WitnessInvite"("expiresAt");

-- AddForeignKey
ALTER TABLE "WitnessInvite" ADD CONSTRAINT "WitnessInvite_inviterUserId_fkey" FOREIGN KEY ("inviterUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WitnessInvite" ADD CONSTRAINT "WitnessInvite_accepterUserId_fkey" FOREIGN KEY ("accepterUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
