# Composición y navegación

- [App.tsx](App.tsx) monta los proveedores, las rutas y la carga diferida. [navigation.ts](navigation.ts) define las rutas y el menú. El punto de entrada de Vite sigue siendo [main.tsx](../main.tsx).
- [routing](routing) reúne las guardas y redirecciones. [shell](shell) contiene el marco común, la barra lateral y la navegación móvil.
- [auth](auth) y [campaign](campaign) contienen el estado compartido de la sesión y la campaña. Cada contexto mantiene su separación entre proveedor, contrato y hook.
- Las pantallas, sus formularios y sus hooks exclusivos se colocan en [pages](../pages/README.md). Los clientes HTTP viven en [services](../services/README.md).
- Pruebas en [app-routes.test.ts](app-routes.test.ts), [routing](routing), [auth](auth), [campaign](campaign) y [shell](shell).
