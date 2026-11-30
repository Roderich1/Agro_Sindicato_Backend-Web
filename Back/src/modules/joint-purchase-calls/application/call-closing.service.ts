import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { PrismaService } from "@/shared/infrastructure/persistence/prisma/prisma.service";
import { CollectiveConfig } from "@/modules/collective/application/collective-config";
import { recordNeedRoundSnapshot } from "@/modules/collective/application/need-round-snapshot";
import { summaryLockKey } from "@/modules/collective/application/summary/collective-summary.formatters";
import { sealLockKey } from "@/modules/collective/domain/seal";
import { CallHttpError } from "../domain/call-error";
import { closingCutoff } from "../domain/call-state";
import { computeClosing } from "../domain/closing";
import { CALL_TRANSACTION_OPTIONS, ENTITY_NAME, lockCallRow, Tx } from "./call-store";
import { Clock, JOINT_PURCHASE_CLOCK } from "./clock";

export type CloseOutcome = { callId: string; alreadyClosed: boolean };

/**
 * E2-D12/D13: atomic, idempotent close. One transaction takes the call row
 * with `FOR UPDATE` (every farmer operation takes the same row before it
 * writes), so a confirmation is either in the closing or refused, never
 * accepted and missing. Cutoff = min(closing time, deadline): the automatic
 * close never extends the deadline. The snapshot (closing, lines,
 * participants and their lines) is immutable in the database.
 *
 * The close also advances the declared-need rounds for the products in the call.
 */
@Injectable()
export class CallClosingService {
  private readonly logger = new Logger("JointPurchaseCalls");

  constructor(
    private readonly prisma: PrismaService,
    @Inject(JOINT_PURCHASE_CLOCK) private readonly clock: Clock,
    @Optional() private readonly collectiveConfig?: CollectiveConfig,
  ) {}

