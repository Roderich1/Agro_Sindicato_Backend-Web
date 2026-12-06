# Random Forest experimental · evaluación y uso

## Qué quedó implementado

El Backend ejecuta Random Forest al consultar la sección experimental. La Web solo presenta los resultados. En el Histórico, pulsa **Abrir estimación experimental** y elige **Consultar campaña** o **Ejecutar evaluación sintética**. Administración y Directiva usan su inicio de sesión habitual. La API deriva el sindicato de la sesión, exige divulgación vigente para el inventario y devuelve `Cache-Control: private, no-store`. SES sigue siendo el método de la estimación operativa.

| Capa | Recorrido |
|---|---|
| Fuentes | `ConsumptionSeriesUseCase` toma la clasificación vigente, el producto canónico y la unidad. Lee el último sello de cada campaña cerrada. Devuelve cantidad solo para divulgaciones vigentes. Los retiros u ocultamientos quedan sin cifra y el cero verificado se conserva. |
| Elegibilidad | `assessSpan` toma el tramo continuo anterior al objetivo y exige cobertura identificada. Un cambio de asociación que invalida el sello o una unidad incompatible impide comparar. |
| Método operativo | `estimateSesNaive` inicializa el nivel con el primer consumo, busca α entre 0 y 1 en pasos de 0,05 con la suma de cuadrados de errores a un paso desde la tercera observación y desempata con el α mayor. Naïve conserva el último consumo. |
| Vigencia operativa | El worker escribe ejecuciones inmutables con referencias, resultados, versiones y parámetros. La lectura vuelve a examinar versiones, visibilidad y cobertura para resolver vigencia. Se mantiene el contrato vigente. |
| Candidato | `experimental/` reutiliza el lector en transacción de solo lectura. El rasgo temporal es el par de rezagos. Se entrega versión, configuración, cobertura y referencias de sello y divulgación. Cada consulta aplica la visibilidad actual y genera una respuesta independiente. |
| Integración | `GET /api/v1/estimation-experimental/synthetic` y `GET /api/v1/estimation-experimental/campaigns/{campaignId}`. Especificación generada en `docs/api/openapi-f02.json`. Se mantiene el contrato operativo F12 separado. |

La ejecución experimental vive exclusivamente en el entorno de desarrollo aislado. Backend exige `ESTIMATION_EXPERIMENT=enabled` y bloquea la ejecución en Railway. La sección Web requiere el modo desarrollo y `VITE_ESTIMATION_EXPERIMENT=enabled`. Desactivando esos valores se retira el acceso; la operación carece de migraciones y de resultados institucionales persistidos.

## Inventario y decisión de viabilidad

La versión base de Backend/Web es `fade854d2470a35c491a61e04d72a3eb4bb7f78a`. El PR #245 consta como fusionado y el inventario publicado previo confirmó la carga ficticia. Se trabajó con la réplica **local aislada** de ese escenario. Hay cinco inviernos cerrados, cuatro veranos cerrados y Verano 2026 abierta. Cada uno de los 15 productos tiene como máximo cuatro posiciones previas al último objetivo de su temporada. En Verano 2026 el máximo es cuatro observaciones y dos ventanas con dos rezagos, incluso para los productos con cobertura completa. Invierno 2026 permite auditar sus cuatro predecesoras como inventario histórico. Los agricultores y aportaciones sirven para la divulgación colectiva. La observación estadística es el total de una campaña comparable. Véase el [inventario por producto y temporada](rf-experiment/inventario-limoncitos-qa.csv).

- **A · Serie independiente.** La carga disponible no permite el ajuste ni una evaluación fuera de muestra bajo el protocolo.
- **B · Modelo conjunto.** Las campañas comparten fechas y provienen de los mismos períodos y poblaciones. Apilar productos no crea más cortes temporales. Las escalas, unidades y patrones pueden diferir. La evaluación no usa un modelo conjunto porque faltan suficientes cortes posteriores y una justificación para compartir parámetros entre productos.
- **C · Evaluación sintética.** Los escenarios controlados permiten verificar el cálculo y observar cómo responde cada modelo ante cambios. La evidencia de precisión con consumos reales queda sin demostrar.

Para evaluar con datos reales se necesitan más cierres comparables por producto y temporada, cobertura de cada cierre y un registro fechado o instantánea de la información autorizada disponible antes de cada pronóstico. Conviene acumular cortes posteriores independientes y reportar la incertidumbre y las exclusiones. Que un bosque alcance el umbral técnico de seis ejemplos no acredita validez predictiva.

## Resultados reproducibles

El protocolo quedó registrado antes de medir en el commit `1143302`. La evaluación aplicó 80 cortes candidatos, de los que **37** fueron comunes a los tres modelos. SES y naïve predijeron en **62** cortes. Random Forest predijo en **37**. Se reutilizaron las definiciones de escenarios F12-EST-09/1 y la reserva siguió las semillas y longitudes del protocolo. No se ajustó el bosque al conjunto de evaluación.

| Escenario | Cortes comunes | Unidad del MAE | RF | SES | Naïve | Menor error en esta reserva |
|---|---:|---|---:|---:|---:|---|
| S1 · Estable | 8 | L | 6,36 | 5,96 | 7,11 | SES |
| S2 · Cambio de nivel | 8 | L | 7,83 | 2,82 | 3,17 | SES |
| S3 · Tendencia | 8 | kg | 13,58 | 6,60 | 6,60 | SES y naïve |
| S4 · Paseo aleatorio | 8 | L | 6,77 | 7,52 | 7,52 | Random Forest |
| S5 · Hueco, oculto y cero | 5 | L | 13,25 | 4,06 | 3,59 | Naïve |
| S6 · Historial insuficiente | 0 | kg | — | — | — | Sin evaluación |

