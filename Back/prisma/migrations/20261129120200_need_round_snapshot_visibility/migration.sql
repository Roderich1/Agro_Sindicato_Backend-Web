CREATE TABLE "DeclaredNeedRoundSnapshotContribution" (
  "snapshotId" UUID NOT NULL,
  "contributionId" UUID NOT NULL,
  "withdrawnAt" TIMESTAMP(3),
  CONSTRAINT "DeclaredNeedRoundSnapshotContribution_pkey" PRIMARY KEY ("snapshotId", "contributionId"),
  CONSTRAINT "DeclaredNeedRoundSnapshotContribution_snapshotId_fkey"
    FOREIGN KEY ("snapshotId") REFERENCES "DeclaredNeedRoundSnapshot"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "DeclaredNeedRoundSnapshotContribution_contributionId_fkey"
    FOREIGN KEY ("contributionId") REFERENCES "SyncV1Contribution"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX "need_snapshot_contribution_withdrawal_idx"
  ON "DeclaredNeedRoundSnapshotContribution" ("contributionId", "withdrawnAt");
