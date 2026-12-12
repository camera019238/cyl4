import { type ChangeEvent, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  FileCode2,
  Film,
  Gamepad2,
  Keyboard,
  Monitor,
  Package,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Users,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type { CpuDifficulty } from '../engine/cifras';
import { exportCloudflarePagesZip } from '../engine/cloudflareExport';
import type { DictionaryStats } from '../engine/dictionary';
import { soundEngine, type SoundEffectType } from '../engine/sound';
import {
  type AnimationJuiceLevel,
  type AppSettings,
  type CpuEfficiencyProfile,
  type DevToolsCornerPosition,
  type FontThemeId,
  type GlassBlurLevel,
  type PlayerStats,
  SECRET_STUDIO_THEMES,
  type SoundLengthProfile,
  type StudioReverbLevel,
  type StudioThemeId,
  type UiFontScale,
} from '../engine/storage';
import { exportWindowsDesktopZip } from '../engine/windowsExport';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onChangeSettings: (next: AppSettings) => void;
  dictStats: DictionaryStats;
  stats: PlayerStats;
  onResetDictionary: () => void;
  onResetSettings?: () => void;
  onResetStats?: () => void;
  onImportBackup?: (payload: {
    settings?: Partial<AppSettings>;
    stats?: unknown;
  }) => boolean;
  onReplayIntro?: () => void;
  disableReplayIntro?: boolean;
  onOpenDevTools?: () => void;
}

type SettingsTabId =
  | 'reglas'
  | 'multijugador'
  | 'audio'
  | 'visual'
  | 'eficiencia'
  | 'sistema'
  | 'devtools';

const SETTINGS_TABS: {
  id: SettingsTabId;
  label: string;
  icon: typeof Gamepad2;
}[] = [
  { id: 'reglas', label: 'Reglas y Dificultad', icon: Gamepad2 },
  { id: 'multijugador', label: 'Salas Multijugador', icon: Users },
  { id: 'audio', label: 'Audio y Locución', icon: Volume2 },
  { id: 'visual', label: 'Plató y Visual', icon: Palette },
  { id: 'eficiencia', label: 'Eficiencia CPU', icon: Zap },
  { id: 'sistema', label: 'Controles y Datos', icon: SlidersHorizontal },
  { id: 'devtools', label: 'DevTools & Consola', icon: Terminal },
];

const STUDIO_THEMES: {
  id: StudioThemeId;
  label: string;
  swatch: string;
  desc: string;
}[] = [
  {
    id: 'tv_azul',
    label: 'Plató TV Clásico',
    swatch: 'from-cyan-500 to-blue-700',
    desc: 'Cian y ámbar televisivo',
  },
  {
    id: 'galaxia_oro',
    label: 'Gala Dorada',
    swatch: 'from-amber-400 to-purple-700',
    desc: 'Dorado intenso y violeta',
  },
  {
    id: 'esmeralda',
    label: 'Estudio Esmeralda',
    swatch: 'from-emerald-400 to-teal-700',
    desc: 'Verde jade y neón suave',
  },
  {
    id: 'carmesi',
    label: 'Gran Final Carmesí',
    swatch: 'from-rose-500 to-amber-600',
    desc: 'Rubí de máxima tensión',
  },
];

const FONT_THEMES: {
  id: FontThemeId;
  label: string;
  previewClass: string;
  desc: string;
}[] = [
  {
    id: 'jakarta_puro',
    label: 'Plus Jakarta Sans (Pred.)',
    previewClass: 'font-[Plus_Jakarta_Sans]',
    desc: 'Plus Jakarta Sans en todo el plató + JetBrains Mono',
  },
  {
    id: 'plato_mix',
    label: 'Mix Bricolage',
    previewClass: 'font-[Bricolage_Grotesque]',
    desc: 'Bricolage + Jakarta + JetBrains Mono',
  },
  {
    id: 'vanguardia_syne',
    label: 'Vanguardia Syne',
    previewClass: 'font-syne',
    desc: 'Syne + Space Grotesk + Space Mono',
  },
  {
    id: 'gala_editorial',
    label: 'Gala Editorial',
    previewClass: 'font-[Fraunces]',
    desc: 'Fraunces Serif + Jakarta + JetBrains',
  },
  {
    id: 'clasico_tv',
    label: 'Clásico TV',
    previewClass: 'font-[Outfit]',
    desc: 'Outfit + Jakarta + JetBrains Mono',
  },
];

function SettingToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 rounded-xl px-3.5 py-3 cursor-pointer hover:border-slate-700 transition-colors">
      <div className="space-y-0.5">
        <div className="text-xs sm:text-sm font-semibold text-slate-100">
          {label}
        </div>
        <div className="text-[11px] text-slate-400 leading-snug">
          {description}
        </div>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-5 h-5 accent-cyan-400 shrink-0 cursor-pointer"
      />
    </label>
  );
}

