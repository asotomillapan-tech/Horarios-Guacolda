import {
  Course,
  DAYS_OF_WEEK,
  DayBlockSchedule,
  DayOfWeek,
  RuleViolation,
  SPECIALTY_WORKSHOP_LABELS,
  ScheduleEntry,
  SchoolData,
  Subject,
  TP_SPECIALTIES,
  Teacher,
  TimeBlock,
  TpSpecialtyType,
  getSubjectPlans,
  subjectMatchesPlan,
} from "../types/schedule";

export function getClassBlocks(blocks: TimeBlock[]): TimeBlock[] {
  return [...blocks]
    .filter((b) => b.kind === "class")
    .sort((a, b) => a.order - b.order);
}

export function getSortedBlocks(blocks: TimeBlock[]): TimeBlock[] {
  return [...blocks].sort((a, b) => a.order - b.order);
}

export function getBlockScheduleForDay(
  block: TimeBlock,
  day: DayOfWeek
): { startTime: string; endTime: string; enabled: boolean } {
  const override = block.daySchedules?.[day];
  return {
    startTime: override?.startTime || block.startTime,
    endTime: override?.endTime || block.endTime,
    enabled: override?.enabled !== false,
  };
}

export function isBlockEnabledOnDay(
  block: TimeBlock,
  day: DayOfWeek
): boolean {
  return getBlockScheduleForDay(block, day).enabled;
}

export function getSortedBlocksForDay(
  blocks: TimeBlock[],
  day: DayOfWeek
): TimeBlock[] {
  return getSortedBlocks(blocks)
    .map((block) => {
      const sched = getBlockScheduleForDay(block, day);
      return {
        block: {
          ...block,
          startTime: sched.startTime,
          endTime: sched.endTime,
        },
        enabled: sched.enabled,
      };
    })
    .filter((item) => item.enabled)
    .map((item) => item.block);
}

export function getClassBlocksForDay(
  blocks: TimeBlock[],
  day: DayOfWeek
): TimeBlock[] {
  return getSortedBlocksForDay(blocks, day).filter((b) => b.kind === "class");
}

export function blockHasCustomDaySchedule(block: TimeBlock): boolean {
  const schedules = DAYS_OF_WEEK.map((d) =>
    getBlockScheduleForDay(block, d.id)
  );
  if (schedules.some((s) => !s.enabled)) return true;
  const first = schedules[0];
  return schedules.some(
    (s) => s.startTime !== first.startTime || s.endTime !== first.endTime
  );
}

export function getDayTimeSpan(
  blocks: TimeBlock[],
  day: DayOfWeek
): {
  startTime: string;
  endTime: string;
  classBlockCount: number;
  pedagogicalHours: number;
} | null {
  const activeBlocks = getSortedBlocksForDay(blocks, day);
  if (activeBlocks.length === 0) return null;
  const classBlocks = activeBlocks.filter((b) => b.kind === "class");
  return {
    startTime: activeBlocks[0].startTime,
    endTime: activeBlocks[activeBlocks.length - 1].endTime,
    classBlockCount: classBlocks.length,
    pedagogicalHours: classBlocks.reduce(
      (sum, b) => sum + b.pedagogicalHours,
      0
    ),
  };
}

export function updateBlockDaySchedule(
  block: TimeBlock,
  day: DayOfWeek,
  patch: Partial<DayBlockSchedule>
): TimeBlock {
  const current = getBlockScheduleForDay(block, day);
  const nextForDay: DayBlockSchedule = {
    startTime: patch.startTime ?? current.startTime,
    endTime: patch.endTime ?? current.endTime,
    enabled: patch.enabled ?? current.enabled,
  };
  return {
    ...block,
    daySchedules: {
      ...(block.daySchedules ?? {}),
      [day]: nextForDay,
    },
  };
}

