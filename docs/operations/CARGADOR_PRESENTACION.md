# Carga de datos de presentación de Agrocuentas

`limoncitos-temporadas-v1` contiene identidades, cantidades y autorizaciones ficticias para mostrar los flujos de la aplicación. El dominio de las cuentas es `agrocuentas.limoncitos`. El manifiesto interno `PresentationInstallation` registra la procedencia ficticia, el sindicato, la fecha de referencia, los conteos iniciales y las decisiones de autorización generadas por la carga. El informe previo de `valle-claro-v1` sigue disponible en [Validación de presentación local](VALIDACION_PRESENTACION_LOCAL.md).

## Preparar, planificar y aplicar

1. En PostgreSQL aislado, crear una base vacía dedicada con nombre `agrocuentas_presentacion_*` y esquema `public`. Mantener la aplicación detenida durante la primera carga. En la imagen final del Backend, asignar a `DATABASE_URL` la conexión a esa base y ejecutar `npm run db:deploy`.
2. En el proceso de carga, asignar a `PRESENTATION_DATABASE_URL` la conexión autorizada a esa misma base. El cargador usa esta variable y comprueba tanto su ruta como la identidad devuelta por PostgreSQL. Configurar `SYNC_V1_FINGERPRINT_KEY`, `SYNC_V1_FINGERPRINT_KEY_VERSION` y `SYNC_V1_PRODUCTION_ADMISSION=enabled` con los valores del servicio. Mantener el archivo de variables fuera del repositorio.
3. Elegir un ID para la instalación, el slug del sindicato y la fecha local de referencia en formato `YYYY-MM-DD`. La fecha debe estar dentro de la campaña de verano y dejar al menos catorce días para la convocatoria abierta. Para verificar una carga ya aplicada, conservar su fecha de referencia.

```sh
FECHA_REFERENCIA="$(date +%F)"
npm run presentation:load -- --installation limoncitos-local --database agrocuentas_presentacion_limoncitos --tenant limoncitos --reference "$FECHA_REFERENCIA"
```

4. Revisar el plan. La transacción de planificación es de solo lectura. Si hay datos ajenos o el manifiesto corresponde a otra selección, el comando se detiene. Con el plan revisado, obtener y verificar un respaldo privado previo a la carga. Preparar un directorio de credenciales fuera del repositorio al que solo tenga acceso el operador. Si se ejecuta en Docker, montar ese directorio como `/private` con permiso de escritura para el proceso. En Windows, restringir la ACL del directorio privado.
5. Configurar `PRESENTATION_ACCOUNT_PASSWORD` mediante el entorno privado del proceso y repetir con `--apply` y la ruta absoluta de un archivo nuevo. Para Docker, añadir el comando siguiente a `docker run --rm --network RED_DE_LA_BASE --env-file ARCHIVO_PRIVADO --mount type=bind,source=DIRECTORIO_PRIVADO,target=/private IMAGEN`. Sustituir cada marcador por la configuración local. Para ejecutar directamente desde `Back`, instalar con `npm ci`, generar Prisma, compilar y sustituir `/private` por el directorio privado del equipo.

```sh
npm run presentation:load -- --installation limoncitos-local --database agrocuentas_presentacion_limoncitos --tenant limoncitos --reference "$FECHA_REFERENCIA" --apply --credentials /private/limoncitos.presentation-credentials.json
```

6. Guardar el archivo de acceso en el gestor autorizado. Cada cuenta tiene un hash bcrypt propio de la contraseña suministrada. La consola emite el manifiesto técnico y las cantidades. Una segunda ejecución con los mismos parámetros informa `already_loaded` y conserva las modificaciones y credenciales existentes. Arrancar el servicio y esperar a que el trabajador procese el trabajo de Estimación.

El cargador comprueba que la base esté vacía o contenga el mismo manifiesto. Una instalación de Valle Claro se debe inventariar aparte en modo de solo lectura. Relacionar los registros con su manifiesto y comprobar la procedencia de las operaciones posteriores antes de preparar cualquier sustitución. Obtener un respaldo restaurable del destino y detener los escritores durante esa operación. Conservar los objetos de B2 y los respaldos externos.

## Procedencia y verificaciones

- Prisma inserta el sindicato, las identidades, el catálogo y las sesiones técnicas necesarias para enviar Sync v1. Estas sesiones se revocan durante la carga. Las proyecciones, revocaciones, convocatorias, participaciones y cierres pasan por los servicios de aplicación dentro de la transacción. Los eventos registran la hora efectiva de importación y a los actores ficticios. Las fechas del escenario pertenecen a los períodos, temporadas y plazos. La carga carece de integraciones de notificación.
- Cada año tiene una campaña de Invierno desde el 1 de junio y otra de Verano desde el 1 de diciembre. Ambas duran 90 días y se clasifican en temporadas distintas. La carga deja los cinco inviernos y los cuatro primeros veranos cerrados y el último verano abierto. La estimación del verano abierto usa sus cuatro veranos históricos. Las cantidades se publican en `ML` o `G`. El cierre único fija el histórico y el retiro posterior conserva las reglas vigentes. Las necesidades de la campaña abierta incluyen vigencias y las celdas con cobertura insuficiente conservan la clasificación del algoritmo.
- En Web usar Administración para ver el detalle permitido de la convocatoria abierta. Entrar después como Directiva para revisar el agregado. En Resumen y Cobertura elegir la campaña abierta. En Necesidades y borradores generar un borrador a partir de las necesidades registradas. En Histórico seleccionar un producto y exportar Excel. En Estimación verificar las cuatro campañas Verano y los productos con datos insuficientes. Para renovar una sesión Web, cerrar sesión y entrar con la nueva cuenta en una ventana privada.
- Para Mobile usar `lucia.soliz@agrocuentas.limoncitos` en una instalación nueva y vacía, por ejemplo en un perfil Android separado. Conservar la instalación anterior y su almacenamiento. Activar el acceso a Sindicato, actualizar las referencias y vincular productos y campaña nuevos. La cuenta reservada carece de registro de cliente, aportes y participaciones previas. Las compras, el inventario y las aplicaciones privadas se crean en el teléfono durante el recorrido.

## Respaldo y recuperación

1. Antes de aplicar, crear un respaldo desde un cliente PostgreSQL compatible, por ejemplo `pg_dump --format=custom --file=/ruta/privada/antes.dump`. Configurar la conexión mediante un perfil seguro o variables privadas de libpq. Verificar el archivo con `pg_restore --list /ruta/privada/antes.dump`. Guardar PostgreSQL y los archivos privados por separado.
2. Si falla la carga, volver a ejecutar el plan con los mismos parámetros. Si devuelve `already_loaded`, la transacción quedó confirmada. Conservar el archivo privado de esa ejecución. Si devuelve `plan`, la base está vacía. El archivo puede haberse creado antes de un fallo de confirmación. Mantenerlo privado y usar una ruta nueva al reintentar.
3. Para recuperar el respaldo, restaurarlo primero en otra base PostgreSQL dedicada y vacía, por ejemplo con `pg_restore --exit-on-error --single-transaction --dbname=NUEVA_BASE /ruta/privada/antes.dump`. Comparar cuentas, campañas y manifiesto antes de redirigir la conexión del servicio. Para reanudar una instalación que ya se había cargado, conservar el nombre original de la base en el servidor restaurado junto con su archivo de credenciales y claves del servicio. Mantener la base original como respaldo hasta verificar el nuevo servicio.

Consultar [las cantidades y verificaciones de la carga local](VALIDACION_PRESENTACION_LOCAL.md).
