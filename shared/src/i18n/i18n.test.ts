import { describe, expect, it } from 'vitest';
import {
  dictionaryDiff,
  isTranslationKey,
  languageFromAcceptHeader,
  parseLanguage,
  translate,
  translateMaybe,
  TranslatableError,
} from './index.js';
import { zodIssueMessage } from './zod.js';
import { createTranslator } from './index.js';
import { z } from 'zod';

describe('dictionaries', () => {
  it('Italian has exactly the English keys', () => {
    expect(dictionaryDiff('it')).toEqual({ missing: [], extra: [] });
  });
});

describe('translate', () => {
  it('interpolates parameters', () => {
    expect(translate('en', 'imports.errors.invalidPageRange', { range: '3-1' })).toBe(
      'Invalid page range: "3-1"',
    );
  });
  it('chooses the plural form', () => {
    expect(translate('en', 'validation.maxChars', { maximum: 1, count: 1 })).toBe(
      'At most 1 character',
    );
    expect(translate('it', 'validation.maxChars', { maximum: 5, count: 5 })).toBe(
      'Massimo 5 caratteri',
    );
  });
  it('recognizes keys and leaves other text alone', () => {
    expect(isTranslationKey('validation.required')).toBe(true);
    expect(isTranslationKey('validation.maxChars')).toBe(true);
    expect(isTranslationKey('Testo libero')).toBe(false);
    expect(translateMaybe('it', 'validation.required')).toBe('Campo obbligatorio');
    expect(translateMaybe('it', 'Vecchio messaggio')).toBe('Vecchio messaggio');
  });
  it('keeps the English text in errors', () => {
    expect(new TranslatableError('imports.errors.noValidPages', { count: 3 }).message).toBe(
      'No valid pages (the document has 3)',
    );
  });
});

describe('languages', () => {
  it('parses tags and Accept-Language', () => {
    expect(parseLanguage('it-IT')).toBe('it');
    expect(parseLanguage('fr')).toBeNull();
    expect(languageFromAcceptHeader('fr-FR,it;q=0.8,en;q=0.5')).toBe('it');
    expect(languageFromAcceptHeader('de')).toBeNull();
  });
});

describe('zodIssueMessage', () => {
  const t = createTranslator('it');
  const messages = (schema: z.ZodType, value: unknown) =>
    schema.safeParse(value).error!.issues.map((i) => zodIssueMessage(i as never, t));
  it('derives messages from the issue code', () => {
    expect(messages(z.string().min(1), '')).toEqual(['Campo obbligatorio']);
    expect(messages(z.string().max(3), 'abcd')).toEqual(['Massimo 3 caratteri']);
    expect(messages(z.number().min(320), 10)).toEqual(['Minimo 320']);
    expect(messages(z.email(), 'x')).toEqual(['Email non valida']);
  });
  it('translates schema-level keys with their limits', () => {
    expect(messages(z.string().min(10, 'validation.passwordMinLength'), 'a')).toEqual([
      'La password deve avere almeno 10 caratteri',
    ]);
  });
});
