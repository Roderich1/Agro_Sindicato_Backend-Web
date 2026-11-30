import { useEffect, type ReactNode } from 'react';
import { useAuth } from '../../app/auth/use-auth';
import { useRefreshResource } from '../../hooks/use-refresh-resource';
import { isCollectiveRole } from '../../app/navigation';
import { identificationService } from '../../services/identification.service';
import { IDENTIFICATION_CHANGED_EVENT, IdentificationPendingContext } from './identification-pending';

const readPending = (signal: AbortSignal) => identificationService.list('PENDING', signal);

/** Una misma lectura institucional para la lista y el recuento del menú. */
export function IdentificationPendingProvider({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const allowed = !isLoading && Boolean(user) && isCollectiveRole(user?.role);
  const key = allowed && user ? JSON.stringify([user.id, user.tenantId, user.role]) : null;
  const inbox = useRefreshResource(key, readPending);
  const { refresh } = inbox;

  useEffect(() => {
    const onChange = () => void refresh(true);
    window.addEventListener(IDENTIFICATION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(IDENTIFICATION_CHANGED_EVENT, onChange);
  }, [refresh]);

  return <IdentificationPendingContext.Provider value={{ pending: inbox.data?.length ?? null, inbox }}>{children}</IdentificationPendingContext.Provider>;
}
