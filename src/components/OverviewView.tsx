import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  UserCheck,
  UserCog,
  Users,
} from "lucide-react";
import {
  DAYS_OF_WEEK,
  DayOfWeek,
  SPECIALTY_LABELS,
  SchoolData,
  SpecialtyType,
  Teacher,
} from "../types/schedule";
import {
  AttendanceRecord,
  GradeRecord,
  Student,
  TursoDatabaseStatus,
} from "../types/academic";
import {
  getCourseCoverageStats,
  getSortedBlocks,
  getTeacherAssignedBlocks,
  isTeacherAvailable,
} from "../utils/schedulerRules";
import {
  CHILEAN_PASSING_GRADE,
  computeAverage,
  formatChileanGrade,
  getGradeTone,
} from "../utils/gradebook";
import {
  computeAttendanceStats,
  getTeacherTeachingScopes,
} from "../utils/rbac";

interface OverviewViewProps {
  data: SchoolData;
  isDirective: boolean;
  linkedTeacher: Teacher | null;
  students: Student[];
  grades: GradeRecord[];
  attendance: AttendanceRecord[];
  dbStatus: TursoDatabaseStatus | null;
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

function getDefaultWeekday(): DayOfWeek {
  const jsDay = new Date().getDay();
  const map: Record<number, DayOfWeek> = {
    1: "lunes",
    2: "martes",
    3: "miercoles",
    4: "jueves",
    5: "viernes",
  };
  return map[jsDay] ?? "lunes";
}

function chipClassesForTone(tone: ReturnType<typeof getGradeTone>): string {
  switch (tone) {
    case "excellent":
      return "bg-[#DCFCE7] text-[#14532D]";
    case "good":
      return "bg-[#ECFCCB] text-[#365314]";
    case "passing":
      return "bg-[#ECEEF2] text-[#374151]";
    case "failing":
      return "bg-[#FEE2E2] text-[#991B1B]";
    default:
      return "bg-[#F3F4F6] text-[#9CA3AF]";
  }
}

function BentoMotif({ motif }: { motif: "pie" | "bars" | "cross" | "arc" | "orbit" }) {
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

export function OverviewView({
  data,
  isDirective,
  linkedTeacher,
  students,
  grades,
  attendance,
  dbStatus,
}: OverviewViewProps) {
  const navigate = useNavigate();
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(() =>
    getDefaultWeekday()
  );
  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    data.courses[0]?.id ?? ""
  );

  const selectedCourse =
    data.courses.find((c) => c.id === selectedCourseId) ?? data.courses[0];

  const sortedBlocks = useMemo(
    () => getSortedBlocks(data.blocks),
    [data.blocks]
  );

  const courseCoverage = useMemo(
    () =>
      selectedCourse
        ? getCourseCoverageStats(data, selectedCourse.id)
        : null,
    [data, selectedCourse]
  );

  const nowTimeLabel = new Date().toLocaleTimeString("es-CL", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  // --- DIRECTIVE METRICS ---
  const allScores = useMemo(() => grades.map((g) => g.score), [grades]);
  const schoolAverage = useMemo(() => computeAverage(allScores), [allScores]);

  const schoolAttendance = useMemo(
    () => computeAttendanceStats(attendance),
    [attendance]
  );

  const schoolPassFail = useMemo(() => {
    const activeStudents = students.filter((s) => s.status === "activo");
    let evaluated = 0;
    let passing = 0;
    for (const st of activeStudents) {
      const stScores = grades
        .filter((g) => g.studentId === st.id)
        .map((g) => g.score);
      const avg = computeAverage(stScores);
      if (avg !== null) {
        evaluated++;
        if (avg >= CHILEAN_PASSING_GRADE) passing++;
      }
    }
    const passRate =
      evaluated > 0 ? Math.round((passing / evaluated) * 1000) / 10 : null;
    const failRate =
      evaluated > 0
        ? Math.round(((evaluated - passing) / evaluated) * 1000) / 10
        : null;
    return {
      evaluated,
      passing,
      failing: evaluated - passing,
      passRate,
      failRate,
    };
  }, [students, grades]);

  const previewGradeChips = useMemo(() => {
    const courseGrades = selectedCourse
      ? grades.filter((g) => g.courseId === selectedCourse.id)
      : grades;
    const source = courseGrades.length >= 6 ? courseGrades : grades;
    return source.slice(0, 15);
  }, [grades, selectedCourse]);

  const courseAverage = useMemo(() => {
    if (!selectedCourse) return schoolAverage;
    const scores = grades
      .filter((g) => g.courseId === selectedCourse.id)
      .map((g) => g.score);
    return computeAverage(scores) ?? schoolAverage;
  }, [grades, selectedCourse, schoolAverage]);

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
      const courseIds = new Set(matchingCourses.map((c) => c.id));
      const studentCount = students.filter(
        (s) => s.status === "activo" && courseIds.has(s.courseId)
      ).length;
      return {
        ...spec,
        courses: matchingCourses,
        firstCourseId: matchingCourses[0]?.id ?? data.courses[0]?.id ?? "",
        studentCount,
      };
    });
  }, [data.courses, students]);

  // --- TEACHER-SCOPED METRICS ---
  const teacherScopes = useMemo(
    () => (linkedTeacher ? getTeacherTeachingScopes(linkedTeacher, data) : []),
    [linkedTeacher, data]
  );

  const teacherAssignedBlocks = useMemo(
    () =>
      linkedTeacher
        ? getTeacherAssignedBlocks(data.entries, linkedTeacher.id)
        : [],
    [data.entries, linkedTeacher]
  );

  const homeroomCourse = useMemo(
    () =>
      linkedTeacher?.homeroomCourseId
        ? data.courses.find((c) => c.id === linkedTeacher.homeroomCourseId) ??
          null
        : null,
    [data.courses, linkedTeacher]
  );

  const homeroomStudentCount = useMemo(
    () =>
      homeroomCourse
        ? students.filter(
            (s) => s.status === "activo" && s.courseId === homeroomCourse.id
          ).length
        : 0,
    [students, homeroomCourse]
  );

  const teacherClassPairs = useMemo(() => {
    if (!linkedTeacher) return [];
    const pairs: Array<{
      courseId: string;
      subjectId: string;
      isPieSupport: boolean;
    }> = [];
    for (const sc of teacherScopes) {
      for (const subjectId of sc.subjectIds) {
        const isPieSupport =
          linkedTeacher.role === "diferencial" ||
          data.entries.some(
            (e) =>
              e.courseId === sc.courseId &&
              e.subjectId === subjectId &&
              e.supportTeacherId === linkedTeacher.id
          );
        pairs.push({ courseId: sc.courseId, subjectId, isPieSupport });
      }
    }
    return pairs;
  }, [teacherScopes, linkedTeacher, data.entries]);

  const teacherScopeSet = useMemo(() => {
    const set = new Set<string>();
    for (const pair of teacherClassPairs) {
      set.add(`${pair.courseId}::${pair.subjectId}`);
    }
    return set;
  }, [teacherClassPairs]);

  const teacherGrades = useMemo(
    () =>
      grades.filter((g) => teacherScopeSet.has(`${g.courseId}::${g.subjectId}`)),
    [grades, teacherScopeSet]
  );

  const teacherAttendance = useMemo(
    () =>
      attendance.filter((a) =>
        teacherScopeSet.has(`${a.courseId}::${a.subjectId}`)
      ),
    [attendance, teacherScopeSet]
  );

  const teacherAverage = useMemo(
    () => computeAverage(teacherGrades.map((g) => g.score)),
    [teacherGrades]
  );

  const teacherAttendanceStats = useMemo(
    () => computeAttendanceStats(teacherAttendance),
    [teacherAttendance]
  );

  const teacherBentoCards = useMemo(() => {
    return teacherClassPairs.slice(0, 5).map((sc, idx) => {
      const course = data.courses.find((c) => c.id === sc.courseId);
      const subject = data.subjects.find((s) => s.id === sc.subjectId);
      const countStudents = students.filter(
        (s) => s.status === "activo" && s.courseId === sc.courseId
      ).length;
      const scopeGrades = grades
        .filter((g) => g.courseId === sc.courseId && g.subjectId === sc.subjectId)
        .map((g) => g.score);
      const avg = computeAverage(scopeGrades);
      const palette = BENTO_PALETTE[idx % BENTO_PALETTE.length];
      return {
        key: `${sc.courseId}-${sc.subjectId}`,
        courseId: sc.courseId,
        subjectId: sc.subjectId,
        courseName: course?.name ?? sc.courseId,
        subjectName: subject?.name ?? sc.subjectId,
        subjectCode: subject?.code ?? "",
        isPieSupport: sc.isPieSupport,
        countStudents,
        avg,
        ...palette,
      };
    });
  }, [teacherClassPairs, data.courses, data.subjects, students, grades]);

  // =========================================================================
  // TEACHER / PIE OVERVIEW (strictly limited to personal schedule & classes)
  // =========================================================================
  if (!isDirective) {
    if (!linkedTeacher) {
      return (
        <div className="rounded-[26px] bg-[#F6F7F9] p-8 text-center space-y-3 max-w-xl mx-auto my-8">
          <BookOpen className="h-8 w-8 text-[#6B7280] mx-auto" aria-hidden="true" />
          <h2 className="font-display text-lg font-bold text-[#111318]">
            Cuenta docente sin vinculación activa
          </h2>
          <p className="text-sm text-[#6B7280] leading-relaxed">
            Tu cuenta institucional todavía no está vinculada a un registro de
            profesor del establecimiento. Solicita a Dirección o Jefa de UTP que
            vincule tu perfil en Usuarios y Roles para ver tu horario y asignaturas.
          </p>
          <button
            type="button"
            onClick={() => navigate("/perfil")}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#111318] text-white text-xs font-semibold hover:bg-[#262932] transition-colors"
          >
            Ir a Mi Perfil
          </button>
        </div>
      );
    }

    const loadPercent =
      linkedTeacher.maxWeeklyBlocks > 0
        ? Math.min(
            100,
            Math.round(
              (teacherAssignedBlocks.length / linkedTeacher.maxWeeklyBlocks) *
                100
            )
          )
        : 0;

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Left Column: Teacher's Personal Daily Timeline */}
        <section
          aria-label="Mi jornada diaria"
          className="lg:col-span-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[#111318]">
                Mi Jornada de Hoy
              </h2>
              <p className="text-xs text-[#6B7280]">{linkedTeacher.name}</p>
            </div>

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
                        layoutId="teacher-overview-day-pill"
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

          <div className="space-y-2.5">
            {sortedBlocks.map((block, index) => {
              const entry =
                block.kind === "class"
                  ? data.entries.find(
                      (e) =>
                        e.day === selectedDay &&
                        e.blockId === block.id &&
                        (e.teacherId === linkedTeacher.id ||
                          e.supportTeacherId === linkedTeacher.id)
                    )
                  : undefined;

              const course = entry
                ? data.courses.find((c) => c.id === entry.courseId)
                : undefined;
              const subject = entry
                ? data.subjects.find((s) => s.id === entry.subjectId)
                : undefined;
              const isPieSupport =
                entry?.supportTeacherId === linkedTeacher.id;
              const available =
                block.kind === "class"
                  ? isTeacherAvailable(linkedTeacher, selectedDay, block.id)
                  : false;

              return (
                <div key={block.id} className="space-y-2">
                  {index === 1 && (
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
                    ) : entry && course && subject ? (
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/notas?course=${encodeURIComponent(
                              course.id
                            )}&subject=${encodeURIComponent(subject.id)}`
                          )
                        }
                        className="group relative flex-1 text-left rounded-2xl bg-[#F7F8FA] hover:bg-[#F1F3F6] transition-colors overflow-hidden pl-4 pr-3.5 py-3 border border-black/[0.04]"
                      >
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-[3.5px] rounded-r-full"
                          style={{
                            backgroundColor: isPieSupport
                              ? "#D97706"
                              : subject.accentColor,
                          }}
                        />

                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                              {block.startTime} – {block.endTime} ·{" "}
                              <strong className="text-[#111318]">
                                {course.name}
                              </strong>
                            </p>
                            <p className="font-display text-sm font-bold text-[#111318] mt-0.5 leading-snug truncate">
                              {subject.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 mt-1.5">
                              {entry.room && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white text-[11px] font-medium text-[#4B5563] border border-black/5">
                                  {entry.room}
                                </span>
                              )}
                              {isPieSupport && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[10px] font-semibold text-[#92400E]">
                                  <UserCheck
                                    className="h-2.5 w-2.5"
                                    aria-hidden="true"
                                  />
                                  Acompañamiento PIE
                                </span>
                              )}
                            </div>
                          </div>

                          <span className="px-2 py-0.5 rounded-md bg-white text-[10px] font-mono font-semibold text-[#525866] border border-black/5 shrink-0">
                            {subject.code}
                          </span>
                        </div>
                      </button>
                    ) : (
                      <div
                        className={`flex-1 rounded-2xl px-4 py-3 flex items-center justify-between border border-black/[0.04] ${
                          available ? "bg-[#F7F8FA]" : "bg-diagonal-hatch"
                        }`}
                      >
                        <div>
                          <p className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                            {block.startTime} – {block.endTime}
                          </p>
                          <p className="text-xs font-medium text-[#9CA3AF] mt-0.5">
                            {available ? "Bloque disponible" : "Sin asistencia"}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right Column: Assigned Classes Bento + Homeroom / Workload + Scoped Grades & Attendance */}
        <section className="lg:col-span-7 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            {teacherBentoCards.map((card) => (
              <motion.button
                key={card.key}
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                transition={{ duration: 0.15 }}
                onClick={() =>
                  navigate(
                    `/notas?course=${encodeURIComponent(
                      card.courseId
                    )}&subject=${encodeURIComponent(card.subjectId)}`
                  )
                }
                className={`relative overflow-hidden text-left rounded-[26px] p-4 sm:p-5 min-h-[144px] flex flex-col justify-between ${card.bg} ${card.text}`}
              >
                <div>
                  <p className="text-[11px] font-semibold opacity-80">
                    {card.courseName}
                    {card.isPieSupport ? " · PIE" : ""}
                  </p>
                  <h2 className="font-display text-base sm:text-[18px] font-bold leading-tight mt-1 line-clamp-2">
                    {card.subjectName}
                  </h2>
                </div>

                <div className="relative z-10 flex items-center gap-1.5 text-xs font-medium opacity-90">
                  <span className="tabular-nums">{card.countStudents} alum.</span>
                  {card.avg !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums font-semibold">
                        Prom. {formatChileanGrade(card.avg)}
                      </span>
                    </>
                  )}
                </div>

                <BentoMotif motif={card.motif} />
              </motion.button>
            ))}

            {/* Neutral summary card to open Mis Clases */}
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.985 }}
              transition={{ duration: 0.15 }}
              onClick={() => navigate("/notas")}
              className="rounded-[26px] bg-[#F3F4F6] hover:bg-[#EAECEF] transition-colors p-4 sm:p-5 min-h-[144px] flex flex-col items-center justify-center text-center"
            >
              <span className="font-display text-2xl font-bold text-[#111318]">
                ✳
              </span>
              <p className="font-display text-sm font-bold text-[#111318] mt-1.5 tabular-nums">
                {teacherClassPairs.length}{" "}
                {teacherClassPairs.length === 1
                  ? "clase asignada"
                  : "clases asignadas"}
              </p>
              <p className="text-[11px] text-[#6B7280] mt-0.5">
                Notas y asistencia
              </p>
            </motion.button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Homeroom Card (if teacher is Profesor Jefe) OR Personal Workload */}
            {homeroomCourse ? (
              <div className="rounded-[26px] bg-[#F6F7F9] p-5 flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#111318]">
                      Mi Jefatura
                    </h3>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      {homeroomCourse.name} ·{" "}
                      {SPECIALTY_LABELS[homeroomCourse.specialty]}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("/horarios?mode=homeroom")}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#111318] text-white text-[11px] font-semibold hover:bg-[#262932] transition-colors shrink-0"
                  >
                    <span>Ver horario</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-medium text-[#6B7280]">
                      {homeroomCourse.room} · {homeroomStudentCount}{" "}
                      estudiantes
                    </span>
                    <span className="font-display text-xl font-bold text-[#111318] tabular-nums">
                      {teacherAssignedBlocks.length}/
                      {linkedTeacher.maxWeeklyBlocks} blq.
                    </span>
                  </div>
                  <div className="h-8 w-full rounded-2xl bg-[#E5E7EB] overflow-hidden p-1">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${loadPercent}%` }}
                      transition={{ duration: 0.45, ease: "easeOut" }}
                      className="h-full rounded-xl bg-[#111318]"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-[26px] bg-[#F6F7F9] p-5 flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#111318]">
                      Mi Horario Semanal
                    </h3>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Bloques designados esta semana
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("/horarios")}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#111318] text-white text-[11px] font-semibold hover:bg-[#262932] transition-colors shrink-0"
                  >
                    <Calendar className="h-3 w-3" aria-hidden="true" />
                    <span>Ver</span>
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-medium text-[#6B7280]">
                      {linkedTeacher.role === "diferencial"
                        ? "Acompañamiento PIE"
                        : "Docencia de asignatura"}
                    </span>
                    <span className="font-display text-2xl font-bold text-[#111318] tabular-nums">
                      {teacherAssignedBlocks.length}/
                      {linkedTeacher.maxWeeklyBlocks}
                    </span>
                  </div>
                  <div className="h-8 w-full rounded-2xl bg-[#E5E7EB] overflow-hidden p-1">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${loadPercent}%` }}
                      transition={{ duration: 0.45, ease: "easeOut" }}
                      className="h-full rounded-xl bg-[#111318]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Teacher Scoped Grades & Attendance Preview */}
            <button
              type="button"
              onClick={() => navigate("/notas?tab=asistencia")}
              className="text-left rounded-[26px] bg-[#F6F7F9] hover:bg-[#EFEFF2] transition-colors p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-base font-bold text-[#111318]">
                    Mis Clases
                  </h3>
                  <span className="px-2 py-0.5 rounded-lg bg-[#DCFCE7] text-[#14532D] font-mono text-xs font-bold tabular-nums">
                    {formatChileanGrade(teacherAverage)}
                  </span>
                  {teacherAttendanceStats.attendanceRate !== null && (
                    <span className="px-2 py-0.5 rounded-lg bg-white text-[#111318] font-mono text-xs font-semibold tabular-nums border border-black/6">
                      {teacherAttendanceStats.attendanceRate}% asis.
                    </span>
                  )}
                </div>
                <ArrowRight
                  className="h-4 w-4 text-[#6B7280]"
                  aria-hidden="true"
                />
              </div>

              <div className="grid grid-cols-5 gap-2">
                {teacherGrades.length > 0 ? (
                  teacherGrades.slice(0, 10).map((g) => (
                    <span
                      key={g.id}
                      className={`h-8 rounded-lg flex items-center justify-center font-mono text-xs font-semibold tabular-nums ${chipClassesForTone(
                        getGradeTone(g.score)
                      )}`}
                    >
                      {formatChileanGrade(g.score)}
                    </span>
                  ))
                ) : (
                  <p className="col-span-5 text-xs text-[#6B7280] py-3 text-center">
                    Abre Mis Clases para registrar asistencia y notas.
                  </p>
                )}
              </div>
            </button>
          </div>
        </section>
      </div>
    );
  }

  // =========================================================================
  // DIRECTIVE OVERVIEW (Directora / Jefa de UTP)
  // =========================================================================
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
      {/* Left Column: Today's Schedule Timeline matching Reference 2 */}
      <section
        aria-label="Jornada diaria"
        className="lg:col-span-5 space-y-4"
      >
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
          {sortedBlocks.map((block, index) => {
            const entry =
              selectedCourse && block.kind === "class"
                ? data.entries.find(
                    (e) =>
                      e.courseId === selectedCourse.id &&
                      e.day === selectedDay &&
                      e.blockId === block.id
                  )
                : undefined;

            const subject = entry
              ? data.subjects.find((s) => s.id === entry.subjectId)
              : undefined;
            const teacher = entry
              ? data.teachers.find((t) => t.id === entry.teacherId)
              : undefined;
            const support = entry?.supportTeacherId
              ? data.teachers.find((t) => t.id === entry.supportTeacherId)
              : undefined;

            return (
              <div key={block.id} className="space-y-2">
                {index === 1 && (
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
                            <div className="flex flex-wrap items-center gap-2 mt-1.5">
                              <span className="text-xs text-[#6B7280] truncate">
                                {teacher?.name ?? "Docente por asignar"}
                              </span>
                              {entry.room && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white text-[11px] font-medium text-[#4B5563] border border-black/5">
                                  {entry.room}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span className="px-2 py-0.5 rounded-md bg-white text-[10px] font-mono font-semibold text-[#525866] border border-black/5">
                              {subject.code}
                            </span>
                            {support && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[10px] font-semibold text-[#92400E]">
                                <UserCheck
                                  className="h-2.5 w-2.5"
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
        </div>
      </section>

      {/* Right Column: Bento Specialties + 42h Progress + Grades Matrix + Directive Analytics Strip */}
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
                <span className="tabular-nums">{card.studentCount} alum.</span>
              </div>

              <BentoMotif motif={card.motif} />
            </motion.button>
          ))}

          {/* 6th Neutral Card matching Ref 2 "+11 subjects" */}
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
              Prom. liceo {formatChileanGrade(schoolAverage)} / 7,0
            </p>
          </motion.button>
        </div>

        {/* Middle Row: 42h Plan Coverage Widget + Grades Preview Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                <span>Ir</span>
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
                  className="h-full rounded-xl bg-[#111318] flex items-center justify-end pr-2.5"
                >
                  {(courseCoverage?.percent ?? 0) >= 24 && (
                    <span className="h-3.5 w-[2px] rounded-full bg-white/75" />
                  )}
                </motion.div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              navigate(
                selectedCourse
                  ? `/notas?course=${encodeURIComponent(selectedCourse.id)}`
                  : "/notas"
              )
            }
            className="text-left rounded-[26px] bg-[#F6F7F9] hover:bg-[#EFEFF2] transition-colors p-5 flex flex-col justify-between gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-base font-bold text-[#111318]">
                  Libro de Notas
                </h3>
                <span className="px-2 py-0.5 rounded-lg bg-[#DCFCE7] text-[#14532D] font-mono text-xs font-bold tabular-nums">
                  {formatChileanGrade(courseAverage)}
                </span>
              </div>
              <ArrowRight
                className="h-4 w-4 text-[#6B7280]"
                aria-hidden="true"
              />
            </div>

            <div className="grid grid-cols-5 gap-2">
              {previewGradeChips.length > 0 ? (
                previewGradeChips.map((g) => (
                  <span
                    key={g.id}
                    className={`h-8 rounded-lg flex items-center justify-center font-mono text-xs font-semibold tabular-nums ${chipClassesForTone(
                      getGradeTone(g.score)
                    )}`}
                  >
                    {formatChileanGrade(g.score)}
                  </span>
                ))
              ) : (
                <p className="col-span-5 text-xs text-[#6B7280] py-4 text-center">
                  Abre el Libro de Notas para registrar evaluaciones.
                </p>
              )}
            </div>
          </button>
        </div>

        {/* Bottom Strip: Directive Analytics + Management Modules */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-[#111318]">
              Gestión Directiva
            </h3>
            <span className="text-xs text-[#6B7280] tabular-nums">
              {dbStatus?.counts.attendance ?? attendance.length} registros de
              asistencia
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => navigate("/notas?tab=analitica")}
              className="text-left rounded-2xl bg-white border border-black/8 hover:border-black/20 transition-colors p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#14532D]">
                  Analítica Directiva
                </span>
                <BarChart3
                  className="h-4 w-4 text-[#6B7280]"
                  aria-hidden="true"
                />
              </div>
              <div>
                <p className="font-display text-sm font-bold text-[#111318] tabular-nums">
                  {schoolPassFail.passRate !== null
                    ? `${schoolPassFail.passRate}% aprob.`
                    : "Sin notas"}{" "}
                  ·{" "}
                  {schoolAttendance.attendanceRate !== null
                    ? `${schoolAttendance.attendanceRate}% asis.`
                    : "—"}
                </p>
                <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                  {schoolPassFail.failRate !== null
                    ? `${schoolPassFail.failRate}% reprob. · Por curso, ramo o docente`
                    : "Por curso, asignatura y profesor"}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate("/profesores")}
              className="text-left rounded-2xl bg-white border border-black/8 hover:border-black/20 transition-colors p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#111318]">
                  Docentes y Cursos
                </span>
                <Users className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
              </div>
              <div>
                <p className="font-display text-sm font-bold text-[#111318] tabular-nums">
                  {data.teachers.length} profesores activos
                </p>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Asignar cursos, disponibilidad y PIE
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate("/usuarios")}
              className="text-left rounded-2xl bg-white border border-black/8 hover:border-black/20 transition-colors p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#5B21B6]">
                  Usuarios y Roles
                </span>
                <UserCog
                  className="h-4 w-4 text-[#6B7280]"
                  aria-hidden="true"
                />
              </div>
              <div>
                <p className="font-display text-sm font-bold text-[#111318] tabular-nums">
                  {dbStatus?.counts.users ?? 0} perfiles en Turso
                </p>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Permisos Directiva, UTP, Docente y PIE
                </p>
              </div>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
