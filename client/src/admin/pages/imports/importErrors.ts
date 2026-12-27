import type { ImportErrorItem } from '@lookatme/shared';
import { t, tMaybe } from '../../../lib/i18n.js';

/** An import error, translated: the item (file or PDF page) and the message. */
export function importErrorText(e: ImportErrorItem): { item: string; message: string } {
  return {
    item: e.page ? t('importsPage.pageN', { page: e.page }) : e.item,
    message: tMaybe(e.message, e.params),
  };
}
