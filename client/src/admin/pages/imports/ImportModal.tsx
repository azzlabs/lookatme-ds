import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  DEFAULT_DURATION_MS,
  FINISHED_IMPORT_STATUSES,
  FIT_LABELS,
  FITS,
  formatBytes,
  formatSlideName,
  IMAGE_ACCEPT,
  naturalCompare,
  stripExtension,
  type Fit,
  type ImportDto,
  type ImportKind,
} from '@lookatme/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownAZ, FileText, Images, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { errorMessage } from '../../../lib/forms.js';
import { runWithConcurrency, uploadFiles } from '../../../lib/upload.js';
import { Button } from '../../../ui/Button.js';
import { Alert } from '../../../ui/Feedback.js';
import { Field, Input, Select } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { TagInput, toTagRefs, type TagChoice } from '../../../ui/Tags.js';
import { Dropzone, ProgressBar, Tabs } from '../../../ui/Upload.js';
import { msToSec, secToMs } from '../slides/slideMeta.js';
import { ImportProgress } from './ImportProgress.js';
import { countPdfPages } from './pdfInfo.js';
import { useChannelOptions } from '../screens/screenMeta.js';

const RESOLUTIONS = [
  { value: '1920x1080', label: 'Full HD orizzontale (1920 × 1080)' },
  { value: '1080x1920', label: 'Full HD verticale (1080 × 1920)' },
  { value: '3840x2160', label: '4K orizzontale (3840 × 2160)' },
  { value: '2160x3840', label: '4K verticale (2160 × 3840)' },
];

interface ImageFile {
  key: string;
  file: File;
  preview: string;
}

let seq = 0;

function nowLabel(): string {
  return new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(),
  );
}

/** Importazione di un PDF o di immagini in blocco (vedi specs/13-importazioni.md). */
export function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [kind, setKind] = useState<ImportKind>('pdf');
  const [importId, setImportId] = useState<number | null>(null);

  const close = () => {
    setImportId(null);
    onClose();
  };

  return (
    <Modal open={open} onClose={close} size="lg" title="Importa slide">
      {importId === null ? (
        <>
          <Tabs
            value={kind}
            onChange={setKind}
            tabs={[
              { value: 'pdf', label: 'PDF' },
              { value: 'images', label: 'Immagini' },
            ]}
          />
          <ImportForm key={kind} kind={kind} onStarted={setImportId} onCancel={close} />
        </>
      ) : (
        <ImportRunning importId={importId} onClose={close} />
      )}
    </Modal>
  );
}

