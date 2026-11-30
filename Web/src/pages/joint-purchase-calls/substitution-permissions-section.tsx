import { SubstitutionPermissionsHistoryPanel, type SubstitutionPermissionsHistoryPanelProps } from './detail/substitution-permissions';

/**
 * E4 §3.2: el permiso del sindicato «Sustituir responsable» ya no se gestiona;
 * sólo queda su historia de sólo lectura, plegada
 * (`pages/joint-purchase-calls/detail/substitution-permissions.tsx`). Este nombre se conserva para
 * los consumidores anteriores.
 */
export function SubstitutionPermissionsSection(props: SubstitutionPermissionsHistoryPanelProps) {
  return <SubstitutionPermissionsHistoryPanel {...props} />;
}
