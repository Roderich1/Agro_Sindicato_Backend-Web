import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fixtures from '../../dev/fixtures/campaigns-fixtures';
import { CAMPAIGN_IDS, LONG_CAMPAIGN_NAME } from '../../dev/fixtures/campaigns-fixtures';
import { renderWithFixture } from '../../dev/fixtures/summary-render';
import { campaignsService } from '../../services/campaigns.service';
import { collectiveService } from '../../services/collective.service';
import type { Campaign } from '../../types/campaigns';
import { CampaignsPage } from './campaigns.page';

vi.mock('../../services/campaigns.service', () => ({
  campaignsService: { list: vi.fn(), active: vi.fn(), create: vi.fn(), update: vi.fn(), open: vi.fn(), close: vi.fn() },
}));
// H-25 (rediseño v2): «Histórico disponible» sale de una sola lectura de `GET /collective/trends`.
vi.mock('../../services/collective.service', () => ({ collectiveService: { trends: vi.fn(), closePreview: vi.fn() } }));

function show(list: Campaign[], { role = 'DIRECTIVA', active = fixtures.activeOf(list) }: { role?: string; active?: Campaign | null } = {}) {
  vi.mocked(campaignsService.list).mockResolvedValue(list);
  return renderWithFixture(<CampaignsPage />, { route: '/campaigns', path: '/campaigns', active, role });
}

function row(name: string) {
  return screen.getByTestId(`campaign-row-${name}`);
}

function expectNoWrites() {
  for (const write of [campaignsService.create, campaignsService.update, campaignsService.open, campaignsService.close]) {
    expect(write).not.toHaveBeenCalled();
  }
}

