import { isBaseQuantity } from './quantity';

export type SortUnit = 'L' | 'KG';

export interface SortableNeedInput {
  unit: SortUnit;
  productName: string;
  visible: boolean;
  quantityBase: string | null;
}

/**
 * Exact BigInt comparator for declared-need & proposal-line items within one unit:
 * 1) Visible positive quantities descending (`100` > `20` > `5`).
 * 2) Visible exact `0` quantities after all positive quantities.
 * 3) Pending / hidden / non-comparable / invalid items last (keeping their state).
 * 4) Ties broken alphabetically in Spanish (`es`, case-insensitive).
 */
export function compareNeedItems(a: SortableNeedInput, b: SortableNeedInput): number {
  const aVal = a.visible && isBaseQuantity(a.quantityBase) ? BigInt(a.quantityBase) : null;
  const bVal = b.visible && isBaseQuantity(b.quantityBase) ? BigInt(b.quantityBase) : null;

  const bucket = (val: bigint | null): number => {
    if (val === null) return 2;
    return val > 0n ? 0 : 1;
  };
  const ba = bucket(aVal);
  const bb = bucket(bVal);
  if (ba !== bb) return ba - bb;

  if (aVal !== null && bVal !== null && aVal !== bVal) {
    return aVal > bVal ? -1 : 1;
  }

  return a.productName.localeCompare(b.productName, 'es', { sensitivity: 'base' });
}

export function sortByNeedOrder<T>(items: readonly T[], describe: (item: T) => SortableNeedInput): T[] {
  return [...items].sort((a, b) => compareNeedItems(describe(a), describe(b)));
}

export function groupAndSortByUnit<T>(
  items: readonly T[],
  describe: (item: T) => SortableNeedInput,
): { unit: SortUnit; items: T[] }[] {
  return (['L', 'KG'] as const)
    .map((unit) => ({
      unit,
      items: sortByNeedOrder(
        items.filter((item) => describe(item).unit === unit),
        describe,
      ),
    }))
    .filter((group) => group.items.length > 0);
}