export function SettingsModal({
  open,
  onClose,
  settings,
  onChangeSettings,
  dictStats,
  stats,
  onResetDictionary,
  onResetSettings,
  onResetStats,
  onImportBackup,
  onReplayIntro,
  disableReplayIntro = false,
  onOpenDevTools,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabId>('reglas');
  const [exportingZip, setExportingZip] = useState(false);
  const [exportingWin, setExportingWin] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [confirmResetStats, setConfirmResetStats] = useState(false);

  if (!open) return null;

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    soundEngine.play('tick');
    onChangeSettings({ ...settings, [key]: value });
  };

  const applyCpuProfile = (profile: CpuEfficiencyProfile) => {
    soundEngine.play('hint');
    if (profile === 'balanced') {
      onChangeSettings({
        ...settings,
        cpuEfficiencyProfile: 'balanced',
        glassBlurIntensity: 'full',
        reducedMotion: false,
        animationJuiceLevel: 'jugoso',
        tileBouncePhysics: true,
        confettiAndSparksEnabled: true,
        floatingSpotlightEffects: true,
        cardEntranceStagger: true,
        climaxFlashFinal5sEnabled: true,
        disableBackgroundVideo: false,
        disableHeavyShadows: false,
        throttleTimersAndUi: false,
        limitFloatingReactions: false,
        showIntroOnStart: true,
        ambientMusicEnabled: true,
      });
      return;
    }
    if (profile === 'chromebook') {
      onChangeSettings({
        ...settings,
        cpuEfficiencyProfile: 'chromebook',
        glassBlurIntensity: 'none',
        reducedMotion: true,
        animationJuiceLevel: 'sutil',
        tileBouncePhysics: false,
        confettiAndSparksEnabled: false,
        floatingSpotlightEffects: false,
        cardEntranceStagger: false,
        disableBackgroundVideo: true,
        disableHeavyShadows: true,
        throttleTimersAndUi: true,
        limitFloatingReactions: true,
        showFpsAndLatencyBadge: false,
      });
      return;
    }
    onChangeSettings({
      ...settings,
      cpuEfficiencyProfile: 'ultra_eco',
      glassBlurIntensity: 'none',
      reducedMotion: true,
      animationJuiceLevel: 'sutil',
      tileBouncePhysics: false,
      confettiAndSparksEnabled: false,
      floatingSpotlightEffects: false,
      cardEntranceStagger: false,
      climaxFlashFinal5sEnabled: false,
      disableBackgroundVideo: true,
      disableHeavyShadows: true,
      throttleTimersAndUi: true,
      limitFloatingReactions: true,
      showIntroOnStart: false,
      ambientMusicEnabled: false,
      showFpsAndLatencyBadge: false,
    });
  };

  const handleExportCloudflareZip = async () => {
    setExportingZip(true);
    setExportMsg(null);
    const res = await exportCloudflarePagesZip();
    setExportingZip(false);
    if (res.ok) {
      setExportMsg(
        'ZIP generado. Súbelo directamente en Cloudflare Pages (Upload assets).',
      );
    } else {
      setExportMsg(res.error ?? 'No se pudo generar el ZIP.');
    }
  };

  const handleExportWindowsZip = async () => {
    setExportingWin(true);
    setExportMsg(null);
    const res = await exportWindowsDesktopZip();
    setExportingWin(false);
    if (res.ok) {
      setExportMsg(
        'Paquete descargado (CifrasYLetrasTV-Windows-EXE.zip). Descomprímelo en Windows y haz doble clic en GENERAR_EJECUTABLE_WINDOWS.bat para crear CifrasYLetrasTV.exe al instante (o usa EJECUTAR_SIN_COMPILAR.bat).',
      );
    } else {
      setExportMsg(res.error ?? 'No se pudo generar el paquete de Windows.');
    }
  };

  const downloadJsonBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'Cifras y Letras TV',
      settings,
      stats,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cifras-y-letras-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    soundEngine.play('win');
  };

  const handleImportJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportBackup) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        settings?: Partial<AppSettings>;
        stats?: unknown;
      };
      const ok = onImportBackup(parsed);
      if (ok) {
        soundEngine.play('victory');
        setExportMsg('Respaldo JSON restaurado correctamente.');
      } else {
        soundEngine.play('error');
        setExportMsg('El archivo no contiene un respaldo válido.');
      }
    } catch {
      soundEngine.play('error');
      setExportMsg('Error al leer el archivo JSON de respaldo.');
    }
  };

  const downloadPublicFile = async (urls: string[], filename: string) => {
    for (const url of urls) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        if ((res.headers.get('content-type') ?? '').includes('text/html')) {
          continue;
        }
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(objUrl);
        return;
      } catch {
        // Try next candidate
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-[#0F1B33] border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-[#0B152A]">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <SlidersHorizontal className="w-5 h-5 text-cyan-400" />
              <span>Centro de Control y Ajustes del Plató</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Personaliza cronómetros, comodines, tribunal Gemini, efectos de audio, tema visual y exportación.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Cerrar ajustes"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="px-5 py-2.5 bg-slate-950/60 border-b border-slate-800 flex flex-wrap gap-1.5">
          {SETTINGS_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  soundEngine.play('tick');
                  setActiveTab(tab.id);
                }}
                className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-slate-900/90 text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'reglas' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    Tiempo en Cifras (40s pred.)
                  </div>
                  <div className="flex gap-1">
                    {[
                      { v: 30, label: '30s' },
                      { v: 40, label: '40s' },
                      { v: 45, label: '45s' },
                      { v: 60, label: '60s' },
                      { v: 90, label: '90s' },
                      { v: 0, label: '∞' },
                    ].map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        onClick={() => {
                          soundEngine.play('tick');
                          onChangeSettings({
                            ...settings,
                            cifrasTimeLimit: opt.v,
                            timeLimit: opt.v,
                          });
                        }}
                        className={`flex-1 min-h-[42px] rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                          settings.cifrasTimeLimit === opt.v
                            ? 'bg-cyan-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    Tiempo en Letras (30s pred.)
                  </div>
                  <div className="flex gap-1">
                    {[
                      { v: 30, label: '30s' },
                      { v: 40, label: '40s' },
                      { v: 45, label: '45s' },
                      { v: 60, label: '60s' },
                      { v: 90, label: '90s' },
                      { v: 0, label: '∞' },
                    ].map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        onClick={() => update('letrasTimeLimit', opt.v)}
                        className={`flex-1 min-h-[42px] rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                          settings.letrasTimeLimit === opt.v
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    Rondas por partida TV
                  </div>
                  <div className="flex gap-1.5">
                    {[4, 6, 8, 10, 12].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => update('roundsPerMatch', r)}
                        className={`flex-1 min-h-[42px] rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                          settings.roundsPerMatch === r
                            ? 'bg-cyan-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    Nivel de la máquina (CPU)
                  </div>
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'aprendiz', label: 'Aprendiz' },
                        { id: 'concursante', label: 'Concursante' },
                        { id: 'maestro', label: 'Maestro' },
                      ] as { id: CpuDifficulty; label: string }[]
                    ).map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => update('cpuDifficulty', lvl.id)}
                        className={`flex-1 min-h-[42px] px-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                          settings.cpuDifficulty === lvl.id
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    Números grandes en Cifras (25–100)
                  </div>
                  <div className="flex gap-1">
                    {[
                      { v: -1, label: 'Azar' },
                      { v: 0, label: '0' },
                      { v: 1, label: '1' },
                      { v: 2, label: '2' },
                      { v: 3, label: '3' },
                      { v: 4, label: '4' },
                    ].map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        onClick={() => update('largeNumbersCount', opt.v)}
                        className={`flex-1 min-h-[42px] rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                          settings.largeNumbersCount === opt.v
                            ? 'bg-cyan-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    Vocales predeterminadas en Letras
                  </div>
                  <div className="flex gap-1.5">
                    {[
                      { v: 0, label: 'Elegir' },
                      { v: 3, label: '3' },
                      { v: 4, label: '4' },
                      { v: 5, label: '5' },
                      { v: 6, label: '6' },
                    ].map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        onClick={() => update('defaultVowelsCount', opt.v)}
                        className={`flex-1 min-h-[42px] rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                          settings.defaultVowelsCount === opt.v
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    Segundos del comodín de tiempo extra
                  </div>
                  <div className="flex gap-1.5">
                    {[10, 15, 20, 30].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => update('extraTimeSeconds', sec)}
                        className={`flex-1 min-h-[42px] rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                          settings.extraTimeSeconds === sec
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        +{sec}s
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    Cuenta atrás de veredicto TV (Cifras y Letras)
                  </div>
                  <div className="flex gap-1.5">
                    {[
                      { v: 0, label: 'Directo' },
                      { v: 2, label: '2s' },
                      { v: 3, label: '3s TV' },
                      { v: 5, label: '5s' },
                    ].map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        onClick={() => update('geminiVerifyDelay', opt.v)}
                        className={`flex-1 min-h-[42px] rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                          settings.geminiVerifyDelay === opt.v
                            ? 'bg-cyan-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    Color rojo de aviso en el cronómetro
                  </div>
                  <div className="flex gap-1.5">
                    {[5, 10, 15].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => update('timerUrgencyThreshold', sec)}
                        className={`flex-1 min-h-[42px] rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                          settings.timerUrgencyThreshold === sec
                            ? 'bg-rose-500 text-white'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        Últimos {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SettingToggleRow
                  label="Objetivo experto en Cifras (101–1999)"
                  description="Amplía el rango del objetivo numérico para mayor reto."
                  checked={settings.expertTargetRange}
                  onChange={(v) => update('expertTargetRange', v)}
                />
                <SettingToggleRow
                  label="Comodín de tiempo extra en reloj"
                  description="Habilita el botón +segundos una vez por ronda."
                  checked={settings.allowExtraTimeWildcard}
                  onChange={(v) => update('allowExtraTimeWildcard', v)}
                />
                <SettingToggleRow
                  label="Comodines de Pista (1/3 a 3/3)"
                  description="Permite consultar pistas progresivas durante la ronda."
                  checked={settings.allowHintsWildcard}
                  onChange={(v) => update('allowHintsWildcard', v)}
                />
                <SettingToggleRow
                  label="Supercomodines de Plató (Congelar / Cambio / ×2)"
                  description="Activa los 3 comodines especiales por partida: Congelar 8s, Cambiar ficha y Apuesta ×2."
                  checked={settings.allowPowerUpsWildcard}
                  onChange={(v) => update('allowPowerUpsWildcard', v)}
                />
                <SettingToggleRow
                  label="Transición rápida tras veredicto"
                  description="Reduce a la mitad la pausa tras mostrar Correcto / Incorrecto."
                  checked={settings.fastVerdictTransition}
                  onChange={(v) => update('fastVerdictTransition', v)}
                />
                <SettingToggleRow
                  label="Auto-enviar Cifra Exacta"
                  description="Envía automáticamente tu jugada al instante en cuanto alcanzas el objetivo exacto."
                  checked={settings.autoSubmitOnExactCifras}
                  onChange={(v) => update('autoSubmitOnExactCifras', v)}
                />
                <SettingToggleRow
                  label="Historial de pasos en Cifras"
                  description="Muestra cada operación intermedia mientras construyes el cálculo."
                  checked={settings.cifrasShowStepHistory}
                  onChange={(v) => update('cifrasShowStepHistory', v)}
                />
                <SettingToggleRow
                  label="Limpiar palabra inválida al enviar"
                  description="Vacía el atril automáticamente si el tribunal rechaza la palabra."
                  checked={settings.autoClearInvalidWord}
                  onChange={(v) => update('autoClearInvalidWord', v)}
                />
                <SettingToggleRow
                  label="Letras Ultra Hard (tildes obligatorias)"
                  description="Exige colocar la única tilde arrastrándola desde la esquina a una vocal si la palabra lleva tilde."
                  checked={settings.ultraHardLetras}
                  onChange={(v) => update('ultraHardLetras', v)}
                />
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="text-xs font-semibold text-slate-400">
                  Longitud mínima aceptada en Letras
                </div>
                <div className="flex gap-1.5">
                  {[2, 3, 4, 5].map((len) => (
                    <button
                      key={len}
                      type="button"
                      onClick={() => update('minWordLength', len)}
                      className={`flex-1 min-h-[42px] rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                        settings.minWordLength === len
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {len}+ letras
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'multijugador' && (
            <div className="space-y-4">
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="text-xs font-semibold text-slate-400">
                  Rondas por defecto al crear una Sala PIN
                </div>
                <div className="flex gap-1.5">
                  {[4, 6, 8, 10, 12].map((rounds) => (
                    <button
                      key={rounds}
                      type="button"
                      onClick={() => update('multiplayerDefaultRounds', rounds)}
                      className={`flex-1 min-h-[42px] rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                        settings.multiplayerDefaultRounds === rounds
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {rounds} rondas
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SettingToggleRow
                  label="Bonus Kahoot por rapidez"
                  description="Otorga de +1 a +5 puntos adicionales según el tiempo de respuesta."
                  checked={settings.multiplayerSpeedBonusEnabled}
                  onChange={(v) => update('multiplayerSpeedBonusEnabled', v)}
                />
                <SettingToggleRow
                  label="Avisos sonoros al iniciar/cerrar ronda"
                  description="Reproduce un gong televisivo sincronizado cuando cambia el estado de sala."
                  checked={settings.multiplayerAutoReadySound}
                  onChange={(v) => update('multiplayerAutoReadySound', v)}
                />
                <SettingToggleRow
                  label="Mostrar deltas y rachas en podio"
                  description="Destaca en el marcador en vivo los puntos ganados en la última ronda."
                  checked={settings.multiplayerShowRankDeltas}
                  onChange={(v) => update('multiplayerShowRankDeltas', v)}
                />
              </div>
            </div>
          )}

          {activeTab === 'audio' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-950/60 border border-slate-800 rounded-xl p-4">
                <div className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40 text-sm font-semibold text-amber-200 whitespace-nowrap">
                  <Volume2 className="w-4 h-4 text-amber-400" />
                  <span>Sonido siempre activado</span>
                </div>

                <div className="flex items-center gap-3 flex-1 min-w-[180px]">
                  <span className="text-xs text-slate-400 font-medium">
                    Volumen maestro
                  </span>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={Math.max(20, Math.round(settings.volume * 100))}
                    onChange={(e) => update('volume', Number(e.target.value) / 100)}
                    className="w-full accent-cyan-400 cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-200 tabular-nums w-10 text-right">
                    {Math.max(20, Math.round(settings.volume * 100))}%
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SettingToggleRow
                  label="Tictac por segundo del cronómetro"
                  description="Reproduce un pulso sutil en cada segundo restante."
                  checked={settings.tickAudioEnabled}
                  onChange={(v) => update('tickAudioEnabled', v)}
                />
                <SettingToggleRow
                  label="Voz del presentador (locución)"
                  description="Lee el objetivo de Cifras, fichas y puntos en español."
                  checked={settings.speechEnabled}
                  onChange={(v) => update('speechEnabled', v)}
                />
                <SettingToggleRow
                  label="Música ambiental de plató (fondo y rondas)"
                  description="Mantiene el loop del plató de fondo cuando no estás en cuenta atrás."
                  checked={settings.ambientMusicEnabled}
                  onChange={(v) => update('ambientMusicEnabled', v)}
                />
                <SettingToggleRow
                  label="Aplausos y emoción del público"
                  description="Añade oleadas de aplausos de estudio tras exactos, aciertos y victorias."
                  checked={settings.applauseAndCrowdEnabled}
                  onChange={(v) => update('applauseAndCrowdEnabled', v)}
                />
                <SettingToggleRow
                  label="Sonidos de transición en pantallas"
                  description="Efectos de barrido aéreo y campana al abrir salas, modos o cambiar de vista."
                  checked={settings.uiTransitionSoundsEnabled}
                  onChange={(v) => update('uiTransitionSoundsEnabled', v)}
                />
                <SettingToggleRow
                  label="Vibración háptica en móviles"
                  description="Emite un pulso táctil breve al pulsar fichas o lograr un exacto."
                  checked={settings.hapticFeedbackEnabled}
                  onChange={(v) => update('hapticFeedbackEnabled', v)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    Extensión y riqueza de efectos
                  </div>
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'compacto', label: 'Compactos' },
                        { id: 'extenso', label: 'Extensos' },
                        { id: 'gala', label: 'Gala TV' },
                      ] as { id: SoundLengthProfile; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => update('soundLengthProfile', opt.id)}
                        className={`flex-1 min-h-[42px] px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          settings.soundLengthProfile === opt.id
                            ? 'bg-cyan-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    Acústica y reverberación de sala
                  </div>
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'seco', label: 'Seco' },
                        { id: 'plato', label: 'Plató TV' },
                        { id: 'auditorio', label: 'Auditorio' },
                      ] as { id: StudioReverbLevel; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => update('studioReverbLevel', opt.id)}
                        className={`flex-1 min-h-[42px] px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          settings.studioReverbLevel === opt.id
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="text-xs font-semibold text-slate-400">
                  Pitido agudo en últimos segundos del reloj
                </div>
                <div className="flex gap-2">
                  {[
                    { v: 0, label: 'Desactivado' },
                    { v: 3, label: 'Últimos 3s' },
                    { v: 5, label: 'Últimos 5s' },
                    { v: 10, label: 'Últimos 10s' },
                  ].map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => update('countdownBeepLastSeconds', opt.v)}
                      className={`flex-1 min-h-[42px] px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        settings.countdownBeepLastSeconds === opt.v
                          ? 'bg-rose-500 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="text-xs font-semibold text-slate-400">
                  Velocidad de voz del presentador
                </div>
                <div className="flex gap-2">
                  {[
                    { v: 0.85, label: 'Pausada (0.85x)' },
                    { v: 1.05, label: 'Natural (1.05x)' },
                    { v: 1.25, label: 'Dinámica (1.25x)' },
                  ].map((sp) => (
                    <button
                      key={sp.v}
                      type="button"
                      onClick={() => update('speechRate', sp.v)}
                      className={`flex-1 min-h-[42px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        Math.abs(settings.speechRate - sp.v) < 0.05
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Mesa de pruebas de la biblioteca de efectos
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'tile', label: 'Ficha (clack)' },
                      { id: 'shuffle', label: 'Barajar atril' },
                      { id: 'roundStart', label: 'Inicio de ronda' },
                      { id: 'verdictDrumroll', label: 'Redoble veredicto' },
                      { id: 'stageWhoosh', label: 'Barrido plató' },
                      { id: 'climaxFlash', label: 'Clímax 4s' },
                      { id: 'tick', label: 'Reloj mecánico' },
                      { id: 'reveal', label: 'Revelar' },
                      { id: 'error', label: 'Buzzer error' },
                      { id: 'wordHit', label: 'Acierto palabra' },
                      { id: 'wildcard', label: 'Comodín' },
                      { id: 'exact', label: 'Exacto' },
                      { id: 'levelUp', label: 'Subir nivel' },
                      { id: 'victory', label: 'Gran Fanfarria + aplausos' },
                      { id: 'defeat', label: 'Derrota' },
                      { id: 'gong', label: 'Gong (MP3)' },
                      { id: 'cabecera', label: 'Cabecera TV (MP3)' },
                    ] as { id: SoundEffectType; label: string }[]
                  ).map((fx) => (
                    <button
                      key={fx.id}
                      type="button"
                      onClick={() => soundEngine.play(fx.id)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-200 cursor-pointer transition-colors"
                    >
                      {fx.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'visual' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Iluminación cromática del plató
                  </div>
                  {(() => {
                    const secretActive = SECRET_STUDIO_THEMES.find(
                      (st) => st.id === settings.studioTheme,
                    );
                    if (!secretActive) return null;
                    return (
                      <span className="px-2.5 py-0.5 rounded-md bg-fuchsia-500/20 border border-fuchsia-400/45 text-[11px] font-bold text-fuchsia-200">
                        Paleta especial activa: {secretActive.label}
                      </span>
                    );
                  })()}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {STUDIO_THEMES.map((theme) => {
                    const active = settings.studioTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => update('studioTheme', theme.id)}
                        className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-slate-900 border-cyan-400 ring-1 ring-cyan-400/50'
                            : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <span
                          className={`w-9 h-9 rounded-lg bg-gradient-to-br ${theme.swatch} shrink-0 border border-white/20`}
                        />
                        <div>
                          <div className="text-xs font-bold text-white">
                            {theme.label}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {theme.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    Escala de texto de la interfaz
                  </div>
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'normal', label: 'Normal (100%)' },
                        { id: 'large', label: 'Grande (106%)' },
                        { id: 'xl', label: 'Extra (112%)' },
                      ] as { id: UiFontScale; label: string }[]
                    ).map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => update('fontScale', sc.id)}
                        className={`flex-1 min-h-[40px] px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          settings.fontScale === sc.id
                            ? 'bg-cyan-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    Desenfoque de paneles (Glass Blur)
                  </div>
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'none', label: 'Sin blur (Máx FPS)' },
                        { id: 'soft', label: 'Suave' },
                        { id: 'full', label: 'Completo' },
                      ] as { id: GlassBlurLevel; label: string }[]
                    ).map((bl) => (
                      <button
                        key={bl.id}
                        type="button"
                        onClick={() => update('glassBlurIntensity', bl.id)}
                        className={`flex-1 min-h-[40px] px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          settings.glassBlurIntensity === bl.id
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {bl.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Tipografía del plató (Fuentes diversificadas)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {FONT_THEMES.map((ft) => {
                    const active = settings.fontTheme === ft.id;
                    return (
                      <button
                        key={ft.id}
                        type="button"
                        onClick={() => update('fontTheme', ft.id)}
                        className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'bg-slate-900 border-amber-400 ring-1 ring-amber-400/50'
                            : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div>
                          <div className={`text-sm font-extrabold text-white ${ft.previewClass}`}>
                            {ft.label}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {ft.desc}
                          </div>
                        </div>
                        <span className={`text-base font-black text-cyan-300 ${ft.previewClass}`}>
                          Aa 9
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="text-xs font-semibold text-slate-400">
                  Intensidad y rebote de animaciones (Juice)
                </div>
                <div className="flex gap-2">
                  {(
                    [
                      { id: 'sutil', label: 'Sutil' },
                      { id: 'plato', label: 'Plató TV' },
                      { id: 'jugoso', label: 'Jugoso (Muelle)' },
                    ] as { id: AnimationJuiceLevel; label: string }[]
                  ).map((jl) => (
                    <button
                      key={jl.id}
                      type="button"
                      onClick={() => update('animationJuiceLevel', jl.id)}
                      className={`flex-1 min-h-[42px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        settings.animationJuiceLevel === jl.id
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {jl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SettingToggleRow
                  label="Física elástica y rebote en fichas"
                  description="Aplica muelle, inclinación y aplastado táctil al tocar fichas y botones."
                  checked={settings.tileBouncePhysics}
                  onChange={(v) => update('tileBouncePhysics', v)}
                />
                <SettingToggleRow
                  label="Chispas y confeti en veredictos"
                  description="Lanza destellos celebratorios al acertar cifras exactas y palabras válidas."
                  checked={settings.confettiAndSparksEnabled}
                  onChange={(v) => update('confettiAndSparksEnabled', v)}
                />
                <SettingToggleRow
                  label="Focos y haces de luz en movimiento"
                  description="Activa focos barridos y halos luminosos animados en el escenario."
                  checked={settings.floatingSpotlightEffects}
                  onChange={(v) => update('floatingSpotlightEffects', v)}
                />
                <SettingToggleRow
                  label="Clímax exponencial final (4s Cifras / 5s Letras)"
                  description="Prepara la tensión 3s antes y aumenta la exposición de forma exponencial durante los últimos 4s en Cifras y 5s en Letras."
                  checked={settings.climaxFlashFinal5sEnabled}
                  onChange={(v) => update('climaxFlashFinal5sEnabled', v)}
                />
                <SettingToggleRow
                  label="Anuncios de simbolos, ruffinilab y utilidades"
                  description="Muestra tarjetas promocionales rotativas (simbolos.pages.dev en Syne y el resto en fuentes variadas)."
                  checked={settings.showSimbolosAds}
                  onChange={(v) => update('showSimbolosAds', v)}
                />
                <SettingToggleRow
                  label="Fichas grandes de alta legibilidad"
                  description="Aumenta el tamaño de números y letras en el atril."
                  checked={settings.largeTiles}
                  onChange={(v) => update('largeTiles', v)}
                />
                <SettingToggleRow
                  label="Fichas en alto contraste (Accesibilidad)"
                  description="Bordes amarillos de alto contraste sobre negro puro en cada ficha."
                  checked={settings.highContrastTiles}
                  onChange={(v) => update('highContrastTiles', v)}
                />
                <SettingToggleRow
                  label="Indicador de atajo en las fichas"
                  description="Muestra las teclas rápidas en los botones del atril."
                  checked={settings.showKeyboardHintsOnTiles}
                  onChange={(v) => update('showKeyboardHintsOnTiles', v)}
                />
                <SettingToggleRow
                  label="Badge de rendimiento FPS en pantalla"
                  description="Muestra un indicador flotante en tiempo real con FPS y estado de red."
                  checked={settings.showFpsAndLatencyBadge}
                  onChange={(v) => update('showFpsAndLatencyBadge', v)}
                />
                <SettingToggleRow
                  label="Reducir animaciones del plató"
                  description="Suaviza transiciones y desactiva destellos intensos."
                  checked={settings.reducedMotion}
                  onChange={(v) => update('reducedMotion', v)}
                />
                <SettingToggleRow
                  label="Cabecera Cifras y Letras al abrir la app"
                  description="Muestra la intro animada con sintonía cada vez que entras."
                  checked={settings.showIntroOnStart}
                  onChange={(v) => update('showIntroOnStart', v)}
                />
                <SettingToggleRow
                  label="Cabecera compacta sin barra PWA"
                  description="Oculta el aviso superior de instalación para ganar espacio."
                  checked={settings.compactHeader}
                  onChange={(v) => update('compactHeader', v)}
                />
                <SettingToggleRow
                  label="Mostrar solución óptima al instante"
                  description="Si se desactiva, podrás revelarla manualmente sin spoilers."
                  checked={settings.showBestPossibleSpoiler}
                  onChange={(v) => update('showBestPossibleSpoiler', v)}
                />
                <SettingToggleRow
                  label="Aviso de juez Gemini en vivo"
                  description="Muestra la confirmación de verificación automática al formar palabra."
                  checked={settings.trainingLiveCheck}
                  onChange={(v) => update('trainingLiveCheck', v)}
                />
              </div>

              {onReplayIntro && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={disableReplayIntro}
                    onClick={onReplayIntro}
                    title={
                      disableReplayIntro
                        ? 'Cierra la sala multijugador activa antes de reproducir la cabecera'
                        : 'Reproducir cabecera inicial ahora'
                    }
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed border border-cyan-500/40 text-xs font-bold text-cyan-300 cursor-pointer"
                  >
                    <Film className="w-4 h-4" />
                    <span>
                      {disableReplayIntro
                        ? 'Cabecera bloqueada (cierra tu sala)'
                        : 'Reproducir cabecera Cifras y Letras ahora'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === 'eficiencia' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-gradient-to-br from-emerald-950/50 via-slate-950 to-cyan-950/40 border border-emerald-500/40 p-4 sm:p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
                    <Cpu className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm sm:text-base font-extrabold text-white">
                      Modo Eficiencia de CPU (Chromebook / Equipos Modestos)
                    </h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Reduce drásticamente el consumo de procesador y tarjeta gráfica integrada eliminando desenfoques, sombras complejas, animaciones continuas, vídeo MP4 inicial y refrescos frecuentes de pantalla.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  {(
                    [
                      {
                        id: 'balanced',
                        title: 'Plató Completo',
                        desc: 'Efectos visuales, vídeo y animaciones al 100%.',
                        badge: 'Normal',
                      },
                      {
                        id: 'chromebook',
                        title: 'Modo Chromebook',
                        desc: 'Sin desenfoques, sin vídeo MP4 y cronómetro ligero.',
                        badge: 'Recomendado',
                      },
                      {
                        id: 'ultra_eco',
                        title: 'Ultra Bajo Consumo',
                        desc: 'Mínimo uso de CPU para Celeron / ARM / batería.',
                        badge: 'Máx. ahorro',
                      },
                    ] as {
                      id: CpuEfficiencyProfile;
                      title: string;
                      desc: string;
                      badge: string;
                    }[]
                  ).map((preset) => {
                    const active = settings.cpuEfficiencyProfile === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyCpuProfile(preset.id)}
                        className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer space-y-1.5 ${
                          active
                            ? 'bg-emerald-500/20 border-emerald-400 ring-1 ring-emerald-400/50'
                            : 'bg-slate-950/80 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-white">
                            {preset.title}
                          </span>
                          <span
                            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md ${
                              active
                                ? 'bg-emerald-400 text-slate-950'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {preset.badge}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">
                          {preset.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SettingToggleRow
                  label="Desactivar vídeo MP4 en cabecera"
                  description="Evita decodificar cabecera.mp4 al abrir (usa vista estática ligera con sintonía o acceso directo)."
                  checked={settings.disableBackgroundVideo}
                  onChange={(v) => update('disableBackgroundVideo', v)}
                />
                <SettingToggleRow
                  label="Eliminar sombras y desenfoques GPU"
                  description="Desactiva backdrop-blur, glow y sombras pesadas en fichas y tarjetas."
                  checked={settings.disableHeavyShadows}
                  onChange={(v) => update('disableHeavyShadows', v)}
                />
                <SettingToggleRow
                  label="Cronómetro y red de bajo consumo"
                  description="Espacia los refrescos del reloj a 1s y reduce el sondeo de sala en segundo plano."
                  checked={settings.throttleTimersAndUi}
                  onChange={(v) => update('throttleTimersAndUi', v)}
                />
                <SettingToggleRow
                  label="Desactivar reacciones flotantes animadas"
                  description="Muestra las reacciones del público sin partículas en movimiento."
                  checked={settings.limitFloatingReactions}
                  onChange={(v) => update('limitFloatingReactions', v)}
                />
                <SettingToggleRow
                  label="Reducir animaciones de movimiento"
                  description="Desactiva transiciones Framer Motion y bucles decorativos."
                  checked={settings.reducedMotion}
                  onChange={(v) => update('reducedMotion', v)}
                />
                <SettingToggleRow
                  label="Desactivar desenfoque Glass Blur"
                  description="Fuerza fondos opacos rápidos para evitar repintados lentos en ChromeOS."
                  checked={settings.glassBlurIntensity === 'none'}
                  onChange={(v) => update('glassBlurIntensity', v ? 'none' : 'full')}
                />
              </div>
            </div>
          )}

          {activeTab === 'sistema' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SettingToggleRow
                  label="Atajos de teclado en partida"
                  description="Escribe letras A-Z, números 0-9, Espacio e Intro directamente."
                  checked={settings.keyboardShortcutsEnabled}
                  onChange={(v) => update('keyboardShortcutsEnabled', v)}
                />
                <SettingToggleRow
                  label="Confirmar antes de salir del plató"
                  description="Pide un segundo clic si pulsas «Volver al menú» durante la partida."
                  checked={settings.confirmBeforeExitGame}
                  onChange={(v) => update('confirmBeforeExitGame', v)}
                />
                <SettingToggleRow
                  label="Auto-guardar jugadas perfectas"
                  description="Archiva automáticamente en tu Cuaderno las cifras exactas y plenos."
                  checked={settings.autoSaveNotebookExact}
                  onChange={(v) => update('autoSaveNotebookExact', v)}
                />
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <Keyboard className="w-4 h-4 text-cyan-400" />
                  <span>Referencia rápida de teclado</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-400">
                  <div>
                    <strong className="text-cyan-300 font-mono">A–Z / Ñ</strong> · Elegir ficha del atril
                  </div>
                  <div>
                    <strong className="text-cyan-300 font-mono">0–9 / + - * /</strong> · Operar en Cifras
                  </div>
                  <div>
                    <strong className="text-cyan-300 font-mono">Retroceso</strong> · Quitar ficha o deshacer
                  </div>
                  <div>
                    <strong className="text-cyan-300 font-mono">Espacio / Intro</strong> · Mezclar o Enviar
                  </div>
                </div>
              </div>

              <div className="bg-slate-950/80 border border-cyan-500/40 rounded-xl p-4 space-y-3.5 shadow-lg shadow-cyan-950/20">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-base font-bold text-white flex items-center gap-2">
                      <Monitor className="w-5 h-5 text-cyan-400" />
                      <span>Compilador de Ejecutable Windows (.exe)</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                        NATIVO + PORTABLE
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed max-w-xl">
                      Genera <strong className="font-mono text-cyan-300">CifrasYLetrasTV.exe</strong> autónomo en 3 segundos usando el compilador <span className="font-mono text-slate-200">csc.exe</span> integrado en Windows (.NET Framework 4.0/4.8), sin necesidad de instalar Visual Studio ni SDKs pesados.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleExportWindowsZip()}
                    disabled={exportingWin}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-400 hover:from-cyan-400 hover:to-sky-300 disabled:opacity-60 text-xs sm:text-sm font-extrabold text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.3)] whitespace-nowrap cursor-pointer transition-all active:scale-95"
                  >
                    <Cpu className="w-4 h-4 text-slate-950" />
                    <span>
                      {exportingWin ? 'Preparando paquete...' : 'Descargar Kit Compilador (.exe)'}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-amber-300">
                      <FileCode2 className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>Compilación en 1 Clic</span>
                    </div>
                    <p className="text-slate-400 text-[11px] leading-snug">
                      Doble clic en <span className="font-mono text-slate-300">GENERAR_EJECUTABLE_WINDOWS.bat</span> y crea el binario todo-en-uno con icono y recursos.
                    </p>
                  </div>

                  <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-cyan-300">
                      <Film className="w-4 h-4 text-cyan-400 shrink-0" />
                      <span>Vídeo MP4 &amp; Audio 206</span>
                    </div>
                    <p className="text-slate-400 text-[11px] leading-snug">
                      Servidor HTTP con streaming parcial Range 206 para reproducción instantánea y sin bloqueos de <span className="font-mono text-slate-300">cabecera.mp4</span>.
                    </p>
                  </div>

                  <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-emerald-300">
                      <Terminal className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Tribunal Gemini Local</span>
                    </div>
                    <p className="text-slate-400 text-[11px] leading-snug">
                      Proxy API local que conecta con Gemini leyendo tu clave de variable de entorno o desde <span className="font-mono text-slate-300">gemini.key</span>.
                    </p>
                  </div>
                </div>

                <div className="bg-[#070D19]/70 border border-slate-800 rounded-lg p-3 text-[11px] text-slate-300 space-y-1.5">
                  <div className="font-bold text-slate-200 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Instrucciones de uso en Windows:</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1 text-slate-400 pl-1">
                    <li>Extrae el ZIP descargado en cualquier carpeta de tu disco duro.</li>
                    <li>
                      Haz doble clic en <strong className="text-slate-200 font-mono">GENERAR_EJECUTABLE_WINDOWS.bat</strong> (o usa <span className="text-slate-300 font-mono">EJECUTAR_SIN_COMPILAR.bat</span> para abrirlo directamente).
                    </li>
                    <li>
                      Copia <strong className="text-cyan-300 font-mono">CifrasYLetrasTV.exe</strong> a tu Escritorio; funciona de forma independiente y offline.
                    </li>
                  </ol>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <PWAInstallButton alwaysShow />
                <button
                  type="button"
                  onClick={() => void handleExportCloudflareZip()}
                  disabled={exportingZip}
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-xs sm:text-sm font-bold text-slate-950 whitespace-nowrap cursor-pointer"
                >
                  <Package className="w-4 h-4" />
                  <span>{exportingZip ? 'Generando ZIP...' : 'ZIP Cloudflare Pages'}</span>
                </button>
                <button
                  type="button"
                  onClick={downloadJsonBackup}
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-4 h-4 text-cyan-400" />
                  <span>Exportar JSON</span>
                </button>
                {onImportBackup && (
                  <label className="inline-flex items-center justify-center gap-2 min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-emerald-300 whitespace-nowrap cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>Importar JSON</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => void handleImportJson(e)}
                      className="hidden"
                    />
                  </label>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void downloadPublicFile(['/sw.js', '/dev-dist/sw.js'], 'sw.js')
                  }
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                  <span>sw.js</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void downloadPublicFile(
                      ['/manifest.webmanifest'],
                      'manifest.webmanifest',
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                  <span>manifest</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800">
                <div className="text-xs text-slate-400 flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  <span>
                    Motor de Letras:{' '}
                    <strong className="text-slate-200">{dictStats.sourceName}</strong>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onResetDictionary}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200 min-h-[38px] px-2.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Modo API</span>
                  </button>
                  {onResetSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        onResetSettings();
                        setExportMsg('Ajustes restablecidos a los valores oficiales.');
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 hover:text-amber-200 min-h-[38px] px-2.5 rounded-lg bg-slate-900 border border-slate-800 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restaurar ajustes</span>
                    </button>
                  )}
                  {onResetStats &&
                    (confirmResetStats ? (
                      <button
                        type="button"
                        onClick={() => {
                          onResetStats();
                          setConfirmResetStats(false);
                          setExportMsg('Historial y récords reiniciados.');
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-950 bg-rose-500 hover:bg-rose-400 min-h-[38px] px-3 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Confirmar borrado</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmResetStats(true)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-300 hover:text-rose-200 min-h-[38px] px-2.5 rounded-lg bg-slate-900 border border-rose-500/30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Reiniciar récords</span>
                      </button>
                    ))}
                </div>
              </div>

              {exportMsg && (
                <p className="text-xs text-cyan-200 bg-cyan-950/50 border border-cyan-500/30 rounded-xl px-3 py-2">
                  {exportMsg}
                </p>
              )}
            </div>
          )}

          {activeTab === 'devtools' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-gradient-to-br from-slate-950 via-[#091529] to-cyan-950/30 border border-cyan-500/45 p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 max-w-lg">
                  <div className="inline-flex items-center gap-2 text-xs font-mono font-bold text-cyan-300">
                    <Terminal className="w-4 h-4" />
                    <span>ATAJO GLOBAL: Ctrl + Shift + D (^ + ↑ + D)</span>
                  </div>
                  <h3 className="text-base font-extrabold text-white">
                    Consola DevTools y Matriz de Flags
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Abre el panel avanzado con consola en vivo, intérprete CLI, solvers instantáneos de Cifras y Letras, manipulador de récords, matriz about:config y visor de almacenamiento.
                  </p>
                </div>
                {onOpenDevTools && (
                  <button
                    type="button"
                    onClick={onOpenDevTools}
                    className="inline-flex items-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 text-slate-950 font-extrabold text-xs sm:text-sm shadow-lg cursor-pointer"
                  >
                    <Terminal className="w-4 h-4" />
                    <span>Abrir Consola DevTools (Ctrl+Shift+D)</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SettingToggleRow
                  label="Ventana pequeña en una esquina (Mini DevTools)"
                  description="Reduce DevTools a un panel compacto flotante en una esquina sin bloquear el juego."
                  checked={settings.devToolsCornerMode}
                  onChange={(v) => update('devToolsCornerMode', v)}
                />
                <SettingToggleRow
                  label="Estilo simplificado tipo Google DevTools"
                  description="Adopta el diseño plano oscuro, pestañas finas y consola minimalista de Chrome DevTools."
                  checked={settings.devToolsGoogleStyle}
                  onChange={(v) => update('devToolsGoogleStyle', v)}
                />
                <SettingToggleRow
                  label="Habilitar atajo global Ctrl+Shift+D"
                  description="Permite invocar DevTools desde cualquier pantalla del concurso."
                  checked={settings.devToolsEnabled}
                  onChange={(v) => update('devToolsEnabled', v)}
                />
                <SettingToggleRow
                  label="Registro detallado en consola"
                  description="Captura eventos de red, errores y mensajes internos en el historial DevTools."
                  checked={settings.verboseConsoleLogging}
                  onChange={(v) => update('verboseConsoleLogging', v)}
                />
                <SettingToggleRow
                  label="Modo sandbox (ignorar tiempo límite)"
                  description="Evita penalizaciones de reloj en pruebas locales de cálculo."
                  checked={settings.bypassTimerInSoloTest}
                  onChange={(v) => update('bypassTimerInSoloTest', v)}
                />
                <SettingToggleRow
                  label="Forzar verificación remota en Letras"
                  description="Prioriza la consulta al juez servidor aunque la palabra figure en diccionario base."
                  checked={settings.forceGeminiApiCheck}
                  onChange={(v) => update('forceGeminiApiCheck', v)}
                />
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="text-xs font-semibold text-slate-400">
                  Esquina preferida cuando Mini DevTools está activo
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'bottom-right', label: 'Inferior derecha ↘' },
                      { id: 'bottom-left', label: 'Inferior izquierda ↙' },
                      { id: 'top-right', label: 'Superior derecha ↗' },
                      { id: 'top-left', label: 'Superior izquierda ↖' },
                    ] as { id: DevToolsCornerPosition; label: string }[]
                  ).map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() => update('devToolsCornerPosition', pos.id)}
                      className={`min-h-[40px] px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        settings.devToolsCornerPosition === pos.id
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
