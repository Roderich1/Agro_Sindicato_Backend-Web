# Vigencia de Necesidades Declaradas, Reinicio por Ronda y Comparación frente a Estimación

Este documento detalla la compatibilidad hacia atrás, el comportamiento esperado de clientes móviles anteriores y el orden seguro de despliegue para las modificaciones de vigencia (`valid_until`), reinicio atómico por cierre de convocatoria (`round_version`), histórico por ronda (`need_rounds` vs `call_requests`) y comparación de consumo acumulado frente a la estimación (`consumption_comparison`).

---

## 1. Compatibilidad de declaraciones previas al cambio

Los registros `SyncV1Contribution` con `projectionType = 'DECLARED_NEED'` anteriores a esta actualización conservan intactas sus fechas originales (`referenceDay`, `serverAcceptedAt`, `createdAt`, `updatedAt`) y reciben en migración:

- `validUntilDay = NULL`
- `expiresAt = NULL`
- `roundVersion = 1`
- `archivedByCallId = NULL`
- Un registro inicial en `DeclaredNeedVersion` (`eventKind = 'PUBLISHED'`, `roundVersion = 1`, `versionNumber = 1`) para las contribuciones activas existentes.

**Regla de evaluación:**

- Mientras `expiresAt` sea `NULL`, la declaración heredada permanece vigente en **Resumen → Necesidades declaradas**, no caduca por reloj y aporta al total vigente en `Collectives / Summary` hasta que:
  1. El agricultor la renueve o edite enviando `valid_until` (lo que registra una nueva versión `RENEWED` / `UPDATED` sin duplicar el conteo en el histórico),
  2. La retire (`CANCEL`), o
  3. Se cierre una convocatoria de compra conjunta que incluya ese producto (o su producto canónico / alias activo), lo que la archiva (`ARCHIVED`) y reinicia a `0` la necesidad vigente para la siguiente ronda.

---

## 2. Comportamiento de APKs anteriores (esquema SQLite `< 23`)

Las versiones de la aplicación móvil compiladas antes de SQLite v23 (`migration_v23.dart`) no conocen `valid_until`, `round_version`, `GET /api/v1/sync/v1/need-rounds` ni el manejo específico de `ROUND_STALE`:

1. **En la ronda inicial (`roundVersion = 1`):**
   - Los envíos a `POST /api/v1/sync/v1/push` sin `valid_until` ni `round_version` son aceptados en la ronda vigente (`expiresAt = NULL`, `roundVersion = 1` por defecto) siempre que no exista conflicto causal previo.
   - El endpoint `GET /api/v1/sync/v1/need-rounds` está separado de `GET /api/v1/sync/v1/references` para no romper validaciones estrictas de esquema en clientes antiguos.
2. **Después del cierre de una convocatoria (`roundVersion >= 2`):**
   - El envío de un valor sin `round_version` recibe un ACK terminal `REJECTED / INVALID_TRANSITION`, conocido por las APK antiguas. La declaración local se conserva. Para publicarla en una ronda reiniciada, el agricultor debe actualizar la APK e indicar su vigencia.
   - Si la APK actual envía una ronda anterior explícita, recibe `CONFLICT / ROUND_STALE`. Su referencia identifica el ACK y el intento pendiente. La contribución vigente y las disputas causales existentes se conservan.
   - La APK actual obtiene la ronda por `GET /api/v1/sync/v1/need-rounds` y el estado propio por `GET /api/v1/sync/v1/operations/{id}`. El agricultor confirma la publicación en la ronda actual. Si hay una declaración vigente para el mismo producto, la app indica que la acción sustituirá ese valor. Si el servidor no confirma la ronda, el intento y los datos locales siguen disponibles para reintentar.
   - Distribuir la APK actualizada antes de los primeros cierres con reinicio en el entorno actualizado. Verificar la respuesta de las APK antiguas y la republicación desde la nueva antes de habilitar el flujo a los agricultores.

## 3. Orden de despliegue recomendado

Seguir estrictamente este orden entre base de datos, Backend, Web y aplicación móvil:

1. **Migración 1 — Enum `ARCHIVED`:**
   - Ejecutar `20261129120000_add_sync_v1_archived_status` (`ALTER TYPE "SyncV1ContributionStatus" ADD VALUE IF NOT EXISTS 'ARCHIVED'`).
   - Debe aplicarse y confirmarse en su propia transacción antes de ejecutar consultas o restricciones que referencien `'ARCHIVED'`.
2. **Migración 2 — Tablas, columnas e inicialización de versiones/rondas:**
   - Ejecutar `20261129120100_needs_validity_and_round_reset` (vía `prisma migrate deploy`).
   - Agrega `validUntilDay`, `expiresAt`, `roundVersion`, `archivedByCallId`, las tablas `DeclaredNeedRound`, `DeclaredNeedVersion` y `DeclaredNeedRoundSnapshot`, sus índices y el backfill de versiones iniciales.
3. **Migración 3 — Visibilidad de las rondas históricas:**
   - Ejecutar `20261129120200_need_round_snapshot_visibility`. Cada cifra guarda las referencias internas de sus contribuciones. Un retiro conserva la instantánea y oculta la cifra servida, incluso si la declaración había vencido antes del sellado.
4. **Backend (`Agro_Sindicato_Backend-Web/Back`):**
   - Desplegar la nueva versión del servidor NestJS (incluye `GET /api/v1/sync/v1/need-rounds`, validación de `valid_until` con reloj del servidor `SYNC_V1_CLOCK`, reinicio atómico en `CallClosingService`, filtrado de vigencia en `CollectiveSummaryUseCase`, histórico separado `need_rounds` / `call_requests` en `CollectiveTrendsUseCase` y `consumption_comparison` en `EstimationReadsUseCase`).
5. **Web (`Agro_Sindicato_Backend-Web/Web`):**
   - Desplegar la nueva compilación de la interfaz Web (ordenamiento numérico descendente por unidad `L`/`KG` en Resumen y Borrador conservando identificadores/posiciones guardadas, vistas de rondas vs solicitudes en Histórico/Campaña y columna de avance/resultado en Estimación).
6. **Aplicación móvil (`AppMovilAgroquimico` — APK v23+):**
   - Publicar el APK con migración SQLite v23 (`valid_until`, `round_version`, tabla `need_round_bindings`, consulta de `need-rounds`, renovación/retiro y diálogo de confirmación ante `ROUND_STALE`).


## 4. Cierre concurrente y total de campaña

El cierre de la convocatoria toma los mismos bloqueos de campaña que el sellado, en el orden sellado → resumen. La publicación de Sync v1 comparte el bloqueo de campaña. Una declaración se decide antes del reinicio o se valida contra la nueva ronda.

En la campaña cerrada y sellada, `need_totals` suma por producto y unidad todas las rondas visibles. Si alguna ronda está restringida, el total también queda restringido. Las cantidades solicitadas al cierre se sirven por separado en `call_requests`.
