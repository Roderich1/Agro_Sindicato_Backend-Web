import { fireEvent, screen, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { collectiveService } from '../../services/collective.service';
import type { Association, CatalogEntry } from '../../types/collective';
import { renderAt } from '../../test/render';
import { productsService } from '../../services/inventory.service';
import type { Product } from '../../types/inventory';
import { ProductReconciliationPage } from './product-reconciliation.page';

vi.mock('../../services/collective.service', () => ({
  collectiveService: { catalog: vi.fn(), associations: vi.fn(), associate: vi.fn(), closeAssociation: vi.fn() },
}));
vi.mock('../../services/inventory.service', () => ({ productsService: { create: vi.fn() } }));

const CATALOG: CatalogEntry[] = [
  { product_ref: 'belator', product_name: 'Belator', unit: 'L', base_unit: 'ML', is_active: true },
  { product_ref: 'bellator', product_name: 'Bellator', unit: 'L', base_unit: 'ML', is_active: true },
  { product_ref: 'urea', product_name: 'Urea F06', unit: 'kg', base_unit: 'G', is_active: true },
  { product_ref: 'coad', product_name: 'Coadyuvante', unit: 'unidad', base_unit: null, is_active: true },
];

const ASSOCIATED: Association = {
  association_ref: 'a-2',
  product_ref: 'bellator',
  product_name: 'Bellator',
  canonical_product_ref: 'belator',
  canonical_product_name: 'Belator',
  valid_from: '2026-10-16T12:00:00.000Z',
  valid_to: null,
  actor_ref: 'u-1',
  actor_name: 'Directiva sintética',
  reason: 'misma formulación',
  closed_by_ref: null,
  closed_by_name: null,
  close_reason: null,
};

describe('Reconciliación de denominaciones', () => {
  beforeEach(() => {
    vi.mocked(collectiveService.catalog).mockResolvedValue(CATALOG);
    vi.mocked(collectiveService.associations).mockResolvedValue({ current: [], history: [] });
    vi.mocked(collectiveService.associate).mockResolvedValue({ changed: true, association: 'a-2' });
  });

  it('no asocia nada sin elegir canónico, motivo y confirmación explícita', async () => {
    renderAt(<ProductReconciliationPage />, { path: '/colectivo/reconciliacion' });
    const row = await screen.findByTestId('product-Bellator');
    fireEvent.click(within(row).getByRole('button', { name: /^Unir/ }));
    const confirm = screen.getByRole('button', { name: 'Unir' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);

    // Sólo candidatos de la misma dimensión (L): nada en KG ni sin unidad.
    const select = screen.getByLabelText('Con el producto') as HTMLSelectElement;
    const options = [...select.options].map((o) => o.textContent);
    expect(options).toEqual(['Seleccione…', 'Belator (L)']);

    fireEvent.change(select, { target: { value: 'belator' } });
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'misma formulación' } });
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(confirm.disabled).toBe(false);

    vi.mocked(collectiveService.associations).mockResolvedValue({ current: [ASSOCIATED], history: [] });
    fireEvent.click(confirm);
    expect(await screen.findByText(/«Bellator» quedó unido a «Belator»/)).toBeTruthy();
    expect(collectiveService.associate).toHaveBeenCalledWith({
      productId: 'bellator',
      canonicalProductId: 'belator',
      reason: 'misma formulación',
      confirmed: true,
    });
    expect(await screen.findByTestId('current-Bellator')).toBeTruthy();
  });

  it('una unidad no vinculable y un canónico con alias no se pueden asociar', async () => {
    vi.mocked(collectiveService.associations).mockResolvedValue({ current: [ASSOCIATED], history: [] });
    renderAt(<ProductReconciliationPage />, { path: '/colectivo/reconciliacion' });
    const coad = await screen.findByTestId('product-Coadyuvante');
    expect((within(coad).getByRole('button', { name: /^Unir/ }) as HTMLButtonElement).disabled).toBe(true);
    // Rediseño v2 (lámina 22): el nombre principal de una unión no está entre los «Nombres sueltos», así que no se puede unir a otro.
    expect(screen.queryByTestId('product-Belator')).toBeNull();
    expect(screen.getByTestId('canonical-note').textContent).toBe('«Belator» no aparece aquí: ya es el nombre principal de una unión.');
  });

  it('el historial muestra anterior → nuevo, actor, fecha y motivos', async () => {
    const closed: Association = {
      ...ASSOCIATED,
      association_ref: 'a-1',
      canonical_product_ref: 'urea',
      canonical_product_name: 'Otro canónico',
      valid_from: '2026-10-15T12:00:00.000Z',
      valid_to: '2026-10-16T12:00:00.000Z',
      reason: 'primera asociación',
      closed_by_ref: 'u-2',
      closed_by_name: 'Presidente sintético',
      close_reason: 'era incorrecta',
    };
    vi.mocked(collectiveService.associations).mockResolvedValue({ current: [ASSOCIATED], history: [closed] });
    renderAt(<ProductReconciliationPage />, { path: '/colectivo/reconciliacion' });
    const old = await screen.findByTestId('history-a-1');
    expect(old.textContent).toMatch(/Bellator → Otro canónico/);
    expect(old.textContent).toMatch(/Presidente sintético: era incorrecta/);
    expect(screen.getByTestId('history-a-2').textContent).toMatch(/vigente/);
  });

  it('un 409 de reconciliación es un cambio concurrente, no la política pendiente', async () => {
    const error = new AxiosError('conflict', '409');
    error.response = { status: 409, data: { message: 'ASSOCIATION_CHANGED' }, statusText: '', headers: {}, config: { headers: new AxiosHeaders() } };
    vi.mocked(collectiveService.associate).mockRejectedValue(error);
    renderAt(<ProductReconciliationPage />, { path: '/colectivo/reconciliacion' });
    fireEvent.click(within(await screen.findByTestId('product-Bellator')).getByRole('button', { name: /^Unir/ }));
    fireEvent.change(screen.getByLabelText('Con el producto'), { target: { value: 'belator' } });
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'misma formulación' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Unir' }));
    expect(await screen.findByText(/Los datos cambiaron mientras tanto/)).toBeTruthy();
    expect(screen.queryByText(/POLICY_PENDING|política/i)).toBeNull();
  });

  it('deshacer exige motivo y confirmación', async () => {
    vi.mocked(collectiveService.associations).mockResolvedValue({ current: [ASSOCIATED], history: [] });
    vi.mocked(collectiveService.closeAssociation).mockResolvedValue({ changed: true, association: 'a-2' });
    renderAt(<ProductReconciliationPage />, { path: '/colectivo/reconciliacion' });
    fireEvent.click(within(await screen.findByTestId('current-Bellator')).getByRole('button', { name: /^Separar/ }));
    const submit = screen.getByRole('button', { name: 'Separar' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'error' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(submit);
    await vi.waitFor(() =>
      expect(collectiveService.closeAssociation).toHaveBeenCalledWith('bellator', { reason: 'error', confirmed: true }),
    );
  });

  it('desde una denominación pendiente se crea un producto distinto y se vuelve al selector; la asociación sigue pidiendo confirmación', async () => {
    const created = { id: 'nuevo', name: 'Bellator Plus', unit: 'L', isActive: true } as Product;
    vi.mocked(productsService.create).mockResolvedValue(created);
    renderAt(<ProductReconciliationPage />, { path: '/colectivo/reconciliacion' });
    fireEvent.click(within(await screen.findByTestId('product-Bellator')).getByRole('button', { name: /^Unir/ }));
    fireEvent.click(screen.getByRole('button', { name: '¿No está en la lista? Crear producto distinto…' }));
    // La unidad queda fija en la de la denominación (L): kg no se puede elegir.
    expect((screen.getByLabelText(/^Kilogramos/) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText(/^Litros/) as HTMLInputElement).checked).toBe(true);
    // Un nombre que ya existe en el catálogo se avisa.
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'belator' } });
    expect(screen.getByRole('alert').textContent).toMatch(/Ya existe «Belator»/);
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Bellator Plus' } });
    vi.mocked(collectiveService.catalog).mockResolvedValue([
      ...CATALOG,
      { product_ref: 'nuevo', product_name: 'Bellator Plus', unit: 'L', base_unit: 'ML', is_active: true },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Crear y volver al selector' }));
    await vi.waitFor(() => expect(productsService.create).toHaveBeenCalledWith({ name: 'Bellator Plus', unit: 'L' }));
    expect(await screen.findByTestId('created-product')).toBeTruthy();
    const select = screen.getByLabelText('Con el producto') as HTMLSelectElement;
    expect(select.value).toBe('nuevo');
    // Crear no asocia: hace falta motivo y confirmación explícita.
    const confirm = screen.getByRole('button', { name: 'Unir' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect(collectiveService.associate).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'es otro producto' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(confirm);
    await vi.waitFor(() =>
      expect(collectiveService.associate).toHaveBeenCalledWith({ productId: 'bellator', canonicalProductId: 'nuevo', reason: 'es otro producto', confirmed: true }),
    );
  });

  it('filtra por unidad y búsqueda global y permite buscar candidatos dentro del diálogo', async () => {
    vi.mocked(collectiveService.associations).mockResolvedValue({ current: [ASSOCIATED], history: [] });
    renderAt(<ProductReconciliationPage />, { path: '/colectivo/reconciliacion' });
    await screen.findByTestId('product-Urea F06');

    // Filtro por unidad Kilogramos deja Urea F06 en sueltos y vacía unidos.
    fireEvent.click(within(screen.getByTestId('reconciliation-unit-filter')).getByRole('button', { name: 'Kilogramos' }));
    expect(screen.getByTestId('product-Urea F06')).toBeTruthy();
    expect(screen.queryByTestId('current-Bellator')).toBeNull();

    // Limpiar filtros y buscar en el diálogo de unión.
    fireEvent.click(within(screen.getByTestId('reconciliation-unit-filter')).getByRole('button', { name: 'Todas' }));
    vi.mocked(collectiveService.catalog).mockResolvedValue([
      ...CATALOG,
      { product_ref: 'glif', product_name: 'GLIFÓSATO 48', unit: 'L', base_unit: 'ML', is_active: true },
    ]);
    vi.mocked(collectiveService.associations).mockResolvedValue({ current: [], history: [] });
    renderAt(<ProductReconciliationPage />, { path: '/colectivo/reconciliacion' });
    const bellators = await screen.findAllByTestId('product-Bellator');
    fireEvent.click(within(bellators[bellators.length - 1]!).getByRole('button', { name: /^Unir/ }));
    fireEvent.change(screen.getByLabelText('Buscar producto candidato'), { target: { value: 'glifosato' } });
    const select = screen.getByLabelText('Con el producto') as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(['Seleccione…', 'GLIFÓSATO 48 (L)']);
  });
});
