-- CreateEnum
CREATE TYPE "CreativeKind" AS ENUM ('CONCEPT', 'COLOR', 'SENTENCE');

-- CreateEnum
CREATE TYPE "FormationStatus" AS ENUM ('PREVIEW', 'APPLIED', 'DISCARDED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "TeamChangeAction" AS ENUM ('ADDED', 'REMOVED', 'MOVED', 'LEFT');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'DONE');

-- CreateEnum
CREATE TYPE "SupportStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED');

-- CreateEnum
CREATE TYPE "JuryEvaluationStatus" AS ENUM ('DRAFT', 'SUBMITTED');

-- CreateEnum
CREATE TYPE "AwardKind" AS ENUM ('OVERALL', 'CRITERION', 'PUBLIC_FAVORITE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FilePurpose" ADD VALUE 'TEAM_LOGO';
ALTER TYPE "FilePurpose" ADD VALUE 'GAME_COVER';
ALTER TYPE "FilePurpose" ADD VALUE 'GAME_SCREENSHOT';
ALTER TYPE "FilePurpose" ADD VALUE 'GAME_BUILD';

-- CreateTable
CREATE TABLE "CreativeInput" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "CreativeKind" NOT NULL,
    "slot" INTEGER NOT NULL,
    "value" VARCHAR(300) NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "CreativeInput_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamFormation" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "status" "FormationStatus" NOT NULL DEFAULT 'PREVIEW',
    "seed" VARCHAR(64) NOT NULL,
    "config" JSONB NOT NULL,
    "proposal" JSONB NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appliedAt" TIMESTAMPTZ,

    CONSTRAINT "TeamFormation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Team" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "formationId" UUID,
    "number" INTEGER NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "profile" TEXT NOT NULL DEFAULT '',
    "logoFileId" UUID,
    "repoUrl" VARCHAR(300),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMember" (
    "id" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "category" "ParticipantCategory" NOT NULL,
    "roleTitle" VARCHAR(100),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "joinedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMPTZ,

    CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamChange" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "actorId" UUID,
    "action" "TeamChangeAction" NOT NULL,
    "fromTeamId" UUID,
    "toTeamId" UUID,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameJam" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "rules" TEXT NOT NULL DEFAULT '',
    "themeRevealAt" TIMESTAMPTZ NOT NULL,
    "startsAt" TIMESTAMPTZ NOT NULL,
    "endsAt" TIMESTAMPTZ NOT NULL,
    "themeAnnouncedAt" TIMESTAMPTZ,
    "votingStartsAt" TIMESTAMPTZ,
    "votingEndsAt" TIMESTAMPTZ,
    "resultsPublishAt" TIMESTAMPTZ,
    "resultsPublishedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "GameJam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JamTheme" (
    "id" UUID NOT NULL,
    "jamId" UUID NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "JamTheme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeadlineExtension" (
    "id" UUID NOT NULL,
    "jamId" UUID NOT NULL,
    "actorId" UUID,
    "fromEndsAt" TIMESTAMPTZ NOT NULL,
    "toEndsAt" TIMESTAMPTZ NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeadlineExtension_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamTask" (
    "id" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" "TaskStatus" NOT NULL DEFAULT 'TODO',
    "assigneeId" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "TeamTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevlogEntry" (
    "id" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "authorId" UUID,
    "title" VARCHAR(150) NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DevlogEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportRequest" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "createdById" UUID,
    "title" VARCHAR(150) NOT NULL,
    "body" TEXT NOT NULL,
    "status" "SupportStatus" NOT NULL DEFAULT 'OPEN',
    "assignedToId" UUID,
    "resolvedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "SupportRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportMessage" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "authorId" UUID,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Game" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "genre" VARCHAR(60) NOT NULL DEFAULT '',
    "engine" VARCHAR(60) NOT NULL DEFAULT '',
    "technologies" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "instructions" TEXT NOT NULL DEFAULT '',
    "coverFileId" UUID,
    "videoUrl" VARCHAR(300),
    "finalVersionId" UUID,
    "finalizedAt" TIMESTAMPTZ,
    "publishedAt" TIMESTAMPTZ,
    "publishedById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Game_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameVersion" (
    "id" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "buildFileId" UUID,
    "isHtml5" BOOLEAN NOT NULL DEFAULT false,
    "sourceUrl" VARCHAR(300),
    "downloadUrl" VARCHAR(300),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameBuildFile" (
    "id" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "path" VARCHAR(300) NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,

    CONSTRAINT "GameBuildFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameScreenshot" (
    "id" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "fileId" UUID NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "GameScreenshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameCredit" (
    "id" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" VARCHAR(100) NOT NULL,

    CONSTRAINT "GameCredit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JuryCriterion" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "minScore" INTEGER NOT NULL DEFAULT 1,
    "maxScore" INTEGER NOT NULL DEFAULT 10,
    "weight" INTEGER NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "JuryCriterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JuryEvaluation" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "juryId" UUID NOT NULL,
    "versionId" UUID,
    "status" "JuryEvaluationStatus" NOT NULL DEFAULT 'DRAFT',
    "feedback" TEXT NOT NULL DEFAULT '',
    "submittedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "JuryEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JuryScore" (
    "id" UUID NOT NULL,
    "evaluationId" UUID NOT NULL,
    "criterionId" UUID NOT NULL,
    "score" INTEGER NOT NULL,

    CONSTRAINT "JuryScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AwardCategory" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "kind" "AwardKind" NOT NULL,
    "criterionId" UUID,
    "winners" INTEGER NOT NULL DEFAULT 1,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AwardCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AwardResult" (
    "id" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "rank" INTEGER NOT NULL,
    "score" DECIMAL(8,3) NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AwardResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicVote" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "gameId" UUID NOT NULL,
    "emailHash" VARCHAR(64) NOT NULL,
    "userId" UUID,
    "tokenHash" VARCHAR(64),
    "ipHash" VARCHAR(64),
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "confirmedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicVote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CreativeInput_eventId_idx" ON "CreativeInput"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "CreativeInput_eventId_userId_kind_slot_key" ON "CreativeInput"("eventId", "userId", "kind", "slot");

-- CreateIndex
CREATE INDEX "TeamFormation_eventId_createdAt_idx" ON "TeamFormation"("eventId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Team_logoFileId_key" ON "Team"("logoFileId");

-- CreateIndex
CREATE INDEX "Team_eventId_isActive_idx" ON "Team"("eventId", "isActive");

-- CreateIndex
CREATE INDEX "TeamMember_teamId_idx" ON "TeamMember"("teamId");

-- CreateIndex
CREATE INDEX "TeamMember_eventId_userId_idx" ON "TeamMember"("eventId", "userId");

-- CreateIndex
CREATE INDEX "TeamChange_eventId_createdAt_idx" ON "TeamChange"("eventId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "GameJam_eventId_key" ON "GameJam"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "JamTheme_jamId_key" ON "JamTheme"("jamId");

-- CreateIndex
CREATE INDEX "TeamTask_teamId_status_idx" ON "TeamTask"("teamId", "status");

-- CreateIndex
CREATE INDEX "DevlogEntry_teamId_createdAt_idx" ON "DevlogEntry"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "SupportRequest_eventId_status_idx" ON "SupportRequest"("eventId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Game_teamId_key" ON "Game"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "Game_slug_key" ON "Game"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Game_coverFileId_key" ON "Game"("coverFileId");

-- CreateIndex
CREATE UNIQUE INDEX "Game_finalVersionId_key" ON "Game"("finalVersionId");

-- CreateIndex
CREATE INDEX "Game_eventId_idx" ON "Game"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "GameVersion_buildFileId_key" ON "GameVersion"("buildFileId");

-- CreateIndex
CREATE UNIQUE INDEX "GameVersion_gameId_number_key" ON "GameVersion"("gameId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "GameBuildFile_storageKey_key" ON "GameBuildFile"("storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "GameBuildFile_versionId_path_key" ON "GameBuildFile"("versionId", "path");

-- CreateIndex
CREATE UNIQUE INDEX "GameScreenshot_fileId_key" ON "GameScreenshot"("fileId");

-- CreateIndex
CREATE INDEX "GameScreenshot_gameId_idx" ON "GameScreenshot"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "GameCredit_gameId_userId_key" ON "GameCredit"("gameId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "JuryCriterion_eventId_key_key" ON "JuryCriterion"("eventId", "key");

-- CreateIndex
CREATE INDEX "JuryEvaluation_eventId_juryId_idx" ON "JuryEvaluation"("eventId", "juryId");

-- CreateIndex
CREATE UNIQUE INDEX "JuryEvaluation_gameId_juryId_key" ON "JuryEvaluation"("gameId", "juryId");

-- CreateIndex
CREATE UNIQUE INDEX "JuryScore_evaluationId_criterionId_key" ON "JuryScore"("evaluationId", "criterionId");

-- CreateIndex
CREATE INDEX "AwardCategory_eventId_idx" ON "AwardCategory"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "AwardResult_categoryId_gameId_key" ON "AwardResult"("categoryId", "gameId");

-- CreateIndex
CREATE UNIQUE INDEX "PublicVote_tokenHash_key" ON "PublicVote"("tokenHash");

-- CreateIndex
CREATE INDEX "PublicVote_eventId_gameId_idx" ON "PublicVote"("eventId", "gameId");

-- AddForeignKey
ALTER TABLE "CreativeInput" ADD CONSTRAINT "CreativeInput_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreativeInput" ADD CONSTRAINT "CreativeInput_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamFormation" ADD CONSTRAINT "TeamFormation_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamFormation" ADD CONSTRAINT "TeamFormation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Team" ADD CONSTRAINT "Team_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Team" ADD CONSTRAINT "Team_formationId_fkey" FOREIGN KEY ("formationId") REFERENCES "TeamFormation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Team" ADD CONSTRAINT "Team_logoFileId_fkey" FOREIGN KEY ("logoFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChange" ADD CONSTRAINT "TeamChange_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChange" ADD CONSTRAINT "TeamChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChange" ADD CONSTRAINT "TeamChange_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameJam" ADD CONSTRAINT "GameJam_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JamTheme" ADD CONSTRAINT "JamTheme_jamId_fkey" FOREIGN KEY ("jamId") REFERENCES "GameJam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeadlineExtension" ADD CONSTRAINT "DeadlineExtension_jamId_fkey" FOREIGN KEY ("jamId") REFERENCES "GameJam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeadlineExtension" ADD CONSTRAINT "DeadlineExtension_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamTask" ADD CONSTRAINT "TeamTask_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamTask" ADD CONSTRAINT "TeamTask_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamTask" ADD CONSTRAINT "TeamTask_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevlogEntry" ADD CONSTRAINT "DevlogEntry_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevlogEntry" ADD CONSTRAINT "DevlogEntry_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportRequest" ADD CONSTRAINT "SupportRequest_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportRequest" ADD CONSTRAINT "SupportRequest_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportRequest" ADD CONSTRAINT "SupportRequest_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportRequest" ADD CONSTRAINT "SupportRequest_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "SupportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_coverFileId_fkey" FOREIGN KEY ("coverFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_finalVersionId_fkey" FOREIGN KEY ("finalVersionId") REFERENCES "GameVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameVersion" ADD CONSTRAINT "GameVersion_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameVersion" ADD CONSTRAINT "GameVersion_buildFileId_fkey" FOREIGN KEY ("buildFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameVersion" ADD CONSTRAINT "GameVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameBuildFile" ADD CONSTRAINT "GameBuildFile_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "GameVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameScreenshot" ADD CONSTRAINT "GameScreenshot_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameScreenshot" ADD CONSTRAINT "GameScreenshot_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "StoredFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameCredit" ADD CONSTRAINT "GameCredit_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameCredit" ADD CONSTRAINT "GameCredit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryCriterion" ADD CONSTRAINT "JuryCriterion_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryEvaluation" ADD CONSTRAINT "JuryEvaluation_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryEvaluation" ADD CONSTRAINT "JuryEvaluation_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryEvaluation" ADD CONSTRAINT "JuryEvaluation_juryId_fkey" FOREIGN KEY ("juryId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryEvaluation" ADD CONSTRAINT "JuryEvaluation_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "GameVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryScore" ADD CONSTRAINT "JuryScore_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "JuryEvaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JuryScore" ADD CONSTRAINT "JuryScore_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "JuryCriterion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AwardCategory" ADD CONSTRAINT "AwardCategory_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AwardCategory" ADD CONSTRAINT "AwardCategory_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "JuryCriterion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AwardResult" ADD CONSTRAINT "AwardResult_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "AwardCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AwardResult" ADD CONSTRAINT "AwardResult_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicVote" ADD CONSTRAINT "PublicVote_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicVote" ADD CONSTRAINT "PublicVote_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicVote" ADD CONSTRAINT "PublicVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ───────────── Faz 4: veritabanı seviyesinde bütünlük kuralları ─────────────

-- Yaratıcı girdi: renkler #RRGGBB, değerler boş olamaz.
ALTER TABLE "CreativeInput" ADD CONSTRAINT "CreativeInput_value_check"
  CHECK (length(btrim("value")) > 0 AND ("kind" <> 'COLOR' OR "value" ~ '^#[0-9A-F]{6}$'));
ALTER TABLE "CreativeInput" ADD CONSTRAINT "CreativeInput_slot_check" CHECK ("slot" BETWEEN 0 AND 9);

-- Bir katılımcının bir etkinlikte en fazla bir AKTİF takım üyeliği olur.
CREATE UNIQUE INDEX "TeamMember_active_member_unique" ON "TeamMember" ("eventId", "userId") WHERE "isActive";
-- Aktif takımların numarası etkinlik içinde benzersizdir (yeniden oluşturmada eski takımlar pasifleşir).
CREATE UNIQUE INDEX "Team_active_number_unique" ON "Team" ("eventId", "number") WHERE "isActive";
ALTER TABLE "Team" ADD CONSTRAINT "Team_number_check" CHECK ("number" > 0);

-- Game Jam takvimi tutarlı olmalı.
ALTER TABLE "GameJam" ADD CONSTRAINT "GameJam_dates_check"
  CHECK ("endsAt" > "startsAt" AND "themeRevealAt" <= "startsAt"
    AND ("votingEndsAt" IS NULL OR "votingStartsAt" IS NULL OR "votingEndsAt" > "votingStartsAt"));
ALTER TABLE "DeadlineExtension" ADD CONSTRAINT "DeadlineExtension_forward_check" CHECK ("toEndsAt" > "fromEndsAt");

-- Sürüm numaraları pozitif.
ALTER TABLE "GameVersion" ADD CONSTRAINT "GameVersion_number_check" CHECK ("number" > 0);

-- Jüri kriterleri: geçerli aralık ve pozitif ağırlık (toplamın 100 olması servis katmanında, tek transaction'da).
ALTER TABLE "JuryCriterion" ADD CONSTRAINT "JuryCriterion_range_check"
  CHECK ("minScore" >= 0 AND "maxScore" > "minScore" AND "maxScore" <= 100 AND "weight" > 0 AND "weight" <= 100);

-- Ödül kategorisi: tek kriter ödülünde kriter zorunlu, diğerlerinde boş.
ALTER TABLE "AwardCategory" ADD CONSTRAINT "AwardCategory_criterion_check"
  CHECK (("kind" = 'CRITERION') = ("criterionId" IS NOT NULL) AND "winners" BETWEEN 1 AND 10);
ALTER TABLE "AwardResult" ADD CONSTRAINT "AwardResult_rank_check" CHECK ("rank" > 0);

-- Halkın favorisi: bir e-posta bir etkinlikte yalnızca bir onaylı oy (eşzamanlı onaylarda da).
CREATE UNIQUE INDEX "PublicVote_confirmed_unique" ON "PublicVote" ("eventId", "emailHash") WHERE "confirmedAt" IS NOT NULL;
