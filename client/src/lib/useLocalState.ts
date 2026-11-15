import { useState } from 'react';
import { storage } from './storage.js';

/** Stato ricordato in localStorage (preferenze dell'utente su questo browser). */
export function useLocalState<T extends string>(
  key: string,
  initial: T,
  allowed: readonly T[],
): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const stored = storage.get(key) as T | null;
    return stored && allowed.includes(stored) ? stored : initial;
  });
  return [
    value,
    (v: T) => {
      storage.set(key, v);
      setValue(v);
    },
  ];
}
