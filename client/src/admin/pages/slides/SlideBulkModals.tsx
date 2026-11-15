import { FIT_LABELS, FITS, type Fit, type SlidesBulkAction } from '@lookatme/shared';
import { useState } from 'react';
import { Button } from '../../../ui/Button.js';
import { Field, Input, Select } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { TagInput, toTagRefs, type TagChoice } from '../../../ui/Tags.js';
import { useChannelOptions } from '../screens/screenMeta.js';
import { secToMs } from './slideMeta.js';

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
  addTags: 'Aggiungi tag',
  removeTags: 'Rimuovi tag',
  setTags: 'Sostituisci i tag',
  duration: 'Imposta la durata predefinita',
  display: 'Modifica la visualizzazione',
  addToChannel: 'Aggiungi a un canale',
  removeFromChannel: 'Togli da un canale',
};

/** Finestre di configurazione delle azioni bulk sulle slide. */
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
            Annulla
          </Button>
          <Button variant="info" disabled={invalid} loading={pending} onClick={submit}>
            Applica a {count} slide
          </Button>
        </>
      }
    >
      {(dialog === 'addTags' || dialog === 'setTags' || dialog === 'removeTags') && (
        <Field
          label="Tag"
          hint={
            dialog === 'setTags'
              ? 'I tag attuali delle slide selezionate verranno sostituiti con questi (lascia vuoto per toglierli tutti).'
              : dialog === 'removeTags'
                ? 'Questi tag verranno tolti dalle slide selezionate.'
                : 'Puoi scegliere tag esistenti o crearne di nuovi.'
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
        <Field
          label="Durata (secondi)"
          hint="Usata nei canali quando non indicano una durata specifica."
        >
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
          <Field label="Canale">
            {(a) => (
              <Select {...a} value={channelId} onChange={(e) => setChannelId(e.target.value)}>
                <option value="">Scegli un canale…</option>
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
              <Field label="Posizione" hint="Le slide vengono aggiunte nell'ordine della lista.">
                {(a) => (
                  <Select
                    {...a}
                    value={position}
                    onChange={(e) => setPosition(e.target.value as 'start' | 'end')}
                  >
                    <option value="end">In fondo</option>
                    <option value="start">In cima</option>
                  </Select>
                )}
              </Field>
              <Field
                label="Durata nel canale (secondi)"
                hint="Vuoto = durata predefinita di ogni slide."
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
          <Field label="Adattamento">
            {(a) => (
              <Select {...a} value={fit} onChange={(e) => setFit(e.target.value as Fit | '')}>
                <option value="">Non cambiare</option>
                {FITS.map((f) => (
                  <option key={f} value={f}>
                    {FIT_LABELS[f]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Colore di sfondo">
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
                    Non cambiare
                  </Button>
                ) : (
                  <span className="text-sm text-gray-500">Non cambiare</span>
                )}
              </div>
            )}
          </Field>
        </>
      )}
    </Modal>
  );
}
