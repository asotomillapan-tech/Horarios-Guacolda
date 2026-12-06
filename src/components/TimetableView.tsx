import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import {
  AlertTriangle,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  Course,
  DAYS_OF_WEEK,
  DayOfWeek,
  SPECIALTY_LABELS,
  ScheduleEntry,
  SchoolData,
  Teacher,
  TimeBlock,
} from "../types/schedule";
import {
  getClassBlocks,
  getCourseCoverageStats,
  getHomeroomTeacherForCourse,
  getSortedBlocks,
  getTeacherAssignedBlocks,
  isTeacherAvailable,
  validateFullSchedule,
} from "../utils/schedulerRules";
import {
  exportCourseSchedulePDF,
  exportSchoolWorkbookExcel,
  exportTeacherSchedulePDF,
} from "../utils/exporters";
import { SlotEditorModal } from "./SlotEditorModal";

interface TimetableViewProps {
  data: SchoolData;
  isDirective: boolean;
  linkedTeacher: Teacher | null;
  onSaveEntry: (entry: ScheduleEntry) => void;
  onDeleteEntry: (entryId: string) => void;
  onAutoGenerate: (mode: "fill" | "rebuild") => void;
  onClearCourse: (courseId: string) => void;
}

export function TimetableView({
  data,
  isDirective,
  linkedTeacher,
  onSaveEntry,
  onDeleteEntry,
  onAutoGenerate,
  onClearCourse,
}: TimetableViewProps) {
  const [searchParams] = useSearchParams();
  const [granularity, setGranularity] = useState<"week" | "day">("week");
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>("lunes");

  const homeroomCourse = useMemo(
    () =>
      linkedTeacher?.homeroomCourseId
        ? data.courses.find((c) => c.id === linkedTeacher.homeroomCourseId) ??
          null
        : null,
    [data.courses, linkedTeacher]
  );

  // Directive defaults to "course"; teachers default to their personal schedule ("teacher") unless ?mode=homeroom
  const [viewMode, setViewMode] = useState<"course" | "teacher">(() => {
    if (!isDirective) {
      return searchParams.get("mode") === "homeroom" &&
        linkedTeacher?.homeroomCourseId
        ? "course"
        : "teacher";
    }
    return "course";
  });

  const [selectedCourseId, setSelectedCourseId] = useState<string>(() => {
    if (!isDirective) {
      return linkedTeacher?.homeroomCourseId ?? "";
    }
    const paramCourse = searchParams.get("course");
    if (paramCourse && data.courses.some((c) => c.id === paramCourse)) {
      return paramCourse;
    }
    return data.courses[0]?.id ?? "";
  });

  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(() =>
    !isDirective && linkedTeacher
      ? linkedTeacher.id
      : data.teachers[0]?.id ?? ""
  );

  const [editingSlot, setEditingSlot] = useState<{
    course: Course;
    day: DayOfWeek;
    block: TimeBlock;
    existingEntry?: ScheduleEntry;
  } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  // Synchronize role & query parameters cleanly
  useEffect(() => {
    if (!isDirective) {
      setEditingSlot(null);
      setConfirmClear(false);
      if (linkedTeacher) {
        setSelectedTeacherId(linkedTeacher.id);
      }
      if (searchParams.get("mode") === "homeroom" && homeroomCourse) {
        setViewMode("course");
        setSelectedCourseId(homeroomCourse.id);
      } else {
        setViewMode("teacher");
        if (homeroomCourse) {
          setSelectedCourseId(homeroomCourse.id);
        }
      }
      return;
    }

    const paramCourse = searchParams.get("course");
    if (paramCourse && data.courses.some((c) => c.id === paramCourse)) {
      setSelectedCourseId(paramCourse);
      setViewMode("course");
    }
  }, [isDirective, linkedTeacher, homeroomCourse, searchParams, data.courses]);

  const sortedBlocks = useMemo(
    () => getSortedBlocks(data.blocks),
    [data.blocks]
  );
  const allViolations = useMemo(() => validateFullSchedule(data), [data]);
  const hardViolations = useMemo(
    () => allViolations.filter((v) => v.severity === "error"),
    [allViolations]
  );

  // Enforce strict scoping when non-directive
  const effectiveViewMode: "course" | "teacher" = isDirective
    ? viewMode
    : viewMode === "course" && homeroomCourse
      ? "course"
      : "teacher";

  const selectedCourse = isDirective
    ? data.courses.find((c) => c.id === selectedCourseId) ?? data.courses[0]
    : homeroomCourse ?? undefined;

  const selectedTeacher = isDirective
    ? data.teachers.find((t) => t.id === selectedTeacherId) ?? data.teachers[0]
    : linkedTeacher ?? undefined;

  const stepCourse = (delta: -1 | 1) => {
    if (!isDirective || data.courses.length <= 1 || !selectedCourse) return;
    const idx = data.courses.findIndex((c) => c.id === selectedCourse.id);
    const nextIdx = (idx + delta + data.courses.length) % data.courses.length;
    setSelectedCourseId(data.courses[nextIdx].id);
    setConfirmClear(false);
  };

  const stepTeacher = (delta: -1 | 1) => {
    if (!isDirective || data.teachers.length <= 1 || !selectedTeacher) return;
    const idx = data.teachers.findIndex((t) => t.id === selectedTeacher.id);
    const nextIdx = (idx + delta + data.teachers.length) % data.teachers.length;
    setSelectedTeacherId(data.teachers[nextIdx].id);
  };

  const courseCoverage = useMemo(
    () =>
      selectedCourse
        ? getCourseCoverageStats(data, selectedCourse.id)
        : null,
    [data, selectedCourse]
  );

  const homeroomTeacher = selectedCourse
    ? getHomeroomTeacherForCourse(data.teachers, selectedCourse.id)
    : undefined;

  const teacherAssignedList = useMemo(
    () =>
      selectedTeacher
        ? getTeacherAssignedBlocks(data.entries, selectedTeacher.id)
        : [],
    [data.entries, selectedTeacher]
  );

  const teacherAvailableTotal = useMemo(() => {
    if (!selectedTeacher) return 0;
    return DAYS_OF_WEEK.reduce(
      (sum, d) => sum + (selectedTeacher.availability[d.id]?.length ?? 0),
      0
    );
  }, [selectedTeacher]);

  const visibleDays = useMemo(
    () =>
      granularity === "day"
        ? DAYS_OF_WEEK.filter((d) => d.id === selectedDay)
        : DAYS_OF_WEEK,
    [granularity, selectedDay]
  );

  const handleOpenCellEditor = (day: DayOfWeek, block: TimeBlock) => {
    if (!isDirective || block.kind !== "class") return;
    if (effectiveViewMode === "course" && selectedCourse) {
      const existing = data.entries.find(
        (e) =>
          e.courseId === selectedCourse.id &&
          e.day === day &&
          e.blockId === block.id
      );
      setEditingSlot({
        course: selectedCourse,
        day,
        block,
        existingEntry: existing,
      });
    } else if (effectiveViewMode === "teacher" && selectedTeacher) {
      const existing = data.entries.find(
        (e) =>
          e.day === day &&
          e.blockId === block.id &&
          (e.teacherId === selectedTeacher.id ||
            e.supportTeacherId === selectedTeacher.id)
      );
      if (existing) {
        const course = data.courses.find((c) => c.id === existing.courseId);
        if (course) {
          setEditingSlot({
            course,
            day,
            block,
            existingEntry: existing,
          });
        }
      }
    }
  };

  const handleQuickCreateSlot = () => {
    if (!isDirective) return;
    const classBlocks = getClassBlocks(data.blocks);
    if (!selectedCourse || classBlocks.length === 0) return;

    for (const day of DAYS_OF_WEEK) {
      for (const block of classBlocks) {
        const occupied = data.entries.some(
          (e) =>
            e.courseId === selectedCourse.id &&
            e.day === day.id &&
            e.blockId === block.id
        );
        if (!occupied) {
          setEditingSlot({ course: selectedCourse, day: day.id, block });
          return;
        }
      }
    }

    const firstBlock = classBlocks[0];
    const existing = data.entries.find(
      (e) =>
        e.courseId === selectedCourse.id &&
        e.day === "lunes" &&
        e.blockId === firstBlock.id
    );
    setEditingSlot({
      course: selectedCourse,
      day: "lunes",
      block: firstBlock,
      existingEntry: existing,
    });
  };

  // Unlinked teacher empty state
  if (!isDirective && !linkedTeacher) {
    return (
      <div className="rounded-[26px] bg-[#F6F7F9] p-8 text-center space-y-3 max-w-xl mx-auto my-8">
        <Calendar className="h-8 w-8 text-[#6B7280] mx-auto" aria-hidden="true" />
        <h2 className="font-display text-lg font-bold text-[#111318]">
          Sin horario personal vinculado
        </h2>
        <p className="text-sm text-[#6B7280] leading-relaxed">
          Solicita a Dirección o UTP que vincule tu usuario con tu ficha docente
          para consultar tu horario semanal y el de tu curso en jefatura.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Control Bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Day / Week + Role-appropriate Mode Tabs */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="tablist"
              aria-label="Escala temporal"
              className="inline-flex items-center p-1 rounded-2xl bg-[#F3F4F6]"
            >
              {(
                [
                  { id: "day", label: "Día" },
                  { id: "week", label: "Semana" },
                ] as const
              ).map((item) => {
                const active = granularity === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setGranularity(item.id)}
                    className={`relative min-h-[36px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      active
                        ? "text-white"
                        : "text-[#4B5563] hover:text-[#111318]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="timetable-granularity-pill"
                        transition={{
                          type: "spring",
                          stiffness: 480,
                          damping: 36,
                        }}
                        className="absolute inset-0 rounded-xl bg-[#111318]"
                      />
                    )}
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {isDirective ? (
              <div
                role="tablist"
                aria-label="Modo de visualización del horario"
                className="inline-flex items-center p-1 rounded-2xl bg-[#F3F4F6]"
              >
                {(
                  [
                    { id: "course", label: "Por Curso" },
                    { id: "teacher", label: "Por Profesor" },
                  ] as const
                ).map((item) => {
                  const active = effectiveViewMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setViewMode(item.id);
                        setConfirmClear(false);
                      }}
                      className={`relative min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? "bg-white text-[#111318] shadow-xs"
                          : "text-[#6B7280] hover:text-[#111318]"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div
                role="tablist"
                aria-label="Vista de mi horario"
                className="inline-flex items-center p-1 rounded-2xl bg-[#F3F4F6]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveViewMode === "teacher"}
                  onClick={() => setViewMode("teacher")}
                  className={`relative min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                    effectiveViewMode === "teacher"
                      ? "bg-white text-[#111318] shadow-xs"
                      : "text-[#6B7280] hover:text-[#111318]"
                  }`}
                >
                  Mi Horario Personal
                </button>
                {homeroomCourse && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveViewMode === "course"}
                    onClick={() => {
                      setSelectedCourseId(homeroomCourse.id);
                      setViewMode("course");
                    }}
                    className={`relative min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                      effectiveViewMode === "course"
                        ? "bg-white text-[#111318] shadow-xs"
                        : "text-[#6B7280] hover:text-[#111318]"
                    }`}
                  >
                    Mi Jefatura ({homeroomCourse.name})
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Center: Stepper Selector (Directive ONLY) OR Locked Context Label (Teacher) */}
          {isDirective ? (
            <div className="flex items-center gap-1.5 min-w-0 max-w-full">
              {effectiveViewMode === "course" && selectedCourse && (
                <>
                  <button
                    type="button"
                    onClick={() => stepCourse(-1)}
                    aria-label="Curso anterior"
                    className="h-10 w-10 rounded-xl border border-black/8 bg-white hover:bg-[#F6F7F9] flex items-center justify-center text-[#111318] shrink-0"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <label htmlFor="select-course" className="sr-only">
                    Seleccionar curso
                  </label>
                  <select
                    id="select-course"
                    value={selectedCourse.id}
                    onChange={(e) => {
                      setSelectedCourseId(e.target.value);
                      setConfirmClear(false);
                    }}
                    className="min-h-[40px] max-w-[260px] sm:max-w-xs truncate rounded-xl border border-transparent hover:border-black/10 bg-[#F6F7F9] px-3.5 py-1.5 text-sm font-semibold text-[#111318] focus:border-[#111318] focus:bg-white focus:outline-none"
                  >
                    {data.courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {SPECIALTY_LABELS[c.specialty]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => stepCourse(1)}
                    aria-label="Curso siguiente"
                    className="h-10 w-10 rounded-xl border border-black/8 bg-white hover:bg-[#F6F7F9] flex items-center justify-center text-[#111318] shrink-0"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </>
              )}

              {effectiveViewMode === "teacher" && selectedTeacher && (
                <>
                  <button
                    type="button"
                    onClick={() => stepTeacher(-1)}
                    aria-label="Profesor anterior"
                    className="h-10 w-10 rounded-xl border border-black/8 bg-white hover:bg-[#F6F7F9] flex items-center justify-center text-[#111318] shrink-0"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <label htmlFor="select-teacher" className="sr-only">
                    Seleccionar profesor
                  </label>
                  <select
                    id="select-teacher"
                    value={selectedTeacher.id}
                    onChange={(e) => setSelectedTeacherId(e.target.value)}
                    className="min-h-[40px] max-w-[260px] sm:max-w-xs truncate rounded-xl border border-transparent hover:border-black/10 bg-[#F6F7F9] px-3.5 py-1.5 text-sm font-semibold text-[#111318] focus:border-[#111318] focus:bg-white focus:outline-none"
                  >
                    <optgroup label="Profesores de Asignatura">
                      {data.teachers
                        .filter((t) => t.role === "asignatura")
                        .map((t) => {
                          const hrName = t.homeroomCourseId
                            ? data.courses.find(
                                (c) => c.id === t.homeroomCourseId
                              )?.name ?? t.homeroomCourseId
                            : null;
                          return (
                            <option key={t.id} value={t.id}>
                              {t.name}
                              {hrName ? ` (Jefatura ${hrName})` : ""}
                            </option>
                          );
                        })}
                    </optgroup>
                    <optgroup label="Educación Diferencial (PIE)">
                      {data.teachers
                        .filter((t) => t.role === "diferencial")
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                    </optgroup>
                  </select>
                  <button
                    type="button"
                    onClick={() => stepTeacher(1)}
                    aria-label="Profesor siguiente"
                    className="h-10 w-10 rounded-xl border border-black/8 bg-white hover:bg-[#F6F7F9] flex items-center justify-center text-[#111318] shrink-0"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="text-xs font-semibold text-[#111318] px-3.5 py-2 rounded-xl bg-[#F6F7F9]">
              {effectiveViewMode === "course" && selectedCourse
                ? `${selectedCourse.name} · Jefatura (Solo lectura)`
                : `${selectedTeacher?.name ?? ""} · Horario Personal`}
            </div>
          )}

          {/* Right: Primary jet-black CTA (Directive ONLY) */}
          {isDirective && (
            <div className="flex flex-wrap items-center gap-2">
              {effectiveViewMode === "course" && (
                <button
                  type="button"
                  onClick={handleQuickCreateSlot}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#111318] text-white text-xs sm:text-sm font-semibold hover:bg-[#262932] transition-colors whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Asignar bloque</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Day selector strip when in "Día" mode */}
        {granularity === "day" && (
          <div className="flex items-center gap-1.5 overflow-x-auto touch-scroll-x">
            {DAYS_OF_WEEK.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedDay(d.id)}
                className={`min-h-[36px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  selectedDay === d.id
                    ? "bg-[#111318] text-white"
                    : "bg-[#F6F7F9] text-[#4B5563] hover:text-[#111318]"
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        )}

        {/* Secondary Action & Context Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F6F7F9] px-4 py-3 text-xs text-[#4B5563]">
          {effectiveViewMode === "course" && selectedCourse && courseCoverage ? (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="font-bold text-[#111318]">
                {selectedCourse.name}
              </span>
              <span aria-hidden="true" className="text-black/20">
                ·
              </span>
              <span>
                Prof. Jefe:{" "}
                <strong className="font-semibold text-[#111318]">
                  {homeroomTeacher?.name ?? "Sin asignar"}
                </strong>
              </span>
              <span aria-hidden="true" className="text-black/20">
                ·
              </span>
              <span className="font-mono tabular-nums font-semibold text-[#111318]">
                {courseCoverage.totalAssigned}/{courseCoverage.totalRequired}{" "}
                hrs ped. ({courseCoverage.percent}%)
              </span>
              {isDirective && (
                <>
                  <span aria-hidden="true" className="text-black/20">
                    ·
                  </span>
                  {hardViolations.length === 0 ? (
                    <span className="inline-flex items-center gap-1 text-[#14532D] font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Sin conflictos
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[#B91C1C] font-semibold tabular-nums">
                      <AlertTriangle
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      {hardViolations.length} conflicto
                      {hardViolations.length > 1 ? "s" : ""}
                    </span>
                  )}
                </>
              )}
            </div>
          ) : selectedTeacher ? (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="font-bold text-[#111318]">
                {selectedTeacher.name}
              </span>
              <span aria-hidden="true" className="text-black/20">
                ·
              </span>
              <span>
                {selectedTeacher.role === "diferencial"
                  ? "Educación Diferencial (PIE)"
                  : "Profesor de Asignatura"}
              </span>
              <span aria-hidden="true" className="text-black/20">
                ·
              </span>
              <span className="font-mono tabular-nums font-semibold text-[#111318]">
                {teacherAssignedList.length}/{selectedTeacher.maxWeeklyBlocks}{" "}
                bloques ({teacherAvailableTotal} disp.)
              </span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5">
            {isDirective && (
              <>
                <button
                  type="button"
                  onClick={() => onAutoGenerate("fill")}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl bg-white hover:bg-black/5 text-xs font-semibold text-[#111318] border border-black/8 transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Completar</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAutoGenerate("rebuild")}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl bg-white hover:bg-black/5 text-xs font-semibold text-[#111318] border border-black/8 transition-colors"
                >
                  <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reorganizar</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                if (effectiveViewMode === "course" && selectedCourse) {
                  exportCourseSchedulePDF(data, selectedCourse.id);
                } else if (effectiveViewMode === "teacher" && selectedTeacher) {
                  exportTeacherSchedulePDF(data, selectedTeacher.id);
                }
              }}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl bg-white hover:bg-black/5 text-xs font-semibold text-[#111318] border border-black/8 transition-colors"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (effectiveViewMode === "course" && selectedCourse) {
                  exportSchoolWorkbookExcel(data, {
                    courseId: selectedCourse.id,
                  });
                } else if (effectiveViewMode === "teacher" && selectedTeacher) {
                  exportSchoolWorkbookExcel(data, {
                    teacherId: selectedTeacher.id,
                  });
                }
              }}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl bg-white hover:bg-black/5 text-xs font-semibold text-[#111318] border border-black/8 transition-colors"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Excel</span>
            </button>

            {isDirective && effectiveViewMode === "course" && selectedCourse && (
              confirmClear ? (
                <span className="inline-flex items-center gap-1.5 pl-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClearCourse(selectedCourse.id);
                      setConfirmClear(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#B91C1C] text-white font-semibold"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="text-[#6B7280] hover:text-[#111318]"
                  >
                    Cancelar
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  aria-label="Limpiar horario del curso"
                  className="inline-flex items-center justify-center h-[34px] w-[34px] rounded-xl bg-white border border-black/8 text-[#6B7280] hover:text-[#B91C1C] hover:border-[#FECACA] transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* Conflict Alert Panel (Directive only) */}
      {isDirective && hardViolations.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FDF2F2] border border-[#FECACA] p-4 space-y-1.5"
        >
          <p className="text-xs font-bold text-[#991B1B]">
            Conflictos detectados en el horario actual
          </p>
          <ul className="space-y-1 text-xs text-[#B91C1C] list-disc pl-5">
            {hardViolations.slice(0, 6).map((v, idx) => (
              <li key={`${v.code}-${idx}`}>{v.message}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Dashed-Line Editorial Timetable Grid */}
      <div className="bg-white overflow-hidden">
        <div className="overflow-x-auto touch-scroll-x">
          <table
            className={`w-full border-collapse ${
              granularity === "week" ? "min-w-[780px]" : "min-w-full"
            }`}
          >
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-white w-[88px] sm:w-[100px] px-2 py-3 text-left text-xs font-semibold text-[#9CA3AF]" />
                {visibleDays.map((day) => (
                  <th
                    key={day.id}
                    className="px-3 py-3 text-center text-sm font-semibold text-[#111318]"
                  >
                    {day.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedBlocks.map((block) => {
                if (block.kind !== "class") {
                  return (
                    <tr
                      key={block.id}
                      className="border-t border-dashed border-black/10"
                    >
                      <td className="sticky left-0 z-10 bg-white px-2 py-2.5 align-middle">
                        <p className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                          {block.startTime}
                        </p>
                      </td>
                      <td
                        colSpan={visibleDays.length}
                        className="px-2 py-1.5"
                      >
                        <div className="rounded-xl bg-diagonal-hatch px-4 py-1.5 flex items-center justify-between text-[11px] font-medium text-[#6B7280]">
                          <span>
                            {block.kind === "lunch"
                              ? "Horario de Almuerzo"
                              : block.label}
                          </span>
                          <span className="font-mono text-[#9CA3AF] tabular-nums">
                            {block.startTime} – {block.endTime}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr
                    key={block.id}
                    className="border-t border-dashed border-black/10"
                  >
                    <td className="sticky left-0 z-10 bg-white px-2 py-3 align-top">
                      <p className="font-mono text-xs font-semibold text-[#6B7280] tabular-nums">
                        {block.startTime}
                      </p>
                      <p className="font-mono text-[10px] text-[#9CA3AF] tabular-nums mt-0.5">
                        {block.endTime}
                      </p>
                      <p className="text-[10px] font-medium text-[#9CA3AF] mt-1">
                        {block.label}
                      </p>
                    </td>

                    {visibleDays.map((day) => {
                      if (effectiveViewMode === "course" && selectedCourse) {
                        const entry = data.entries.find(
                          (e) =>
                            e.courseId === selectedCourse.id &&
                            e.day === day.id &&
                            e.blockId === block.id
                        );
                        const subject = entry
                          ? data.subjects.find((s) => s.id === entry.subjectId)
                          : undefined;
                        const teacher = entry
                          ? data.teachers.find((t) => t.id === entry.teacherId)
                          : undefined;
                        const support = entry?.supportTeacherId
                          ? data.teachers.find(
                              (t) => t.id === entry.supportTeacherId
                            )
                          : undefined;
                        const hasError =
                          isDirective && entry
                            ? hardViolations.some((v) => v.entryId === entry.id)
                            : false;

                        const cardInner =
                          entry && subject ? (
                            <>
                              <span
                                aria-hidden="true"
                                className="absolute left-0 top-2 bottom-2 w-[3.5px] rounded-r-full"
                                style={{
                                  backgroundColor: hasError
                                    ? "#DC2626"
                                    : subject.accentColor,
                                }}
                              />

                              <div>
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-mono text-[10px] text-[#9CA3AF] tabular-nums">
                                    {block.startTime}–{block.endTime}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded-md bg-white text-[10px] font-mono font-semibold text-[#525866]">
                                    {subject.code}
                                  </span>
                                </div>
                                <p className="font-display text-[13px] font-bold text-[#111318] leading-snug mt-1 line-clamp-2">
                                  {subject.name}
                                </p>
                              </div>

                              <div className="mt-2 flex items-center justify-between gap-1.5">
                                <p className="text-[11px] text-[#6B7280] truncate">
                                  {teacher?.name ?? "Sin docente"}
                                </p>
                                {entry.room && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-white text-[10px] font-medium text-[#4B5563] shrink-0">
                                    {entry.room}
                                  </span>
                                )}
                              </div>

                              {support && (
                                <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#92400E] truncate">
                                  <UserCheck
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">
                                    PIE:{" "}
                                    {support.name.replace(
                                      "Prof. Ed. Dif. ",
                                      ""
                                    )}
                                  </span>
                                </p>
                              )}
                            </>
                          ) : isDirective ? (
                            <span className="m-auto inline-flex items-center gap-1 text-[11px] text-[#9CA3AF]">
                              <Plus
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Asignar</span>
                            </span>
                          ) : (
                            <span className="m-auto text-[11px] text-[#9CA3AF]">
                              Sin bloque
                            </span>
                          );

                        return (
                          <td
                            key={`${day.id}-${block.id}`}
                            className="p-1.5 align-top border-l border-dashed border-black/10"
                          >
                            {isDirective ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenCellEditor(day.id, block)
                                }
                                aria-label={
                                  entry
                                    ? `Editar ${subject?.name ?? "clase"} el ${day.label} en ${block.label}`
                                    : `Asignar clase el ${day.label} en ${block.label}`
                                }
                                className={`relative w-full min-h-[104px] text-left rounded-2xl overflow-hidden transition-all flex flex-col justify-between ${
                                  entry
                                    ? hasError
                                      ? "bg-[#FDF2F2] pl-4 pr-3 py-2.5 ring-1 ring-[#FCA5A5]"
                                      : "bg-[#F7F8FA] hover:bg-[#EFF1F5] pl-4 pr-3 py-2.5"
                                    : "bg-transparent hover:bg-[#F7F8FA] p-3 border border-dashed border-transparent hover:border-black/12 text-[#9CA3AF]"
                                }`}
                              >
                                {cardInner}
                              </button>
                            ) : (
                              <div
                                className={`relative w-full min-h-[104px] text-left rounded-2xl overflow-hidden flex flex-col justify-between ${
                                  entry
                                    ? "bg-[#F7F8FA] pl-4 pr-3 py-2.5"
                                    : "bg-[#FAFAFB] p-3 text-[#9CA3AF]"
                                }`}
                              >
                                {cardInner}
                              </div>
                            )}
                          </td>
                        );
                      }

                      // Teacher View (Directive browsing OR Teacher's own personal schedule)
                      if (selectedTeacher) {
                        const available = isTeacherAvailable(
                          selectedTeacher,
                          day.id,
                          block.id
                        );
                        const entry = data.entries.find(
                          (e) =>
                            e.day === day.id &&
                            e.blockId === block.id &&
                            (e.teacherId === selectedTeacher.id ||
                              e.supportTeacherId === selectedTeacher.id)
                        );
                        const course = entry
                          ? data.courses.find((c) => c.id === entry.courseId)
                          : undefined;
                        const subject = entry
                          ? data.subjects.find((s) => s.id === entry.subjectId)
                          : undefined;
                        const isPieMode =
                          entry?.supportTeacherId === selectedTeacher.id;

                        const teacherCardContent =
                          entry && course && subject ? (
                            <>
                              <span
                                aria-hidden="true"
                                className="absolute left-0 top-2 bottom-2 w-[3.5px] rounded-r-full"
                                style={{
                                  backgroundColor: isPieMode
                                    ? "#D97706"
                                    : subject.accentColor,
                                }}
                              />
                              <div>
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-mono text-[11px] font-bold text-[#111318]">
                                    {course.name}
                                  </span>
                                  {entry.room && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-white text-[10px] text-[#4B5563]">
                                      {entry.room}
                                    </span>
                                  )}
                                </div>
                                <p className="font-display text-[13px] font-bold text-[#111318] leading-snug mt-1 line-clamp-2">
                                  {subject.name}
                                </p>
                              </div>
                              <p
                                className={`text-[10px] font-semibold mt-2 ${
                                  isPieMode
                                    ? "text-[#92400E]"
                                    : "text-[#6B7280]"
                                }`}
                              >
                                {isPieMode
                                  ? "Acompañamiento PIE"
                                  : "Docente Titular"}
                              </p>
                            </>
                          ) : null;

                        return (
                          <td
                            key={`${day.id}-${block.id}`}
                            className="p-1.5 align-top border-l border-dashed border-black/10"
                          >
                            {entry && course && subject ? (
                              isDirective ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenCellEditor(day.id, block)
                                  }
                                  aria-label={`Ver o editar ${course.name} ${subject.name} el ${day.label} en ${block.label}`}
                                  className={`relative w-full min-h-[104px] text-left rounded-2xl overflow-hidden pl-4 pr-3 py-2.5 flex flex-col justify-between transition-colors ${
                                    isPieMode
                                      ? "bg-[#FEF3C7]/60 hover:bg-[#FEF3C7]"
                                      : "bg-[#F7F8FA] hover:bg-[#EFF1F5]"
                                  }`}
                                >
                                  {teacherCardContent}
                                </button>
                              ) : (
                                <div
                                  className={`relative w-full min-h-[104px] text-left rounded-2xl overflow-hidden pl-4 pr-3 py-2.5 flex flex-col justify-between ${
                                    isPieMode
                                      ? "bg-[#FEF3C7]/60"
                                      : "bg-[#F7F8FA]"
                                  }`}
                                >
                                  {teacherCardContent}
                                </div>
                              )
                            ) : (
                              <div
                                className={`w-full min-h-[104px] rounded-2xl p-2.5 flex items-center justify-center text-center text-[11px] font-medium ${
                                  available
                                    ? "bg-[#DCFCE7]/35 text-[#14532D]"
                                    : "bg-diagonal-hatch text-[#9CA3AF]"
                                }`}
                              >
                                {available ? "Disponible" : "No asiste"}
                              </div>
                            )}
                          </td>
                        );
                      }

                      return <td key={`${day.id}-${block.id}`} />;
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Course Curriculum Coverage Breakdown (Directive OR Teacher viewing their own Homeroom) */}
      {effectiveViewMode === "course" && selectedCourse && courseCoverage && (
        <div className="rounded-3xl bg-white border border-black/8 overflow-hidden">
          <div className="px-5 py-4 border-b border-black/6 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[#111318]">
                Cobertura semanal — {selectedCourse.name}
              </h3>
              <p className="text-xs text-[#6B7280]">
                Horas pedagógicas asignadas versus plan de estudios oficial (42
                hrs)
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-[#111318] tabular-nums">
              {selectedCourse.grade >= 3
                ? `General ${courseCoverage.planGeneralHours}h + TP ${courseCoverage.specialtyHours}h · `
                : ""}
              {courseCoverage.totalAssigned} / {courseCoverage.totalRequired}{" "}
              hrs
            </span>
          </div>
          <div className="overflow-x-auto touch-scroll-x">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F7F9] text-xs font-semibold text-[#6B7280]">
                  <th className="px-5 py-3">Asignatura / Módulo</th>
                  <th className="px-4 py-3">Docente</th>
                  <th className="px-4 py-3">PIE</th>
                  <th className="px-4 py-3 text-right">Horas</th>
                  <th className="px-5 py-3 text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/6 text-xs">
                {courseCoverage.items.map((item) => {
                  const teacher = data.teachers.find(
                    (t) => t.id === item.requirement.preferredTeacherId
                  );
                  const support = item.requirement.supportTeacherId
                    ? data.teachers.find(
                        (t) => t.id === item.requirement.supportTeacherId
                      )
                    : undefined;
                  const complete = item.assigned >= item.required;
                  return (
                    <tr
                      key={item.requirement.subjectId}
                      className="hover:bg-[#FAFAFB]"
                    >
                      <td className="px-5 py-3 font-medium text-[#111318]">
                        <span
                          className="inline-block h-2 w-2 rounded-full mr-2 align-middle"
                          style={{ backgroundColor: item.subject?.accentColor }}
                        />
                        <span className="font-mono text-[11px] text-[#6B7280] mr-2">
                          {item.subject?.code}
                        </span>
                        {item.subject?.name}
                      </td>
                      <td className="px-4 py-3 text-[#4B5563]">
                        {teacher?.name ?? "Sin asignar"}
                      </td>
                      <td className="px-4 py-3 text-[#4B5563]">
                        {support ? (
                          <span className="text-[#92400E] font-medium">
                            {support.name} ({item.supportedCount} blq.)
                          </span>
                        ) : (
                          <span className="text-[#9CA3AF]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#111318]">
                        {item.assigned} / {item.required} h
                      </td>
                      <td className="px-5 py-3 text-right font-semibold">
                        {complete ? (
                          <span className="px-2 py-0.5 rounded-md bg-[#DCFCE7] text-[#14532D]">
                            Completo
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[#92400E]">
                            Faltan {item.remaining} h
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isDirective && editingSlot && (
        <SlotEditorModal
          data={data}
          course={editingSlot.course}
          day={editingSlot.day}
          block={editingSlot.block}
          existingEntry={editingSlot.existingEntry}
          onSave={(entry) => {
            onSaveEntry(entry);
            setEditingSlot(null);
          }}
          onDelete={(entryId) => {
            onDeleteEntry(entryId);
            setEditingSlot(null);
          }}
          onClose={() => setEditingSlot(null)}
        />
      )}
    </div>
  );
}
