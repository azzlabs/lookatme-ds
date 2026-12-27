import { FITS, type Fit, type SlidesBulkAction } from '@lookatme/shared';
import { useState } from 'react';
import { Button } from '../../../ui/Button.js';
import { Field, Input, Select } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { TagInput, toTagRefs, type TagChoice } from '../../../ui/Tags.js';
import { useChannelOptions } from '../screens/screenMeta.js';
import { secToMs } from './slideMeta.js';
import { t } from '../../../lib/i18n.js';

export type BulkDialog =
  | 'addTags'
  | 'removeTags'
  | 'setTags'
  | 'duration'
  | 'display'
  | 'addToChannel'
  | 'removeFromChannel'
  | null;

const TITLES: Record<Exclude<BulkDialog, null>, string> = {
  addTags: t('slideBulk.addTags'),
  removeTags: t('slideBulk.removeTags'),
  setTags: t('slideBulk.setTags'),
  duration: t('slideBulk.duration'),
  display: t('slideBulk.display'),
  addToChannel: t('slideBulk.addToChannel'),
  removeFromChannel: t('slideBulk.removeFromChannel'),
};

/** Configuration dialogs for the bulk actions on slides. */
export function SlideBulkModal({
  dialog,
  count,
  pending,
  onClose,
  onSubmit,
}: {
  dialog: BulkDialog;
  count: number;
  pending: boolean;
  onClose: () => void;
  onSubmit: (action: SlidesBulkAction) => void;
}) {
  const [tags, setTags] = useState<TagChoice[]>([]);
  const [seconds, setSeconds] = useState(10);
  const [fit, setFit] = useState<Fit | ''>('');
  const [background, setBackground] = useState('');
  const [channelId, setChannelId] = useState('');
  const [position, setPosition] = useState<'start' | 'end'>('end');
  const [channelSec, setChannelSec] = useState('');
  const channels = useChannelOptions();

  const reset = () => {
    setTags([]);
    setFit('');
    setBackground('');
  };
  const close = () => {
    reset();
    onClose();
  };

  if (!dialog) return null;

  const submit = () => {
    switch (dialog) {
      case 'addTags':
      case 'setTags':
        onSubmit({ type: dialog, ...toTagRefs(tags) });
        break;
      case 'removeTags':
        onSubmit({ type: 'removeTags', tagIds: toTagRefs(tags).tagIds });
        break;
      case 'duration':
        onSubmit({ type: 'setDefaultDuration', durationMs: secToMs(seconds) });
        break;
      case 'addToChannel':
        onSubmit({
          type: 'addToChannel',
          channelId: Number(channelId),
          position,
          durationMs: channelSec ? secToMs(Number(channelSec)) : null,
        });
        break;
      case 'removeFromChannel':
        onSubmit({ type: 'removeFromChannel', channelId: Number(channelId) });
        break;
      case 'display':
        onSubmit({
          type: 'setDisplay',
          ...(fit ? { fit } : {}),
          ...(background ? { background } : {}),
        });
        break;
    }
    reset();
  };

  const invalid =
    ((dialog === 'addTags' || dialog === 'removeTags') && tags.length === 0) ||
    (dialog === 'duration' && !(seconds >= 1)) ||
    (dialog === 'display' && !fit && !background) ||
    ((dialog === 'addToChannel' || dialog === 'removeFromChannel') && !channelId);

  return (
    <Modal
      open
      onClose={close}
      title={TITLES[dialog]}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button variant="info" disabled={invalid} loading={pending} onClick={submit}>
            Applica a {count} slide
          </Button>
        </>
      }
    >
      {(dialog === 'addTags' || dialog === 'setTags' || dialog === 'removeTags') && (
        <Field
          label={t('fields.tag')}
          hint={
            dialog === 'setTags'
              ? t('slideBulk.setTagsHint')
              : dialog === 'removeTags'
                ? t('slideBulk.removeTagsHint')
                : t('slideBulk.addTagsHint')
          }
        >
          {(a) => (
            <TagInput
              id={a.id}
              value={tags}
              onChange={setTags}
              allowCreate={dialog !== 'removeTags'}
            />
          )}
        </Field>
      )}
      {dialog === 'duration' && (
        <Field label={t('importsPage.durationSeconds')} hint={t('slideBulk.durationHint')}>
          {(a) => (
            <Input
              {...a}
              type="number"
              min={1}
              step={0.5}
              value={seconds}
              onChange={(e) => setSeconds(Number(e.target.value))}
              className="max-w-40"
              autoFocus
            />
          )}
        </Field>
      )}
      {(dialog === 'addToChannel' || dialog === 'removeFromChannel') && (
        <>
          <Field label={t('fields.channel')}>
            {(a) => (
              <Select {...a} value={channelId} onChange={(e) => setChannelId(e.target.value)}>
                <option value="">{t('schedules.chooseChannelOption')}</option>
                {(channels.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.itemCount} slide)
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {dialog === 'addToChannel' && (
            <div className="grid gap-x-4 sm:grid-cols-2">
              <Field label={t('positions.label')} hint={t('slideBulk.positionHint')}>
                {(a) => (
                  <Select
                    {...a}
                    value={position}
                    onChange={(e) => setPosition(e.target.value as 'start' | 'end')}
                  >
                    <option value="end">{t('importsPage.atEnd')}</option>
                    <option value="start">{t('importsPage.atStart')}</option>
                  </Select>
                )}
              </Field>
              <Field
                label={t('slideBulk.channelDuration')}
                hint={t('slideBulk.channelDurationHint')}
              >
                {(a) => (
                  <Input
                    {...a}
                    type="number"
                    min={1}
                    step={0.5}
                    value={channelSec}
                    onChange={(e) => setChannelSec(e.target.value)}
                  />
                )}
              </Field>
            </div>
          )}
        </>
      )}
      {dialog === 'display' && (
        <>
          <p className="mb-4 text-sm">
            Vale solo per immagini e video; le altre slide vengono saltate.
          </p>
          <Field label={t('widgetFields.fit')}>
            {(a) => (
              <Select {...a} value={fit} onChange={(e) => setFit(e.target.value as Fit | '')}>
                <option value="">{t('slideBulk.dontChange')}</option>
                {FITS.map((f) => (
                  <option key={f} value={f}>
                    {t(`fits.${f}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('importsPage.backgroundColor')}>
            {(a) => (
              <div className="flex items-center gap-3">
                <input
                  {...a}
                  type="color"
                  value={background || '#000000'}
                  onChange={(e) => setBackground(e.target.value)}
                  className="h-9 w-14 cursor-pointer rounded-default border border-gray-400 bg-white p-1"
                />
                {background ? (
                  <Button variant="link" size="sm" onClick={() => setBackground('')}>
                    {t('slideBulk.dontChange')}
                  </Button>
                ) : (
                  <span className="text-sm text-gray-500">{t('slideBulk.dontChange')}</span>
                )}
              </div>
            )}
          </Field>
        </>
      )}
    </Modal>
  );
}
