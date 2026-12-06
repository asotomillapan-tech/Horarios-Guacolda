import type { GradeRecord, Student } from "../types/academic.ts";

export const CHILEAN_MIN_GRADE = 1.0;
export const CHILEAN_MAX_GRADE = 7.0;
export const CHILEAN_PASSING_GRADE = 4.0;
export const EXAM_SLOT_INDEX = 99;
export const MAX_PARTIAL_SLOTS = 8;

export type GradeTone = "excellent" | "good" | "passing" | "failing" | "empty";

/**
 * Parses and validates a Chilean grade input (accepts "6,4", "6.4", "64" -> 6.4).
 * Returns a number rounded to 1 decimal place in [1.0, 7.0], or null if invalid.
 */
export function normalizeChileanGrade(raw: string | number): number | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    const val = raw > 7 && raw <= 70 ? raw / 10 : raw;
    if (val < CHILEAN_MIN_GRADE || val > CHILEAN_MAX_GRADE) return null;
    return Math.round(val * 10) / 10;
  }

  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed) return null;
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  const val = parsed > 7 && parsed <= 70 ? parsed / 10 : parsed;
  if (val < CHILEAN_MIN_GRADE || val > CHILEAN_MAX_GRADE) return null;
  return Math.round(val * 10) / 10;
}

export function formatChileanGrade(score: number | null | undefined): string {
  if (typeof score !== "number" || !Number.isFinite(score)) return "—";
  return score.toFixed(1).replace(".", ",");
}

export function getGradeTone(score: number | null | undefined): GradeTone {
  if (typeof score !== "number" || !Number.isFinite(score)) return "empty";
  if (score >= 6.0) return "excellent";
  if (score >= 5.0) return "good";
  if (score >= CHILEAN_PASSING_GRADE) return "passing";
  return "failing";
}

/**
 * Chilean pedagogical rounding to 1 decimal place (standard half-up on hundredths: 5.95 -> 6.0).
 */
export function roundChileanAverage(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

export function computeAverage(scores: number[]): number | null {
  const valid = scores.filter(
    (s) => Number.isFinite(s) && s >= CHILEAN_MIN_GRADE && s <= CHILEAN_MAX_GRADE
  );
  if (valid.length === 0) return null;
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return roundChileanAverage(sum / valid.length);
}

/**
 * Computes final subject grade: if an exam score exists, blends 70% presentation avg + 30% exam.
 */
export function computeFinalGradeWithExam(
  partialScores: number[],
  examScore: number | null
): number | null {
  const partialAvg = computeAverage(partialScores);
  if (partialAvg === null && examScore === null) return null;
  if (partialAvg === null) return examScore;
  if (examScore === null) return partialAvg;
  return roundChileanAverage(partialAvg * 0.7 + examScore * 0.3);
}

export interface StudentSubjectGradeRow {
  student: Student;
  partials: Array<GradeRecord | null>;
  exam: GradeRecord | null;
  partialAverage: number | null;
  finalAverage: number | null;
  isPassing: boolean | null;
}

export function buildCourseSubjectMatrix(
  students: Student[],
  grades: GradeRecord[],
  courseId: string,
  subjectId: string,
  semester: 1 | 2
): StudentSubjectGradeRow[] {
  const courseStudents = students
    .filter((s) => s.courseId === courseId && s.status === "activo")
    .sort((a, b) =>
      `${a.lastName} ${a.firstName}`.localeCompare(
        `${b.lastName} ${b.firstName}`,
        "es-CL"
      )
    );

  const relevantGrades = grades.filter(
    (g) =>
      g.courseId === courseId &&
      g.subjectId === subjectId &&
      g.semester === semester
  );

  const byStudent = new Map<string, GradeRecord[]>();
  for (const g of relevantGrades) {
    const list = byStudent.get(g.studentId) ?? [];
    list.push(g);
    byStudent.set(g.studentId, list);
  }

  return courseStudents.map((student) => {
    const list = byStudent.get(student.id) ?? [];
    const partials: Array<GradeRecord | null> = Array.from(
      { length: MAX_PARTIAL_SLOTS },
      (_, idx) =>
        list.find((g) => !g.isExam && g.slotIndex === idx + 1) ?? null
    );
    const exam =
      list.find((g) => g.isExam || g.slotIndex === EXAM_SLOT_INDEX) ?? null;

    const partialScores = partials
      .filter((p): p is GradeRecord => p !== null)
      .map((p) => p.score);
    const partialAverage = computeAverage(partialScores);
    const finalAverage = computeFinalGradeWithExam(
      partialScores,
      exam ? exam.score : null
    );

    return {
      student,
      partials,
      exam,
      partialAverage,
      finalAverage,
      isPassing:
        finalAverage === null ? null : finalAverage >= CHILEAN_PASSING_GRADE,
    };
  });
}

export interface StudentSummaryRow {
  student: Student;
  subjectAverages: Record<string, number | null>;
  overallAverage: number | null;
  failingSubjectsCount: number;
  gradeCount: number;
}

export function buildCourseStudentSummaries(
  students: Student[],
  grades: GradeRecord[],
  courseId: string,
  subjectIds: string[],
  semester: 1 | 2
): StudentSummaryRow[] {
  const courseStudents = students
    .filter((s) => s.courseId === courseId && s.status === "activo")
    .sort((a, b) =>
      `${a.lastName} ${a.firstName}`.localeCompare(
        `${b.lastName} ${b.firstName}`,
        "es-CL"
      )
    );

  return courseStudents.map((student) => {
    const studentGrades = grades.filter(
      (g) =>
        g.studentId === student.id &&
        g.courseId === courseId &&
        g.semester === semester
    );

    const subjectAverages: Record<string, number | null> = {};
    const validSubjectAvgs: number[] = [];
    let failingSubjectsCount = 0;

    for (const sid of subjectIds) {
      const subGrades = studentGrades.filter((g) => g.subjectId === sid);
      const partials = subGrades.filter((g) => !g.isExam).map((g) => g.score);
      const exam = subGrades.find((g) => g.isExam)?.score ?? null;
      const avg = computeFinalGradeWithExam(partials, exam);
      subjectAverages[sid] = avg;
      if (avg !== null) {
        validSubjectAvgs.push(avg);
        if (avg < CHILEAN_PASSING_GRADE) {
          failingSubjectsCount++;
        }
      }
    }

    return {
      student,
      subjectAverages,
      overallAverage: computeAverage(validSubjectAvgs),
      failingSubjectsCount,
      gradeCount: studentGrades.length,
    };
  });
}

export function validateStudentInput(input: {
  rut: string;
  firstName: string;
  lastName: string;
  courseId: string;
}): string | null {
  if (!input.firstName.trim() || !input.lastName.trim()) {
    return "Debe ingresar el nombre y apellido del estudiante.";
  }
  if (!input.rut.trim() || input.rut.trim().length < 7) {
    return "Debe ingresar un RUT válido (ej. 21.456.789-K).";
  }
  if (!input.courseId.trim()) {
    return "Debe asignar un curso al estudiante.";
  }
  return null;
}
