import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { clearTimeout, setTimeout } from "node:timers";
import { PrismaService } from "@/shared/infrastructure/persistence/prisma/prisma.service";
import { CollectiveConfig } from "./collective-config";
import { CollectiveSummaryUseCase } from "./collective-summary.use-case";

const BATCH_SIZE = 20;
const DEFAULT_INTERVAL_MS = 60_000;

/** Prepara las cifras con las reglas de divulgación vigentes, independientemente de las lecturas web. */
@Injectable()
export class CollectiveSummaryRefreshWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(CollectiveSummaryRefreshWorker.name);
  private timer?: ReturnType<typeof setTimeout>;
  private running = false;
  private afterId?: string;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly summary: CollectiveSummaryUseCase,
    private readonly policy: CollectiveConfig,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap() {
    const configured = this.config.get<number | "disabled">("COLLECTIVE_SUMMARY_REFRESH_INTERVAL_MS");
    if (configured === "disabled" || (configured === undefined && this.config.get("NODE_ENV") === "test")) return;
    if (this.policy.mode === "POLICY_PENDING") return;
    this.schedule(configured ?? DEFAULT_INTERVAL_MS);
  }

  onModuleDestroy() {
    this.stopping = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private schedule(interval: number) {
    if (this.stopping) return;
    this.timer = setTimeout(async () => {
      try {
        await this.runOnce();
      } catch (error) {
        this.logError(error);
      } finally {
        this.schedule(interval);
      }
    }, interval);
    this.timer.unref();
  }

  async runOnce() {
    if (this.running || this.stopping || this.policy.mode === "POLICY_PENDING") return;
    this.running = true;
    try {
      const campaigns = await this.pendingCampaigns(this.afterId);
      // Reinicia el recorrido al final. Se limita el trabajo incluso si hay muchas campañas.
      const batch = campaigns.length === 0 && this.afterId ? await this.pendingCampaigns() : campaigns;
      this.afterId = batch.length === BATCH_SIZE ? batch.at(-1)?.id : undefined;
      for (const { tenantId, id } of batch) {
        if (this.stopping) break;
        try {
          // El servicio serializa la publicación por campaña y aplica la política bajo el mismo lock.
          await this.summary.execute(tenantId, id);
        } catch (error) {
          this.logError(error);
        }
      }
    } finally {
      this.running = false;
    }
  }

  private pendingCampaigns(afterId?: string) {
    return this.prisma.agriculturalCampaign.findMany({
      where: {
        ...(afterId ? { id: { gt: afterId } } : {}),
        status: { in: ["ABIERTA", "CERRADA"] },
        tenant: { isActive: true },
        collectiveSeals: { none: {} },
        OR: [{ syncV1Contributions: { some: {} } }, { collectiveReleases: { some: {} } }],
      },
      select: { id: true, tenantId: true },
      orderBy: { id: "asc" },
      take: BATCH_SIZE,
    });
  }

  private logError(error: unknown) {
    this.logger.error(`No se pudo preparar el resumen colectivo (${error instanceof Error ? error.name : typeof error}).`);
  }
}