describe('Campañas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(collectiveService.trends).mockResolvedValue({ campaigns: [] } as never);
    // Sólo se fija la fecha («hoy» = 10 nov 2026); los temporizadores siguen siendo reales.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 10, 9, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('worst: lista todas las ABIERTA, «Activa» sólo con isActive, y separa fin estimado de cierre registrado', async () => {
    show(fixtures.worst);
    await screen.findByTestId(`campaign-row-${LONG_CAMPAIGN_NAME}`);
    const open = fixtures.worst.filter((campaign) => campaign.status === 'ABIERTA');
    expect(open.length).toBe(3);
    for (const campaign of open) expect(within(row(campaign.name)).getByText('Abierta')).toBeTruthy();
    // Nombres que sólo difieren en mayúsculas: dos filas distintas.
    expect(row('Campaña de verano 2026')).not.toBe(row('Campaña de Verano 2026'));
    const activeRows = fixtures.worst.filter((campaign) => within(row(campaign.name)).queryByText('Campaña activa'));
    expect(activeRows.map((campaign) => campaign.id)).toEqual([CAMPAIGN_IDS.worstActive]);
    // El recuento describe la lista de abajo: la activa está en la tarjeta y no se cuenta allí (D6, lámina 28).
    const counts = screen.getByTestId('campaign-counts').textContent!;
    const listed = fixtures.worst.filter((campaign) => campaign.id !== CAMPAIGN_IDS.worstActive);
    expect(counts).toMatch(/^2 abiertas · /);
    expect(counts).toMatch(/en total hay 3 campañas abiertas, contando la de arriba/);
    expect(screen.getAllByRole('listitem').filter((li) => li.dataset.testid?.startsWith('campaign-row-'))).toHaveLength(listed.length);

    // Datos distintos (rediseño v2: tarjeta activa y filas en lugar de columnas): «Cerrada el …» sólo con closedAt.
    expect(within(screen.getByTestId('active-campaign')).getByText('Fin estimado')).toBeTruthy();
    expect(within(screen.getByTestId('active-campaign')).getByText('Cierre')).toBeTruthy();
    expect(within(row('Campaña de invierno 2025')).getByTestId('closed-at').textContent).toMatch(/^Cerrada el /);
    expect(within(row(LONG_CAMPAIGN_NAME)).getByTestId('closed-at').textContent).toBe('Sin cierre registrado');
    // El día de calendario no se corre al día anterior.
    expect(within(row(LONG_CAMPAIGN_NAME)).getByTestId('estimated-end').textContent).toMatch(/15/);
    expectNoWrites();
  });

  it('«Fin estimado vencido» sólo en ABIERTA con fecha estimada pasada', async () => {
    show(fixtures.worst);
    await screen.findByTestId(`campaign-row-${LONG_CAMPAIGN_NAME}`);
    const overdue = fixtures.worst.filter((campaign) => within(row(campaign.name)).queryByText('Fin estimado vencido · sin cierre registrado'));
    expect(overdue.map((campaign) => campaign.id).sort()).toEqual([CAMPAIGN_IDS.worstActive, CAMPAIGN_IDS.worstOpenCaseTwin].sort());
    // También en la tarjeta de la campaña activa, como texto.
    expect(within(screen.getByTestId('active-campaign')).getByText('Fin estimado vencido · sin cierre registrado')).toBeTruthy();
  });

  it('H-25: «Histórico disponible» sale de una sola lectura de la serie sellada; sin dato no hay chip', async () => {
    const sealedCampaign = fixtures.worst.find((campaign) => campaign.id === CAMPAIGN_IDS.worstClosedSealed)!;
    vi.mocked(collectiveService.trends).mockResolvedValue({
      campaigns: [{ campaign_ref: sealedCampaign.id, name: sealedCampaign.name, status: 'CERRADA', start_date: sealedCampaign.startDate, seal: { version: 1 }, coverage: null }],
    } as never);
    show(fixtures.worst);
    await screen.findByTestId(`campaign-row-${LONG_CAMPAIGN_NAME}`);
    expect(await within(row(sealedCampaign.name)).findByText('Histórico disponible')).toBeTruthy();
    expect(collectiveService.trends).toHaveBeenCalledTimes(1);
    expect(collectiveService.trends).toHaveBeenCalledWith(null);
    expect(within(row('Campaña de invierno 2025')).queryByText(/Histórico disponible/)).toBeNull();
    // La cobertura de cada campaña no va en la lista (H-18).
    expect(screen.queryByText(/agricultores (vinculados )?con cifras/)).toBeNull();
  });

  it('cada fila enlaza a su detalle; sin reabrir ni cancelar', async () => {
    show(fixtures.worst);
    await screen.findByTestId(`campaign-row-${LONG_CAMPAIGN_NAME}`);
    const link = within(row('Campaña de invierno 2025')).getByRole('link', { name: /Ver detalle/ });
    expect(link.getAttribute('href')).toBe(`/campaigns/${CAMPAIGN_IDS.worstClosedUnsealed}`);
    expect(screen.queryByRole('button', { name: /Reabrir|Cancelar campaña/ })).toBeNull();
    expect(within(row('Campaña de invierno 2025')).queryByRole('button', { name: 'Abrir campaña' })).toBeNull();
    expect(within(row('Campaña de invierno 2025')).queryByRole('button', { name: 'Editar' })).toBeNull();
  });

  it('cerrar conserva la confirmación: nada se envía hasta confirmar', async () => {
    vi.mocked(collectiveService.closePreview).mockResolvedValue({ coverage: { linked_members: 3, members_with_contribution: 1, suppressed_cells: false } });
    vi.mocked(campaignsService.close).mockResolvedValue({ ...fixtures.worst[0], status: 'CERRADA', isActive: false });
    show(fixtures.worst);
    fireEvent.click(await within(await screen.findByTestId(`campaign-row-${LONG_CAMPAIGN_NAME}`)).findByRole('button', { name: 'Cerrar campaña…' }));
    expect(campaignsService.close).not.toHaveBeenCalled();
    expect(await screen.findByText(/Cobertura disponible: 1 de 3/)).toBeTruthy();
    expect(collectiveService.closePreview).toHaveBeenCalledWith(CAMPAIGN_IDS.worstActive);
    expect(screen.getByText(/El cierre es definitivo/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar campaña' }));
    await waitFor(() => expect(campaignsService.close).toHaveBeenCalledWith(CAMPAIGN_IDS.worstActive, { notes: null }));
    // Tras cerrar se vuelven a pedir la lista y la activa de la sesión.
    await waitFor(() => expect(campaignsService.list).toHaveBeenCalledTimes(2));
    expect(campaignsService.active).toHaveBeenCalledTimes(2);
  });

  it('N1: Directiva y Administrador ven crear, editar, abrir y cerrar (campaigns.controller.ts los admite), sin «Sólo consulta»', async () => {
    for (const role of ['DIRECTIVA', 'ADMINISTRADOR']) {
      const { unmount } = show(fixtures.worst, { role });
      const active = await screen.findByTestId(`campaign-row-${LONG_CAMPAIGN_NAME}`);
      expect(screen.getByRole('button', { name: 'Nueva campaña' })).toBeTruthy();
      expect(within(active).getByRole('button', { name: 'Editar' })).toBeTruthy();
      expect(within(active).getByRole('button', { name: 'Cerrar campaña…' })).toBeTruthy();
      expect(within(row('Campaña de verano 2026')).getByRole('button', { name: 'Abrir campaña' })).toBeTruthy();
      expect(screen.queryByText('Sólo consulta')).toBeNull();
      unmount();
    }
    expectNoWrites();
  });

  it('H6: la búsqueda declara tipo, tecla «buscar» y modo de entrada para el teclado del teléfono', async () => {
    show(fixtures.one);
    await screen.findByTestId('campaign-row-Campaña única 2026');
    const input = screen.getByLabelText('Buscar campaña');
    expect(input.getAttribute('type')).toBe('search');
    expect(input.getAttribute('enterkeyhint')).toBe('search');
    expect(input.getAttribute('inputmode')).toBe('search');
    expect(input.getAttribute('autocomplete')).toBe('off');
  });

  it('sin coincidencias se distingue de sin registros y «Quitar filtros» vuelve a la lista completa', async () => {
    show(fixtures.demo);
    await screen.findByTestId('campaign-row-Campaña invierno 2026');
    vi.mocked(campaignsService.list).mockResolvedValue([]);
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'CANCELADA' } });
    expect(await screen.findByText('Sin coincidencias')).toBeTruthy();
    expect(screen.getByText(/Ninguna campaña coincide con el filtro aplicado \(Cancelada\)/)).toBeTruthy();
    vi.mocked(campaignsService.list).mockResolvedValue(fixtures.demo);
    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    await screen.findByTestId('campaign-row-Campaña invierno 2026');
    // Sin filtros vuelve la lista de la sesión, sin otra petición: una del proveedor y una del filtro.
    expect(campaignsService.list).toHaveBeenCalledTimes(2);
    expect(campaignsService.list).toHaveBeenNthCalledWith(1);
    expect(campaignsService.list).toHaveBeenNthCalledWith(2, { status: 'CANCELADA', search: undefined });
  });

  it('empty: «Todavía no hay campañas», sin campaña activa', async () => {
    show(fixtures.empty, { active: null });
    expect(await screen.findByText('Todavía no hay campañas')).toBeTruthy();
    expect(screen.getByText(/No hay campaña activa/)).toBeTruthy();
    expect(screen.queryByText('Sin coincidencias')).toBeNull();
  });

  it('D6 (lámina 28): con la activa arriba y las demás cerradas, el recuento dice sólo las cerradas de la lista', async () => {
    const active = fixtures.one[0]!;
    const closed = [1, 2].map((n) => ({ ...active, id: `c0000009-0000-4000-8000-00000000000${n}`, name: `Cerrada sintética ${n}`, status: 'CERRADA' as const, isActive: false, closedAt: '2026-10-01T12:00:00.000Z' }));
    show([active, ...closed]);
    await screen.findByTestId('campaign-row-Cerrada sintética 1');
    expect(screen.getByTestId('campaign-counts').textContent).toBe('2 cerradas');
    expect(screen.getAllByRole('listitem').filter((li) => li.dataset.testid?.startsWith('campaign-row-'))).toHaveLength(2);
  });

  it('one: la única campaña es la activa; la lista de abajo no la cuenta', async () => {
    show(fixtures.one);
    await screen.findByTestId('campaign-row-Campaña única 2026');
    expect(screen.getByTestId('campaign-counts').textContent).toBe('Ninguna otra campaña');
    expect(within(row('Campaña única 2026')).getByTestId('estimated-end').textContent).toBe('Sin fecha estimada');
  });

  it('error recuperable: «Reintentar» vuelve a pedir la lista, sin datos residuales', async () => {
    vi.mocked(campaignsService.list).mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK'));
    renderWithFixture(<CampaignsPage />, { route: '/campaigns', path: '/campaigns', active: null });
    expect(await screen.findByText(/Sin conexión con el servidor/)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    vi.mocked(campaignsService.list).mockResolvedValue(fixtures.one);
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByTestId('campaign-row-Campaña única 2026');
  });

  it('el aviso de cierre refleja que al cerrar se fijan los resultados históricos y sólo menciona regularización cuando hay cerradas sin histórico', async () => {
    const active = fixtures.one[0]!;
    const closedSealed: Campaign = {
      ...active,
      id: 'c0000009-0000-4000-8000-000000000091',
      name: 'Cerrada con histórico',
      status: 'CERRADA',
      isActive: false,
      closedAt: '2026-10-01T12:00:00.000Z',
    };
    const closedOld: Campaign = {
      ...active,
      id: 'c0000009-0000-4000-8000-000000000092',
      name: 'Cerrada antigua sin histórico',
      status: 'CERRADA',
      isActive: false,
      closedAt: '2025-10-01T12:00:00.000Z',
    };
    vi.mocked(collectiveService.trends).mockResolvedValue({
      campaigns: [{ campaign_ref: closedSealed.id, name: closedSealed.name, status: 'CERRADA', start_date: closedSealed.startDate, seal: { version: 1 }, coverage: null }],
    } as never);

    const view = show([active, closedSealed]);
    await screen.findByTestId('campaign-row-Cerrada con histórico');
    await waitFor(() => expect(collectiveService.trends).toHaveBeenCalledTimes(1));
    const noteClean = screen.getByTestId('campaign-close-note').textContent ?? '';
    expect(noteClean).toMatch(/Al cerrar la campaña, se fijan sus resultados históricos/);
    expect(noteClean).not.toMatch(/no la sella|regularizarse/i);
    view.unmount();

    show([active, closedSealed, closedOld]);
    await screen.findByTestId('campaign-row-Cerrada antigua sin histórico');
    await waitFor(() => expect(screen.getByTestId('campaign-close-note').textContent).toMatch(/regularizarse/i));
  });

  it('crear una campaña vuelve a pedir la lista de la sesión, y la nueva aparece', async () => {
    show(fixtures.one);
    await screen.findByTestId('campaign-row-Campaña única 2026');
    expect(campaignsService.list).toHaveBeenCalledTimes(1);
    const created: Campaign = { ...fixtures.one[0], id: 'c0000003-0000-4000-8000-000000000002', name: 'Campaña nueva 2027', status: 'PLANIFICADA', isActive: false };
    vi.mocked(campaignsService.create).mockResolvedValue(created);
    vi.mocked(campaignsService.list).mockResolvedValue([...fixtures.one, created]);
    fireEvent.click(screen.getByRole('button', { name: 'Nueva campaña' }));
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Campaña nueva 2027' } });
    fireEvent.change(screen.getByLabelText('Inicio'), { target: { value: '2027-01-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear campaña' }));
    await screen.findByTestId('campaign-row-Campaña nueva 2027');
    expect(campaignsService.create).toHaveBeenCalledTimes(1);
    expect(campaignsService.list).toHaveBeenCalledTimes(2);
  });
});