El WAPE por escenario coincide en el orden con MAE porque comparte observados y cortes. Las cifras completas, abstenciones y disponibilidad están en [métricas](rf-experiment/metricas.csv) y [salida por predicción](rf-experiment/predicciones.csv).

![Predicciones y observados por escenario sintético](rf-experiment/pronosticos-sinteticos.png)

Los árboles promedian valores observados en sus hojas. Un bosque así se queda dentro del rango de entrenamiento y puede rezagarse ante tendencias o cambios de nivel. Los cortes consecutivos comparten entrenamiento y sus errores no son independientes. El menor error de Random Forest en S4 describe esta reserva particular.

**Dictamen.** Conservar SES como operativo y Random Forest como candidato experimental. Ni la carga de presentación ni esta reserva sintética acreditan que el bosque mejore las estimaciones de Limoncitos. Si se autoriza una evaluación real, primero versionar el estado de las fuentes disponible en cada corte y registrar candidaturas experimentales en un almacenamiento separado con control de revocación. Una eventual integración operativa requiere evidencia, una decisión de alcance y una evolución explícita de F12, sus resultados y consumidores.

## Ejecutar

1. Compilar Backend con `npm ci`, `npm run prisma:generate` y `npm run build`.
2. En `Back`, ejecutar `node scripts/run-rf-experiment.cjs > rf.json` en una shell que guarde UTF-8 (por ejemplo Bash o CMD). La evaluación sintética carece de dependencias externas al runtime del proyecto y no conecta a PostgreSQL.
3. Para gráficos y CSV, instalar `matplotlib==3.10.9` en un entorno Python separado y ejecutar `python docs/evaluation/rf-experiment/plot.py Back/rf.json docs/evaluation/rf-experiment` desde la raíz.
4. Para Web, apuntar Backend a una copia QA de la carga de presentación y activar `ESTIMATION_EXPERIMENT=enabled`. Iniciar Vite en loopback con `VITE_ESTIMATION_EXPERIMENT=enabled` y `VITE_API_PROXY_TARGET` apuntando exclusivamente al Backend QA. Abrir `/colectivo/historico?vista=experimental` con una cuenta institucional local.

El [protocolo previo](RF_EXPERIMENT_PROTOCOL.md), los [escenarios originales](../../Back/src/modules/estimation/test-support/evaluation/synthetic-sets.ts) y la [publicación original de Random Forest](https://doi.org/10.1023/A:1010933404324) identifican las fuentes metodológicas.

## Verificación funcional

Se consultó PostgreSQL aislado desde NestJS y Vite en loopback, con Edge automatizado. Administración y Directiva ingresaron, consultaron Verano 2026 e Invierno 2026, ejecutaron la comparación sintética y volvieron a la vista operativa de estimación. La API respondió 401 sin sesión, 403 para Agricultura y 404 para un identificador de campaña fuera del alcance de la sesión. La [captura de la vista](rf-experiment/web-qa.png) usa la carga ficticia. Pasaron 31 pruebas Backend del comparador, series, SES y evaluación anterior, 43 pruebas Web de Histórico y Estimación, ambas compilaciones y la comprobación de OpenAPI.

### Verificación del PR #246

- Nueve pruebas en [NestJS y PostgreSQL](../../Back/src/modules/estimation/experimental/experimental-estimation.postgres.spec.ts) ejercitan ambos endpoints por HTTP. Cubren inicio de sesión, alcance del sindicato, roles, configuración de entorno, caché privada, divulgación, procedencia, abstención y ausencia de escrituras en los datos operativos consultados antes y después. La política pendiente se simula en el proveedor de configuración. Las demás consultas usan el lector y las tablas reales.
- Ocho pruebas Web añadidas cubren el acceso desde Histórico, la vuelta a SES, los resultados y las fuentes, la recuperación tras un error, las solicitudes duplicadas y la cancelación. Cambiar de campaña descarta cualquier respuesta de la consulta anterior. La compilación de producción excluye la vista experimental incluso con `VITE_ESTIMATION_EXPERIMENT=enabled`.
- Se repitió el recorrido con Administración y Directiva en Edge contra una restauración aislada de Limoncitos. Ambas sesiones consultaron Verano e Invierno de 2026, comprobaron las fuentes, la abstención y el estado de inventario histórico, ejecutaron la evaluación sintética y volvieron a SES. Los CSV reproducidos conservaron los 80 cortes candidatos y los 37 cortes evaluables comunes con las mismas cifras.

La revisión del análisis inicial de Sonar corrigió `S3358` en el comparador y las vistas, `S6759` en las propiedades de React, `S6772` en el selector y `S6819` en los estados de carga. La espera secuencial que detecta `S9382` es intencional. Todas las consultas usan la misma conexión de la transacción de lectura y cada una puede detener el inventario si la política bloquea la divulgación. Prisma ejecuta esas consultas de forma secuencial aun cuando se usa `Promise.all`. [Documentación de Prisma ORM 6](https://www.prisma.io/docs/orm/v6/prisma-client/queries/transactions#using-transaction-within-promiseall)

## Tesis

| Sección | Actualización que corresponde |
|---|---|
| Metodología | Variable, unidad, origen rodante, cobertura, abstención y separación de reservas. |
| Diseño | Entrada autorizada, consulta experimental aislada, versiones y flujo Backend → Web. |
| Construcción | Bosque CART de regresión, dos rezagos, semilla y configuraciones. |
| Evaluación | Inventario ficticio, 37 comparaciones comunes, métricas por serie y verificación funcional aislada. |
| Conclusiones | Viabilidad técnica del candidato y evidencia real insuficiente. SES permanece como método operativo. |
