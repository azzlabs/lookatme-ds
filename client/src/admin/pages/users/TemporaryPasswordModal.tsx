import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../ui/Button.js';
import { Alert } from '../../../ui/Feedback.js';
import { Modal } from '../../../ui/Modal.js';

/** Mostra una password temporanea (una sola volta) con il bottone per copiarla. */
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
      // clipboard non disponibile (es. HTTP non sicuro): l'utente copia a mano
    }
  };

  return (
    <Modal
      open={!!info}
      onClose={() => {
        setCopied(false);
        onClose();
      }}
      title="Password temporanea"
      footer={<Button onClick={onClose}>Ho preso nota</Button>}
    >
      <Alert tone="warning">
        Questa password viene mostrata <strong>una sola volta</strong>. Comunicala a {info?.name}:
        al primo accesso dovrà sceglierne una nuova.
      </Alert>
      <p className="mb-1 text-sm">Email</p>
      <p className="mb-3 font-bold text-gray-800">{info?.email}</p>
      <p className="mb-1 text-sm">Password</p>
      <div className="flex items-center gap-2">
        <code className="flex-1 rounded-default border border-border bg-gray-100 px-3 py-2 font-mono text-lg tracking-wider text-gray-900 select-all">
          {info?.password}
        </code>
        <Button variant="light" icon={copied ? Check : Copy} onClick={copy}>
          {copied ? 'Copiata' : 'Copia'}
        </Button>
      </div>
    </Modal>
  );
}
