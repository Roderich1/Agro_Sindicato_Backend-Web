import { useEffect, useState } from 'react';
import { formatQuantity, groupDecimal, isBaseDecimal, isBaseQuantity, type BaseUnit } from '../../lib/quantity';
import { collectiveService } from '../../services/collective.service';
import type { Proposal, SummaryCell } from '../../types/collective';
import type { EstimationLinkView } from '../../types/estimation-link';

export function consumptionKey(productRef: string, unit: BaseUnit): string {
  return `${productRef}|${unit}`;
}

export function useProposalConsumption(proposal: Proposal, view: EstimationLinkView | null) {
  const campaignRef = proposal.campaign.campaign_ref;
  const [snapshot, setSnapshot] = useState<{
    view: EstimationLinkView;
    cells: Map<string, SummaryCell> | null;
  } | null>(null);
  const linked = view?.state === 'LINKED' && view.proposal_ref === proposal.proposal_ref &&
    view.target_campaign_ref === campaignRef && view.run?.target.campaign_ref === campaignRef &&
    view.lines.some((line) => line.estimation.state === 'AVAILABLE' && isBaseDecimal(line.estimation.estimate_base))
    ? view
    : null;

  useEffect(() => {
    if (!linked) return;
    const request = new AbortController();
    const finish = (cells: Map<string, SummaryCell> | null) => {
      if (!request.signal.aborted) setSnapshot({ view: linked, cells });
    };

    async function load() {
      try {
        const summary = await collectiveService.summary(campaignRef, request.signal);
        if (summary?.campaign.campaign_ref !== campaignRef ||
            summary.disclosure.mode === 'POLICY_PENDING' || summary.campaign.status === 'CANCELADA') {
          finish(null);
          return;
        }
        const cells = new Map<string, SummaryCell>();
        for (const cell of summary.cells) {
          if (cell.projection_type === 'CONSUMPTION_TOTAL' && cell.status === 'DISCLOSED') {
            cells.set(consumptionKey(cell.product_ref, cell.base_unit), cell);
          }
        }
        finish(cells);
      } catch {
        finish(null);
      }
    }
    void load();
    return () => request.abort();
  }, [campaignRef, linked]);

  if (!linked) return null;
  return snapshot?.view === linked ? snapshot.cells : undefined;
}

/** Progress against the fixed estimate, using only the published consumption. */
export function consumptionProgress(cell: SummaryCell | undefined, estimate: string | null) {
  if (!cell || !isBaseQuantity(cell.total_base) || !isBaseDecimal(estimate)) return null;
  const consumed = formatQuantity(cell.total_base, cell.base_unit, cell.total_presentation);
  if (!consumed) return null;

  const [whole, fraction = ''] = estimate.split('.');
  const expected = BigInt(whole!) * 1_000_000n + BigInt(fraction.padEnd(6, '0'));
  const actual = BigInt(cell.total_base) * 1_000_000n;
  if (expected === 0n) return { consumed, percent: null, status: 'Estimación cero' };

  const scaled = actual * 1000n;
  const tenths = (scaled + expected / 2n) / expected;
  const decimal = tenths % 10n;
  const text = groupDecimal(decimal === 0n ? String(tenths / 10n) : `${tenths / 10n}.${decimal}`);
  return {
    consumed,
    percent: `${scaled === tenths * expected ? '' : '≈ '}${text} %`,
    status: actual === expected ? 'Alcanzó' : actual > expected ? 'Superó' : null,
  };
}
