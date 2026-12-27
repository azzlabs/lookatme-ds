import { isTranslationKey, type TranslationKey, type Translator } from './index.js';

/** The fields of a zod issue used to build a translated message. */
export interface ZodIssueLike {
  code: string;
  message: string;
  origin?: string;
  minimum?: number | bigint;
  maximum?: number | bigint;
  inclusive?: boolean;
  format?: string;
}

const LIMIT_KEYS: Record<string, { min: TranslationKey; max: TranslationKey }> = {
  string: { min: 'validation.minChars', max: 'validation.maxChars' },
  array: { min: 'validation.minItems', max: 'validation.maxItems' },
  set: { min: 'validation.minItems', max: 'validation.maxItems' },
  number: { min: 'validation.minNumber', max: 'validation.maxNumber' },
  int: { min: 'validation.minNumber', max: 'validation.maxNumber' },
};

const FORMAT_KEYS: Record<string, TranslationKey> = {
  email: 'validation.invalidEmail',
  url: 'validation.invalidUrl',
  datetime: 'validation.invalidDateTime',
  date: 'validation.invalidDate',
  time: 'validation.invalidTime',
};

/**
 * Translated message of a zod issue. A schema-level message that is a translation key wins;
 * otherwise the message is derived from the issue code (zod's own English text is ignored).
 */
export function zodIssueMessage(issue: ZodIssueLike, t: Translator): string {
  if (isTranslationKey(issue.message)) {
    return t(issue.message, {
      minimum: Number(issue.minimum ?? 0),
      maximum: Number(issue.maximum ?? 0),
    });
  }
  switch (issue.code) {
    case 'too_small': {
      const keys = LIMIT_KEYS[issue.origin ?? ''];
      const minimum = Number(issue.minimum ?? 0);
      if (issue.origin === 'string' && minimum <= 1) return t('validation.required');
      if (!keys) return t('validation.invalid');
      return issue.inclusive === false
        ? t('validation.greaterThan', { minimum })
        : t(keys.min, { minimum, count: minimum });
    }
    case 'too_big': {
      const keys = LIMIT_KEYS[issue.origin ?? ''];
      const maximum = Number(issue.maximum ?? 0);
      if (!keys) return t('validation.invalid');
      return issue.inclusive === false
        ? t('validation.lessThan', { maximum })
        : t(keys.max, { maximum, count: maximum });
    }
    case 'invalid_format':
      return t(FORMAT_KEYS[issue.format ?? ''] ?? 'validation.invalidFormat');
    case 'invalid_value':
    case 'invalid_union':
      return t('validation.invalidOption');
    case 'invalid_type':
      return t('validation.invalidType');
    case 'not_multiple_of':
      return t('validation.invalid');
    default:
      return t('validation.invalid');
  }
}
