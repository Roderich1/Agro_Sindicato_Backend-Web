import { Select, TextInput } from '../../components/ui';
import type { BaseUnit } from '../../lib/quantity';
import { PACKAGE_LABEL_MAX, PACKAGE_PRESETS, PACKAGE_UNITS, type PackageDraft } from './call-package';

export function CallPackageField({
  name, unit, draft, onChange, invalid,
}: {
  name: string;
  unit: BaseUnit;
  draft?: PackageDraft;
  onChange: (draft: PackageDraft | undefined) => void;
  invalid: boolean;
}) {
  const presets = PACKAGE_PRESETS[unit];
  const units = PACKAGE_UNITS[unit];
  const choose = (value: string) => {
    if (value === 'custom') {
      onChange({ preset: 'custom', label: '', content: '', unit: units[0] });
    } else {
      const preset = presets.find(({ label }) => label === value);
      onChange(preset ? { ...preset, preset: preset.label } : undefined);
    }
  };
  return (
    <div className="mt-2 space-y-2">
      <Select label="Modo de pedido" aria-label={`Modo de pedido de ${name}`} value={draft ? 'package' : 'free'}
        onChange={(event) => choose(event.target.value === 'package' ? presets[0]!.label : 'free')}>
        <option value="free">Libre ({units[0]})</option>
        <option value="package">Por envase</option>
      </Select>
      {draft && (
        <>
          <Select label="Presentación" aria-label={`Presentación de ${name}`} value={draft.preset} onChange={(event) => choose(event.target.value)}>
            {presets.map(({ label }) => <option key={label}>{label}</option>)}
            <option value="custom">Personalizado</option>
          </Select>
          {draft.preset === 'custom' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <TextInput label="Etiqueta" value={draft.label} maxLength={PACKAGE_LABEL_MAX}
                onChange={(event) => onChange({ ...draft, label: event.target.value })} />
              <TextInput label="Contenido por envase" inputMode="decimal" value={draft.content} maxLength={24}
                error={invalid ? 'Indique una etiqueta y un contenido positivo exacto en la unidad del producto.' : undefined}
                onChange={(event) => onChange({ ...draft, content: event.target.value })} />
              <Select label="Unidad del envase" value={draft.unit}
                onChange={(event) => onChange({ ...draft, unit: event.target.value === units[1] ? units[1] : units[0] })}>
                {units.map((item) => <option key={item}>{item}</option>)}
              </Select>
            </div>
          )}
        </>
      )}
    </div>
  );
}
