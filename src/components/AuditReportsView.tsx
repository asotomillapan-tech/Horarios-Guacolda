import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Loader2,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import {
  DAYS_OF_WEEK,
  RuleViolation,
  SPECIALTY_LABELS,
  ScheduleDecisionEvaluation,
  SchoolData,
} from "../types/schedule";
import { LocalSnapshot } from "../utils/storage";
import {
  getClassBlocks,
  getCourseCoverageStats,
  getHomeroomTeacherForCourse,
  getTeacherAssignedBlocks,
  validateFullSchedule,
} from "../utils/schedulerRules";
import {
  exportAllCoursesPDF,
  exportAllTeachersPDF,
  exportCourseScheduleExcel,
  exportCourseSchedulePDF,
  exportSchoolWorkbookExcel,
  exportTeacherScheduleExcel,
  exportTeacherSchedulePDF,
} from "../utils/exporters";

interface AuditReportsViewProps {
  data: SchoolData;
  violations?: RuleViolation[];
  lastSavedAt: string | null;
  snapshots: LocalSnapshot[];
  onCreateSnapshot: (name: string) => void | Promise<void>;
  onRestoreSnapshot: (snapshotId: string) => void;
  onDeleteSnapshot: (snapshotId: string) => void | Promise<void>;
  onImportJson: (jsonText: string) => boolean;
  onResetDemoData: () => void;
}

const PRIORITY_LABELS: Record<string, string> = {
  resolucion_conflictos: "Resolución de conflictos normativos",
  cobertura_plan: "Completar cobertura del plan de estudios",
  cobertura_diferencial: "Reforzar acompañamiento Ed. Diferencial (PIE)",
  equilibrio_jornada: "Rebalancear carga mañana / tarde",
  sin_ajustes_urgentes: "Sin ajustes urgentes requeridos",
};

const REQUEST_CATEGORY_LABELS: Record<string, string> = {
  disponibilidad_horaria: "Cambio de disponibilidad horaria",
  permuta_bloque: "Permuta o traslado de bloque",
  co_docencia_pie: "Coordinación Ed. Diferencial (PIE)",
  jefatura_consejo: "Jefatura y Consejo de Curso",
  especialidad_tp: "Taller de Especialidad TP",
  otra_consulta: "Otra gestión administrativa",
};

