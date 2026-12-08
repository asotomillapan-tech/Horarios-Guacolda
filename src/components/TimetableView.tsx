import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import {
  AlertTriangle,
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
  RuleViolation,
  SPECIALTY_LABELS,
  ScheduleEntry,
  SchoolData,
  TimeBlock,
} from "../types/schedule";
import {
  getBlockScheduleForDay,
  getClassBlocksForDay,
  getCourseCoverageStats,
  getHomeroomTeacherForCourse,
  getSortedBlocks,
  getTeacherAssignedBlocks,
  isBlockEnabledOnDay,
  isTeacherAvailable,
  validateFullSchedule,
} from "../utils/schedulerRules";
import {
  exportCourseScheduleExcel,
  exportCourseSchedulePDF,
  exportTeacherScheduleExcel,
  exportTeacherSchedulePDF,
} from "../utils/exporters";
import { SlotEditorModal } from "./SlotEditorModal";

interface TimetableViewProps {
  data: SchoolData;
  violations?: RuleViolation[];
  onSaveEntry: (entry: ScheduleEntry) => void;
  onDeleteEntry: (entryId: string) => void;
  onAutoGenerate: (mode: "fill" | "rebuild") => void;
  onClearCourse: (courseId: string) => void;
}

export function TimetableView({
  data,
  violations,
  onSaveEntry,
  onDeleteEntry,
  onAutoGenerate,
  onClearCourse,
}: TimetableViewProps) {
  const [searchParams] = useSearchParams();
  const [granularity, setGranularity] = useState<"week" | "day">("week");
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>("lunes");

  const [viewMode, setViewMode] = useState<"course" | "teacher">(() => {
    const paramTeacher = searchParams.get("teacher");
    if (paramTeacher && data.teachers.some((t) => t.id === paramTeacher)) {
      return "teacher";
    }
    return "course";
  });

  const [selectedCourseId, setSelectedCourseId] = useState<string>(() => {
    const paramCourse = searchParams.get("course");
    if (paramCourse && data.courses.some((c) => c.id === paramCourse)) {
      return paramCourse;
    }
    return data.courses[0]?.id ?? "";
  });

  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(() => {
    const paramTeacher = searchParams.get("teacher");
    if (paramTeacher && data.teachers.some((t) => t.id === paramTeacher)) {
      return paramTeacher;
    }
    return data.teachers[0]?.id ?? "";
  });

  const [editingSlot, setEditingSlot] = useState<{
    course: Course;
    day: DayOfWeek;
    block: TimeBlock;
    existingEntry?: ScheduleEntry;
  } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    const paramCourse = searchParams.get("course");
    const paramTeacher = searchParams.get("teacher");
    if (paramTeacher && data.teachers.some((t) => t.id === paramTeacher)) {
      setSelectedTeacherId(paramTeacher);
      setViewMode("teacher");
    } else if (paramCourse && data.courses.some((c) => c.id === paramCourse)) {
      setSelectedCourseId(paramCourse);
      setViewMode("course");
    }
  }, [searchParams, data.courses, data.teachers]);

  const sortedBlocks = useMemo(
    () => getSortedBlocks(data.blocks),
    [data.blocks]
  );
  const allViolations = useMemo(
    () => violations ?? validateFullSchedule(data),
    [violations, data]
  );
  const hardViolations = useMemo(
    () => allViolations.filter((v) => v.severity === "error"),
    [allViolations]
  );
  const violationEntryIds = useMemo(() => {
    const ids = new Set<string>();
    for (const v of hardViolations) {
      if (v.entryId) ids.add(v.entryId);
    }
    return ids;
  }, [hardViolations]);

  const subjectMap = useMemo(
    () => new Map(data.subjects.map((s) => [s.id, s])),
    [data.subjects]
  );
  const teacherMap = useMemo(
    () => new Map(data.teachers.map((t) => [t.id, t])),
    [data.teachers]
  );
  const courseMap = useMemo(
    () => new Map(data.courses.map((c) => [c.id, c])),
    [data.courses]
  );

  const selectedCourse = courseMap.get(selectedCourseId) ?? data.courses[0];
  const selectedTeacher = teacherMap.get(selectedTeacherId) ?? data.teachers[0];

  const courseEntryMap = useMemo(() => {
    const map = new Map<string, ScheduleEntry>();
    if (!selectedCourse) return map;
    for (const entry of data.entries) {
      if (entry.courseId === selectedCourse.id) {
        map.set(`${entry.day}|${entry.blockId}`, entry);
      }
    }
    return map;
  }, [data.entries, selectedCourse]);

  const teacherEntryMap = useMemo(() => {
    const map = new Map<string, ScheduleEntry>();
    if (!selectedTeacher) return map;
    for (const entry of data.entries) {
      if (
        entry.teacherId === selectedTeacher.id ||
        entry.supportTeacherId === selectedTeacher.id
      ) {
        map.set(`${entry.day}|${entry.blockId}`, entry);
      }
    }
    return map;
  }, [data.entries, selectedTeacher]);

  const stepCourse = (delta: -1 | 1) => {
    if (data.courses.length <= 1 || !selectedCourse) return;
    const idx = data.courses.findIndex((c) => c.id === selectedCourse.id);
    const nextIdx = (idx + delta + data.courses.length) % data.courses.length;
    setSelectedCourseId(data.courses[nextIdx].id);
    setConfirmClear(false);
  };

  const stepTeacher = (delta: -1 | 1) => {
    if (data.teachers.length <= 1 || !selectedTeacher) return;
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
    if (block.kind !== "class" || !isBlockEnabledOnDay(block, day)) return;
    const slotKey = `${day}|${block.id}`;
    if (viewMode === "course" && selectedCourse) {
      const existing = courseEntryMap.get(slotKey);
      setEditingSlot({
        course: selectedCourse,
        day,
        block,
        existingEntry: existing,
      });
    } else if (viewMode === "teacher" && selectedTeacher) {
      const existing = teacherEntryMap.get(slotKey);
      if (existing) {
        const course = courseMap.get(existing.courseId);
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
    if (!selectedCourse) return;

    for (const day of DAYS_OF_WEEK) {
      const dayClassBlocks = getClassBlocksForDay(data.blocks, day.id);
      for (const block of dayClassBlocks) {
        const occupied = data.entries.some(
          (e) =>
            e.courseId === selectedCourse.id &&
            e.day === day.id &&
            e.blockId === block.id
        );
        if (!occupied) {
          const baseBlock =
            data.blocks.find((b) => b.id === block.id) ?? block;
          setEditingSlot({
            course: selectedCourse,
            day: day.id,
            block: baseBlock,
          });
          return;
        }
      }
    }

    for (const day of DAYS_OF_WEEK) {
      const dayClassBlocks = getClassBlocksForDay(data.blocks, day.id);
      if (dayClassBlocks.length > 0) {
        const firstBlock =
          data.blocks.find((b) => b.id === dayClassBlocks[0].id) ??
          dayClassBlocks[0];
        const existing = data.entries.find(
          (e) =>
            e.courseId === selectedCourse.id &&
            e.day === day.id &&
            e.blockId === firstBlock.id
        );
        setEditingSlot({
          course: selectedCourse,
          day: day.id,
          block: firstBlock,
          existingEntry: existing,
        });
        return;
      }
    }
  };

  const activeDownloadTargetLabel =
    viewMode === "course"
      ? selectedCourse?.name ?? "curso"
      : selectedTeacher?.name ?? "profesor";

  return (
    <div className="space-y-6">
      {/* Top Control Bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Day / Week + Mode Tabs */}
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
                    className={`relative min-h-[36px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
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
                const active = viewMode === item.id;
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
          </div>

          {/* Center: Stepper Selector */}
          <div className="flex items-center gap-1.5 min-w-0 max-w-full">
            {viewMode === "course" && selectedCourse && (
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

            {viewMode === "teacher" && selectedTeacher && (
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

          {/* Right: Primary jet-black CTA */}
          <div className="flex flex-wrap items-center gap-2">
            {viewMode === "course" ? (
              <button
                type="button"
                onClick={handleQuickCreateSlot}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#111318] text-white text-xs sm:text-sm font-semibold hover:bg-[#262932] transition-colors whitespace-nowrap"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Asignar bloque</span>
              </button>
            ) : (
              selectedTeacher && (
                <button
                  type="button"
                  onClick={() =>
                    exportTeacherSchedulePDF(data, selectedTeacher.id)
                  }
                  aria-label={`Descargar horario de ${selectedTeacher.name} en PDF`}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#111318] text-white text-xs sm:text-sm font-semibold hover:bg-[#262932] transition-colors whitespace-nowrap"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Descargar PDF Docente</span>
                </button>
              )
            )}
          </div>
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
          {viewMode === "course" && selectedCourse && courseCoverage ? (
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
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  {hardViolations.length} conflicto
                  {hardViolations.length > 1 ? "s" : ""}
                </span>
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
            <button
              type="button"
              onClick={() => onAutoGenerate("fill")}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl bg-white hover:bg-black/5 text-xs font-semibold text-[#111318] border border-black/8 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Completar</span>
            </button>
            <button
              type="button"
              onClick={() => onAutoGenerate("rebuild")}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl bg-white hover:bg-black/5 text-xs font-semibold text-[#111318] border border-black/8 transition-colors whitespace-nowrap"
            >
              <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reorganizar</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (viewMode === "course" && selectedCourse) {
                  exportCourseSchedulePDF(data, selectedCourse.id);
                } else if (viewMode === "teacher" && selectedTeacher) {
                  exportTeacherSchedulePDF(data, selectedTeacher.id);
                }
              }}
              aria-label={`Descargar horario de ${activeDownloadTargetLabel} en PDF`}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl bg-white hover:bg-black/5 text-xs font-semibold text-[#111318] border border-black/8 transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Descargar PDF</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (viewMode === "course" && selectedCourse) {
                  exportCourseScheduleExcel(data, selectedCourse.id);
                } else if (viewMode === "teacher" && selectedTeacher) {
                  exportTeacherScheduleExcel(data, selectedTeacher.id);
                }
              }}
              aria-label={`Descargar horario de ${activeDownloadTargetLabel} en Excel`}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl bg-white hover:bg-black/5 text-xs font-semibold text-[#111318] border border-black/8 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Excel</span>
            </button>

            {viewMode === "course" &&
              selectedCourse &&
              (confirmClear ? (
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
              ))}
          </div>
        </div>
      </div>

      {/* Conflict Alert Panel */}
      {hardViolations.length > 0 && (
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
                const visibleScheds = visibleDays.map((d) => ({
                  day: d,
                  sched: getBlockScheduleForDay(block, d.id),
                }));
                const enabledVisible = visibleScheds.filter(
                  (item) => item.sched.enabled
                );
                if (enabledVisible.length === 0) {
                  return null;
                }

                const uniformVisibleTime = enabledVisible.every(
                  (item) =>
                    item.sched.startTime === enabledVisible[0].sched.startTime &&
                    item.sched.endTime === enabledVisible[0].sched.endTime
                );
                const allVisibleEnabled =
                  enabledVisible.length === visibleScheds.length;

                if (block.kind !== "class") {
                  if (uniformVisibleTime && allVisibleEnabled) {
                    const uniform = enabledVisible[0].sched;
                    return (
                      <tr
                        key={block.id}
                        className="border-t border-dashed border-black/10"
                      >
                        <td className="sticky left-0 z-10 bg-white px-2 py-2.5 align-middle">
                          <p className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                            {uniform.startTime}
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
                              {uniform.startTime} – {uniform.endTime}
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
                      <td className="sticky left-0 z-10 bg-white px-2 py-2 align-middle">
                        <p className="text-[10px] font-semibold text-[#9CA3AF]">
                          {block.label}
                        </p>
                      </td>
                      {visibleScheds.map(({ day, sched }) => (
                        <td
                          key={`${day.id}-${block.id}`}
                          className="px-1.5 py-1.5 border-l border-dashed border-black/10"
                        >
                          {sched.enabled ? (
                            <div className="rounded-xl bg-diagonal-hatch px-2.5 py-1.5 flex items-center justify-between gap-1 text-[10px] font-medium text-[#6B7280]">
                              <span className="truncate">
                                {block.kind === "lunch"
                                  ? "Almuerzo"
                                  : block.label}
                              </span>
                              <span className="font-mono text-[#9CA3AF] tabular-nums shrink-0">
                                {sched.startTime}–{sched.endTime}
                              </span>
                            </div>
                          ) : (
                            <div className="rounded-xl bg-slate-50 px-2 py-1.5 text-center text-[10px] text-[#9CA3AF]">
                              Sin pausa
                            </div>
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                }

                return (
                  <tr
                    key={block.id}
                    className="border-t border-dashed border-black/10"
                  >
                    <td className="sticky left-0 z-10 bg-white px-2 py-3 align-top">
                      {uniformVisibleTime ? (
                        <>
                          <p className="font-mono text-xs font-semibold text-[#6B7280] tabular-nums">
                            {enabledVisible[0].sched.startTime}
                          </p>
                          <p className="font-mono text-[10px] text-[#9CA3AF] tabular-nums mt-0.5">
                            {enabledVisible[0].sched.endTime}
                          </p>
                        </>
                      ) : (
                        <p className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 rounded-md px-1.5 py-0.5 inline-block">
                          Según día
                        </p>
                      )}
                      <p className="text-[10px] font-medium text-[#9CA3AF] mt-1">
                        {block.label}
                      </p>
                    </td>

                    {visibleScheds.map(({ day, sched: daySched }) => {
                      if (!daySched.enabled) {
                        return (
                          <td
                            key={`${day.id}-${block.id}`}
                            className="p-1.5 align-top border-l border-dashed border-black/10"
                          >
                            <div className="w-full min-h-[104px] rounded-2xl bg-diagonal-hatch border border-black/[0.04] p-2.5 flex items-center justify-center text-center text-[11px] font-medium text-[#9CA3AF]">
                              Sin jornada
                            </div>
                          </td>
                        );
                      }

                      if (viewMode === "course" && selectedCourse) {
                        const entry = courseEntryMap.get(
                          `${day.id}|${block.id}`
                        );
                        const subject = entry
                          ? subjectMap.get(entry.subjectId)
                          : undefined;
                        const teacher = entry
                          ? teacherMap.get(entry.teacherId)
                          : undefined;
                        const support = entry?.supportTeacherId
                          ? teacherMap.get(entry.supportTeacherId)
                          : undefined;
                        const hasError = entry
                          ? violationEntryIds.has(entry.id)
                          : false;

                        return (
                          <td
                            key={`${day.id}-${block.id}`}
                            className="p-1.5 align-top border-l border-dashed border-black/10"
                          >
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
                              {entry && subject ? (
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
                                        {daySched.startTime}–{daySched.endTime}
                                      </span>
                                      <span className="font-mono text-[10px] font-semibold text-[#525866]">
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
                                      <span className="text-[10px] font-medium text-[#4B5563] shrink-0">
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
                              ) : (
                                <div className="m-auto flex flex-col items-center gap-1 text-[#9CA3AF]">
                                  {!uniformVisibleTime && (
                                    <span className="font-mono text-[10px] tabular-nums">
                                      {daySched.startTime}–{daySched.endTime}
                                    </span>
                                  )}
                                  <span className="inline-flex items-center gap-1 text-[11px]">
                                    <Plus
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    <span>Asignar</span>
                                  </span>
                                </div>
                              )}
                            </button>
                          </td>
                        );
                      }

                      // Teacher View
                      if (selectedTeacher) {
                        const available = isTeacherAvailable(
                          selectedTeacher,
                          day.id,
                          block.id
                        );
                        const entry = teacherEntryMap.get(
                          `${day.id}|${block.id}`
                        );
                        const course = entry
                          ? courseMap.get(entry.courseId)
                          : undefined;
                        const subject = entry
                          ? subjectMap.get(entry.subjectId)
                          : undefined;
                        const isPieMode =
                          entry?.supportTeacherId === selectedTeacher.id;

                        return (
                          <td
                            key={`${day.id}-${block.id}`}
                            className="p-1.5 align-top border-l border-dashed border-black/10"
                          >
                            {entry && course && subject ? (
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
                                    <span className="font-mono text-[10px] text-[#9CA3AF] tabular-nums">
                                      {daySched.startTime}–{daySched.endTime}
                                    </span>
                                    <span className="font-mono text-[11px] font-bold text-[#111318]">
                                      {course.name}
                                    </span>
                                  </div>
                                  <p className="font-display text-[13px] font-bold text-[#111318] leading-snug mt-1 line-clamp-2">
                                    {subject.name}
                                  </p>
                                </div>
                                <div className="mt-2 flex items-center justify-between gap-1.5">
                                  <p
                                    className={`text-[10px] font-semibold ${
                                      isPieMode
                                        ? "text-[#92400E]"
                                        : "text-[#6B7280]"
                                    }`}
                                  >
                                    {isPieMode
                                      ? "Acompañamiento PIE"
                                      : "Docente Titular"}
                                  </p>
                                  {entry.room && (
                                    <span className="text-[10px] text-[#4B5563] shrink-0">
                                      {entry.room}
                                    </span>
                                  )}
                                </div>
                              </button>
                            ) : (
                              <div
                                className={`w-full min-h-[104px] rounded-2xl p-2.5 flex flex-col items-center justify-center gap-0.5 text-center text-[11px] font-medium ${
                                  available
                                    ? "bg-[#DCFCE7]/35 text-[#14532D]"
                                    : "bg-diagonal-hatch text-[#9CA3AF]"
                                }`}
                              >
                                {!uniformVisibleTime && (
                                  <span className="font-mono text-[10px] opacity-75 tabular-nums">
                                    {daySched.startTime}–{daySched.endTime}
                                  </span>
                                )}
                                <span>
                                  {available ? "Disponible" : "No asiste"}
                                </span>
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

      {/* Course Curriculum Coverage Breakdown */}
      {viewMode === "course" && selectedCourse && courseCoverage && (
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
                          <span className="text-[#14532D]">Completo</span>
                        ) : (
                          <span className="text-[#92400E]">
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

      {editingSlot && (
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
