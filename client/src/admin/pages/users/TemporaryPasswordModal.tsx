import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../ui/Button.js';
import { Alert } from '../../../ui/Feedback.js';
import { Modal } from '../../../ui/Modal.js';
import { t, tNode } from '../../../lib/i18n.js';

/** Shows a temporary password (only once) with the button to copy it. */
export function TemporaryPasswordModal({
  info,
  onClose,
}: {
  info: { name: string; email: string; password: string } | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!info) return;
    try {
      await navigator.clipboard.writeText(info.password);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard not available (e.g. insecure HTTP): the user copies by hand
    }
  };

  return (
    <Modal
      open={!!info}
      onClose={() => {
        setCopied(false);
        onClose();
      }}
      title={t('users.tempPassword')}
      footer={<Button onClick={onClose}>{t('users.tookNote')}</Button>}
    >
      <Alert tone="warning">
        {tNode('users.tempPasswordNotice', {
          once: <strong>{t('users.onlyOnce')}</strong>,
          name: info?.name ?? '',
        })}
      </Alert>
      <p className="mb-1 text-sm">{t('fields.email')}</p>
      <p className="mb-3 font-bold text-gray-800">{info?.email}</p>
      <p className="mb-1 text-sm">{t('fields.password')}</p>
      <div className="flex items-center gap-2">
        <code className="flex-1 rounded-default border border-border bg-gray-100 px-3 py-2 font-mono text-lg tracking-wider text-gray-900 select-all">
          {info?.password}
        </code>
        <Button variant="light" icon={copied ? Check : Copy} onClick={copy}>
          {copied ? t('common.copied') : t('common.copy')}
        </Button>
      </div>
    </Modal>
  );
}
