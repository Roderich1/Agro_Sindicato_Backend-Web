import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCampaign } from '../../app/campaign/use-campaign';
import { api } from '../../services/http/axios';
import { CAMPAIGN } from '../../test/render';
import { ExperimentalEstimationView } from './experimental-estimation.page';

vi.mock('../../app/campaign/use-campaign', () => ({ useCampaign: vi.fn() }));
vi.mock('../../services/http/axios', () => ({ api: { get: vi.fn() } }));

const FIRST = { ...CAMPAIGN, name: 'Verano sintético' };
const SECOND = { ...CAMPAIGN, id: 'winter', name: 'Invierno sintético' };
const INVENTORY_URL = '/estimation-experimental/campaigns/';
const syntheticUrl = '/estimation-experimental/synthetic';
const configuration = {
  protocol: 'RF-ROLLING/1', baselineVersion: 'F12-EST-04/1',
  forest: { version: 'RF-CART/1', seed: 42, trees: 64, minimumTrainingExamples: 6, maxDepth: 4, minLeaf: 2, features: ['lag_1', 'lag_2'] },
};
const sources = [
  { ref: 'zero', sealRef: 'seal-zero', date: '2022-12-01', status: 'VERIFIED_CONSUMPTION', quantity: '0', withdrawn: false, coverage: { status: 'IDENTIFIED', linkedMembers: 5, membersInPublishedFigures: 3 } },
  { ref: 'withdrawn', date: '2023-12-01', status: 'HIDDEN', quantity: null, withdrawn: true, coverage: { status: 'UNKNOWN' } },
  { ref: 'hidden', date: '2024-12-01', status: 'HIDDEN', quantity: null, withdrawn: false, coverage: { status: 'UNKNOWN' } },
  { ref: 'missing', date: '2025-12-01', status: 'NO_RECORD', quantity: null, withdrawn: false, coverage: { status: 'UNKNOWN' } },
];
const comparison = {
  status: 'INSUFFICIENT_DATA', reason: 'TOO_FEW_LAG_WINDOWS', predictions: { forest: null, ses: 2200, naive: 0 },
  trainingExamples: 2, sources,
};
const inventory = (name = FIRST.name) => ({
  configuration, dataset: 'FICTIONAL_PRESENTATION', fixtureVersion: 'Carga ficticia', target: { name, season: 'VERANO' },
  products: [{ productRef: 'urea', product: 'Urea', baseUnit: 'G', reason: comparison.reason, comparison }],
});

const queryCampaign = () => fireEvent.click(screen.getByRole('button', { name: 'Consultar campaña' }));
const querySynthetic = () => fireEvent.click(screen.getByRole('button', { name: 'Ejecutar evaluación sintética' }));

function delayedReply() {
  let resolve!: (result: { data: ReturnType<typeof inventory> }) => void;
  const promise = new Promise<Parameters<typeof resolve>[0]>((complete) => { resolve = complete; });
  return { promise, resolve };
}

