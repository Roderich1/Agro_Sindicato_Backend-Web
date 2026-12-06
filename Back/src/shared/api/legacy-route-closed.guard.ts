import { CanActivate, ForbiddenException, Injectable } from '@nestjs/common';

/**
 * F10-SEC-02 (#45/#81): closes a legacy route that contradicts the boundary
 * between the farmer's private operation and the institutional collective
 * view (for example, executing a joint purchase that creates lots, movements
 * and debts, or listing every farmer's lots). The route keeps its HTTP
 * contract during the transition (TRANSITION_PLAN.md). This closure requires
 * a code change to revert.
 */
export const LEGACY_ROUTE_CLOSED = 'LEGACY_ROUTE_CLOSED';

@Injectable()
export class LegacyRouteClosedGuard implements CanActivate {
  canActivate(): boolean {
    throw new ForbiddenException(LEGACY_ROUTE_CLOSED);
  }
}
