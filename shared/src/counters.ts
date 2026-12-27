import { z } from 'zod';
import { listQuerySchema } from './api.js';
import type { Language } from './i18n/index.js';

/**
 * "Call number" counters (see specs/14-counters.md): a number that operators
 * advance from a dedicated page, shown on screens by the `counter` widget.
 */

export const COUNTER_LABEL_MAX = 40;
/** Calls kept per counter (the oldest are deleted). */
export const COUNTER_HISTORY_LIMIT = 500;
/** Calls sent to widgets (the history shows at most 20). */
export const COUNTER_WIDGET_CALLS = 20;

export const counterInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  /** Records who called which number. */
  keepHistory: z.boolean().default(true),
  /** After this number it starts again from 1 (e.g. 99); null = no limit. */
  wrapAt: z.number().int().min(1).max(999_999).nullable().default(null),
});
export type CounterInput = z.input<typeof counterInputSchema>;

export const counterResetSchema = z.object({
  value: z.number().int().min(0).max(999_999).default(0),
  clearHistory: z.boolean().default(false),
});

/** Action from the operator page: the label is the one set on the device. */
export const counterActionSchema = z.object({
  label: z.string().trim().min(1, 'validation.setLabel').max(COUNTER_LABEL_MAX),
});

export const countersListQuerySchema = listQuerySchema(['name', 'value', 'updatedAt']);
export type CountersListQuery = z.output<typeof countersListQuerySchema>;

export const counterCallsQuerySchema = listQuerySchema(['createdAt', 'number']);
export type CounterCallsQuery = z.output<typeof counterCallsQuerySchema>;

export interface CounterCallDto {
  id: number;
  number: number;
  /** Label of whoever called (e.g. "Sportello 2"). */
  label: string;
  at: number;
}

export interface CounterDto {
  id: number;
  name: string;
  value: number;
  keepHistory: boolean;
  wrapAt: number | null;
  /** Token of the operator page (`/call/<token>`). */
  publicToken: string;
  lastCall: CounterCallDto | null;
  callCount: number;
  createdAt: number;
  updatedAt: number;
}

/** State shown to the operator page (no token or administrative data). */
export interface CounterOperatorState {
  name: string;
  value: number;
  /** The number that will be called by pressing the button (accounts for wrapping to 1). */
  next: number;
  lastCall: CounterCallDto | null;
  /** Language of the page: the screens' language (global setting). */
  language: Language;
  updatedAt: number;
}

/** Data of the `counter` source for widgets. */
export interface CounterData {
  id: number;
  name: string;
  value: number;
  updatedAt: number;
  /** Most recent first. */
  calls: { number: number; label: string; at: number }[];
}

/** Server → operator page messages (`/api/ws/call`). */
export type CounterServerMessage = { type: 'state'; state: CounterOperatorState };

/** Number with minimum digits (e.g. 7 with 3 digits → "007"). */
export const formatCounterNumber = (n: number, digits = 0) =>
  digits > 0 ? String(n).padStart(digits, '0') : String(n);

/** Next number, wrapping to 1 after `wrapAt`. */
export const nextCounterValue = (value: number, wrapAt: number | null) =>
  wrapAt !== null && value >= wrapAt ? 1 : value + 1;
