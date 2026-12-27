let audioCtx: AudioContext | null = null;
const SOUND_PREF_KEY = 'meridian_alert_sound_enabled';

export function isAlertSoundEnabled(): boolean {
  try {
    const v = window.localStorage.getItem(SOUND_PREF_KEY);
    return v === null ? true : v === 'true';
  } catch {
    return true;
  }
}

export function setAlertSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

/**
 * Plays a gentle two-tone chime via Web Audio API when a price alert triggers.
 * Fails silently if autoplay policy blocks audio.
 */
export function playAlertChime(): void {
  if (!isAlertSoundEnabled()) return;
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    if (!audioCtx) audioCtx = new Ctor();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    const now = audioCtx.currentTime;
    const tones = [
      { freq: 659.25, start: 0, dur: 0.14 },
      { freq: 880, start: 0.12, dur: 0.22 },
    ];
    for (const t of tones) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(t.freq, now + t.start);
      gain.gain.setValueAtTime(0.0001, now + t.start);
      gain.gain.exponentialRampToValueAtTime(0.09, now + t.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t.start + t.dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + t.start);
      osc.stop(now + t.start + t.dur + 0.02);
    }
  } catch {
    // Ignore audio errors
  }
}
