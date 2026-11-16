import { Checkbox, Field, Input, Switch } from '../../../ui/Form.js';

export interface CounterForm {
  name: string;
  keepHistory: boolean;
  wrapAt: number | null;
}

/** Campi del contatore (creazione e modifica). */
export function CounterFields({
  value,
  onChange,
  errors,
}: {
  value: CounterForm;
  onChange: (v: CounterForm) => void;
  errors: Record<string, string>;
}) {
  return (
    <>
      <Field label="Nome" required error={errors.name} hint='Es. "Anagrafe" o "Banco salumi"'>
        {(a) => (
          <Input
            {...a}
            autoFocus
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          />
        )}
      </Field>
      <div className="mb-4">
        <Switch
          label="Tieni lo storico di chi ha chiamato quale numero"
          checked={value.keepHistory}
          onChange={(keepHistory) => onChange({ ...value, keepHistory })}
        />
      </div>
      <Field
        label="Ricomincia da 1"
        error={errors.wrapAt}
        hint="Utile con i biglietti numerati a rotolo (es. dopo il 99)."
      >
        {(a) => (
          <div className="flex flex-wrap items-center gap-3">
            <Checkbox
              label="dopo il numero"
              checked={value.wrapAt !== null}
              onChange={(e) => onChange({ ...value, wrapAt: e.target.checked ? 99 : null })}
            />
            {value.wrapAt !== null && (
              <Input
                {...a}
                type="number"
                min={1}
                value={value.wrapAt}
                onChange={(e) => onChange({ ...value, wrapAt: Number(e.target.value) || 1 })}
                className="w-28"
              />
            )}
          </div>
        )}
      </Field>
    </>
  );
}
