export type UserRole = "admin" | "utp" | "docente" | "pie";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  role: UserRole;
  department: string;
  phone: string;
  /** Links a docente/pie user account to a Teacher record in the schedule */
  linkedTeacherId: string | null;
  authProvider: "google" | "local";
  createdAt: string;
  updatedAt: string;
}

export interface AuthConfigStatus {
  googleConfigured: boolean;
  tursoMode: "turso" | "local_libsql";
  tursoConnected: boolean;
  callbackUrls: {
    dev: string;
    shared: string;
  };
}

export type StudentStatus = "activo" | "retirado" | "trasladado";

export interface Student {
  id: string;
  rut: string;
  firstName: string;
  lastName: string;
  courseId: string;
  email: string;
  guardianName: string;
  guardianPhone: string;
  pieSupport: boolean;
  status: StudentStatus;
  createdAt: string;
  updatedAt: string;
}

export type SemesterNumber = 1 | 2;

export interface GradeRecord {
  id: string;
  studentId: string;
  courseId: string;
  subjectId: string;
  semester: SemesterNumber;
  /** 1..8 for partial evaluations, 99 for final semester exam */
  slotIndex: number;
  evaluationTitle: string;
  /** Chilean grading scale: 1.0 to 7.0 */
  score: number;
  isExam: boolean;
  updatedAt: string;
}

export type AttendanceStatus = "presente" | "ausente" | "atrasado" | "justificado";

export interface AttendanceRecord {
  id: string;
  studentId: string;
  courseId: string;
  subjectId: string;
  /** ISO date string YYYY-MM-DD */
  date: string;
  status: AttendanceStatus;
  note: string;
  updatedAt: string;
}

export interface TursoDatabaseStatus {
  mode: "turso" | "local_libsql";
  connected: boolean;
  counts: {
    users: number;
    students: number;
    grades: number;
    attendance: number;
    hasSchoolState: boolean;
  };
  lastSchoolSyncAt: string | null;
}