function ImportForm({
  kind,
  onStarted,
  onCancel,
}: {
  kind: ImportKind;
  onStarted: (id: number) => void;
  onCancel: () => void;
}) {
  const isPdf = kind === 'pdf';
  const [pdf, setPdf] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [images, setImages] = useState<ImageFile[]>([]);
  const [tagName, setTagName] = useState(isPdf ? '' : `Caricamento ${nowLabel()}`);
  const [extraTags, setExtraTags] = useState<TagChoice[]>([]);
  const [pattern, setPattern] = useState(isPdf ? '{name} — p. {page}' : '{filename}');
  const [durationSec, setDurationSec] = useState(msToSec(DEFAULT_DURATION_MS));
  const [fit, setFit] = useState<Fit>(isPdf ? 'contain' : 'cover');
  const [background, setBackground] = useState(isPdf ? '#ffffff' : '#000000');
  const [pages, setPages] = useState('');
  const [resolution, setResolution] = useState('1920x1080');
  const [quality, setQuality] = useState<'standard' | 'high'>('standard');
  const [channelId, setChannelId] = useState('');
  const [channelPosition, setChannelPosition] = useState<'start' | 'end'>('end');
  const channels = useChannelOptions();
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<'idle' | 'uploading'>('idle');
  const [uploaded, setUploaded] = useState(0);

  // URL delle anteprime: liberati tutti quando la finestra si chiude.
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const choosePdf = (file: File) => {
    setPdf(file);
    setPageCount(null);
    setTagName(stripExtension(file.name));
    countPdfPages(file).then(setPageCount, () => setPageCount(-1));
  };

  const addImages = (files: File[]) => {
    const added = files.map((file) => ({
      key: `i${++seq}`,
      file,
      preview: URL.createObjectURL(file),
    }));
    previews.current.push(...added.map((a) => a.preview));
    setImages((list) =>
      [...list, ...added].sort((a, b) => naturalCompare(a.file.name, b.file.name)),
    );
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    setImages((list) => {
      const from = list.findIndex((i) => i.key === e.active.id);
      const to = list.findIndex((i) => i.key === e.over!.id);
      return arrayMove(list, from, to);
    });
  };

  const name = isPdf ? (pdf ? stripExtension(pdf.name) : '') : tagName;
  const example = formatSlideName(pattern, {
    name: name || 'Documento',
    filename: isPdf ? name : stripExtension(images[0]?.file.name ?? 'foto'),
    page: 1,
    index: 1,
    date: new Intl.DateTimeFormat('it-IT').format(new Date()),
  });
  const ready =
    (isPdf ? !!pdf && pageCount !== -1 : images.length > 0) && tagName.trim() && durationSec >= 1;
  const total = isPdf ? 1 : images.length;

  const start = async () => {
    setError(null);
    setPhase('uploading');
    setUploaded(0);
    const [w, h] = resolution.split('x').map(Number) as [number, number];
    let imp: ImportDto;
    try {
      imp = await apiFetch<ImportDto>('/api/imports', {
        method: 'POST',
        body: {
          kind,
          name: name.trim() || tagName.trim(),
          options: {
            tagName: tagName.trim(),
            extraTagIds: toTagRefs(extraTags).tagIds,
            slideNamePattern: pattern.trim() || (isPdf ? '{name} — p. {page}' : '{filename}'),
            durationMs: secToMs(durationSec),
            fit,
            background,
            channelId: channelId ? Number(channelId) : null,
            channelPosition,
            ...(isPdf ? { pdf: { pages, targetWidth: w, targetHeight: h, quality } } : {}),
          },
        },
      });
    } catch (err) {
      setError(errorMessage(err));
      setPhase('idle');
      return;
    }

    const files = isPdf ? [pdf!] : images.map((i) => i.file);
    const failures: string[] = [];
    let progress = new Array<number>(files.length).fill(0);
    await runWithConcurrency(files, 3, async (file, i) => {
      try {
        await uploadFiles(`/api/imports/${imp.id}/files`, [file], (p) => {
          progress = progress.map((v, j) => (j === i ? p : v));
          setUploaded(progress.reduce((a, b) => a + b, 0));
        });
      } catch (err) {
        failures.push(`${file.name}: ${errorMessage(err)}`);
      }
    });

    if (failures.length === files.length) {
      await apiFetch(`/api/imports/${imp.id}/cancel`, { method: 'POST' }).catch(() => undefined);
      setError(failures.join('\n'));
      setPhase('idle');
      return;
    }
    try {
      await apiFetch(`/api/imports/${imp.id}/start`, {
        method: 'POST',
        body: isPdf ? {} : { order: images.map((i) => i.file.name) },
      });
      onStarted(imp.id);
    } catch (err) {
      setError(errorMessage(err));
      setPhase('idle');
    }
  };

  if (phase === 'uploading') {
    return (
      <div className="py-6">
        <p className="mb-2 text-gray-800">Caricamento dei file sul server…</p>
        <ProgressBar value={total ? uploaded / total : 0} label="Caricamento" />
        <p className="mt-2 text-sm text-gray-500">
          Non chiudere la finestra finché il caricamento non è finito.
        </p>
      </div>
    );
  }

  return (
    <div>
      {error && (
        <Alert tone="danger">
          <span className="whitespace-pre-line">{error}</span>
        </Alert>
      )}

      {isPdf ? (
        pdf ? (
          <div className="mb-4 flex items-center gap-3 rounded-default border border-border px-4 py-3">
            <FileText className="size-8 text-danger" aria-hidden />
            <div className="min-w-0 flex-1">
              <div className="truncate font-bold text-gray-800">{pdf.name}</div>
              <div className="text-sm text-gray-500">
                {formatBytes(pdf.size)} ·{' '}
                {pageCount === null
                  ? 'conteggio pagine…'
                  : pageCount === -1
                    ? 'non leggibile'
                    : `${pageCount} pagine`}
              </div>
            </div>
            <Button variant="link" size="sm" icon={X} onClick={() => setPdf(null)}>
              Cambia
            </Button>
          </div>
        ) : (
          <div className="mb-4">
            <Dropzone
              accept="application/pdf"
              multiple={false}
              onFiles={([f]) => f && choosePdf(f)}
              title="Trascina qui il PDF o fai clic per sceglierlo"
              hint="Ogni pagina diventerà una slide immagine"
            />
          </div>
        )
      ) : (
        <div className="mb-4">
          <Dropzone
            accept={IMAGE_ACCEPT}
            onFiles={addImages}
            compact={images.length > 0}
            hint="JPEG, PNG, WebP, GIF, SVG — una slide per immagine"
          />
          {images.length > 0 && (
            <>
              <div className="mt-3 mb-2 flex items-center justify-between text-sm">
                <span>{images.length} immagini · trascina per cambiare l'ordine</span>
                <Button
                  variant="link"
                  size="sm"
                  icon={ArrowDownAZ}
                  onClick={() =>
                    setImages((l) =>
                      [...l].sort((a, b) => naturalCompare(a.file.name, b.file.name)),
                    )
                  }
                >
                  Ordina per nome
                </Button>
              </div>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={onDragEnd}
              >
                <SortableContext items={images.map((i) => i.key)} strategy={rectSortingStrategy}>
                  <ul className="grid max-h-64 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6">
                    {images.map((img, i) => (
                      <SortableImage
                        key={img.key}
                        img={img}
                        index={i}
                        onRemove={() => setImages((l) => l.filter((x) => x.key !== img.key))}
                      />
                    ))}
                  </ul>
                </SortableContext>
              </DndContext>
            </>
          )}
        </div>
      )}

      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field
          label="Tag dell'importazione"
          required
          hint="Assegnato a tutte le slide create: servirà a ritrovarle."
        >
          {(a) => (
            <Input
              {...a}
              value={tagName}
              maxLength={50}
              onChange={(e) => setTagName(e.target.value)}
            />
          )}
        </Field>
        <Field label="Altri tag" hint="Tag esistenti da aggiungere.">
          {(a) => (
            <TagInput id={a.id} value={extraTags} onChange={setExtraTags} allowCreate={false} />
          )}
        </Field>
        <Field
          label="Nome delle slide"
          hint={
            <>
              Esempio: “{example}”. Segnaposto: {'{name} {filename} {page} {index} {date}'}
            </>
          }
        >
          {(a) => <Input {...a} value={pattern} onChange={(e) => setPattern(e.target.value)} />}
        </Field>
        <Field label="Durata (secondi)">
          {(a) => (
            <Input
              {...a}
              type="number"
              min={1}
              step={0.5}
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
            />
          )}
        </Field>
        <Field label="Adattamento">
          {(a) => (
            <Select {...a} value={fit} onChange={(e) => setFit(e.target.value as Fit)}>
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
            <div>
              <input
                {...a}
                type="color"
                value={background}
                onChange={(e) => setBackground(e.target.value)}
                className="h-9 w-14 cursor-pointer rounded-default border border-gray-400 bg-white p-1"
              />
            </div>
          )}
        </Field>
        <Field
          label="Aggiungi al canale"
          hint="Facoltativo: le slide create vengono aggiunte al canale, in ordine."
        >
          {(a) => (
            <Select {...a} value={channelId} onChange={(e) => setChannelId(e.target.value)}>
              <option value="">Non aggiungere</option>
              {(channels.data?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {channelId ? (
          <Field label="Posizione nel canale">
            {(a) => (
              <Select
                {...a}
                value={channelPosition}
                onChange={(e) => setChannelPosition(e.target.value as 'start' | 'end')}
              >
                <option value="end">In fondo</option>
                <option value="start">In cima</option>
              </Select>
            )}
          </Field>
        ) : (
          <div className="hidden sm:block" />
        )}
        {isPdf && (
          <>
            <Field label="Pagine" hint="Es. 1-5, 8. Vuoto = tutte.">
              {(a) => (
                <Input
                  {...a}
                  value={pages}
                  placeholder="Tutte"
                  onChange={(e) => setPages(e.target.value)}
                />
              )}
            </Field>
            <Field label="Risoluzione" hint="Ogni pagina viene adattata a questo riquadro.">
              {(a) => (
                <Select {...a} value={resolution} onChange={(e) => setResolution(e.target.value)}>
                  {RESOLUTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Qualità" hint="Alta = doppia risoluzione, utile per testi piccoli.">
              {(a) => (
                <Select
                  {...a}
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as 'standard' | 'high')}
                >
                  <option value="standard">Standard</option>
                  <option value="high">Alta</option>
                </Select>
              )}
            </Field>
          </>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button variant="secondary" onClick={onCancel}>
          Annulla
        </Button>
        <Button disabled={!ready} onClick={() => void start()} icon={isPdf ? FileText : Images}>
          {isPdf ? 'Importa PDF' : `Importa ${images.length || ''} immagini`}
        </Button>
      </div>
    </div>
  );
}

function SortableImage({
  img,
  index,
  onRemove,
}: {
  img: ImageFile;
  index: number;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: img.key,
  });
  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 10 : undefined,
      }}
      className="group relative aspect-square cursor-grab overflow-hidden rounded border border-border bg-gray-100 active:cursor-grabbing"
      {...attributes}
      {...listeners}
      aria-label={`${index + 1}. ${img.file.name}`}
    >
      <img src={img.preview} alt="" className="h-full w-full object-cover" draggable={false} />
      <span className="absolute top-0.5 left-0.5 rounded bg-black/60 px-1 text-[10px] text-white">
        {index + 1}
      </span>
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onRemove}
        aria-label={`Togli ${img.file.name}`}
        className="absolute top-0.5 right-0.5 rounded-full bg-black/60 p-0.5 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
      >
        <X className="size-3" />
      </button>
    </li>
  );
}

function ImportRunning({ importId, onClose }: { importId: number; onClose: () => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['import', importId],
    queryFn: () => apiFetch<ImportDto>(`/api/imports/${importId}`),
  });
  const imp = query.data;
  const finished = imp ? FINISHED_IMPORT_STATUSES.includes(imp.status) : false;

  if (!imp) return null;
  const errors = imp.errors;
  return (
    <div>
      <h5 className="mb-3 text-lg text-gray-800">{imp.name}</h5>
      <ImportProgress imp={imp} />
      {finished && (
        <div className="mt-4">
          {imp.status === 'completed' && (
            <Alert tone="success">
              Create {imp.processedItems} slide con il tag <strong>{imp.tag?.name}</strong>.
            </Alert>
          )}
          {imp.status === 'completed_with_errors' && (
            <Alert tone="warning">
              Create {imp.processedItems} slide; {imp.failedItems} elementi non sono stati
              importati.
            </Alert>
          )}
          {imp.status === 'failed' && <Alert tone="danger">Importazione non riuscita.</Alert>}
          {imp.status === 'cancelled' && <Alert tone="info">Importazione annullata.</Alert>}
          {errors.length > 0 && (
            <ul className="max-h-40 overflow-y-auto rounded-default border border-border text-sm">
              {errors.map((e, i) => (
                <li key={i} className="border-b border-border px-3 py-1.5 last:border-0">
                  <strong className="text-gray-800">{e.item}:</strong> {e.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-border pt-4">
        {!finished ? (
          <>
            <Button
              variant="secondary"
              onClick={async () => {
                await apiFetch(`/api/imports/${importId}/cancel`, { method: 'POST' }).catch(
                  () => undefined,
                );
                void qc.invalidateQueries({ queryKey: ['import', importId] });
              }}
            >
              Annulla importazione
            </Button>
            <Button onClick={onClose}>Continua in background</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Chiudi
            </Button>
            {imp.processedItems > 0 && imp.tag && (
              <Button
                onClick={() => {
                  onClose();
                  void navigate(`/admin/slides?tags=${imp.tag!.id}`);
                }}
              >
                Vedi le slide
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
