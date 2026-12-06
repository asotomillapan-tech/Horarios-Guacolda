import type {
  AttendanceRecord,
  GradeRecord,
  SemesterNumber,
  Student,
  UserProfile,
  UserRole,
} from "../types/academic.ts";
import type { SchoolData, Teacher } from "../types/schedule.ts";
import {
  CHILEAN_PASSING_GRADE,
  computeAverage,
  computeFinalGradeWithExam,
} from "./gradebook.ts";

export const DIRECTIVE_ONLY_PATHS = [
  "/profesores",
  "/asignaturas",
  "/jornada",
  "/usuarios",
  "/reportes",
] as const;

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: "Directora / Dirección",
  utp: "Jefa de UTP",
  docente: "Profesor/a de Asignatura",
  pie: "Profesor/a Ed. Diferencial (PIE)",
};

export function isDirectiveRole(role: UserRole | null | undefined): boolean {
  return role === "admin" || role === "utp";
}

export function isTeacherRole(role: UserRole | null | undefined): boolean {
  return role === "docente" || role === "pie";
}

export function canAccessRoute(
  role: UserRole | null | undefined,
  pathname: string
): boolean {
  // Unauthenticated preview defaults to directive until signed in, or directive roles have full access
  if (!role || isDirectiveRole(role)) return true;
  return !DIRECTIVE_ONLY_PATHS.some((prefix) => pathname.startsWith(prefix));
}

export function resolveLinkedTeacher(
  user: UserProfile | null | undefined,
  teachers: Teacher[]
): Teacher | null {
  if (!user) return null;
  if (user.linkedTeacherId) {
    const byId = teachers.find((t) => t.id === user.linkedTeacherId);
    if (byId) return byId;
  }
  const normalizedEmail = user.email.trim().toLowerCase();
  if (normalizedEmail) {
    const byEmail = teachers.find(
      (t) => t.email.trim().toLowerCase() === normalizedEmail
    );
    if (byEmail) return byEmail;
  }
  return null;
}

export interface CourseSubjectScope {
  courseId: string;
  subjectIds: string[];
  isHomeroom: boolean;
}

/**
 * Returns every (courseId, subjectIds[]) taught or PIE-supported by a teacher.
 * Derived from live schedule entries and official course requirements.
 */
export function getTeacherTeachingScopes(
  teacher: Teacher | null,
  data: Pick<SchoolData, "entries" | "requirements" | "courses">
): CourseSubjectScope[] {
  if (!teacher) return [];
  const map = new Map<string, Set<string>>();

  const add = (courseId: string, subjectId: string) => {
    const set = map.get(courseId) ?? new Set<string>();
    set.add(subjectId);
    map.set(courseId, set);
  };

  for (const entry of data.entries) {
    if (
      entry.teacherId === teacher.id ||
      entry.supportTeacherId === teacher.id
    ) {
      add(entry.courseId, entry.subjectId);
    }
  }

  for (const req of data.requirements) {
    if (
      req.preferredTeacherId === teacher.id ||
      req.supportTeacherId === teacher.id
    ) {
      add(req.courseId, req.subjectId);
    }
  }

  // Fallback if teacher has subjectIds & courseIds configured before schedule entries exist
  if (map.size === 0 && teacher.subjectIds.length > 0) {
    const candidateCourses =
      teacher.courseIds.length > 0
        ? teacher.courseIds
        : data.courses.map((c) => c.id);
    for (const cid of candidateCourses) {
      for (const sid of teacher.subjectIds) {
        add(cid, sid);
      }
    }
  }

  // Ensure homeroom course is present if teacher is Profesor Jefe
  if (teacher.homeroomCourseId && !map.has(teacher.homeroomCourseId)) {
    map.set(teacher.homeroomCourseId, new Set<string>());
  }

  const courseOrder = new Map(data.courses.map((c, idx) => [c.id, idx]));
  return Array.from(map.entries())
    .sort((a, b) => (courseOrder.get(a[0]) ?? 99) - (courseOrder.get(b[0]) ?? 99))
    .map(([courseId, subjectSet]) => ({
      courseId,
      subjectIds: Array.from(subjectSet),
      isHomeroom: teacher.homeroomCourseId === courseId,
    }));
}