  /**
   * Manual close; idempotent from CLOSED. `authorize` runs under the call's
   * lock, before anything else (§10.2: the responsible, MANAGE, or anyone of
   * the Directiva/Administración when the responsible is no longer eligible).
   */
  async closeManually(
    tenantId: string,
    callId: string,
    actorUserId: string,
    authorize?: (tx: Tx, call: { id: string; tenantId: string; responsibleUserId: string; responsibleVersion: number }) => Promise<void>,
  ): Promise<CloseOutcome> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockCallRow(tx, tenantId, callId))) throw new CallHttpError(404, "CALL_NOT_FOUND");
      const call = await tx.jointPurchaseCall.findUniqueOrThrow({ where: { id: callId }, select: CALL_SELECT });
      if (authorize) await authorize(tx, call);
      if (call.status === "CLOSED") return { callId, alreadyClosed: true };
      if (call.status !== "OPEN") throw new CallHttpError(409, "INVALID_TRANSITION", { status: call.status });
      await this.closeLocked(tx, call, "MANUAL", actorUserId);
      return { callId, alreadyClosed: false };
    }, CALL_TRANSACTION_OPTIONS);
  }

  /**
   * Automatic close (worker): every OPEN call whose deadline passed, each in
   * its own transaction. A call closed or cancelled meanwhile is skipped.
   * Returns the ids it closed.
   */
  async closeDue(): Promise<string[]> {
    const now = this.clock.now();
    const due = await this.prisma.jointPurchaseCall.findMany({
      where: { status: "OPEN", deadlineAt: { lte: now } },
      select: { id: true, tenantId: true },
      orderBy: [{ deadlineAt: "asc" }, { id: "asc" }],
      take: 100,
    });
    const closed: string[] = [];
    for (const { id, tenantId } of due) {
      const done = await this.prisma.$transaction(async (tx) => {
        if (!(await lockCallRow(tx, tenantId, id))) return false;
        const call = await tx.jointPurchaseCall.findUniqueOrThrow({ where: { id }, select: CALL_SELECT });
        if (call.status !== "OPEN" || call.deadlineAt.getTime() > this.clock.now().getTime()) return false;
        await this.closeLocked(tx, call, "AUTOMATIC", null);
        return true;
      }, CALL_TRANSACTION_OPTIONS);
      if (done) closed.push(id);
    }
    return closed;
  }

  private async closeLocked(
    tx: Tx,
    call: CallForClose,
    mode: "MANUAL" | "AUTOMATIC",
    actorUserId: string | null,
  ): Promise<void> {
    // Same order as campaign sealing: serialize with Sync v1 and summary decisions.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${sealLockKey(call.tenantId, call.campaignId)}, 0))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${summaryLockKey(call.tenantId, call.campaignId)}, 0))`;
    const closedAt = this.clock.now();
    const cutoffAt = closingCutoff(closedAt, call.deadlineAt);
    const participations = await tx.jointPurchaseParticipation.findMany({
      where: { callId: call.id },
      select: {
        id: true,
        memberId: true,
        status: true,
        acceptedAt: true,
        lines: { select: { productId: true, quantityBase: true } },
      },
    });
    const computation = computeClosing(
      call.products.map((p) => ({ productId: p.productId, baseUnit: p.baseUnit })),
      participations,
      cutoffAt,
    );
    await tx.jointPurchaseCallClosing.create({
      data: {
        callId: call.id,
        mode,
        cutoffAt,
        closedAt,
        closedByUserId: actorUserId,
        participantCount: computation.participantCount,
        lines: {
          create: computation.lines.map((line) => ({
            productId: line.productId,
            baseUnit: line.baseUnit,
            totalQuantityBase: line.totalQuantityBase,
            participantCount: line.participantCount,
          })),
        },
      },
    });
    for (const participant of computation.participants) {
      await tx.jointPurchaseCallClosingParticipant.create({
        data: {
          callId: call.id,
          participationId: participant.participationId,
          memberId: participant.memberId,
          acceptedAt: participant.acceptedAt,
          lines: {
            create: participant.lines.map((line) => ({ productId: line.productId, quantityBase: line.quantityBase })),
          },
        },
      });
    }
    await tx.jointPurchaseCallProduct.updateMany({ where: { callId: call.id }, data: { openCampaignId: null } });
    await tx.jointPurchaseCall.update({ where: { id: call.id }, data: { status: "CLOSED", closedAt } });
    await this.resetDeclaredNeedsForClosedCall(tx, call, closedAt);
    await tx.jointPurchaseCallEvent.create({
      data: {
        callId: call.id,
        at: closedAt,
        kind: "CLOSED",
        actorUserId,
        detail: mode === "MANUAL" ? "Cierre manual." : "Cierre automático al vencer la fecha límite.",
      },
    });
    await tx.auditLog.create({
      data: {
        tenantId: call.tenantId,
        campaignId: call.campaignId,
        actorUserId,
        ownerUserId: null,
        action: "OTRO",
        entityName: ENTITY_NAME,
        entityId: call.id,
        summary:
          mode === "MANUAL"
            ? `Convocatoria de compra conjunta «${call.name}» cerrada.`
            : `Convocatoria de compra conjunta «${call.name}» cerrada automáticamente al vencer la fecha límite.`,
        metadata: { mode, cutoffAt: cutoffAt.toISOString() },
      },
    });
    this.logger.log(`[JOINT PURCHASE CALL CLOSED] tenant=${call.tenantId} call=${call.id} mode=${mode}`);
  }

  /**
   * Resets active declared needs to 0 (archived) for all products included in the
   * closed call within the same tenant & campaign, records historical snapshots
   * per round and increments `DeclaredNeedRound.roundVersion` atomically.
   */
  private async resetDeclaredNeedsForClosedCall(
    tx: Tx,
    call: CallForClose,
    closedAt: Date,
  ): Promise<void> {
    if (call.products.length === 0) return;

    const associations = await tx.productCanonicalAssociation.findMany({
      where: { tenantId: call.tenantId, validTo: null },
      select: { productId: true, canonicalProductId: true },
    });
    const canonicalOf = new Map(associations.map((a) => [a.productId, a.canonicalProductId]));
    const aliasesOf = new Map<string, Set<string>>();
    for (const a of associations) {
      const set = aliasesOf.get(a.canonicalProductId) ?? new Set<string>();
      set.add(a.productId);
      aliasesOf.set(a.canonicalProductId, set);
    }

    const targets = new Map<string, { canonicalProductId: string; baseUnit: "ML" | "G"; productIds: Set<string> }>();
    for (const p of call.products) {
      const canonicalProductId = canonicalOf.get(p.productId) ?? p.productId;
      const key = `${canonicalProductId}|${p.baseUnit}`;
      const existing = targets.get(key) ?? {
        canonicalProductId,
        baseUnit: p.baseUnit,
        productIds: new Set<string>([canonicalProductId]),
      };
      existing.productIds.add(p.productId);
      for (const aliasId of aliasesOf.get(canonicalProductId) ?? []) {
        existing.productIds.add(aliasId);
      }
      targets.set(key, existing);
    }

    const allProductIds = [...new Set([...targets.values()].flatMap((t) => [...t.productIds]))];
    const lockedContributions = await tx.syncV1Contribution.findMany({
      where: {
        tenantId: call.tenantId,
        campaignId: call.campaignId,
        projectionType: "DECLARED_NEED",
        productId: { in: allProductIds },
      },
      orderBy: { id: "asc" },
      select: { id: true },
    });
    if (lockedContributions.length > 0) {
      const ids = lockedContributions.map((c) => c.id);
      await tx.$queryRaw`
        SELECT "id" FROM "SyncV1Contribution"
        WHERE "id" = ANY(${ids}::uuid[])
        ORDER BY "id"
        FOR UPDATE`;
    }

    const contributions = lockedContributions.length
      ? await tx.syncV1Contribution.findMany({
          where: { id: { in: lockedContributions.map((c) => c.id) } },
          select: {
            id: true,
            memberId: true,
            productId: true,
            baseUnit: true,
            status: true,
            quantityBase: true,
            validUntilDay: true,
            expiresAt: true,
            roundVersion: true,
            lastSequence: true,
            headOperationId: true,
          },
        })
      : [];

    const policy = this.collectiveConfig?.policy ?? "F07-POL-02";
    const sortedTargets = [...targets.values()].sort((a, b) =>
      `${a.canonicalProductId}|${a.baseUnit}`.localeCompare(`${b.canonicalProductId}|${b.baseUnit}`),
    );

    for (const target of sortedTargets) {
      const roundRow = await tx.declaredNeedRound.findUnique({
        where: {
          tenantId_campaignId_canonicalProductId_baseUnit: {
            tenantId: call.tenantId,
            campaignId: call.campaignId,
            canonicalProductId: target.canonicalProductId,
            baseUnit: target.baseUnit,
          },
        },
        select: { id: true, roundVersion: true },
      });
      const closingRound = roundRow?.roundVersion ?? 1;
      const nextRound = closingRound + 1;

      await recordNeedRoundSnapshot(tx, {
        tenantId: call.tenantId,
        campaignId: call.campaignId,
        canonicalProductId: target.canonicalProductId,
        baseUnit: target.baseUnit,
        roundVersion: closingRound,
        closedCallId: call.id,
        sealId: null,
        policy,
        recordedAt: closedAt,
      });

      const matching = contributions.filter(
        (c) => target.productIds.has(c.productId) && c.baseUnit === target.baseUnit,
      );
      for (const contrib of matching) {
        if (contrib.status === "ACTIVE" || contrib.status === "CONTESTED") {
          const lastVer = await tx.declaredNeedVersion.findFirst({
            where: { contributionId: contrib.id, roundVersion: closingRound },
            orderBy: { versionNumber: "desc" },
            select: { versionNumber: true },
          });
          await tx.declaredNeedVersion.create({
            data: {
              id: randomUUID(),
              tenantId: call.tenantId,
              campaignId: call.campaignId,
              memberId: contrib.memberId,
              contributionId: contrib.id,
              productId: contrib.productId,
              canonicalProductId: target.canonicalProductId,
              baseUnit: target.baseUnit,
              roundVersion: closingRound,
              versionNumber: (lastVer?.versionNumber ?? 0) + 1,
              eventKind: "ARCHIVED_BY_CALL",
              quantityBase: contrib.status === "ACTIVE" ? contrib.quantityBase : null,
              validUntilDay: contrib.validUntilDay,
              expiresAt: contrib.expiresAt,
              operationId: contrib.headOperationId,
              closedCallId: call.id,
              recordedAt: closedAt,
            },
          });
        }
        if (contrib.status === "ACTIVE") {
          await tx.syncV1Contribution.update({
            where: { id: contrib.id },
            data: {
              status: "ARCHIVED",
              quantityBase: null,
              validUntilDay: null,
              expiresAt: null,
              roundVersion: nextRound,
              fencedThroughSequence: contrib.lastSequence,
              archivedByCallId: call.id,
              archivedAt: closedAt,
            },
          });
        } else if ((contrib.roundVersion ?? 1) < nextRound) {
          await tx.syncV1Contribution.update({
            where: { id: contrib.id },
            data: { roundVersion: nextRound },
          });
        }
      }

      if (roundRow) {
        await tx.declaredNeedRound.update({
          where: { id: roundRow.id },
          data: {
            roundVersion: nextRound,
            lastResetCallId: call.id,
            lastResetAt: closedAt,
          },
        });
      } else {
        await tx.declaredNeedRound.create({
          data: {
            id: randomUUID(),
            tenantId: call.tenantId,
            campaignId: call.campaignId,
            canonicalProductId: target.canonicalProductId,
            baseUnit: target.baseUnit,
            roundVersion: nextRound,
            lastResetCallId: call.id,
            lastResetAt: closedAt,
          },
        });
      }
    }
  }
}

const CALL_SELECT = {
  id: true,
  tenantId: true,
  responsibleUserId: true,
  responsibleVersion: true,
  campaignId: true,
  name: true,
  status: true,
  deadlineAt: true,
  products: { select: { productId: true, baseUnit: true }, orderBy: { position: "asc" as const } },
} as const;

interface CallForClose {
  id: string;
  tenantId: string;
  campaignId: string;
  name: string;
  deadlineAt: Date;
  products: { productId: string; baseUnit: "ML" | "G" }[];
}
