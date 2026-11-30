# Organización del código Web

Base de la reorganización `8ffd66b7dc6234088c2c7fcfb2cfe89f8e811e69` de `origin/main`, con la actualización automática del PR #241.

Vite entra por [main.tsx](../../Web/src/main.tsx) y [app](../../Web/src/app/README.md) compone la navegación y los proveedores. [pages](../../Web/src/pages/README.md) agrupa pantallas y pruebas, [components](../../Web/src/components/README.md) el diseño compartido, [services](../../Web/src/services/README.md) los clientes HTTP, [types](../../Web/src/types/README.md) sus contratos y [lib](../../Web/src/lib/README.md) las exportaciones, persistencia y reglas de presentación reutilizadas.

## Buscar por función

| Funcionalidad | Pantalla | Componentes o hooks | Servicio | Tipos | Pruebas |
| --- | --- | --- | --- | --- | --- |
| Resumen colectivo | [`collective-summary.page.tsx`](../../Web/src/pages/collective-summary/collective-summary.page.tsx) | [`collective-summary`](../../Web/src/pages/collective-summary), [`coverage-figure.tsx`](../../Web/src/components/collective/coverage-figure.tsx) | [`collective.service.ts`](../../Web/src/services/collective.service.ts) | [`collective.ts`](../../Web/src/types/collective.ts) | [`collective-summary.page.test.tsx`](../../Web/src/pages/collective-summary/collective-summary.page.test.tsx), [`collective-e4.test.tsx`](../../Web/src/test/collective-e4.test.tsx) |
| Cobertura | [`coverage.page.tsx`](../../Web/src/pages/coverage/coverage.page.tsx) | [`coverage-figure.tsx`](../../Web/src/components/collective/coverage-figure.tsx), [`use-selected-campaign.ts`](../../Web/src/app/campaign/use-selected-campaign.ts) | [`collective.service.ts`](../../Web/src/services/collective.service.ts) | [`collective.ts`](../../Web/src/types/collective.ts) | [`coverage.page.test.tsx`](../../Web/src/pages/coverage/coverage.page.test.tsx) |
| Campañas y detalle | [`campaigns.page.tsx`](../../Web/src/pages/campaigns/campaigns.page.tsx), [`campaign-detail.page.tsx`](../../Web/src/pages/campaigns/campaign-detail.page.tsx) | [`campaign-form-dialog.tsx`](../../Web/src/pages/campaigns/campaign-form-dialog.tsx), [`campaign`](../../Web/src/app/campaign) | [`campaigns.service.ts`](../../Web/src/services/campaigns.service.ts) | [`campaigns.ts`](../../Web/src/types/campaigns.ts) | [`campaigns.page.test.tsx`](../../Web/src/pages/campaigns/campaigns.page.test.tsx), [`campaign-detail.page.test.tsx`](../../Web/src/pages/campaigns/campaign-detail.page.test.tsx) |
| Histórico, tendencias y Excel | [`history.page.tsx`](../../Web/src/pages/history/history.page.tsx), [`collective-trends.page.tsx`](../../Web/src/pages/history/collective-trends.page.tsx) | [`history-scope.ts`](../../Web/src/lib/history-scope.ts), [`trends-xlsx.ts`](../../Web/src/lib/exports/trends-xlsx.ts) | [`collective.service.ts`](../../Web/src/services/collective.service.ts) | [`collective.ts`](../../Web/src/types/collective.ts) | [`history.page.test.tsx`](../../Web/src/pages/history/history.page.test.tsx), [`collective-trends.page.test.tsx`](../../Web/src/pages/history/collective-trends.page.test.tsx), [`collective-xlsx.test.ts`](../../Web/src/lib/exports/collective-xlsx.test.ts) |
| Estimación y copia institucional | [`estimation.page.tsx`](../../Web/src/pages/estimation/estimation.page.tsx), [`estimation-copy.page.tsx`](../../Web/src/pages/estimation/estimation-copy.page.tsx) | [`use-estimation-view.ts`](../../Web/src/pages/estimation/use-estimation-view.ts), [`estimation-copy.ts`](../../Web/src/lib/persistence/estimation-copy.ts) | [`estimation.service.ts`](../../Web/src/services/estimation.service.ts) | [`estimation.ts`](../../Web/src/types/estimation.ts) | [`estimation.page.test.tsx`](../../Web/src/pages/estimation/estimation.page.test.tsx), [`estimation-copy.revocation.test.ts`](../../Web/src/lib/persistence/estimation-copy.revocation.test.ts) |
| Borrador de compra conjunta | [`joint-proposal.page.tsx`](../../Web/src/pages/joint-proposal/joint-proposal.page.tsx) | [`use-joint-proposal.ts`](../../Web/src/pages/joint-proposal/use-joint-proposal.ts), [`use-proposal-actions.ts`](../../Web/src/pages/joint-proposal/use-proposal-actions.ts) | [`collective.service.ts`](../../Web/src/services/collective.service.ts) | [`joint-proposal.types.ts`](../../Web/src/pages/joint-proposal/joint-proposal.types.ts), [`estimation-link.ts`](../../Web/src/types/estimation-link.ts) | [`joint-proposal.page.test.tsx`](../../Web/src/pages/joint-proposal/joint-proposal.page.test.tsx), [`joint-proposal.reference.test.tsx`](../../Web/src/pages/joint-proposal/joint-proposal.reference.test.tsx) |
| Convocatorias, formulario y detalle | [`joint-purchase-calls.page.tsx`](../../Web/src/pages/joint-purchase-calls/joint-purchase-calls.page.tsx), [`joint-purchase-call-detail.page.tsx`](../../Web/src/pages/joint-purchase-calls/detail/joint-purchase-call-detail.page.tsx) | [`joint-purchase-call-form.tsx`](../../Web/src/pages/joint-purchase-calls/joint-purchase-call-form.tsx), [`use-call-detail.ts`](../../Web/src/pages/joint-purchase-calls/detail/use-call-detail.ts) | [`joint-purchase-calls.service.ts`](../../Web/src/services/joint-purchase-calls.service.ts) | [`joint-purchase-calls.ts`](../../Web/src/types/joint-purchase-calls.ts) | [`joint-purchase-calls.page.test.tsx`](../../Web/src/pages/joint-purchase-calls/joint-purchase-calls.page.test.tsx), [`joint-purchase-call-detail.e4.test.tsx`](../../Web/src/pages/joint-purchase-calls/detail/joint-purchase-call-detail.e4.test.tsx), [`joint-purchase-call-xlsx.test.ts`](../../Web/src/lib/exports/joint-purchase-call-xlsx.test.ts) |
| Productos y catálogo | [`catalog.page.tsx`](../../Web/src/pages/products/catalog.page.tsx), [`products.page.tsx`](../../Web/src/pages/products/products.page.tsx) | [`product-form.tsx`](../../Web/src/pages/products/product-form.tsx), [`product-text.ts`](../../Web/src/lib/product-text.ts) | [`inventory.service.ts`](../../Web/src/services/inventory.service.ts) | [`inventory.ts`](../../Web/src/types/inventory.ts) | [`catalog.page.test.tsx`](../../Web/src/pages/products/catalog.page.test.tsx), [`products.page.test.tsx`](../../Web/src/pages/products/products.page.test.tsx) |
| Identificación de productos | [`product-identification.page.tsx`](../../Web/src/pages/product-identification/product-identification.page.tsx) | [`identification-request-panel.tsx`](../../Web/src/pages/product-identification/identification-request-panel.tsx), [`identification-pending-provider.tsx`](../../Web/src/pages/product-identification/identification-pending-provider.tsx) | [`identification.service.ts`](../../Web/src/services/identification.service.ts) | [`identification.ts`](../../Web/src/types/identification.ts) | [`product-identification.page.test.tsx`](../../Web/src/pages/product-identification/product-identification.page.test.tsx), [`identification-pending.test.tsx`](../../Web/src/pages/product-identification/identification-pending.test.tsx) |
| Equivalencias y reconciliación | [`product-reconciliation.page.tsx`](../../Web/src/pages/product-reconciliation/product-reconciliation.page.tsx) | [`product-form.tsx`](../../Web/src/pages/products/product-form.tsx), [`product-unit.ts`](../../Web/src/lib/product-unit.ts) | [`inventory.service.ts`](../../Web/src/services/inventory.service.ts) | [`inventory.ts`](../../Web/src/types/inventory.ts) | [`product-reconciliation.page.test.tsx`](../../Web/src/pages/product-reconciliation/product-reconciliation.page.test.tsx) |
| Usuarios | [`users.page.tsx`](../../Web/src/pages/users/users.page.tsx) | [`user-dialogs.tsx`](../../Web/src/pages/users/user-dialogs.tsx), [`user-row.tsx`](../../Web/src/pages/users/user-row.tsx) | [`users.service.ts`](../../Web/src/services/users.service.ts) | [`users.ts`](../../Web/src/types/users.ts) | [`users.page.test.tsx`](../../Web/src/pages/users/users.page.test.tsx) |
| Bitácora | [`audit-logs.page.tsx`](../../Web/src/pages/audit/audit-logs.page.tsx) | [`audit-text.ts`](../../Web/src/pages/audit/audit-text.ts) | [`audit-logs.service.ts`](../../Web/src/services/audit-logs.service.ts) | [`audit-logs.ts`](../../Web/src/types/audit-logs.ts) | [`audit-logs.page.test.tsx`](../../Web/src/pages/audit/audit-logs.page.test.tsx) |
| Acceso y renovación | [`login.page.tsx`](../../Web/src/pages/auth/login.page.tsx), [`web-not-for-farmers.page.tsx`](../../Web/src/pages/auth/web-not-for-farmers.page.tsx) | [`auth.context.tsx`](../../Web/src/app/auth/auth.context.tsx), [`routing`](../../Web/src/app/routing) | [`axios.ts`](../../Web/src/services/http/axios.ts) | [`auth-context.ts`](../../Web/src/app/auth/auth-context.ts), [`users.ts`](../../Web/src/types/users.ts) | [`auth.context.test.tsx`](../../Web/src/app/auth/auth.context.test.tsx), [`web-access-by-role.test.tsx`](../../Web/src/app/routing/web-access-by-role.test.tsx), [`axios.refresh.test.ts`](../../Web/src/services/http/axios.refresh.test.ts) |

