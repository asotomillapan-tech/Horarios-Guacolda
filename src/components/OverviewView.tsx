import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import {
  ArrowRight,
  BookOpen,
  Clock,
  Download,
  FileSpreadsheet,
  HardDrive,
  UserCheck,
  Users,
} from "lucide-react";
import {
  DAYS_OF_WEEK,
  DayOfWeek,
  SPECIALTY_LABELS,
  SchoolData,
  SpecialtyType,
} from "../types/schedule";
import {
  getCourseCoverageStats,
  getCurrentTimeInsertionIndex,
  getSortedBlocksForDay,
} from "../utils/schedulerRules";
import {
  exportCourseScheduleExcel,
  exportCourseSchedulePDF,
  exportTeacherScheduleExcel,
  exportTeacherSchedulePDF,
} from "../utils/exporters";

interface OverviewViewProps {
  data: SchoolData;
  lastSavedAt: string | null;
}

const BENTO_PALETTE: Array<{
  bg: string;
  text: string;
  motif: "pie" | "bars" | "cross" | "arc" | "orbit";
}> = [
  { bg: "bg-[#F66363]", text: "text-white", motif: "pie" },
  { bg: "bg-[#EAEF5E]", text: "text-[#111318]", motif: "bars" },
  { bg: "bg-[#74D1FA]", text: "text-[#111318]", motif: "cross" },
  { bg: "bg-[#9D7CF6]", text: "text-white", motif: "arc" },
  { bg: "bg-[#87E8A5]", text: "text-[#111318]", motif: "orbit" },
];

function getTodayWeekdayOrNull(date: Date): DayOfWeek | null {
  const jsDay = date.getDay();
  const map: Record<number, DayOfWeek> = {
    1: "lunes",
    2: "martes",
    3: "miercoles",
    4: "jueves",
    5: "viernes",
  };
  return map[jsDay] ?? null;
}

function getDefaultWeekday(): DayOfWeek {
  return getTodayWeekdayOrNull(new Date()) ?? "lunes";
}

function formatSavedLocal(iso: string | null): string {
  if (!iso) return "Guardado automático en caché local";
  try {
    return new Date(iso).toLocaleString("es-CL", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    return "Guardado automático en caché local";
  }
}

function BentoMotif({
  motif,
}: {
  motif: "pie" | "bars" | "cross" | "arc" | "orbit";
}) {
  if (motif === "pie") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 80 80"
        className="absolute -right-2 -bottom-2 h-20 w-20 opacity-20 pointer-events-none"
      >
        <circle cx="44" cy="44" r="32" fill="currentColor" />
        <path
          d="M44 44 L44 12 A32 32 0 0 1 76 44 Z"
          fill="#111318"
          opacity="0.35"
        />
      </svg>
    );
  }
  if (motif === "bars") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 80 80"
        className="absolute -right-1 -bottom-1 h-20 w-20 opacity-15 pointer-events-none"
      >
        <rect x="16" y="42" width="12" height="32" rx="4" fill="currentColor" />
        <rect x="34" y="28" width="12" height="46" rx="4" fill="currentColor" />
        <rect x="52" y="16" width="12" height="58" rx="4" fill="currentColor" />
      </svg>
    );
  }
  if (motif === "cross") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 80 80"
        className="absolute -right-2 -bottom-2 h-20 w-20 opacity-15 pointer-events-none"
      >
        <rect x="34" y="14" width="16" height="54" rx="6" fill="currentColor" />
        <rect x="15" y="33" width="54" height="16" rx="6" fill="currentColor" />
      </svg>
    );
  }
  if (motif === "arc") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 80 80"
        className="absolute -right-3 -bottom-3 h-20 w-20 opacity-20 pointer-events-none"
      >
        <circle
          cx="44"
          cy="44"
          r="28"
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
        />
        <circle
          cx="44"
          cy="44"
          r="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
        />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 80 80"
      className="absolute -right-2 -bottom-2 h-20 w-20 opacity-18 pointer-events-none"
    >
      <ellipse
        cx="42"
        cy="42"
        rx="30"
        ry="12"
        transform="rotate(-32 42 42)"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
      />
      <ellipse
        cx="42"
        cy="42"
        rx="30"
        ry="12"
        transform="rotate(32 42 42)"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
      />
      <circle cx="42" cy="42" r="5" fill="currentColor" />
    </svg>
  );
}

