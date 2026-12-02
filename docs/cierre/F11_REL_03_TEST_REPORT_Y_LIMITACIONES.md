# F11-REL-03 — Reporte consolidado de pruebas y limitaciones (`#52`)

| Campo | Valor |
|---|---|
| Fecha | 2026-12-01 |
| Issue relacionado | `Roderich1/Agro_Sindicato_Backend-Web#52` |
| Repositorios verificados | Backend/Web `main` `6a33e6b` (post-PR `#243`) · Mobile `main` `fc3593b` (CI run `46448178966`) |
| Naturaleza de datos | **100 % datos sintéticos** y entornos locales / CI desechables; **sin tocar Railway, Vercel productivo ni datos de presentación** |

---

## 1. Resumen ejecutivo de verificaciones ejecutadas

| Componente | Comando / Flujo | Resultado observado | Alcance / Nota |
|---|---|---|---|
| **Backend (build y contratos)** | `cd Back && npx prisma generate && npm run build && npm run openapi:check` | **PASS** (exit 0) | `Prisma Client v6.19.3`; OpenAPI snapshots + F02/F05/F06/F08/F12 verificados |
| **Backend (unitarias locales)** | `cd Back && npm test` (en solitario) | **59 suites passed**, 35 skipped (`.postgres.spec.ts`), **625 tests passed**, 449 skipped (`29.621 s`) | En ejecución paralela previa con Flutter+Vitest, `s3-backup-storage.spec.ts` tardó `1043 ms` vs. `< 1000 ms`; re-ejecutado en solitario pasó **105/105 en `5.35 s`** y dentro de la suite completa (`59/59`) |
| **Backend CI (PostgreSQL 16)** | GitHub Actions `verify` ([run `46780776735`](https://github.com/Roderich1/Agro_Sindicato_Backend-Web/actions/runs/46780776735)) y `f07-proposal-postgres` ([run `46780776875`](https://github.com/Roderich1/Agro_Sindicato_Backend-Web/actions/runs/46780776875)) | **PASS** (todas las suites PostgreSQL en verde: **28 archivos / 408 pruebas**, ver §2) | Ejecutado sobre código idéntico al `main` `6a33e6b` |
| **Web (build y pruebas)** | `cd Web && npm run build && npm test` (en solitario) + CI `web` (`46780776875`) | Build `237` módulos + `PWA v1.3.0`; Vitest **76/76 archivos, 776/776 pruebas verdes** (`22.21 s`) | En ejecución paralela previa con Jest+Flutter, 1 test excedió `5000 ms`; en solitario y en CI pasó **76/76** |
| **Mobile (análisis y suite)** | `flutter analyze` + `flutter test -j 8 --timeout 120s` sobre `fc3593b` | `No issues found!`; **3239 pass, 3 skip, 0 fail** (incluyendo **920/920** en `test/voice/`, `test/voice_draft/`, `test/voice_evidence/`) | Confirmado también en `Flutter CI` ([run `46448178966`](https://github.com/Roderich1/AppMovilAgroquimico/actions/runs/46448178966)) |
| **Seguridad dependencias (`#94`)** | `npm audit` / `npm audit fix` | `Back`: **29 → 8** (`0 Critical`); `Web`: **30 → 4** (`0 Critical, 0 High`) | Detalle y riesgos residuales semver-major en [`SEC_DEP_01_REMEDIATION_REPORT.md`](../security/SEC_DEP_01_REMEDIATION_REPORT.md) |

---

## 2. Desglose de suites PostgreSQL 16 verificadas en CI (`6a33e6b`)

- `auth-v2.postgres.spec.ts`: **12/12**
- `current-auth-context.postgres.spec.ts`: **25/25**
- `f02-final-integration.postgres.spec.ts`: **3/3**
- `sync-v1-journal.postgres.spec.ts`: **30/30**
- `sync-v1-adversarial.postgres.spec.ts`: **41/41**
- `sync-v1-references.postgres.spec.ts`: **7/7**
- `f06-coll-05-collective-aggregate.postgres.spec.ts`: **16/16**
- `product-reconciliation.postgres.spec.ts`: **6/6**
- `product-identification.postgres.spec.ts`: **21/21**
- `joint-purchase-calls.postgres.spec.ts`: **46/46**
- `backups.postgres.spec.ts` + 5 suites hermanas (`retention`, `b2-retention`, `inventory`, `b2-storage`, `encrypted-format`): **68/68**
- `f10-sec-02-legacy-boundary.postgres.spec.ts`: **30/30**
- `f81-phase6-legacy-writes.postgres.spec.ts`: **7/7**
- `f10-sec-02-disclosure-gaps.postgres.spec.ts`: **2/2**
- `f12-est-01-estimation-schema.postgres.spec.ts`: **13/13**
- `f12-est-02-series.postgres.spec.ts`: **4/4**
- `f12-est-05-runs.postgres.spec.ts`: **19/19**
- `f12-est-seasons.postgres.spec.ts`: **3/3**
- `f12-est-08-proposal-reference.postgres.spec.ts`: **7/7**
- `f07-web-proposal.postgres.spec.ts`: **12/12**
- `f07-acceptance.postgres.spec.ts`: **6/6**
- `f07-collective-seal.postgres.spec.ts`: **22/22**
- `needs-validity-round-reset.postgres.spec.ts`: **8/8**

---

## 3. Limitaciones honestas y trabajo pendiente no automatizable

1. **Evaluación física de voz (`MOB #12`, `#119`, `#120`, `#58`, `#59`, `GATE-F09 #17`):**
   - El holdout ciego con dictados reales en POCO X5 Pro y HONOR JDY-LX3P y las métricas físicas de latencia/memoria/batería siguen `NOT_MEASURED` (`#12` abierto).
   - `#119` y `#120` están corregidos y verificados en host/emulador (`Validation / Partial`), pendientes de repetición física acotada en teléfono.
2. **Pilotos con usuarios reales (`MOB #37`, `BE #47`):**
   - No se ejecutaron pruebas SUS ni sesiones de usabilidad con agricultores o Directiva reales.
3. **Gobernanza y decisiones institucionales (`BE #105`, `#107`, `#185`, `#29`):**
   - No consta revisión firmada del tutor para F01–F09 (`GOV-01 #105`).
   - La política `F07-POL-02` es una decisión técnica del autor con datos sintéticos; falta aprobación de la Directiva para datos reales (`#107`, `#185`, `#29` `GATE-F07`).
4. **Cobertura declarada `Partial` en QA F10 (`#42`, `#43`, `#45`, `#46`, `#48`):**
   - Sync físico (`#42`): conserva 22 filas `NOT_MEASURED` de `#18`.
   - E2E (`#43`): cubierto por composición y preflight, sin suite única en un solo SHA posterior.
   - Privacidad (`#45`): M5/M8/M3 cerrados en PRs `#156`/`#157`; rutas legacy (`ADR-003`) y política real en `#107` siguen pendientes.
   - Respaldos reales y operación (`#46`, `#151`): resta prueba multi-modelo en dispositivo, claves productivas de mínimo privilegio y políticas de producción (`BACKUP_PRODUCTION_ADMISSION=false`).
   - Performance y compatibilidad (`#48`): carga multiusuario concurrente excluida; medición pendiente en HONOR R1/A3/A4-F/A5.
5. **Distribución móvil:**
   - No existe `android/key.properties`: `flutter build apk --release` genera un artefacto **sin firmar** (no instalable directamente sin firma). Los modelos de voz se descargan con `tool/voice_local/fetch_voice_models.sh`.
