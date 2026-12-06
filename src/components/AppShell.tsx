import { ReactNode, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  ChevronLeft,
  Clock,
  FileBarChart2,
  GraduationCap,
  LayoutGrid,
  LogIn,
  LogOut,
  SlidersHorizontal,
  User,
  UserCog,
  Users,
} from "lucide-react";
import { UserProfile, UserRole } from "../types/academic";
import { USER_ROLE_LABELS } from "../utils/rbac";
import { OfflineIndicator, PWAInstallButton } from "./PWAInstallButton";
import { GuacoldaCrest } from "./GuacoldaCrest";

interface AppShellProps {
  user: UserProfile | null;
  effectiveRole: UserRole;
  isDirective: boolean;
  isRolePreviewActive?: boolean;
  onExitRolePreview?: () => void;
  violationCount: number;
  notice: string | null;
  onGoogleLogin: () => void;
  onLogout: () => void;
  children: ReactNode;
}

const MANAGEMENT_ROUTES = [
  { path: "/profesores", label: "Profesores", icon: Users },
  { path: "/asignaturas", label: "Asignaturas y Plan", icon: BookOpen },
  { path: "/jornada", label: "Jornada Escolar", icon: Clock },
  { path: "/usuarios", label: "Usuarios y Roles", icon: UserCog },
  { path: "/reportes", label: "Reportes y Respaldo", icon: FileBarChart2 },
] as const;

type DockId = "resumen" | "horarios" | "notas" | "gestion";

function getDockItems(isDirective: boolean): ReadonlyArray<{
  id: DockId;
  path: string;
  label: string;
  icon: typeof LayoutGrid;
}> {
  if (isDirective) {
    return [
      { id: "resumen", path: "/", label: "Resumen", icon: LayoutGrid },
      { id: "horarios", path: "/horarios", label: "Horarios", icon: Calendar },
      { id: "notas", path: "/notas", label: "Notas", icon: GraduationCap },
      { id: "gestion", path: "/profesores", label: "Gestión", icon: SlidersHorizontal },
    ];
  }
  return [
    { id: "resumen", path: "/", label: "Resumen", icon: LayoutGrid },
    { id: "horarios", path: "/horarios", label: "Mi Horario", icon: Calendar },
    { id: "notas", path: "/notas", label: "Mis Clases", icon: GraduationCap },
  ];
}

