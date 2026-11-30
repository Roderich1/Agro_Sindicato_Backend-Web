# Contratos compartidos

- Modelos que consumen tanto los clientes de [services](../services) como las [pages](../pages). [common.ts](common.ts) contiene tipos transversales y cada contrato de dominio tiene su archivo.
- Los tipos exclusivos de una función se colocan junto a su consumidor, como [joint-proposal.types.ts](../pages/joint-proposal/joint-proposal.types.ts). Las funciones HTTP permanecen en servicios.
- TypeScript comprueba estos contratos durante el build. La [tabla por función](../../../docs/architecture/ORGANIZACION_CODIGO_WEB.md#buscar-por-función) enlaza las pruebas que los usan.
