import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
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
  deleteCourseFromSchoolData,
  getClassBlocksForDay,
  getDefaultRoomForSubject,
  validateFullSchedule,
} from "./utils/schedulerRules";
import { AppShell } from "./components/AppShell";
import { OverviewView } from "./components/OverviewView";

const TimetableView = lazy(() =>
  import("./components/TimetableView").then((m) => ({
    default: m.TimetableView,
  }))
);
const TeachersView = lazy(() =>
  import("./components/TeachersView").then((m) => ({
    default: m.TeachersView,
  }))
);
const SubjectsView = lazy(() =>
  import("./components/SubjectsView").then((m) => ({
    default: m.SubjectsView,
  }))
);
const BellScheduleView = lazy(() =>
  import("./components/BellScheduleView").then((m) => ({
    default: m.BellScheduleView,
  }))
);
const AuditReportsView = lazy(() =>
  import("./components/AuditReportsView").then((m) => ({
    default: m.AuditReportsView,
  }))
);
const PrivacyPolicyView = lazy(() =>
  import("./components/PrivacyPolicyView").then((m) => ({
    default: m.PrivacyPolicyView,
  }))
);

function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-3xl bg-[#F6F7F9] px-6 py-12 text-center text-xs font-medium text-[#6B7280]"
    >
      Cargando vista...
    </div>
  );
}

