import { lazy, Suspense } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../../app/shell/app-shell';
import { SegmentedControl } from '../../components/ui';
import { CollectiveTrendsView } from './collective-trends.page';
import { EstimationView } from '../estimation/estimation.page';

type View = 'tendencias' | 'estimacion';

const Experiment = import.meta.env.DEV
  ? lazy(() => import('../estimation/experimental-estimation.page').then((module) => ({ default: module.ExperimentalEstimationView })))
  : null;

const VIEWS: { value: View; label: string }[] = [
  { value: 'tendencias', label: 'Histórico de campañas' },
  { value: 'estimacion', label: 'Estimación del consumo' },
];

/**
 * «Histórico y estimaciones» (`/colectivo/historico`): un contenedor con dos
 * vistas elegidas por `?vista=` (`tendencias` por defecto, o `estimacion`).
 * Cambiar de vista conserva los demás parámetros (p. ej. `?campaign=`). Cada
 * vista conserva sus reglas: el histórico sólo muestra versiones selladas y la
 * estimación es una referencia aparte; abrir cualquiera de las dos sólo
 * consulta (no pide estimaciones ni descargas). La guarda de ruta
 * (`CollectiveRoute`) la pone `App.tsx`.
 *
 * Rediseño v2 (láminas 25, 26 y 40): cada vista lleva su propio título (`h1`).
 * En escritorio se elige la vista en el submenú «Histórico» de la barra
 * lateral; por debajo de 1024 px (sin barra lateral) aparecen las dos píldoras.
 */
export function HistoryPage() {
  const [params, setParams] = useSearchParams();
  const view: View = params.get('vista') === 'estimacion' ? 'estimacion' : 'tendencias';
  const experimentEnabled = import.meta.env.DEV && import.meta.env.VITE_ESTIMATION_EXPERIMENT === 'enabled';
  const experiment = experimentEnabled && params.get('vista') === 'experimental';
  const viewParams = (next: View | 'experimental') => {
    const query = new URLSearchParams(params);
    query.set('vista', next);
    return query;
  };
  let content = view === 'tendencias' ? <CollectiveTrendsView /> : <EstimationView />;
  if (experiment && Experiment) {
    content = <Suspense fallback={<output>Cargando…</output>}><Experiment /></Suspense>;
  }
  return (
    <AppShell title="Histórico y estimaciones" section="Colectivo">
      <div className="space-y-5">
        {experimentEnabled && (
          <Link className="font-semibold underline" to={{ search: viewParams(experiment ? 'estimacion' : 'experimental').toString() }}>
            {experiment ? 'Volver a estimación del consumo' : 'Abrir estimación experimental'}
          </Link>
        )}
        {!experiment && <div className="lg:hidden">
          <SegmentedControl label="Vista" hideLabel testId="history-view" options={VIEWS} value={view} onChange={(next) => setParams(viewParams(next))} />
        </div>}
        {content}
      </div>
    </AppShell>
  );
}
