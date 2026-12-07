import type { BaseUnit } from '../../lib/quantity';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { DataState, FilterChips, ICON, Icon, Notice, SearchInput, Select } from '../../components/ui';
import { collectiveError, fmtDateTime } from '../../lib/collective-text';
import { MAX_CALL_PRODUCTS, referenceText } from './joint-purchase-call-text';
import { normalizeName } from '../../lib/product-text';
import { presentationUnit } from '../../lib/quantity';
import { collectiveService } from '../../services/collective.service';
import type { CatalogEntry, Proposal, ProposalSummary } from '../../types/collective';

type SelectedProductRenderer = (productRef: string, name: string, unit: BaseUnit) => ReactNode;

type PickerUnitFilter = 'ALL' | 'L' | 'KG';

const UNIT_FILTERS: { value: PickerUnitFilter; label: string }[] = [
  { value: 'ALL', label: 'Todas' },
  { value: 'L', label: 'Litros' },
  { value: 'KG', label: 'Kilogramos' },
];

export function FieldError({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <p id={id} className="flex items-start gap-1.5 text-xs font-semibold leading-relaxed text-danger-ink" role="alert">
      <Icon d={ICON.alert} className="mt-px h-4 w-4" />
      <span>{text}</span>
    </p>
  );
}

/** «Herbicida DEMO · L» / «Urea DEMO · kg» (láminas 15.1 y 45). */
function unitShort(unit: 'L' | 'KG' | string): string {
  return unit === 'KG' ? 'kg' : unit;
}

const LIST_BOX = 'max-h-72 divide-y divide-line overflow-y-auto rounded-field border border-line bg-surface px-4';
const CHECK_ROW = 'flex min-h-12 cursor-pointer items-center gap-3 py-2.5 text-base text-ink';
const CHECK_BOX = 'h-5 w-5 shrink-0 cursor-pointer rounded-[5px] accent-ink';

function toggle<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

