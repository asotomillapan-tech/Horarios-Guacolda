import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import {
  ASSIGNABLE_SUBJECT_PLANS,
  Course,
  CourseSubjectRequirement,
  SPECIALTY_LABELS,
  SPECIALTY_WORKSHOP_LABELS,
  SchoolData,
  SpecialtyType,
  Subject,
  SubjectPlanType,
  TP_SPECIALTIES,
  formatSubjectPlans,
  getAllowedSpecialtiesForGrade,
  getSubjectPlans,
  isSpecialtySubject,
  subjectMatchesPlan,
} from "../types/schedule";
import { isTeacherAssignedToCourse } from "../utils/schedulerRules";

interface SubjectsViewProps {
  data: SchoolData;
  onAddSubject: (
    subject: Subject,
    options?: { autoIntegrateCourses?: boolean; defaultHours?: number }
  ) => void;
  onUpdateSubject: (subject: Subject) => void;
  onDeleteSubject: (subjectId: string) => void;
  onUpdateRequirement: (req: CourseSubjectRequirement) => void;
  onRemoveRequirement: (courseId: string, subjectId: string) => void;
  onAddCourse: (course: Course) => boolean | void;
  onUpdateCourse: (course: Course) => void;
  onDeleteCourse: (courseId: string) => boolean | void;
}

const ACCENT_OPTIONS = [
  "#0E4D64",
  "#1D4ED8",
  "#15803D",
  "#B45309",
  "#0369A1",
  "#7C2D12",
  "#4338CA",
  "#0F766E",
];

const PLAN_CHECKBOX_META: Record<
  Exclude<SubjectPlanType, "jefatura">,
  { label: string; scope: string }
> = {
  plan_general: { label: "Plan General", scope: "1º a 4º Medio" },
  gastronomia_cocina: {
    label: "Diferenciado · Gastronomía",
    scope: "3º y 4º Medio",
  },
  atencion_enfermeria: {
    label: "Diferenciado · Enfermería",
    scope: "3º y 4º Medio",
  },
  administracion_rrhh: {
    label: "Diferenciado · Administración RR.HH.",
    scope: "4º Medio",
  },
  atencion_parvulos: {
    label: "Diferenciado · Atención de Párvulos",
    scope: "4º Medio",
  },
};

