# SEC-DEP-01 — Auditoría de exposición y remediación de dependencias (`#94`)

| Campo | Valor |
|---|---|
| Fecha | 2026-12-01 |
| Rama / Base | `fix/sec-dep-01-audit-remediation` desde `main` (`67751f5`) |
| Issue relacionado | `Roderich1/Agro_Sindicato_Backend-Web#94` |
| Alcance | Remediación no disruptiva (`npm audit fix`, sin `--force`) en `Back/` y `Web/`, análisis de exposición real en `Back/src/` y registro de riesgos residuales |

---

## 1. Resumen `npm audit` (antes vs. después)

| Paquete / Carpeta | Antes (`67751f5`) | Después (`npm audit fix`) | Reducción |
|---|---:|---:|---:|
| **`Back/`** | **29** (3 Critical, 13 High, 12 Moderate, 1 Low) | **8** (0 Critical, 5 High, 3 Moderate, 0 Low) | **−21** (−100 % Critical) |
| **`Web/`** | **30** (1 Critical, 12 High, 14 Moderate, 3 Low) | **4** (0 Critical, 0 High, 4 Moderate, 0 Low) | **−26** (−100 % Critical/High; **0 en runtime de navegador**) |

---

## 2. Auditoría de exposición real en `Back/src/`

Se inspeccionó el código fuente de `Back/src/` (`*.ts`) respecto a las cadenas de riesgo citadas en `#94` y en los avisos `npm audit`:

1. **`multer` / parseo `multipart/form-data`:**
   - **Exposición observada: nula.** No existen ocurrencias de `FileInterceptor`, `FilesInterceptor`, `multer` ni rutas `multipart/form-data` en `Back/src/`.
   - Las cargas binarias del backend (`backups` y fotos de etiquetas E1) usan flujos binarios puros (`application/octet-stream` / stream directo) protegidos por `configureBackupsBodyGuard` y `configureProductIdentificationBody` en `Back/src/main.ts`, sin pasar por `multer`.
   - Adicionalmente, la cadena transitiva de `@nestjs/platform-express`, `multer`, `body-parser` y `proxy-addr` quedó actualizada en `Back/package-lock.json`.
2. **`js-yaml` / Swagger (`@nestjs/swagger`):**
   - **Exposición observada: documental (`/docs`).** `SwaggerModule.createDocument` (`Back/src/bootstrap/openapi.ts`) y `SwaggerModule.setup("docs", app, document)` (`Back/src/main.ts`) generan y sirven la especificación OpenAPI sin ingesta YAML de usuarios externos.
   - Adicionalmente, `@nestjs/swagger` y `js-yaml` quedaron remediados en `Back/package-lock.json`.
3. **`handlebars` / `cross-spawn` / `fast-uri` / `form-data` / `brace-expansion` / `browserslist` / `qs`:**
   - Ninguno tiene invocación directa desde rutas HTTP en `Back/src/` (sin `handlebars` ni configuración `trust proxy` en `Back/src/`). Todos quedaron **remediados** en `Back/package-lock.json`.
4. **`zod` en Backend (`<4.6.6`, High restante):**
   - Importado únicamente en `Back/src/config/env.schema.ts:1` para validar variables de entorno al arranque del proceso (`ConfigService`), nunca sobre payloads HTTP o entradas de usuarios finales.
5. **Cadena Web (`Web/`):**
   - Se remediaron todas las vulnerabilidades `Critical` y `High` (`axios`, `react-router`, `react-router-dom`, `vite`, `postcss`, `cross-spawn`, `follow-redirects`, `form-data`, `nanoid`, `source-map-js`, `zod`).

---

## 3. Paquetes remediados y plan de actualización / rollback

### 3.1 Remediados mediante actualización no disruptiva (`npm audit fix`)
- **Backend (`Back/package-lock.json`):** `@babel/core`, `@nestjs/platform-express`, `@nestjs/swagger`, `@typescript-eslint/*`, `baseline-browser-mapping`, `body-parser`, `brace-expansion`, `browserslist`, `cross-spawn`, `fast-uri`, `form-data`, `handlebars`, `js-yaml`, `multer`, `proxy-addr`, `qs`, `terser`.
- **Web (`Web/package-lock.json`):** `@babel/core`, `@eslint/config-array`, `@typescript-eslint/*`, `axios`, `baseline-browser-mapping`, `brace-expansion`, `browserslist`, `cross-spawn`, `eslint`, `fast-uri`, `follow-redirects`, `form-data`, `nanoid`, `postcss`, `react-router`, `react-router-dom`, `serialize-javascript`, `source-map-js`, `terser`, `typescript-eslint`, `vite`, `zod`.

