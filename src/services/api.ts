import {
  AttendanceRecord,
  AttendanceStatus,
  AuthConfigStatus,
  GradeRecord,
  SemesterNumber,
  Student,
  StudentStatus,
  TursoDatabaseStatus,
  UserProfile,
  UserRole,
} from "../types/academic";
import { SchoolData } from "../types/schedule";

const AUTH_TOKEN_STORAGE_KEY = "guacolda_session_token";

let inMemoryAuthToken: string | null = (() => {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
})();

export function setInMemoryAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignorar si el almacenamiento local no está disponible
  }
}

export function getInMemoryAuthToken(): string | null {
  if (inMemoryAuthToken) return inMemoryAuthToken;
  try {
    const stored = window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    if (stored) {
      inMemoryAuthToken = stored;
    }
  } catch {
    // Ignorar si el almacenamiento local no está disponible
  }
  return inMemoryAuthToken;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(extra ?? {}),
  };
  const token = getInMemoryAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === "string"
        ? data.error
        : `Error de servidor (${res.status})`
    );
  }
  return data as T;
}

export async function fetchAuthMe(): Promise<{
  user: UserProfile | null;
  authConfig: AuthConfigStatus;
}> {
  return apiJson("/api/auth/me", { headers: authHeaders() });
}

export async function fetchGoogleAuthUrl(): Promise<{
  configured: boolean;
  url?: string;
  callbackUrls: { dev: string; shared: string };
}> {
  return apiJson("/api/auth/google/url", { headers: authHeaders() });
}

export async function activateLocalInstitutionalProfile(input: {
  name: string;
  email: string;
  department?: string;
}): Promise<{ token: string; user: UserProfile }> {
  return apiJson("/api/auth/local-profile", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
}

export async function fetchPreviewAccounts(): Promise<{
  enabled: boolean;
  accounts: UserProfile[];
}> {
  return apiJson("/api/auth/preview-accounts", { headers: authHeaders() });
}

export async function switchPreviewAccountApi(
  userId: string
): Promise<{ token: string; user: UserProfile }> {
  return apiJson("/api/auth/preview-switch", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ userId }),
  });
}

export async function logoutSession(): Promise<void> {
  await apiJson("/api/auth/logout", {
    method: "POST",
    headers: authHeaders(),
  });
  setInMemoryAuthToken(null);
}

export async function updateMyProfile(patch: {
  name?: string;
  department?: string;
  phone?: string;
  role?: UserRole;
}): Promise<{ user: UserProfile }> {
  return apiJson("/api/profile", {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(patch),
  });
}

export async function fetchUsersApi(): Promise<UserProfile[]> {
  const res = await apiJson<{ users: UserProfile[] }>("/api/users", {
    headers: authHeaders(),
  });
  return res.users;
}

export async function createUserAdminApi(input: {
  name: string;
  email: string;
  role: UserRole;
  department?: string;
  phone?: string;
  linkedTeacherId?: string | null;
}): Promise<UserProfile> {
  const res = await apiJson<{ user: UserProfile }>("/api/users", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  return res.user;
}

export async function updateUserAdminApi(
  id: string,
  patch: Partial<{
    name: string;
    role: UserRole;
    department: string;
    phone: string;
    linkedTeacherId: string | null;
  }>
): Promise<UserProfile> {
  const res = await apiJson<{ user: UserProfile }>(
    `/api/users/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: authHeaders(),
      body: JSON.stringify(patch),
    }
  );
  return res.user;
}

export async function deleteUserAdminApi(id: string): Promise<void> {
  await apiJson(`/api/users/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
}

export async function fetchDatabaseStatus(): Promise<TursoDatabaseStatus> {
  return apiJson("/api/db/status", { headers: authHeaders() });
}

export async function fetchSchoolStateRemote(): Promise<{
  data: SchoolData | null;
  updatedAt: string | null;
}> {
  return apiJson("/api/school-state", { headers: authHeaders() });
}

export async function syncSchoolStateRemote(
  data: SchoolData
): Promise<{ updatedAt: string }> {
  return apiJson("/api/school-state", {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({ data }),
  });
}

export async function fetchStudents(courseId?: string): Promise<Student[]> {
  const qs = courseId ? `?courseId=${encodeURIComponent(courseId)}` : "";
  const res = await apiJson<{ students: Student[] }>(`/api/students${qs}`, {
    headers: authHeaders(),
  });
  return res.students;
}

export async function createStudentApi(input: {
  rut: string;
  firstName: string;
  lastName: string;
  courseId: string;
  email?: string;
  guardianName?: string;
  guardianPhone?: string;
  pieSupport?: boolean;
}): Promise<Student> {
  const res = await apiJson<{ student: Student }>("/api/students", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  return res.student;
}

export async function updateStudentApi(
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
): Promise<Student> {
  const res = await apiJson<{ student: Student }>(
    `/api/students/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: authHeaders(),
      body: JSON.stringify(patch),
    }
  );
  return res.student;
}

export async function deleteStudentApi(id: string): Promise<void> {
  await apiJson(`/api/students/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
}

export async function fetchGrades(filters?: {
  courseId?: string;
  subjectId?: string;
  semester?: SemesterNumber;
}): Promise<GradeRecord[]> {
  const params = new URLSearchParams();
  if (filters?.courseId) params.set("courseId", filters.courseId);
  if (filters?.subjectId) params.set("subjectId", filters.subjectId);
  if (filters?.semester) params.set("semester", String(filters.semester));
  const qs = params.toString() ? `?${params.toString()}` : "";
  const res = await apiJson<{ grades: GradeRecord[] }>(`/api/grades${qs}`, {
    headers: authHeaders(),
  });
  return res.grades;
}

export async function upsertGradeApi(input: {
  studentId: string;
  courseId: string;
  subjectId: string;
  semester: SemesterNumber;
  slotIndex: number;
  evaluationTitle: string;
  score: number;
  isExam: boolean;
}): Promise<GradeRecord> {
  const res = await apiJson<{ grade: GradeRecord }>("/api/grades", {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  return res.grade;
}

export async function deleteGradeApi(input: {
  studentId: string;
  courseId?: string;
  subjectId: string;
  semester: SemesterNumber;
  slotIndex: number;
}): Promise<void> {
  await apiJson("/api/grades", {
    method: "DELETE",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
}

export async function fetchAttendance(filters?: {
  courseId?: string;
  subjectId?: string;
  date?: string;
}): Promise<AttendanceRecord[]> {
  const params = new URLSearchParams();
  if (filters?.courseId) params.set("courseId", filters.courseId);
  if (filters?.subjectId) params.set("subjectId", filters.subjectId);
  if (filters?.date) params.set("date", filters.date);
  const qs = params.toString() ? `?${params.toString()}` : "";
  const res = await apiJson<{ attendance: AttendanceRecord[] }>(
    `/api/attendance${qs}`,
    { headers: authHeaders() }
  );
  return res.attendance;
}

export async function saveAttendanceBatchApi(
  records: Array<{
    studentId: string;
    courseId: string;
    subjectId: string;
    date: string;
    status: AttendanceStatus;
    note?: string;
  }>
): Promise<AttendanceRecord[]> {
  const res = await apiJson<{ attendance: AttendanceRecord[] }>(
    "/api/attendance",
    {
      method: "PUT",
      headers: authHeaders(),
      body: JSON.stringify({ records }),
    }
  );
  return res.attendance;
}