export function canTeacherManageCourseSubject(
  teacher: Teacher | null,
  courseId: string,
  subjectId: string,
  data: Pick<SchoolData, "entries" | "requirements" | "courses">
): boolean {
  if (!teacher) return false;
  const scopes = getTeacherTeachingScopes(teacher, data);
  const courseScope = scopes.find((s) => s.courseId === courseId);
  if (!courseScope) return false;
  return courseScope.subjectIds.includes(subjectId);
}

export interface AttendanceStats {
  total: number;
  present: number;
  late: number;
  excused: number;
  absent: number;
  /** Percentage (0-100) of attended records (presente + atrasado) */
  attendanceRate: number;
}

export function computeAttendanceStats(
  records: AttendanceRecord[]
): AttendanceStats {
  let present = 0;
  let late = 0;
  let excused = 0;
  let absent = 0;

  for (const r of records) {
    if (r.status === "presente") present++;
    else if (r.status === "atrasado") late++;
    else if (r.status === "justificado") excused++;
    else if (r.status === "ausente") absent++;
  }

  const total = present + late + excused + absent;
  const attendanceRate =
    total > 0 ? Math.round(((present + late) / total) * 100) : 0;

  return { total, present, late, excused, absent, attendanceRate };
}

export type AnalyticsDimension = "course" | "subject" | "teacher";

export interface DimensionPerformanceRow {
  id: string;
  label: string;
  subtitle: string;
  studentCount: number;
  evaluatedCount: number;
  averageGrade: number | null;
  approvedCount: number;
  failedCount: number;
  approvalRate: number;
  failureRate: number;
  attendanceRate: number;
  attendanceTotal: number;
}

function summarizePerformance(
  studentSubjectAvgs: number[],
  attendanceRecords: AttendanceRecord[]
): Pick<
  DimensionPerformanceRow,
  | "evaluatedCount"
  | "averageGrade"
  | "approvedCount"
  | "failedCount"
  | "approvalRate"
  | "failureRate"
  | "attendanceRate"
  | "attendanceTotal"
> {
  const evaluatedCount = studentSubjectAvgs.length;
  const approvedCount = studentSubjectAvgs.filter(
    (avg) => avg >= CHILEAN_PASSING_GRADE
  ).length;
  const failedCount = evaluatedCount - approvedCount;
  const approvalRate =
    evaluatedCount > 0 ? Math.round((approvedCount / evaluatedCount) * 100) : 0;
  const failureRate = evaluatedCount > 0 ? 100 - approvalRate : 0;
  const att = computeAttendanceStats(attendanceRecords);

  return {
    evaluatedCount,
    averageGrade: computeAverage(studentSubjectAvgs),
    approvedCount,
    failedCount,
    approvalRate,
    failureRate,
    attendanceRate: att.attendanceRate,
    attendanceTotal: att.total,
  };
}

function computeStudentSubjectFinal(
  grades: GradeRecord[],
  studentId: string,
  courseId: string,
  subjectId: string,
  semester: SemesterNumber
): number | null {
  const matching = grades.filter(
    (g) =>
      g.studentId === studentId &&
      g.courseId === courseId &&
      g.subjectId === subjectId &&
      g.semester === semester
  );
  if (matching.length === 0) return null;
  const partials = matching.filter((g) => !g.isExam).map((g) => g.score);
  const exam = matching.find((g) => g.isExam)?.score ?? null;
  return computeFinalGradeWithExam(partials, exam);
}

/**
 * Computes institutional or scoped approval, failure, and attendance statistics
 * broken down by Course, by Subject, or by Teacher (Directiva analytics).
 */