describe('Estimación experimental', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset();
    vi.mocked(useCampaign).mockReturnValue({
      campaigns: [FIRST, SECOND], activeCampaign: FIRST, isLoading: false, error: null,
      refreshActiveCampaign: async () => undefined, hasActiveCampaign: true,
    });
  });
  afterEach(cleanup);

  it('consulta un inventario y distingue procedencia, unidades, ceros y fuentes ocultas o ausentes', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: inventory() });
    render(<ExperimentalEstimationView />);
    expect(api.get).not.toHaveBeenCalled();
    queryCampaign();
    expect(await screen.findByRole('heading', { name: 'Verano sintético · VERANO' })).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith(INVENTORY_URL + FIRST.id, { signal: expect.any(AbortSignal) });
    expect(screen.getByText(/Datos ficticios de presentación · Carga ficticia/)).toBeTruthy();
    expect(screen.getByText(/RF-CART\/1.*semilla 42.*F12-EST-04\/1/)).toBeTruthy();
    const urea = screen.getByText(/Urea · Historial insuficiente para Random Forest/).closest('details')!;
    expect(within(urea).getByText('Random Forest').nextElementSibling?.textContent).toBe('—');
    expect(within(urea).getByText('SES').nextElementSibling?.textContent).toBe('2,2 kg');
    expect(within(urea).getByText('Naïve').nextElementSibling?.textContent).toBe('0 kg');
    expect(within(urea).getByText(/Verificado · 0 kg · cobertura 3\/5/)).toBeTruthy();
    expect(within(urea).getByText(/Retirado · —/)).toBeTruthy();
    expect(within(urea).getByText(/Oculto · —/)).toBeTruthy();
    expect(within(urea).getByText(/Sin registro · —/)).toBeTruthy();
    expect(within(urea).getByText(/Campaña zero · sello seal-zero/)).toBeTruthy();
  });

  it('presenta los tres métodos y sus métricas en la ejecución sintética', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: {
      configuration, fixtureVersion: 'RESERVA/1', scenarios: [{
        product: 'S1', name: 'Escenario ficticio', baseUnit: 'ML', season: 'Sintética', seed: '12', rule: 'estable',
        metrics: [{ method: 'forest', n: 1, mae: 500, wape: 10 }, { method: 'ses', n: 1, mae: 800, wape: 16 }, { method: 'naive', n: 1, mae: 0, wape: 0 }],
        availability: [{ method: 'forest', available: 1, opportunities: 2, withObservation: 1 }, { method: 'ses', available: 2, opportunities: 2, withObservation: 1 }, { method: 'naive', available: 2, opportunities: 2, withObservation: 1 }],
        cuts: [{ ...comparison, targetRef: 'corte-sintético', cutoff: '2026-01-01T00:00:00Z', observed: 0, evaluation: 'METHOD_UNAVAILABLE' }],
      }],
    } });
    render(<ExperimentalEstimationView />);
    querySynthetic();
    expect(await screen.findByRole('heading', { name: 'Evaluación con datos sintéticos' })).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith(syntheticUrl, { signal: expect.any(AbortSignal) });
    expect(screen.getByText(/Reserva RESERVA\/1/)).toBeTruthy();
    const [metrics, cuts] = screen.getAllByRole('table', { hidden: true });
    const forest = within(metrics).getByRole('rowheader', { name: 'Random Forest', hidden: true }).closest('tr')!;
    expect(forest.textContent).toMatch(/1\/2.*0,5 L.*10%/);
    expect(within(metrics).getByRole('rowheader', { name: 'SES', hidden: true })).toBeTruthy();
    expect(within(metrics).getByRole('rowheader', { name: 'Naïve', hidden: true })).toBeTruthy();
    expect(within(cuts).getByText(/corte-sintético/)).toBeTruthy();
    expect(within(cuts).getByText('Historial insuficiente para Random Forest')).toBeTruthy();
  });

  it('indica la carga, evita duplicados y permite reintentar un error', async () => {
    let fail!: (error: Error) => void;
    vi.mocked(api.get).mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
    vi.mocked(api.get).mockResolvedValueOnce({ data: inventory() });
    render(<ExperimentalEstimationView />);
    queryCampaign();
    expect(screen.getByRole('status').textContent).toContain('Consultando el experimento');
    queryCampaign();
    querySynthetic();
    expect(api.get).toHaveBeenCalledTimes(1);
    await act(async () => { fail(new Error('fallo sintético')); });
    expect(await screen.findByText(/No fue posible consultar el experimento/)).toBeTruthy();
    queryCampaign();
    expect(await screen.findByRole('heading', { name: /Verano sintético/ })).toBeTruthy();
    expect(screen.queryByText(/No fue posible consultar/)).toBeNull();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('cancela la consulta al cambiar de campaña y descarta incluso una respuesta atrasada que se resuelva', async () => {
    const first = delayedReply();
    const second = delayedReply();
    vi.mocked(api.get).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    render(<ExperimentalEstimationView />);
    queryCampaign();
    const select = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Campaña para el inventario' });
    expect(select.disabled).toBe(false);
    fireEvent.change(select, { target: { value: SECOND.id } });
    expect(vi.mocked(api.get).mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    queryCampaign();
    expect(api.get).toHaveBeenLastCalledWith(INVENTORY_URL + SECOND.id, { signal: expect.any(AbortSignal) });
    await act(async () => { second.resolve({ data: inventory(SECOND.name) }); });
    await act(async () => { first.resolve({ data: inventory(FIRST.name) }); });
    expect(screen.getByRole('heading', { name: /Invierno sintético/ })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Verano sintético/ })).toBeNull();
  });

  it('cancela la consulta al volver al Histórico', () => {
    vi.mocked(api.get).mockReturnValueOnce(delayedReply().promise);
    const view = render(<ExperimentalEstimationView />);
    queryCampaign();
    view.unmount();
    expect(vi.mocked(api.get).mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });
});
