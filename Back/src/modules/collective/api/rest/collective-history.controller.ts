import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@prisma/client";
import { CurrentUser } from "../../../iam/api/rest/decorators/current-user.decorator";
import { Roles } from "../../../iam/api/rest/decorators/roles.decorator";
import { AuthenticatedPrincipal } from "../../../iam/application/types/authenticated-principal.type";
import { CollectiveSealUseCase } from "../../application/collective-seal.use-case";
import { CollectiveTrendsUseCase } from "../../application/collective-trends.use-case";
import { SealCampaignDto, TrendsQueryDto } from "../../application/dto/collective-seal.dto";
import { sealResultSchema, sealStateSchema, trendsSchema } from "./collective-openapi.schemas";

const Unauthenticated = ApiResponse({ status: 401, description: "Sin credencial vigente" });
const Forbidden = ApiResponse({ status: 403, description: "Rol distinto de DIRECTIVA o ADMINISTRADOR" });
const NotFound = ApiResponse({ status: 404, description: "Campaña inexistente o de otro tenant (indistinguibles)" });

/**
 * F07 (2026-10-23, F07_SEALED_HISTORY_CONTRACT): manual seal of a campaign's
 * collective version and the first trends query, for DIRECTIVA and
 * ADMINISTRADOR of the effective tenant (RU-18/RU-19, ADR-003). Role and
 * tenant are checked here, before anything says whether a campaign is sealed.
 */
@ApiTags("collective")
@ApiBearerAuth()
@Roles(UserRole.DIRECTIVA, UserRole.ADMINISTRADOR)
@Controller("collective")
export class CollectiveHistoryController {
  constructor(
    private readonly seals: CollectiveSealUseCase,
    private readonly trends: CollectiveTrendsUseCase,
  ) {}

  @Get("campaigns/:campaignId/close-preview")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Consultar la cobertura disponible antes del cierre" })
  @ApiResponse({ status: 200, schema: {
    type: "object",
    required: ["coverage", "recoverable_cells", "cells_without_figure"],
    properties: {
      recoverable_cells: { type: "integer" },
      cells_without_figure: { type: "integer" },
      coverage: {
        type: "object",
        nullable: true,
        required: ["linked_members", "members_with_contribution", "suppressed_cells"],
        properties: {
          linked_members: { type: "integer" },
          members_with_contribution: { type: "integer" },
          suppressed_cells: { type: "boolean" },
        },
      },
    },
  } })
  @Unauthenticated
  @Forbidden
  @NotFound
  closePreview(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param("campaignId", new ParseUUIDPipe()) campaignId: string,
  ) {
    return this.seals.closePreview(user.tenantId, campaignId);
  }

  @Get("campaigns/:campaignId/seal")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Estado del sellado y revisión previa (cobertura, datos aceptados hasta, conflictos y límites)" })
  @ApiResponse({ status: 200, schema: sealStateSchema })
  @Unauthenticated
  @Forbidden
  @NotFound
  state(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param("campaignId", new ParseUUIDPipe()) campaignId: string,
  ) {
    return this.seals.state(user.tenantId, campaignId);
  }

  @Post("campaigns/:campaignId/seal")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Regularizar resultados históricos recuperables de una campaña cerrada (idempotente)" })
  @ApiResponse({ status: 200, schema: sealResultSchema, description: "created=false si ya estaba sellada" })
  @ApiResponse({ status: 400, description: "Body no válido" })
  @Unauthenticated
  @Forbidden
  @NotFound
  @ApiResponse({
    status: 409,
    description: "CAMPAIGN_NOT_CLOSED, SEAL_REVIEW_STALE o NO_RECOVERABLE_HISTORY: no se escribe nada",
  })
  @ApiResponse({ status: 422, description: "CONFIRMATION_REQUIRED: no se escribe nada" })
  seal(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param("campaignId", new ParseUUIDPipe()) campaignId: string,
    @Body() body: SealCampaignDto,
  ) {
    return this.seals.seal(user.tenantId, { userId: user.sub, role: user.role }, campaignId, {
      confirmed: body.confirmed,
      reviewRef: body.review_ref,
    });
  }

  @Get("trends")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Tendencias descriptivas entre versiones selladas (sin sumas entre campañas)" })
  @ApiResponse({ status: 200, schema: trendsSchema })
  @Unauthenticated
  @Forbidden
  get(@CurrentUser() user: AuthenticatedPrincipal, @Query() query: TrendsQueryDto) {
    return this.trends.execute(user.tenantId, query.projection_type ?? null, user.role);
  }
}
