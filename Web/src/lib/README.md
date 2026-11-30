# Lógica compartida

- [format.ts](format.ts), [quantity.ts](quantity.ts) y [history-scope.ts](history-scope.ts) contienen conversiones y selección reutilizadas entre pantallas.
- [exports](exports) reúne los exportadores Excel y el escritor compartido. [persistence](persistence) contiene la copia institucional de estimación y sus pruebas de revocación. La autenticación usa esa copia bajo el alcance de sesión.
- Los textos y cálculos exclusivos se colocan junto a su función. Los clientes HTTP se ubican en [services](../services).
- Pruebas junto a cada módulo y recorridos compartidos en [test](../test).
