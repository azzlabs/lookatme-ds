import {
  CHANNEL_LAYOUT_LABELS,
  CHANNEL_LAYOUTS,
  channelInputSchema,
  EASINGS,
  formatDuration,
  slideshowOptionsSchema,
  TRANSITION_LABELS,
  TRANSITIONS,
  type ChannelDetailDto,
  type SlideshowOptions,
} from '@lookatme/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Copy,
  Monitor,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  SkipBack,
  SkipForward,
  Smartphone,
  ToggleLeft,
  ToggleRight,
  Trash2,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { useCan, useTimezone } from '../../../lib/auth.js';
import { RenderEnvProvider } from '../../../render/widgets/context.js';
import { cn } from '../../../lib/cn.js';
import { errorMessage } from '../../../lib/forms.js';
import { ChannelRenderer, type ChannelControls } from '../../../render/ChannelRenderer.js';
import { ScaledStage } from '../../../render/ScaledStage.js';
import { Button, ButtonLink, IconButton } from '../../../ui/Button.js';
import { Card, CardBody, CardHeader } from '../../../ui/Card.js';
import { useConfirm } from '../../../ui/Confirm.js';
import { Alert, EmptyState, PageHeading } from '../../../ui/Feedback.js';
import { Checkbox, Field, Input, Select, Switch, Textarea } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { Spinner } from '../../../ui/Spinner.js';
import { useToast } from '../../../ui/Toast.js';
import { msToSec, secToMs } from '../slides/slideMeta.js';
import {
  applyDuration,
  fromDetail,
  fromSlide,
  toInput,
  totalDuration,
  toPreviewChannel,
  type EditorItem,
} from './channelEditorState.js';
import { ChannelItemsList } from './ChannelItemsList.js';
import { SlidePickerModal } from './SlidePickerModal.js';

const EASING_LABELS: Record<(typeof EASINGS)[number], string> = {
  linear: 'Lineare',
  ease: 'Morbida',
  'ease-in': 'Accelerata',
  'ease-out': 'Decelerata',
  'ease-in-out': 'Accelerata e decelerata',
};

export function ChannelEditorPage() {
  const id = Number(useParams().id);
  const query = useQuery({
    queryKey: ['channels', 'detail', id],
    queryFn: () => apiFetch<ChannelDetailDto>(`/api/channels/${id}`),
  });
  if (query.isPending) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }
  if (query.error) return <Alert tone="danger">{errorMessage(query.error)}</Alert>;
  // Montato per id: un aggiornamento fatto da altri non cancella le modifiche locali.
  return <ChannelEditor key={query.data.id} channel={query.data} />;
}

interface Meta {
  name: string;
  slug: string;
  description: string;
  background: string;
  layout: (typeof CHANNEL_LAYOUTS)[number];
  layoutOptions: SlideshowOptions;
}