export function OverviewView({ data, lastSavedAt }: OverviewViewProps) {
  const navigate = useNavigate();
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(() =>
    getDefaultWeekday()
  );
  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    data.courses[0]?.id ?? ""
  );
  const [quickTeacherId, setQuickTeacherId] = useState<string>(
    data.teachers[0]?.id ?? ""
  );

  const selectedCourse =
    data.courses.find((c) => c.id === selectedCourseId) ?? data.courses[0];
  const selectedTeacher =
    data.teachers.find((t) => t.id === quickTeacherId) ?? data.teachers[0];

  const sortedBlocks = useMemo(
    () => getSortedBlocksForDay(data.blocks, selectedDay),
    [data.blocks, selectedDay]
  );

  const courseCoverage = useMemo(
    () =>
      selectedCourse
        ? getCourseCoverageStats(data, selectedCourse.id)
        : null,
    [data, selectedCourse]
  );

  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const todayWeekday = getTodayWeekdayOrNull(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowTimeLabel = now.toLocaleTimeString("es-CL", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const liveClockInsertionIndex = useMemo(() => {
    if (todayWeekday !== selectedDay) return null;
    return getCurrentTimeInsertionIndex(sortedBlocks, nowMinutes);
  }, [todayWeekday, selectedDay, sortedBlocks, nowMinutes]);

  const subjectMap = useMemo(
    () => new Map(data.subjects.map((s) => [s.id, s])),
    [data.subjects]
  );
  const teacherMap = useMemo(
    () => new Map(data.teachers.map((t) => [t.id, t])),
    [data.teachers]
  );
  const dayEntryByBlockId = useMemo(() => {
    const map = new Map<string, SchoolData["entries"][number]>();
    if (!selectedCourse) return map;
    for (const entry of data.entries) {
      if (entry.courseId === selectedCourse.id && entry.day === selectedDay) {
        map.set(entry.blockId, entry);
      }
    }
    return map;
  }, [data.entries, selectedCourse, selectedDay]);

  const specialtyCards = useMemo(() => {
    const specs: Array<{
      specialty: SpecialtyType;
      title: string;
      subtitle: string;
      bg: string;
      text: string;
      motif: "pie" | "bars" | "cross" | "arc" | "orbit";
    }> = [
      {
        specialty: "plan_general",
        title: "Plan General",
        subtitle: "1º y 2º Medio",
        ...BENTO_PALETTE[0],
      },
      {
        specialty: "gastronomia_cocina",
        title: "Gastronomía",
        subtitle: "Cocina · 3º y 4º",
        ...BENTO_PALETTE[1],
      },
      {
        specialty: "atencion_enfermeria",
        title: "Enfermería",
        subtitle: "At. Enfermería · 3º y 4º",
        ...BENTO_PALETTE[2],
      },
      {
        specialty: "administracion_rrhh",
        title: "Adm. RR.HH.",
        subtitle: "4º Medio TP",
        ...BENTO_PALETTE[3],
      },
      {
        specialty: "atencion_parvulos",
        title: "At. Párvulos",
        subtitle: "4º Medio TP",
        ...BENTO_PALETTE[4],
      },
    ];

    return specs.map((spec) => {
      const matchingCourses = data.courses.filter(
        (c) => c.specialty === spec.specialty
      );
      const totalAssignedHours = matchingCourses.reduce((sum, c) => {
        const cov = getCourseCoverageStats(data, c.id);
        return sum + cov.totalAssigned;
      }, 0);
      return {
        ...spec,
        courses: matchingCourses,
        firstCourseId: matchingCourses[0]?.id ?? data.courses[0]?.id ?? "",
        totalAssignedHours,
      };
    });
  }, [data]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
      {/* Left Column: Daily Course Schedule Timeline */}
      <section aria-label="Jornada diaria" className="lg:col-span-5 space-y-4">
        {/* Compact Course + Day Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="overview-course" className="sr-only">
            Seleccionar curso para vista diaria
          </label>
          <select
            id="overview-course"
            value={selectedCourse?.id ?? ""}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            className="w-full sm:w-auto max-w-full min-h-[38px] rounded-xl bg-[#F3F4F6] pl-3.5 pr-8 py-1.5 text-xs font-semibold text-[#111318] border border-transparent focus:border-[#111318]/25 focus:outline-none truncate"
          >
            {data.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {SPECIALTY_LABELS[c.specialty]}
              </option>
            ))}
          </select>

          <div
            role="tablist"
            aria-label="Día de la semana"
            className="inline-flex items-center p-1 rounded-xl bg-[#F3F4F6]"
          >
            {DAYS_OF_WEEK.map((d) => {
              const active = selectedDay === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedDay(d.id)}
                  className={`relative px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors ${
                    active
                      ? "text-white"
                      : "text-[#6B7280] hover:text-[#111318]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="overview-day-pill"
                      transition={{ type: "spring", stiffness: 480, damping: 36 }}
                      className="absolute inset-0 rounded-lg bg-[#111318]"
                    />
                  )}
                  <span className="relative z-10">{d.short}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Vertical Timeline */}
        <div className="space-y-2.5">
          {sortedBlocks.length === 0 && (
            <div className="rounded-2xl bg-[#F6F7F9] border border-dashed border-black/10 px-4 py-8 text-center">
              <p className="text-xs font-semibold text-[#4B5563]">
                Sin bloques activos configurados para este día.
              </p>
              <button
                type="button"
                onClick={() => navigate("/jornada")}
                className="mt-2 text-xs font-semibold text-[#111318] underline hover:opacity-75"
              >
                Configurar jornada diaria
              </button>
            </div>
          )}
          {sortedBlocks.map((block, index) => {
            const entry =
              block.kind === "class"
                ? dayEntryByBlockId.get(block.id)
                : undefined;

            const subject = entry ? subjectMap.get(entry.subjectId) : undefined;
            const teacher = entry ? teacherMap.get(entry.teacherId) : undefined;
            const support = entry?.supportTeacherId
              ? teacherMap.get(entry.supportTeacherId)
              : undefined;

            return (
              <div key={block.id} className="space-y-2">
                {liveClockInsertionIndex === index && (
                  <div className="flex items-center gap-3 py-0.5">
                    <span className="w-12 text-right font-mono text-[11px] font-bold text-[#111318] tabular-nums shrink-0">
                      {nowTimeLabel}
                    </span>
                    <div className="flex-1 flex items-center">
                      <span className="h-2 w-2 rounded-full bg-[#111318] -mr-0.5 shrink-0" />
                      <div className="h-[2px] w-full bg-[#111318]" />
                    </div>
                  </div>
                )}

                <div className="flex items-stretch gap-3">
                  <div className="w-12 pt-2 text-right font-mono text-[11px] text-[#9CA3AF] tabular-nums shrink-0">
                    {block.startTime}
                  </div>

                  {block.kind !== "class" ? (
                    <div className="flex-1 rounded-2xl bg-diagonal-hatch border border-black/5 px-4 py-2.5 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#6B7280]">
                        {block.label}
                      </span>
                      <span className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                        {block.startTime} – {block.endTime}
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          selectedCourse
                            ? `/horarios?course=${encodeURIComponent(
                                selectedCourse.id
                              )}`
                            : "/horarios"
                        )
                      }
                      className="group relative flex-1 text-left rounded-2xl bg-[#F7F8FA] hover:bg-[#F1F3F6] transition-colors overflow-hidden pl-4 pr-3.5 py-3 border border-black/[0.04]"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-[3.5px] rounded-r-full"
                        style={{
                          backgroundColor: subject?.accentColor ?? "#D1D5DB",
                        }}
                      />

                      {entry && subject ? (
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                              {block.startTime} – {block.endTime} ·{" "}
                              {block.pedagogicalHours} hrs ped.
                            </p>
                            <p className="font-display text-sm font-bold text-[#111318] mt-0.5 leading-snug truncate">
                              {subject.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-[#6B7280]">
                              <span className="truncate">
                                {teacher?.name ?? "Docente por asignar"}
                              </span>
                              {entry.room && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-[#4B5563]">
                                    {entry.room}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span className="font-mono text-[11px] font-semibold text-[#525866]">
                              {subject.code}
                            </span>
                            {support && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#92400E]">
                                <UserCheck
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                PIE
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between py-1">
                          <div>
                            <p className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                              {block.startTime} – {block.endTime}
                            </p>
                            <p className="text-xs font-medium text-[#9CA3AF] mt-0.5">
                              Bloque libre · Tocar para asignar
                            </p>
                          </div>
                          <ArrowRight
                            className="h-3.5 w-3.5 text-[#9CA3AF] group-hover:translate-x-0.5 transition-transform"
                            aria-hidden="true"
                          />
                        </div>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {liveClockInsertionIndex === sortedBlocks.length &&
            sortedBlocks.length > 0 && (
              <div className="flex items-center gap-3 py-0.5">
                <span className="w-12 text-right font-mono text-[11px] font-bold text-[#111318] tabular-nums shrink-0">
                  {nowTimeLabel}
                </span>
                <div className="flex-1 flex items-center">
                  <span className="h-2 w-2 rounded-full bg-[#111318] -mr-0.5 shrink-0" />
                  <div className="h-[2px] w-full bg-[#111318]" />
                </div>
              </div>
            )}
        </div>
      </section>

      {/* Right Column: Bento Specialties + 42h Plan Coverage + Quick Schedule Downloads */}
      <section className="lg:col-span-7 space-y-5">
        {/* 2x3 Vibrant Bento Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
          {specialtyCards.map((card) => (
            <motion.button
              key={card.specialty}
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.985 }}
              transition={{ duration: 0.15 }}
              onClick={() =>
                navigate(
                  `/horarios?course=${encodeURIComponent(card.firstCourseId)}`
                )
              }
              className={`relative overflow-hidden text-left rounded-[26px] p-4 sm:p-5 min-h-[144px] flex flex-col justify-between ${card.bg} ${card.text}`}
            >
              <div>
                <p className="text-[11px] font-medium opacity-75">
                  {card.subtitle}
                </p>
                <h2 className="font-display text-lg sm:text-[19px] font-bold leading-tight mt-1">
                  {card.title}
                </h2>
              </div>

              <div className="relative z-10 flex items-center gap-1.5 text-xs font-medium opacity-90">
                <span className="tabular-nums">
                  {card.courses.length}{" "}
                  {card.courses.length === 1 ? "curso" : "cursos"}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {card.totalAssignedHours} hrs
                </span>
              </div>

              <BentoMotif motif={card.motif} />
            </motion.button>
          ))}

          {/* 6th Neutral Card */}
          <motion.button
            type="button"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.985 }}
            transition={{ duration: 0.15 }}
            onClick={() => navigate("/asignaturas")}
            className="rounded-[26px] bg-[#F3F4F6] hover:bg-[#EAECEF] transition-colors p-4 sm:p-5 min-h-[144px] flex flex-col items-center justify-center text-center"
          >
            <span className="font-display text-2xl font-bold text-[#111318]">
              ✳
            </span>
            <p className="font-display text-sm font-bold text-[#111318] mt-1.5 tabular-nums">
              +{data.subjects.length} asignaturas
            </p>
            <p className="text-[11px] text-[#6B7280] mt-0.5 tabular-nums">
              {data.teachers.length} docentes · {data.courses.length} cursos
            </p>
          </motion.button>
        </div>

        {/* Middle Row: 42h Plan Coverage + Quick Schedule Downloads */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Plan 42 horas Card */}
          <div className="rounded-[26px] bg-[#F6F7F9] p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[#111318]">
                  Plan 42 horas
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  {selectedCourse?.name ?? "Curso"} · Cobertura semanal
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  navigate(
                    selectedCourse
                      ? `/horarios?course=${encodeURIComponent(
                          selectedCourse.id
                        )}`
                      : "/horarios"
                  )
                }
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#111318] text-white text-[11px] font-semibold hover:bg-[#262932] transition-colors shrink-0"
              >
                <span>Ver</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-medium text-[#6B7280]">
                  {courseCoverage
                    ? `${courseCoverage.totalSupported} bloques con PIE`
                    : "Sin datos"}
                </span>
                <span className="font-display text-2xl font-bold text-[#111318] tabular-nums">
                  {courseCoverage
                    ? `${courseCoverage.totalAssigned}/${courseCoverage.totalRequired}`
                    : "0/42"}
                </span>
              </div>

              <div className="h-9 w-full rounded-2xl bg-[#E5E7EB] overflow-hidden p-1">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{
                    width: `${Math.min(100, courseCoverage?.percent ?? 0)}%`,
                  }}
                  transition={{ duration: 0.45, ease: "easeOut" }}
                  className="h-full rounded-xl bg-[#111318]"
                />
              </div>

              {selectedCourse && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      exportCourseSchedulePDF(data, selectedCourse.id)
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-black/8 text-xs font-semibold text-[#111318] hover:bg-black/5 transition-colors whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>PDF {selectedCourse.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportCourseScheduleExcel(data, selectedCourse.id)
                    }
                    className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-black/8 text-xs font-semibold text-[#111318] hover:bg-black/5 transition-colors whitespace-nowrap"
                  >
                    <FileSpreadsheet
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    <span>Excel</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Quick Teacher Download Card */}
          <div className="rounded-[26px] bg-[#F6F7F9] p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[#111318]">
                  Horario por Profesor
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Descarga directa en PDF o Excel
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("/reportes")}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white border border-black/8 text-[#111318] text-[11px] font-semibold hover:bg-black/5 transition-colors shrink-0"
              >
                <span>Todos</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2.5">
              <label htmlFor="overview-quick-teacher" className="sr-only">
                Seleccionar profesor para descargar horario
              </label>
              <select
                id="overview-quick-teacher"
                value={selectedTeacher?.id ?? ""}
                onChange={(e) => setQuickTeacherId(e.target.value)}
                className="w-full min-h-[40px] rounded-xl bg-white border border-black/8 px-3 py-2 text-xs font-semibold text-[#111318] focus:border-[#111318] focus:outline-none truncate"
              >
                {data.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.role === "diferencial" ? "PIE" : "Asignatura"})
                  </option>
                ))}
              </select>

              {selectedTeacher && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportTeacherSchedulePDF(data, selectedTeacher.id)
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#111318] text-white text-xs font-semibold hover:bg-[#262932] transition-colors whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>PDF Docente</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportTeacherScheduleExcel(data, selectedTeacher.id)
                    }
                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-black/8 text-xs font-semibold text-[#111318] hover:bg-black/5 transition-colors whitespace-nowrap"
                  >
                    <FileSpreadsheet
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    <span>Excel</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Management & Local Cache Strip */}
        <div className="rounded-[26px] bg-white border border-black/8 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <HardDrive
              className="h-5 w-5 text-[#111318] shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#111318]">
                Guardado automático en caché local
              </p>
              <p className="text-xs text-[#6B7280] font-mono tabular-nums truncate">
                {formatSavedLocal(lastSavedAt)} · Sin inicio de sesión
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/profesores")}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-xs font-semibold text-[#111318] transition-colors whitespace-nowrap"
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Profesores</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/asignaturas")}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-xs font-semibold text-[#111318] transition-colors whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Asignaturas</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/jornada")}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-xs font-semibold text-[#111318] transition-colors whitespace-nowrap"
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Jornada</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
