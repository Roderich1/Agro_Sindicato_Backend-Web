import type { CollectiveSealEntryStatus, Prisma, SyncV1BaseUnit } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { MAX_TOTAL_BASE } from "../domain/consolidation";
import { PROVISIONAL_THRESHOLD } from "../domain/disclosure-policy";
import type { DisclosurePolicy } from "./collective-config";

type Tx = Prisma.TransactionClient;

/**
 * Computes and inserts an immutable `DeclaredNeedRoundSnapshot` for one
 * `(tenantId, campaignId, canonicalProductId, baseUnit, roundVersion)` from the
 * latest active/expired (non-cancelled, non-disputed) version per contribution in that
 * round, ensuring renewals and corrections are counted only once.
 */
export async function recordNeedRoundSnapshot(
  tx: Tx,
  params: {
    tenantId: string;
    campaignId: string;
    canonicalProductId: string;
    baseUnit: SyncV1BaseUnit;
    roundVersion: number;
    closedCallId: string | null;
    sealId: string | null;
    policy: DisclosurePolicy;
    recordedAt: Date;
  },
): Promise<boolean> {
  const versions = await tx.declaredNeedVersion.findMany({
    where: {
      tenantId: params.tenantId,
      campaignId: params.campaignId,
      canonicalProductId: params.canonicalProductId,
      baseUnit: params.baseUnit,
      roundVersion: params.roundVersion,
    },
    orderBy: [{ contributionId: "asc" }, { versionNumber: "desc" }],
    select: {
      contributionId: true,
      memberId: true,
      eventKind: true,
      quantityBase: true,
      contribution: {
        select: {
          status: true,
          reconciliationReference: true,
          member: { select: { role: true, isActive: true, user: { select: { isActive: true } } } },
        },
      },
    },
  });

  const latestByContribution = new Map<
    string,
    {
      contributionId: string;
      memberId: string;
      eventKind: string;
      quantityBase: bigint | null;
      status: string;
      reconciliationReference: string | null;
      member: { role: string; isActive: boolean; user: { isActive: boolean } };
    }
  >();

  for (const row of versions) {
    if (!latestByContribution.has(row.contributionId)) {
      latestByContribution.set(row.contributionId, {
        contributionId: row.contributionId,
        memberId: row.memberId,
        eventKind: row.eventKind,
        quantityBase: row.quantityBase,
        status: row.contribution.status,
        reconciliationReference: row.contribution.reconciliationReference,
        member: row.contribution.member,
      });
    }
  }

  // Fallback for legacy pre-migration active contributions that have no DeclaredNeedVersion rows yet.
  const rawActive = await tx.syncV1Contribution.findMany({
    where: {
      tenantId: params.tenantId,
      campaignId: params.campaignId,
      projectionType: "DECLARED_NEED",
      baseUnit: params.baseUnit,
      roundVersion: params.roundVersion,
      status: "ACTIVE",
      quantityBase: { not: null },
      ...(latestByContribution.size > 0 ? { id: { notIn: [...latestByContribution.keys()] } } : {}),
    },
    select: {
      id: true,
      memberId: true,
      productId: true,
      quantityBase: true,
      status: true,
      reconciliationReference: true,
      member: { select: { role: true, isActive: true, user: { select: { isActive: true } } } },
    },
  });
  if (rawActive.length > 0) {
    const assocs = await tx.productCanonicalAssociation.findMany({
      where: { tenantId: params.tenantId, validTo: null },
      select: { productId: true, canonicalProductId: true },
    });
    const canonicalOf = new Map(assocs.map((a) => [a.productId, a.canonicalProductId]));
    for (const row of rawActive) {
      const canonical = canonicalOf.get(row.productId) ?? row.productId;
      if (canonical !== params.canonicalProductId) continue;
      latestByContribution.set(row.id, {
        contributionId: row.id,
        memberId: row.memberId,
        eventKind: "PUBLISHED",
        quantityBase: row.quantityBase,
        status: row.status,
        reconciliationReference: row.reconciliationReference,
        member: row.member,
      });
    }
  }

  const members = new Set<string>();
  const contributionIds: string[] = [];
  let total = 0n;
  for (const row of latestByContribution.values()) {
    if (row.eventKind === "CANCELLED") continue;
    if (row.quantityBase === null) continue;
    if (row.status === "CANCELLED" || row.status === "CONTESTED") continue;
    if (row.reconciliationReference !== null) continue;
    if (row.member.role !== "AGRICULTOR" || !row.member.isActive || !row.member.user.isActive) continue;
    members.add(row.memberId);
    contributionIds.push(row.contributionId);
    total += row.quantityBase;
  }

  if (members.size === 0) return false;

  const overflow = total > MAX_TOTAL_BASE;
  const threshold = params.policy === "F07-POL-01" ? PROVISIONAL_THRESHOLD : 1;
  let status: CollectiveSealEntryStatus;
  let totalBase: bigint | null = null;

  if (overflow) {
    status = "OVERFLOW";
  } else if (members.size < threshold) {
    status = "SUPPRESSED_UNDER_THRESHOLD";
  } else {
    status = "DISCLOSED";
    totalBase = total;
  }

  await tx.declaredNeedRoundSnapshot.create({
    data: {
      id: randomUUID(),
      tenantId: params.tenantId,
      campaignId: params.campaignId,
      canonicalProductId: params.canonicalProductId,
      baseUnit: params.baseUnit,
      roundVersion: params.roundVersion,
      closedCallId: params.closedCallId,
      sealId: params.sealId,
      status,
      totalBase,
      contributorCount: members.size,
      policy: params.policy,
      recordedAt: params.recordedAt,
      contributions: { createMany: { data: contributionIds.map((contributionId) => ({ contributionId })) } },
    },
  });
  return true;
}
