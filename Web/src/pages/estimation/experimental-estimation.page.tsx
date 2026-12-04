import { useEffect, useRef, useState } from 'react';
import { useCampaign } from '../../app/campaign/use-campaign';
import { Button, Card, Notice, PageHeader } from '../../components/ui';
import { api } from '../../services/http/axios';
import type { Campaign } from '../../types/campaigns';

const LABELS = { forest: 'Random Forest', ses: 'SES', naive: 'Naïve' } as const;
type Model = keyof typeof LABELS;
type Predictions = Record<Model, number | null>;

interface Configuration {
  protocol: string;
  forest: { version: string; seed: number; trees: number; minimumTrainingExamples: number; maxDepth: number; minLeaf: number; features: string[] };
  baselineVersion: string;
}
interface Comparison {
  status: string;
  reason: string | null;
  predictions: Predictions;
  trainingExamples: number;
  sources: { ref: string; date: string; status: string; quantity: string | null; withdrawn: boolean; sealRef?: string | null; coverage: { status: string; linkedMembers?: number; membersInPublishedFigures?: number } }[];
}
interface SyntheticReport {
  configuration: Configuration;
  fixtureVersion: string;
  scenarios: {
    product: string; name: string; baseUnit: string; season: string; seed: string; rule: string;
    metrics: { method: Model; n: number; mae: number | null; wape: number | null }[];
    availability: { method: Model; available: number; opportunities: number; withObservation: number }[];
    cuts: (Comparison & { targetRef: string; cutoff: string; observed: number | null; evaluation: string })[];
  }[];
}
interface Inventory {
  dataset: string;
  fixtureVersion: string | null;
  configuration: Configuration;
  target: { name: string; season: string };
  products: { productRef: string; product: string; baseUnit?: string; comparison: Comparison | null; reason: string | null }[];
}

const numbers = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 3 });
const unitOf = (baseUnit: string) => baseUnit === 'G' ? 'kg' : 'L';
const amount = (value: number | null, baseUnit: string) => value === null ? '—' : numbers.format(value / 1000) + ' ' + unitOf(baseUnit);
const reasons: Record<string, string> = {
  TOO_FEW_LAG_WINDOWS: 'Historial insuficiente para Random Forest',
  SPAN_TOO_SHORT: 'Tramo comparable insuficiente',
  LAST_RELEVANT_CAMPAIGN_NOT_VERIFIED: 'La campaña anterior carece de consumo verificado',
  NO_COMPARABLE_CAMPAIGNS: 'Sin campañas anteriores comparables',
  COVERAGE_UNKNOWN: 'La cobertura del tramo no está identificada',
  PRODUCT_NOT_ESTIMABLE: 'Producto o unidad no elegible',
  MIXED_UNITS: 'Unidades incompatibles',
  CANONICAL_CHANGED_AFTER_SEAL: 'El producto canónico cambió después del cierre',
  UNSAFE_INTEGER: 'Magnitud fuera del intervalo numérico del bosque',
  NO_AS_OF_SNAPSHOT: 'Solo inventario histórico. Falta una instantánea de datos disponible en el corte.',
  EXPERIMENTAL_SERIES_LIMIT: 'La serie supera el límite del experimento',
};
function sourceStatus(source: Comparison['sources'][number]) {
  if (source.withdrawn) return 'Retirado';
  if (source.status === 'VERIFIED_CONSUMPTION') return 'Verificado';
  if (source.status === 'HIDDEN') return 'Oculto';
  return 'Sin registro';
}

function cutStatus(cut: SyntheticReport['scenarios'][number]['cuts'][number]) {
  if (cut.reason) return reasons[cut.reason] ?? cut.reason;
  return cut.evaluation === 'NO_OBSERVATION' ? 'Sin observado evaluable' : 'Evaluado';
}

function ModelInfo({ config }: Readonly<{ config: Configuration }>) {
  return <p className="text-sm text-ink-muted">
    {config.forest.version} · {config.forest.trees} árboles · semilla {config.forest.seed} · dos rezagos · mínimo {config.forest.minimumTrainingExamples} ejemplos · SES/naïve {config.baselineVersion}
  </p>;
}

