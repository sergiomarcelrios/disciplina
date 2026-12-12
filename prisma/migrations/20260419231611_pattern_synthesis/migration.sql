-- CreateTable
CREATE TABLE "PatternSynthesis" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "themes" TEXT[],
    "tensions" TEXT[],
    "openings" TEXT[],
    "sourceWeekCount" INTEGER NOT NULL,
    "generatedAt" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "PatternSynthesis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PatternSynthesis_userId_key" ON "PatternSynthesis"("userId");

-- AddForeignKey
ALTER TABLE "PatternSynthesis" ADD CONSTRAINT "PatternSynthesis_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