function formatLocalDateTime(iso: string | null): string {
  if (!iso) return "Guardado automático activo";
  try {
    return new Date(iso).toLocaleString("es-CL", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    return "Guardado automático activo";
  }
}

export function AuditReportsView({
  data,
  violations: propViolations,
  lastSavedAt,
  snapshots,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onImportJson,
  onResetDemoData,
}: AuditReportsViewProps) {
  const navigate = useNavigate();
  const [downloadTab, setDownloadTab] = useState<"courses" | "teachers">(
    "courses"
  );
  const [teacherSearch, setTeacherSearch] = useState("");
  const [snapshotName, setSnapshotName] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Schedule Decision Evaluation state
  const [evalScope, setEvalScope] = useState<string>("all");
  const [evalLoading, setEvalLoading] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evalResult, setEvalResult] =
    useState<ScheduleDecisionEvaluation | null>(null);

  // Teacher request classification state
  const [reqTeacherId, setReqTeacherId] = useState(data.teachers[0]?.id ?? "");
  const [reqText, setReqText] = useState(
    "Solicito no tener bloques después de almuerzo los días jueves por reunión técnica, evitando chocar mi asignatura con el día de Consejo de Curso de mi jefatura."
  );
  const [reqLoading, setReqLoading] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);
  const [reqResult, setReqResult] =
    useState<ScheduleDecisionEvaluation | null>(null);

  const [confirmReset, setConfirmReset] = useState(false);

  const violations = useMemo(
    () => propViolations ?? validateFullSchedule(data),
    [propViolations, data]
  );
  const hardErrors = useMemo(
    () => violations.filter((v) => v.severity === "error"),
    [violations]
  );

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return data.teachers;
    return data.teachers.filter((t) => {
      const hr = t.homeroomCourseId
        ? data.courses.find((c) => c.id === t.homeroomCourseId)?.name ?? ""
        : "";
      return (
        t.name.toLowerCase().includes(q) ||
        hr.toLowerCase().includes(q) ||
        (t.role === "diferencial" &&
          "educación educacion diferencial pie".includes(q))
      );
    });
  }, [data.teachers, data.courses, teacherSearch]);

  const effectiveEvalScope =
    evalScope === "all" || data.courses.some((c) => c.id === evalScope)
      ? evalScope
      : "all";

  const buildScheduleSummaryPayload = () => {
    const classBlocks = getClassBlocks(data.blocks);
    const lateBlockIds = new Set(classBlocks.slice(-2).map((b) => b.id));

    const targetCourses =
      effectiveEvalScope === "all"
        ? data.courses
        : data.courses.filter((c) => c.id === effectiveEvalScope);

    const courseSummaries = targetCourses.map((course) => {
      const cov = getCourseCoverageStats(data, course.id);
      const courseEntries = data.entries.filter(
        (e) => e.courseId === course.id
      );
      const lateCoreCount = courseEntries.filter((e) => {
        const subj = data.subjects.find((s) => s.id === e.subjectId);
        return (
          lateBlockIds.has(e.blockId) &&
          subj &&
          (subj.code === "MAT" ||
            subj.code === "LEN" ||
            subj.code === "BIO" ||
            subj.code === "FIS" ||
            subj.code === "QUI" ||
            subj.code === "CCP")
        );
      }).length;

      const byDay = DAYS_OF_WEEK.map((d) => ({
        dia: d.label,
        bloques: courseEntries
          .filter((e) => e.day === d.id)
          .map((e) => {
            const b = data.blocks.find((bl) => bl.id === e.blockId);
            const s = data.subjects.find((su) => su.id === e.subjectId);
            const t = data.teachers.find((te) => te.id === e.teacherId);
            const p = e.supportTeacherId
              ? data.teachers.find((te) => te.id === e.supportTeacherId)
              : undefined;
            return {
              bloque: b?.label ?? e.blockId,
              hrs_ped: b?.pedagogicalHours ?? 2,
              asignatura: s?.name ?? e.subjectId,
              titular: t?.name ?? e.teacherId,
              acompanamiento_pie: p?.name ?? null,
            };
          }),
      }));

      return {
        curso: course.name,
        especialidad: SPECIALTY_LABELS[course.specialty],
        cobertura_horas_pedagogicas: `${cov.totalAssigned}/${cov.totalRequired} hrs (${cov.percent}%)`,
        bloques_con_acompanamiento_pie: cov.totalSupported,
        bloques_troncales_tarde: lateCoreCount,
        distribucion_semanal: byDay,
      };
    });

    const teacherLoads = data.teachers.map((t) => ({
      docente: t.name,
      rol: t.role === "diferencial" ? "Educación Diferencial" : "Asignatura",
      asignados: getTeacherAssignedBlocks(data.entries, t.id).length,
      maximo: t.maxWeeklyBlocks,
      dias_disponibles: DAYS_OF_WEEK.filter(
        (d) => (t.availability[d.id]?.length ?? 0) > 0
      ).length,
    }));

    return {
      conflictos_normativos_activos: hardErrors.map((e) => e.message),
      total_conflictos_normativos: hardErrors.length,
      cursos: courseSummaries,
      carga_docente: teacherLoads,
    };
  };

  const handleEvaluateSchedule = async () => {
    setEvalLoading(true);
    setEvalError(null);
    try {
      const scopeCourse = data.courses.find((c) => c.id === effectiveEvalScope);
      const scopeLabel = scopeCourse
        ? `${scopeCourse.name} (${SPECIALTY_LABELS[scopeCourse.specialty]})`
        : "Establecimiento completo (1º a 4º Medio)";

      const response = await fetch("/api/decisions/evaluate-schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scopeLabel,
          summary: buildScheduleSummaryPayload(),
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error || "Error al ejecutar la evaluación.");
      }
      setEvalResult(json as ScheduleDecisionEvaluation);
    } catch (err: unknown) {
      setEvalError(
        err instanceof Error
          ? err.message
          : "No se pudo conectar con el servicio de evaluación."
      );
    } finally {
      setEvalLoading(false);
    }
  };

  const handleEvaluateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqText.trim()) return;
    setReqLoading(true);
    setReqError(null);
    try {
      const teacher = data.teachers.find((t) => t.id === reqTeacherId);
      const assigned = teacher
        ? getTeacherAssignedBlocks(data.entries, teacher.id).length
        : 0;

      const response = await fetch("/api/decisions/evaluate-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherName: teacher?.name ?? "Docente",
          teacherRole: teacher?.role ?? "asignatura",
          requestText: reqText,
          scheduleContext: {
            es_profesor_jefe: Boolean(teacher?.homeroomCourseId),
            jefatura: teacher?.homeroomCourseId ?? null,
            bloques_asignados: assigned,
            max_bloques: teacher?.maxWeeklyBlocks ?? 16,
          },
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error || "Error al clasificar la solicitud.");
      }
      setReqResult(json as ScheduleDecisionEvaluation);
    } catch (err: unknown) {
      setReqError(
        err instanceof Error
          ? err.message
          : "No se pudo clasificar la solicitud."
      );
    } finally {
      setReqLoading(false);
    }
  };

  const handleDownloadJsonBackup = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Respaldo_Horarios_Guacolda_${data.academicYear}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleSaveSnapshotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onCreateSnapshot(snapshotName);
    setSnapshotName("");
  };

  const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      setImportError(
        "El archivo de respaldo supera el límite máximo permitido de 5 MB."
      );
      e.target.value = "";
      return;
    }
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <div className="space-y-7">
      {/* 1. Primary Hub: Download Schedules per Course and per Teacher */}
      <section className="rounded-[28px] bg-white border border-black/8 p-5 sm:p-7 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/6 pb-5">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#111318]">
              Descarga de Horarios por Curso y por Profesor
            </h2>
            <p className="text-xs sm:text-sm text-[#6B7280]">
              Genera archivos PDF listos para imprimir o planillas Excel (.xlsx)
              individuales por cada curso o docente, directamente desde tu
              navegador.
            </p>
          </div>

          {/* Batch Institutional Downloads */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportAllCoursesPDF(data)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-black/10 text-xs font-semibold text-[#111318] hover:bg-[#F6F7F9] transition-colors whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Todos los cursos (PDF)</span>
            </button>
            <button
              type="button"
              onClick={() => exportAllTeachersPDF(data)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-black/10 text-xs font-semibold text-[#111318] hover:bg-[#F6F7F9] transition-colors whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Todos los profesores (PDF)</span>
            </button>
            <button
              type="button"
              onClick={() => exportSchoolWorkbookExcel(data)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#111318] text-white text-xs font-semibold hover:bg-[#262932] transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Libro Consolidado Excel</span>
            </button>
          </div>
        </div>

        {/* Mode Switcher: Por Curso vs Por Profesor */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Tipo de horario a descargar"
            className="inline-flex items-center p-1 rounded-2xl bg-[#F3F4F6]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={downloadTab === "courses"}
              onClick={() => setDownloadTab("courses")}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                downloadTab === "courses"
                  ? "bg-[#111318] text-white"
                  : "text-[#4B5563] hover:text-[#111318]"
              }`}
            >
              Por Curso ({data.courses.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={downloadTab === "teachers"}
              onClick={() => setDownloadTab("teachers")}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                downloadTab === "teachers"
                  ? "bg-[#111318] text-white"
                  : "text-[#4B5563] hover:text-[#111318]"
              }`}
            >
              Por Profesor ({data.teachers.length})
            </button>
          </div>

          {downloadTab === "teachers" && (
            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#9CA3AF]"
                aria-hidden="true"
              />
              <label htmlFor="report-teacher-search" className="sr-only">
                Buscar profesor para descargar horario
              </label>
              <input
                id="report-teacher-search"
                type="search"
                value={teacherSearch}
                onChange={(e) => setTeacherSearch(e.target.value)}
                placeholder="Buscar profesor o jefatura..."
                className="w-full min-h-[38px] rounded-xl bg-[#F6F7F9] border border-transparent focus:border-[#111318]/25 focus:bg-white pl-9 pr-3 py-1.5 text-xs text-[#111318] placeholder:text-[#9CA3AF] focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Courses Download Directory */}
        {downloadTab === "courses" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.courses.map((course) => {
              const homeroom = getHomeroomTeacherForCourse(
                data.teachers,
                course.id
              );
              const cov = getCourseCoverageStats(data, course.id);
              return (
                <div
                  key={course.id}
                  className="rounded-2xl bg-[#F6F7F9] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="font-display text-sm font-bold text-[#111318] truncate">
                        {course.name}
                      </p>
                      <span className="font-mono text-[11px] font-semibold text-[#6B7280] tabular-nums shrink-0">
                        {cov.totalAssigned}/{cov.totalRequired}h
                      </span>
                    </div>
                    <p className="text-xs text-[#6B7280] truncate mt-0.5">
                      {SPECIALTY_LABELS[course.specialty]} · Jefe:{" "}
                      {homeroom?.name ?? "Sin asignar"}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/horarios?course=${encodeURIComponent(course.id)}`
                        )
                      }
                      aria-label={`Abrir horario de ${course.name}`}
                      className="inline-flex items-center justify-center h-9 w-9 rounded-xl bg-white border border-black/8 text-[#6B7280] hover:text-[#111318] transition-colors"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => exportCourseSchedulePDF(data, course.id)}
                      aria-label={`Descargar horario de ${course.name} en PDF`}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-[#111318] text-white text-xs font-semibold hover:bg-[#262932] transition-colors whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportCourseScheduleExcel(data, course.id)}
                      aria-label={`Descargar horario de ${course.name} en Excel`}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-black/8 text-xs font-semibold text-[#111318] hover:bg-black/5 transition-colors whitespace-nowrap"
                    >
                      <FileSpreadsheet
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      <span>Excel</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Teachers Download Directory */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredTeachers.length === 0 ? (
              <p className="md:col-span-2 text-xs text-[#6B7280] text-center py-6 bg-[#F6F7F9] rounded-2xl">
                No se encontraron docentes que coincidan con &ldquo;
                {teacherSearch}&rdquo;.
              </p>
            ) : (
              filteredTeachers.map((teacher) => {
                const assigned = getTeacherAssignedBlocks(
                  data.entries,
                  teacher.id
                );
                const homeroom = teacher.homeroomCourseId
                  ? data.courses.find((c) => c.id === teacher.homeroomCourseId)
                  : undefined;
                return (
                  <div
                    key={teacher.id}
                    className="rounded-2xl bg-[#F6F7F9] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="font-display text-sm font-bold text-[#111318] truncate">
                          {teacher.name}
                        </p>
                        <span className="font-mono text-[11px] font-semibold text-[#6B7280] tabular-nums shrink-0">
                          {assigned.length}/{teacher.maxWeeklyBlocks} blq.
                        </span>
                      </div>
                      <p className="text-xs text-[#6B7280] truncate mt-0.5">
                        {teacher.role === "diferencial"
                          ? "Educación Diferencial (PIE)"
                          : "Profesor de Asignatura"}
                        {homeroom ? ` · Jefatura ${homeroom.name}` : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/horarios?teacher=${encodeURIComponent(teacher.id)}`
                          )
                        }
                        aria-label={`Abrir horario de ${teacher.name}`}
                        className="inline-flex items-center justify-center h-9 w-9 rounded-xl bg-white border border-black/8 text-[#6B7280] hover:text-[#111318] transition-colors"
                      >
                        <ExternalLink
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportTeacherSchedulePDF(data, teacher.id)
                        }
                        aria-label={`Descargar horario de ${teacher.name} en PDF`}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-[#111318] text-white text-xs font-semibold hover:bg-[#262932] transition-colors whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportTeacherScheduleExcel(data, teacher.id)
                        }
                        aria-label={`Descargar horario de ${teacher.name} en Excel`}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-black/8 text-xs font-semibold text-[#111318] hover:bg-black/5 transition-colors whitespace-nowrap"
                      >
                        <FileSpreadsheet
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span>Excel</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>

      {/* 2. Local Cache Storage & Named Snapshots */}
      <section className="rounded-[28px] bg-white border border-black/8 p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/6 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-[#111318]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#111318]">
                Caché Local y Copias de Respaldo en este Dispositivo
              </h2>
            </div>
            <p className="text-xs text-[#6B7280]">
              Todos los cambios se guardan automáticamente en la memoria local
              del navegador (sin cuentas ni conexión externa). Último guardado:{" "}
              <strong className="font-mono font-semibold text-[#111318] tabular-nums">
                {formatLocalDateTime(lastSavedAt)}
              </strong>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
              aria-label="Seleccionar archivo JSON de respaldo local"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs font-semibold text-[#111318] bg-white border border-black/10 rounded-xl hover:bg-[#F6F7F9] whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Importar JSON</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJsonBackup}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs font-semibold text-[#111318] bg-white border border-black/10 rounded-xl hover:bg-[#F6F7F9] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Exportar JSON</span>
            </button>

            {confirmReset ? (
              <span className="inline-flex items-center gap-2 text-xs pl-1">
                <button
                  type="button"
                  onClick={() => {
                    onResetDemoData();
                    setConfirmReset(false);
                  }}
                  className="font-semibold text-[#B91C1C] hover:underline"
                >
                  Confirmar reinicio
                </button>
                <span className="text-black/20">/</span>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-[#6B7280] hover:text-[#111318]"
                >
                  Cancelar
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs font-semibold text-[#6B7280] border border-black/8 rounded-xl hover:bg-[#F6F7F9] hover:text-[#111318] whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Restaurar datos base</span>
              </button>
            )}
          </div>
        </div>

        {importError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-[#FECACA] bg-[#FDF2F2] px-4 py-3 text-xs text-[#991B1B]"
          >
            <AlertCircle
              className="h-4 w-4 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{importError}</span>
          </div>
        )}

        <form
          onSubmit={handleSaveSnapshotSubmit}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
        >
          <label htmlFor="local-snapshot-name" className="sr-only">
            Nombre de la copia local
          </label>
          <input
            id="local-snapshot-name"
            type="text"
            value={snapshotName}
            onChange={(e) => setSnapshotName(e.target.value)}
            placeholder="Ej. Horario Definitivo Marzo 2026 (opcional)"
            className="flex-1 min-h-[42px] rounded-xl border border-black/10 bg-[#F6F7F9] focus:bg-white px-3.5 py-2 text-sm text-[#111318] placeholder:text-[#9CA3AF] focus:border-[#111318] focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-[#111318] rounded-xl hover:bg-[#262932] transition-colors whitespace-nowrap"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>Guardar copia local</span>
          </button>
        </form>

        {snapshots.length > 0 ? (
          <div className="divide-y divide-black/6 border border-black/8 rounded-2xl overflow-hidden">
            {snapshots.map((snap) => (
              <div
                key={snap.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-[#FAFAFB]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111318] truncate">
                    {snap.name}
                  </p>
                  <p className="text-xs text-[#6B7280] font-mono tabular-nums mt-0.5">
                    {formatLocalDateTime(snap.savedAt)} · {snap.courseCount}{" "}
                    cursos · {snap.entryCount} bloques
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRestoreSnapshot(snap.id)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-semibold text-[#111318] bg-[#F3F4F6] rounded-xl hover:bg-[#E5E7EB] whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Restaurar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSnapshot(snap.id)}
                    aria-label={`Eliminar copia local ${snap.name}`}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center text-[#9CA3AF] hover:text-[#B91C1C] hover:bg-[#FDF2F2] rounded-xl transition-colors"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#6B7280] bg-[#F6F7F9] rounded-2xl px-4 py-3">
            Aún no hay copias locales con nombre. Guarda una versión antes de
            realizar cambios importantes para volver atrás en un clic.
          </p>
        )}
      </section>

      {/* 3. Optional Calibrated Schedule Quality Audit */}
      <section className="rounded-[28px] bg-white border border-black/8 p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-black/6 pb-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#111318]">
              Evaluación Pedagógica Calibrada del Horario
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Evalúa equilibrio cognitivo, cobertura de Educación Diferencial y
              sostenibilidad de la carga docente.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="eval-scope" className="sr-only">
              Alcance de evaluación
            </label>
            <select
              id="eval-scope"
              value={effectiveEvalScope}
              onChange={(e) => setEvalScope(e.target.value)}
              className="min-h-[38px] rounded-xl border border-black/10 bg-[#F6F7F9] px-3 py-2 text-xs font-medium text-[#111318]"
            >
              <option value="all">
                Establecimiento completo ({data.courses.length} cursos)
              </option>
              {data.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {SPECIALTY_LABELS[c.specialty]}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={evalLoading}
              onClick={handleEvaluateSchedule}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 text-xs font-semibold text-white bg-[#111318] rounded-xl hover:bg-[#262932] disabled:opacity-55 whitespace-nowrap"
            >
              {evalLoading ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {evalLoading ? "Evaluando..." : "Evaluar calidad del horario"}
              </span>
            </button>
          </div>
        </div>

        {evalError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-[#FECACA] bg-[#FDF2F2] px-4 py-3 text-xs text-[#991B1B]"
          >
            <AlertCircle
              className="h-4 w-4 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{evalError}</span>
          </div>
        )}

        {evalResult ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-3">
              <h3 className="text-xs font-bold text-[#4B5563]">
                Verificaciones Sí / No Calibradas
              </h3>
              {[
                {
                  key: "apto_publicacion",
                  label: "Apto para publicación oficial",
                },
                {
                  key: "cumple_equilibrio_cognitivo",
                  label: "Equilibrio cognitivo mañana / tarde",
                },
                {
                  key: "cobertura_pie_adecuada",
                  label: "Cobertura pertinente de Ed. Diferencial (PIE)",
                },
              ].map((item) => {
                const ans = evalResult.answers[item.key];
                if (!ans || ans.type !== "noul") return null;
                const pct = Math.round(ans.noul * 100);
                const conf = Math.round(ans.confidence * 100);
                const passed = ans.noul >= 0.5;
                return (
                  <div
                    key={item.key}
                    className="border border-black/8 rounded-2xl p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#111318]">
                        {item.label}
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          passed ? "text-[#14532D]" : "text-[#92400E]"
                        }`}
                      >
                        {passed ? "Sí" : "No"} · {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[#F3F4F6] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          passed ? "bg-[#16A34A]" : "bg-[#D97706]"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-[#6B7280] font-mono tabular-nums">
                      Confianza calibrada: {conf}%
                    </p>
                  </div>
                );
              })}

              {evalResult.answers.prioridad_ajuste?.type === "choice" && (
                <div className="border border-black/8 rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#4B5563]">
                      Prioridad de gestión sugerida
                    </span>
                    <span className="font-mono text-[11px] text-[#6B7280] tabular-nums">
                      Confianza{" "}
                      {Math.round(
                        evalResult.answers.prioridad_ajuste.confidence * 100
                      )}
                      %
                    </span>
                  </div>
                  <p className="text-xs font-bold text-[#111318]">
                    {PRIORITY_LABELS[
                      evalResult.answers.prioridad_ajuste.choice
                    ] ?? evalResult.answers.prioridad_ajuste.choice}
                  </p>
                  <div className="space-y-1 pt-1">
                    {Object.entries(
                      evalResult.answers.prioridad_ajuste.probabilities
                    )
                      .sort(([, a], [, b]) => b - a)
                      .slice(0, 3)
                      .map(([k, prob]) => (
                        <div
                          key={k}
                          className="flex items-center justify-between text-[11px] text-[#6B7280]"
                        >
                          <span className="truncate">
                            {PRIORITY_LABELS[k] ?? k}
                          </span>
                          <span className="font-mono tabular-nums">
                            {Math.round(prob * 100)}%
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 space-y-4">
              <h3 className="text-xs font-bold text-[#4B5563]">
                Rúbricas Calibradas de Calidad (escala 0 a 4)
              </h3>
              {[
                {
                  key: "calidad_pedagogica",
                  title: "Calidad pedagógica global",
                },
                {
                  key: "bienestar_docente",
                  title: "Sostenibilidad y bienestar docente",
                },
              ].map((rubricItem) => {
                const ans = evalResult.answers[rubricItem.key];
                if (!ans || ans.type !== "score") return null;
                const levels = evalResult.rubrics[rubricItem.key] ?? [];
                const topIndex = Number(
                  Object.entries(ans.probabilities).sort(
                    ([, a], [, b]) => b - a
                  )[0]?.[0] ?? Math.round(ans.score)
                );
                return (
                  <div
                    key={rubricItem.key}
                    className="border border-black/8 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-[#111318]">
                        {rubricItem.title}
                      </span>
                      <span className="font-mono text-sm font-bold text-[#111318] tabular-nums">
                        {ans.score.toFixed(2)} /{" "}
                        {Math.max(1, levels.length - 1)}
                      </span>
                    </div>
                    <ol className="space-y-1.5">
                      {levels.map((desc, idx) => {
                        const prob = ans.probabilities[String(idx)] ?? 0;
                        const isTop = idx === topIndex;
                        return (
                          <li
                            key={idx}
                            className={`flex items-start justify-between gap-3 text-xs px-2.5 py-1.5 rounded-xl ${
                              isTop
                                ? "bg-[#F3F4F6] text-[#111318] font-medium"
                                : "text-[#6B7280]"
                            }`}
                          >
                            <span>
                              <span className="font-mono mr-1.5">{idx}.</span>
                              {desc}
                            </span>
                            <span className="font-mono tabular-nums shrink-0">
                              {Math.round(prob * 100)}%
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="text-xs text-[#6B7280] py-4 text-center bg-[#F6F7F9] rounded-2xl">
            Selecciona el alcance y presiona{" "}
            <strong className="font-semibold text-[#111318]">
              Evaluar calidad del horario
            </strong>{" "}
            para obtener puntuaciones calibradas de equilibrio cognitivo,
            cobertura PIE y bienestar docente.
          </div>
        )}
      </section>

      {/* 4. Optional Teacher Request Triage */}
      <section className="rounded-[28px] bg-white border border-black/8 p-5 sm:p-7 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#111318]">
            Clasificador de Solicitudes y Restricciones Docentes
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Clasifica rápidamente una solicitud de cambio horario, detecta si
            afecta disponibilidad o jefatura y estima su impacto operativo.
          </p>
        </div>

        <form onSubmit={handleEvaluateRequest} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4">
              <label
                htmlFor="req-teacher-select"
                className="block text-xs font-semibold text-[#4B5563] mb-1"
              >
                Docente solicitante
              </label>
              <select
                id="req-teacher-select"
                value={reqTeacherId}
                onChange={(e) => setReqTeacherId(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-black/10 bg-[#F6F7F9] px-3 py-2 text-xs text-[#111318]"
              >
                {data.teachers.map((t) => {
                  const hrName = t.homeroomCourseId
                    ? data.courses.find((c) => c.id === t.homeroomCourseId)
                        ?.name ?? t.homeroomCourseId
                    : null;
                  return (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {hrName ? ` (Jefatura ${hrName})` : ""}
                    </option>
                  );
                })}
              </select>
            </div>
            <div className="md:col-span-8">
              <label
                htmlFor="req-text-input"
                className="block text-xs font-semibold text-[#4B5563] mb-1"
              >
                Detalle de la solicitud o restricción
              </label>
              <div className="flex gap-2">
                <input
                  id="req-text-input"
                  type="text"
                  value={reqText}
                  onChange={(e) => setReqText(e.target.value)}
                  placeholder="Ej. Necesito liberar el bloque 5 del miércoles para taller de especialidad..."
                  className="flex-1 min-h-[40px] rounded-xl border border-black/10 bg-[#F6F7F9] focus:bg-white px-3 py-2 text-xs text-[#111318] focus:border-[#111318] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={reqLoading || !reqText.trim()}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#111318] rounded-xl hover:bg-[#262932] disabled:opacity-55 whitespace-nowrap"
                >
                  {reqLoading ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Clasificar</span>
                </button>
              </div>
            </div>
          </div>
        </form>

        {reqError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-[#FECACA] bg-[#FDF2F2] px-4 py-3 text-xs text-[#991B1B]"
          >
            <AlertCircle
              className="h-4 w-4 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{reqError}</span>
          </div>
        )}

        {reqResult && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-black/6">
            {reqResult.answers.categoria_solicitud?.type === "choice" && (
              <div className="border border-black/8 rounded-2xl p-3">
                <p className="text-[11px] text-[#6B7280]">Categoría asignada</p>
                <p className="text-xs font-bold text-[#111318] mt-1">
                  {REQUEST_CATEGORY_LABELS[
                    reqResult.answers.categoria_solicitud.choice
                  ] ?? reqResult.answers.categoria_solicitud.choice}
                </p>
                <p className="font-mono text-[11px] text-[#6B7280] tabular-nums mt-1">
                  Confianza{" "}
                  {Math.round(
                    reqResult.answers.categoria_solicitud.confidence * 100
                  )}
                  %
                </p>
              </div>
            )}

            {reqResult.answers.requiere_cambio_disponibilidad?.type ===
              "noul" && (
              <div className="border border-black/8 rounded-2xl p-3">
                <p className="text-[11px] text-[#6B7280]">
                  ¿Modifica disponibilidad?
                </p>
                <p className="text-xs font-bold text-[#111318] mt-1">
                  {reqResult.answers.requiere_cambio_disponibilidad.noul >= 0.5
                    ? "Sí requiere ajuste"
                    : "No requiere cambio"}
                </p>
                <p className="font-mono text-[11px] text-[#6B7280] tabular-nums mt-1">
                  P(sí) ={" "}
                  {Math.round(
                    reqResult.answers.requiere_cambio_disponibilidad.noul * 100
                  )}
                  %
                </p>
              </div>
            )}

            {reqResult.answers.afecta_regla_jefatura?.type === "noul" && (
              <div className="border border-black/8 rounded-2xl p-3">
                <p className="text-[11px] text-[#6B7280]">
                  ¿Involucra regla de jefatura?
                </p>
                <p className="text-xs font-bold text-[#111318] mt-1">
                  {reqResult.answers.afecta_regla_jefatura.noul >= 0.5
                    ? "Sí — verificar Consejo"
                    : "No afecta jefatura"}
                </p>
                <p className="font-mono text-[11px] text-[#6B7280] tabular-nums mt-1">
                  P(sí) ={" "}
                  {Math.round(
                    reqResult.answers.afecta_regla_jefatura.noul * 100
                  )}
                  %
                </p>
              </div>
            )}

            {reqResult.answers.impacto_operativo?.type === "score" && (
              <div className="border border-black/8 rounded-2xl p-3">
                <p className="text-[11px] text-[#6B7280]">
                  Impacto operativo (0 a 4)
                </p>
                <p className="font-mono text-sm font-bold text-[#111318] tabular-nums mt-1">
                  {reqResult.answers.impacto_operativo.score.toFixed(2)} / 4
                </p>
                <p className="text-[11px] text-[#6B7280] mt-1 line-clamp-2">
                  {
                    reqResult.rubrics.impacto_operativo?.[
                      Math.round(reqResult.answers.impacto_operativo.score)
                    ]
                  }
                </p>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
