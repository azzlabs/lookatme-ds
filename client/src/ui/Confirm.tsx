import { createContext, use, useCallback, useRef, useState, type ReactNode } from 'react';
import { Button, type ButtonVariant } from './Button.js';
import { Modal } from './Modal.js';
import { t } from '../lib/i18n.js';

export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ButtonVariant;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/** Confirmation dialog usable as `if (await confirm({...})) ...`. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((opts) => {
    resolver.current?.(false);
    setOptions(opts);
    return new Promise((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  };

  return (
    <ConfirmContext value={confirm}>
      {children}
      <Modal
        open={!!options}
        onClose={() => close(false)}
        title={options?.title ?? ''}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => close(false)}>
              {options?.cancelLabel ?? t('common.cancel')}
            </Button>
            <Button variant={options?.variant ?? 'primary'} onClick={() => close(true)} autoFocus>
              {options?.confirmLabel ?? t('common.confirm')}
            </Button>
          </>
        }
      >
        {options?.message}
      </Modal>
    </ConfirmContext>
  );
}

export function useConfirm(): ConfirmFn {
  const fn = use(ConfirmContext);
  if (!fn) throw new Error('useConfirm requires ConfirmProvider');
  return fn;
}
