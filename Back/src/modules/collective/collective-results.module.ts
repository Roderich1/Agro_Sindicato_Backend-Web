import { Module } from "@nestjs/common";
import { SYNC_V1_CLOCK, systemSyncClock } from "@/modules/sync-v1/domain/validity";
import { CollectiveConfig } from "./application/collective-config";
import { CollectivePolicyActivation } from "./application/collective-policy-activation";
import { CollectiveSealUseCase } from "./application/collective-seal.use-case";
import { CollectiveSummaryUseCase } from "./application/collective-summary.use-case";

@Module({
  providers: [
    CollectiveConfig,
    CollectivePolicyActivation,
    { provide: SYNC_V1_CLOCK, useValue: systemSyncClock },
    CollectiveSummaryUseCase,
    CollectiveSealUseCase,
  ],
  exports: [CollectiveConfig, CollectiveSummaryUseCase, CollectiveSealUseCase],
})
export class CollectiveResultsModule {}
