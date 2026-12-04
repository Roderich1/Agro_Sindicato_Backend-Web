import { Controller, Get, Header, NotFoundException, Param, ParseUUIDPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@prisma/client";
import { CurrentUser } from "../../iam/api/rest/decorators/current-user.decorator";
import { Roles } from "../../iam/api/rest/decorators/roles.decorator";
import type { AuthenticatedPrincipal } from "../../iam/application/types/authenticated-principal.type";
import { syntheticComparison } from "./comparison";
import { ExperimentalEstimationUseCase } from "./experimental-estimation.use-case";

@ApiTags("estimation-experimental")
@ApiBearerAuth()
@Roles(UserRole.ADMINISTRADOR, UserRole.DIRECTIVA)
@Controller("estimation-experimental")
export class ExperimentalEstimationController {
  constructor(private readonly config: ConfigService, private readonly experiment: ExperimentalEstimationUseCase) {}

  @Get("synthetic")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Evaluación sintética experimental de Random Forest, SES y naïve por origen rodante" })
  @ApiResponse({ status: 200, description: "Configuración, resultados por corte, disponibilidad, MAE y WAPE por serie sintética." })
  @ApiResponse({ status: 401, description: "Sesión requerida." })
  @ApiResponse({ status: 403, description: "Acceso institucional requerido." })
  @ApiResponse({ status: 404, description: "Experimento deshabilitado." })
  synthetic() {
    this.ensureEnabled();
    return syntheticComparison();
  }

  @Get("campaigns/:campaignId")
  @Header("Cache-Control", "private, no-store")
  @ApiOperation({ summary: "Inventario experimental de las fuentes del sindicato para una campaña" })
  @ApiResponse({ status: 200, description: "Fuentes colectivas autorizadas, elegibilidad y comparación prospectiva si corresponde." })
  @ApiResponse({ status: 400, description: "El identificador de campaña debe ser un UUID válido." })
  @ApiResponse({ status: 401, description: "Sesión requerida." })
  @ApiResponse({ status: 403, description: "Acceso institucional requerido." })
  @ApiResponse({ status: 404, description: "Experimento deshabilitado o campaña inexistente para la sesión." })
  @ApiResponse({ status: 409, description: "Campaña sin clasificación, divulgación pendiente o alcance experimental excedido." })
  inventory(@CurrentUser() user: AuthenticatedPrincipal, @Param("campaignId", ParseUUIDPipe) campaignId: string) {
    this.ensureEnabled();
    return this.experiment.inventory(user.tenantId, campaignId);
  }

  private ensureEnabled() {
    const localMode = ["development", "test"].includes(this.config.get("NODE_ENV") ?? "");
    if (!localMode || this.config.get("ESTIMATION_EXPERIMENT") !== "enabled" || process.env.RAILWAY_ENVIRONMENT_ID) {
      throw new NotFoundException("EXPERIMENT_DISABLED");
    }
  }
}
