import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CollectiveTrendsPage } from '../pages/history/collective-trends.page';
import { ResultsSection } from '../pages/estimation/estimation-results-section';
import { ProposalDetail } from '../pages/joint-proposal/proposal-detail-table';
import { collectiveService } from '../services/collective.service';
import { trendsWith } from './fixtures';
import { renderAt } from './render';
import type { Proposal } from '../types/collective';
import type { InstitutionalResult, InstitutionalResults } from '../types/estimation';
import { formatConsumptionComparison } from '../lib/estimation-text';
import { buildEstimationXlsx } from '../lib/exports/estimation-xlsx';
import { groupAndSortByUnit } from '../lib/need-sort';

vi.mock('../services/collective.service', () => ({
  collectiveService: { trends: vi.fn() },
}));

describe('Orden numérico exacto (BigInt) en Resumen y Borrador', () => {
  it('ordena de mayor a menor dentro de cada unidad, ceros visibles después, ocultos al final y empates por nombre', () => {
    const grouped = groupAndSortByUnit(
      [
        { unit: 'L' as const, name: 'Zinc L', visible: true, base: '5000' },
        { unit: 'L' as const, name: 'Alfa L', visible: true, base: '0' },
        { unit: 'L' as const, name: 'Enorme L', visible: true, base: '9223372036854775807' },
        { unit: 'L' as const, name: 'Beta oculto', visible: false, base: '999999999' },
        { unit: 'L' as const, name: 'Boro L', visible: true, base: '20000' },
        { unit: 'L' as const, name: 'Amina L', visible: true, base: '20000' },
        { unit: 'KG' as const, name: 'Urea', visible: true, base: '68000' },
        { unit: 'KG' as const, name: 'Calcio', visible: true, base: '0' },
      ],
      (item) => ({ unit: item.unit, productName: item.name, visible: item.visible, quantityBase: item.base }),
    );
    expect(grouped.map((g) => g.unit)).toEqual(['L', 'KG']);
    expect(grouped[0]!.items.map((x) => x.name)).toEqual([
      'Enorme L',
      'Amina L',
      'Boro L',
      'Zinc L',
      'Alfa L',
      'Beta oculto',
    ]);
    expect(grouped[1]!.items.map((x) => x.name)).toEqual(['Urea', 'Calcio']);
  });

  it('en Borrador ordena vista sin mutar líneas/posiciones guardadas y mantiene ceros visibles', () => {
    const proposal: Proposal = {
      contractVersion: 1,
      proposal_ref: 'prop-1',
      status: 'DRAFT',
      basis: 'DECLARED_NEED',
      campaign: { campaign_ref: 'camp-1', name: 'Campaña 2026', status: 'ABIERTA' },
      seal: null,
      generated_at: '2026-11-29T12:00:00.000Z',
      generated_by: { user_ref: 'u-1', name: 'Elena' },
      inputs_fingerprint: 'fp-1',
      disclosure: { mode: 'APPROVED', policy: 'F07-POL-02', approved: true },
      coverage: { linked_members: 4, members_with_contribution: 3, suppressed_cells: true },
      lines: [
        {
          position: 0,
          product_ref: 'prod-zero',
          product_name: 'Adherente Cero',
          base_unit: 'ML',
          presentation_unit: 'L',
          status: 'DISCLOSED',
          quantity_base: '0',
          quantity_presentation: '0',
          contributors: 1,
          data_as_of: '2026-11-29T10:00:00.000Z',
          released_at: '2026-11-29T10:00:00.000Z',
          pending_changes: false,
        },
        {
          position: 1,
          product_ref: 'prod-hidden',
          product_name: 'Coadyuvante Oculto',
          base_unit: 'G',
          presentation_unit: 'KG',
          status: 'SUPPRESSED_UNDER_THRESHOLD',
          quantity_base: null,
          quantity_presentation: null,
          contributors: null,
          data_as_of: null,
          released_at: null,
          pending_changes: false,
        },
        {
          position: 2,
          product_ref: 'prod-100',
          product_name: 'Glifosato 100L',
          base_unit: 'ML',
          presentation_unit: 'L',
          status: 'DISCLOSED',
          quantity_base: '100000',
          quantity_presentation: '100',
          contributors: 3,
          data_as_of: '2026-11-29T10:00:00.000Z',
          released_at: '2026-11-29T10:00:00.000Z',
          pending_changes: false,
        },
        {
          position: 3,
          product_ref: 'prod-40',
          product_name: 'Urea 40KG',
          base_unit: 'G',
          presentation_unit: 'KG',
          status: 'DISCLOSED',
          quantity_base: '40000',
          quantity_presentation: '40',
          contributors: 2,
          data_as_of: '2026-11-29T10:00:00.000Z',
          released_at: '2026-11-29T10:00:00.000Z',
          pending_changes: false,
        },
      ],
      notice: 'Solo referencia.',
    };
    const originalPositions = proposal.lines.map((l) => [l.position, l.product_ref]);
    const onToggle = vi.fn();

    renderAt(
      <ProposalDetail
        proposal={proposal}
        latest
        link={{
          status: 'ready',
          view: {
            contract_version: 1,
            proposal_ref: 'prop-1',
            target_campaign_ref: 'camp-1',
            state: 'NONE',
            link: null,
            run: null,
            update: { available: false, reason: null },
            lines: [],
            prepare_blocker: null,
            history: [],
            evaluated_at: '2026-11-29T12:00:00.000Z',
            notice: '',
          },
        }}
        linkFeedback={null}
        acting={null}
        onAct={vi.fn()}
        onRetryLink={vi.fn()}
        selection={{ status: 'ready', revision: 1, saved: [], chosen: ['prod-40'] }}
        selectionFeedback={null}
        saving={false}
        onToggle={onToggle}
        onSelectMany={vi.fn()}
        onDeselectMany={vi.fn()}
        onSave={vi.fn()}
        onRetrySelection={vi.fn()}
        onPrepareCall={vi.fn()}
      />,
      { path: '/colectivo/propuestas' },
    );

    expect(screen.getByTestId('unit-group-L').textContent).toBe('En litros');
    expect(screen.getByTestId('unit-group-KG').textContent).toBe('En kilogramos');

    const lineTestIds = screen
      .getAllByTestId(/^line-/)
      .map((el) => el.getAttribute('data-testid'));
    // L: 100L antes de 0L; KG: 40KG antes de oculto.
    expect(lineTestIds).toEqual([
      'line-Glifosato 100L-ML',
      'line-Adherente Cero-ML',
      'line-Urea 40KG-G',
      'line-Coadyuvante Oculto-G',
    ]);
    // Cero sigue visible.
    expect(within(screen.getByTestId('line-Adherente Cero-ML')).getByTestId('need').textContent).toContain('0 L');
    // No muta proposal.lines ni sus posiciones.
    expect(proposal.lines.map((l) => [l.position, l.product_ref])).toEqual(originalPositions);
    fireEvent.click(within(screen.getByTestId('line-Adherente Cero-ML')).getByRole('checkbox'));
    expect(onToggle).toHaveBeenCalledWith('prod-zero');
  });
});

