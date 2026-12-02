export type SoundEffectType =
  | 'tick'
  | 'urgent'
  | 'tile'
  | 'undo'
  | 'error'
  | 'hint'
  | 'win'
  | 'exact'
  | 'gong'
  | 'combo'
  | 'lifeLost'
  | 'levelUp'
  | 'victory'
  | 'defeat'
  | 'wordHit'
  | 'wildcard'
  | 'cabecera';

const BUTTON_GONG_URL = './assets/aistudio/button-gong_26dfc93d.mp3';
const INFINITE_LOOP_URL = './assets/aistudio/infinite-loop_8ae8f147.mp3';
const CABECERA_THEME_URL = './assets/aistudio/cabecera_ff7ddcd8.mp3';
const ROUND_TRACK_URLS = {
  cifras: './assets/aistudio/Csound_66055636.mp3',
  letras: './assets/aistudio/Lsound_c7ca658e.mp3',
} as const;

export const ROUND_TRACK_DURATION_SECONDS = {
  cifras: 40,
  letras: 30,
} as const;

const INFINITE_LOOP_MODES = new Set([0, 45, 60, 90]);

export type RoundTrackPhase = keyof typeof ROUND_TRACK_URLS;

class StudioSoundEngine {
  private ctx: AudioContext | null = null;
  private readonly enabled = true;
  private muted = false;
  private volume = 0.75;
  private speechRate = 1.05;
  private unlockAttached = false;
  private gongAudio: HTMLAudioElement | null = null;
  private cabeceraAudio: HTMLAudioElement | null = null;
  private roundAudios: Partial<Record<RoundTrackPhase, HTMLAudioElement>> = {};
  private infiniteLoopAudio: HTMLAudioElement | null = null;
  private roundAudioPhase: RoundTrackPhase | null = null;
  private roundTrackActive = false;
  private infiniteLoopActive = false;
  private finishingCountdownTrack = false;

  constructor() {
    this.attachAutoUnlock();
  }

  private getNormalVolume(): number {
    if (this.muted) return 0;
    return Math.max(0.2, Math.min(1, this.volume));
  }

  private getInfiniteLoopVolume(): number {
    if (this.muted) return 0;
    return Math.max(0.03, Math.min(0.16, this.getNormalVolume() * 0.16));
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyAllAudioVolumes();
    if (muted) {
      this.stopCabecera();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  private applyAllAudioVolumes(): void {
    const normalVol = this.getNormalVolume();
    if (this.gongAudio) {
      this.gongAudio.volume = normalVol;
      this.gongAudio.muted = this.muted;
    }
    if (this.cabeceraAudio) {
      this.cabeceraAudio.volume = normalVol * 0.85;
      this.cabeceraAudio.muted = this.muted;
    }
    if (this.roundAudios.cifras) {
      this.roundAudios.cifras.volume = normalVol;
      this.roundAudios.cifras.muted = this.muted;
    }
    if (this.roundAudios.letras) {
      this.roundAudios.letras.volume = normalVol;
      this.roundAudios.letras.muted = this.muted;
    }
    if (this.infiniteLoopAudio) {
      this.infiniteLoopAudio.volume = this.getInfiniteLoopVolume();
      this.infiniteLoopAudio.muted = this.muted;
    }
  }

  private createAudio(src: string, initialVolume = this.getNormalVolume()): HTMLAudioElement | null {
    if (typeof Audio === 'undefined') return null;
    try {
      const audio = new Audio(src);
      audio.preload = 'auto';
      audio.volume = initialVolume;
      audio.muted = this.muted;
      return audio;
    } catch {
      return null;
    }
  }

  private getGongAudio(): HTMLAudioElement | null {
    if (!this.gongAudio) {
      this.gongAudio = this.createAudio(BUTTON_GONG_URL, this.getNormalVolume());
    }
    return this.gongAudio;
  }

  private getCabeceraAudio(): HTMLAudioElement | null {
    if (!this.cabeceraAudio) {
      this.cabeceraAudio = this.createAudio(
        CABECERA_THEME_URL,
        this.getNormalVolume() * 0.85,
      );
    }
    return this.cabeceraAudio;
  }

  private getRoundAudio(phase: RoundTrackPhase): HTMLAudioElement | null {
    if (!this.roundAudios[phase]) {
      this.roundAudios[phase] =
        this.createAudio(ROUND_TRACK_URLS[phase], this.getNormalVolume()) ?? undefined;
    }
    return this.roundAudios[phase] ?? null;
  }

  private getInfiniteLoopAudio(): HTMLAudioElement | null {
    if (!this.infiniteLoopAudio) {
      const audio = this.createAudio(INFINITE_LOOP_URL, this.getInfiniteLoopVolume());
      if (audio) {
        audio.loop = true;
        this.infiniteLoopAudio = audio;
      }
    }
    return this.infiniteLoopAudio;
  }

  private attachAutoUnlock(): void {
    if (this.unlockAttached || typeof window === 'undefined') return;
    this.unlockAttached = true;

    const unlock = () => {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
      this.getGongAudio();
      this.getCabeceraAudio();
      this.getRoundAudio('cifras');
      this.getRoundAudio('letras');
      this.getInfiniteLoopAudio();
    };

    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
  }

  setConfig(_enabled: boolean, volume: number, speechRate = 1.05): void {
    const safeVol = Number.isFinite(volume) ? volume : 0.75;
    this.volume = Math.max(0.2, Math.min(1, safeVol));
    this.speechRate = Math.max(0.75, Math.min(1.5, speechRate));
    this.applyAllAudioVolumes();
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playGongFile(): boolean {
    if (this.muted) return true;
    const audio = this.getGongAudio();
    if (!audio) return false;
    try {
      audio.muted = this.muted;
      audio.volume = this.getNormalVolume();
      audio.currentTime = 0;
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          this.playFallbackGongSynth();
        });
      }
      return true;
    } catch {
      return false;
    }
  }

