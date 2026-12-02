# F11-REL-06 — Release Candidate y artefactos reproducibles (`#55`)

| Campo | Valor |
|---|---|
| Fecha | 2026-12-01 |
| Issue relacionado | `Roderich1/Agro_Sindicato_Backend-Web#55` |
| Backend / Web `main` | `6a33e6b` (PR `#243`, CI `verify` `46780776735` + `web`/`f07-proposal-postgres` `46780776875`; este PR añade solo documentación F11) |
| Mobile `main` | `fc3593b` (PR `#212`, CI `Flutter CI` `46448178966`) |
| Esquema SQLite Mobile / Contrato | Esquema SQLite `20` · Contrato agricultor `4` · `pubspec` `1.0.0+1` |
| Migraciones Backend | **29** migraciones en `Back/prisma/migrations/` |
| Tag de tesis (`#56`) | **NO creado** (permanece bloqueado hasta aprobación explícita de los gates críticos `#17`, `#29`, `#49`, `#57`) |

---

## 1. Contratos OpenAPI y huellas SHA-256 verificadas

Calculadas sobre `docs/api/openapi-*.json` con `npm run openapi:check` aprobado:

| Archivo de contrato | SHA-256 |
|---|---|
| `docs/api/openapi-e1-identification.json` | `3C52EB93C960FE8CED2241598CA194D313C6F0D7D7BC6437FE3405EDDEF35B8F` |
| `docs/api/openapi-e2-joint-purchase-calls.json` | `75F3A9F4B25637E2D17EB4660C1209F3757F77885F3AE8242C4FB5EC82C934D8` |
| `docs/api/openapi-f02.json` | `1216BDBA3DC1BC979AB6CC665FC76078849A75FE0D1634085FBBF9A9E6C89CDB` |
| `docs/api/openapi-f05-sync-v1.json` | `50CAFC01D1169EED879CC5CA11B3562B058FC0EE29B87DB741965F616B04B92C` |
| `docs/api/openapi-f06-collective.json` | `BEE94C7022844C3249220043714B8151B6126E93450585D71A7F59B56AB6DABB` |
| `docs/api/openapi-f08-backups.json` | `9B306F5AF83FE800179CD8D793B426F1222DD104E8AEAF22325951FD9DB56A9C` |
| `docs/api/openapi-f12-estimation.json` | `956DDA09C8F822EE595288184FF174B12B489CCA26CF06552B30121C59FEAEE9` |

---

## 2. Construcción reproducible de artefactos

### 2.1 Backend (`Agro_Sindicato_Backend-Web/Back`)
Basado en `Back/Dockerfile` (`node:22-alpine`):
```sh
cd Back
npm ci
npx prisma generate
npm run build
npm run build:seed
npm run openapi:check
# Migraciones sobre PostgreSQL 16 antes de arrancar:
npx prisma migrate deploy
node dist/main.js
```
> **Orden de despliegue obligatorio:** ver [`docs/architecture/NEEDS_VALIDITY_AND_ROUND_RESET.md`](../architecture/NEEDS_VALIDITY_AND_ROUND_RESET.md) — aplicar primero migraciones + Backend (`6a33e6b` o posterior) antes de publicar clientes Web/Mobile nuevos.

### 2.2 Web institucional (`Agro_Sindicato_Backend-Web/Web`)
Basado en `Web/Dockerfile` (`node:22-alpine` → `nginx:1.27-alpine`):
```sh
cd Web
npm ci
npm run build
# Salida estática en Web/dist/ servida con Web/nginx.conf
```

### 2.3 App móvil (`AppMovilAgroquimico`)
Con Flutter 3.47.2 y JDK 17 (`fc3593b`):
```sh
cd AppMovilAgroquimico
flutter pub get
# Opcional para compilar con modelos locales de voz (Vosk + Whisper base/small):
# ./tool/voice_local/fetch_voice_models.sh both
flutter analyze
flutter test -j 8 --timeout 120s
flutter build apk --release --dart-define=AGRO_API_BASE_URL=<ORIGEN_HTTPS_API>
```
> **Nota de firma:** sin `android/key.properties`, `flutter build apk --release` produce una APK **sin firmar** (no instalable en producción; usar keystore del titular si se distribuye o clave debug aislada en pruebas internas).

---

## 3. Verificación previa al candidato

- Todas las suites automatizadas de Backend (`59` unitarias locales, `28` suites PostgreSQL 16 en CI + `openapi:check`), Web (`76/76` archivos Vitest, build `237` módulos) y Mobile (`flutter analyze` sin avisos, `3239 pass / 3 skip / 0 fail`) pasaron en verde antes de emitir este candidato.
- Detalle completo de pruebas y limitaciones en [`F11_REL_03_TEST_REPORT_Y_LIMITACIONES.md`](F11_REL_03_TEST_REPORT_Y_LIMITACIONES.md).
