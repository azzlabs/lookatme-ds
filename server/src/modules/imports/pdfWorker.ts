/**
 * Worker thread that renders a PDF's pages to PNG (pdfjs-dist + @napi-rs/canvas).
 *
 * Self-contained file (package imports only, erasable TypeScript syntax): in development and
 * tests Node runs it directly with type stripping, in production it is compiled by tsup.
 *
 * Protocol (postMessage):
 *   → { type: 'open', file }                         ← { type: 'opened', numPages }
 *   → { type: 'render', page, maxWidth, maxHeight }  ← { type: 'page', page, width, height, png }
 *   → { type: 'close' }
 *   ← { type: 'error', message } for any error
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
  // Translation keys (this file has no dependencies on shared/): the dashboard translates them.
  if (e?.name === 'PasswordException') return 'imports.errors.pdfPassword';
  if (e?.name === 'InvalidPDFException') return 'imports.errors.pdfInvalid';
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
      if (!doc) throw new Error('Document not open');
      const page = await doc.getPage(msg.page);
      try {
        const base = page.getViewport({ scale: 1 });
        // The page fits the box keeping its aspect ratio (landscape or portrait).
        const scale = Math.min(msg.maxWidth / base.width, msg.maxHeight / base.height);
        const viewport = page.getViewport({ scale });
        const canvas = createCanvas(
          Math.max(1, Math.round(viewport.width)),
          Math.max(1, Math.round(viewport.height)),
        );
        const ctx = canvas.getContext('2d');
        // White background: transparent PDF pages would turn black on the screens.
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