function ChannelEditor({ channel }: { channel: ChannelDetailDto }) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const canEdit = useCan('editor');

  const [meta, setMeta] = useState<Meta>({
    name: channel.name,
    slug: channel.slug,
    description: channel.description,
    background: channel.background,
    layout: channel.layout,
    layoutOptions: channel.layoutOptions,
  });
  const [items, setItems] = useState<EditorItem[]>(() => fromDetail(channel));
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [bulkSec, setBulkSec] = useState(10);
  const [includeVideos, setIncludeVideos] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [portrait, setPortrait] = useState(false);
  const controls = useRef<ChannelControls>(null);
  const timezone = useTimezone();
  const renderEnv = useMemo(() => ({ now: Date.now, timezone }), [timezone]);

  const blocker = useBlocker(dirty && !leaving);

  const changeItems = (next: EditorItem[]) => {
    setItems(next);
    setDirty(true);
  };
  const changeMeta = (p: Partial<Meta>) => {
    setMeta((m) => ({ ...m, ...p }));
    setDirty(true);
  };
  const changeOptions = (p: Partial<SlideshowOptions>) =>
    changeMeta({ layoutOptions: { ...meta.layoutOptions, ...p } });

  const save = useMutation({
    mutationFn: async () => {
      const body = { ...meta, layoutOptions: slideshowOptionsSchema.parse(meta.layoutOptions) };
      const parsed = channelInputSchema.safeParse(body);
      if (!parsed.success) {
        setErrors(
          Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])),
        );
        throw new Error('Controlla i campi evidenziati');
      }
      setErrors({});
      await apiFetch(`/api/channels/${channel.id}`, { method: 'PUT', body });
      return apiFetch<ChannelDetailDto>(`/api/channels/${channel.id}/items`, {
        method: 'PUT',
        body: { items: toInput(items) },
      });
    },
    onSuccess: (saved) => {
      setItems(fromDetail(saved));
      setSelected(new Set());
      setDirty(false);
      toast.success('Canale salvato');
      qc.setQueryData(['channels', 'detail', channel.id], saved);
      void qc.invalidateQueries({ queryKey: ['channels'] });
    },
    onError: (err) => {
      const details = (err as { details?: Record<string, string[]> }).details;
      if (details && typeof details === 'object') {
        setErrors(
          Object.fromEntries(
            Object.entries(details).map(([k, v]) => [k, String(Array.isArray(v) ? v[0] : v)]),
          ),
        );
      }
      toast.error(
        errorMessage(err) === 'Errore imprevisto' ? (err as Error).message : errorMessage(err),
      );
    },
  });

  const remove = useMutation({
    mutationFn: () => apiFetch<void>(`/api/channels/${channel.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setLeaving(true);
      toast.success('Canale eliminato');
      void qc.invalidateQueries({ queryKey: ['channels'] });
      void navigate('/admin/channels', { replace: true });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const duplicate = useMutation({
    mutationFn: () =>
      apiFetch<ChannelDetailDto>(`/api/channels/${channel.id}/duplicate`, { method: 'POST' }),
    onSuccess: (copy) => {
      toast.success('Canale duplicato');
      void qc.invalidateQueries({ queryKey: ['channels'] });
      void navigate(`/admin/channels/${copy.id}`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const preview = useMemo(
    () => toPreviewChannel(channel.id, meta.name, meta.background, meta.layoutOptions, items),
    [channel.id, meta.name, meta.background, meta.layoutOptions, items],
  );
  const activeCount = items.filter((i) => i.isEnabled).length;
  const sel = selected.size ? selected : null;
  const o = meta.layoutOptions;

  return (
    <>
      <PageHeading
        title={meta.name || 'Canale'}
        actions={
          <>
            <ButtonLink to="/admin/channels" variant="light" icon={ArrowLeft}>
              Canali
            </ButtonLink>
            {canEdit && (
              <>
                <Button
                  variant="light"
                  icon={Copy}
                  loading={duplicate.isPending}
                  onClick={() => duplicate.mutate()}
                >
                  Duplica
                </Button>
                <Button
                  variant="danger"
                  icon={Trash2}
                  loading={remove.isPending}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: 'Eliminare il canale?',
                        message: (
                          <>
                            “{channel.name}” verrà eliminato. Le slide restano nella libreria.
                            {channel.screens.length > 0 && (
                              <>
                                {' '}
                                Gli schermi che lo usano (
                                {channel.screens.map((s) => s.name).join(', ')}) resteranno senza
                                canale.
                              </>
                            )}
                          </>
                        ),
                        confirmLabel: 'Elimina',
                        variant: 'danger',
                      })
                    )
                      remove.mutate();
                  }}
                >
                  Elimina
                </Button>
                <Button
                  variant="info"
                  icon={Save}
                  split
                  loading={save.isPending}
                  disabled={!dirty}
                  onClick={() => save.mutate()}
                >
                  Salva
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="grid gap-x-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="min-w-0">
          <Card>
            <CardHeader
              title={`Slide (${items.length})`}
              actions={
                canEdit && (
                  <Button size="sm" icon={Plus} onClick={() => setPickerOpen(true)}>
                    Aggiungi slide
                  </Button>
                )
              }
            />
            {items.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 text-sm">
                <Input
                  type="search"
                  aria-label="Filtra le slide del canale"
                  placeholder="Filtra per nome o tag"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  className="w-48 py-1 text-sm"
                />
                {canEdit && (
                  <>
                    <span className="ml-auto flex items-center gap-1">
                      Durata
                      <Input
                        type="number"
                        min={1}
                        step={0.5}
                        aria-label="Durata da applicare in secondi"
                        value={bulkSec}
                        onChange={(e) => setBulkSec(Number(e.target.value))}
                        className="w-20 py-1 text-sm"
                      />
                      s
                    </span>
                    <Button
                      size="sm"
                      variant="info"
                      disabled={!(bulkSec >= 1)}
                      onClick={() =>
                        changeItems(applyDuration(items, secToMs(bulkSec), sel, includeVideos))
                      }
                    >
                      {sel ? `Applica alle ${sel.size} selezionate` : 'Applica a tutte'}
                    </Button>
                    <Checkbox
                      label="Includi i video fino alla fine"
                      checked={includeVideos}
                      onChange={(e) => setIncludeVideos(e.target.checked)}
                    />
                  </>
                )}
              </div>
            )}
            {canEdit && selected.size > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-primary/20 bg-primary/10 px-4 py-2 text-sm">
                <span className="font-bold">{selected.size} selezionate</span>
                <Button
                  size="sm"
                  variant="light"
                  icon={ToggleRight}
                  onClick={() =>
                    changeItems(
                      items.map((i) => (selected.has(i.key) ? { ...i, isEnabled: true } : i)),
                    )
                  }
                >
                  Attiva
                </Button>
                <Button
                  size="sm"
                  variant="light"
                  icon={ToggleLeft}
                  onClick={() =>
                    changeItems(
                      items.map((i) => (selected.has(i.key) ? { ...i, isEnabled: false } : i)),
                    )
                  }
                >
                  Disattiva
                </Button>
                <Button
                  size="sm"
                  variant="light"
                  icon={RotateCcw}
                  onClick={() =>
                    changeItems(
                      items.map((i) => (selected.has(i.key) ? { ...i, durationMs: null } : i)),
                    )
                  }
                >
                  Durata predefinita
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  icon={Trash2}
                  onClick={() => {
                    changeItems(items.filter((i) => !selected.has(i.key)));
                    setSelected(new Set());
                  }}
                >
                  Togli dal canale
                </Button>
                <Button
                  size="sm"
                  variant="link"
                  className="ml-auto"
                  onClick={() => setSelected(new Set())}
                >
                  Annulla selezione
                </Button>
                <Button
                  size="sm"
                  variant="link"
                  onClick={() => setSelected(new Set(items.map((i) => i.key)))}
                >
                  Seleziona tutte
                </Button>
              </div>
            )}
            {items.length === 0 ? (
              <EmptyState
                icon={Plus}
                title="Il canale è vuoto"
                action={
                  canEdit && (
                    <Button icon={Plus} onClick={() => setPickerOpen(true)}>
                      Aggiungi slide
                    </Button>
                  )
                }
              >
                Aggiungi le slide da mostrare, in ordine. Puoi aggiungere in un colpo tutte quelle
                con un tag.
              </EmptyState>
            ) : (
              <ChannelItemsList
                items={items}
                onChange={changeItems}
                selected={selected}
                onSelect={setSelected}
                filter={filter}
                readOnly={!canEdit}
              />
            )}
            {items.length > 0 && (
              <div className="flex flex-wrap justify-between gap-2 border-t border-border bg-gray-100 px-4 py-2 text-sm">
                <span>
                  {activeCount} slide attive su {items.length}
                </span>
                <span>
                  Durata di un giro:{' '}
                  <strong className="text-gray-800">{formatDuration(totalDuration(items))}</strong>
                </span>
                {canEdit && (
                  <Button
                    size="sm"
                    variant="link"
                    className="p-0"
                    onClick={() => changeItems(items.map((i) => ({ ...i, durationMs: null })))}
                  >
                    Ripristina durate predefinite
                  </Button>
                )}
              </div>
            )}
          </Card>
        </div>

        <div className="min-w-0">
          <Card>
            <CardHeader
              title="Anteprima"
              actions={
                <div className="flex items-center gap-1">
                  <IconButton
                    icon={SkipBack}
                    label="Slide precedente"
                    onClick={() => controls.current?.prev()}
                  />
                  <IconButton
                    icon={playing ? Pause : Play}
                    label={playing ? 'Pausa' : 'Riproduci'}
                    onClick={() => setPlaying((p) => !p)}
                  />
                  <IconButton
                    icon={SkipForward}
                    label="Slide successiva"
                    onClick={() => controls.current?.next()}
                  />
                  <IconButton
                    icon={portrait ? Monitor : Smartphone}
                    label={portrait ? 'Orizzontale' : 'Verticale'}
                    onClick={() => setPortrait((p) => !p)}
                  />
                </div>
              }
            />
            <CardBody>
              <ScaledStage
                width={portrait ? 1080 : 1920}
                height={portrait ? 1920 : 1080}
                className={cn(
                  'mx-auto w-full rounded-default',
                  portrait ? 'aspect-[9/16] max-h-[60vh]' : 'aspect-video',
                )}
              >
                {preview.channel.items.length ? (
                  <RenderEnvProvider value={renderEnv}>
                    <ChannelRenderer
                      key={`${preview.channel.layoutOptions.order}`}
                      channel={preview.channel}
                      slides={preview.slides}
                      media={preview.media}
                      playing={playing}
                      preview
                      controlRef={controls}
                    />
                  </RenderEnvProvider>
                ) : (
                  <div className="flex h-full items-center justify-center text-5xl text-gray-500">
                    Nessuna slide attiva
                  </div>
                )}
              </ScaledStage>
              <p className="mt-2 text-xs text-gray-500">
                L’anteprima mostra le modifiche non ancora salvate.
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Impostazioni" />
            <CardBody>
              <fieldset disabled={!canEdit}>
                <div className="grid gap-x-4 sm:grid-cols-2">
                  <Field label="Nome" required error={errors.name}>
                    {(a) => (
                      <Input
                        {...a}
                        value={meta.name}
                        onChange={(e) => changeMeta({ name: e.target.value })}
                      />
                    )}
                  </Field>
                  <Field label="Slug" required error={errors.slug}>
                    {(a) => (
                      <Input
                        {...a}
                        value={meta.slug}
                        onChange={(e) => changeMeta({ slug: e.target.value })}
                        className="font-mono text-sm"
                      />
                    )}
                  </Field>
                </div>
                <Field label="Descrizione">
                  {(a) => (
                    <Textarea
                      {...a}
                      rows={2}
                      value={meta.description}
                      onChange={(e) => changeMeta({ description: e.target.value })}
                    />
                  )}
                </Field>
                <div className="grid gap-x-4 sm:grid-cols-2">
                  <Field label="Visualizzazione" hint="Scroll e griglia arriveranno in seguito.">
                    {(a) => (
                      <Select
                        {...a}
                        value={meta.layout}
                        onChange={(e) => changeMeta({ layout: e.target.value as Meta['layout'] })}
                      >
                        {CHANNEL_LAYOUTS.map((l) => (
                          <option key={l} value={l}>
                            {CHANNEL_LAYOUT_LABELS[l]}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <Field label="Sfondo">
                    {(a) => (
                      <div>
                        <input
                          {...a}
                          type="color"
                          value={meta.background}
                          onChange={(e) => changeMeta({ background: e.target.value })}
                          className="h-9 w-14 cursor-pointer rounded-default border border-gray-400 bg-white p-1"
                        />
                      </div>
                    )}
                  </Field>
                  <Field label="Transizione">
                    {(a) => (
                      <Select
                        {...a}
                        value={o.transition}
                        onChange={(e) =>
                          changeOptions({
                            transition: e.target.value as SlideshowOptions['transition'],
                          })
                        }
                      >
                        {TRANSITIONS.map((t) => (
                          <option key={t} value={t}>
                            {TRANSITION_LABELS[t]}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <Field label={`Durata transizione: ${msToSec(o.transitionMs)} s`}>
                    {(a) => (
                      <input
                        {...a}
                        type="range"
                        min={0}
                        max={3000}
                        step={100}
                        value={o.transitionMs}
                        onChange={(e) => changeOptions({ transitionMs: Number(e.target.value) })}
                        className="w-full accent-primary"
                      />
                    )}
                  </Field>
                  <Field label="Andamento">
                    {(a) => (
                      <Select
                        {...a}
                        value={o.easing}
                        onChange={(e) =>
                          changeOptions({ easing: e.target.value as SlideshowOptions['easing'] })
                        }
                      >
                        {EASINGS.map((e) => (
                          <option key={e} value={e}>
                            {EASING_LABELS[e]}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <Field label="Ordine">
                    {(a) => (
                      <Select
                        {...a}
                        value={o.order}
                        onChange={(e) =>
                          changeOptions({ order: e.target.value as SlideshowOptions['order'] })
                        }
                      >
                        <option value="sequential">In sequenza</option>
                        <option value="shuffle">Casuale</option>
                      </Select>
                    )}
                  </Field>
                </div>
                <div className="flex flex-col gap-2">
                  <Switch
                    label="Effetto Ken Burns sulle immagini (zoom lento)"
                    checked={o.kenBurns}
                    onChange={(v) => changeOptions({ kenBurns: v })}
                  />
                  <Switch
                    label="Barra di avanzamento"
                    checked={o.showProgress}
                    onChange={(v) => changeOptions({ showProgress: v })}
                  />
                </div>
              </fieldset>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Schermi che usano il canale" />
            <CardBody>
              {channel.screens.length === 0 ? (
                <p className="text-sm text-gray-500">
                  Nessuno schermo ha questo canale come predefinito.
                </p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {channel.screens.map((s) => (
                    <li key={s.id}>
                      <Link to={`/admin/screens/${s.id}`} className="text-primary hover:underline">
                        {s.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <SlidePickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onAdd={(slides) => changeItems([...items, ...slides.map(fromSlide)])}
      />

      <Modal
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title="Modifiche non salvate"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => blocker.reset?.()}>
              Resta qui
            </Button>
            <Button variant="danger" onClick={() => blocker.proceed?.()}>
              Esci senza salvare
            </Button>
          </>
        }
      >
        Il canale ha modifiche non salvate. Vuoi uscire comunque?
      </Modal>
    </>
  );
}