export function shiftTimeString(
  hhmm: string,
  deltaMinutes: number
): string | null {
  const mins = parseTimeToMinutes(hhmm);
  if (mins === null) return null;
  const next = mins + deltaMinutes;
  if (next < 0 || next >= 24 * 60) return null;
  const hh = String(Math.floor(next / 60)).padStart(2, "0");
  const mm = String(next % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  return hours * 60 + minutes;
}

/**
 * Returns the index in `sortedBlocks` right before which a live current-time line
 * should be drawn (0..sortedBlocks.length), or `null` when `nowMinutes` is outside
 * the school day window.
 */
export function getCurrentTimeInsertionIndex(
  sortedBlocks: TimeBlock[],
  nowMinutes: number
): number | null {
  if (sortedBlocks.length === 0) return null;
  const firstStart = parseTimeToMinutes(sortedBlocks[0].startTime);
  const lastEnd = parseTimeToMinutes(
    sortedBlocks[sortedBlocks.length - 1].endTime
  );
  if (firstStart === null || lastEnd === null) return null;
  if (nowMinutes < firstStart || nowMinutes > lastEnd) return null;

  for (let i = 0; i < sortedBlocks.length; i++) {
    const start = parseTimeToMinutes(sortedBlocks[i].startTime);
    if (start !== null && nowMinutes < start) {
      return i;
    }
  }
  return sortedBlocks.length;
}

export function isTeacherAvailable(
  teacher: Teacher,
  day: DayOfWeek,
  blockId: string
): boolean {
  const dayBlocks = teacher.availability[day] ?? [];
  return dayBlocks.includes(blockId);
}

export function getExpectedJefaturaKindForGrade(
  grade: Course["grade"]
): "consejo_y_orientacion" | "consejo_curso" {
  return grade <= 2 ? "consejo_y_orientacion" : "consejo_curso";
}

export function isJefaturaSubject(subject: Subject | undefined): boolean {
  return subjectMatchesPlan(subject, "jefatura");
}

export function isTeacherAssignedToCourse(
  teacher: Teacher,
  courseId: string
): boolean {
  if (teacher.homeroomCourseId === courseId) return true;
  if (!teacher.courseIds || teacher.courseIds.length === 0) return true;
  return teacher.courseIds.includes(courseId);
}

export function getSubjectWorkshopSpecialty(
  subject: Subject | undefined,
  course?: Course
): TpSpecialtyType | null {
  if (!subject || !subject.usesSpecialtyWorkshop) return null;
  const plans = getSubjectPlans(subject);
  if (
    course &&
    course.specialty !== "plan_general" &&
    plans.includes(course.specialty)
  ) {
    return course.specialty;
  }
  const firstTp = plans.find((p): p is TpSpecialtyType =>
    (TP_SPECIALTIES as string[]).includes(p)
  );
  return firstTp ?? null;
}

export function isAfternoonBlock(
  blocks: TimeBlock[],
  blockId: string,
  day: DayOfWeek
): boolean {
  const sortedForDay = getSortedBlocksForDay(blocks, day);
  const target = sortedForDay.find((b) => b.id === blockId);
  if (target) {
    const lunch = sortedForDay.find((b) => b.kind === "lunch");
    if (lunch) return target.order > lunch.order;
    const mins = parseTimeToMinutes(target.startTime);
    return mins !== null && mins >= 13 * 60 + 30;
  }
  const rawTarget = blocks.find((b) => b.id === blockId);
  if (!rawTarget) return false;
  const rawLunch = blocks.find((b) => b.kind === "lunch");
  if (rawLunch) return rawTarget.order > rawLunch.order;
  const mins = parseTimeToMinutes(rawTarget.startTime);
  return mins !== null && mins >= 13 * 60 + 30;
}

export function getConsecutiveClassBlockPairsForDay(
  blocks: TimeBlock[],
  day: DayOfWeek,
  durationEach = 2
): Array<[TimeBlock, TimeBlock]> {
  const sortedForDay = getSortedBlocksForDay(blocks, day);
  const pairs: Array<[TimeBlock, TimeBlock]> = [];
  let prevClass: TimeBlock | null = null;
  for (const block of sortedForDay) {
    if (block.kind === "lunch") {
      prevClass = null;
      continue;
    }
    if (block.kind === "class") {
      if (
        prevClass &&
        prevClass.pedagogicalHours === durationEach &&
        block.pedagogicalHours === durationEach
      ) {
        pairs.push([prevClass, block]);
      }
      prevClass = block;
    }
  }
  return pairs;
}

export function areBlocksConsecutiveOnDay(
  blocks: TimeBlock[],
  day: DayOfWeek,
  blockIds: string[]
): boolean {
  if (blockIds.length <= 1) return true;
  const uniqueIds = Array.from(new Set(blockIds));
  if (uniqueIds.length !== blockIds.length) return false;

  const sortedForDay = getSortedBlocksForDay(blocks, day);
  const segments: string[][] = [];
  let currentSegment: string[] = [];

  for (const block of sortedForDay) {
    if (block.kind === "lunch") {
      if (currentSegment.length > 0) {
        segments.push(currentSegment);
        currentSegment = [];
      }
      continue;
    }
    if (block.kind === "class") {
      currentSegment.push(block.id);
    }
  }
  if (currentSegment.length > 0) {
    segments.push(currentSegment);
  }

  const targetSegment = segments.find((seg) => seg.includes(uniqueIds[0]));
  if (!targetSegment) return false;

  const indices: number[] = [];
  for (const id of uniqueIds) {
    const idx = targetSegment.indexOf(id);
    if (idx === -1) return false;
    indices.push(idx);
  }
  indices.sort((a, b) => a - b);
  for (let i = 1; i < indices.length; i++) {
    if (indices[i] !== indices[i - 1] + 1) return false;
  }
  return true;
}

export function getDefaultRoomForSubject(
  subject: Subject | undefined,
  course: Course
): string {
  if (!subject) return course.room;
  const workshopSpec = getSubjectWorkshopSpecialty(subject, course);
  if (workshopSpec) {
    return SPECIALTY_WORKSHOP_LABELS[workshopSpec];
  }
  return course.room;
}

export function getHomeroomTeacherForCourse(
  teachers: Teacher[],
  courseId: string
): Teacher | undefined {
  return teachers.find(
    (t) => t.role === "asignatura" && t.homeroomCourseId === courseId
  );
}

export interface AssignmentCandidate {
  id?: string;
  courseId: string;
  day: DayOfWeek;
  blockId: string;
  subjectId: string;
  teacherId: string;
  supportTeacherId?: string | null;
}

/**
 * Validates a proposed or existing schedule entry against all institutional rules:
 * 1. Titular teacher availability on that day & block
 * 2. Titular teacher no double-booking across courses on that day & block
 * 3. PIE Educación Diferencial support teacher role, availability, and no double-booking
 * 4. Same teacher cannot teach the same subject twice in the same day to the same course
 * 5. Profesor Jefe rule: on the day the homeroom teacher teaches their subject to their
 *    homeroom course, that course cannot have Consejo de Curso y Orientación (1º-2º)
 *    or Consejo de Curso (3º-4º) — and vice versa.
 * 6. Correct jefatura subject for grade (1º-2º vs 3º-4º)
 */
export function validateAssignment(
  data: Pick<SchoolData, "courses" | "subjects" | "teachers" | "entries"> & {
    blocks?: TimeBlock[];
  },
  candidate: AssignmentCandidate
): RuleViolation[] {
  const violations: RuleViolation[] = [];
  const course = data.courses.find((c) => c.id === candidate.courseId);
  const subject = data.subjects.find((s) => s.id === candidate.subjectId);
  const teacher = data.teachers.find((t) => t.id === candidate.teacherId);
  const block = data.blocks?.find((b) => b.id === candidate.blockId);

  if (block && !isBlockEnabledOnDay(block, candidate.day)) {
    const dayLabel =
      DAYS_OF_WEEK.find((d) => d.id === candidate.day)?.label ?? candidate.day;
    violations.push({
      code: "BLOCK_DISABLED_ON_DAY",
      severity: "error",
      message: `${block.label} no tiene jornada habilitada el día ${dayLabel}.`,
      entryId: candidate.id,
      courseId: candidate.courseId,
      day: candidate.day,
      blockId: candidate.blockId,
      teacherId: candidate.teacherId,
    });
  }

  const otherEntries = data.entries.filter((entry) => {
    if (candidate.id && entry.id === candidate.id) return false;
    if (
      entry.courseId === candidate.courseId &&
      entry.day === candidate.day &&
      entry.blockId === candidate.blockId
    ) {
      return false;
    }
    return true;
  });

  if (teacher) {
    // Rule 1: Availability
    if (!isTeacherAvailable(teacher, candidate.day, candidate.blockId)) {
      violations.push({
        code: "TEACHER_UNAVAILABLE",
        severity: "error",
        message: `${teacher.name} no tiene disponibilidad registrada este día y bloque.`,
        entryId: candidate.id,
        courseId: candidate.courseId,
        day: candidate.day,
        blockId: candidate.blockId,
        teacherId: teacher.id,
      });
    }

    // Rule 2: No teacher collision in same day + block
    const clashEntry = otherEntries.find(
      (e) =>
        e.day === candidate.day &&
        e.blockId === candidate.blockId &&
        (e.teacherId === teacher.id || e.supportTeacherId === teacher.id)
    );
    if (clashEntry) {
      const clashCourse = data.courses.find((c) => c.id === clashEntry.courseId);
      violations.push({
        code: "TEACHER_CLASH",
        severity: "error",
        message: `${teacher.name} ya tiene clase asignada en ${clashCourse?.name ?? clashEntry.courseId} en este mismo bloque.`,
        entryId: candidate.id,
        courseId: candidate.courseId,
        day: candidate.day,
        blockId: candidate.blockId,
        teacherId: teacher.id,
      });
    }

    // Rule 1b: Teacher course assignment check (when courses are configured for the teacher)
    if (!isTeacherAssignedToCourse(teacher, candidate.courseId)) {
      violations.push({
        code: "TEACHER_NOT_ASSIGNED_TO_COURSE",
        severity: "error",
        message: `${teacher.name} no tiene asignado el curso ${course?.name ?? candidate.courseId} en su perfil docente.`,
        entryId: candidate.id,
        courseId: candidate.courseId,
        day: candidate.day,
        blockId: candidate.blockId,
        teacherId: teacher.id,
      });
    }

    // Rule 4: Same subject on the same day -> allowed ONLY if consecutiveHours is enabled and blocks are contiguous
    const sameSubjectEntriesToday = otherEntries.filter(
      (e) =>
        e.courseId === candidate.courseId &&
        e.day === candidate.day &&
        e.subjectId === candidate.subjectId
    );
    if (sameSubjectEntriesToday.length > 0) {
      if (subject?.consecutiveHours) {
        const allBlockIds = [
          ...sameSubjectEntriesToday.map((e) => e.blockId),
          candidate.blockId,
        ];
        if (
          data.blocks &&
          data.blocks.length > 0 &&
          !areBlocksConsecutiveOnDay(data.blocks, candidate.day, allBlockIds)
        ) {
          violations.push({
            code: "CONSECUTIVE_HOURS_SPLIT",
            severity: "error",
            message: `${subject.name} en ${course?.name ?? candidate.courseId} está configurado con horas juntas: sus bloques del mismo día deben quedar consecutivos sin saltos ni cruce de almuerzo.`,
            entryId: candidate.id,
            courseId: candidate.courseId,
            day: candidate.day,
            blockId: candidate.blockId,
            teacherId: teacher.id,
          });
        }
      } else {
        const sameTeacherSameSubject = sameSubjectEntriesToday.find(
          (e) => e.teacherId === candidate.teacherId
        );
        if (sameTeacherSameSubject) {
          violations.push({
            code: "SAME_SUBJECT_SAME_DAY",
            severity: "error",
            message: `${teacher.name} no puede impartir dos clases de ${subject?.name ?? "la misma asignatura"} el mismo día a ${course?.name ?? candidate.courseId}.`,
            entryId: candidate.id,
            courseId: candidate.courseId,
            day: candidate.day,
            blockId: candidate.blockId,
            teacherId: teacher.id,
          });
        }
      }
    }
  }

  // Rule 3: Educación Diferencial (PIE) co-teacher validation
  if (candidate.supportTeacherId) {
    const supportTeacher = data.teachers.find(
      (t) => t.id === candidate.supportTeacherId
    );
    if (supportTeacher) {
      if (supportTeacher.role !== "diferencial") {
        violations.push({
          code: "SUPPORT_TEACHER_ROLE",
          severity: "error",
          message: `${supportTeacher.name} no corresponde a rol de Educación Diferencial.`,
          entryId: candidate.id,
          courseId: candidate.courseId,
          day: candidate.day,
          blockId: candidate.blockId,
          teacherId: supportTeacher.id,
        });
      }
      if (
        !isTeacherAvailable(supportTeacher, candidate.day, candidate.blockId)
      ) {
        violations.push({
          code: "SUPPORT_TEACHER_UNAVAILABLE",
          severity: "error",
          message: `${supportTeacher.name} (Ed. Diferencial) no asiste en este día y bloque.`,
          entryId: candidate.id,
          courseId: candidate.courseId,
          day: candidate.day,
          blockId: candidate.blockId,
          teacherId: supportTeacher.id,
        });
      }
      if (!isTeacherAssignedToCourse(supportTeacher, candidate.courseId)) {
        violations.push({
          code: "SUPPORT_TEACHER_NOT_ASSIGNED_TO_COURSE",
          severity: "error",
          message: `${supportTeacher.name} (Ed. Diferencial) no tiene asignado acompañamiento en ${course?.name ?? candidate.courseId}.`,
          entryId: candidate.id,
          courseId: candidate.courseId,
          day: candidate.day,
          blockId: candidate.blockId,
          teacherId: supportTeacher.id,
        });
      }
      const supportClash = otherEntries.find(
        (e) =>
          e.day === candidate.day &&
          e.blockId === candidate.blockId &&
          (e.supportTeacherId === supportTeacher.id ||
            e.teacherId === supportTeacher.id)
      );
      if (supportClash) {
        const clashCourse = data.courses.find(
          (c) => c.id === supportClash.courseId
        );
        violations.push({
          code: "SUPPORT_TEACHER_CLASH",
          severity: "error",
          message: `${supportTeacher.name} (Ed. Diferencial) ya acompaña en ${clashCourse?.name ?? supportClash.courseId} en este bloque.`,
          entryId: candidate.id,
          courseId: candidate.courseId,
          day: candidate.day,
          blockId: candidate.blockId,
          teacherId: supportTeacher.id,
        });
      }
    }
  }

  // Rule 6: Correct Jefatura subject for grade (1º-2º vs 3º-4º)
  if (course && subject && isJefaturaSubject(subject)) {
    const expected = getExpectedJefaturaKindForGrade(course.grade);
    if (subject.jefaturaKind && subject.jefaturaKind !== expected) {
      const expectedLabel =
        expected === "consejo_y_orientacion"
          ? "Consejo de Curso y Orientación"
          : "Consejo de Curso";
      violations.push({
        code: "WRONG_JEFATURA_GRADE",
        severity: "error",
        message: `Para ${course.name} corresponde "${expectedLabel}", no "${subject.name}".`,
        entryId: candidate.id,
        courseId: candidate.courseId,
        day: candidate.day,
        blockId: candidate.blockId,
        teacherId: candidate.teacherId,
      });
    }
  }

  // Rule 5: Profesor Jefe cannot have Consejo de Curso / Orientación on the same day
  // they teach their regular subject to their homeroom course
  if (course && subject) {
    const homeroomTeacher = getHomeroomTeacherForCourse(
      data.teachers,
      course.id
    );
    if (homeroomTeacher) {
      const courseSameDayEntries = otherEntries.filter(
        (e) => e.courseId === course.id && e.day === candidate.day
      );

      if (isJefaturaSubject(subject)) {
        // Placing Consejo de Curso / Orientación -> check if homeroom teacher teaches a regular subject today
        const homeroomRegularToday = courseSameDayEntries.find((e) => {
          const entrySubj = data.subjects.find((s) => s.id === e.subjectId);
          return (
            e.teacherId === homeroomTeacher.id && !isJefaturaSubject(entrySubj)
          );
        });
        if (homeroomRegularToday) {
          const regularSubj = data.subjects.find(
            (s) => s.id === homeroomRegularToday.subjectId
          );
          violations.push({
            code: "HOMEROOM_CONSEJO_CONFLICT",
            severity: "error",
            message: `Conflicto de jefatura: ${homeroomTeacher.name} (Prof. Jefe de ${course.name}) imparte ${regularSubj?.name ?? "su asignatura"} este mismo día, por lo que no puede tener ${subject.name}.`,
            entryId: candidate.id,
            courseId: candidate.courseId,
            day: candidate.day,
            blockId: candidate.blockId,
            teacherId: homeroomTeacher.id,
          });
        }
      } else if (candidate.teacherId === homeroomTeacher.id) {
        // Homeroom teacher placing their regular subject -> check if Consejo de Curso / Orientación is today
        const jefaturaToday = courseSameDayEntries.find((e) => {
          const entrySubj = data.subjects.find((s) => s.id === e.subjectId);
          return isJefaturaSubject(entrySubj);
        });
        if (jefaturaToday) {
          const jefSubj = data.subjects.find(
            (s) => s.id === jefaturaToday.subjectId
          );
          violations.push({
            code: "HOMEROOM_CONSEJO_CONFLICT",
            severity: "error",
            message: `Conflicto de jefatura: ${course.name} tiene ${jefSubj?.name ?? "Consejo de Curso"} este día; su Profesor Jefe (${homeroomTeacher.name}) no puede impartir ${subject.name} el mismo día.`,
            entryId: candidate.id,
            courseId: candidate.courseId,
            day: candidate.day,
            blockId: candidate.blockId,
            teacherId: homeroomTeacher.id,
          });
        }
      }
    }
  }

  // Rule 7: Specialty workshop exclusivity (all 4 TP specialties) + Gastronomía same-day separation
  const workshopSpec = getSubjectWorkshopSpecialty(subject, course);
  if (workshopSpec) {
    const workshopLabel = SPECIALTY_WORKSHOP_LABELS[workshopSpec];
    const dayLabel =
      DAYS_OF_WEEK.find((d) => d.id === candidate.day)?.label ?? candidate.day;

    const workshopClash = otherEntries.find((e) => {
      if (
        e.courseId === candidate.courseId ||
        e.day !== candidate.day ||
        e.blockId !== candidate.blockId
      ) {
        return false;
      }
      const otherCourse = data.courses.find((c) => c.id === e.courseId);
      const otherSubject = data.subjects.find((s) => s.id === e.subjectId);
      return getSubjectWorkshopSpecialty(otherSubject, otherCourse) === workshopSpec;
    });

    if (workshopClash) {
      const otherCourse = data.courses.find(
        (c) => c.id === workshopClash.courseId
      );
      const otherSubject = data.subjects.find(
        (s) => s.id === workshopClash.subjectId
      );
      violations.push({
        code: "WORKSHOP_CLASH",
        severity: "error",
        message: `Conflicto de ${workshopLabel}: ${otherCourse?.name ?? workshopClash.courseId} ya utiliza este taller en el mismo bloque (${otherSubject?.name ?? workshopClash.subjectId}).`,
        entryId: candidate.id,
        courseId: candidate.courseId,
        day: candidate.day,
        blockId: candidate.blockId,
        teacherId: candidate.teacherId,
      });
    }

    if (workshopSpec === "gastronomia_cocina") {
      const sameDayGastronomia = otherEntries.find((e) => {
        if (e.courseId === candidate.courseId || e.day !== candidate.day) {
          return false;
        }
        const otherCourse = data.courses.find((c) => c.id === e.courseId);
        const otherSubject = data.subjects.find((s) => s.id === e.subjectId);
        return (
          getSubjectWorkshopSpecialty(otherSubject, otherCourse) ===
          "gastronomia_cocina"
        );
      });

      if (sameDayGastronomia) {
        const otherCourse = data.courses.find(
          (c) => c.id === sameDayGastronomia.courseId
        );
        const otherSubject = data.subjects.find(
          (s) => s.id === sameDayGastronomia.subjectId
        );
        violations.push({
          code: "GASTRONOMIA_WORKSHOP_SAME_DAY",
          severity: "error",
          message: `Conflicto diario de ${workshopLabel}: ${otherCourse?.name ?? sameDayGastronomia.courseId} ya tiene taller práctico de cocina el día ${dayLabel} (${otherSubject?.name ?? sameDayGastronomia.subjectId}). Tercero y Cuarto Medio no pueden coincidir el mismo día.`,
          entryId: candidate.id,
          courseId: candidate.courseId,
          day: candidate.day,
          blockId: candidate.blockId,
          teacherId: candidate.teacherId,
        });
      }
    }
  }

  return violations;
}

export function validateFullSchedule(data: SchoolData): RuleViolation[] {
  const allViolations: RuleViolation[] = [];
  const seenKeys = new Set<string>();

  for (const entry of data.entries) {
    const entryViolations = validateAssignment(data, entry);
    for (const v of entryViolations) {
      const dedupeKey = `${v.code}:${v.courseId}:${v.day}:${v.blockId}:${v.teacherId}`;
      if (!seenKeys.has(dedupeKey)) {
        seenKeys.add(dedupeKey);
        allViolations.push(v);
      }
    }
  }

  // Check afternoon preference warnings for practical workshops
  const blockHoursMap = new Map(
    data.blocks.map((b) => [b.id, b.pedagogicalHours])
  );
  for (const req of data.requirements) {
    const subject = data.subjects.find((s) => s.id === req.subjectId);
    if (!subject?.preferAfternoon) continue;
    const matchingEntries = data.entries.filter(
      (e) => e.courseId === req.courseId && e.subjectId === req.subjectId
    );
    if (matchingEntries.length === 0) continue;

    const afternoonHours = matchingEntries
      .filter((e) => isAfternoonBlock(data.blocks, e.blockId, e.day))
      .reduce((sum, e) => sum + (blockHoursMap.get(e.blockId) ?? 2), 0);
    const targetAfternoonHours = Math.min(4, req.weeklyHours);
    if (afternoonHours < targetAfternoonHours) {
      const course = data.courses.find((c) => c.id === req.courseId);
      allViolations.push({
        code: "WORKSHOP_AFTERNOON_REQUIRED",
        severity: "warning",
        message: `${subject.name} (${course?.name ?? req.courseId}) requiere jornada de tarde (post-almuerzo), pero solo registra ${afternoonHours} de ${targetAfternoonHours} hrs pedagógicas esperadas en la tarde.`,
        courseId: req.courseId,
      });
    }
  }

  // Check teacher capacity warnings
  for (const teacher of data.teachers) {
    const assigned = getTeacherAssignedBlocks(data.entries, teacher.id).length;
    if (assigned > teacher.maxWeeklyBlocks) {
      allViolations.push({
        code: "TEACHER_OVER_CAPACITY",
        severity: "warning",
        message: `${teacher.name} tiene ${assigned} bloques asignados (máximo configurado: ${teacher.maxWeeklyBlocks}).`,
        teacherId: teacher.id,
      });
    }
  }

  return allViolations;
}

export function getTeacherAssignedBlocks(
  entries: ScheduleEntry[],
  teacherId: string
): Array<{ entry: ScheduleEntry; mode: "titular" | "diferencial" }> {
  const result: Array<{ entry: ScheduleEntry; mode: "titular" | "diferencial" }> =
    [];
  for (const entry of entries) {
    if (entry.teacherId === teacherId) {
      result.push({ entry, mode: "titular" });
    } else if (entry.supportTeacherId === teacherId) {
      result.push({ entry, mode: "diferencial" });
    }
  }
  return result;
}

export function getCourseCoverageStats(data: SchoolData, courseId: string) {
  const blockHoursMap = new Map(
    data.blocks.map((b) => [b.id, b.pedagogicalHours])
  );
  const reqs = data.requirements.filter((r) => r.courseId === courseId);
  const courseEntries = data.entries.filter((e) => e.courseId === courseId);

  const items = reqs.map((req) => {
    const subject = data.subjects.find((s) => s.id === req.subjectId);
    const matchingEntries = courseEntries.filter(
      (e) => e.subjectId === req.subjectId
    );
    const assigned = matchingEntries.reduce(
      (sum, e) => sum + (blockHoursMap.get(e.blockId) ?? 2),
      0
    );
    const supportedCount = matchingEntries.filter((e) =>
      Boolean(e.supportTeacherId)
    ).length;
    return {
      requirement: req,
      subject,
      assigned,
      required: req.weeklyHours,
      remaining: Math.max(0, req.weeklyHours - assigned),
      assignedBlocks: matchingEntries.length,
      supportedCount,
    };
  });

  const totalRequired = items.reduce((sum, i) => sum + i.required, 0);
  const totalAssigned = items.reduce(
    (sum, i) => sum + Math.min(i.assigned, i.required),
    0
  );
  const planGeneralHours = items
    .filter(
      (i) =>
        subjectMatchesPlan(i.subject, "plan_general") ||
        subjectMatchesPlan(i.subject, "jefatura")
    )
    .reduce((sum, i) => sum + i.required, 0);
  const specialtyHours = Math.max(0, totalRequired - planGeneralHours);
  const totalSupported = courseEntries.filter((e) =>
    Boolean(e.supportTeacherId)
  ).length;

  return {
    items,
    totalRequired,
    totalAssigned,
    planGeneralHours,
    specialtyHours,
    totalSupported,
    percent:
      totalRequired > 0 ? Math.round((totalAssigned / totalRequired) * 100) : 100,
  };
}

/**
 * Deterministic constraint-based timetable generator for Liceo Intercultural TP Guacolda.
 * Supports mixed 2-hour and 1-hour pedagogical blocks (e.g. 42 hrs/semana with odd-hour subjects)
 * while respecting all hard rules:
 * - Teacher availability matrix
 * - Teacher course assignment (courseIds)
 * - No double-booking across courses
 * - No same-teacher + same-subject + same-day + same-course
 * - Homeroom teacher + Consejo de Curso / Orientación day separation
 * - Differential Education (PIE) co-teaching allocation within PIE max capacity
 */
export function autoGenerateSchedule(
  data: SchoolData,
  options?: { keepExisting?: boolean }
): {
  entries: ScheduleEntry[];
  unplacedCount: number;
  placedCount: number;
} {
  const classBlocks = getClassBlocks(data.blocks);
  const blockHoursMap = new Map(
    classBlocks.map((b) => [b.id, b.pedagogicalHours])
  );
  const oneHourBlocks = classBlocks.filter((b) => b.pedagogicalHours === 1);
  const twoHourBlocks = classBlocks.filter((b) => b.pedagogicalHours === 2);
  const days = DAYS_OF_WEEK.map((d) => d.id);
  const hasAnyConsecutiveTwoHourPair = days.some(
    (d) => getConsecutiveClassBlockPairsForDay(data.blocks, d, 2).length > 0
  );

  const workingEntries: ScheduleEntry[] = options?.keepExisting
    ? data.entries.map((e) => ({ ...e }))
    : [];

  let placedCount = 0;
  let unplacedCount = 0;

  interface Task {
    courseId: string;
    subjectId: string;
    teacherId: string;
    supportTeacherId?: string;
    isJefatura: boolean;
    durationHours: 1 | 2 | 4;
    priority: number;
    room: string;
    usesSpecialtyWorkshop: boolean;
    workshopSpecialty: TpSpecialtyType | null;
    preferAfternoon: boolean;
  }

  const getEligibleBlocksForDuration = (durationHours: 1 | 2): TimeBlock[] => {
    if (durationHours === 1 && oneHourBlocks.length > 0) {
      return oneHourBlocks;
    }
    if (durationHours === 2 && twoHourBlocks.length > 0) {
      return twoHourBlocks;
    }
    return classBlocks;
  };

  const tasks: Task[] = [];

  for (const req of data.requirements) {
    const course = data.courses.find((c) => c.id === req.courseId);
    const subject = data.subjects.find((s) => s.id === req.subjectId);
    if (!course || !subject) continue;

    const alreadyAssignedHours = workingEntries
      .filter((e) => e.courseId === req.courseId && e.subjectId === req.subjectId)
      .reduce((sum, e) => sum + (blockHoursMap.get(e.blockId) ?? 2), 0);

    const remainingHours = Math.max(0, req.weeklyHours - alreadyAssignedHours);
    if (remainingHours === 0) continue;

    let teacherId = req.preferredTeacherId;
    if (!teacherId) {
      if (isJefaturaSubject(subject)) {
        teacherId = getHomeroomTeacherForCourse(data.teachers, course.id)?.id;
      } else {
        teacherId =
          data.teachers.find(
            (t) =>
              t.role === "asignatura" &&
              t.subjectIds.includes(subject.id) &&
              isTeacherAssignedToCourse(t, course.id)
          )?.id ??
          data.teachers.find(
            (t) => t.role === "asignatura" && t.subjectIds.includes(subject.id)
          )?.id;
      }
    }

    const canPlaceFourHourPairs =
      Boolean(subject.consecutiveHours) && hasAnyConsecutiveTwoHourPair;
    const fourHourPairs = canPlaceFourHourPairs
      ? Math.floor(remainingHours / 4)
      : 0;
    const leftoverHours = remainingHours - fourHourPairs * 4;
    const twoHourSessions = Math.floor(leftoverHours / 2);
    const oneHourSessions = leftoverHours % 2;

    if (!teacherId) {
      unplacedCount += fourHourPairs * 2 + twoHourSessions + oneHourSessions;
      continue;
    }

    const teacher = data.teachers.find((t) => t.id === teacherId);
    const availabilityCount = teacher
      ? days.reduce(
          (acc, d) =>
            acc +
            (teacher.availability[d] ?? []).filter((bid) => {
              const blk = classBlocks.find((b) => b.id === bid);
              return blk ? isBlockEnabledOnDay(blk, d) : false;
            }).length,
          0
        )
      : 30;

    const afternoonPairAvailDays = teacher
      ? days.filter((d) => {
          const pairs = getConsecutiveClassBlockPairsForDay(data.blocks, d, 2);
          return pairs.some(
            ([bA, bB]) =>
              isAfternoonBlock(data.blocks, bA.id, d) &&
              isAfternoonBlock(data.blocks, bB.id, d) &&
              isTeacherAvailable(teacher, d, bA.id) &&
              isTeacherAvailable(teacher, d, bB.id)
          );
        }).length
      : 5;

    const anyPairAvailDays = teacher
      ? days.filter((d) => {
          const pairs = getConsecutiveClassBlockPairsForDay(data.blocks, d, 2);
          return pairs.some(
            ([bA, bB]) =>
              isTeacherAvailable(teacher, d, bA.id) &&
              isTeacherAvailable(teacher, d, bB.id)
          );
        }).length
      : 5;

    const isJef = isJefaturaSubject(subject);
    const room = getDefaultRoomForSubject(subject, course);
    const workshopSpecialty = getSubjectWorkshopSpecialty(subject, course);
    const usesSpecialtyWorkshop = Boolean(workshopSpecialty);
    const preferAfternoon = Boolean(subject.preferAfternoon);

    for (let i = 0; i < fourHourPairs; i++) {
      // Tier 0: Afternoon specialty workshops (e.g. Gastronomía 4h/6h)
      // Tier 1: Other 4h consecutive blocks (Enfermería, Adm, Párvulos workshops, etc.)
      const priority =
        preferAfternoon && usesSpecialtyWorkshop
          ? afternoonPairAvailDays * 10 + availabilityCount * 0.5
          : 100 +
            (usesSpecialtyWorkshop ? 0 : 40) +
            anyPairAvailDays * 5 +
            availabilityCount * 0.5;
      tasks.push({
        courseId: course.id,
        subjectId: subject.id,
        teacherId,
        supportTeacherId: req.supportTeacherId,
        isJefatura: isJef,
        durationHours: 4,
        priority,
        room,
        usesSpecialtyWorkshop,
        workshopSpecialty,
        preferAfternoon,
      });
    }

    for (let i = 0; i < twoHourSessions; i++) {
      // Tier 2: Leftover 2h afternoon specialty workshops
      // Tier 3: Jefatura (2h)
      // Tier 5: Other 2h workshops (500) then regular 2h subjects (600)
      let priority: number;
      if (isJef) {
        priority = 300 + availabilityCount;
      } else if (preferAfternoon && usesSpecialtyWorkshop) {
        priority = 200 + afternoonPairAvailDays * 10 + availabilityCount * 0.5;
      } else if (usesSpecialtyWorkshop) {
        priority = 500 + availabilityCount * 2 - req.weeklyHours * 3;
      } else {
        priority = 600 + availabilityCount * 2 - req.weeklyHours * 3;
      }
      tasks.push({
        courseId: course.id,
        subjectId: subject.id,
        teacherId,
        supportTeacherId: req.supportTeacherId,
        isJefatura: isJef,
        durationHours: 2,
        priority,
        room,
        usesSpecialtyWorkshop,
        workshopSpecialty,
        preferAfternoon,
      });
    }

    for (let i = 0; i < oneHourSessions; i++) {
      // Tier 3 (Jefatura 1h) or Tier 4 (1h regular sessions, e.g. Bloque 4)
      const oneHourAvailCount = teacher
        ? days.reduce(
            (acc, d) =>
              acc +
              (teacher.availability[d] ?? []).filter((bid) => {
                if (blockHoursMap.get(bid) !== 1) return false;
                const blk = classBlocks.find((b) => b.id === bid);
                return blk ? isBlockEnabledOnDay(blk, d) : false;
              }).length,
            0
          )
        : 5;
      const priority =
        (isJef ? 300 : 400) + oneHourAvailCount * 10 + availabilityCount;
      tasks.push({
        courseId: course.id,
        subjectId: subject.id,
        teacherId,
        supportTeacherId: req.supportTeacherId,
        isJefatura: isJef,
        durationHours: 1,
        priority,
        room,
        usesSpecialtyWorkshop,
        workshopSpecialty,
        preferAfternoon,
      });
    }
  }

  tasks.sort((a, b) => a.priority - b.priority);

  const pickSupportTeacherId = (
    task: Task,
    day: DayOfWeek,
    blockId: string,
    entriesSnapshot: ScheduleEntry[] = workingEntries
  ): string | null => {
    if (!task.supportTeacherId) return null;

    const canSupport = (candidateSupportId: string): boolean => {
      const st = data.teachers.find((t) => t.id === candidateSupportId);
      if (!st || st.role !== "diferencial") return false;
      const currentLoad = getTeacherAssignedBlocks(
        entriesSnapshot,
        st.id
      ).length;
      if (currentLoad >= st.maxWeeklyBlocks) return false;
      const check = validateAssignment(
        { ...data, entries: entriesSnapshot },
        {
          courseId: task.courseId,
          day,
          blockId,
          subjectId: task.subjectId,
          teacherId: task.teacherId,
          supportTeacherId: st.id,
        }
      );
      return !check.some(
        (v) =>
          v.code === "SUPPORT_TEACHER_UNAVAILABLE" ||
          v.code === "SUPPORT_TEACHER_CLASH" ||
          v.code === "SUPPORT_TEACHER_ROLE" ||
          v.code === "SUPPORT_TEACHER_NOT_ASSIGNED_TO_COURSE"
      );
    };

    if (canSupport(task.supportTeacherId)) {
      return task.supportTeacherId;
    }

    const altSupport = data.teachers.find(
      (t) =>
        t.role === "diferencial" &&
        t.subjectIds.includes(task.subjectId) &&
        isTeacherAssignedToCourse(t, task.courseId) &&
        canSupport(t.id)
    );
    return altSupport ? altSupport.id : null;
  };

  const courseHasWorkshopOnDay = (
    courseId: string,
    day: DayOfWeek,
    spec: TpSpecialtyType
  ): boolean => {
    const course = data.courses.find((c) => c.id === courseId);
    return workingEntries.some((e) => {
      if (e.courseId !== courseId || e.day !== day) return false;
      const s = data.subjects.find((sub) => sub.id === e.subjectId);
      return getSubjectWorkshopSpecialty(s, course) === spec;
    });
  };

  for (const task of tasks) {
    // Handle 4-hour consecutive pairs
    if (task.durationHours === 4) {
      const preferredDays: DayOfWeek[] = [
        "lunes",
        "martes",
        "miercoles",
        "jueves",
        "viernes",
      ];
      const rankedDays = [...preferredDays].sort((dA, dB) => {
        const countA = workingEntries.filter(
          (e) => e.courseId === task.courseId && e.day === dA
        ).length;
        const countB = workingEntries.filter(
          (e) => e.courseId === task.courseId && e.day === dB
        ).length;
        return countA - countB;
      });

      const tryPlacePair = (afternoonOnly: boolean): boolean => {
        for (const day of rankedDays) {
          const pairs = getConsecutiveClassBlockPairsForDay(data.blocks, day, 2);
          const filteredPairs = afternoonOnly
            ? pairs.filter(
                ([bA, bB]) =>
                  isAfternoonBlock(data.blocks, bA.id, day) &&
                  isAfternoonBlock(data.blocks, bB.id, day)
              )
            : pairs;

          for (const [blockA, blockB] of filteredPairs) {
            const occupied = workingEntries.some(
              (e) =>
                e.courseId === task.courseId &&
                e.day === day &&
                (e.blockId === blockA.id || e.blockId === blockB.id)
            );
            if (occupied) continue;

            const supportA = pickSupportTeacherId(task, day, blockA.id);
            const candidateA: ScheduleEntry = {
              id: `ent-${task.courseId}-${day}-${blockA.id}`,
              courseId: task.courseId,
              day,
              blockId: blockA.id,
              subjectId: task.subjectId,
              teacherId: task.teacherId,
              supportTeacherId: supportA,
              room: task.room,
            };
            const violA = validateAssignment(
              { ...data, entries: workingEntries },
              candidateA
            ).filter((v) => v.severity === "error");
            if (violA.length > 0) continue;

            const withA = [...workingEntries, candidateA];
            const supportB = pickSupportTeacherId(task, day, blockB.id, withA);
            const candidateB: ScheduleEntry = {
              id: `ent-${task.courseId}-${day}-${blockB.id}`,
              courseId: task.courseId,
              day,
              blockId: blockB.id,
              subjectId: task.subjectId,
              teacherId: task.teacherId,
              supportTeacherId: supportB,
              room: task.room,
            };
            const violB = validateAssignment(
              { ...data, entries: withA },
              candidateB
            ).filter((v) => v.severity === "error");
            if (violB.length > 0) continue;

            workingEntries.push(candidateA, candidateB);
            placedCount += 2;
            return true;
          }
        }
        return false;
      };

      let placedPair = task.preferAfternoon ? tryPlacePair(true) : false;
      if (!placedPair) {
        placedPair = tryPlacePair(false);
      }
      if (!placedPair) {
        unplacedCount += 2;
      }
      continue;
    }

    const eligibleBlocks = getEligibleBlocksForDuration(task.durationHours);
    const preferredDays: DayOfWeek[] = task.isJefatura
      ? ["miercoles", "jueves", "martes", "viernes", "lunes"]
      : ["lunes", "martes", "miercoles", "jueves", "viernes"];

    // Balance daily load per course while preferring preferredDays tie-break
    const rankedDays = [...preferredDays].sort((dA, dB) => {
      const countA = workingEntries.filter(
        (e) => e.courseId === task.courseId && e.day === dA
      ).length;
      const countB = workingEntries.filter(
        (e) => e.courseId === task.courseId && e.day === dB
      ).length;
      return countA - countB;
    });

    const tryPlaceSingle = (
      candidateDays: DayOfWeek[],
      blockFilter?: (block: TimeBlock, day: DayOfWeek) => boolean
    ): boolean => {
      for (const day of candidateDays) {
        const orderedBlocks = task.isJefatura
          ? [...eligibleBlocks].reverse()
          : eligibleBlocks;

        for (const block of orderedBlocks) {
          if (!isBlockEnabledOnDay(block, day)) continue;
          if (blockFilter && !blockFilter(block, day)) continue;
          const occupied = workingEntries.some(
            (e) =>
              e.courseId === task.courseId &&
              e.day === day &&
              e.blockId === block.id
          );
          if (occupied) continue;

          const supportId = pickSupportTeacherId(task, day, block.id);

          const candidate: ScheduleEntry = {
            id: `ent-${task.courseId}-${day}-${block.id}`,
            courseId: task.courseId,
            day,
            blockId: block.id,
            subjectId: task.subjectId,
            teacherId: task.teacherId,
            supportTeacherId: supportId,
            room: task.room,
          };

          const violations = validateAssignment(
            { ...data, entries: workingEntries },
            candidate
          ).filter((v) => v.severity === "error");

          if (violations.length === 0) {
            workingEntries.push(candidate);
            placedCount++;
            return true;
          }
        }
      }
      return false;
    };

    let placed = false;

    if (task.preferAfternoon) {
      // 1. Prefer afternoon slots first
      placed = tryPlaceSingle(rankedDays, (blk, d) =>
        isAfternoonBlock(data.blocks, blk.id, d)
      );
      // 2. Fallback to morning slots, prioritizing days where this course already uses this workshop
      if (!placed) {
        const morningDays = task.workshopSpecialty
          ? [...rankedDays].sort((dA, dB) => {
              const hasA = courseHasWorkshopOnDay(
                task.courseId,
                dA,
                task.workshopSpecialty!
              )
                ? 0
                : 1;
              const hasB = courseHasWorkshopOnDay(
                task.courseId,
                dB,
                task.workshopSpecialty!
              )
                ? 0
                : 1;
              return hasA - hasB;
            })
          : rankedDays;
        placed = tryPlaceSingle(morningDays);
      }
    } else {
      placed = tryPlaceSingle(rankedDays);
    }

    if (!placed) {
      // Single-move relocation repair pass preserving block pedagogicalHours and consecutive pairs
      outerRepair: for (const day of rankedDays) {
        for (const block of eligibleBlocks) {
          if (!isBlockEnabledOnDay(block, day)) continue;
          const blockerIdx = workingEntries.findIndex(
            (e) =>
              e.courseId === task.courseId &&
              e.day === day &&
              e.blockId === block.id
          );
          if (blockerIdx === -1) continue;
          const blocker = workingEntries[blockerIdx];
          const blockerSubject = data.subjects.find(
            (s) => s.id === blocker.subjectId
          );
          // Do not split consecutive-hour workshop pairs during single-slot repair
          if (blockerSubject?.consecutiveHours) continue;

          const withoutBlocker = workingEntries.filter(
            (_, i) => i !== blockerIdx
          );

          const candidate: ScheduleEntry = {
            id: `ent-${task.courseId}-${day}-${block.id}`,
            courseId: task.courseId,
            day,
            blockId: block.id,
            subjectId: task.subjectId,
            teacherId: task.teacherId,
            supportTeacherId: null,
            room: task.room,
          };

          const candViolations = validateAssignment(
            { ...data, entries: withoutBlocker },
            candidate
          ).filter((v) => v.severity === "error");
          if (candViolations.length > 0) continue;

          const blockerDuration = (blockHoursMap.get(blocker.blockId) ?? 2) as
            | 1
            | 2;
          const blockerEligibleBlocks =
            getEligibleBlocksForDuration(blockerDuration);

          const withCandidate = [...withoutBlocker, candidate];
          for (const altDay of days) {
            for (const altBlock of blockerEligibleBlocks) {
              if (!isBlockEnabledOnDay(altBlock, altDay)) continue;
              const altOccupied = withCandidate.some(
                (e) =>
                  e.courseId === blocker.courseId &&
                  e.day === altDay &&
                  e.blockId === altBlock.id
              );
              if (altOccupied) continue;
              const movedBlocker: ScheduleEntry = {
                ...blocker,
                id: `ent-${blocker.courseId}-${altDay}-${altBlock.id}`,
                day: altDay,
                blockId: altBlock.id,
              };
              const moveViolations = validateAssignment(
                { ...data, entries: withCandidate },
                movedBlocker
              ).filter((v) => v.severity === "error");
              if (moveViolations.length === 0) {
                workingEntries.splice(blockerIdx, 1, candidate, movedBlocker);
                placedCount++;
                placed = true;
                break outerRepair;
              }
            }
          }
        }
      }
    }

    if (!placed) {
      unplacedCount++;
    }
  }

  return {
    entries: workingEntries,
    unplacedCount,
    placedCount,
  };
}

/**
 * Deletes a course and cleans up all associated requirements, timetable entries,
 * teacher homeroom links, and teacher course assignments.
 * Returns `null` if the course does not exist or if it is the last remaining course.
 */
export function deleteCourseFromSchoolData(
  data: SchoolData,
  courseId: string
): SchoolData | null {
  if (data.courses.length <= 1) return null;
  if (!data.courses.some((c) => c.id === courseId)) return null;

  return {
    ...data,
    courses: data.courses.filter((c) => c.id !== courseId),
    requirements: data.requirements.filter((r) => r.courseId !== courseId),
    entries: data.entries.filter((e) => e.courseId !== courseId),
    teachers: data.teachers.map((t) => ({
      ...t,
      homeroomCourseId:
        t.homeroomCourseId === courseId ? null : t.homeroomCourseId,
      courseIds: (t.courseIds ?? []).filter((cid) => cid !== courseId),
    })),
  };
}