## Decisiones de ubicación

- Los componentes de [ui](../../Web/src/components/ui/README.md) conservan su entrada existente. [collective](../../Web/src/components/collective) reúne figuras y controles compartidos por varias pantallas institucionales.
- [collective.service.ts](../../Web/src/services/collective.service.ts) conserva sus métodos para Resumen, Histórico y Borrador. [exports.ts](../../Web/src/lib/exports/exports.ts) conserva la entrada compartida a los exportadores. [product-text.ts](../../Web/src/lib/product-text.ts) incluye normalización usada fuera de Catálogo y permanece accesible desde varias áreas.
- El proveedor de pendientes se monta en App y también sirve a su bandeja. Su contexto, hook y proveedor quedan juntos en [product-identification](../../Web/src/pages/product-identification). La separación entre archivos de componentes y de contexto se mantiene para React Fast Refresh.
- Los prototipos y sus fixtures siguen en [dev](../../Web/src/dev). Las pruebas que cruzan varias áreas están en [test](../../Web/src/test). La documentación de evidencia conserva los nombres históricos de sus archivos.

## Mapa de rutas anteriores y nuevas

La tabla enumera todos los archivos movidos. Las demás rutas conservan su ubicación.

### Composición

| Ruta anterior | Ruta nueva |
| --- | --- |
| `Web/src/App.tsx` | [`Web/src/app/App.tsx`](../../Web/src/app/App.tsx) |
| `Web/src/app-routes.test.ts` | [`Web/src/app/app-routes.test.ts`](../../Web/src/app/app-routes.test.ts) |
| `Web/src/components/__tests__/routes-roles.test.tsx` | [`Web/src/app/routing/routes-roles.test.tsx`](../../Web/src/app/routing/routes-roles.test.tsx) |
| `Web/src/components/__tests__/web-access-by-role.test.tsx` | [`Web/src/app/routing/web-access-by-role.test.tsx`](../../Web/src/app/routing/web-access-by-role.test.tsx) |
| `Web/src/components/admin-route.tsx` | [`Web/src/app/routing/admin-route.tsx`](../../Web/src/app/routing/admin-route.tsx) |
| `Web/src/components/app-shell.test.tsx` | [`Web/src/app/shell/app-shell.test.tsx`](../../Web/src/app/shell/app-shell.test.tsx) |
| `Web/src/components/app-shell.tsx` | [`Web/src/app/shell/app-shell.tsx`](../../Web/src/app/shell/app-shell.tsx) |
| `Web/src/components/app-shell/app-shell.helpers.ts` | [`Web/src/app/shell/app-shell.helpers.ts`](../../Web/src/app/shell/app-shell.helpers.ts) |
| `Web/src/components/app-shell/mobile-nav.tsx` | [`Web/src/app/shell/mobile-nav.tsx`](../../Web/src/app/shell/mobile-nav.tsx) |
| `Web/src/components/app-shell/shell-primitives.tsx` | [`Web/src/app/shell/shell-primitives.tsx`](../../Web/src/app/shell/shell-primitives.tsx) |
| `Web/src/components/app-shell/sidebar.tsx` | [`Web/src/app/shell/sidebar.tsx`](../../Web/src/app/shell/sidebar.tsx) |
| `Web/src/components/collective-route.test.tsx` | [`Web/src/app/routing/collective-route.test.tsx`](../../Web/src/app/routing/collective-route.test.tsx) |
| `Web/src/components/collective-route.tsx` | [`Web/src/app/routing/collective-route.tsx`](../../Web/src/app/routing/collective-route.tsx) |
| `Web/src/components/legacy-directiva-redirect.tsx` | [`Web/src/app/routing/legacy-directiva-redirect.tsx`](../../Web/src/app/routing/legacy-directiva-redirect.tsx) |
| `Web/src/components/private-route.tsx` | [`Web/src/app/routing/private-route.tsx`](../../Web/src/app/routing/private-route.tsx) |
| `Web/src/components/redirect-with-query.test.tsx` | [`Web/src/app/routing/redirect-with-query.test.tsx`](../../Web/src/app/routing/redirect-with-query.test.tsx) |
| `Web/src/components/redirect-with-query.tsx` | [`Web/src/app/routing/redirect-with-query.tsx`](../../Web/src/app/routing/redirect-with-query.tsx) |
| `Web/src/contexts/auth-context.ts` | [`Web/src/app/auth/auth-context.ts`](../../Web/src/app/auth/auth-context.ts) |
| `Web/src/contexts/auth.context.test.tsx` | [`Web/src/app/auth/auth.context.test.tsx`](../../Web/src/app/auth/auth.context.test.tsx) |
| `Web/src/contexts/auth.context.tsx` | [`Web/src/app/auth/auth.context.tsx`](../../Web/src/app/auth/auth.context.tsx) |
| `Web/src/contexts/auth.role-change.test.tsx` | [`Web/src/app/auth/auth.role-change.test.tsx`](../../Web/src/app/auth/auth.role-change.test.tsx) |
| `Web/src/contexts/campaign-context.ts` | [`Web/src/app/campaign/campaign-context.ts`](../../Web/src/app/campaign/campaign-context.ts) |
| `Web/src/contexts/campaign.context.test.tsx` | [`Web/src/app/campaign/campaign.context.test.tsx`](../../Web/src/app/campaign/campaign.context.test.tsx) |
| `Web/src/contexts/campaign.context.tsx` | [`Web/src/app/campaign/campaign.context.tsx`](../../Web/src/app/campaign/campaign.context.tsx) |
| `Web/src/hooks/use-auth.ts` | [`Web/src/app/auth/use-auth.ts`](../../Web/src/app/auth/use-auth.ts) |
| `Web/src/hooks/use-campaign.ts` | [`Web/src/app/campaign/use-campaign.ts`](../../Web/src/app/campaign/use-campaign.ts) |
| `Web/src/hooks/use-selected-campaign.ts` | [`Web/src/app/campaign/use-selected-campaign.ts`](../../Web/src/app/campaign/use-selected-campaign.ts) |
| `Web/src/lib/navigation.ts` | [`Web/src/app/navigation.ts`](../../Web/src/app/navigation.ts) |

