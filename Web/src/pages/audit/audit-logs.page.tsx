import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '../../app/shell/app-shell';
import { AUDIT_CATEGORIES, auditCategory, auditEventLabel, auditNote, auditScope, CATEGORY_ICON, type AuditCategory } from './audit-text';
import { Facts, Overline, RowLink } from '../../components/collective/record-details';
import {
  Button,
  Collapsible,
  DataState,
  type DataStateKind,
  dataStateKindForError,
  Dialog,
  FilterChips,
  Icon,
  ICON,
  inputClass,
  Notice,
  PageHeader,
  SearchInput,
  Select,
  surfaceClass,
} from '../../components/ui';
import { fmtDateTime } from '../../lib/collective-text';
import { extractError } from '../../lib/format';
import { normalizeName } from '../../lib/product-text';
import { auditLogsService } from '../../services/audit-logs.service';
import { campaignsService } from '../../services/campaigns.service';
import { listUsers } from '../../services/users.service';
import type { AuditJsonValue, AuditLog, ListAuditLogsQuery } from '../../types/audit-logs';
import type { Campaign } from '../../types/campaigns';
import type { AdminUser } from '../../types/users';

type CategoryFilter = 'ALL' | AuditCategory;

const PAGE_SIZE = 50;
const TIME = new Intl.DateTimeFormat('es-BO', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const DAY = new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'short', year: 'numeric' });
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function daysAgoKey(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return dayKey(date);
}

function dayLabel(key: string, sample: Date, now: Date): string {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const text = DAY.format(sample);
  if (key === dayKey(now)) return `Hoy · ${text}`;
  if (key === dayKey(yesterday)) return `Ayer · ${text}`;
  return text;
}

function JsonBlock({ value }: { value: AuditJsonValue }) {
  if (value === null) return <p className="text-sm text-ink-muted">Sin datos registrados.</p>;
  return <pre className="max-h-64 overflow-auto rounded-control bg-ink p-3 text-xs leading-relaxed text-on-ink">{JSON.stringify(value, null, 2)}</pre>;
}

/**
 * Bitácora (`/audit-logs`, DIRECTIVA y ADMINISTRADOR; láminas 32 y 42, diálogo
 * 33.4). Acciones de `GET /audit-logs` por páginas de 50, agrupadas por día,
 * de lo más reciente a lo más antiguo.
 *
 * - Filtros del servidor: campaña, persona (incluidas las cuentas inactivas,
 *   H-28) y fechas. El filtro por tipo de acción se hace en el navegador sobre
 *   las filas recibidas (Convocatorias, Permisos, Catálogo, Campañas…), porque el
 *   servidor admite un solo `entityName` y «Permisos» abarca dos.
 * - Cada fila dice lo que pasó (`summary` del servidor), quién y dónde (la
 *   campaña o el ámbito). «Detalle» abre «Qué pasó» con la nota
 *   (`metadata.reason`) y, plegados, los datos técnicos.
 * - H-08: no se inventan filas para acciones que el servidor no registra
 *   (p. ej., generar un borrador). Desde D-01 el servidor registra los cambios
 *   de cuentas, de nombres equivalentes y del catálogo; «Tipo» da el texto de
 *   su código (`metadata.event`).
 */
