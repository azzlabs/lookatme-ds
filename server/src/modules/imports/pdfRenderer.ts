import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { SERVER_ROOT } from '../../lib/paths.js';

/** Percorso del worker: sorgente .ts in sviluppo/test, bundle .js in produzione. */
function workerPath(): string {
  return import.meta.url.endsWith('.ts')
    ? path.join(SERVER_ROOT, 'src', 'modules', 'imports', 'pdfWorker.ts')
    : path.join(SERVER_ROOT, 'dist', 'modules', 'imports', 'pdfWorker.js');
}

type Reply =
  | { type: 'opened'; numPages: number }
  | { type: 'page'; page: number; width: number; height: number; png: ArrayBuffer }
  | { type: 'error'; message: string };

export class PdfError extends Error {}

/**
 * Renderizza un PDF pagina per pagina in un worker thread,
 * così il server resta reattivo anche con documenti grandi.
 */
export class PdfRenderer {
  private readonly worker: Worker;
  private pending: { resolve: (r: Reply) => void; reject: (e: Error) => void } | null = null;
  private exited = false;

  constructor() {
    this.worker = new Worker(workerPath());
    this.worker.on('message', (msg: Reply) => {
      const p = this.pending;
      this.pending = null;
      if (!p) return;
      if (msg.type === 'error') p.reject(new PdfError(msg.message));
      else p.resolve(msg);
    });
    this.worker.on('error', (err) => this.fail(err as Error));
    this.worker.on('exit', (code) => {
      this.exited = true;
      if (code !== 0) this.fail(new Error(`Il worker PDF è terminato (codice ${code})`));
    });
  }

  private fail(err: Error) {
    const p = this.pending;
    this.pending = null;
    p?.reject(err);
  }

  private request(msg: unknown): Promise<Reply> {
    if (this.exited) return Promise.reject(new Error('Il worker PDF non è attivo'));
    if (this.pending) return Promise.reject(new Error('Richiesta già in corso'));
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
      this.worker.postMessage(msg);
    });
  }

  async open(file: string): Promise<number> {
    const r = await this.request({ type: 'open', file });
    if (r.type !== 'opened') throw new Error('Risposta inattesa dal worker PDF');
    return r.numPages;
  }

  async render(page: number, maxWidth: number, maxHeight: number): Promise<Buffer> {
    const r = await this.request({ type: 'render', page, maxWidth, maxHeight });
    if (r.type !== 'page') throw new Error('Risposta inattesa dal worker PDF');
    return Buffer.from(r.png);
  }

  async close(): Promise<void> {
    if (this.exited) return;
    const exited = new Promise<void>((resolve) => this.worker.once('exit', () => resolve()));
    this.worker.postMessage({ type: 'close' });
    // Se il worker non si chiude da solo entro poco, lo si termina.
    const timer = setTimeout(() => void this.worker.terminate(), 2000);
    await exited;
    clearTimeout(timer);
  }
}
