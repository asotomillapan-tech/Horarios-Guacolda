import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Trash2, X } from "lucide-react";
import {
  Course,
  DAYS_OF_WEEK,
  DayOfWeek,
  SPECIALTY_WORKSHOP_LABELS,
  ScheduleEntry,
  SchoolData,
  TimeBlock,
  subjectMatchesPlan,
} from "../types/schedule";
import {
  getBlockScheduleForDay,
  getDefaultRoomForSubject,
  getExpectedJefaturaKindForGrade,
  getHomeroomTeacherForCourse,
  getSubjectWorkshopSpecialty,
  isJefaturaSubject,
  isTeacherAssignedToCourse,
  isTeacherAvailable,
  validateAssignment,
} from "../utils/schedulerRules";

interface SlotEditorModalProps {
  data: SchoolData;
  course: Course;
  day: DayOfWeek;
  block: TimeBlock;
  existingEntry?: ScheduleEntry;
  onSave: (entry: ScheduleEntry) => void;
  onDelete: (entryId: string) => void;
  onClose: () => void;
}

export function SlotEditorModal({
  data,
  course,
  day,
  block,
  existingEntry,
  onSave,
  onDelete,
  onClose,
}: SlotEditorModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const courseSubjects = useMemo(() => {
    const reqSubjectIds = new Set(
      data.requirements
        .filter((r) => r.courseId === course.id)
        .map((r) => r.subjectId)
    );
    const expectedJef = getExpectedJefaturaKindForGrade(course.grade);
    return data.subjects.filter((s) => {
      if (reqSubjectIds.has(s.id)) return true;
      if (subjectMatchesPlan(s, "plan_general")) return true;
      if (subjectMatchesPlan(s, course.specialty)) return true;
      if (subjectMatchesPlan(s, "jefatura") && s.jefaturaKind === expectedJef) {
        return true;
      }
      return false;
    });
  }, [data.requirements, data.subjects, course]);

  const initialSubjectId =
    existingEntry?.subjectId ?? courseSubjects[0]?.id ?? "";

  const [subjectId, setSubjectId] = useState<string>(initialSubjectId);

  const findDefaultTeacher = (subjId: string): string => {
    const req = data.requirements.find(
      (r) => r.courseId === course.id && r.subjectId === subjId
    );
    if (req?.preferredTeacherId) return req.preferredTeacherId;
    const subj = data.subjects.find((s) => s.id === subjId);
    if (isJefaturaSubject(subj)) {
      const homeroom = getHomeroomTeacherForCourse(data.teachers, course.id);
      if (homeroom) return homeroom.id;
    }
    const matchingBoth = data.teachers.find(
      (t) =>
        t.role === "asignatura" &&
        t.subjectIds.includes(subjId) &&
        isTeacherAssignedToCourse(t, course.id)
    );
    if (matchingBoth) return matchingBoth.id;
    const matchingCourse = data.teachers.find(
      (t) => t.role === "asignatura" && isTeacherAssignedToCourse(t, course.id)
    );
    return (
      matchingCourse?.id ??
      data.teachers.find((t) => t.role === "asignatura")?.id ??
      ""
    );
  };

  const [teacherId, setTeacherId] = useState<string>(
    existingEntry?.teacherId ?? findDefaultTeacher(initialSubjectId)
  );
  const [supportTeacherId, setSupportTeacherId] = useState<string>(
    existingEntry?.supportTeacherId ?? ""
  );
  const [room, setRoom] = useState<string>(existingEntry?.room ?? course.room);

  const handleSubjectChange = (nextSubjectId: string) => {
    setSubjectId(nextSubjectId);
    const suggestedTeacher = findDefaultTeacher(nextSubjectId);
    if (suggestedTeacher) setTeacherId(suggestedTeacher);

    const subj = data.subjects.find((s) => s.id === nextSubjectId);
    setRoom(getDefaultRoomForSubject(subj, course));

    const req = data.requirements.find(
      (r) => r.courseId === course.id && r.subjectId === nextSubjectId
    );
    setSupportTeacherId(req?.supportTeacherId ?? "");
  };

  const asignaturaTeachers = useMemo(
    () => data.teachers.filter((t) => t.role === "asignatura"),
    [data.teachers]
  );

  const diferencialTeachers = useMemo(
    () => data.teachers.filter((t) => t.role === "diferencial"),
    [data.teachers]
  );

  const violations = useMemo(() => {
    if (!subjectId || !teacherId) return [];
    return validateAssignment(data, {
      id: existingEntry?.id,
      courseId: course.id,
      day,
      blockId: block.id,
      subjectId,
      teacherId,
      supportTeacherId: supportTeacherId || null,
    });
  }, [
    data,
    existingEntry?.id,
    course.id,
    day,
    block.id,
    subjectId,
    teacherId,
    supportTeacherId,
  ]);

  const hardErrors = violations.filter((v) => v.severity === "error");
  const dayLabel = DAYS_OF_WEEK.find((d) => d.id === day)?.label ?? day;
  const daySched = getBlockScheduleForDay(block, day);
  const homeroomTeacher = getHomeroomTeacherForCourse(data.teachers, course.id);
  const selectedSubject = data.subjects.find((s) => s.id === subjectId);
  const selectedWorkshopSpec = getSubjectWorkshopSpecialty(
    selectedSubject,
    course
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectId || !teacherId || hardErrors.length > 0) return;
    onSave({
      id: existingEntry?.id ?? `ent-${course.id}-${day}-${block.id}`,
      courseId: course.id,
      day,
      blockId: block.id,
      subjectId,
      teacherId,
      supportTeacherId: supportTeacherId || null,
      room: room.trim() || course.room,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="slot-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[92vh] flex flex-col rounded-lg bg-white border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-start justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2
              id="slot-modal-title"
              className="text-base font-bold text-slate-900"
            >
              {existingEntry ? "Editar bloque de clase" : "Asignar bloque de clase"}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {course.name} · {dayLabel} · {block.label} ({daySched.startTime}–{daySched.endTime})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          {homeroomTeacher && (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
              Profesor Jefe del curso:{" "}
              <span className="font-semibold text-slate-800">
                {homeroomTeacher.name}
              </span>
              . El día que imparta su asignatura no puede coincidir con{" "}
              {course.grade <= 2
                ? "Consejo de Curso y Orientación"
                : "Consejo de Curso"}
              .
            </p>
          )}

          <div>
            <label
              htmlFor="slot-subject"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Asignatura o Módulo TP
            </label>
            <select
              id="slot-subject"
              value={subjectId}
              onChange={(e) => handleSubjectChange(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
            >
              {courseSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
            {selectedSubject &&
              (selectedSubject.usesSpecialtyWorkshop ||
                selectedSubject.consecutiveHours ||
                selectedSubject.preferAfternoon) && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                  {selectedWorkshopSpec && (
                    <span className="px-2 py-0.5 rounded bg-[#EDF5F7] border border-[#0E4D64]/25 font-semibold text-[#0E4D64]">
                      Usa {SPECIALTY_WORKSHOP_LABELS[selectedWorkshopSpec]}
                      {selectedWorkshopSpec === "gastronomia_cocina"
                        ? " (día exclusivo 3º/4º)"
                        : " (sin coincidencia 3º/4º)"}
                    </span>
                  )}
                  {selectedSubject.consecutiveHours && (
                    <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 font-semibold text-amber-900">
                      Horas juntas (bloques consecutivos)
                    </span>
                  )}
                  {selectedSubject.preferAfternoon && (
                    <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 font-semibold text-indigo-900">
                      Preferencia jornada tarde
                    </span>
                  )}
                </div>
              )}
          </div>

          <div>
            <label
              htmlFor="slot-teacher"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Profesor Titular de Asignatura
            </label>
            <select
              id="slot-teacher"
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
            >
              {asignaturaTeachers.map((t) => {
                const avail = isTeacherAvailable(t, day, block.id);
                const teachesSubj = t.subjectIds.includes(subjectId);
                const teachesCourse = isTeacherAssignedToCourse(t, course.id);
                return (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {teachesSubj ? " (Especialidad)" : ""}
                    {!teachesCourse ? " — Curso no asignado" : ""}
                    {!avail ? " — No disponible este bloque" : ""}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label
              htmlFor="slot-support-teacher"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Acompañamiento Educación Diferencial (PIE · Opcional)
            </label>
            <select
              id="slot-support-teacher"
              value={supportTeacherId}
              onChange={(e) => setSupportTeacherId(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
            >
              <option value="">Sin acompañamiento diferencial</option>
              {diferencialTeachers.map((t) => {
                const avail = isTeacherAvailable(t, day, block.id);
                const supportsSubj = t.subjectIds.includes(subjectId);
                const supportsCourse = isTeacherAssignedToCourse(t, course.id);
                return (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {supportsSubj ? " (Asignatura asignada)" : ""}
                    {!supportsCourse ? " — Curso no asignado" : ""}
                    {!avail ? " — No disponible este bloque" : ""}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label
              htmlFor="slot-room"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Sala o Taller
            </label>
            <input
              id="slot-room"
              type="text"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              placeholder="Ej. Sala 201 o Taller Gastronomía"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
            />
          </div>

          {/* Live Rule Validation Feedback */}
          {hardErrors.length > 0 ? (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 p-3 space-y-1.5"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-red-800">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>No es posible guardar por restricción normativa:</span>
              </div>
              <ul className="list-disc pl-5 space-y-1 text-xs text-red-700">
                {hardErrors.map((err, idx) => (
                  <li key={`${err.code}-${idx}`}>{err.message}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>
                Asignación válida: cumple disponibilidad, reglas de taller, bloques consecutivos y jefatura.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
            <div>
              {existingEntry && (
                <button
                  type="button"
                  onClick={() => onDelete(existingEntry.id)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md transition-colors whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Liberar bloque</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={hardErrors.length > 0 || !subjectId || !teacherId}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#111318] rounded-xl hover:bg-[#262932] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                Guardar bloque
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
