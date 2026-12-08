import { useEffect, useMemo, useState } from "react";
import {
  CalendarCheck2,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  DAYS_OF_WEEK,
  DayOfWeek,
  SPECIALTY_LABELS,
  SchoolData,
  Teacher,
  TeacherRole,
  subjectMatchesPlan,
} from "../types/schedule";
import {
  blockHasCustomDaySchedule,
  getBlockScheduleForDay,
  getClassBlocks,
  getClassBlocksForDay,
  getTeacherAssignedBlocks,
  isBlockEnabledOnDay,
} from "../utils/schedulerRules";
import { exportTeacherSchedulePDF } from "../utils/exporters";

interface TeachersViewProps {
  data: SchoolData;
  onSaveTeacher: (teacher: Teacher) => void;
  onDeleteTeacher: (teacherId: string) => void;
}

export function TeachersView({
  data,
  onSaveTeacher,
  onDeleteTeacher,
}: TeachersViewProps) {
  const [roleFilter, setRoleFilter] = useState<"all" | TeacherRole>("all");
  const [search, setSearch] = useState("");
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const classBlocks = useMemo(() => getClassBlocks(data.blocks), [data.blocks]);

  const filteredTeachers = useMemo(() => {
    return data.teachers.filter((t) => {
      if (roleFilter !== "all" && t.role !== roleFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const subjNames = t.subjectIds
          .map((id) => data.subjects.find((s) => s.id === id)?.name ?? "")
          .join(" ")
          .toLowerCase();
        const courseNames = (t.courseIds ?? [])
          .map((cid) => data.courses.find((c) => c.id === cid)?.name ?? "")
          .join(" ")
          .toLowerCase();
        return (
          t.name.toLowerCase().includes(q) ||
          t.email.toLowerCase().includes(q) ||
          subjNames.includes(q) ||
          courseNames.includes(q)
        );
      }
      return true;
    });
  }, [data.teachers, data.subjects, data.courses, roleFilter, search]);

  const asignaturaCount = data.teachers.filter(
    (t) => t.role === "asignatura"
  ).length;
  const diferencialCount = data.teachers.filter(
    (t) => t.role === "diferencial"
  ).length;

  const openNewTeacher = (role: TeacherRole = "asignatura") => {
    const idsForDay = (day: DayOfWeek) =>
      getClassBlocksForDay(data.blocks, day).map((b) => b.id);
    setIsCreating(true);
    setEditingTeacher({
      id: `t-${Date.now()}`,
      name: "",
      email: "",
      role,
      subjectIds: [],
      courseIds: [],
      homeroomCourseId: null,
      maxWeeklyBlocks: 16,
      availability: {
        lunes: idsForDay("lunes"),
        martes: idsForDay("martes"),
        miercoles: idsForDay("miercoles"),
        jueves: idsForDay("jueves"),
        viernes: idsForDay("viernes"),
      },
      notes: "",
    });
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label="Filtrar docentes por tipo"
            className="inline-flex items-center p-1 bg-slate-100 rounded-md"
          >
            <button
              type="button"
              role="tab"
              aria-selected={roleFilter === "all"}
              onClick={() => setRoleFilter("all")}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                roleFilter === "all"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Todos ({data.teachers.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={roleFilter === "asignatura"}
              onClick={() => setRoleFilter("asignatura")}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                roleFilter === "asignatura"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Asignatura ({asignaturaCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={roleFilter === "diferencial"}
              onClick={() => setRoleFilter("diferencial")}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                roleFilter === "diferencial"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Ed. Diferencial PIE ({diferencialCount})
            </button>
          </div>

          <div className="relative">
            <Search
              className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <label htmlFor="search-teachers" className="sr-only">
              Buscar profesor o asignatura
            </label>
            <input
              id="search-teachers"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar docente, curso o asignatura..."
              className="pl-8 pr-3 py-1.5 w-64 max-w-full rounded-md border border-slate-300 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            openNewTeacher(roleFilter === "diferencial" ? "diferencial" : "asignatura")
          }
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-[#111318] rounded-xl hover:bg-[#262932] transition-colors whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Nuevo profesor</span>
        </button>
      </div>

      {/* Teachers Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">Docente</th>
                <th className="px-4 py-3">Tipo y Jefatura</th>
                <th className="px-4 py-3">Cursos asignados</th>
                <th className="px-4 py-3">Asignaturas impartidas / acompañadas</th>
                <th className="px-4 py-3">Disponibilidad semanal</th>
                <th className="px-4 py-3 text-right">Carga actual</th>
                <th className="px-5 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredTeachers.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-10 text-center text-slate-500"
                  >
                    No se encontraron profesores con el filtro aplicado.
                  </td>
                </tr>
              ) : (
                filteredTeachers.map((teacher) => {
                  const assigned = getTeacherAssignedBlocks(
                    data.entries,
                    teacher.id
                  ).length;
                  const maxAvail = DAYS_OF_WEEK.reduce(
                    (sum, d) =>
                      sum + getClassBlocksForDay(data.blocks, d.id).length,
                    0
                  );
                  const availCount = DAYS_OF_WEEK.reduce((sum, d) => {
                    const enabledIds = new Set(
                      getClassBlocksForDay(data.blocks, d.id).map((b) => b.id)
                    );
                    const count = (teacher.availability[d.id] ?? []).filter(
                      (id) => enabledIds.has(id)
                    ).length;
                    return sum + count;
                  }, 0);
                  const activeDays = DAYS_OF_WEEK.filter(
                    (d) => (teacher.availability[d.id]?.length ?? 0) > 0
                  )
                    .map((d) => d.short)
                    .join(" · ");
                  const homeroomCourse = teacher.homeroomCourseId
                    ? data.courses.find(
                        (c) => c.id === teacher.homeroomCourseId
                      )
                    : undefined;
                  const subjectNames = teacher.subjectIds
                    .map(
                      (sid) =>
                        data.subjects.find((s) => s.id === sid)?.name ?? sid
                    )
                    .join(", ");
                  const assignedCourseNames = (teacher.courseIds ?? [])
                    .map(
                      (cid) =>
                        data.courses.find((c) => c.id === cid)?.name ?? cid
                    )
                    .join(" · ");

                  return (
                    <tr key={teacher.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 align-top">
                        <p className="font-semibold text-slate-900">
                          {teacher.name}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {teacher.email}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p
                          className={`font-medium ${
                            teacher.role === "diferencial"
                              ? "text-amber-800"
                              : "text-slate-800"
                          }`}
                        >
                          {teacher.role === "diferencial"
                            ? "Educación Diferencial (PIE)"
                            : "Profesor de Asignatura"}
                        </p>
                        {homeroomCourse && (
                          <p className="text-[11px] text-[#0E4D64] font-medium mt-0.5">
                            Profesor Jefe · {homeroomCourse.name}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top max-w-[200px]">
                        <p className="text-slate-700 leading-relaxed">
                          {assignedCourseNames || "Todos los cursos"}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top max-w-[240px]">
                        <p className="text-slate-700 leading-relaxed">
                          {subjectNames || "Sin asignaturas vinculadas"}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-mono tabular-nums text-slate-800">
                          {availCount} / {maxAvail} bloques
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {activeDays || "Sin asistencia registrada"}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top text-right font-mono tabular-nums">
                        <span
                          className={
                            assigned > teacher.maxWeeklyBlocks
                              ? "text-red-700 font-bold"
                              : "text-slate-800"
                          }
                        >
                          {assigned} / {teacher.maxWeeklyBlocks}
                        </span>
                        <p className="text-[11px] text-slate-400 font-sans">
                          bloques
                        </p>
                      </td>
                      <td className="px-5 py-3.5 align-top text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              exportTeacherSchedulePDF(data, teacher.id)
                            }
                            aria-label={`Descargar horario de ${teacher.name} en PDF`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>PDF</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsCreating(false);
                              setEditingTeacher({
                                ...teacher,
                                subjectIds: [...teacher.subjectIds],
                                courseIds: [...(teacher.courseIds ?? [])],
                                availability: {
                                  lunes: [...(teacher.availability.lunes ?? [])],
                                  martes: [...(teacher.availability.martes ?? [])],
                                  miercoles: [
                                    ...(teacher.availability.miercoles ?? []),
                                  ],
                                  jueves: [...(teacher.availability.jueves ?? [])],
                                  viernes: [
                                    ...(teacher.availability.viernes ?? []),
                                  ],
                                },
                              });
                            }}
                            aria-label={`Editar perfil, cursos y disponibilidad de ${teacher.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Editar</span>
                          </button>
                          {confirmDeleteId === teacher.id ? (
                            <span className="inline-flex items-center gap-1.5 pl-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteTeacher(teacher.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 rounded bg-[#B91C1C] text-white text-[11px] font-semibold hover:bg-[#991B1B]"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-[11px] text-slate-500 hover:text-slate-900"
                              >
                                Cancelar
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(teacher.id)}
                              aria-label={`Eliminar a ${teacher.name}`}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Teacher Editor & Availability Modal */}
      {editingTeacher && (
        <TeacherEditorModal
          data={data}
          teacher={editingTeacher}
          isCreating={isCreating}
          onSave={(saved) => {
            onSaveTeacher(saved);
            setEditingTeacher(null);
            setIsCreating(false);
          }}
          onClose={() => {
            setEditingTeacher(null);
            setIsCreating(false);
          }}
        />
      )}
    </div>
  );
}

interface TeacherEditorModalProps {
  data: SchoolData;
  teacher: Teacher;
  isCreating: boolean;
  onSave: (teacher: Teacher) => void;
  onClose: () => void;
}

function TeacherEditorModal({
  data,
  teacher,
  isCreating,
  onSave,
  onClose,
}: TeacherEditorModalProps) {
  const [form, setForm] = useState<Teacher>(teacher);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const classBlocks = useMemo(() => getClassBlocks(data.blocks), [data.blocks]);
  const morningIds = useMemo(
    () => classBlocks.slice(0, Math.min(3, classBlocks.length)).map((b) => b.id),
    [classBlocks]
  );

  const toggleSubject = (subjectId: string) => {
    setForm((prev) => ({
      ...prev,
      subjectIds: prev.subjectIds.includes(subjectId)
        ? prev.subjectIds.filter((id) => id !== subjectId)
        : [...prev.subjectIds, subjectId],
    }));
  };

  const toggleCourse = (courseId: string) => {
    setForm((prev) => ({
      ...prev,
      courseIds: prev.courseIds.includes(courseId)
        ? prev.courseIds.filter((id) => id !== courseId)
        : [...prev.courseIds, courseId],
    }));
  };

  const setCoursePreset = (mode: "all" | "general" | "tp" | "none") => {
    if (mode === "all") {
      setForm((prev) => ({ ...prev, courseIds: data.courses.map((c) => c.id) }));
    } else if (mode === "general") {
      setForm((prev) => ({
        ...prev,
        courseIds: data.courses.filter((c) => c.grade <= 2).map((c) => c.id),
      }));
    } else if (mode === "tp") {
      setForm((prev) => ({
        ...prev,
        courseIds: data.courses.filter((c) => c.grade >= 3).map((c) => c.id),
      }));
    } else {
      setForm((prev) => ({ ...prev, courseIds: [] }));
    }
  };

  const toggleBlock = (day: DayOfWeek, blockId: string) => {
    setForm((prev) => {
      const current = prev.availability[day] ?? [];
      const next = current.includes(blockId)
        ? current.filter((id) => id !== blockId)
        : [...current, blockId];
      return {
        ...prev,
        availability: {
          ...prev.availability,
          [day]: next,
        },
      };
    });
  };

  const setDayAvailability = (
    day: DayOfWeek,
    mode: "all" | "morning" | "none"
  ) => {
    const enabledOnDay = classBlocks
      .filter((b) => isBlockEnabledOnDay(b, day))
      .map((b) => b.id);
    const enabledSet = new Set(enabledOnDay);
    const next =
      mode === "all"
        ? enabledOnDay
        : mode === "morning"
          ? morningIds.filter((id) => enabledSet.has(id))
          : [];
    setForm((prev) => ({
      ...prev,
      availability: {
        ...prev.availability,
        [day]: next,
      },
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError("Debe ingresar el nombre del profesor.");
      return;
    }
    setError("");
    onSave({
      ...form,
      name: form.name.trim(),
      email: form.email.trim() || "docente@liceoguacolda.cl",
      homeroomCourseId:
        form.role === "diferencial" ? null : form.homeroomCourseId,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="teacher-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-lg bg-white border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2
              id="teacher-modal-title"
              className="text-base font-bold text-slate-900"
            >
              {isCreating ? "Registrar nuevo profesor" : `Editar docente — ${teacher.name}`}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Defina rol docente, asignaturas vinculadas, jefatura y bloques de asistencia semanal
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar editor de profesor"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <p
              role="alert"
              className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2"
            >
              {error}
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="teacher-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Nombre completo
              </label>
              <input
                id="teacher-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ej. Prof. Carla Melinao"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
              />
            </div>

            <div>
              <label
                htmlFor="teacher-email"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Correo institucional
              </label>
              <input
                id="teacher-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="nombre@liceoguacolda.cl"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
              />
            </div>

            <div>
              <label
                htmlFor="teacher-role"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Tipo de profesor
              </label>
              <select
                id="teacher-role"
                value={form.role}
                onChange={(e) => {
                  const nextRole = e.target.value as TeacherRole;
                  setForm({
                    ...form,
                    role: nextRole,
                    homeroomCourseId:
                      nextRole === "diferencial" ? null : form.homeroomCourseId,
                  });
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
              >
                <option value="asignatura">
                  Profesor de Asignatura (horario tradicional)
                </option>
                <option value="diferencial">
                  Profesor de Educación Diferencial (acompañamiento PIE)
                </option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="teacher-max"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Máx. bloques/sem
                </label>
                <input
                  id="teacher-max"
                  type="number"
                  min={1}
                  max={35}
                  value={form.maxWeeklyBlocks}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      maxWeeklyBlocks: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-[#0E4D64] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="teacher-homeroom"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Profesor Jefe de
                </label>
                <select
                  id="teacher-homeroom"
                  disabled={form.role === "diferencial"}
                  value={form.homeroomCourseId ?? ""}
                  onChange={(e) => {
                    const nextHr = e.target.value || null;
                    setForm((prev) => ({
                      ...prev,
                      homeroomCourseId: nextHr,
                      courseIds:
                        nextHr &&
                        prev.courseIds.length > 0 &&
                        !prev.courseIds.includes(nextHr)
                          ? [...prev.courseIds, nextHr]
                          : prev.courseIds,
                    }));
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 focus:border-[#0E4D64] focus:outline-none"
                >
                  <option value="">Sin jefatura</option>
                  {data.courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Assigned Courses */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <p className="text-xs font-semibold text-slate-700">
                {form.role === "diferencial"
                  ? "Cursos donde realiza acompañamiento (PIE)"
                  : "Cursos a los que imparte clases"}
              </p>
              <div className="inline-flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setCoursePreset("all")}
                  className="text-[#0E4D64] hover:underline"
                >
                  Todos
                </button>
                <span className="text-slate-300">/</span>
                <button
                  type="button"
                  onClick={() => setCoursePreset("general")}
                  className="text-slate-600 hover:underline"
                >
                  1º y 2º
                </button>
                <span className="text-slate-300">/</span>
                <button
                  type="button"
                  onClick={() => setCoursePreset("tp")}
                  className="text-slate-600 hover:underline"
                >
                  3º y 4º TP
                </button>
                <span className="text-slate-300">/</span>
                <button
                  type="button"
                  onClick={() => setCoursePreset("none")}
                  className="text-slate-500 hover:text-red-700 hover:underline"
                >
                  Limpiar
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 border border-slate-200 rounded-md p-3 bg-slate-50/50">
              {data.courses.map((course) => {
                const checked = form.courseIds.includes(course.id);
                const isHomeroom = form.homeroomCourseId === course.id;
                return (
                  <label
                    key={course.id}
                    className="flex items-center gap-2 text-xs text-slate-700 py-1 px-1.5 rounded hover:bg-white cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCourse(course.id)}
                      className="rounded border-slate-300 text-[#0E4D64] focus:ring-[#0E4D64]"
                    />
                    <span className="font-semibold text-slate-900 whitespace-nowrap">
                      {course.name}
                    </span>
                    <span className="text-[11px] text-slate-500 truncate">
                      {SPECIALTY_LABELS[course.specialty]}
                    </span>
                    {isHomeroom && (
                      <span className="text-[10px] font-semibold text-[#0E4D64] ml-auto shrink-0">
                        Jefatura
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              {form.courseIds.length > 0
                ? `${form.courseIds.length} curso${form.courseIds.length === 1 ? "" : "s"} asignado${form.courseIds.length === 1 ? "" : "s"} — el horario validará que no se asigne a otros cursos.`
                : "Sin selección específica: el docente queda habilitado para cualquier curso."}
            </p>
          </div>

          {/* Assigned Subjects */}
          <div>
            <p className="text-xs font-semibold text-slate-700 mb-2">
              {form.role === "diferencial"
                ? "Asignaturas en las que realiza acompañamiento (co-docencia PIE)"
                : "Asignaturas o módulos TP que imparte"}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 border border-slate-200 rounded-md p-3 bg-slate-50/50 max-h-40 overflow-y-auto">
              {data.subjects
                .filter((s) =>
                  form.role === "diferencial"
                    ? !subjectMatchesPlan(s, "jefatura")
                    : true
                )
                .map((subj) => {
                  const checked = form.subjectIds.includes(subj.id);
                  return (
                    <label
                      key={subj.id}
                      className="flex items-center gap-2 text-xs text-slate-700 py-1 px-1.5 rounded hover:bg-white cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSubject(subj.id)}
                        className="rounded border-slate-300 text-[#0E4D64] focus:ring-[#0E4D64]"
                      />
                      <span className="font-mono text-[10px] text-slate-500">
                        {subj.code}
                      </span>
                      <span className="truncate">{subj.name}</span>
                    </label>
                  );
                })}
            </div>
          </div>

          {/* Interactive Availability Matrix */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <CalendarCheck2
                  className="h-4 w-4 text-[#0E4D64]"
                  aria-hidden="true"
                />
                <p className="text-xs font-semibold text-slate-800">
                  Disponibilidad horaria semanal (cuándo asiste al establecimiento)
                </p>
              </div>
              <span className="text-[11px] text-slate-500">
                Haz clic en cada bloque para activar o bloquear
              </span>
            </div>

            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="px-3 py-2 text-left font-semibold text-slate-600">
                      Día
                    </th>
                    {classBlocks.map((b) => {
                      const custom = blockHasCustomDaySchedule(b);
                      const mon = getBlockScheduleForDay(b, "lunes");
                      return (
                        <th
                          key={b.id}
                          className="px-2 py-2 text-center font-semibold text-slate-600"
                        >
                          <div>{b.label}</div>
                          <div className="font-mono text-[10px] font-normal text-slate-400 tabular-nums">
                            {custom ? "Según día" : mon.startTime}
                          </div>
                        </th>
                      );
                    })}
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">
                      Atajo
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {DAYS_OF_WEEK.map((day) => {
                    const dayList = form.availability[day.id] ?? [];
                    return (
                      <tr key={day.id}>
                        <td className="px-3 py-2 font-medium text-slate-800">
                          {day.label}
                        </td>
                        {classBlocks.map((block) => {
                          const enabledOnDay = isBlockEnabledOnDay(
                            block,
                            day.id
                          );
                          if (!enabledOnDay) {
                            return (
                              <td
                                key={block.id}
                                className="px-1.5 py-1.5 text-center"
                              >
                                <div className="w-full min-h-[40px] py-2 px-1.5 rounded text-[10px] font-medium bg-slate-50 border border-dashed border-slate-200 text-slate-400 flex items-center justify-center">
                                  Sin jornada
                                </div>
                              </td>
                            );
                          }
                          const active = dayList.includes(block.id);
                          return (
                            <td
                              key={block.id}
                              className="px-1.5 py-1.5 text-center"
                            >
                              <button
                                type="button"
                                onClick={() => toggleBlock(day.id, block.id)}
                                aria-pressed={active}
                                aria-label={`${day.label} ${block.label}: ${
                                  active ? "disponible" : "no disponible"
                                }`}
                                className={`w-full min-h-[40px] py-2 px-2.5 rounded text-xs font-medium border transition-colors ${
                                  active
                                    ? "bg-[#EDF5F7] border-[#0E4D64]/40 text-[#0E4D64]"
                                    : "bg-slate-100 border-slate-200 text-slate-400 hover:bg-slate-200/70"
                                }`}
                              >
                                {active ? "Asiste" : "No"}
                              </button>
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => setDayAvailability(day.id, "all")}
                              className="text-[#0E4D64] hover:underline"
                            >
                              Todo
                            </button>
                            <span className="text-slate-300">/</span>
                            <button
                              type="button"
                              onClick={() =>
                                setDayAvailability(day.id, "morning")
                              }
                              className="text-slate-600 hover:underline"
                            >
                              Mañana
                            </button>
                            <span className="text-slate-300">/</span>
                            <button
                              type="button"
                              onClick={() => setDayAvailability(day.id, "none")}
                              className="text-slate-500 hover:text-red-700 hover:underline"
                            >
                              Ninguno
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

          <div>
            <label
              htmlFor="teacher-notes"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Observaciones de jornada o contrato
            </label>
            <input
              id="teacher-notes"
              type="text"
              value={form.notes ?? ""}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Ej. Comparte horas en otro establecimiento los miércoles"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0E4D64] focus:outline-none"
            />
          </div>
          </div>

          <div className="flex items-center justify-end gap-2 px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#111318] rounded-xl hover:bg-[#262932]"
            >
              Guardar profesor
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
