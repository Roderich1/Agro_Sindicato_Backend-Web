import axios from 'axios';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, DataState, FilterChips, Notice, PageHeader, SearchInput, SegmentedControl, surfaceClass } from '../components/ui';
import { isCollectiveRole } from '../lib/navigation';
import { notifyIdentificationChanged, useIdentificationInbox } from '../contexts/identification-pending';
import { useRefreshResource } from '../hooks/use-refresh-resource';
import { useVisibleRefresh } from '../hooks/use-visible-refresh';
import { useAuth } from '../hooks/use-auth';
import { collectiveError } from '../lib/collective-text';
import { normalizeName } from '../lib/product-text';
import { identificationService } from '../services/identification.service';
import type { IdentificationRequest } from '../types/identification';
import { hasCurrentClarificationResponse, type ListTab } from './product-identification/identification.constants';
import { IdentifiedItem, PendingItem } from './product-identification/identification-list';
import { RequestPanel } from './product-identification/identification-request-panel';
import { CorrectionPanel } from './product-identification/identification-secondary-panels';

type IdentificationFilter = 'ALL' | 'L' | 'KG' | 'RESPONSE';

const PENDING_FILTERS: { value: IdentificationFilter; label: string }[] = [
  { value: 'ALL', label: 'Todas' },
  { value: 'L', label: 'Litros' },
  { value: 'KG', label: 'Kilogramos' },
  { value: 'RESPONSE', label: 'Con respuesta' },
];

const IDENTIFIED_FILTERS: { value: Exclude<IdentificationFilter, 'RESPONSE'>; label: string }[] = [
  { value: 'ALL', label: 'Todas' },
  { value: 'L', label: 'Litros' },
  { value: 'KG', label: 'Kilogramos' },
];

function matchesRequest(request: IdentificationRequest, query: string, filter: IdentificationFilter): boolean {
  if (filter === 'L' || filter === 'KG') {
    if (request.unit !== filter) return false;
  } else if (filter === 'RESPONSE') {
    if (!hasCurrentClarificationResponse(request)) return false;
  }
  const wanted = normalizeName(query);
  if (!wanted) return true;
  return [request.local_name, request.active_ingredient, request.resolution?.product_name].some(
    (value) => value != null && normalizeName(value).includes(wanted),
  );
}

/**
 * Catálogo → Por identificar (E1 §6; láminas 23, 24, 47 y el diálogo 33.5).
 * Lista los productos que los agricultores reportaron desde el teléfono y que
 * todavía no corresponden a un producto del catálogo. La Directiva o el
 * Administrador elige una solicitud y decide: identificarla con un producto
 * existente (`link`), crear el producto colectivo (`create-product`) o dejarla
 * pendiente con una nota (`defer`), siempre con motivo y confirmación. En «Ya
 * identificados», «Corregir identificación» usa `link` sobre la solicitud ya
 * identificada (evento `RELINKED`, H-01); no hay «volver a pendiente» (E1-P3).
 *
 * Reglas que no cambian:
 * - Las sugerencias del servidor son sólo sugerencias (RN-29): ninguna viene
 *   elegida y nada se vincula por parecido.
 * - No se muestra quién reportó (E1-D5, H-20): la API no lo envía.
 * - La foto se pide como blob con la sesión, sólo al pulsar «Ver la foto», y
 *   su URL local se revoca al cerrar (E1-D8).
 * - El agricultor confirma el vínculo en su aplicación (E1-D4): la
 *   identificación no cambia su inventario ni sus compras.
 * - «Ya identificados» se consulta al abrirla por primera vez.
 * - Tras cada decisión se avisa al armazón (`notifyIdentificationChanged`, U.5)
 *   para que la insignia «Por identificar» vuelva a contar.
 */
const readPending = (signal: AbortSignal) => identificationService.list('PENDING', signal);
const readLinked = (signal: AbortSignal) => identificationService.list('LINKED', signal);

type ViewProps = { headingLevel?: 1 | 2; nav?: ReactNode };

export function ProductIdentificationView(props: ViewProps) {
  const { user } = useAuth();
  const scope = JSON.stringify([user?.id, user?.tenantId, user?.role]);
  return <IdentificationView key={scope} scope={scope} {...props} />;
}

