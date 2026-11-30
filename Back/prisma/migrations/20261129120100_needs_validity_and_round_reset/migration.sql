-- CreateEnum
CREATE TYPE "DeclaredNeedVersionEventKind" AS ENUM ('PUBLISHED', 'UPDATED', 'RENEWED', 'CANCELLED', 'ARCHIVED_BY_CALL');

-- AlterTable: SyncV1Contribution (additive, nullable for legacy compatibility)
ALTER TABLE "SyncV1Contribution"
  ADD COLUMN "validUntilDay" DATE,
  ADD COLUMN "expiresAt" TIMESTAMP(3),
  ADD COLUMN "roundVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "archivedByCallId" UUID,
  ADD COLUMN "archivedAt" TIMESTAMP(3);

-- AlterTable: CollectiveRelease & CollectiveReleaseItem
ALTER TABLE "CollectiveRelease"
  ADD COLUMN "roundVersion" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "CollectiveReleaseItem"
  ADD COLUMN "roundVersion" INTEGER NOT NULL DEFAULT 1;

-- CreateTable: DeclaredNeedRound
CREATE TABLE "DeclaredNeedRound" (
  "id" UUID NOT NULL,
  "tenantId" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "canonicalProductId" TEXT NOT NULL,
  "baseUnit" "SyncV1BaseUnit" NOT NULL,
  "roundVersion" INTEGER NOT NULL DEFAULT 1,
  "lastResetCallId" UUID,
  "lastResetAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DeclaredNeedRound_pkey" PRIMARY KEY ("id")
);

