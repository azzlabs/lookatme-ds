import { CircleCheck, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../../../lib/api.js';
import { cn } from '../../../lib/cn.js';
import { errorMessage } from '../../../lib/forms.js';
import { Button } from '../../../ui/Button.js';
import { t } from '../../../lib/i18n.js';

/** Checks whether the page lets itself be shown inside a slide (X-Frame-Options / CSP). */
export function FrameCheckButton({ url }: { url: string }) {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const valid = /^https?:\/\/.+/i.test(url);
  const check = async () => {
    setLoading(true);
    try {
      const r = await apiFetch<{ reachable: boolean; embeddable: boolean; reason: string }>(
        `/api/widgets/check-frame?url=${encodeURIComponent(url)}`,
      );
      setResult({
        ok: r.reachable && r.embeddable,
        text: r.reachable && r.embeddable ? t('frameCheck.okShort') : r.reason,
      });
    } catch (err) {
      setResult({ ok: false, text: errorMessage(err) });
    } finally {
      setLoading(false);
    }
  };
  const Icon = result?.ok ? CircleCheck : ShieldAlert;
  return (
    <>
      <Button
        variant="light"
        loading={loading}
        disabled={!valid}
        onClick={() => void check()}
        title={result?.text}
      >
        {t('frameCheck.check')}
      </Button>
      {result && (
        <span
          role="status"
          title={result.text}
          className={cn('flex items-center', result.ok ? 'text-success' : 'text-warning')}
        >
          <Icon className="size-5" aria-label={result.text} />
        </span>
      )}
    </>
  );
}
