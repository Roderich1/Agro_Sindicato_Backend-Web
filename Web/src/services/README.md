# Clientes HTTP

- Un archivo `*.service.ts` por dominio conecta la Web con las rutas de la API. [http/axios.ts](http/axios.ts) configura la instancia común, los tokens en memoria y la renovación.
- Los contratos compartidos viven en [types](../types/README.md). El estado de sesión se compone en [app/auth](../app/auth) y el de cada pantalla en su propia área de [pages](../pages).
- Las pantallas y los cálculos de presentación se ubican fuera del cliente HTTP.
- Pruebas en [http/axios.refresh.test.ts](http/axios.refresh.test.ts), [app/auth](../app/auth) y en las pruebas de las funciones que simulan estos servicios.
