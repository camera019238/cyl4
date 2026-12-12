import { type FormEvent, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Cloud,
  CloudAlert,
  KeyRound,
  LogOut,
  Mail,
  MailCheck,
  RefreshCw,
  Sparkles,
  User as UserIcon,
  X,
  Zap,
} from 'lucide-react';
import {
  type AvatarColor,
  formatAuthError,
  useAuth,
} from '../contexts/AuthContext';
import { soundEngine } from '../engine/sound';
import appIconImg from '../assets/images/cifras_letras_icon_1796241510090.jpg';

interface AuthPanelProps {
  onSuccess?: () => void;
  onClose?: () => void;
  onSyncNow?: () => Promise<void> | void;
  title?: string;
  subtitle?: string;
}

const AVATAR_COLOR_OPTIONS: {
  id: AvatarColor;
  label: string;
  bg: string;
  ring: string;
}[] = [
  { id: 'cyan', label: 'Cian', bg: 'bg-cyan-500', ring: 'ring-cyan-300' },
  { id: 'amber', label: 'Ámbar', bg: 'bg-amber-500', ring: 'ring-amber-300' },
  {
    id: 'emerald',
    label: 'Esmeralda',
    bg: 'bg-emerald-500',
    ring: 'ring-emerald-300',
  },
  { id: 'rose', label: 'Carmesí', bg: 'bg-rose-500', ring: 'ring-rose-300' },
  {
    id: 'violet',
    label: 'Violeta',
    bg: 'bg-violet-500',
    ring: 'ring-violet-300',
  },
];

