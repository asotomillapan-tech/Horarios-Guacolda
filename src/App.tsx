import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  Course,
  CourseSubjectRequirement,
  DAYS_OF_WEEK,
  ScheduleEntry,
  SchoolData,
  Subject,
  Teacher,
  TimeBlock,
  getAllowedSpecialtiesForGrade,
  getSubjectPlans,
} from "./types/schedule";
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
} from "./types/academic";
import {
  LocalSnapshot,
  createLocalSnapshot,
  deleteLocalSnapshot,
  getLastSavedAt,
  hydrateSchoolDataFromLocalDB,
  loadLocalSnapshots,
  loadSchoolData,
  normalizeSchoolData,
  parseSchoolDataBackupJson,
  requestPersistentStorage,
  resetSchoolData,
  saveSchoolData,
} from "./utils/storage";
import {
  autoGenerateSchedule,
  getClassBlocks,
  validateFullSchedule,
} from "./utils/schedulerRules";
import {
  canAccessRoute,
  isDirectiveRole,
  resolveLinkedTeacher,
} from "./utils/rbac";
import {
  activateLocalInstitutionalProfile,
  createStudentApi,
  createUserAdminApi,
  deleteGradeApi,
  deleteStudentApi,
  deleteUserAdminApi,
  fetchAttendance,
  fetchAuthMe,
  fetchDatabaseStatus,
  fetchGoogleAuthUrl,
  fetchGrades,
  fetchPreviewAccounts,
  fetchSchoolStateRemote,
  fetchStudents,
  fetchUsersApi,
  logoutSession,
  saveAttendanceBatchApi,
  setInMemoryAuthToken,
  switchPreviewAccountApi,
  syncSchoolStateRemote,
  updateMyProfile,
  updateStudentApi,
  updateUserAdminApi,
  upsertGradeApi,
} from "./services/api";
import { AppShell } from "./components/AppShell";
import { OverviewView } from "./components/OverviewView";
import { TimetableView } from "./components/TimetableView";
import { GradebookView } from "./components/GradebookView";
import { ProfileView } from "./components/ProfileView";
import { TeachersView } from "./components/TeachersView";
import { SubjectsView } from "./components/SubjectsView";
import { BellScheduleView } from "./components/BellScheduleView";
import { AuditReportsView } from "./components/AuditReportsView";
import { UsersRolesView } from "./components/UsersRolesView";
import { WelcomeView } from "./components/WelcomeView";

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();

  const [data, setData] = useState<SchoolData>(() => loadSchoolData());
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(() =>
    getLastSavedAt()
  );
  const [snapshots, setSnapshots] = useState<LocalSnapshot[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  // Turso + Google Auth + Academic State
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfigStatus | null>(null);
  const [dbStatus, setDbStatus] = useState<TursoDatabaseStatus | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [previewAccounts, setPreviewAccounts] = useState<UserProfile[]>([]);
  const [rolePreview, setRolePreview] = useState<{
    role: UserRole;
    teacherId: string | null;
  } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [academicLoading, setAcademicLoading] = useState(false);

  const canUseRolePreview = Boolean(user && isDirectiveRole(user.role));
  const activeRolePreview = canUseRolePreview ? rolePreview : null;

  const effectiveRole: UserRole = activeRolePreview
    ? activeRolePreview.role
    : user?.role ?? "docente";
  const isDirective = isDirectiveRole(effectiveRole);
  const linkedTeacher = useMemo(() => {
    if (activeRolePreview) {
      return activeRolePreview.teacherId
        ? data.teachers.find((t) => t.id === activeRolePreview.teacherId) ??
            null
        : null;
    }
    return resolveLinkedTeacher(user, data.teachers);
  }, [activeRolePreview, user, data.teachers]);

  const isFirstMountRef = useRef(true);
  const dataRef = useRef(data);
  dataRef.current = data;

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const refreshTursoData = useCallback(async () => {
    try {
      const meRes = await fetchAuthMe();
      setUser(meRes.user);
      setAuthConfig(meRes.authConfig);

      if (!meRes.user) {
        setDbStatus(null);
        setStudents([]);
        setGrades([]);
        setAttendance([]);
        setUsers([]);
        setPreviewAccounts([]);
        setRolePreview(null);
        return;
      }

      setAcademicLoading(true);
      const [
        statusRes,
        studentList,
        gradeList,
        attendanceList,
        previewRes,
      ] = await Promise.all([
        fetchDatabaseStatus(),
        fetchStudents(),
        fetchGrades(),
        fetchAttendance(),
        fetchPreviewAccounts().catch(() => ({ enabled: false, accounts: [] })),
      ]);
      setDbStatus(statusRes);
      setStudents(studentList);
      setGrades(gradeList);
      setAttendance(attendanceList);
      setPreviewAccounts(previewRes.enabled ? previewRes.accounts : []);

      if (isDirectiveRole(meRes.user.role)) {
        const userList = await fetchUsersApi().catch(() => []);
        setUsers(userList);
      } else {
        setUsers([]);
      }
    } catch {
      // Offline or unreachable backend: remain on login gate safely
    } finally {
      setAuthLoading(false);
      setAcademicLoading(false);
    }
  }, []);

// Hydrate local IndexedDB + Turso academic records on mount
  useEffect(() => {
    requestPersistentStorage();
    void loadLocalSnapshots().then(setSnapshots);
    void hydrateSchoolDataFromLocalDB().then((env) => {
      const localTs = getLastSavedAt();
      if (
        env &&
        (!localTs ||
          Number.isNaN(Date.parse(localTs)) ||
          Date.parse(env.savedAt) > Date.parse(localTs))
      ) {
        setData(env.data);
        setLastSavedAt(env.savedAt);
      } else if (!localTs) {
        const saved = saveSchoolData(dataRef.current);
        setLastSavedAt(saved);
      }
    });

    // 1. Primero revisa si el login volvió con ?oauth_token=... o si ya había sesión guardada
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get("oauth_token");
    if (urlToken) {
      try {
        window.localStorage.setItem("guacolda_session_token", urlToken);
      } catch {
        // Ignorar si el navegador bloquea localStorage
      }
      setInMemoryAuthToken(urlToken);
      window.history.replaceState({}, "", window.location.pathname);
      showNotice("Sesión iniciada correctamente con Google.");
    } else {
      try {
        const savedToken = window.localStorage.getItem("guacolda_session_token");
        if (savedToken) {
          setInMemoryAuthToken(savedToken);
        }
      } catch {
        // Ignorar
      }
    }

    // 2. Recién ahora consulta al servidor con el token ya cargado
    void refreshTursoData();
  }, [refreshTursoData, showNotice]);

  // Google OAuth popup postMessage listener
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin || "";
      const allowedOrigin =
        origin === window.location.origin ||
        origin.endsWith(".run.app") ||
        origin.endsWith(".workers.dev") ||
        origin.endsWith(".pages.dev") ||
        origin.includes("localhost");
      if (!allowedOrigin) return;

      if (event.data?.type === "OAUTH_AUTH_SUCCESS" && event.data?.token) {
        try {
          window.localStorage.setItem("guacolda_session_token", String(event.data.token));
        } catch {
          // Ignorar
        }
        setInMemoryAuthToken(String(event.data.token));
        if (event.data.user) {
          setUser(event.data.user as UserProfile);
        }
        void refreshTursoData();
        showNotice("Sesión iniciada correctamente con Google.");
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [refreshTursoData, showNotice]);

  // Persist schedule changes locally
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    const saved = saveSchoolData(data);
    setLastSavedAt(saved);
  }, [data]);

  const hardViolations = useMemo(
    () => validateFullSchedule(data).filter((v) => v.severity === "error"),
    [data]
  );

  // Google OAuth Popup Handler
  const handleGoogleLogin = async () => {
    try {
      const res = await fetchGoogleAuthUrl();
      if (!res.configured || !res.url) {
        showNotice(
          "El acceso con Google aún no está activado en este servidor. Configura GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET."
        );
        return;
      }
window.location.href = res.url;
    } catch (err) {
      showNotice(
        err instanceof Error
          ? err.message
          : "No se pudo iniciar la autenticación con Google."
      );
    }
  };

  const handleActivateLocalProfile = async (input: {
    name: string;
    email: string;
    department: string;
  }) => {
    const res = await activateLocalInstitutionalProfile(input);
    setInMemoryAuthToken(res.token);
    setUser(res.user);
    await refreshTursoData();
    showNotice(`Perfil de ${res.user.name} activado y guardado en Turso.`);
  };

  const handleSetRolePreview = (
    next: { role: UserRole; teacherId: string | null } | null
  ) => {
    if (!canUseRolePreview) return;
    setRolePreview(next);
    const nextRole = next ? next.role : user?.role ?? "admin";
    if (!canAccessRoute(nextRole, location.pathname)) {
      navigate("/", { replace: true });
    }
    if (next) {
      const t = next.teacherId
        ? data.teachers.find((item) => item.id === next.teacherId)
        : null;
      showNotice(
        t
          ? `Vista previa activa como ${t.name}.`
          : "Vista previa de rol docente activada."
      );
    } else {
      showNotice("Regresaste a la vista de Gestión Directiva.");
    }
  };

  const handleSwitchPreviewAccount = async (userId: string) => {
    const res = await switchPreviewAccountApi(userId);
    setInMemoryAuthToken(res.token);
    setUser(res.user);
    setRolePreview(null);
    if (!canAccessRoute(res.user.role, location.pathname)) {
      navigate("/", { replace: true });
    }
    await refreshTursoData();
    showNotice(`Vista cambiada a ${res.user.name}.`);
  };

  const handleUpdateProfile = async (patch: {
    name?: string;
    department?: string;
    phone?: string;
    role?: UserRole;
  }) => {
    const res = await updateMyProfile(patch);
    setUser(res.user);
    await refreshTursoData();
    showNotice("Perfil actualizado correctamente en Turso.");
  };

  const handleLogout = async () => {
    try {
      await logoutSession();
    } catch {
      setInMemoryAuthToken(null);
    }
    setUser(null);
    setRolePreview(null);
    setDbStatus(null);
    setStudents([]);
    setGrades([]);
    setAttendance([]);
    setUsers([]);
    navigate("/", { replace: true });
    await refreshTursoData();
    showNotice("Sesión cerrada.");
  };

  const handleSyncTimetableToTurso = async () => {
    await syncSchoolStateRemote(data);
    const status = await fetchDatabaseStatus();
    setDbStatus(status);
    showNotice("Horarios y plan oficial respaldados en Turso.");
  };

  const handleReloadFromTurso = async () => {
    const remote = await fetchSchoolStateRemote();
    if (remote.data) {
      const normalized = normalizeSchoolData(remote.data);
      if (normalized) {
        setData(normalized);
      }
    }
    await refreshTursoData();
    showNotice("Datos actualizados desde la base de datos Turso.");
  };

  // Directive-only User & Role Management handlers
  const handleCreateUser = async (input: {
    name: string;
    email: string;
    role: UserRole;
    department?: string;
    linkedTeacherId?: string | null;
  }) => {
    const created = await createUserAdminApi(input);
    setUsers((prev) => [...prev, created]);
    const [status, previewRes] = await Promise.all([
      fetchDatabaseStatus().catch(() => null),
      fetchPreviewAccounts().catch(() => null),
    ]);
    if (status) setDbStatus(status);
    if (previewRes?.enabled) setPreviewAccounts(previewRes.accounts);
    showNotice(`Usuario ${created.name} registrado en Turso.`);
  };

  const handleUpdateUser = async (
    userId: string,
    patch: {
      role?: UserRole;
      department?: string;
      linkedTeacherId?: string | null;
    }
  ) => {
    const updated = await updateUserAdminApi(userId, patch);
    setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
    if (user?.id === userId) {
      setUser(updated);
    }
    const previewRes = await fetchPreviewAccounts().catch(() => null);
    if (previewRes?.enabled) setPreviewAccounts(previewRes.accounts);
    showNotice(`Permisos de ${updated.name} actualizados.`);
  };

  const handleDeleteUser = async (userId: string) => {
    await deleteUserAdminApi(userId);
    setUsers((prev) => prev.filter((u) => u.id !== userId));
    const [status, previewRes] = await Promise.all([
      fetchDatabaseStatus().catch(() => null),
      fetchPreviewAccounts().catch(() => null),
    ]);
    if (status) setDbStatus(status);
    if (previewRes?.enabled) setPreviewAccounts(previewRes.accounts);
    showNotice("Usuario eliminado del directorio.");
  };

  // Academic CRUD (Students & Grades backed by Turso)
  const handleUpsertGrade = async (input: {
    studentId: string;
    courseId: string;
    subjectId: string;
    semester: SemesterNumber;
    slotIndex: number;
    evaluationTitle: string;
    score: number;
    isExam: boolean;
  }) => {
    const saved = await upsertGradeApi(input);
    setGrades((prev) => {
      const filtered = prev.filter(
        (g) =>
          !(
            g.studentId === saved.studentId &&
            g.subjectId === saved.subjectId &&
            g.semester === saved.semester &&
            g.slotIndex === saved.slotIndex
          )
      );
      return [...filtered, saved];
    });
    const status = await fetchDatabaseStatus().catch(() => null);
    if (status) setDbStatus(status);
    showNotice("Calificación guardada en la base de datos.");
  };

  const handleDeleteGrade = async (input: {
    studentId: string;
    courseId: string;
    subjectId: string;
    semester: SemesterNumber;
    slotIndex: number;
  }) => {
    await deleteGradeApi(input);
    setGrades((prev) =>
      prev.filter(
        (g) =>
          !(
            g.studentId === input.studentId &&
            g.subjectId === input.subjectId &&
            g.semester === input.semester &&
            g.slotIndex === input.slotIndex
          )
      )
    );
    const status = await fetchDatabaseStatus().catch(() => null);
    if (status) setDbStatus(status);
    showNotice("Calificación eliminada.");
  };

  const handleSaveAttendanceBatch = async (
    records: Array<{
      studentId: string;
      courseId: string;
      subjectId: string;
      date: string;
      status: AttendanceStatus;
      note?: string;
    }>
  ) => {
    const saved = await saveAttendanceBatchApi(records);
    setAttendance((prev) => {
      const keySet = new Set(
        saved.map((r) => `${r.studentId}::${r.subjectId}::${r.date}`)
      );
      const retained = prev.filter(
        (r) => !keySet.has(`${r.studentId}::${r.subjectId}::${r.date}`)
      );
      return [...retained, ...saved];
    });
    const status = await fetchDatabaseStatus().catch(() => null);
    if (status) setDbStatus(status);
    showNotice(`Asistencia guardada (${saved.length} registros en Turso).`);
  };

  const handleCreateStudent = async (input: {
    rut: string;
    firstName: string;
    lastName: string;
    courseId: string;
    email?: string;
    guardianName?: string;
    guardianPhone?: string;
    pieSupport?: boolean;
  }) => {
    const created = await createStudentApi(input);
    setStudents((prev) => [...prev, created]);
    const status = await fetchDatabaseStatus().catch(() => null);
    if (status) setDbStatus(status);
    showNotice(
      `Estudiante ${created.firstName} ${created.lastName} registrado en Turso.`
    );
  };

  const handleUpdateStudent = async (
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
  ) => {
    const updated = await updateStudentApi(id, patch);
    setStudents((prev) => prev.map((s) => (s.id === id ? updated : s)));
    showNotice(`Ficha de ${updated.firstName} ${updated.lastName} actualizada.`);
  };

  const handleDeleteStudent = async (id: string) => {
    await deleteStudentApi(id);
    setStudents((prev) => prev.filter((s) => s.id !== id));
    setGrades((prev) => prev.filter((g) => g.studentId !== id));
    const status = await fetchDatabaseStatus().catch(() => null);
    if (status) setDbStatus(status);
    showNotice("Estudiante eliminado del registro.");
  };

  // Timetable & School Management Handlers (preserved verbatim)
  const handleSaveEntry = (entry: ScheduleEntry) => {
    setData((prev) => {
      const filtered = prev.entries.filter(
        (e) =>
          e.id !== entry.id &&
          !(
            e.courseId === entry.courseId &&
            e.day === entry.day &&
            e.blockId === entry.blockId
          )
      );
      return { ...prev, entries: [...filtered, entry] };
    });
    showNotice("Bloque horario actualizado correctamente.");
  };

  const handleDeleteEntry = (entryId: string) => {
    setData((prev) => ({
      ...prev,
      entries: prev.entries.filter((e) => e.id !== entryId),
    }));
    showNotice("Bloque liberado del horario.");
  };

  const handleAutoGenerate = (mode: "fill" | "rebuild") => {
    setData((prev) => {
      const res = autoGenerateSchedule(prev, {
        keepExisting: mode === "fill",
      });
      if (res.unplacedCount === 0) {
        showNotice(
          mode === "rebuild"
            ? `Horario reorganizado completamente (${res.entries.length} bloques sin conflictos).`
            : `Se completaron ${res.placedCount} bloques pendientes sin conflictos.`
        );
      } else {
        showNotice(
          `Se asignaron ${res.placedCount} bloques. Quedaron ${res.unplacedCount} sin asignar por disponibilidad.`
        );
      }
      return { ...prev, entries: res.entries };
    });
  };

  const handleClearCourse = (courseId: string) => {
    const course = data.courses.find((c) => c.id === courseId);
    setData((prev) => ({
      ...prev,
      entries: prev.entries.filter((e) => e.courseId !== courseId),
    }));
    showNotice(`Se limpió el horario de ${course?.name ?? courseId}.`);
  };

  const handleSaveTeacher = (teacher: Teacher) => {
    const syncedCourseIds =
      teacher.role === "asignatura" &&
      teacher.homeroomCourseId &&
      teacher.courseIds.length > 0 &&
      !teacher.courseIds.includes(teacher.homeroomCourseId)
        ? [...teacher.courseIds, teacher.homeroomCourseId]
        : [...teacher.courseIds];

    const finalTeacher: Teacher = {
      ...teacher,
      courseIds: syncedCourseIds,
    };

    setData((prev) => {
      const normalized = prev.teachers.map((t) => {
        if (
          finalTeacher.homeroomCourseId &&
          t.id !== finalTeacher.id &&
          t.homeroomCourseId === finalTeacher.homeroomCourseId
        ) {
          return { ...t, homeroomCourseId: null };
        }
        return t;
      });
      const exists = normalized.some((t) => t.id === finalTeacher.id);
      const nextTeachers = exists
        ? normalized.map((t) => (t.id === finalTeacher.id ? finalTeacher : t))
        : [...normalized, finalTeacher];

      return { ...prev, teachers: nextTeachers };
    });
    showNotice(
      `Perfil, cursos y disponibilidad de ${finalTeacher.name} guardados.`
    );
  };

  const handleDeleteTeacher = (teacherId: string) => {
    setData((prev) => ({
      ...prev,
      teachers: prev.teachers.filter((t) => t.id !== teacherId),
      entries: prev.entries
        .filter((e) => e.teacherId !== teacherId)
        .map((e) =>
          e.supportTeacherId === teacherId
            ? { ...e, supportTeacherId: null }
            : e
        ),
      requirements: prev.requirements.map((r) => ({
        ...r,
        preferredTeacherId:
          r.preferredTeacherId === teacherId ? undefined : r.preferredTeacherId,
        supportTeacherId:
          r.supportTeacherId === teacherId ? undefined : r.supportTeacherId,
      })),
    }));
    showNotice("Docente eliminado del registro.");
  };

  const handleAddSubject = (
    subject: Subject,
    options?: { autoIntegrateCourses?: boolean; defaultHours?: number }
  ) => {
    setData((prev) => {
      const nextReqs = [...prev.requirements];
      if (options?.autoIntegrateCourses) {
        const plans = getSubjectPlans(subject);
        const matchingCourses = prev.courses.filter(
          (c) => plans.includes("plan_general") || plans.includes(c.specialty)
        );
        for (const course of matchingCourses) {
          const already = nextReqs.some(
            (r) => r.courseId === course.id && r.subjectId === subject.id
          );
          if (!already) {
            nextReqs.push({
              courseId: course.id,
              subjectId: subject.id,
              weeklyHours: options.defaultHours ?? 2,
            });
          }
        }
      }
      return {
        ...prev,
        subjects: [...prev.subjects, subject],
        requirements: nextReqs,
      };
    });
    showNotice(
      options?.autoIntegrateCourses
        ? `Asignatura "${subject.name}" creada e integrada a los cursos correspondientes.`
        : `Asignatura "${subject.name}" agregada al catálogo.`
    );
  };

  const handleUpdateSubject = (updated: Subject) => {
    setData((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => (s.id === updated.id ? updated : s)),
    }));
    showNotice(`Asignatura "${updated.name}" actualizada.`);
  };

  const handleDeleteSubject = (subjectId: string) => {
    setData((prev) => ({
      ...prev,
      subjects: prev.subjects.filter((s) => s.id !== subjectId),
      requirements: prev.requirements.filter((r) => r.subjectId !== subjectId),
      entries: prev.entries.filter((e) => e.subjectId !== subjectId),
      teachers: prev.teachers.map((t) => ({
        ...t,
        subjectIds: t.subjectIds.filter((id) => id !== subjectId),
      })),
    }));
    showNotice("Asignatura eliminada del catálogo.");
  };

  const handleUpdateRequirement = (req: CourseSubjectRequirement) => {
    setData((prev) => {
      const exists = prev.requirements.some(
        (r) => r.courseId === req.courseId && r.subjectId === req.subjectId
      );
      const nextReqs = exists
        ? prev.requirements.map((r) =>
            r.courseId === req.courseId && r.subjectId === req.subjectId
              ? req
              : r
          )
        : [...prev.requirements, req];
      return { ...prev, requirements: nextReqs };
    });
  };

  const handleRemoveRequirement = (courseId: string, subjectId: string) => {
    setData((prev) => ({
      ...prev,
      requirements: prev.requirements.filter(
        (r) => !(r.courseId === courseId && r.subjectId === subjectId)
      ),
    }));
  };

  const handleAddCourse = (course: Course) => {
    setData((prev) => {
      if (prev.courses.some((c) => c.id === course.id)) return prev;
      const baseReqs: CourseSubjectRequirement[] =
        course.grade <= 2
          ? [
              { courseId: course.id, subjectId: "sub-len", weeklyHours: 6 },
              { courseId: course.id, subjectId: "sub-map", weeklyHours: 5 },
              { courseId: course.id, subjectId: "sub-ing", weeklyHours: 3 },
              { courseId: course.id, subjectId: "sub-mat", weeklyHours: 6 },
              { courseId: course.id, subjectId: "sub-his", weeklyHours: 4 },
              { courseId: course.id, subjectId: "sub-bio", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-fis", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-qui", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-tec", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-alf", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-art", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-efi", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-rel", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-cco", weeklyHours: 2 },
            ]
          : [
              { courseId: course.id, subjectId: "sub-len", weeklyHours: 3 },
              { courseId: course.id, subjectId: "sub-map", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-ing", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-mat", weeklyHours: 3 },
              { courseId: course.id, subjectId: "sub-ciu", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-fil", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-ccp", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-efi", weeklyHours: 2 },
              { courseId: course.id, subjectId: "sub-rel", weeklyHours: 1 },
              { courseId: course.id, subjectId: "sub-ccu", weeklyHours: 1 },
            ];
      return {
        ...prev,
        courses: [...prev.courses, course],
        requirements: [...prev.requirements, ...baseReqs],
      };
    });
    showNotice(`Curso ${course.name} creado con plan base oficial.`);
  };

  const handleUpdateCourse = (updated: Course) => {
    setData((prev) => {
      const prevCourse = prev.courses.find((c) => c.id === updated.id);
      if (!prevCourse) return prev;

      const allowed = getAllowedSpecialtiesForGrade(updated.grade);
      const normalizedSpecialty = allowed.includes(updated.specialty)
        ? updated.specialty
        : allowed[0];
      const normalizedSection =
        updated.section.trim().toUpperCase() || prevCourse.section;
      const normalizedRoom = updated.room.trim() || prevCourse.room;
      const normalizedCourse: Course = {
        ...updated,
        section: normalizedSection,
        specialty: normalizedSpecialty,
        room: normalizedRoom,
        name: `${updated.grade}º Medio ${normalizedSection}`,
      };

      const prevConsejo = prevCourse.grade <= 2 ? "sub-cco" : "sub-ccu";
      const nextConsejo = normalizedCourse.grade <= 2 ? "sub-cco" : "sub-ccu";
      const gradeSwitchedJefatura = prevConsejo !== nextConsejo;

      const nextRequirements = prev.requirements.map((r) => {
        if (
          r.courseId === normalizedCourse.id &&
          gradeSwitchedJefatura &&
          r.subjectId === prevConsejo
        ) {
          return { ...r, subjectId: nextConsejo };
        }
        return r;
      });

      const nextEntries = prev.entries.map((e) => {
        if (e.courseId !== normalizedCourse.id) return e;
        const nextSubjId =
          gradeSwitchedJefatura && e.subjectId === prevConsejo
            ? nextConsejo
            : e.subjectId;
        const nextEntryRoom =
          e.room === prevCourse.room ? normalizedRoom : e.room;
        return {
          ...e,
          subjectId: nextSubjId,
          room: nextEntryRoom,
        };
      });

      return {
        ...prev,
        courses: prev.courses.map((c) =>
          c.id === normalizedCourse.id ? normalizedCourse : c
        ),
        requirements: nextRequirements,
        entries: nextEntries,
      };
    });
    showNotice(
      `Datos de ${updated.grade}º Medio ${updated.section.trim().toUpperCase()} actualizados.`
    );
  };

  const handleUpdateBlocks = (nextBlocks: TimeBlock[]) => {
    setData((prev) => {
      const prevClassIds = new Set(getClassBlocks(prev.blocks).map((b) => b.id));
      const nextClassIds = getClassBlocks(nextBlocks).map((b) => b.id);
      const nextClassSet = new Set(nextClassIds);
      const addedBlockIds = nextClassIds.filter((id) => !prevClassIds.has(id));

      const nextTeachers = prev.teachers.map((t) => {
        const nextAvail = { ...t.availability };
        for (const day of DAYS_OF_WEEK) {
          const filtered = (nextAvail[day.id] ?? []).filter((id) =>
            nextClassSet.has(id)
          );
          const extended =
            filtered.length > 0 ? [...filtered, ...addedBlockIds] : filtered;
          nextAvail[day.id] = Array.from(new Set(extended));
        }
        return { ...t, availability: nextAvail };
      });

      const nextEntries = prev.entries.filter((e) =>
        nextClassSet.has(e.blockId)
      );

      return {
        ...prev,
        blocks: nextBlocks,
        teachers: nextTeachers,
        entries: nextEntries,
      };
    });
  };

  const handleResetDemoData = () => {
    const fresh = resetSchoolData();
    setData(fresh);
    showNotice(
      "Se restauró el Plan de Estudio oficial (42 hrs/sem) del Liceo Intercultural TP Guacolda."
    );
  };

  const handleCreateLocalSnapshot = async (name: string) => {
    const next = await createLocalSnapshot(name, data);
    setSnapshots(next);
    showNotice(
      `Copia local "${next[0]?.name ?? "Respaldo"}" guardada en el dispositivo.`
    );
  };

  const handleRestoreLocalSnapshot = (snapshotId: string) => {
    const found = snapshots.find((s) => s.id === snapshotId);
    if (!found) return;
    const normalized = normalizeSchoolData(found.data);
    if (!normalized) {
      showNotice("No se pudo restaurar la copia seleccionada.");
      return;
    }
    setData(normalized);
    showNotice(`Copia local "${found.name}" restaurada correctamente.`);
  };

  const handleDeleteLocalSnapshot = async (snapshotId: string) => {
    const next = await deleteLocalSnapshot(snapshotId);
    setSnapshots(next);
    showNotice("Copia local eliminada del dispositivo.");
  };

  const handleImportJsonBackup = (jsonText: string): boolean => {
    const parsed = parseSchoolDataBackupJson(jsonText);
    if (!parsed) {
      showNotice(
        "El archivo JSON no tiene un formato válido de horarios del establecimiento."
      );
      return false;
    }
    setData(parsed);
    showNotice(
      `Respaldo JSON importado (${parsed.courses.length} cursos, ${parsed.entries.length} bloques).`
    );
    return true;
  };

  if (!user) {
    return (
      <WelcomeView
        authLoading={authLoading}
        authConfig={authConfig}
        notice={notice}
        onGoogleLogin={handleGoogleLogin}
      />
    );
  }

  return (
    <AppShell
      user={user}
      effectiveRole={effectiveRole}
      isDirective={isDirective}
      isRolePreviewActive={Boolean(activeRolePreview)}
      onExitRolePreview={() => handleSetRolePreview(null)}
      violationCount={hardViolations.length}
      notice={notice}
      onGoogleLogin={handleGoogleLogin}
      onLogout={handleLogout}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
        >
          <Routes location={location}>
            <Route
              path="/"
              element={
                <OverviewView
                  data={data}
                  isDirective={isDirective}
                  linkedTeacher={linkedTeacher}
                  students={students}
                  grades={grades}
                  attendance={attendance}
                  dbStatus={dbStatus}
                />
              }
            />
            <Route
              path="/horarios"
              element={
                <TimetableView
                  data={data}
                  isDirective={isDirective}
                  linkedTeacher={linkedTeacher}
                  onSaveEntry={handleSaveEntry}
                  onDeleteEntry={handleDeleteEntry}
                  onAutoGenerate={handleAutoGenerate}
                  onClearCourse={handleClearCourse}
                />
              }
            />
            <Route
              path="/notas"
              element={
                <GradebookView
                  data={data}
                  isDirective={isDirective}
                  linkedTeacher={linkedTeacher}
                  students={students}
                  grades={grades}
                  attendance={attendance}
                  loading={academicLoading}
                  onUpsertGrade={handleUpsertGrade}
                  onDeleteGrade={handleDeleteGrade}
                  onSaveAttendanceBatch={handleSaveAttendanceBatch}
                  onCreateStudent={handleCreateStudent}
                  onUpdateStudent={handleUpdateStudent}
                  onDeleteStudent={handleDeleteStudent}
                />
              }
            />
            <Route
              path="/profesores"
              element={
                isDirective ? (
                  <TeachersView
                    data={data}
                    onSaveTeacher={handleSaveTeacher}
                    onDeleteTeacher={handleDeleteTeacher}
                  />
                ) : (
                  <Navigate to="/" replace />
                )
              }
            />
            <Route
              path="/asignaturas"
              element={
                isDirective ? (
                  <SubjectsView
                    data={data}
                    onAddSubject={handleAddSubject}
                    onUpdateSubject={handleUpdateSubject}
                    onDeleteSubject={handleDeleteSubject}
                    onUpdateRequirement={handleUpdateRequirement}
                    onRemoveRequirement={handleRemoveRequirement}
                    onAddCourse={handleAddCourse}
                    onUpdateCourse={handleUpdateCourse}
                  />
                ) : (
                  <Navigate to="/" replace />
                )
              }
            />
            <Route
              path="/jornada"
              element={
                isDirective ? (
                  <BellScheduleView
                    data={data}
                    onUpdateBlocks={handleUpdateBlocks}
                  />
                ) : (
                  <Navigate to="/" replace />
                )
              }
            />
            <Route
              path="/usuarios"
              element={
                isDirective ? (
                  <UsersRolesView
                    currentUser={user}
                    users={users}
                    teachers={data.teachers}
                    courses={data.courses}
                    onGoogleLogin={handleGoogleLogin}
                    onCreateUser={handleCreateUser}
                    onUpdateUser={handleUpdateUser}
                    onDeleteUser={handleDeleteUser}
                  />
                ) : (
                  <Navigate to="/" replace />
                )
              }
            />
            <Route
              path="/reportes"
              element={
                isDirective ? (
                  <AuditReportsView
                    data={data}
                    lastSavedAt={lastSavedAt}
                    snapshots={snapshots}
                    onCreateSnapshot={handleCreateLocalSnapshot}
                    onRestoreSnapshot={handleRestoreLocalSnapshot}
                    onDeleteSnapshot={handleDeleteLocalSnapshot}
                    onImportJson={handleImportJsonBackup}
                    onResetDemoData={handleResetDemoData}
                  />
                ) : (
                  <Navigate to="/" replace />
                )
              }
            />
            <Route
              path="/perfil"
              element={
                <ProfileView
                  user={user}
                  effectiveRole={effectiveRole}
                  isDirective={isDirective}
                  linkedTeacher={linkedTeacher}
                  courses={data.courses}
                  teachers={data.teachers}
                  authConfig={authConfig}
                  dbStatus={dbStatus}
                  previewAccounts={previewAccounts}
                  canUseRolePreview={canUseRolePreview}
                  rolePreview={activeRolePreview}
                  onSetRolePreview={handleSetRolePreview}
                  onSwitchPreviewAccount={handleSwitchPreviewAccount}
                  onGoogleLogin={handleGoogleLogin}
                  onActivateLocalProfile={handleActivateLocalProfile}
                  onUpdateProfile={handleUpdateProfile}
                  onLogout={handleLogout}
                  onSyncTimetableToTurso={handleSyncTimetableToTurso}
                  onReloadFromTurso={handleReloadFromTurso}
                />
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </motion.div>
      </AnimatePresence>
    </AppShell>
  );
}
