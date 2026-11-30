import { MAX_TOTAL_BASE } from "../domain/consolidation";
import { Injectable } from "@nestjs/common";
import { UserRole } from "@prisma/client";
import type { CampaignStatus, SyncV1BaseUnit, SyncV1ProjectionType } from "@prisma/client";
import { PrismaService } from "@/shared/infrastructure/persistence/prisma/prisma.service";
import { CallVisibility } from "@/modules/joint-purchase-calls/domain/visibility";
import { CollectiveConfig, DisclosureMode, DisclosurePolicy } from "./collective-config";
import {
  CellStatus,
  CollectiveSummary,
  SEALED_VERSION_INCLUDE,
  SealRef,
  servedSealed,
  SummaryCell,
  toSealRef,
} from "./collective-summary.use-case";

/**
 * State of one campaign in a series. Besides the sealed states: `NO_DATA` —
 * the sealed version has no such cell (unknown, never zero); `NOT_SEALED` —
 * the campaign has no sealed version, so a historical query shows nothing.
 */
export type TrendPointStatus = CellStatus | "NO_DATA" | "NOT_SEALED";

export interface TrendNeedRound {
  product_ref: string;
  product_name: string;
  base_unit: SyncV1BaseUnit;
  presentation_unit: "L" | "KG";
  round_version: number;
  source: "CALL_CLOSE" | "CAMPAIGN_SEAL";
  closed_call_ref: string | null;
  closed_call_name: string | null;
  status: CellStatus;
  total_base: string | null;
  recorded_at: string;
}

export interface TrendNeedTotal {
  product_ref: string;
  product_name: string;
  base_unit: SyncV1BaseUnit;
  presentation_unit: "L" | "KG";
  status: "DISCLOSED" | "RESTRICTED" | "OVERFLOW";
  total_base: string | null;
}

export interface TrendCallRequestLine {
  product_ref: string;
  product_name: string;
  base_unit: SyncV1BaseUnit;
  presentation_unit: "L" | "KG";
  visibility: "VISIBLE" | "PENDING_CONSENT" | "RESTRICTED";
  requested_total_base: string | null;
}

export interface TrendCallRequest {
  call_ref: string;
  call_name: string;
  closed_at: string;
  lines: TrendCallRequestLine[];
}

export interface TrendCampaign {
  campaign_ref: string;
  name: string;
  status: CampaignStatus;
  start_date: string;
  seal: SealRef | null;
  /** Coverage stored at the seal; null if not sealed or without disclosure. */
  coverage: CollectiveSummary["coverage"];
  /** Immutable declared-need snapshots per product & round (calls + seal). */
  need_rounds?: TrendNeedRound[];
  need_totals?: TrendNeedTotal[];
  /** Closed joint-purchase call requested quantities, separated from declared needs. */
  call_requests?: TrendCallRequest[];
}

export interface TrendPoint {
  campaign_ref: string;
  status: TrendPointStatus;
  total_base: string | null;
  total_presentation: string | null;
  contributors: number | null;
  data_as_of: string | null;
  pending_changes: boolean;
}

export interface TrendSeries {
  projection_type: SyncV1ProjectionType;
  product_ref: string;
  product_name: string;
  base_unit: SyncV1BaseUnit;
  presentation_unit: "L" | "KG";
  /** One point per campaign, in the order of `campaigns`. */
  points: TrendPoint[];
}

export interface CollectiveTrends {
  contractVersion: 1;
  /** E4 §3.4: the configured policy; each campaign's sealed policy is in `campaigns[].seal`. */
  disclosure: { mode: DisclosureMode; policy: DisclosurePolicy; approved: boolean; threshold: number | null };
  projection_type: SyncV1ProjectionType | null;
  campaigns: TrendCampaign[];
  series: TrendSeries[];
  notice: string;
}

export const TRENDS_NOTICE =
  "Sólo versiones selladas, celda por celda. No suma, resta ni promedia entre campañas, productos, unidades o tipos. Una ausencia o una cifra oculta no es cero. Un cambio de cobertura no prueba un cambio del consumo de cada agricultor. Sin pronósticos ni recomendaciones.";

