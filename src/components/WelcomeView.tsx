import { motion } from "motion/react";
import { AuthConfigStatus } from "../types/academic";
import { GuacoldaCrest } from "./GuacoldaCrest";

interface WelcomeViewProps {
  authLoading: boolean;
  authConfig: AuthConfigStatus | null;
  notice: string | null;
  onGoogleLogin: () => void;
}

function GoogleMark() {
  return (
    <svg
      className="h-5 w-5 shrink-0"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.65z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.88-3c-1.07.72-2.44 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.94H1.29v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.29a12 12 0 0 0 0 10.8l4.01-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.6l4.01 3.1C6.24 6.87 8.88 4.76 12 4.76z"
      />
    </svg>
  );
}

export function WelcomeView({
  authLoading,
  authConfig,
  notice,
  onGoogleLogin,
}: WelcomeViewProps) {
  const googleNotConfigured = authConfig !== null && !authConfig.googleConfigured;

  return (
    <div className="min-h-screen w-full bg-[#FAF9F7] text-[#111318] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Institutional Crest Panel */}
      <aside className="lg:col-span-5 xl:col-span-5 bg-[#A5000E] text-white flex flex-col justify-between px-8 py-10 sm:px-12 sm:py-14 lg:min-h-screen">
        <div className="flex items-center justify-between text-xs tracking-[0.14em] uppercase text-white/75">
          <span>Portal Institucional</span>
          <span>Cholchol</span>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
          className="my-10 lg:my-0 flex flex-col items-center justify-center"
        >
          <GuacoldaCrest
            variant="shield"
            className="w-44 sm:w-56 lg:w-64 xl:w-72 h-auto drop-shadow-[0_18px_36px_rgba(45,0,4,0.32)]"
          />
        </motion.div>

        <div className="text-center lg:text-left text-xs text-white/75 flex flex-col sm:flex-row sm:flex-wrap items-center justify-center lg:justify-start gap-x-2.5 gap-y-1">
          <span>Liceo Intercultural Técnico Profesional Guacolda</span>
          <span aria-hidden="true" className="hidden sm:inline">
            ·
          </span>
          <span>La Araucanía, Chile</span>
        </div>
      </aside>

      {/* Right Welcome & Sign-In Canvas */}
      <main className="lg:col-span-7 xl:col-span-7 bg-white flex flex-col justify-between px-6 py-10 sm:px-14 sm:py-14 lg:px-20 lg:py-16">
        <div className="hidden lg:flex items-center justify-end text-xs text-[#6B7280]">
          <span>Acceso restringido a personal del establecimiento</span>
        </div>

        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-lg mx-auto my-auto py-6 lg:py-0"
        >
          <p className="text-xs font-medium tracking-[0.14em] uppercase text-[#A5000E]">
            Bienvenida
          </p>

          <h1 className="mt-3 font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[#111318] leading-[1.12]">
            Plataforma Académica Liceo Guacolda
          </h1>

          <p className="mt-5 text-[15px] sm:text-base text-[#4B5563] leading-relaxed">
            Inicia sesión con tu cuenta institucional de Google para acceder a
            tu espacio de trabajo según tu rol en el establecimiento.
          </p>

          <div className="mt-9 pt-8 border-t border-black/8">
            <button
              type="button"
              onClick={onGoogleLogin}
              disabled={authLoading}
              className="w-full sm:w-auto min-w-[270px] min-h-[52px] inline-flex items-center justify-center gap-3 px-6 py-3.5 rounded-2xl bg-[#111318] text-white text-sm font-semibold hover:bg-[#262932] active:scale-[0.99] disabled:opacity-60 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A5000E] whitespace-nowrap"
            >
              <span className="h-7 w-7 rounded-full bg-white flex items-center justify-center shrink-0">
                <GoogleMark />
              </span>
              <span>
                {authLoading
                  ? "Verificando sesión..."
                  : "Iniciar sesión con Google"}
              </span>
            </button>

            {googleNotConfigured && (
              <p
                role="status"
                className="mt-4 text-xs text-[#6B7280] leading-relaxed"
              >
                El inicio de sesión con Google aún no está activado en este
                servidor. El administrador debe configurar las credenciales
                OAuth en el entorno de despliegue.
              </p>
            )}

            {notice && (
              <p
                role="status"
                aria-live="polite"
                className="mt-4 text-xs font-medium text-[#A5000E] leading-relaxed"
              >
                {notice}
              </p>
            )}
          </div>
        </motion.section>

        <footer className="pt-8 border-t border-black/6 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
          <span>Uso exclusivo de Dirección, UTP, Docentes y equipo PIE</span>
          <span>Cholchol · Chile</span>
        </footer>
      </main>
    </div>
  );
}
