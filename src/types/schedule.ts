export type DayOfWeek = "lunes" | "martes" | "miercoles" | "jueves" | "viernes";

export const DAYS_OF_WEEK: { id: DayOfWeek; label: string; short: string }[] = [
  { id: "lunes", label: "Lunes", short: "Lun" },
  { id: "martes", label: "Martes", short: "Mar" },
  { id: "miercoles", label: "Miércoles", short: "Mié" },
  { id: "jueves", label: "Jueves", short: "Jue" },
  { id: "viernes", label: "Viernes", short: "Vie" },
];

export type BlockKind = "class" | "break" | "lunch";

export interface DayBlockSchedule {
  startTime: string;
  endTime: string;
  enabled?: boolean;
}

export interface TimeBlock {
  id: string;
  label: string;
  startTime: string;
  endTime: string;
  kind: BlockKind;
  pedagogicalHours: number;
  order: number;
  daySchedules?: Partial<Record<DayOfWeek, DayBlockSchedule>>;
}

export type SpecialtyType =
  | "plan_general"
  | "gastronomia_cocina"
  | "atencion_enfermeria"
  | "administracion_rrhh"
  | "atencion_parvulos";

export type TpSpecialtyType = Exclude<SpecialtyType, "plan_general">;

export const TP_SPECIALTIES: TpSpecialtyType[] = [
  "gastronomia_cocina",
  "atencion_enfermeria",
  "administracion_rrhh",
  "atencion_parvulos",
];

export const SPECIALTY_WORKSHOP_LABELS: Record<TpSpecialtyType, string> = {
  gastronomia_cocina: "Taller Gastronomía",
  atencion_enfermeria: "Sala Simulación Enfermería",
  administracion_rrhh: "Laboratorio Administración",
  atencion_parvulos: "Sala Taller Párvulos",
};

export const SPECIALTY_LABELS: Record<SpecialtyType, string> = {
  plan_general: "Plan General",
  gastronomia_cocina: "Gastronomía mención Cocina",
  atencion_enfermeria: "Atención de Enfermería mención Enfermería",
  administracion_rrhh: "Administración mención Recursos Humanos",
  atencion_parvulos: "Atención de Párvulos",
};

export function getAllowedSpecialtiesForGrade(
  grade: 1 | 2 | 3 | 4
): SpecialtyType[] {
  if (grade <= 2) return ["plan_general"];
  if (grade === 3) return ["gastronomia_cocina", "atencion_enfermeria"];
  return [
    "gastronomia_cocina",
    "atencion_enfermeria",
    "administracion_rrhh",
    "atencion_parvulos",
  ];
}

export type SubjectPlanType =
  | "plan_general"
  | "gastronomia_cocina"
  | "atencion_enfermeria"
  | "administracion_rrhh"
  | "atencion_parvulos"
  | "jefatura";

export const SUBJECT_PLAN_LABELS: Record<SubjectPlanType, string> = {
  plan_general: "Plan General",
  gastronomia_cocina: "Plan Diferenciado · Gastronomía",
  atencion_enfermeria: "Plan Diferenciado · Enfermería",
  administracion_rrhh: "Plan Diferenciado · Administración RR.HH.",
  atencion_parvulos: "Plan Diferenciado · Atención de Párvulos",
  jefatura: "Jefatura y Orientación",
};

export const SUBJECT_PLAN_SHORT_LABELS: Record<SubjectPlanType, string> = {
  plan_general: "Plan General",
  gastronomia_cocina: "Gastronomía",
  atencion_enfermeria: "Enfermería",
  administracion_rrhh: "Administración RR.HH.",
  atencion_parvulos: "Atención de Párvulos",
  jefatura: "Jefatura",
};

export const ASSIGNABLE_SUBJECT_PLANS: SubjectPlanType[] = [
  "plan_general",
  "gastronomia_cocina",
  "atencion_enfermeria",
  "administracion_rrhh",
  "atencion_parvulos",
];

export type JefaturaKind = "consejo_y_orientacion" | "consejo_curso";

export interface Subject {
  id: string;
  code: string;
  name: string;
  planTypes: SubjectPlanType[];
  jefaturaKind?: JefaturaKind;
  accentColor: string;
  supportRecommended?: boolean;
  curriculumRef?: string;
  usesSpecialtyWorkshop?: boolean;
  consecutiveHours?: boolean;
  preferAfternoon?: boolean;
}

