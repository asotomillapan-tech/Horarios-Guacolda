import { FormEvent, useEffect, useState } from "react";
import {
  Check,
  CloudUpload,
  Copy,
  Database,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  AuthConfigStatus,
  TursoDatabaseStatus,
  UserProfile,
  UserRole,
} from "../types/academic";
import { Course, Teacher } from "../types/schedule";
import { isDirectiveRole, USER_ROLE_LABELS } from "../utils/rbac";
import { PWAInstallButton } from "./PWAInstallButton";

interface ProfileViewProps {
  user: UserProfile | null;
  effectiveRole: UserRole;
  isDirective: boolean;
  linkedTeacher: Teacher | null;
  courses: Course[];
  teachers: Teacher[];
  authConfig: AuthConfigStatus | null;
  dbStatus: TursoDatabaseStatus | null;
  previewAccounts: UserProfile[];
  canUseRolePreview: boolean;
  rolePreview: { role: UserRole; teacherId: string | null } | null;
  onSetRolePreview: (
    preview: { role: UserRole; teacherId: string | null } | null
  ) => void;
  onSwitchPreviewAccount: (userId: string) => Promise<void>;
  onGoogleLogin: () => void;
  onActivateLocalProfile: (input: {
    name: string;
    email: string;
    department: string;
  }) => Promise<void>;
  onUpdateProfile: (patch: {
    name?: string;
    department?: string;
    phone?: string;
    role?: UserRole;
  }) => Promise<void>;
  onLogout: () => Promise<void>;
  onSyncTimetableToTurso: () => Promise<void>;
  onReloadFromTurso: () => Promise<void>;
}

