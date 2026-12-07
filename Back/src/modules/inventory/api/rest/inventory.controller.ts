import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../../iam/api/rest/decorators/current-user.decorator';
import { Roles } from '../../../iam/api/rest/decorators/roles.decorator';
import { AuthenticatedPrincipal } from '../../../iam/application/types/authenticated-principal.type';
import {
  CreateProductDto,
  ListProductsQueryDto,
  UpdateProductDto,
  UpdateProductInventorySettingsDto,
} from '../../application/dto/product-catalog.dto';
import { ProductCatalogUseCase } from '../../application/use-cases/product-catalog.use-case';

@ApiTags('inventory')
@ApiBearerAuth()
@Roles(UserRole.AGRICULTOR, UserRole.DIRECTIVA, UserRole.ADMINISTRADOR)
@Controller('inventory')
export class InventoryController {
  private readonly logger = new Logger(InventoryController.name);

  constructor(private readonly productCatalogUseCase: ProductCatalogUseCase) {}

  @Get('products')
  @ApiOperation({ summary: 'Listar productos agroquimicos del sindicato' })
  async listProducts(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: ListProductsQueryDto) {
    return this.productCatalogUseCase.list(user.tenantId, query);
  }

  @Post('products')
  @Roles(UserRole.DIRECTIVA, UserRole.ADMINISTRADOR)
  @ApiForbiddenResponse({ description: 'Sólo Directiva o Administración vigente.' })
  @ApiOperation({ summary: 'Registrar un producto agroquimico' })
  async createProduct(@CurrentUser() user: AuthenticatedPrincipal, @Body() dto: CreateProductDto) {
    this.logger.log(`[INVENTORY PRODUCT_CREATE] userId=${user.sub} tenantId=${user.tenantId} name=${dto.name}`);
    return this.productCatalogUseCase.create(user.tenantId, user.sub, dto);
  }

  @Patch('products/:id')
  @Roles(UserRole.DIRECTIVA, UserRole.ADMINISTRADOR)
  @ApiForbiddenResponse({ description: 'Sólo Directiva o Administración vigente.' })
  @ApiOperation({ summary: 'Actualizar datos de un producto agroquimico' })
  async updateProduct(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProductDto,
  ) {
    this.logger.log(`[INVENTORY PRODUCT_UPDATE] userId=${user.sub} tenantId=${user.tenantId} productId=${id}`);
    return this.productCatalogUseCase.update(user.tenantId, user.sub, id, dto);
  }

  @Post('products/:id/deactivate')
  @Roles(UserRole.DIRECTIVA, UserRole.ADMINISTRADOR)
  @ApiForbiddenResponse({ description: 'Sólo Directiva o Administración vigente.' })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Inactivar un producto agroquimico sin borrar su historial' })
  async deactivateProduct(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.logger.log(`[INVENTORY PRODUCT_DEACTIVATE] userId=${user.sub} tenantId=${user.tenantId} productId=${id}`);
    return this.productCatalogUseCase.deactivate(user.tenantId, user.sub, id);
  }

  @Patch('products/:id/settings')
  @Roles(UserRole.DIRECTIVA, UserRole.ADMINISTRADOR)
  @ApiForbiddenResponse({ description: 'Sólo Directiva o Administración vigente.' })
  @ApiOperation({ summary: 'Configurar categoria, stock minimo y umbral de vencimiento' })
  async updateProductSettings(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProductInventorySettingsDto,
  ) {
    this.logger.log(`[INVENTORY PRODUCT_SETTINGS] userId=${user.sub} tenantId=${user.tenantId} productId=${id}`);
    return this.productCatalogUseCase.updateSettings(user.tenantId, id, dto);
  }
}
