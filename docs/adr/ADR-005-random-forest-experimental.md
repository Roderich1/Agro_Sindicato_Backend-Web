# ADR-005 · Random Forest como candidato experimental

**Estado** · Propuesto para revisión. El autor autorizó el experimento aislado el 3 de diciembre de 2026.

El candidato incorpora un bosque de regresión en Backend y su consulta en Web para Administración y Directiva. Entrena con consumo colectivo divulgado y sellado por producto, unidad y temporada. Con historial insuficiente, devuelve la abstención y conserva los comparadores disponibles bajo sus propias etiquetas. La reserva sintética permite verificar la ejecución y calcular métricas mediante origen rodante.

Las rutas experimentales requieren habilitación explícita en desarrollo o prueba. Railway y la compilación Web distribuida carecen de acceso al experimento. El cálculo usa una transacción de solo lectura. SES/naïve continúan bajo ADR-004. El candidato carece de efectos en borradores, compras, Mobile y la copia sin conexión.

La promoción a un método operativo requeriría evidencia de precisión con registros reales, evaluación de cambios de disponibilidad y privacidad, y una nueva decisión de alcance. [Protocolo](../evaluation/RF_EXPERIMENT_PROTOCOL.md) · [Resultados](../evaluation/RF_EXPERIMENT_REPORT.md)
