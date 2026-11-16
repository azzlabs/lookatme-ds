import { z } from 'zod';
import { listQuerySchema } from './api.js';

/**
 * Contatori "chiama numero" (vedi specs/14-contatori.md): un numero che gli operatori
 * fanno avanzare da una pagina dedicata, mostrato sugli schermi dal widget `counter`.
 */

export const COUNTER_LABEL_MAX = 40;
/** Chiamate conservate per contatore (le più vecchie si eliminano). */
export const COUNTER_HISTORY_LIMIT = 500;
/** Chiamate inviate ai widget (lo storico ne mostra al massimo 20). */
export const COUNTER_WIDGET_CALLS = 20;

export const counterInputSchema = z.object({
  name: z.string().trim().min(1, 'Il nome è obbligatorio').max(100, 'Massimo 100 caratteri'),
  /** Registra chi ha chiamato quale numero. */
  keepHistory: z.boolean().default(true),
  /** Dopo questo numero si riparte da 1 (es. 99); null = nessun limite. */
  wrapAt: z.number().int().min(1, 'Minimo 1').max(999_999).nullable().default(null),
});
export type CounterInput = z.input<typeof counterInputSchema>;

export const counterResetSchema = z.object({
  value: z.number().int().min(0).max(999_999).default(0),
  clearHistory: z.boolean().default(false),
});

/** Azione dalla pagina dell'operatore: la targhetta è quella impostata sul dispositivo. */
export const counterActionSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, 'Imposta la targhetta')
    .max(COUNTER_LABEL_MAX, `Massimo ${COUNTER_LABEL_MAX} caratteri`),
});

export const countersListQuerySchema = listQuerySchema(['name', 'value', 'updatedAt']);
export type CountersListQuery = z.output<typeof countersListQuerySchema>;

export const counterCallsQuerySchema = listQuerySchema(['createdAt', 'number']);
export type CounterCallsQuery = z.output<typeof counterCallsQuerySchema>;

export interface CounterCallDto {
  id: number;
  number: number;
  /** Targhetta di chi ha chiamato (es. "Sportello 2"). */
  label: string;
  at: number;
}

export interface CounterDto {
  id: number;
  name: string;
  value: number;
  keepHistory: boolean;
  wrapAt: number | null;
  /** Token della pagina dell'operatore (`/call/<token>`). */
  publicToken: string;
  lastCall: CounterCallDto | null;
  callCount: number;
  createdAt: number;
  updatedAt: number;
}

/** Stato mostrato alla pagina dell'operatore (niente token né dati amministrativi). */
export interface CounterOperatorState {
  name: string;
  value: number;
  /** Il numero che verrà chiamato premendo il tasto (tiene conto del ritorno a 1). */
  next: number;
  lastCall: CounterCallDto | null;
  updatedAt: number;
}

/** Dati della sorgente `counter` per i widget. */
export interface CounterData {
  id: number;
  name: string;
  value: number;
  updatedAt: number;
  /** Dalla più recente. */
  calls: { number: number; label: string; at: number }[];
}

/** Messaggi server → pagina dell'operatore (`/api/ws/call`). */
export type CounterServerMessage = { type: 'state'; state: CounterOperatorState };

/** Numero con le cifre minime (es. 7 con 3 cifre → "007"). */
export const formatCounterNumber = (n: number, digits = 0) =>
  digits > 0 ? String(n).padStart(digits, '0') : String(n);

/** Prossimo numero, con il ritorno a 1 dopo `wrapAt`. */
export const nextCounterValue = (value: number, wrapAt: number | null) =>
  wrapAt !== null && value >= wrapAt ? 1 : value + 1;
