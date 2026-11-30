# Resumen y consultas automáticas de la Web institucional

La Web revalida el Resumen, la lista y detalle de Compras conjuntas y la bandeja Por identificar al entrar, volver a la pestaña, recuperar la red y cada 60 segundos con la pestaña visible. Los errores temporales conservan la última respuesta y los errores de acceso descartan la información anterior. El formulario de una convocatoria en edición conserva los valores locales y bloquea guardar si detecta un cambio remoto.

## Resumen divulgado

`GET /api/v1/collective/campaigns/{campaignId}/summary/published` devuelve el contrato de Resumen v1 con los permisos institucionales y `Cache-Control: no-store`. La consulta comprueba qué cifras anteriores siguen siendo divulgables con la política vigente. Puede excluir necesidades vencidas o de rondas anteriores y ocultar cifras retiradas. Cualquier figura que requeriría una publicación nueva queda sin cantidad ni aportantes, y queda fuera del recuento de personas con cifras publicadas. Si hay una versión sellada, se usa esa versión y sus reglas históricas.

El proceso del Backend prepara las cifras con el mismo servicio y bloqueo por campaña que usa el contrato vigente. Recorre por lotes campañas abiertas o cerradas sin sellar que tienen contribuciones o divulgaciones anteriores. Así una nueva consulta web no escribe en el historial de divulgación. El endpoint anterior sigue disponible para los consumidores que usan la lectura explícita.

El intervalo del proceso es de 60 segundos por defecto y se puede ajustar con `COLLECTIVE_SUMMARY_REFRESH_INTERVAL_MS` o pausar con `disabled`. En pruebas se usa un ciclo explícito. Una nueva declaración autorizada puede tardar hasta un ciclo del servidor más un ciclo de la Web, y más si hay varios lotes de campañas.

## Despliegue y reversión

Publicar primero Backend y luego Web para que la ruta de lectura esté disponible al abrir Resumen. Revertir la versión de Web y poner `COLLECTIVE_SUMMARY_REFRESH_INTERVAL_MS=disabled` detiene la actualización añadida. El esquema de datos queda igual y siguen disponibles las divulgaciones y auditorías registradas.
