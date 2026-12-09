-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "previouslyRejectedCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "AuthToken" ADD COLUMN     "eventId" UUID;

-- AlterTable
ALTER TABLE "EmailOutbox" ADD COLUMN     "eventId" UUID;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "decisionsPublishedAt" TIMESTAMPTZ;

-- CreateIndex
CREATE INDEX "EmailOutbox_eventId_status_idx" ON "EmailOutbox"("eventId", "status");

-- AddForeignKey
ALTER TABLE "AuthToken" ADD CONSTRAINT "AuthToken_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailOutbox" ADD CONSTRAINT "EmailOutbox_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;