export function computeDirectiveAnalyticsByDimension(params: {
  dimension: "course" | "subject" | "teacher";
  data: SchoolData;
  students: Student[];
  grades: GradeRecord[];
  attendance: AttendanceRecord[];
  semester: SemesterNumber;
}): DimensionPerformanceRow[] {
  const { dimension, data, students, grades, attendance, semester } = params;
  const activeStudents = students.filter((s) => s.status === "activo");

  if (dimension === "course") {
    return data.courses.map((course) => {
      const courseStudents = activeStudents.filter(
        (s) => s.courseId === course.id
      );
      const courseSubjectIds = Array.from(
        new Set(
          grades
            .filter((g) => g.courseId === course.id && g.semester === semester)
            .map((g) => g.subjectId)
        )
      );

      const studentOveralls: number[] = [];
      for (const st of courseStudents) {
        const subAvgs = courseSubjectIds
          .map((sid) =>
            computeStudentSubjectFinal(grades, st.id, course.id, sid, semester)
          )
          .filter((v): v is number => v !== null);
        const overall = computeAverage(subAvgs);
        if (overall !== null) studentOveralls.push(overall);
      }

      const courseAtt = attendance.filter((a) => a.courseId === course.id);
      const summary = summarizePerformance(studentOveralls, courseAtt);

      return {
        id: course.id,
        label: course.name,
        subtitle: course.room,
        studentCount: courseStudents.length,
        ...summary,
      };
    });
  }

  if (dimension === "subject") {
    const activeSubjects = data.subjects.filter((sub) =>
      grades.some((g) => g.subjectId === sub.id && g.semester === semester) ||
      attendance.some((a) => a.subjectId === sub.id)
    );

    return activeSubjects
      .map((sub) => {
        const pairKeys = new Set<string>();
        const studentSet = new Set<string>();
        const finals: number[] = [];

        for (const g of grades) {
          if (g.subjectId !== sub.id || g.semester !== semester) continue;
          const key = `${g.studentId}::${g.courseId}`;
          if (pairKeys.has(key)) continue;
          pairKeys.add(key);
          studentSet.add(g.studentId);
          const fin = computeStudentSubjectFinal(
            grades,
            g.studentId,
            g.courseId,
            sub.id,
            semester
          );
          if (fin !== null) finals.push(fin);
        }

        const subAtt = attendance.filter((a) => a.subjectId === sub.id);
        const summary = summarizePerformance(finals, subAtt);

        return {
          id: sub.id,
          label: `${sub.code} · ${sub.name}`,
          subtitle: `${pairKeys.size} registros evaluados`,
          studentCount: studentSet.size,
          ...summary,
        };
      })
      .sort((a, b) => (b.averageGrade ?? 0) - (a.averageGrade ?? 0));
  }

  // dimension === "teacher"
  return data.teachers
    .map((teacher) => {
      const scopes = getTeacherTeachingScopes(teacher, data);
      const scopePairs = new Set<string>();
      for (const sc of scopes) {
        for (const sid of sc.subjectIds) {
          scopePairs.add(`${sc.courseId}::${sid}`);
        }
      }

      const studentSet = new Set<string>();
      const seenEval = new Set<string>();
      const finals: number[] = [];

      for (const g of grades) {
        if (g.semester !== semester) continue;
        if (!scopePairs.has(`${g.courseId}::${g.subjectId}`)) continue;
        const evalKey = `${g.studentId}::${g.courseId}::${g.subjectId}`;
        if (seenEval.has(evalKey)) continue;
        seenEval.add(evalKey);
        studentSet.add(g.studentId);
        const fin = computeStudentSubjectFinal(
          grades,
          g.studentId,
          g.courseId,
          g.subjectId,
          semester
        );
        if (fin !== null) finals.push(fin);
      }

      const teacherAtt = attendance.filter((a) =>
        scopePairs.has(`${a.courseId}::${a.subjectId}`)
      );
      const summary = summarizePerformance(finals, teacherAtt);

      return {
        id: teacher.id,
        label: teacher.name,
        subtitle:
          teacher.role === "diferencial"
            ? "Ed. Diferencial (PIE)"
            : `${scopes.filter((s) => s.subjectIds.length > 0).length} cursos asignados`,
        studentCount: studentSet.size,
        ...summary,
      };
    })
    .filter((row) => row.evaluatedCount > 0 || row.attendanceTotal > 0)
    .sort((a, b) => (b.averageGrade ?? 0) - (a.averageGrade ?? 0));
}