export function AuditLogsPage() {
  const activeRequest = useRef<AbortController | null>(null);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const [filters, setFilters] = useState({ campaignId: '', actorUserId: '', from: '', to: '' });
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('ALL');
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ kind: DataStateKind; text: string } | null>(null);

  const query = useMemo<ListAuditLogsQuery>(
    () => ({
      campaignId: filters.campaignId || undefined,
      actorUserId: filters.actorUserId || undefined,
      from: filters.from ? new Date(`${filters.from}T00:00:00`).toISOString() : undefined,
      to: filters.to ? new Date(`${filters.to}T23:59:59.999`).toISOString() : undefined,
    }),
    [filters],
  );

  // Las opciones de los filtros se piden una vez; si fallan (p. ej. 403 en /users para Directiva), el filtro correspondiente se oculta.
  useEffect(() => {
    let alive = true;
    campaignsService
      .list()
      .then((data) => alive && setCampaigns(data))
      .catch(() => undefined);
    listUsers()
      .then((data) => alive && setUsers(data))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    const { signal } = controller;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setLoadMoreError(null);
    try {
      const rows = await auditLogsService.list({ ...query, limit: PAGE_SIZE + 1, offset: 0 }, signal);
      if (signal.aborted) return;
      const more = rows.length > PAGE_SIZE;
      const page = more ? rows.slice(0, PAGE_SIZE) : rows;
      setLogs(page);
      setHasMore(more);
      setNextOffset(page.length);
    } catch (err) {
      if (signal.aborted) return;
      setLogs([]);
      setHasMore(false);
      setNextOffset(0);
      setError({ kind: dataStateKindForError(err), text: extractError(err, 'No fue posible cargar la bitácora.') });
    } finally {
      if (!signal.aborted) {
        activeRequest.current = null;
        setLoading(false);
      }
    }
  }, [query]);

  const loadMore = async () => {
    if (activeRequest.current || !hasMore) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    const { signal } = controller;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const rows = await auditLogsService.list({ ...query, limit: PAGE_SIZE + 1, offset: nextOffset }, signal);
      if (signal.aborted) return;
      const more = rows.length > PAGE_SIZE;
      const page = more ? rows.slice(0, PAGE_SIZE) : rows;
      setLogs((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...page.filter((item) => !seen.has(item.id))];
      });
      setHasMore(more);
      setNextOffset((prev) => prev + page.length);
    } catch (err) {
      if (signal.aborted) return;
      setLoadMoreError(extractError(err, 'No fue posible cargar acciones anteriores.'));
    } finally {
      if (!signal.aborted) {
        activeRequest.current = null;
        setLoadingMore(false);
      }
    }
  };

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void refresh();
    });
    return () => {
      active = false;
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, [refresh]);

  const campaignNames = useMemo(() => new Map(campaigns.map((campaign) => [campaign.id, campaign.name])), [campaigns]);
  const userNames = useMemo(() => new Map(users.map((item) => [item.id, item.name])), [users]);
  const campaignOf = useCallback((log: AuditLog) => log.campaign?.name ?? (log.campaignId ? campaignNames.get(log.campaignId) ?? null : null), [campaignNames]);
  const actorOf = useCallback((log: AuditLog) => log.actor?.name ?? (log.actorUserId ? userNames.get(log.actorUserId) ?? null : null), [userNames]);

  const counts = useMemo(() => {
    const totals = new Map<AuditCategory, number>();
    logs.forEach((log) => totals.set(auditCategory(log), (totals.get(auditCategory(log)) ?? 0) + 1));
    return totals;
  }, [logs]);

  const searchTerm = normalizeName(search);
  const shown = useMemo(
    () =>
      logs.filter((log) => {
        if (category !== 'ALL' && auditCategory(log) !== category) return false;
        if (!searchTerm) return true;
        const fields = [log.summary, actorOf(log) ?? 'Sistema', auditScope(log, campaignOf(log)), auditEventLabel(log)];
        return fields.some((value) => value != null && normalizeName(value).includes(searchTerm));
      }),
    [logs, category, searchTerm, actorOf, campaignOf],
  );

  const groups = useMemo(() => {
    const now = new Date();
    const map = new Map<string, { label: string; rows: AuditLog[] }>();
    for (const log of shown) {
      const date = new Date(log.createdAt);
      const key = dayKey(date);
      const group = map.get(key) ?? { label: dayLabel(key, date, now), rows: [] };
      group.rows.push(log);
      map.set(key, group);
    }
    return [...map.entries()];
  }, [shown]);

  const setFilter = (field: keyof typeof filters, value: string) => setFilters((current) => ({ ...current, [field]: value }));
  const setDateRange = (days: number) => {
    const today = daysAgoKey(0);
    setFilters((current) => ({ ...current, from: daysAgoKey(days), to: today }));
  };
  const filtersActive = Object.values(filters).some(Boolean);
  const localFilterActive = category !== 'ALL' || Boolean(searchTerm);
  const categoryOptions = [
    { value: 'ALL' as const, label: 'Todas', count: loading || error ? undefined : logs.length },
    ...AUDIT_CATEGORIES.filter((option) => (counts.get(option.value) ?? 0) > 0 || option.value === category).map((option) => ({
      ...option,
      count: counts.get(option.value) ?? 0,
    })),
  ];

  return (
    <AppShell title="Bitácora" section="Sindicato">
      <div className="flex flex-col gap-5">
        <PageHeader
          showSynthetic={false}
          attachToHeader
          eyebrowPhoneOnly
          title="Bitácora"
          eyebrow="Lo que se hizo en la Web"
          subtitle={<span className="hidden lg:inline">Lo que se hizo en la Web, de lo más reciente a lo más antiguo.</span>}
          actions={
            <Button variant="secondary" icon={<Icon d={ICON.refresh} className="h-4 w-4" />} onClick={() => void refresh()} disabled={loading}>
              Actualizar
            </Button>
          }
        />

        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchInput
              id="audit-search"
              label="Buscar en la bitácora"
              value={search}
              onChange={setSearch}
              placeholder="Buscar en las acciones cargadas…"
              fieldClassName="w-full sm:max-w-md"
            />
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Atajos de fecha">
              <Button variant="ghost" size="sm" onClick={() => setDateRange(0)}>
                Hoy
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setDateRange(6)}>
                Últimos 7 días
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setDateRange(29)}>
                Últimos 30 días
              </Button>
              {(filters.from || filters.to) && (
                <Button variant="ghost" size="sm" onClick={() => setFilters((current) => ({ ...current, from: '', to: '' }))}>
                  Limpiar fechas
                </Button>
              )}
            </div>
          </div>
          <div className="lg:hidden">
            <FilterChips label="Tipo de acción" testId="audit-categories" value={category} onChange={setCategory} options={categoryOptions} />
          </div>
          <Button variant="ghost" size="sm" className="lg:hidden" aria-expanded={showFilters} aria-controls="audit-filters" onClick={() => setShowFilters((open) => !open)}>
            {showFilters ? 'Ocultar filtros' : `Más filtros${filtersActive ? ' (activos)' : ''}`}
          </Button>
          <div id="audit-filters" className={`${showFilters ? 'flex' : 'hidden'} flex-col gap-3 lg:flex lg:flex-row lg:flex-wrap lg:items-center`}>
            <Select id="audit-campaign" label="Campaña" hideLabel value={filters.campaignId} onChange={(event) => setFilter('campaignId', event.target.value)} fieldClassName="lg:w-64" className="rounded-full bg-surface font-semibold">
              <option value="">Todas las campañas</option>
              {campaigns.map((campaign) => (
                <option key={campaign.id} value={campaign.id}>
                  {campaign.name}
                </option>
              ))}
            </Select>
            {/* F10-SEC-02 (#45): sin filtro por agricultor; sólo se muestra si la cuenta tiene acceso a la lista de usuarios. */}
            {users.length > 0 && (
              <Select id="audit-actor" label="Persona" hideLabel value={filters.actorUserId} onChange={(event) => setFilter('actorUserId', event.target.value)} fieldClassName="lg:w-64" className="rounded-full bg-surface font-semibold">
                <option value="">Todas las personas</option>
                {users.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.isActive ? '' : ' (inactiva)'}
                  </option>
                ))}
              </Select>
            )}
            <div className="hidden lg:block">
              <Select id="audit-category" label="Tipo de acción" hideLabel value={category} onChange={(event) => setCategory(event.target.value as CategoryFilter)} fieldClassName="lg:w-60" className="rounded-full bg-surface font-semibold">
                {categoryOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.value === 'ALL' ? 'Todas las acciones' : option.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="audit-from" className="text-sm text-ink-muted">
                Desde
              </label>
              <span className="w-44">
                <input id="audit-from" className={`${inputClass} rounded-full bg-surface`} type="date" value={filters.from} max={filters.to || undefined} onChange={(event) => setFilter('from', event.target.value)} />
              </span>
              <label htmlFor="audit-to" className="text-sm text-ink-muted">
                hasta
              </label>
              <span className="w-44">
                <input id="audit-to" className={`${inputClass} rounded-full bg-surface`} type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => setFilter('to', event.target.value)} />
              </span>
            </div>
          </div>
        </div>

        {loading ? (
          <div className={surfaceClass}>
            <DataState state="loading" title="Cargando la bitácora…" skeletonRows={5} />
          </div>
        ) : error ? (
          <div className={surfaceClass}>
            <DataState state={error.kind} description={error.kind === 'offline' ? undefined : error.text} onRetry={error.kind === 'forbidden' ? undefined : () => void refresh()} testId="audit-error" />
          </div>
        ) : logs.length === 0 ? (
          <div className={surfaceClass}>
            <DataState
              state={filtersActive ? 'no-match' : 'empty'}
              title={filtersActive ? 'Sin acciones para estos filtros' : 'Sin acciones registradas'}
              description={filtersActive ? 'Ninguna acción registrada coincide con la campaña, la persona o las fechas elegidas.' : 'Todavía no hay acciones registradas por el servidor.'}
              onClearFilters={filtersActive ? () => setFilters({ campaignId: '', actorUserId: '', from: '', to: '' }) : undefined}
            />
          </div>
        ) : shown.length === 0 ? (
          <div className={surfaceClass}>
            <DataState
              state="no-match"
              description="Ninguna de las acciones cargadas coincide con la búsqueda o el tipo elegido."
              onClearFilters={
                localFilterActive
                  ? () => {
                      setCategory('ALL');
                      setSearch('');
                    }
                  : undefined
              }
            />
          </div>
        ) : (
          <div className="space-y-5" data-testid="audit-days">
            {groups.map(([key, group]) => (
              <section key={key} aria-labelledby={`day-${key}`} className="space-y-2.5">
                <Overline id={`day-${key}`}>{group.label}</Overline>
                <ul className={`${surfaceClass} divide-y divide-line overflow-hidden`}>
                  {group.rows.map((log) => {
                    const cat = auditCategory(log);
                    const actor = actorOf(log);
                    const scope = auditScope(log, campaignOf(log));
                    return (
                      <li key={log.id} className="flex min-w-0 items-start gap-4 px-5 py-3.5 sm:items-center sm:px-6" data-testid={`audit-${log.id}`} data-category={cat}>
                        <time dateTime={log.createdAt} className="w-12 shrink-0 pt-0.5 font-semibold tabular-nums text-ink sm:pt-0">
                          {TIME.format(new Date(log.createdAt))}
                        </time>
                        <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-control bg-sunken text-ink sm:inline-flex">
                          <Icon d={CATEGORY_ICON[cat]} className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-ink [overflow-wrap:anywhere] sm:font-medium">{log.summary ?? 'Acción registrada'}</p>
                          <p className="text-sm text-ink-muted [overflow-wrap:anywhere]">{[actor ?? 'Sistema', scope].filter(Boolean).join(' · ')}</p>
                        </div>
                        <RowLink className="shrink-0" onClick={() => setSelected(log)} aria-label={`Detalle: ${log.summary ?? 'acción registrada'}`}>
                          Detalle
                        </RowLink>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}

        {loadMoreError && <Notice kind="error">{loadMoreError}</Notice>}

        {!loading && !error && logs.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-muted" data-testid="audit-limit">
              {hasMore
                ? `Mostrando ${logs.length} acciones. Pulse «Cargar más acciones» para ver registros anteriores.`
                : `Mostrando todas las acciones encontradas (${logs.length}).`}
            </p>
            {hasMore && (
              <Button variant="secondary" onClick={() => void loadMore()} busy={loadingMore} data-testid="audit-load-more">
                Cargar más acciones
              </Button>
            )}
          </div>
        )}
      </div>

      {selected && (
        <Dialog title="Qué pasó" onClose={() => setSelected(null)} size="md" hideCloseButton footer={<Button onClick={() => setSelected(null)}>Cerrar</Button>}>
          <div className="space-y-4">
            <Facts
              rows={[
                ['Acción', selected.summary ?? 'Acción registrada'],
                ...(auditEventLabel(selected) ? ([['Tipo', auditEventLabel(selected)]] as [string, string][]) : []),
                ['Cuándo', fmtDateTime(selected.createdAt)],
                ['Quién', actorOf(selected) ?? 'Sistema'],
                ['Dónde', auditScope(selected, campaignOf(selected)) ?? '—'],
                ...(auditNote(selected) ? ([['Nota', auditNote(selected)]] as [string, string][]) : []),
              ]}
            />
            <Collapsible title="Ver datos técnicos" testId="audit-technical">
              <div className="space-y-3 px-5 py-4">
                <p className="text-sm text-ink-muted">
                  {selected.entityName}
                  {selected.entityId ? ` · ${selected.entityId}` : ''}
                </p>
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">Antes</p>
                  <JsonBlock value={selected.before} />
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">Después</p>
                  <JsonBlock value={selected.after} />
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">Metadatos</p>
                  <JsonBlock value={selected.metadata} />
                </div>
              </div>
            </Collapsible>
          </div>
        </Dialog>
      )}
    </AppShell>
  );
}
