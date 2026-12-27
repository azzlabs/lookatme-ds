import {
  compositionConfigSchema,
  DEFAULT_DURATION_MS,
  type CompositionConfig,
  type RenderDataDto,
  type SlideDetailDto,
} from '@lookatme/shared';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../../../lib/api.js';
import { errorMessage } from '../../../../lib/forms.js';
import { Alert } from '../../../../ui/Feedback.js';
import { Spinner } from '../../../../ui/Spinner.js';
import { CompositionEditor } from './CompositionEditor.js';

/** Loads the composition's included slides and media, then opens the editor. */
export function CompositionEditorPage({ detail }: { detail: SlideDetailDto | null }) {
  const render = useQuery({
    queryKey: ['slide-render', detail?.id],
    queryFn: () => apiFetch<RenderDataDto>(`/api/slides/${detail!.id}/render-data`),
    enabled: !!detail,
    staleTime: 0,
  });
  if (detail && render.isPending) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }
  if (render.error) return <Alert tone="danger">{errorMessage(render.error)}</Alert>;
  return (
    <CompositionEditor
      key={detail?.id ?? 'new'}
      slideId={detail?.id ?? null}
      name={detail?.name ?? ''}
      config={(detail?.config as CompositionConfig) ?? compositionConfigSchema.parse({})}
      durationMs={detail?.defaultDurationMs ?? DEFAULT_DURATION_MS}
      tags={(detail?.tags ?? []).map((t) => ({ id: t.id, name: t.name, color: t.color }))}
      updatedAt={detail?.updatedAt ?? null}
      media={render.data?.media ?? {}}
      slides={render.data?.slides ?? {}}
      ancestors={detail?.ancestors ?? []}
    />
  );
}