function IdentificationView({ headingLevel = 1, nav, scope }: ViewProps & { scope: string }) {
  const { user } = useAuth();
  const [message, setMessage] = useState<string | null>(null);
  const [tab, setTab] = useState<ListTab>('pendientes');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<IdentificationFilter>('ALL');
  const [selection, setSelection] = useState<IdentificationRequest | null>(null);
  const [correcting, setCorrecting] = useState<IdentificationRequest | null>(null);
  const [linkedRequested, setLinkedRequested] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const shared = useIdentificationInbox();
  const allowed = isCollectiveRole(user?.role);
  const local = useRefreshResource(shared || !allowed ? null : scope, readPending);
  const { data: requests, error: pendingError, refresh } = shared ?? local;
  const { data: linked, error: linkedError, refresh: refreshLinked } = useRefreshResource(
    linkedRequested ? scope : null,
    readLinked,
  );
  const error = pendingError && !requests ? {
    message: collectiveError(pendingError, 'No fue posible cargar los productos por identificar.'),
    forbidden: axios.isAxiosError(pendingError) && pendingError.response?.status === 403,
  } : null;

  const refreshVisible = useCallback(() => {
    void refresh();
    if (tab === 'identificados') void refreshLinked();
  }, [refresh, refreshLinked, tab]);
  useVisibleRefresh(refreshVisible, allowed);
  const usesSharedInbox = Boolean(shared);
  useEffect(() => {
    if (usesSharedInbox) void Promise.resolve().then(() => refresh());
  }, [usesSharedInbox, refresh]);

  const openTab = (next: ListTab) => {
    setTab(next);
    setMessage(null);
    if (next === 'identificados') {
      setLinkedRequested(true);
      if (filter === 'RESPONSE') setFilter('ALL');
    }
  };

  const clearFilters = () => {
    setQuery('');
    setFilter('ALL');
    setSelection(null);
  };

  /** Elegir una solicitud lleva el foco a su panel (en teléfono, el panel está debajo de la lista). */
  const focusPanel = () => {
    window.requestAnimationFrame(() => {
      const node = panelRef.current;
      if (!node) return;
      // En escritorio el panel ya está a la vista, al lado de la lista: sólo se mueve el foco.
      const wide = window.matchMedia?.('(min-width: 1024px)').matches ?? false;
      if (!wide) node.scrollIntoView?.({ block: 'start' });
      node.focus({ preventScroll: true });
    });
  };

  const select = (request: IdentificationRequest) => {
    setSelection(request);
    setMessage(null);
    focusPanel();
  };

  const startCorrection = (request: IdentificationRequest) => {
    setCorrecting(request);
    setMessage(null);
    focusPanel();
  };

  const done = async (text: string) => {
    setMessage(text);
    setCorrecting(null);
    notifyIdentificationChanged();
    const list = await refresh(!shared);
    if (list && selection && !list.some((request) => request.id === selection.id)) setSelection(null);
    if (linkedRequested) await refreshLinked(true);
  };

  const pending = requests ?? [];
  const visiblePending = pending.filter((request) => matchesRequest(request, query, filter));
  const visibleLinked = (linked ?? []).filter((request) => matchesRequest(request, query, filter === 'RESPONSE' ? 'ALL' : filter));
  const attended = Boolean(selection && requests && !pending.some((request) => request.id === selection.id));
  const selected = attended ? selection : visiblePending.find((request) => request.id === selection?.id) ?? visiblePending[0] ?? null;
  useEffect(() => {
    if (!selection && selected) {
      void Promise.resolve().then(() => setSelection((previous) => previous ?? selected));
    }
  }, [selection, selected]);
  const showFilters = tab === 'pendientes' ? pending.length > 0 : (linked?.length ?? 0) > 0;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        showSynthetic={false}
        attachToHeader
        eyebrowPhoneOnly
        headingLevel={headingLevel}
        title="Por identificar"
        eyebrow={user?.tenant?.name ? `Catálogo · ${user.tenant.name}` : 'Catálogo'}
        subtitle="Productos reportados desde el teléfono que aún no están en el catálogo. El agricultor confirma el vínculo en su aplicación antes de que cambie su inventario."
      />
      {nav}
      {Boolean(pendingError) && requests && <Notice kind="warn" compact>No se pudo actualizar la lista. Se muestran los últimos datos disponibles.</Notice>}
      {message && <Notice kind="ok">{message}</Notice>}
      {error && (
        <div className={surfaceClass}>
          <DataState
            compact
            state={error.forbidden ? 'forbidden' : 'error'}
            description={error.message}
            onRetry={error.forbidden ? undefined : refreshVisible}
            testId="identification-error"
          />
        </div>
      )}
      {!requests && !error && (
        <div className={surfaceClass}>
          <DataState state="loading" compact testId="identification-loading" />
        </div>
      )}

      {requests && !error && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <SegmentedControl
              label="Lista"
              hideLabel
              testId="identification-tabs"
              value={tab}
              onChange={openTab}
              options={[
                { value: 'pendientes', label: `Pendientes (${requests.length})` },
                { value: 'identificados', label: linked ? `Ya identificados (${linked.length})` : 'Ya identificados' },
              ]}
            />
            <Button variant="secondary" onClick={refreshVisible}>Actualizar</Button>
          </div>

          {showFilters && (
            <div className="flex flex-wrap items-center gap-3" data-testid="identification-filters">
              <SearchInput
                id="identification-search"
                label="Buscar solicitud"
                placeholder="Buscar por nombre o ingrediente…"
                value={query}
                onChange={(value) => {
                  setQuery(value);
                  setSelection(null);
                }}
                autoComplete="off"
                enterKeyHint="search"
                inputMode="search"
                fieldClassName="w-full min-w-0 sm:w-72"
              />
              {tab === 'pendientes' ? (
                <FilterChips label="Filtrar pendientes" testId="identification-unit-filter" options={PENDING_FILTERS} value={filter} onChange={(value) => { setFilter(value); setSelection(null); }} />
              ) : (
                <FilterChips
                  label="Filtrar identificados"
                  testId="identification-unit-filter"
                  options={IDENTIFIED_FILTERS}
                  value={filter === 'RESPONSE' ? 'ALL' : filter}
                  onChange={setFilter}
                />
              )}
            </div>
          )}

          {tab === 'pendientes' ? (
            requests.length === 0 && !attended ? (
              <div className={surfaceClass}>
                <DataState state="empty" compact title="Nada pendiente" description="No hay productos por identificar." testId="identification-empty" />
              </div>
            ) : visiblePending.length === 0 && !attended ? (
              <div className={surfaceClass}>
                <DataState
                  state="no-match"
                  compact
                  description={`Ninguna solicitud pendiente coincide con el filtro aplicado${query.trim() ? ` («${query.trim()}»)` : ''}.`}
                  onClearFilters={clearFilters}
                />
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                <div className={`${surfaceClass} min-w-0 p-2`}>
                  <ul className="flex gap-2 overflow-x-auto pb-0.5" aria-label="Solicitudes pendientes">
                    {visiblePending.map((request) => (
                      <PendingItem key={request.id} request={request} selected={selected?.id === request.id} onSelect={() => select(request)} />
                    ))}
                  </ul>
                </div>
                {selected && (
                  <section
                    ref={panelRef}
                    tabIndex={-1}
                    aria-label={`Identificar «${selected.local_name}»`}
                    className={`${surfaceClass} min-w-0 scroll-mt-4 px-5 py-6 focus:outline-none focus-visible:outline-2 sm:px-8`}
                    data-testid="identification-panel"
                  >
                    <RequestPanel key={selected.id} request={selected} attended={attended} onDismiss={() => setSelection(null)} onDone={(text) => void done(text)} />
                  </section>
                )}
              </div>
            )
          ) : (
            <div className={`grid items-start gap-5 ${correcting ? 'lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]' : 'grid-cols-1'}`}>
              <div className={`${surfaceClass} min-w-0 overflow-hidden`} data-testid="identified">
                {linkedError ? (
                  <DataState compact state="error" description={collectiveError(linkedError, 'No fue posible cargar los productos identificados.')} onRetry={() => void refreshLinked()} />
                ) : !linked ? (
                  <DataState compact state="loading" />
                ) : linked.length === 0 ? (
                  <DataState compact state="empty" title="Ninguno identificado" description="Todavía no se identificó ningún producto reportado." />
                ) : visibleLinked.length === 0 ? (
                  <DataState
                    compact
                    state="no-match"
                    description={`Ningún producto identificado coincide con el filtro aplicado${query.trim() ? ` («${query.trim()}»)` : ''}.`}
                    onClearFilters={clearFilters}
                  />
                ) : (
                  <ul className="divide-y divide-line" aria-label="Solicitudes identificadas">
                    {visibleLinked.map((request) => (
                      <IdentifiedItem key={request.id} request={request} active={correcting?.id === request.id} onCorrect={() => startCorrection(request)} />
                    ))}
                  </ul>
                )}
              </div>
              {correcting && (
                <section
                  ref={panelRef}
                  tabIndex={-1}
                  aria-label="Corregir la identificación"
                  className={`${surfaceClass} min-w-0 scroll-mt-4 px-5 py-6 focus:outline-none focus-visible:outline-2 sm:px-7 lg:sticky lg:top-6`}
                  data-testid="correction-panel"
                >
                  <CorrectionPanel key={correcting.id} request={correcting} onCancel={() => setCorrecting(null)} onDone={(text) => void done(text)} />
                </section>
              )}
            </div>
          )}
          <p className="text-sm text-ink-muted">No se muestra qué agricultor envió cada nombre. El motivo y el historial de cada decisión se conservan.</p>
        </>
      )}
    </div>
  );
}
