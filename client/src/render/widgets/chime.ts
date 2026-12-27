let audio: AudioContext | null = null;

/**
 * Synthesized "ding-dong" (no audio file to download). If the browser blocks automatic
 * audio nothing plays: in kiosk mode it must be allowed (see docs/kiosk.md).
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
    // Audio not available.
  }
}