### Pantallas y sus pruebas

| Ruta anterior | Ruta nueva |
| --- | --- |
| `Web/src/components/b/call-hero.tsx` | [`Web/src/pages/joint-purchase-calls/detail/call-hero.tsx`](../../Web/src/pages/joint-purchase-calls/detail/call-hero.tsx) |
| `Web/src/components/b/call-ui.test.tsx` | [`Web/src/pages/joint-purchase-calls/detail/call-ui.test.tsx`](../../Web/src/pages/joint-purchase-calls/detail/call-ui.test.tsx) |
| `Web/src/components/b/call-ui.tsx` | [`Web/src/pages/joint-purchase-calls/detail/call-ui.tsx`](../../Web/src/pages/joint-purchase-calls/detail/call-ui.tsx) |
| `Web/src/components/b/substitution-permissions.tsx` | [`Web/src/pages/joint-purchase-calls/detail/substitution-permissions.tsx`](../../Web/src/pages/joint-purchase-calls/detail/substitution-permissions.tsx) |
| `Web/src/components/c/audit-text.ts` | [`Web/src/pages/audit/audit-text.ts`](../../Web/src/pages/audit/audit-text.ts) |
| `Web/src/components/c/participation-card.tsx` | [`Web/src/pages/campaigns/participation-card.tsx`](../../Web/src/pages/campaigns/participation-card.tsx) |
| `Web/src/components/coverage-card.tsx` | [`Web/src/pages/coverage/coverage-card.tsx`](../../Web/src/pages/coverage/coverage-card.tsx) |
| `Web/src/components/estimation-copy-view.tsx` | [`Web/src/pages/estimation/estimation-copy-view.tsx`](../../Web/src/pages/estimation/estimation-copy-view.tsx) |
| `Web/src/components/estimation-figure.tsx` | [`Web/src/pages/estimation/estimation-figure.tsx`](../../Web/src/pages/estimation/estimation-figure.tsx) |
| `Web/src/components/needs-bars.test.tsx` | [`Web/src/pages/collective-summary/needs-bars.test.tsx`](../../Web/src/pages/collective-summary/needs-bars.test.tsx) |
| `Web/src/components/needs-bars.tsx` | [`Web/src/pages/collective-summary/needs-bars.tsx`](../../Web/src/pages/collective-summary/needs-bars.tsx) |
| `Web/src/components/product-form.tsx` | [`Web/src/pages/products/product-form.tsx`](../../Web/src/pages/products/product-form.tsx) |
| `Web/src/contexts/identification-pending-provider.tsx` | [`Web/src/pages/product-identification/identification-pending-provider.tsx`](../../Web/src/pages/product-identification/identification-pending-provider.tsx) |
| `Web/src/contexts/identification-pending.test.tsx` | [`Web/src/pages/product-identification/identification-pending.test.tsx`](../../Web/src/pages/product-identification/identification-pending.test.tsx) |
| `Web/src/contexts/identification-pending.ts` | [`Web/src/pages/product-identification/identification-pending.ts`](../../Web/src/pages/product-identification/identification-pending.ts) |
| `Web/src/lib/estimation-link-text.ts` | [`Web/src/pages/joint-proposal/estimation-link-text.ts`](../../Web/src/pages/joint-proposal/estimation-link-text.ts) |
| `Web/src/lib/identification-text.ts` | [`Web/src/pages/product-identification/identification-text.ts`](../../Web/src/pages/product-identification/identification-text.ts) |
| `Web/src/lib/joint-purchase-call-text.ts` | [`Web/src/pages/joint-purchase-calls/joint-purchase-call-text.ts`](../../Web/src/pages/joint-purchase-calls/joint-purchase-call-text.ts) |
| `Web/src/pages/audit-logs.page.test.tsx` | [`Web/src/pages/audit/audit-logs.page.test.tsx`](../../Web/src/pages/audit/audit-logs.page.test.tsx) |
| `Web/src/pages/audit-logs.page.tsx` | [`Web/src/pages/audit/audit-logs.page.tsx`](../../Web/src/pages/audit/audit-logs.page.tsx) |
| `Web/src/pages/campaign-dates.test.ts` | [`Web/src/pages/campaigns/campaign-dates.test.ts`](../../Web/src/pages/campaigns/campaign-dates.test.ts) |
| `Web/src/pages/campaign-dates.ts` | [`Web/src/pages/campaigns/campaign-dates.ts`](../../Web/src/pages/campaigns/campaign-dates.ts) |
| `Web/src/pages/campaign-detail.page.test.tsx` | [`Web/src/pages/campaigns/campaign-detail.page.test.tsx`](../../Web/src/pages/campaigns/campaign-detail.page.test.tsx) |
| `Web/src/pages/campaign-detail.page.tsx` | [`Web/src/pages/campaigns/campaign-detail.page.tsx`](../../Web/src/pages/campaigns/campaign-detail.page.tsx) |
| `Web/src/pages/campaigns.page.test.tsx` | [`Web/src/pages/campaigns/campaigns.page.test.tsx`](../../Web/src/pages/campaigns/campaigns.page.test.tsx) |
| `Web/src/pages/campaigns.page.tsx` | [`Web/src/pages/campaigns/campaigns.page.tsx`](../../Web/src/pages/campaigns/campaigns.page.tsx) |
| `Web/src/pages/catalog.page.test.tsx` | [`Web/src/pages/products/catalog.page.test.tsx`](../../Web/src/pages/products/catalog.page.test.tsx) |
| `Web/src/pages/catalog.page.tsx` | [`Web/src/pages/products/catalog.page.tsx`](../../Web/src/pages/products/catalog.page.tsx) |
| `Web/src/pages/collective-summary.fixtures.test.tsx` | [`Web/src/pages/collective-summary/collective-summary.fixtures.test.tsx`](../../Web/src/pages/collective-summary/collective-summary.fixtures.test.tsx) |
| `Web/src/pages/collective-summary.page.test.tsx` | [`Web/src/pages/collective-summary/collective-summary.page.test.tsx`](../../Web/src/pages/collective-summary/collective-summary.page.test.tsx) |
| `Web/src/pages/collective-summary.page.tsx` | [`Web/src/pages/collective-summary/collective-summary.page.tsx`](../../Web/src/pages/collective-summary/collective-summary.page.tsx) |
| `Web/src/pages/collective-summary.v2.test.tsx` | [`Web/src/pages/collective-summary/collective-summary.v2.test.tsx`](../../Web/src/pages/collective-summary/collective-summary.v2.test.tsx) |
| `Web/src/pages/collective-trends.page.test.tsx` | [`Web/src/pages/history/collective-trends.page.test.tsx`](../../Web/src/pages/history/collective-trends.page.test.tsx) |
| `Web/src/pages/collective-trends.page.tsx` | [`Web/src/pages/history/collective-trends.page.tsx`](../../Web/src/pages/history/collective-trends.page.tsx) |
| `Web/src/pages/collective-trends.v2.test.tsx` | [`Web/src/pages/history/collective-trends.v2.test.tsx`](../../Web/src/pages/history/collective-trends.v2.test.tsx) |
| `Web/src/pages/coverage.page.test.tsx` | [`Web/src/pages/coverage/coverage.page.test.tsx`](../../Web/src/pages/coverage/coverage.page.test.tsx) |
| `Web/src/pages/coverage.page.tsx` | [`Web/src/pages/coverage/coverage.page.tsx`](../../Web/src/pages/coverage/coverage.page.tsx) |
| `Web/src/pages/estimation-copy.page.test.tsx` | [`Web/src/pages/estimation/estimation-copy.page.test.tsx`](../../Web/src/pages/estimation/estimation-copy.page.test.tsx) |
| `Web/src/pages/estimation-copy.page.tsx` | [`Web/src/pages/estimation/estimation-copy.page.tsx`](../../Web/src/pages/estimation/estimation-copy.page.tsx) |
| `Web/src/pages/estimation-copy.v2.test.tsx` | [`Web/src/pages/estimation/estimation-copy.v2.test.tsx`](../../Web/src/pages/estimation/estimation-copy.v2.test.tsx) |
| `Web/src/pages/estimation.page.test.tsx` | [`Web/src/pages/estimation/estimation.page.test.tsx`](../../Web/src/pages/estimation/estimation.page.test.tsx) |
| `Web/src/pages/estimation.page.tsx` | [`Web/src/pages/estimation/estimation.page.tsx`](../../Web/src/pages/estimation/estimation.page.tsx) |
| `Web/src/pages/history.page.test.tsx` | [`Web/src/pages/history/history.page.test.tsx`](../../Web/src/pages/history/history.page.test.tsx) |
| `Web/src/pages/history.page.tsx` | [`Web/src/pages/history/history.page.tsx`](../../Web/src/pages/history/history.page.tsx) |
| `Web/src/pages/joint-proposal.estimation-link.test.tsx` | [`Web/src/pages/joint-proposal/joint-proposal.estimation-link.test.tsx`](../../Web/src/pages/joint-proposal/joint-proposal.estimation-link.test.tsx) |
| `Web/src/pages/joint-proposal.page.test.tsx` | [`Web/src/pages/joint-proposal/joint-proposal.page.test.tsx`](../../Web/src/pages/joint-proposal/joint-proposal.page.test.tsx) |
| `Web/src/pages/joint-proposal.page.tsx` | [`Web/src/pages/joint-proposal/joint-proposal.page.tsx`](../../Web/src/pages/joint-proposal/joint-proposal.page.tsx) |
| `Web/src/pages/joint-proposal.rediseno.test.tsx` | [`Web/src/pages/joint-proposal/joint-proposal.rediseno.test.tsx`](../../Web/src/pages/joint-proposal/joint-proposal.rediseno.test.tsx) |
| `Web/src/pages/joint-proposal.reference.test.tsx` | [`Web/src/pages/joint-proposal/joint-proposal.reference.test.tsx`](../../Web/src/pages/joint-proposal/joint-proposal.reference.test.tsx) |
| `Web/src/pages/joint-proposal.v2.test.tsx` | [`Web/src/pages/joint-proposal/joint-proposal.v2.test.tsx`](../../Web/src/pages/joint-proposal/joint-proposal.v2.test.tsx) |
| `Web/src/pages/joint-purchase-call-detail.e4.test.tsx` | [`Web/src/pages/joint-purchase-calls/detail/joint-purchase-call-detail.e4.test.tsx`](../../Web/src/pages/joint-purchase-calls/detail/joint-purchase-call-detail.e4.test.tsx) |
| `Web/src/pages/joint-purchase-call-detail.page.test.tsx` | [`Web/src/pages/joint-purchase-calls/detail/joint-purchase-call-detail.page.test.tsx`](../../Web/src/pages/joint-purchase-calls/detail/joint-purchase-call-detail.page.test.tsx) |
| `Web/src/pages/joint-purchase-call-detail.page.tsx` | [`Web/src/pages/joint-purchase-calls/detail/joint-purchase-call-detail.page.tsx`](../../Web/src/pages/joint-purchase-calls/detail/joint-purchase-call-detail.page.tsx) |
| `Web/src/pages/joint-purchase-call-detail.rediseno.test.tsx` | [`Web/src/pages/joint-purchase-calls/detail/joint-purchase-call-detail.rediseno.test.tsx`](../../Web/src/pages/joint-purchase-calls/detail/joint-purchase-call-detail.rediseno.test.tsx) |
| `Web/src/pages/joint-purchase-call-detail/call-action-dialogs.tsx` | [`Web/src/pages/joint-purchase-calls/detail/call-action-dialogs.tsx`](../../Web/src/pages/joint-purchase-calls/detail/call-action-dialogs.tsx) |
| `Web/src/pages/joint-purchase-call-detail/call-detail.helpers.ts` | [`Web/src/pages/joint-purchase-calls/detail/call-detail.helpers.ts`](../../Web/src/pages/joint-purchase-calls/detail/call-detail.helpers.ts) |
| `Web/src/pages/joint-purchase-call-detail/call-participants-closing.tsx` | [`Web/src/pages/joint-purchase-calls/detail/call-participants-closing.tsx`](../../Web/src/pages/joint-purchase-calls/detail/call-participants-closing.tsx) |
| `Web/src/pages/joint-purchase-call-detail/call-products-and-footnote.tsx` | [`Web/src/pages/joint-purchase-calls/detail/call-products-and-footnote.tsx`](../../Web/src/pages/joint-purchase-calls/detail/call-products-and-footnote.tsx) |
| `Web/src/pages/joint-purchase-call-detail/use-call-detail.ts` | [`Web/src/pages/joint-purchase-calls/detail/use-call-detail.ts`](../../Web/src/pages/joint-purchase-calls/detail/use-call-detail.ts) |
| `Web/src/pages/joint-purchase-call-form.tsx` | [`Web/src/pages/joint-purchase-calls/joint-purchase-call-form.tsx`](../../Web/src/pages/joint-purchase-calls/joint-purchase-call-form.tsx) |
| `Web/src/pages/joint-purchase-calls.page.test.tsx` | [`Web/src/pages/joint-purchase-calls/joint-purchase-calls.page.test.tsx`](../../Web/src/pages/joint-purchase-calls/joint-purchase-calls.page.test.tsx) |
| `Web/src/pages/joint-purchase-calls.page.tsx` | [`Web/src/pages/joint-purchase-calls/joint-purchase-calls.page.tsx`](../../Web/src/pages/joint-purchase-calls/joint-purchase-calls.page.tsx) |
| `Web/src/pages/joint-purchase-calls.rediseno.test.tsx` | [`Web/src/pages/joint-purchase-calls/joint-purchase-calls.rediseno.test.tsx`](../../Web/src/pages/joint-purchase-calls/joint-purchase-calls.rediseno.test.tsx) |
| `Web/src/pages/login.page.tsx` | [`Web/src/pages/auth/login.page.tsx`](../../Web/src/pages/auth/login.page.tsx) |
| `Web/src/pages/product-identification.page.test.tsx` | [`Web/src/pages/product-identification/product-identification.page.test.tsx`](../../Web/src/pages/product-identification/product-identification.page.test.tsx) |
| `Web/src/pages/product-identification.page.tsx` | [`Web/src/pages/product-identification/product-identification.page.tsx`](../../Web/src/pages/product-identification/product-identification.page.tsx) |
| `Web/src/pages/product-reconciliation.page.test.tsx` | [`Web/src/pages/product-reconciliation/product-reconciliation.page.test.tsx`](../../Web/src/pages/product-reconciliation/product-reconciliation.page.test.tsx) |
| `Web/src/pages/product-reconciliation.page.tsx` | [`Web/src/pages/product-reconciliation/product-reconciliation.page.tsx`](../../Web/src/pages/product-reconciliation/product-reconciliation.page.tsx) |
| `Web/src/pages/products.page.test.tsx` | [`Web/src/pages/products/products.page.test.tsx`](../../Web/src/pages/products/products.page.test.tsx) |
| `Web/src/pages/products.page.tsx` | [`Web/src/pages/products/products.page.tsx`](../../Web/src/pages/products/products.page.tsx) |
| `Web/src/pages/substitution-permissions-section.test.tsx` | [`Web/src/pages/joint-purchase-calls/substitution-permissions-section.test.tsx`](../../Web/src/pages/joint-purchase-calls/substitution-permissions-section.test.tsx) |
| `Web/src/pages/substitution-permissions-section.tsx` | [`Web/src/pages/joint-purchase-calls/substitution-permissions-section.tsx`](../../Web/src/pages/joint-purchase-calls/substitution-permissions-section.tsx) |
| `Web/src/pages/users.page.test.tsx` | [`Web/src/pages/users/users.page.test.tsx`](../../Web/src/pages/users/users.page.test.tsx) |
| `Web/src/pages/users.page.tsx` | [`Web/src/pages/users/users.page.tsx`](../../Web/src/pages/users/users.page.tsx) |
| `Web/src/pages/web-not-for-farmers.page.tsx` | [`Web/src/pages/auth/web-not-for-farmers.page.tsx`](../../Web/src/pages/auth/web-not-for-farmers.page.tsx) |

