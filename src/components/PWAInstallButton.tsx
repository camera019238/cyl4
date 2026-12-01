import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  alwaysShow?: boolean;
  label?: string;
}

export function PWAInstallButton({
  compact = false,
  alwaysShow = false,
  label = 'Instalar como PWA',
}: PWAInstallButtonProps) {
  const { canPrompt, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;
  if (!alwaysShow && !canPrompt && !isIOS) return null;

  const handleClick = async () => {
    if (canPrompt) {
      await promptInstall();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm whitespace-nowrap shrink-0 transition-colors shadow-sm cursor-pointer"
        title="Instalar Cifras y Letras TV como PWA"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                {isIOS ? 'Instalar en iPhone o iPad' : 'Instalar como PWA'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-sm text-slate-300 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-cyan-400">1.</span>
                  <span>
                    Pulsa{' '}
                    <Share className="inline w-4 h-4 text-cyan-400 mx-0.5" />{' '}
                    <strong>Compartir</strong> en la barra de Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-cyan-400">2.</span>
                  <span>
                    Selecciona <strong>Añadir a pantalla de inicio</strong> y
                    fíjalo.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-cyan-400">3.</span>
                  <span>
                    Ábrelo desde el icono instalado y recárgalo.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-sm text-slate-300 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-cyan-400">1.</span>
                  <span>
                    <strong>Instálalo:</strong> pulsa el icono de instalar en la
                    barra de direcciones o abre el menú del navegador (⋮ / ⋯) →{' '}
                    <strong>Instalar aplicación</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-cyan-400">2.</span>
                  <span>
                    <strong>Fíjalo:</strong> ancla la app en tu barra de tareas
                    o pantalla de inicio.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-cyan-400">3.</span>
                  <span>
                    <strong>Recárgalo:</strong> abre la app ya instalada y pulsa
                    recargar si hiciera falta.
                  </span>
                </li>
              </ol>
            )}
          </div>
        </div>
      )}
    </>
  );
}
