import test from "node:test";
import assert from "node:assert/strict";
import {
  canAccessRoute,
  canTeacherManageCourseSubject,
  computeAttendanceStats,
  computeDirectiveAnalyticsByDimension,
  getTeacherTeachingScopes,
  isDirectiveRole,
  isTeacherRole,
  resolveLinkedTeacher,
} from "./rbac.ts";
import { createInitialGuacoldaData } from "../data/seedGuacolda.ts";
import type { AttendanceRecord, GradeRecord, Student, UserProfile } from "../types/academic.ts";

test("role helpers and route guard restrict management paths to Directiva only", () => {
  assert.equal(isDirectiveRole("admin"), true);
  assert.equal(isDirectiveRole("utp"), true);
  assert.equal(isDirectiveRole("docente"), false);
  assert.equal(isTeacherRole("docente"), true);
  assert.equal(isTeacherRole("pie"), true);

  assert.equal(canAccessRoute("admin", "/profesores"), true);
  assert.equal(canAccessRoute("utp", "/usuarios"), true);
  assert.equal(canAccessRoute("docente", "/profesores"), false);
  assert.equal(canAccessRoute("docente", "/asignaturas"), false);
  assert.equal(canAccessRoute("docente", "/jornada"), false);
  assert.equal(canAccessRoute("docente", "/usuarios"), false);
  assert.equal(canAccessRoute("docente", "/reportes"), false);
  assert.equal(canAccessRoute("pie", "/profesores"), false);

  // Teachers CAN access their own Overview, Schedule, Gradebook/Attendance, and Profile
  assert.equal(canAccessRoute("docente", "/"), true);
  assert.equal(canAccessRoute("docente", "/horarios"), true);
  assert.equal(canAccessRoute("docente", "/notas"), true);
  assert.equal(canAccessRoute("docente", "/perfil"), true);
});

test("resolveLinkedTeacher and teacher teaching scopes map assigned courses, subjects, and homeroom accurately", () => {
  const school = createInitialGuacoldaData();
  const lenguajeTeacher = school.teachers.find((t) => t.id === "t-len-1")!;
  assert.ok(lenguajeTeacher);

  const user: UserProfile = {
    id: "usr-1",
    email: "otro@guacolda.cl",
    name: lenguajeTeacher.name,
    avatarUrl: null,
    role: "docente",
    department: "Lenguaje",
    phone: "",
    linkedTeacherId: lenguajeTeacher.id,
    authProvider: "local",
    createdAt: "",
    updatedAt: "",
  };

  const resolved = resolveLinkedTeacher(user, school.teachers);
  assert.equal(resolved?.id, lenguajeTeacher.id);

  const scopes = getTeacherTeachingScopes(resolved, school);
  assert.ok(scopes.length > 0);
  const homeroomScope = scopes.find((s) => s.courseId === lenguajeTeacher.homeroomCourseId);
  assert.equal(homeroomScope?.isHomeroom, true);

  // Can manage Lenguaje in 1A, cannot manage Matemática in 1A
  assert.equal(canTeacherManageCourseSubject(resolved, "1A", "sub-len", school), true);
  assert.equal(canTeacherManageCourseSubject(resolved, "1A", "sub-mat", school), false);
});

test("computeAttendanceStats calculates attendance rate including late arrivals and excluding absent/excused", () => {
  const records: AttendanceRecord[] = [
    { id: "1", studentId: "s1", courseId: "1A", subjectId: "sub-len", date: "2026-03-16", status: "presente", note: "", updatedAt: "" },
    { id: "2", studentId: "s2", courseId: "1A", subjectId: "sub-len", date: "2026-03-16", status: "presente", note: "", updatedAt: "" },
    { id: "3", studentId: "s3", courseId: "1A", subjectId: "sub-len", date: "2026-03-16", status: "atrasado", note: "", updatedAt: "" },
    { id: "4", studentId: "s4", courseId: "1A", subjectId: "sub-len", date: "2026-03-16", status: "ausente", note: "", updatedAt: "" },
    { id: "5", studentId: "s5", courseId: "1A", subjectId: "sub-len", date: "2026-03-16", status: "justificado", note: "", updatedAt: "" },
  ];

  const stats = computeAttendanceStats(records);
  assert.equal(stats.total, 5);
  assert.equal(stats.present, 2);
  assert.equal(stats.late, 1);
  assert.equal(stats.absent, 1);
  assert.equal(stats.excused, 1);
  assert.equal(stats.attendanceRate, 60);
});

test("computeDirectiveAnalyticsByDimension computes approval, failure, and attendance across course, subject, and teacher", () => {
  const school = createInitialGuacoldaData();
  const students: Student[] = [
    {
      id: "st-1", rut: "23.111.111-1", firstName: "Ana", lastName: "A", courseId: "1A",
      email: "", guardianName: "", guardianPhone: "", pieSupport: false, status: "activo", createdAt: "", updatedAt: "",
    },
    {
      id: "st-2", rut: "23.222.222-2", firstName: "Beto", lastName: "B", courseId: "1A",
      email: "", guardianName: "", guardianPhone: "", pieSupport: false, status: "activo", createdAt: "", updatedAt: "",
    },
  ];
  const grades: GradeRecord[] = [
    { id: "g1", studentId: "st-1", courseId: "1A", subjectId: "sub-len", semester: 1, slotIndex: 1, evaluationTitle: "N1", score: 6.0, isExam: false, updatedAt: "" },
    { id: "g2", studentId: "st-2", courseId: "1A", subjectId: "sub-len", semester: 1, slotIndex: 1, evaluationTitle: "N1", score: 3.4, isExam: false, updatedAt: "" },
  ];
  const attendance: AttendanceRecord[] = [
    { id: "a1", studentId: "st-1", courseId: "1A", subjectId: "sub-len", date: "2026-03-16", status: "presente", note: "", updatedAt: "" },
    { id: "a2", studentId: "st-2", courseId: "1A", subjectId: "sub-len", date: "2026-03-16", status: "ausente", note: "", updatedAt: "" },
  ];

  const byCourse = computeDirectiveAnalyticsByDimension({
    dimension: "course", data: school, students, grades, attendance, semester: 1,
  });
  const row1A = byCourse.find((r) => r.id === "1A")!;
  assert.equal(row1A.approvedCount, 1);
  assert.equal(row1A.failedCount, 1);
  assert.equal(row1A.approvalRate, 50);
  assert.equal(row1A.failureRate, 50);
  assert.equal(row1A.attendanceRate, 50);

  const bySubject = computeDirectiveAnalyticsByDimension({
    dimension: "subject", data: school, students, grades, attendance, semester: 1,
  });
  assert.equal(bySubject[0].id, "sub-len");
  assert.equal(bySubject[0].approvalRate, 50);

  const byTeacher = computeDirectiveAnalyticsByDimension({
    dimension: "teacher", data: school, students, grades, attendance, semester: 1,
  });
  assert.ok(byTeacher.some((r) => r.id === "t-len-1" && r.approvalRate === 50));
});