describe('Histórico: rondas de necesidad y convocatorias cerradas separadas', () => {
  beforeEach(() => {
    vi.mocked(collectiveService.trends).mockReset();
  });

  it('muestra rondas declaradas (68 kg) separadas de convocatorias cerradas (40 kg) sin palabras prohibidas', async () => {
    const base = trendsWith([]);
    const withRounds = {
      ...base,
      campaigns: base.campaigns.map((c, i) =>
        i === 0
          ? {
              ...c,
              need_rounds: [
                {
                  product_ref: 'p-urea',
                  product_name: 'Urea',
                  base_unit: 'G' as const,
                  presentation_unit: 'KG' as const,
                  round_version: 1,
                  source: 'CALL_CLOSE' as const,
                  closed_call_ref: 'call-1',
                  closed_call_name: 'Convocatoria Mayo',
                  status: 'DISCLOSED' as const,
                  total_base: '68000',
                  recorded_at: '2026-11-10T10:00:00.000Z',
                },
              ],
              call_requests: [
                {
                  call_ref: 'call-1',
                  call_name: 'Convocatoria Mayo',
                  closed_at: '2026-11-10T10:00:00.000Z',
                  lines: [
                    {
                      product_ref: 'p-urea',
                      product_name: 'Urea',
                      base_unit: 'G' as const,
                      presentation_unit: 'KG' as const,
                      visibility: 'VISIBLE' as const,
                      requested_total_base: '40000',
                    },
                    {
                      product_ref: 'p-zinc',
                      product_name: 'Zinc',
                      base_unit: 'ML' as const,
                      presentation_unit: 'L' as const,
                      visibility: 'PENDING_CONSENT' as const,
                      requested_total_base: null,
                    },
                  ],
                },
              ],
            }
          : c,
      ),
    };
    vi.mocked(collectiveService.trends).mockResolvedValue(withRounds);
    renderAt(<CollectiveTrendsPage />, { path: '/colectivo/tendencias' });
    const section = await screen.findByTestId('round-history-section');
    expect(within(section).getByText('68 KG')).toBeTruthy();
    expect(within(section).getByText('40 KG')).toBeTruthy();
    expect(within(section).getByText('Consentimiento pendiente')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/más alta|mayor consumo|máximo|\bTotal\b|\bPromedio\b|\bmedia\b|%/i);
  });
});