-- CreateTable: DeclaredNeedVersion (immutable append-only history per contribution & round)
CREATE TABLE "DeclaredNeedVersion" (
  "id" UUID NOT NULL,
  "tenantId" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "contributionId" UUID NOT NULL,
  "productId" TEXT NOT NULL,
  "canonicalProductId" TEXT NOT NULL,
  "baseUnit" "SyncV1BaseUnit" NOT NULL,
  "roundVersion" INTEGER NOT NULL,
  "versionNumber" INTEGER NOT NULL,
  "eventKind" "DeclaredNeedVersionEventKind" NOT NULL,
  "quantityBase" BIGINT,
  "validUntilDay" DATE,
  "expiresAt" TIMESTAMP(3),
  "operationId" UUID,
  "closedCallId" UUID,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DeclaredNeedVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable: DeclaredNeedRoundSnapshot (immutable collective snapshot per product & round)
CREATE TABLE "DeclaredNeedRoundSnapshot" (
  "id" UUID NOT NULL,
  "tenantId" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "canonicalProductId" TEXT NOT NULL,
  "baseUnit" "SyncV1BaseUnit" NOT NULL,
  "roundVersion" INTEGER NOT NULL,
  "closedCallId" UUID,
  "sealId" UUID,
  "status" "CollectiveSealEntryStatus" NOT NULL,
  "totalBase" BIGINT,
  "contributorCount" INTEGER NOT NULL,
  "policy" VARCHAR(16) NOT NULL,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DeclaredNeedRoundSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SyncV1Contribution_tenantId_projectionType_campaignId_statu_idx"
  ON "SyncV1Contribution"("tenantId", "projectionType", "campaignId", "status", "expiresAt");

CREATE INDEX "CollectiveRelease_scope_round_releasedAt_idx"
  ON "CollectiveRelease"("tenantId", "campaignId", "canonicalProductId", "projectionType", "baseUnit", "roundVersion", "releasedAt");

CREATE UNIQUE INDEX "DeclaredNeedRound_tenantId_campaignId_canonicalProductId_ba_key"
  ON "DeclaredNeedRound"("tenantId", "campaignId", "canonicalProductId", "baseUnit");

CREATE INDEX "DeclaredNeedRound_tenantId_campaignId_idx"
  ON "DeclaredNeedRound"("tenantId", "campaignId");

CREATE UNIQUE INDEX "DeclaredNeedVersion_contributionId_roundVersion_versionNumb_key"
  ON "DeclaredNeedVersion"("contributionId", "roundVersion", "versionNumber");

CREATE UNIQUE INDEX "DeclaredNeedVersion_closedCallId_contributionId_key"
  ON "DeclaredNeedVersion"("closedCallId", "contributionId");

CREATE INDEX "DeclaredNeedVersion_tenantId_campaignId_canonicalProductId__idx"
  ON "DeclaredNeedVersion"("tenantId", "campaignId", "canonicalProductId", "baseUnit", "roundVersion");

CREATE INDEX "DeclaredNeedVersion_closedCallId_idx"
  ON "DeclaredNeedVersion"("closedCallId");

CREATE UNIQUE INDEX "DeclaredNeedRoundSnapshot_closedCallId_canonicalProductId_b_key"
  ON "DeclaredNeedRoundSnapshot"("closedCallId", "canonicalProductId", "baseUnit");

CREATE UNIQUE INDEX "DeclaredNeedRoundSnapshot_sealId_canonicalProductId_baseUni_key"
  ON "DeclaredNeedRoundSnapshot"("sealId", "canonicalProductId", "baseUnit", "roundVersion");

CREATE INDEX "DeclaredNeedRoundSnapshot_tenantId_campaignId_canonicalProd_idx"
  ON "DeclaredNeedRoundSnapshot"("tenantId", "campaignId", "canonicalProductId", "baseUnit", "roundVersion");

-- AddForeignKey
ALTER TABLE "SyncV1Contribution"
  ADD CONSTRAINT "SyncV1Contribution_archivedByCallId_fkey"
  FOREIGN KEY ("archivedByCallId") REFERENCES "JointPurchaseCall"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "DeclaredNeedRound"
  ADD CONSTRAINT "DeclaredNeedRound_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeclaredNeedRound"
  ADD CONSTRAINT "DeclaredNeedRound_campaignId_fkey"
  FOREIGN KEY ("campaignId") REFERENCES "AgriculturalCampaign"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeclaredNeedRound"
  ADD CONSTRAINT "DeclaredNeedRound_canonicalProductId_fkey"
  FOREIGN KEY ("canonicalProductId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeclaredNeedRound"
  ADD CONSTRAINT "DeclaredNeedRound_lastResetCallId_fkey"
  FOREIGN KEY ("lastResetCallId") REFERENCES "JointPurchaseCall"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "DeclaredNeedVersion"
  ADD CONSTRAINT "DeclaredNeedVersion_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeclaredNeedVersion"
  ADD CONSTRAINT "DeclaredNeedVersion_campaignId_fkey"
  FOREIGN KEY ("campaignId") REFERENCES "AgriculturalCampaign"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeclaredNeedVersion"
  ADD CONSTRAINT "DeclaredNeedVersion_tenantId_memberId_fkey"
  FOREIGN KEY ("tenantId", "memberId") REFERENCES "Member"("tenantId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeclaredNeedVersion"
  ADD CONSTRAINT "DeclaredNeedVersion_contributionId_fkey"
  FOREIGN KEY ("contributionId") REFERENCES "SyncV1Contribution"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeclaredNeedVersion"
  ADD CONSTRAINT "DeclaredNeedVersion_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeclaredNeedVersion"
  ADD CONSTRAINT "DeclaredNeedVersion_canonicalProductId_fkey"
  FOREIGN KEY ("canonicalProductId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeclaredNeedVersion"
  ADD CONSTRAINT "DeclaredNeedVersion_closedCallId_fkey"
  FOREIGN KEY ("closedCallId") REFERENCES "JointPurchaseCall"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "DeclaredNeedRoundSnapshot"
  ADD CONSTRAINT "DeclaredNeedRoundSnapshot_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeclaredNeedRoundSnapshot"
  ADD CONSTRAINT "DeclaredNeedRoundSnapshot_campaignId_fkey"
  FOREIGN KEY ("campaignId") REFERENCES "AgriculturalCampaign"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeclaredNeedRoundSnapshot"
  ADD CONSTRAINT "DeclaredNeedRoundSnapshot_canonicalProductId_fkey"
  FOREIGN KEY ("canonicalProductId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeclaredNeedRoundSnapshot"
  ADD CONSTRAINT "DeclaredNeedRoundSnapshot_closedCallId_fkey"
  FOREIGN KEY ("closedCallId") REFERENCES "JointPurchaseCall"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "DeclaredNeedRoundSnapshot"
  ADD CONSTRAINT "DeclaredNeedRoundSnapshot_sealId_fkey"
  FOREIGN KEY ("sealId") REFERENCES "CollectiveSeal"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Update CHECK constraints:
-- 1) Allow ARCHIVED state (reset on closed call) and CONTESTED (with or without prior headOperationId on late-round conflict)
ALTER TABLE "SyncV1Contribution" DROP CONSTRAINT "SyncV1Contribution_state_shape";
ALTER TABLE "SyncV1Contribution" ADD CONSTRAINT "SyncV1Contribution_state_shape" CHECK (
  ("status" = 'NEVER_PUBLISHED' AND "headOperationId" IS NULL AND "quantityBase" IS NULL AND "reconciliationReference" IS NULL)
  OR ("status" = 'ACTIVE' AND "headOperationId" IS NOT NULL AND "quantityBase" IS NOT NULL AND "reconciliationReference" IS NULL)
  OR ("status" = 'CANCELLED' AND "headOperationId" IS NOT NULL AND "quantityBase" IS NULL)
  OR ("status" = 'CONTESTED' AND "quantityBase" IS NULL AND "reconciliationReference" IS NOT NULL)
  OR ("status" = 'ARCHIVED' AND "quantityBase" IS NULL AND "reconciliationReference" IS NULL AND "archivedByCallId" IS NOT NULL)
);

-- 2) Extend SyncV1OperationJournal result codes with ROUND_STALE (CONFLICT) and VALID_UNTIL_INVALID (REJECTED)
ALTER TABLE "SyncV1OperationJournal" DROP CONSTRAINT "SyncV1Journal_result_check";
ALTER TABLE "SyncV1OperationJournal"
  ADD CONSTRAINT "SyncV1Journal_result_check" CHECK ((
    ("processingState" = 'PROCESSING' AND "outcome" IS NULL AND "disposition" IS NULL
      AND "resultCode" IS NULL AND "serverAcceptedAt" IS NULL AND "reconciliationReference" IS NULL)
    OR
    ("processingState" = 'FINAL' AND (
      ("outcome" = 'APPLIED' AND "disposition" = 'RETIRE_FROM_OUTBOX' AND "resultCode" = 'OK'
        AND "serverAcceptedAt" IS NOT NULL AND "reconciliationReference" IS NULL)
      OR
      ("outcome" = 'CONFLICT' AND "disposition" = 'KEEP_FOR_RECONCILIATION'
        AND "resultCode" IN ('CAUSAL_FORK', 'STALE_PREDECESSOR', 'CANCELLED_PREDECESSOR', 'RECONCILIATION_STALE', 'ROUND_STALE')
        AND "serverAcceptedAt" IS NULL AND "reconciliationReference" IS NOT NULL)
      OR
      ("outcome" = 'REJECTED' AND "disposition" = 'MOVE_TO_TERMINAL_FAILURE'
        AND "resultCode" IN ('IDEMPOTENCY_MISMATCH', 'CAMPAIGN_NOT_OPEN', 'CAMPAIGN_SEALED', 'REFERENCE_UNAVAILABLE',
          'UNIT_INCOMPATIBLE', 'QUANTITY_INVALID', 'INVALID_PREDECESSOR', 'INVALID_TRANSITION', 'OWNERSHIP_NOT_PROVEN',
          'PURPOSE_NOT_AUTHORIZED', 'CAUSAL_FENCED', 'VALID_UNTIL_INVALID')
        AND "serverAcceptedAt" IS NULL AND "reconciliationReference" IS NULL)
    ))
  ) IS TRUE);

-- Append-only guards for DeclaredNeedVersion and DeclaredNeedRoundSnapshot
CREATE FUNCTION "declared_need_history_immutable_guard"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '%: historial inmutable de necesidades declaradas', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "declared_need_version_immutable_guard"
  BEFORE UPDATE OR DELETE ON "DeclaredNeedVersion"
  FOR EACH ROW EXECUTE FUNCTION "declared_need_history_immutable_guard"();

CREATE TRIGGER "declared_need_round_snapshot_immutable_guard"
  BEFORE UPDATE OR DELETE ON "DeclaredNeedRoundSnapshot"
  FOR EACH ROW EXECUTE FUNCTION "declared_need_history_immutable_guard"();

-- Allow collective_release_sealed_guard to ignore legacy updates? No change needed; historical snapshots go to DeclaredNeedRoundSnapshot.
ALTER TABLE "DeclaredNeedRound" ADD CONSTRAINT "DeclaredNeedRound_version_positive" CHECK ("roundVersion" >= 1);
ALTER TABLE "SyncV1Contribution" ADD CONSTRAINT "SyncV1Contribution_round_positive" CHECK ("roundVersion" >= 1);
ALTER TABLE "DeclaredNeedVersion" ADD CONSTRAINT "DeclaredNeedVersion_round_version_positive" CHECK ("roundVersion" >= 1 AND "versionNumber" >= 1);
ALTER TABLE "DeclaredNeedRoundSnapshot" ADD CONSTRAINT "DeclaredNeedRoundSnapshot_round_positive" CHECK ("roundVersion" >= 1 AND "contributorCount" >= 0);