export function AuthPanel({
  onSuccess,
  onClose,
  onSyncNow,
  title = 'Cifras y Letras: Plató v4',
  subtitle = 'Inicia sesión con Google o con tu correo para guardar tus récords, ajustes y preferencias en Firebase.',
}: AuthPanelProps) {
  const {
    user,
    profile,
    isVerified,
    firebaseUid,
    cloudSyncStatus,
    lastCloudSyncAt,
    cloudSyncError,
    pendingEmailVerification,
    signInQuick,
    signInWithEmail,
    registerWithEmail,
    verifyEmailStatus,
    resendVerificationEmail,
    cancelPendingVerification,
    sendPasswordReset,
    signInWithGoogle,
    logout,
    updateAvatarColor,
  } = useAuth();

  const [mode, setMode] = useState<'quick' | 'login' | 'register'>('login');
  const [quickName, setQuickName] = useState('');
  const [quickColor, setQuickColor] = useState<AvatarColor>('cyan');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);

  useEffect(() => {
    if (!pendingEmailVerification) {
      setResendCooldownSec(0);
      return;
    }
    const updateCooldown = () => {
      if (!pendingEmailVerification.lastSentAtMs) {
        setResendCooldownSec(0);
        return;
      }
      const rem = Math.max(
        0,
        Math.ceil(
          (pendingEmailVerification.lastSentAtMs + 60_000 - Date.now()) / 1000,
        ),
      );
      setResendCooldownSec(rem);
    };
    updateCooldown();
    const id = window.setInterval(updateCooldown, 1000);
    return () => window.clearInterval(id);
  }, [pendingEmailVerification]);

  const handleQuickEnter = async (e: FormEvent) => {
    e.preventDefault();
    soundEngine.play('tick');
    setBusy(true);
    setError(null);
    setInfoMsg(null);
    try {
      await signInQuick(quickName, quickColor);
      soundEngine.play('exact');
      onSuccess?.();
    } catch (err) {
      soundEngine.play('error');
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitEmail = async (e: FormEvent) => {
    e.preventDefault();
    soundEngine.play('tick');
    setBusy(true);
    setError(null);
    setInfoMsg(null);
    try {
      if (mode === 'register') {
        if (displayName.trim().length < 2) {
          throw new Error('Escribe un nombre de al menos 2 caracteres.');
        }
        await registerWithEmail(displayName, email, password);
        soundEngine.play('exact');
        setInfoMsg(
          'Te hemos enviado un enlace de verificación a tu bandeja de entrada.',
        );
      } else {
        const outcome = await signInWithEmail(email, password);
        if (outcome === 'authenticated') {
          soundEngine.play('exact');
          onSuccess?.();
        } else {
          soundEngine.play('tick');
          setInfoMsg(
            'Tu correo aún está pendiente de verificación. Revisa tu bandeja o reenvía el enlace.',
          );
        }
      }
    } catch (err) {
      soundEngine.play('error');
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCheckVerification = async () => {
    soundEngine.play('tick');
    setBusy(true);
    setError(null);
    setInfoMsg(null);
    try {
      const ok = await verifyEmailStatus();
      if (ok) {
        soundEngine.play('exact');
        onSuccess?.();
      } else {
        soundEngine.play('error');
        setError(
          'Todavía no aparece verificado. Abre el enlace que enviamos a tu correo (revisa Spam) y vuelve a pulsar.',
        );
      }
    } catch (err) {
      soundEngine.play('error');
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (resendCooldownSec > 0) return;
    soundEngine.play('tick');
    setBusy(true);
    setError(null);
    setInfoMsg(null);
    try {
      await resendVerificationEmail();
      soundEngine.play('exact');
      setInfoMsg('Correo de verificación reenviado. Revisa tu bandeja y Spam.');
    } catch (err) {
      soundEngine.play('error');
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async () => {
    soundEngine.play('tick');
    setBusy(true);
    setError(null);
    setInfoMsg(null);
    try {
      await sendPasswordReset(email);
      soundEngine.play('exact');
      setInfoMsg(
        'Hemos enviado un enlace para restablecer tu contraseña a ese correo.',
      );
    } catch (err) {
      soundEngine.play('error');
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  // Signed in: Account profile summary
  if (user && isVerified) {
    const activeColor = profile?.avatarColor ?? 'cyan';
    const currentColorObj =
      AVATAR_COLOR_OPTIONS.find((c) => c.id === activeColor) ??
      AVATAR_COLOR_OPTIONS[0];
    const shownName =
      profile?.displayName || user.displayName || user.email || 'Concursante';

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-12 h-12 rounded-2xl ${currentColorObj.bg} text-slate-950 font-display font-black text-xl flex items-center justify-center shrink-0`}
            >
              {shownName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="font-display font-black text-lg text-white truncate">
                {shownName}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-400 truncate">
                <span className="truncate">
                  {user.email || 'Sesión rápida de plató'}
                </span>
                {(user.provider === 'email' || user.provider === 'google') &&
                  user.emailVerified && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10px] font-bold shrink-0">
                      <CheckCircle2 className="w-3 h-3" />
                      Verificado
                    </span>
                  )}
              </div>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-slate-950/75 border border-slate-800 p-3.5 space-y-2.5">
          <div className="text-xs font-bold text-slate-300">
            Color de ficha en salas multijugador
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {AVATAR_COLOR_OPTIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => void updateAvatarColor(c.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                  activeColor === c.id
                    ? `bg-slate-800 border-white/60 text-white ring-2 ${c.ring}/50`
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <span className={`w-3 h-3 rounded-full ${c.bg}`} />
                <span>{c.label}</span>
              </button>
            ))}
          </div>
        </div>

        {profile && (
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
              <div className="font-mono font-black text-lg text-cyan-300 tabular-nums">
                {profile.multiplayerWins}
              </div>
              <div className="text-[11px] text-slate-400">Victorias sala</div>
            </div>
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
              <div className="font-mono font-black text-lg text-amber-300 tabular-nums">
                {profile.totalPoints}
              </div>
              <div className="text-[11px] text-slate-400">Puntos totales</div>
            </div>
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
              <div className="font-mono font-black text-lg text-emerald-300 tabular-nums">
                {profile.exactCifrasCount}
              </div>
              <div className="text-[11px] text-slate-400">Exactos</div>
            </div>
          </div>
        )}

        <div className="rounded-2xl bg-slate-950/75 border border-slate-800 p-3.5 space-y-2.5">
          {firebaseUid ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {cloudSyncStatus === 'error' ? (
                  <CloudAlert className="w-4 h-4 text-rose-400 shrink-0" />
                ) : (
                  <Cloud className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-200 truncate">
                    {cloudSyncStatus === 'syncing'
                      ? 'Sincronizando con Firebase…'
                      : cloudSyncStatus === 'error'
                        ? 'Error al sincronizar en Firebase'
                        : 'Récords y ajustes guardados en Firebase'}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {cloudSyncError
                      ? cloudSyncError
                      : lastCloudSyncAt
                        ? `Última copia: ${new Date(lastCloudSyncAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
                        : 'Sincronización automática activa'}
                  </div>
                </div>
              </div>
              {onSyncNow && (
                <button
                  type="button"
                  disabled={cloudSyncStatus === 'syncing' || busy}
                  onClick={async () => {
                    soundEngine.play('tick');
                    setBusy(true);
                    try {
                      await onSyncNow();
                      soundEngine.play('exact');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  <span>Sincronizar ahora</span>
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-start gap-2 text-xs text-amber-200/90 leading-relaxed">
              <CloudAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Modo invitado: tus récords y ajustes se guardan solo en este dispositivo. Inicia sesión con Google o correo electrónico para sincronizarlos en Firebase.
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.play('tick');
            void logout();
          }}
          className="w-full min-h-[44px] px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/45 text-rose-200 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Cerrar sesión</span>
        </button>
      </div>
    );
  }

  // Pending email verification screen
  if (pendingEmailVerification) {
    return (
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-400/15 border border-amber-400/45 text-amber-300 flex items-center justify-center shrink-0">
              <MailCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-300">
                Verificación de correo pendiente
              </div>
              <h2 className="font-display font-black text-xl text-white">
                Revisa tu bandeja de entrada
              </h2>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-slate-950/80 border border-slate-800 p-4 space-y-2 text-sm text-slate-200 leading-relaxed">
          <p>
            Hemos enviado un enlace de confirmación a{' '}
            <span className="font-mono font-bold text-cyan-300 break-all">
              {pendingEmailVerification.email}
            </span>
            .
          </p>
          <p className="text-xs text-slate-400">
            Abre el correo (revisa también la carpeta de Spam), haz clic en el
            enlace de verificación y después pulsa el botón de abajo para entrar
            al plató.
          </p>
        </div>

        {infoMsg && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/45 px-3.5 py-2.5 text-xs text-emerald-200 leading-relaxed">
            {infoMsg}
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-400/45 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed">
            {error}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCheckVerification()}
            className="w-full min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 font-display font-black text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {busy ? 'Comprobando verificación…' : 'Ya he verificado mi correo'}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy || resendCooldownSec > 0}
              onClick={() => void handleResendVerification()}
              className="min-h-[42px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>
                {resendCooldownSec > 0
                  ? `Reenviar (${resendCooldownSec}s)`
                  : 'Reenviar correo'}
              </span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                soundEngine.play('tick');
                setError(null);
                setInfoMsg(null);
                void cancelPendingVerification();
              }}
              className="min-h-[42px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 font-bold text-xs cursor-pointer disabled:opacity-50"
            >
              Usar otro correo
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <img
            src={appIconImg}
            alt="Cifras y Letras: Plató v4"
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-xl border border-cyan-400/50 object-cover shrink-0 shadow-[0_0_16px_rgba(34,211,238,0.25)]"
          />
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-cyan-300 mb-0.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Plató Multijugador · Acceso Seguro</span>
            </div>
            <h2 className="font-display font-black text-xl text-white">
              {title}
            </h2>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              {subtitle}
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-1 bg-slate-950/90 p-1 rounded-xl border border-slate-800">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError(null);
            setInfoMsg(null);
          }}
          className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            mode === 'login'
              ? 'bg-cyan-500 text-slate-950'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Con Correo
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setError(null);
            setInfoMsg(null);
          }}
          className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            mode === 'register'
              ? 'bg-amber-400 text-slate-950'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Crear cuenta
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('quick');
            setError(null);
            setInfoMsg(null);
          }}
          className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            mode === 'quick'
              ? 'bg-emerald-400 text-slate-950'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Invitado
        </button>
      </div>

      <div className="space-y-3">
        <button
          type="button"
          onClick={async () => {
            soundEngine.play('tick');
            setBusy(true);
            setError(null);
            setInfoMsg(null);
            try {
              await signInWithGoogle();
              soundEngine.play('exact');
              onSuccess?.();
            } catch (err) {
              soundEngine.play('error');
              setError(formatAuthError(err));
            } finally {
              setBusy(false);
            }
          }}
          disabled={busy}
          className="w-full min-h-[46px] px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-sm flex items-center justify-center gap-2.5 shadow-md cursor-pointer transition-colors disabled:opacity-60"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
          <span>Continuar con Google</span>
        </button>

        <div className="relative flex py-1 items-center">
          <div className="flex-grow border-t border-slate-800" />
          <span className="flex-shrink mx-3 text-[11px] font-mono text-slate-500 uppercase">
            o con tu cuenta
          </span>
          <div className="flex-grow border-t border-slate-800" />
        </div>
      </div>

      {mode === 'quick' ? (
        <form onSubmit={(e) => void handleQuickEnter(e)} className="space-y-3.5">
          <div className="space-y-1">
            <label
              htmlFor="auth-quick-name"
              className="text-xs font-semibold text-slate-300 block"
            >
              Tu apodo para jugar ahora
            </label>
            <div className="relative">
              <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="auth-quick-name"
                type="text"
                required
                minLength={2}
                maxLength={40}
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                placeholder="Ej. Carlos TV"
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-400 outline-none text-sm text-white select-text"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-300 block">
              Color de ficha
            </span>
            <div className="flex flex-wrap gap-1.5">
              {AVATAR_COLOR_OPTIONS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setQuickColor(c.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                    quickColor === c.id
                      ? `bg-slate-800 border-white/60 text-white ring-1 ${c.ring}`
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full ${c.bg}`} />
                  <span>{c.label}</span>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-400/45 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 font-display font-black text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Zap className="w-4 h-4" />
            <span>{busy ? 'Entrando…' : 'Entrar al plató en 1 clic'}</span>
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => void handleSubmitEmail(e)} className="space-y-3">
          {mode === 'register' && (
            <div className="space-y-1">
              <label
                htmlFor="auth-display-name"
                className="text-xs font-semibold text-slate-300 block"
              >
                Nombre de concursante
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-display-name"
                  type="text"
                  required
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Tu apodo en el plató"
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none text-sm text-white select-text"
                />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label
              htmlFor="auth-email"
              className="text-xs font-semibold text-slate-300 block"
            >
              Correo electrónico
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="concursante@ejemplo.com"
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none text-sm text-white select-text"
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="auth-password"
                className="text-xs font-semibold text-slate-300 block"
              >
                Contraseña
              </label>
              {mode === 'login' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handlePasswordReset()}
                  className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer disabled:opacity-50"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              )}
            </div>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none text-sm text-white select-text"
              />
            </div>
            {mode === 'register' && (
              <p className="text-[11px] text-slate-400">
                Enviaremos un enlace de verificación a este correo antes de activar tu cuenta.
              </p>
            )}
          </div>

          {infoMsg && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/45 px-3.5 py-2.5 text-xs text-emerald-200 leading-relaxed">
              {infoMsg}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-400/45 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 text-slate-950 font-display font-black text-sm cursor-pointer disabled:opacity-60"
          >
            {busy
              ? 'Procesando…'
              : mode === 'register'
                ? 'Crear cuenta y verificar correo'
                : 'Iniciar sesión con correo'}
          </button>
        </form>
      )}
    </div>
  );
}

export function AuthModal({
  open,
  onClose,
  onSyncNow,
}: {
  open: boolean;
  onClose: () => void;
  onSyncNow?: () => Promise<void> | void;
}) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Inicio de sesión"
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 14 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            className="relative z-10 w-full max-w-md rounded-3xl bg-[#0F1B33] border border-cyan-500/40 shadow-2xl p-6"
          >
            <AuthPanel onClose={onClose} onSuccess={onClose} onSyncNow={onSyncNow} />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