### Componentes compartidos

| Ruta anterior | Ruta nueva |
| --- | --- |
| `Web/src/components/a/coverage-figure.tsx` | [`Web/src/components/collective/coverage-figure.tsx`](../../Web/src/components/collective/coverage-figure.tsx) |
| `Web/src/components/c/bits.tsx` | [`Web/src/components/collective/record-details.tsx`](../../Web/src/components/collective/record-details.tsx) |
| `Web/src/components/collective-ui.test.tsx` | [`Web/src/components/collective/collective-ui.test.tsx`](../../Web/src/components/collective/collective-ui.test.tsx) |
| `Web/src/components/collective-ui.tsx` | [`Web/src/components/collective/collective-ui.tsx`](../../Web/src/components/collective/collective-ui.tsx) |
| `Web/src/components/export-buttons.tsx` | [`Web/src/components/collective/export-buttons.tsx`](../../Web/src/components/collective/export-buttons.tsx) |
| `Web/src/components/seal-panel.test.tsx` | [`Web/src/components/collective/seal-panel.test.tsx`](../../Web/src/components/collective/seal-panel.test.tsx) |
| `Web/src/components/seal-panel.tsx` | [`Web/src/components/collective/seal-panel.tsx`](../../Web/src/components/collective/seal-panel.tsx) |

