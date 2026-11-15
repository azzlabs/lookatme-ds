import type { Manifest } from '@lookatme/shared';

const done = new Set<string>();

/**
 * Scarica in anticipo nella cache del browser i media di tutti i canali del manifest
 * (anche quelli programmati più avanti), così un cambio di canale funziona anche senza rete.
 * I file hanno URL immutabili: ognuno viene scaricato una sola volta per sessione.
 * ⏭ M7: Service Worker per la riproduzione offline completa anche dopo un riavvio.
 */
export async function prefetchMedia(manifest: Manifest): Promise<void> {
  const media = Object.values(manifest.media).filter((m) => !done.has(m.url));
  // Prima le immagini (leggere), poi i video uno alla volta.
  for (const m of media.filter((x) => x.kind === 'image')) {
    done.add(m.url);
    const img = new Image();
    img.decoding = 'async';
    img.src = m.url;
  }
  for (const m of media.filter((x) => x.kind === 'video')) {
    done.add(m.url);
    try {
      const res = await fetch(m.url, { priority: 'low' } as RequestInit);
      await res.blob();
    } catch {
      done.delete(m.url); // si riproverà al prossimo manifest
    }
  }
}
