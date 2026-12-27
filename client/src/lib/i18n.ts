import {
  DEFAULT_LANGUAGE,
  describeDays as sharedDescribeDays,
  formatBytes as sharedFormatBytes,
  formatDuration as sharedFormatDuration,
  LOCALES,
  parseLanguage,
  translate,
  translateMaybe,
  zodIssueMessage,
  type Language,
  type TranslationKey,
  type TranslationParams,
} from '@lookatme/shared';
import { createElement, Fragment, type ReactNode } from 'react';
import { z } from 'zod';
import { storage } from './storage.js';

/**
 * Client language. Each app (dashboard, player, operator page) remembers its own language in
 * localStorage, read when this module is first evaluated: texts computed at import time
 * therefore already use it. Changing language stores the new one and reloads the page.
 *
 * - dashboard: the user's language (from `/api/auth/me`, changeable in the profile);
 * - player and operator page: the screens' language (global setting).
 */

const APP =
  typeof location === 'undefined'
    ? 'admin'
    : location.pathname.startsWith('/play')
      ? 'player'
      : location.pathname.startsWith('/call')
        ? 'call'
        : 'admin';
const STORAGE_KEY = `lam.language.${APP}`;

let current: Language = parseLanguage(storage.get(STORAGE_KEY)) ?? DEFAULT_LANGUAGE;
if (typeof document !== 'undefined') document.documentElement.lang = current;

export const getLanguage = (): Language => current;

/** BCP 47 locale for `Intl` (dates and numbers). */
export const locale = (): string => LOCALES[current];

/**
 * Switches language: stores it and reloads the page (no-op if already in use).
 * `reload: false` only updates the stored value (used in tests).
 */
export function setLanguage(lang: Language, { reload = true } = {}): void {
  if (lang === current) return;
  storage.set(STORAGE_KEY, lang);
  if (reload && typeof location !== 'undefined') {
    location.reload();
    return;
  }
  current = lang;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}

/** Translates `key` into the current language. */
export const t = (key: TranslationKey, params?: TranslationParams): string =>
  translate(current, key, params);

/** Translates `text` if it is a translation key (e.g. messages stored or sent by the server). */
export const tMaybe = (text: string, params?: TranslationParams): string =>
  translateMaybe(current, text, params);

/**
 * Like `t`, but parameters can be React elements (e.g. a name in bold):
 * `tNode('users.deleteMessage', { name: <strong>{u.name}</strong> })`.
 */
export function tNode(key: TranslationKey, params: Record<string, ReactNode>): ReactNode {
  const plain: TranslationParams = {};
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'string' || typeof v === 'number') plain[k] = v;
  }
  // Placeholders of element parameters are left in place, then replaced with the elements.
  const text = translate(current, key, plain);
  return text.split(/(\{\w+\})/).map((part, i) => {
    const name = /^\{(\w+)\}$/.exec(part)?.[1];
    const value = name !== undefined && name in params ? params[name] : part;
    return createElement(Fragment, { key: i }, value);
  });
}

export const formatDuration = (ms: number): string => sharedFormatDuration(ms, current);
export const formatBytes = (bytes: number): string => sharedFormatBytes(bytes, current);
export const describeDays = (mask: number): string => sharedDescribeDays(mask, t);

// zod messages in forms (client-side validation) in the current language. Schema-level messages
// are translation keys and are translated where they are shown (see `tMaybe`).
z.config({ customError: (issue) => zodIssueMessage(issue as never, t) });
