import { useEffect, useState } from "react";
import { Download, Smartphone, WifiOff, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowGuide(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showGuide]);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-2 rounded-full border border-black/8 bg-[#F3F4F6] text-[#111318] font-semibold hover:bg-[#E5E7EB] transition-colors whitespace-nowrap ${
          compact
            ? "min-h-[38px] px-3.5 py-1.5 text-xs"
            : "w-full min-h-[44px] px-4 py-2.5 text-xs"
        }`}
      >
        {isInstallable ? (
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>{isInstallable ? "Instalar app Android" : "Instalar en Tablet"}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3
                id="pwa-guide-title"
                className="text-base font-bold text-slate-900"
              >
                {isIOS
                  ? "Instalar en iPad / iPhone"
                  : "Instalar como App en Tablet Android"}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Cerrar instrucciones de instalación"
                className="p-2 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm text-slate-600">
              {isIOS ? (
                <ol className="list-decimal pl-5 space-y-2">
                  <li>
                    Abre esta aplicación en <strong>Safari</strong>.
                  </li>
                  <li>
                    Toca el botón <strong>Compartir</strong> en la barra superior.
                  </li>
                  <li>
                    Selecciona <strong>Agregar a pantalla de inicio</strong> y confirma.
                  </li>
                </ol>
              ) : (
                <ol className="list-decimal pl-5 space-y-2">
                  <li>
                    Abre el enlace de la aplicación directamente en{" "}
                    <strong>Google Chrome</strong> en tu tablet Android.
                  </li>
                  <li>
                    Toca el menú superior derecho (<strong>⋮</strong>) y elige{" "}
                    <strong>Instalar aplicación</strong> o{" "}
                    <strong>Agregar a pantalla principal</strong>.
                  </li>
                  <li>
                    Se abrirá a pantalla completa sin barras del navegador y conservará todos tus horarios con <strong>guardado local sin conexión</strong>.
                  </li>
                </ol>
              )}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-[#111318] rounded-xl hover:bg-[#262932]"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Modo sin conexión · Guardado local activo</span>
    </div>
  );
}