### Servicios

| Ruta anterior | Ruta nueva |
| --- | --- |
| `Web/src/lib/axios.refresh.test.ts` | [`Web/src/services/http/axios.refresh.test.ts`](../../Web/src/services/http/axios.refresh.test.ts) |
| `Web/src/lib/axios.ts` | [`Web/src/services/http/axios.ts`](../../Web/src/services/http/axios.ts) |

### Lógica compartida

| Ruta anterior | Ruta nueva |
| --- | --- |
| `Web/src/components/c/unit.ts` | [`Web/src/lib/product-unit.ts`](../../Web/src/lib/product-unit.ts) |
| `Web/src/lib/collective-summary-xlsx.ts` | [`Web/src/lib/exports/collective-summary-xlsx.ts`](../../Web/src/lib/exports/collective-summary-xlsx.ts) |
| `Web/src/lib/collective-xlsx.test.ts` | [`Web/src/lib/exports/collective-xlsx.test.ts`](../../Web/src/lib/exports/collective-xlsx.test.ts) |
| `Web/src/lib/estimation-copy.revocation.test.ts` | [`Web/src/lib/persistence/estimation-copy.revocation.test.ts`](../../Web/src/lib/persistence/estimation-copy.revocation.test.ts) |
| `Web/src/lib/estimation-copy.test.ts` | [`Web/src/lib/persistence/estimation-copy.test.ts`](../../Web/src/lib/persistence/estimation-copy.test.ts) |
| `Web/src/lib/estimation-copy.ts` | [`Web/src/lib/persistence/estimation-copy.ts`](../../Web/src/lib/persistence/estimation-copy.ts) |
| `Web/src/lib/estimation-xlsx.ts` | [`Web/src/lib/exports/estimation-xlsx.ts`](../../Web/src/lib/exports/estimation-xlsx.ts) |
| `Web/src/lib/exports.test.ts` | [`Web/src/lib/exports/exports.test.ts`](../../Web/src/lib/exports/exports.test.ts) |
| `Web/src/lib/exports.ts` | [`Web/src/lib/exports/exports.ts`](../../Web/src/lib/exports/exports.ts) |
| `Web/src/lib/joint-purchase-call-xlsx.test.ts` | [`Web/src/lib/exports/joint-purchase-call-xlsx.test.ts`](../../Web/src/lib/exports/joint-purchase-call-xlsx.test.ts) |
| `Web/src/lib/joint-purchase-call-xlsx.ts` | [`Web/src/lib/exports/joint-purchase-call-xlsx.ts`](../../Web/src/lib/exports/joint-purchase-call-xlsx.ts) |
| `Web/src/lib/joint-purchase-excel-export.test.ts` | [`Web/src/lib/exports/joint-purchase-excel-export.test.ts`](../../Web/src/lib/exports/joint-purchase-excel-export.test.ts) |
| `Web/src/lib/joint-purchase-excel-export.ts` | [`Web/src/lib/exports/joint-purchase-excel-export.ts`](../../Web/src/lib/exports/joint-purchase-excel-export.ts) |
| `Web/src/lib/joint-purchase-xlsx.test.ts` | [`Web/src/lib/exports/joint-purchase-xlsx.test.ts`](../../Web/src/lib/exports/joint-purchase-xlsx.test.ts) |
| `Web/src/lib/joint-purchase-xlsx.ts` | [`Web/src/lib/exports/joint-purchase-xlsx.ts`](../../Web/src/lib/exports/joint-purchase-xlsx.ts) |
| `Web/src/lib/trends-xlsx.ts` | [`Web/src/lib/exports/trends-xlsx.ts`](../../Web/src/lib/exports/trends-xlsx.ts) |
| `Web/src/lib/xlsx-common.ts` | [`Web/src/lib/exports/xlsx-common.ts`](../../Web/src/lib/exports/xlsx-common.ts) |
| `Web/src/lib/xlsx-writer.ts` | [`Web/src/lib/exports/xlsx-writer.ts`](../../Web/src/lib/exports/xlsx-writer.ts) |

### Pruebas transversales

| Ruta anterior | Ruta nueva |
| --- | --- |
| `Web/src/lib/needs-sorting-history-estimation.test.tsx` | [`Web/src/test/needs-sorting-history-estimation.test.tsx`](../../Web/src/test/needs-sorting-history-estimation.test.tsx) |
| `Web/src/pages/collective-e4.test.tsx` | [`Web/src/test/collective-e4.test.tsx`](../../Web/src/test/collective-e4.test.tsx) |