export function SubjectsView({
  data,
  onAddSubject,
  onUpdateSubject,
  onDeleteSubject,
  onUpdateRequirement,
  onRemoveRequirement,
  onAddCourse,
  onUpdateCourse,
  onDeleteCourse,
}: SubjectsViewProps) {
  const [subTab, setSubTab] = useState<"curriculum" | "catalog">("curriculum");
  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    data.courses[0]?.id ?? ""
  );
  const [planFilter, setPlanFilter] = useState<"all" | SubjectPlanType>("all");

  // New / Edit subject form state
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [subjName, setSubjName] = useState("");
  const [subjCode, setSubjCode] = useState("");
  const [subjPlans, setSubjPlans] = useState<SubjectPlanType[]>(["plan_general"]);
  const [subjCurriculumRef, setSubjCurriculumRef] = useState("");
  const [subjColor, setSubjColor] = useState(ACCENT_OPTIONS[0]);
  const [subjUsesWorkshop, setSubjUsesWorkshop] = useState(false);
  const [subjConsecutive, setSubjConsecutive] = useState(false);
  const [subjPreferAfternoon, setSubjPreferAfternoon] = useState(false);
  const [autoIntegrateCourses, setAutoIntegrateCourses] = useState(true);
  const [subjError, setSubjError] = useState("");

  // Add subject to course requirement state
  const [addReqSubjectId, setAddReqSubjectId] = useState("");
  const [addReqHours, setAddReqHours] = useState(2);

  // Add course state
  const [showAddCourse, setShowAddCourse] = useState(false);
  const [newCourseGrade, setNewCourseGrade] = useState<1 | 2 | 3 | 4>(3);
  const [newCourseSection, setNewCourseSection] = useState("C");
  const [newCourseSpecialty, setNewCourseSpecialty] =
    useState<SpecialtyType>("gastronomia_cocina");
  const [newCourseRoom, setNewCourseRoom] = useState("Sala 207");

  // Edit existing course state
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [confirmDeleteCourse, setConfirmDeleteCourse] = useState(false);
  const [confirmDeleteSubjectId, setConfirmDeleteSubjectId] = useState<
    string | null
  >(null);

  const selectedCourse =
    data.courses.find((c) => c.id === selectedCourseId) ?? data.courses[0];

  const courseReqs = useMemo(() => {
    if (!selectedCourse) return [];
    return data.requirements.filter((r) => r.courseId === selectedCourse.id);
  }, [data.requirements, selectedCourse]);

  const availableToAdd = useMemo(() => {
    if (!selectedCourse) return [];
    const existingIds = new Set(courseReqs.map((r) => r.subjectId));
    const candidates = data.subjects.filter((s) => !existingIds.has(s.id));
    // Sort matching-plan subjects first for quick discovery
    return [...candidates].sort((a, b) => {
      const aMatch =
        subjectMatchesPlan(a, "plan_general") ||
        subjectMatchesPlan(a, selectedCourse.specialty);
      const bMatch =
        subjectMatchesPlan(b, "plan_general") ||
        subjectMatchesPlan(b, selectedCourse.specialty);
      if (aMatch === bMatch) return a.name.localeCompare(b.name);
      return aMatch ? -1 : 1;
    });
  }, [data.subjects, courseReqs, selectedCourse]);

  const filteredCatalog = useMemo(() => {
    if (planFilter === "all") return data.subjects;
    return data.subjects.filter((s) => subjectMatchesPlan(s, planFilter));
  }, [data.subjects, planFilter]);

  const asignaturaTeachers = useMemo(
    () => data.teachers.filter((t) => t.role === "asignatura"),
    [data.teachers]
  );
  const diferencialTeachers = useMemo(
    () => data.teachers.filter((t) => t.role === "diferencial"),
    [data.teachers]
  );

  const toggleSubjPlan = (plan: SubjectPlanType) => {
    setSubjPlans((prev) =>
      prev.includes(plan) ? prev.filter((p) => p !== plan) : [...prev, plan]
    );
  };

  const hasSelectedTpSpecialty = subjPlans.some((p) =>
    (TP_SPECIALTIES as string[]).includes(p)
  );

  const resetSubjectForm = () => {
    setEditingSubjectId(null);
    setSubjName("");
    setSubjCode("");
    setSubjPlans(["plan_general"]);
    setSubjCurriculumRef("");
    setSubjColor(ACCENT_OPTIONS[0]);
    setSubjUsesWorkshop(false);
    setSubjConsecutive(false);
    setSubjPreferAfternoon(false);
    setAutoIntegrateCourses(true);
    setSubjError("");
  };

  const startEditSubject = (subject: Subject) => {
    setEditingSubjectId(subject.id);
    setSubjName(subject.name);
    setSubjCode(subject.code);
    setSubjPlans(getSubjectPlans(subject));
    setSubjCurriculumRef(subject.curriculumRef ?? "");
    setSubjColor(subject.accentColor);
    setSubjUsesWorkshop(Boolean(subject.usesSpecialtyWorkshop));
    setSubjConsecutive(Boolean(subject.consecutiveHours));
    setSubjPreferAfternoon(Boolean(subject.preferAfternoon));
    setSubjError("");
  };

  const handleSaveSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjName.trim() || !subjCode.trim()) {
      setSubjError("Ingrese nombre y sigla de la asignatura.");
      return;
    }
    if (subjPlans.length === 0) {
      setSubjError("Seleccione al menos un plan de estudios para la asignatura.");
      return;
    }
    setSubjError("");

    const isTp = subjPlans.some((p) => (TP_SPECIALTIES as string[]).includes(p));

    const payload: Subject = {
      id: editingSubjectId ?? `sub-${Date.now()}`,
      name: subjName.trim(),
      code: subjCode.trim().toUpperCase().slice(0, 8),
      planTypes: [...subjPlans],
      accentColor: subjColor,
      supportRecommended: !subjPlans.includes("jefatura"),
      curriculumRef: subjCurriculumRef.trim() || undefined,
      usesSpecialtyWorkshop: isTp && subjUsesWorkshop ? true : undefined,
      consecutiveHours: isTp && subjConsecutive ? true : undefined,
      preferAfternoon: isTp && subjPreferAfternoon ? true : undefined,
    };

    if (editingSubjectId) {
      onUpdateSubject(payload);
    } else {
      onAddSubject(payload, {
        autoIntegrateCourses,
        defaultHours: 2,
      });
    }
    resetSubjectForm();
  };

  const handleAddReqToCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !addReqSubjectId) return;
    const defaultTeacher =
      data.teachers.find(
        (t) =>
          t.role === "asignatura" &&
          t.subjectIds.includes(addReqSubjectId) &&
          isTeacherAssignedToCourse(t, selectedCourse.id)
      ) ??
      data.teachers.find(
        (t) => t.role === "asignatura" && t.subjectIds.includes(addReqSubjectId)
      );
    onUpdateRequirement({
      courseId: selectedCourse.id,
      subjectId: addReqSubjectId,
      weeklyHours: Math.max(1, addReqHours),
      preferredTeacherId: defaultTeacher?.id,
    });
    setAddReqSubjectId("");
    setAddReqHours(2);
  };

  const handleCreateCourse = (e: React.FormEvent) => {
    e.preventDefault();
    const sec = newCourseSection.trim().toUpperCase() || "C";
    const id = `${newCourseGrade}${sec}`;
    const allowed = getAllowedSpecialtiesForGrade(newCourseGrade);
    const specialty: SpecialtyType = allowed.includes(newCourseSpecialty)
      ? newCourseSpecialty
      : allowed[0];
    const created = onAddCourse({
      id,
      name: `${newCourseGrade}º Medio ${sec}`,
      grade: newCourseGrade,
      section: sec,
      specialty,
      room: newCourseRoom.trim() || `Sala ${newCourseGrade}07`,
    });
    if (created === false) return;
    setSelectedCourseId(id);
    setShowAddCourse(false);
  };

  const handleSaveEditedCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCourse) return;
    const sec = editingCourse.section.trim().toUpperCase();
    if (!sec) return;
    const allowed = getAllowedSpecialtiesForGrade(editingCourse.grade);
    const specialty = allowed.includes(editingCourse.specialty)
      ? editingCourse.specialty
      : allowed[0];
    onUpdateCourse({
      ...editingCourse,
      section: sec,
      specialty,
      name: `${editingCourse.grade}º Medio ${sec}`,
      room: editingCourse.room.trim() || `Sala ${editingCourse.grade}01`,
    });
    setEditingCourse(null);
  };

  const handleConfirmDeleteSelectedCourse = () => {
    if (!selectedCourse || data.courses.length <= 1) return;
    const nextCourse = data.courses.find((c) => c.id !== selectedCourse.id);
    const deleted = onDeleteCourse(selectedCourse.id);
    if (deleted === false) return;
    if (nextCourse) {
      setSelectedCourseId(nextCourse.id);
    }
    setEditingCourse(null);
    setConfirmDeleteCourse(false);
  };

  const totalWeeklyHours = courseReqs.reduce(
    (sum, r) => sum + r.weeklyHours,
    0
  );
  const planGeneralHours = courseReqs
    .filter((r) => {
      const s = data.subjects.find((sub) => sub.id === r.subjectId);
      return (
        subjectMatchesPlan(s, "plan_general") ||
        subjectMatchesPlan(s, "jefatura")
      );
    })
    .reduce((sum, r) => sum + r.weeklyHours, 0);
  const specialtyHours = Math.max(0, totalWeeklyHours - planGeneralHours);

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Secciones de asignaturas"
          className="inline-flex items-center p-1 bg-slate-100 rounded-md"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "curriculum"}
            onClick={() => setSubTab("curriculum")}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
              subTab === "curriculum"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Plan de Estudio por Curso
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "catalog"}
            onClick={() => setSubTab("catalog")}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
              subTab === "catalog"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Catálogo de Asignaturas ({data.subjects.length})
          </button>
        </div>

        {subTab === "curriculum" && (
          <button
            type="button"
            onClick={() => {
              setEditingCourse(null);
              setShowAddCourse((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Agregar curso</span>
          </button>
        )}
      </div>

      {subTab === "curriculum" && showAddCourse && (
        <form
          onSubmit={handleCreateCourse}
          className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
        >
          <div>
            <label
              htmlFor="new-course-grade"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Nivel
            </label>
            <select
              id="new-course-grade"
              value={newCourseGrade}
              onChange={(e) => {
                const nextGrade = Number(e.target.value) as 1 | 2 | 3 | 4;
                setNewCourseGrade(nextGrade);
                const allowed = getAllowedSpecialtiesForGrade(nextGrade);
                if (!allowed.includes(newCourseSpecialty)) {
                  setNewCourseSpecialty(allowed[0]);
                }
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value={1}>1º Medio</option>
              <option value={2}>2º Medio</option>
              <option value={3}>3º Medio</option>
              <option value={4}>4º Medio</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="new-course-section"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Letra
            </label>
            <input
              id="new-course-section"
              type="text"
              maxLength={2}
              value={newCourseSection}
              onChange={(e) => setNewCourseSection(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 uppercase"
            />
          </div>
          <div>
            <label
              htmlFor="new-course-specialty"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Especialidad TP ({newCourseGrade === 3 ? "solo 3º" : newCourseGrade === 4 ? "4º Medio" : "General"})
            </label>
            <select
              id="new-course-specialty"
              disabled={newCourseGrade <= 2}
              value={
                getAllowedSpecialtiesForGrade(newCourseGrade).includes(
                  newCourseSpecialty
                )
                  ? newCourseSpecialty
                  : getAllowedSpecialtiesForGrade(newCourseGrade)[0]
              }
              onChange={(e) =>
                setNewCourseSpecialty(e.target.value as SpecialtyType)
              }
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
            >
              {getAllowedSpecialtiesForGrade(newCourseGrade).map((spec) => (
                <option key={spec} value={spec}>
                  {SPECIALTY_LABELS[spec]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="new-course-room"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Sala base
            </label>
            <input
              id="new-course-room"
              type="text"
              value={newCourseRoom}
              onChange={(e) => setNewCourseRoom(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-[#111318] rounded-xl hover:bg-[#262932]"
            >
              Crear
            </button>
            <button
              type="button"
              onClick={() => setShowAddCourse(false)}
              className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cerrar
            </button>
          </div>
        </form>
      )}

      {subTab === "curriculum" && selectedCourse ? (
        <div className="space-y-4">
          {/* Course Selector Strip */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {data.courses.map((course) => {
                  const active = course.id === selectedCourse.id;
                  return (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => {
                        setSelectedCourseId(course.id);
                        setEditingCourse(null);
                        setConfirmDeleteCourse(false);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                        active
                          ? "bg-[#111318] text-white border-[#111318]"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {course.name}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="font-mono tabular-nums mr-1">
                  {SPECIALTY_LABELS[selectedCourse.specialty]} · {selectedCourse.room} ·{" "}
                  {selectedCourse.grade >= 3
                    ? `General ${planGeneralHours}h + Especialidad ${specialtyHours}h = ${totalWeeklyHours} hrs/sem`
                    : `${totalWeeklyHours} hrs ped./sem`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddCourse(false);
                    setConfirmDeleteCourse(false);
                    setEditingCourse(
                      editingCourse?.id === selectedCourse.id
                        ? null
                        : { ...selectedCourse }
                    );
                  }}
                  aria-label={`Editar datos de ${selectedCourse.name}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Editar curso</span>
                </button>
                {confirmDeleteCourse ? (
                  <span className="inline-flex items-center gap-1.5 pl-1">
                    <button
                      type="button"
                      onClick={handleConfirmDeleteSelectedCourse}
                      className="px-2.5 py-1.5 rounded-md bg-[#B91C1C] text-white text-xs font-semibold hover:bg-[#991B1B] whitespace-nowrap"
                    >
                      Confirmar eliminación
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCourse(false)}
                      className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-900 whitespace-nowrap"
                    >
                      Cancelar
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={data.courses.length <= 1}
                    onClick={() => {
                      setShowAddCourse(false);
                      setEditingCourse(null);
                      setConfirmDeleteCourse(true);
                    }}
                    aria-label={
                      data.courses.length <= 1
                        ? "Debe mantenerse al menos un curso en el establecimiento"
                        : `Eliminar curso ${selectedCourse.name}`
                    }
                    title={
                      data.courses.length <= 1
                        ? "Debe mantenerse al menos un curso en el establecimiento"
                        : undefined
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Eliminar curso</span>
                  </button>
                )}
              </div>
            </div>

            {editingCourse && editingCourse.id === selectedCourse.id && (
              <form
                onSubmit={handleSaveEditedCourse}
                className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
              >
                <div>
                  <label
                    htmlFor="edit-course-grade"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Nivel
                  </label>
                  <select
                    id="edit-course-grade"
                    value={editingCourse.grade}
                    onChange={(e) => {
                      const nextGrade = Number(e.target.value) as 1 | 2 | 3 | 4;
                      const allowed = getAllowedSpecialtiesForGrade(nextGrade);
                      setEditingCourse({
                        ...editingCourse,
                        grade: nextGrade,
                        specialty: allowed.includes(editingCourse.specialty)
                          ? editingCourse.specialty
                          : allowed[0],
                      });
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    <option value={1}>1º Medio</option>
                    <option value={2}>2º Medio</option>
                    <option value={3}>3º Medio</option>
                    <option value={4}>4º Medio</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="edit-course-section"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Letra del curso
                  </label>
                  <input
                    id="edit-course-section"
                    type="text"
                    maxLength={2}
                    required
                    value={editingCourse.section}
                    onChange={(e) =>
                      setEditingCourse({
                        ...editingCourse,
                        section: e.target.value.toUpperCase(),
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900 uppercase"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-course-specialty"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Especialidad TP
                  </label>
                  <select
                    id="edit-course-specialty"
                    disabled={editingCourse.grade <= 2}
                    value={
                      getAllowedSpecialtiesForGrade(editingCourse.grade).includes(
                        editingCourse.specialty
                      )
                        ? editingCourse.specialty
                        : getAllowedSpecialtiesForGrade(editingCourse.grade)[0]
                    }
                    onChange={(e) =>
                      setEditingCourse({
                        ...editingCourse,
                        specialty: e.target.value as SpecialtyType,
                      })
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
                  >
                    {getAllowedSpecialtiesForGrade(editingCourse.grade).map(
                      (spec) => (
                        <option key={spec} value={spec}>
                          {SPECIALTY_LABELS[spec]}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="edit-course-room"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Sala base
                  </label>
                  <input
                    id="edit-course-room"
                    type="text"
                    value={editingCourse.room}
                    onChange={(e) =>
                      setEditingCourse({
                        ...editingCourse,
                        room: e.target.value,
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-[#111318] rounded-xl hover:bg-[#262932] whitespace-nowrap"
                  >
                    Guardar cambios
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCourse(null)}
                    className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Course Curriculum Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {selectedCourse.grade >= 3 && (
              <div className="px-5 py-2.5 bg-slate-50/80 border-b border-slate-200 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-slate-800">
                    Reglas de taller TP ({SPECIALTY_WORKSHOP_LABELS[selectedCourse.specialty as keyof typeof SPECIALTY_WORKSHOP_LABELS] ?? "Especialidad"}):
                  </strong>{" "}
                  active <strong>Taller</strong> para evitar coincidencias entre 3º y 4º Medio (en Gastronomía separa además los talleres en días distintos),{" "}
                  <strong>Horas juntas</strong> para agrupar bloques consecutivos y{" "}
                  <strong>Tarde</strong> para ubicarlos post-almuerzo.
                </span>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">Asignatura / Módulo</th>
                    <th className="px-4 py-3">Plan(es)</th>
                    <th className="px-4 py-3 w-24">Horas/sem</th>
                    <th className="px-4 py-3">Taller y bloques TP</th>
                    <th className="px-4 py-3">Profesor Titular</th>
                    <th className="px-4 py-3">Acompañamiento Ed. Diferencial</th>
                    <th className="px-5 py-3 text-right">Quitar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {courseReqs.map((req) => {
                    const subj = data.subjects.find(
                      (s) => s.id === req.subjectId
                    );
                    if (!subj) return null;
                    const isJefatura = subjectMatchesPlan(subj, "jefatura");
                    const isSpecialty = isSpecialtySubject(subj);
                    return (
                      <tr key={req.subjectId} className="hover:bg-slate-50/70">
                        <td className="px-5 py-2.5 font-medium text-slate-900">
                          <div>
                            <span
                              className="font-mono text-[11px] mr-2"
                              style={{ color: subj.accentColor }}
                            >
                              {subj.code}
                            </span>
                            {subj.name}
                          </div>
                          {subj.curriculumRef && (
                            <p className="text-[11px] font-normal text-slate-400 mt-0.5">
                              {subj.curriculumRef}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500">
                          {formatSubjectPlans(subj)}
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="number"
                            min={1}
                            max={10}
                            aria-label={`Horas semanales de ${subj.name}`}
                            value={req.weeklyHours}
                            onChange={(e) =>
                              onUpdateRequirement({
                                ...req,
                                weeklyHours: Math.min(
                                  10,
                                  Math.max(1, Number(e.target.value) || 1)
                                ),
                              })
                            }
                            className="w-16 rounded border border-slate-300 px-2 py-1 text-xs font-mono tabular-nums text-slate-900"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          {isSpecialty ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                aria-pressed={Boolean(subj.usesSpecialtyWorkshop)}
                                aria-label={`Usa taller de especialidad: ${subj.name}`}
                                onClick={() =>
                                  onUpdateSubject({
                                    ...subj,
                                    usesSpecialtyWorkshop:
                                      !subj.usesSpecialtyWorkshop || undefined,
                                  })
                                }
                                className={`px-2 py-1 rounded border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                  subj.usesSpecialtyWorkshop
                                    ? "bg-[#EDF5F7] border-[#0E4D64]/50 text-[#0E4D64]"
                                    : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                                }`}
                              >
                                Taller
                              </button>
                              <button
                                type="button"
                                aria-pressed={Boolean(subj.consecutiveHours)}
                                aria-label={`Horas juntas consecutivas: ${subj.name}`}
                                onClick={() =>
                                  onUpdateSubject({
                                    ...subj,
                                    consecutiveHours:
                                      !subj.consecutiveHours || undefined,
                                  })
                                }
                                className={`px-2 py-1 rounded border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                  subj.consecutiveHours
                                    ? "bg-amber-50 border-amber-300 text-amber-900"
                                    : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                                }`}
                              >
                                Horas juntas
                              </button>
                              <button
                                type="button"
                                aria-pressed={Boolean(subj.preferAfternoon)}
                                aria-label={`Jornada de tarde post-almuerzo: ${subj.name}`}
                                onClick={() =>
                                  onUpdateSubject({
                                    ...subj,
                                    preferAfternoon:
                                      !subj.preferAfternoon || undefined,
                                  })
                                }
                                className={`px-2 py-1 rounded border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                  subj.preferAfternoon
                                    ? "bg-indigo-50 border-indigo-300 text-indigo-900"
                                    : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                                }`}
                              >
                                Tarde
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <select
                            aria-label={`Profesor titular de ${subj.name}`}
                            value={req.preferredTeacherId ?? ""}
                            onChange={(e) =>
                              onUpdateRequirement({
                                ...req,
                                preferredTeacherId: e.target.value || undefined,
                              })
                            }
                            className="w-full max-w-[230px] rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                          >
                            <option value="">Sin asignar</option>
                            {asignaturaTeachers.map((t) => {
                              const assignedToCourse = isTeacherAssignedToCourse(
                                t,
                                selectedCourse.id
                              );
                              return (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                  {!assignedToCourse ? " (Otro curso)" : ""}
                                </option>
                              );
                            })}
                          </select>
                        </td>
                        <td className="px-4 py-2.5">
                          <select
                            aria-label={`Acompañamiento PIE de ${subj.name}`}
                            disabled={isJefatura}
                            value={req.supportTeacherId ?? ""}
                            onChange={(e) =>
                              onUpdateRequirement({
                                ...req,
                                supportTeacherId: e.target.value || undefined,
                              })
                            }
                            className="w-full max-w-[230px] rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
                          >
                            <option value="">Sin acompañamiento PIE</option>
                            {diferencialTeachers.map((t) => {
                              const assignedToCourse = isTeacherAssignedToCourse(
                                t,
                                selectedCourse.id
                              );
                              return (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                  {!assignedToCourse ? " (Otro curso)" : ""}
                                </option>
                              );
                            })}
                          </select>
                        </td>
                        <td className="px-5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              onRemoveRequirement(selectedCourse.id, subj.id)
                            }
                            aria-label={`Quitar ${subj.name} de ${selectedCourse.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {availableToAdd.length > 0 && (
              <form
                onSubmit={handleAddReqToCourse}
                className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-3"
              >
                <label
                  htmlFor="add-req-subj"
                  className="text-xs font-semibold text-slate-700"
                >
                  Agregar al plan de {selectedCourse.name}:
                </label>
                <select
                  id="add-req-subj"
                  value={addReqSubjectId}
                  onChange={(e) => setAddReqSubjectId(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 max-w-sm"
                >
                  <option value="">Seleccionar asignatura...</option>
                  {availableToAdd.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name} ({formatSubjectPlans(s)})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={10}
                  aria-label="Cantidad de horas semanales"
                  value={addReqHours}
                  onChange={(e) =>
                    setAddReqHours(
                      Math.min(10, Math.max(1, Number(e.target.value) || 1))
                    )
                  }
                  className="w-16 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums"
                />
                <button
                  type="submit"
                  disabled={!addReqSubjectId}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#111318] rounded-xl hover:bg-[#262932] disabled:opacity-45"
                >
                  Añadir asignatura
                </button>
              </form>
            )}
          </div>
        </div>
      ) : (
        /* Subject Catalog View */
        <div className="space-y-4">
          <form
            onSubmit={handleSaveSubject}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingSubjectId
                    ? "Editar asignatura o módulo TP"
                    : "Registrar nueva asignatura o módulo TP"}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Puedes vincular una asignatura a uno o varios planes de estudio simultáneamente (ej. Interculturalidad y Desarrollo en Administración, Párvulos y Gastronomía).
                </p>
              </div>
              {editingSubjectId && (
                <button
                  type="button"
                  onClick={resetSubjectForm}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cancelar edición</span>
                </button>
              )}
            </div>

            {subjError && (
              <p className="text-xs text-red-700" role="alert">
                {subjError}
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4">
                <label
                  htmlFor="subj-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nombre de la asignatura
                </label>
                <input
                  id="subj-name"
                  type="text"
                  value={subjName}
                  onChange={(e) => setSubjName(e.target.value)}
                  placeholder="Ej. Interculturalidad y Desarrollo"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
              <div className="md:col-span-2">
                <label
                  htmlFor="subj-code"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Sigla
                </label>
                <input
                  id="subj-code"
                  type="text"
                  maxLength={8}
                  value={subjCode}
                  onChange={(e) => setSubjCode(e.target.value)}
                  placeholder="INT-DES"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-mono uppercase text-slate-900"
                />
              </div>
              <div className="md:col-span-4">
                <label
                  htmlFor="subj-ref"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Referencia Bases Curriculares (opcional)
                </label>
                <input
                  id="subj-ref"
                  type="text"
                  value={subjCurriculumRef}
                  onChange={(e) => setSubjCurriculumRef(e.target.value)}
                  placeholder="Ej. D.S. 452/2013 · OA Genéricos / Proyecto Educativo"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
              <div className="md:col-span-2">
                <label
                  htmlFor="subj-color"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Color sigla
                </label>
                <select
                  id="subj-color"
                  value={subjColor}
                  onChange={(e) => setSubjColor(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  {ACCENT_OPTIONS.map((hex, i) => (
                    <option key={hex} value={hex}>
                      Tono {i + 1}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Multi-plan checkbox group */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-slate-700">
                  Planes de estudio donde se imparte (seleccione uno o más)
                </span>
                <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {subjPlans.length} seleccionado{subjPlans.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                {ASSIGNABLE_SUBJECT_PLANS.map((plan) => {
                  const meta =
                    PLAN_CHECKBOX_META[plan as Exclude<SubjectPlanType, "jefatura">];
                  const checked = subjPlans.includes(plan);
                  return (
                    <label
                      key={plan}
                      className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs cursor-pointer transition-colors ${
                        checked
                          ? "bg-[#EDF5F7] border-[#0E4D64]/45 text-slate-900"
                          : "bg-slate-50/60 border-slate-200 text-slate-700 hover:bg-white"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSubjPlan(plan)}
                        className="mt-0.5 rounded border-slate-300 text-[#0E4D64] focus:ring-[#0E4D64]"
                      />
                      <span className="min-w-0">
                        <span className="block font-semibold leading-tight">
                          {meta.label}
                        </span>
                        <span className="block text-[11px] text-slate-500 mt-0.5">
                          {meta.scope}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Workshop and block grouping options for any of the 4 TP specialties */}
            {hasSelectedTpSpecialty && (
              <div className="pt-2 border-t border-slate-100">
                <span className="block text-xs font-semibold text-slate-700 mb-2">
                  Modalidad de taller y distribución horaria (Especialidades TP)
                </span>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <label
                    className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-xs cursor-pointer transition-colors ${
                      subjUsesWorkshop
                        ? "bg-[#EDF5F7] border-[#0E4D64]/45 text-slate-900"
                        : "bg-slate-50/60 border-slate-200 text-slate-700 hover:bg-white"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={subjUsesWorkshop}
                      onChange={(e) => setSubjUsesWorkshop(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[#0E4D64] focus:ring-[#0E4D64]"
                    />
                    <span>
                      <span className="block font-semibold leading-tight">
                        Usa taller de especialidad
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-0.5">
                        Evita coincidencia entre 3º y 4º Medio en el taller; en Gastronomía los separa en días distintos.
                      </span>
                    </span>
                  </label>

                  <label
                    className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-xs cursor-pointer transition-colors ${
                      subjConsecutive
                        ? "bg-amber-50/70 border-amber-300 text-slate-900"
                        : "bg-slate-50/60 border-slate-200 text-slate-700 hover:bg-white"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={subjConsecutive}
                      onChange={(e) => setSubjConsecutive(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[#0E4D64] focus:ring-[#0E4D64]"
                    />
                    <span>
                      <span className="block font-semibold leading-tight">
                        Horas juntas (bloques consecutivos)
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-0.5">
                        Agrupa módulos de 4 o 6 hrs en bloques continuos el mismo día sin separarlos.
                      </span>
                    </span>
                  </label>

                  <label
                    className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-xs cursor-pointer transition-colors ${
                      subjPreferAfternoon
                        ? "bg-indigo-50/70 border-indigo-300 text-slate-900"
                        : "bg-slate-50/60 border-slate-200 text-slate-700 hover:bg-white"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={subjPreferAfternoon}
                      onChange={(e) => setSubjPreferAfternoon(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[#0E4D64] focus:ring-[#0E4D64]"
                    />
                    <span>
                      <span className="block font-semibold leading-tight">
                        Jornada de tarde (post-almuerzo)
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-0.5">
                        Prioriza los bloques posteriores al almuerzo (ej. talleres prácticos de cocina).
                      </span>
                    </span>
                  </label>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {!editingSubjectId ? (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoIntegrateCourses}
                    onChange={(e) => setAutoIntegrateCourses(e.target.checked)}
                    className="rounded border-slate-300 text-[#0E4D64] focus:ring-[#0E4D64]"
                  />
                  <span>
                    Integrar automáticamente al plan semanal de los cursos de los planes seleccionados (2 hrs/sem)
                  </span>
                </label>
              ) : (
                <span className="text-[11px] text-slate-500">
                  Los cambios actualizan el catálogo y la elegibilidad en horarios.
                </span>
              )}

              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#111318] rounded-xl hover:bg-[#262932] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {editingSubjectId ? "Guardar cambios" : "Registrar asignatura"}
                </span>
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
                {(
                  [
                    ["all", "Todas"],
                    ["plan_general", "Plan General"],
                    ["gastronomia_cocina", "Gastronomía"],
                    ["atencion_enfermeria", "Enfermería"],
                    ["administracion_rrhh", "Adm. RR.HH."],
                    ["atencion_parvulos", "Párvulos"],
                    ["jefatura", "Jefatura"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPlanFilter(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      planFilter === key
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-slate-500 tabular-nums">
                {filteredCatalog.length} asignaturas · Plan de Estudio Guacolda (42 hrs/sem) y D.S. 452/2013
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[720px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-2.5 w-28">Sigla</th>
                    <th className="px-4 py-2.5">Nombre y referencia curricular</th>
                    <th className="px-4 py-2.5">Plan(es) de estudio</th>
                    <th className="px-5 py-2.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredCatalog.map((s) => {
                    const isJefatura = subjectMatchesPlan(s, "jefatura");
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td
                          className="px-5 py-2.5 font-mono font-semibold align-top"
                          style={{ color: s.accentColor }}
                        >
                          {s.code}
                        </td>
                        <td className="px-4 py-2.5 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-medium text-slate-900">{s.name}</p>
                            {s.usesSpecialtyWorkshop && (
                              <span className="px-1.5 py-0.5 rounded bg-[#EDF5F7] border border-[#0E4D64]/25 text-[10px] font-semibold text-[#0E4D64]">
                                Taller
                              </span>
                            )}
                            {s.consecutiveHours && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-900">
                                Horas juntas
                              </span>
                            )}
                            {s.preferAfternoon && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-semibold text-indigo-900">
                                Tarde
                              </span>
                            )}
                          </div>
                          {s.curriculumRef && (
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {s.curriculumRef}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 align-top">
                          {formatSubjectPlans(s)}
                        </td>
                        <td className="px-5 py-2.5 text-right align-top whitespace-nowrap">
                          {!isJefatura ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEditSubject(s)}
                                aria-label={`Editar asignatura ${s.name}`}
                                className="p-1.5 text-slate-500 hover:text-[#0E4D64] hover:bg-slate-100 rounded-md"
                              >
                                <Pencil
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </button>
                              {confirmDeleteSubjectId === s.id ? (
                                <span className="inline-flex items-center gap-1.5 pl-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeleteSubject(s.id);
                                      setConfirmDeleteSubjectId(null);
                                    }}
                                    className="px-2 py-1 rounded bg-[#B91C1C] text-white text-[11px] font-semibold hover:bg-[#991B1B]"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDeleteSubjectId(null)
                                    }
                                    className="text-[11px] text-slate-500 hover:text-slate-900"
                                  >
                                    Cancelar
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteSubjectId(s.id)
                                  }
                                  aria-label={`Eliminar asignatura ${s.name}`}
                                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md"
                                >
                                  <Trash2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              Obligatoria
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

