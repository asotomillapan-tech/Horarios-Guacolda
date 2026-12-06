import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCourseSubjectMatrix,
  computeAverage,
  computeFinalGradeWithExam,
  formatChileanGrade,
  getGradeTone,
  normalizeChileanGrade,
  validateStudentInput,
} from "./gradebook";
import { GradeRecord, Student } from "../types/academic";

test("normalizeChileanGrade parses comma, dot, and 2-digit shorthand grades on 1.0–7.0 scale", () => {
  assert.equal(normalizeChileanGrade("6,4"), 6.4);
  assert.equal(normalizeChileanGrade("5.8"), 5.8);
  assert.equal(normalizeChileanGrade("64"), 6.4);
  assert.equal(normalizeChileanGrade(4), 4.0);
  assert.equal(normalizeChileanGrade("1,0"), 1.0);
  assert.equal(normalizeChileanGrade("7,0"), 7.0);
  assert.equal(normalizeChileanGrade("7,5"), null);
  assert.equal(normalizeChileanGrade("0,8"), null);
  assert.equal(normalizeChileanGrade("abc"), null);
  assert.equal(normalizeChileanGrade(""), null);
});

test("computeAverage and computeFinalGradeWithExam follow Chilean rounding and 70/30 exam weighting", () => {
  assert.equal(computeAverage([6.0, 5.9]), 6.0);
  assert.equal(computeAverage([3.8, 3.9, 4.0]), 3.9);
  assert.equal(computeAverage([]), null);

  // 6.0 * 0.7 + 5.0 * 0.3 = 4.2 + 1.5 = 5.7
  assert.equal(computeFinalGradeWithExam([6.0, 6.0], 5.0), 5.7);
  // Without exam, returns partial average
  assert.equal(computeFinalGradeWithExam([5.4, 6.2], null), 5.8);
  assert.equal(formatChileanGrade(5.8), "5,8");
  assert.equal(formatChileanGrade(null), "—");
});

test("getGradeTone maps Chilean thresholds accurately", () => {
  assert.equal(getGradeTone(6.5), "excellent");
  assert.equal(getGradeTone(5.3), "good");
  assert.equal(getGradeTone(4.0), "passing");
  assert.equal(getGradeTone(3.9), "failing");
  assert.equal(getGradeTone(null), "empty");
});

test("buildCourseSubjectMatrix sorts students alphabetically and maps partial + exam slots", () => {
  const students: Student[] = [
    {
      id: "st-2",
      rut: "22.111.222-3",
      firstName: "Valentina",
      lastName: "Millaleo",
      courseId: "1A",
      email: "v@liceo.cl",
      guardianName: "Rosa Millaleo",
      guardianPhone: "+56 9 1111 2222",
      pieSupport: false,
      status: "activo",
      createdAt: "2026-03-01",
      updatedAt: "2026-03-01",
    },
    {
      id: "st-1",
      rut: "22.333.444-5",
      firstName: "Benjamín",
      lastName: "Antilaf",
      courseId: "1A",
      email: "b@liceo.cl",
      guardianName: "Pedro Antilaf",
      guardianPhone: "+56 9 3333 4444",
      pieSupport: true,
      status: "activo",
      createdAt: "2026-03-01",
      updatedAt: "2026-03-01",
    },
  ];

  const grades: GradeRecord[] = [
    {
      id: "g1",
      studentId: "st-1",
      courseId: "1A",
      subjectId: "sub-mat",
      semester: 1,
      slotIndex: 1,
      evaluationTitle: "Prueba 1",
      score: 6.0,
      isExam: false,
      updatedAt: "2026-03-10",
    },
    {
      id: "g2",
      studentId: "st-1",
      courseId: "1A",
      subjectId: "sub-mat",
      semester: 1,
      slotIndex: 2,
      evaluationTitle: "Prueba 2",
      score: 5.0,
      isExam: false,
      updatedAt: "2026-04-10",
    },
    {
      id: "g3",
      studentId: "st-1",
      courseId: "1A",
      subjectId: "sub-mat",
      semester: 1,
      slotIndex: 99,
      evaluationTitle: "Examen Semestral",
      score: 6.5,
      isExam: true,
      updatedAt: "2026-06-20",
    },
  ];

  const rows = buildCourseSubjectMatrix(students, grades, "1A", "sub-mat", 1);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].student.id, "st-1");
  assert.equal(rows[0].partialAverage, 5.5);
  // 5.5 * 0.7 + 6.5 * 0.3 = 3.85 + 1.95 = 5.8
  assert.equal(rows[0].finalAverage, 5.8);
  assert.equal(rows[0].isPassing, true);
  assert.equal(rows[1].finalAverage, null);
});

test("validateStudentInput enforces required fields", () => {
  assert.ok(
    validateStudentInput({ rut: "", firstName: "Ana", lastName: "Cayul", courseId: "1A" })
  );
  assert.ok(
    validateStudentInput({ rut: "22.111.222-K", firstName: "", lastName: "Cayul", courseId: "1A" })
  );
  assert.equal(
    validateStudentInput({ rut: "22.111.222-K", firstName: "Ana", lastName: "Cayul", courseId: "1A" }),
    null
  );
});