describe('Estimación: avance frente a estimación y resultado al cierre', () => {
  const baseResult = (overrides: Partial<InstitutionalResult> = {}): InstitutionalResult => ({
    product: { product_ref: 'p-1', name: 'Urea' },
    base_unit: 'G',
    presentation_unit: 'KG',
    status: 'ESTIMATED',
    reason_code: null,
    method: 'SES_NAIVE',
    run_ref: 'run-1',
    generated_at: '2026-11-01T10:00:00.000Z',
    span_length: 4,
    estimate_base: '100000.000000',
    naive_base: '95000',
    coverage: { status: 'IDENTIFIED', campaigns: [] },
    validity: 'CURRENT',
    validity_reason: null,
    ...overrides,
  });

  it('formatea 75 de 100 kg estimados (75 %) y todos los estados de comparación', () => {
    expect(
      formatConsumptionComparison(
        {
          state: 'IN_PROGRESS',
          outcome: null,
          consumed_base: '75000',
          estimate_base: '100000.000000',
          progress_percent: '75',
          source: 'LIVE_SUMMARY',
          reason_code: null,
          data_as_of: '2026-11-15T10:00:00.000Z',
          pending_changes: false,
        },
        'G',
      ),
    ).toMatchObject({ headline: '75 de 100 kg estimados (75 %)', tone: 'ok' });

    for (const [outcome, label] of [
      ['BELOW', 'Por debajo de la estimación'],
      ['MET', 'Alcanzó la estimación'],
      ['EXCEEDED', 'Superó la estimación'],
    ] as const) {
      expect(
        formatConsumptionComparison(
          {
            state: 'CLOSED',
            outcome,
            consumed_base: '90000',
            estimate_base: '100000.000000',
            progress_percent: '90',
            source: 'SEALED_CAMPAIGN',
            reason_code: null,
            data_as_of: '2026-11-20T10:00:00.000Z',
            pending_changes: false,
          },
          'G',
        )!.headline,
      ).toBe(label);
    }

    expect(
      formatConsumptionComparison(
        {
          state: 'PENDING',
          outcome: null,
          consumed_base: null,
          estimate_base: '100000.000000',
          progress_percent: null,
          source: 'LIVE_SUMMARY',
          reason_code: 'NO_PUBLISHED_CONSUMPTION',
          data_as_of: null,
          pending_changes: false,
        },
        'G',
      )!.headline,
    ).toBe('Cifra pendiente');

    expect(
      formatConsumptionComparison(
        {
          state: 'RESTRICTED',
          outcome: null,
          consumed_base: null,
          estimate_base: '100000.000000',
          progress_percent: null,
          source: 'LIVE_SUMMARY',
          reason_code: 'SUPPRESSED_UNDER_THRESHOLD',
          data_as_of: null,
          pending_changes: false,
        },
        'G',
      )!.headline,
    ).toBe('Cifra restringida');

    expect(
      formatConsumptionComparison(
        {
          state: 'NOT_COMPARABLE',
          outcome: null,
          consumed_base: null,
          estimate_base: null,
          progress_percent: null,
          source: 'NONE',
          reason_code: 'SPAN_TOO_SHORT',
          data_as_of: null,
          pending_changes: false,
        },
        'G',
      )!.headline,
    ).toBe('No comparable');

    expect(
      formatConsumptionComparison(
        {
          state: 'ESTIMATE_ZERO',
          outcome: null,
          consumed_base: '12000',
          estimate_base: '0',
          progress_percent: null,
          source: 'LIVE_SUMMARY',
          reason_code: 'ESTIMATE_ZERO',
          data_as_of: null,
          pending_changes: false,
        },
        'G',
      ),
    ).toMatchObject({ headline: 'Estimación 0', detail: '12 kg publicados' });
  });

  it('renderiza la columna de avance en tabla y la incluye en el Excel de estimación', () => {
    const results: InstitutionalResults = {
      contract_version: 1,
      profile: 'INSTITUTIONAL',
      scope: { tenant_ref: 't-1' },
      target: { campaign_ref: 'c-1', name: 'Campaña 2026', status: 'ABIERTA', start_date: '2026-10-01T00:00:00.000Z', end_date: null },
      season: { season_ref: 's-1', key: 'VERANO', definition: 'Verano', duration_days: 150 },
      evaluated_at: '2026-11-15T12:00:00.000Z',
      results: [
        baseResult({
          consumption_comparison: {
            state: 'IN_PROGRESS',
            outcome: null,
            consumed_base: '75000',
            estimate_base: '100000.000000',
            progress_percent: '75',
            source: 'LIVE_SUMMARY',
            reason_code: null,
            data_as_of: '2026-11-15T10:00:00.000Z',
            pending_changes: false,
          },
        }),
      ],
      notice: 'Solo estimación.',
    };
    renderAt(<ResultsSection results={results} details={{}} latestRun="run-1" />, { path: '/colectivo/estimacion' });
    expect(screen.getByTestId('consumption-comparison').textContent).toContain('75 de 100 kg estimados (75 %)');
    expect(screen.getByTestId('estimate').textContent).toContain('100 KG');
    const xlsx = buildEstimationXlsx({ results, details: {}, exportedAt: new Date('2026-11-15T12:00:00.000Z') });
    expect(xlsx.bytes.length).toBeGreaterThan(0);
  });
});
