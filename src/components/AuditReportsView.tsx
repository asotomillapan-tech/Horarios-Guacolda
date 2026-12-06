import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Loader2,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import {
  DAYS_OF_WEEK,
  SPECIALTY_LABELS,
  ScheduleDecisionEvaluation,
  SchoolData,
} from "../types/schedule";
import { LocalSnapshot } from "../utils/storage";
import {
  getClassBlocks,
  getCourseCoverageStats,
  getTeacherAssignedBlocks,
  validateFullSchedule,
} from "../utils/schedulerRules";
import {
  exportAllCoursesPDF,
  exportAllTeachersPDF,
  exportCourseSchedulePDF,
  exportSchoolWorkbookExcel,
  exportTeacherSchedulePDF,
} from "../utils/exporters";

interface AuditReportsViewProps {
  data: SchoolData;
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
    });
  } catch {
    return "Guardado automático activo";
  }
}

export function AuditReportsView({
  data,
  lastSavedAt,
  snapshots,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onImportJson,
  onResetDemoData,
}: AuditReportsViewProps) {
  const [exportCourseId, setExportCourseId] = useState(
    data.courses[0]?.id ?? ""
  );
  const [exportTeacherId, setExportTeacherId] = useState(
    data.teachers[0]?.id ?? ""
  );
  const [snapshotName, setSnapshotName] = useState("");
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

  const violations = useMemo(() => validateFullSchedule(data), [data]);
  const hardErrors = violations.filter((v) => v.severity === "error");

  const buildScheduleSummaryPayload = () => {
    const classBlocks = getClassBlocks(data.blocks);
    const lateBlockIds = new Set(
      classBlocks.slice(-2).map((b) => b.id)
    );

    const targetCourses =
      evalScope === "all"
        ? data.courses
        : data.courses.filter((c) => c.id === evalScope);

    const courseSummaries = targetCourses.map((course) => {
      const cov = getCourseCoverageStats(data, course.id);
      const courseEntries = data.entries.filter((e) => e.courseId === course.id);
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
      const scopeCourse = data.courses.find((c) => c.id === evalScope);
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
    URL.revokeObjectURL(url);
  };

  const handleSaveSnapshotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onCreateSnapshot(snapshotName);
    setSnapshotName("");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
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
    <div className="space-y-6">
      {/* Local Device Storage & Snapshots */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-[#0E4D64]" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900">
                Guardado Local y Copias en el Dispositivo
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Todos los cambios se guardan automáticamente en la memoria local de esta tablet (sin necesidad de internet). Último guardado:{" "}
              <strong className="font-mono font-semibold text-slate-700 tabular-nums">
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
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Importar JSON</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJsonBackup}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Exportar JSON</span>
            </button>
          </div>
        </div>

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
            className="flex-1 min-h-[44px] rounded-md border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0E4D64] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]/20"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0E4D64] rounded-md hover:bg-[#0A3B4D] transition-colors whitespace-nowrap"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>Guardar copia local</span>
          </button>
        </form>

        {snapshots.length > 0 ? (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
            {snapshots.map((snap) => (
              <div
                key={snap.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {snap.name}
                  </p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                    {formatLocalDateTime(snap.savedAt)} · {snap.courseCount} cursos ·{" "}
                    {snap.entryCount} bloques
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRestoreSnapshot(snap.id)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-semibold text-[#0E4D64] bg-[#EDF5F7] border border-[#0E4D64]/20 rounded-md hover:bg-[#DFEEF2] whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Restaurar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSnapshot(snap.id)}
                    aria-label={`Eliminar copia local ${snap.name}`}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-md px-4 py-3">
            Aún no hay copias locales con nombre. Guarda una versión antes de hacer cambios importantes para poder volver atrás en un toque.
          </p>
        )}
      </section>

      {/* Export Center */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Exportación de Reportes Oficiales (PDF y Excel)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Genera documentos listos para imprimir o distribuir por curso, docente o consolidado del Liceo TP Guacolda.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadJsonBackup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Respaldo JSON</span>
            </button>
            {confirmReset ? (
              <span className="inline-flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    onResetDemoData();
                    setConfirmReset(false);
                  }}
                  className="font-semibold text-red-700 hover:underline"
                >
                  Confirmar reinicio
                </button>
                <span className="text-slate-300">/</span>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-slate-500 hover:text-slate-800"
                >
                  Cancelar
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Restaurar datos base</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Course Export */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Horario por Curso
            </h3>
            <p className="text-xs text-slate-500">
              Incluye jornada completa, asignaturas, docente titular, acompañante PIE y sala.
            </p>
            <label htmlFor="export-course-select" className="sr-only">
              Curso a exportar
            </label>
            <select
              id="export-course-select"
              value={exportCourseId}
              onChange={(e) => setExportCourseId(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            >
              {data.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {SPECIALTY_LABELS[c.specialty]}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportCourseSchedulePDF(data, exportCourseId)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:border-[#0E4D64] hover:text-[#0E4D64] transition-colors whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>PDF Curso</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportSchoolWorkbookExcel(data, { courseId: exportCourseId })
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          {/* Teacher Export */}
          <div className="space-y-3 lg:border-l lg:border-slate-200 lg:pl-6">
            <h3 className="text-sm font-semibold text-slate-900">
              Horario por Profesor
            </h3>
            <p className="text-xs text-slate-500">
              Distingue docencia titular, acompañamiento PIE y bloques sin asistencia.
            </p>
            <label htmlFor="export-teacher-select" className="sr-only">
              Profesor a exportar
            </label>
            <select
              id="export-teacher-select"
              value={exportTeacherId}
              onChange={(e) => setExportTeacherId(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            >
              {data.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.role === "diferencial" ? "PIE" : "Asignatura"})
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportTeacherSchedulePDF(data, exportTeacherId)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:border-[#0E4D64] hover:text-[#0E4D64] transition-colors whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>PDF Docente</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportSchoolWorkbookExcel(data, {
                    teacherId: exportTeacherId,
                  })
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          {/* Consolidated Institutional Reports */}
          <div className="space-y-3 lg:border-l lg:border-slate-200 lg:pl-6">
            <h3 className="text-sm font-semibold text-slate-900">
              Consolidado Institucional
            </h3>
            <p className="text-xs text-slate-500">
              Exporta todos los cursos, todos los profesores o el libro maestro multi-hoja.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => exportSchoolWorkbookExcel(data)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0E4D64] rounded-md hover:bg-[#0A3B4D] whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Libro Consolidado Excel (Multi-hoja)</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => exportAllCoursesPDF(data)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>PDF Cursos</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportAllTeachersPDF(data)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>PDF Docentes</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Calibrated Schedule Quality Audit (Gemini Decision 1) */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Evaluación Pedagógica Calibrada del Horario
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Evalúa equilibrio cognitivo, cobertura de Educación Diferencial, prioridad de ajuste y rúbricas de calidad docente.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="eval-scope" className="sr-only">
              Alcance de evaluación
            </label>
            <select
              id="eval-scope"
              value={evalScope}
              onChange={(e) => setEvalScope(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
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
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0E4D64] rounded-md hover:bg-[#0A3B4D] disabled:opacity-55 whitespace-nowrap"
            >
              {evalLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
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
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{evalError}</span>
          </div>
        )}

        {evalResult ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Yes/No Calibrated Checks */}
            <div className="lg:col-span-5 space-y-3">
              <h3 className="text-xs font-bold text-slate-700">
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
                    className="border border-slate-200 rounded-md p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-800">
                        {item.label}
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          passed ? "text-emerald-700" : "text-amber-700"
                        }`}
                      >
                        {passed ? "Sí" : "No"} · {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          passed ? "bg-emerald-600" : "bg-amber-600"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      Confianza calibrada: {conf}%
                    </p>
                  </div>
                );
              })}

              {/* Choice Routing */}
              {evalResult.answers.prioridad_ajuste?.type === "choice" && (
                <div className="border border-slate-200 rounded-md p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">
                      Prioridad de gestión sugerida
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      Confianza{" "}
                      {Math.round(
                        evalResult.answers.prioridad_ajuste.confidence * 100
                      )}
                      %
                    </span>
                  </div>
                  <p className="text-xs font-bold text-[#0E4D64]">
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
                          className="flex items-center justify-between text-[11px] text-slate-600"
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

            {/* Right: Rubric Scores */}
            <div className="lg:col-span-7 space-y-4">
              <h3 className="text-xs font-bold text-slate-700">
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
                    className="border border-slate-200 rounded-md p-4 space-y-3"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {rubricItem.title}
                      </span>
                      <span className="font-mono text-sm font-bold text-[#0E4D64] tabular-nums">
                        {ans.score.toFixed(2)} / {Math.max(1, levels.length - 1)}
                      </span>
                    </div>
                    <ol className="space-y-1.5">
                      {levels.map((desc, idx) => {
                        const prob = ans.probabilities[String(idx)] ?? 0;
                        const isTop = idx === topIndex;
                        return (
                          <li
                            key={idx}
                            className={`flex items-start justify-between gap-3 text-xs px-2.5 py-1.5 rounded ${
                              isTop
                                ? "bg-[#EDF5F7] text-[#0E4D64] font-medium"
                                : "text-slate-600"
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
          <div className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-md">
            Selecciona el alcance y presiona{" "}
            <strong className="font-semibold text-slate-700">
              Evaluar calidad del horario
            </strong>{" "}
            para obtener puntuaciones calibradas de equilibrio cognitivo, cobertura PIE y bienestar docente.
          </div>
        )}
      </section>

      {/* Calibrated Teacher Request Triage */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Clasificador de Solicitudes y Restricciones Docentes
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Clasifica rápidamente una solicitud de cambio horario, detecta si afecta disponibilidad o jefatura y estima su impacto operativo.
          </p>
        </div>

        <form onSubmit={handleEvaluateRequest} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4">
              <label
                htmlFor="req-teacher-select"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Docente solicitante
              </label>
              <select
                id="req-teacher-select"
                value={reqTeacherId}
                onChange={(e) => setReqTeacherId(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              >
                {data.teachers.map((t) => {
                  const hrName = t.homeroomCourseId
                    ? data.courses.find((c) => c.id === t.homeroomCourseId)?.name ??
                      t.homeroomCourseId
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
                className="block text-xs font-semibold text-slate-700 mb-1"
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
                  className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
                <button
                  type="submit"
                  disabled={reqLoading || !reqText.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0E4D64] rounded-md hover:bg-[#0A3B4D] disabled:opacity-55 whitespace-nowrap"
                >
                  {reqLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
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
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{reqError}</span>
          </div>
        )}

        {reqResult && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            {reqResult.answers.categoria_solicitud?.type === "choice" && (
              <div className="border border-slate-200 rounded-md p-3">
                <p className="text-[11px] text-slate-500">Categoría asignada</p>
                <p className="text-xs font-bold text-[#0E4D64] mt-1">
                  {REQUEST_CATEGORY_LABELS[
                    reqResult.answers.categoria_solicitud.choice
                  ] ?? reqResult.answers.categoria_solicitud.choice}
                </p>
                <p className="font-mono text-[11px] text-slate-500 tabular-nums mt-1">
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
              <div className="border border-slate-200 rounded-md p-3">
                <p className="text-[11px] text-slate-500">
                  ¿Modifica matriz de disponibilidad?
                </p>
                <p className="text-xs font-bold text-slate-900 mt-1">
                  {reqResult.answers.requiere_cambio_disponibilidad.noul >= 0.5
                    ? "Sí requiere ajuste"
                    : "No requiere cambio"}
                </p>
                <p className="font-mono text-[11px] text-slate-500 tabular-nums mt-1">
                  P(sí) ={" "}
                  {Math.round(
                    reqResult.answers.requiere_cambio_disponibilidad.noul * 100
                  )}
                  %
                </p>
              </div>
            )}

            {reqResult.answers.afecta_regla_jefatura?.type === "noul" && (
              <div className="border border-slate-200 rounded-md p-3">
                <p className="text-[11px] text-slate-500">
                  ¿Involucra regla de jefatura?
                </p>
                <p className="text-xs font-bold text-slate-900 mt-1">
                  {reqResult.answers.afecta_regla_jefatura.noul >= 0.5
                    ? "Sí — verificar Consejo de Curso"
                    : "No afecta jefatura"}
                </p>
                <p className="font-mono text-[11px] text-slate-500 tabular-nums mt-1">
                  P(sí) ={" "}
                  {Math.round(
                    reqResult.answers.afecta_regla_jefatura.noul * 100
                  )}
                  %
                </p>
              </div>
            )}

            {reqResult.answers.impacto_operativo?.type === "score" && (
              <div className="border border-slate-200 rounded-md p-3">
                <p className="text-[11px] text-slate-500">
                  Impacto operativo (0 a 4)
                </p>
                <p className="font-mono text-sm font-bold text-[#0E4D64] tabular-nums mt-1">
                  {reqResult.answers.impacto_operativo.score.toFixed(2)} / 4
                </p>
                <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">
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
