# F11-REL-01 — Congelación de alcance y funcionalidad de tesis (`#50`)

| Campo | Valor |
|---|---|
| Fecha de congelación documental | 2026-12-01 |
| Issue relacionado | `Roderich1/Agro_Sindicato_Backend-Web#50` |
| Repositorio Backend/Web | `Roderich1/Agro_Sindicato_Backend-Web` en `main` `6a33e6b` (más este PR documental F11) |
| Repositorio Mobile | `Roderich1/AppMovilAgroquimico` en `main` `fc3593b` |
| Estado de tags | **Sin tags de tesis** (`#56` permanece `Pending` hasta aprobación explícita de los gates críticos) |

---

## 1. Frontera arquitectónica congelada

Conforme a [`docs/scope/CURRENT_SCOPE.md`](../scope/CURRENT_SCOPE.md) y [`ADR-001`](../adr/ADR-001-mobile-individual-system-of-record.md):

1. **Mobile (`Roderich1/AppMovilAgroquimico`, SQLite esquema 20, contrato 4):** sistema de registro individual offline-first (cuentas propias o compartidas por modo de uso, compras, inventario FIFO/movimientos, aplicaciones en chacos y planes, cuentas por pagar, necesidades declaradas con vigencia por ronda, captura de voz local asistida detrás de `SpeechTranscriptionPort` en formularios unificados, identificación de productos con foto de etiqueta, participación en convocatorias CONV-4, descarga de estimaciones y respaldo privado cifrado formato 2).
2. **Backend Central (`Agro_Sindicato_Backend-Web/Back`, NestJS + Prisma + PostgreSQL 16, 29 migraciones):** identidad y sesiones v2, autorización multi-tenant y por rol, campañas compartidas, Sync v1 idempotente, proyección colectiva (`F06`), divulgación colectiva (`F07` con política por configuración `F07-POL-02` en entorno sintético o `POLICY_PENDING` cerrado por defecto), sellado histórico, propuesta de compra conjunta, convocatorias de compra conjunta (E2), identificación de productos (E1), estimación de consumo SES/naive (`F12`), bitácora paginada, reinicio por ronda cerrada, avance de consumo vs. estimación y almacenamiento opaco de respaldos privados (local/B2).
3. **Web Institucional (`Agro_Sindicato_Backend-Web/Web`, React 19 + Vite):** exclusiva para `DIRECTIVA` y `ADMINISTRADOR` (Resumen, Cobertura, Borrador de compra, Compras conjuntas, Catálogo/Equivalencias/Por identificar, Histórico/Tendencias/Estimaciones, Campañas, Usuarios [solo Admin] y Bitácora). Sin CRUD operativo privado del agricultor (`ADR-003`).

---

## 2. Incrementos integrados hasta la congelación

Además del núcleo documentado en [`RESUMEN_CIERRE_2026-11-13.md`](RESUMEN_CIERRE_2026-11-13.md), el alcance funcional congelado incluye los incrementos verificados integrados hasta la fecha:

- **Backend/Web (`#233–#243`):** detalle de campañas en convocatorias y Excel de reparto (`#233`, `#234`), paginación y filtros de Bitácora (`#235`), distribución equilibrada de «Por identificar» (`#236`), referencia de convocatorias previas en catálogo (`#237`), vigencia de necesidades declaradas, reinicio por cierre de convocatoria y comparación de consumo acumulado vs. estimación (`#238`, `#239`), actualización automática en Web (`#241`), organización modular Web (`#242`) y remediación de dependencias `SEC-DEP-01` (`#243`).
- **Mobile (`#207–#212`):** fin previsto al vincular campaña (`#207`), PIN opcional y copiar/pegar clave de recuperación (`#208`), ajustes de vínculos (`#209`), vigencia y republicación de necesidades por ronda (`#210`), confirmaciones locales y corrección de rondas (`#211`), y organización modular de código y pruebas (`#212`).

---

## 3. Exclusiones explícitas (fuera de alcance / Post-PG / pendiente externo)

- **Fuera de alcance técnico del PG:** forecasting con IA, ejecución automática de pagos o compras sin confirmación humana, contabilidad/caja/banca, comandos de consulta por voz (`EVO-020`), CRUD privado del agricultor en la Web (`ADR-003`), y despliegue institucional productivo con datos reales (`BACKUP_PRODUCTION_ADMISSION` / `SYNC_V1_PRODUCTION_ADMISSION` / `POLICY_PENDING`).
- **Actividades pendientes no congelables como cerradas por código:** evaluación física con holdout ciego de voz (`MOB #12`) y repeticiones físicas (`MOB #119`, `#120`), pilotos reales SUS/UX con participantes (`MOB #37`, `BE #47`), aprobación institucional Directiva/Tutor (`BE #105`, `#107`, `#185`) y verificación pendiente en B2 real multi-dispositivo y operación (`BE #151`).
- **Restricción de release:** no se crean tags de tesis (`BE #56`) ni se declara `GATE-F11` (`BE #57`) aprobado hasta que pasen o se resuelvan formalmente los gates pendientes.