  playCabecera(loop = false): boolean {
    if (this.muted) return false;
    const audio = this.getCabeceraAudio();
    if (!audio) return false;
    try {
      audio.muted = this.muted;
      audio.loop = loop;
      audio.volume = this.getNormalVolume() * 0.85;
      audio.currentTime = 0;
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  stopCabecera(): void {
    const audio = this.cabeceraAudio;
    if (!audio) return;
    try {
      audio.pause();
      audio.currentTime = 0;
    } catch {
      // Ignore stop errors
    }
  }

  stopAllAudio(): void {
    this.stopRoundTrack();
    this.stopCabecera();
  }

  private playFallbackGongSynth(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const v = this.getNormalVolume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.72);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.18 * v, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  private stopCountdownTrackOnly(): void {
    this.roundTrackActive = false;
    this.roundAudioPhase = null;
    this.finishingCountdownTrack = false;
    for (const ph of ['cifras', 'letras'] as const) {
      const audio = this.roundAudios[ph];
      if (!audio) continue;
      try {
        audio.onended = null;
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // Ignore stop errors
      }
    }
  }

  private stopInfiniteLoopOnly(): void {
    this.infiniteLoopActive = false;
    const loopAudio = this.infiniteLoopAudio;
    if (!loopAudio) return;
    try {
      loopAudio.pause();
      loopAudio.currentTime = 0;
    } catch {
      // Ignore stop errors
    }
  }

  private seekAudioSafely(audio: HTMLAudioElement, offsetSeconds: number): void {
    const targetOffset = Math.max(0, offsetSeconds);
    const applySeek = () => {
      try {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          audio.currentTime = Math.min(targetOffset, Math.max(0, audio.duration - 0.1));
        } else {
          audio.currentTime = targetOffset;
        }
      } catch {
        // Ignore seek errors
      }
    };
    if (audio.readyState >= 1) {
      applySeek();
    } else if (targetOffset > 0) {
      audio.addEventListener('loadedmetadata', applySeek, { once: true });
    }
  }

  syncRoundAudio(params: {
    phase: RoundTrackPhase;
    timeLeft: number;
    configuredDuration: number;
    isRoundActive: boolean;
    isPaused: boolean;
    playTensionBeforeCountdown?: boolean;
  }): void {
    const {
      phase,
      timeLeft,
      configuredDuration,
      isRoundActive,
      isPaused,
      playTensionBeforeCountdown = false,
    } = params;
    if (this.muted) {
      this.stopRoundTrack();
      return;
    }
    if (!isRoundActive || (configuredDuration > 0 && timeLeft <= 0)) {
      if (this.finishingCountdownTrack) {
        return;
      }
      if (!isRoundActive) {
        this.stopRoundTrack();
        return;
      }
    }
    this.finishingCountdownTrack = false;
    if (isPaused) {
      this.pauseRoundTrack();
      return;
    }

    const trackLen = ROUND_TRACK_DURATION_SECONDS[phase];
    const isInfiniteLoopMode = INFINITE_LOOP_MODES.has(configuredDuration);
    const shouldPlayFinalTrack =
      (!isInfiniteLoopMode || playTensionBeforeCountdown) &&
      configuredDuration > 0 &&
      timeLeft <= trackLen;
    const shouldPlayInfiniteLoop =
      isInfiniteLoopMode || (playTensionBeforeCountdown && configuredDuration > 0 && timeLeft > trackLen);

    if (shouldPlayFinalTrack) {
      this.stopInfiniteLoopOnly();
      const otherPhase: RoundTrackPhase = phase === 'cifras' ? 'letras' : 'cifras';
      const otherAudio = this.roundAudios[otherPhase];
      if (otherAudio) {
        try {
          otherAudio.onended = null;
          otherAudio.pause();
          otherAudio.currentTime = 0;
        } catch {
          // Ignore stop errors
        }
      }

      const audio = this.getRoundAudio(phase);
      if (!audio) return;
      const expectedOffset = Math.max(0, trackLen - timeLeft);
      audio.loop = false;
      audio.volume = this.getNormalVolume();

      const alreadyPlaying =
        this.roundTrackActive &&
        this.roundAudioPhase === phase &&
        !audio.paused &&
        !audio.ended;

      if (alreadyPlaying) {
        return;
      }

      this.roundAudioPhase = phase;
      this.roundTrackActive = true;
      if (Math.abs(audio.currentTime - expectedOffset) > 1.5) {
        this.seekAudioSafely(audio, expectedOffset);
      }
      audio.onended = () => {
        if (this.roundAudios[phase] === audio) {
          this.roundTrackActive = false;
          this.roundAudioPhase = null;
          this.finishingCountdownTrack = false;
          try {
            audio.currentTime = 0;
          } catch {
            // Ignore reset errors
          }
        }
      };
      try {
        const p = audio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            if (this.roundAudioPhase === phase) {
              this.roundTrackActive = false;
            }
          });
        }
      } catch {
        this.roundTrackActive = false;
      }
      return;
    }

    this.stopCountdownTrackOnly();

    if (shouldPlayInfiniteLoop) {
      const loopAudio = this.getInfiniteLoopAudio();
      if (!loopAudio) return;
      loopAudio.loop = true;
      loopAudio.volume = this.getInfiniteLoopVolume();
      if (this.infiniteLoopActive && !loopAudio.paused && !loopAudio.ended) {
        return;
      }
      this.infiniteLoopActive = true;
      try {
        const p = loopAudio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            this.infiniteLoopActive = false;
          });
        }
      } catch {
        this.infiniteLoopActive = false;
      }
      return;
    }

    this.stopInfiniteLoopOnly();
  }

  startRoundTrack(
    phase: RoundTrackPhase,
    configuredDuration: number = ROUND_TRACK_DURATION_SECONDS[phase],
    timeLeft: number = configuredDuration,
  ): void {
    this.stopRoundTrack();
    this.syncRoundAudio({
      phase,
      timeLeft,
      configuredDuration,
      isRoundActive: true,
      isPaused: false,
    });
  }

  pauseRoundTrack(): void {
    for (const ph of ['cifras', 'letras'] as const) {
      const audio = this.roundAudios[ph];
      if (audio && !audio.paused) {
        try {
          audio.pause();
        } catch {
          // Ignore pause errors
        }
      }
    }
    if (this.infiniteLoopAudio && !this.infiniteLoopAudio.paused) {
      try {
        this.infiniteLoopAudio.pause();
      } catch {
        // Ignore pause errors
      }
    }
    this.roundTrackActive = false;
    this.infiniteLoopActive = false;
  }

  resumeRoundTrack(): void {
    if (this.roundAudioPhase) {
      const audio = this.roundAudios[this.roundAudioPhase];
      if (audio) {
        try {
          audio.volume = this.getNormalVolume();
          this.roundTrackActive = true;
          const p = audio.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {
              this.roundTrackActive = false;
            });
          }
          return;
        } catch {
          this.roundTrackActive = false;
        }
      }
    }
    if (this.infiniteLoopAudio && this.infiniteLoopAudio.paused) {
      try {
        this.infiniteLoopAudio.volume = this.getInfiniteLoopVolume();
        this.infiniteLoopActive = true;
        const p = this.infiniteLoopAudio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            this.infiniteLoopActive = false;
          });
        }
      } catch {
        this.infiniteLoopActive = false;
      }
    }
  }

  stopRoundTrack(): void {
    this.stopCountdownTrackOnly();
    this.stopInfiniteLoopOnly();
  }

  isCountdownTrackPlaying(): boolean {
    if (!this.roundTrackActive || !this.roundAudioPhase) return false;
    const audio = this.roundAudios[this.roundAudioPhase];
    return Boolean(audio && !audio.paused && !audio.ended);
  }

  syncExtraTime(
    phase: RoundTrackPhase,
    newTimeLeft: number,
    configuredDuration: number,
  ): void {
    this.finishingCountdownTrack = false;
    const trackLen = ROUND_TRACK_DURATION_SECONDS[phase];
    if (
      !INFINITE_LOOP_MODES.has(configuredDuration) &&
      configuredDuration > 0 &&
      newTimeLeft <= trackLen
    ) {
      const audio = this.getRoundAudio(phase);
      if (audio && this.roundTrackActive && this.roundAudioPhase === phase) {
        this.seekAudioSafely(audio, Math.max(0, trackLen - newTimeLeft));
        return;
      }
    }
    this.syncRoundAudio({
      phase,
      timeLeft: newTimeLeft,
      configuredDuration,
      isRoundActive: true,
      isPaused: false,
    });
  }

  finishRoundTrackNaturally(): void {
    this.stopInfiniteLoopOnly();
    if (this.isCountdownTrackPlaying() && this.roundAudioPhase) {
      const phase = this.roundAudioPhase;
      const audio = this.roundAudios[phase];
      if (audio) {
        this.finishingCountdownTrack = true;
        audio.onended = () => {
          if (this.roundAudios[phase] === audio) {
            this.roundTrackActive = false;
            this.roundAudioPhase = null;
            this.finishingCountdownTrack = false;
            try {
              audio.currentTime = 0;
            } catch {
              // Ignore reset errors
            }
          }
        };
        return;
      }
    }
    this.stopRoundTrack();
  }

  isRoundTrackPlaying(): boolean {
    if (this.roundTrackActive && this.roundAudioPhase) {
      const audio = this.roundAudios[this.roundAudioPhase];
      if (audio && !audio.paused && !audio.ended) return true;
    }
    if (
      this.infiniteLoopActive &&
      this.infiniteLoopAudio &&
      !this.infiniteLoopAudio.paused &&
      !this.infiniteLoopAudio.ended
    ) {
      return true;
    }
    return false;
  }

  play(type: SoundEffectType): void {
    if (this.muted) return;
    if (type === 'gong') {
      if (!this.playGongFile()) {
        this.playFallbackGongSynth();
      }
      return;
    }
    if (type === 'cabecera') {
      if (!this.playCabecera(false)) {
        this.play('victory');
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const v = Math.max(0.2, this.volume);

    const tone = (
      freq: number,
      endFreq: number,
      duration: number,
      oscType: OscillatorType,
      gainVal: number,
      delay = 0,
      filterCutoff?: number,
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = oscType;
      osc.frequency.setValueAtTime(freq, now + delay);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, endFreq),
          now + delay + duration,
        );
      }
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.linearRampToValueAtTime(gainVal * v, now + delay + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);

      if (filterCutoff) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(filterCutoff, now + delay);
        filter.Q.setValueAtTime(1.4, now + delay);
        osc.connect(filter);
        filter.connect(gain);
      } else {
        osc.connect(gain);
      }
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + duration + 0.03);
    };

    switch (type) {
      case 'tick':
        tone(760, 760, 0.045, 'sine', 0.08);
        break;
      case 'urgent':
        tone(980, 880, 0.08, 'triangle', 0.14);
        break;
      case 'tile':
        tone(420, 720, 0.09, 'triangle', 0.14);
        break;
      case 'undo':
        tone(520, 310, 0.09, 'triangle', 0.11);
        break;
      case 'error':
        tone(190, 130, 0.18, 'sawtooth', 0.12, 0, 1100);
        break;
      case 'hint':
        tone(587.33, 880, 0.14, 'sine', 0.12);
        break;
      case 'win':
        tone(523.25, 523.25, 0.12, 'triangle', 0.16, 0);
        tone(659.25, 659.25, 0.12, 'triangle', 0.16, 0.09);
        tone(783.99, 783.99, 0.24, 'triangle', 0.18, 0.18);
        break;
      case 'exact':
        tone(523.25, 523.25, 0.1, 'triangle', 0.18, 0);
        tone(659.25, 659.25, 0.1, 'triangle', 0.18, 0.08);
        tone(783.99, 783.99, 0.1, 'triangle', 0.18, 0.16);
        tone(1046.5, 1046.5, 0.34, 'triangle', 0.22, 0.24);
        break;
      case 'combo':
        tone(660, 880, 0.11, 'triangle', 0.14, 0);
        tone(880, 1175, 0.14, 'triangle', 0.15, 0.08);
        break;
      case 'lifeLost':
        tone(300, 110, 0.26, 'sawtooth', 0.15, 0, 1200);
        tone(180, 85, 0.28, 'triangle', 0.12, 0.12);
        break;
      case 'levelUp':
        tone(440, 440, 0.1, 'triangle', 0.15, 0);
        tone(554.37, 554.37, 0.1, 'triangle', 0.15, 0.08);
        tone(659.25, 659.25, 0.1, 'triangle', 0.15, 0.16);
        tone(880, 880, 0.28, 'triangle', 0.19, 0.24);
        break;

      case 'victory':
        tone(523.25, 523.25, 0.13, 'sawtooth', 0.11, 0, 2600);
        tone(659.25, 659.25, 0.13, 'sawtooth', 0.11, 0.1, 2800);
        tone(783.99, 783.99, 0.13, 'sawtooth', 0.12, 0.2, 3100);
        tone(1046.5, 1046.5, 0.48, 'triangle', 0.19, 0.3);
        tone(1318.51, 1318.51, 0.46, 'sine', 0.14, 0.32);
        tone(783.99, 783.99, 0.44, 'triangle', 0.12, 0.3);
        tone(523.25, 523.25, 0.44, 'triangle', 0.1, 0.3);
        tone(1567.98, 1567.98, 0.26, 'sine', 0.09, 0.42);
        break;

      case 'defeat':
        tone(311.13, 293.66, 0.2, 'sawtooth', 0.12, 0, 1200);
        tone(293.66, 277.18, 0.2, 'sawtooth', 0.12, 0.18, 1050);
        tone(261.63, 246.94, 0.22, 'sawtooth', 0.12, 0.36, 900);
        tone(220.0, 130.81, 0.52, 'sawtooth', 0.14, 0.54, 780);
        tone(110.0, 73.42, 0.55, 'triangle', 0.14, 0.54);
        break;

      case 'wordHit':
        tone(659.25, 659.25, 0.14, 'triangle', 0.15, 0);
        tone(830.61, 830.61, 0.14, 'triangle', 0.15, 0.065);
        tone(987.77, 987.77, 0.18, 'sine', 0.16, 0.13);
        tone(1318.51, 1318.51, 0.28, 'sine', 0.17, 0.19);
        tone(1975.53, 1975.53, 0.22, 'sine', 0.07, 0.22);
        break;

      case 'wildcard':
        tone(392.0, 783.99, 0.16, 'sine', 0.13, 0);
        tone(587.33, 587.33, 0.11, 'triangle', 0.13, 0.04);
        tone(739.99, 739.99, 0.11, 'triangle', 0.13, 0.1);
        tone(880.0, 880.0, 0.13, 'triangle', 0.14, 0.16);
        tone(1174.66, 1760.0, 0.26, 'sine', 0.14, 0.21);
        break;
    }
  }

  speak(text: string, speechEnabled: boolean): void {
    if (!speechEnabled || typeof window === 'undefined') return;
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'es-ES';
      utter.rate = this.speechRate;
      utter.volume = Math.max(0.2, this.volume);
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech synthesis errors in restricted contexts
    }
  }
}

export const soundEngine = new StudioSoundEngine();