/** Catálogo colectivo: sólo productos activos, en L o KG y principales. */
export function CatalogPicker({ selected, onChange, renderSelected }: {
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  renderSelected: SelectedProductRenderer;
}) {
  const [catalog, setCatalog] = useState<CatalogEntry[] | null>(null);
  const [aliases, setAliases] = useState<Set<string> | null>(null);
  const [aliasesFailed, setAliasesFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [unit, setUnit] = useState<PickerUnitFilter>('ALL');

  const load = useCallback(async () => {
    try {
      const [entries, associations] = await Promise.all([
        collectiveService.catalog(),
        collectiveService.associations().catch(() => null),
      ]);
      setCatalog(Array.isArray(entries) ? entries : []);
      if (associations && Array.isArray(associations.current)) {
        setAliases(new Set(associations.current.map((association) => association.product_ref)));
        setAliasesFailed(false);
      } else {
        setAliases(new Set());
        setAliasesFailed(true);
      }
      setError(null);
    } catch (err) {
      setError(collectiveError(err, 'No fue posible cargar el catálogo.'));
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const eligible = useMemo(
    () =>
      (catalog ?? []).filter(
        (entry) => entry.is_active && (entry.base_unit === 'ML' || entry.base_unit === 'G') && !aliases?.has(entry.product_ref),
      ),
    [catalog, aliases],
  );
  const wanted = normalizeName(query);
  const shown = eligible.filter((entry) => {
    if (unit !== 'ALL' && presentationUnit(entry.base_unit!) !== unit) return false;
    if (wanted && !normalizeName(entry.product_name).includes(wanted)) return false;
    return true;
  });

  if (error) return <DataState compact state="error" description={error} onRetry={() => void load()} />;
  if (!catalog) return <DataState compact state="loading" />;
  return (
    <div className="space-y-3">
      {aliasesFailed && (
        <Notice kind="warn" compact>
          No se pudo comprobar qué productos son denominaciones asociadas; el servidor lo valida al guardar.
        </Notice>
      )}
      {eligible.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            label="Buscar producto"
            placeholder="Buscar producto…"
            value={query}
            onChange={setQuery}
            autoComplete="off"
            fieldClassName="min-w-0 flex-1 basis-48"
          />
          <FilterChips label="Filtrar catálogo por unidad" testId="catalog-picker-unit" options={UNIT_FILTERS} value={unit} onChange={setUnit} />
        </div>
      )}
      {eligible.length === 0 ? (
        <DataState compact state="empty" title="Sin productos disponibles" description="El catálogo no tiene productos activos en L o KG." />
      ) : shown.length === 0 ? (
        <DataState
          compact
          state="no-match"
          description="Ningún producto coincide con el filtro aplicado."
          onClearFilters={() => {
            setQuery('');
            setUnit('ALL');
          }}
        />
      ) : (
        <ul className={LIST_BOX} aria-label="Productos del catálogo">
          {shown.map((entry) => (
            <li key={entry.product_ref}>
              <label className={CHECK_ROW}>
                <input type="checkbox" className={CHECK_BOX} checked={selected.has(entry.product_ref)} onChange={() => onChange(toggle(selected, entry.product_ref))} />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {entry.product_name} · {unitShort(presentationUnit(entry.base_unit!))}
                </span>
              </label>
              {selected.has(entry.product_ref) && renderSelected(entry.product_ref, entry.product_name, entry.base_unit!)}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-ink-muted">
        {selected.size === 1 ? '1 producto elegido' : `${selected.size} productos elegidos`} (máximo {MAX_CALL_PRODUCTS}). Sólo productos activos del catálogo, en L o kg, que no sean
        nombres equivalentes de otro producto.
      </p>
    </div>
  );
}

/** Líneas de un borrador de propuesta de la campaña. */
export function ProposalPicker({
  campaignId,
  proposalId,
  onProposalId,
  proposal,
  onProposal,
  selected,
  onChange,
  renderSelected,
}: {
  campaignId: string;
  proposalId: string;
  onProposalId: (id: string) => void;
  proposal: Proposal | null;
  onProposal: (proposal: Proposal | null) => void;
  selected: Set<number>;
  onChange: (next: Set<number>) => void;
  renderSelected: SelectedProductRenderer;
}) {
  const [drafts, setDrafts] = useState<ProposalSummary[] | null>(null);
  const [draftsError, setDraftsError] = useState<string | null>(null);
  const [linesError, setLinesError] = useState<string | null>(null);
  const [proposalAttempt, setProposalAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [unit, setUnit] = useState<PickerUnitFilter>('ALL');

  const loadDrafts = useCallback(async () => {
    try {
      const list = await collectiveService.proposals(campaignId);
      setDrafts(Array.isArray(list) ? list : []);
      setDraftsError(null);
    } catch (err) {
      setDraftsError(collectiveError(err, 'No fue posible cargar los borradores de compra.'));
    }
  }, [campaignId]);

  useEffect(() => {
    let current = true;
    async function loadProposal() {
      if (!current) return;
      onProposal(null);
      setLinesError(null);
      if (!proposalId) return;
      try {
        const shown = await collectiveService.proposal(proposalId);
        if (current) onProposal(shown);
      } catch (err) {
        if (current) setLinesError(collectiveError(err, 'No fue posible abrir el borrador de compra.'));
      }
    }
    void Promise.resolve().then(loadProposal);
    return () => { current = false; };
  }, [campaignId, proposalId, onProposal, proposalAttempt]);

  useEffect(() => {
    void Promise.resolve().then(loadDrafts);
  }, [loadDrafts]);

  if (draftsError) return <DataState compact state="error" description={draftsError} onRetry={() => void loadDrafts()} />;
  if (!drafts) return <DataState compact state="loading" />;
  if (drafts.length === 0)
    return (
      <DataState
        compact
        state="empty"
        title="Sin borradores de compra"
        description="Esta campaña no tiene borradores de compra. Genere uno en «Borrador de compra» o elija productos del catálogo."
      />
    );
  return (
    <div className="space-y-3">
      <Select id="call-proposal" label="Borrador de compra" value={proposalId} onChange={(event) => onProposalId(event.target.value)}>
        <option value="">Seleccione…</option>
        {drafts.map((draft) => (
          <option key={draft.proposal_ref} value={draft.proposal_ref}>
            Generado el {fmtDateTime(draft.generated_at)} · {draft.line_count} {draft.line_count === 1 ? 'línea' : 'líneas'}
          </option>
        ))}
      </Select>
      <p className="text-xs text-ink-muted" data-testid="proposal-reference-note">
        La cifra de cada línea es la necesidad declarada en el borrador, sólo como referencia: no es una cantidad comprometida.
      </p>
      {linesError ? (
        <DataState compact state="error" description={linesError} onRetry={() => setProposalAttempt((attempt) => attempt + 1)} />
      ) : proposalId && !proposal ? (
        <DataState compact state="loading" />
      ) : proposal ? (
        proposal.lines.length === 0 ? (
          <DataState compact state="empty" title="Sin líneas" description="El borrador elegido no tiene líneas." />
        ) : (
          <ProposalLinesList
            lines={proposal.lines}
            selected={selected}
            onChange={onChange}
            query={query}
            onQuery={setQuery}
            unit={unit}
            onUnit={setUnit}
            renderSelected={renderSelected}
          />
        )
      ) : null}
      {proposal && proposal.lines.length > 0 && (
        <p className="text-xs text-ink-muted">
          {selected.size === 1 ? '1 producto elegido' : `${selected.size} productos elegidos`} (máximo {MAX_CALL_PRODUCTS}).
        </p>
      )}
    </div>
  );
}

function ProposalLinesList({
  lines,
  selected,
  onChange,
  query,
  onQuery,
  unit,
  onUnit,
  renderSelected,
}: {
  lines: Proposal['lines'];
  selected: Set<number>;
  onChange: (next: Set<number>) => void;
  query: string;
  onQuery: (value: string) => void;
  unit: PickerUnitFilter;
  onUnit: (value: PickerUnitFilter) => void;
  renderSelected: SelectedProductRenderer;
}) {
  const wanted = normalizeName(query);
  const shown = lines.filter((line) => {
    if (unit !== 'ALL' && line.presentation_unit !== unit) return false;
    if (wanted && !normalizeName(line.product_name).includes(wanted)) return false;
    return true;
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          label="Buscar en el borrador"
          placeholder="Buscar producto en el borrador…"
          value={query}
          onChange={onQuery}
          autoComplete="off"
          fieldClassName="min-w-0 flex-1 basis-48"
        />
        <FilterChips label="Filtrar borrador por unidad" testId="proposal-picker-unit" options={UNIT_FILTERS} value={unit} onChange={onUnit} />
      </div>
      {shown.length === 0 ? (
        <DataState
          compact
          state="no-match"
          description="Ninguna línea del borrador coincide con el filtro aplicado."
          onClearFilters={() => {
            onQuery('');
            onUnit('ALL');
          }}
        />
      ) : (
        <ul className={LIST_BOX} aria-label="Líneas del borrador de compra">
          {shown.map((line) => (
            <li key={line.position} data-testid={`proposal-line-${line.position}`}>
              <label className={`${CHECK_ROW} items-start`}>
                <input type="checkbox" className={`${CHECK_BOX} mt-0.5`} checked={selected.has(line.position)} onChange={() => onChange(toggle(selected, line.position))} />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {line.product_name} · {unitShort(line.presentation_unit)}
                  <span className="block text-xs text-ink-muted">{referenceText(line, line.base_unit)}</span>
                </span>
              </label>
              {selected.has(line.position) && renderSelected(line.product_ref, line.product_name, line.base_unit)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
