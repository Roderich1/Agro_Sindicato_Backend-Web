# Pantallas por función

- Cada carpeta agrupa sus páginas, componentes exclusivos, hooks y pruebas. En [joint-purchase-calls](joint-purchase-calls), el listado y el formulario comparten carpeta y el detalle vive en [detail](joint-purchase-calls/detail).
- [products](products) es la entrada de Catálogo. Sus pestañas reutilizan [product-identification](product-identification) y [product-reconciliation](product-reconciliation).
- Los componentes que cruzan funciones se colocan en [components](../components/README.md), los clientes HTTP en [services](../services/README.md) y las guardas de navegación en [app/routing](../app/routing).
- Los archivos `*.test.tsx` viven junto a sus pantallas. Los recorridos que cruzan áreas están en [test](../test).
- Consulta el [mapa por función](../../../docs/architecture/ORGANIZACION_CODIGO_WEB.md#buscar-por-función) para localizar puntos de entrada y contratos.
