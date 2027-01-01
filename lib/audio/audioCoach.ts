import { CUES, type CueCode } from "@/lib/content/cues";

/** Minimum silence between two spoken cues. */
export const VOICE_COOLDOWN_MS = 3500;
/** The same cue waits longer, so a user who is still adjusting is not nagged. */
export const REPEAT_COOLDOWN_MS = 9000;

const CLIP_ROOT = "/audio/th";

interface ToneOptions {
  frequency: number;
  at: number;
  attack: number;
  duration: number;
  gain: number;
  type?: OscillatorType;
}

/** Decides when a cue may be spoken. Pure, so the anti-spam rules can be tested. */
export class CueGate {
  private lastAt = Number.NEGATIVE_INFINITY;
  private lastCue: string | null = null;

  allow(cue: string, now: number, urgent = false): boolean {
    const elapsed = now - this.lastAt;
    if (elapsed < VOICE_COOLDOWN_MS) return false;
    if (!urgent && cue === this.lastCue && elapsed < REPEAT_COOLDOWN_MS) return false;
    this.record(cue, now);
    return true;
  }

  /** Notes a cue that is spoken regardless, so routine cues keep their distance from it. */
  record(cue: string, now: number): void {
    this.lastAt = now;
    this.lastCue = cue;
  }
}

/**
 * Synthesised chimes plus a Thai voice. Recorded clips in /public/audio/th are used when they
 * are listed in manifest.json; otherwise the browser's own th-TH voice speaks.
 */
export class AudioCoach {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private readonly gate = new CueGate();
  private clips: ReadonlySet<string> = new Set();
  private manifestRequested = false;
  private activeClip: HTMLAudioElement | null = null;
  private muted = false;

  /** Call from a tap or click: browsers keep audio suspended until the user interacts. */
  unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.context && typeof AudioContext !== "undefined") {
      this.context = new AudioContext();
      this.output = this.context.createGain();
      this.output.gain.value = this.muted ? 0 : 1;
      // A gentle low-pass keeps every tone soft, even on small laptop speakers.
      const warmth = this.context.createBiquadFilter();
      warmth.type = "lowpass";
      warmth.frequency.value = 3200;
      this.output.connect(warmth).connect(this.context.destination);
    }
    void this.context?.resume().catch(() => undefined);
    void this.loadManifest();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.context && this.output) {
      this.output.gain.setTargetAtTime(muted ? 0 : 1, this.context.currentTime, 0.02);
    }
    if (muted) this.stopVoice();
  }

  /** Posture locked in: two slow-blooming notes, a perfect fifth apart. */
  playAligned(): void {
    this.tone({ frequency: 523.25, at: 0, attack: 0.05, duration: 1.1, gain: 0.1 });
    this.tone({ frequency: 783.99, at: 0.09, attack: 0.08, duration: 1.3, gain: 0.07 });
    this.tone({ frequency: 1567.98, at: 0.09, attack: 0.1, duration: 0.8, gain: 0.012 });
  }

  /** One of the last seconds of a hold, for users who cannot see the screen while stretching. */
  playTick(): void {
    this.tone({ frequency: 659.25, at: 0, attack: 0.01, duration: 0.22, gain: 0.05 });
  }

  /** Form slipped: a muted wooden tap. Informative, never alarming. */
  playWarning(): void {
    this.tone({ frequency: 220, at: 0, attack: 0.002, duration: 0.14, gain: 0.16, type: "triangle" });
    this.tone({ frequency: 587, at: 0, attack: 0.001, duration: 0.05, gain: 0.04 });
  }

  /** Repetition finished: a warm rolled major chord. */
  playRep(): void {
    [392, 493.88, 587.33, 783.99].forEach((frequency, index) =>
      this.tone({ frequency, at: index * 0.055, attack: 0.03, duration: 1.5, gain: 0.07 }),
    );
  }

  playComplete(): void {
    [261.63, 392, 523.25, 659.25, 783.99].forEach((frequency, index) =>
      this.tone({ frequency, at: index * 0.1, attack: 0.04, duration: 2.4, gain: 0.065 }),
    );
  }

  /**
   * Speaks a cue unless muted or still cooling down. Returns whether it was spoken.
   * Milestones (a hold starting, a finished repetition) skip the cooldown: if one went missing,
   * the user would lose count.
   */
  say(
    cue: CueCode,
    { urgent = false, milestone = false }: { urgent?: boolean; milestone?: boolean } = {},
  ): boolean {
    if (this.muted || typeof window === "undefined") return false;
    if (milestone) this.gate.record(cue, performance.now());
    else if (!this.gate.allow(cue, performance.now(), urgent)) return false;
    if (this.clips.has(cue)) this.playClip(cue);
    else this.speak(CUES[cue]);
    return true;
  }

  dispose(): void {
    this.stopVoice();
    void this.context?.close().catch(() => undefined);
    this.context = null;
    this.output = null;
  }

  private tone({ frequency, at, attack, duration, gain, type = "sine" }: ToneOptions): void {
    if (!this.context || !this.output || this.muted) return;
    const start = this.context.currentTime + at;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(envelope).connect(this.output);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.05);
  }

  private async loadManifest(): Promise<void> {
    if (this.manifestRequested) return;
    this.manifestRequested = true;
    try {
      const response = await fetch(`${CLIP_ROOT}/manifest.json`);
      const manifest = (await response.json()) as { clips?: unknown };
      if (Array.isArray(manifest.clips)) {
        this.clips = new Set(manifest.clips.filter((clip): clip is string => typeof clip === "string"));
      }
    } catch {
      // Offline or missing manifest: the speech fallback covers every cue.
    }
  }

  private playClip(cue: CueCode): void {
    this.stopVoice();
    const clip = new Audio(`${CLIP_ROOT}/${cue}.mp3`);
    this.activeClip = clip;
    clip.play().catch(() => this.speak(CUES[cue]));
  }

  private speak(text: string): void {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "th-TH";
    utterance.rate = 0.95;
    utterance.volume = 0.9;
    const voice = window.speechSynthesis
      .getVoices()
      .find((candidate) => candidate.lang.toLowerCase().replace("_", "-").startsWith("th"));
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  }

  private stopVoice(): void {
    this.activeClip?.pause();
    this.activeClip = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }
}