export function getSubjectPlans(
  subject: Pick<Subject, "planTypes"> & { planType?: SubjectPlanType }
): SubjectPlanType[] {
  if (Array.isArray(subject.planTypes) && subject.planTypes.length > 0) {
    return subject.planTypes;
  }
  if (subject.planType) {
    return [subject.planType];
  }
  return ["plan_general"];
}

export function isSpecialtySubject(
  subject: Pick<Subject, "planTypes"> | undefined
): boolean {
  if (!subject) return false;
  const plans = getSubjectPlans(subject);
  return plans.some((p) => (TP_SPECIALTIES as string[]).includes(p));
}

export function subjectMatchesPlan(
  subject: Subject | undefined,
  plan: SubjectPlanType
): boolean {
  if (!subject) return false;
  return getSubjectPlans(subject).includes(plan);
}

export function formatSubjectPlans(subject: Subject): string {
  const plans = getSubjectPlans(subject);
  if (plans.length === 1) {
    return SUBJECT_PLAN_LABELS[plans[0]];
  }
  return plans.map((p) => SUBJECT_PLAN_SHORT_LABELS[p]).join(" · ");
}

export interface Course {
  id: string;
  name: string;
  grade: 1 | 2 | 3 | 4;
  section: string;
  specialty: SpecialtyType;
  room: string;
}

export type TeacherRole = "asignatura" | "diferencial";

export interface Teacher {
  id: string;
  name: string;
  email: string;
  role: TeacherRole;
  subjectIds: string[];
  courseIds: string[];
  homeroomCourseId: string | null;
  maxWeeklyBlocks: number;
  availability: Record<DayOfWeek, string[]>;
  notes?: string;
}

export interface CourseSubjectRequirement {
  courseId: string;
  subjectId: string;
  weeklyHours: number;
  preferredTeacherId?: string;
  supportTeacherId?: string;
}

export interface ScheduleEntry {
  id: string;
  courseId: string;
  day: DayOfWeek;
  blockId: string;
  subjectId: string;
  teacherId: string;
  supportTeacherId?: string | null;
  room?: string;
}

export type ViolationCode =
  | "BLOCK_DISABLED_ON_DAY"
  | "TEACHER_UNAVAILABLE"
  | "TEACHER_CLASH"
  | "TEACHER_NOT_ASSIGNED_TO_COURSE"
  | "SUPPORT_TEACHER_ROLE"
  | "SUPPORT_TEACHER_UNAVAILABLE"
  | "SUPPORT_TEACHER_CLASH"
  | "SUPPORT_TEACHER_NOT_ASSIGNED_TO_COURSE"
  | "SAME_SUBJECT_SAME_DAY"
  | "CONSECUTIVE_HOURS_SPLIT"
  | "WORKSHOP_CLASH"
  | "GASTRONOMIA_WORKSHOP_SAME_DAY"
  | "WORKSHOP_AFTERNOON_REQUIRED"
  | "HOMEROOM_CONSEJO_CONFLICT"
  | "WRONG_JEFATURA_GRADE"
  | "TEACHER_OVER_CAPACITY";

export interface RuleViolation {
  code: ViolationCode;
  severity: "error" | "warning";
  message: string;
  entryId?: string;
  courseId?: string;
  day?: DayOfWeek;
  blockId?: string;
  teacherId?: string;
}

export interface SchoolData {
  institutionName: string;
  commune: string;
  academicYear: number;
  blocks: TimeBlock[];
  courses: Course[];
  subjects: Subject[];
  teachers: Teacher[];
  requirements: CourseSubjectRequirement[];
  entries: ScheduleEntry[];
}

export interface NoulAnswer {
  type: "noul";
  noul: number;
  confidence: number;
}

export interface ChoiceAnswer {
  type: "choice";
  choice: string;
  probabilities: Record<string, number>;
  confidence: number;
}

export interface ScoreAnswer {
  type: "score";
  score: number;
  legend: Record<string, string>;
  probabilities: Record<string, number>;
  confidence: number;
}

export type DecisionAnswer = NoulAnswer | ChoiceAnswer | ScoreAnswer;

export interface ScheduleDecisionEvaluation {
  answers: Record<string, DecisionAnswer>;
  rubrics: Record<string, string[]>;
  evaluatedAt: string;
}
