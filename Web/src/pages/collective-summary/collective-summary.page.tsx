import { useCallback, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { HeroCoverage } from '../../components/collective/coverage-figure';
import { AppShell } from '../../app/shell/app-shell';
import { ExportButtons } from '../../components/collective/export-buttons';
import {
  buttonClassFor,
  Card,
  Chip,
  DataState,
  dataStateKindForError,
  HeroPanel,
  ICON,
  Icon,
  IconButton,
  StatusChip,
  Notice,
} from '../../components/ui';
import { useIdentificationPending } from '../product-identification/identification-pending';
import { useAuth } from '../../app/auth/use-auth';
import { useCampaign } from '../../app/campaign/use-campaign';
import { useSelectedCampaign } from '../../app/campaign/use-selected-campaign';
import { useRefreshResource } from '../../hooks/use-refresh-resource';
import { useVisibleRefresh } from '../../hooks/use-visible-refresh';
import { collectiveError } from '../../lib/collective-text';
import { reportDisclosureMode } from '../../lib/data-mode';
import { CAMPAIGNS_PATH, COLLECTIVE_PATHS } from '../../app/navigation';
import { collectiveService } from '../../services/collective.service';
import { heroStats } from './summary-helpers';
import { ConsumptionCard, NeedsSection, PendingActions, SummaryError, VersionCard } from './summary-sections';

/** Resumen de cifras autorizadas de la campaña seleccionada. */
export function CollectiveSummaryPage() {
  const { user, logout } = useAuth();
  const { campaigns, selected, select, error: campaignsError, refresh: refreshCampaigns } = useSelectedCampaign();
  const { activeCampaign, isLoading: activeLoading, error: activeError } = useCampaign();
  const pendingIdentification = useIdentificationPending();
  const read = useCallback((signal: AbortSignal) => collectiveService.publishedSummary(selected!, signal), [selected]);
  const key = selected && JSON.stringify([user?.id, user?.tenantId, user?.role, selected]);
  const { data: summary, error, refresh } = useRefreshResource(key, read);
  const load = useCallback(() => void refresh(), [refresh]);
  useVisibleRefresh(load, Boolean(selected));
  useEffect(() => {
    if (summary) reportDisclosureMode(summary.disclosure.mode);
  }, [summary]);
  const loading = Boolean(selected && !summary && !error);

  const campaign = campaigns.find((entry) => entry.id === selected) ?? null;
  const noActive = !activeLoading && !activeError && activeCampaign === null;
  const status = summary?.campaign.status ?? campaign?.status ?? null;
  const isActiveCampaign = Boolean(status === 'ABIERTA' && selected && activeCampaign && activeCampaign.id === selected);
  const proposalsUrl = selected ? `${COLLECTIVE_PATHS.proposals}?campaign=${encodeURIComponent(selected)}` : COLLECTIVE_PATHS.proposals;
  const tenant = user?.tenant?.name;
  const policyPending = summary?.disclosure.mode === 'POLICY_PENDING';
  const needs = useMemo(() => summary?.cells.filter((cell) => cell.projection_type === 'DECLARED_NEED') ?? [], [summary]);
  const consumption = useMemo(() => summary?.cells.filter((cell) => cell.projection_type === 'CONSUMPTION_TOTAL') ?? [], [summary]);

  return (
    <AppShell title="Resumen colectivo" section="Colectivo">
      <div className="space-y-6">
        <HeroPanel
          attachToHeader
          testId="toolbar"
          title="Resumen de la campaña"
          breadcrumb={tenant ? `${tenant} · Resumen de la campaña` : 'Resumen de la campaña'}
          select={
            selected && campaigns.length > 0
              ? { label: 'Campaña', id: 'campaign-selector', value: selected, options: campaigns.map((entry) => ({ value: entry.id, label: entry.name })), onChange: select }
              : undefined
          }
          chips={
            selected && status ? (
              <>
                <StatusChip status={status} />
                {isActiveCampaign && <Chip tone="on-dark" size="md">Campaña activa</Chip>}
              </>
            ) : undefined
          }
          actions={
            selected ? (
              <>
                <IconButton label="Actualizar" icon={ICON.refresh} variant="on-dark" onClick={load} disabled={loading} />
                <ExportButtons kind="summary" reference={selected} disabled={!summary || loading || policyPending} variant="on-dark" shortLabel />
              </>
            ) : undefined
          }
          primaryAction={
            selected ? (
              <Link to={proposalsUrl} className={buttonClassFor('accent', 'lg')}>
                Revisar borrador <Icon d={ICON.arrowRight} className="h-5 w-5" />
              </Link>
            ) : undefined
          }
        >
          {summary && !loading && (
            <HeroCoverage
              coverage={summary.coverage}
              sealedAt={summary.seal?.sealed_at}
              link={`${COLLECTIVE_PATHS.coverage}?campaign=${encodeURIComponent(summary.campaign.campaign_ref)}`}
              stats={policyPending ? [] : heroStats(needs, summary.cells)}
            />
          )}
        </HeroPanel>

        {campaignsError && <DataState state="error" description={campaignsError} onRetry={() => void refreshCampaigns()} testId="campaigns-list-error" />}

        {!selected && !campaignsError && (
          <Card>
            <DataState
              state="empty"
              title="Todavía no hay campañas"
              description="Cree o abra una campaña para ver su resumen."
              action={
                <Link to={CAMPAIGNS_PATH} className={buttonClassFor('primary')}>
                  Ir a Campañas
                </Link>
              }
              testId="no-campaigns"
            />
          </Card>
        )}

        {loading && (
          <Card>
            <DataState state="loading" title={campaign?.name ?? 'Cargando…'} description="Cargando el resumen…" skeletonRows={3} />
          </Card>
        )}

        {Boolean(error) && !summary && (
          <Card>
            <SummaryError kind={dataStateKindForError(error)} text={collectiveError(error, 'No fue posible cargar el resumen colectivo.')} onRetry={selected ? load : undefined} onLogout={() => void logout()} />
          </Card>
        )}

        {Boolean(error) && summary && <Notice kind="warn" compact>No se pudo actualizar el resumen. Se muestran los últimos datos disponibles.</Notice>}

        {(summary || noActive) && !loading && (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(19rem,22rem)] xl:grid-rows-[auto_1fr] xl:items-start">
            <div className="min-w-0 xl:col-start-2 xl:row-start-1">
              <PendingActions summary={summary} noActive={noActive} campaignId={selected} proposalsUrl={proposalsUrl} pendingIdentification={pendingIdentification} />
            </div>
            {summary && (
              <div className="min-w-0 xl:col-start-1 xl:row-start-1 xl:row-span-2">
                {policyPending ? (
                  <Card>
                    <DataState
                      state="policy-pending"
                      description="Sin datos disponibles."
                      testId="policy-pending"
                    />
                  </Card>
                ) : (
                  <NeedsSection needs={needs} />
                )}
              </div>
            )}
            {summary && (
              <div className="min-w-0 space-y-6 xl:col-start-2 xl:row-start-2">
                {!policyPending && <ConsumptionCard cells={consumption} />}
                <VersionCard
                  seal={summary.seal}
                  status={summary.campaign.status}
                  sealPanel={null}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
