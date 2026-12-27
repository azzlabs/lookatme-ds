import { z } from 'zod';
import en from './locales/en.json';
import it from './locales/it.json';

/**
 * Internationalization shared by server and client. One JSON dictionary per language in
 * `locales/`; English is the default language and the fallback for any missing key.
 *
 * - Interpolation: `{name}` is replaced with `params.name`.
 * - Plurals: with a numeric `params.count`, `key_one` / `key_other` (Intl.PluralRules) are
 *   looked up before `key`.
 */

export const LANGUAGES = ['en', 'it'] as const;
export type Language = (typeof LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = 'en';
export const languageSchema = z.enum(LANGUAGES);

/** Each language's name in that language (for the language pickers). */
export const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', it: 'Italiano' };

/** BCP 47 locale used for dates and numbers. */
export const LOCALES: Record<Language, string> = { en: 'en-GB', it: 'it-IT' };

type Dict = { [key: string]: string | Dict };

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];
type Leaf = Leaves<typeof en>;
type PluralBase<K> = K extends `${infer B}_one` ? B : K extends `${infer B}_other` ? B : never;

/** Every key of the English dictionary (plural keys also without the `_one`/`_other` suffix). */
export type TranslationKey = Leaf | PluralBase<Leaf>;
export type TranslationParams = Record<string, string | number>;
export type Translator = (key: TranslationKey, params?: TranslationParams) => string;

/** A message to translate on the receiving side (e.g. sent over a WebSocket or stored). */
export interface Message {
  key: TranslationKey;
  params?: TranslationParams;
}

/**
 * Error whose message is a translation key: the side that shows it translates it.
 * `message` is the English text, so logs stay readable.
 */
export class TranslatableError extends Error {
  constructor(
    readonly key: TranslationKey,
    readonly params?: TranslationParams,
  ) {
    super(translate(DEFAULT_LANGUAGE, key, params));
    this.name = 'TranslatableError';
  }
}

const DICTIONARIES: Record<Language, Dict> = { en, it };

function lookup(dict: Dict, key: string): string | undefined {
  let node: string | Dict | undefined = dict;
  for (const part of key.split('.')) {
    if (typeof node !== 'object') return undefined;
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
}

const pluralRules = new Map<Language, Intl.PluralRules>();
function pluralCategory(lang: Language, count: number): string {
  let rules = pluralRules.get(lang);
  if (!rules) pluralRules.set(lang, (rules = new Intl.PluralRules(LOCALES[lang])));
  return rules.select(count);
}

function find(lang: Language, key: string, params?: TranslationParams): string | undefined {
  const dict = DICTIONARIES[lang];
  if (typeof params?.count === 'number') {
    const found =
      lookup(dict, `${key}_${pluralCategory(lang, params.count)}`) ?? lookup(dict, `${key}_other`);
    if (found !== undefined) return found;
  }
  return lookup(dict, key);
}

function interpolate(text: string, params?: TranslationParams): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    params[name] === undefined ? match : String(params[name]),
  );
}

/** Translates `key` into `lang`, falling back to English and then to the key itself. */
export function translate(lang: Language, key: TranslationKey, params?: TranslationParams): string {
  const text = find(lang, key, params) ?? find(DEFAULT_LANGUAGE, key, params) ?? key;
  return interpolate(text, params);
}

export const createTranslator =
  (lang: Language): Translator =>
  (key, params) =>
    translate(lang, key, params);

/** True if `value` is a key of the English dictionary (or the base of a plural key). */
export function isTranslationKey(value: string): value is TranslationKey {
  return (
    /^[\w-]+(\.[\w-]+)+$/.test(value) && find(DEFAULT_LANGUAGE, value, { count: 2 }) !== undefined
  );
}

/** Translates `value` if it is a key, otherwise returns it unchanged (e.g. older stored text). */
export function translateMaybe(lang: Language, value: string, params?: TranslationParams): string {
  return isTranslationKey(value) ? translate(lang, value, params) : value;
}

/** Supported language from a tag like `it-IT` or `en`; null if not supported. */
export function parseLanguage(tag: string | null | undefined): Language | null {
  const base = tag?.trim().toLowerCase().split(/[-_]/)[0];
  return (LANGUAGES as readonly string[]).includes(base ?? '') ? (base as Language) : null;
}

/** First supported language of an `Accept-Language` header, by preference. */
export function languageFromAcceptHeader(header: string | undefined): Language | null {
  if (!header) return null;
  const ranked = header
    .split(',')
    .map((part) => {
      const [tag = '', ...rest] = part.trim().split(';');
      const q = rest.find((r) => r.trim().startsWith('q='));
      return { tag, q: q ? Number(q.trim().slice(2)) || 0 : 1 };
    })
    .sort((a, b) => b.q - a.q);
  for (const { tag } of ranked) {
    const lang = parseLanguage(tag);
    if (lang) return lang;
  }
  return null;
}

/** Keys present in `lang` but missing from English, and vice versa (for tests). */
export function dictionaryDiff(lang: Language): { missing: string[]; extra: string[] } {
  const keys = (dict: Dict, prefix = ''): string[] =>
    Object.entries(dict).flatMap(([k, v]) =>
      typeof v === 'string' ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`),
    );
  const base = new Set(keys(DICTIONARIES[DEFAULT_LANGUAGE]));
  const other = new Set(keys(DICTIONARIES[lang]));
  return {
    missing: [...base].filter((k) => !other.has(k)),
    extra: [...other].filter((k) => !base.has(k)),
  };
}