export default function App() {
  const location = useLocation();

  const [data, setData] = useState<SchoolData>(() => loadSchoolData());
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(() =>
    getLastSavedAt()
  );
  const [snapshots, setSnapshots] = useState<LocalSnapshot[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const isFirstMountRef = useRef(true);
  const noticeTimerRef = useRef<number | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  // Hydrate local IndexedDB + localStorage snapshots on mount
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
  }, []);

  // Persist every schedule/school change automatically in local browser cache
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    const saved = saveSchoolData(data);
    setLastSavedAt(saved);
  }, [data]);

  const allViolations = useMemo(() => validateFullSchedule(data), [data]);
  const hardViolations = useMemo(
    () => allViolations.filter((v) => v.severity === "error"),
    [allViolations]
  );

  // Timetable & School Management Handlers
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
    showNotice("Bloque horario actualizado en el caché local.");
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
      `Perfil, cursos y disponibilidad de ${finalTeacher.name} guardados localmente.`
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
    setData((prev) => {
      const prevSubject = prev.subjects.find((s) => s.id === updated.id);
      const workshopChanged =
        prevSubject?.usesSpecialtyWorkshop !== updated.usesSpecialtyWorkshop;
      return {
        ...prev,
        subjects: prev.subjects.map((s) => (s.id === updated.id ? updated : s)),
        entries: workshopChanged
          ? prev.entries.map((e) => {
              if (e.subjectId !== updated.id) return e;
              const course = prev.courses.find((c) => c.id === e.courseId);
              if (!course) return e;
              const prevDefaultRoom = getDefaultRoomForSubject(
                prevSubject,
                course
              );
              if (!e.room || e.room === prevDefaultRoom || e.room === course.room) {
                return {
                  ...e,
                  room: getDefaultRoomForSubject(updated, course),
                };
              }
              return e;
            })
          : prev.entries,
      };
    });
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

  const handleAddCourse = (course: Course): boolean => {
    if (dataRef.current.courses.some((c) => c.id === course.id)) {
      showNotice(`El curso ${course.name} ya existe en el establecimiento.`);
      return false;
    }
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
    return true;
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

  const handleDeleteCourse = (courseId: string): boolean => {
    const current = dataRef.current;
    const target = current.courses.find((c) => c.id === courseId);
    if (!target) return false;
    if (current.courses.length <= 1) {
      showNotice("Debe mantenerse al menos un curso en el establecimiento.");
      return false;
    }
    setData((prev) => deleteCourseFromSchoolData(prev, courseId) ?? prev);
    showNotice(
      `Curso ${target.name} eliminado junto con su horario y asignaciones.`
    );
    return true;
  };

  const handleUpdateBlocks = (nextBlocks: TimeBlock[]) => {
    setData((prev) => {
      const prevClassIdsByDay = new Map(
        DAYS_OF_WEEK.map((d) => [
          d.id,
          new Set(getClassBlocksForDay(prev.blocks, d.id).map((b) => b.id)),
        ])
      );
      const nextClassIdsByDay = new Map(
        DAYS_OF_WEEK.map((d) => [
          d.id,
          getClassBlocksForDay(nextBlocks, d.id).map((b) => b.id),
        ])
      );
      const nextClassSetByDay = new Map(
        DAYS_OF_WEEK.map((d) => [d.id, new Set(nextClassIdsByDay.get(d.id) ?? [])])
      );

      const nextTeachers = prev.teachers.map((t) => {
        const nextAvail = { ...t.availability };
        for (const day of DAYS_OF_WEEK) {
          const prevDaySet = prevClassIdsByDay.get(day.id) ?? new Set<string>();
          const nextDayIds = nextClassIdsByDay.get(day.id) ?? [];
          const nextDaySet = nextClassSetByDay.get(day.id) ?? new Set<string>();
          const addedOnDay = nextDayIds.filter((id) => !prevDaySet.has(id));

          const filtered = (nextAvail[day.id] ?? []).filter((id) =>
            nextDaySet.has(id)
          );
          const hadAvailabilityOnDay = (t.availability[day.id] ?? []).length > 0;
          const extended =
            hadAvailabilityOnDay && addedOnDay.length > 0
              ? [...filtered, ...addedOnDay]
              : filtered;
          nextAvail[day.id] = Array.from(new Set(extended));
        }
        return { ...t, availability: nextAvail };
      });

      const nextEntries = prev.entries.filter((e) =>
        (nextClassSetByDay.get(e.day) ?? new Set<string>()).has(e.blockId)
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

  return (
    <AppShell
      violationCount={hardViolations.length}
      lastSavedAt={lastSavedAt}
      notice={notice}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
        >
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes location={location}>
              <Route
                path="/"
                element={<OverviewView data={data} lastSavedAt={lastSavedAt} />}
              />
              <Route
                path="/horarios"
                element={
                  <TimetableView
                    data={data}
                    violations={allViolations}
                    onSaveEntry={handleSaveEntry}
                    onDeleteEntry={handleDeleteEntry}
                    onAutoGenerate={handleAutoGenerate}
                    onClearCourse={handleClearCourse}
                  />
                }
              />
              <Route
                path="/profesores"
                element={
                  <TeachersView
                    data={data}
                    onSaveTeacher={handleSaveTeacher}
                    onDeleteTeacher={handleDeleteTeacher}
                  />
                }
              />
              <Route
                path="/asignaturas"
                element={
                  <SubjectsView
                    data={data}
                    onAddSubject={handleAddSubject}
                    onUpdateSubject={handleUpdateSubject}
                    onDeleteSubject={handleDeleteSubject}
                    onUpdateRequirement={handleUpdateRequirement}
                    onRemoveRequirement={handleRemoveRequirement}
                    onAddCourse={handleAddCourse}
                    onUpdateCourse={handleUpdateCourse}
                    onDeleteCourse={handleDeleteCourse}
                  />
                }
              />
              <Route
                path="/jornada"
                element={
                  <BellScheduleView
                    data={data}
                    onUpdateBlocks={handleUpdateBlocks}
                  />
                }
              />
              <Route
                path="/reportes"
                element={
                  <AuditReportsView
                    data={data}
                    violations={allViolations}
                    lastSavedAt={lastSavedAt}
                    snapshots={snapshots}
                    onCreateSnapshot={handleCreateLocalSnapshot}
                    onRestoreSnapshot={handleRestoreLocalSnapshot}
                    onDeleteSnapshot={handleDeleteLocalSnapshot}
                    onImportJson={handleImportJsonBackup}
                    onResetDemoData={handleResetDemoData}
                  />
                }
              />
              <Route path="/privacidad" element={<PrivacyPolicyView />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </motion.div>
      </AnimatePresence>
    </AppShell>
  );
}
