import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "@/shared/infrastructure/persistence/prisma/prisma.service";
import { ConsumptionSeriesUseCase } from "../application/consumption-series.use-case";
import { compareAt, configuration } from "./comparison";

@Injectable()
export class ExperimentalEstimationUseCase {
  constructor(private readonly prisma: PrismaService, private readonly series: ConsumptionSeriesUseCase) {}

  inventory(tenantId: string, campaignId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const target = await tx.agriculturalCampaign.findFirst({
        where: { id: campaignId, tenantId },
        select: { id: true, name: true, status: true, startDate: true },
      });
      if (!target) throw new NotFoundException("TARGET_CAMPAIGN_NOT_FOUND");
      const classification = await tx.campaignSeasonClassification.findFirst({
        where: { tenantId, campaignId, nextClassification: null },
        select: { id: true, season: { select: { id: true, key: true } } },
      });
      if (!classification?.season) throw new ConflictException("TARGET_CAMPAIGN_NOT_CLASSIFIED");
      const [installation, products] = await Promise.all([
        tx.presentationInstallation.findUnique({ where: { tenantId }, select: { dataset: true } }),
        tx.product.findMany({
          where: { tenantId, isActive: true },
          orderBy: [{ name: "asc" }, { id: "asc" }],
          take: 101,
          select: { id: true, name: true, unit: true },
        }),
      ]);
      if (products.length > 100) throw new ConflictException("EXPERIMENTAL_CATALOG_LIMIT");
      const rows = [];
      // Prisma ejecuta las consultas de esta transacción en una sola conexión.
      // Leer un producto a la vez evita encolar más consultas si la política impide divulgar.
      for (const product of products) {
        const series = await this.series.experimentalSources(
          tx, tenantId, classification.season.id, product.id, target.startDate,
        );
        if ("refused" in series && series.refused === "POLICY_PENDING") throw new ConflictException("POLICY_PENDING");
        const identity = { productRef: product.id, product: product.name, unit: product.unit };
        if ("refused" in series) {
          rows.push({ ...identity, comparison: null, reason: series.refused });
          continue;
        }
        const comparison = compareAt(series.points, { campaignId, startDate: target.startDate }, target.status === "ABIERTA");
        rows.push({
          ...identity,
          baseUnit: series.scope.baseUnit,
          sourceHash: series.sourceHash,
          census: {
            comparable: series.points.length,
            closed: series.points.filter((point) => point.campaignStatus === "CERRADA").length,
            verified: series.points.filter((point) => point.kind === "VERIFIED_CONSUMPTION").length,
            zeros: series.points.filter((point) => point.quantityBase === 0n).length,
            missing: series.points.filter((point) => point.kind === "NO_RECORD").length,
            hidden: series.points.filter((point) => point.kind === "HIDDEN").length,
            withdrawn: series.points.filter((point) => point.visibilityWithdrawn).length,
          },
          comparison,
          reason: comparison.reason,
        });
      }
      return {
        dataset: installation ? "FICTIONAL_PRESENTATION" : "INSTITUTIONAL_UNVERIFIED_PROVENANCE",
        fixtureVersion: installation?.dataset ?? null,
        configuration,
        evaluatedAt: new Date().toISOString(),
        target: { ...target, classificationRef: classification.id, season: classification.season.key },
        products: rows,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30000 });
  }
}
