import { FormEvent, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Plus, Trash2, UserPlus, X } from "lucide-react";
import { UserProfile, UserRole } from "../types/academic";
import { Course, Teacher } from "../types/schedule";
import { isDirectiveRole, USER_ROLE_LABELS } from "../utils/rbac";

interface UsersRolesViewProps {
  currentUser: UserProfile | null;
  users: UserProfile[];
  teachers: Teacher[];
  courses: Course[];
  onGoogleLogin: () => void;
  onCreateUser: (input: {
    name: string;
    email: string;
    role: UserRole;
    department?: string;
    linkedTeacherId?: string | null;
  }) => Promise<void>;
  onUpdateUser: (
    userId: string,
    patch: {
      role?: UserRole;
      department?: string;
      linkedTeacherId?: string | null;
    }
  ) => Promise<void>;
  onDeleteUser: (userId: string) => Promise<void>;
}

const ROLE_OPTIONS: UserRole[] = ["admin", "utp", "docente", "pie"];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "US";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function UsersRolesView({
  currentUser,
  users,
  teachers,
  courses,
  onGoogleLogin,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
}: UsersRolesViewProps) {
  const [drafts, setDrafts] = useState<
    Record<string, { role: UserRole; linkedTeacherId: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("docente");
  const [newDepartment, setNewDepartment] = useState("");
  const [newTeacherId, setNewTeacherId] = useState("");
  const [creating, setCreating] = useState(false);

  const courseNameMap = useMemo(
    () => new Map(courses.map((c) => [c.id, c.name])),
    [courses]
  );
  const teacherMap = useMemo(
    () => new Map(teachers.map((t) => [t.id, t])),
    [teachers]
  );

  const stats = useMemo(() => {
    const directive = users.filter((u) => isDirectiveRole(u.role)).length;
    const teaching = users.length - directive;
    const linked = users.filter((u) => Boolean(u.linkedTeacherId)).length;
    return { total: users.length, directive, teaching, linked };
  }, [users]);

  const adminCount = useMemo(
    () => users.filter((u) => u.role === "admin").length,
    [users]
  );

  const getDraft = (u: UserProfile) =>
    drafts[u.id] ?? {
      role: u.role,
      linkedTeacherId: u.linkedTeacherId ?? "",
    };

  const hasChanges = (u: UserProfile) => {
    const d = drafts[u.id];
    if (!d) return false;
    return d.role !== u.role || d.linkedTeacherId !== (u.linkedTeacherId ?? "");
  };

  const handleSaveRow = async (u: UserProfile) => {
    const d = getDraft(u);
    setErrorMsg(null);
    setSavingId(u.id);
    try {
      await onUpdateUser(u.id, {
        role: d.role,
        linkedTeacherId: d.linkedTeacherId ? d.linkedTeacherId : null,
      });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[u.id];
        return next;
      });
      setSavedId(u.id);
      window.setTimeout(() => {
        setSavedId((prev) => (prev === u.id ? null : prev));
      }, 1800);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "No se pudo actualizar el usuario."
      );
    } finally {
      setSavingId(null);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim().includes("@")) {
      setErrorMsg("Ingresa un nombre completo y correo válido.");
      return;
    }
    setErrorMsg(null);
    setCreating(true);
    try {
      await onCreateUser({
        name: newName.trim(),
        email: newEmail.trim(),
        role: newRole,
        department: newDepartment.trim() || undefined,
        linkedTeacherId: newTeacherId || null,
      });
      setModalOpen(false);
      setNewName("");
      setNewEmail("");
      setNewRole("docente");
      setNewDepartment("");
      setNewTeacherId("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "No se pudo registrar el usuario."
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {!currentUser && (
        <div className="rounded-[26px] bg-[#F6F7F9] border border-black/8 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <h2 className="font-display text-sm font-bold text-[#111318]">
              Inicia sesión como Directora o Jefa de UTP
            </h2>
            <p className="text-xs text-[#6B7280] leading-relaxed">
              Por seguridad, el directorio de cuentas institucionales y la
              asignación de roles en Turso requieren sesión autenticada de
              Directiva.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoogleLogin}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#111318] text-white text-xs font-semibold hover:bg-[#262932] transition-colors shrink-0"
          >
            Iniciar sesión con Google
          </button>
        </div>
      )}

      {/* Top KPI summary + Primary Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1 min-w-[260px]">
          <div className="rounded-2xl bg-[#F6F7F9] px-4 py-3.5">
            <p className="text-[11px] font-medium text-[#6B7280]">
              Cuentas registradas
            </p>
            <p className="font-display text-2xl font-bold text-[#111318] tabular-nums mt-0.5">
              {stats.total}
            </p>
          </div>
          <div className="rounded-2xl bg-[#F6F7F9] px-4 py-3.5">
            <p className="text-[11px] font-medium text-[#6B7280]">
              Directiva (Dirección / UTP)
            </p>
            <p className="font-display text-2xl font-bold text-[#111318] tabular-nums mt-0.5">
              {stats.directive}
            </p>
          </div>
          <div className="rounded-2xl bg-[#F6F7F9] px-4 py-3.5">
            <p className="text-[11px] font-medium text-[#6B7280]">
              Docentes y PIE
            </p>
            <p className="font-display text-2xl font-bold text-[#111318] tabular-nums mt-0.5">
              {stats.teaching}
            </p>
          </div>
          <div className="rounded-2xl bg-[#F6F7F9] px-4 py-3.5">
            <p className="text-[11px] font-medium text-[#6B7280]">
              Vinculados a cursos
            </p>
            <p className="font-display text-2xl font-bold text-[#111318] tabular-nums mt-0.5">
              {stats.linked}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#111318] text-white text-xs sm:text-sm font-semibold hover:bg-[#262932] transition-colors shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Registrar usuario</span>
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FDF2F2] border border-[#FECACA] px-4 py-3 text-xs font-medium text-[#B91C1C]"
        >
          {errorMsg}
        </div>
      )}

      {/* Users & Roles Assignment Table */}
      <div className="rounded-[24px] bg-white border border-black/8 overflow-hidden">
        <div className="overflow-x-auto touch-scroll-x">
          <table className="w-full min-w-[820px] border-collapse">
            <thead>
              <tr className="bg-[#F6F7F9] text-left text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                <th className="py-3.5 px-5">Usuario institucional</th>
                <th className="py-3.5 px-4">Rol de acceso</th>
                <th className="py-3.5 px-4">Perfil docente vinculado</th>
                <th className="py-3.5 px-5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/6 text-sm">
              {users.map((u) => {
                const draft = getDraft(u);
                const dirty = hasChanges(u);
                const linkedTeacher = draft.linkedTeacherId
                  ? teacherMap.get(draft.linkedTeacherId)
                  : undefined;
                const isSelf = currentUser?.id === u.id;
                const isProtectedLastAdmin = u.role === "admin" && adminCount <= 1;

                return (
                  <tr key={u.id} className="hover:bg-[#FAFAFB] transition-colors">
                    <td className="py-3.5 px-5 align-top">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-[#111318] text-white flex items-center justify-center font-display text-xs font-bold shrink-0">
                          {initials(u.name)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-[#111318] truncate">
                            {u.name}
                            {isSelf && (
                              <span className="ml-2 text-[11px] font-medium text-[#6B7280]">
                                (Tú)
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-[#6B7280] truncate">
                            {u.email}
                          </p>
                          {u.department && (
                            <p className="text-[11px] text-[#9CA3AF] truncate mt-0.5">
                              {u.department}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <select
                        aria-label={`Rol de ${u.name}`}
                        value={draft.role}
                        onChange={(e) => {
                          const role = e.target.value as UserRole;
                          setDrafts((prev) => ({
                            ...prev,
                            [u.id]: { ...draft, role },
                          }));
                        }}
                        className="w-full min-h-[40px] rounded-xl bg-[#F6F7F9] px-3 py-1.5 text-xs font-semibold text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                      >
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r} value={r}>
                            {USER_ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-[#6B7280] mt-1">
                        {isDirectiveRole(draft.role)
                          ? "Acceso total: horarios, analítica, alumnos y roles"
                          : "Acceso acotado: notas, asistencia y horario personal"}
                      </p>
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <select
                        aria-label={`Docente vinculado para ${u.name}`}
                        value={draft.linkedTeacherId}
                        onChange={(e) => {
                          const linkedTeacherId = e.target.value;
                          setDrafts((prev) => ({
                            ...prev,
                            [u.id]: { ...draft, linkedTeacherId },
                          }));
                        }}
                        className="w-full min-h-[40px] rounded-xl bg-[#F6F7F9] px-3 py-1.5 text-xs font-medium text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                      >
                        <option value="">Sin vinculación docente</option>
                        {teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                            {t.homeroomCourseId
                              ? ` · Jefe ${courseNameMap.get(t.homeroomCourseId) ?? t.homeroomCourseId}`
                              : ""}
                          </option>
                        ))}
                      </select>
                      {linkedTeacher ? (
                        <p className="text-[11px] text-[#6B7280] mt-1">
                          Cursos:{" "}
                          {linkedTeacher.courseIds.length > 0
                            ? linkedTeacher.courseIds.join(", ")
                            : "Todos"}
                          {linkedTeacher.homeroomCourseId
                            ? ` · Jefatura ${courseNameMap.get(linkedTeacher.homeroomCourseId) ?? linkedTeacher.homeroomCourseId}`
                            : ""}
                        </p>
                      ) : (
                        !isDirectiveRole(draft.role) && (
                          <p className="text-[11px] text-[#B45309] mt-1">
                            Vincula un docente para habilitar sus cursos y horario
                          </p>
                        )
                      )}
                    </td>

                    <td className="py-3.5 px-5 align-top text-right">
                      <div className="inline-flex items-center gap-2 justify-end">
                        <button
                          type="button"
                          disabled={!dirty || savingId === u.id}
                          onClick={() => void handleSaveRow(u)}
                          className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                            dirty
                              ? "bg-[#111318] text-white hover:bg-[#262932]"
                              : savedId === u.id
                                ? "bg-[#DCFCE7] text-[#14532D]"
                                : "bg-[#F3F4F6] text-[#9CA3AF] cursor-default"
                          }`}
                        >
                          {savedId === u.id ? (
                            <>
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Guardado</span>
                            </>
                          ) : savingId === u.id ? (
                            <span>Guardando…</span>
                          ) : (
                            <span>Guardar</span>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={isSelf || isProtectedLastAdmin}
                          aria-label={`Eliminar usuario ${u.name}`}
                          onClick={async () => {
                            setErrorMsg(null);
                            try {
                              await onDeleteUser(u.id);
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error
                                  ? err.message
                                  : "No se pudo eliminar el usuario."
                              );
                            }
                          }}
                          className="h-9 w-9 rounded-xl inline-flex items-center justify-center text-[#6B7280] hover:bg-[#FDF2F2] hover:text-[#B91C1C] disabled:opacity-30 disabled:pointer-events-none transition-colors"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create User Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setModalOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-user-title"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-[28px] bg-white p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="h-10 w-10 rounded-2xl bg-[#111318] text-white flex items-center justify-center">
                    <UserPlus className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2
                      id="create-user-title"
                      className="font-display text-lg font-bold text-[#111318]"
                    >
                      Registrar cuenta institucional
                    </h2>
                    <p className="text-xs text-[#6B7280]">
                      Preasigna el rol y cursos antes de su inicio de sesión con Google
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Cerrar ventana"
                  className="h-9 w-9 rounded-full flex items-center justify-center text-[#6B7280] hover:bg-[#F3F4F6]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={handleCreateSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="new-user-name"
                      className="block text-xs font-semibold text-[#374151] mb-1"
                    >
                      Nombre completo *
                    </label>
                    <input
                      id="new-user-name"
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Ej: Prof. Rodrigo Millapán"
                      className="w-full min-h-[42px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-user-email"
                      className="block text-xs font-semibold text-[#374151] mb-1"
                    >
                      Correo institucional *
                    </label>
                    <input
                      id="new-user-email"
                      type="email"
                      required
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="r.millapan@liceoguacolda.cl"
                      className="w-full min-h-[42px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="new-user-role"
                      className="block text-xs font-semibold text-[#374151] mb-1"
                    >
                      Rol en el liceo
                    </label>
                    <select
                      id="new-user-role"
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value as UserRole)}
                      className="w-full min-h-[42px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                    >
                      {ROLE_OPTIONS.map((r) => (
                        <option key={r} value={r}>
                          {USER_ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="new-user-dept"
                      className="block text-xs font-semibold text-[#374151] mb-1"
                    >
                      Cargo / Departamento
                    </label>
                    <input
                      id="new-user-dept"
                      type="text"
                      value={newDepartment}
                      onChange={(e) => setNewDepartment(e.target.value)}
                      placeholder="Ej: Depto. Matemática"
                      className="w-full min-h-[42px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="new-user-teacher"
                    className="block text-xs font-semibold text-[#374151] mb-1"
                  >
                    Vincular con docente del horario (para permisos de cursos y asignaturas)
                  </label>
                  <select
                    id="new-user-teacher"
                    value={newTeacherId}
                    onChange={(e) => setNewTeacherId(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                  >
                    <option value="">Sin vinculación docente</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.courseIds.join(", ") || "Todos los cursos"})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#F3F4F6] text-xs font-semibold text-[#374151] hover:bg-[#E5E7EB]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="min-h-[42px] px-5 py-2 rounded-xl bg-[#111318] text-white text-xs font-semibold hover:bg-[#262932] disabled:opacity-50"
                  >
                    {creating ? "Registrando…" : "Guardar usuario"}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
