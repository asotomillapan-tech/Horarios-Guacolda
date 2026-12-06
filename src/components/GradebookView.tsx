import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import {
  AlertTriangle,
  CalendarCheck2,
  Check,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { SchoolData, SPECIALTY_LABELS, Teacher } from "../types/schedule";
import {
  AttendanceRecord,
  AttendanceStatus,
  GradeRecord,
  SemesterNumber,
  Student,
  StudentStatus,
} from "../types/academic";
import {
  CHILEAN_PASSING_GRADE,
  EXAM_SLOT_INDEX,
  MAX_PARTIAL_SLOTS,
  buildCourseStudentSummaries,
  buildCourseSubjectMatrix,
  computeAverage,
  formatChileanGrade,
  getGradeTone,
  normalizeChileanGrade,
  validateStudentInput,
} from "../utils/gradebook";
import {
  AnalyticsDimension,
  computeAttendanceStats,
  computeDirectiveAnalyticsByDimension,
  getTeacherTeachingScopes,
} from "../utils/rbac";
import {
  exportGradebookCourseExcel,
  exportGradebookCoursePDF,
} from "../utils/exporters";

interface GradebookViewProps {
  data: SchoolData;
  isDirective: boolean;
  linkedTeacher: Teacher | null;
  students: Student[];
  grades: GradeRecord[];
  attendance: AttendanceRecord[];
  loading: boolean;
  onUpsertGrade: (input: {
    studentId: string;
    courseId: string;
    subjectId: string;
    semester: SemesterNumber;
    slotIndex: number;
    evaluationTitle: string;
    score: number;
    isExam: boolean;
  }) => Promise<void>;
  onDeleteGrade: (input: {
    studentId: string;
    courseId: string;
    subjectId: string;
    semester: SemesterNumber;
    slotIndex: number;
  }) => Promise<void>;
  onSaveAttendanceBatch: (
    records: Array<{
      studentId: string;
      courseId: string;
      subjectId: string;
      date: string;
      status: AttendanceStatus;
      note?: string;
    }>
  ) => Promise<void>;
  onCreateStudent: (input: {
    rut: string;
    firstName: string;
    lastName: string;
    courseId: string;
    email?: string;
    guardianName?: string;
    guardianPhone?: string;
    pieSupport?: boolean;
  }) => Promise<void>;
  onUpdateStudent: (
    id: string,
    patch: Partial<{
      rut: string;
      firstName: string;
      lastName: string;
      courseId: string;
      email: string;
      guardianName: string;
      guardianPhone: string;
      pieSupport: boolean;
      status: StudentStatus;
    }>
  ) => Promise<void>;
  onDeleteStudent: (id: string) => Promise<void>;
}

type GradebookTab = "calificaciones" | "asistencia" | "alumnos" | "analitica";
type MatrixViewMode = "asignatura" | "sabana";

const ATTENDANCE_STATUS_OPTIONS: Array<{
  value: AttendanceStatus;
  short: string;
  label: string;
  activeClass: string;
}> = [
  {
    value: "presente",
    short: "P",
    label: "Presente",
    activeClass: "bg-[#111318] text-white",
  },
  {
    value: "atrasado",
    short: "T",
    label: "Atrasado",
    activeClass: "bg-[#FEF3C7] text-[#92400E] ring-1 ring-[#F59E0B]/40",
  },
  {
    value: "ausente",
    short: "A",
    label: "Ausente",
    activeClass: "bg-[#FEE2E2] text-[#991B1B] ring-1 ring-[#EF4444]/40",
  },
  {
    value: "justificado",
    short: "J",
    label: "Justificado",
    activeClass: "bg-[#E0F2FE] text-[#075985] ring-1 ring-[#0EA5E9]/40",
  },
];

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function gradeChipStyle(score: number | null | undefined): string {
  const tone = getGradeTone(score);
  switch (tone) {
    case "excellent":
      return "bg-[#DCFCE7] text-[#14532D] hover:bg-[#BBF7D0]";
    case "good":
      return "bg-[#ECFCCB] text-[#365314] hover:bg-[#D9F99D]";
    case "passing":
      return "bg-[#F1F3F5] text-[#374151] hover:bg-[#E5E7EB]";
    case "failing":
      return "bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FECACA]";
    default:
      return "bg-transparent border border-dashed border-black/12 text-[#9CA3AF] hover:border-[#111318]/40 hover:text-[#111318]";
  }
}

export function GradebookView({
  data,
  isDirective,
  linkedTeacher,
  students,
  grades,
  attendance,
  loading,
  onUpsertGrade,
  onDeleteGrade,
  onSaveAttendanceBatch,
  onCreateStudent,
  onUpdateStudent,
  onDeleteStudent,
}: GradebookViewProps) {
  const [searchParams, setSearchParams] = useSearchParams();

  const teacherScopes = useMemo(
    () => (isDirective ? [] : getTeacherTeachingScopes(linkedTeacher, data)),
    [isDirective, linkedTeacher, data]
  );

  const allowedCourses = useMemo(() => {
    if (isDirective) return data.courses;
    const allowedIds = new Set(teacherScopes.map((s) => s.courseId));
    return data.courses.filter((c) => allowedIds.has(c.id));
  }, [isDirective, data.courses, teacherScopes]);

  const allowedTabs = useMemo<ReadonlyArray<{ id: GradebookTab; label: string }>>(() => {
    if (isDirective) {
      return [
        { id: "calificaciones", label: "Calificaciones" },
        { id: "asistencia", label: "Asistencia" },
        { id: "alumnos", label: `Alumnos (${students.length})` },
        { id: "analitica", label: "Analítica Directiva" },
      ];
    }
    return [
      { id: "calificaciones", label: "Calificaciones" },
      { id: "asistencia", label: "Asistencia" },
      { id: "analitica", label: "Mi Analítica" },
    ];
  }, [isDirective, students.length]);

  const requestedTab = (searchParams.get("tab") as GradebookTab) || "calificaciones";
  const [activeTab, setActiveTab] = useState<GradebookTab>(
    allowedTabs.some((t) => t.id === requestedTab) ? requestedTab : "calificaciones"
  );

  useEffect(() => {
    if (!allowedTabs.some((t) => t.id === activeTab)) {
      setActiveTab("calificaciones");
    }
  }, [allowedTabs, activeTab]);

  const requestedCourse = searchParams.get("course");
  const [selectedCourseId, setSelectedCourseId] = useState<string>(() => {
    if (requestedCourse && allowedCourses.some((c) => c.id === requestedCourse)) {
      return requestedCourse;
    }
    return allowedCourses[0]?.id ?? "";
  });

  useEffect(() => {
    if (
      allowedCourses.length > 0 &&
      !allowedCourses.some((c) => c.id === selectedCourseId)
    ) {
      setSelectedCourseId(allowedCourses[0].id);
    }
  }, [allowedCourses, selectedCourseId]);

  const [matrixMode, setMatrixMode] = useState<MatrixViewMode>("asignatura");
  const [semester, setSemester] = useState<SemesterNumber>(1);
  const [analyticsDimension, setAnalyticsDimension] =
    useState<AnalyticsDimension>("course");

  // Course subjects derived from official requirements (and strictly filtered for teachers)
  const courseSubjects = useMemo(() => {
    if (!isDirective) {
      const scope = teacherScopes.find((s) => s.courseId === selectedCourseId);
      const allowedSubIds = new Set(scope?.subjectIds ?? []);
      return data.subjects.filter(
        (s) => allowedSubIds.has(s.id) && !s.jefaturaKind
      );
    }
    const reqIds = new Set(
      data.requirements
        .filter((r) => r.courseId === selectedCourseId)
        .map((r) => r.subjectId)
    );
    const list = data.subjects.filter(
      (s) => reqIds.has(s.id) && !s.jefaturaKind
    );
    return list.length > 0 ? list : data.subjects.slice(0, 8);
  }, [isDirective, teacherScopes, data.requirements, data.subjects, selectedCourseId]);

  const requestedSubject = searchParams.get("subject");
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(() => {
    if (requestedSubject && courseSubjects.some((s) => s.id === requestedSubject)) {
      return requestedSubject;
    }
    return courseSubjects[0]?.id ?? "";
  });

  useEffect(() => {
    if (
      courseSubjects.length > 0 &&
      !courseSubjects.some((s) => s.id === selectedSubjectId)
    ) {
      setSelectedSubjectId(courseSubjects[0].id);
    }
  }, [courseSubjects, selectedSubjectId]);

  const selectedCourse =
    allowedCourses.find((c) => c.id === selectedCourseId) ?? allowedCourses[0];
  const selectedSubject =
    courseSubjects.find((s) => s.id === selectedSubjectId) ?? courseSubjects[0];

  // Attendance roll-call state
  const latestAttendanceDate = useMemo(() => {
    const matching = attendance
      .filter(
        (a) =>
          a.courseId === selectedCourse?.id &&
          (!selectedSubject || a.subjectId === selectedSubject.id)
      )
      .map((a) => a.date)
      .sort();
    return matching[matching.length - 1] || getTodayIsoDate();
  }, [attendance, selectedCourse, selectedSubject]);

  const [attendanceDate, setAttendanceDate] = useState<string>(latestAttendanceDate);
  const [attendanceDraft, setAttendanceDraft] = useState<
    Record<string, AttendanceStatus>
  >({});
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [attendanceSaved, setAttendanceSaved] = useState(false);

  const activeCourseStudents = useMemo(
    () =>
      students
        .filter((s) => s.courseId === selectedCourse?.id && s.status === "activo")
        .sort((a, b) =>
          `${a.lastName} ${a.firstName}`.localeCompare(
            `${b.lastName} ${b.firstName}`,
            "es-CL"
          )
        ),
    [students, selectedCourse]
  );

  // Synchronize attendance draft whenever course, subject, date, or DB records change
  useEffect(() => {
    if (!selectedCourse || !selectedSubject) {
      setAttendanceDraft({});
      return;
    }
    const existingByStudent = new Map<string, AttendanceStatus>();
    for (const rec of attendance) {
      if (
        rec.courseId === selectedCourse.id &&
        rec.subjectId === selectedSubject.id &&
        rec.date === attendanceDate
      ) {
        existingByStudent.set(rec.studentId, rec.status);
      }
    }
    const next: Record<string, AttendanceStatus> = {};
    for (const st of activeCourseStudents) {
      next[st.id] = existingByStudent.get(st.id) ?? "presente";
    }
    setAttendanceDraft(next);
  }, [attendance, selectedCourse, selectedSubject, attendanceDate, activeCourseStudents]);

  const dailyAttendanceSummary = useMemo(() => {
    const statuses = activeCourseStudents.map(
      (s) => attendanceDraft[s.id] ?? "presente"
    );
    const total = statuses.length;
    const presente = statuses.filter((s) => s === "presente").length;
    const atrasado = statuses.filter((s) => s === "atrasado").length;
    const ausente = statuses.filter((s) => s === "ausente").length;
    const justificado = statuses.filter((s) => s === "justificado").length;
    const rate = total > 0 ? Math.round(((presente + atrasado) / total) * 100) : 0;
    return { total, presente, atrasado, ausente, justificado, rate };
  }, [activeCourseStudents, attendanceDraft]);

  const handleSaveAttendance = async () => {
    if (!selectedCourse || !selectedSubject || activeCourseStudents.length === 0) return;
    setSavingAttendance(true);
    try {
      await onSaveAttendanceBatch(
        activeCourseStudents.map((st) => ({
          studentId: st.id,
          courseId: selectedCourse.id,
          subjectId: selectedSubject.id,
          date: attendanceDate,
          status: attendanceDraft[st.id] ?? "presente",
        }))
      );
      setAttendanceSaved(true);
      window.setTimeout(() => setAttendanceSaved(false), 2000);
    } finally {
      setSavingAttendance(false);
    }
  };

  // Grade editor modal state
  const [editingCell, setEditingCell] = useState<{
    student: Student;
    slotIndex: number;
    isExam: boolean;
    existing: GradeRecord | null;
  } | null>(null);
  const [gradeInput, setGradeInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [savingGrade, setSavingGrade] = useState(false);

  // Student DB filters & modal state (Directive only)
  const [studentQuery, setStudentQuery] = useState("");
  const [studentCourseFilter, setStudentCourseFilter] = useState<string>("all");
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [studentForm, setStudentForm] = useState({
    rut: "",
    firstName: "",
    lastName: "",
    courseId: selectedCourseId,
    email: "",
    guardianName: "",
    guardianPhone: "",
    pieSupport: false,
    status: "activo" as StudentStatus,
  });
  const [studentError, setStudentError] = useState<string | null>(null);
  const [savingStudent, setSavingStudent] = useState(false);
  const [confirmDeleteStudentId, setConfirmDeleteStudentId] = useState<
    string | null
  >(null);

  const subjectMatrix = useMemo(() => {
    if (!selectedCourse || !selectedSubject) return [];
    return buildCourseSubjectMatrix(
      students,
      grades,
      selectedCourse.id,
      selectedSubject.id,
      semester
    );
  }, [students, grades, selectedCourse, selectedSubject, semester]);

  const courseSummaries = useMemo(() => {
    if (!selectedCourse) return [];
    return buildCourseStudentSummaries(
      students,
      grades,
      selectedCourse.id,
      courseSubjects.map((s) => s.id),
      semester
    );
  }, [students, grades, selectedCourse, courseSubjects, semester]);

  const analytics = useMemo(() => {
    const validOveralls = courseSummaries
      .map((r) => r.overallAverage)
      .filter((v): v is number => v !== null);
    const courseAvg = computeAverage(validOveralls);
    const passingCount = validOveralls.filter(
      (v) => v >= CHILEAN_PASSING_GRADE
    ).length;
    const failingCount = validOveralls.length - passingCount;
    const passingRate =
      validOveralls.length > 0
        ? Math.round((passingCount / validOveralls.length) * 100)
        : 0;
    const failingRate =
      validOveralls.length > 0
        ? Math.round((failingCount / validOveralls.length) * 100)
        : 0;
    const atRiskStudents = courseSummaries.filter(
      (r) => r.failingSubjectsCount > 0
    );
    const pieCount = courseSummaries.filter((r) => r.student.pieSupport).length;

    const allowedSubIds = new Set(courseSubjects.map((s) => s.id));
    const scopedAttendance = attendance.filter(
      (a) => a.courseId === selectedCourse?.id && allowedSubIds.has(a.subjectId)
    );
    const attendanceStats = computeAttendanceStats(scopedAttendance);

    const subjectBreakdown = courseSubjects
      .map((sub) => {
        const avgs = courseSummaries
          .map((r) => r.subjectAverages[sub.id])
          .filter((v): v is number => v !== null);
        const subAtt = computeAttendanceStats(
          scopedAttendance.filter((a) => a.subjectId === sub.id)
        );
        return {
          subject: sub,
          average: computeAverage(avgs),
          gradedCount: avgs.length,
          attendanceRate: subAtt.attendanceRate,
        };
      })
      .sort((a, b) => (b.average ?? 0) - (a.average ?? 0));

    return {
      courseAvg,
      passingCount,
      failingCount,
      passingRate,
      failingRate,
      attendanceRate: attendanceStats.attendanceRate,
      atRiskStudents,
      pieCount,
      subjectBreakdown,
    };
  }, [courseSummaries, courseSubjects, attendance, selectedCourse]);

  // Directive multi-dimensional school analytics (By Course / By Subject / By Teacher)
  const directiveDimensionRows = useMemo(() => {
    if (!isDirective) return [];
    return computeDirectiveAnalyticsByDimension({
      dimension: analyticsDimension,
      data,
      students,
      grades,
      attendance,
      semester,
    });
  }, [isDirective, analyticsDimension, data, students, grades, attendance, semester]);

  const schoolWideKpis = useMemo(() => {
    if (!isDirective) return null;
    const courseRows = computeDirectiveAnalyticsByDimension({
      dimension: "course",
      data,
      students,
      grades,
      attendance,
      semester,
    });
    const totalEvaluated = courseRows.reduce((acc, r) => acc + r.evaluatedCount, 0);
    const totalPassing = courseRows.reduce((acc, r) => acc + r.approvedCount, 0);
    const totalFailing = courseRows.reduce((acc, r) => acc + r.failedCount, 0);
    const avgVals = courseRows
      .map((r) => r.averageGrade)
      .filter((v): v is number => v !== null);
    const schoolAvg = computeAverage(avgVals);
    const schoolAtt = computeAttendanceStats(attendance);
    return {
      schoolAvg,
      approvalRate:
        totalEvaluated > 0 ? Math.round((totalPassing / totalEvaluated) * 100) : 0,
      failureRate:
        totalEvaluated > 0 ? Math.round((totalFailing / totalEvaluated) * 100) : 0,
      totalPassing,
      totalFailing,
      totalEvaluated,
      attendanceRate: schoolAtt.attendanceRate,
      attendanceTotal: schoolAtt.total,
    };
  }, [isDirective, data, students, grades, attendance, semester]);

  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return students
      .filter((s) => {
        if (studentCourseFilter !== "all" && s.courseId !== studentCourseFilter)
          return false;
        if (!q) return true;
        return (
          `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) ||
          s.rut.toLowerCase().includes(q) ||
          s.guardianName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        `${a.courseId} ${a.lastName} ${a.firstName}`.localeCompare(
          `${b.courseId} ${b.lastName} ${b.firstName}`,
          "es-CL"
        )
      );
  }, [students, studentCourseFilter, studentQuery]);

  const openGradeEditor = (
    student: Student,
    slotIndex: number,
    isExam: boolean,
    existing: GradeRecord | null
  ) => {
    setEditingCell({ student, slotIndex, isExam, existing });
    setGradeInput(existing ? formatChileanGrade(existing.score) : "");
    setTitleInput(
      existing?.evaluationTitle ||
        (isExam ? "Examen Semestral" : `Evaluación ${slotIndex}`)
    );
    setGradeError(null);
  };

  const handleSaveGrade = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCell || !selectedCourse || !selectedSubject) return;
    const normalized = normalizeChileanGrade(gradeInput);
    if (normalized === null) {
      setGradeError(
        "Ingresa una nota válida en escala chilena de 1,0 a 7,0 (ej. 5,8)."
      );
      return;
    }
    setSavingGrade(true);
    setGradeError(null);
    try {
      await onUpsertGrade({
        studentId: editingCell.student.id,
        courseId: selectedCourse.id,
        subjectId: selectedSubject.id,
        semester,
        slotIndex: editingCell.isExam ? EXAM_SLOT_INDEX : editingCell.slotIndex,
        evaluationTitle:
          titleInput.trim() ||
          (editingCell.isExam
            ? "Examen Semestral"
            : `Evaluación ${editingCell.slotIndex}`),
        score: normalized,
        isExam: editingCell.isExam,
      });
      setEditingCell(null);
    } catch (err) {
      setGradeError(
        err instanceof Error ? err.message : "No se pudo guardar la nota."
      );
    } finally {
      setSavingGrade(false);
    }
  };

  const handleDeleteCurrentGrade = async () => {
    if (!editingCell || !selectedSubject || !selectedCourse) return;
    setSavingGrade(true);
    try {
      await onDeleteGrade({
        studentId: editingCell.student.id,
        courseId: selectedCourse.id,
        subjectId: selectedSubject.id,
        semester,
        slotIndex: editingCell.isExam ? EXAM_SLOT_INDEX : editingCell.slotIndex,
      });
      setEditingCell(null);
    } catch (err) {
      setGradeError(
        err instanceof Error ? err.message : "No se pudo eliminar la nota."
      );
    } finally {
      setSavingGrade(false);
    }
  };

  const openNewStudentModal = () => {
    setEditingStudent(null);
    setStudentForm({
      rut: "",
      firstName: "",
      lastName: "",
      courseId:
        studentCourseFilter !== "all" ? studentCourseFilter : selectedCourseId,
      email: "",
      guardianName: "",
      guardianPhone: "",
      pieSupport: false,
      status: "activo",
    });
    setStudentError(null);
    setStudentModalOpen(true);
  };

  const openEditStudentModal = (student: Student) => {
    setEditingStudent(student);
    setStudentForm({
      rut: student.rut,
      firstName: student.firstName,
      lastName: student.lastName,
      courseId: student.courseId,
      email: student.email,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      pieSupport: student.pieSupport,
      status: student.status,
    });
    setStudentError(null);
    setStudentModalOpen(true);
  };

  const handleSaveStudent = async (e: FormEvent) => {
    e.preventDefault();
    const validationErr = validateStudentInput(studentForm);
    if (validationErr) {
      setStudentError(validationErr);
      return;
    }
    setSavingStudent(true);
    setStudentError(null);
    try {
      if (editingStudent) {
        await onUpdateStudent(editingStudent.id, studentForm);
      } else {
        await onCreateStudent(studentForm);
      }
      setStudentModalOpen(false);
    } catch (err) {
      setStudentError(
        err instanceof Error ? err.message : "Error al guardar el estudiante."
      );
    } finally {
      setSavingStudent(false);
    }
  };

  const handleExportExcel = () => {
    if (!selectedCourse) return;
    exportGradebookCourseExcel({
      institutionName: data.institutionName,
      course: selectedCourse,
      semester,
      subjects: courseSubjects.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
      })),
      rows: courseSummaries.map((r) => ({
        rut: r.student.rut,
        fullName: `${r.student.lastName}, ${r.student.firstName}`,
        pieSupport: r.student.pieSupport,
        subjectAverages: r.subjectAverages,
        overallAverage: r.overallAverage,
      })),
    });
  };

  const handleExportPDF = () => {
    if (!selectedCourse) return;
    exportGradebookCoursePDF({
      data,
      course: selectedCourse,
      semester,
      subjects: courseSubjects.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
      })),
      rows: courseSummaries.map((r) => ({
        rut: r.student.rut,
        fullName: `${r.student.lastName}, ${r.student.firstName}`,
        subjectAverages: r.subjectAverages,
        overallAverage: r.overallAverage,
      })),
    });
  };

  if (!isDirective && allowedCourses.length === 0) {
    return (
      <div className="rounded-[28px] bg-[#F6F7F9] p-10 text-center space-y-2">
        <h2 className="font-display text-lg font-bold text-[#111318]">
          Sin cursos ni asignaturas asignadas
        </h2>
        <p className="text-sm text-[#6B7280] max-w-md mx-auto">
          Tu cuenta docente todavía no está vinculada a un profesor con cursos
          asignados. Solicita a Dirección o UTP realizar la vinculación desde{" "}
          <span className="font-semibold text-[#111318]">Usuarios y Roles</span>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Toolbar matching Reference 3 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Secciones del Libro de Notas y Asistencia"
          className="inline-flex items-center p-1 rounded-2xl bg-[#F3F4F6] overflow-x-auto max-w-full touch-scroll-x"
        >
          {allowedTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(tab.id);
                  setSearchParams(
                    tab.id === "calificaciones" ? {} : { tab: tab.id },
                    { replace: true }
                  );
                }}
                className={`relative min-h-[38px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                  active ? "text-white" : "text-[#4B5563] hover:text-[#111318]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="gradebook-tab-pill"
                    transition={{ type: "spring", stiffness: 480, damping: 36 }}
                    className="absolute inset-0 rounded-xl bg-[#111318]"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Selectors matching Reference 3's "Semester 1 v" dropdown */}
        <div className="flex flex-wrap items-center gap-2">
          {activeTab !== "alumnos" && (
            <>
              <label htmlFor="gradebook-course" className="sr-only">
                Curso
              </label>
              <select
                id="gradebook-course"
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                className="min-h-[40px] rounded-xl bg-[#F3F4F6] pl-3.5 pr-8 py-2 text-xs sm:text-sm font-semibold text-[#111318] border border-transparent focus:border-black/20 focus:outline-none"
              >
                {allowedCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {SPECIALTY_LABELS[c.specialty]}
                  </option>
                ))}
              </select>

              {activeTab !== "asistencia" && (
                <>
                  <label htmlFor="gradebook-semester" className="sr-only">
                    Semestre
                  </label>
                  <select
                    id="gradebook-semester"
                    value={semester}
                    onChange={(e) =>
                      setSemester(Number(e.target.value) === 2 ? 2 : 1)
                    }
                    className="min-h-[40px] rounded-xl bg-[#F3F4F6] pl-3.5 pr-8 py-2 text-xs sm:text-sm font-semibold text-[#111318] border border-transparent focus:border-black/20 focus:outline-none"
                  >
                    <option value={1}>Semestre 1</option>
                    <option value={2}>Semestre 2</option>
                  </select>
                </>
              )}
            </>
          )}

          {isDirective && activeTab === "alumnos" && (
            <button
              type="button"
              onClick={openNewStudentModal}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#111318] text-white text-xs sm:text-sm font-semibold hover:bg-[#262932] transition-colors"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Nuevo alumno</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: CALIFICACIONES */}
      {activeTab === "calificaciones" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center p-1 rounded-xl bg-[#F6F7F9]">
                <button
                  type="button"
                  onClick={() => setMatrixMode("asignatura")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    matrixMode === "asignatura"
                      ? "bg-white text-[#111318] shadow-xs"
                      : "text-[#6B7280] hover:text-[#111318]"
                  }`}
                >
                  Por Asignatura
                </button>
                <button
                  type="button"
                  onClick={() => setMatrixMode("sabana")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    matrixMode === "sabana"
                      ? "bg-white text-[#111318] shadow-xs"
                      : "text-[#6B7280] hover:text-[#111318]"
                  }`}
                >
                  Sábana del Curso
                </button>
              </div>

              {matrixMode === "asignatura" && selectedSubject && (
                <>
                  <label htmlFor="gradebook-subject" className="sr-only">
                    Asignatura
                  </label>
                  <select
                    id="gradebook-subject"
                    value={selectedSubject.id}
                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                    className="min-h-[38px] rounded-xl bg-white border border-black/10 px-3 py-1.5 text-xs sm:text-sm font-semibold text-[#111318] focus:border-[#111318] focus:outline-none"
                  >
                    {courseSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} · {s.name}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportPDF}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#F6F7F9] hover:bg-[#EAECEF] text-xs font-semibold text-[#111318] transition-colors"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#F6F7F9] hover:bg-[#EAECEF] text-xs font-semibold text-[#111318] transition-colors"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Excel</span>
              </button>
            </div>
          </div>

          {loading ? (
            <div className="rounded-3xl bg-[#F6F7F9] p-12 text-center text-sm text-[#6B7280]">
              Cargando libro de notas desde base de datos…
            </div>
          ) : matrixMode === "asignatura" ? (
            /* Subject Partial Matrix matching Reference 3 */
            <div className="rounded-3xl bg-white border border-black/8 overflow-hidden">
              <div className="overflow-x-auto touch-scroll-x">
                <table className="w-full border-collapse min-w-[760px]">
                  <thead>
                    <tr className="bg-[#F6F7F9] text-left text-xs font-semibold text-[#6B7280]">
                      <th className="py-3.5 pl-5 pr-4 w-[240px]">Estudiante</th>
                      {Array.from({ length: MAX_PARTIAL_SLOTS }, (_, i) => (
                        <th key={i} className="py-3.5 px-1.5 text-center">
                          N{i + 1}
                        </th>
                      ))}
                      <th className="py-3.5 px-3 text-center">Prom.</th>
                      <th className="py-3.5 px-3 text-center">Examen</th>
                      <th className="py-3.5 pl-3 pr-5 text-center">Final</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/6 text-sm">
                    {subjectMatrix.length === 0 ? (
                      <tr>
                        <td
                          colSpan={MAX_PARTIAL_SLOTS + 4}
                          className="py-12 text-center text-sm text-[#6B7280]"
                        >
                          No hay estudiantes activos registrados en este curso.
                          Agrega estudiantes desde la pestaña Alumnos.
                        </td>
                      </tr>
                    ) : (
                      subjectMatrix.map((row) => (
                        <tr
                          key={row.student.id}
                          className="hover:bg-[#FAFAFB] transition-colors"
                        >
                          <td className="py-3 pl-5 pr-4">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-[#111318] truncate">
                                {row.student.lastName}, {row.student.firstName}
                              </span>
                              {row.student.pieSupport && (
                                <span className="px-1.5 py-0.5 rounded-md bg-[#FEF3C7] text-[#92400E] text-[10px] font-bold shrink-0">
                                  PIE
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                              {row.student.rut}
                            </p>
                          </td>

                          {row.partials.map((grade, idx) => (
                            <td key={idx} className="py-2.5 px-1 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  openGradeEditor(
                                    row.student,
                                    idx + 1,
                                    false,
                                    grade
                                  )
                                }
                                aria-label={`Nota ${idx + 1} de ${row.student.firstName} ${row.student.lastName}: ${
                                  grade
                                    ? formatChileanGrade(grade.score)
                                    : "vacía"
                                }`}
                                className={`h-9 w-11 mx-auto rounded-lg font-mono text-xs font-semibold tabular-nums flex items-center justify-center transition-colors ${gradeChipStyle(
                                  grade?.score
                                )}`}
                              >
                                {grade ? (
                                  formatChileanGrade(grade.score)
                                ) : (
                                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </button>
                            </td>
                          ))}

                          <td className="py-2.5 px-2 text-center">
                            <span
                              className={`inline-flex h-9 min-w-[46px] px-2 rounded-lg font-mono text-xs font-bold tabular-nums items-center justify-center ${gradeChipStyle(
                                row.partialAverage
                              )}`}
                            >
                              {formatChileanGrade(row.partialAverage)}
                            </span>
                          </td>

                          <td className="py-2.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                openGradeEditor(
                                  row.student,
                                  EXAM_SLOT_INDEX,
                                  true,
                                  row.exam
                                )
                              }
                              aria-label={`Examen de ${row.student.firstName} ${row.student.lastName}: ${
                                row.exam
                                  ? formatChileanGrade(row.exam.score)
                                  : "sin examen"
                              }`}
                              className={`h-9 w-11 mx-auto rounded-lg font-mono text-xs font-semibold tabular-nums flex items-center justify-center transition-colors ${gradeChipStyle(
                                row.exam?.score
                              )}`}
                            >
                              {row.exam
                                ? formatChileanGrade(row.exam.score)
                                : "—"}
                            </button>
                          </td>

                          <td className="py-2.5 pl-2 pr-5 text-center">
                            <span
                              className={`inline-flex h-9 min-w-[48px] px-2.5 rounded-lg font-mono text-xs font-extrabold tabular-nums items-center justify-center ${gradeChipStyle(
                                row.finalAverage
                              )}`}
                            >
                              {formatChileanGrade(row.finalAverage)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* Course-Wide Subject Averages Matrix (Sábana) */
            <div className="rounded-3xl bg-white border border-black/8 overflow-hidden">
              <div className="overflow-x-auto touch-scroll-x">
                <table className="w-full border-collapse min-w-[760px]">
                  <thead>
                    <tr className="bg-[#F6F7F9] text-left text-xs font-semibold text-[#6B7280]">
                      <th className="py-3.5 pl-5 pr-4 w-[220px]">Estudiante</th>
                      {courseSubjects.map((s) => (
                        <th key={s.id} className="py-3.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSubjectId(s.id);
                              setMatrixMode("asignatura");
                            }}
                            title={s.name}
                            className="font-mono text-[11px] font-bold text-[#111318] hover:underline"
                          >
                            {s.code}
                          </button>
                        </th>
                      ))}
                      <th className="py-3.5 pl-3 pr-5 text-center">Prom.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/6 text-sm">
                    {courseSummaries.map((row) => (
                      <tr key={row.student.id} className="hover:bg-[#FAFAFB]">
                        <td className="py-3 pl-5 pr-4">
                          <p className="font-medium text-[#111318] truncate">
                            {row.student.lastName}, {row.student.firstName}
                          </p>
                          <p className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                            {row.student.rut}
                          </p>
                        </td>
                        {courseSubjects.map((sub) => {
                          const val = row.subjectAverages[sub.id];
                          return (
                            <td key={sub.id} className="py-2.5 px-1.5 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedSubjectId(sub.id);
                                  setMatrixMode("asignatura");
                                }}
                                className={`h-8 w-11 mx-auto rounded-lg font-mono text-xs font-semibold tabular-nums flex items-center justify-center ${gradeChipStyle(
                                  val
                                )}`}
                              >
                                {formatChileanGrade(val)}
                              </button>
                            </td>
                          );
                        })}
                        <td className="py-2.5 pl-3 pr-5 text-center">
                          <span
                            className={`inline-flex h-8 min-w-[46px] px-2 rounded-lg font-mono text-xs font-extrabold tabular-nums items-center justify-center ${gradeChipStyle(
                              row.overallAverage
                            )}`}
                          >
                            {formatChileanGrade(row.overallAverage)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Legend */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280] px-1">
            <p>
              Toca cualquier casilla para ingresar o modificar una nota en escala
              chilena (1,0 a 7,0). El examen pondera 30% sobre el promedio.
            </p>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-[#DCFCE7]" /> 6,0–7,0
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-[#ECFCCB]" /> 5,0–5,9
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-[#F1F3F5]" /> 4,0–4,9
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-[#FEE2E2]" /> &lt; 4,0
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ASISTENCIA */}
      {activeTab === "asistencia" && selectedCourse && selectedSubject && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <label htmlFor="attendance-subject" className="sr-only">
                Asignatura para asistencia
              </label>
              <select
                id="attendance-subject"
                value={selectedSubject.id}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="min-h-[40px] rounded-xl bg-white border border-black/10 px-3 py-1.5 text-xs sm:text-sm font-semibold text-[#111318] focus:border-[#111318] focus:outline-none"
              >
                {courseSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>

              <label htmlFor="attendance-date" className="sr-only">
                Fecha de la clase
              </label>
              <input
                id="attendance-date"
                type="date"
                value={attendanceDate}
                onChange={(e) => setAttendanceDate(e.target.value)}
                className="min-h-[40px] rounded-xl bg-[#F6F7F9] px-3.5 py-1.5 font-mono text-xs sm:text-sm font-semibold text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const allPresent: Record<string, AttendanceStatus> = {};
                  for (const st of activeCourseStudents) {
                    allPresent[st.id] = "presente";
                  }
                  setAttendanceDraft(allPresent);
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-xs font-semibold text-[#111318] transition-colors"
              >
                Marcar todos presentes
              </button>

              <button
                type="button"
                disabled={savingAttendance || activeCourseStudents.length === 0}
                onClick={() => void handleSaveAttendance()}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#111318] text-white text-xs sm:text-sm font-semibold hover:bg-[#262932] disabled:opacity-50 transition-colors"
              >
                {attendanceSaved ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Asistencia guardada</span>
                  </>
                ) : (
                  <>
                    <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {savingAttendance ? "Guardando…" : "Guardar asistencia"}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Daily Roll-Call Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="rounded-2xl bg-[#F6F7F9] px-4 py-3">
              <p className="text-[11px] text-[#6B7280]">Asistencia del día</p>
              <p className="font-display text-2xl font-bold text-[#111318] tabular-nums">
                {dailyAttendanceSummary.rate}%
              </p>
            </div>
            <div className="rounded-2xl bg-[#F6F7F9] px-4 py-3">
              <p className="text-[11px] text-[#6B7280]">Presentes</p>
              <p className="font-display text-2xl font-bold text-[#14532D] tabular-nums">
                {dailyAttendanceSummary.presente}
              </p>
            </div>
            <div className="rounded-2xl bg-[#F6F7F9] px-4 py-3">
              <p className="text-[11px] text-[#6B7280]">Atrasados</p>
              <p className="font-display text-2xl font-bold text-[#92400E] tabular-nums">
                {dailyAttendanceSummary.atrasado}
              </p>
            </div>
            <div className="rounded-2xl bg-[#F6F7F9] px-4 py-3">
              <p className="text-[11px] text-[#6B7280]">Ausentes</p>
              <p className="font-display text-2xl font-bold text-[#991B1B] tabular-nums">
                {dailyAttendanceSummary.ausente}
              </p>
            </div>
            <div className="rounded-2xl bg-[#F6F7F9] px-4 py-3">
              <p className="text-[11px] text-[#6B7280]">Justificados</p>
              <p className="font-display text-2xl font-bold text-[#075985] tabular-nums">
                {dailyAttendanceSummary.justificado}
              </p>
            </div>
          </div>

          <div className="rounded-3xl bg-white border border-black/8 overflow-hidden">
            <div className="overflow-x-auto touch-scroll-x">
              <table className="w-full border-collapse min-w-[700px]">
                <thead>
                  <tr className="bg-[#F6F7F9] text-left text-xs font-semibold text-[#6B7280]">
                    <th className="py-3.5 pl-5 pr-4">Estudiante</th>
                    <th className="py-3.5 px-4">Estado ({attendanceDate})</th>
                    <th className="py-3.5 pl-4 pr-5 text-right">
                      Asistencia acumulada
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/6 text-sm">
                  {activeCourseStudents.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3}
                        className="py-12 text-center text-sm text-[#6B7280]"
                      >
                        No hay estudiantes activos en {selectedCourse.name}.
                      </td>
                    </tr>
                  ) : (
                    activeCourseStudents.map((st) => {
                      const currentStatus = attendanceDraft[st.id] ?? "presente";
                      const stRecords = attendance.filter(
                        (a) =>
                          a.studentId === st.id &&
                          a.courseId === selectedCourse.id &&
                          a.subjectId === selectedSubject.id
                      );
                      const stStats = computeAttendanceStats(stRecords);

                      return (
                        <tr key={st.id} className="hover:bg-[#FAFAFB]">
                          <td className="py-3 pl-5 pr-4">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-[#111318]">
                                {st.lastName}, {st.firstName}
                              </span>
                              {st.pieSupport && (
                                <span className="text-[10px] font-bold text-[#92400E]">
                                  PIE
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                              {st.rut}
                            </p>
                          </td>

                          <td className="py-2.5 px-4">
                            <div className="inline-flex items-center gap-1.5 flex-wrap">
                              {ATTENDANCE_STATUS_OPTIONS.map((opt) => {
                                const selected = currentStatus === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    aria-pressed={selected}
                                    aria-label={`${opt.label} para ${st.firstName} ${st.lastName}`}
                                    onClick={() =>
                                      setAttendanceDraft((prev) => ({
                                        ...prev,
                                        [st.id]: opt.value,
                                      }))
                                    }
                                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                                      selected
                                        ? opt.activeClass
                                        : "bg-[#F6F7F9] text-[#6B7280] hover:bg-[#EAECEF] hover:text-[#111318]"
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </td>

                          <td className="py-3 pl-4 pr-5 text-right whitespace-nowrap">
                            <span
                              className={`font-mono text-xs font-bold tabular-nums ${
                                stStats.attendanceRate !== null &&
                                stStats.attendanceRate < 85
                                  ? "text-[#991B1B]"
                                  : "text-[#111318]"
                              }`}
                            >
                              {stStats.attendanceRate !== null
                                ? `${stStats.attendanceRate}%`
                                : "—"}
                            </span>
                            <span className="ml-2 text-[11px] text-[#9CA3AF] tabular-nums">
                              ({stStats.total} reg.)
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BASE DE DATOS DE ALUMNOS (Directiva ONLY) */}
      {isDirective && activeTab === "alumnos" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search
                className="h-4 w-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="student-search" className="sr-only">
                Buscar estudiante por nombre, RUT o apoderado
              </label>
              <input
                id="student-search"
                type="search"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="Buscar por nombre, RUT o apoderado…"
                className="w-full min-h-[42px] rounded-xl bg-[#F6F7F9] pl-10 pr-4 py-2 text-sm text-[#111318] placeholder:text-[#9CA3AF] border border-transparent focus:border-black/20 focus:bg-white focus:outline-none"
              />
            </div>

            <label htmlFor="student-course-filter" className="sr-only">
              Filtrar por curso
            </label>
            <select
              id="student-course-filter"
              value={studentCourseFilter}
              onChange={(e) => setStudentCourseFilter(e.target.value)}
              className="min-h-[42px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#111318] border border-transparent focus:border-black/20 focus:outline-none"
            >
              <option value="all">Todos los cursos ({students.length})</option>
              {data.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-3xl bg-white border border-black/8 overflow-hidden">
            <div className="overflow-x-auto touch-scroll-x">
              <table className="w-full border-collapse min-w-[780px]">
                <thead>
                  <tr className="bg-[#F6F7F9] text-left text-xs font-semibold text-[#6B7280]">
                    <th className="py-3.5 pl-5 pr-4">Estudiante</th>
                    <th className="py-3.5 px-3">RUT</th>
                    <th className="py-3.5 px-3">Curso</th>
                    <th className="py-3.5 px-3">Apoderado</th>
                    <th className="py-3.5 px-3">PIE / Estado</th>
                    <th className="py-3.5 pl-3 pr-5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/6 text-sm">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-12 text-center text-sm text-[#6B7280]"
                      >
                        No se encontraron estudiantes con ese filtro.
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map((s) => {
                      const course = data.courses.find(
                        (c) => c.id === s.courseId
                      );
                      return (
                        <tr key={s.id} className="hover:bg-[#FAFAFB]">
                          <td className="py-3 pl-5 pr-4">
                            <p className="font-semibold text-[#111318]">
                              {s.lastName}, {s.firstName}
                            </p>
                            {s.email && (
                              <p className="text-xs text-[#6B7280]">{s.email}</p>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-[#374151] tabular-nums whitespace-nowrap">
                            {s.rut}
                          </td>
                          <td className="py-3 px-3 text-xs font-semibold text-[#111318] whitespace-nowrap">
                            {course?.name ?? s.courseId}
                          </td>
                          <td className="py-3 px-3">
                            <p className="text-xs font-medium text-[#111318]">
                              {s.guardianName || "—"}
                            </p>
                            {s.guardianPhone && (
                              <p className="font-mono text-[11px] text-[#6B7280] tabular-nums">
                                {s.guardianPhone}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-1.5">
                              {s.pieSupport && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FEF3C7] text-[#92400E] text-[11px] font-semibold">
                                  <UserCheck
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  PIE
                                </span>
                              )}
                              <span
                                className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold capitalize ${
                                  s.status === "activo"
                                    ? "bg-[#DCFCE7] text-[#14532D]"
                                    : "bg-[#F3F4F6] text-[#6B7280]"
                                }`}
                              >
                                {s.status}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditStudentModal(s)}
                                aria-label={`Editar estudiante ${s.firstName} ${s.lastName}`}
                                className="h-9 w-9 rounded-xl inline-flex items-center justify-center text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111318]"
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </button>
                              {confirmDeleteStudentId === s.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await onDeleteStudent(s.id);
                                      setConfirmDeleteStudentId(null);
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDeleteStudentId(null)
                                    }
                                    className="px-2 py-1 rounded-lg text-xs text-[#6B7280] hover:bg-[#F3F4F6]"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteStudentId(s.id)
                                  }
                                  aria-label={`Eliminar estudiante ${s.firstName} ${s.lastName}`}
                                  className="h-9 w-9 rounded-xl inline-flex items-center justify-center text-[#6B7280] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                                >
                                  <Trash2
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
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
        </div>
      )}

      {/* TAB 4: ANALÍTICA (Directiva Multi-Dimensional vs Teacher Scoped) */}
      {activeTab === "analitica" && (
        <div className="space-y-6">
          {/* Directive Multi-Dimensional School Overview (By Course / By Subject / By Teacher) */}
          {isDirective && schoolWideKpis && (
            <section className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-[24px] bg-[#F6F7F9] p-5">
                  <p className="text-xs font-medium text-[#6B7280]">
                    Promedio general liceo
                  </p>
                  <p className="font-display text-3xl font-bold text-[#111318] mt-2 tabular-nums">
                    {formatChileanGrade(schoolWideKpis.schoolAvg)}
                  </p>
                  <p className="text-xs text-[#6B7280] mt-1">
                    Semestre {semester} · {schoolWideKpis.totalEvaluated} evaluados
                  </p>
                </div>
                <div className="rounded-[24px] bg-[#F6F7F9] p-5">
                  <p className="text-xs font-medium text-[#6B7280]">
                    Aprobación institucional
                  </p>
                  <p className="font-display text-3xl font-bold text-[#14532D] mt-2 tabular-nums">
                    {schoolWideKpis.approvalRate}%
                  </p>
                  <p className="text-xs text-[#6B7280] mt-1">
                    {schoolWideKpis.totalPassing} estudiantes con promedio &ge; 4,0
                  </p>
                </div>
                <div className="rounded-[24px] bg-[#F6F7F9] p-5">
                  <p className="text-xs font-medium text-[#6B7280]">
                    Reprobación institucional
                  </p>
                  <p className="font-display text-3xl font-bold text-[#991B1B] mt-2 tabular-nums">
                    {schoolWideKpis.failureRate}%
                  </p>
                  <p className="text-xs text-[#6B7280] mt-1">
                    {schoolWideKpis.totalFailing} estudiantes bajo 4,0
                  </p>
                </div>
                <div className="rounded-[24px] bg-[#F6F7F9] p-5">
                  <p className="text-xs font-medium text-[#6B7280]">
                    Asistencia promedio
                  </p>
                  <p className="font-display text-3xl font-bold text-[#111318] mt-2 tabular-nums">
                    {schoolWideKpis.attendanceRate !== null
                      ? `${schoolWideKpis.attendanceRate}%`
                      : "—"}
                  </p>
                  <p className="text-xs text-[#6B7280] mt-1">
                    {schoolWideKpis.attendanceTotal} registros en Turso
                  </p>
                </div>
              </div>

              <div className="rounded-[26px] bg-white border border-black/8 overflow-hidden">
                <div className="px-5 py-4 border-b border-black/6 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#111318]">
                      Revisión directiva consolidada
                    </h2>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Compara aprobación, reprobación, promedio y asistencia en todo el
                      establecimiento
                    </p>
                  </div>

                  <div
                    role="group"
                    aria-label="Dimensión de análisis directivo"
                    className="inline-flex items-center p-1 rounded-xl bg-[#F3F4F6]"
                  >
                    {(
                      [
                        { id: "course", label: "Por Curso" },
                        { id: "subject", label: "Por Asignatura" },
                        { id: "teacher", label: "Por Profesor" },
                      ] as const
                    ).map((dim) => (
                      <button
                        key={dim.id}
                        type="button"
                        aria-pressed={analyticsDimension === dim.id}
                        onClick={() => setAnalyticsDimension(dim.id)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          analyticsDimension === dim.id
                            ? "bg-[#111318] text-white"
                            : "text-[#4B5563] hover:text-[#111318]"
                        }`}
                      >
                        {dim.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto touch-scroll-x">
                  <table className="w-full min-w-[740px] border-collapse">
                    <thead>
                      <tr className="bg-[#F6F7F9] text-left text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                        <th className="py-3 pl-5 pr-4">
                          {analyticsDimension === "course"
                            ? "Curso"
                            : analyticsDimension === "subject"
                              ? "Asignatura"
                              : "Docente"}
                        </th>
                        <th className="py-3 px-3 text-center">Estudiantes</th>
                        <th className="py-3 px-3 text-center">Promedio</th>
                        <th className="py-3 px-3 text-center">Aprobación</th>
                        <th className="py-3 px-3 text-center">Reprobación</th>
                        <th className="py-3 pl-3 pr-5 text-right">Asistencia</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/6 text-sm">
                      {directiveDimensionRows.map((row) => (
                        <tr
                          key={row.id}
                          onClick={() => {
                            if (analyticsDimension === "course") {
                              setSelectedCourseId(row.id);
                            }
                          }}
                          className={`hover:bg-[#FAFAFB] transition-colors ${
                            analyticsDimension === "course" ? "cursor-pointer" : ""
                          }`}
                        >
                          <td className="py-3 pl-5 pr-4">
                            <p className="font-semibold text-[#111318]">
                              {row.label}
                            </p>
                            {row.subtitle && (
                              <p className="text-[11px] text-[#6B7280]">
                                {row.subtitle}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center font-mono text-xs text-[#374151] tabular-nums">
                            {row.studentCount}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span
                              className={`inline-flex h-8 min-w-[46px] px-2 rounded-lg font-mono text-xs font-bold tabular-nums items-center justify-center ${gradeChipStyle(
                                row.averageGrade
                              )}`}
                            >
                              {formatChileanGrade(row.averageGrade)}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center font-mono text-xs font-semibold text-[#14532D] tabular-nums">
                            {row.evaluatedCount > 0
                              ? `${row.approvalRate}% (${row.approvedCount})`
                              : "—"}
                          </td>
                          <td className="py-3 px-3 text-center font-mono text-xs font-semibold text-[#991B1B] tabular-nums">
                            {row.evaluatedCount > 0
                              ? `${row.failureRate}% (${row.failedCount})`
                              : "—"}
                          </td>
                          <td className="py-3 pl-3 pr-5 text-right font-mono text-xs font-bold tabular-nums text-[#111318]">
                            {row.attendanceRate !== null
                              ? `${row.attendanceRate}%`
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* Selected Course Detailed Breakdown (visible to both Directive and Teachers for their own course) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-[24px] bg-[#F6F7F9] p-5">
              <p className="text-xs font-medium text-[#6B7280]">
                Promedio {selectedCourse?.name}
              </p>
              <p className="font-display text-3xl font-bold text-[#111318] mt-2 tabular-nums">
                {formatChileanGrade(analytics.courseAvg)}
              </p>
              <p className="text-xs text-[#6B7280] mt-1">
                Semestre {semester} · Escala 1,0–7,0
              </p>
            </div>
            <div className="rounded-[24px] bg-[#F6F7F9] p-5">
              <p className="text-xs font-medium text-[#6B7280]">
                Aprobación / Reprobación
              </p>
              <p className="font-display text-3xl font-bold text-[#14532D] mt-2 tabular-nums">
                {analytics.passingRate}%
                <span className="text-base font-semibold text-[#991B1B] ml-2">
                  / {analytics.failingRate}%
                </span>
              </p>
              <p className="text-xs text-[#6B7280] mt-1">
                {analytics.passingCount} aprob. · {analytics.failingCount} reprob.
              </p>
            </div>
            <div className="rounded-[24px] bg-[#F6F7F9] p-5">
              <p className="text-xs font-medium text-[#6B7280]">
                Asistencia {selectedCourse?.name}
              </p>
              <p className="font-display text-3xl font-bold text-[#111318] mt-2 tabular-nums">
                {analytics.attendanceRate !== null
                  ? `${analytics.attendanceRate}%`
                  : "—"}
              </p>
              <p className="text-xs text-[#6B7280] mt-1">
                Presentes y atrasados registrados
              </p>
            </div>
            <div className="rounded-[24px] bg-[#F6F7F9] p-5">
              <p className="text-xs font-medium text-[#6B7280]">
                En alerta académica
              </p>
              <p className="font-display text-3xl font-bold text-[#991B1B] mt-2 tabular-nums">
                {analytics.atRiskStudents.length}
              </p>
              <p className="text-xs text-[#6B7280] mt-1">
                {analytics.pieCount} estudiantes con apoyo PIE
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-[26px] bg-white border border-black/8 p-5 space-y-4">
              <h3 className="font-display text-base font-bold text-[#111318]">
                {isDirective
                  ? `Rendimiento y asistencia por asignatura (${selectedCourse?.name})`
                  : `Mis asignaturas en ${selectedCourse?.name}`}
              </h3>
              <div className="space-y-3">
                {analytics.subjectBreakdown.map((item) => {
                  const pct =
                    item.average !== null
                      ? Math.round((item.average / 7) * 100)
                      : 0;
                  return (
                    <div key={item.subject.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-medium text-[#111318] truncate pr-3">
                          <span className="font-mono text-[#6B7280] mr-1.5">
                            {item.subject.code}
                          </span>
                          {item.subject.name}
                        </span>
                        <span className="font-mono font-bold text-[#111318] tabular-nums shrink-0">
                          {formatChileanGrade(item.average)}
                          {item.attendanceRate !== null && (
                            <span className="ml-2 font-normal text-[#6B7280]">
                              · {item.attendanceRate}% asist.
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#F3F4F6] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct}%`,
                            backgroundColor:
                              item.average !== null && item.average < 4.0
                                ? "#EF4444"
                                : "#111318",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-[26px] bg-white border border-black/8 p-5 space-y-4">
              <div className="flex items-center gap-2">
                <AlertTriangle
                  className="h-4 w-4 text-[#B91C1C]"
                  aria-hidden="true"
                />
                <h3 className="font-display text-base font-bold text-[#111318]">
                  Seguimiento pedagógico
                </h3>
              </div>

              {analytics.atRiskStudents.length === 0 ? (
                <p className="text-sm text-[#6B7280] py-6 text-center">
                  Todos los estudiantes evaluados mantienen promedios aprobatorios
                  (&ge; 4,0) en este semestre.
                </p>
              ) : (
                <ul className="divide-y divide-black/6">
                  {analytics.atRiskStudents.map((r) => (
                    <li
                      key={r.student.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#111318] truncate">
                          {r.student.lastName}, {r.student.firstName}
                        </p>
                        <p className="text-xs text-[#991B1B]">
                          {r.failingSubjectsCount} asignatura
                          {r.failingSubjectsCount > 1 ? "s" : ""} bajo 4,0
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-lg font-mono text-xs font-bold tabular-nums ${gradeChipStyle(
                          r.overallAverage
                        )}`}
                      >
                        {formatChileanGrade(r.overallAverage)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* INLINE GRADE EDIT MODAL */}
      {editingCell && selectedSubject && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="grade-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="w-full max-w-md rounded-3xl bg-white shadow-2xl border border-black/8 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-black/6 flex items-center justify-between">
              <div>
                <h3
                  id="grade-modal-title"
                  className="font-display text-base font-bold text-[#111318]"
                >
                  {editingCell.isExam
                    ? "Examen Semestral"
                    : `Calificación N${editingCell.slotIndex}`}
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  {editingCell.student.firstName} {editingCell.student.lastName} ·{" "}
                  {selectedSubject.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                aria-label="Cerrar editor de nota"
                className="h-9 w-9 rounded-full flex items-center justify-center text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveGrade} className="p-6 space-y-4">
              <div>
                <label
                  htmlFor="grade-score-input"
                  className="block text-xs font-semibold text-[#374151] mb-1.5"
                >
                  Nota (escala chilena 1,0 a 7,0)
                </label>
                <input
                  id="grade-score-input"
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  value={gradeInput}
                  onChange={(e) => setGradeInput(e.target.value)}
                  placeholder="Ej: 6,4"
                  className="w-full min-h-[48px] rounded-2xl bg-[#F6F7F9] px-4 py-2 font-mono text-xl font-bold text-[#111318] tabular-nums border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="grade-title-input"
                  className="block text-xs font-semibold text-[#374151] mb-1.5"
                >
                  Descripción de la evaluación
                </label>
                <input
                  id="grade-title-input"
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="Ej: Prueba Unidad 1 / Taller práctico"
                  className="w-full min-h-[44px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                />
              </div>

              {gradeError && (
                <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                  {gradeError}
                </p>
              )}

              <div className="flex items-center justify-between gap-3 pt-2">
                {editingCell.existing ? (
                  <button
                    type="button"
                    disabled={savingGrade}
                    onClick={handleDeleteCurrentGrade}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] transition-colors"
                  >
                    Eliminar nota
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingCell(null)}
                    className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold text-[#4B5563] hover:bg-[#F3F4F6]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingGrade}
                    className="min-h-[42px] px-5 py-2 rounded-xl bg-[#111318] text-white text-xs font-semibold hover:bg-[#262932] disabled:opacity-50"
                  >
                    {savingGrade ? "Guardando…" : "Guardar nota"}
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* CREATE / EDIT STUDENT MODAL */}
      {studentModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="w-full max-w-lg rounded-3xl bg-white shadow-2xl border border-black/8 overflow-hidden max-h-[92vh] flex flex-col"
          >
            <div className="px-6 py-4 border-b border-black/6 flex items-center justify-between">
              <h3
                id="student-modal-title"
                className="font-display text-base font-bold text-[#111318]"
              >
                {editingStudent
                  ? "Editar ficha de estudiante"
                  : "Registrar nuevo estudiante"}
              </h3>
              <button
                type="button"
                onClick={() => setStudentModalOpen(false)}
                aria-label="Cerrar formulario de estudiante"
                className="h-9 w-9 rounded-full flex items-center justify-center text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveStudent}
              className="p-6 space-y-4 overflow-y-auto"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="st-first"
                    className="block text-xs font-semibold text-[#374151] mb-1"
                  >
                    Nombres *
                  </label>
                  <input
                    id="st-first"
                    type="text"
                    required
                    value={studentForm.firstName}
                    onChange={(e) =>
                      setStudentForm((f) => ({
                        ...f,
                        firstName: e.target.value,
                      }))
                    }
                    placeholder="Ej: Rayén Alejandra"
                    className="w-full min-h-[42px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="st-last"
                    className="block text-xs font-semibold text-[#374151] mb-1"
                  >
                    Apellidos *
                  </label>
                  <input
                    id="st-last"
                    type="text"
                    required
                    value={studentForm.lastName}
                    onChange={(e) =>
                      setStudentForm((f) => ({
                        ...f,
                        lastName: e.target.value,
                      }))
                    }
                    placeholder="Ej: Millán Curiqueo"
                    className="w-full min-h-[42px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="st-rut"
                    className="block text-xs font-semibold text-[#374151] mb-1"
                  >
                    RUT *
                  </label>
                  <input
                    id="st-rut"
                    type="text"
                    required
                    value={studentForm.rut}
                    onChange={(e) =>
                      setStudentForm((f) => ({ ...f, rut: e.target.value }))
                    }
                    placeholder="22.345.678-9"
                    className="w-full min-h-[42px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 font-mono text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="st-course"
                    className="block text-xs font-semibold text-[#374151] mb-1"
                  >
                    Curso *
                  </label>
                  <select
                    id="st-course"
                    value={studentForm.courseId}
                    onChange={(e) =>
                      setStudentForm((f) => ({
                        ...f,
                        courseId: e.target.value,
                      }))
                    }
                    className="w-full min-h-[42px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                  >
                    {data.courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {SPECIALTY_LABELS[c.specialty]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="st-email"
                  className="block text-xs font-semibold text-[#374151] mb-1"
                >
                  Correo institucional (opcional)
                </label>
                <input
                  id="st-email"
                  type="email"
                  value={studentForm.email}
                  onChange={(e) =>
                    setStudentForm((f) => ({ ...f, email: e.target.value }))
                  }
                  placeholder="estudiante@guacolda.cl"
                  className="w-full min-h-[42px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="st-guardian"
                    className="block text-xs font-semibold text-[#374151] mb-1"
                  >
                    Apoderado/a
                  </label>
                  <input
                    id="st-guardian"
                    type="text"
                    value={studentForm.guardianName}
                    onChange={(e) =>
                      setStudentForm((f) => ({
                        ...f,
                        guardianName: e.target.value,
                      }))
                    }
                    placeholder="Nombre completo"
                    className="w-full min-h-[42px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="st-phone"
                    className="block text-xs font-semibold text-[#374151] mb-1"
                  >
                    Teléfono apoderado
                  </label>
                  <input
                    id="st-phone"
                    type="tel"
                    value={studentForm.guardianPhone}
                    onChange={(e) =>
                      setStudentForm((f) => ({
                        ...f,
                        guardianPhone: e.target.value,
                      }))
                    }
                    placeholder="+56 9 8765 4321"
                    className="w-full min-h-[42px] rounded-xl bg-[#F6F7F9] px-3.5 py-2 text-sm text-[#111318] border border-transparent focus:border-[#111318] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={studentForm.pieSupport}
                    onChange={(e) =>
                      setStudentForm((f) => ({
                        ...f,
                        pieSupport: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded accent-[#111318]"
                  />
                  <span className="text-xs font-semibold text-[#111318]">
                    Pertenece a Programa de Integración Escolar (PIE)
                  </span>
                </label>

                {editingStudent && (
                  <select
                    aria-label="Estado de matrícula"
                    value={studentForm.status}
                    onChange={(e) =>
                      setStudentForm((f) => ({
                        ...f,
                        status: e.target.value as StudentStatus,
                      }))
                    }
                    className="min-h-[36px] rounded-xl bg-[#F6F7F9] px-3 py-1 text-xs font-semibold text-[#111318]"
                  >
                    <option value="activo">Activo</option>
                    <option value="retirado">Retirado</option>
                    <option value="trasladado">Trasladado</option>
                  </select>
                )}
              </div>

              {studentError && (
                <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                  {studentError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStudentModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold text-[#4B5563] hover:bg-[#F3F4F6]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingStudent}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#111318] text-white text-xs font-semibold hover:bg-[#262932] disabled:opacity-50"
                >
                  {savingStudent
                    ? "Guardando…"
                    : editingStudent
                      ? "Guardar cambios"
                      : "Registrar estudiante"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}
