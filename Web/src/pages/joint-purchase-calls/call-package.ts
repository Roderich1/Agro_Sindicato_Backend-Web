import { formatBaseValue, formatQuantity, groupDecimal, isBaseQuantity, type BaseUnit } from '../../lib/quantity';
import type { JointPurchasePackage } from '../../types/joint-purchase-calls';

export const PACKAGE_LABEL_MAX = 80;

const MAX_BASE = 9223372036854775807n;
export const PACKAGE_UNITS = { G: ['kg', 'g'], ML: ['L', 'mL'] } as const;
type CaptureUnit = (typeof PACKAGE_UNITS)[BaseUnit][number];

interface PackagePreset {
  label: string;
  content: string;
  unit: CaptureUnit;
}

export const PACKAGE_PRESETS: Record<BaseUnit, PackagePreset[]> = {
  G: [
    { label: 'Bolsa de 25 kg', content: '25', unit: 'kg' },
    { label: 'Bolsa de 40 kg', content: '40', unit: 'kg' },
    { label: 'Bolsa de 50 kg', content: '50', unit: 'kg' },
    { label: 'Bolsa de 1 kg', content: '1', unit: 'kg' },
  ],
  ML: [
    { label: 'Bidón de 20 L', content: '20', unit: 'L' },
    { label: 'Galón de 5 L', content: '5', unit: 'L' },
    { label: 'Botella de 1 L', content: '1', unit: 'L' },
    { label: 'Frasco de 250 mL', content: '250', unit: 'mL' },
  ],
};

export interface PackageDraft extends PackagePreset {
  preset: string;
}

export function packageContentBase(raw: string, unit: CaptureUnit): string | null {
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(raw.trim());
  if (!match || match[1]!.length > 19 || (match[2]?.length ?? 0) > 19) return null;
  const fraction = (match[2] ?? '').replace(/0+$/, '');
  const major = unit === 'L' || unit === 'kg';
  if (fraction.length > (major ? 3 : 0)) return null;
  const base = major
    ? BigInt(match[1]!) * 1000n + BigInt(fraction.padEnd(3, '0'))
    : BigInt(match[1]!);
  return base > 0n && base <= MAX_BASE ? base.toString() : null;
}

export function packageDatum(draft: PackageDraft | undefined): Required<JointPurchasePackage> | null {
  if (!draft) return { package_label: null, package_content_base: null };
  const label = draft.label.trim();
  const content = packageContentBase(draft.content, draft.unit);
  return label && label.length <= PACKAGE_LABEL_MAX && content
    ? { package_label: label, package_content_base: content }
    : null;
}

export function initialPackage(data: JointPurchasePackage, unit: BaseUnit): PackageDraft | undefined {
  if (!data.package_label || !data.package_content_base || !isBaseQuantity(data.package_content_base)) return undefined;
  const found = PACKAGE_PRESETS[unit].find((preset) =>
    preset.label === data.package_label && packageContentBase(preset.content, preset.unit) === data.package_content_base,
  );
  return found
    ? { ...found, preset: found.label }
    : { preset: 'custom', label: data.package_label, content: data.package_content_base, unit: PACKAGE_UNITS[unit][1] };
}

export function formatCallQuantity(base: string | null, unit: BaseUnit): string | null {
  if (base && isBaseQuantity(base) && BigInt(base) > 0n && BigInt(base) < 1000n) {
    return formatBaseValue(base, unit);
  }
  return formatQuantity(base, unit);
}

export function packageOrderText(base: string | null, unit: BaseUnit, data?: JointPurchasePackage): string | null {
  if (!data?.package_label || !isBaseQuantity(data.package_content_base) || !isBaseQuantity(base)) return null;
  const total = BigInt(base);
  const content = BigInt(data.package_content_base);
  if (content === 0n || total % content !== 0n) return null;
  const equivalent = formatCallQuantity(base, unit)?.replace(/ KG$/, ' kg');
  return `${groupDecimal((total / content).toString())} × ${data.package_label} (${equivalent})`;
}
