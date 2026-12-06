import { Module } from '@nestjs/common';
import { InventoryController } from './api/rest/inventory.controller';
import { ProductAssociationsController } from './api/rest/product-associations.controller';
import { ProductCatalogUseCase } from './application/use-cases/product-catalog.use-case';
import { ProductReconciliationUseCase } from './application/use-cases/product-reconciliation.use-case';

@Module({
  controllers: [InventoryController, ProductAssociationsController],
  providers: [ProductCatalogUseCase, ProductReconciliationUseCase],
  // ProductCatalogUseCase: E1 create-product reuses the catalogue creation.
  exports: [ProductCatalogUseCase],
})
export class InventoryModule {}
