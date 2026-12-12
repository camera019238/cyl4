import type { SoundLengthProfile, StudioReverbLevel } from './storage';

export type SoundEffectType =
  | 'tick'
  | 'button'
  | 'urgent'
  | 'tile'
  | 'undo'
  | 'shuffle'
  | 'reveal'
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
  | 'roundStart'
  | 'verdictDrumroll'
  | 'fanfareIntro'
  | 'stageWhoosh'
  | 'climaxFlash'
  | 'cabecera'
  | 'freeze'
  | 'rouletteTick'
  | 'rouletteWin'
  | 'betDouble'
  | 'missionDone';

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
  private masterBus: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly enabled = true;
  private muted = false;
  private volume = 0.75;
  private speechRate = 1.05;
  private ambientBackgroundAllowed = false;
  private soundLengthProfile: SoundLengthProfile = 'extenso';
  private studioReverbLevel: StudioReverbLevel = 'plato';
  private applauseAndCrowdEnabled = true;
  private uiTransitionSoundsEnabled = true;
  private unlockAttached = false;
  private gongAudio: HTMLAudioElement | null = null;
  private cabeceraAudio: HTMLAudioElement | null = null;
  private cabeceraPlaying = false;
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

  private getGongVolume(): number {
    if (this.muted) return 0;
    return Math.min(1, this.getNormalVolume() * 1.25);
  }

  private getInfiniteLoopVolume(): number {
    if (this.muted) return 0;
    return Math.max(0.04, Math.min(0.18, this.getNormalVolume() * 0.17));
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyAllAudioVolumes();
    if (muted) {
      this.stopRoundTrack();
      this.stopCabecera();
      this.stopInfiniteLoopOnly();
    } else {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
      this.syncAmbientBackground();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  private isCabeceraActive(): boolean {
    return Boolean(
      this.cabeceraPlaying &&
        this.cabeceraAudio &&
        !this.cabeceraAudio.paused &&
        !this.cabeceraAudio.ended,
    );
  }

  private applyAllAudioVolumes(): void {
    const normalVol = this.getNormalVolume();
    if (this.gongAudio) {
      this.gongAudio.volume = this.getGongVolume();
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
      this.gongAudio = this.createAudio(BUTTON_GONG_URL, this.getGongVolume());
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

  private startInfiniteLoopIfReady(): void {
    if (this.muted) return;
    const loopAudio = this.getInfiniteLoopAudio();
    if (!loopAudio) return;
    loopAudio.loop = true;
    loopAudio.muted = this.muted;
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
  }

  private syncAmbientBackground(): void {
    if (
      this.muted ||
      !this.ambientBackgroundAllowed ||
      this.roundTrackActive ||
      this.isCabeceraActive()
    ) {
      if (!this.roundTrackActive) {
        this.stopInfiniteLoopOnly();
      }
      return;
    }
    this.startInfiniteLoopIfReady();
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
      this.syncAmbientBackground();
    };

    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
  }

  private getLengthScale(): number {
    if (this.soundLengthProfile === 'compacto') return 0.7;
    if (this.soundLengthProfile === 'gala') return 1.85;
    return 1.35;
  }

  private getReverbSendAmount(): number {
    if (this.studioReverbLevel === 'seco') return 0.08;
    if (this.studioReverbLevel === 'auditorio') return 0.68;
    return 0.34;
  }

  setConfig(
    _enabled: boolean,
    volume: number,
    speechRate = 1.05,
    ambientBackgroundEnabled?: boolean,
    soundOptions?: {
      soundLengthProfile?: SoundLengthProfile;
      studioReverbLevel?: StudioReverbLevel;
      applauseAndCrowdEnabled?: boolean;
      uiTransitionSoundsEnabled?: boolean;
    },
  ): void {
    const safeVol = Number.isFinite(volume) ? volume : 0.75;
    this.volume = Math.max(0.2, Math.min(1, safeVol));
    this.speechRate = Math.max(0.75, Math.min(1.5, speechRate));
    if (typeof ambientBackgroundEnabled === 'boolean') {
      this.ambientBackgroundAllowed = ambientBackgroundEnabled;
    }
    if (soundOptions) {
      if (soundOptions.soundLengthProfile) {
        this.soundLengthProfile = soundOptions.soundLengthProfile;
      }
      if (soundOptions.studioReverbLevel) {
        this.studioReverbLevel = soundOptions.studioReverbLevel;
        if (this.reverbSend && this.ctx) {
          this.reverbSend.gain.setTargetAtTime(
            this.getReverbSendAmount(),
            this.ctx.currentTime,
            0.03,
          );
        }
      }
      if (typeof soundOptions.applauseAndCrowdEnabled === 'boolean') {
        this.applauseAndCrowdEnabled = soundOptions.applauseAndCrowdEnabled;
      }
      if (typeof soundOptions.uiTransitionSoundsEnabled === 'boolean') {
        this.uiTransitionSoundsEnabled = soundOptions.uiTransitionSoundsEnabled;
      }
    }
    this.applyAllAudioVolumes();
    this.syncAmbientBackground();
  }

  setAmbientBackgroundEnabled(enabled: boolean): void {
    this.ambientBackgroundAllowed = enabled;
    this.syncAmbientBackground();
  }

  private buildStudioAudioGraph(ctx: AudioContext): void {
    if (this.masterBus) return;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, ctx.currentTime);
    compressor.knee.setValueAtTime(14, ctx.currentTime);
    compressor.ratio.setValueAtTime(4, ctx.currentTime);
    compressor.attack.setValueAtTime(0.004, ctx.currentTime);
    compressor.release.setValueAtTime(0.18, ctx.currentTime);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.95, ctx.currentTime);
    master.connect(compressor);
    compressor.connect(ctx.destination);
    this.masterBus = master;

    // Pre-build 1.5s stereo noise buffer for realistic acoustic transients & applause
    const noiseLen = Math.floor(ctx.sampleRate * 1.5);
    const nBuf = ctx.createBuffer(2, noiseLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = nBuf.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < noiseLen; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (white * 0.45 + b0 + b1 + b2) * 0.65));
      }
    }
    this.noiseBuffer = nBuf;

    // Pre-build warm 680ms TV studio / auditorium room impulse response
    try {
      const irLen = Math.floor(ctx.sampleRate * 0.68);
      const irBuf = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const ir = irBuf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < irLen; i++) {
          const t = i / irLen;
          const env = Math.pow(1 - t, 2.5);
          const sample = (Math.random() * 2 - 1) * env;
          lp = lp * 0.54 + sample * 0.46;
          ir[i] = lp;
        }
        // Subtle early studio reflections
        const tap1 = Math.floor(ctx.sampleRate * (ch === 0 ? 0.011 : 0.014));
        const tap2 = Math.floor(ctx.sampleRate * (ch === 0 ? 0.025 : 0.029));
        const tap3 = Math.floor(ctx.sampleRate * (ch === 0 ? 0.046 : 0.052));
        if (tap1 < irLen) ir[tap1] += 0.36;
        if (tap2 < irLen) ir[tap2] += 0.24;
        if (tap3 < irLen) ir[tap3] += 0.14;
      }
      const convolver = ctx.createConvolver();
      convolver.buffer = irBuf;
      const sendGain = ctx.createGain();
      sendGain.gain.setValueAtTime(this.getReverbSendAmount(), ctx.currentTime);
      sendGain.connect(convolver);
      convolver.connect(master);
      this.reverbNode = convolver;
      this.reverbSend = sendGain;
    } catch {
      this.reverbNode = null;
      this.reverbSend = null;
    }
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
    this.buildStudioAudioGraph(this.ctx);
    return this.ctx;
  }

  private playGongFile(): boolean {
    if (this.muted) return true;
    const audio = this.getGongAudio();
    if (!audio) return false;
    try {
      audio.muted = this.muted;
      audio.volume = this.getGongVolume();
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
      this.cabeceraPlaying = true;
      this.stopInfiniteLoopOnly();
      audio.muted = this.muted;
      audio.loop = loop;
      audio.volume = this.getNormalVolume() * 0.85;
      audio.currentTime = 0;
      audio.onended = () => {
        if (!audio.loop) {
          this.cabeceraPlaying = false;
          this.syncAmbientBackground();
        }
      };
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          this.cabeceraPlaying = false;
          this.syncAmbientBackground();
        });
      }
      return true;
    } catch {
      this.cabeceraPlaying = false;
      this.syncAmbientBackground();
      return false;
    }
  }

  stopCabecera(): void {
    this.cabeceraPlaying = false;
    const audio = this.cabeceraAudio;
    if (audio) {
      try {
        audio.onended = null;
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // Ignore stop errors
      }
    }
    this.syncAmbientBackground();
  }

  stopAllAudio(): void {
    this.stopRoundTrack();
    this.stopCabecera();
  }

  private playFallbackGongSynth(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.masterBus ?? ctx.destination;
    const now = ctx.currentTime;
    const v = this.getNormalVolume();

    // Rich metallic gong partials + mallet impact
    for (const [ratio, amp, dur] of [
      [1, 0.28, 1.35],
      [1.47, 0.16, 1.05],
      [2.09, 0.12, 0.85],
      [2.86, 0.08, 0.65],
    ] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = ratio === 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(148 * ratio, now);
      osc.frequency.exponentialRampToValueAtTime(142 * ratio, now + dur);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(amp * v, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(out);
      if (this.reverbSend) gain.connect(this.reverbSend);
      osc.start(now);
      osc.stop(now + dur + 0.04);
    }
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
    isFrozen?: boolean;
    playTensionBeforeCountdown?: boolean;
  }): void {
    const {
      phase,
      timeLeft,
      configuredDuration,
      isRoundActive,
      isPaused,
      isFrozen = false,
      playTensionBeforeCountdown = false,
    } = params;
    if (this.muted) {
      this.stopRoundTrack();
      this.stopInfiniteLoopOnly();
      return;
    }
    if (!isRoundActive) {
      if (this.finishingCountdownTrack) {
        return;
      }
      if (
        configuredDuration > 0 &&
        timeLeft <= 0 &&
        (this.isCountdownTrackPlaying() || (this.roundTrackActive && Boolean(this.roundAudioPhase)))
      ) {
        this.finishRoundTrackNaturally();
        return;
      }
      this.stopRoundTrack();
      return;
    }
    if (configuredDuration > 0 && timeLeft <= 0) {
      if (this.finishingCountdownTrack) {
        return;
      }
      if (this.isCountdownTrackPlaying() || (this.roundTrackActive && Boolean(this.roundAudioPhase))) {
        this.finishRoundTrackNaturally();
        return;
      }
      this.stopRoundTrack();
      return;
    }
    this.finishingCountdownTrack = false;
    if (isFrozen) {
      this.pauseRoundTrack(true);
      return;
    }
    if (isPaused) {
      this.pauseRoundTrack(false);
      return;
    }

    const trackLen = ROUND_TRACK_DURATION_SECONDS[phase];
    const isInfiniteLoopMode = INFINITE_LOOP_MODES.has(configuredDuration);
    const shouldPlayFinalTrack =
      configuredDuration > 0 && timeLeft <= trackLen;
    const shouldPlayInfiniteLoop =
      (isInfiniteLoopMode || (playTensionBeforeCountdown && configuredDuration > 0)) &&
      (configuredDuration === 0 || timeLeft > trackLen);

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
          this.syncAmbientBackground();
        }
      };
      try {
        const p = audio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            if (this.roundAudioPhase === phase) {
              this.roundTrackActive = false;
              this.syncAmbientBackground();
            }
          });
        }
      } catch {
        this.roundTrackActive = false;
        this.syncAmbientBackground();
      }
      return;
    }

    this.stopCountdownTrackOnly();

    if (shouldPlayInfiniteLoop) {
      this.startInfiniteLoopIfReady();
      return;
    }

    this.syncAmbientBackground();
  }

  startRoundTrack(
    phase: RoundTrackPhase,
    configuredDuration: number = ROUND_TRACK_DURATION_SECONDS[phase],
    timeLeft: number = configuredDuration,
  ): void {
    this.stopCountdownTrackOnly();
    this.syncRoundAudio({
      phase,
      timeLeft,
      configuredDuration,
      isRoundActive: true,
      isPaused: false,
    });
  }

  pauseRoundTrack(suppressAmbient = false): void {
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
    this.roundTrackActive = false;
    if (suppressAmbient) {
      this.stopInfiniteLoopOnly();
      return;
    }
    this.syncAmbientBackground();
  }

  resumeRoundTrack(): void {
    if (this.roundAudioPhase) {
      const audio = this.roundAudios[this.roundAudioPhase];
      if (audio) {
        try {
          this.stopInfiniteLoopOnly();
          audio.volume = this.getNormalVolume();
          this.roundTrackActive = true;
          const p = audio.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {
              this.roundTrackActive = false;
              this.syncAmbientBackground();
            });
          }
          return;
        } catch {
          this.roundTrackActive = false;
        }
      }
    }
    this.syncAmbientBackground();
  }

  stopRoundTrack(): void {
    this.stopCountdownTrackOnly();
    this.syncAmbientBackground();
  }

  isCountdownTrackPlaying(): boolean {
    if (!this.roundTrackActive || !this.roundAudioPhase) return false;
    const audio = this.roundAudios[this.roundAudioPhase];
    return Boolean(audio && !audio.paused && !audio.ended);
  }

  isFinishingCountdownTrack(): boolean {
    if (!this.finishingCountdownTrack || !this.roundAudioPhase) return false;
    const audio = this.roundAudios[this.roundAudioPhase];
    return Boolean(audio && !audio.ended);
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
    if (this.finishingCountdownTrack) {
      return;
    }
    const phase = this.roundAudioPhase;
    const audio = phase ? this.roundAudios[phase] : undefined;
    if (this.roundTrackActive && phase && audio && !audio.ended) {
      this.finishingCountdownTrack = true;
      if (audio.paused) {
        audio.volume = this.getNormalVolume();
        const p = audio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            this.stopRoundTrack();
          });
        }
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
          this.syncAmbientBackground();
        }
      };
      return;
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
    const out = this.masterBus ?? ctx.destination;

    const connectOutput = (node: AudioNode, wetAmount = 0, pan = 0) => {
      let routed: AudioNode = node;
      if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
        node.connect(panner);
        routed = panner;
      }
      routed.connect(out);
      if (wetAmount > 0 && this.reverbSend) {
        const wet = ctx.createGain();
        wet.gain.setValueAtTime(wetAmount, now);
        routed.connect(wet);
        wet.connect(this.reverbSend);
      }
    };

    const noiseBurst = (opts: {
      delay?: number;
      duration: number;
      filterType: BiquadFilterType;
      freq: number;
      endFreq?: number;
      q?: number;
      gain: number;
      attack?: number;
      wet?: number;
      pan?: number;
    }) => {
      if (!this.noiseBuffer) return;
      const delay = opts.delay ?? 0;
      const t0 = now + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.setValueAtTime(0.92 + Math.random() * 0.16, t0);

      const filter = ctx.createBiquadFilter();
      filter.type = opts.filterType;
      filter.frequency.setValueAtTime(opts.freq, t0);
      if (opts.endFreq && opts.endFreq !== opts.freq) {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(40, opts.endFreq),
          t0 + opts.duration,
        );
      }
      filter.Q.setValueAtTime(opts.q ?? 1.2, t0);

      const g = ctx.createGain();
      const attack = Math.min(opts.attack ?? 0.004, opts.duration * 0.4);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(opts.gain * v, t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);

      src.connect(filter);
      filter.connect(g);
      connectOutput(g, opts.wet ?? 0.08, opts.pan ?? 0);
      const offset = Math.random() * Math.max(0.05, this.noiseBuffer.duration - opts.duration - 0.1);
      src.start(t0, offset, opts.duration + 0.02);
    };

    const tone = (
      freq: number,
      endFreq: number,
      duration: number,
      oscType: OscillatorType,
      gainVal: number,
      delay = 0,
      filterCutoff?: number,
      wet = 0.15,
      pan = 0,
    ) => {
      const t0 = now + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = oscType;
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, endFreq),
          t0 + duration,
        );
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(gainVal * v, t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

      if (filterCutoff) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(filterCutoff, t0);
        filter.Q.setValueAtTime(1.3, t0);
        osc.connect(filter);
        filter.connect(gain);
      } else {
        osc.connect(gain);
      }
      connectOutput(gain, wet, pan);
      osc.start(t0);
      osc.stop(t0 + duration + 0.03);
    };

    const acousticBell = (
      freq: number,
      duration: number,
      gainVal: number,
      delay = 0,
      pan = 0,
    ) => {
      // Fundamental + octave + shimmer 4.06x inharmonic bell partial + mallet click
      tone(freq, freq, duration, 'sine', gainVal, delay, undefined, 0.35, pan);
      tone(freq * 2, freq * 2, duration * 0.72, 'sine', gainVal * 0.42, delay, undefined, 0.3, pan);
      tone(freq * 3.01, freq * 3.01, duration * 0.42, 'sine', gainVal * 0.18, delay, undefined, 0.25, pan);
      tone(freq * 4.06, freq * 4.06, duration * 0.22, 'triangle', gainVal * 0.1, delay, 6000, 0.2, pan);
      noiseBurst({
        delay,
        duration: 0.012,
        filterType: 'bandpass',
        freq: Math.min(5500, freq * 2.5),
        q: 2.2,
        gain: gainVal * 0.28,
        attack: 0.002,
        wet: 0.15,
        pan,
      });
    };

    const marimbaHit = (
      freq: number,
      duration: number,
      gainVal: number,
      delay = 0,
      pan = 0,
    ) => {
      tone(freq, freq, duration, 'sine', gainVal, delay, undefined, 0.22, pan);
      tone(freq * 3.98, freq * 3.98, duration * 0.24, 'sine', gainVal * 0.26, delay, undefined, 0.16, pan);
      noiseBurst({
        delay,
        duration: 0.016,
        filterType: 'bandpass',
        freq: 1450,
        endFreq: 850,
        q: 2.0,
        gain: gainVal * 0.35,
        attack: 0.002,
        wet: 0.12,
        pan,
      });
    };

    const brassNote = (
      freq: number,
      endFreq: number,
      duration: number,
      gainVal: number,
      delay = 0,
      brightness = 2400,
      pan = 0,
    ) => {
      for (const detuneRatio of [0.996, 1.004]) {
        const t0 = now + delay;
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq * detuneRatio, t0);
        if (endFreq !== freq) {
          osc.frequency.exponentialRampToValueAtTime(
            Math.max(30, endFreq * detuneRatio),
            t0 + duration,
          );
        }
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.max(400, brightness * 0.55), t0);
        filter.frequency.exponentialRampToValueAtTime(brightness, t0 + Math.min(0.055, duration * 0.35));
        filter.frequency.exponentialRampToValueAtTime(Math.max(350, brightness * 0.65), t0 + duration);
        filter.Q.setValueAtTime(1.6, t0);

        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(gainVal * 0.52 * v, t0 + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

        osc.connect(filter);
        filter.connect(g);
        connectOutput(g, 0.3, pan);
        osc.start(t0);
        osc.stop(t0 + duration + 0.04);
      }
    };

    const woodTileImpact = (delay = 0, pitchScale = 1, pan = 0, gainScale = 1) => {
      // 1) Crisp acrylic/wood surface transient
      noiseBurst({
        delay,
        duration: 0.018,
        filterType: 'bandpass',
        freq: 2550 * pitchScale,
        endFreq: 1350 * pitchScale,
        q: 1.8,
        gain: 0.17 * gainScale,
        attack: 0.0015,
        wet: 0.14,
        pan,
      });
      // 2) Hollow wooden lectern resonance
      tone(395 * pitchScale, 205 * pitchScale, 0.062, 'triangle', 0.15 * gainScale, delay, 1600, 0.14, pan);
      // 3) Ceramic edge click
      tone(1290 * pitchScale, 890 * pitchScale, 0.022, 'sine', 0.075 * gainScale, delay, undefined, 0.1, pan);
    };

    const L = this.getLengthScale();
    const isExtended = this.soundLengthProfile !== 'compacto';
    const isGala = this.soundLengthProfile === 'gala';
    if (type === 'stageWhoosh' && !this.uiTransitionSoundsEnabled) return;

    const studioApplauseSwell = (delay = 0.1, duration = 0.95, gainVal = 0.09) => {
      if (!this.applauseAndCrowdEnabled) return;
      const scaledDur = duration * Math.max(0.75, L * 0.92);
      for (const [pan, freq] of [
        [-0.5, 1580],
        [-0.15, 2050],
        [0.18, 2240],
        [0.5, 1780],
      ] as const) {
        noiseBurst({
          delay,
          duration: scaledDur,
          filterType: 'bandpass',
          freq,
          endFreq: freq * 0.7,
          q: 0.8,
          gain: gainVal * 0.85,
          attack: 0.14,
          wet: 0.5,
          pan,
        });
      }
    };

    switch (type) {
      case 'tick':
        // Mechanical chronometer escapement click + warm wood case knock
        noiseBurst({
          duration: 0.012,
          filterType: 'bandpass',
          freq: 3350,
          endFreq: 1850,
          q: 2.4,
          gain: 0.11,
          attack: 0.001,
          wet: 0.08,
        });
        tone(890, 440, 0.026 * Math.min(1.3, L), 'triangle', 0.055, 0, 2100, 0.08);
        break;

      case 'button':
        // Soft damped studio console switch click
        noiseBurst({
          duration: 0.01,
          filterType: 'bandpass',
          freq: 1750,
          q: 2.0,
          gain: 0.08,
          attack: 0.001,
          wet: 0.06,
        });
        tone(340, 210, 0.024, 'sine', 0.045, 0, undefined, 0.05);
        break;

      case 'stageWhoosh':
        // Silky studio air sweep + subtle crystalline sheen
        noiseBurst({
          duration: 0.28 * L,
          filterType: 'bandpass',
          freq: 340,
          endFreq: 3100,
          q: 1.05,
          gain: 0.11,
          attack: 0.04,
          wet: 0.42,
          pan: -0.25,
        });
        noiseBurst({
          delay: 0.06,
          duration: 0.26 * L,
          filterType: 'bandpass',
          freq: 2600,
          endFreq: 520,
          q: 1.15,
          gain: 0.085,
          attack: 0.03,
          wet: 0.44,
          pan: 0.25,
        });
        if (isExtended) {
          acousticBell(1046.5, 0.42 * L, 0.065, 0.08, 0.18);
        }
        break;

      case 'climaxFlash':
        // Bright oversaturated TV climax flash sting (impact + electric shimmer)
        noiseBurst({
          duration: 0.24 * L,
          filterType: 'bandpass',
          freq: 1800,
          endFreq: 5200,
          q: 1.2,
          gain: 0.14,
          attack: 0.004,
          wet: 0.45,
        });
        tone(110, 55, 0.28 * L, 'triangle', 0.2, 0, 320, 0.3);
        acousticBell(1318.51, 0.48 * L, 0.13, 0, -0.2);
        acousticBell(1975.53, 0.52 * L, 0.11, 0.03, 0.2);
        break;

      case 'urgent':
        // Crisp woodblock double pulse + resonant studio bell tension
        noiseBurst({
          duration: 0.016,
          filterType: 'bandpass',
          freq: 2200,
          q: 2.6,
          gain: 0.14,
          attack: 0.0015,
          wet: 0.22,
        });
        tone(987.77, 920, 0.095 * L, 'triangle', 0.12, 0, 3200, 0.26);
        tone(1480, 1480, 0.14 * L, 'sine', 0.08, 0.036, undefined, 0.3);
        if (isExtended) {
          acousticBell(1975.5, 0.22 * L, 0.055, 0.075, 0);
        }
        break;

      case 'tile':
        woodTileImpact(0, 0.96 + Math.random() * 0.08, 0, 1);
        if (isExtended) {
          tone(520, 310, 0.09, 'sine', 0.04, 0.01, 1400, 0.22);
        }
        break;

      case 'undo':
        // Felt/wood return slide + soft cushioned landing
        noiseBurst({
          duration: 0.095 * L,
          filterType: 'bandpass',
          freq: 1950,
          endFreq: 440,
          q: 1.4,
          gain: 0.115,
          attack: 0.006,
          wet: 0.18,
        });
        tone(310, 155, 0.095 * L, 'sine', 0.09, 0.015, undefined, 0.16);
        break;

      case 'shuffle':
        // Realistic cascade of tiles landing across the lectern
        [0, 0.046, 0.094, 0.145, 0.2, 0.26, ...(isExtended ? [0.32, 0.385] : [])].forEach(
          (d, idx) => {
            const pitch = 0.88 + (idx % 4) * 0.065;
            const pan = -0.42 + (idx / (isExtended ? 7 : 5)) * 0.84;
            woodTileImpact(d, pitch, pan, 0.8);
          },
        );
        if (isExtended) {
          noiseBurst({
            delay: 0.05,
            duration: 0.36,
            filterType: 'bandpass',
            freq: 900,
            endFreq: 2400,
            q: 1.1,
            gain: 0.06,
            attack: 0.04,
            wet: 0.28,
          });
        }
        break;

      case 'roundStart':
        // Warm TV stage opening: timpani boom + brass fifth + ascending marimba shimmer
        tone(98.0, 65.4, 0.36 * L, 'triangle', 0.22, 0, 320, 0.32);
        brassNote(261.63, 261.63, 0.28 * L, 0.11, 0, 1800, -0.2);
        brassNote(392.0, 392.0, 0.32 * L, 0.11, 0.06, 2100, 0.2);
        marimbaHit(523.25, 0.24 * L, 0.14, 0.08, -0.22);
        marimbaHit(659.25, 0.24 * L, 0.14, 0.17, 0);
        marimbaHit(783.99, 0.28 * L, 0.15, 0.26, 0.22);
        acousticBell(1046.5, 0.72 * L, 0.14, 0.35, 0);
        if (isGala) {
          acousticBell(1567.98, 0.9 * L, 0.1, 0.44, 0.18);
        }
        break;

      case 'verdictDrumroll':
        // Snare drumroll & rising timpani tension for countdown verdict
        {
          const hits = isGala ? 18 : isExtended ? 13 : 8;
          const span = (isGala ? 1.5 : isExtended ? 1.05 : 0.65);
          for (let i = 0; i < hits; i++) {
            const t = (i / hits) * span;
            const crescendo = 0.05 + (i / hits) * 0.11;
            noiseBurst({
              delay: t,
              duration: 0.048,
              filterType: 'bandpass',
              freq: 1700 + i * 70,
              q: 1.5,
              gain: crescendo,
              attack: 0.003,
              wet: 0.25,
              pan: (i % 2 === 0 ? -1 : 1) * 0.18,
            });
            tone(140 + i * 6, 110, 0.05, 'triangle', crescendo * 0.45, t, 450, 0.18);
          }
          acousticBell(880, 0.55 * L, 0.11, span, 0);
        }
        break;

      case 'reveal':
        // Silky studio reveal air sweep + long celesta cascade
        noiseBurst({
          duration: 0.24 * L,
          filterType: 'bandpass',
          freq: 420,
          endFreq: 2900,
          q: 1.05,
          gain: 0.105,
          attack: 0.03,
          wet: 0.38,
        });
        acousticBell(783.99, 0.38 * L, 0.095, 0.03, -0.25);
        acousticBell(1046.5, 0.48 * L, 0.11, 0.09, -0.1);
        acousticBell(1318.51, 0.56 * L, 0.1, 0.16, 0.1);
        acousticBell(1567.98, 0.66 * L, 0.1, 0.23, 0.25);
        if (isGala) {
          acousticBell(2093.0, 0.85, 0.08, 0.31, 0);
        }
        break;

      case 'error':
        // Authentic TV game-show buzzer (mechanical snap + dual detuned low brass + rattle)
        noiseBurst({
          duration: 0.024,
          filterType: 'bandpass',
          freq: 1400,
          q: 1.8,
          gain: 0.14,
          attack: 0.002,
          wet: 0.2,
        });
        brassNote(103, 96, 0.34 * L, 0.15, 0, 740, -0.18);
        brassNote(154, 142, 0.34 * L, 0.11, 0, 700, 0.18);
        tone(52, 46, 0.36 * L, 'triangle', 0.12, 0, 250, 0.18);
        if (isExtended) {
          brassNote(92, 82, 0.42 * L, 0.12, 0.22, 620, 0);
        }
        break;

      case 'hint':
        // Warm studio harp / celesta ascending phrase
        acousticBell(587.33, 0.34 * L, 0.1, 0, -0.25);
        acousticBell(739.99, 0.36 * L, 0.1, 0.065, -0.1);
        acousticBell(880.0, 0.42 * L, 0.11, 0.13, 0.1);
        acousticBell(1174.66, 0.56 * L, 0.1, 0.2, 0.25);
        if (isExtended) {
          acousticBell(1479.98, 0.72 * L, 0.08, 0.28, 0);
        }
        break;

      case 'win':
        // Broadcast marimba & bell success chord progression
        marimbaHit(523.25, 0.22 * L, 0.15, 0, -0.24);
        marimbaHit(659.25, 0.22 * L, 0.15, 0.085, -0.08);
        marimbaHit(783.99, 0.28 * L, 0.16, 0.17, 0.12);
        acousticBell(1046.5, 0.62 * L, 0.13, 0.255, 0);
        if (isExtended) {
          acousticBell(1318.51, 0.72 * L, 0.1, 0.34, 0.22);
          studioApplauseSwell(0.24, 0.65, 0.045);
        }
        break;

      case 'exact':
        // Grand "¡EXACTO!" studio fanfare + timpani punch + shimmer applause
        tone(130.81, 65.4, 0.3 * L, 'triangle', 0.22, 0, 320, 0.28);
        marimbaHit(523.25, 0.18 * L, 0.16, 0, -0.3);
        marimbaHit(659.25, 0.18 * L, 0.16, 0.075, -0.12);
        marimbaHit(783.99, 0.2 * L, 0.17, 0.15, 0.08);
        brassNote(523.25, 523.25, 0.48 * L, 0.11, 0.22, 2300, -0.22);
        brassNote(783.99, 783.99, 0.52 * L, 0.11, 0.22, 2500, 0.22);
        acousticBell(1046.5, 0.78 * L, 0.18, 0.22, 0);
        acousticBell(1567.98, 0.72 * L, 0.12, 0.28, 0.24);
        if (isExtended) {
          acousticBell(2093.0, 0.9 * L, 0.09, 0.36, -0.15);
        }
        if (isGala) {
          brassNote(1046.5, 1046.5, 0.95, 0.13, 0.42, 3100, 0);
          acousticBell(2637.02, 1.05, 0.08, 0.5, 0.2);
        }
        studioApplauseSwell(0.2, 1.1, 0.075);
        break;

      case 'combo':
        marimbaHit(659.25, 0.18 * L, 0.14, 0, -0.2);
        marimbaHit(830.61, 0.2 * L, 0.13, 0.075, 0);
        acousticBell(987.77, 0.36 * L, 0.14, 0.15, 0.2);
        if (isExtended) {
          acousticBell(1318.51, 0.52 * L, 0.1, 0.23, 0);
        }
        break;

      case 'lifeLost':
        // Deep studio thump + descending horn
        noiseBurst({
          duration: 0.1 * L,
          filterType: 'lowpass',
          freq: 650,
          endFreq: 150,
          q: 1.0,
          gain: 0.16,
          attack: 0.003,
          wet: 0.28,
        });
        tone(145, 42, 0.42 * L, 'triangle', 0.18, 0, 340, 0.25);
        brassNote(220, 146.83, 0.24 * L, 0.13, 0.02, 920, -0.15);
        brassNote(174.61, 98.0, 0.46 * L, 0.14, 0.16, 780, 0.15);
        break;

      case 'levelUp':
        acousticBell(440.0, 0.24 * L, 0.12, 0, -0.3);
        acousticBell(554.37, 0.24 * L, 0.12, 0.08, -0.1);
        acousticBell(659.25, 0.26 * L, 0.13, 0.16, 0.1);
        acousticBell(880.0, 0.56 * L, 0.16, 0.24, 0.25);
        acousticBell(1108.73, 0.58 * L, 0.11, 0.32, -0.15);
        acousticBell(1318.51, 0.72 * L, 0.11, 0.4, 0.15);
        if (isExtended) {
          studioApplauseSwell(0.28, 0.85, 0.055);
        }
        break;

      case 'fanfareIntro':
      case 'victory':
        // Full TV Game-Show Finale Fanfare + Double Brass Cadence + Timpani + Studio Applause
        tone(130.81, 98.0, 0.3 * L, 'triangle', 0.24, 0, 360, 0.32);
        tone(130.81, 98.0, 0.42 * L, 'triangle', 0.26, 0.32, 380, 0.38);
        brassNote(523.25, 523.25, 0.15, 0.13, 0, 2400, -0.28);
        brassNote(659.25, 659.25, 0.15, 0.13, 0.1, 2600, -0.08);
        brassNote(783.99, 783.99, 0.16, 0.14, 0.2, 2900, 0.16);
        brassNote(1046.5, 1046.5, 0.82 * L, 0.17, 0.31, 3200, 0);
        brassNote(783.99, 783.99, 0.78 * L, 0.12, 0.31, 2400, -0.32);
        brassNote(523.25, 523.25, 0.78 * L, 0.11, 0.31, 2100, 0.32);
        acousticBell(1318.51, 0.84 * L, 0.13, 0.32, -0.22);
        acousticBell(1567.98, 0.84 * L, 0.12, 0.39, 0.22);
        if (isExtended) {
          // Second triumphant phrase for extended / gala profile
          brassNote(783.99, 783.99, 0.14, 0.11, 0.68, 2600, -0.2);
          brassNote(987.77, 987.77, 0.14, 0.12, 0.8, 2900, 0.2);
          brassNote(1046.5, 1046.5, 1.05, 0.16, 0.94, 3300, 0);
          acousticBell(2093.0, 1.15, 0.1, 0.96, 0);
        }
        if (isGala) {
          tone(65.41, 65.41, 1.4, 'triangle', 0.2, 0.94, 280, 0.42);
          acousticBell(2637.02, 1.35, 0.08, 1.08, -0.24);
          acousticBell(3135.96, 1.35, 0.07, 1.16, 0.24);
        }
        studioApplauseSwell(0.28, isGala ? 2.1 : isExtended ? 1.55 : 1.05, 0.09);
        break;

      case 'defeat':
        // Dramatic broadcast low brass cadence + soft timpani thud
        tone(98.0, 65.4, 0.52 * L, 'triangle', 0.18, 0.52, 260, 0.32);
        brassNote(311.13, 293.66, 0.24 * L, 0.12, 0, 1150, -0.2);
        brassNote(293.66, 277.18, 0.24 * L, 0.12, 0.19, 1000, 0);
        brassNote(261.63, 246.94, 0.28 * L, 0.12, 0.38, 900, 0.2);
        brassNote(220.0, 130.81, 0.78 * L, 0.15, 0.58, 760, 0);
        tone(110.0, 73.42, 0.78 * L, 'triangle', 0.14, 0.58, 340, 0.28);
        if (isExtended) {
          brassNote(146.83, 110.0, 0.85, 0.1, 0.95, 620, 0);
        }
        break;

      case 'wordHit':
        // Tactile lock click + lush acoustic chord arpeggio
        woodTileImpact(0, 1.15, 0, 0.65);
        marimbaHit(659.25, 0.2 * L, 0.13, 0.015, -0.24);
        marimbaHit(830.61, 0.2 * L, 0.13, 0.085, -0.05);
        acousticBell(987.77, 0.36 * L, 0.13, 0.155, 0.15);
        acousticBell(1318.51, 0.56 * L, 0.14, 0.225, 0);
        if (isExtended) {
          acousticBell(1661.22, 0.7 * L, 0.09, 0.31, 0.22);
          studioApplauseSwell(0.22, 0.62, 0.04);
        }
        break;

      case 'wildcard':
        // Airy shimmer + extended glockenspiel pentatonic cascade
        noiseBurst({
          duration: 0.32 * L,
          filterType: 'bandpass',
          freq: 1100,
          endFreq: 4500,
          q: 1.4,
          gain: 0.095,
          attack: 0.02,
          wet: 0.4,
        });
        [
          [783.99, 0, -0.35],
          [880.0, 0.048, -0.2],
          [987.77, 0.096, 0],
          [1174.66, 0.145, 0.2],
          [1567.98, 0.195, 0.35],
          ...(isExtended
            ? [
                [1760.0, 0.255, -0.2],
                [2093.0, 0.32, 0.15],
              ]
            : []),
        ].forEach(([f, d, pan], idx, arr) => {
          acousticBell(
            f,
            idx === arr.length - 1 ? 0.65 * L : 0.24 * L,
            0.11,
            d,
            pan,
          );
        });
        break;
      case 'freeze':
        // Crystalline ice-chime freeze cue
        noiseBurst({
          duration: 0.24 * L,
          filterType: 'highpass',
          freq: 3600,
          endFreq: 7200,
          q: 1.5,
          gain: 0.08,
          attack: 0.01,
          wet: 0.48,
        });
        acousticBell(1760, 0.42 * L, 0.11, 0, -0.25);
        acousticBell(2349.32, 0.48 * L, 0.1, 0.045, 0.25);
        acousticBell(2793.83, 0.56 * L, 0.08, 0.09, 0);
        break;

      case 'rouletteTick':
        noiseBurst({
          duration: 0.014,
          filterType: 'bandpass',
          freq: 2900,
          endFreq: 1600,
          q: 2.8,
          gain: 0.11,
          attack: 0.001,
          wet: 0.12,
        });
        tone(760, 520, 0.025, 'triangle', 0.065, 0, 2200, 0.08);
        break;

      case 'rouletteWin':
        marimbaHit(587.33, 0.2 * L, 0.14, 0, -0.2);
        marimbaHit(880.0, 0.22 * L, 0.14, 0.075, 0);
        acousticBell(1174.66, 0.52 * L, 0.14, 0.15, 0.2);
        acousticBell(1760.0, 0.68 * L, 0.1, 0.23, 0);
        break;

      case 'betDouble':
        brassNote(440, 440, 0.18 * L, 0.12, 0, 2200, -0.18);
        brassNote(659.25, 659.25, 0.34 * L, 0.13, 0.1, 2700, 0.18);
        acousticBell(1318.51, 0.52 * L, 0.11, 0.16, 0);
        break;

      case 'missionDone':
        marimbaHit(523.25, 0.18 * L, 0.13, 0, -0.25);
        marimbaHit(659.25, 0.18 * L, 0.13, 0.065, -0.08);
        marimbaHit(783.99, 0.2 * L, 0.14, 0.13, 0.08);
        acousticBell(1046.5, 0.55 * L, 0.14, 0.2, 0);
        acousticBell(1567.98, 0.65 * L, 0.11, 0.27, 0.2);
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
