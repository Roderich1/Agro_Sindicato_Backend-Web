import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { BackupsModule } from './modules/backups/backups.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { CollectiveModule } from './modules/collective/collective.module';
import { EstimationModule } from './modules/estimation/estimation.module';
import { ProposalEstimationModule } from './modules/proposal-estimation/proposal-estimation.module';
import { IamModule } from './modules/iam/iam.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { JointPurchaseCallsModule } from './modules/joint-purchase-calls/joint-purchase-calls.module';
import { ProductIdentificationModule } from './modules/product-identification/product-identification.module';
import { SyncV1Module } from './modules/sync-v1/sync-v1.module';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './shared/infrastructure/persistence/prisma/prisma.module';
import { envSchema } from './config/env.schema';
import { HealthController } from './bootstrap/health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (config) => envSchema.parse(config)
    }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 20 }]),
    PrismaModule,
    IamModule,
    InventoryModule,
    CampaignsModule,
    AuditLogsModule,
    SyncV1Module,
    CollectiveModule,
    EstimationModule,
    ProposalEstimationModule,
    BackupsModule,
    ProductIdentificationModule,
    JointPurchaseCallsModule,
    UsersModule
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