export function ProfileView({
  user,
  effectiveRole,
  isDirective,
  linkedTeacher,
  courses,
  teachers,
  authConfig,
  dbStatus,
  previewAccounts,
  canUseRolePreview,
  rolePreview,
  onSetRolePreview,
  onSwitchPreviewAccount,
  onGoogleLogin,
  onActivateLocalProfile,
  onUpdateProfile,
  onLogout,
  onSyncTimetableToTurso,
  onReloadFromTurso,
}: ProfileViewProps) {
  const [name, setName] = useState(user?.name ?? "");
  const [department, setDepartment] = useState(user?.department ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [role, setRole] = useState<UserRole>(user?.role ?? "docente");
  const [savingProfile, setSavingProfile] = useState(false);

  const [localName, setLocalName] = useState("");
  const [localEmail, setLocalEmail] = useState("");
  const [localDepartment, setLocalDepartment] = useState(
    "Unidad Técnico Pedagógica"
  );
  const [activatingLocal, setActivatingLocal] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setDepartment(user.department);
      setPhone(user.phone);
      setRole(user.role);
    }
  }, [user]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSavingProfile(true);
    try {
      await onUpdateProfile({
        name: name.trim(),
        department: department.trim(),
        phone: phone.trim(),
        role: user?.role === "admin" ? role : undefined,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLocalSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!localName.trim() || !localEmail.trim().includes("@")) {
      setLocalError("Ingresa tu nombre completo y un correo válido.");
      return;
    }
    setLocalError(null);
    setActivatingLocal(true);
    try {
      await onActivateLocalProfile({
        name: localName.trim(),
        email: localEmail.trim(),
        department: localDepartment.trim(),
      });
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "No se pudo activar el perfil."
      );
    } finally {
      setActivatingLocal(false);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // Clipboard blocked in some embedded contexts
    }
  };

  const homeroomCourse = linkedTeacher?.homeroomCourseId
    ? courses.find((c) => c.id === linkedTeacher.homeroomCourseId)
    : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Google Auth, User Profile & Preview Role Switcher */}
      <section className="lg:col-span-7 space-y-5">
        {/* Preview Institutional Account Switcher (visible only before Google OAuth Secrets are set) */}
        {!authConfig?.googleConfigured && previewAccounts.length > 0 && (
          <div className="rounded-[28px] bg-[#F6F7F9] p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-[#111318] text-white flex items-center justify-center shrink-0">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-[#111318]">
                    Cambiar rol activo (Vista previa)
                  </h2>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    Prueba la interfaz diferenciada entre Directiva (Directora / UTP)
                    y Profesores con sesiones reales en Turso.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {previewAccounts.map((acc) => {
                const isActive = user?.id === acc.id;
                const accDirective = isDirectiveRole(acc.role);
                return (
                  <button
                    key={acc.id}
                    type="button"
                    disabled={switchingId !== null}
                    onClick={async () => {
                      setSwitchingId(acc.id);
                      try {
                        await onSwitchPreviewAccount(acc.id);
                      } finally {
                        setSwitchingId(null);
                      }
                    }}
                    className={`text-left rounded-2xl p-3.5 transition-all border ${
                      isActive
                        ? "bg-[#111318] text-white border-[#111318]"
                        : "bg-white text-[#111318] border-black/8 hover:border-[#111318]/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">
                        {acc.name}
                      </span>
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wider shrink-0 ${
                          isActive
                            ? "text-white/75"
                            : accDirective
                              ? "text-[#111318]"
                              : "text-[#6B7280]"
                        }`}
                      >
                        {isActive
                          ? "Activo"
                          : switchingId === acc.id
                            ? "…"
                            : accDirective
                              ? "Directiva"
                              : "Docente"}
                      </span>
                    </div>
                    <p
                      className={`text-[11px] truncate mt-0.5 ${
                        isActive ? "text-white/75" : "text-[#6B7280]"
                      }`}
                    >
                      {USER_ROLE_LABELS[acc.role]}
                    </p>
                    <p
                      className={`text-[11px] truncate mt-0.5 ${
                        isActive ? "text-white/60" : "text-[#9CA3AF]"
                      }`}
                    >
                      {acc.department}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Directive-only UI Role Preview when Google OAuth is active (never shown to real docente/pie accounts) */}
        {canUseRolePreview && previewAccounts.length === 0 && (
          <div className="rounded-[28px] bg-[#F6F7F9] border border-black/8 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-[#111318] text-white flex items-center justify-center shrink-0">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-[#111318]">
                    Previsualizar interfaz por rol
                  </h2>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    Revisa exactamente qué ven Directiva, Profesores de
                    Asignatura y Educación Diferencial (PIE).
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => onSetRolePreview(null)}
                className={`text-left rounded-2xl p-3.5 transition-all border ${
                  rolePreview === null
                    ? "bg-[#111318] text-white border-[#111318]"
                    : "bg-white text-[#111318] border-black/8 hover:border-[#111318]/40"
                }`}
              >
                <p className="text-xs font-bold">Directiva / UTP</p>
                <p
                  className={`text-[11px] mt-0.5 ${
                    rolePreview === null ? "text-white/75" : "text-[#6B7280]"
                  }`}
                >
                  Gestión completa y analítica
                </p>
              </button>

              {(() => {
                const sampleSubjectTeacher =
                  teachers.find((t) => t.id === "t-len-1") ??
                  teachers.find((t) => t.role === "asignatura");
                const isSelected =
                  rolePreview?.role === "docente" &&
                  rolePreview.teacherId === (sampleSubjectTeacher?.id ?? null);
                return sampleSubjectTeacher ? (
                  <button
                    type="button"
                    onClick={() =>
                      onSetRolePreview({
                        role: "docente",
                        teacherId: sampleSubjectTeacher.id,
                      })
                    }
                    className={`text-left rounded-2xl p-3.5 transition-all border ${
                      isSelected
                        ? "bg-[#111318] text-white border-[#111318]"
                        : "bg-white text-[#111318] border-black/8 hover:border-[#111318]/40"
                    }`}
                  >
                    <p className="text-xs font-bold truncate">
                      {sampleSubjectTeacher.name}
                    </p>
                    <p
                      className={`text-[11px] mt-0.5 truncate ${
                        isSelected ? "text-white/75" : "text-[#6B7280]"
                      }`}
                    >
                      Profesor · Jefatura{" "}
                      {courses.find(
                        (c) => c.id === sampleSubjectTeacher.homeroomCourseId
                      )?.name ?? "—"}
                    </p>
                  </button>
                ) : null;
              })()}

              {(() => {
                const samplePieTeacher =
                  teachers.find((t) => t.id === "t-pie-1") ??
                  teachers.find((t) => t.role === "diferencial");
                const isSelected =
                  rolePreview?.role === "pie" &&
                  rolePreview.teacherId === (samplePieTeacher?.id ?? null);
                return samplePieTeacher ? (
                  <button
                    type="button"
                    onClick={() =>
                      onSetRolePreview({
                        role: "pie",
                        teacherId: samplePieTeacher.id,
                      })
                    }
                    className={`text-left rounded-2xl p-3.5 transition-all border ${
                      isSelected
                        ? "bg-[#111318] text-white border-[#111318]"
                        : "bg-white text-[#111318] border-black/8 hover:border-[#111318]/40"
                    }`}
                  >
                    <p className="text-xs font-bold truncate">
                      {samplePieTeacher.name}
                    </p>
                    <p
                      className={`text-[11px] mt-0.5 truncate ${
                        isSelected ? "text-white/75" : "text-[#6B7280]"
                      }`}
                    >
                      Educación Diferencial (PIE)
                    </p>
                  </button>
                ) : null;
              })()}
            </div>
          </div>
        )}

        <div className="rounded-[28px] bg-white border border-black/8 p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 rounded-full overflow-hidden bg-[#111318] text-white flex items-center justify-center font-display text-lg font-bold shrink-0">
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>
                    {user
                      ? user.name
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((p) => p[0])
                          .join("")
                          .toUpperCase()
                      : "LG"}
                  </span>
                )}
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#111318]">
                  {user ? user.name : "Cuenta institucional"}
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  {user
                    ? `${user.email} · ${USER_ROLE_LABELS[user.role]}`
                    : `Vista actual: ${USER_ROLE_LABELS[effectiveRole]}`}
                </p>
                {user && (
                  <p className="inline-flex items-center gap-1 mt-1.5 text-[11px] font-semibold text-[#14532D]">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {user.authProvider === "google"
                      ? "Autenticado con Google"
                      : "Sesión institucional activa en Turso"}
                  </p>
                )}
              </div>
            </div>

            {user && (
              <button
                type="button"
                onClick={() => void onLogout()}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#FDF2F2] text-[#B91C1C] text-xs font-semibold hover:bg-[#FEE2E2] transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cerrar sesión</span>
              </button>
            )}
          </div>

          {/* Linked Teacher Assignments Info (for teachers / PIE) */}
          {linkedTeacher && (
            <div className="rounded-2xl bg-[#F6F7F9] px-4 py-3.5 text-xs space-y-1">
              <p className="font-bold text-[#111318]">
                Asignación docente vinculada: {linkedTeacher.name}
              </p>
              <p className="text-[#4B5563]">
                Cursos asignados:{" "}
                <span className="font-semibold text-[#111318]">
                  {linkedTeacher.courseIds.length > 0
                    ? linkedTeacher.courseIds.join(", ")
                    : "Según horario vigente"}
                </span>
                {homeroomCourse && (
                  <>
                    {" · "}Jefatura:{" "}
                    <span className="font-semibold text-[#111318]">
                      {homeroomCourse.name}
                    </span>
                  </>
                )}
              </p>
            </div>
          )}

          {user ? (
            <form
              onSubmit={handleSaveProfile}
              className="space-y-4 pt-2 border-t border-black/6"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="profile-name"
                    className="block text-xs font-semibold text-[#374151] mb-1.5"
                  >
                    Nombre completo
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="profile-role"
                    className="block text-xs font-semibold text-[#374151] mb-1.5"
                  >
                    Rol en el establecimiento
                  </label>
                  {user.role === "admin" ? (
                    <select
                      id="profile-role"
                      value={role}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                      className="w-full min-h-[44px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                    >
                      {(Object.keys(USER_ROLE_LABELS) as UserRole[]).map((r) => (
                        <option key={r} value={r}>
                          {USER_ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div
                      id="profile-role"
                      className="w-full min-h-[44px] rounded-xl bg-[#F6F7F9] px-3.5 py-2.5 text-sm text-[#4B5563] flex items-center"
                    >
                      {USER_ROLE_LABELS[user.role]}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="profile-dept"
                    className="block text-xs font-semibold text-[#374151] mb-1.5"
                  >
                    Cargo / Departamento
                  </label>
                  <input
                    id="profile-dept"
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Ej: Depto. Lenguaje"
                    className="w-full min-h-[44px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="profile-phone"
                    className="block text-xs font-semibold text-[#374151] mb-1.5"
                  >
                    Teléfono de contacto
                  </label>
                  <input
                    id="profile-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+56 9 0000 0000"
                    className="w-full min-h-[44px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#111318] text-white text-xs sm:text-sm font-semibold hover:bg-[#262932] disabled:opacity-50"
                >
                  {savingProfile ? "Guardando en Turso…" : "Guardar perfil"}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5 pt-2 border-t border-black/6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-[#F6F7F9] p-4">
                <div>
                  <p className="text-sm font-bold text-[#111318]">
                    Acceso con Google Workspace / Gmail
                  </p>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    {authConfig?.googleConfigured
                      ? "Autenticación OAuth 2.0 lista para abrir ventana segura de Google."
                      : "Agrega GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en Secrets para habilitar Google OAuth."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onGoogleLogin}
                  className="inline-flex items-center justify-center gap-2.5 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#111318] text-white text-xs sm:text-sm font-semibold hover:bg-[#262932] transition-colors whitespace-nowrap shrink-0"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="h-4 w-4"
                  >
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
                    />
                  </svg>
                  <span>Iniciar sesión con Google</span>
                </button>
              </div>

              {isDirective && authConfig && (
                <div className="rounded-2xl border border-black/8 p-4 space-y-2.5">
                  <p className="text-xs font-bold text-[#111318]">
                    URI de redirección autorizados para Google Cloud Console
                  </p>
                  <div className="space-y-2">
                    {[
                      {
                        key: "dev",
                        label: "Desarrollo",
                        url: authConfig.callbackUrls.dev,
                      },
                      {
                        key: "shared",
                        label: "Publicada",
                        url: authConfig.callbackUrls.shared,
                      },
                    ].map((item) => (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#F6F7F9] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#6B7280]">
                            {item.label}
                          </span>
                          <p className="font-mono text-[11px] text-[#111318] truncate">
                            {item.url}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopy(item.key, item.url)}
                          aria-label={`Copiar URI de ${item.label}`}
                          className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#4B5563] hover:bg-white shrink-0"
                        >
                          {copiedKey === item.key ? (
                            <Check className="h-3.5 w-3.5 text-[#14532D]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!authConfig?.googleConfigured && (
                <form
                  onSubmit={handleLocalSubmit}
                  className="rounded-2xl border border-black/8 p-4 space-y-3.5"
                >
                  <div>
                    <p className="text-xs font-bold text-[#111318]">
                      Crear nueva cuenta institucional en Turso
                    </p>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Las cuentas nuevas se registran como docente hasta que Dirección o
                      UTP asigne otro rol.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="local-name"
                        className="block text-xs font-semibold text-[#374151] mb-1"
                      >
                        Nombre completo *
                      </label>
                      <input
                        id="local-name"
                        type="text"
                        required
                        value={localName}
                        onChange={(e) => setLocalName(e.target.value)}
                        placeholder="Ej: Prof. Marcelo Curiqueo"
                        className="w-full min-h-[40px] rounded-xl bg-[#F6F7F9] px-3 py-1.5 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="local-email"
                        className="block text-xs font-semibold text-[#374151] mb-1"
                      >
                        Correo institucional *
                      </label>
                      <input
                        id="local-email"
                        type="email"
                        required
                        value={localEmail}
                        onChange={(e) => setLocalEmail(e.target.value)}
                        placeholder="m.curiqueo@liceoguacolda.cl"
                        className="w-full min-h-[40px] rounded-xl bg-[#F6F7F9] px-3 py-1.5 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="local-dept"
                      className="block text-xs font-semibold text-[#374151] mb-1"
                    >
                      Cargo / Unidad
                    </label>
                    <input
                      id="local-dept"
                      type="text"
                      value={localDepartment}
                      onChange={(e) => setLocalDepartment(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl bg-[#F6F7F9] px-3 py-1.5 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                    />
                  </div>

                  {localError && (
                    <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                      {localError}
                    </p>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={activatingLocal}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#111318] text-white text-xs font-semibold hover:bg-[#262932] disabled:opacity-50"
                    >
                      {activatingLocal ? "Activando perfil…" : "Activar perfil en Turso"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Right: Turso DB (Directive admin controls only) & Tablet PWA */}
      <section className="lg:col-span-5 space-y-5">
        {isDirective && (
          <div className="rounded-[28px] bg-[#F6F7F9] p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-2xl bg-[#111318] text-white flex items-center justify-center shrink-0">
                  <Database className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-[#111318]">
                    Base de Datos Turso
                  </h2>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    {dbStatus?.mode === "turso"
                      ? "Conectada a Turso Cloud (libSQL)"
                      : "Motor libSQL local activo · Lista para Turso Cloud"}
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-[#4B5563]">
                {dbStatus?.mode === "turso" ? "Turso Cloud" : "libSQL Local"}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-2xl bg-white p-3 text-center">
                <p className="font-display text-lg font-bold text-[#111318] tabular-nums">
                  {dbStatus?.counts.students ?? 0}
                </p>
                <p className="text-[11px] text-[#6B7280] mt-0.5">Alumnos</p>
              </div>
              <div className="rounded-2xl bg-white p-3 text-center">
                <p className="font-display text-lg font-bold text-[#111318] tabular-nums">
                  {dbStatus?.counts.grades ?? 0}
                </p>
                <p className="text-[11px] text-[#6B7280] mt-0.5">Notas</p>
              </div>
              <div className="rounded-2xl bg-white p-3 text-center">
                <p className="font-display text-lg font-bold text-[#111318] tabular-nums">
                  {dbStatus?.counts.attendance ?? 0}
                </p>
                <p className="text-[11px] text-[#6B7280] mt-0.5">Asistencia</p>
              </div>
              <div className="rounded-2xl bg-white p-3 text-center">
                <p className="font-display text-lg font-bold text-[#111318] tabular-nums">
                  {dbStatus?.counts.users ?? 0}
                </p>
                <p className="text-[11px] text-[#6B7280] mt-0.5">Perfiles</p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={syncing}
                onClick={async () => {
                  setSyncing(true);
                  try {
                    await onSyncTimetableToTurso();
                  } finally {
                    setSyncing(false);
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#111318] text-white text-xs font-semibold hover:bg-[#262932] disabled:opacity-50"
              >
                <CloudUpload className="h-4 w-4" aria-hidden="true" />
                <span>
                  {syncing
                    ? "Sincronizando…"
                    : "Respaldar horarios actuales en Turso"}
                </span>
              </button>

              <button
                type="button"
                disabled={syncing}
                onClick={async () => {
                  setSyncing(true);
                  try {
                    await onReloadFromTurso();
                  } finally {
                    setSyncing(false);
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-white border border-black/8 text-[#111318] text-xs font-semibold hover:bg-[#FAFAFB] disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Actualizar datos desde Turso</span>
              </button>
            </div>

            <div className="rounded-2xl bg-white p-4 text-xs text-[#6B7280] space-y-1.5">
              <p className="font-semibold text-[#111318]">
                Variables de entorno para producción
              </p>
              <p className="font-mono text-[11px] text-[#374151]">
                TURSO_DATABASE_URL · TURSO_AUTH_TOKEN
              </p>
              <p className="font-mono text-[11px] text-[#374151]">
                GOOGLE_CLIENT_ID · GOOGLE_CLIENT_SECRET
              </p>
              {dbStatus?.lastSchoolSyncAt && (
                <p className="text-[11px] text-[#6B7280] pt-1">
                  Último respaldo de horarios:{" "}
                  {new Date(dbStatus.lastSchoolSyncAt).toLocaleString("es-CL")}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="rounded-[24px] bg-white border border-black/8 p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#111318]">
            Aplicación en Tablet Android
          </h3>
          <p className="text-xs text-[#6B7280]">
            Instala esta plataforma en tu tablet para abrirla a pantalla completa
            con guardado local sin conexión.
          </p>
          <PWAInstallButton />
        </div>
      </section>
    </div>
  );
}
