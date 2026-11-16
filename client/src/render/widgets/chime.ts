let audio: AudioContext | null = null;

/**
 * "Din-don" sintetizzato (nessun file audio da scaricare). Se il browser blocca l'audio
 * automatico non suona nulla: in kiosk va permesso (vedi docs/kiosk.md).
 */
export function playChime(): void {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
    const start = audio.currentTime + 0.02;
    for (const [freq, at] of [
      [880, 0],
      [660, 0.35],
    ] as const) {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start + at);
      gain.gain.exponentialRampToValueAtTime(0.35, start + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 0.7);
      osc.connect(gain).connect(audio.destination);
      osc.start(start + at);
      osc.stop(start + at + 0.75);
    }
  } catch {
    // Audio non disponibile.
  }
}