### 3.2 Impacto y plan de rollback
- `Back/package.json` y `Web/package.json` **no modificaron rangos semver mayores**; únicamente se actualizaron resoluciones compatibles dentro de `Back/package-lock.json` y `Web/package-lock.json`.
- **Rollback inmediato:** ejecutar `git revert <merge-sha>` sobre `main` y reinstalar dependencias deterministas con `npm ci` en `Back/` y `Web/`.

---

## 4. Riesgos residuales registrados (cambios mayores diferidos)

Los hallazgos restantes tras `npm audit fix` requieren actualización semver mayor (`--force`), ninguno corresponde a superficie HTTP no autenticada en producción académica ni presenta vulnerabilidades `Critical`:

| Carpeta | Cadena | Severidad | Actualización mayor requerida | Exposición real y decisión |
|---|---|---|---|---|
| `Back/` | `prisma` / `@prisma/config` / `deepmerge-ts` / `effect` | High (dev/CLI) | `prisma@7.10.1` (`isSemVerMajor: true`) | CLI/generación/migración de esquema (`@prisma/client` en `6.19.3`). Actualizar a Prisma 7 en una ventana de migración dedicada previa a despliegue productivo; no bloquea el alcance académico ni la API runtime. |
| `Back/` | `zod` (`<4.6.6`) | High | `zod@4.6.7` (`isSemVerMajor: true`) | Sólo valida variables de entorno al arranque (`Back/src/config/env.schema.ts`), no entradas HTTP. Evaluar migración a Zod 4 junto con Prisma 7 antes de producción. |
| `Back/` | `@nestjs/cli` / `glob` / `minimatch` | Moderate (dev) | `@nestjs/cli@12.0.15` (`isSemVerMajor: true`) | Herramienta de compilación/desarrollo exclusivamente (`devDependencies`). Sin exposición en runtime (`node dist/main.js`). |
| `Web/` | `vite-plugin-pwa` / `workbox-build` / `glob` / `minimatch` | Moderate (build) | `vite-plugin-pwa@1.1.0` (downgrade mayor) | Ejecutado sólo durante `vite build` para generar el Service Worker (`dist/sw.js`). **0 vulnerabilidades en el bundle de navegador.** |

---

## 5. Verificación y regresión

### Local (ejecutado sobre `fix/sec-dep-01-audit-remediation` antes del PR)
- **`Back/` `npx prisma generate`:** exit 0 (`Prisma Client v6.19.3`).
- **`Back/` `npm run build`:** exit 0 (`nest build`).
- **`Back/` `npm run openapi:check`:** exit 0 (`openapi.cjs --check`, `openapi-contract.cjs`, `openapi-f12-estimation.cjs`).
- **`Back/` `npm test` (unitarias en solitario):** **59 passed, 35 skipped** (suites `.postgres.spec.ts` omitidas sin PostgreSQL local), **625 passed, 449 skipped**, exit 0 (`29.621 s`). (En una ejecución previa bajo contención paralela con Flutter y Vitest, `s3-backup-storage.spec.ts` excedió por `43 ms` una aserción de `< 1000 ms`; re-ejecutado en solitario pasó **105/105 en `5.35 s`** y dentro de la suite completa en **59/59**).
- **`Web/` `npm run build`:** exit 0 (`tsc -b && vite build`, `237 modules transformed`, `PWA v1.3.0`).
- **`Web/` `npm test` (en solitario):** **76/76 archivos, 776/776 pruebas verdes** (`22.21 s`), exit 0.

### Integración Continua (GitHub Actions)
- Verificación completa en CI (`backend-f02.yml` con PostgreSQL 16 + `openapi:check` + suites de seguridad negativas `F10-SEC-01`, y `web.yml`) enlazada en el PR de cierre de `#94`.
