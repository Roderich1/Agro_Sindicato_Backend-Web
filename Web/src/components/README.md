# Componentes compartidos

- [ui](ui/README.md) es el sistema de diseño. Incluye controles, tarjetas, diálogos, tablas, indicadores y sus pruebas.
- [collective](collective) reúne vistas e indicadores que cruzan pantallas institucionales. [record-details.tsx](collective/record-details.tsx) contiene filas, fichas y metadatos reutilizados en varias vistas.
- Los componentes propios de una pantalla van junto a ella en [pages](../pages/README.md). El marco de navegación vive en [app/shell](../app/shell).
- Las pruebas de componentes viven junto al componente. Las pruebas de permisos por ruta están en [app/routing](../app/routing).