function getRouteMeta(
  pathname: string,
  isDirective: boolean
): {
  title: string;
  subtitle: string;
  showBack: boolean;
  isManagement: boolean;
  dockId: DockId | null;
} {
  const todayLabel = new Date().toLocaleDateString("es-CL", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const formattedDate =
    todayLabel.charAt(0).toUpperCase() + todayLabel.slice(1);

  if (pathname === "/") {
    return {
      title: "Resumen",
      subtitle: isDirective
        ? `${formattedDate} · Gestión Directiva`
        : `${formattedDate} · Portal Docente`,
      showBack: false,
      isManagement: false,
      dockId: "resumen",
    };
  }
  if (pathname.startsWith("/horarios")) {
    return {
      title: isDirective ? "Horarios" : "Mi Horario",
      subtitle: isDirective
        ? "Plan Oficial 42 hrs · Liceo TP Guacolda"
        : "Horario personal de clases y curso en jefatura",
      showBack: false,
      isManagement: false,
      dockId: "horarios",
    };
  }
  if (pathname.startsWith("/notas")) {
    return {
      title: isDirective ? "Libro de Notas" : "Mis Clases",
      subtitle: isDirective
        ? "Calificaciones, asistencia y analítica directiva"
        : "Calificaciones y control de asistencia de mis asignaturas",
      showBack: true,
      isManagement: false,
      dockId: "notas",
    };
  }
  if (pathname.startsWith("/perfil")) {
    return {
      title: isDirective ? "Perfil y Base de Datos" : "Mi Perfil",
      subtitle: isDirective
        ? "Autenticación Google, roles y Turso"
        : "Cuenta institucional y rol asignado",
      showBack: true,
      isManagement: false,
      dockId: null,
    };
  }
  if (pathname.startsWith("/usuarios")) {
    return {
      title: "Usuarios y Roles",
      subtitle: "Control de acceso y vinculación docente del establecimiento",
      showBack: true,
      isManagement: true,
      dockId: "gestion",
    };
  }
  if (pathname.startsWith("/asignaturas")) {
    return {
      title: "Asignaturas y Plan",
      subtitle: "Plan General 1º–4º y Especialidades TP 3º–4º",
      showBack: true,
      isManagement: true,
      dockId: "gestion",
    };
  }
  if (pathname.startsWith("/jornada")) {
    return {
      title: "Jornada Escolar",
      subtitle: "Bloques pedagógicos, recreos y almuerzo",
      showBack: true,
      isManagement: true,
      dockId: "gestion",
    };
  }
  if (pathname.startsWith("/reportes")) {
    return {
      title: "Evaluación y Reportes",
      subtitle: "Respaldo local, auditoría y exportación PDF / Excel",
      showBack: true,
      isManagement: true,
      dockId: "gestion",
    };
  }
  return {
    title: "Profesores",
    subtitle: "Docentes de asignatura, jefaturas y Educación Diferencial (PIE)",
    showBack: true,
    isManagement: true,
    dockId: "gestion",
  };
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "LG";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppShell({
  user,
  effectiveRole,
  isDirective,
  isRolePreviewActive = false,
  onExitRolePreview,
  violationCount,
  notice,
  onGoogleLogin,
  onLogout,
  children,
}: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const meta = getRouteMeta(location.pathname, isDirective);
  const dockItems = getDockItems(isDirective);
  const roleLabel = USER_ROLE_LABELS[effectiveRole];

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [menuOpen]);

  return (
    <div className="min-h-screen bg-white text-[#111318] flex flex-col">
      {/* Top Editorial Header matching References 1–3 */}
      <header className="sticky top-0 z-40 bg-white/92 backdrop-blur-md safe-pt">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {meta.showBack ? (
              <button
                type="button"
                onClick={() => navigate("/")}
                aria-label="Volver al resumen"
                className="h-9 w-9 rounded-full flex items-center justify-center text-[#111318] hover:bg-[#F3F4F6] transition-colors shrink-0 -ml-1.5"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : (
              <Link
                to="/"
                aria-label="Inicio Liceo TP Guacolda"
                className="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A5000E] rounded-md"
              >
                <GuacoldaCrest variant="shield" className="h-9 sm:h-10 w-auto" />
              </Link>
            )}
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 min-w-0">
              <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#111318] leading-tight truncate">
                {meta.title}
              </h1>
              <span className="text-sm sm:text-base font-normal text-[#9CA3AF] truncate">
                {meta.subtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isRolePreviewActive && onExitRolePreview && (
              <button
                type="button"
                onClick={onExitRolePreview}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-full bg-[#111318] text-white text-xs font-semibold hover:bg-[#262932] transition-colors whitespace-nowrap"
              >
                Volver a Directiva
              </button>
            )}
            {isDirective && violationCount > 0 && (
              <button
                type="button"
                onClick={() => navigate("/horarios")}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FDF2F2] text-[#B91C1C] text-xs font-semibold hover:bg-[#FCE5E5] transition-colors"
              >
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {violationCount} conflicto{violationCount > 1 ? "s" : ""} horario
                </span>
              </button>
            )}

            <div className="hidden md:block">
              <PWAInstallButton compact />
            </div>

            {/* Avatar Menu Button matching Reference 3 */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="Abrir menú de perfil y secciones"
                className="relative h-10 w-10 rounded-full overflow-hidden bg-[#111318] text-white flex items-center justify-center font-display text-xs font-bold ring-2 ring-black/8 hover:ring-black/20 transition-all shrink-0"
              >
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>{user ? getInitials(user.name) : "LG"}</span>
                )}
              </button>

              <AnimatePresence>
                {menuOpen && (
                  <motion.div
                    role="menu"
                    initial={{ opacity: 0, scale: 0.96, y: -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: -6 }}
                    transition={{ duration: 0.16, ease: "easeOut" }}
                    className="absolute right-0 mt-2.5 w-64 rounded-3xl bg-white border border-black/8 shadow-[0_20px_50px_rgba(17,19,24,0.14)] p-2 z-50 origin-top-right"
                  >
                    <div className="px-3.5 py-2.5 border-b border-black/6 mb-1.5 flex items-center gap-3">
                      <GuacoldaCrest variant="shield" className="h-10 w-auto shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#111318] truncate">
                          {user ? user.name : "Liceo TP Guacolda"}
                        </p>
                        <p className="text-xs text-[#6B7280] truncate mt-0.5">
                          {user ? user.email : "Cholchol"}
                        </p>
                        <p className="text-[11px] font-semibold text-[#A5000E] mt-1">
                          {roleLabel}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-0.5">
                      <Link
                        to="/perfil"
                        role="menuitem"
                        className="flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium text-[#111318] hover:bg-[#F3F4F6] transition-colors"
                      >
                        <User className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
                        <span>{isDirective ? "Perfil y Turso" : "Mi Perfil"}</span>
                      </Link>
                      {!isDirective && (
                        <Link
                          to="/horarios"
                          role="menuitem"
                          className="flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium text-[#111318] hover:bg-[#F3F4F6] transition-colors"
                        >
                          <Calendar
                            className="h-4 w-4 text-[#6B7280]"
                            aria-hidden="true"
                          />
                          <span>Mi Horario</span>
                        </Link>
                      )}
                      <Link
                        to="/notas"
                        role="menuitem"
                        className="flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium text-[#111318] hover:bg-[#F3F4F6] transition-colors"
                      >
                        <GraduationCap
                          className="h-4 w-4 text-[#6B7280]"
                          aria-hidden="true"
                        />
                        <span>
                          {isDirective ? "Libro de Notas" : "Notas y Asistencia"}
                        </span>
                      </Link>

                      {isDirective && (
                        <>
                          <Link
                            to="/profesores"
                            role="menuitem"
                            className="flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium text-[#111318] hover:bg-[#F3F4F6] transition-colors"
                          >
                            <Users
                              className="h-4 w-4 text-[#6B7280]"
                              aria-hidden="true"
                            />
                            <span>Profesores</span>
                          </Link>
                          <Link
                            to="/asignaturas"
                            role="menuitem"
                            className="flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium text-[#111318] hover:bg-[#F3F4F6] transition-colors"
                          >
                            <BookOpen
                              className="h-4 w-4 text-[#6B7280]"
                              aria-hidden="true"
                            />
                            <span>Asignaturas y Plan</span>
                          </Link>
                          <Link
                            to="/jornada"
                            role="menuitem"
                            className="flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium text-[#111318] hover:bg-[#F3F4F6] transition-colors"
                          >
                            <Clock
                              className="h-4 w-4 text-[#6B7280]"
                              aria-hidden="true"
                            />
                            <span>Jornada Escolar</span>
                          </Link>
                          <Link
                            to="/usuarios"
                            role="menuitem"
                            className="flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium text-[#111318] hover:bg-[#F3F4F6] transition-colors"
                          >
                            <UserCog
                              className="h-4 w-4 text-[#6B7280]"
                              aria-hidden="true"
                            />
                            <span>Usuarios y Roles</span>
                          </Link>
                          <Link
                            to="/reportes"
                            role="menuitem"
                            className="flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium text-[#111318] hover:bg-[#F3F4F6] transition-colors"
                          >
                            <FileBarChart2
                              className="h-4 w-4 text-[#6B7280]"
                              aria-hidden="true"
                            />
                            <span>Evaluación y Reportes</span>
                          </Link>
                        </>
                      )}
                    </div>

                    <div className="mt-1.5 pt-1.5 border-t border-black/6">
                      {user ? (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            onLogout();
                          }}
                          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium text-[#B91C1C] hover:bg-[#FDF2F2] transition-colors"
                        >
                          <LogOut className="h-4 w-4" aria-hidden="true" />
                          <span>Cerrar sesión</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            onGoogleLogin();
                          }}
                          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-semibold text-[#111318] hover:bg-[#F3F4F6] transition-colors"
                        >
                          <LogIn className="h-4 w-4 text-[#111318]" aria-hidden="true" />
                          <span>Iniciar sesión con Google</span>
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Sub-navigation pill strip when inside Management routes (Directive ONLY) */}
        {isDirective && meta.isManagement && (
          <div className="max-w-[1360px] mx-auto px-4 sm:px-8 pb-3">
            <nav
              aria-label="Secciones de gestión directiva"
              className="inline-flex items-center gap-1 p-1 rounded-2xl bg-[#F3F4F6] overflow-x-auto max-w-full touch-scroll-x"
            >
              {MANAGEMENT_ROUTES.map((item) => {
                const Icon = item.icon;
                const active = location.pathname.startsWith(item.path);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`relative inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? "text-white"
                        : "text-[#4B5563] hover:text-[#111318]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="mgmt-subtab-pill"
                        transition={{
                          type: "spring",
                          stiffness: 480,
                          damping: 36,
                        }}
                        className="absolute inset-0 rounded-xl bg-[#111318]"
                      />
                    )}
                    <Icon
                      className="relative z-10 h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="relative z-10">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        )}
      </header>

      {/* Subtle Floating Toast Feedback positioned cleanly above bottom dock */}
      <AnimatePresence>
        {notice && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.18 }}
            className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] sm:max-w-md rounded-full bg-[#111318] text-white px-5 py-2.5 text-xs font-medium shadow-[0_12px_32px_rgba(17,19,24,0.22)] text-center"
          >
            {notice}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Canvas */}
      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-8 pt-2 pb-32">
        {children}
      </main>

      {/* Centered Floating Bottom Pill Dock matching References 1–3 */}
      <nav
        aria-label="Navegación principal"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 safe-pb max-w-[96vw]"
      >
        <div className="flex items-center gap-0.5 sm:gap-1 p-1 sm:p-1.5 rounded-full bg-[#F3F4F6]/95 backdrop-blur-md border border-black/8 shadow-[0_12px_36px_rgba(17,19,24,0.12)]">
          {dockItems.map((item) => {
            const Icon = item.icon;
            const active = meta.dockId === item.id;
            return (
              <Link
                key={item.id}
                to={item.path}
                aria-current={active ? "page" : undefined}
                className={`relative inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? "text-white"
                    : "text-[#374151] hover:text-[#111318]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="dock-active-pill"
                    transition={{
                      type: "spring",
                      stiffness: 460,
                      damping: 34,
                    }}
                    className="absolute inset-0 rounded-full bg-[#111318]"
                  />
                )}
                <Icon
                  className="relative z-10 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="relative z-10">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}
