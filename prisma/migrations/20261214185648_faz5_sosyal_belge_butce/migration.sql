-- CreateEnum
CREATE TYPE "MediaKind" AS ENUM ('PHOTO', 'VIDEO');

-- CreateEnum
CREATE TYPE "MediaVisibility" AS ENUM ('PUBLIC', 'EVENT');

-- CreateEnum
CREATE TYPE "ModerationStatus" AS ENUM ('VISIBLE', 'HIDDEN');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('OPEN', 'RESOLVED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "CertificateKind" AS ENUM ('PARTICIPANT', 'INSTRUCTOR', 'ASSISTANT_INSTRUCTOR', 'JURY', 'AWARD');

-- CreateEnum
CREATE TYPE "CertificateStatus" AS ENUM ('ISSUED', 'REVOKED');

-- CreateEnum
CREATE TYPE "SupportKind" AS ENUM ('CASH', 'IN_KIND');

-- CreateEnum
CREATE TYPE "BudgetEntryKind" AS ENUM ('INCOME', 'EXPENSE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FilePurpose" ADD VALUE 'MEDIA_PHOTO';
ALTER TYPE "FilePurpose" ADD VALUE 'SPONSOR_LOGO';

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "workspaceId" UUID;

-- CreateTable
CREATE TABLE "Announcement" (
    "id" UUID NOT NULL,
    "eventId" UUID,
    "title" VARCHAR(150) NOT NULL,
    "body" TEXT NOT NULL,
    "audience" "EventRole"[],
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "sendEmail" BOOLEAN NOT NULL DEFAULT false,
    "publishAt" TIMESTAMPTZ NOT NULL,
    "publishedAt" TIMESTAMPTZ,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "eventId" UUID,
    "kind" VARCHAR(40) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "link" VARCHAR(300),
    "dedupeKey" VARCHAR(200),
    "readAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailTemplateOverride" (
    "id" UUID NOT NULL,
    "templateKey" VARCHAR(80) NOT NULL,
    "subject" VARCHAR(200) NOT NULL,
    "body" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailTemplateOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAlbum" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "visibility" "MediaVisibility" NOT NULL DEFAULT 'EVENT',
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAlbum_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaItem" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "albumId" UUID,
    "uploaderId" UUID,
    "kind" "MediaKind" NOT NULL,
    "fileId" UUID,
    "thumbFileId" UUID,
    "videoUrl" VARCHAR(300),
    "width" INTEGER,
    "height" INTEGER,
    "caption" VARCHAR(1000) NOT NULL DEFAULT '',
    "visibility" "MediaVisibility" NOT NULL DEFAULT 'EVENT',
    "status" "ModerationStatus" NOT NULL DEFAULT 'VISIBLE',
    "moderatedById" UUID,
    "moderatedAt" TIMESTAMPTZ,
    "moderationNote" VARCHAR(500),
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaLike" (
    "itemId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaLike_pkey" PRIMARY KEY ("itemId","userId")
);

-- CreateTable
CREATE TABLE "MediaComment" (
    "id" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "authorId" UUID,
    "body" VARCHAR(1000) NOT NULL,
    "status" "ModerationStatus" NOT NULL DEFAULT 'VISIBLE',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaTag" (
    "id" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "userId" UUID,
    "teamId" UUID,

    CONSTRAINT "MediaTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaReport" (
    "id" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "commentId" UUID,
    "reporterId" UUID,
    "reason" VARCHAR(500) NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'OPEN',
    "resolvedById" UUID,
    "resolvedAt" TIMESTAMPTZ,
    "resolution" VARCHAR(500),
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CertificateTemplate" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "kind" "CertificateKind" NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "signatoryName" VARCHAR(120) NOT NULL,
    "signatoryTitle" VARCHAR(120) NOT NULL,
    "accentColor" VARCHAR(7) NOT NULL DEFAULT '#0F766E',
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "CertificateTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Certificate" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "templateId" UUID,
    "userId" UUID NOT NULL,
    "kind" "CertificateKind" NOT NULL,
    "awardCategoryId" UUID,
    "number" VARCHAR(40) NOT NULL,
    "recipientName" VARCHAR(150) NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "body" VARCHAR(2500) NOT NULL,
    "signatoryName" VARCHAR(120) NOT NULL,
    "signatoryTitle" VARCHAR(120) NOT NULL,
    "accentColor" VARCHAR(7) NOT NULL,
    "status" "CertificateStatus" NOT NULL DEFAULT 'ISSUED',
    "issuedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedById" UUID,
    "revokedAt" TIMESTAMPTZ,
    "revokedById" UUID,
    "revokeReason" VARCHAR(500),

    CONSTRAINT "Certificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sponsor" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "category" VARCHAR(60) NOT NULL,
    "url" VARCHAR(300),
    "logoFileId" UUID,
    "supportType" "SupportKind" NOT NULL,
    "cashAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "inKindDescription" VARCHAR(500) NOT NULL DEFAULT '',
    "inKindValue" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sponsor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetEntry" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "kind" "BudgetEntryKind" NOT NULL,
    "category" VARCHAR(60) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "occurredOn" DATE NOT NULL,
    "sponsorId" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BudgetEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Equipment" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "kind" VARCHAR(60) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "notes" VARCHAR(500) NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipmentAllocation" (
    "id" UUID NOT NULL,
    "equipmentId" UUID NOT NULL,
    "teamId" UUID,
    "userId" UUID,
    "quantity" INTEGER NOT NULL,
    "note" VARCHAR(300) NOT NULL DEFAULT '',
    "allocatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "returnedAt" TIMESTAMPTZ,

    CONSTRAINT "EquipmentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Workspace" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "notes" VARCHAR(300) NOT NULL DEFAULT '',

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CateringPlan" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "servedAt" TIMESTAMPTZ NOT NULL,
    "meal" VARCHAR(60) NOT NULL,
    "description" VARCHAR(300) NOT NULL DEFAULT '',
    "headcount" INTEGER NOT NULL,
    "estimatedCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "supplier" VARCHAR(120) NOT NULL DEFAULT '',

    CONSTRAINT "CateringPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrganizerTask" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" VARCHAR(2000) NOT NULL DEFAULT '',
    "status" "TaskStatus" NOT NULL DEFAULT 'TODO',
    "dueAt" TIMESTAMPTZ,
    "assigneeId" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "OrganizerTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Announcement_publishedAt_publishAt_idx" ON "Announcement"("publishedAt", "publishAt");

-- CreateIndex
CREATE INDEX "Announcement_eventId_publishedAt_idx" ON "Announcement"("eventId", "publishedAt");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_userId_dedupeKey_key" ON "Notification"("userId", "dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "EmailTemplateOverride_templateKey_key" ON "EmailTemplateOverride"("templateKey");

-- CreateIndex
CREATE INDEX "MediaAlbum_eventId_idx" ON "MediaAlbum"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaItem_fileId_key" ON "MediaItem"("fileId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaItem_thumbFileId_key" ON "MediaItem"("thumbFileId");

-- CreateIndex
CREATE INDEX "MediaItem_eventId_status_visibility_createdAt_idx" ON "MediaItem"("eventId", "status", "visibility", "createdAt");

-- CreateIndex
CREATE INDEX "MediaItem_albumId_idx" ON "MediaItem"("albumId");

-- CreateIndex
CREATE INDEX "MediaComment_itemId_createdAt_idx" ON "MediaComment"("itemId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MediaTag_itemId_userId_key" ON "MediaTag"("itemId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaTag_itemId_teamId_key" ON "MediaTag"("itemId", "teamId");

-- CreateIndex
CREATE INDEX "MediaReport_status_createdAt_idx" ON "MediaReport"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CertificateTemplate_eventId_kind_key" ON "CertificateTemplate"("eventId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_number_key" ON "Certificate"("number");

-- CreateIndex
CREATE INDEX "Certificate_eventId_kind_status_idx" ON "Certificate"("eventId", "kind", "status");

-- CreateIndex
CREATE INDEX "Certificate_userId_idx" ON "Certificate"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Sponsor_logoFileId_key" ON "Sponsor"("logoFileId");

-- CreateIndex
CREATE INDEX "Sponsor_eventId_order_idx" ON "Sponsor"("eventId", "order");

-- CreateIndex
CREATE INDEX "BudgetEntry_eventId_kind_category_idx" ON "BudgetEntry"("eventId", "kind", "category");

-- CreateIndex
CREATE INDEX "Equipment_eventId_idx" ON "Equipment"("eventId");

-- CreateIndex
CREATE INDEX "EquipmentAllocation_equipmentId_returnedAt_idx" ON "EquipmentAllocation"("equipmentId", "returnedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Workspace_eventId_name_key" ON "Workspace"("eventId", "name");

-- CreateIndex
CREATE INDEX "CateringPlan_eventId_servedAt_idx" ON "CateringPlan"("eventId", "servedAt");

-- CreateIndex
CREATE INDEX "OrganizerTask_eventId_status_idx" ON "OrganizerTask"("eventId", "status");

-- AddForeignKey
ALTER TABLE "Team" ADD CONSTRAINT "Team_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailTemplateOverride" ADD CONSTRAINT "EmailTemplateOverride_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAlbum" ADD CONSTRAINT "MediaAlbum_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAlbum" ADD CONSTRAINT "MediaAlbum_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaItem" ADD CONSTRAINT "MediaItem_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaItem" ADD CONSTRAINT "MediaItem_albumId_fkey" FOREIGN KEY ("albumId") REFERENCES "MediaAlbum"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaItem" ADD CONSTRAINT "MediaItem_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaItem" ADD CONSTRAINT "MediaItem_moderatedById_fkey" FOREIGN KEY ("moderatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaItem" ADD CONSTRAINT "MediaItem_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaItem" ADD CONSTRAINT "MediaItem_thumbFileId_fkey" FOREIGN KEY ("thumbFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaLike" ADD CONSTRAINT "MediaLike_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MediaItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaLike" ADD CONSTRAINT "MediaLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaComment" ADD CONSTRAINT "MediaComment_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MediaItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaComment" ADD CONSTRAINT "MediaComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaTag" ADD CONSTRAINT "MediaTag_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MediaItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaTag" ADD CONSTRAINT "MediaTag_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaTag" ADD CONSTRAINT "MediaTag_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaReport" ADD CONSTRAINT "MediaReport_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "MediaItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaReport" ADD CONSTRAINT "MediaReport_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "MediaComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaReport" ADD CONSTRAINT "MediaReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaReport" ADD CONSTRAINT "MediaReport_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CertificateTemplate" ADD CONSTRAINT "CertificateTemplate_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CertificateTemplate" ADD CONSTRAINT "CertificateTemplate_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "CertificateTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_awardCategoryId_fkey" FOREIGN KEY ("awardCategoryId") REFERENCES "AwardCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sponsor" ADD CONSTRAINT "Sponsor_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sponsor" ADD CONSTRAINT "Sponsor_logoFileId_fkey" FOREIGN KEY ("logoFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetEntry" ADD CONSTRAINT "BudgetEntry_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetEntry" ADD CONSTRAINT "BudgetEntry_sponsorId_fkey" FOREIGN KEY ("sponsorId") REFERENCES "Sponsor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetEntry" ADD CONSTRAINT "BudgetEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentAllocation" ADD CONSTRAINT "EquipmentAllocation_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentAllocation" ADD CONSTRAINT "EquipmentAllocation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentAllocation" ADD CONSTRAINT "EquipmentAllocation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CateringPlan" ADD CONSTRAINT "CateringPlan_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizerTask" ADD CONSTRAINT "OrganizerTask_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizerTask" ADD CONSTRAINT "OrganizerTask_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizerTask" ADD CONSTRAINT "OrganizerTask_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ───────────── Faz 5: elle eklenen bütünlük kısıtları ─────────────

-- Aynı kişiye aynı türde (ödülde aynı kategoride) yalnızca bir GEÇERLİ belge; iptal edilen belge yeni belgeye engel olmaz.
CREATE UNIQUE INDEX "Certificate_active_unique" ON "Certificate" ("eventId", "userId", "kind", COALESCE("awardCategoryId", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "status" = 'ISSUED';
-- İptal edilen belgede iptal zamanı ve gerekçe zorunlu.
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_revoke_check"
  CHECK (("status" = 'REVOKED') = ("revokedAt" IS NOT NULL) AND ("status" <> 'REVOKED' OR length("revokeReason") >= 5));
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_award_check" CHECK (("kind" = 'AWARD') = ("awardCategoryId" IS NOT NULL));
ALTER TABLE "CertificateTemplate" ADD CONSTRAINT "CertificateTemplate_color_check" CHECK ("accentColor" ~ '^#[0-9A-Fa-f]{6}$');

-- Medya: fotoğrafta dosya, videoda bağlantı zorunlu; etiket kişi veya takımdan tam olarak biri.
ALTER TABLE "MediaItem" ADD CONSTRAINT "MediaItem_kind_check"
  CHECK (("kind" = 'PHOTO' AND "fileId" IS NOT NULL AND "videoUrl" IS NULL) OR ("kind" = 'VIDEO' AND "videoUrl" IS NOT NULL AND "fileId" IS NULL));
ALTER TABLE "MediaTag" ADD CONSTRAINT "MediaTag_target_check" CHECK (("userId" IS NULL) <> ("teamId" IS NULL));
-- Aynı kişi aynı içeriği iki kez açık olarak bildiremez.
CREATE UNIQUE INDEX "MediaReport_open_unique" ON "MediaReport" ("itemId", COALESCE("commentId", '00000000-0000-0000-0000-000000000000'::uuid), "reporterId") WHERE "status" = 'OPEN';

-- Sponsor, bütçe, envanter, ikram: negatif tutar/adet yazılamaz.
ALTER TABLE "Sponsor" ADD CONSTRAINT "Sponsor_amount_check" CHECK ("cashAmount" >= 0 AND "inKindValue" >= 0);
ALTER TABLE "BudgetEntry" ADD CONSTRAINT "BudgetEntry_amount_check" CHECK ("amount" > 0);
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_quantity_check" CHECK ("quantity" >= 0);
ALTER TABLE "EquipmentAllocation" ADD CONSTRAINT "EquipmentAllocation_check"
  CHECK ("quantity" > 0 AND ("teamId" IS NOT NULL OR "userId" IS NOT NULL));
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_capacity_check" CHECK ("capacity" > 0);
ALTER TABLE "CateringPlan" ADD CONSTRAINT "CateringPlan_check" CHECK ("headcount" >= 0 AND "estimatedCost" >= 0);

-- Bildirim sorgusu: okunmamışlar hızlı sayılır.
CREATE INDEX "Notification_unread_idx" ON "Notification" ("userId") WHERE "readAt" IS NULL;
