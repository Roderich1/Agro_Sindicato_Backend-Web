import { Injectable } from "@nestjs/common";
import type { SyncV1BaseUnit } from "@prisma/client";
import { PrismaService } from "@/shared/infrastructure/persistence/prisma/prisma.service";
import { baseUnitForCentralUnit } from "../domain/units";
import type { SyncV1Context } from "./sync-v1-http-error";

export interface NeedRoundEntry {
  campaign_ref: string;
  product_ref: string;
  canonical_product_ref: string;
  base_unit: SyncV1BaseUnit;
  round_version: number;
  last_reset_at: string | null;
}

export interface NeedRoundsResponse {
  contractVersion: 1;
  rounds: NeedRoundEntry[];
}

/**
 * Exposes current declared-need round versions for open campaigns of the tenant.
 * Kept on a separate endpoint so older mobile clients validating closed schemas
 * on `/sync/v1/references` continue operating safely.
 */
@Injectable()
export class ListNeedRoundsUseCase {
  constructor(private readonly prisma: PrismaService) {}

  async execute(context: SyncV1Context): Promise<NeedRoundsResponse> {
    const [openCampaigns, products, associations, rounds] = await Promise.all([
      this.prisma.agriculturalCampaign.findMany({
        where: { tenantId: context.tenantId, status: "ABIERTA" },
        select: { id: true },
        orderBy: [{ startDate: "desc" }, { id: "asc" }],
      }),
      this.prisma.product.findMany({
        where: { tenantId: context.tenantId },
        select: { id: true, unit: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
      this.prisma.productCanonicalAssociation.findMany({
        where: { tenantId: context.tenantId, validTo: null },
        select: { productId: true, canonicalProductId: true },
      }),
      this.prisma.declaredNeedRound.findMany({
        where: { tenantId: context.tenantId, campaign: { status: "ABIERTA" } },
        select: {
          campaignId: true,
          canonicalProductId: true,
          baseUnit: true,
          roundVersion: true,
          lastResetAt: true,
        },
      }),
    ]);

    const canonicalOf = new Map(associations.map((a) => [a.productId, a.canonicalProductId]));
    const roundMap = new Map<string, { roundVersion: number; lastResetAt: Date | null }>();
    for (const row of rounds) {
      roundMap.set(`${row.campaignId}|${row.canonicalProductId}|${row.baseUnit}`, {
        roundVersion: row.roundVersion,
        lastResetAt: row.lastResetAt,
      });
    }

    const entries: NeedRoundEntry[] = [];
    for (const campaign of openCampaigns) {
      for (const product of products) {
        const baseUnit = baseUnitForCentralUnit(product.unit);
        if (!baseUnit) continue;
        const canonicalId = canonicalOf.get(product.id) ?? product.id;
        const round = roundMap.get(`${campaign.id}|${canonicalId}|${baseUnit}`);
        entries.push({
          campaign_ref: campaign.id,
          product_ref: product.id,
          canonical_product_ref: canonicalId,
          base_unit: baseUnit,
          round_version: round?.roundVersion ?? 1,
          last_reset_at: round?.lastResetAt ? round.lastResetAt.toISOString() : null,
        });
      }
    }

    return { contractVersion: 1, rounds: entries };
  }
}
