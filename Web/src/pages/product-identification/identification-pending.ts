import { createContext, useContext } from 'react';
import type { IdentificationRequest } from '../../types/identification';

/** Bandeja institucional compartida con la insignia «Por identificar». */
export interface IdentificationPendingValue {
  /** Número de solicitudes pendientes de la última respuesta válida. */
  pending: number | null;
  inbox?: {
    data: IdentificationRequest[] | null;
    error: unknown;
    refresh: (replace?: boolean) => Promise<IdentificationRequest[] | null>;
  };
}

export function useIdentificationInbox() {
  return useContext(IdentificationPendingContext).inbox;
}

export const IdentificationPendingContext = createContext<IdentificationPendingValue>({ pending: null });

/** Recuento de pendientes para el armazón; `null` fuera del proveedor (p. ej. en pruebas de una vista). */
export function useIdentificationPending(): number | null {
  return useContext(IdentificationPendingContext).pending;
}

/** Nombre del evento de ventana que pide volver a contar las solicitudes pendientes. */
export const IDENTIFICATION_CHANGED_EVENT = 'agro:identificacion-cambiada';

/**
 * Señal para la sesión C: llámela tras vincular, crear producto, posponer o
 * corregir una identificación. El proveedor vuelve a pedir la lista (una
 * llamada). Sin proveedor montado no hace nada.
 */
export function notifyIdentificationChanged(): void {
  window.dispatchEvent(new Event(IDENTIFICATION_CHANGED_EVENT));
}
