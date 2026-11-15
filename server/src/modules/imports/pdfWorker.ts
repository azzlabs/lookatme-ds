/**
 * Worker thread che renderizza le pagine di un PDF in PNG (pdfjs-dist + @napi-rs/canvas).
 *
 * File autonomo (solo import di pacchetti, sintassi TypeScript cancellabile): in sviluppo e nei
 * test Node lo esegue direttamente con il type stripping, in produzione viene compilato da tsup.
 *
 * Protocollo (postMessage):
 *   → { type: 'open', file }                         ← { type: 'opened', numPages }
 *   → { type: 'render', page, maxWidth, maxHeight }  ← { type: 'page', page, width, height, png }
 *   → { type: 'close' }
 *   ← { type: 'error', message } per qualsiasi errore
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parentPort } from 'node:worker_threads';
import { createCanvas } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

type Request =
  | { type: 'open'; file: string }
  | { type: 'render'; page: number; maxWidth: number; maxHeight: number }
  | { type: 'close' };

const require = createRequire(import.meta.url);
const pdfjsDir = path.dirname(require.resolve('pdfjs-dist/package.json'));

let task: ReturnType<typeof pdfjs.getDocument> | null = null;
let doc: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']> | null = null;

function errorMessage(err: unknown): string {
  const e = err as { name?: string; message?: string };
  if (e?.name === 'PasswordException') return 'Il PDF è protetto da password';
  if (e?.name === 'InvalidPDFException') return 'Il file non è un PDF valido o è danneggiato';
  return e?.message ?? String(err);
}

async function handle(msg: Request): Promise<void> {
  switch (msg.type) {
    case 'open': {
      const data = new Uint8Array(await readFile(msg.file));
      task = pdfjs.getDocument({
        data,
        standardFontDataUrl: path.join(pdfjsDir, 'standard_fonts') + path.sep,
        cMapUrl: path.join(pdfjsDir, 'cmaps') + path.sep,
        cMapPacked: true,
        verbosity: 0,
      });
      doc = await task.promise;
      parentPort!.postMessage({ type: 'opened', numPages: doc.numPages });
      return;
    }
    case 'render': {
      if (!doc) throw new Error('Documento non aperto');
      const page = await doc.getPage(msg.page);
      try {
        const base = page.getViewport({ scale: 1 });
        // La pagina entra nel riquadro mantenendo le proporzioni (orizzontale o verticale).
        const scale = Math.min(msg.maxWidth / base.width, msg.maxHeight / base.height);
        const viewport = page.getViewport({ scale });
        const canvas = createCanvas(
          Math.max(1, Math.round(viewport.width)),
          Math.max(1, Math.round(viewport.height)),
        );
        const ctx = canvas.getContext('2d');
        // Sfondo bianco: le pagine PDF trasparenti diventerebbero nere sugli schermi.
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas: canvas as never, canvasContext: ctx as never, viewport })
          .promise;
        const png = await canvas.encode('png');
        const buffer = png.buffer.slice(
          png.byteOffset,
          png.byteOffset + png.byteLength,
        ) as ArrayBuffer;
        parentPort!.postMessage(
          { type: 'page', page: msg.page, width: canvas.width, height: canvas.height, png: buffer },
          [buffer],
        );
      } finally {
        page.cleanup();
      }
      return;
    }
    case 'close':
      await task?.destroy();
      task = null;
      doc = null;
      parentPort!.close();
      return;
  }
}

parentPort!.on('message', (msg: Request) => {
  handle(msg).catch((err: unknown) => {
    parentPort!.postMessage({ type: 'error', message: errorMessage(err) });
  });
});
