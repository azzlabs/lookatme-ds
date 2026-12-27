import { Checkbox, Field, Input, Switch } from '../../../ui/Form.js';
import { t } from '../../../lib/i18n.js';

export interface CounterForm {
  name: string;
  keepHistory: boolean;
  wrapAt: number | null;
}

/** Counter fields (creation and editing). */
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
      <Field label={t('fields.name')} required error={errors.name} hint={t('counters.nameHint')}>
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
          label={t('counters.keepHistory')}
          checked={value.keepHistory}
          onChange={(keepHistory) => onChange({ ...value, keepHistory })}
        />
      </div>
      <Field label={t('counters.wrap')} error={errors.wrapAt} hint={t('counters.wrapHint')}>
        {(a) => (
          <div className="flex flex-wrap items-center gap-3">
            <Checkbox
              label={t('counters.afterNumber')}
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