const EMPTY: Omit<TrendPoint, "campaign_ref" | "status"> = {
  total_base: null,
  total_presentation: null,
  contributors: null,
  data_as_of: null,
  pending_changes: false,
};

/**
 * F07 first trends query (F07_SEALED_HISTORY_CONTRACT §8): declared need,
 * published consumption, and coverage/availability of figures per campaign,
 * product and unit. Only sealed versions provide figures, through the same
 * served view as the summary (policy in force, withdrawals, threshold); an
 * unsealed campaign is never decided from here. Pure read: no write, no
 * `CollectiveReleaseItem`, no total across campaigns.
 */
@Injectable()
export class CollectiveTrendsUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: CollectiveConfig,
  ) {}

  async execute(
    tenantId: string,
    projectionType: SyncV1ProjectionType | null,
    viewerRole: UserRole = UserRole.DIRECTIVA,
  ): Promise<CollectiveTrends> {
    const campaigns = await this.prisma.agriculturalCampaign.findMany({
      where: { tenantId, status: { not: "CANCELADA" } },
      orderBy: [{ startDate: "asc" }, { name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, status: true, startDate: true },
    });
    const seals = await this.prisma.collectiveSeal.findMany({
      where: { tenantId },
      orderBy: { version: "desc" },
      include: SEALED_VERSION_INCLUDE,
    });
    const sealOf = new Map<string, (typeof seals)[number]>();
    for (const seal of seals) if (!sealOf.has(seal.campaignId)) sealOf.set(seal.campaignId, seal);
    const authorized = this.config.mode !== "POLICY_PENDING";
    const campaignIds = campaigns.map((c) => c.id);

    const [needRoundsByCampaign, callRequestsByCampaign] = await Promise.all([
      this.loadNeedRoundsByCampaign(tenantId, campaignIds, authorized),
      this.loadCallRequestsByCampaign(tenantId, campaignIds, viewerRole === UserRole.ADMINISTRADOR),
    ]);

    const served = new Map<string, { cells: SummaryCell[]; coverage: CollectiveSummary["coverage"] }>();
    if (authorized) {
      for (const [campaignId, seal] of sealOf) {
        const { cells, coverage } = servedSealed(seal);
        served.set(campaignId, {
          cells: cells.filter((cell) => projectionType === null || cell.projection_type === projectionType),
          coverage,
        });
      }
    }

    const series = new Map<string, TrendSeries>();
    const cellOf = new Map<string, SummaryCell>();
    for (const [campaignId, { cells }] of served) {
      for (const cell of cells) {
        const key = `${cell.projection_type}|${cell.product_ref}|${cell.base_unit}`;
        cellOf.set(`${campaignId}#${key}`, cell);
        if (!series.has(key)) {
          series.set(key, {
            projection_type: cell.projection_type,
            product_ref: cell.product_ref,
            product_name: cell.product_name,
            base_unit: cell.base_unit,
            presentation_unit: cell.presentation_unit,
            points: [],
          });
        }
      }
    }
    for (const [key, line] of series) {
      line.points = campaigns.map((campaign) => {
        if (!sealOf.has(campaign.id)) return { campaign_ref: campaign.id, status: "NOT_SEALED", ...EMPTY };
        const cell = cellOf.get(`${campaign.id}#${key}`);
        if (!cell) return { campaign_ref: campaign.id, status: "NO_DATA", ...EMPTY };
        if (cell.status !== "DISCLOSED") return { campaign_ref: campaign.id, status: cell.status, ...EMPTY };
        return {
          campaign_ref: campaign.id,
          status: cell.status,
          total_base: cell.total_base,
          total_presentation: cell.total_presentation,
          contributors: cell.contributors,
          data_as_of: cell.data_as_of,
          pending_changes: cell.pending_changes,
        };
      });
    }

    return {
      contractVersion: 1,
      disclosure: authorized
        ? { mode: this.config.mode, policy: this.config.policy, approved: this.config.mode === "APPROVED", threshold: this.config.threshold }
        : { mode: "POLICY_PENDING", policy: this.config.policy, approved: false, threshold: null },
      projection_type: projectionType,
      campaigns: campaigns.map((campaign) => {
        const seal = sealOf.get(campaign.id);
        const needRounds = needRoundsByCampaign.get(campaign.id) ?? [];
        return {
          campaign_ref: campaign.id,
          name: campaign.name,
          status: campaign.status,
          start_date: campaign.startDate.toISOString(),
          seal: seal ? toSealRef(seal) : null,
          coverage: served.get(campaign.id)?.coverage ?? null,
          need_rounds: needRounds,
          need_totals: campaign.status === "CERRADA" && seal ? sumNeedRounds(needRounds) : [],
          call_requests: callRequestsByCampaign.get(campaign.id) ?? [],
        };
      }),
      series: [...series.values()].sort(
        (a, b) =>
          a.projection_type.localeCompare(b.projection_type) ||
          a.product_name.localeCompare(b.product_name) ||
          a.product_ref.localeCompare(b.product_ref) ||
          a.base_unit.localeCompare(b.base_unit),
      ),
      notice: TRENDS_NOTICE,
    };
  }

  private async loadNeedRoundsByCampaign(
    tenantId: string,
    campaignIds: readonly string[],
    authorized: boolean,
  ): Promise<Map<string, TrendNeedRound[]>> {
    const map = new Map<string, TrendNeedRound[]>();
    if (!authorized || campaignIds.length === 0) return map;
    const snapshots = await this.prisma.declaredNeedRoundSnapshot.findMany({
      where: { tenantId, campaignId: { in: [...campaignIds] } },
      orderBy: [{ roundVersion: "asc" }, { recordedAt: "asc" }],
      select: {
        campaignId: true,
        canonicalProductId: true,
        baseUnit: true,
        roundVersion: true,
        closedCallId: true,
        sealId: true,
        status: true,
        totalBase: true,
        recordedAt: true,
        canonicalProduct: { select: { name: true } },
        closedCall: { select: { name: true } },
        contributions: { where: { withdrawnAt: { not: null } }, select: { contributionId: true }, take: 1 },
        _count: { select: { contributions: true } },
      },
    });
    const sealIds = [...new Set(snapshots.map((s) => s.sealId).filter((id): id is string => id !== null))];
    const withdrawnSealCells = new Set<string>();
    if (sealIds.length > 0) {
      const sealEntries = await this.prisma.collectiveSealEntry.findMany({
        where: { sealId: { in: sealIds }, projectionType: "DECLARED_NEED" },
        select: {
          sealId: true,
          canonicalProductId: true,
          baseUnit: true,
          visibilityWithdrawnAt: true,
          release: { select: { withdrawnAt: true } },
        },
      });
      for (const e of sealEntries) {
        if (e.visibilityWithdrawnAt !== null || (e.release?.withdrawnAt ?? null) !== null) {
          withdrawnSealCells.add(`${e.sealId}|${e.canonicalProductId}|${e.baseUnit}`);
        }
      }
    }
    for (const s of snapshots) {
      const sealWithdrawn = s.sealId !== null && withdrawnSealCells.has(`${s.sealId}|${s.canonicalProductId}|${s.baseUnit}`);
      let status: CellStatus = s.status;
      if (sealWithdrawn || s.contributions.length > 0) {
        status = s.sealId ? "WITHDRAWN_AFTER_SEAL" : "SUPPRESSED_REVISION";
      } else if (status === "DISCLOSED" && s._count.contributions === 0) {
        status = "SUPPRESSED_REVISION";
      }
      const list = map.get(s.campaignId) ?? [];
      list.push({
        product_ref: s.canonicalProductId,
        product_name: s.canonicalProduct.name,
        base_unit: s.baseUnit,
        presentation_unit: s.baseUnit === "ML" ? "L" : "KG",
        round_version: s.roundVersion,
        source: s.closedCallId ? "CALL_CLOSE" : "CAMPAIGN_SEAL",
        closed_call_ref: s.closedCallId,
        closed_call_name: s.closedCall?.name ?? null,
        status,
        total_base: status === "DISCLOSED" && s.totalBase !== null ? s.totalBase.toString() : null,
        recorded_at: s.recordedAt.toISOString(),
      });
      map.set(s.campaignId, list);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          a.product_name.localeCompare(b.product_name, "es", { sensitivity: "base" }) ||
          a.round_version - b.round_version ||
          a.base_unit.localeCompare(b.base_unit),
      );
    }
    return map;
  }

  private async loadCallRequestsByCampaign(
    tenantId: string,
    campaignIds: readonly string[],
    viewerIsAdministration: boolean,
  ): Promise<Map<string, TrendCallRequest[]>> {
    const map = new Map<string, TrendCallRequest[]>();
    if (campaignIds.length === 0) return map;
    const calls = await this.prisma.jointPurchaseCall.findMany({
      where: { tenantId, campaignId: { in: [...campaignIds] }, status: "CLOSED" },
      select: {
        id: true,
        campaignId: true,
        name: true,
        products: {
          orderBy: { position: "asc" },
          select: {
            productId: true,
            baseUnit: true,
            product: { select: { name: true } },
          },
        },
        closing: {
          select: {
            closedAt: true,
            lines: { select: { productId: true, baseUnit: true, totalQuantityBase: true, participantCount: true } },
            participants: {
              select: {
                participationId: true,
                lines: { select: { productId: true } },
              },
            },
          },
        },
        participations: { select: { id: true, consentScope: true } },
      },
    });

    const visibility = new CallVisibility(viewerIsAdministration);
    for (const call of calls) {
      if (!call.closing) continue;
      const consentOf = new Map(call.participations.map((p) => [p.id, p.consentScope]));
      const frozen = call.closing.participants.map((p) => ({
        consentScope: consentOf.get(p.participationId) ?? "",
        productIds: p.lines.map((l) => l.productId),
      }));
      const lineByProduct = new Map(call.closing.lines.map((l) => [l.productId, l]));
      const lines: TrendCallRequestLine[] = call.products.map((p) => {
        const closingLine = lineByProduct.get(p.productId);
        const total = closingLine?.totalQuantityBase ?? 0n;
        const count = closingLine?.participantCount ?? 0;
        const participations = count > 0 ? frozen.filter((fp) => fp.productIds.includes(p.productId)) : [];
        const view = visibility.productTotal(total, count, participations, "CLOSING");
        return {
          product_ref: p.productId,
          product_name: p.product.name,
          base_unit: p.baseUnit,
          presentation_unit: p.baseUnit === "ML" ? "L" : "KG",
          visibility: view.visibility,
          requested_total_base: view.visibility === "VISIBLE" ? view.total_quantity_base : null,
        };
      });
      const list = map.get(call.campaignId) ?? [];
      list.push({
        call_ref: call.id,
        call_name: call.name,
        closed_at: call.closing.closedAt.toISOString(),
        lines,
      });
      map.set(call.campaignId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.closed_at.localeCompare(b.closed_at) || a.call_name.localeCompare(b.call_name));
    }
    return map;
  }
}

function sumNeedRounds(rounds: readonly TrendNeedRound[]): TrendNeedTotal[] {
  const groups = new Map<string, TrendNeedRound[]>();
  for (const round of rounds) {
    const key = `${round.product_ref}|${round.base_unit}`;
    const group = groups.get(key) ?? [];
    group.push(round);
    groups.set(key, group);
  }

  return [...groups.values()].map((group) => {
    const { product_ref, product_name, base_unit, presentation_unit } = group[0]!;
    const product = { product_ref, product_name, base_unit, presentation_unit };
    if (group.some((round) => round.status !== "DISCLOSED" || round.total_base === null)) {
      return { ...product, status: "RESTRICTED", total_base: null };
    }
    const total = group.reduce((sum, round) => sum + BigInt(round.total_base!), 0n);
    return total > MAX_TOTAL_BASE
      ? { ...product, status: "OVERFLOW", total_base: null }
      : { ...product, status: "DISCLOSED", total_base: total.toString() };
  });
}