function SyntheticResults({ report }: Readonly<{ report: SyntheticReport }>) {
  return <div className="space-y-3">
    <h2 className="text-xl font-bold">Evaluación con datos sintéticos</h2>
    <p>Reserva {report.fixtureVersion}. MAE y WAPE usan los mismos cortes evaluables para los tres métodos.</p>
    <ModelInfo config={report.configuration} />
    {report.scenarios.map((item) => <details key={item.product} className="rounded-lg border border-line p-3">
      <summary className="cursor-pointer font-semibold">{item.product} · {item.name} · {item.metrics[0]?.n ?? 0} cortes comparados</summary>
      <p className="my-2 text-sm">{item.season} · {item.rule} · semilla {item.seed}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr><th scope="col">Método</th><th scope="col">Disponible</th><th scope="col">Con observado</th><th scope="col">MAE</th><th scope="col">WAPE</th></tr></thead>
          <tbody>{item.metrics.map((row, index) => <tr key={row.method}>
            <th scope="row">{LABELS[row.method]}</th>
            <td>{item.availability[index]?.available}/{item.availability[index]?.opportunities}</td>
            <td>{item.availability[index]?.withObservation}</td>
            <td>{amount(row.mae, item.baseUnit)}</td>
            <td>{row.wape === null ? '—' : numbers.format(row.wape) + '%'}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="min-w-max w-full text-left text-sm">
          <thead><tr><th scope="col">Campaña objetivo</th><th scope="col">Observado</th><th scope="col">Random Forest</th><th scope="col">SES</th><th scope="col">Naïve</th><th scope="col">Motivo</th></tr></thead>
          <tbody>{item.cuts.map((cut) => <tr key={cut.targetRef}>
            <th scope="row">{cut.targetRef} · {cut.cutoff.slice(0, 10)}</th><td>{amount(cut.observed, item.baseUnit)}</td>
            <td>{amount(cut.predictions.forest, item.baseUnit)}</td><td>{amount(cut.predictions.ses, item.baseUnit)}</td><td>{amount(cut.predictions.naive, item.baseUnit)}</td>
            <td>{cutStatus(cut)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>)}
  </div>;
}

function InventoryResults({ inventory }: Readonly<{ inventory: Inventory }>) {
  return <div className="space-y-3">
    <h2 className="text-xl font-bold">{inventory.target.name} · {inventory.target.season}</h2>
    <p>{inventory.dataset === 'FICTIONAL_PRESENTATION' ? 'Datos ficticios de presentación' : 'Registros institucionales · procedencia empírica sin verificar'}{inventory.fixtureVersion && ' · ' + inventory.fixtureVersion}</p>
    <ModelInfo config={inventory.configuration} />
    {inventory.products.map((row) => {
      const comparison = row.comparison;
      return <details key={row.productRef} className="rounded-lg border border-line p-3">
        <summary className="cursor-pointer font-semibold">{row.product} · {row.reason ? reasons[row.reason] ?? row.reason : 'Predicción disponible'}</summary>
        {comparison && row.baseUnit && <>
          <p className="mt-2">{comparison.trainingExamples} ejemplos con rezagos</p>
          <dl className="my-2 flex flex-wrap gap-4">{Object.entries(comparison.predictions).map(([model, value]) =>
            <div key={model}><dt>{LABELS[model as Model]}</dt><dd>{amount(value, row.baseUnit!)}</dd></div>)}</dl>
          <ul className="space-y-1 text-sm">{comparison.sources.map((source) => <li key={source.ref}>
            {source.date.slice(0, 10)} · {sourceStatus(source)} · {amount(source.quantity === null ? null : Number(source.quantity), row.baseUnit!)}
            {source.coverage.status === 'IDENTIFIED' && ' · cobertura ' + source.coverage.membersInPublishedFigures + '/' + source.coverage.linkedMembers}
            {source.sealRef && <details><summary>Fuentes</summary><p className="break-all">Campaña {source.ref} · sello {source.sealRef}</p></details>}
          </li>)}</ul>
        </>}
      </details>;
    })}
  </div>;
}

export function ExperimentalEstimationView() {
  const { campaigns = [], activeCampaign } = useCampaign();
  const defaultCampaign = activeCampaign?.id ?? campaigns[0]?.id ?? '';
  return <ExperimentalQueries key={defaultCampaign} campaigns={campaigns} defaultCampaign={defaultCampaign} />;
}

function ExperimentalQueries({ campaigns, defaultCampaign }: Readonly<{ campaigns: Campaign[]; defaultCampaign: string }>) {
  const [campaign, setCampaign] = useState(defaultCampaign);
  const [report, setReport] = useState<SyntheticReport | null>(null);
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [problem, setProblem] = useState('');
  const [loading, setLoading] = useState(false);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  function selectCampaign(next: string) {
    pending.current?.abort();
    pending.current = null;
    setCampaign(next);
    setLoading(false);
    setReport(null);
    setInventory(null);
    setProblem('');
  }

  async function run(synthetic: boolean) {
    if (pending.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setReport(null);
    setInventory(null);
    setProblem('');
    setLoading(true);
    const path = synthetic ? 'synthetic' : `campaigns/${campaign}`;
    try {
      const { data } = await api.get<SyntheticReport | Inventory>(`/estimation-experimental/${path}`, { signal });
      if (signal.aborted) return;
      if (synthetic) setReport(data as SyntheticReport);
      else setInventory(data as Inventory);
    } catch {
      if (!signal.aborted) setProblem('No fue posible consultar el experimento para esta selección.');
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        if (!signal.aborted) setLoading(false);
      }
    }
  }

  return <div className="space-y-5">
    <PageHeader title="Estimación experimental" subtitle="Comparación de Random Forest, SES y naïve. Las cifras se consultan por separado de la planificación de compras." />
    <Card className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1">
          <span>Campaña para el inventario</span>
          <select className="rounded-lg border border-line p-2" value={campaign} onChange={(event) => selectCampaign(event.target.value)}>
            {campaigns.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
        <Button disabled={!campaign || loading} onClick={() => void run(false)}>Consultar campaña</Button>
        <Button variant="secondary" disabled={loading} onClick={() => void run(true)}>Ejecutar evaluación sintética</Button>
      </div>
      {loading && <output>Consultando el experimento…</output>}
      {problem && <Notice kind="error">{problem}</Notice>}
      {report && <SyntheticResults report={report} />}
      {inventory && <InventoryResults inventory={inventory} />}
    </Card>
  </div>;
}
