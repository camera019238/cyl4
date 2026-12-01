import { type FormEvent, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  KeyRound,
  LogOut,
  Mail,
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

interface AuthPanelProps {
  onSuccess?: () => void;
  onClose?: () => void;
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
  title = 'Accede al Plató Multijugador',
  subtitle = 'Entra al instante con un apodo (ideal en ordenadores públicos, sin MFA) o crea tu cuenta propia con correo y contraseña.',
}: AuthPanelProps) {
  const {
    user,
    profile,
    isVerified,
    signInQuick,
    signInWithEmail,
    registerWithEmail,
    logout,
    updateAvatarColor,
  } = useAuth();

  const [mode, setMode] = useState<'quick' | 'login' | 'register'>('quick');
  const [quickName, setQuickName] = useState('');
  const [quickColor, setQuickColor] = useState<AvatarColor>('cyan');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQuickEnter = async (e: FormEvent) => {
    e.preventDefault();
    soundEngine.play('tick');
    setBusy(true);
    setError(null);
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
    try {
      if (mode === 'register') {
        if (displayName.trim().length < 2) {
          throw new Error('Escribe un nombre de al menos 2 caracteres.');
        }
        await registerWithEmail(displayName, email, password);
      } else {
        await signInWithEmail(email, password);
      }
      soundEngine.play('exact');
      onSuccess?.();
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
              <div className="text-xs text-slate-400 truncate">
                {user.email || 'Sesión rápida de plató (sin MFA)'}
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

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-cyan-300 mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Acceso Directo · Sin MFA</span>
          </div>
          <h2 className="font-display font-black text-xl text-white">
            {title}
          </h2>
          <p className="text-xs text-slate-300 mt-1 leading-relaxed">
            {subtitle}
          </p>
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
            setMode('quick');
            setError(null);
          }}
          className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            mode === 'quick'
              ? 'bg-emerald-400 text-slate-950'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Acceso 1 Clic
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError(null);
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
          }}
          className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            mode === 'register'
              ? 'bg-amber-400 text-slate-950'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Registrarse
        </button>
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
            <label
              htmlFor="auth-password"
              className="text-xs font-semibold text-slate-300 block"
            >
              Contraseña
            </label>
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
          </div>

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
                ? 'Crear cuenta al instante'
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
}: {
  open: boolean;
  onClose: () => void;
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
            <AuthPanel onClose={onClose} onSuccess={onClose} />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
